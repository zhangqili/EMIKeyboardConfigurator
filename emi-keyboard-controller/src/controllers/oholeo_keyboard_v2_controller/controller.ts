import { LibampKeyboardController } from '../libamp_keyboard_controller/controller';
import { IAdvancedKey, IKeyboardController, IRGBConfig, KeyMode, CalibrationMode, RGBMode, Keycode, KeyModifier, AdvancedKey, KeyboardKeycode, LayerControlKeycode, KeyboardController, DynamicKey, DynamicKeyType, DynamicKeyStroke4x4, DynamicKeyModTap, DynamicKeyToggleKey, DynamicKeyMutex, IDynamicKey, IDynamicKeyStroke4x4, IDynamicKeyModTap, IDynamicKeyToggleKey, IDynamicKeyMutex, RGBBaseConfig,ConsumerKeycode, ScriptLevel, MacroAction, detectHIDDevice, ScriptKeycode, BootloaderFeature } from '../../interface';
import { detectUSBDevice } from '../../dfu/web-dfu';
import type { USBDevice } from '../../dfu/webusb-types';

import layout from './keyboard_layout.json?raw';
import markdown from './README.md?raw';

export class OholeoKeyboardV2Controller extends LibampKeyboardController {
    ADVANCED_KEY_NUM: number = 69;
    profile_number:number = 4;

    constructor() {
        super();
        this.device = undefined;
        this.reset_to_default();

        this.feature.rgb_flag = true;
        this.feature.script_level = ScriptLevel.JIT;
        this.feature.polling_rate = 8000;
        // 固件开启 COUNTER_ENABLE 与 RECORD_PERSIST_ENABLE，支持读取使用统计
        this.feature.statistics_flag = true;
        this.feature.bootloader = new BootloaderFeature(true);
        this.feature.bootloader.enable = true;
        this.feature.bootloader.download = true;
        this.feature.bootloader.upload = true;
        this.feature.bootloader.fetch_from_web = false;
    }

    async detect(silent: boolean = false): Promise<HIDDevice[]> {
        return detectHIDDevice({
            vendorId: 0x0d00,
            productId: 0x0721,
            usagePage: 0xFF60
            }, silent);
    }

    async detect_bootloader(silent: boolean = false): Promise<USBDevice[]> {
        return detectUSBDevice({
            vendorId: 0x0d00,
            productId: 0x0720,
        }, silent);
    }

    get_layout_json(): string {
        return layout;
    }
    
