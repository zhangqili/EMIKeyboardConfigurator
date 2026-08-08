import { afterEach, describe, expect, it, vi } from 'vitest';
import { LibampKeyboardController } from '../src/controllers/libamp_keyboard_controller/controller';
import { AdvancedKey, DynamicKey, MacroAction, RGBBaseConfig } from '../src/interface';
import {
  decodeFrame,
  flushPromises,
  makeFrame,
  MockHidDevice,
  responseFor,
} from './support/hid';

type ControllerInternals = {
    sessionId: number;
    capabilities: number;
    handleInputReport: (event: HIDInputReportEvent) => void;
  encodeConfigDocument: (profileId: number) => Uint8Array;
  decodeConfigDocument: (document: Uint8Array, profileId: number) => void;
};

const internals = (controller: LibampKeyboardController) =>
  controller as unknown as ControllerInternals;

const AMP_CAP_OBJECT_CRC32 = 1 << 5;

function crc32(data: Uint8Array): number {
  let crc = 0xffffffff;
  for (const value of data) {
    crc ^= value;
    for (let bit = 0; bit < 8; bit++) {
      crc = (crc >>> 1) ^ ((crc & 1) ? 0xedb88320 : 0);
    }
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function makeController(): LibampKeyboardController {
  const controller = new LibampKeyboardController();
  controller.feature.rgb_flag = false;
  controller.feature.script_level = 0;
  controller.advanced_keys = [new AdvancedKey(), new AdvancedKey()];
  controller.rgb_base_config = new RGBBaseConfig();
  controller.rgb_configs = [];
  controller.keymap = [[1, 2], [3, 4]];
  controller.dynamic_keys = [new DynamicKey()];
  controller.macros = [[new MacroAction()]];
  controller.profile_index = 0;
  return controller;
}

function extendAdvancedRecordTails(document: Uint8Array): Uint8Array {
  const view = new DataView(document.buffer, document.byteOffset, document.byteLength);
  let sectionOffset = 12;
  while (sectionOffset + 8 <= document.length) {
    const type = view.getUint16(sectionOffset, true);
    const sectionLength = view.getUint32(sectionOffset + 4, true);
    const payloadOffset = sectionOffset + 8;
    if (type === 2) {
      const recordSize = view.getUint16(payloadOffset + 2, true);
      const recordCount = view.getUint32(payloadOffset + 4, true);
      const recordsOffset = payloadOffset + 8;
      const oldSectionEnd = payloadOffset + sectionLength;
      const result = new Uint8Array(document.length + recordCount);
      result.set(document.slice(0, recordsOffset));
      let outputOffset = recordsOffset;
      for (let index = 0; index < recordCount; index++) {
        const inputOffset = recordsOffset + index * recordSize;
        result.set(document.slice(inputOffset, inputOffset + recordSize), outputOffset);
        outputOffset += recordSize;
        result[outputOffset++] = 0xa5;
      }
      result.set(document.slice(oldSectionEnd), outputOffset);
      const resultView = new DataView(result.buffer);
      resultView.setUint16(payloadOffset + 2, recordSize + 1, true);
      resultView.setUint32(sectionOffset + 4, sectionLength + recordCount, true);
      return result;
    }
    sectionOffset = payloadOffset + sectionLength;
  }
  throw new Error('Advanced key section not found');
}

class ObjectDevice {
  readonly device = new MockHidDevice();
  object: Uint8Array;
  revision = 7;
  writeChunks = 0;
  openWriteExpectedRevision = -1;
  openWriteCrc32 = -1;
  readCrc32Override: number | undefined;
  readonly openWriteProfileIds: number[] = [];
  switchProfileOnNextOpenWrite: number | undefined;
  private staged = new Uint8Array();
  private readonly readTransaction = 0x1001;
  private readonly writeTransaction = 0x1002;

  constructor(private readonly controller: LibampKeyboardController, object: Uint8Array,
    crc32Enabled = true) {
    this.object = object;
    controller.device = this.device as unknown as HIDDevice;
    this.device.opened = true;
    internals(controller).sessionId = 0x1234;
    internals(controller).capabilities = crc32Enabled ? AMP_CAP_OBJECT_CRC32 : 0;
    this.device.addEventListener('inputreport',
      internals(controller).handleInputReport as EventListener);
    this.device.onSend = report => this.respond(report);
  }

  private respond(report: Uint8Array): void {
    const request = decodeFrame(report);
    const view = new DataView(request.payload.buffer, request.payload.byteOffset,
      request.payload.byteLength);
    if (request.channel !== 2) {
      this.device.emitInput(responseFor(request));
      return;
    }
    if (request.opcode === 1) {
      const payload = new Uint8Array(14);
      const output = new DataView(payload.buffer);
      output.setUint16(0, this.readTransaction, true);
      output.setUint32(2, this.revision, true);
      output.setUint32(6, this.object.length, true);
      output.setUint32(10, this.readCrc32Override ?? crc32(this.object), true);
      this.device.emitInput(responseFor(request, payload));
    } else if (request.opcode === 2) {
      expect(view.getUint16(0, true)).toBe(this.readTransaction);
      const offset = view.getUint32(2, true);
      const length = Math.min(view.getUint16(6, true), this.object.length - offset);
      const payload = new Uint8Array(4 + length);
      new DataView(payload.buffer).setUint32(0, offset, true);
      payload.set(this.object.slice(offset, offset + length), 4);
      this.device.emitInput(responseFor(request, payload));
    } else if (request.opcode === 3 || request.opcode === 7) {
      this.device.emitInput(responseFor(request));
    } else if (request.opcode === 4) {
      this.openWriteProfileIds.push(view.getUint16(2, true));
      this.openWriteExpectedRevision = view.getUint32(4, true);
      this.openWriteCrc32 = view.getUint32(12, true);
      this.staged = new Uint8Array(view.getUint32(8, true));
      const payload = new Uint8Array(2);
      new DataView(payload.buffer).setUint16(0, this.writeTransaction, true);
      if (this.switchProfileOnNextOpenWrite !== undefined) {
        const profilePayload = new Uint8Array(7);
        const profileView = new DataView(profilePayload.buffer);
        profileView.setUint16(0, this.switchProfileOnNextOpenWrite, true);
        profileView.setUint32(2, 9, true);
        profilePayload[6] = 1;
        this.switchProfileOnNextOpenWrite = undefined;
        this.device.emitInput(makeFrame({
          channel: 1,
          flags: 2,
          sessionId: request.sessionId,
          requestId: 0,
          opcode: 0x8001,
          payload: profilePayload,
        }));
      }
      this.device.emitInput(responseFor(request, payload));
    } else if (request.opcode === 5) {
      expect(view.getUint16(0, true)).toBe(this.writeTransaction);
      const offset = view.getUint32(2, true);
      this.staged.set(request.payload.slice(6), offset);
      this.writeChunks++;
      this.device.emitInput(responseFor(request));
    } else if (request.opcode === 6) {
      expect(view.getUint16(0, true)).toBe(this.writeTransaction);
      this.object = this.staged;
      this.revision++;
      const payload = new Uint8Array(4);
      new DataView(payload.buffer).setUint32(0, this.revision, true);
      this.device.emitInput(responseFor(request, payload));
    }
  }
}

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('LibampKeyboardController transactional workflows', () => {
  it('reads one immutable config object snapshot and applies the AMPC document', async () => {
    const source = makeController();
    source.keymap = [[0x1111, 0x2222], [0x3333, 0x4444]];
    source.config.nkro = true;
    const document = internals(source).encodeConfigDocument(0);

    const target = makeController();
    const transport = new ObjectDevice(target, document);
    await target.read_data(false);
    expect(target.keymap).toEqual(source.keymap);
    expect(target.config.nkro).toBe(true);
    expect(transport.device.sentReports.map(report => decodeFrame(report).opcode))
      .toEqual(expect.arrayContaining([1, 2, 3]));
  });

  it('uses Object CRC32 only when the device advertises the capability', async () => {
    const source = makeController();
    const document = internals(source).encodeConfigDocument(0);

    const checked = makeController();
    const checkedTransport = new ObjectDevice(checked, document);
    checkedTransport.readCrc32Override = 0;
    await expect(checked.read_data(false)).rejects.toThrow('Object CRC32 mismatch');

    const unchecked = makeController();
    const uncheckedTransport = new ObjectDevice(unchecked, document, false);
    uncheckedTransport.readCrc32Override = 0;
    await unchecked.read_data(false);
    await unchecked.save();
    expect(uncheckedTransport.openWriteCrc32).toBe(0);
  });

  it('decodes known record prefixes and skips appended record fields', () => {
    const source = makeController();
    source.advanced_keys[0].config.upper_bound = 3210;
    const extended = extendAdvancedRecordTails(
      internals(source).encodeConfigDocument(0),
    );
    const target = makeController();
    internals(target).decodeConfigDocument(extended, 0);
    expect(target.advanced_keys[0].config.upper_bound).toBe(3210);
  });

  it('saves a complete document through OPEN_WRITE, chunked WRITE, and COMMIT', async () => {
    const controller = makeController();
    const initial = internals(controller).encodeConfigDocument(0);
    const transport = new ObjectDevice(controller, initial);
    await controller.read_data(false);
    controller.keymap[1][1] = 0x7777;
    await controller.save();
    expect(transport.openWriteExpectedRevision).toBe(7);
    expect(transport.openWriteCrc32).toBe(crc32(transport.object));
    expect(transport.writeChunks).toBeGreaterThan(1);
    expect(new DataView(transport.object.buffer).getUint32(0, true)).toBe(0x43504d41);

    const decoded = makeController();
    internals(decoded).decodeConfigDocument(transport.object, 0);
    expect(decoded.keymap[1][1]).toBe(0x7777);
  });

  it('keeps the original save target and reloads after a profile switch', async () => {
    vi.useFakeTimers();
    const controller = makeController();
    const initial = internals(controller).encodeConfigDocument(0);
    const transport = new ObjectDevice(controller, initial);
    await controller.read_data(false);
    const reload = vi.spyOn(controller as any, 'runReload').mockResolvedValue(undefined);
    transport.switchProfileOnNextOpenWrite = 1;

    const saving = controller.save();
    await vi.advanceTimersByTimeAsync(1000);
    await saving;
    await vi.advanceTimersByTimeAsync(100);

    expect(controller.profile_index).toBe(1);
    expect(transport.openWriteProfileIds.length).toBeGreaterThanOrEqual(2);
    expect(transport.openWriteProfileIds.every(profile => profile === 0)).toBe(true);
    expect(reload).toHaveBeenCalledOnce();
  });

  it('restarts a read task when an active-profile event arrives mid-task', async () => {
    vi.useFakeTimers();
    const controller = makeController();
    const device = new MockHidDevice();
    controller.device = device as unknown as HIDDevice;
    device.opened = true;
    internals(controller).sessionId = 0x1234;
    device.addEventListener('inputreport',
      internals(controller).handleInputReport as EventListener);
    const read = vi.spyOn(controller, 'read_data').mockResolvedValue();
    const payload = new Uint8Array(7);
    const view = new DataView(payload.buffer);
    view.setUint16(0, 2, true);
    view.setUint32(2, 10, true);
    payload[6] = 1;
    device.emitInput(makeFrame({
      channel: 1,
      flags: 2,
      sessionId: 0x1234,
      requestId: 0,
      opcode: 0x8001,
      payload,
    }));
    await vi.runAllTimersAsync();
    await flushPromises();
    expect(controller.profile_index).toBe(2);
    expect(read).toHaveBeenCalledOnce();
  });

  it('dispatches sequence-prefixed console and debug stream events', () => {
    const controller = makeController();
    const device = new MockHidDevice();
    controller.device = device as unknown as HIDDevice;
    device.opened = true;
    internals(controller).sessionId = 0x1234;
    device.addEventListener('inputreport',
      internals(controller).handleInputReport as EventListener);
    const consoleListener = vi.fn();
    const debugListener = vi.fn();
    controller.addEventListener('consoleData', consoleListener);
    controller.addEventListener('updateDebugData', debugListener);

    const consolePayload = new Uint8Array(6);
    new DataView(consolePayload.buffer).setUint32(0, 5, true);
    consolePayload.set(new TextEncoder().encode('ok'), 4);
    device.emitInput(makeFrame({ channel: 4, flags: 2, sessionId: 0x1234,
      requestId: 0, opcode: 0x8001, payload: consolePayload }));

    const debugPayload = new Uint8Array(19);
    const debugView = new DataView(debugPayload.buffer);
    debugView.setUint32(0, 6, true);
    debugView.setUint32(4, 1234, true);
    debugPayload[8] = 1;
    debugView.setUint16(9, 1, true);
    debugPayload[11] = 1;
    debugView.setUint16(13, 32768, true);
    debugView.setUint16(15, 222, true);
    debugView.setUint16(17, 200, true);
    device.emitInput(makeFrame({ channel: 3, flags: 2, sessionId: 0x1234,
      requestId: 0, opcode: 0x8001, payload: debugPayload }));

    expect((consoleListener.mock.calls[0][0] as CustomEvent).detail.text).toBe('ok');
    expect(controller.advanced_keys[1].raw).toBe(222);
    expect((debugListener.mock.calls[0][0] as CustomEvent).detail.tick).toBe(1234);
  });
});
