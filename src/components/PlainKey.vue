<script setup lang="ts">
import { computed, ref, watch, type CSSProperties } from "vue";
import BaseKeyButton from "./BaseKeyButton.vue";

const props = defineProps([
  "x", "y", "width", "height", "rotationX", "rotationY", "rotationAngle",
  "labels", "color", "selected", "tooltip", "animatePosition", "animateColor", "pressed",
]);

const emit = defineEmits(['click','mousedown', 'mouseenter', 'mouseup', 'mouseleave']);

const usize = ref(54);
const isPressed = ref(false);
const buttonRef = ref<InstanceType<typeof BaseKeyButton> | null>(null);

function triggerRipple() {
  buttonRef.value?.triggerRipple();
}
defineExpose({ triggerRipple });
watch(() => props.selected, (newValue, oldValue) => {
  if (newValue !== oldValue) {
    triggerRipple(); 
  }
});
function handleNativeClick(event: MouseEvent) {
  // 键盘布局在按下或拖入时播放反馈，真实 click 只通知业务层。
  event.stopPropagation();
  event.stopImmediatePropagation();
  event.preventDefault();
  emit('click', event);
}

function handleMouseDown(event: MouseEvent) {
  isPressed.value = true;
  triggerRipple();
  emit('mousedown', event);
}

function handleMouseUp(event: MouseEvent) {
  isPressed.value = false;
  emit('mouseup', event);
}

function handleMouseEnter(event: MouseEvent) {
  if (event.buttons !== 0) {
    isPressed.value = true;
    triggerRipple();
  } else {
    isPressed.value = false;
  }
  emit('mouseenter', event);
}

function handleMouseLeave(event: MouseEvent) {
  isPressed.value = false;
  emit('mouseleave', event);
}
const rotation = computed(() : CSSProperties => {
  if (props.rotationAngle !== 0) {
    return {
      transform: `rotate(${props.rotationAngle}deg)`,
      transformOrigin: `${usize.value * props.rotationX}px ${usize.value * props.rotationY}px`,
    };
  }
  return {};
});

const keycap_size = computed(() : CSSProperties => ({
  // 按钮作为 flex 子项固定在坐标框内，避免长标签换行改变行内基线而使键帽上下偏移。
  display: "flex",
  width: usize.value * props.width + "px",
  height: usize.value * props.height + "px",
  position: "absolute",
  left: usize.value * props.x + "px",
  top: usize.value * props.y + "px",
  // 键盘布局切换时需要位移动画；普通按键网格的位置完全由数据决定，传 false 关掉。
  transition: props.animatePosition === false ? 'none' : 'all 0.5s ease'
}));

const sizeLabel = computed(() : CSSProperties => ({
  width: usize.value * props.width - 12 + "px",
  height: usize.value * props.height - 12 + "px",
  maxWidth: usize.value * props.width - 12 + "px",
  maxHeight: usize.value * props.height - 12 + "px",
  textWrap: "wrap",
  transition: "all 0.2s cubic-bezier(0.4, 0, 0.2, 1)",
}));

const sizeLabel1 = computed(() : CSSProperties => ({
  width: usize.value * props.width - 12 + "px",
  maxWidth: usize.value * props.width - 12 + "px",
  textWrap: "wrap",
  height: "8px",
  transition: "all 0.2s cubic-bezier(0.4, 0, 0.2, 1)",
}));

</script>

<template>
  <div class="key" :style="rotation">
    <div :style="keycap_size">
      <BaseKeyButton
        ref="buttonRef"
        :color="props.color"
        :selected="props.selected"
        :pressed="props.pressed"
        :active="isPressed"
        :animate-color="props.animateColor"
        :tooltip="props.tooltip"
        :tooltip-disabled="isPressed"
        :focusable="false"
        style="width: 100%; height: 100%;"
        @click.capture="handleNativeClick"
        @mousedown="handleMouseDown"
        @mouseenter="handleMouseEnter"
        @mouseup="handleMouseUp"
        @mouseleave="handleMouseLeave"
      >
        <slot>
          <div class="keylabels">
            <div v-for="(label, index) in props.labels" :key="index" :class="'keylabel keylabel' + index + ' textsize2'">
              <div v-if="index as number < 9 && label" :style="sizeLabel">
                {{ label }}
              </div>
              <div v-if="index as number >= 9 && label" :style="sizeLabel1">
                {{ label }}
              </div>
            </div>
          </div>
        </slot>
        <template v-if="$slots.popover" #popover>
          <slot name="popover" />
        </template>
      </BaseKeyButton>
    </div>
  </div>
