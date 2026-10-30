<script setup lang="ts">
import { computed, ref, nextTick, watch, onBeforeUnmount, onMounted } from 'vue';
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
  ConsumerKeyToKeyName, 
  rawConsumerKeyToKeyName,
  SystemKeyToKeyName, 
  rawSystemKeyToKeyName,
  JoystickKeycodeToKeyName, 
  MIDIKeyToKeyName, 
  MIDINoteName, 
  KeyboardConfigToKeyName, 
  MacroKeycodeToKeyName, 
  GamepadKeycodeToKeyName, 
  rawGamepadKeycodeToKeyName,
  ScriptKeycodeToKeyName,
  rawScriptKeycodeToKeyName
} from "@/apis/utils";
import { 
  Keycode, 
  KeyModifier, 
  LayerControlKeycode, 
  MouseKeycode, 
  KeyboardKeycode, 
  ConsumerKeycode, 
  SystemRawKeycode, 
  JoystickKeycode, 
  MIDIKeycode, 
  KeyboardConfigCode, 
  MacroKeycode, 
  GamepadKeycode, 
  ScriptKeycode 
} from "emi-keyboard-controller";
import { 
  type SelectOption, 
  type ScrollbarInst,
  NScrollbar, 
  NList, 
  NFlex, 
  NButton,
  NInput, 
  NInputGroup, 
  NInputGroupLabel, 
  NInputNumber, 
  NSelect, 
  NGrid, 
  NGi, 
  NBackTop, 
  NAnchor, 
  NAnchorLink, 
  NEmpty, 
  NTabs, 
  NTab, 
  NIcon,
  useThemeVars
} from 'naive-ui';
import { SearchOutlined } from '@vicons/material';
import { useI18n } from 'vue-i18n';
import KeyButtonGroup from './KeyButtonGroup.vue';
import KeySelectorOption from './KeySelectorOption.vue';
import ConfiguredSelectorKey from './ConfiguredSelectorKey.vue';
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

const { t } = useI18n();
const themeVars = useThemeVars();

const binding = defineModel<number>("binding", { default: 0 });
const uid = Math.random().toString(36).substring(2, 8);

const activeCategory = ref<'all' | 'normal' | 'others'>('all');
const searchQuery = ref('');

// 枚举分组在 setup 时生成一次，保持传给列表组件的数组引用稳定。
const normalKeys = Object.keys(Keycode);
const keyGroups = {
  event: normalKeys.slice(Keycode.NoEvent, Keycode.ErrorUndefined + 1),
  alphabet: normalKeys.slice(Keycode.A, Keycode.Z + 1),
  numbertic: normalKeys.slice(Keycode.Key1, Keycode.Key0 + 1),
  control: normalKeys.slice(Keycode.Enter, Keycode.Tab + 1),
  symbols: normalKeys.slice(Keycode.Spacebar, Keycode.Slash + 1),
  function: normalKeys.slice(Keycode.CapsLock, Keycode.Pause + 1),
  navigation: normalKeys.slice(Keycode.Insert, Keycode.UpArrow + 1),
  keypad: normalKeys.slice(Keycode.NumLock, Keycode.KeypadDot + 1),
  additional_symbols_and_keys: normalKeys.slice(Keycode.NonUsBackslash, Keycode.KeypadEqual + 1),
  extended_function: normalKeys.slice(Keycode.F13, Keycode.F24 + 1),
  media_and_system_control: normalKeys.slice(Keycode.Execute, Keycode.VolumeDown + 1),
  locking: normalKeys.slice(Keycode.LockingCapsLock, Keycode.LockingScrollLock + 1),
  international: normalKeys.slice(Keycode.KeypadComma, Keycode.Lang9 + 1),
  additional_command_and_editing: normalKeys.slice(Keycode.AlternateErase, Keycode.ExSel + 1),
  consumer: Object.keys(ConsumerKeycode).slice(0, 0x31),
  system: Object.keys(SystemRawKeycode).slice(0, 5),
  script: Object.keys(ScriptKeycode).slice(0, 6),
  keyboard: Object.keys(KeyboardKeycode).slice(0, 14),
};
const modifierKeyRows = [Object.keys(KeyModifier).slice(1, 5), Object.keys(KeyModifier).slice(5, 9)];
const macroKeys = Object.keys(MacroKeycode).slice(MacroKeycode.MacroRecordingStart, MacroKeycode.MacroPlayingPause + 1);
const midiKeys = Object.keys(MIDIKeycode);
const midiKeyGroups = [
  [MIDIKeycode.On, MIDIKeycode.Toggle + 1],
  [MIDIKeycode.NoteC0, MIDIKeycode.NoteB0 + 1],
  [MIDIKeycode.NoteC1, MIDIKeycode.NoteB1 + 1],
  [MIDIKeycode.NoteC2, MIDIKeycode.NoteB2 + 1],
  [MIDIKeycode.NoteC3, MIDIKeycode.NoteB3 + 1],
  [MIDIKeycode.NoteC4, MIDIKeycode.NoteB4 + 1],
  [MIDIKeycode.OctaveN2, MIDIKeycode.OctaveUp + 1],
  [MIDIKeycode.TransposeN6, MIDIKeycode.TransposeUp + 1],
  [MIDIKeycode.Velocity0, MIDIKeycode.VelocityUp + 1],
  [MIDIKeycode.Channel1, MIDIKeycode.ChannelUp + 1],
  [MIDIKeycode.AllNotesOff, MIDIKeycode.PitchBendUp + 1],
].map(([start, end]) => midiKeys.slice(start, end));

const activeKeycode = computed(() => binding.value & 0xFF);
const activeParameter = computed(() => (binding.value >> 8) & 0xFF);
const isNormalKeyActive = (key: string | number) => activeKeycode.value === Number(key);
const collectionActive = (collection: Keycode) => (key: string | number) =>
  activeKeycode.value === collection && activeParameter.value === Number(key);
const isConsumerKeyActive = collectionActive(Keycode.ConsumerCollection);
const isSystemKeyActive = collectionActive(Keycode.SystemCollection);
const isScriptKeyActive = collectionActive(Keycode.ScriptCollection);
const isKeyboardKeyActive = (key: string | number) =>
  activeKeycode.value === Keycode.KeyboardOperation &&
  (activeParameter.value & 0x3F) < 0x20 && (activeParameter.value & 0x3F) === Number(key);

const getNormalKeyLabel = (key: string | number) => keyCodeToKeyName[Number(key) as Keycode];
const getConsumerKeyLabel = (key: string | number) => ConsumerKeyToKeyName[Number(key) as ConsumerKeycode];
const getSystemKeyLabel = (key: string | number) => SystemKeyToKeyName[Number(key) as SystemRawKeycode];
const getScriptKeyLabel = (key: string | number) => ScriptKeycodeToKeyName[Number(key) as ScriptKeycode];
const getKeyboardKeyLabel = (key: string | number) => KeyboardOperationToKeyName[Number(key) as KeyboardKeycode];

