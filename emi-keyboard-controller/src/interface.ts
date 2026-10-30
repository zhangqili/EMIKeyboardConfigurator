
import { detectUSBDevice, type DfuUsbFilter } from './dfu/web-dfu';
import type { USBDevice } from './dfu/webusb-types';
import type { ControllerMenuItem } from './controllerMenu';

export type DeviceInfo = {
  vendorId: number;
  productId: number;
  productName: string;
  protocol?: number;
};

export type Device = DeviceInfo & {
  path: string;
  productName: string;
  interface: number;
};

export type EMIDevice = Device & {
  _device: HIDDevice;
};

// Refers to a device that may or may not have an associated definition but does have a valid protocol version
export type AuthorizedDevice = DeviceInfo & {
  path: string;
  vendorProductId: number;
  protocol: number;
};

export type ConnectedDevice = DeviceInfo & {
  path: string;
  vendorProductId: number;
  protocol: number;
};

export const getEMIPathIdentifier = () =>
  (self.crypto && self.crypto.randomUUID && self.crypto.randomUUID()) ||
  `emi-path:${Math.random()}`;

// Enum for KeyMode
export enum KeyMode {
    KeyDigitalMode = 0,
    KeyAnalogNormalMode = 1,
    KeyAnalogRapidMode = 2,
    KeyAnalogSpeedMode = 3,
}

// Enum for CalibrationMode
export enum CalibrationMode {
    KeyNoCalibration = 0,
    KeyAutoCalibrationPositive = 1,
    KeyAutoCalibrationNegative = 2,
    KeyAutoCalibrationUndefined = 3,
}

export enum RGBBaseMode {
    RgbBaseModeOff = 0,
    RgbBaseModeBlank = 1,
    RgbBaseModeRainbow = 2,
    RgbBaseModeWave = 3,
}

export enum RGBMode {
    RgbModeFixed = 0,
    RgbModeStatic = 1,
    RgbModeCycle = 2,
    RgbModeLinear = 3,
    RgbModeTrigger = 4,
    RgbModeString = 5,
    RgbModeFadingString = 6,
    RgbModeDiamondRipple = 7,
    RgbModeFadingDiamondRipple = 8,
    RgbModeJelly = 9,
    RgbModeBubble = 10,
}

export enum DynamicKeyType{
    DynamicKeyNone = 0,
    DynamicKeyStroke = 1,
    DynamicKeyModTap = 2,
    DynamicKeyToggleKey = 3,
    DynamicKeyMutex = 4,
    DynamicKeyTypeNum = 5,    
}

export class KeyLocation{
    layer:number;
    id:number;
    constructor() {
        this.layer = -1;
        this.id = -1;
    }
}

export interface IDynamicKey {
    type : DynamicKeyType | number;
    target_keys_location : KeyLocation[];
    bindings : number[];
    get_primary_binding() : number;
    set_primary_binding(binding : number) : void;
}

export interface IDynamicKeyStroke4x4 extends IDynamicKey {
    key_control : number[];
    press_begin_distance : number;
    press_fully_distance : number;
    release_begin_distance : number;
    release_fully_distance : number;
}

export interface IDynamicKeyModTap extends IDynamicKey {
    duration : number;
}

export interface IDynamicKeyToggleKey extends IDynamicKey {
}

export enum DynamicKeyMutexMode{
    DKMutexDistancePriority = 0,
    DKMutexLastPriority = 1,
    DKMutexKey1Priority = 2,
    DKMutexKey2Priority = 3,
    DKMutexNeutral = 4,    
}

export interface IDynamicKeyToggleKey extends IDynamicKey {
}

export interface IDynamicKeyMutex extends IDynamicKey {
    mode : (DynamicKeyMutexMode | number);
}

export interface FirmwareVersion {
    major: number;
    minor: number;
    patch: number;
    info: string;
}

export class KeyboardConfig {
    debug : boolean = false;
    nkro : boolean = false;
    winlock : boolean = false;
    continuous_poll : boolean = false;
    enable_report : boolean = true;
    console : boolean = false;
}

export interface IAdvancedKeyConfiguration {
    mode: KeyMode;
    calibration_mode: CalibrationMode;
    activation_value: number;
    deactivation_value: number;
    trigger_distance: number;
    release_distance: number;
    trigger_speed: number;
    release_speed: number;
    upper_deadzone: number;
    lower_deadzone: number;
    upper_bound: number;
    lower_bound: number;
}

export class AdvancedKeyConfiguration implements IAdvancedKeyConfiguration {
    mode: KeyMode;
    calibration_mode: CalibrationMode;
    activation_value: number;
    deactivation_value: number;
    trigger_distance: number;
    release_distance: number;
    trigger_speed: number;
    release_speed: number;
    upper_deadzone: number;
    lower_deadzone: number;
    upper_bound: number;
    lower_bound: number;

    constructor(config: Partial<IAdvancedKeyConfiguration> = {}) {
        this.mode = KeyMode.KeyAnalogRapidMode;
        this.calibration_mode = CalibrationMode.KeyNoCalibration;
        this.activation_value = 0.5;
        this.deactivation_value = 0.49;
        this.trigger_distance = 0.08;
        this.release_distance = 0.08;
        this.trigger_speed = 0.01;
        this.release_speed = 0.01;
        this.upper_deadzone = 0.00;
        this.lower_deadzone = 0.2;
        this.upper_bound = 4096.0;
        this.lower_bound = 0;
        const assign = <K extends keyof IAdvancedKeyConfiguration>(key: K) => {
            const value = config[key];
            if (value !== undefined) {
                (this as any)[key] = value;
            }
        };
        assign('mode');
        assign('calibration_mode');
        assign('activation_value');
        assign('deactivation_value');
        assign('trigger_distance');
        assign('release_distance');
        assign('trigger_speed');
        assign('release_speed');
        assign('upper_deadzone');
        assign('lower_deadzone');
        assign('upper_bound');
        assign('lower_bound');
    }
}

/**
 * 对应固件 key.h 的 Key：只有通断状态，没有模拟量。
 * 带模拟量的键是 AdvancedKey；没有模拟量的键（数量即固件 KEY_NUM，具体对应哪些键由机型决定）
 * 就是 Key，它们在键表里按绝对 id 排列（id = ADVANCED_KEY_NUM + i），与固件 TOTAL_KEY_NUM 一致。
 */
export interface IKey {
    id: number;
    state: boolean;
    report_state: boolean;
    /** 对应固件 AdvancedKey.key 这个"基类视角"：同一个对象，写操作透传。 */
    readonly key: IKey;
    /** 回填固件 unpack 后的 debug 数据项（基类字段：state / report_state）。 */
    applyDebugItem(view: DataView, base: number): void;
}

export class Key implements IKey {
    id: number;
    state: boolean;
    report_state: boolean;