    reset_to_default(): void {
        this.advanced_keys = Array(this.ADVANCED_KEY_NUM).fill(null).map(() => new AdvancedKey({
            mode: KeyMode.KeyAnalogNormalMode,
            calibration_mode: CalibrationMode.KeyAutoCalibrationUndefined,
            activation_value: 0.5,
            deactivation_value: 0.49,
            trigger_distance: 0.08,
            release_distance: 0.08,
            trigger_speed: 0.01,
            release_speed: 0.01,
            upper_deadzone: 0.00,
            lower_deadzone: 0.2,
            upper_bound: 2600.0,
            lower_bound: 140.0,
        }));
        this.rgb_base_config = new RGBBaseConfig();
        this.rgb_configs = Array(this.ADVANCED_KEY_NUM).fill(null).map(() => ({
            mode: RGBMode.RgbModeLinear,
            rgb: {
                red: 163,
                green: 55,
                blue: 252,
            },
            speed: 20
        }));
        this.keymap = [
                [
                    Keycode.Escape/*0*/,    Keycode.Key1/*1*/,  Keycode.Key2/*2*/,  Keycode.Key3/*3*/,  Keycode.Key4/*4*/,  Keycode.Key5/*5*/,  Keycode.Key6/*6*/,  Keycode.Key7/*7*/,  Keycode.Key8/*8*/,  Keycode.Key9/*9*/,  Keycode.Key0/*10*/,     Keycode.Minus/*11*/,        Keycode.Equal/*12*/,        Keycode.Backspace/*13*/, Keycode.Grave/*13*/, Keycode.Backspace/*13*/,
                    Keycode.Tab/*14*/,      Keycode.Q/*15*/,    Keycode.W/*16*/,    Keycode.E/*17*/,    Keycode.R/*18*/,    Keycode.T/*19*/,    Keycode.Y/*20*/,    Keycode.U/*21*/,    Keycode.I/*22*/,    Keycode.O/*23*/,    Keycode.P/*24*/,        Keycode.LeftBrace/*25*/,    Keycode.RightBrace/*26*/,   Keycode.Backslash/*27*/,
                    Keycode.CapsLock/*28*/, Keycode.A/*29*/,    Keycode.S/*30*/,    Keycode.D/*31*/,    Keycode.F/*32*/,    Keycode.G/*33*/,    Keycode.H/*34*/,    Keycode.J/*35*/,    Keycode.K/*36*/,    Keycode.L/*37*/,    Keycode.Semicolon/*38*/,Keycode.Apostrophe/*39*/,   Keycode.Enter/*40*/,
                    ((KeyModifier.KeyLeftShift) << 8)/*41*/,    Keycode.Z/*42*/,    Keycode.X/*43*/,    Keycode.C/*44*/,    Keycode.V/*45*/,    Keycode.B/*46*/,    Keycode.N/*47*/,    Keycode.M/*48*/,    Keycode.Comma/*49*/,Keycode.Dot/*50*/,      Keycode.Slash/*51*/,        ((KeyModifier.KeyRightShift) << 8)/*52*/, Keycode.UpArrow/*53*/, Keycode.Delete/*54*/,
                    ((KeyModifier.KeyLeftCtrl) << 8)/*55*/, ((KeyModifier.KeyLeftGui) << 8)/*56*/, ((KeyModifier.KeyLeftAlt) << 8)/*57*/, Keycode.Spacebar/*58*/, ((KeyModifier.KeyRightAlt) << 8)/*59*/,   Keycode.LayerControl | (1<<8) | (LayerControlKeycode.LayerMomentary << 12)/*60*/, Keycode.LeftArrow/*61*/, Keycode.DownArrow/*62*/, Keycode.RightArrow/*63*/,
                    Keycode.Spacebar,Keycode.Spacebar,Keycode.Spacebar,Keycode.Escape,Keycode.ConsumerCollection | ((ConsumerKeycode.ConsumerAudioVolUp) << 8),Keycode.ConsumerCollection | ((ConsumerKeycode.ConsumerAudioVolDown) << 8)
                ],
                [ 
                    Keycode.Grave,          Keycode.F1, Keycode.F2, Keycode.F3, Keycode.F4, Keycode.F5, Keycode.F6, Keycode.F7, Keycode.F8, Keycode.F9, Keycode.F10, Keycode.F11, Keycode.F12, Keycode.Backspace,Keycode.KeyTransparent,Keycode.KeyTransparent,
                    Keycode.KeyTransparent, Keycode.KeyTransparent, Keycode.KeyTransparent, Keycode.KeyTransparent, Keycode.KeyTransparent, Keycode.KeyTransparent, Keycode.KeyTransparent, Keycode.KeyTransparent, Keycode.KeyTransparent, Keycode.KeyTransparent, Keycode.KeyTransparent, Keycode.PrintScreen, Keycode.ScrollLock, Keycode.Pause,
                    Keycode.KeyTransparent, Keycode.KeyTransparent, Keycode.KeyTransparent, Keycode.KeyTransparent, Keycode.KeyTransparent, Keycode.KeyTransparent, Keycode.KeyTransparent, Keycode.KeyTransparent, Keycode.KeyTransparent, Keycode.KeyTransparent, Keycode.KeyTransparent, Keycode.KeyTransparent, Keycode.KeyTransparent,
                    Keycode.KeyTransparent,                         Keycode.KeyTransparent, Keycode.KeyTransparent, Keycode.KeyTransparent, Keycode.KeyTransparent, Keycode.KeyTransparent, Keycode.KeyTransparent, Keycode.KeyTransparent, Keycode.KeyTransparent, Keycode.KeyTransparent, Keycode.KeyTransparent, Keycode.Insert, Keycode.PageUp, Keycode.LayerControl | (2<<8) | (LayerControlKeycode.LayerMomentary << 12),
                    Keycode.KeyTransparent, Keycode.KeyTransparent, Keycode.KeyTransparent, Keycode.KeyTransparent, Keycode.KeyTransparent, Keycode.KeyTransparent, Keycode.Home, Keycode.PageDown, Keycode.End,
                    Keycode.KeyTransparent, Keycode.KeyTransparent, Keycode.KeyTransparent, Keycode.KeyTransparent, Keycode.KeyTransparent, Keycode.KeyTransparent,
                ],
                [ 
                    Keycode.KeyboardOperation | (KeyboardKeycode.KeyboardBootloader << 8),  Keycode.KeyboardOperation | (KeyboardKeycode.KeyboardProfile0 << 8), Keycode.KeyboardOperation | (KeyboardKeycode.KeyboardProfile1 << 8), Keycode.KeyboardOperation | (KeyboardKeycode.KeyboardProfile2 << 8),     Keycode.KeyboardOperation | (KeyboardKeycode.KeyboardProfile3 << 8), Keycode.KeyTransparent,     Keycode.KeyTransparent,         Keycode.KeyTransparent, Keycode.KeyTransparent, Keycode.KeyTransparent, Keycode.KeyTransparent, Keycode.KeyboardOperation | (KeyboardKeycode.KeyboardRgbBrightnessDown << 8), Keycode.KeyboardOperation | (KeyboardKeycode.KeyboardRgbBrightnessUp << 8), Keycode.KeyboardOperation | (KeyboardKeycode.KeyboardResetToDefault << 8),  Keycode.KeyboardOperation | (KeyboardKeycode.KeyboardResetToDefault << 8),  Keycode.KeyboardOperation | (KeyboardKeycode.KeyboardResetToDefault << 8),
                    Keycode.ScriptCollection | (ScriptKeycode.ScriptToggle << 8),                                     Keycode.KeyTransparent,                                 Keycode.KeyTransparent,                                 Keycode.KeyTransparent,                                 Keycode.KeyboardOperation | (KeyboardKeycode.KeyboardReboot << 8),       0xFE | (((2<<6) | (0x20 + 1)) << 8),                                 Keycode.KeyTransparent,     Keycode.KeyTransparent,         Keycode.KeyTransparent, Keycode.KeyTransparent, Keycode.KeyTransparent, Keycode.KeyTransparent, Keycode.KeyTransparent, Keycode.KeyTransparent,
                    Keycode.KeyTransparent,                                Keycode.KeyTransparent,                                 Keycode.KeyboardOperation | (KeyboardKeycode.KeyboardSave << 8),    0xFE | (((2<<6) | (0x20 + 0)) << 8),   Keycode.KeyboardOperation | (KeyboardKeycode.KeyboardFactoryReset << 8),Keycode.KeyTransparent,                                 Keycode.KeyTransparent,     Keycode.KeyTransparent,         Keycode.KeyTransparent, Keycode.KeyTransparent, Keycode.KeyTransparent, Keycode.KeyTransparent, Keycode.KeyTransparent,
                    Keycode.KeyTransparent,                                                                                             Keycode.KeyTransparent,                                 Keycode.KeyTransparent,                                 Keycode.KeyboardOperation | (KeyboardKeycode.KeyboardCalibrate << 8),                                     Keycode.KeyUser | (1 << 8),                             Keycode.KeyUser | (0 << 8), Keycode.KeyUser | (0xFF << 8),  Keycode.KeyTransparent, Keycode.KeyTransparent, Keycode.KeyTransparent, Keycode.KeyTransparent, Keycode.KeyTransparent, Keycode.KeyTransparent, Keycode.KeyTransparent,
                    Keycode.KeyTransparent,                                     0xFE | (((2<<6) | (0x20 + 2)) << 8),                                 Keycode.KeyTransparent,                                 Keycode.KeyTransparent,                                 Keycode.KeyTransparent,                                     Keycode.KeyTransparent,                                 Keycode.KeyTransparent,     Keycode.KeyTransparent,         Keycode.KeyTransparent, 
                    Keycode.KeyTransparent, Keycode.KeyTransparent, Keycode.KeyTransparent, Keycode.KeyTransparent, Keycode.KeyTransparent, Keycode.KeyTransparent,
                ],
                Array(72).fill(Keycode.KeyTransparent),
                Array(72).fill(Keycode.KeyTransparent)
        ];
        this.dynamic_keys = Array(32).fill(null).map(() => (new DynamicKey()));;
        this.macros = Array(4).fill(Array(128).fill(new MacroAction()));
    }
    get_layout_labels(): string[][] {
        return [["Spilt backspace"],["Spilt spacebar"]];
    }

    get_readme_markdown(): string {
        return markdown;
    }
}
