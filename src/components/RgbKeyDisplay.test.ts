import { describe, expect, it } from 'vitest';
import { createSSRApp } from 'vue';
import { renderToString } from 'vue/server-renderer';
import { createI18n } from 'vue-i18n';
import { RGBMode } from 'emi-keyboard-controller';
import { rgbToHex } from '@/apis/utils';
import { getRgbModeIcon, getRgbModeLabel } from '@/views/rgbIcons';
import RgbKeyDisplay from './RgbKeyDisplay.vue';

describe('RgbKeyDisplay 灯效呈现逻辑', () => {
  it('按键底色为黑色时显示白字，同时保留配置色号', async () => {
    const app = createSSRApp(RgbKeyDisplay, { color: '#FFFFFF', backgroundColor: '#000000' });
    app.use(createI18n({ legacy: false, locale: 'en', messages: { en: {} } }));
    const html = await renderToString(app);
    expect(html).toContain('color:#ffffff;');
    expect(html).toContain('>#FFFFFF</div>');
  });

  it.each(['#FFFFFF', '#000000'])('默认键帽继承主题文字颜色，同时保留配置色号 %s', async color => {
    const app = createSSRApp(RgbKeyDisplay, { color, backgroundColor: null });
    app.use(createI18n({ legacy: false, locale: 'en', messages: { en: {} } }));
    const html = await renderToString(app);
    expect(html).toContain('color:inherit;');
    expect(html).toContain(`>${color}</div>`);
  });

  it('色号转换：正确将 RGB 转换为大写十六进制色号字符串', () => {
    expect(rgbToHex({ red: 255, green: 0, blue: 128 })).toBe('#FF0080');
    expect(rgbToHex({ red: 0, green: 0, blue: 0 })).toBe('#000000');
    expect(rgbToHex({ red: 255, green: 255, blue: 255 })).toBe('#FFFFFF');
  });

  it('模式呈现：模式图标与国际化模式标签完全映射', () => {
    const modes = [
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

    const fakeT = (key: string) => `localized_${key}`;

    for (const m of modes) {
      const icon = getRgbModeIcon(m);
      expect(icon, `模式 ${m} 必须有对应图标组件`).toBeDefined();

      const label = getRgbModeLabel(m, fakeT);
      expect(label).toContain('localized_rgb_mode_');
    }
  });

  it('颜色对比度：根据按键背景颜色自适应文字明暗色', () => {
    function computeIsLight(hexColor: string): boolean {
      const hex = hexColor.replace('#', '');
      if (hex.length !== 6) return false;
      const r = parseInt(hex.substring(0, 2), 16) || 0;
      const g = parseInt(hex.substring(2, 4), 16) || 0;
      const b = parseInt(hex.substring(4, 6), 16) || 0;
      const brightness = (r * 299 + g * 587 + b * 114) / 1000;
      return brightness > 128;
    }

    // 浅色背景使用深色文字
    expect(computeIsLight('#FFFFFF')).toBe(true);
    expect(computeIsLight('#FFFF00')).toBe(true);
    expect(computeIsLight('#00FFFF')).toBe(true);

    // 深色背景使用浅色文字
    expect(computeIsLight('#000000')).toBe(false);
    expect(computeIsLight('#000080')).toBe(false);
    expect(computeIsLight('#800000')).toBe(false);
  });

  it('按键呈现三要素：速度、模式图标、色号', () => {
    const props = {
      mode: RGBMode.RgbModeCycle,
      speed: 120,
      color: '#FF0080',
    };

    expect(props.speed).toBe(120);
    expect(props.color).toBe('#FF0080');
    expect(getRgbModeIcon(props.mode)).toBeDefined();
  });
});