    constructor(id: number = 0) {
        this.id = id;
        this.state = false;
        this.report_state = false;
    }

    /**
     * 对应固件 AdvancedKey.key 这个“基类视角”：同一个对象，写操作透传
     * （等价于 C 里 `&advanced_keys[id].key` 的指针双视图）。
     */
    get key(): IKey {
        return this;
    }

    /**
     * 回填固件 unpack 后的 debug 数据项，对应 packet_fill_debug 对基类字段的处理：
     * item = index(2) state(1) report_state(1) raw(2) filtered_raw(2) value(2)
     */
    applyDebugItem(view: DataView, base: number): void {
        this.state = view.getUint8(base + 2) > 0;
        this.report_state = view.getUint8(base + 3) > 0;
    }
}

// Interface for AdvancedKey
export interface IAdvancedKey extends IKey {
    value: number;
    raw: number;
    filtered_raw: number;
    extremum: number;
    config: IAdvancedKeyConfiguration;
}

export class AdvancedKey extends Key implements IAdvancedKey {
    value: number;
    raw: number;
    filtered_raw: number;
    extremum: number;
    config: AdvancedKeyConfiguration;

    constructor(config: Partial<IAdvancedKeyConfiguration> = {}) {
        super();
        this.value = 0;
        this.raw = 0;
        this.filtered_raw = 0;
        this.extremum = 0;
        this.config = new AdvancedKeyConfiguration(config);
    }

    /** 数字键没有模拟量，这里比基类多回填 raw / filtered_raw / value（对应 IS_ADVANCED_KEY 分支）。 */
    override applyDebugItem(view: DataView, base: number): void {
        super.applyDebugItem(view, base);
        this.raw = view.getUint16(base + 4, true);
        this.filtered_raw = view.getUint16(base + 6, true);
        this.value = view.getUint16(base + 8, true) / 65535;
    }
}

/** 对应固件 advanced_key.h 的 IS_ADVANCED_KEY(key)：判断一个键是否具备模拟量。 */
export function isAdvancedKey(key: IKey | undefined): key is IAdvancedKey {
    return key instanceof AdvancedKey;
}

export function normalizeAdvancedKey(key: Partial<IAdvancedKey> & Partial<IAdvancedKeyConfiguration>): AdvancedKey {
    const normalized = new AdvancedKey(key.config ?? key);
    normalized.id = key.id ?? 0;
    normalized.state = key.state ?? false;
    normalized.report_state = key.report_state ?? false;
    normalized.value = key.value ?? 0;
    normalized.raw = key.raw ?? 0;
    normalized.filtered_raw = key.filtered_raw ?? 0;
    normalized.extremum = key.extremum ?? 0;
    return normalized;
}

export class DynamicKey implements IDynamicKey {
    type: number;
    target_keys_location: KeyLocation[];
    bindings: number[];
    constructor()
    {
        this.type = DynamicKeyType.DynamicKeyNone;
        this.target_keys_location = [];
        this.bindings = Array<number>();
    }
    get_primary_binding(): number {
        return 0;
    }
    set_primary_binding(binding:number): void {
        
    }
}

export class DynamicKeyStroke4x4 implements IDynamicKeyStroke4x4{
    type: number;
    target_keys_location: KeyLocation[];
    bindings: number[];
    key_control: number[];
    press_begin_distance: number;
    press_fully_distance: number;
    release_begin_distance: number;
    release_fully_distance: number;
    constructor()
    {
        this.type = DynamicKeyType.DynamicKeyStroke;
        this.target_keys_location = [];
        this.bindings = [0,0,0,0];
        this.key_control = [0,0,0,0];
        this.press_begin_distance = 0.25;
        this.press_fully_distance = 0.75;
        this.release_begin_distance = 0.75;
        this.release_fully_distance = 0.25;
    }
    get_primary_binding(): number {
        return this.bindings[0];
    }
    set_primary_binding(binding:number): void {
        this.bindings[0] = binding;
    }
}

export class DynamicKeyModTap implements IDynamicKeyModTap {
    type: number;
    target_keys_location: KeyLocation[];
    bindings: number[];
    duration: number;
    constructor()
    {
        this.type = DynamicKeyType.DynamicKeyModTap;
        this.target_keys_location = [];
        this.bindings = [0,0];
        this.duration = 100;
    }
    get_primary_binding(): number {
        return this.bindings[0];
    }
    set_primary_binding(binding: number): void {
        this.bindings[0] = binding;
    }

}

export class DynamicKeyToggleKey implements IDynamicKeyToggleKey {
    type: number;
    target_keys_location: KeyLocation[];
    bindings: number[];
    constructor()
    {
        this.type = DynamicKeyType.DynamicKeyToggleKey;
        this.target_keys_location = [];
        this.bindings = [0];
    }
    get_primary_binding(): number {
        return this.bindings[0];
    }
    set_primary_binding(binding: number): void {
        this.bindings[0] = binding;
    }

}

export class DynamicKeyMutex implements IDynamicKeyMutex {
    bindings: number[];
    mode: number;
    type: number;
    target_keys_location: KeyLocation[];
    is_key2_primary: boolean;
    constructor() 
    {
        this.type = DynamicKeyType.DynamicKeyMutex;
        this.target_keys_location = [];
        this.bindings = [0,0];
        this.mode = DynamicKeyMutexMode.DKMutexDistancePriority;
        this.is_key2_primary = false;
    }
    get_primary_binding(): number {
        if (this.is_key2_primary) {
            return this.bindings[1];
        }
        else
        {
            return this.bindings[0];
        }
    }
    set_primary_binding(binding: number): void {
        if (this.is_key2_primary) {
            this.bindings[1] = binding;
        }
        else
        {
            this.bindings[0] = binding;
        }
        this.is_key2_primary = !this.is_key2_primary;
    }

}

export enum Keycode {
    // Special Keys
    NoEvent = 0x00,
    ErrorOverflow = 0x01,
    PostFail = 0x02,
    ErrorUndefined = 0x03,

    // Alphabet Keys
    A = 0x04,
    B = 0x05,
    C = 0x06,
    D = 0x07,
    E = 0x08,
    F = 0x09,
    G = 0x0a,
    H = 0x0b,
    I = 0x0c,
    J = 0x0d,
    K = 0x0e,
    L = 0x0f,
    M = 0x10,
    N = 0x11,
    O = 0x12,
    P = 0x13,
    Q = 0x14,
    R = 0x15,
    S = 0x16,
    T = 0x17,
    U = 0x18,
    V = 0x19,
    W = 0x1a,
    X = 0x1b,
    Y = 0x1c,
    Z = 0x1d,

    // Numeric Keys
    Key1 = 0x1e, Key2 = 0x1f, Key3 = 0x20, Key4 = 0x21,
    Key5 = 0x22, Key6 = 0x23, Key7 = 0x24, Key8 = 0x25,
    Key9 = 0x26, Key0 = 0x27,

