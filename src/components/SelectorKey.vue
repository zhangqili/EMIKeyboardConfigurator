<script setup lang="ts">
import { ref, watch } from 'vue';
import BaseKeyButton from './BaseKeyButton.vue';

defineOptions({ inheritAttrs: false });

const props = withDefaults(defineProps<{
  selected?: boolean;
  modifier?: boolean;
}>(), {
  selected: false,
  modifier: false,
});

const emit = defineEmits<{
  (e: 'click', event: MouseEvent | KeyboardEvent): void;
}>();
const buttonRef = ref<InstanceType<typeof BaseKeyButton> | null>(null);
const isPressed = ref(false);

watch(() => props.selected, (selected, previous) => {
  if (props.modifier && selected !== previous) buttonRef.value?.triggerRipple();
});

function handleClick(event: MouseEvent) {
  emit('click', event);
}

function handleClickCapture(event: MouseEvent) {
  if (!props.modifier) return;
  // 修饰键保留按下、拖入和状态变化时的反馈，避免再播放普通点击动画。
  event.stopPropagation();
  event.stopImmediatePropagation();
  event.preventDefault();
  emit('click', event);
}

function handleMouseDown() {
  if (!props.modifier) return;
  isPressed.value = true;
  buttonRef.value?.triggerRipple();
}

function handleMouseEnter(event: MouseEvent) {
  if (!props.modifier) return;
  isPressed.value = (event.buttons & 1) !== 0;
  if (isPressed.value) {
    buttonRef.value?.triggerRipple();
    emit('click', event);
  }
}
</script>

<template>
  <div class="selector-key">
    <BaseKeyButton
      v-bind="$attrs"
      ref="buttonRef"
      :focusable="false"
      :selected="selected"
      :active="isPressed"
      :tooltip-disabled="isPressed"
      :aria-pressed="selected"
      style="width: 100%; height: 100%;"
      @click="handleClick"
      @click.capture="handleClickCapture"
      @mousedown="handleMouseDown"
      @mouseenter="handleMouseEnter"
      @mouseup="isPressed = false"
      @mouseleave="isPressed = false"
    >
      <div class="selector-key-content"><slot /></div>
      <template v-if="$slots.popover" #popover><slot name="popover" /></template>
    </BaseKeyButton>
  </div>
</template>

<style scoped>
.selector-key {
  display: inline-flex;
  /* 与键盘布局的 1u 一致，通过正常文档流参与列表排版。 */
  flex: 0 0 54px;
  width: 54px;
  height: 54px;
}

.selector-key-content {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 2px;
  box-sizing: border-box;
  width: 100%;
  height: 100%;
  padding: 2px;
  overflow: hidden;
  font-size: 12px;
  line-height: 12px;
  text-align: center;
  white-space: normal;
  overflow-wrap: anywhere;
}

.selector-key-content :deep(> .n-icon) {
  flex-shrink: 0;
}

.selector-key-content :deep(> span) {
  display: -webkit-box;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
  overflow: hidden;
}

.selector-key:has(:focus-visible) {
  outline: 2px solid currentColor;
  outline-offset: 2px;
}
</style>
