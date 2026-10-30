// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { flushPromises, mount } from '@vue/test-utils';
import { nextTick, ref } from 'vue';
import BeepPanel from '../src/controllers/oholeo_keyboard_v2_controller/pages/beep/BeepPanel.vue';
import type { DevicePageContext } from '../src/devicePage';
import type { OholeoKeyboardV2Controller } from '../src/controllers/oholeo_keyboard_v2_controller/controller';
import type { IBeepConfig } from '../src/controllers/oholeo_keyboard_v2_controller/beep';

/** 页面只用得到 locale / message，其余宿主能力用空实现占位。 */
function fakeContext(): DevicePageContext {
    return {
        locale: ref('zh'),
        state: { isConnected: ref(false), isReady: ref(false) },
        message: { info: vi.fn(), success: vi.fn(), warning: vi.fn(), error: vi.fn() },
        setHooks() {},
    } as unknown as DevicePageContext;
}

function mountPanel(initial: IBeepConfig, options: {
    connected?: boolean;
    demo?: boolean;
    read?: () => Promise<IBeepConfig>;
    apply?: (config: IBeepConfig) => Promise<IBeepConfig>;
} = {}) {
    let stored: IBeepConfig = { ...initial };
    const setBeepConfig = vi.fn((config: IBeepConfig) => { stored = { ...config }; });
    const ctx = fakeContext();
    ctx.state.isConnected.value = Boolean(options.connected);
    ctx.state.isReady.value = Boolean(options.connected);
    const readBeepConfig = vi.fn(options.read ?? (async () => ({ ...stored })));
    const applyBeepConfig = vi.fn(options.apply ?? (async (config: IBeepConfig) => ({ ...config })));
    const controller = {
        get_beep_config: () => ({ ...stored }),
        set_beep_config: setBeepConfig,
        read_beep_config: readBeepConfig,
        apply_beep_config: applyBeepConfig,
    } as unknown as OholeoKeyboardV2Controller;
    const wrapper = mount(BeepPanel, { props: { controller, deviceName: 'Oholeo Keyboard V2', ctx, isDemo: options.demo } });
    return { wrapper, setBeepConfig, readBeepConfig, applyBeepConfig, ctx, stored: () => stored };
}

/** 逐字输入，模拟真人打字。 */
async function type(input: HTMLInputElement, text: string, clear = false): Promise<void> {
    if (clear) input.value = '';
    for (const char of text) {
        input.value += char;
        input.dispatchEvent(new Event('input', { bubbles: true }));
        await nextTick();
    }
}

describe('蜂鸣器页：频率输入框可以正常输入', () => {
    it('逐字输入时输入框保留内容，并且频率实时写回控制器', async () => {
        const panel = mountPanel({ frequency: 1000, duty_cycle: 50, duration: 40, follow_key: false });
        const input = panel.wrapper.findAll('input')[0].element as HTMLInputElement;

        input.focus();
        await type(input, '2000', true);

        // 输入框里必须还是用户敲进去的内容
        expect(input.value).toBe('2000');
        // 并且不需要失焦就已经更新（波形会跟着变）
        expect(panel.stored().frequency).toBe(2000);
    });

    it('输入过程中每一步都写回，不会被格式化或夹取打断', async () => {
        const panel = mountPanel({ frequency: 1000, duty_cycle: 50, duration: 40, follow_key: false });
        const input = panel.wrapper.findAll('input')[0].element as HTMLInputElement;

        input.focus();
        await type(input, '2', true);
        expect(input.value).toBe('2');
        await type(input, '7');
        expect(input.value).toBe('27');
        await type(input, '00');
        expect(input.value).toBe('2700');
        expect(panel.stored().frequency).toBe(2700);
    });

    it('超出上限时夹取到上限并回显', async () => {
        const panel = mountPanel({ frequency: 1000, duty_cycle: 50, duration: 40, follow_key: false });
        const input = panel.wrapper.findAll('input')[0].element as HTMLInputElement;

        input.focus();
        await type(input, '99999', true);
        input.dispatchEvent(new Event('blur', { bubbles: true }));
        await nextTick();

        expect(panel.stored().frequency).toBe(20000);
        expect(input.value).toBe('20000');
    });
});

const initial = { frequency: 2700, duty_cycle: 30, duration: 120, follow_key: true };
const defaults = { frequency: 1000, duty_cycle: 50, duration: 40, follow_key: false };
async function settle() { await flushPromises(); await nextTick(); }
async function sendChanges() { await vi.advanceTimersByTimeAsync(20); await settle(); }
function preset(panel: ReturnType<typeof mountPanel>, label: string) {
    return panel.wrapper.findAll('button').find(button => button.text() === label)!;
}

