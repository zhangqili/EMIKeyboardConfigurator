import { computed, onBeforeUnmount, onMounted, ref, watch, type Ref } from 'vue';
import { RGBBaseMode, type IRGBBaseConfig } from 'emi-keyboard-controller';
import tinycolor from 'tinycolor2';
import { getRgbOutputLevel } from './rgbOutput';

const KEY_SIZE = 54;
const wrapDegrees = (degrees: number) => ((degrees % 360) + 360) % 360;
const hasBaseEffect = (mode?: RGBBaseMode) => mode === RGBBaseMode.RgbBaseModeRainbow
  || mode === RGBBaseMode.RgbBaseModeWave;

/** 连续底板预览：密度为每个键宽的相位角，速度为每秒的相位角，与固件一致。 */
export function getRgbBaseBackground(config: IRGBBaseConfig | undefined, elapsedMs = 0): string | undefined {
  if (!config || !hasBaseEffect(config.mode)) return undefined;

  const brightness = getRgbOutputLevel(config);
  if (brightness === 0) return undefined;
  const primary = config.rgb;
  const secondary = config.secondary_rgb ?? { red: 0, green: 0, blue: 0 };
  const hsv = tinycolor({ r: primary.red, g: primary.green, b: primary.blue }).toHsv();
  const phase = wrapDegrees(elapsedMs * (config.speed ?? 0) / 1000);
  const density = Math.max(0, config.density ?? 0);
  const rainbow = config.mode === RGBBaseMode.RgbBaseModeRainbow;

  function colorAt(degrees: number): string {
    let rgb;
    if (rainbow) {
      rgb = tinycolor({ ...hsv, h: wrapDegrees(degrees) }).toRgb();
    } else {
      const weight = Math.abs(wrapDegrees(degrees) / 180 - 1);
      rgb = {
        r: primary.red * weight + secondary.red * (1 - weight),
        g: primary.green * weight + secondary.green * (1 - weight),
        b: primary.blue * weight + secondary.blue * (1 - weight),
      };
    }
    return tinycolor({ r: rgb.r * brightness, g: rgb.g * brightness, b: rgb.b * brightness }).toHexString();
  }

  const offset = wrapDegrees(phase + (rainbow ? hsv.h : 0));
  if (density === 0) {
    const color = colorAt(offset);
    return `linear-gradient(${color}, ${color})`;
  }

  // 在色相分段点和波浪峰谷处设置色标，浏览器在段内插值并重复整个周期。
  const step = rainbow ? 60 : 180;
  const stops: string[] = [];
  for (let degrees = 0; degrees <= 360; degrees += step) {
    const position = (degrees - offset) / density * KEY_SIZE;
    stops.push(`${colorAt(degrees)} ${position}px`);
  }
  return `repeating-linear-gradient(${90 + (config.direction ?? 0)}deg, ${stops.join(', ')})`;
}

export function useRgbBasePreview(config: Ref<IRGBBaseConfig> | undefined, enabled: () => boolean) {
  const mounted = ref(false);
  const elapsed = ref(0);
  let startedAt = 0;
  let frame: number | undefined;

  const animated = computed(() => mounted.value && enabled() && hasBaseEffect(config?.value.mode)
    && !!config?.value.speed && getRgbOutputLevel(config.value) > 0);
  function stop() {
    if (frame !== undefined) cancelAnimationFrame(frame);
    frame = undefined;
  }
  watch(animated, active => {
    stop();
    if (!active) return;
    function animate(now: number) {
      // 30 FPS 已足够展示底灯，避免每次屏幕刷新都重建渐变。
      if (now - startedAt - elapsed.value >= 1000 / 30) elapsed.value = now - startedAt;
      frame = requestAnimationFrame(animate);
    }
    frame = requestAnimationFrame(animate);
  }, { flush: 'post' });
  onMounted(() => {
    startedAt = performance.now();
    mounted.value = true;
  });
  onBeforeUnmount(stop);

  // 直接读取配置 ref，设备原地修改后 triggerRef 也能刷新预览。
  return computed(() => enabled() ? getRgbBaseBackground(config?.value, elapsed.value) : undefined);
}
