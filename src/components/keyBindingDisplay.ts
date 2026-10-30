import type { Component } from 'vue';
import type { Composer } from 'vue-i18n';
import {
  keyCodeToKeyName,
  rawKeyCodeToKeyName,
  keyModifierToKeyName,
  rawKeyModifierToKeyName,
  LayerControlToKeyName,
  MouseKeycodeToKeyName,
  rawMouseKeycodeToKeyName,
  KeyboardOperationToKeyName,
  rawKeyboardOperationToKeyName,
  KeyboardConfigToKeyName,
  ConsumerKeyToKeyName,
  rawConsumerKeyToKeyName,
  SystemKeyToKeyName,
  rawSystemKeyToKeyName,
  JoystickKeycodeToKeyName,
  MIDIKeyToKeyName,
  MIDINoteName,
  MacroKeycodeToKeyName,
  GamepadKeycodeToKeyName,
  rawGamepadKeycodeToKeyName,
  ScriptKeycodeToKeyName,
  rawScriptKeycodeToKeyName,
  keyCodeToString
} from "@/apis/utils";
import {
  Keycode,
  KeyModifier,
  MouseKeycode,
  KeyboardKeycode,
  KeyboardConfigCode,
  LayerControlKeycode,
  ConsumerKeycode,
  SystemRawKeycode,
  JoystickKeycode,
  MIDIKeycode,
  MacroKeycode,
  GamepadKeycode,
  ScriptKeycode
} from 'emi-keyboard-controller';
import {
  getKeycodeIcon,
  getMouseIcon,
  getConsumerIcon,
  getSystemIcon,
  getKeyboardOpIcon,
  getGamepadIcon,
  getModifierIcon,
  getShiftChar
} from './keyIcons';

export type KeyBindingItem =
  | {
      type: 'combined';
      modifiers: string[];
      modifierFullText: string;
      label?: string;
      icon?: Component;
      shiftChar?: string;
      description: string;
      category: string;
      code: string;
    }
  | {
      type: 'option';
      label: string;
      icon?: Component;
      shiftChar?: string;
      symbol?: boolean;
      modifier?: boolean;
      selected?: boolean;
      description?: string;
      category?: string;
      code?: string;
      showLabelWithIcon?: boolean;
    }
  | {
      type: 'configured';
      keycode: number;
      label: string;
      value: string;
      selected?: boolean;
      details?: string[];
    };


