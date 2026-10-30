<script setup lang="ts">
import { computed, ref } from 'vue';
import { NButton, NPopover } from 'naive-ui';
import { useMainStore } from '@/store/main';

defineOptions({ inheritAttrs: false });

const props = withDefaults(defineProps<{
  color?: string;
  selected?: boolean;
  pressed?: boolean;
  active?: boolean;
  animateColor?: boolean;
  tooltip?: string[];
  tooltipDisabled?: boolean;
  focusable?: boolean;
}>(), {
  selected: false,
  pressed: undefined,
  active: false,
  animateColor: true,
  tooltipDisabled: false,
  focusable: true,
});

const emit = defineEmits<{
  (e: 'click' | 'mousedown' | 'mouseup' | 'mouseenter' | 'mouseleave', event: MouseEvent): void;
}>();
const store = useMainStore();
const isHovered = ref(false);
const rippleKey = ref(0);

// 显式反馈只播放动画，不派发 click；普通点击动画由 NButton 自行处理。
function triggerRipple() {
  rippleKey.value++;
}
defineExpose({ triggerRipple });

function handleClick(event: MouseEvent) {
  emit('click', event);
}

function handleMouseEnter(event: MouseEvent) {
  isHovered.value = true;
  emit('mouseenter', event);
}

function handleMouseLeave(event: MouseEvent) {
  isHovered.value = false;
  emit('mouseleave', event);
}

function getContrastColor(bgColor : string) {
    if (bgColor == undefined) {
      return;
    }
    const r = parseInt(bgColor.substr(1, 2), 16);
    const g = parseInt(bgColor.substr(3, 2), 16);
    const b = parseInt(bgColor.substr(5, 2), 16);
    const brightness = (r * 299 + g * 587 + b * 114) / 1000;
    return brightness > 128 ? "#000000" : "#FFFFFF";
}

function adjustColor(color: string, amount: number) {
  if (!color) return "#000000";
  const hex = color.replace('#', '');
  if (hex.length !== 6) return color;

  let r = parseInt(hex.substring(0, 2), 16);
  let g = parseInt(hex.substring(2, 4), 16);
  let b = parseInt(hex.substring(4, 6), 16);

  r = Math.max(0, Math.min(255, r + amount));
  g = Math.max(0, Math.min(255, g + amount));
  b = Math.max(0, Math.min(255, b + amount));

  return `#${r.toString(16).padStart(2, '0')}${g.toString(16).padStart(2, '0')}${b.toString(16).padStart(2, '0')}`;
}

/** 键帽描边宽度：也是选中态的占位边框宽度，两者一致才不会在选中时发生位移。 */
const BORDER_WIDTH = 2;

