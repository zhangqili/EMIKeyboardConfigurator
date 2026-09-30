import { LibampKeyboardController } from '../libamp_keyboard_controller/controller';
import { IAdvancedKey, IKeyboardController, IRGBConfig, KeyMode, CalibrationMode, RGBMode, Keycode, KeyModifier, AdvancedKey, KeyboardController, DynamicKey, RGBBaseConfig, detectHIDDevice, BootloaderFeature } from '../../interface';
import { detectUSBDevice } from '../../dfu/web-dfu';
import type { USBDevice } from '../../dfu/webusb-types';
import layout from './keyboard_layout.json?raw';

export class Zellia60Controller extends LibampKeyboardController {
    ADVANCED_KEY_NUM: number = 68;
    profile_number:number = 4;

    constructor() {
        super();
        this.device = undefined;
        this.reset_to_default();
        this.feature.bootloader = new BootloaderFeature(true);
        this.feature.bootloader.download = true;
        this.feature.bootloader.upload = true;
        this.feature.bootloader.fetch_from_web = false;
    }

    async detect(silent: boolean = false): Promise<HIDDevice[]> {
        return detectHIDDevice({
            vendorId: 0xFEED,
            productId: 22319,
            usagePage: 0xFF60
            }, silent, "Zellia 60");
    }

    async detect_bootloader(silent: boolean = false): Promise<USBDevice[]> {
        return detectUSBDevice({ vendorId: 0x2E3C, productId: 0xDF11 }, silent);
    }

    get_layout_json(): string {
        return layout;
    }

    get_layout_labels(): string[][] {
        return [
            ["Spilt backspace"],
            ["Spilt left shift"],
            ["Spilt enter"],
            ["7u space bar", "7u spilt space bar"],
        ];
    }


    reset_to_default(): void {
        this.advanced_keys = Array(this.ADVANCED_KEY_NUM).fill(null).map(() => new AdvancedKey({
            mode: KeyMode.KeyAnalogRapidMode,
            calibration_mode: CalibrationMode.KeyAutoCalibrationUndefined,
            activation_value: 0.5,
            deactivation_value: 0.49,
            trigger_distance: 0.08,
            release_distance: 0.08,
            trigger_speed: 0.01,
            release_speed: 0.01,
            upper_deadzone: 0.04,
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
                Array(this.ADVANCED_KEY_NUM).fill(0),
                Array(this.ADVANCED_KEY_NUM).fill(0),
                Array(this.ADVANCED_KEY_NUM).fill(0)
        ];
        this.dynamic_keys = Array(32).fill(null).map(() => (new DynamicKey()));;

    }
}