const allSections = computed(() => [
  { id: `key_selector_modifiers_${uid}`, title: t('key_selector_modifiers'), type: 'normal' },
  { id: `key_selector_event_${uid}`, title: t('key_selector_event'), type: 'normal' },
  { id: `key_selector_alphabet_${uid}`, title: t('key_selector_alphabet'), type: 'normal' },
  { id: `key_selector_numbertic_${uid}`, title: t('key_selector_numbertic'), type: 'normal' },
  { id: `key_selector_control_${uid}`, title: t('key_selector_control'), type: 'normal' },
  { id: `key_selector_symbols_${uid}`, title: t('key_selector_symbols'), type: 'normal' },
  { id: `key_selector_function_${uid}`, title: t('key_selector_function'), type: 'normal' },
  { id: `key_selector_navigation_${uid}`, title: t('key_selector_navigation'), type: 'normal' },
  { id: `key_selector_keypad_${uid}`, title: t('key_selector_keypad'), type: 'normal' },
  { id: `key_selector_additional_symbols_and_keys_${uid}`, title: t('key_selector_additional_symbols_and_keys'), type: 'normal' },
  { id: `key_selector_extended_function_${uid}`, title: t('key_selector_extended_function'), type: 'normal' },
  { id: `key_selector_media_and_system_control_${uid}`, title: t('key_selector_media_and_system_control'), type: 'normal' },
  { id: `key_selector_locking_${uid}`, title: t('key_selector_locking'), type: 'normal' },
  { id: `key_selector_international_${uid}`, title: t('key_selector_international'), type: 'normal' },
  { id: `key_selector_additional_command_and_editing_${uid}`, title: t('key_selector_additional_command_and_editing'), type: 'normal' },
  { id: `key_selector_mouse_${uid}`, title: t('key_selector_mouse'), type: 'others' },
  { id: `key_selector_consumer_${uid}`, title: t('key_selector_consumer'), type: 'others' },
  { id: `key_selector_system_${uid}`, title: t('key_selector_system'), type: 'others' },
  { id: `key_selector_script_${uid}`, title: t('key_selector_script'), type: 'others' },
  { id: `key_selector_gamepad_${uid}`, title: t('key_selector_gamepad'), type: 'others' },
  { id: `key_selector_joystick_${uid}`, title: t('key_selector_joystick'), type: 'others' },
  { id: `key_selector_midi_${uid}`, title: t('key_selector_midi'), type: 'others' },
  { id: `key_selector_midi_note_${uid}`, title: t('key_selector_midi_note'), type: 'others' },
  { id: `key_selector_macro_${uid}`, title: t('key_selector_macro'), type: 'others' },
  { id: `key_selector_layer_${uid}`, title: t('key_selector_layer'), type: 'others' },
  { id: `key_selector_keyboard_${uid}`, title: t('key_selector_keyboard'), type: 'others' },
  { id: `key_selector_keyboard_config_${uid}`, title: t('key_selector_keyboard_config'), type: 'others' },
  { id: `key_selector_user_${uid}`, title: t('key_selector_user'), type: 'others' },
  { id: `key_selector_transparent_${uid}`, title: t('key_selector_transparent'), type: 'others' },
]);

const filteredSections = computed(() => {
  if (activeCategory.value === 'all') return allSections.value;
  return allSections.value.filter(s => s.type === activeCategory.value);
});

function handleKeyModifierClick(key: number | string | Keycode) {
  const modValue = Number(key);
  if ((binding.value & 0xFF) > Keycode.ExSel) {
    binding.value = (modValue << 8) | Keycode.NoEvent;
    return;
  }
  let modifier = (binding.value >> 8) & 0xFF;
  if ((modifier & modValue) > 0) {
    modifier &= ~modValue;
  } else {
    modifier |= modValue;
  }
  binding.value = (binding.value & 0xFF) | (modifier << 8);
}

function handleKeycodeClick(key: number | string | Keycode) {
  binding.value = (binding.value & 0xFF00) | (key as number);
}

function handleFullKeycodeClick(key: number | string | Keycode) {
  binding.value = key as number;
}

function handleUserNumber(n: number | null) {
  user_number.value = n || 0;
  binding.value = ((user_number.value & 0xFF) << 8) | Keycode.KeyUser;
}

function handleLayerControl(value: string, _option: SelectOption) {
  binding.value = (Number(value) << 12) | (layer_value.value << 8) | Keycode.LayerControl;
}

function handleLayerNumber(n: number | null) {
  layer_value.value = n || 0;
  binding.value = (Number(layer_control_value.value) << 12) | (layer_value.value << 8) | Keycode.LayerControl;
}

function handleJoystickControl(value: string, _option: SelectOption) {
  binding.value = (Number(value) << 13) | (joystick_value.value << 8) | Keycode.JoystickCollection;
}

function handleJoystickNumber(n: number | null) {
  joystick_value.value = n || 0;
  binding.value = (Number(joystick_collection_value.value) << 13) | (joystick_value.value << 8) | Keycode.JoystickCollection;
}

function handleMIDINote(value: string, _option: SelectOption) {
  let temp_value = Number(value) + midi_value.value * 12;
  if (temp_value > 127) {
    temp_value = 127;
    midi_note_value.value = temp_value % 12;
    midi_value.value = Math.floor(temp_value / 12);
  }
  binding.value = (temp_value << 8) | Keycode.MIDINote;
}

function handleMIDINoteNumber(n: number | null) {
  midi_value.value = n || 0;
  let temp_value = (midi_note_value.value as number) + midi_value.value * 12;
  if (temp_value > 127) {
    temp_value = 127;
    midi_note_value.value = temp_value % 12;
    midi_value.value = Math.floor(temp_value / 12);
  }
  binding.value = (temp_value << 8) | Keycode.MIDINote;
}

function handleMacroIndex(n: number | null) {
  macro_index.value = n || 0;
  binding.value = getMacroBinding(macro_control_value.value);
}

function handleKeyboardConfigControl(value: string, _option: SelectOption) {
  keyboard_config_control_value.value = Number(value);
  binding.value = (keyboard_config_control_value.value << 14) | ((Number(keyboard_config_value.value) + KeyboardKeycode.KeyboardConfigBase) << 8) | Keycode.KeyboardOperation;
}

function handleKeyboardConfig(value: string, _option: SelectOption) {
  keyboard_config_value.value = value;
  binding.value = (keyboard_config_control_value.value << 14) | ((Number(value) + KeyboardKeycode.KeyboardConfigBase) << 8) | Keycode.KeyboardOperation;
}

const layer_options = computed(() => Object.keys(LayerControlKeycode).slice(0, 4).map((key) => ({
  value: key,
  label: LayerControlToKeyName[key as unknown as LayerControlKeycode]
})));

const keyboard_config_control_options = computed(() => [
  { value: 0, label: t('key_turn_off') },
  { value: 1, label: t('key_turn_on') },
  { value: 2, label: t('key_toggle') },
]);

const keyboard_config_options = computed(() => Object.keys(KeyboardConfigCode).slice(0, 4).map((key) => ({
  value: key,
  label: KeyboardConfigToKeyName[key as unknown as KeyboardConfigCode]
})));

const joystick_options = computed(() => Object.keys(JoystickKeycode).slice(0, 5).map((key) => ({
  value: key,
  label: JoystickKeycodeToKeyName[key as unknown as JoystickKeycode]
})));

const midi_note_options = MIDINoteName.map((key, index) => ({
  value: index,
  label: key
}));

const layer_value = ref(0);
const layer_control_value = ref((LayerControlKeycode.LayerMomentary as number).toString());
const joystick_value = ref(0);
const joystick_collection_value = ref((JoystickKeycode.JoystickButton as number).toString());
const midi_value = ref(0);
const midi_note_value = ref(0);
const macro_index = ref(0);
const macro_control_value = ref(MacroKeycode.MacroRecordingStart);
const keyboard_config_control_value = ref(2);
const keyboard_config_value = ref((KeyboardConfigCode.KeyboardConfigDebug as number).toString());
const user_number = ref(0);

// 键帽、提示与点击写入共用完整编码，避免沿用其他分类的高位参数。
const joystick_binding = computed(() =>
  (Number(joystick_collection_value.value) << 13) | (joystick_value.value << 8) | Keycode.JoystickCollection);
const midi_note_number = computed(() => Math.min(127, midi_note_value.value + midi_value.value * 12));
const midi_note_binding = computed(() => (midi_note_number.value << 8) | Keycode.MIDINote);
const midi_note_label = computed(() =>
  `${MIDINoteName[midi_note_number.value % 12]}${Math.floor(midi_note_number.value / 12)}`);
const layer_binding = computed(() =>
  (Number(layer_control_value.value) << 12) | (layer_value.value << 8) | Keycode.LayerControl);
const keyboard_config_binding = computed(() =>
  (keyboard_config_control_value.value << 14) | ((Number(keyboard_config_value.value) + KeyboardKeycode.KeyboardConfigBase) << 8) | Keycode.KeyboardOperation);
const user_binding = computed(() => ((user_number.value & 0xFF) << 8) | Keycode.KeyUser);

const joystick_details = computed(() => [t('key_selector_joystick'), `${t('key_selector_index')}: ${joystick_value.value}`]);
const midi_note_details = computed(() => [`${t('key_selector_note')}: ${midi_note_label.value} (${midi_note_number.value})`, `${t('key_selector_octave')}: ${Math.floor(midi_note_number.value / 12)}`]);
const macro_details = computed(() => [`${t('key_selector_macro_index')}: ${macro_index.value}`]);
const layer_details = computed(() => [`${t('key_selector_layer_index')}: ${layer_value.value}`]);
const keyboard_config_details = computed(() => [t('key_selector_keyboard_config')]);
const user_details = computed(() => [`${t('key_selector_user_id')}: ${user_number.value}`]);

function getMacroBinding(key: number | string): number {
  return (Number(key) << 12) | ((macro_index.value & 0x0F) << 8) | Keycode.MacroCollection;
}

