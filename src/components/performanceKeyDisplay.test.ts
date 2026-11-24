import { describe, expect, it } from 'vitest';
import { computed, createSSRApp, ref, triggerRef } from 'vue';
import { renderToString } from 'vue/server-renderer';
import { createI18n } from 'vue-i18n';
import { AdvancedKey, KeyMode, type IAdvancedKeyConfiguration } from 'emi-keyboard-controller';
import { formatPerformancePercent, getPerformanceKeyMetrics, usePerformanceKeyConfig } from './performanceKeyDisplay';
import PerformanceKeyDisplay from './PerformanceKeyDisplay.vue';

const messages = {
  zh: {
    performance_panel_digital: '数字输入',
    performance_panel_analog_normal: '模拟输入-传统触发',
    performance_panel_analog_rapid: '模拟输入-快速触发',
    performance_panel_analog_speed: '模拟输入-差速触发',
    performance_panel_digital_desc: '基础数字输入模式，无模拟行程触发',
    performance_panel_activation_value: '触发距离',
    performance_panel_deactivation_value: '释放距离',
    performance_panel_trigger_distance: '触发距离',
    performance_panel_release_distance: '释放距离',
    performance_panel_trigger_speed: '触发速度',
    performance_panel_release_speed: '释放速度',
    performance_panel_upper_deadzone: '顶部死区',
    performance_panel_lower_deadzone: '底部死区',
    performance_panel_bounds: '归一化范围',
    performance_key_trigger: '触发',
    performance_key_release: '释放',
  },
};

function createTestApp(props: any) {
  const app = createSSRApp(PerformanceKeyDisplay, props);
  app.use(createI18n({ legacy: false, locale: 'zh', messages }));
  return app;
}

