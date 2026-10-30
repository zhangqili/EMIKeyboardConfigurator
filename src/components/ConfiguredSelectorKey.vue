<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import SelectorKey from './SelectorKey.vue';

const props = withDefaults(defineProps<{
  keycode: number;
  label: string;
  value: string;
  selected?: boolean;
  details?: string[];
}>(), {
  selected: false,
});

const emit = defineEmits<{
  (e: 'click'): void;
}>();
const { t } = useI18n();
const labelContainer = ref<HTMLElement | null>(null);
const labelText = ref<HTMLElement | null>(null);
const content = ref<HTMLElement | null>(null);
const code = computed(() => {
  const value = props.keycode & 0xFFFF;
  return `0x${value.toString(16).toUpperCase().padStart(4, '0')} (${value})`;
});

// 保持 1×1 键帽，按实际剩余空间缩放较长的动作名称，不省略配置内容。
function fitLabel() {
  const container = labelContainer.value;
  const text = labelText.value;
  if (!container || !text || container.clientHeight === 0) return;
  for (let size = 11; size >= 8; size -= 0.5) {
    text.style.fontSize = `${size}px`;
    if (text.scrollHeight <= container.clientHeight && text.scrollWidth <= container.clientWidth) break;
  }
}

let resizeObserver: ResizeObserver | undefined;
onMounted(() => {
  if (typeof ResizeObserver !== 'undefined') {
    resizeObserver = new ResizeObserver(fitLabel);
    if (content.value) resizeObserver.observe(content.value);
  }
  fitLabel();
});
watch(() => [props.label, props.value], async () => {
  await nextTick();
  fitLabel();
});
onBeforeUnmount(() => resizeObserver?.disconnect());
</script>

<template>
  <SelectorKey
    :selected="selected"
    :aria-label="`${label} · ${value}`"
    @click="emit('click')"
  >
    <div ref="content" class="configured-key-content">
      <div ref="labelContainer" class="configured-key-label">
        <span ref="labelText">{{ label }}</span>
      </div>
      <div class="configured-key-value">{{ value }}</div>
    </div>
    <template #popover>
      <div class="configured-key-tooltip">
        <div class="configured-key-description">{{ label }} · {{ value }}</div>
        <div v-for="detail in details" :key="detail">{{ detail }}</div>
        <div class="configured-key-code">{{ t('key_code', '键码') }}: {{ code }}</div>
      </div>
    </template>
  </SelectorKey>
</template>

<style scoped>
.configured-key-content {
  display: flex;
  flex-direction: column;
  gap: 2px;
  width: 100%;
  height: 100%;
  min-height: 0;
}

.configured-key-label {
  display: flex;
  flex: 1;
  align-items: center;
  justify-content: center;
  min-height: 0;
}

.configured-key-label span {
  width: 100%;
  font-size: 11px;
  line-height: 1.1;
  word-break: break-all;
  overflow-wrap: anywhere;
}

.configured-key-value {
  flex-shrink: 0;
  font-size: 11px;
  line-height: 12px;
  font-weight: 600;
}

.configured-key-tooltip {
  max-width: 260px;
  padding: 2px 4px;
  font-size: 12px;
  line-height: 1.5;
  text-align: center;
  overflow-wrap: anywhere;
}

.configured-key-description {
  font-weight: 500;
}

.configured-key-code {
  margin-top: 2px;
  font-family: monospace;
  font-size: 11px;
  opacity: 0.75;
}
</style>
