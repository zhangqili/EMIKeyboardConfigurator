import { afterEach, describe, expect, it, vi } from 'vitest';
import { LibampKeyboardController } from '../src/controllers/libamp_keyboard_controller/controller';
import {
  AdvancedKey,
  CalibrationMode,
  DynamicKeyModTap,
  DynamicKeyMutex,
  DynamicKeyStroke4x4,
  DynamicKeyToggleKey,
  KeyMode,
  RGBBaseConfig,
  RGBConfig,
} from '../src/interface';

const body = () => new Uint8Array(58);

function controllerWithState(): LibampKeyboardController {
  const controller = new LibampKeyboardController();
  controller.advanced_keys = [new AdvancedKey(), new AdvancedKey()];
  controller.rgb_base_config = new RGBBaseConfig();
  controller.rgb_configs = [new RGBConfig(), new RGBConfig()];
  controller.keymap = [[0, 0, 0, 0], [0, 0]];
  controller.dynamic_keys = [];
  controller.macros = [[]];
  return controller;
}

afterEach(() => vi.restoreAllMocks());

describe('LibampKeyboardController Amp v3 body codecs', () => {
  it('decodes two advanced-key items from the fixed body', () => {
    const controller = controllerWithState();
    const packet = body();
    const view = new DataView(packet.buffer);
    packet[0] = 2;
    for (let slot = 0; slot < 2; slot++) {
      const base = 1 + slot * 24;
      view.setUint16(base, slot, true);
      packet[base + 2] = KeyMode.KeyAnalogSpeedMode;
      packet[base + 3] = CalibrationMode.KeyAutoCalibrationNegative;
      view.setUint16(base + 4, 16384 + slot, true);
      view.setUint16(base + 8, 32768 + slot, true);
      view.setUint16(base + 20, 3210 + slot, true);
      view.setUint16(base + 22, 123 + slot, true);
    }

    controller.packet_process_advanced_key(packet);

    expect(controller.advanced_keys[0].config).toMatchObject({
      mode: KeyMode.KeyAnalogSpeedMode,
      calibration_mode: CalibrationMode.KeyAutoCalibrationNegative,
      upper_bound: 3210,
      lower_bound: 123,
    });
    expect(controller.advanced_keys[1].config.trigger_distance).toBeCloseTo(32769 / 65535, 8);
  });

  it('decodes RGB base, indexed RGB items, and a keymap page', () => {
    const controller = controllerWithState();
    const base = body();
    const baseView = new DataView(base.buffer);
    base.set([3, 1, 2, 3, 4, 5, 6]);
    baseView.setUint16(7, 500, true);
    baseView.setUint16(9, 0x2345, true);
    base[11] = 44;
    base[12] = 255;
    controller.packet_process_rgb_base_config(base);
    expect(controller.rgb_base_config).toMatchObject({
      mode: 3,
      rgb: { red: 1, green: 2, blue: 3 },
      secondary_rgb: { red: 4, green: 5, blue: 6 },
      speed: 500,
      direction: 0x2345,
      density: 44,
      brightness: 255,
    });

    const rgb = body();
    const rgbView = new DataView(rgb.buffer);
    rgb[0] = 1;
    rgbView.setUint16(1, 1, true);
    rgb.set([4, 9, 8, 7], 3);
    rgbView.setUint16(7, 1234, true);
    controller.packet_process_rgb_config(rgb);
    expect(controller.rgb_configs[1]).toMatchObject({ mode: 4, rgb: { red: 9, green: 8, blue: 7 }, speed: 1234 });

    const keymap = body();
    const keymapView = new DataView(keymap.buffer);
    keymap[0] = 0;
    keymapView.setUint16(1, 1, true);
    keymap[3] = 2;
    keymapView.setUint16(4, 0xbeef, true);
    keymapView.setUint16(6, 0xcafe, true);
    controller.packet_process_keymap(keymap);
    expect(controller.keymap[0]).toEqual([0, 0xbeef, 0xcafe, 0]);
  });

  it('decodes the native DynamicKey layouts for all dynamic key types', () => {
    const controller = controllerWithState();

    const stroke = body();
    const strokeView = new DataView(stroke.buffer);
    strokeView.setUint16(0, 0, true);
    strokeView.setUint32(2, 1, true);
    [0x101, 0x202, 0x303, 0x404].forEach((value, i) => strokeView.setUint16(6 + i * 2, value, true));
    stroke.set([1, 2, 3, 4], 14);
    strokeView.setUint16(18, 1000, true);
    strokeView.setUint16(20, 2000, true);
    strokeView.setUint16(22, 3000, true);
    strokeView.setUint16(24, 4000, true);
    strokeView.setUint16(26, 12, true);
    controller.packet_process_dynamic_key(stroke);
    expect(controller.dynamic_keys[0]).toBeInstanceOf(DynamicKeyStroke4x4);
    expect(controller.dynamic_keys[0].bindings).toEqual([0x101, 0x202, 0x303, 0x404]);
    expect(controller.dynamic_keys[0].target_keys_location[0].id).toBe(12);

    const modTap = body();
    const modTapView = new DataView(modTap.buffer);
    modTapView.setUint16(0, 1, true);
    modTapView.setUint32(2, 2, true);
    modTapView.setUint16(6, 0x505, true);
    modTapView.setUint16(8, 0x606, true);
    modTapView.setUint32(10, 4321, true);
    modTapView.setUint16(14, 13, true);
    controller.packet_process_dynamic_key(modTap);
    expect(controller.dynamic_keys[1]).toBeInstanceOf(DynamicKeyModTap);
    expect((controller.dynamic_keys[1] as DynamicKeyModTap).duration).toBe(4321);

    const toggle = body();
    const toggleView = new DataView(toggle.buffer);
    toggleView.setUint16(0, 2, true);
    toggleView.setUint32(2, 3, true);
    toggleView.setUint16(6, 0x707, true);
    toggleView.setUint16(8, 14, true);
    controller.packet_process_dynamic_key(toggle);
    expect(controller.dynamic_keys[2]).toBeInstanceOf(DynamicKeyToggleKey);

    const mutex = body();
    const mutexView = new DataView(mutex.buffer);
    mutexView.setUint16(0, 3, true);
    mutexView.setUint32(2, 4, true);
    mutexView.setUint16(6, 0x808, true);
    mutexView.setUint16(8, 0x909, true);
    mutexView.setUint16(10, 15, true);
    mutexView.setUint16(12, 16, true);
    mutex[14] = 4;
    controller.packet_process_dynamic_key(mutex);
    expect(controller.dynamic_keys[3]).toBeInstanceOf(DynamicKeyMutex);
    expect((controller.dynamic_keys[3] as DynamicKeyMutex).mode).toBe(4);
    expect(controller.dynamic_keys[3].target_keys_location.map(location => location.id)).toEqual([15, 16]);
  });

  it('decodes configuration flags and macro actions', () => {
    const controller = controllerWithState();
    const config = body();
    config[0] = 6;
    [1, 0, 1, 1, 0, 1].forEach((value, index) => {
      config[1 + index * 2] = index;
      config[2 + index * 2] = value;
    });
    controller.packet_process_config(config);
    expect(controller.config).toMatchObject({
      debug: true,
      nkro: false,
      winlock: true,
      continuous_poll: true,
      enable_report: false,
      console: true,
    });

    const macro = body();
    const macroView = new DataView(macro.buffer);
    macro[0] = 0;
    macro[1] = 1;
    macroView.setUint32(2, 250, true);
    macroView.setUint16(6, 2, true);
    macroView.setUint16(8, 9, true);
    macro[10] = 1;
    macro[11] = 3;
    macroView.setUint16(12, 0x1234, true);
    controller.packet_process_macro(macro);
    expect(controller.macros[0][2]).toEqual({
      delay: 250,
      event: { key_id: 9, is_virtual: true, event: 3, keycode: 0x1234 },
    });
  });

  it('updates debug state and decodes compact uint16 version metadata', () => {
    const controller = controllerWithState();
    const listener = vi.fn();
    controller.addEventListener('updateDebugData', listener);
    const debug = body();
    const debugView = new DataView(debug.buffer);
    debug[0] = 1;
    debugView.setUint32(1, 123, true);
    debugView.setUint16(5, 0, true);
    debug[7] = 1;
    debug[8] = 1;
    debugView.setUint16(9, 32768, true);
    debugView.setUint16(11, 2222, true);
    debugView.setUint16(13, 2111, true);
    controller.packet_process_debug(debug);
    expect(controller.advanced_keys[0]).toMatchObject({ state: true, report_state: true, raw: 2222, filtered_raw: 2111 });
    expect(listener.mock.calls[0][0].detail).toEqual({ tick: 123, updated_keys: [0] });

    const version = body();
    const info = new TextEncoder().encode('0.1.2-test\0');
    const versionView = new DataView(version.buffer);
    versionView.setUint16(0, 0, true);
    versionView.setUint16(2, 1, true);
    versionView.setUint16(4, 2, true);
    version[6] = info.length;
    version.set(info, 7);
    expect(controller.packet_process_version(version)).toBe(true);
    expect(controller.get_firmware_version()).toEqual({ major: 0, minor: 1, patch: 2, info: '0.1.2-test' });
  });
});