    // Control Keys
    Enter = 0x28, Escape = 0x29, Backspace = 0x2a, Tab = 0x2b,

    // Symbols
    Spacebar = 0x2c, Minus = 0x2d, Equal = 0x2e, LeftBrace = 0x2f, RightBrace = 0x30,
    Backslash = 0x31, NonUsHash = 0x32, Semicolon = 0x33, Apostrophe = 0x34,
    Grave = 0x35, Comma = 0x36, Dot = 0x37, Slash = 0x38,

    // Function Keys
    CapsLock = 0x39, F1 = 0x3a, F2 = 0x3b, F3 = 0x3c, F4 = 0x3d, F5 = 0x3e,
    F6 = 0x3f, F7 = 0x40, F8 = 0x41, F9 = 0x42, F10 = 0x43, F11 = 0x44, F12 = 0x45,
    PrintScreen = 0x46, ScrollLock = 0x47, Pause = 0x48,

    // Navigation Keys
    Insert = 0x49, Home = 0x4a, PageUp = 0x4b, Delete = 0x4c, End = 0x4d,
    PageDown = 0x4e, RightArrow = 0x4f, LeftArrow = 0x50, DownArrow = 0x51, UpArrow = 0x52,

    // Keypad
    NumLock = 0x53, KeypadDivide = 0x54, KeypadMultiply = 0x55, KeypadMinus = 0x56,
    KeypadPlus = 0x57, KeypadEnter = 0x58, Keypad1 = 0x59, Keypad2 = 0x5a, Keypad3 = 0x5b,
    Keypad4 = 0x5c, Keypad5 = 0x5d, Keypad6 = 0x5e, Keypad7 = 0x5f, Keypad8 = 0x60,
    Keypad9 = 0x61, Keypad0 = 0x62, KeypadDot = 0x63,

    // Additional Symbols and Keys
    NonUsBackslash = 0x64, Application = 0x65, Power = 0x66, KeypadEqual = 0x67,

    // Extended Function Keys
    F13 = 0x68, F14 = 0x69, F15 = 0x6a, F16 = 0x6b, F17 = 0x6c, F18 = 0x6d,
    F19 = 0x6e, F20 = 0x6f, F21 = 0x70, F22 = 0x71, F23 = 0x72, F24 = 0x73,

    // Media and System Control Keys
    Execute = 0x74, Help = 0x75, Menu = 0x76, Select = 0x77, Stop = 0x78,
    Again = 0x79, Undo = 0x7a, Cut = 0x7b, Copy = 0x7c, Paste = 0x7d, Find = 0x7e,
    Mute = 0x7f, VolumeUp = 0x80, VolumeDown = 0x81,

    // Locking Keys
    LockingCapsLock = 0x82, LockingNumLock = 0x83, LockingScrollLock = 0x84,

    // International and Language-Specific Keys
    KeypadComma = 0x85, KeypadEqualSign = 0x86, Intl1 = 0x87, Intl2 = 0x88,
    Intl3 = 0x89, Intl4 = 0x8a, Intl5 = 0x8b, Intl6 = 0x8c, Intl7 = 0x8d,
    Intl8 = 0x8e, Intl9 = 0x8f, Lang1 = 0x90, Lang2 = 0x91, Lang3 = 0x92,
    Lang4 = 0x93, Lang5 = 0x94, Lang6 = 0x95, Lang7 = 0x96, Lang8 = 0x97, Lang9 = 0x98,

    // Additional Commands and Editing
    AlternateErase = 0x99, SysReqAttention = 0x9a, Cancel = 0x9b, Clear = 0x9c,
    Prior = 0x9d, Return = 0x9e, Separator = 0x9f, Out = 0xa0, Oper = 0xa1,
    ClearAgain = 0xa2, CrSelProps = 0xa3, ExSel = 0xa4,

    MouseCollection = 0xa5,
    LayerControl = 0xa6,
    DynamicKey = 0xa7,
    ConsumerCollection = 0xa8,
    SystemCollection = 0xa9,
    JoystickCollection = 0xaa,
    MIDICollection = 0xab,
    MIDINote = 0xac,
    MacroCollection = 0xad,
    ScriptCollection = 0xae,
    GamepadCollection = 0xaf,
    KeyUser = 0xFD,
    KeyboardOperation = 0xFE,
    KeyTransparent = 0xFF,
}

export enum KeyModifier {
    // HID report data
    KeyNoModifier = 0,
    KeyLeftCtrl = 0x01,
    KeyLeftShift = 0x02,
    KeyLeftAlt = 0x04,
    KeyLeftGui = 0x08,
    KeyRightCtrl = 0x10,
    KeyRightShift = 0x20,
    KeyRightAlt = 0x40,
    KeyRightGui = 0x80,
}

export enum MouseKeycode {
    MouseLButton = 0,
    MouseRButton = 1,
    MouseMButton = 2,
    MouseForward = 3,
    MouseBack = 4,
    MouseWheelUp = 5,
    MouseWheelDown = 6,
    MouseWheelLeft = 7,
    MouseWheelRight = 8,
    MouseMoveUp = 0x10,
    MouseMoveDown = 0x11,
    MouseMoveLeft = 0x12,
    MouseMoveRight = 0x13,
}
export enum KeyboardKeycode {
    KeyboardReboot = 0,
    KeyboardFactoryReset = 1,
    KeyboardSave = 2,
    KeyboardBootloader = 3,
    KeyboardResetToDefault = 4,
    KeyboardRgbBrightnessUp = 5,
    KeyboardRgbBrightnessDown = 6,
    KeyboardCalibrate = 7,
    KeyboardRecovery = 8,
    KeyboardFormatStorage = 9,
    KeyboardProfile0 = 0x10,
    KeyboardProfile1 = 0x11,
    KeyboardProfile2 = 0x12,
    KeyboardProfile3 = 0x13,
    KeyboardConfigBase = 0x20,
}
export enum KeyboardConfigCode {
    KeyboardConfigDebug = 0,
    KeyboardConfigNkro = 1,
    KeyboardConfigWinlock = 2,
    KeyboardConfigContinousPoll = 3,
    KeyboardConfigEnableReport = 4,
    KeyboardConfigConsole = 5,
    KeyboardConfigNum = 6,
}
export enum LayerControlKeycode {
    LayerMomentary = 0,
    LayerTurnOn = 1,
    LayerTurnOff = 2,
    LayerToggle = 3,
}

export enum JoystickKeycode {
    JoystickButton = 0x00,
    JoystickPositive = 0x01,
    JoystickNegative = 0x02,
    JoystickWhole = 0x03,
    JoystickWholeInvert = 0x07,
}

