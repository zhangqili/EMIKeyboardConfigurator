<script setup lang="ts">
import { ref, computed, onBeforeUnmount } from 'vue';
import { keyboardEventToHidCodeMap, keyCodeToKeyName } from "@/apis/utils"
import { useI18n } from 'vue-i18n';
import KeyBadgeList, { type DisplayKey } from './KeyBadgeList.vue';

const { t } = useI18n();

const modifierKeys = ref<string[]>([]);
const regularKey = ref<string>('NoEvent');
const modifierKeysList = ['ShiftLeft', 'ShiftRight', 'ControlLeft', 'ControlRight', 'AltLeft', 'AltRight', 'MetaLeft', 'MetaRight'];

const mouseButtonMap: Record<number, number> = {
  0: 0, 1: 2, 2: 1, 3: 4, 4: 3, 
};

const props = defineProps<{ binding: number }>();
const emit = defineEmits(['update:binding']);

const isMouseAction = computed(() => regularKey.value?.startsWith('Mouse'));

const formatKeyName = (code: string | undefined) => {
  if (code?.startsWith('Mouse')) return code.replace(/([A-Z])/g, ' $1').trim(); 
  
  const modMap: Record<string, string> = {
    ControlLeft: 'L-Ctrl', ControlRight: 'R-Ctrl',
    ShiftLeft: 'L-Shift', ShiftRight: 'R-Shift',
    AltLeft: 'L-Alt', AltRight: 'R-Alt',
    MetaLeft: 'L-Win', MetaRight: 'R-Win',
  };
  if (code && modMap[code]) return modMap[code];

  const hid = keyboardEventToHidCodeMap[code || ''];
if (hid !== undefined && keyCodeToKeyName[hid as keyof typeof keyCodeToKeyName]) {
    return keyCodeToKeyName[hid as keyof typeof keyCodeToKeyName];
  }
  return (code || '').replace('Key', '').replace('Digit', '');
};

// 核心组装：把零散的按键状态转换为公共组件能够接收的数据流格式
const displayKeys = computed<DisplayKey[]>(() => {
  const keys: DisplayKey[] = [];
  
  // 1. 压入修饰键（蓝色）
  if (!isMouseAction.value) {
    modifierKeys.value.forEach((mod, index) => {
      keys.push({
        uuid: `mod_${index}`,
        label: formatKeyName(mod),
        type: 'info'
      });
    });
  }
  
  // 2. 压入主按键（根据状态动态变色）
  keys.push({
    uuid: 'main_reg',
    label: formatKeyName(regularKey.value),
    type: regularKey.value === 'NoEvent' ? 'default' : (isMouseAction.value ? 'primary' : 'success')
  });
  
  return keys;
});

const updateKeyBinding = () => {
  let binding = 0;
  modifierKeys.value.forEach((item) => {
    binding |= ((1 << (keyboardEventToHidCodeMap[item] & 0xF)) << 8)
  });
  
  const hidCode = keyboardEventToHidCodeMap[regularKey.value] || 0;
  emit('update:binding', binding | hidCode);
};

const MOUSE_COLLECTION = 0xA5;

const updateMouseBinding = (mouseKeycode: number, displayName: string) => {
  modifierKeys.value = []; 
  regularKey.value = displayName;
  const binding = (mouseKeycode << 8) | MOUSE_COLLECTION;
  emit('update:binding', binding);
};

// --- 原有的事件处理逻辑保持完全不变 ---
const handleKeyDown = (event: KeyboardEvent) => {
  event.preventDefault();
  const code = event.code;
  if (isMouseAction.value) regularKey.value = 'NoEvent';

  if (modifierKeysList.includes(code)) {
    if (!modifierKeys.value.includes(code)) modifierKeys.value.push(code);
  } else {
    regularKey.value = code;
  }
  updateKeyBinding();
};

const handleKeyUp = (event: KeyboardEvent) => {};

/**
 * 鼠标侧键：3 = 后退、4 = 前进。浏览器会把它们当成"网页前进/后退"的默认动作，
 * 检测期间必须无条件拦掉，否则按一下就把页面导航走了。
 */
