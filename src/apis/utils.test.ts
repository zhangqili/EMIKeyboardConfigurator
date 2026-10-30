import { describe, it, expect, beforeEach } from 'vitest';
import { setI18nLanguage } from '@/locales/i18n';
import { 
  keyCodeToKeyName, 
  MouseKeycodeToKeyName, 
  ConsumerKeyToKeyName, 
  LayerControlToKeyName,
  keyCodeToString 
} from './utils';
import { Keycode, MouseKeycode, ConsumerKeycode, LayerControlKeycode, KeyboardKeycode, KeyboardConfigCode } from 'emi-keyboard-controller';

describe('Keycode multi-language support (i18n)', () => {
  beforeEach(() => {
    setI18nLanguage('en');
  });

  it('translates standard keyboard keys reactively', () => {
    setI18nLanguage('en');
    expect(keyCodeToKeyName[Keycode.Enter]).toBe('Enter');
    expect(keyCodeToKeyName[Keycode.Spacebar]).toBe('Space');
    expect(keyCodeToKeyName[Keycode.Delete]).toBe('Delete');

    setI18nLanguage('zh');
    expect(keyCodeToKeyName[Keycode.Enter]).toBe('回车');
    expect(keyCodeToKeyName[Keycode.Spacebar]).toBe('空格');
    expect(keyCodeToKeyName[Keycode.Delete]).toBe('删除 (Del)');
  });

  it('translates mouse keys reactively', () => {
    setI18nLanguage('en');
    expect(MouseKeycodeToKeyName[MouseKeycode.MouseLButton]).toBe('Mouse Left Button');
    expect(MouseKeycodeToKeyName[MouseKeycode.MouseWheelUp]).toBe('Mouse Wheel Up');

    setI18nLanguage('zh');
    expect(MouseKeycodeToKeyName[MouseKeycode.MouseLButton]).toBe('鼠标左键');
    expect(MouseKeycodeToKeyName[MouseKeycode.MouseWheelUp]).toBe('滚轮上滚');
  });

  it('translates consumer media keys reactively', () => {
    setI18nLanguage('en');
    expect(ConsumerKeyToKeyName[ConsumerKeycode.ConsumerTransportPlayPause]).toBe('Play/Pause');
    expect(ConsumerKeyToKeyName[ConsumerKeycode.ConsumerAudioMute]).toBe('Mute');

    setI18nLanguage('zh');
    expect(ConsumerKeyToKeyName[ConsumerKeycode.ConsumerTransportPlayPause]).toBe('播放/暂停');
    expect(ConsumerKeyToKeyName[ConsumerKeycode.ConsumerAudioMute]).toBe('静音');
  });

  it('translates layer controls reactively', () => {
    setI18nLanguage('en');
    expect(LayerControlToKeyName[LayerControlKeycode.LayerMomentary]).toBe('Temporarily switch to');
    expect(LayerControlToKeyName[LayerControlKeycode.LayerToggle]).toBe('Toggle');

    setI18nLanguage('zh');
    expect(LayerControlToKeyName[LayerControlKeycode.LayerMomentary]).toBe('临时切换至 (按下时)');
    expect(LayerControlToKeyName[LayerControlKeycode.LayerToggle]).toBe('切换层状态');
  });

  it('formats compound keycodes with localized prefixes via keyCodeToString', () => {
    // Layer key: layer 2 with Momentary
    const layerBinding = (LayerControlKeycode.LayerMomentary << 12) | (2 << 8) | Keycode.LayerControl;
    
    setI18nLanguage('en');
    let res = keyCodeToString(layerBinding);
    expect(res.mainString).toBe('Layer 2');
    expect(res.subString).toBe('Temporarily switch to');

    setI18nLanguage('zh');
    res = keyCodeToString(layerBinding);
    expect(res.mainString).toBe('层 2');
    expect(res.subString).toBe('临时切换至 (按下时)');

    // User key: User 8
    const userBinding = (8 << 8) | Keycode.KeyUser;
    setI18nLanguage('en');
    expect(keyCodeToString(userBinding).subString).toBe('User 8');

    setI18nLanguage('zh');
    expect(keyCodeToString(userBinding).subString).toBe('用户 8');

    // Keyboard Config: Turn off Debug
    const kbConfigBinding = (0 << 14) | ((KeyboardConfigCode.KeyboardConfigDebug + KeyboardKeycode.KeyboardConfigBase) << 8) | Keycode.KeyboardOperation;
    setI18nLanguage('en');
    res = keyCodeToString(kbConfigBinding);
    expect(res.subString).toBe('Turn off');
    expect(res.mainString).toBe('Debug');

    setI18nLanguage('zh');
    res = keyCodeToString(kbConfigBinding);
    expect(res.subString).toBe('关闭');
    expect(res.mainString).toBe('调试模式');
  });
});

