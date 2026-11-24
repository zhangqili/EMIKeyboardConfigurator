import { h, type Component, type VNodeChild } from 'vue';
import { NIcon, type SelectOption } from 'naive-ui';
import { RGBBaseMode, RGBMode } from 'emi-keyboard-controller';
import {
  FlashOffOutlined,
  CropSquareOutlined,
  LooksOutlined,
  WavesOutlined,
  PushPinOutlined,
  LightbulbOutlined,
  SyncOutlined,
  LinearScaleOutlined,
  TouchAppOutlined,
  GraphicEqOutlined,
  BlurLinearOutlined,
  DiamondOutlined,
  BlurOnOutlined,
  WaterDropOutlined,
  BubbleChartOutlined,
} from '@vicons/material';

export const rgbBaseModeIconMap: Record<RGBBaseMode, Component> = {
  [RGBBaseMode.RgbBaseModeOff]: FlashOffOutlined,
  [RGBBaseMode.RgbBaseModeBlank]: CropSquareOutlined,
  [RGBBaseMode.RgbBaseModeRainbow]: LooksOutlined,
  [RGBBaseMode.RgbBaseModeWave]: WavesOutlined,
};

export const rgbModeIconMap: Record<RGBMode, Component> = {
  [RGBMode.RgbModeFixed]: PushPinOutlined,
  [RGBMode.RgbModeStatic]: LightbulbOutlined,
  [RGBMode.RgbModeCycle]: SyncOutlined,
  [RGBMode.RgbModeLinear]: LinearScaleOutlined,
  [RGBMode.RgbModeTrigger]: TouchAppOutlined,
  [RGBMode.RgbModeString]: GraphicEqOutlined,
  [RGBMode.RgbModeFadingString]: BlurLinearOutlined,
  [RGBMode.RgbModeDiamondRipple]: DiamondOutlined,
  [RGBMode.RgbModeFadingDiamondRipple]: BlurOnOutlined,
  [RGBMode.RgbModeJelly]: WaterDropOutlined,
  [RGBMode.RgbModeBubble]: BubbleChartOutlined,
};

export const rgbModeI18nKeyMap: Record<RGBMode, string> = {
  [RGBMode.RgbModeFixed]: 'rgb_mode_fixed',
  [RGBMode.RgbModeStatic]: 'rgb_mode_static',
  [RGBMode.RgbModeCycle]: 'rgb_mode_cycle',
  [RGBMode.RgbModeLinear]: 'rgb_mode_linear',
  [RGBMode.RgbModeTrigger]: 'rgb_mode_trigger',
  [RGBMode.RgbModeString]: 'rgb_mode_string',
  [RGBMode.RgbModeFadingString]: 'rgb_mode_fading_string',
  [RGBMode.RgbModeDiamondRipple]: 'rgb_mode_diamond_ripple',
  [RGBMode.RgbModeFadingDiamondRipple]: 'rgb_mode_fading_diamond_ripple',
  [RGBMode.RgbModeJelly]: 'rgb_mode_jelly',
  [RGBMode.RgbModeBubble]: 'rgb_mode_bubble',
};

export const rgbBaseModeI18nKeyMap: Record<RGBBaseMode, string> = {
  [RGBBaseMode.RgbBaseModeOff]: 'rgb_base_mode_off',
  [RGBBaseMode.RgbBaseModeBlank]: 'rgb_base_mode_blank',
  [RGBBaseMode.RgbBaseModeRainbow]: 'rgb_base_mode_rainbow',
  [RGBBaseMode.RgbBaseModeWave]: 'rgb_base_mode_wave',
};

export function getRgbModeLabel(mode?: RGBMode | number, t?: (key: string) => string): string {
  if (mode === undefined || mode === null) return '';
  const key = rgbModeI18nKeyMap[mode as RGBMode];
  if (!key) return String(mode);
  return t ? t(key) : key;
}

export function getRgbBaseModeLabel(mode?: RGBBaseMode | number, t?: (key: string) => string): string {
  if (mode === undefined || mode === null) return '';
  const key = rgbBaseModeI18nKeyMap[mode as RGBBaseMode];
  if (!key) return String(mode);
  return t ? t(key) : key;
}

export function getRgbBaseModeIcon(mode?: RGBBaseMode | number): Component | undefined {
  return mode === undefined ? undefined : rgbBaseModeIconMap[mode as RGBBaseMode];
}

export function getRgbModeIcon(mode?: RGBMode | number): Component | undefined {
  return mode === undefined ? undefined : rgbModeIconMap[mode as RGBMode];
}

export function createModeOptionLabelRenderer(modeType: 'base' | 'key') {
  return (option: SelectOption): VNodeChild => {
    if (!option) return null;

    const icon = (option.icon as Component | undefined) ?? (
      typeof option.value === 'number'
        ? (modeType === 'base' ? getRgbBaseModeIcon(option.value) : getRgbModeIcon(option.value))
        : undefined
    );

    return h(
      'div',
      {
        style: {
          display: 'inline-flex',
          alignItems: 'center',
          gap: '8px',
          overflow: 'hidden',
          verticalAlign: 'middle',
          maxWidth: '100%',
          minWidth: '0',
        },
      },
      [
        icon
          ? h(
              NIcon,
              { size: 18, style: { display: 'inline-flex', alignItems: 'center', flexShrink: 0 } },
              { default: () => h(icon) }
            )
          : null,
        h(
          'span',
          {
            style: {
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              whiteSpace: 'nowrap',
              minWidth: '0',
              flex: '1 1 auto',
            },
          },
          String(option.label ?? '')
        ),
      ]
    );
  };
}

export const renderBaseModeOptionLabel = createModeOptionLabelRenderer('base');
export const renderRgbModeOptionLabel = createModeOptionLabelRenderer('key');

/**
 * 通用模式标签渲染函数。
 * 优先使用 option.icon；若未显式指定，支持通过 modeType 区分 'base' 或 'key'（默认 'key'）。
 */
export function renderModeOptionLabel(
  option: SelectOption,
  modeType: 'base' | 'key' = 'key'
): VNodeChild {
  return createModeOptionLabelRenderer(modeType)(option);
}
