import { describe, expect, it, vi } from 'vitest';
import { computed, createRenderer, nextTick, ref, triggerRef, type ComputedRef } from 'vue';
import { RGBBaseConfig, RGBBaseMode } from 'emi-keyboard-controller';
import { getRgbBaseBackground, useRgbBasePreview } from './rgbBasePreview';

function fixture(mode = RGBBaseMode.RgbBaseModeRainbow) {
  return Object.assign(new RGBBaseConfig(), {
    mode,
    rgb: { red: 255, green: 0, blue: 0 },
    secondary_rgb: { red: 0, green: 0, blue: 255 },
    density: 60,
    speed: 60,
  });
}

describe('RGB base layer preview', () => {
  it('关闭、空白和没有配置时不绘制基础层', () => {
    expect(getRgbBaseBackground(undefined)).toBeUndefined();
    expect(getRgbBaseBackground(fixture(RGBBaseMode.RgbBaseModeOff))).toBeUndefined();
    expect(getRgbBaseBackground(fixture(RGBBaseMode.RgbBaseModeBlank))).toBeUndefined();
  });

  it('彩虹以键宽为单位保持密度，并沿配置方向流动', () => {
    const config = fixture();
    const initial = getRgbBaseBackground(config)!;
    expect(initial).toContain('90deg');
    expect(initial).toContain('#ff0000 0px');
    expect(initial).toContain('#ffff00 54px');
    expect(initial).toContain('#ff0000 324px');
    expect(getRgbBaseBackground(config, 1000)).toContain('#ffff00 0px');
    config.direction = 90;
    config.density = 120;
    expect(getRgbBaseBackground(config)).toContain('180deg');
    expect(getRgbBaseBackground(config)).toContain('#ffff00 27px');
  });

  it('零密度时显示同步变色，速度为零时保持静止，负速度反向循环', () => {
    const config = fixture();
    config.density = 0;
    expect(getRgbBaseBackground(config)).toBe('linear-gradient(#ff0000, #ff0000)');
    expect(getRgbBaseBackground(config, 1000)).toBe('linear-gradient(#ffff00, #ffff00)');
    config.speed = 0;
    expect(getRgbBaseBackground(config, 1000)).toBe(getRgbBaseBackground(config));
    config.speed = -60;
    expect(getRgbBaseBackground(config, 1000)).toBe('linear-gradient(#ff00ff, #ff00ff)');
  });

  it('彩虹保留主色的饱和度、明度和起始色相', () => {
    const config = fixture();
    config.density = 0;
    config.rgb = { red: 0, green: 128, blue: 0 };
    expect(getRgbBaseBackground(config)).toBe('linear-gradient(#008000, #008000)');
    expect(getRgbBaseBackground(config, 1000)).toBe('linear-gradient(#008080, #008080)');
    config.rgb = { red: 128, green: 128, blue: 128 };
    expect(getRgbBaseBackground(config, 1000)).toBe('linear-gradient(#808080, #808080)');
  });

  it('波浪在主色与次要颜色之间往返插值，亮度作用于整个基础层', () => {
    const config = fixture(RGBBaseMode.RgbBaseModeWave);
    expect(getRgbBaseBackground(config)).toContain('#0000ff 162px');
    config.density = 0;
    expect(getRgbBaseBackground(config, 1500)).toBe('linear-gradient(#800080, #800080)');
    expect(getRgbBaseBackground(config, 3000)).toBe('linear-gradient(#0000ff, #0000ff)');
    expect(getRgbBaseBackground(config, 6000)).toBe('linear-gradient(#ff0000, #ff0000)');
    config.brightness = 128;
    expect(getRgbBaseBackground(config)).toBe('linear-gradient(#800000, #800000)');
    config.brightness = 0;
    expect(getRgbBaseBackground(config, 3000)).toBeUndefined();
  });

  it('设备原地修改配置后，triggerRef 刷新预览；表单编辑也立即生效', () => {
    const raw = fixture();
    raw.density = 0;
    const config = ref(raw);
    const background = computed(() => getRgbBaseBackground(config.value));
    expect(background.value).toBe('linear-gradient(#ff0000, #ff0000)');
    raw.rgb.green = 255;
    triggerRef(config);
    expect(background.value).toBe('linear-gradient(#ffff00, #ffff00)');
    config.value.brightness = 0;
    expect(background.value).toBeUndefined();
  });

  it('仅在可见且有动态效果时调度动画，卸载时取消剩余帧', async () => {
    const frames = new Map<number, FrameRequestCallback>();
    let frameId = 0;
    vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => {
      frames.set(++frameId, callback);
      return frameId;
    });
    vi.stubGlobal('cancelAnimationFrame', (id: number) => frames.delete(id));
    const clock = vi.spyOn(performance, 'now').mockReturnValue(100);
    // 内存渲染器只运行 Vue 生命周期，无需浏览器或 DOM。
    const renderer = createRenderer<Record<string, unknown>, Record<string, unknown>>({
      createElement: () => ({}), createText: () => ({}), createComment: () => ({}),
      insert: () => {}, remove: () => {}, patchProp: () => {},
      setText: () => {}, setElementText: () => {}, parentNode: () => null, nextSibling: () => null,
    });
    const raw = fixture();
    raw.density = 0;
    const config = ref(raw);
    const visible = ref(true);
    let background!: ComputedRef<string | undefined>;
    const app = renderer.createApp({
      setup() {
        background = useRgbBasePreview(config, () => visible.value);
        expect(frames.size).toBe(0);
        return () => null;
      },
    });
    app.mount({});
    try {
      await nextTick();
      expect(frames.size).toBe(1);
      const [id, callback] = frames.entries().next().value!;
      frames.delete(id);
      callback(1100);
      expect(background.value).toBe('linear-gradient(#ffff00, #ffff00)');
      expect(frames.size).toBe(1);

      config.value.speed = 0;
      await nextTick();
      expect(frames.size).toBe(0);
      config.value.speed = 60;
      await nextTick();
      expect(frames.size).toBe(1);

      visible.value = false;
      await nextTick();
      expect(background.value).toBeUndefined();
      expect(frames.size).toBe(0);
      visible.value = true;
      await nextTick();
      expect(frames.size).toBe(1);

      config.value.brightness = 0;
      await nextTick();
      expect(background.value).toBeUndefined();
      expect(frames.size).toBe(0);
      config.value.brightness = 255;
      await nextTick();
      expect(background.value).toBeDefined();
      expect(frames.size).toBe(1);

      raw.mode = RGBBaseMode.RgbBaseModeOff;
      triggerRef(config);
      await nextTick();
      expect(background.value).toBeUndefined();
      expect(frames.size).toBe(0);
      config.value.mode = RGBBaseMode.RgbBaseModeWave;
      await nextTick();
      expect(frames.size).toBe(1);
    } finally {
      app.unmount();
      expect(frames.size).toBe(0);
      clock.mockRestore();
      vi.unstubAllGlobals();
    }
  });
});
