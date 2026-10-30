<script setup lang="ts">
import { computed, inject, nextTick, onBeforeUnmount, onMounted, ref, watch, type Ref } from 'vue';
import { NIcon } from 'naive-ui';
import { useI18n } from 'vue-i18n';
import { Keycode, type IDynamicKey } from 'emi-keyboard-controller';
import type { KeyBindingItem } from './keyBindingDisplay';
import { getDynamicKeyIcon } from './keyIcons';

const props = defineProps<{
  item: KeyBindingItem;
  tooltip?: boolean;
}>();
const { t } = useI18n();
const keyboardContext = inject<{ dynamicKeys?: Ref<IDynamicKey[]> }>('keyboardContext', {});
const dynamicKeyIcon = computed(() => {
  if (props.item.type !== 'configured' || (props.item.keycode & 0xFF) !== Keycode.DynamicKey) return;
  const index = (props.item.keycode >> 8) & 0xFF;
  // 类型尚未读取或编号无效时显示通用图标，编号仍保留在键帽下方。
  return getDynamicKeyIcon(keyboardContext?.dynamicKeys?.value[index]?.type);
});
const content = ref<HTMLElement | null>(null);
const labelContainer = ref<HTMLElement | null>(null);
const labelText = ref<HTMLElement | null>(null);
const modifiersRow = ref<HTMLElement | null>(null);
const code = computed(() => {
  if (props.item.type !== 'configured') return props.item.code;
  const value = props.item.keycode & 0xFFFF;
  return `0x${value.toString(16).toUpperCase().padStart(4, '0')} (${value})`;
});

// 布局中的键帽尺寸固定，长动作名和多个修饰键按剩余空间适配。
function fitContent() {
  const container = labelContainer.value;
  const text = labelText.value;
  if (container && text && container.clientHeight > 0) {
    for (let size = 11; size >= 8; size -= 0.5) {
      text.style.fontSize = `${size}px`;
      if (text.scrollHeight <= container.clientHeight && text.scrollWidth <= container.clientWidth) break;
    }
  }
  const row = modifiersRow.value;
  if (row && content.value && content.value.clientHeight > 0) {
    const mainHeight = props.item.type === 'combined' && props.item.label ? 18 : 0;
    for (let size = 9.5; size >= 6; size -= 0.5) {
      row.style.fontSize = `${size}px`;
      if (row.scrollWidth <= row.clientWidth && row.scrollHeight <= content.value.clientHeight - mainHeight - 6) break;
    }
  }
}

let resizeObserver: ResizeObserver | undefined;
onMounted(() => {
  if (!props.tooltip && typeof ResizeObserver !== 'undefined') {
    resizeObserver = new ResizeObserver(fitContent);
    if (content.value) resizeObserver.observe(content.value);
  }
  fitContent();
});
watch(() => props.item, async () => {
  await nextTick();
  fitContent();
});
onBeforeUnmount(() => resizeObserver?.disconnect());
</script>

<template>
  <div v-if="tooltip" class="key-binding-tooltip">
    <template v-if="item.type === 'configured'">
      <div class="key-binding-description">{{ item.label }} · {{ item.value }}</div>
      <div v-for="detail in item.details" :key="detail">{{ detail }}</div>
    </template>
    <template v-else>
      <div class="key-binding-description">{{ item.description ?? item.label }}</div>
      <div v-if="item.category" class="key-binding-category">{{ item.category }}</div>
      <div v-if="item.shiftChar" class="key-binding-shift">
        Shift: <span>{{ item.shiftChar }}</span>
      </div>
    </template>
    <div v-if="code" class="key-binding-code">{{ t('key_code', '键码') }}: {{ code }}</div>
  </div>
  <div v-else ref="content" class="key-binding-content">
    <div v-if="item.type === 'combined'" class="combined-key-content">
      <div ref="modifiersRow" class="combined-modifiers-row" :title="item.modifierFullText">
        <span v-for="mod in item.modifiers" :key="mod" class="combined-mod-chip">{{ mod }}</span>
      </div>
      <div v-if="item.label || item.icon || item.shiftChar" class="combined-main-body">
        <n-icon v-if="item.icon" :size="16"><component :is="item.icon" /></n-icon>
        <div v-else-if="item.shiftChar" class="key-dual-label combined-dual-label">
          <span class="key-shift-char">{{ item.shiftChar }}</span>
          <span class="key-base-char">{{ item.label }}</span>
        </div>
        <span v-else class="combined-main-label">{{ item.label }}</span>
      </div>
      <div v-else class="combined-main-body combined-empty-body">…</div>
    </div>
    <div v-else-if="item.type === 'configured'" class="configured-key-content">
      <div ref="labelContainer" class="configured-key-label">
        <n-icon v-if="dynamicKeyIcon" :size="18" :aria-label="item.label"><component :is="dynamicKeyIcon" /></n-icon>
        <span v-else ref="labelText">{{ item.label }}</span>
      </div>
      <div class="configured-key-value">{{ item.value }}</div>
    </div>
    <template v-else>
      <n-icon v-if="item.icon" :size="18"><component :is="item.icon" /></n-icon>
      <div v-if="item.shiftChar" class="key-dual-label">
        <span class="key-shift-char">{{ item.shiftChar }}</span>
        <span class="key-base-char">{{ item.label }}</span>
      </div>
      <span v-else-if="item.symbol" class="transparent-key-symbol">{{ item.label }}</span>
      <span v-else-if="!item.icon || item.showLabelWithIcon !== false" class="key-option-label">{{ item.label }}</span>
    </template>
  </div>
