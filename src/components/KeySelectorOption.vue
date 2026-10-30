<script setup lang="ts">
import type { Component } from 'vue';
import { NIcon } from 'naive-ui';
import { useI18n } from 'vue-i18n';
import SelectorKey from './SelectorKey.vue';

// 在组件内部创建键帽和提示插槽，避免列表中的动态插槽让所有按钮跟随 binding 更新。
withDefaults(defineProps<{
  label: string;
  ariaLabel?: string;
  selected?: boolean;
  modifier?: boolean;
  icon?: Component;
  shiftChar?: string;
  description?: string;
  category?: string;
  code?: string;
  showLabelWithIcon?: boolean;
  symbol?: boolean;
}>(), {
  selected: false,
  modifier: false,
  showLabelWithIcon: true,
  symbol: false,
});

const emit = defineEmits<{
  (e: 'click', event: MouseEvent | KeyboardEvent): void;
}>();
const { t } = useI18n();
</script>

<template>
  <SelectorKey
    :selected="selected"
    :modifier="modifier"
    :aria-label="ariaLabel ?? label"
    @click="emit('click', $event)"
  >
    <n-icon v-if="icon" :size="18"><component :is="icon" /></n-icon>
    <div v-if="shiftChar" class="key-dual-label">
      <span class="key-shift-char">{{ shiftChar }}</span>
      <span class="key-base-char">{{ label }}</span>
    </div>
    <span v-else-if="symbol" class="transparent-key-symbol">{{ label }}</span>
    <span v-else-if="!icon || showLabelWithIcon">{{ label }}</span>
    <template #popover>
      <div class="key-option-tooltip">
        <div class="key-option-description">{{ description ?? label }}</div>
        <div v-if="category" class="key-option-category">{{ category }}</div>
        <div v-if="shiftChar" class="key-option-shift">
          Shift: <span>{{ shiftChar }}</span>
        </div>
        <div v-if="code" class="key-option-code">{{ t('key_code', '键码') }}: {{ code }}</div>
      </div>
    </template>
  </SelectorKey>
</template>

<style scoped>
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

.transparent-key-symbol {
  font-size: inherit;
  line-height: inherit;
}

.key-option-tooltip {
  max-width: 220px;
  padding: 2px 4px;
  font-size: 12px;
  line-height: 1.5;
  text-align: center;
}

.key-option-description {
  font-weight: 500;
}

.key-option-category,
.key-option-shift {
  margin-top: 1px;
  font-size: 11px;
  opacity: 0.75;
}

.key-option-shift {
  opacity: 0.85;
}

.key-option-shift span {
  font-family: monospace;
  font-weight: 600;
}

.key-option-code {
  margin-top: 2px;
  font-family: monospace;
  font-size: 11px;
  opacity: 0.75;
}
</style>