// 双向响应外部 binding 的变化，保证下拉选框与数字框状态精准同步
watch(() => binding.value, (val) => {
  const code = val & 0xFF;
  const modifier = (val >> 8) & 0xFF;

  if (code === Keycode.LayerControl) {
    layer_control_value.value = ((modifier >> 4) & 0x0F).toString();
    layer_value.value = modifier & 0x0F;
  } else if (code === Keycode.JoystickCollection) {
    joystick_collection_value.value = ((val >> 13) & 0x0F).toString();
    joystick_value.value = modifier & 0x1F;
  } else if (code === Keycode.MIDINote) {
    midi_note_value.value = modifier % 12;
    midi_value.value = Math.floor(modifier / 12);
  } else if (code === Keycode.MacroCollection) {
    macro_index.value = modifier & 0x0F;
    macro_control_value.value = (modifier >> 4) & 0x0F;
  } else if (code === Keycode.KeyboardOperation) {
    if ((modifier & 0x3F) >= KeyboardKeycode.KeyboardConfigBase) {
      keyboard_config_control_value.value = (val >> 14) & 0x03;
      keyboard_config_value.value = ((modifier & 0x3F) - KeyboardKeycode.KeyboardConfigBase).toString();
    }
  } else if (code === Keycode.KeyUser) {
    user_number.value = modifier;
  }
}, { immediate: true });

// 鼠标按键子分类列表
const mouseButtonKeys = [
  MouseKeycode.MouseLButton,
  MouseKeycode.MouseRButton,
  MouseKeycode.MouseMButton,
  MouseKeycode.MouseForward,
  MouseKeycode.MouseBack,
];

const mouseWheelKeys = [
  MouseKeycode.MouseWheelUp,
  MouseKeycode.MouseWheelDown,
  MouseKeycode.MouseWheelLeft,
  MouseKeycode.MouseWheelRight,
];

const mouseMoveKeys = [
  MouseKeycode.MouseMoveUp,
  MouseKeycode.MouseMoveDown,
  MouseKeycode.MouseMoveLeft,
  MouseKeycode.MouseMoveRight,
];

// 游戏手柄 (XInput) 子分类列表
const gamepadActionKeys = [
  GamepadKeycode.GamepadA,
  GamepadKeycode.GamepadB,
  GamepadKeycode.GamepadX,
  GamepadKeycode.GamepadY,
];

const gamepadDpadKeys = [
  GamepadKeycode.GamepadUp,
  GamepadKeycode.GamepadDown,
  GamepadKeycode.GamepadLeft,
  GamepadKeycode.GamepadRight,
];

const gamepadTriggerKeys = [
  GamepadKeycode.GamepadLB,
  GamepadKeycode.GamepadRB,
  GamepadKeycode.GamepadLT,
  GamepadKeycode.GamepadRT,
  GamepadKeycode.GamepadLTAnalog,
  GamepadKeycode.GamepadRTAnalog,
];

const gamepadMenuKeys = [
  GamepadKeycode.GamepadBack,
  GamepadKeycode.GamepadStart,
  GamepadKeycode.GamepadGuide,
];

const gamepadStickKeys = [
  GamepadKeycode.GamepadLS,
  GamepadKeycode.GamepadRS,
  GamepadKeycode.GamepadLeftXPositive,
  GamepadKeycode.GamepadLeftXNegaitve,
  GamepadKeycode.GamepadLeftYPositive,
  GamepadKeycode.GamepadLeftYNegaitve,
  GamepadKeycode.GamepadRightXPositive,
  GamepadKeycode.GamepadRightXNegative,
  GamepadKeycode.GamepadRightYPositive,
  GamepadKeycode.GamepadRightYNegative,
];

// 搜索索引构建
interface SearchCatalogItem {
  id: string;
  name: string;
  englishName?: string;
  shiftChar?: string;
  category: string;
  value: number;
  isFullCode: boolean;
}

const searchCatalog = computed<SearchCatalogItem[]>(() => {
  const list: SearchCatalogItem[] = [];

  // 普通按键
  for (let k = Keycode.NoEvent; k <= Keycode.ExSel; k++) {
    const name = keyCodeToKeyName[k as Keycode];
    const rawName = rawKeyCodeToKeyName[k as Keycode];
    const shift = getShiftChar(k);
    if (name) {
      list.push({
        id: `norm_${k}`,
        name,
        englishName: rawName,
        shiftChar: shift,
        category: t('key_selector_normal'),
        value: k,
        isFullCode: false
      });
    }
  }

  // 鼠标按键
  [...mouseButtonKeys, ...mouseWheelKeys, ...mouseMoveKeys].forEach((num) => {
    const name = MouseKeycodeToKeyName[num as MouseKeycode];
    const rawName = rawMouseKeycodeToKeyName[num as MouseKeycode];
    if (name) {
      list.push({
        id: `mouse_${num}`,
        name,
        englishName: rawName,
        category: t('key_selector_mouse'),
        value: (num << 8) | Keycode.MouseCollection,
        isFullCode: true
      });
    }
  });

  // 消费者按键
  Object.keys(ConsumerKeycode).slice(0, 0x31).forEach((k) => {
    const num = Number(k);
    const name = ConsumerKeyToKeyName[num as ConsumerKeycode];
    const rawName = rawConsumerKeyToKeyName[num as ConsumerKeycode];
    if (name) {
      list.push({
        id: `consumer_${num}`,
        name,
        englishName: rawName,
        category: t('key_selector_consumer'),
        value: (num << 8) | Keycode.ConsumerCollection,
        isFullCode: true
      });
    }
  });

  // 系统控制按键
  Object.keys(SystemRawKeycode).slice(0, 5).forEach((k) => {
    const num = Number(k);
    const name = SystemKeyToKeyName[num as SystemRawKeycode];
    if (name) {
      list.push({
        id: `sys_${num}`,
        name,
        category: t('key_selector_system'),
        value: (num << 8) | Keycode.SystemCollection,
        isFullCode: true
      });
    }
  });

  // 游戏手柄
  [...gamepadActionKeys, ...gamepadDpadKeys, ...gamepadTriggerKeys, ...gamepadMenuKeys, ...gamepadStickKeys].forEach((num) => {
    const name = GamepadKeycodeToKeyName[num as GamepadKeycode];
    const rawName = rawGamepadKeycodeToKeyName[num as GamepadKeycode];
    if (name) {
      list.push({
        id: `gamepad_${num}`,
        name,
        englishName: rawName,
        category: t('key_selector_gamepad'),
        value: (num << 8) | Keycode.GamepadCollection,
        isFullCode: true
      });
    }
  });

  // 脚本
  Object.keys(ScriptKeycode).slice(0, 6).forEach((k) => {
    const num = Number(k);
    const name = ScriptKeycodeToKeyName[num as ScriptKeycode];
    if (name) {
      list.push({
        id: `script_${num}`,
        name,
        category: t('key_selector_script'),
        value: (num << 8) | Keycode.ScriptCollection,
        isFullCode: true
      });
    }
  });

  // 键盘控制
  Object.keys(KeyboardKeycode).slice(0, 14).forEach((k) => {
    const num = Number(k);
    const name = KeyboardOperationToKeyName[num as KeyboardKeycode];
    if (name) {
      list.push({
        id: `kb_${num}`,
        name,
        category: t('key_selector_keyboard'),
        value: (num << 8) | Keycode.KeyboardOperation,
        isFullCode: true
      });
    }
  });

  // 透明键
  list.push({
    id: 'transparent',
    name: keyCodeToKeyName[Keycode.KeyTransparent],
    englishName: 'Transparent',
    category: t('key_selector_others'),
    value: Keycode.KeyTransparent,
    isFullCode: true
  });

  return list;
});

const searchResults = computed(() => {
  const query = searchQuery.value.trim().toLowerCase();
  if (!query) return [];
  return searchCatalog.value.filter(item => 
    item.name.toLowerCase().includes(query) || 
    item.category.toLowerCase().includes(query) ||
    (item.englishName && item.englishName.toLowerCase().includes(query)) ||
    (item.shiftChar && item.shiftChar.toLowerCase().includes(query))
  ).slice(0, 80);
});

function handleSearchItemClick(item: SearchCatalogItem) {
  if (item.isFullCode) {
    handleFullKeycodeClick(item.value);
  } else {
    handleKeycodeClick(item.value);
  }
}