export enum ConsumerKeycode {
    // 15.5 Display Controls
    ConsumerSnapshot = 0x01,
    ConsumerBrightnessUp = 0x02,
    ConsumerBrightnessDown = 0x03,
    
    // 15.7 Transport Controls
    ConsumerTransportRecord = 0x04,
    ConsumerTransportFastForward = 0x05,
    ConsumerTransportRewind = 0x06,
    ConsumerTransportNextTrack = 0x07,
    ConsumerTransportPrevTrack = 0x08,
    ConsumerTransportStop = 0x09,
    ConsumerTransportEject = 0x0A,
    ConsumerTransportRandomPlay = 0x0B,
    ConsumerTransportStopEject = 0x0C,
    ConsumerTransportPlayPause = 0x0D,
    
    // 15.9.1 Audio Controls - Volume
    ConsumerAudioMute = 0x0E,
    ConsumerAudioVolUp = 0x0F,
    ConsumerAudioVolDown = 0x10,
    
    // 15.15 Application Launch Buttons
    ConsumerAlCcConfig = 0x11,
    ConsumerAlEmail = 0x12,
    ConsumerAlCalculator = 0x13,
    ConsumerAlLocalBrowser = 0x14,
    ConsumerAlLock = 0x15,
    ConsumerAlControlPanel = 0x16,
    ConsumerAlAssistant = 0x17,
    ConsumerAlKeyboardLayout = 0x18,
    
    // 15.16 Generic GUI Application Controls
    ConsumerAcNew = 0x19,
    ConsumerAcOpen = 0x1A,
    ConsumerAcClose = 0x1B,
    ConsumerAcExit = 0x1C,
    ConsumerAcMaximize = 0x1D,
    ConsumerAcMinimize = 0x1E,
    ConsumerAcSave = 0x1F,
    ConsumerAcPrint = 0x20,
    ConsumerAcProperties = 0x21,
    ConsumerAcUndo = 0x22,
    ConsumerAcCopy = 0x23,
    ConsumerAcCut = 0x24,
    ConsumerAcPaste = 0x25,
    ConsumerAcSelectAll = 0x26,
    ConsumerAcFind = 0x27,
    ConsumerAcSearch = 0x28,
    ConsumerAcHome = 0x29,
    ConsumerAcBack = 0x2A,
    ConsumerAcForward = 0x2B,
    ConsumerAcStop = 0x2C,
    ConsumerAcRefresh = 0x2D,
    ConsumerAcBookmarks = 0x2E,
    ConsumerAcNextKeyboardLayoutSelect = 0x2F,
    ConsumerAcDesktopShowAllWindows = 0x30,
    ConsumerAcSoftKeyLeft = 0x31,
};
  

export enum SystemRawKeycode {
    SystemPowerDown           = 0x81,
    SystemSleep               = 0x82,
    SystemWakeUp              = 0x83,
    SystemRestart             = 0x8F,
    SystemDisplayToggleIntExt = 0xB5,
};

export enum MIDIKeycode {
    On = 0x00,
    Off = 0x01,
    Toggle = 0x02,
  
    NoteC0 = 0x03,
    NoteCSharp0 = 0x04,
    NoteD0 = 0x05,
    NoteDSharp0 = 0x06,
    NoteE0 = 0x07,
    NoteF0 = 0x08,
    NoteFSharp0 = 0x09,
    NoteG0 = 0x0A,
    NoteGSharp0 = 0x0B,
    NoteA0 = 0x0C,
    NoteASharp0 = 0x0D,
    NoteB0 = 0x0E,
  
    NoteC1 = 0x0F,
    NoteCSharp1 = 0x10,
    NoteD1 = 0x11,
    NoteDSharp1 = 0x12,
    NoteE1 = 0x13,
    NoteF1 = 0x14,
    NoteFSharp1 = 0x15,
    NoteG1 = 0x16,
    NoteGSharp1 = 0x17,
    NoteA1 = 0x18,
    NoteASharp1 = 0x19,
    NoteB1 = 0x1A,
  
    NoteC2 = 0x1B,
    NoteCSharp2 = 0x1C,
    NoteD2 = 0x1D,
    NoteDSharp2 = 0x1E,
    NoteE2 = 0x1F,
    NoteF2 = 0x20,
    NoteFSharp2 = 0x21,
    NoteG2 = 0x22,
    NoteGSharp2 = 0x23,
    NoteA2 = 0x24,
    NoteASharp2 = 0x25,
    NoteB2 = 0x26,
  
    NoteC3 = 0x27,
    NoteCSharp3 = 0x28,
    NoteD3 = 0x29,
    NoteDSharp3 = 0x2A,
    NoteE3 = 0x2B,
    NoteF3 = 0x2C,
    NoteFSharp3 = 0x2D,
    NoteG3 = 0x2E,
    NoteGSharp3 = 0x2F,
    NoteA3 = 0x30,
    NoteASharp3 = 0x31,
    NoteB3 = 0x32,
  
    NoteC4 = 0x33,
    NoteCSharp4 = 0x34,
    NoteD4 = 0x35,
    NoteDSharp4 = 0x36,
    NoteE4 = 0x37,
    NoteF4 = 0x38,
    NoteFSharp4 = 0x39,
    NoteG4 = 0x3A,
    NoteGSharp4 = 0x3B,
    NoteA4 = 0x3C,
    NoteASharp4 = 0x3D,
    NoteB4 = 0x3E,
  
    NoteC5 = 0x3F,
    NoteCSharp5 = 0x40,
    NoteD5 = 0x41,
    NoteDSharp5 = 0x42,
    NoteE5 = 0x43,
    NoteF5 = 0x44,
    NoteFSharp5 = 0x45,
    NoteG5 = 0x46,
    NoteGSharp5 = 0x47,
    NoteA5 = 0x48,
    NoteASharp5 = 0x49,
    NoteB5 = 0x4A,
  
    OctaveN2 = 0x4B,
    OctaveN1 = 0x4C,
    Octave0 = 0x4D,
    Octave1 = 0x4E,
    Octave2 = 0x4F,
    Octave3 = 0x50,
    Octave4 = 0x51,
    Octave5 = 0x52,
    Octave6 = 0x53,
    Octave7 = 0x54,
    OctaveDown = 0x55,
    OctaveUp = 0x56,
  
    TransposeN6 = 0x57,
    TransposeN5 = 0x58,
    TransposeN4 = 0x59,
    TransposeN3 = 0x5A,
    TransposeN2 = 0x5B,
    TransposeN1 = 0x5C,
    Transpose0 = 0x5D,
    Transpose1 = 0x5E,
    Transpose2 = 0x5F,
    Transpose3 = 0x60,
    Transpose4 = 0x61,
    Transpose5 = 0x62,
    Transpose6 = 0x63,
    TransposeDown = 0x64,
    TransposeUp = 0x65,
  
