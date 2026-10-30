import { describe, expect, it } from 'vitest';
import { OholeoKeyboardV2Controller } from '../src/controllers/oholeo_keyboard_v2_controller/controller';
import {
    BEEP_CONFIG_DEFAULT,
    BEEP_FREQUENCY_MAX,
    BeepConfig,
    normalizeBeepConfig,
} from '../src/controllers/oholeo_keyboard_v2_controller/beep';

/**
 * 固件语义（include/beep.h）：
 * - 默认 1 kHz 方波、40 ms、单次；
 * - duty_cycle 是百分比，固件对 <=0（含 NaN）取 0、>=100 取 100；
 * - follow_key 为 true 时 duration 被忽略，为 false 且 duration 为 0 时一直响。
 */
describe('BeepConfig 归一化', () => {
    it('空对象得到固件默认值', () => {
        expect(normalizeBeepConfig({})).toEqual(new BeepConfig(BEEP_CONFIG_DEFAULT));
        expect(new BeepConfig().frequency).toBe(1000);
        expect(new BeepConfig().duty_cycle).toBe(50);
        expect(new BeepConfig().duration).toBe(40);
        expect(new BeepConfig().follow_key).toBe(false);
    });

    it('夹取占空比到 0..100，并保留合法值', () => {
        expect(normalizeBeepConfig({ duty_cycle: -5 }).duty_cycle).toBe(0);
        expect(normalizeBeepConfig({ duty_cycle: 250 }).duty_cycle).toBe(100);
        expect(normalizeBeepConfig({ duty_cycle: 37.5 }).duty_cycle).toBe(37.5);
    });

    it('频率不接受负数，并夹取到上限', () => {
        expect(normalizeBeepConfig({ frequency: -100 }).frequency).toBe(0);
        expect(normalizeBeepConfig({ frequency: BEEP_FREQUENCY_MAX + 1 }).frequency).toBe(BEEP_FREQUENCY_MAX);
        expect(normalizeBeepConfig({ frequency: 2700 }).frequency).toBe(2700);
    });

    it('duration 取整并夹取为非负整数', () => {
        expect(normalizeBeepConfig({ duration: 40.6 }).duration).toBe(41);
        expect(normalizeBeepConfig({ duration: -1 }).duration).toBe(0);
    });

    it('非法数值回退到默认值而不是写坏缓存', () => {
        expect(normalizeBeepConfig({ frequency: NaN }).frequency).toBe(BEEP_CONFIG_DEFAULT.frequency);
        expect(normalizeBeepConfig({ duty_cycle: Infinity }).duty_cycle).toBe(BEEP_CONFIG_DEFAULT.duty_cycle);
        expect(normalizeBeepConfig({ duration: NaN }).duration).toBe(BEEP_CONFIG_DEFAULT.duration);
    });

    it('follow_key 强制成布尔值', () => {
        expect(normalizeBeepConfig({ follow_key: true }).follow_key).toBe(true);
        expect(normalizeBeepConfig({ follow_key: 0 as unknown as boolean }).follow_key).toBe(false);
    });
});

describe('OholeoKeyboardV2Controller 的蜂鸣缓存', () => {
    it('默认等于固件的 BEEP_CONFIG_DEFAULT', () => {
        const controller = new OholeoKeyboardV2Controller();
        expect(controller.get_beep_config()).toEqual(new BeepConfig(BEEP_CONFIG_DEFAULT));
    });

    it('set 之后读到归一化后的值，且内部持有的是新对象（外部改动不会污染缓存）', () => {
        const controller = new OholeoKeyboardV2Controller();
        const input = { frequency: 2700, duty_cycle: 30, duration: 120, follow_key: true };
        controller.set_beep_config(input);
        expect(controller.get_beep_config()).toEqual(input);
        expect(controller.get_beep_config()).not.toBe(input);
        input.frequency = 111;
        expect(controller.get_beep_config().frequency).toBe(2700);
    });

    it('reset_to_default 会把蜂鸣配置一起复位', () => {
        const controller = new OholeoKeyboardV2Controller();
        controller.set_beep_config({ frequency: 500, duty_cycle: 10, duration: 5, follow_key: true });
        controller.reset_to_default();
        expect(controller.get_beep_config()).toEqual(new BeepConfig(BEEP_CONFIG_DEFAULT));
    });
});
