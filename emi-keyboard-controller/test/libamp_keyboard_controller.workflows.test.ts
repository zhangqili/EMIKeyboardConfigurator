import { afterEach, describe, expect, it, vi } from 'vitest';
import { LibampKeyboardController } from '../src/controllers/libamp_keyboard_controller/controller';
import {
  AdvancedKey,
  DynamicKeyModTap,
  DynamicKeyMutex,
  DynamicKeyStroke4x4,
  DynamicKeyToggleKey,
  KeyLocation,
  KeyboardKeyEvent,
  KeyMode,
  RGBBaseConfig,
  RGBBaseMode,
  RGBConfig,
  RGBMode,
} from '../src/interface';
import {
  decodeFrame,
  flushPromises,
  installMockNavigator,
  makeFrame,
  MockHidDevice,
  responseFor,
} from './support/hid';

type ControllerInternals = { handleInputReport: (event: HIDInputReportEvent) => void };
const internals = (controller: LibampKeyboardController) => controller as unknown as ControllerInternals;

function wireAutoResponder(
  controller: LibampKeyboardController,
  responder: (request: ReturnType<typeof decodeFrame>) => Uint8Array | undefined,
): MockHidDevice {
  const device = new MockHidDevice();
  controller.device = device as unknown as HIDDevice;
  device.opened = true;
  device.addEventListener('inputreport', internals(controller).handleInputReport as EventListener);
  device.onSend = report => {
    const response = responder(decodeFrame(report));
    if (response) device.emitInput(response);
  };
  return device;
}

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('LibampKeyboardController V3 workflows', () => {
  it('encodes standalone typed bodies without mutating cached state', async () => {
    const controller = new LibampKeyboardController();
    controller.advanced_keys = [new AdvancedKey()];
    controller.keymap = [[0xdead]];
    controller.dynamic_keys = [new DynamicKeyStroke4x4()];
    controller.rgb_base_config = new RGBBaseConfig();
    controller.rgb_configs = [new RGBConfig()];
    const sent: ReturnType<typeof decodeFrame>[] = [];
    wireAutoResponder(controller, request => { sent.push(request); return responseFor(request, new Uint8Array(58)); });

    const advanced = new AdvancedKey({ mode: KeyMode.KeyAnalogSpeedMode, activation_value: 0.25, upper_bound: 3210, lower_bound: 123 });
    const dynamic = new DynamicKeyStroke4x4();
    dynamic.bindings = [0x101, 0x202, 0x303, 0x404];
    dynamic.key_control = [1, 2, 3, 4];
    dynamic.target_keys_location = [Object.assign(new KeyLocation(), { id: 9 })];
    const rgbBase = new RGBBaseConfig();
    Object.assign(rgbBase, {
      mode: RGBBaseMode.RgbBaseModeWave,
      rgb: { red: 1, green: 2, blue: 3 },
      secondary_rgb: { red: 4, green: 5, blue: 6 },
      speed: 500,
      direction: 0x12345,
      density: 300,
      brightness: 511,
    });
    const rgb = new RGBConfig();
    Object.assign(rgb, { mode: RGBMode.RgbModeTrigger, rgb: { red: 7, green: 8, blue: 9 }, speed: 1234 });

    await controller.send_advanced_key_packet(2, advanced);
    await controller.send_keymap_packet(3, 10, 3, [0x1001, 0x1002, 0x1003]);
    await controller.send_dynamic_key_packet(4, dynamic);
    await controller.send_rgb_base_packet(rgbBase);
    await controller.send_rgb_packet(5, rgb);

    expect(sent.map(frame => frame.type)).toEqual([1, 2, 5, 3, 4]);
    expect(sent.every(frame => frame.body.length === 58 && frame.status === 0)).toBe(true);

    const advancedView = new DataView(sent[0].body.buffer, sent[0].body.byteOffset);
    expect(sent[0].body[0]).toBe(1);
    expect(advancedView.getUint16(1, true)).toBe(2);
    expect(sent[0].body[3]).toBe(KeyMode.KeyAnalogSpeedMode);
    expect(advancedView.getUint16(5, true)).toBe(Math.trunc(0.25 * 65535));
    expect(advancedView.getUint16(21, true)).toBe(3210);

    const keymapView = new DataView(sent[1].body.buffer, sent[1].body.byteOffset);
    expect([sent[1].body[0], keymapView.getUint16(1, true), sent[1].body[3]]).toEqual([3, 10, 3]);
    expect([0, 1, 2].map(i => keymapView.getUint16(4 + i * 2, true))).toEqual([0x1001, 0x1002, 0x1003]);

    const dynamicView = new DataView(sent[2].body.buffer, sent[2].body.byteOffset);
    expect([dynamicView.getUint16(0, true), dynamicView.getUint32(2, true)]).toEqual([4, 1]);
    expect([0, 1, 2, 3].map(i => dynamicView.getUint16(6 + i * 2, true))).toEqual(dynamic.bindings);
    expect(dynamicView.getUint16(26, true)).toBe(9);
    expect(Array.from(sent[2].body.slice(28)).every(value => value === 0)).toBe(true);

    expect(Array.from(sent[3].body.slice(0, 7))).toEqual([3, 1, 2, 3, 4, 5, 6]);
    const rgbView = new DataView(sent[4].body.buffer, sent[4].body.byteOffset);
    expect([sent[4].body[0], rgbView.getUint16(1, true), sent[4].body[3]]).toEqual([1, 5, RGBMode.RgbModeTrigger]);
    expect(controller.keymap).toEqual([[0xdead]]);
  });

  it('encodes every native DynamicKey variant at its C ABI offsets', async () => {
    const controller = new LibampKeyboardController();
    const sent: ReturnType<typeof decodeFrame>[] = [];
    wireAutoResponder(controller, request => { sent.push(request); return responseFor(request, new Uint8Array(58)); });
    const location = (id: number) => Object.assign(new KeyLocation(), { id });

    const modTap = new DynamicKeyModTap();
    Object.assign(modTap, { bindings: [0x505, 0x606], duration: 4321, target_keys_location: [location(13)] });
    const toggle = new DynamicKeyToggleKey();
    Object.assign(toggle, { bindings: [0x707], target_keys_location: [location(14)] });
    const mutex = new DynamicKeyMutex();
    Object.assign(mutex, { bindings: [0x808, 0x909], mode: 4, target_keys_location: [location(15), location(16)] });

    await controller.send_dynamic_key_packet(1, modTap);
    await controller.send_dynamic_key_packet(2, toggle);
    await controller.send_dynamic_key_packet(3, mutex);

    const modTapView = new DataView(sent[0].body.buffer, sent[0].body.byteOffset);
    expect([modTapView.getUint16(0, true), modTapView.getUint32(2, true)]).toEqual([1, 2]);
    expect([modTapView.getUint16(6, true), modTapView.getUint16(8, true)]).toEqual(modTap.bindings);
    expect([modTapView.getUint32(10, true), modTapView.getUint16(14, true)]).toEqual([4321, 13]);

    const toggleView = new DataView(sent[1].body.buffer, sent[1].body.byteOffset);
    expect([toggleView.getUint16(0, true), toggleView.getUint32(2, true)]).toEqual([2, 3]);
    expect([toggleView.getUint16(6, true), toggleView.getUint16(8, true)]).toEqual([0x707, 14]);

    const mutexView = new DataView(sent[2].body.buffer, sent[2].body.byteOffset);
    expect([mutexView.getUint16(0, true), mutexView.getUint32(2, true)]).toEqual([3, 4]);
    expect([mutexView.getUint16(6, true), mutexView.getUint16(8, true)]).toEqual(mutex.bindings);
    expect([mutexView.getUint16(10, true), mutexView.getUint16(12, true), sent[2].body[14]])
      .toEqual([15, 16, 4]);
  });

  it('rejects oversized keymap pages and exposes device status', async () => {
    const controller = new LibampKeyboardController();
    await expect(controller.send_keymap_packet(0, 0, 2, [1])).rejects.toThrow('does not match');
    await expect(controller.send_keymap_packet(0, 0, 28, Array(28).fill(0))).rejects.toThrow('between 0 and 27');
    wireAutoResponder(controller, request => responseFor(request, new Uint8Array(58), { status: 2 }));
    await expect(controller.send_rgb_packet(0, new RGBConfig())).rejects.toThrow('Device returned status 2');
  });

  it('propagates timeout and disconnect failures', async () => {
    vi.useFakeTimers();
    installMockNavigator();
    const controller = new LibampKeyboardController();
    wireAutoResponder(controller, () => undefined);
    const timedOut = controller.send_rgb_packet(0, new RGBConfig());
    const timeoutCheck = expect(timedOut).rejects.toThrow('Timeout waiting for seq');
    await flushPromises();
    await vi.advanceTimersByTimeAsync(2000);
    await timeoutCheck;
    const disconnected = controller.send_rgb_packet(0, new RGBConfig());
    await flushPromises();
    controller.disconnect();
    await expect(disconnected).rejects.toThrow('Device disconnected abruptly');
  });

  it('batches advanced keys, RGB items, keymap, and macro pages to body capacity', async () => {
    const controller = new LibampKeyboardController();
    controller.advanced_keys = Array.from({ length: 3 }, () => new AdvancedKey());
    controller.rgb_configs = Array.from({ length: 8 }, () => new RGBConfig());
    controller.keymap = [Array.from({ length: 28 }, (_, i) => 0x1000 + i)];
    controller.macros = [[...Array.from({ length: 5 }, (_, i) => ({
      delay: 10 + i,
      event: { key_id: i, is_virtual: false, event: 1, keycode: 0x2000 + i },
    }))]];
    const sent: ReturnType<typeof decodeFrame>[] = [];
    wireAutoResponder(controller, request => { sent.push(request); return responseFor(request, new Uint8Array(58)); });

    await controller.write_advanced_keys();
    await controller.write_rgb_configs();
    await controller.write_keymap();
    await controller.write_macros();

    expect(sent.filter(frame => frame.type === 1).map(frame => frame.body[0])).toEqual([2, 1]);
    expect(sent.filter(frame => frame.type === 4).map(frame => frame.body[0])).toEqual([7, 1]);
    expect(sent.filter(frame => frame.type === 2).map(frame => frame.body[3])).toEqual([27, 1]);
    expect(sent.filter(frame => frame.type === 10).map(frame => frame.body[1])).toEqual([4, 1]);
  });

  it('splits debug requests into five-key bodies and merges updates', async () => {
    const controller = new LibampKeyboardController();
    controller.advanced_keys = Array.from({ length: 6 }, () => new AdvancedKey());
    const sent: ReturnType<typeof decodeFrame>[] = [];
    wireAutoResponder(controller, request => {
      sent.push(request);
      const response = new Uint8Array(58);
      const requestView = new DataView(request.body.buffer, request.body.byteOffset);
      const responseView = new DataView(response.buffer);
      response[0] = request.body[0];
      responseView.setUint32(1, 99, true);
      for (let i = 0; i < request.body[0]; i++) {
        const id = requestView.getUint16(5 + i * 10, true);
        const base = 5 + i * 10;
        responseView.setUint16(base, id, true);
        response[base + 2] = 1;
        responseView.setUint16(base + 4, id + 100, true);
      }
      return responseFor(request, response);
    });
    const updates = vi.fn();
    controller.addEventListener('updateDebugData', updates);
    await controller.request_debug_at([0, 1, 2, 3, 4, 5]);
    expect(sent.map(frame => frame.body[0])).toEqual([5, 1]);
    expect(updates.mock.calls[0][0].detail).toEqual({ tick: 99, updated_keys: [0, 1, 2, 3, 4, 5] });
  });

  it('uploads large objects with Start, 52-byte Payload, and explicit End', async () => {
    const controller = new LibampKeyboardController();
    const sent: ReturnType<typeof decodeFrame>[] = [];
    wireAutoResponder(controller, request => { sent.push(request); return responseFor(request, new Uint8Array(58)); });
    await controller.write_script_source('x'.repeat(52));
    const transfer = sent.filter(frame => frame.code === 4 && frame.type === 12);
    expect(transfer.map(frame => frame.body[0])).toEqual([0, 1, 1, 2]);
    expect(new DataView(transfer[0].body.buffer, transfer[0].body.byteOffset).getUint32(1, true)).toBe(53);
    expect(transfer.slice(1, 3).map(frame => frame.body[5])).toEqual([52, 1]);
  });

  it('downloads large objects using returned offsets and closes with End', async () => {
    const source = new TextEncoder().encode('print(1)\0');
    const controller = new LibampKeyboardController();
    const commands: number[] = [];
    wireAutoResponder(controller, request => {
      commands.push(request.body[0]);
      if (request.body[0] === 0) {
        const response = new Uint8Array(58);
        response[0] = 0;
        new DataView(response.buffer).setUint32(1, source.length, true);
        return responseFor(request, response);
      }
      if (request.body[0] === 1) {
        const response = new Uint8Array(58);
        const offset = new DataView(request.body.buffer, request.body.byteOffset).getUint32(1, true);
        const chunk = source.slice(offset, offset + request.body[5]);
        response[0] = 1;
        new DataView(response.buffer).setUint32(1, offset, true);
        response[5] = chunk.length;
        response.set(chunk, 6);
        return responseFor(request, response);
      }
      return responseFor(request, new Uint8Array(58));
    });
    await controller.read_script_source();
    expect(controller.get_script_source()).toBe('print(1)');
    expect(commands).toEqual([0, 1, 2]);
  });

  it('encodes events directly into PacketEvent', async () => {
    const controller = new LibampKeyboardController();
    const sent: ReturnType<typeof decodeFrame>[] = [];
    wireAutoResponder(controller, request => { sent.push(request); return responseFor(request, new Uint8Array(58)); });
    const event = new KeyboardKeyEvent();
    Object.assign(event, { event: 3, keycode: 0x4567, key_id: 0x1234, is_virtual: true });
    await controller.emit(event, true);
    expect(sent[0]).toMatchObject({ code: 0, type: 0, channel: 0 });
    expect(Array.from(sent[0].body.slice(0, 7))).toEqual([3, 0x67, 0x45, 0x34, 0x12, 1, 1]);
  });

  it('switches profiles through Profile Set and reloads after acknowledgement', async () => {
    vi.useFakeTimers();
    const controller = new LibampKeyboardController();
    const sent: ReturnType<typeof decodeFrame>[] = [];
    wireAutoResponder(controller, request => {
      sent.push(request);
      return responseFor(request, new Uint8Array(58));
    });
    const readData = vi.spyOn(controller, 'read_data').mockResolvedValue();

    await controller.set_profile_index(2);

    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({ code: 1, type: 6, channel: 0 });
    expect(sent[0].body[0]).toBe(2);
    expect(controller.get_profile_index()).toBe(2);

    await vi.advanceTimersByTimeAsync(200);
    expect(readData).toHaveBeenCalledOnce();
  });

  it('restarts save instead of reading when configuration changes', async () => {
    vi.useFakeTimers();
    const controller = new LibampKeyboardController();
    controller.advanced_keys = [];
    controller.rgb_configs = [];
    controller.keymap = [];
    controller.dynamic_keys = [];
    controller.macros = [];
    const sent: ReturnType<typeof decodeFrame>[] = [];
    const readData = vi.spyOn(controller, 'read_data').mockResolvedValue();
    let interrupted = false;
    let device!: MockHidDevice;
    device = wireAutoResponder(controller, request => {
      sent.push(request);
      if (!interrupted && request.code === 1 && request.type === 7) {
        interrupted = true;
        const body = new Uint8Array(58);
        new DataView(body.buffer).setUint16(2, 1, true);
        device.emitInput(makeFrame({ channel: 0, code: 2, type: 0, body }));
      }
      return responseFor(request, new Uint8Array(58));
    });

    const saving = controller.save();
    await flushPromises();
    await vi.advanceTimersByTimeAsync(200);
    await saving;

    expect(sent.filter(frame => frame.code === 1 && frame.type === 7)).toHaveLength(2);
    expect(sent.filter(frame => frame.code === 1 && frame.type === 3)).toHaveLength(1);
    expect(readData).not.toHaveBeenCalled();
  });

  it('stops saving after the configured restart retry count is exhausted', async () => {
    vi.useFakeTimers();
    const controller = new LibampKeyboardController();
    controller.advanced_keys = [];
    controller.rgb_configs = [];
    controller.keymap = [];
    controller.dynamic_keys = [];
    controller.macros = [];
    let configWrites = 0;
    let device!: MockHidDevice;
    device = wireAutoResponder(controller, request => {
      if (request.code === 1 && request.type === 7) {
        configWrites++;
        const body = new Uint8Array(58);
        new DataView(body.buffer).setUint16(2, 1, true);
        device.emitInput(makeFrame({ channel: 0, code: 2, type: 0, body }));
      }
      return responseFor(request, new Uint8Array(58));
    });

    const saving = controller.save();
    const failure = expect(saving).rejects.toThrow('save configuration task exceeded 2 retries');
    await vi.runAllTimersAsync();

    await failure;
    expect(configWrites).toBe(3);
  });
});