    Velocity0 = 0x66,
    Velocity1 = 0x67,
    Velocity2 = 0x68,
    Velocity3 = 0x69,
    Velocity4 = 0x6A,
    Velocity5 = 0x6B,
    Velocity6 = 0x6C,
    Velocity7 = 0x6D,
    Velocity8 = 0x6E,
    Velocity9 = 0x6F,
    Velocity10 = 0x70,
    VelocityDown = 0x71,
    VelocityUp = 0x72,
  
    Channel1 = 0x73,
    Channel2 = 0x74,
    Channel3 = 0x75,
    Channel4 = 0x76,
    Channel5 = 0x77,
    Channel6 = 0x78,
    Channel7 = 0x79,
    Channel8 = 0x7A,
    Channel9 = 0x7B,
    Channel10 = 0x7C,
    Channel11 = 0x7D,
    Channel12 = 0x7E,
    Channel13 = 0x7F,
    Channel14 = 0x80,
    Channel15 = 0x81,
    Channel16 = 0x82,
    ChannelDown = 0x83,
    ChannelUp = 0x84,
  
    AllNotesOff = 0x85,
    Sustain = 0x86,
    Portamento = 0x87,
    Sostenuto = 0x88,
    Soft = 0x89,
    Legato = 0x8A,
    Modulation = 0x8B,
    ModulationSpeedDown = 0x8C,
    ModulationSpeedUp = 0x8D,
    PitchBendDown = 0x8E,
    PitchBendUp = 0x8F,
}
  
export enum MacroKeycode {

    MacroEnd                             = 0x0,
    MacroRecordingStart                 = 0x1,
    MacroRecordingStop                  = 0x2,
    MacroRecordingToggle                = 0x3,
    MacroPlayingStartOnce              = 0x4,
    MacroPlayingStartCircularly        = 0x5,
    MacroPlayingStartOnceNoGap       = 0x6,
    MacroPlayingStartCircularlyNoGap = 0x7,
    MacroPlayingStop                    = 0x8,
    MacroPlayingPause                   = 0x9,
    MacroBegin                           = 0xf,
}

export enum ScriptKeycode {
    ScriptWatch,
    ScriptStart,
    ScriptStop,
    ScriptSuspend,
    ScriptRestart,
    ScriptToggle
}

export enum GamepadKeycode {
    GamepadUp,
    GamepadDown,
    GamepadLeft,
    GamepadRight,
    GamepadStart,
    GamepadBack,
    GamepadLS,
    GamepadRS,
    GamepadLB,
    GamepadRB,
    GamepadGuide,
    GamepadUndefined,
    GamepadA,
    GamepadB,
    GamepadX,
    GamepadY,
    GamepadLT,
    GamepadRT,
    GamepadLeftXPositive = 32,
    GamepadLeftXNegaitve = 33,
    GamepadLeftYPositive = 34,
    GamepadLeftYNegaitve = 35,
    GamepadRightXPositive = 36,
    GamepadRightXNegative = 37,
    GamepadRightYPositive = 38,
    GamepadRightYNegative = 39,
    GamepadLTAnalog = 40,
    GamepadRTAnalog = 41,
}

// Generic color interfaces
export interface Srgb {
    red: number;
    green: number;
    blue: number;
}

export enum ScriptLevel {
    Disable = 0x00,
    AOT = 0x01,
    JIT = 0x02,
}

export class BootloaderFeature {
    enable : boolean = false;
    download : boolean = false;
    upload : boolean = false;
    fetch_from_web :boolean = false;

    constructor(enable : boolean)
    {
        this.enable = enable;
    }
}

export interface IFeature {
    advanced_key_flag : boolean;
    rgb_flag : boolean;
    script_level : ScriptLevel;
    polling_rate : number;
    statistics_flag : boolean;
    bootloader : BootloaderFeature;
}

export class Feature implements IFeature {
    script_level: ScriptLevel = ScriptLevel.Disable;
    advanced_key_flag: boolean = false;
    rgb_flag: boolean = false;
    polling_rate: number = 1000;
    statistics_flag: boolean = false;
    bootloader: BootloaderFeature = new BootloaderFeature(false);
}

export type StatisticsCountScope = 'total' | 'boot';

/**
 * Usage statistics reported by the `PACKET_DATA_RECORD` packet.
 *
 * Firmware gates the data behind `RECORD_PERSIST_ENABLE` (total runtime) and
 * `COUNTER_ENABLE` (per-key press counters); a device without those options
 * answers with zeros instead of failing.
 */
export interface IStatistics {
    /** Total powered-on time in milliseconds. */
    runtime: number;
    /** Current boot time in milliseconds, derived from g_keyboard_tick; optional per controller. */
    uptime?: number;
    /** Press counter per key index; the index is the key id used by keymap/debug packets. */
    key_counts: number[];
    /** Press counters since this boot, indexed by physical key id. */
    key_counts_since_boot: number[];
}

export class KeyboardStatistics implements IStatistics {
    runtime: number;
    uptime?: number;
    key_counts: number[];
    key_counts_since_boot: number[];

    constructor(statistics: Partial<IStatistics> = {}) {
        this.runtime = statistics.runtime ?? 0;
        this.uptime = statistics.uptime;
        this.key_counts = statistics.key_counts ? [...statistics.key_counts] : [];
        this.key_counts_since_boot = statistics.key_counts_since_boot
            ? [...statistics.key_counts_since_boot] : [];
    }
}

export function normalizeStatistics(statistics: Partial<IStatistics> & { key_counts?: ArrayLike<number> } = {}): KeyboardStatistics {
    const key_counts: number[] = [];
    if (statistics.key_counts) {
        for (let index = 0; index < statistics.key_counts.length; index++) {
            key_counts.push(Number(statistics.key_counts[index]) || 0);
        }
    }
    return new KeyboardStatistics({
        runtime: Number(statistics.runtime) || 0,
        uptime: statistics.uptime === undefined ? undefined : Number(statistics.uptime) || 0,
        key_counts,
        key_counts_since_boot: statistics.key_counts_since_boot?.map(value => Number(value) || 0) ?? [],
    });
}

/*
 * KLE "layout option"（装配选项）与设备端 64 位字段之间的编解码。
 *
 * 一块键盘的同一个物理位置可能有多种装配（分裂 Backspace、7u 空格…）。kle.Key.labels[8]
 * 用 "<groupId>,<optionId>" 标注变体，KeyboardRender 只绘制 optionId 等于当前选择的那种。
 *
 * 固件侧 PacketLayoutOptions.layout_options 是一个**不透明**的 uint64_t：固件只负责把它
 * 存成文件、读回来，不解释含义。因此位的分配完全由上位机定义，改编码不需要动固件：
 *
 *   - 每 4 bit 表示一个 layout group 的选择，最多 16 组（4 × 16 = 64 bit）
 *   - 组 i 占用 bit [4i, 4i+3]，即最低 4 位是 group 0
 *   - 传输时按小端 64 位整数（与固件的 RISC-V 小端一致）
 *
 * 每组 4 bit 而非 2 bit，是为了避免"某个组出现第 5 个选项"时溢出：现有设备的组最多 4 个
 * 选项，而 16 组的容量远超任何真实键盘（目前观察到的最多 4 组）。
 */

