<script setup lang="ts">
import { computed, ref, watch, type CSSProperties } from "vue";
import { NButton } from "naive-ui";
import { useMainStore } from "@/store/main";

const store = useMainStore();

const props = defineProps([
  "x", "y", "width", "height", "rotationX", "rotationY", "rotationAngle",
  "labels", "color", "selected", "tooltip", "animatePosition",
]);

const emit = defineEmits(['click','mousedown', 'mouseenter', 'mouseup', 'mouseleave']);

const usize = ref(54);
const margin = ref(2);
const isPressed = ref(false);
const isHovered = ref(false);
const buttonRef = ref<any>(null);

function triggerRipple() {
  if (buttonRef.value && buttonRef.value.$el) {
    const clickEvent = new MouseEvent('click', {
      bubbles: true,
      cancelable: true,
      view: window
    });
    buttonRef.value.$el.dispatchEvent(clickEvent);
  }
}
watch(() => props.selected, (newValue, oldValue) => {
  if (newValue !== oldValue) {
    triggerRipple(); 
  }
});
function handleNativeClick(event: MouseEvent) {
  if (event.isTrusted) {
    event.stopPropagation();
    event.stopImmediatePropagation();
    event.preventDefault();
  } else {
    emit('click', event);
  }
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
  isHovered.value = true;
  if (event.buttons !== 0) {
    isPressed.value = true;
    triggerRipple();
  } else {
    isPressed.value = false;
  }
  emit('mouseenter', event);
}

function handleMouseLeave(event: MouseEvent) {
  isHovered.value = false;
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
  width: usize.value * props.width + "px",
  height: usize.value * props.height + "px",
  position: "absolute",
  left: usize.value * props.x + "px",
  top: usize.value * props.y + "px",
  // 键盘布局切换时需要位移动画；普通按键网格的位置完全由数据决定，传 false 关掉。
  transition: props.animatePosition === false ? 'none' : 'all 0.5s ease'
}));

const shrinkOffset = computed(() => props.selected ? 6 : 0);
const translateOffset = computed(() => props.selected ? 'translate(0px, 0px)' : 'translate(0px, 0px)');
const translateOffsetBottom = computed(() => props.selected ? 'translate(0px, 0px)' : 'translate(0px, 0px)');

const sizeLabel = computed(() : CSSProperties => ({
  // 宽度和高度动态减去 shrinkOffset
  //width: usize.value * props.width - 12 - shrinkOffset.value + "px",
  //height: usize.value * props.height - 12 - shrinkOffset.value + "px",
  //maxWidth: usize.value * props.width - 12 - shrinkOffset.value + "px",
  //maxHeight: usize.value * props.height - 12 - shrinkOffset.value + "px",
  width: usize.value * props.width - 12 + "px",
  height: usize.value * props.height - 12 + "px",
  maxWidth: usize.value * props.width - 12 + "px",
  maxHeight: usize.value * props.height - 12 + "px",
  textWrap: "wrap",
  // 增加平滑的动画过渡
  //fontSize: props.selected ? '0.85em' : '1em',
  transition: "all 0.2s cubic-bezier(0.4, 0, 0.2, 1)",
  // 应用位移补偿
  //transform: translateOffset.value
}));

const sizeLabel1 = computed(() : CSSProperties => ({
  //width: usize.value * props.width - 12 - shrinkOffset.value + "px",
  //maxWidth: usize.value * props.width - 12 - shrinkOffset.value + "px",
  width: usize.value * props.width - 12 + "px",
  maxWidth: usize.value * props.width - 12 + "px",
  textWrap: "wrap",
  height: "8px",
  //fontSize: props.selected ? '0.85em' : '1em',
  transition: "all 0.2s cubic-bezier(0.4, 0, 0.2, 1)",
  transform: translateOffsetBottom.value
}));
const key_border = computed(() => {
  return {
    padding: margin.value + "px",
  };
});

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
    height: "100%", width: "100%", "--n-padding": "0", "--n-border-radius": "0",
    outline: "none", transition: "all 0.2s cubic-bezier(0.4, 0, 0.2, 1)", "z-index": "1",
    "border": `${BORDER_WIDTH}px solid transparent`, "background-clip": "padding-box", "box-sizing": "border-box" 
  };

  if (props.color) {
    const isLight = getContrastColor(props.color) === "#000000";
    const textColor = isLight ? "#000000" : "#FFFFFF";
    const hoverAmount = isLight ? -20 : 30; 
    const pressedAmount = isLight ? -40 : 50;
    
    const hoverColor = adjustColor(props.color, hoverAmount);
    const pressedColor = adjustColor(props.color, pressedAmount);

    // 1. 如果是按住鼠标滑入(isPressed)，让 Hover 颜色扮演 Pressed 颜色
    const currentHoverColor = isPressed.value ? pressedColor : hoverColor;
    // 2. 如果已经滑出(isHovered 为 false)，强制让 Pressed 颜色恢复成底色，无视浏览器的 :active 锁定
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
    styleObj["--n-color-hover"] = isPressed.value ? "var(--n-border-color)" : "var(--n-color-hover)";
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

  return styleObj;
});
</script>

<template>
  <div class="key" :style="rotation">
    <div :style="keycap_size">
        
      <n-popover 
        :disabled="!props.tooltip || props.tooltip.length === 0 || isPressed" 
        trigger="hover" placement="top" :animated="false" :delay="0" :duration="0"
      >
        <template #trigger>
          <n-button ref="buttonRef" :style="button_style" :focusable="false" class="keycap"
              @click.capture="handleNativeClick"
              @mousedown="handleMouseDown" 
              @mouseenter="handleMouseEnter"
              @mouseup="handleMouseUp"
              @mouseleave="handleMouseLeave">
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
          </n-button>
        </template>
        
        <div style="text-align: center; font-size: 12px;">
          <div v-for="(line, idx) in props.tooltip" :key="idx">{{ line }}</div>
        </div>
      </n-popover>
        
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

:deep(.n-button__content) {
  width: 100% !important;
  height: 100% !important;
  display: flex !important;
  align-items: center !important;
  justify-content: center !important;
  padding: 0 !important;
  position: relative !important;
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
