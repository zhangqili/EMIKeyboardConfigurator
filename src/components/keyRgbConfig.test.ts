import { describe, expect, it } from 'vitest';
import { computed, nextTick, ref, triggerRef, watchEffect } from 'vue';
import { RGBBaseConfig, RGBBaseMode, RGBMode, type IRGBConfig } from 'emi-keyboard-controller';
import { useKeyRgbConfig } from './keyRgbConfig';

function fixture() {
  // 控制器保留原始引用，读取 HID 回包时直接修改它。
  const raw: IRGBConfig[] = [{
    mode: RGBMode.RgbModeFixed, speed: 0, rgb: { red: 0, green: 0, blue: 0 },
  }];
  const configs = ref(raw);
  const id = ref(0);
  const { rgbMode, rgbSpeed, rgbColor } = useKeyRgbConfig(configs, () => id.value);
  // 模拟 Key.vue 中的底色及插槽对显示值的依赖。
  const color = computed(() => configs.value[id.value] ? rgbColor.value : undefined);
  let displayed: unknown;
  const stop = watchEffect(() => {
    displayed = { mode: rgbMode.value, speed: rgbSpeed.value, color: color.value };
  });
  return { raw, configs, id, displayed: () => displayed, stop };
}

describe('key RGB configuration refresh', () => {
  it('设备原地修改配置后，triggerRef 刷新模式、速度和颜色', async () => {
    const f = fixture();
    try {
      expect(f.displayed()).toEqual({ mode: RGBMode.RgbModeFixed, speed: 0, color: '#000000' });
      f.raw[0].mode = RGBMode.RgbModeCycle;
      f.raw[0].speed = 120;
      Object.assign(f.raw[0].rgb, { red: 255, green: 0, blue: 128 });
      // 对应 DeviceWorkspace.updateData() 的设备读取完成通知。
      triggerRef(f.configs);
      await nextTick();
      expect(f.displayed()).toEqual({ mode: RGBMode.RgbModeCycle, speed: 120, color: '#FF0080' });

      f.raw[0].speed = 240;
      triggerRef(f.configs);
      await nextTick();
      expect(f.displayed()).toEqual({ mode: RGBMode.RgbModeCycle, speed: 240, color: '#FF0080' });
    } finally {
      f.stop();
    }
  });

  it('面板编辑配置时无需 triggerRef 即可更新', async () => {
    const f = fixture();
    try {
      f.configs.value[0].mode = RGBMode.RgbModeTrigger;
      f.configs.value[0].speed = 42;
      f.configs.value[0].rgb.green = 255;
      await nextTick();
      expect(f.displayed()).toEqual({ mode: RGBMode.RgbModeTrigger, speed: 42, color: '#00FF00' });
    } finally {
      f.stop();
    }
  });

  it.each(Object.values(RGBMode).filter((mode): mode is RGBMode => typeof mode === 'number'))(
    '按键模式 %s 在零亮度或关闭时恢复默认底色，空白模式允许按键层发光', mode => {
      const configs = ref<IRGBConfig[]>([{
        mode, speed: 42, rgb: { red: 255, green: 128, blue: 64 },
      }]);
      const base = ref(new RGBBaseConfig());
      const { rgbMode, rgbSpeed, rgbColor, rgbOutputColor } = useKeyRgbConfig(configs, () => 0, base);
      expect(rgbOutputColor.value).toBe('#FF8040');
      base.value.brightness = 128;
      expect(rgbOutputColor.value).toBe('#804020');
      base.value.brightness = 0;
      expect(rgbOutputColor.value).toBeUndefined();
      base.value.brightness = 255;
      base.value.mode = RGBBaseMode.RgbBaseModeOff;
      expect(rgbOutputColor.value).toBeUndefined();
      base.value.mode = RGBBaseMode.RgbBaseModeBlank;
      expect(rgbOutputColor.value).toBe('#FF8040');
      expect([rgbMode.value, rgbSpeed.value, rgbColor.value]).toEqual([mode, 42, '#FF8040']);
      expect(configs.value[0].rgb).toEqual({ red: 255, green: 128, blue: 64 });
    },
  );

  it('设备原地更新全局亮度和关闭状态后，triggerRef 同步刷新键帽底色', () => {
    const raw = new RGBBaseConfig();
    const base = ref(raw);
    const configs = ref<IRGBConfig[]>([{
      mode: RGBMode.RgbModeFixed, speed: 0, rgb: { red: 255, green: 255, blue: 255 },
    }]);
    const { rgbOutputColor } = useKeyRgbConfig(configs, () => 0, base);
    expect(rgbOutputColor.value).toBe('#FFFFFF');
    raw.brightness = 64;
    triggerRef(base);
    expect(rgbOutputColor.value).toBe('#404040');
    raw.mode = RGBBaseMode.RgbBaseModeOff;
    triggerRef(base);
    expect(rgbOutputColor.value).toBeUndefined();
    raw.mode = RGBBaseMode.RgbBaseModeBlank;
    triggerRef(base);
    expect(rgbOutputColor.value).toBe('#404040');
  });

  it('启用灯效时，配置的黑色仍正常显示为黑色', () => {
    const configs = ref<IRGBConfig[]>([{
      mode: RGBMode.RgbModeFixed, speed: 0, rgb: { red: 0, green: 0, blue: 0 },
    }]);
    const base = ref(new RGBBaseConfig());
    const { rgbOutputColor } = useKeyRgbConfig(configs, () => 0, base);
    expect(rgbOutputColor.value).toBe('#000000');
    base.value.brightness = 0;
    expect(rgbOutputColor.value).toBeUndefined();
    base.value.brightness = 255;
    expect(rgbOutputColor.value).toBe('#000000');
  });
});