/** 每个 layout group 占用的位数。 */
export const LAYOUT_OPTION_BITS = 4;
/** 64 位字段能容纳的 layout group 数量上限。 */
export const MAX_LAYOUT_GROUPS = 64 / LAYOUT_OPTION_BITS;
/** 单个 group 能表示的最大选项下标。 */
export const MAX_LAYOUT_OPTION_INDEX = (1 << LAYOUT_OPTION_BITS) - 1;

/**
 * 选择器对某个分组能产生的最大选项下标。
 *
 * 单标签分组只提供"非默认"这一个开关（0=默认，1=非默认），多标签分组则从 0 开始枚举。
 * 这条规则必须与 LayoutSubSelector 的 handleClick 保持一致，否则会出现"选得中但存不下"。
 */
export function maxLayoutOptionIndex(labels: readonly string[]): number {
    if (labels.length === 0) return 0;
    return labels.length > 1 ? labels.length - 1 : 1;
}

/** 把每组的选中下标打包成设备端的 64 位字段。 */
export function encodeLayoutOptions(indices: readonly number[]): bigint {
    let value = 0n;
    const groupCount = Math.min(indices.length, MAX_LAYOUT_GROUPS);
    for (let groupId = 0; groupId < groupCount; groupId++) {
        const index = indices[groupId];
        // 非法或越界的一律按"默认装配"落盘，避免把垃圾写进设备。
        const safe = Number.isInteger(index) && index >= 0 && index <= MAX_LAYOUT_OPTION_INDEX ? index : 0;
        value |= BigInt(safe) << BigInt(groupId * LAYOUT_OPTION_BITS);
    }
    return value;
}

/** 从设备端的 64 位字段取出前 groupCount 个分组的原始下标（尚未按标签裁剪）。 */
export function decodeLayoutOptions(value: bigint, groupCount: number): number[] {
    const count = Math.min(Math.max(groupCount, 0), MAX_LAYOUT_GROUPS);
    const mask = BigInt(MAX_LAYOUT_OPTION_INDEX);
    const result: number[] = [];
    for (let groupId = 0; groupId < count; groupId++) {
        result.push(Number((value >> BigInt(groupId * LAYOUT_OPTION_BITS)) & mask));
    }
    return result;
}

/**
 * 按当前布局裁剪设备返回的下标。
 *
 * 设备上的值可能来自另一版固件或另一块板子，因此下标可能超出当前标签能选的范围；
 * 越界的分组退回默认装配（0），而不是渲染出不存在的按键。
 */
export function normalizeLayoutIndices(
    labels: readonly (readonly string[])[] | undefined,
    saved: readonly number[] | undefined,
): number[] {
    if (!labels) return [];
    return labels.map((groupLabels, groupId) => {
        const value = saved?.[groupId];
        if (typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= maxLayoutOptionIndex(groupLabels)) {
            return value;
        }
        return 0;
    });
}

/**
 * 得到一组可直接绑定到选择器的下标。
 *
 * deviceValue 为 null 表示该型号没有设备端存储（或读取失败），此时全部使用默认装配。
 */
export function applyLayoutOptions(
    labels: readonly (readonly string[])[] | undefined,
    deviceValue: bigint | null,
): number[] {
    if (!labels) return [];
    const saved = deviceValue === null ? undefined : decodeLayoutOptions(deviceValue, labels.length);
    return normalizeLayoutIndices(labels, saved);
}


// Interface for RGBConfig
export interface IRGBConfig {
    mode: RGBMode;
    rgb: Srgb;
    speed: number;
}

export interface IRGBBaseConfig {
    mode: RGBBaseMode;
    rgb: Srgb;
    secondary_rgb: Srgb;
    speed: number;
    direction: number;
    density: number;
    brightness: number;
}

export class RGBConfig implements IRGBConfig {
    mode: RGBMode;
    rgb: Srgb;
    speed: number;
    constructor(){
        this.mode = RGBMode.RgbModeLinear;
        this.rgb = {
          red: 163,
          green: 55,
          blue: 252
        };
        this.speed = 20;
    }
}

export class RGBBaseConfig implements IRGBBaseConfig {
    mode: RGBBaseMode;
    rgb: Srgb;
    secondary_rgb: Srgb;
    speed: number;
    direction: number;
    density: number;
    brightness: number;
    constructor(){
        this.mode = RGBBaseMode.RgbBaseModeBlank;
        this.rgb = {
          red: 163,
          green: 55,
          blue: 252
        };
        this.secondary_rgb = {
          red: 0,
          green: 0,
          blue: 0
        };
        this.speed = 20;
        this.direction = 0;
        this.density = 0;
        this.brightness = 255;
    }
}

export interface IKeyboardController{
    detect(silent: boolean): Promise<HIDDevice[]>;
    detect_bootloader(silent: boolean): Promise<USBDevice[]>;
    write(buf: Uint8Array) : number;
    read(buf: Uint8Array) : number ;
    read_timeout( buf: Uint8Array, timeout: number) : number;
    connect(device: HIDDevice) : Promise<boolean>;
    disconnect() : void;
    prase_buffer(buf: Uint8Array) : void;
    get_connection_state() : boolean;
    get_advanced_keys() : IAdvancedKey[];
    set_advanced_keys(keys : IAdvancedKey[]) : void;
    get_keys() : IKey[];
    get_rgb_base_config() : IRGBBaseConfig;
    set_rgb_base_config(config : IRGBBaseConfig) : void;
    get_rgb_configs() : IRGBConfig[];
    set_rgb_configs(configs : IRGBConfig[]) : void;
    get_keymap() : number[][];
    set_keymap(keymap : number[][]) : void;
    get_dynamic_keys(): IDynamicKey[];
    set_dynamic_keys(dynamic_keys: IDynamicKey[]): void;
    get_config(): KeyboardConfig;
    set_config(config: KeyboardConfig): void;
    reset_to_default() : void;
    fetch() : void;
    save() : void;
    flash() : void;
    calibrate() : void;
    system_reset() : void;
    factory_reset() : void;
    format_storage() : void;
    enter_bootloader(): void;
    request_debug_at(ids: number[]) : Promise<void>;
    start_debug() : void;
    stop_debug() : void;
    request_debug() : Promise<void>;
    get_layout_json() : string;
    get_profile_num() : number;
    get_profile_index(): number;
    set_profile_index(index: number) : void;
    get_layout_labels(): string[][];
    /**
     * 设备端保存的布局选项（不透明 64 位，位编码由上位机定义）。
     * 返回 null 表示该型号不支持设备端持久化。
     */
    get_layout_options(): Promise<bigint | null>;
    set_layout_options(options: bigint): Promise<void>;
    get_firmware_version() : FirmwareVersion;
    get_macros(): IMacroAction[][];
    set_macros(macros : IMacroAction[][]) : void;
    get_statistics(): IStatistics;
    set_statistics(statistics: IStatistics): void;
    read_statistics(): Promise<IStatistics>;
    read_statistics_for_scope(scope: StatisticsCountScope): Promise<IStatistics>;
    write_statistics(statistics: IStatistics): Promise<void>;
    reset_statistics(): Promise<void>;
    get_script_source(): string;
    set_script_source(script : string) : void;
    get_script_bytecode(): Uint8Array;
    set_script_bytecode(bytecode : Uint8Array) : void;
    get_readme_markdown() : string;
    get_feature() : IFeature;
    /**
     * 本型号为配置器菜单提供的页面/动作声明。
     *
     * 必须**同步**返回纯数据（不含组件、URL 或可执行字符串），由宿主决定是否显示、
     * 如何排序与用什么图标；型号不提供扩展项时返回空数组。
     */
    get_menu_items() : ControllerMenuItem[];
    emit(event : KeyboardKeyEvent, use_keymap : boolean) : void;
}

