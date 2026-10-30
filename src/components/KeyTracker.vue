<script setup lang="ts">
import { ref, computed, watch, onBeforeUnmount } from 'vue';
import { keyboardEventToHidCodeMap, keyCodeToKeyName, keyCodeToString } from '@/apis/utils';
import { Keycode } from 'emi-keyboard-controller';
import { NFlex, NButton, NDivider, NTag } from 'naive-ui';
import { useI18n } from 'vue-i18n';
import SelectorKey from './SelectorKey.vue';
import KeyBindingDisplay from './KeyBindingDisplay.vue';
import { getKeyBindingDisplay } from './keyBindingDisplay';

const { t } = useI18n();

const binding = defineModel<number>("binding", { default: 0 });

const hexBinding = computed(() => {
  return "0x" + ((binding.value ?? 0) & 0xFFFF).toString(16).toUpperCase().padStart(4, '0');
});

const modifierKeys = ref<string[]>([]);
const regularKey = ref<string>('NoEvent');
const specialKeyInfo = ref<string | null>(null);

let isInternalUpdate = false;

const modifierKeysList = [
  'ShiftLeft', 'ShiftRight', 
  'ControlLeft', 'ControlRight', 
  'AltLeft', 'AltRight', 
  'MetaLeft', 'MetaRight'
];

const mouseButtonMap: Record<number, number> = {
  0: 0, // Left
  1: 2, // Middle
  2: 1, // Right
  3: 4, // Backward
  4: 3, // Forward
};

const mouseDisplayNames: Record<number, string> = {
  0: 'MouseLeft',
  1: 'MouseRight',
  2: 'MouseMiddle',
  3: 'MouseForward',
  4: 'MouseBackward',
  5: 'MouseWheelUp',
  6: 'MouseWheelDown',
  7: 'MouseWheelLeft',
  8: 'MouseWheelRight',
};

const isMouseAction = computed(() => {
  const code = (binding.value ?? 0) & 0xFF;
  return code === Keycode.MouseCollection || regularKey.value?.startsWith('Mouse');
});

const displayKeyItem = computed(() => getKeyBindingDisplay(binding.value ?? 0, t));

function syncFromBinding(val: number) {
  if (!val) {
    modifierKeys.value = [];
    regularKey.value = 'NoEvent';
    specialKeyInfo.value = null;
    return;
  }

  const code = val & 0xFF;
  const modifier = (val >> 8) & 0xFF;

  if (code === Keycode.MouseCollection) {
    modifierKeys.value = [];
    regularKey.value = mouseDisplayNames[modifier] || `Mouse${modifier}`;
    specialKeyInfo.value = null;
  } else if (code <= Keycode.ExSel) {
    const newMods: string[] = [];
    const modMap: [number, string][] = [
      [1 << 0, 'ControlLeft'],
      [1 << 1, 'ShiftLeft'],
      [1 << 2, 'AltLeft'],
      [1 << 3, 'MetaLeft'],
      [1 << 4, 'ControlRight'],
      [1 << 5, 'ShiftRight'],
      [1 << 6, 'AltRight'],
      [1 << 7, 'MetaRight'],
    ];

    for (const [mask, name] of modMap) {
      if ((modifier & mask) !== 0) {
        newMods.push(name);
      }
    }
    modifierKeys.value = newMods;

    if (code === Keycode.NoEvent) {
      regularKey.value = 'NoEvent';
    } else {
      const name = keyCodeToKeyName[code as Keycode];
      regularKey.value = name || 'NoEvent';
    }
    specialKeyInfo.value = null;
  } else {
    modifierKeys.value = [];
    regularKey.value = 'NoEvent';
    const parsed = keyCodeToString(val);
    const label = parsed.subString 
      ? (parsed.mainString ? `${parsed.subString}: ${parsed.mainString}` : parsed.subString)
      : (parsed.mainString || 'Special');
    specialKeyInfo.value = label;
  }
}

watch(binding, (val) => {
  if (isInternalUpdate) {
    isInternalUpdate = false;
    return;
  }
  syncFromBinding(val);
}, { immediate: true });

const updateKeyBinding = () => {
  let newBinding = 0;
  modifierKeys.value.forEach((item) => {
    const hid = keyboardEventToHidCodeMap[item];
    if (hid !== undefined) {
      newBinding |= ((1 << (hid & 0xF)) << 8);
    }
  });

  const hidCode = keyboardEventToHidCodeMap[regularKey.value] || 0;
  newBinding |= hidCode;
  
  isInternalUpdate = true;
  specialKeyInfo.value = null;
  binding.value = newBinding;
};

const updateMouseBinding = (mouseKeycode: number, displayName: string) => {
  modifierKeys.value = [];
  regularKey.value = displayName;
  specialKeyInfo.value = null;
  const newBinding = (mouseKeycode << 8) | Keycode.MouseCollection;

  isInternalUpdate = true;
  binding.value = newBinding;
};

// --- 原有的事件处理逻辑保持完全不变 ---
const handleKeyDown = (event: KeyboardEvent) => {
  event.preventDefault();
  const code = event.code;
  if (isMouseAction.value) regularKey.value = 'NoEvent';

  if (modifierKeysList.includes(code)) {
    if (!modifierKeys.value.includes(code)) {
      modifierKeys.value.push(code);
    }
  } else {
    regularKey.value = code;
  }
  updateKeyBinding();
};