function isSearchItemActive(item: SearchCatalogItem): boolean {
  if (item.isFullCode) {
    return binding.value === item.value;
  }
  return (binding.value & 0xFF) === item.value;
}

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

function getSearchItemIcon(item: SearchCatalogItem) {
  if (item.id.startsWith('norm_')) {
    return getKeycodeIcon(item.value);
  }
  if (item.id.startsWith('mouse_')) {
    return getMouseIcon((item.value >> 8) & 0xFF);
  }
  if (item.id.startsWith('consumer_')) {
    return getConsumerIcon((item.value >> 8) & 0xFF);
  }
  if (item.id.startsWith('sys_')) {
    return getSystemIcon((item.value >> 8) & 0xFF);
  }
  if (item.id.startsWith('gamepad_')) {
    return getGamepadIcon((item.value >> 8) & 0xFF);
  }
  if (item.id.startsWith('kb_')) {
    return getKeyboardOpIcon((item.value >> 8) & 0xFF);
  }
  return undefined;
}

// 滚动定位与导航同步
const scrollContainerRef = ref<HTMLElement | null>(null);
const leftScrollbarRef = ref<ScrollbarInst | null>(null);
const rightPanelRef = ref<HTMLElement | null>(null);
const rightScrollbarRef = ref<ScrollbarInst | null>(null);
const activeSection = ref(allSections.value[0].id);

const containerHeight = ref(500);
let resizeObserver: ResizeObserver | null = null;

function updateContainerHeight() {
  const container = scrollContainerRef.value?.querySelector('.n-scrollbar-container') as HTMLElement | null;
  if (container && container.clientHeight > 100) {
    containerHeight.value = container.clientHeight;
  } else if (scrollContainerRef.value && scrollContainerRef.value.clientHeight > 100) {
    containerHeight.value = scrollContainerRef.value.clientHeight;
  }
}

// 底部空白高度设为容器视口高度减去最后一项高度（保留 80px），确保末尾各项均可滚动至顶部指定位置
const bottomSpacerStyle = computed(() => {
  const h = Math.max(300, containerHeight.value - 80);
  return {
    height: `${h}px`,
    width: '100%',
    pointerEvents: 'none' as const
  };
});

let isProgrammaticScrolling = false;
const wheelScrollDuration = 120;
const navigationScrollDuration = 450;
const wheelAnimationFrames: { left: number | null; right: number | null } = { left: null, right: null };

// NAnchor 自行根据滚动位置更新选中项，同步它实际显示的高亮状态。
watch(rightPanelRef, (panel, _previous, onCleanup) => {
  if (!panel) return;
  let highlightedSection: HTMLElement | null = null;
  const syncHighlight = () => {
    const href = panel.querySelector('.n-anchor-link--active > a')?.getAttribute('href');
    const target = href?.startsWith('#') ? document.getElementById(href.slice(1)) : null;
    const nextSection = target && scrollContainerRef.value?.contains(target) ? target : null;
    if (nextSection === highlightedSection) return;
    highlightedSection?.classList.remove('key-selector-section-highlight');
    highlightedSection = nextSection;
    highlightedSection?.classList.add('key-selector-section-highlight');
  };
  const observer = new MutationObserver(syncHighlight);
  observer.observe(panel, { attributes: true, attributeFilter: ['class'], childList: true, subtree: true });
  syncHighlight();
  onCleanup(() => {
    observer.disconnect();
    highlightedSection?.classList.remove('key-selector-section-highlight');
  });
}, { flush: 'post' });

function cancelWheelAnimation(side: 'left' | 'right') {
  const frame = wheelAnimationFrames[side];
  if (frame !== null) cancelAnimationFrame(frame);
  wheelAnimationFrames[side] = null;
}

function animateWheelScroll(container: HTMLElement, targetTop: number, side: 'left' | 'right', duration = wheelScrollDuration) {
  cancelWheelAnimation(side);
  const startTop = container.scrollTop;
  const startTime = performance.now();
  // 中断此前可能仍在运行的原生平滑滚动。
  container.scrollTo({ top: startTop, behavior: 'instant' });

  const step = (time: number) => {
    const progress = Math.min((time - startTime) / duration, 1);
    const eased = 1 - (1 - progress) ** 3;
    container.scrollTo({ top: startTop + (targetTop - startTop) * eased, behavior: 'instant' });
    if (progress < 1) {
      wheelAnimationFrames[side] = requestAnimationFrame(step);
    } else {
      wheelAnimationFrames[side] = null;
      if (side === 'left') {
        isProgrammaticScrolling = false;
      }
    }
  };
  wheelAnimationFrames[side] = requestAnimationFrame(step);
}

function scrollActiveAnchorIntoView(targetId: string, fromWheel = false) {
  nextTick(() => {
    if (fromWheel && targetId !== activeSection.value) return;
    if (rightPanelRef.value && rightScrollbarRef.value) {
      const targetSelector = `[href="#${targetId}"]`;
      const activeLink = rightPanelRef.value.querySelector(targetSelector) as HTMLElement | null;
      const containerEl = rightPanelRef.value.querySelector('.n-scrollbar-container') as HTMLElement | null;
      if (activeLink && containerEl) {
        const linkRect = activeLink.getBoundingClientRect();
        const containerRect = containerEl.getBoundingClientRect();
        // 当链接接近视野边缘时，滚动至中间位置
        if (linkRect.top < containerRect.top + 36 || linkRect.bottom > containerRect.bottom - 36) {
          const targetScrollTop = containerEl.scrollTop + (linkRect.top - containerRect.top) - (containerRect.height / 2) + (linkRect.height / 2);
          if (fromWheel) {
            animateWheelScroll(containerEl, Math.max(0, targetScrollTop), 'right');
          } else {
            rightScrollbarRef.value.scrollTo({ top: Math.max(0, targetScrollTop), behavior: 'smooth' });
          }
        }
      }
    }
  });
}

function scrollToSection(targetId: string, fromWheel = false) {
  const targetElement = document.getElementById(targetId);
  const container = scrollContainerRef.value?.querySelector('.n-scrollbar-container') as HTMLElement | null;
  if (targetElement && container && leftScrollbarRef.value) {
    const targetRect = targetElement.getBoundingClientRect();
    const containerRect = container.getBoundingClientRect();
    const targetScrollTop = container.scrollTop + (targetRect.top - containerRect.top) - 10;
    isProgrammaticScrolling = true;
    animateWheelScroll(container, Math.max(0, targetScrollTop), 'left', fromWheel ? wheelScrollDuration : navigationScrollDuration);
  } else {
    isProgrammaticScrolling = false;
  }
}

const handleAnchorClick = (e: MouseEvent) => {
  const link = (e.target as HTMLElement).closest('a');
  if (!link) return;

  const href = link.getAttribute('href');
  if (href && href.startsWith('#')) {
    e.preventDefault();
    e.stopPropagation();
    const targetId = href.slice(1);
    cancelWheelAnimation('left');
    cancelWheelAnimation('right');
    
    activeSection.value = targetId;
    scrollToSection(targetId);
    scrollActiveAnchorIntoView(targetId);
  }
};

const syncRightScroll = () => {
  if (isProgrammaticScrolling) return;
  if (!scrollContainerRef.value) return;
  const container = scrollContainerRef.value.querySelector('.n-scrollbar-container') as HTMLElement | null;
  if (!container) return;
  const containerTop = container.getBoundingClientRect().top;

  let currentId = activeSection.value;

  for (const section of allSections.value) {
    const el = document.getElementById(section.id);
    if (el) {
      const rect = el.getBoundingClientRect();
      if (rect.height === 0) continue;

      if (rect.top - containerTop <= 36) {
        currentId = section.id;
      } else {
        break;
      }
    }
  }

  if (currentId !== activeSection.value) {
    activeSection.value = currentId;
    scrollActiveAnchorIntoView(currentId);
  }
};

// 鼠标滚轮在侧边导航栏上下切换分类（直接响应滚轮）
function handleRightNavWheel(e: WheelEvent) {
  e.preventDefault();
  e.stopPropagation();

  if (e.deltaY === 0) return;

  const sections = filteredSections.value;
  if (!sections || sections.length === 0) return;

  const direction = e.deltaY > 0 ? 1 : -1;
  let currentIndex = sections.findIndex(s => s.id === activeSection.value);
  if (currentIndex === -1) {
    currentIndex = direction > 0 ? -1 : sections.length;
  }

  const targetIndex = Math.max(0, Math.min(sections.length - 1, currentIndex + direction));
  if (targetIndex !== currentIndex) {
    const targetSection = sections[targetIndex];
    activeSection.value = targetSection.id;
    cancelWheelAnimation('right');

    scrollToSection(targetSection.id, true);
    scrollActiveAnchorIntoView(targetSection.id, true);
  }
}

