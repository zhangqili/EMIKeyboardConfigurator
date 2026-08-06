import { afterEach, describe, expect, it, vi } from 'vitest';
import { LibampKeyboardController, RequestQueue } from '../src/controllers/libamp_keyboard_controller/controller';
import {
  decodeFrame,
  flushPromises,
  installMockNavigator,
  makeFrame,
  MockHidDevice,
  responseFor,
} from './support/hid';

type ControllerInternals = {
  makeReport: (code: number, type: number, body: Uint8Array, flags: number, seq: number) => Uint8Array;
  decodeFrame: (report: Uint8Array) => ReturnType<typeof decodeFrame> | null;
  enqueueCommand: (code: number, type: number, body?: Uint8Array, timeout?: number) => Promise<Uint8Array>;
  handleInputReport: (event: HIDInputReportEvent) => void;
  runReload: (generation?: number) => Promise<void>;
  runConfigurationTask: <T>(
    kind: 'read' | 'save', retryCount: number, operation: () => Promise<T>,
  ) => Promise<T>;
  activeConfigurationTask: {
    id: number; kind: 'read' | 'save'; generation: number; restartRequested: boolean;
  } | null;
  configurationChangeRevision: number;
  waitForConfigurationChangeToSettle: (task: {
    kind: 'read' | 'save'; generation: number; restartRequested: boolean;
  }) => Promise<void>;
};

const internals = (controller: LibampKeyboardController) => controller as unknown as ControllerInternals;

function versionBody(major: number, minor: number, patch: number, info = ''): Uint8Array {
  const body = new Uint8Array(58);
  const encoded = new TextEncoder().encode(info);
  const view = new DataView(body.buffer);
  view.setUint16(0, major, true);
  view.setUint16(2, minor, true);
  view.setUint16(4, patch, true);
  body[6] = encoded.length;
  body.set(encoded, 7);
  return body;
}

function wireInput(controller: LibampKeyboardController, device: MockHidDevice): void {
  device.addEventListener('inputreport', internals(controller).handleInputReport as EventListener);
  controller.device = device as unknown as HIDDevice;
  device.opened = true;
}

function emitInput(controller: LibampKeyboardController, report: Uint8Array): void {
  internals(controller).handleInputReport({
    data: new DataView(report.buffer, report.byteOffset, report.byteLength),
  } as HIDInputReportEvent);
}

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('RequestQueue', () => {
  it('runs tasks in order and continues after a rejection', async () => {
    const queue = new RequestQueue();
    const started: string[] = [];
    let release!: () => void;
    const gate = new Promise<void>(resolve => { release = resolve; });
    const first = queue.add(async () => { started.push('first'); await gate; return 1; });
    const second = queue.add(async () => { started.push('second'); throw new Error('device failure'); });
    const third = queue.add(async () => { started.push('third'); return 3; });
    await flushPromises();
    expect(started).toEqual(['first']);
    release();
    await expect(first).resolves.toBe(1);
    await expect(second).rejects.toThrow('device failure');
    await expect(third).resolves.toBe(3);
  });

  it('rejects queued work while allowing the running task to finish', async () => {
    const queue = new RequestQueue();
    let release!: () => void;
    const gate = new Promise<void>(resolve => { release = resolve; });
    const running = queue.add(async () => { await gate; return 'done'; });
    const queued = queue.add(async () => 'never');
    queue.clear(new Error('disconnected'));
    await expect(queued).rejects.toThrow('disconnected');
    release();
    await expect(running).resolves.toBe('done');
  });
});

