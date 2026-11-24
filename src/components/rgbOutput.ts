import { RGBBaseMode, type IRGBBaseConfig } from 'emi-keyboard-controller';

/** 关闭模式是全部灯效的总开关；空白模式仍允许按键层发光。 */
export function getRgbOutputLevel(config: IRGBBaseConfig | undefined): number {
  if (config?.mode === RGBBaseMode.RgbBaseModeOff) return 0;
  return Math.max(0, Math.min(255, config?.brightness ?? 255)) / 255;
}