</template>

<style scoped>
.key-binding-content {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 2px;
  box-sizing: border-box;
  width: 100%;
  height: 100%;
  min-width: 0;
  min-height: 0;
  padding: 2px;
  overflow: hidden;
  font-size: 12px;
  line-height: 12px;
  text-align: center;
  white-space: normal;
  overflow-wrap: anywhere;
}

.key-binding-content > .n-icon {
  flex-shrink: 0;
}

.key-option-label {
  display: -webkit-box;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
  overflow: hidden;
}

.key-dual-label {
  display: inline-flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  line-height: 1.1;
  padding: 1px 0;
}

.key-shift-char {
  font-size: 11px;
  line-height: 1;
  opacity: 0.75;
  font-weight: 600;
}

.key-base-char {
  font-size: 14px;
  line-height: 1.1;
  font-weight: 500;
}

.combined-dual-label .key-shift-char { font-size: 10px; }
.combined-dual-label .key-base-char { font-size: 13px; }
.transparent-key-symbol { font-size: inherit; line-height: inherit; }

.combined-key-content {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: space-between;
  width: 100%;
  height: 100%;
  min-height: 0;
  box-sizing: border-box;
  padding: 2px 1px;
}

.combined-modifiers-row {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 2px;
  flex-wrap: wrap;
  flex-shrink: 0;
  max-width: 100%;
  margin-top: 1px;
  font-size: 9.5px;
}

.combined-mod-chip {
  font-size: inherit;
  line-height: 1.1;
  font-weight: 600;
  padding: 1px 3px;
  border-radius: 2px;
  background-color: var(--n-border-color);
  opacity: 0.9;
  white-space: nowrap;
  flex-shrink: 0;
  letter-spacing: -0.2px;
}

.combined-main-body {
  display: flex;
  flex: 1;
  align-items: center;
  justify-content: center;
  width: 100%;
  min-height: 0;
  margin-top: 1px;
}

.combined-empty-body { opacity: 0.45; font-size: 16px; line-height: 1; font-weight: bold; }
.combined-main-label { font-size: 14px; line-height: 1.1; font-weight: 600; max-width: 100%; }

.configured-key-content {
  display: flex;
  flex-direction: column;
  gap: 2px;
  width: 100%;
  height: 100%;
  min-height: 0;
}

.configured-key-label { display: flex; flex: 1; align-items: center; justify-content: center; min-height: 0; }
.configured-key-label span { width: 100%; font-size: 11px; line-height: 1.1; word-break: break-all; overflow-wrap: anywhere; }
.configured-key-value { flex-shrink: 0; font-size: 11px; line-height: 12px; font-weight: 600; }
.key-binding-tooltip { max-width: 260px; padding: 2px 4px; font-size: 12px; line-height: 1.5; text-align: center; overflow-wrap: anywhere; }
.key-binding-description { font-weight: 500; }
.key-binding-category, .key-binding-shift { margin-top: 1px; font-size: 11px; opacity: 0.75; }
.key-binding-shift span { font-family: monospace; font-weight: 600; }
.key-binding-code { margin-top: 2px; font-family: monospace; font-size: 11px; opacity: 0.75; }
</style>