const button_style = computed(() : any => {
  const styleObj: any = {
    "--n-padding": "0", "--n-border-radius": "0",
    outline: "none", transition: props.animateColor === false ? 'none' : "all 0.2s cubic-bezier(0.4, 0, 0.2, 1)", "z-index": "1",
    "border": `${BORDER_WIDTH}px solid transparent`, "background-clip": "padding-box", "box-sizing": "border-box"
  };

  if (props.color) {
    const isLight = getContrastColor(props.color) === "#000000";
    const textColor = isLight ? "#000000" : "#FFFFFF";
    const hoverAmount = isLight ? -20 : 30;
    const pressedAmount = isLight ? -40 : 50;

    const hoverColor = adjustColor(props.color, hoverAmount);
    const pressedColor = adjustColor(props.color, pressedAmount);

    // 包装层可以显式指定按住状态，例如键盘布局的拖选反馈。
    const currentHoverColor = props.active ? pressedColor : hoverColor;
    // 滑出后恢复底色，避免浏览器的 :active 锁定造成颜色残留。
    const currentPressedColor = isHovered.value ? pressedColor : props.color;

    styleObj["--n-color"] = props.color;
    styleObj["--n-color-hover"] = currentHoverColor;
    styleObj["--n-color-pressed"] = currentPressedColor;
    styleObj["--n-color-focus"] = props.color; // 防止点击松开后的焦点残留

    styleObj["--n-text-color"] = textColor;
    styleObj["--n-text-color-hover"] = textColor;
    styleObj["--n-text-color-focus"] = textColor;
    styleObj["--n-text-color-pressed"] = textColor;

    styleObj["--n-border"] = `${BORDER_WIDTH}px solid ${props.color}`;
    styleObj["--n-border-hover"] = styleObj["--n-border"];
    styleObj["--n-border-focus"] = styleObj["--n-border"];
    styleObj["--n-border-pressed"] = styleObj["--n-border"];

    if (props.selected) {
      styleObj["border"] = `${BORDER_WIDTH}px solid ${textColor}`;
      styleObj["--n-border"] = "none";
      styleObj["--n-border-hover"] = "none";
      styleObj["--n-border-focus"] = "none";
      styleObj["--n-border-pressed"] = "none";
      styleObj["z-index"] = "2";
    }
  } else {
    // 默认按键逻辑
    styleObj["--n-color"] = "transparent";
    styleObj["--n-border"] = `${BORDER_WIDTH}px solid var(--n-border-color)`;
    // hover/focus/pressed 的描边 naive-ui 默认给的是「1px 主色」，而主色没有全局 CSS 变量，
    // 这里用应用主题色按同一宽度重写，否则鼠标移上去时高亮描边会突然变细。
    const highlightBorder = `${BORDER_WIDTH}px solid ${store.themePrimaryColor || "var(--n-border-color)"}`;
    styleObj["--n-border-hover"] = highlightBorder;
    styleObj["--n-border-focus"] = highlightBorder;
    styleObj["--n-border-pressed"] = highlightBorder;
    styleObj["--n-color-focus"] = "transparent";

    // 对无色按键同样进行状态劫持
    if (props.active) styleObj["--n-color-hover"] = "var(--n-border-color)";
    styleObj["--n-color-pressed"] = isHovered.value ? "var(--n-border-color)" : "transparent";

    if (props.selected) {
      styleObj["border"] = `${BORDER_WIDTH}px solid var(--n-text-color)`;
      styleObj["--n-border"] = "none";
      styleObj["--n-border-hover"] = "none";
      styleObj["--n-border-focus"] = "none";
      styleObj["--n-border-pressed"] = "none";

      const activeBg = "var(--n-border-color)";
      styleObj["--n-color"] = activeBg;
      styleObj["--n-color-hover"] = activeBg;
      styleObj["--n-color-focus"] = activeBg;
      styleObj["--n-color-pressed"] = activeBg;

      styleObj["z-index"] = "2";
    }
  }

  if (typeof props.pressed === 'boolean') {
    const fillColor = props.color || 'transparent';
    const innerBorder = `${BORDER_WIDTH}px solid ${fillColor}`;
    // 调试页内部保持同色，外侧主题色边框只表示设备按下状态。
    styleObj.border = `${BORDER_WIDTH}px solid ${props.pressed ? store.themePrimaryColor : 'transparent'}`;
    styleObj['--n-border'] = innerBorder;
    styleObj['--n-border-hover'] = innerBorder;
    styleObj['--n-border-focus'] = innerBorder;
    styleObj['--n-border-pressed'] = innerBorder;
    styleObj['--n-color'] = fillColor;
    styleObj['--n-color-hover'] = fillColor;
    styleObj['--n-color-focus'] = fillColor;
    styleObj['--n-color-pressed'] = fillColor;
    styleObj['z-index'] = props.pressed ? '2' : '1';
  }

  return styleObj;
});
</script>

<template>
  <n-popover
    :disabled="(!tooltip?.length && !$slots.popover) || tooltipDisabled"
    trigger="hover" placement="top" :animated="false" :delay="0" :duration="0"
  >
    <template #trigger>
      <n-button
        v-bind="$attrs"
        :style="button_style"
        :focusable="focusable"
        class="keycap"
        :class="{ 'keycap-live': animateColor === false }"
        @click="handleClick"
        @mousedown="emit('mousedown', $event)"
        @mouseup="emit('mouseup', $event)"
        @mouseenter="handleMouseEnter"
        @mouseleave="handleMouseLeave"
      >
        <slot />
        <span v-if="rippleKey" :key="rippleKey" class="key-feedback" aria-hidden="true" />
      </n-button>
    </template>
    <slot name="popover">
      <div style="text-align: center; font-size: 12px;">
        <div v-for="(line, index) in tooltip" :key="index">{{ line }}</div>
      </div>
    </slot>
  </n-popover>
</template>

<style scoped>
.keycap-live :deep(.n-button__border),
.keycap-live :deep(.n-button__state-border) {
  transition: none;
}

.keycap :deep(.n-button__content) {
  width: 100% !important;
  height: 100% !important;
  display: flex !important;
  align-items: center !important;
  justify-content: center !important;
  padding: 0 !important;
  position: relative !important;
}

.key-feedback {
  position: absolute;
  inset: -2px;
  border-radius: inherit;
  pointer-events: none;
  z-index: 1;
  animation:
    key-feedback-spread var(--n-ripple-duration) var(--n-bezier-ease-out),
    key-feedback-opacity var(--n-ripple-duration) var(--n-bezier-ease-out);
  animation-fill-mode: forwards;
}

@keyframes key-feedback-spread {
  from { box-shadow: 0 0 0.5px 0 var(--n-ripple-color); }
  to { box-shadow: 0 0 0.5px 4.5px var(--n-ripple-color); }
}

@keyframes key-feedback-opacity {
  from { opacity: var(--n-wave-opacity); }
  to { opacity: 0; }
}
</style>