describe('LibampKeyboardController Amp v3 transport', () => {
  it('encodes fixed reports with channel selection and a status byte instead of length', () => {
    const controller = new LibampKeyboardController();
    const body = Uint8Array.from([0xaa, 0xbb]);
    const cases = [
      { code: 0x02, type: 0x07, channel: 0 },
      { code: 0x02, type: 0x08, channel: 1 },
      { code: 0x03, type: 0x00, channel: 2 },
      { code: 0x04, type: 0x0c, channel: 3 },
      { code: 0xff, type: 0x12, channel: 15 },
    ];
    for (const item of cases) {
      const report = internals(controller).makeReport(item.code, item.type, body, 1, 37);
      expect(report).toHaveLength(64);
      expect(report[0]).toBe(0x41);
      expect(report[5]).toBe(0);
      expect(decodeFrame(report)).toMatchObject({ ...item, flags: 1, seq: 37, status: 0 });
      expect(Array.from(report.slice(6, 8))).toEqual([0xaa, 0xbb]);
    }
  });

  it('decodes only complete protocol reports', () => {
    const controller = new LibampKeyboardController();
    const report = makeFrame({ code: 2, type: 7, status: 3, body: Uint8Array.from([1, 2]) });
    expect(internals(controller).decodeFrame(report)).toMatchObject({ code: 2, type: 7, status: 3 });
    const warning = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    expect(internals(controller).decodeFrame(new Uint8Array(63))).toBeNull();
    const wrongProtocol = new Uint8Array(64);
    wrongProtocol[0] = 0x43;
    expect(internals(controller).decodeFrame(wrongProtocol)).toBeNull();
    expect(warning).toHaveBeenCalledTimes(2);
  });

  it('serializes stop-and-wait requests and matches the full response tuple', async () => {
    const controller = new LibampKeyboardController();
    const device = new MockHidDevice();
    wireInput(controller, device);

    const first = controller.request_version();
    const second = controller.request_version();
    await flushPromises();
    expect(device.sentReports).toHaveLength(1);
    const firstRequest = decodeFrame(device.sentReports[0]);

    device.emitInput(responseFor(firstRequest, versionBody(0, 1, 9, 'wrong'), { type: 7 }));
    await flushPromises();
    expect(device.sentReports).toHaveLength(1);

    const wrongSeq = responseFor(firstRequest, versionBody(0, 1, 9, 'wrong-seq'));
    wrongSeq[2] = firstRequest.seq + 1;
    device.emitInput(wrongSeq);
    await flushPromises();
    expect(device.sentReports).toHaveLength(1);

    device.emitInput(responseFor(firstRequest, versionBody(0, 1, 2, 'first')));
    await expect(first).resolves.toMatchObject({ patch: 2, info: 'first' });
    await vi.waitFor(() => expect(device.sentReports).toHaveLength(2));
    const secondRequest = decodeFrame(device.sentReports[1]);
    device.emitInput(responseFor(secondRequest, versionBody(0, 1, 3, 'second')));
    await expect(second).resolves.toMatchObject({ patch: 3, info: 'second' });
  });

  it('rejects nonzero status, timeout, and disconnect', async () => {
    vi.useFakeTimers();
    installMockNavigator();
    const controller = new LibampKeyboardController();
    const device = new MockHidDevice();
    wireInput(controller, device);

    const failed = internals(controller).enqueueCommand(2, 7, new Uint8Array(58), 200);
    await flushPromises();
    device.emitInput(responseFor(decodeFrame(device.sentReports[0]), new Uint8Array(58), { status: 2 }));
    await expect(failed).rejects.toThrow('Device returned status 2');

    const timedOut = internals(controller).enqueueCommand(2, 7, new Uint8Array(58), 200);
    const timeoutCheck = expect(timedOut).rejects.toThrow('Timeout waiting for seq');
    await flushPromises();
    await vi.advanceTimersByTimeAsync(200);
    await timeoutCheck;

    const pending = internals(controller).enqueueCommand(2, 7, new Uint8Array(58), 200);
    await flushPromises();
    controller.disconnect();
    await expect(pending).rejects.toThrow('Device disconnected abruptly');
  });

  it('allows the default request timeout to cover profile storage recovery', async () => {
    vi.useFakeTimers();
    const controller = new LibampKeyboardController();
    const device = new MockHidDevice();
    wireInput(controller, device);

    const pending = internals(controller).enqueueCommand(2, 7);
    await flushPromises();
    const request = decodeFrame(device.sentReports[0]);
    await vi.advanceTimersByTimeAsync(1500);
    device.emitInput(responseFor(request));

    await expect(pending).resolves.toEqual(request.body);
  });

  it('connects, dispatches length-prefixed console bodies, and handles disconnect', async () => {
    const hid = installMockNavigator();
    const controller = new LibampKeyboardController();
    const device = new MockHidDevice();
    device.onSend = report => {
      const request = decodeFrame(report);
      if (request.code === 2 && request.type === 0) device.emitInput(responseFor(request, versionBody(0, 0, 0)));
    };
    const consoleEvents: CustomEvent[] = [];
    const disconnected = vi.fn();
    controller.addEventListener('consoleData', event => consoleEvents.push(event as CustomEvent));
    controller.addEventListener('deviceDisconnected', disconnected);

    await expect(controller.connect(device as unknown as HIDDevice)).resolves.toBe(true);
    const consoleBody = new Uint8Array(58);
    const text = new TextEncoder().encode('ready');
    consoleBody[0] = text.length;
    consoleBody.set(text, 1);
    device.emitInput(makeFrame({ channel: 2, code: 3, body: consoleBody }));
    expect(consoleEvents[0].detail.text).toBe('ready');

    hid.emitDisconnect(device);
    expect(disconnected).toHaveBeenCalledOnce();
    expect(controller.get_connection_state()).toBe(false);
    expect(device.inputListenerCount).toBe(0);
  });

  it('coalesces supported version notifications into one reload', async () => {
    vi.useFakeTimers();
    const controller = new LibampKeyboardController();
    const readData = vi.spyOn(controller, 'read_data').mockResolvedValue();
    const started = vi.fn();
    controller.addEventListener('updateDataStart', started);
    const notification = makeFrame({ channel: 0, code: 2, type: 0, body: versionBody(0, 1, 5, 'notice') });
    emitInput(controller, notification);
    emitInput(controller, notification);
    await vi.advanceTimersByTimeAsync(200);
    expect(readData).toHaveBeenCalledOnce();
    expect(started).toHaveBeenCalledOnce();
    expect(controller.get_firmware_version()).toMatchObject({ patch: 5, info: 'notice' });
  });

  it('always ends the loading lifecycle when a reload fails', async () => {
    vi.useFakeTimers();
    const controller = new LibampKeyboardController();
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    vi.spyOn(controller, 'read_data').mockRejectedValue(new Error('read failed'));
    const started = vi.fn();
    const ended = vi.fn();
    controller.addEventListener('updateDataStart', started);
    controller.addEventListener('updateDataEnd', ended);

    emitInput(controller, makeFrame({
      channel: 0,
      code: 2,
      type: 0,
      body: versionBody(0, 1, 5, 'notice'),
    }));
    await vi.advanceTimersByTimeAsync(200);

    expect(started).toHaveBeenCalledOnce();
    expect(controller.read_data).toHaveBeenCalledTimes(3);
    expect(ended).toHaveBeenCalledOnce();
  });

  it('retries a transient reload failure without exposing an intermediate error', async () => {
    const controller = new LibampKeyboardController();
    vi.spyOn(controller, 'read_data')
      .mockRejectedValueOnce(new Error('delayed response'))
      .mockResolvedValueOnce();
    const updated = vi.fn();
    const failed = vi.fn();
    controller.addEventListener('updateData', updated);
    controller.addEventListener('updateDataError', failed);

    await internals(controller).runReload();

    expect(controller.read_data).toHaveBeenCalledTimes(2);
    expect(controller.read_data).toHaveBeenNthCalledWith(1, false);
    expect(controller.read_data).toHaveBeenNthCalledWith(2, false);
    expect(updated).toHaveBeenCalledOnce();
    expect(failed).not.toHaveBeenCalled();
  });

  it('clears a completed task when a reactive wrapper proxies nested state', async () => {
    const controller = new LibampKeyboardController();
    const reactiveController = new Proxy(controller, {
      get(target, property, receiver) {
        const value = Reflect.get(target, property, receiver);
        if (property === 'activeConfigurationTask' && value) return new Proxy(value, {});
        return value;
      },
    });

    await internals(reactiveController).runConfigurationTask('read', 0, async () => undefined);

    expect(internals(reactiveController).activeConfigurationTask).toBeNull();
  });

  it('discards a pass invalidated by a profile notification', async () => {
    vi.useFakeTimers();
    const controller = new LibampKeyboardController();
    let releaseFirst!: () => void;
    const firstRead = new Promise<void>(resolve => { releaseFirst = resolve; });
    vi.spyOn(controller, 'read_data')
      .mockImplementationOnce(() => firstRead)
      .mockResolvedValueOnce();
    const updated = vi.fn();
    controller.addEventListener('updateData', updated);

    const reload = internals(controller).runReload();
    await flushPromises();
    emitInput(controller, makeFrame({
      channel: 0,
      code: 2,
      type: 0,
      body: versionBody(0, 1, 6, 'changed during read'),
    }));
    releaseFirst();
    await flushPromises();
    await vi.advanceTimersByTimeAsync(200);
    await reload;

    expect(controller.read_data).toHaveBeenCalledTimes(2);
    expect(updated).toHaveBeenCalledOnce();
  });

  it('bounds the notification quiet wait even when changes keep arriving', async () => {
    vi.useFakeTimers();
    const controller = new LibampKeyboardController();
    const controllerInternals = internals(controller);
    for (let delay = 100; delay <= 2000; delay += 100) {
      window.setTimeout(() => { controllerInternals.configurationChangeRevision++; }, delay);
    }

    const settled = controllerInternals.waitForConfigurationChangeToSettle({
      kind: 'read', generation: 0, restartRequested: true,
    });
    const completed = vi.fn();
    void settled.then(completed);
    await vi.advanceTimersByTimeAsync(1000);

    expect(completed).toHaveBeenCalledOnce();
    vi.clearAllTimers();
  });

  it('does not let an abandoned reload end the next connection loading lifecycle', async () => {
    const controller = new LibampKeyboardController();
    let releaseOld!: () => void;
    let releaseNew!: () => void;
    const oldRead = new Promise<void>(resolve => { releaseOld = resolve; });
    const newRead = new Promise<void>(resolve => { releaseNew = resolve; });
    vi.spyOn(controller, 'read_data')
      .mockImplementationOnce(() => oldRead)
      .mockImplementationOnce(() => newRead);
    const started = vi.fn();
    const ended = vi.fn();
    controller.addEventListener('updateDataStart', started);
    controller.addEventListener('updateDataEnd', ended);

    const oldReload = internals(controller).runReload();
    await flushPromises();
    await controller.disconnect();
    const newReload = internals(controller).runReload();
    await flushPromises();
    expect(started).toHaveBeenCalledTimes(2);

    releaseOld();
    await oldReload;
    expect(ended).not.toHaveBeenCalled();

    releaseNew();
    await newReload;
    expect(ended).toHaveBeenCalledOnce();
  });

  it('ends the loading lifecycle when the initial version request fails', async () => {
    const controller = new LibampKeyboardController();
    vi.spyOn(controller, 'request_version').mockResolvedValue(null);
    const failed = vi.fn();
    const ended = vi.fn();
    controller.addEventListener('updateDataError', failed);
    controller.addEventListener('updateDataEnd', ended);

    await controller.request();

    expect(failed).toHaveBeenCalledOnce();
    expect(ended).toHaveBeenCalledOnce();
  });
});