// 切换标签时若当前选中项不在新列表中，平滑同步至首项
watch(activeCategory, (newCat) => {
  cancelWheelAnimation('left');
  cancelWheelAnimation('right');
  isProgrammaticScrolling = false;
  if (newCat === 'all') return;
  const sections = filteredSections.value;
  if (sections.length > 0 && !sections.some(s => s.id === activeSection.value)) {
    const firstSection = sections[0];
    activeSection.value = firstSection.id;
    scrollToSection(firstSection.id);
    scrollActiveAnchorIntoView(firstSection.id);
  }
});

onMounted(() => {
  nextTick(() => {
    updateContainerHeight();
    const container = scrollContainerRef.value?.querySelector('.n-scrollbar-container') || scrollContainerRef.value;
    if (container && typeof ResizeObserver !== 'undefined') {
      resizeObserver = new ResizeObserver(() => {
        updateContainerHeight();
      });
      resizeObserver.observe(container);
    }
  });
});

onBeforeUnmount(() => {
  cancelWheelAnimation('left');
  cancelWheelAnimation('right');
  if (resizeObserver) {
    resizeObserver.disconnect();
    resizeObserver = null;
  }
});
</script>

<template>
  <div class="key-selector-container" @wheel.stop>
    <!-- 顶部搜索框 -->
    <div class="key-selector-header">
      <n-input
        v-model:value="searchQuery"
        size="small"
        round
        clearable
        :placeholder="t('key_selector_search_placeholder')"
      >
        <template #prefix>
          <n-icon :component="SearchOutlined" />
        </template>
      </n-input>
    </div>

    <!-- 搜索结果模式 -->
    <div v-if="searchQuery.trim()" class="key-selector-search-content">
      <n-scrollbar>
        <div v-if="searchResults.length === 0" style="padding: 48px 0;">
          <n-empty :description="t('key_selector_search_empty')" />
        </div>
        <n-flex v-else :size="0" style="padding: 12px;">
          <KeySelectorOption
            v-for="item in searchResults"
            :key="item.id"
            :aria-label="item.name"
            :selected="isSearchItemActive(item)"
            @click="handleSearchItemClick(item)"
            :label="item.value === Keycode.KeyTransparent ? rawKeyCodeToKeyName[Keycode.KeyTransparent] : item.name"
            :icon="getSearchItemIcon(item)"
            :shift-char="item.shiftChar"
            :symbol="item.value === Keycode.KeyTransparent"
            :description="`${item.name}${item.englishName && item.englishName !== item.name ? ` (${item.englishName})` : ''}`"
            :category="item.category"
            :code="`${formatKeycodeHex(item.value)} (${item.value})`"
          />
        </n-flex>
      </n-scrollbar>
    </div>

    <!-- 常规列表模式 -->
    <div v-else class="key-selector-body">
      <!-- 左侧按键配置列表 -->
      <div ref="scrollContainerRef" :id="`key-selector-scroll-container-${uid}`" class="key-selector-left">
        <n-scrollbar ref="leftScrollbarRef" :id="`left-key-scrollbar_${uid}`" @scroll="syncRightScroll">
          <n-list size="small" :show-divider="true">
            <!-- 修饰键组 -->
            <KeyButtonGroup :id="`key_selector_modifiers_${uid}`" :title="t('key_selector_modifiers')">
              <n-flex vertical :size="8" style="width: 100%;">
                <n-flex align="center" :size="8">
                  <n-button
                    :focusable="false"
                    size="medium"
                    type="warning"
                    secondary
                    @click="() => { binding = binding & 0xFF; }"
                  >
                    {{ t('key_selector_clear_modifiers') }}
                  </n-button>
                </n-flex>

                <n-flex :size="0" style="width: 100%;">
                  <n-flex :size="0">
                    <KeySelectorOption
                      modifier
                      v-for="key in modifierKeyRows[0]"
                      :key="key"
                      @click="handleKeyModifierClick(key)"
                      :selected="(((binding >> 8) & 0xFF & Number(key)) > 0) && (((binding) & 0xFF) <= Keycode.ExSel)"
                      :label="keyModifierToKeyName[Number(key) as KeyModifier]"
                      :icon="getModifierIcon(key)"
                      :description="getModifierDesc(key)"
                      :code="getModifierCode(key)"
                    />
                  </n-flex>

                  <n-flex :size="0">
                    <KeySelectorOption
                      modifier
                      v-for="key in modifierKeyRows[1]"
                      :key="key"
                      @click="handleKeyModifierClick(key)"
                      :selected="(((binding >> 8) & 0xFF & Number(key)) > 0) && (((binding) & 0xFF) <= Keycode.ExSel)"
                      :label="keyModifierToKeyName[Number(key) as KeyModifier]"
                      :icon="getModifierIcon(key)"
                      :description="getModifierDesc(key)"
                      :code="getModifierCode(key)"
                    />
                  </n-flex>
                </n-flex>
              </n-flex>
            </KeyButtonGroup>

            <KeyButtonGroup :id="`key_selector_event_${uid}`" :title="t('key_selector_event')"
              :keys="keyGroups.event"
              :active-fn="isNormalKeyActive"
              :label-fn="getNormalKeyLabel"
              :desc-fn="getKeycodeDesc"
              :code-fn="getKeycodeCode"
              @click-key="handleKeycodeClick" />

            <KeyButtonGroup :id="`key_selector_alphabet_${uid}`" :title="t('key_selector_alphabet')"
              :keys="keyGroups.alphabet"
              :active-fn="isNormalKeyActive"
              :label-fn="getNormalKeyLabel"
              :desc-fn="getKeycodeDesc"
              :code-fn="getKeycodeCode"
              @click-key="handleKeycodeClick" />

            <KeyButtonGroup :id="`key_selector_numbertic_${uid}`" :title="t('key_selector_numbertic')"
              :keys="keyGroups.numbertic"
              :active-fn="isNormalKeyActive"
              :label-fn="getNormalKeyLabel"
              :shift-fn="getShiftChar"
              :desc-fn="getKeycodeDesc"
              :code-fn="getKeycodeCode"
              @click-key="handleKeycodeClick" />

            <KeyButtonGroup :id="`key_selector_control_${uid}`" :title="t('key_selector_control')"
              :keys="keyGroups.control"
              :active-fn="isNormalKeyActive"
              :label-fn="getNormalKeyLabel"
              :icon-fn="getKeycodeIcon"
              :desc-fn="getKeycodeDesc"
              :code-fn="getKeycodeCode"
              @click-key="handleKeycodeClick" />

            <KeyButtonGroup :id="`key_selector_symbols_${uid}`" :title="t('key_selector_symbols')"
              :keys="keyGroups.symbols"
              :active-fn="isNormalKeyActive"
              :label-fn="getNormalKeyLabel"
              :icon-fn="getKeycodeIcon"
              :shift-fn="getShiftChar"
              :desc-fn="getKeycodeDesc"
              :code-fn="getKeycodeCode"
              @click-key="handleKeycodeClick" />

            <KeyButtonGroup :id="`key_selector_function_${uid}`" :title="t('key_selector_function')"
              :keys="keyGroups.function"
              :active-fn="isNormalKeyActive"
              :label-fn="getNormalKeyLabel"
              :icon-fn="getKeycodeIcon"
              :desc-fn="getKeycodeDesc"
              :code-fn="getKeycodeCode"
              @click-key="handleKeycodeClick" />

            <KeyButtonGroup :id="`key_selector_navigation_${uid}`" :title="t('key_selector_navigation')"
              :keys="keyGroups.navigation"
              :active-fn="isNormalKeyActive"
              :label-fn="getNavigationKeyLabel"
              :icon-fn="getKeycodeIcon"
              :desc-fn="getKeycodeDesc"
              :code-fn="getKeycodeCode"
              @click-key="handleKeycodeClick" />

            <KeyButtonGroup :id="`key_selector_keypad_${uid}`" :title="t('key_selector_keypad')"
              :keys="keyGroups.keypad"
              :active-fn="isNormalKeyActive"
              :label-fn="getNormalKeyLabel"
              :icon-fn="getKeycodeIcon"
              :desc-fn="getKeycodeDesc"
              :code-fn="getKeycodeCode"
              @click-key="handleKeycodeClick" />

            <KeyButtonGroup :id="`key_selector_additional_symbols_and_keys_${uid}`" :title="t('key_selector_additional_symbols_and_keys')"
              :keys="keyGroups.additional_symbols_and_keys"
              :active-fn="isNormalKeyActive"
              :label-fn="getNormalKeyLabel"
              :icon-fn="getKeycodeIcon"
              :shift-fn="getShiftChar"
              :desc-fn="getKeycodeDesc"
              :code-fn="getKeycodeCode"
              @click-key="handleKeycodeClick" />

            <KeyButtonGroup :id="`key_selector_extended_function_${uid}`" :title="t('key_selector_extended_function')"
              :keys="keyGroups.extended_function"
              :active-fn="isNormalKeyActive"
              :label-fn="getNormalKeyLabel"
              :desc-fn="getKeycodeDesc"
              :code-fn="getKeycodeCode"
              @click-key="handleKeycodeClick" />

            <KeyButtonGroup :id="`key_selector_media_and_system_control_${uid}`" :title="t('key_selector_media_and_system_control')"
              :keys="keyGroups.media_and_system_control"
              :active-fn="isNormalKeyActive"
              :label-fn="getNormalKeyLabel"
              :icon-fn="getKeycodeIcon"
              :desc-fn="getKeycodeDesc"
              :code-fn="getKeycodeCode"
              @click-key="handleKeycodeClick" />

            <KeyButtonGroup :id="`key_selector_locking_${uid}`" :title="t('key_selector_locking')"
              :keys="keyGroups.locking"
              :active-fn="isNormalKeyActive"
              :label-fn="getNormalKeyLabel"
              :desc-fn="getKeycodeDesc"
              :code-fn="getKeycodeCode"
              @click-key="handleKeycodeClick" />

            <KeyButtonGroup :id="`key_selector_international_${uid}`" :title="t('key_selector_international')"
              :keys="keyGroups.international"
              :active-fn="isNormalKeyActive"
              :label-fn="getNormalKeyLabel"
              :desc-fn="getKeycodeDesc"
              :code-fn="getKeycodeCode"
              @click-key="handleKeycodeClick" />

            <KeyButtonGroup :id="`key_selector_additional_command_and_editing_${uid}`" :title="t('key_selector_additional_command_and_editing')"
              :keys="keyGroups.additional_command_and_editing"
              :active-fn="isNormalKeyActive"
              :label-fn="getNormalKeyLabel"
              :desc-fn="getKeycodeDesc"
              :code-fn="getKeycodeCode"
              @click-key="handleKeycodeClick" />

            <KeyButtonGroup :id="`key_selector_mouse_${uid}`" :title="t('key_selector_mouse')">
              <n-flex vertical :size="12" style="width: 100%;">
                <!-- 鼠标按键点击 -->
                <div>
                  <div class="mouse-subgroup-header">
                    <span class="mouse-subgroup-title">{{ t('mouse_sub_buttons', '按键点击') }}</span>
                  </div>
                  <n-flex :size="0" style="margin-top: 6px;">
                    <KeySelectorOption
                      v-for="k in mouseButtonKeys"
                      :key="k"
                      :selected="(binding & 0xFF) == Keycode.MouseCollection && ((binding >> 8) & 0xFF) == k"
                      @click="handleFullKeycodeClick((k << 8) | Keycode.MouseCollection)"
                      :label="MouseKeycodeToKeyName[k as MouseKeycode]"
                      :icon="getMouseIcon(k)"
                      :description="getMouseDesc(k)"
                      :code="getMouseCode(k)"
                    />
                  </n-flex>
                </div>

                <!-- 鼠标滚轮 -->
                <div>
                  <div class="mouse-subgroup-header">
                    <span class="mouse-subgroup-title">{{ t('mouse_sub_wheel', '滚轮滚动') }}</span>
                  </div>
                  <n-flex :size="0" style="margin-top: 6px;">
                    <KeySelectorOption
                      v-for="k in mouseWheelKeys"
                      :key="k"
                      :selected="(binding & 0xFF) == Keycode.MouseCollection && ((binding >> 8) & 0xFF) == k"
                      @click="handleFullKeycodeClick((k << 8) | Keycode.MouseCollection)"
                      :label="MouseKeycodeToKeyName[k as MouseKeycode]"
                      :icon="getMouseIcon(k)"
                      :description="getMouseDesc(k)"
                      :code="getMouseCode(k)"
                    />
                  </n-flex>
                </div>

                <!-- 指针移动 -->
                <div>
                  <div class="mouse-subgroup-header">
                    <span class="mouse-subgroup-title">{{ t('mouse_sub_move', '指针移动') }}</span>
                  </div>
                  <n-flex :size="0" style="margin-top: 6px;">
                    <KeySelectorOption
                      v-for="k in mouseMoveKeys"
                      :key="k"
                      :selected="(binding & 0xFF) == Keycode.MouseCollection && ((binding >> 8) & 0xFF) == k"
                      @click="handleFullKeycodeClick((k << 8) | Keycode.MouseCollection)"
                      :label="MouseKeycodeToKeyName[k as MouseKeycode]"
                      :icon="getMouseIcon(k)"
                      :description="getMouseDesc(k)"
                      :code="getMouseCode(k)"
                    />
                  </n-flex>
                </div>
              </n-flex>
            </KeyButtonGroup>

            <KeyButtonGroup :id="`key_selector_consumer_${uid}`" :title="t('key_selector_consumer')"
              :keys="keyGroups.consumer"
              :active-fn="isConsumerKeyActive"
              :label-fn="getConsumerKeyLabel"
              :icon-fn="getConsumerIcon"
              :show-label-with-icon="false"
              :desc-fn="getConsumerDesc"
              :code-fn="getConsumerCode"
              @click-key="(k) => handleFullKeycodeClick(Number(k) << 8 | Keycode.ConsumerCollection)" />

            <KeyButtonGroup :id="`key_selector_system_${uid}`" :title="t('key_selector_system')"
              :keys="keyGroups.system"
              :active-fn="isSystemKeyActive"
              :label-fn="getSystemKeyLabel"
              :icon-fn="getSystemIcon"
              :desc-fn="getSystemDesc"
              :code-fn="getSystemCode"
              @click-key="(k) => handleFullKeycodeClick(Number(k) << 8 | Keycode.SystemCollection)" />

            <KeyButtonGroup :id="`key_selector_script_${uid}`" :title="t('key_selector_script')"
              :keys="keyGroups.script"
              :active-fn="isScriptKeyActive"
              :label-fn="getScriptKeyLabel"
              :desc-fn="getScriptDesc"
              :code-fn="getScriptCode"
              @click-key="(k) => handleFullKeycodeClick(Number(k) << 8 | Keycode.ScriptCollection)" />

            <KeyButtonGroup :id="`key_selector_gamepad_${uid}`" :title="t('key_selector_gamepad')">
              <n-flex vertical :size="12" style="width: 100%;">
                <!-- 动作按键 (ABXY) -->
                <div>
                  <div class="mouse-subgroup-header">
                    <span class="mouse-subgroup-title">{{ t('gamepad_sub_action', '动作按键') }}</span>
                  </div>
                  <n-flex :size="0" style="margin-top: 6px;">
                    <KeySelectorOption
                      v-for="k in gamepadActionKeys"
                      :key="k"
                      :selected="(binding & 0xFF) == Keycode.GamepadCollection && ((binding >> 8) & 0xFF) == k"
                      @click="handleFullKeycodeClick((k << 8) | Keycode.GamepadCollection)"
                      :label="GamepadKeycodeToKeyName[k as GamepadKeycode]"
                      :icon="getGamepadIcon(k)"
                      :description="getGamepadDesc(k)"
                      :code="getGamepadCode(k)"
                    />
                  </n-flex>
                </div>

                <!-- 十字方向键 (D-Pad) -->
                <div>
                  <div class="mouse-subgroup-header">
                    <span class="mouse-subgroup-title">{{ t('gamepad_sub_dpad', '十字方向键') }}</span>
                  </div>
                  <n-flex :size="0" style="margin-top: 6px;">
                    <KeySelectorOption
                      v-for="k in gamepadDpadKeys"
                      :key="k"
                      :selected="(binding & 0xFF) == Keycode.GamepadCollection && ((binding >> 8) & 0xFF) == k"
                      @click="handleFullKeycodeClick((k << 8) | Keycode.GamepadCollection)"
                      :label="GamepadKeycodeToKeyName[k as GamepadKeycode]"
                      :icon="getGamepadIcon(k)"
                      :description="getGamepadDesc(k)"
                      :code="getGamepadCode(k)"
                    />
                  </n-flex>
                </div>

                <!-- 肩键与扳机 (Triggers) -->
                <div>
                  <div class="mouse-subgroup-header">
                    <span class="mouse-subgroup-title">{{ t('gamepad_sub_triggers', '肩键与扳机') }}</span>
                  </div>
                  <n-flex :size="0" style="margin-top: 6px;">
                    <KeySelectorOption
                      v-for="k in gamepadTriggerKeys"
                      :key="k"
                      :selected="(binding & 0xFF) == Keycode.GamepadCollection && ((binding >> 8) & 0xFF) == k"
                      @click="handleFullKeycodeClick((k << 8) | Keycode.GamepadCollection)"
                      :label="GamepadKeycodeToKeyName[k as GamepadKeycode]"
                      :icon="getGamepadIcon(k)"
                      :description="getGamepadDesc(k)"
                      :code="getGamepadCode(k)"
                    />
                  </n-flex>
                </div>

                <!-- 控制与菜单 (Menu) -->
                <div>
                  <div class="mouse-subgroup-header">
                    <span class="mouse-subgroup-title">{{ t('gamepad_sub_menu', '控制与菜单') }}</span>
                  </div>
                  <n-flex :size="0" style="margin-top: 6px;">
                    <KeySelectorOption
                      v-for="k in gamepadMenuKeys"
                      :key="k"
                      :selected="(binding & 0xFF) == Keycode.GamepadCollection && ((binding >> 8) & 0xFF) == k"
                      @click="handleFullKeycodeClick((k << 8) | Keycode.GamepadCollection)"
                      :label="GamepadKeycodeToKeyName[k as GamepadKeycode]"
                      :icon="getGamepadIcon(k)"
                      :description="getGamepadDesc(k)"
                      :code="getGamepadCode(k)"
                    />
                  </n-flex>
                </div>

                <!-- 摇杆控制 (Thumbsticks) -->
                <div>
                  <div class="mouse-subgroup-header">
                    <span class="mouse-subgroup-title">{{ t('gamepad_sub_sticks', '摇杆控制') }}</span>
                  </div>
                  <n-flex :size="0" style="margin-top: 6px;">
                    <KeySelectorOption
                      v-for="k in gamepadStickKeys"
                      :key="k"
                      :selected="(binding & 0xFF) == Keycode.GamepadCollection && ((binding >> 8) & 0xFF) == k"
                      @click="handleFullKeycodeClick((k << 8) | Keycode.GamepadCollection)"
                      :label="GamepadKeycodeToKeyName[k as GamepadKeycode]"
                      :icon="getGamepadIcon(k)"
                      :description="getGamepadDesc(k)"
                      :code="getGamepadCode(k)"
                    />
                  </n-flex>
                </div>
              </n-flex>
            </KeyButtonGroup>

            <!-- 游戏摇杆 (DInput) -->
            <KeyButtonGroup :id="`key_selector_joystick_${uid}`" :title="t('key_selector_joystick')">
              <ConfiguredSelectorKey
                :keycode="joystick_binding"
                :label="JoystickKeycodeToKeyName[Number(joystick_collection_value) as JoystickKeycode]"
                :value="`#${joystick_value}`"
                :details="joystick_details"
                :selected="((binding & 0xFF) == Keycode.JoystickCollection)"
                @click="handleFullKeycodeClick(joystick_binding)"
              />
              <n-grid :cols="4" :x-gap="8" :y-gap="8" style="width: 100%; margin-top: 8px;">
                <n-gi :span="2">
                  <n-input-group size="small" style="width: 100%;">
                    <n-input-group-label size="small">{{ t('key_selector_type') }}</n-input-group-label>
                    <n-select size="small" :options="joystick_options" @update:value="handleJoystickControl" v-model:value="joystick_collection_value" style="width: 100%;" />
                  </n-input-group>
                </n-gi>
                <n-gi :span="2">
                  <n-input-group size="small" style="width: 100%;">
                    <n-input-group-label size="small">{{ t('key_selector_index') }}</n-input-group-label>
                    <n-input-number size="small" @update:value="handleJoystickNumber" v-model:value="joystick_value" :max="15" :min="0" style="width: 100%;" />
                  </n-input-group>
                </n-gi>
              </n-grid>
            </KeyButtonGroup>

            <!-- MIDI 集合 -->
            <KeyButtonGroup :id="`key_selector_midi_${uid}`" :title="t('key_selector_midi')">
              <n-flex vertical :size="0" style="margin-top: 8px;">
                <n-flex v-for="keys in midiKeyGroups" :key="keys[0]" :size="0">
                  <KeySelectorOption
                    v-for="key in keys"
                    :key="key"
                    :selected="((binding & 0xFF) == Keycode.MIDICollection && ((binding >> 8) & 0xFF) == Number(key))"
                    @click="handleFullKeycodeClick(Number(key) << 8 | Keycode.MIDICollection)"
                    :label="MIDIKeyToKeyName[Number(key) as MIDIKeycode]"
                    :code="formatKeycodeHex((Number(key) << 8) | Keycode.MIDICollection)"
                  />
                </n-flex>
              </n-flex>
            </KeyButtonGroup>

            <!-- MIDI 音符 -->
            <KeyButtonGroup :id="`key_selector_midi_note_${uid}`" :title="t('key_selector_midi_note')">
              <ConfiguredSelectorKey
                :keycode="midi_note_binding"
                :label="t('key_selector_midi_note')"
                :value="midi_note_label"
                :details="midi_note_details"
                :selected="((binding & 0xFF) == Keycode.MIDINote)"
                @click="handleFullKeycodeClick(midi_note_binding)"
              />
              <n-grid :cols="4" :x-gap="8" :y-gap="8" style="width: 100%; margin-top: 8px;">
                <n-gi :span="2">
                  <n-input-group size="small" style="width: 100%;">
                    <n-input-group-label size="small">{{ t('key_selector_note') }}</n-input-group-label>
                    <n-select size="small" :options="midi_note_options" @update:value="handleMIDINote" v-model:value="midi_note_value" style="width: 100%;" />
                  </n-input-group>
                </n-gi>
                <n-gi :span="2">
                  <n-input-group size="small" style="width: 100%;">
                    <n-input-group-label size="small">{{ t('key_selector_octave') }}</n-input-group-label>
                    <n-input-number size="small" @update:value="handleMIDINoteNumber" v-model:value="midi_value" :max="10" :min="0" style="width: 100%;" />
                  </n-input-group>
                </n-gi>
              </n-grid>
            </KeyButtonGroup>

            <!-- 宏 -->
            <KeyButtonGroup :id="`key_selector_macro_${uid}`" :title="t('key_selector_macro')">
              <n-flex vertical :size="8" style="width: 100%;">
                <n-flex :size="0">
                  <ConfiguredSelectorKey
                    v-for="key in macroKeys"
                    :key="key"
                    :keycode="getMacroBinding(key)"
                    :label="MacroKeycodeToKeyName[Number(key) as MacroKeycode]"
                    :value="`${t('key_selector_macro')} ${macro_index}`"
                    :details="macro_details"
                    :selected="((binding & 0xFF) == Keycode.MacroCollection && ((binding >> 12) & 0xF) == Number(key))"
                    @click="handleFullKeycodeClick(getMacroBinding(key))"
                  />
                </n-flex>
                <n-input-group size="small" style="width: 240px; margin-top: 4px;">
                  <n-input-group-label size="small">{{ t('key_selector_macro_index') }}</n-input-group-label>
                  <n-input-number size="small" @update:value="handleMacroIndex" v-model:value="macro_index" :max="3" :min="0" style="width: 100%;" />
                </n-input-group>
              </n-flex>
            </KeyButtonGroup>

            <!-- 层控制 -->
            <KeyButtonGroup :id="`key_selector_layer_${uid}`" :title="t('key_selector_layer')">
              <ConfiguredSelectorKey
                :keycode="layer_binding"
                :label="LayerControlToKeyName[Number(layer_control_value) as LayerControlKeycode]"
                :value="`${t('key_layer_prefix')}${layer_value}`"
                :details="layer_details"
                :selected="((binding & 0xFF) == Keycode.LayerControl)"
                @click="handleFullKeycodeClick(layer_binding)"
              />
              <n-grid :cols="4" :x-gap="8" :y-gap="8" style="width: 100%; margin-top: 8px;">
                <n-gi :span="2">
                  <n-input-group size="small" style="width: 100%;">
                    <n-input-group-label size="small">{{ t('key_selector_action') }}</n-input-group-label>
                    <n-select size="small" :options="layer_options" @update:value="handleLayerControl" v-model:value="layer_control_value" style="width: 100%;" />
                  </n-input-group>
                </n-gi>
                <n-gi :span="2">
                  <n-input-group size="small" style="width: 100%;">
                    <n-input-group-label size="small">{{ t('key_selector_layer_index') }}</n-input-group-label>
                    <n-input-number size="small" @update:value="handleLayerNumber" v-model:value="layer_value" :max="15" :min="0" style="width: 100%;" />
                  </n-input-group>
                </n-gi>
              </n-grid>
            </KeyButtonGroup>

            <!-- 键盘控制 -->
            <KeyButtonGroup :id="`key_selector_keyboard_${uid}`" :title="t('key_selector_keyboard')"
              :keys="keyGroups.keyboard"
              :active-fn="isKeyboardKeyActive"
              :label-fn="getKeyboardKeyLabel"
              :icon-fn="getKeyboardOpIcon"
              :desc-fn="getKeyboardOpDesc"
              :code-fn="getKeyboardOpCode"
              @click-key="(k) => handleFullKeycodeClick(Number(k) << 8 | Keycode.KeyboardOperation)" />

            <!-- 键盘配置 -->
            <KeyButtonGroup :id="`key_selector_keyboard_config_${uid}`" :title="t('key_selector_keyboard_config')">
              <ConfiguredSelectorKey
                :keycode="keyboard_config_binding"
                :label="t('key_selector_config_label', { name: KeyboardConfigToKeyName[Number(keyboard_config_value) as KeyboardConfigCode] })"
                :value="keyboard_config_control_options.find(option => option.value === keyboard_config_control_value)?.label ?? String(keyboard_config_control_value)"
                :details="keyboard_config_details"
                :selected="(((binding & 0xFF) == Keycode.KeyboardOperation) && (((binding >> 8) & 0x3F) >= KeyboardKeycode.KeyboardConfigBase))"
                @click="handleFullKeycodeClick(keyboard_config_binding)"
              />
              <n-grid :cols="4" :x-gap="8" :y-gap="8" style="width: 100%; margin-top: 8px;">
                <n-gi :span="2">
                  <n-input-group size="small" style="width: 100%;">
                    <n-input-group-label size="small">{{ t('key_selector_mode') }}</n-input-group-label>
                    <n-select size="small" :options="keyboard_config_control_options" @update:value="handleKeyboardConfigControl" v-model:value="keyboard_config_control_value" style="width: 100%;" />
                  </n-input-group>
                </n-gi>
                <n-gi :span="2">
                  <n-input-group size="small" style="width: 100%;">
                    <n-input-group-label size="small">{{ t('key_selector_target') }}</n-input-group-label>
                    <n-select size="small" :options="keyboard_config_options" @update:value="handleKeyboardConfig" v-model:value="keyboard_config_value" style="width: 100%;" />
                  </n-input-group>
                </n-gi>
              </n-grid>
            </KeyButtonGroup>

            <!-- 用户自定义 -->
            <KeyButtonGroup :id="`key_selector_user_${uid}`" :title="t('key_selector_user')">
              <n-flex vertical :size="8">
                <ConfiguredSelectorKey
                  :keycode="user_binding"
                  :label="t('key_selector_user')"
                  :value="`#${user_number}`"
                  :details="user_details"
                  :selected="((binding & 0xFF) == Keycode.KeyUser)"
                  @click="handleFullKeycodeClick(user_binding)"
                />
                <n-input-group size="small" style="width: 240px; margin-top: 4px;">
                  <n-input-group-label size="small">{{ t('key_selector_user_id') }}</n-input-group-label>
                  <n-input-number size="small" v-model:value="user_number" @update:value="handleUserNumber" :max="255" :min="0" style="width: 100%;" />
                </n-input-group>
              </n-flex>
            </KeyButtonGroup>

            <!-- 透明键 -->
            <KeyButtonGroup :id="`key_selector_transparent_${uid}`" :title="t('key_selector_transparent')">
              <KeySelectorOption
                :aria-label="keyCodeToKeyName[Keycode.KeyTransparent]"
                :selected="((binding & 0xFF) == Keycode.KeyTransparent)"
                @click="handleFullKeycodeClick(Keycode.KeyTransparent)"
                symbol
                :label="rawKeyCodeToKeyName[Keycode.KeyTransparent]"
                :description="`${keyCodeToKeyName[Keycode.KeyTransparent]} (∇)`"
                :code="formatKeycodeHex(Keycode.KeyTransparent)"
              />
            </KeyButtonGroup>

            <!-- 底部占位空白：确保末尾各项均可平滑滚动至顶部对齐位置 -->
            <div 
              class="key-selector-bottom-spacer" 
              :style="bottomSpacerStyle" 
              aria-hidden="true" 
            />
          </n-list>
        </n-scrollbar>

        <n-back-top 
          :to="`#key-selector-scroll-container-${uid}`"
          :listen-to="`#left-key-scrollbar_${uid} .n-scrollbar-container`" 
          :bottom="20"
          :right="20"
          style="position: absolute; z-index: 10;" 
        />
      </div>

      <!-- 右侧分类导航侧边栏 -->
      <div 
        ref="rightPanelRef" 
        class="key-selector-right"
        :style="{ borderLeft: `1px solid ${themeVars.borderColor}` }"
        @wheel.prevent.stop="handleRightNavWheel"
      >
        <!-- 分类切换标签 -->
        <n-tabs 
          type="segment" 
          size="small" 
          v-model:value="activeCategory" 
          style="margin-bottom: 8px; flex-shrink: 0;"
        >
          <n-tab name="all">{{ t('all') }}</n-tab>
          <n-tab name="normal">{{ t('key_selector_normal') }}</n-tab>
          <n-tab name="others">{{ t('key_selector_others') }}</n-tab>
        </n-tabs>

        <!-- 目录锚点导航 -->
        <div style="flex: 1; min-height: 0; overflow: hidden;">
          <n-scrollbar ref="rightScrollbarRef">
            <div @click="handleAnchorClick">
              <n-anchor 
                class="section-navigation" 
                size="small"
                :offset-target="`#left-key-scrollbar_${uid} .n-scrollbar-container`" 
                :bound="36" 
                ignore-gap
                :type="'block'"
              >
                <n-anchor-link 
                  v-for="item in filteredSections" 
                  :key="item.id" 
                  :title="item.title"
                  :href="'#' + item.id" 
                />
              </n-anchor>
            </div>
          </n-scrollbar>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.key-selector-container {
  display: flex;
  flex-direction: column;
  height: 100%;
  width: 100%;
  overflow: hidden;
}

