import { describe, expect, it } from 'vitest';
import { createSSRApp, ref } from 'vue';
import { renderToString } from 'vue/server-renderer';
import { createI18n } from 'vue-i18n';
import { KeyMode } from 'emi-keyboard-controller';
import {
  performanceModeIconMap,
  getPerformanceModeIcon,
  getPerformanceModeLabel,
  performanceModeI18nKeyMap,
  getPerformanceModeShortLabel,
  getPerformanceModeColor,
} from './performanceIcons';
import PerformancePanel from './PerformancePanel.vue';

describe('性能模式图标映射 (performanceIcons)', () => {
  it('所有按键模式 (KeyMode) 均有映射图标', () => {
    const modes = [
      KeyMode.KeyDigitalMode,
      KeyMode.KeyAnalogNormalMode,
      KeyMode.KeyAnalogRapidMode,
      KeyMode.KeyAnalogSpeedMode,
    ];

    for (const mode of modes) {
      const icon = getPerformanceModeIcon(mode);
      expect(icon, `KeyMode ${mode} 缺少图标映射`).toBeDefined();
      expect(icon).toBe(performanceModeIconMap[mode]);
    }
  });

  it('未定义或非法模式安全返回 undefined', () => {
    expect(getPerformanceModeIcon(undefined)).toBeUndefined();
    expect(getPerformanceModeIcon(99999 as any)).toBeUndefined();
  });

  it('多语言键名映射正确', () => {
    expect(performanceModeI18nKeyMap[KeyMode.KeyDigitalMode]).toBe('performance_panel_digital');
    expect(performanceModeI18nKeyMap[KeyMode.KeyAnalogNormalMode]).toBe('performance_panel_analog_normal');
    expect(performanceModeI18nKeyMap[KeyMode.KeyAnalogRapidMode]).toBe('performance_panel_analog_rapid');
    expect(performanceModeI18nKeyMap[KeyMode.KeyAnalogSpeedMode]).toBe('performance_panel_analog_speed');
  });

  it('getPerformanceModeLabel 正确返回翻译或键名', () => {
    expect(getPerformanceModeLabel(undefined)).toBe('');
    expect(getPerformanceModeLabel(null as any)).toBe('');
    expect(getPerformanceModeLabel(KeyMode.KeyDigitalMode)).toBe('performance_panel_digital');
    const mockT = (key: string) => `translated:${key}`;
    expect(getPerformanceModeLabel(KeyMode.KeyAnalogRapidMode, mockT)).toBe('translated:performance_panel_analog_rapid');
    expect(getPerformanceModeLabel(8888 as any, mockT)).toBe('8888');
  });

  it('getPerformanceModeShortLabel 返回正确的短标识', () => {
    expect(getPerformanceModeShortLabel(KeyMode.KeyDigitalMode)).toBe('DIG');
    expect(getPerformanceModeShortLabel(KeyMode.KeyAnalogNormalMode)).toBe('TRAD');
    expect(getPerformanceModeShortLabel(KeyMode.KeyAnalogRapidMode)).toBe('RT');
    expect(getPerformanceModeShortLabel(KeyMode.KeyAnalogSpeedMode)).toBe('SPD');
    expect(getPerformanceModeShortLabel(undefined)).toBe('');
    expect(getPerformanceModeShortLabel(null as any)).toBe('');
  });

  it('getPerformanceModeColor 返回各模式的专属视觉色彩配置', () => {
    const rapidColor = getPerformanceModeColor(KeyMode.KeyAnalogRapidMode);
    expect(rapidColor.primary).toBe('#f59e0b');
    expect(rapidColor.bg).toContain('rgba');

    const normalColor = getPerformanceModeColor(KeyMode.KeyAnalogNormalMode);
    expect(normalColor.primary).toBe('#2080f0');

    const speedColor = getPerformanceModeColor(KeyMode.KeyAnalogSpeedMode);
    expect(speedColor.primary).toBe('#8b5cf6');

    const digitalColor = getPerformanceModeColor(KeyMode.KeyDigitalMode);
    expect(digitalColor.primary).toBe('#8c8c8c');

    // 未知或未定义模式回退为数字模式默认色
    expect(getPerformanceModeColor(undefined)).toEqual(digitalColor);
    expect(getPerformanceModeColor(null as any)).toEqual(digitalColor);
  });

  it('PerformancePanel 模式卡片正确渲染模式图标', async () => {
    const advancedKeys = ref([
      {
        config: {
          mode: KeyMode.KeyAnalogRapidMode,
          activation_value: 0.5,
          deactivation_value: 0.5,
          trigger_distance: 0.2,
          release_distance: 0.2,
          trigger_speed: 0.1,
          release_speed: 0.1,
          upper_deadzone: 0.05,
          lower_deadzone: 0.05,
          upper_bound: 4.0,
          lower_bound: 0.0,
        },
      },
    ]);

    const app = createSSRApp(PerformancePanel, { selectedKeys: [0] });
    app.use(
      createI18n({
        legacy: false,
        locale: 'zh',
        messages: {
          zh: {
            performance_panel_digital: '数字输入',
            performance_panel_analog_normal: '模拟输入-传统触发',
            performance_panel_analog_rapid: '模拟输入-快速触发',
            performance_panel_analog_speed: '模拟输入-差速触发',
            performance_panel_advanced_options: '高级选项',
            performance_panel_trigger_distance: '触发距离',
            performance_panel_release_distance: '释放距离',
            performance_panel_upper_deadzone: '顶部死区',
            performance_panel_lower_deadzone: '底部死区',
            performance_panel_upper_bound: '归一化函数上界',
            performance_panel_lower_bound: '归一化函数下界',
            common_please_select_key: '请选择按键',
            common_multiple_values: '多重值',
            common_multiple_modes: '多重模式',
          },
        },
      })
    );
    app.provide('keyboardContext', { advancedKeys });

    const html = await renderToString(app);
    // 验证包含头部图标 class 及卡片触发器图标 class
    expect(html).toContain('mode-card-header-icon');
    expect(html).toContain('mode-card-trigger-icon');
    // 验证渲染了 SVG 图标
    expect(html).toContain('<svg');
  });
});