export interface IMacroAction {
    delay: number;
    event: KeyboardKeyEvent;
}

export class MacroAction implements IMacroAction {
    delay: number = 0;
    event: KeyboardKeyEvent = new KeyboardKeyEvent();

}

export abstract class KeyboardController implements IKeyboardController, EventTarget{
    device: HIDDevice | undefined;
    /**
     * 对应固件 g_keyboard_advanced_keys：带模拟量的键（含 AdvancedKey 专属的
     * raw / filtered_raw / value / config），下标就是 id。
     */
    advanced_keys!: IAdvancedKey[];
    /**
     * 对应固件 g_keyboard_keys：没有模拟量的数字键（数量即 KEY_NUM，具体对应哪些键由机型决定），
     * 下标 = id - ADVANCED_KEY_NUM，长度 = TOTAL_KEY_NUM - ADVANCED_KEY_NUM。
     */
    keys: Key[] = [];
    /** 按绝对 id 索引的整张键表视图（元素与 advanced_keys / keys 是同一批对象），供 UI 直接 keys[id]。 */
    private key_view: IKey[] = [];
    rgb_base_config!: IRGBBaseConfig;
    rgb_configs!: IRGBConfig[];
    keymap!: number[][];
    dynamic_keys!: IDynamicKey[];
    config_index!: number;
    path : string;
    config : KeyboardConfig;
    statistics : IStatistics = new KeyboardStatistics();
    private listeners: { [key: string]: EventListener[] } = {};

    constructor() {
        this.device = undefined;
        this.config = new KeyboardConfig();
        this.path = getEMIPathIdentifier();
        this.reset_to_default();
    }
    calibrate(): void {
        
    }
    protected get_bootloader_filter(): DfuUsbFilter | undefined {
        return undefined;
    }
    async detect_bootloader(silent: boolean = false): Promise<USBDevice[]> {
        const filter = this.get_bootloader_filter();
        if (!filter) return [];
        return detectUSBDevice(filter, silent);
    }
    enter_bootloader(): void {
        
    }
    get_config(): KeyboardConfig {
        return this.config;
    }
    set_config(config: KeyboardConfig): void {
        this.config = config;
    }
    emit(event : KeyboardKeyEvent, use_keymap : boolean): void {
        
    }
    get_script_source(): string {
        return "";
    }
    set_script_source(script: string): void {
        
    }
    get_script_bytecode(): Uint8Array {
        return new Uint8Array();
    }
    set_script_bytecode(bytecode: Uint8Array): void {
        
    }
    get_readme_markdown(): string {
        return "KeyboardController";
    }
    get_macros(): IMacroAction[][] {
        return [[]];
    }
    set_macros(macros: IMacroAction[][]): void {
        
    }
    get_statistics(): IStatistics {
        return this.statistics;
    }
    set_statistics(statistics: IStatistics): void {
        this.statistics = normalizeStatistics(statistics);
    }
    async read_statistics(): Promise<IStatistics> {
        return this.statistics;
    }
    async read_statistics_for_scope(scope: StatisticsCountScope): Promise<IStatistics> {
        return this.statistics;
    }
    async write_statistics(statistics: IStatistics): Promise<void> {
        this.set_statistics(statistics);
    }
    async reset_statistics(): Promise<void> {
        await this.write_statistics(new KeyboardStatistics({ key_counts: this.get_statistics().key_counts.map(() => 0) }));
    }
    // 添加事件监听
    addEventListener(type: string, listener: EventListener): void {
      if (!this.listeners[type]) {
        this.listeners[type] = [];
      }
      this.listeners[type].push(listener);
    }
  
    // 移除事件监听
    removeEventListener(type: string, listener: EventListener): void {
      const listeners = this.listeners[type];
      if (listeners) {
        const index = listeners.indexOf(listener);
        if (index > -1) {
          listeners.splice(index, 1);
        }
      }
    }
  
    // 触发事件
    dispatchEvent(event: Event): boolean {
      const listeners = this.listeners[event.type];
      if (listeners) {
        for (const listener of listeners) {
          listener(event);
        }
        return true;
      }
      return false;
    }
    
    async detect(silent: boolean = false): Promise<HIDDevice[]>
    {
        return detectHIDDevice({
            vendorId: 0xFFFF,
            productId: 0xFFFF,
            usagePage: 0xFFC0
            }, silent);
    }

    write(buf: Uint8Array) : number
    {
        return 0;
    }
    read(buf: Uint8Array) : number 
    {
        return 0;
    }
    read_timeout( buf: Uint8Array, timeout: number) : number
    {
        return 0;
    }
    async connect(device: HIDDevice) : Promise<boolean>
    {
        return false;
    }
    disconnect() : void
    {

    }
    prase_buffer(buf: Uint8Array) : void
    {
        
    }
    get_connection_state() : boolean
    {
        return false;
    }
    get_advanced_keys(): IAdvancedKey[] {
        return this.advanced_keys;
    }
    set_advanced_keys(keys: IAdvancedKey[]): void {
        const normalizedKeys = keys.map(key => normalizeAdvancedKey(key));
        keys.splice(0, keys.length, ...normalizedKeys);
        this.advanced_keys = keys;
        this.sync_keys();
    }

    /** 对应固件 TOTAL_KEY_NUM：keymap 的列数就是整张键表的长度（模拟键 + 数字键）。 */
    private count_keys(): number {
        const layer = Array.isArray(this.keymap) && Array.isArray(this.keymap[0]) ? this.keymap[0].length : 0;
        return Math.max(layer, this.advanced_keys?.length ?? 0);
    }

