import { LibampKeyboardController } from '../libamp_keyboard_controller/controller';
import { IAdvancedKey, IKeyboardController, IRGBConfig, KeyMode, CalibrationMode, RGBMode, Keycode, KeyModifier, AdvancedKey, KeyboardKeycode, LayerControlKeycode, KeyboardController, DynamicKey, DynamicKeyType, DynamicKeyStroke4x4, DynamicKeyModTap, DynamicKeyToggleKey, DynamicKeyMutex, IDynamicKey, IDynamicKeyStroke4x4, IDynamicKeyModTap, IDynamicKeyToggleKey, IDynamicKeyMutex, RGBBaseConfig,ConsumerKeycode, ScriptLevel, MacroAction, detectHIDDevice, ScriptKeycode, BootloaderFeature } from '../../interface';
import { detectUSBDevice } from '../../dfu/web-dfu';
import type { USBDevice } from '../../dfu/webusb-types';
import type { ControllerMenuItem } from '../../controllerMenu';
import { OHOLEO_V2_PAGES } from './menuManifest';
import { BeepConfig, normalizeBeepConfig, encodeBeepPacket, decodeBeepPacket, USER_BEEP_SET_CONFIG, USER_BEEP_GET_CONFIG } from './beep';
import type { IBeepConfig } from './beep';

import layout from './keyboard_layout.json?raw';
import markdown from './README.md?raw';

export class OholeoKeyboardV2Controller extends LibampKeyboardController {
    ADVANCED_KEY_NUM: number = 69;
    profile_number:number = 4;
    /** 本地编辑缓存；页面自动调用 apply_beep_config() 应用到设备，重启恢复默认。 */
    beep_config: BeepConfig = new BeepConfig();
    private beepDevice: HIDDevice | undefined;
    private beepGeneration = 0;
    private beepNextId = 1;
    private beepQueue: Promise<void> = Promise.resolve();
    private beepPending?: {
        type: number;
        id: number;
        generation: number;
        resolve: (config: BeepConfig) => void;
        reject: (error: Error) => void;
        timer: ReturnType<typeof setTimeout>;
    };

    private handleBeepReport = (event: HIDInputReportEvent): void => {
        const packet = new Uint8Array(event.data.buffer, event.data.byteOffset, event.data.byteLength);
        const pending = this.beepPending;
        if (!pending || pending.generation !== this.beepGeneration ||
            packet[0] !== 0xFF || packet[1] !== pending.type || packet[2] !== pending.id) return;
        const config = decodeBeepPacket(packet);
        if (!config) return;
        clearTimeout(pending.timer);
        this.beepPending = undefined;
        this.beep_config = config;
        pending.resolve(new BeepConfig(config));
    };

    override async connect(device: HIDDevice): Promise<boolean> {
        this.disconnect();
        const generation = this.beepGeneration;
        const connected = await super.connect(device);
        if (generation !== this.beepGeneration) return false;
        if (connected && this.device === device) {
            this.beepDevice = device;
            device.addEventListener('inputreport', this.handleBeepReport);
        }
        return connected;
    }

    override disconnect(): void {
        this.beepGeneration++;
        this.beepDevice?.removeEventListener('inputreport', this.handleBeepReport);
        this.beepDevice = undefined;
        if (this.beepPending) {
            clearTimeout(this.beepPending.timer);
            this.beepPending.reject(new Error('Device disconnected'));
            this.beepPending = undefined;
        }
        // Old queued requests retain their generation and fail before sending.
        this.beepQueue = Promise.resolve();
        super.disconnect();
    }

    private requestBeepConfig(type: number, config?: IBeepConfig): Promise<BeepConfig> {
        const generation = this.beepGeneration;
        const device = this.beepDevice;
        const snapshot = config ? normalizeBeepConfig(config) : undefined;
        const request = this.beepQueue.then(() => {
            if (!device || device !== this.device || !device.opened || generation !== this.beepGeneration) {
                throw new Error('Device is not connected');
            }
            const id = this.beepNextId;
            this.beepNextId = id === 255 ? 1 : id + 1;
            const packet = encodeBeepPacket(type, id, snapshot);
            return new Promise<BeepConfig>((resolve, reject) => {
                const fail = (error: Error): void => {
                    if (this.beepPending?.generation === generation && this.beepPending.id === id) {
                        clearTimeout(this.beepPending.timer);
                        this.beepPending = undefined;
                        reject(error);
                    }
                };
                const timer = setTimeout(() => fail(new Error('Buzzer configuration request timed out')), 1000);
                this.beepPending = { type, id, generation, resolve, reject, timer };
                try {
                    void device.sendReport(0, packet as BufferSource).catch(error => {
                        fail(error instanceof Error ? error : new Error(String(error)));
                    });
                } catch (error) {
                    fail(error instanceof Error ? error : new Error(String(error)));
                }
            });
        });
        this.beepQueue = request.then(() => undefined, () => undefined);
        return request;
    }

    /** 读取设备当前的全局按键蜂鸣配置。 */
    read_beep_config(): Promise<BeepConfig> {
        return this.requestBeepConfig(USER_BEEP_GET_CONFIG);
    }

    /** 应用参数快照到运行时，不改变使能开关、不写入 Flash。 */
    apply_beep_config(config: IBeepConfig = this.beep_config): Promise<BeepConfig> {
        return this.requestBeepConfig(USER_BEEP_SET_CONFIG, config);
    }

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
        this.beep_config = new BeepConfig();
    }
    get_layout_labels(): string[][] {
        return [["Spilt backspace"],["Spilt spacebar"]];
    }

    /** 为配置器提供本型号的扩展页面（声明在本目录 menuManifest.ts，实现在本目录 pages/ 下）。 */
    override get_menu_items(): ControllerMenuItem[] {
        return OHOLEO_V2_PAGES;
    }

    /** 获取本地编辑缓存；读取设备请用 read_beep_config()。 */
    get_beep_config(): IBeepConfig {
        return this.beep_config;
    }

    /** 写入本地编辑缓存；页面监听参数变化后自动下发。 */
    set_beep_config(config: IBeepConfig): void {
        this.beep_config = normalizeBeepConfig(config);
    }

    get_readme_markdown(): string {
        return markdown;
    }
}