describe('蜂鸣器页实时通信', () => {
    beforeEach(() => vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date', 'performance'] }));
    afterEach(() => vi.useRealTimers());

    it('自动读取不回写，首次修改立即下发，持续输入定时发送最新参数', async () => {
        const panel = mountPanel(defaults, { connected: true, read: async () => initial });
        await settle();
        await sendChanges();
        expect(panel.applyBeepConfig).not.toHaveBeenCalled();
        expect(panel.wrapper.findAll('button').some(button => button.text() === '应用')).toBe(false);
        await preset(panel, '500').trigger('click');
        await settle();
        expect(panel.applyBeepConfig).toHaveBeenCalledTimes(1);
        expect(panel.applyBeepConfig.mock.calls[0][0].frequency).toBe(500);
        // Changes every 5 ms must not reset the 20 ms timer.
        await vi.advanceTimersByTimeAsync(5);
        await preset(panel, '1k').trigger('click');
        await vi.advanceTimersByTimeAsync(5);
        await preset(panel, '2k').trigger('click');
        await vi.advanceTimersByTimeAsync(5);
        await preset(panel, '2.7k').trigger('click');
        expect(panel.applyBeepConfig).toHaveBeenCalledTimes(1);
        await vi.advanceTimersByTimeAsync(5);
        await settle();
        expect(panel.applyBeepConfig).toHaveBeenCalledTimes(2);
        expect(panel.applyBeepConfig.mock.calls[1][0].frequency).toBe(2700);
        // Another continuous burst still sends before input stops.
        await vi.advanceTimersByTimeAsync(5);
        await preset(panel, '500').trigger('click');
        await vi.advanceTimersByTimeAsync(5);
        await preset(panel, '1k').trigger('click');
        await vi.advanceTimersByTimeAsync(5);
        await preset(panel, '2k').trigger('click');
        panel.applyBeepConfig.mockResolvedValueOnce({ ...initial, frequency: 1999 });
        await vi.advanceTimersByTimeAsync(5);
        await settle();
        expect(panel.applyBeepConfig).toHaveBeenCalledTimes(3);
        expect(panel.applyBeepConfig.mock.calls[2][0].frequency).toBe(2000);
        expect(panel.stored().frequency).toBe(1999);
        await sendChanges();
        expect(panel.applyBeepConfig).toHaveBeenCalledTimes(3);
        expect(panel.ctx.message.success).not.toHaveBeenCalled();
        panel.wrapper.unmount();
    });

    it('恢复默认自动同步', async () => {
        const panel = mountPanel(initial, { connected: true });
        await settle();
        await panel.wrapper.findAll('button')[0].trigger('click');
        expect(panel.stored()).toEqual(defaults);
        await sendChanges();
        expect(panel.applyBeepConfig).toHaveBeenCalledWith(defaults);
        expect(panel.applyBeepConfig).toHaveBeenCalledTimes(1);
        panel.wrapper.unmount();
    });

    it('离线及演示模式仅编辑缓存，连接就绪后读取设备', async () => {
        const panel = mountPanel(initial);
        await preset(panel, '500').trigger('click');
        await sendChanges();
        expect(panel.stored().frequency).toBe(500);
        expect(panel.applyBeepConfig).not.toHaveBeenCalled();
        panel.ctx.state.isConnected.value = true;
        await settle();
        expect(panel.readBeepConfig).not.toHaveBeenCalled();
        panel.ctx.state.isReady.value = true;
        await settle();
        expect(panel.readBeepConfig).toHaveBeenCalledTimes(1);
        await sendChanges();
        expect(panel.applyBeepConfig).not.toHaveBeenCalled();
        panel.wrapper.unmount();
        const demo = mountPanel(initial, { connected: true, demo: true });
        await preset(demo, '500').trigger('click');
        await sendChanges();
        expect(demo.applyBeepConfig).not.toHaveBeenCalled();
        expect(demo.readBeepConfig).not.toHaveBeenCalled();
        demo.wrapper.unmount();
    });

    it('读取时禁用编辑，下发时仍可编辑，只发最新待处理值且旧回应不覆盖它', async () => {
        let finishRead!: (config: IBeepConfig) => void;
        let finishApply!: (config: IBeepConfig) => void;
        const panel = mountPanel(initial, { connected: true, read: () => new Promise(resolve => { finishRead = resolve; }) });
        expect(panel.wrapper.findAll('input')[0].attributes('disabled')).toBeDefined();
        finishRead(initial);
        await settle();
        panel.applyBeepConfig.mockImplementationOnce(() => new Promise(resolve => { finishApply = resolve; }));
        await preset(panel, '2k').trigger('click');
        await sendChanges();
        expect(panel.wrapper.findAll('input')[0].attributes('disabled')).toBeUndefined();
        await preset(panel, '500').trigger('click');
        await sendChanges();
        await preset(panel, '2.7k').trigger('click');
        await sendChanges();
        expect(panel.applyBeepConfig).toHaveBeenCalledTimes(1);
        finishApply({ ...initial, frequency: 2000 });
        await settle();
        expect(panel.applyBeepConfig).toHaveBeenCalledTimes(2);
        expect(panel.applyBeepConfig.mock.calls[1][0].frequency).toBe(2700);
        expect(panel.stored().frequency).toBe(2700);
        await sendChanges();
        expect(panel.applyBeepConfig).toHaveBeenCalledTimes(2);
        panel.wrapper.unmount();
    });

    it('失败保留草稿，不自动重试；下次修改重试，连续失败只提示一次', async () => {
        const panel = mountPanel(initial, { connected: true, apply: async () => { throw new Error('timeout'); } });
        await settle();
        await preset(panel, '500').trigger('click');
        await sendChanges();
        expect(panel.stored().frequency).toBe(500);
        expect(panel.ctx.message.error).toHaveBeenCalledWith('应用蜂鸣器配置失败，请检查连接及固件是否支持。');
        expect(panel.wrapper.text()).toContain('同步失败');
        await sendChanges();
        expect(panel.applyBeepConfig).toHaveBeenCalledTimes(1);
        await preset(panel, '2k').trigger('click');
        await sendChanges();
        expect(panel.applyBeepConfig).toHaveBeenCalledTimes(2);
        expect(panel.ctx.message.error).toHaveBeenCalledTimes(1);
        panel.applyBeepConfig.mockResolvedValueOnce({ ...initial, frequency: 1000 });
        await preset(panel, '1k').trigger('click');
        await sendChanges();
        expect(panel.wrapper.text()).toContain('实时同步');
        panel.wrapper.unmount();
    });

    it('读取失败保留编辑值并提示', async () => {
        const panel = mountPanel(initial, { connected: true, read: async () => { throw new Error('old firmware'); } });
        await settle();
        expect(panel.ctx.message.error).toHaveBeenCalledWith('读取蜂鸣器配置失败，请检查连接及固件是否支持。');
        expect(panel.stored()).toEqual(initial);
        await sendChanges();
        expect(panel.applyBeepConfig).not.toHaveBeenCalled();
        panel.wrapper.unmount();
    });

    it('断连或卸载取消节流窗口内尚未发送的修改', async () => {
        const panel = mountPanel(initial, { connected: true });
        await settle();
        await preset(panel, '500').trigger('click');
        await settle();
        expect(panel.applyBeepConfig).toHaveBeenCalledTimes(1);
        await preset(panel, '2k').trigger('click');
        panel.ctx.state.isConnected.value = false;
        await settle();
        await sendChanges();
        expect(panel.applyBeepConfig).toHaveBeenCalledTimes(1);
        panel.wrapper.unmount();
        const unmounted = mountPanel(initial, { connected: true });
        await settle();
        await preset(unmounted, '500').trigger('click');
        await settle();
        await preset(unmounted, '2k').trigger('click');
        unmounted.wrapper.unmount();
        await sendChanges();
        expect(unmounted.applyBeepConfig).toHaveBeenCalledTimes(1);
    });

    it('断连后忽略晚到回应和排队修改', async () => {
        let finish!: (config: IBeepConfig) => void;
        const panel = mountPanel(initial, { connected: true, apply: () => new Promise(resolve => { finish = resolve; }) });
        await settle();
        await preset(panel, '500').trigger('click');
        await sendChanges();
        await preset(panel, '2k').trigger('click');
        await sendChanges();
        panel.ctx.state.isConnected.value = false;
        await settle();
        finish({ ...initial, frequency: 500 });
        await settle();
        expect(panel.stored().frequency).toBe(2000);
        expect(panel.applyBeepConfig).toHaveBeenCalledTimes(1);
        panel.wrapper.unmount();
    });

    it('提供英文同步状态，不逐次弹出成功提示', async () => {
        const panel = mountPanel(initial, { connected: true });
        panel.ctx.locale.value = 'en';
        await settle();
        expect(panel.wrapper.text()).toContain('Live sync');
        await preset(panel, '500').trigger('click');
        await sendChanges();
        expect(panel.ctx.message.success).not.toHaveBeenCalled();
        panel.wrapper.unmount();
    });
});