const handleKeyUp = (_event: KeyboardEvent) => {};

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
    if ((event.target as HTMLElement).closest('.clear-button') || (event.target as HTMLElement).closest('.key-tracker-display')) return;
    event.preventDefault();
  }

  const code = mouseButtonMap[event.button];
  if (code !== undefined) {
    updateMouseBinding(code, mouseDisplayNames[code] || `Mouse${code}`);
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

  if (mouseCode !== -1) {
    updateMouseBinding(mouseCode, name);
  }
};

const handleMouseUp = (event: MouseEvent) => {
  if (isSideButton(event)) {
    event.preventDefault();
    event.stopPropagation();
    return;
  }
  if ((event.target as HTMLElement).closest('button') || (event.target as HTMLElement).closest('.key-tracker-display')) return;
  event.preventDefault();
};

/** 侧键产生的是 auxclick（不是 click），前进/后退的默认动作也在这里再拦一道。 */
const handleAuxClick = (event: MouseEvent) => {
  if (!isSideButton(event)) return;
  event.preventDefault();
  event.stopPropagation();
};

const handleContextMenu = (event: Event) => {
  event.preventDefault();
};

function clear() {
  modifierKeys.value = [];
  regularKey.value = 'NoEvent';
  specialKeyInfo.value = null;
  isInternalUpdate = true;
  binding.value = 0;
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

onBeforeUnmount(() => {
  handleMouseLeave();
});
</script>

<template>
  <div 
    @mouseenter="handleMouseEnter" 
    @mouseleave="handleMouseLeave" 
    @wheel="handleWheel" 
    style="cursor: crosshair; width: 100%;"
  >
    <n-flex vertical :size="12">
      <n-flex justify="space-between" align="center" style="min-height: 54px;">
        <n-flex :size="8" align="center" style="flex: 1; min-width: 0;">
          <n-button class="clear-button" @click="clear" size="small" type="error" secondary>
            {{ t("clear") }}
          </n-button>
          <n-divider vertical style="margin: 0 4px; height: 32px;" />
          
          <div 
            class="key-tracker-display"
            :class="{ 'is-expandable': displayKeyItem.type === 'combined' && (displayKeyItem.modifiers?.length ?? 0) >= 2 }"
          >
            <SelectorKey
              :selected="displayKeyItem.type !== 'option' || (displayKeyItem.selected ?? true)"
              :modifier="displayKeyItem.type === 'option' && displayKeyItem.modifier"
              :aria-label="displayKeyItem.type === 'configured'
                ? `${displayKeyItem.label} · ${displayKeyItem.value}`
                : (displayKeyItem.description ?? displayKeyItem.label)"
            >
              <KeyBindingDisplay :item="displayKeyItem" />
              <template #popover>
                <KeyBindingDisplay :item="displayKeyItem" tooltip />
              </template>
            </SelectorKey>
          </div>
        </n-flex>

        <n-tag 
          size="small" 
          :bordered="false" 
          round 
          style="font-family: monospace; font-weight: 600; flex-shrink: 0;"
        >
          {{ hexBinding }}
        </n-tag>
      </n-flex>
      
      <n-button tertiary :focusable="false" style="height: 80px; display: flex; align-items: center; justify-content: center;">
        <span style="font-size: 14px;">{{ t('key_tracker_desc') }}</span>
      </n-button>
    </n-flex>
  </div>
</template>

<style scoped>
.key-tracker-display {
  display: inline-flex;
  align-items: center;
}

/* 默认保持与 KeySelector 1u 一致的标准正方形（54px × 54px） */
.key-tracker-display :deep(.selector-key) {
  flex: 0 0 54px;
  width: 54px;
  height: 54px;
  aspect-ratio: 1 / 1;
}

.key-tracker-display :deep(.selector-key .n-button) {
  width: 54px;
  height: 54px;
  padding: 0;
}

.key-tracker-display :deep(.selector-key .selector-key-content) {
  width: 100%;
  height: 100%;
  padding: 0;
}

/* 仅在修饰键较多（>= 2 个，如 Ctrl + Alt）时按内容适度横向伸展（类似键盘的 1.25u/1.5u 键帽），保持最小 54px */
.key-tracker-display.is-expandable :deep(.selector-key) {
  flex: 0 0 auto !important;
  min-width: 54px !important;
  width: auto !important;
  max-width: 300px !important;
  height: 54px !important;
  aspect-ratio: auto !important;
}

.key-tracker-display.is-expandable :deep(.selector-key .n-button) {
  min-width: 54px !important;
  width: 100% !important;
  height: 100% !important;
  padding: 0 6px !important;
}

.key-tracker-display.is-expandable :deep(.selector-key .selector-key-content) {
  min-width: 46px !important;
  width: auto !important;
  height: 100% !important;
  padding: 0 !important;
}

.key-tracker-display.is-expandable :deep(.combined-modifiers-row) {
  flex-wrap: nowrap;
}
</style>
