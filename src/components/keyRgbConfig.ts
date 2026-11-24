import { computed, type Ref } from 'vue';
import { RGBMode, type IRGBBaseConfig, type IRGBConfig } from 'emi-keyboard-controller';
import { rgbToHex } from '@/apis/utils';
import { getRgbOutputLevel } from './rgbOutput';

export function useKeyRgbConfig(rgbConfigs: Ref<IRGBConfig[]>, keyId: () => number,
  rgbBaseConfig?: Ref<IRGBBaseConfig>) {
  // 设备回包会原地修改配置，再由工作区 triggerRef(rgbConfigs)。
  // 各显示值直接依赖该 ref，避免中间 computed 返回同一配置对象时阻断刷新。
  const rgbMode = computed(() => rgbConfigs.value?.[keyId()]?.mode ?? RGBMode.RgbModeFixed);
  const rgbSpeed = computed(() => Math.round(rgbConfigs.value?.[keyId()]?.speed ?? 0));
  const rgbColor = computed(() => {
    const rgb = rgbConfigs.value?.[keyId()]?.rgb;
    if (!rgb) return '#000000';
    try {
      return rgbToHex(rgb);
    } catch {
      return '#000000';
    }
  });
  const rgbOutputColor = computed(() => {
    const level = getRgbOutputLevel(rgbBaseConfig?.value);
    if (level === 0) return undefined;
    const rgb = rgbConfigs.value?.[keyId()]?.rgb;
    if (!rgb) return '#000000';
    try {
      return rgbToHex({
        red: Math.round(rgb.red * level),
        green: Math.round(rgb.green * level),
        blue: Math.round(rgb.blue * level),
      });
    } catch {
      return '#000000';
    }
  });
  return { rgbMode, rgbSpeed, rgbColor, rgbOutputColor };
}