describe('PerformanceKeyDisplay 性能显示组件逻辑', () => {
  it('读取设备配置后刷新显示值，面板编辑也即时生效', () => {
    const rawKeys = [new AdvancedKey({ mode: KeyMode.KeyAnalogNormalMode, activation_value: 0.5 })];
    const advancedKeys = ref(rawKeys);
    const config = usePerformanceKeyConfig(advancedKeys, () => 0);
    const metrics = computed(() => getPerformanceKeyMetrics(config.value));
    expect(metrics.value).toMatchObject({ shortLabel: 'TRAD', primaryValue: '50%' });

    // 控制器直接修改原始配置，工作区在读取完成后通知 Vue。
    rawKeys[0].config.mode = KeyMode.KeyAnalogRapidMode;
    rawKeys[0].config.trigger_distance = 0.15;
    triggerRef(advancedKeys);
    expect(metrics.value).toMatchObject({ shortLabel: 'RT', primaryValue: '15%' });

    rawKeys[0].config.trigger_distance = 0.25;
    triggerRef(advancedKeys);
    expect(metrics.value.primaryValue).toBe('25%');

    advancedKeys.value[0].config.trigger_distance = 0.35;
    expect(metrics.value.primaryValue).toBe('35%');
  });

  it('formatPerformancePercent 正确格式化百分比数值与边界情况', () => {
    expect(formatPerformancePercent(0.5)).toBe('50%');
    expect(formatPerformancePercent(0.2)).toBe('20%');
    expect(formatPerformancePercent(0.02)).toBe('2%');
    expect(formatPerformancePercent(0.005)).toBe('0.5%');
    expect(formatPerformancePercent(0)).toBe('0%');
    expect(formatPerformancePercent(1)).toBe('100%');
    expect(formatPerformancePercent(undefined)).toBe('-');
    expect(formatPerformancePercent(null)).toBe('-');
    expect(formatPerformancePercent(NaN)).toBe('-');
  });

  it('getPerformanceKeyMetrics 快速触发 (RT) 模式计算正确', () => {
    const config: Partial<IAdvancedKeyConfiguration> = {
      mode: KeyMode.KeyAnalogRapidMode,
      trigger_distance: 0.2,
      release_distance: 0.2,
      upper_deadzone: 0.05,
      lower_deadzone: 0.05,
    };
    const metrics = getPerformanceKeyMetrics(config as any);
    expect(metrics.shortLabel).toBe('RT');
    expect(metrics.primaryValue).toBe('20%');
    expect(metrics.secondaryValue).toBe('20%');
    expect(metrics.hasDeadzone).toBe(true);
    expect(metrics.upperDeadzone).toBe('5%');
    expect(metrics.lowerDeadzone).toBe('5%');
  });

  it('getPerformanceKeyMetrics 传统模式 (Normal) 计算正确', () => {
    const config: Partial<IAdvancedKeyConfiguration> = {
      mode: KeyMode.KeyAnalogNormalMode,
      activation_value: 0.4,
      deactivation_value: 0.35,
      upper_deadzone: 0,
      lower_deadzone: 0,
    };
    const metrics = getPerformanceKeyMetrics(config as any);
    expect(metrics.shortLabel).toBe('TRAD');
    expect(metrics.primaryValue).toBe('40%');
    expect(metrics.secondaryValue).toBe('35%');
    expect(metrics.hasDeadzone).toBe(false);
  });

  it('getPerformanceKeyMetrics 差速模式 (Speed) 计算正确', () => {
    const config: Partial<IAdvancedKeyConfiguration> = {
      mode: KeyMode.KeyAnalogSpeedMode,
      trigger_speed: 0.1,
      release_speed: 0.15,
      upper_deadzone: 0.02,
      lower_deadzone: 0.02,
    };
    const metrics = getPerformanceKeyMetrics(config as any);
    expect(metrics.shortLabel).toBe('SPD');
    expect(metrics.primaryValue).toBe('10%');
    expect(metrics.secondaryValue).toBe('15%');
    expect(metrics.hasDeadzone).toBe(true);
  });

  it('getPerformanceKeyMetrics 数字输入模式 (Digital) 默认占位安全', () => {
    const config: Partial<IAdvancedKeyConfiguration> = {
      mode: KeyMode.KeyDigitalMode,
    };
    const metrics = getPerformanceKeyMetrics(config as any);
    expect(metrics.shortLabel).toBe('DIG');
    expect(metrics.primaryValue).toBe('-');
    expect(metrics.secondaryValue).toBe('-');
    expect(metrics.hasDeadzone).toBe(false);
  });

  it('键帽正面正常渲染 RT 模式与死区参数', async () => {
    const app = createTestApp({
      config: {
        mode: KeyMode.KeyAnalogRapidMode,
        trigger_distance: 0.2,
        release_distance: 0.2,
        upper_deadzone: 0.05,
        lower_deadzone: 0.05,
      },
      keyId: 10,
    });
    const html = await renderToString(app);
    expect(html).toContain('perf-key-content');
    expect(html).toContain('perf-mode-label');
    expect(html).toContain('>RT</span>');
    expect(html).toContain('>↓</span>20%');
    expect(html).toContain('>↑</span>20%');
    expect(html).toContain('↧5%');
    expect(html).toContain('↥5%');
  });

  it('传统触发模式正常渲染 TRAD 标识且不显示横线标尺与死区', async () => {
    const app = createTestApp({
      config: {
        mode: KeyMode.KeyAnalogNormalMode,
        activation_value: 0.5,
        deactivation_value: 0.5,
        upper_deadzone: 0,
        lower_deadzone: 0,
      },
      keyId: 5,
    });
    const html = await renderToString(app);
    expect(html).toContain('>TRAD</span>');
    expect(html).toContain('>↓</span>50%');
    expect(html).toContain('>↑</span>50%');
    expect(html).not.toContain('perf-travel-bar');
    expect(html).not.toContain('deadzone-row');
  });

  it('数字输入模式在键帽正面顶部原位渲染 DIG 标识且不显示大图标与参数', async () => {
    const app = createTestApp({
      config: {
        mode: KeyMode.KeyDigitalMode,
      },
      keyId: 1,
    });
    const html = await renderToString(app);
    expect(html).toContain('perf-header');
    expect(html).toContain('>DIG</span>');
    expect(html).not.toContain('digital-center');
    expect(html).not.toContain('perf-body');
  });

  it('各模式正常渲染对应的模式文本且不采用药丸框包裹', async () => {
    const rtApp = createTestApp({ config: { mode: KeyMode.KeyAnalogRapidMode } });
    const rtHtml = await renderToString(rtApp);
    expect(rtHtml).toContain('perf-mode-label');
    expect(rtHtml).toContain('>RT</span>');
    expect(rtHtml).not.toContain('perf-badge');

    const tradApp = createTestApp({ config: { mode: KeyMode.KeyAnalogNormalMode } });
    expect(await renderToString(tradApp)).toContain('>TRAD</span>');

    const spdApp = createTestApp({ config: { mode: KeyMode.KeyAnalogSpeedMode } });
    expect(await renderToString(spdApp)).toContain('>SPD</span>');

    const digApp = createTestApp({ config: { mode: KeyMode.KeyDigitalMode } });
    expect(await renderToString(digApp)).toContain('>DIG</span>');
  });

  it('弹窗提示 (tooltip) 渲染完整参数与多语言文本', async () => {
    const app = createTestApp({
      config: {
        mode: KeyMode.KeyAnalogRapidMode,
        trigger_distance: 0.15,
        release_distance: 0.2,
        upper_deadzone: 0.03,
        lower_deadzone: 0.04,
        upper_bound: 4.0,
        lower_bound: 0.0,
      },
      keyId: 18,
      tooltip: true,
    });
    const html = await renderToString(app);
    expect(html).toContain('perf-tooltip');
    expect(html).toContain('ID: 18');
    expect(html).toContain('模拟输入-快速触发');
    expect(html).toContain('触发距离');
    expect(html).toContain('15%');
    expect(html).toContain('释放距离');
    expect(html).toContain('20%');
    expect(html).toContain('顶部死区');
    expect(html).toContain('3%');
    expect(html).toContain('底部死区');
    expect(html).toContain('4%');
  });

  it('数字输入模式在提示弹窗中清晰说明无模拟行程', async () => {
    const app = createTestApp({
      config: {
        mode: KeyMode.KeyDigitalMode,
      },
      keyId: 0,
      tooltip: true,
    });
    const html = await renderToString(app);
    expect(html).toContain('基础数字输入模式，无模拟行程触发');
  });
});

