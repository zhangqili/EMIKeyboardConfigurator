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
  sessionId: number;
  negotiatedRxPayload: number;
  negotiatedTxPayload: number;
  makeReport: (
    channel: number, opcode: number, payload: Uint8Array, flags: number,
    requestId: number, status?: number, sessionId?: number,
  ) => Uint8Array;
  decodeFrame: (report: Uint8Array) => ReturnType<typeof decodeFrame> | null;
  applyHello: (payload: Uint8Array) => void;
  enqueueCommand: (
    channel: number, opcode: number, payload?: Uint8Array, timeout?: number,
  ) => Promise<Uint8Array>;
  handleInputReport: (event: HIDInputReportEvent) => void;
};

const internals = (controller: LibampKeyboardController) =>
  controller as unknown as ControllerInternals;

function wire(controller: LibampKeyboardController, device: MockHidDevice, session = 0x1234): void {
  controller.device = device as unknown as HIDDevice;
  device.opened = true;
  internals(controller).sessionId = session;
  device.addEventListener('inputreport', internals(controller).handleInputReport as EventListener);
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
    const second = queue.add(async () => { started.push('second'); throw new Error('failure'); });
    const third = queue.add(async () => { started.push('third'); return 3; });
    await flushPromises();
    expect(started).toEqual(['first']);
    release();
    await expect(first).resolves.toBe(1);
    await expect(second).rejects.toThrow('failure');
    await expect(third).resolves.toBe(3);
  });

  it('clears queued work without cancelling the running item', async () => {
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

describe('LibampKeyboardController AMP v4 transport', () => {
  it('encodes a 12-byte length-delimited header and zero-padded Raw HID report', () => {
    const controller = new LibampKeyboardController();
    const report = internals(controller).makeReport(
      2, 0x1234, Uint8Array.from([0xaa, 0xbb]), 0, 0x3456, 0, 0x4567,
    );
    expect(report).toHaveLength(64);
    expect(Array.from(report.slice(0, 4))).toEqual([0x41, 4, 0x20, 0]);
    expect(decodeFrame(report)).toMatchObject({
      channel: 2,
      flags: 0,
      sessionId: 0x4567,
      requestId: 0x3456,
      opcode: 0x1234,
      status: 0,
    });
    expect(Array.from(report.slice(12, 14))).toEqual([0xaa, 0xbb]);
    expect(Array.from(report.slice(14))).toEqual(Array(50).fill(0));
  });

  it('rejects wrong protocol, wrong wire version, and invalid payload lengths', () => {
    const controller = new LibampKeyboardController();
    const valid = makeFrame({ opcode: 1, payload: Uint8Array.from([1, 2]) });
    expect(internals(controller).decodeFrame(valid)?.payload).toEqual(Uint8Array.from([1, 2]));
    const wrongProtocol = new Uint8Array(valid);
    wrongProtocol[0] = 0x42;
    expect(internals(controller).decodeFrame(wrongProtocol)).toBeNull();
    const wrongVersion = new Uint8Array(valid);
    wrongVersion[1] = 3;
    expect(internals(controller).decodeFrame(wrongVersion)).toBeNull();
    const badLength = new Uint8Array(valid);
    new DataView(badLength.buffer).setUint16(10, 53, true);
    expect(internals(controller).decodeFrame(badLength)).toBeNull();
  });

  it('interprets HELLO receive and transmit limits from the host perspective', () => {
    const controller = new LibampKeyboardController();
    const payload = new Uint8Array(52);
    const view = new DataView(payload.buffer);
    view.setUint16(0, 17, true); // Device receive limit is the host transmit limit.
    view.setUint16(2, 41, true); // Device transmit limit is the host receive limit.
    internals(controller).applyHello(payload);
    expect(internals(controller).negotiatedTxPayload).toBe(17);
    expect(internals(controller).negotiatedRxPayload).toBe(41);
    expect(() => internals(controller).makeReport(
      2, 5, new Uint8Array(18), 0, 1,
    )).toThrow('negotiated transmit limit');
  });

  it('matches responses by session, request id, channel, and opcode', async () => {
    const controller = new LibampKeyboardController();
    const device = new MockHidDevice();
    wire(controller, device);
    device.onSend = report => {
      const request = decodeFrame(report);
      device.emitInput(responseFor(request, Uint8Array.from([9]), { opcode: request.opcode + 1 }));
      device.emitInput(makeFrame({
        channel: request.channel,
        flags: 1,
        sessionId: request.sessionId + 1,
        requestId: request.requestId,
        opcode: request.opcode,
        payload: Uint8Array.from([8]),
      }));
      device.emitInput(responseFor(request, Uint8Array.from([7])));
    };
    await expect(internals(controller).enqueueCommand(
      2, 3, Uint8Array.from([1]), 100,
    )).resolves.toEqual(Uint8Array.from([7]));
  });

  it('surfaces structured device status errors', async () => {
    const controller = new LibampKeyboardController();
    const device = new MockHidDevice();
    wire(controller, device);
    device.onSend = report => device.emitInput(responseFor(decodeFrame(report),
      new Uint8Array(), { status: 7 }));
    await expect(internals(controller).enqueueCommand(2, 4)).rejects.toThrow(
      'AMP status 7',
    );
  });

  it('connect and disconnect register listeners and establish a fresh session boundary', async () => {
    const hid = installMockNavigator();
    const controller = new LibampKeyboardController();
    const device = new MockHidDevice();
    vi.spyOn(controller, 'request').mockResolvedValue();
    await expect(controller.connect(device as unknown as HIDDevice)).resolves.toBe(true);
    expect(device.inputListenerCount).toBe(1);
    expect(hid.disconnectListenerCount).toBe(1);
    expect(internals(controller).sessionId).not.toBe(0);
    await controller.disconnect();
    expect(device.inputListenerCount).toBe(0);
    expect(hid.disconnectListenerCount).toBe(0);
    expect(internals(controller).sessionId).toBe(0);
  });
});
