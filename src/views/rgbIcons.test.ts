import { describe, expect, it } from 'vitest';
import { isVNode, type VNode } from 'vue';
import { RGBBaseMode, RGBMode } from 'emi-keyboard-controller';
import {
  rgbBaseModeIconMap,
  rgbModeIconMap,
  getRgbBaseModeIcon,
  getRgbModeIcon,
  getRgbModeLabel,
  getRgbBaseModeLabel,
  renderBaseModeOptionLabel,
  renderRgbModeOptionLabel,
  renderModeOptionLabel,
} from './rgbIcons';

describe('RGB 灯效图标映射 (rgbIcons)', () => {
  it('所有基础层底灯模式 (RGBBaseMode) 均有映射图标', () => {
    const baseModes = [
      RGBBaseMode.RgbBaseModeOff,
      RGBBaseMode.RgbBaseModeBlank,
      RGBBaseMode.RgbBaseModeRainbow,
      RGBBaseMode.RgbBaseModeWave,
    ];

    for (const mode of baseModes) {
      const icon = getRgbBaseModeIcon(mode);
      expect(icon, `RGBBaseMode ${mode} 缺少图标映射`).toBeDefined();
      expect(icon).toBe(rgbBaseModeIconMap[mode]);
    }
  });

  it('所有按键灯效模式 (RGBMode) 均有映射图标', () => {
    const keyModes = [
      RGBMode.RgbModeFixed,
      RGBMode.RgbModeStatic,
      RGBMode.RgbModeCycle,
      RGBMode.RgbModeLinear,
      RGBMode.RgbModeTrigger,
      RGBMode.RgbModeString,
      RGBMode.RgbModeFadingString,
      RGBMode.RgbModeDiamondRipple,
      RGBMode.RgbModeFadingDiamondRipple,
      RGBMode.RgbModeJelly,
      RGBMode.RgbModeBubble,
    ];

    for (const mode of keyModes) {
      const icon = getRgbModeIcon(mode);
      expect(icon, `RGBMode ${mode} 缺少图标映射`).toBeDefined();
      expect(icon).toBe(rgbModeIconMap[mode]);
    }
  });

  it('未定义或非法模式安全返回 undefined', () => {
    expect(getRgbBaseModeIcon(undefined)).toBeUndefined();
    expect(getRgbBaseModeIcon(99999)).toBeUndefined();
    expect(getRgbModeIcon(undefined)).toBeUndefined();
    expect(getRgbModeIcon(99999)).toBeUndefined();
  });

  describe('renderBaseModeOptionLabel (底灯模式渲染器)', () => {
    it('当传入带 icon 的选项时渲染指定图标', () => {
      const icon = getRgbBaseModeIcon(RGBBaseMode.RgbBaseModeRainbow);
      const vnode = renderBaseModeOptionLabel({
        label: '彩虹',
        value: RGBBaseMode.RgbBaseModeRainbow,
        icon,
      }) as VNode;

      expect(isVNode(vnode)).toBe(true);
      const children = vnode.children as any[];
      expect(children.length).toBe(2);
      expect(children[0]).toBeTruthy();
      expect(children[1].children).toBe('彩虹');
    });

    it('当选项无 icon 时，数值回退查找底灯图标，不与 RGBMode 数值冲突', () => {
      const baseModes = [
        { mode: RGBBaseMode.RgbBaseModeOff, label: '关闭' },
        { mode: RGBBaseMode.RgbBaseModeBlank, label: '空白' },
        { mode: RGBBaseMode.RgbBaseModeRainbow, label: '彩虹' },
        { mode: RGBBaseMode.RgbBaseModeWave, label: '波浪' },
      ];

      for (const item of baseModes) {
        const vnode = renderBaseModeOptionLabel({
          label: item.label,
          value: item.mode,
        }) as VNode;

        expect(isVNode(vnode)).toBe(true);
        const children = vnode.children as any[];
        const iconVNode = children[0];
        expect(iconVNode, `底灯模式 ${item.label} (${item.mode}) 应有图标`).toBeTruthy();

        // 验证渲染的组件内容是 RGBBaseMode 映射的图标，而不是冲突的 RGBMode 图标
        const expectedIcon = rgbBaseModeIconMap[item.mode];
        const defaultSlot = iconVNode.children?.default?.();
        expect(defaultSlot.type).toBe(expectedIcon);
        expect(defaultSlot.type).not.toBe(rgbModeIconMap[item.mode as unknown as RGBMode]);
      }
    });
  });

  describe('renderRgbModeOptionLabel (按键灯效模式渲染器)', () => {
    it('当传入带 icon 的选项时渲染指定图标', () => {
      const icon = getRgbModeIcon(RGBMode.RgbModeTrigger);
      const vnode = renderRgbModeOptionLabel({
        label: '触发',
        value: RGBMode.RgbModeTrigger,
        icon,
      }) as VNode;

      expect(isVNode(vnode)).toBe(true);
      const children = vnode.children as any[];
      expect(children.length).toBe(2);
      expect(children[0]).toBeTruthy();
      expect(children[1].children).toBe('触发');
    });

    it('当选项无 icon 时，数值回退查找按键灯效图标', () => {
      const keyModes = [
        RGBMode.RgbModeFixed,
        RGBMode.RgbModeStatic,
        RGBMode.RgbModeCycle,
        RGBMode.RgbModeLinear,
        RGBMode.RgbModeTrigger,
        RGBMode.RgbModeString,
        RGBMode.RgbModeFadingString,
        RGBMode.RgbModeDiamondRipple,
        RGBMode.RgbModeFadingDiamondRipple,
        RGBMode.RgbModeJelly,
        RGBMode.RgbModeBubble,
      ];

      for (const mode of keyModes) {
        const vnode = renderRgbModeOptionLabel({
          label: `模式${mode}`,
          value: mode,
        }) as VNode;

        expect(isVNode(vnode)).toBe(true);
        const children = vnode.children as any[];
        const iconVNode = children[0];
        expect(iconVNode).toBeTruthy();
        const expectedIcon = rgbModeIconMap[mode];
        const defaultSlot = iconVNode.children?.default?.();
        expect(defaultSlot.type).toBe(expectedIcon);
      }
    });
  });

  describe('renderModeOptionLabel 通用渲染器及样式与健壮性', () => {
    it('支持显式指定 modeType 为 base 或 key', () => {
      const baseVNode = renderModeOptionLabel({ label: '波浪', value: RGBBaseMode.RgbBaseModeWave }, 'base') as VNode;
      const keyVNode = renderModeOptionLabel({ label: '线性', value: RGBMode.RgbModeLinear }, 'key') as VNode;

      const baseIconSlot = (baseVNode.children as any[])[0]?.children?.default?.();
      const keyIconSlot = (keyVNode.children as any[])[0]?.children?.default?.();

      expect(baseIconSlot.type).toBe(rgbBaseModeIconMap[RGBBaseMode.RgbBaseModeWave]);
      expect(keyIconSlot.type).toBe(rgbModeIconMap[RGBMode.RgbModeLinear]);
    });

    it('容器与文本具备防截断/防止弹性布局挤压的 CSS 样式', () => {
      const vnode = renderRgbModeOptionLabel({
        label: '很长很长的灯效名称防止截断测试',
        value: RGBMode.RgbModeBubble,
      }) as VNode;

      expect(vnode.props?.style?.maxWidth).toBe('100%');
      expect(vnode.props?.style?.minWidth).toBe('0');

      const textNode = (vnode.children as any[])[1];
      expect(textNode.props?.style?.overflow).toBe('hidden');
      expect(textNode.props?.style?.textOverflow).toBe('ellipsis');
      expect(textNode.props?.style?.whiteSpace).toBe('nowrap');
      expect(textNode.props?.style?.minWidth).toBe('0');
      expect(textNode.props?.style?.flex).toBe('1 1 auto');
    });

    it('传入 null 或 undefined 时安全返回 null，不抛出异常', () => {
      expect(renderBaseModeOptionLabel(null as any)).toBeNull();
      expect(renderBaseModeOptionLabel(undefined as any)).toBeNull();
      expect(renderRgbModeOptionLabel(null as any)).toBeNull();
      expect(renderRgbModeOptionLabel(undefined as any)).toBeNull();
      expect(renderModeOptionLabel(null as any)).toBeNull();
      expect(renderModeOptionLabel(undefined as any)).toBeNull();
    });

    it('label 为空或 undefined 时安全处理为空字符串', () => {
      const vnode = renderBaseModeOptionLabel({
        value: RGBBaseMode.RgbBaseModeOff,
      }) as VNode;

      expect(isVNode(vnode)).toBe(true);
      const children = vnode.children as any[];
      expect(children[1].children).toBe('');
    });

    it('无匹配图标且非数字 value 时安全仅渲染文本', () => {
      const vnode = renderRgbModeOptionLabel({
        label: '未知选项',
        value: 'unknown',
      }) as VNode;

      expect(isVNode(vnode)).toBe(true);
      const children = vnode.children as any[];
      expect(children[0]).toBeNull();
      expect(children[1].children).toBe('未知选项');
    });
  });

  describe('模式国际化标签解析 (getRgbModeLabel & getRgbBaseModeLabel)', () => {
    it('正确解析所有按键灯效模式的 i18n 键和翻译', () => {
      const fakeT = (k: string) => `trans_${k}`;
      expect(getRgbModeLabel(RGBMode.RgbModeFixed, fakeT)).toBe('trans_rgb_mode_fixed');
      expect(getRgbModeLabel(RGBMode.RgbModeCycle, fakeT)).toBe('trans_rgb_mode_cycle');
      expect(getRgbModeLabel(RGBMode.RgbModeDiamondRipple, fakeT)).toBe('trans_rgb_mode_diamond_ripple');
      expect(getRgbModeLabel(RGBMode.RgbModeStatic)).toBe('rgb_mode_static');
    });

    it('正确解析所有底灯模式的 i18n 键和翻译', () => {
      const fakeT = (k: string) => `trans_${k}`;
      expect(getRgbBaseModeLabel(RGBBaseMode.RgbBaseModeOff, fakeT)).toBe('trans_rgb_base_mode_off');
      expect(getRgbBaseModeLabel(RGBBaseMode.RgbBaseModeRainbow, fakeT)).toBe('trans_rgb_base_mode_rainbow');
      expect(getRgbBaseModeLabel(RGBBaseMode.RgbBaseModeWave)).toBe('rgb_base_mode_wave');
    });

    it('非法或未定义模式安全回退', () => {
      expect(getRgbModeLabel(undefined)).toBe('');
      expect(getRgbModeLabel(null as any)).toBe('');
      expect(getRgbModeLabel(99999)).toBe('99999');
      expect(getRgbBaseModeLabel(undefined)).toBe('');
      expect(getRgbBaseModeLabel(null as any)).toBe('');
      expect(getRgbBaseModeLabel(99999)).toBe('99999');
    });
  });
});
