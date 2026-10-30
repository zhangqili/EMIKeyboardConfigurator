<script setup lang="ts">
import { computed } from 'vue';
import { NListItem, NThing, NFlex } from 'naive-ui';
import KeySelectorOption from './KeySelectorOption.vue';

// 接受父组件传来的配置
const props = withDefaults(defineProps<{
  id: string;
  title: string;
  // 以下为可选属性，如果传了 keys，就自动渲染按钮
  keys?: (string | number)[];
  activeFn?: (key: any) => boolean;
  labelFn?: (key: any) => string;
  iconFn?: (key: any) => any;
  descFn?: (key: any) => string;
  codeFn?: (key: any) => string;
  shiftFn?: (key: any) => string | undefined;
  showLabelWithIcon?: boolean;
}>(), {
  showLabelWithIcon: true,
});

// 将点击事件抛回给父组件
const emit = defineEmits<{
  (e: 'click-key', key: any): void;
}>();

function getCode(k: any): string | undefined {
  if (props.codeFn) return props.codeFn(k);
  if (typeof k === 'number' || (!isNaN(Number(k)) && String(k).trim() !== '')) {
    const num = Number(k);
    return '0x' + (num & 0xFFFF).toString(16).toUpperCase().padStart(4, '0') + ` (${num})`;
  }
  return undefined;
}

// 显示内容只随列表、配置或语言变化；选中状态在渲染时单独计算。
const keyItems = computed(() => (props.keys ?? []).map(key => {
  const label = props.labelFn ? props.labelFn(key) : String(key);
  return {
    key,
    label,
    icon: props.iconFn?.(key),
    shiftChar: props.shiftFn?.(key),
    description: props.descFn ? props.descFn(key) : label,
    code: getCode(key),
  };
}));
</script>

<template>
  <n-list-item :id="id">
    <n-thing :title="title">
      <slot name="header" />

      <n-flex :size="0" style="margin-top: 8px;">
        <KeySelectorOption
          v-for="item in keyItems"
          :key="item.key"
          :selected="!!activeFn?.(item.key)"
          :label="item.label"
          :icon="item.icon"
          :shift-char="item.shiftChar"
          :description="item.description"
          :code="item.code"
          :show-label-with-icon="showLabelWithIcon"
          @click="emit('click-key', item.key)"
        />

        <slot />
      </n-flex>
    </n-thing>
  </n-list-item>
</template>