.key-selector-header {
  margin-bottom: 8px;
  flex-shrink: 0;
}

.key-selector-body {
  display: flex;
  flex: 1;
  min-height: 0;
  width: 100%;
  overflow: hidden;
}

.key-selector-search-content {
  flex: 1;
  min-height: 0;
  width: 100%;
  overflow: hidden;
}

.key-selector-left {
  flex: 1;
  height: 100%;
  min-height: 0;
  position: relative;
  overflow: hidden;
}

.key-selector-left :deep(.n-list-item.key-selector-section-highlight) {
  background-color: var(--n-merged-color-hover);
}

.key-selector-left :deep(.n-list.n-list--show-divider .n-list-item.key-selector-section-highlight .n-list-item__divider) {
  background-color: transparent;
}

.key-selector-right {
  width: 190px;
  flex-shrink: 0;
  display: flex;
  flex-direction: column;
  height: 100%;
  min-height: 0;
  padding-left: 8px;
  margin-left: 8px;
}

.section-navigation :deep(.n-anchor-link) {
  margin-bottom: 0;
  padding: 0;
}

.section-navigation :deep(.n-anchor-link__title) {
  display: block;
  padding: 4px 8px;
  font-size: 13px;
  border-radius: 4px;
}

.mouse-subgroup-header {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 2px;
}

.mouse-subgroup-title {
  font-size: 13px;
  font-weight: 600;
  opacity: 0.85;
}
</style>