const isSideButton = (event: MouseEvent) => event.button === 3 || event.button === 4;

const handleMouseDown = (event: MouseEvent) => {
  if (isSideButton(event)) {
    // 侧键不区分落点：检测区内任何位置都不允许触发导航，也不干扰应用自身的按钮
    event.preventDefault();
    event.stopPropagation();
  } else {
    if ((event.target as HTMLElement).closest('.clear-button')) return;
    event.preventDefault();
  }
  const code = mouseButtonMap[event.button];
  if (code !== undefined) {
    const displayNames: Record<number, string> = { 0: 'MouseLeft', 1: 'MouseRight', 2: 'MouseMiddle', 3: 'MouseForward', 4: 'MouseBackward' };
    updateMouseBinding(code, displayNames[code]);
  }
};

const handleWheel = (event: WheelEvent) => {
  event.preventDefault(); 
  let mouseCode = -1;
  let name = '';
  if (event.deltaY < 0) { mouseCode = 5; name = 'MouseWheelUp'; } 
  else if (event.deltaY > 0) { mouseCode = 6; name = 'MouseWheelDown'; } 
  else if (event.deltaX < 0) { mouseCode = 7; name = 'MouseWheelLeft'; } 
  else if (event.deltaX > 0) { mouseCode = 8; name = 'MouseWheelRight'; }

  if (mouseCode !== -1) updateMouseBinding(mouseCode, name);
};

const handleMouseUp = (event: MouseEvent) => {
  if (isSideButton(event)) {
    event.preventDefault();
    event.stopPropagation();
    return;
  }
  if ((event.target as HTMLElement).closest('button')) return;
  event.preventDefault();
};

/** 侧键产生的是 auxclick（不是 click），前进/后退的默认动作也在这里再拦一道。 */
const handleAuxClick = (event: MouseEvent) => {
  if (!isSideButton(event)) return;
  event.preventDefault();
  event.stopPropagation();
};

const handleContextMenu = (event: Event) => { event.preventDefault(); };

function clear() {
  modifierKeys.value.length = 0;
  regularKey.value = "NoEvent";
  emit('update:binding', 0);
}

function handleMouseEnter() {
  // 侧键的默认动作在浏览器/Electron 里可能早于冒泡阶段处理，这里统一用捕获阶段监听
  window.addEventListener('keydown', handleKeyDown);
  window.addEventListener('keyup', handleKeyUp);
  window.addEventListener('mousedown', handleMouseDown, true);
  window.addEventListener('mouseup', handleMouseUp, true);
  window.addEventListener('auxclick', handleAuxClick, true);
  window.addEventListener('contextmenu', handleContextMenu, true);
}

function handleMouseLeave() {
  window.removeEventListener('keydown', handleKeyDown);
  window.removeEventListener('keyup', handleKeyUp);
  window.removeEventListener('mousedown', handleMouseDown, true);
  window.removeEventListener('mouseup', handleMouseUp, true);
  window.removeEventListener('auxclick', handleAuxClick, true);
  window.removeEventListener('contextmenu', handleContextMenu, true);
}

onBeforeUnmount(() => { handleMouseLeave(); });
</script>

<template>
  <div @mouseenter="handleMouseEnter" @mouseleave="handleMouseLeave" @wheel="handleWheel" style="cursor: crosshair;">
    <n-flex vertical :size="12">
        
      <n-flex :size="8" align="center" style="min-height: 34px;">
        <n-button class="clear-button" @click="clear" size="small" type="error" secondary>
          {{ t("clear") }}
        </n-button>
        <n-divider vertical style="margin: 0 4px;" />
        
        <KeyBadgeList 
          :pressed="displayKeys"
          :released="[]"
        />
      </n-flex>
      
      <n-button tertiary :focusable="false" style="height: 80px; display: flex; align-items: center; justify-content: center;">
        <span style="font-size: 14px;">{{ t('key_tracker_desc') }}</span>
      </n-button>
      
    </n-flex>
  </div>
</template>