/** 按绑定键码生成键盘布局和按键录入区共用的展示信息。 */
export function getKeyBindingDisplay(binding: number, t: Composer['t']): KeyBindingItem {
  function formatKeycodeHex(val: number, pad = 4): string {
    return '0x' + (val & 0xFFFF).toString(16).toUpperCase().padStart(pad, '0');
  }

  function getNavigationKeyLabel(k: number | string): string {
    const num = Number(k);
    if (num === Keycode.UpArrow) return t('arrow_up', '上');
    if (num === Keycode.DownArrow) return t('arrow_down', '下');
    if (num === Keycode.LeftArrow) return t('arrow_left', '左');
    if (num === Keycode.RightArrow) return t('arrow_right', '右');
    return keyCodeToKeyName[num as Keycode] || String(k);
  }

  function getKeycodeDesc(k: number | string): string {
    const num = Number(k);
    if (num === Keycode.UpArrow) return `${t('arrow_up', '上')} (Up Arrow)`;
    if (num === Keycode.DownArrow) return `${t('arrow_down', '下')} (Down Arrow)`;
    if (num === Keycode.LeftArrow) return `${t('arrow_left', '左')} (Left Arrow)`;
    if (num === Keycode.RightArrow) return `${t('arrow_right', '右')} (Right Arrow)`;
    const name = keyCodeToKeyName[num as Keycode];
    const raw = rawKeyCodeToKeyName[num as Keycode];
    if (name && raw && name !== raw) {
      return `${name} (${raw})`;
    }
    return name || raw || String(k);
  }

  function getKeycodeCode(k: number | string): string {
    const num = Number(k);
    return `${formatKeycodeHex(num, 4)} (${num})`;
  }

  function getMouseDesc(k: number | string): string {
    const num = Number(k);
    const name = MouseKeycodeToKeyName[num as MouseKeycode];
    const raw = rawMouseKeycodeToKeyName[num as MouseKeycode];
    if (name && raw && name !== raw) {
      return `${name} (${raw})`;
    }
    return name || raw || String(k);
  }

  function getMouseCode(k: number | string): string {
    const num = Number(k);
    const full = (num << 8) | Keycode.MouseCollection;
    return `${formatKeycodeHex(full, 4)} (${full})`;
  }

  function getConsumerDesc(k: number | string): string {
    const num = Number(k);
    const name = ConsumerKeyToKeyName[num as ConsumerKeycode];
    const raw = rawConsumerKeyToKeyName[num as ConsumerKeycode];
    if (name && raw && name !== raw) {
      return `${name} (${raw})`;
    }
    return name || raw || String(k);
  }

  function getConsumerCode(k: number | string): string {
    const num = Number(k);
    const full = (num << 8) | Keycode.ConsumerCollection;
    return `${formatKeycodeHex(full, 4)} (${full})`;
  }

  function getSystemDesc(k: number | string): string {
    const num = Number(k);
    const name = SystemKeyToKeyName[num as SystemRawKeycode];
    const raw = rawSystemKeyToKeyName[num as SystemRawKeycode];
    if (name && raw && name !== raw) {
      return `${name} (${raw})`;
    }
    return name || raw || String(k);
  }

  function getSystemCode(k: number | string): string {
    const num = Number(k);
    const full = (num << 8) | Keycode.SystemCollection;
    return `${formatKeycodeHex(full, 4)} (${full})`;
  }

  function getScriptDesc(k: number | string): string {
    const num = Number(k);
    const name = ScriptKeycodeToKeyName[num as ScriptKeycode];
    const raw = rawScriptKeycodeToKeyName[num as ScriptKeycode];
    if (name && raw && name !== raw) {
      return `${name} (${raw})`;
    }
    return name || raw || String(k);
  }

  function getScriptCode(k: number | string): string {
    const num = Number(k);
    const full = (num << 8) | Keycode.ScriptCollection;
    return `${formatKeycodeHex(full, 4)} (${full})`;
  }

  function getGamepadDesc(k: number | string): string {
    const num = Number(k);
    const name = GamepadKeycodeToKeyName[num as GamepadKeycode];
    const raw = rawGamepadKeycodeToKeyName[num as GamepadKeycode];
    if (name && raw && name !== raw) {
      return `${name} (${raw})`;
    }
    return name || raw || String(k);
  }

  function getGamepadCode(k: number | string): string {
    const num = Number(k);
    const full = (num << 8) | Keycode.GamepadCollection;
    return `${formatKeycodeHex(full, 4)} (${full})`;
  }

  function getKeyboardOpDesc(k: number | string): string {
    const num = Number(k);
    const name = KeyboardOperationToKeyName[num as KeyboardKeycode];
    const raw = rawKeyboardOperationToKeyName[num as KeyboardKeycode];
    if (name && raw && name !== raw) {
      return `${name} (${raw})`;
    }
    return name || raw || String(k);
  }

  function getKeyboardOpCode(k: number | string): string {
    const num = Number(k);
    const full = (num << 8) | Keycode.KeyboardOperation;
    return `${formatKeycodeHex(full, 4)} (${full})`;
  }

  function getModifierDesc(key: string | number): string {
    const num = Number(key);
    const name = keyModifierToKeyName[num as KeyModifier];
    const raw = rawKeyModifierToKeyName[num as KeyModifier];
    if (name && raw && name !== raw) {
      return `${name} (${raw})`;
    }
    return name || raw || String(key);
  }

  function getModifierCode(key: string | number): string {
    const num = Number(key);
    return `${formatKeycodeHex(num << 8, 4)} (${num})`;
  }

  function getModifierShortName(code: string): string {
    switch (code) {
      case 'ControlLeft': return 'Ctrl';
      case 'ControlRight': return 'R-Ctrl';
      case 'ShiftLeft': return 'Shift';
      case 'ShiftRight': return 'R-Shift';
      case 'AltLeft': return 'Alt';
      case 'AltRight': return 'R-Alt';
      case 'MetaLeft': return 'Win';
      case 'MetaRight': return 'R-Win';
      default: return code.replace('Key', '').replace('Left', '').replace('Right', '');
    }
  }

  const val = binding & 0xFFFF;
  const code = val & 0xFF;
  const modifier = (val >> 8) & 0xFF;

  // 1. 特殊按键分类处理（code > ExSel 且不是 MouseCollection）
  if (code > Keycode.ExSel && code !== Keycode.MouseCollection) {
    // 透明键
    if (code === Keycode.KeyTransparent) {
      return {
        type: 'option',
        label: rawKeyCodeToKeyName[Keycode.KeyTransparent],
        symbol: true,
        selected: true,
        description: `${keyCodeToKeyName[Keycode.KeyTransparent]} (∇)`,
        code: formatKeycodeHex(Keycode.KeyTransparent),
        category: t('key_selector_others'),
      };
    }

    // 消费者多媒体按键
    if (code === Keycode.ConsumerCollection) {
      return {
        type: 'option',
        label: ConsumerKeyToKeyName[modifier as ConsumerKeycode] || String(modifier),
        icon: getConsumerIcon(modifier),
        showLabelWithIcon: false,
        selected: true,
        description: getConsumerDesc(modifier),
        code: getConsumerCode(modifier),
        category: t('key_selector_consumer'),
      };
    }

    // 系统电源按键
    if (code === Keycode.SystemCollection) {
      return {
        type: 'option',
        label: SystemKeyToKeyName[modifier as SystemRawKeycode] || String(modifier),
        icon: getSystemIcon(modifier),
        selected: true,
        description: getSystemDesc(modifier),
        code: getSystemCode(modifier),
        category: t('key_selector_system'),
      };
    }

    // 游戏手柄 (XInput)
    if (code === Keycode.GamepadCollection) {
      return {
        type: 'option',
        label: GamepadKeycodeToKeyName[modifier as GamepadKeycode] || String(modifier),
        icon: getGamepadIcon(modifier),
        selected: true,
        description: getGamepadDesc(modifier),
        code: getGamepadCode(modifier),
        category: t('key_selector_gamepad'),
      };
    }

    // 脚本按键
    if (code === Keycode.ScriptCollection) {
      return {
        type: 'option',
        label: ScriptKeycodeToKeyName[modifier as ScriptKeycode] || String(modifier),
        selected: true,
        description: getScriptDesc(modifier),
        code: getScriptCode(modifier),
        category: t('key_selector_script'),
      };
    }

    // 键盘功能操作 / 键盘配置
    if (code === Keycode.KeyboardOperation) {
      if ((modifier & 0x3F) < KeyboardKeycode.KeyboardConfigBase) {
        return {
          type: 'option',
          label: KeyboardOperationToKeyName[modifier as KeyboardKeycode] || String(modifier),
          icon: getKeyboardOpIcon(modifier),
          selected: true,
          description: getKeyboardOpDesc(modifier),
          code: getKeyboardOpCode(modifier),
          category: t('key_selector_keyboard'),
        };
      } else {
        const ctrl = (val >> 14) & 0x03;
        const target = (modifier & 0x3F) - KeyboardKeycode.KeyboardConfigBase;
        const modeLabel = ctrl === 0 ? t('key_turn_off') : ctrl === 1 ? t('key_turn_on') : t('key_toggle');
        const name = KeyboardConfigToKeyName[target as KeyboardConfigCode] || String(target);
        return {
          type: 'configured',
          keycode: val,
          label: t('key_selector_config_label', { name }),
          value: modeLabel,
          selected: true,
          details: [t('key_selector_keyboard_config')],
        };
      }
    }

    // 层切换控制
    if (code === Keycode.LayerControl) {
      const action = (modifier >> 4) & 0x0F;
      const layer = modifier & 0x0F;
      return {
        type: 'configured',
        keycode: val,
        label: LayerControlToKeyName[action as LayerControlKeycode] || t('key_selector_layer'),
        value: `${t('key_layer_prefix')}${layer}`,
        selected: true,
        details: [`${t('key_selector_layer_index')}: ${layer}`],
      };
    }

    // 宏控制
    if (code === Keycode.MacroCollection) {
      const action = (modifier >> 4) & 0x0F;
      const index = modifier & 0x0F;
      return {
        type: 'configured',
        keycode: val,
        label: MacroKeycodeToKeyName[action as MacroKeycode] || t('key_selector_macro'),
        value: `${t('key_selector_macro')} ${index}`,
        selected: true,
        details: [`${t('key_selector_macro_index')}: ${index}`],
      };
    }

    // MIDI Note
    if (code === Keycode.MIDINote) {
      const noteNumber = Math.min(127, modifier);
      const noteLabel = `${MIDINoteName[noteNumber % 12]}${Math.floor(noteNumber / 12)}`;
      return {
        type: 'configured',
        keycode: val,
        label: t('key_selector_midi_note'),
        value: noteLabel,
        selected: true,
        details: [
          `${t('key_selector_note')}: ${noteLabel} (${noteNumber})`,
          `${t('key_selector_octave')}: ${Math.floor(noteNumber / 12)}`
        ],
      };
    }

    // MIDI 集合
    if (code === Keycode.MIDICollection) {
      return {
        type: 'option',
        label: MIDIKeyToKeyName[modifier as MIDIKeycode] || String(modifier),
        selected: true,
        code: formatKeycodeHex(val),
        category: t('key_selector_midi'),
      };
    }

    // 游戏摇杆 (DInput)
    if (code === Keycode.JoystickCollection) {
      const joystickType = (val >> 13) & 0x0F;
      const joystickIndex = modifier & 0x1F;
      return {
        type: 'configured',
        keycode: val,
        label: JoystickKeycodeToKeyName[joystickType as JoystickKeycode] || t('key_selector_joystick'),
        value: `#${joystickIndex}`,
        selected: true,
        details: [t('key_selector_joystick'), `${t('key_selector_index')}: ${joystickIndex}`],
      };
    }

    // 用户自定义
    if (code === Keycode.KeyUser) {
      return {
        type: 'configured',
        keycode: val,
        label: t('key_selector_user'),
        value: `#${modifier}`,
        selected: true,
        details: [`${t('key_selector_user_id')}: ${modifier}`],
      };
    }

    // 动态键
    if (code === Keycode.DynamicKey) {
      return {
        type: 'configured',
        keycode: val,
        label: t('key_selector_dynamic_key', 'Dynamic Key'),
        value: `#${modifier}`,
        selected: true,
      };
    }

    // 其他未知特殊按键 fallback
    const parsed = keyCodeToString(val);
    return {
      type: 'configured',
      keycode: val,
      label: parsed.subString || 'Special',
      value: parsed.mainString || '',
      selected: true,
    };
  }

  // 鼠标动作的高字节表示动作编号，不是修饰键。
  if (code === Keycode.MouseCollection) {
    return {
      type: 'option',
      label: MouseKeycodeToKeyName[modifier as MouseKeycode] || `Mouse${modifier}`,
      icon: getMouseIcon(modifier),
      selected: true,
      description: getMouseDesc(modifier),
      code: getMouseCode(modifier),
      category: t('key_selector_mouse'),
    };
  }

  // 3. 普通键盘按键 + 修饰键
  const modMap: Record<string, KeyModifier> = {
    ControlLeft: KeyModifier.KeyLeftCtrl,
    ShiftLeft: KeyModifier.KeyLeftShift,
    AltLeft: KeyModifier.KeyLeftAlt,
    MetaLeft: KeyModifier.KeyLeftGui,
    ControlRight: KeyModifier.KeyRightCtrl,
    ShiftRight: KeyModifier.KeyRightShift,
    AltRight: KeyModifier.KeyRightAlt,
    MetaRight: KeyModifier.KeyRightGui,
  };

  const modifierKeys = Object.entries(modMap)
    .filter(([, mask]) => (modifier & mask) !== 0)
    .map(([name]) => name);
  const hasModifiers = modifierKeys.length > 0;
  const hid = code;
  const hasRegularKey = hid > 0 && hid !== Keycode.NoEvent;

  // 3.1 修饰键与普通按键合并到同一个按键上显示
  if (hasModifiers && hasRegularKey) {
    const modifierShortList = modifierKeys.map(getModifierShortName);
    const modifierFullText = modifierKeys
      .map(m => (modMap[m] !== undefined ? keyModifierToKeyName[modMap[m]] : m))
      .join(' + ');
    const mainDesc = getKeycodeDesc(hid);
    const mainLabel = getNavigationKeyLabel(hid);

    return {
      type: 'combined',
      modifiers: modifierShortList,
      modifierFullText,
      label: mainLabel,
      icon: getKeycodeIcon(hid),
      shiftChar: getShiftChar(hid),
      description: `${modifierFullText} + ${mainDesc}`,
      category: t('key_selector_normal'),
      code: `${formatKeycodeHex(val)} (${val})`,
    };
  }

  // 3.2 只有修饰键，没有普通按键
  if (hasModifiers && !hasRegularKey) {
    if (modifierKeys.length === 1) {
      const mod = modifierKeys[0];
      const modEnum = modMap[mod];
      return {
        type: 'option',
        label: (modEnum !== undefined ? keyModifierToKeyName[modEnum] : undefined) || mod,
        icon: modEnum !== undefined ? getModifierIcon(modEnum) : undefined,
        modifier: true,
        selected: true,
        description: modEnum !== undefined ? getModifierDesc(modEnum) : mod,
        code: modEnum !== undefined ? getModifierCode(modEnum) : formatKeycodeHex(val),
        category: t('key_selector_modifiers'),
      };
    } else {
      // 多个修饰键组合，例如 Ctrl + Alt
      const modifierShortList = modifierKeys.map(getModifierShortName);
      const modifierFullText = modifierKeys
        .map(m => (modMap[m] !== undefined ? keyModifierToKeyName[modMap[m]] : m))
        .join(' + ');
      return {
        type: 'combined',
        modifiers: modifierShortList,
        modifierFullText,
        description: modifierFullText,
        category: t('key_selector_modifiers'),
        code: `${formatKeycodeHex(val)} (${val})`,
      };
    }
  }

  // 3.3 只有普通按键，没有修饰键
  if (!hasModifiers && hasRegularKey) {
    return {
      type: 'option',
      label: getNavigationKeyLabel(hid),
      icon: getKeycodeIcon(hid),
      shiftChar: getShiftChar(hid),
      selected: true,
      description: getKeycodeDesc(hid),
      code: getKeycodeCode(hid),
      category: t('key_selector_normal'),
    };
  }

  // 3.4 无事件（未按下或清空后）
  return {
    type: 'option',
    label: keyCodeToKeyName[Keycode.NoEvent] || 'NoEvent',
    selected: false,
    description: getKeycodeDesc(Keycode.NoEvent),
    code: getKeycodeCode(Keycode.NoEvent),
    category: t('key_selector_event'),
  };
}