</template>

<style scoped>
.key {
  position: relative;
}

#keycap>* {
  position: absolute;
  box-sizing: border-box;
  background-clip: padding-box;
}

.keyborder {
  left: 0px;
  top: 0px;
  border-width: 1px;
  border-radius: 3px;
  border-style: solid;
  border-color: #000;
}

.keytop {
  left: 6px;
  top: 3px;
  border-width: 1px;
  border-radius: 3px;
  border-style: solid;
  border-color: rgba(0, 0, 0, 0.1);
  background-color: #444444;
}

/* Key labels */
.keylabel>div {
  display: table-cell;
  position: static !important;
  /*color: rgba(0, 0, 0, 1)*/
}

/* Vertical alignment */
.keylabel0>div,
.keylabel1>div,
.keylabel2>div {
  vertical-align: top;
}

.keylabel3>div,
.keylabel4>div,
.keylabel5>div {
  vertical-align: middle;
}

.keylabel6>div,
.keylabel7>div,
.keylabel8>div {
  vertical-align: bottom;
}

.keylabel9,
.keylabel10,
.keylabel11 {
  margin-top: 40px;
  font-size: 9px !important;
}

/* Horizontal  alignment */
.keylabel0>div,
.keylabel3>div,
.keylabel6>div,
.keylabel9>div {
  text-align: left;
}

.keylabel1>div,
.keylabel4>div,
.keylabel7>div,
.keylabel10>div {
  text-align: center;
}

.keylabel2>div,
.keylabel5>div,
.keylabel8>div,
.keylabel11>div {
  text-align: right;
}

/* Label Sizes */

.keylabel.textsize1 {
  font-size: 8px;
  line-height: 1em;
}

.keylabel.textsize2 {
  font-size: 9px;
  line-height: 1em;
}

.keylabel.textsize3 {
  font-size: 12px;
  line-height: 1em;
}

.keylabel.textsize4 {
  font-size: 14px;
  line-height: 1em;
}

.keylabel.textsize5 {
  font-size: 16px;
  line-height: 1em;
}

.keylabel.textsize6 {
  font-size: 18px;
  line-height: 1em;
}

.keylabel.textsize7 {
  font-size: 20px;
  line-height: 1em;
}

.keylabel.textsize8 {
  font-size: 22px;
  line-height: 1em;
}

.keylabel.textsize9 {
  font-size: 24px;
  line-height: 1em;
}


.keylabels {
/*
  font-family: "Helvetica", "Arial", sans-serif;
*/
  z-index: 1;
}

.keylabel hr {
  display: inline;
  /*position: absolute;*/
}

.keylabel hr:before {
  position: relative;
  display: block;
  white-space: nowrap;
  content: "\2500\2500\2500\2500\2500\2500\2500\2500\2500\2500\2500\2500\2500\2500\2500\2500\2500\2500\2500\2500\2500\2500\2500\2500\2500\2500\2500\2500\2500\2500\2500\2500\2500\2500\2500\2500\2500\2500\2500\2500\2500\2500\2500\2500\2500\2500\2500\2500\2500\2500\2500\2500\2500\2500\2500\2500\2500\2500\2500\2500\2500\2500\2500\2500";
}

/* Key labels */
.keylabel {
  position: absolute;
  top: 2px;
  left: 2px;
  width: 100%-2px; /* Ensure labels take the full width */
  height: 100%-2px; /* Ensure labels take the full height */
  /*
  text-shadow: 
    0 0 5px #000000, 
    0 0 10px #000000,
    0 0 15px #000000;;
    */
}
</style>