    /**
     * 按绝对 id 索引的整张键表，越界取到 `undefined`（对应固件 keyboard_get_key 的边界）。
     * 内部会做一次 O(1) 的新鲜度检查，键表被替换（reset_to_default / 读取设备配置）后自动重建。
     * 返回的是控制器内部的视图数组，元素与 advanced_keys / keys 是同一批对象，**请勿修改数组本身**。
     */
    get_keys(): IKey[] {
        const advanced = this.advanced_keys ?? [];
        const total = this.count_keys();
        const digital_count = Math.max(0, total - advanced.length);
        const tail = digital_count > 0 ? this.keys[digital_count - 1] : advanced[total - 1];
        if (this.key_view.length !== total
            || this.key_view[0] !== advanced[0]
            || this.keys.length !== digital_count
            || this.key_view[total - 1] !== tail) {
            this.sync_keys();
        }
        return this.key_view;
    }

    /**
     * 让键表与 keymap / advanced_keys 对齐：补 id、按 KEY_NUM 增长数字键表、重建 id 索引视图。
     * 对应固件 keyboard.c 里 `g_keyboard_advanced_keys[i].key.id = i` 与
     * `g_keyboard_keys[i].id = ADVANCED_KEY_NUM + i`。
     * 子类在 reset_to_default()、控制器读完设备配置后调用（基类构造期间 keymap 可能还没就绪）。
     */
    protected sync_keys(): void {
        const advanced = this.advanced_keys ?? [];
        advanced.forEach((key, index) => { key.id = index; });
        const total = this.count_keys();
        const digital_count = Math.max(0, total - advanced.length);
        while (this.keys.length < digital_count) {
            this.keys.push(new Key(advanced.length + this.keys.length));
        }
        this.keys.length = digital_count;
        this.keys.forEach((key, index) => { key.id = advanced.length + index; });
        for (let id = 0; id < total; id++) {
            this.key_view[id] = id < advanced.length ? advanced[id] : this.keys[id - advanced.length];
        }
        this.key_view.length = total;
    }

    get_rgb_base_config(): IRGBBaseConfig {
        return this.rgb_base_config;
    }
    set_rgb_base_config(config: IRGBBaseConfig): void {
        this.rgb_base_config = config;
    }
    get_rgb_configs(): IRGBConfig[] {
        return this.rgb_configs;
    }
    set_rgb_configs(configs: IRGBConfig[]): void {
        this.rgb_configs = configs;
    }
    get_keymap(): number[][] {
        return this.keymap;
    }
    set_keymap(keymap: number[][]): void {
        this.keymap = keymap;
    }
    get_dynamic_keys(): IDynamicKey[] {
        return this.dynamic_keys;

    }
    set_dynamic_keys(dynamic_keys: IDynamicKey[]): void {
        this.dynamic_keys = dynamic_keys;
    }
    reset_to_default() : void
    {
        this.advanced_keys = [];
        this.rgb_base_config = new RGBBaseConfig();
        this.rgb_configs = [];
        this.keymap = [];
        this.dynamic_keys = [];
        this.statistics = new KeyboardStatistics();
        this.config_index = 0;
    }
    fetch() : void
    {

    }
    save() : void
    {

    }
    flash() : void
    {

    }
    system_reset() : void
    {

    }
    factory_reset() : void
    {

    }
    format_storage() : void
    {

    }
    request_debug_at(ids: number[]): Promise<void>
    {
        return Promise.resolve();
    }
    start_debug() : void
    {

    }
    stop_debug() : void
    {

    }
    request_debug() : Promise<void>
    {
        return Promise.resolve();
    }
    get_layout_json() : string
    {
        return "[]";
    }
    get_profile_num() : number
    {
        return 0;
    }
    get_profile_index(): number
    {
        return 0;
    }
    set_profile_index(index: number) : void {
        this.config_index = index;
    }
    get_layout_labels(): string[][] {
        return [[]];
    }
    /** 默认型号没有设备端布局选项存储，返回 null 让调用方退化为默认装配。 */
    async get_layout_options(): Promise<bigint | null> {
        return null;
    }
    async set_layout_options(options: bigint): Promise<void> {
        void options;
    }
    get_firmware_version(): FirmwareVersion {
        return { major: 0, minor: 0, patch: 0, info: "" }
    }
    get_feature(): IFeature {
        return new Feature();
    }
    /**
     * 默认没有扩展页面：不实现该方法的型号行为与之前完全一致。
     * 具体型号在 `src/pages/manifest.ts` 里声明描述符后在此返回。
     */
    get_menu_items(): ControllerMenuItem[] {
        return [];
    }
}


export class KeyboardKeyEvent {
    keycode: number = 0;
    event: number = 0;
    is_virtual: boolean = false;
    key_id: number = 0;
    constructor()
    {
    }
}

  export interface HIDFilter {
  vendorId: number;
  productId: number;
  usagePage?: number;
}

/**
 * 通用的 WebHID 设备检测/请求函数
 * @param filter 设备过滤参数 (VID, PID, UsagePage)
 * @param silent 是否为静默模式 (true: 获取已授权列表; false: 弹出浏览器选择框)
 */
export async function detectHIDDevice(
  filter: HIDFilter, 
  silent: boolean = false, 
  nameFilter?: string //
): Promise<HIDDevice[]> {
  const hid = (navigator as any).hid;
  if (!hid) return [];

  if (silent) {
    // 静默模式：获取已授权且在线的设备列表
    const devices = await hid.getDevices();
    return devices.filter((d: any) => {
      // 1. 基本 VID/PID 校验
      if (d.vendorId !== filter.vendorId || d.productId !== filter.productId) {
        return false;
      }
      
      // 2. 如果指定了 UsagePage，则深度匹配 collections
      if (filter.usagePage) {
        const hasUsage = d.collections.some((c: any) => c.usagePage === filter.usagePage);
        if (!hasUsage) return false;
      }
      
      // 注意：某些廉价主控可能没写 productName，所以要做一下判空保护
      if (nameFilter && (!d.productName || !d.productName.includes(nameFilter))) {
        return false;
      }
      
      return true;
    });
  } else {
    // 弹窗模式：请求用户授权新设备
    const devices = await hid.requestDevice({
      filters: [{
        vendorId: filter.vendorId,
        productId: filter.productId,
        usagePage: filter.usagePage
      }]
    });

    // 因为浏览器原生弹窗不支持按名字过滤，如果用户乱点了一个名字不匹配的设备，我们在这里把它剔除
    if (nameFilter) {
      return devices.filter((d: any) => d.productName && d.productName.includes(nameFilter));
    }
    
    return devices;
  }
}
