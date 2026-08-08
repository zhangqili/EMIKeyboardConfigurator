import { afterEach, describe, expect, it, vi } from 'vitest';
import { LibampKeyboardController } from '../src/controllers/libamp_keyboard_controller/controller';
import {
  AdvancedKey,
  DynamicKeyModTap,
  DynamicKeyMutex,
  DynamicKeyStroke4x4,
  DynamicKeyToggleKey,
  KeyLocation,
  KeyMode,
  MacroAction,
  RGBBaseConfig,
  RGBConfig,
  RGBMode,
} from '../src/interface';

type ControllerInternals = {
  encodeConfigDocument: (profileId: number) => Uint8Array;
  decodeConfigDocument: (document: Uint8Array, profileId: number) => void;
};

const internals = (controller: LibampKeyboardController) =>
  controller as unknown as ControllerInternals;

function location(id: number): KeyLocation {
  return Object.assign(new KeyLocation(), { id });
}

function controllerWithState(): LibampKeyboardController {
  const controller = new LibampKeyboardController();
  controller.feature.rgb_flag = true;
  controller.advanced_keys = [new AdvancedKey(), new AdvancedKey()];
  controller.rgb_base_config = new RGBBaseConfig();
  controller.rgb_configs = [new RGBConfig(), new RGBConfig()];
  controller.keymap = [[1, 2], [3, 4]];
  controller.dynamic_keys = [new DynamicKeyStroke4x4(), new DynamicKeyModTap(),
    new DynamicKeyToggleKey(), new DynamicKeyMutex()];
  controller.dynamic_keys[0].target_keys_location = [location(0)];
  controller.dynamic_keys[1].target_keys_location = [location(0)];
  controller.dynamic_keys[2].target_keys_location = [location(0)];
  controller.dynamic_keys[3].target_keys_location = [location(0), location(1)];
  controller.macros = [[new MacroAction(), new MacroAction()]];
  return controller;
}

afterEach(() => vi.restoreAllMocks());

describe('LibampKeyboardController AMPC document codec', () => {
  it('round-trips general, AdvancedKey, keymap, RGB, DynamicKey, and macro sections', () => {
    const source = controllerWithState();
    source.config.nkro = true;
    source.config.winlock = true;
    source.config.console = true;
    Object.assign(source.advanced_keys[1].config, {
      mode: KeyMode.KeyAnalogSpeedMode,
      activation_value: 0.25,
      trigger_distance: 0.125,
      upper_bound: 3210,
      lower_bound: 123,
    });
    Object.assign(source.rgb_base_config, {
      rgb: { red: 1, green: 2, blue: 3 },
      secondary_rgb: { red: 4, green: 5, blue: 6 },
      speed: 500,
      direction: 0x1234,
      density: 44,
      brightness: 200,
    });
    Object.assign(source.rgb_configs[1], {
      mode: RGBMode.RgbModeTrigger,
      rgb: { red: 7, green: 8, blue: 9 },
      speed: 1234,
    });
    const stroke = source.dynamic_keys[0] as DynamicKeyStroke4x4;
    stroke.bindings = [0x101, 0x202, 0x303, 0x404];
    stroke.key_control = [1, 2, 3, 0];
    stroke.press_begin_distance = 0.2;
    stroke.target_keys_location = [location(7)];
    const modTap = source.dynamic_keys[1] as DynamicKeyModTap;
    modTap.bindings = [0x111, 0x222];
    modTap.duration = 321;
    modTap.target_keys_location = [location(8)];
    source.macros[0][1] = {
      delay: 42,
      event: { key_id: 3, is_virtual: false, event: 1, keycode: 0x1234 },
    };

    const document = internals(source).encodeConfigDocument(2);
    const header = new DataView(document.buffer, document.byteOffset, document.byteLength);
    expect(header.getUint32(0, true)).toBe(0x43504d41);
    expect(header.getUint16(4, true)).toBe(1);
    expect(header.getUint16(6, true)).toBe(2);

    const target = controllerWithState();
    target.config.console = true;
    internals(target).decodeConfigDocument(document, 2);
    expect(target.config).toMatchObject({ nkro: true, winlock: true, console: true });
    expect(target.advanced_keys[1].config).toMatchObject({
      mode: KeyMode.KeyAnalogSpeedMode,
      upper_bound: 3210,
      lower_bound: 123,
    });
    expect(target.advanced_keys[1].config.activation_value).toBeCloseTo(0.25, 4);
    expect(target.keymap).toEqual([[1, 2], [3, 4]]);
    expect(target.rgb_configs[1]).toMatchObject({
      mode: RGBMode.RgbModeTrigger,
      rgb: { red: 7, green: 8, blue: 9 },
      speed: 1234,
    });
    expect((target.dynamic_keys[0] as DynamicKeyStroke4x4).bindings).toEqual(stroke.bindings);
    expect((target.dynamic_keys[1] as DynamicKeyModTap).duration).toBe(321);
    expect(target.macros[0][1]).toEqual(source.macros[0][1]);
  });

  it('skips unknown versioned sections using section_length', () => {
    const controller = controllerWithState();
    const document = internals(controller).encodeConfigDocument(0);
    const unknown = new Uint8Array(11);
    const unknownView = new DataView(unknown.buffer);
    unknownView.setUint16(0, 0x8001, true);
    unknownView.setUint16(2, 99, true);
    unknownView.setUint32(4, 3, true);
    unknown.set([1, 2, 3], 8);
    const extended = new Uint8Array(document.length + unknown.length);
    extended.set(document);
    extended.set(unknown, document.length);
    const view = new DataView(extended.buffer);
    view.setUint32(8, view.getUint32(8, true) + 1, true);
    expect(() => internals(controller).decodeConfigDocument(extended, 0)).not.toThrow();
  });

  it('rejects truncated section payloads before mutating subsequent sections', () => {
    const controller = controllerWithState();
    const document = internals(controller).encodeConfigDocument(0);
    const truncated = document.slice(0, document.length - 1);
    expect(() => internals(controller).decodeConfigDocument(truncated, 0)).toThrow(
      /section|record|document/i,
    );
  });
});
