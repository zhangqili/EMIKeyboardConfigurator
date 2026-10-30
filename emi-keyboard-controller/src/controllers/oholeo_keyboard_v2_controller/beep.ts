/*
 * 对应固件 `include/beep.h` 的 `BeepConfig`：按键触发的蜂鸣行为。
 *
 * 固件侧整块键盘共用一份配置（`beep_set_key_config()`），
 * 默认值是 BEEP_CONFIG_DEFAULT = { 1000 Hz, 50 %, 40 ms, follow_key = false }。
 *
 * 页面编辑更新本地缓存，并自动下发运行时配置。
 * 重启恢复默认，现有 save()/Flash 保存不包含该配置。
 */

/** 与固件 BeepConfig 字段一一对应。 */
export interface IBeepConfig {
    /** 音调频率，Hz。0 表示不发声（固件里 beep_play_tone(0) 等价于静音）。 */
    frequency: number;
    /** PWM 占空比，百分比 0..100；50 为方波。 */
    duty_cycle: number;
    /** 持续时间，毫秒；follow_key 为 true 时被忽略，为 0 时一直响到被其它发声取代。 */
    duration: number;
    /** true：跟随按键（按下响、松开最后一把键后停）；false：单次响 duration 毫秒，松开无影响。 */
    follow_key: boolean;
}

/** 固件里的 BEEP_CONFIG_DEFAULT：1 kHz 方波、40 ms、单次。 */
export const BEEP_CONFIG_DEFAULT: Readonly<IBeepConfig> = Object.freeze({
    frequency: 1000,
    duty_cycle: 50,
    duration: 40,
    follow_key: false,
});

/**
 * 频率上限。固件本身不做上限夹取，但 PWM 的可用周期与蜂鸣器（约 2.7 kHz 谐振）
 * 都远低于这个值；下限方面固件会把低频夹到 PWM 能表达的最低频率（约 9.5 Hz）。
 */
export const BEEP_FREQUENCY_MAX = 20000;
/** 占空比上限，与固件 beep_key_duty() 的语义一致（<=0 → 0，>=100 → 100）。 */
export const BEEP_DUTY_MAX = 100;
/** duration 在固件里是 uint32 毫秒；这里只保证非负整数，界面另外给软上限。 */
export const BEEP_DURATION_MAX = 0xFFFFFFFF;

function clamp(value: number, min: number, max: number): number {
    return Math.min(Math.max(value, min), max);
}

/** 缺省/非法值回退到 fallback，其余按 [min, max] 夹取（NaN、Infinity 也走回退）。 */
function sanitize(value: number | undefined, fallback: number, min: number, max: number): number {
    if (value === undefined || !Number.isFinite(value)) return fallback;
    return clamp(value, min, max);
}

export class BeepConfig implements IBeepConfig {
    frequency: number;
    duty_cycle: number;
    duration: number;
    follow_key: boolean;

    constructor(config: Partial<IBeepConfig> = {}) {
        this.frequency = sanitize(config.frequency, BEEP_CONFIG_DEFAULT.frequency, 0, BEEP_FREQUENCY_MAX);
        this.duty_cycle = sanitize(config.duty_cycle, BEEP_CONFIG_DEFAULT.duty_cycle, 0, BEEP_DUTY_MAX);
        this.duration = Math.round(sanitize(config.duration, BEEP_CONFIG_DEFAULT.duration, 0, BEEP_DURATION_MAX));
        this.follow_key = Boolean(config.follow_key ?? BEEP_CONFIG_DEFAULT.follow_key);
    }
}

/** 把任意来源（界面、导入的 JSON）的蜂鸣配置归一化成合法值。 */
export function normalizeBeepConfig(config: Partial<IBeepConfig>): BeepConfig {
    return new BeepConfig(config);
}

/** Oholeo V2 private USER commands; audio keeps types 0x00..0x02. */
export const USER_BEEP_SET_CONFIG = 0x10;
export const USER_BEEP_GET_CONFIG = 0x11;

export function encodeBeepPacket(type: number, id: number, config?: IBeepConfig): Uint8Array {
    const packet = new Uint8Array(64);
    packet[0] = 0xFF;
    packet[1] = type;
    packet[2] = id;
    if (config) {
        const view = new DataView(packet.buffer);
        view.setFloat32(3, config.frequency, true);
        view.setFloat32(7, config.duty_cycle, true);
        view.setUint32(11, config.duration, true);
        packet[15] = config.follow_key ? 1 : 0;
    }
    return packet;
}

/** Reject malformed responses rather than sanitizing them into plausible defaults. */
export function decodeBeepPacket(packet: Uint8Array): BeepConfig | null {
    if (packet.length !== 64 || packet[0] !== 0xFF ||
        (packet[1] !== USER_BEEP_SET_CONFIG && packet[1] !== USER_BEEP_GET_CONFIG) ||
        packet[2] === 0 || packet[15] > 1) return null;
    const view = new DataView(packet.buffer, packet.byteOffset, packet.byteLength);
    const frequency = view.getFloat32(3, true);
    const duty_cycle = view.getFloat32(7, true);
    if (!Number.isFinite(frequency) || frequency < 0 || frequency > BEEP_FREQUENCY_MAX ||
        !Number.isFinite(duty_cycle) || duty_cycle < 0 || duty_cycle > BEEP_DUTY_MAX) return null;
    return new BeepConfig({ frequency, duty_cycle, duration: view.getUint32(11, true), follow_key: packet[15] === 1 });
}
