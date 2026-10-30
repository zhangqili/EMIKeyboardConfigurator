<script setup lang="ts">
import { computed, inject, type Ref, reactive, ref, watch, type CSSProperties  } from "vue";
import * as kle from "@ijprest/kle-serial";
import { useI18n } from "vue-i18n";
import {useMainStore} from "@/store/main"
import * as ekc from "emi-keyboard-controller";
import { storeToRefs } from "pinia";
import { NPopover, NButton} from 'naive-ui'
import { DynamicKeyToKeyName, keyModeDisplayMap, rgbModeDisplayMap, rgbToHex, oscilloscopeLineColors } from "@/apis/utils";
import { formatCount, statisticsHeatColor } from "@/views/statistics/statistics";
import PlainKey from "./PlainKey.vue";
import { debugKeyColor } from "./debugKeyColor";
import KeyBindingDisplay from "./KeyBindingDisplay.vue";
import { getKeyBindingDisplay } from "./keyBindingDisplay";

const store = useMainStore();
const { t } = useI18n();

interface KeyboardContext {
  advancedKeys: Ref<ekc.IAdvancedKey[]>;
  rgbConfigs: Ref<ekc.IRGBConfig[]>;
  keymap: Ref<number[][]>;
  dynamicKeys: Ref<ekc.IDynamicKey[]>;
  currentLayerIndex: Ref<number>;
  tabSelection: Ref<string | null>;
  statisticsCountScope: Ref<'total' | 'boot'>;
  statisticsCounts: Ref<number[]>;
}

const { 
  advancedKeys,
  rgbConfigs, 
  keymap, 
  currentLayerIndex, 
  tabSelection,
  dynamicKeys,
  statisticsCountScope,
  statisticsCounts
} = inject<KeyboardContext>('keyboardContext')!;

const emit = defineEmits(['click', 'mousedown', 'mouseenter', 'mouseup', 'mouseleave']);

const keymapMode = computed(() => ['KeymapPanel', 'MacroPanel', 'DynamicKeyPanel'].includes(tabSelection.value ?? ''));
const keyBinding = computed(() => keymap.value?.[currentLayerIndex.value]?.[props.id] ?? 0);
const displayKeyItem = computed(() => getKeyBindingDisplay(keyBinding.value, t));
const dynamicKeyType = computed(() => {
  if ((keyBinding.value & 0xFF) !== ekc.Keycode.DynamicKey) return;
  const dynamicKey = dynamicKeys.value[(keyBinding.value >> 8) & 0xFF];
  return dynamicKey ? DynamicKeyToKeyName[dynamicKey.type as ekc.DynamicKeyType] : undefined;
});

/** 统计视图与列表共用所选范围的计数，尚未读取到时为空数组。 */
const hasStatistics = computed(() => statisticsCounts.value.length > 0);
/** 只有在统计视图且已读到设备读数时，键帽才显示统计信息。 */
const statisticsMode = computed(() => tabSelection.value === 'StatisticsPanel' && hasStatistics.value);
/** 触发次数最多的按键，用于把次数换算成热力强度。 */
const statisticsHighest = computed(() => statisticsCounts.value.reduce(
  (max, count) => (Number.isFinite(count) && count > max ? count : max), 0));

/** 示波器通道：该键在当前选择中的位置（0 起），未选中为 -1。 */
const oscilloscopeChannel = computed(() => {
  const index = Number(props.selectionIndex);
  return Number.isInteger(index) && index >= 0 ? index : -1;
});

const labels = computed(() => {
  let labels = [...props.labels];
  //console.debug(tabSelection.value);
  switch (tabSelection.value) {
    case "PerformancePanel": {
      const advancedKey = advancedKeys.value[props.id];
      if (advancedKey != undefined) {
        const config = advancedKey.config;
        labels = labels.map(() => "");
        labels[0] = keyModeDisplayMap[config.mode];
        switch (config.mode) {
          case ekc.KeyMode.KeyAnalogNormalMode: {
            labels[3] = `↓${Math.round(config.activation_value * 1000) / 10}\t↑${Math.round(config.deactivation_value * 1000) / 10}`;
            break;
          }
          case ekc.KeyMode.KeyAnalogRapidMode: {
            labels[3] = `↓${Math.round(config.trigger_distance * 1000) / 10}\t↑${Math.round(config.release_distance * 1000) / 10}`;
            labels[6] = `↧${Math.round(config.upper_deadzone * 1000) / 10}\t↥${Math.round(config.lower_deadzone * 1000) / 10}`;
            break;
          }
          case ekc.KeyMode.KeyAnalogSpeedMode: {
            labels[3] = `↓${Math.round(config.trigger_speed * 1000) / 10}\t↑${Math.round(config.release_speed * 1000) / 10}`;
            labels[6] = `↧${Math.round(config.upper_deadzone * 1000) / 10}\t↥${Math.round(config.lower_deadzone * 1000) / 10}`;
            break;
          }
          default: {
            break;
          }
        }
      }
      break;
    }
    case "KeymapPanel":
    case "MacroPanel":
    case "DynamicKeyPanel": {
      labels = labels.map(() => "");
      break;
    }
    case "RGBPanel": {
      labels = labels.map(() => "");
      if(rgbConfigs.value[props.id])
      {
        labels[0] = rgbModeDisplayMap[rgbConfigs.value[props.id].mode];
        labels[6] = `${Math.round(rgbConfigs.value[props.id].speed)}\t`;
        labels[9] = rgbToHex(rgbConfigs.value[props.id].rgb);
      }
      break;
    }
    case "DebugPanel": {
      labels = labels.map(() => "");
      labels[0] = advancedKeys.value[props.id].raw.toFixed(2);
      labels[3] = advancedKeys.value[props.id].value.toFixed(3);
      labels[6] = advancedKeys.value[props.id].state ? 'ON' : 'OFF';
      break;
    }
    case "OscilloscopePanel": {
      labels = labels.map(() => "");
      // 与左侧普通按键保持一致：编号始终显示，被分析的按键在下方补通道号。
      labels[0] = props.id.toString();
      if (oscilloscopeChannel.value >= 0) {
        labels[6] = `CH${oscilloscopeChannel.value + 1}`;
      }
      break;
    }
    case "StatisticsPanel": {
      labels = labels.map(() => "");
      if (hasStatistics.value) {
        // 键帽上只显示触发次数。
        labels[0] = formatCount(statisticsCounts.value[props.id] ?? 0);
      } else {
        // 还没读到统计信息时保持其它面板的默认展示，避免整块键盘都显示 0。
        labels[0] = props.id.toString();
      }
      break;
    }
    default: {
      labels = labels.map(() => "");
      labels[0] = props.id.toString();
      break;
    }
  }
  return labels;
});

const color = computed(() => {
  if (tabSelection.value === 'DebugPanel') {
    return debugKeyColor(advancedKeys.value[props.id], store.themePrimaryColor,
      store.themeName === 'light' ? 'light' : 'dark');
  }
  // 统计视图把键盘画成热力图：触发过的按键按使用频率着色，未触发过的保持默认底色。
  if (statisticsMode.value) {
    const count = statisticsCounts.value[props.id] ?? 0;
    if (!(count > 0)) return undefined;
    const theme: 'light' | 'dark' = store.themeName === 'light' ? 'light' : 'dark';
    return statisticsHeatColor(count / Math.max(1, statisticsHighest.value), store.themePrimaryColor, theme);
  }
  // 示波器视图：正在分析的按键用对应通道的波形颜色，优先于 RGB 配置色。
  if (tabSelection.value === 'OscilloscopePanel' && oscilloscopeChannel.value >= 0) {
    return oscilloscopeLineColors[oscilloscopeChannel.value % oscilloscopeLineColors.length];
  }
  if(rgbConfigs.value[props.id])
    return rgbToHex(rgbConfigs.value[props.id].rgb);
})

const props = defineProps([
  "x",
  "y",
  "width",
  "height",
  "rotationX",
  "rotationY",
  "rotationAngle",
  "labels",
  "color",
  "selected",
  "selectionIndex",
  "index",
  "id",
]);

const plainKeyRef = ref<InstanceType<typeof PlainKey> | null>(null);
// Only counter updates ripple; scope switches, unchanged refreshes and initial reads do not.
watch(() => [statisticsCounts.value[props.id], statisticsCountScope.value] as const,
  ([count, scope], [previousCount, previousScope]) => {
    if (statisticsMode.value && scope === previousScope
        && count !== undefined && previousCount !== undefined && count !== previousCount) {
      plainKeyRef.value?.triggerRipple();
    }
  }, { flush: 'post' });

const tooltipContent = computed(() => {
  const content = [];
  content.push(`ID: ${props.id}`); // 显示按键 ID
  //content.push(`Index: ${props.index}`); // 显示索引
  
  // 添加当前模式下计算出的非空标签信息
  labels.value.forEach((label, index) => {
    // 统计视图的键帽只放次数，提示里改用下面带说明的一行，避免出现一个孤立的数字
    if (statisticsMode.value && index === 0) return;
    if (label && label.trim() !== "") {
      // 移除可能存在的制表符，换成空格以便阅读
      content.push(label.replace(/\t/g, " ")); 
    }
  });
  
  // 如果是 RGB 模式，可以额外显示颜色代码
  if (tabSelection.value === 'RGBPanel' && rgbConfigs.value[props.id]) {
     content.push(`Color: ${rgbToHex(rgbConfigs.value[props.id].rgb)}`);
  }
  if (statisticsMode.value) {
     content.push(`${t('statistics_panel_column_count')}: ${formatCount(statisticsCounts.value[props.id] ?? 0)}`);
  }
  return content;
});
</script>

<template>
  <PlainKey
    ref="plainKeyRef"
    :x="x" :y="y" 
    :width="width" :height="height" 
    :rotationX="rotationX" :rotationY="rotationY" :rotationAngle="rotationAngle"
    :labels="labels" 
    :color="color"
    :animate-color="tabSelection !== 'DebugPanel'"
    :pressed="tabSelection === 'DebugPanel' ? (advancedKeys[id]?.state ?? false) : undefined"
    :selected="selected"
    :tooltip="tooltipContent" 
    @click="$emit('click', $event)"
    @mousedown.stop="$emit('mousedown', $event)"
    @mouseenter="$emit('mouseenter', $event)"
    @mouseup="$emit('mouseup', $event)"
    @mouseleave="$emit('mouseleave', $event)"
  >
    <template v-if="keymapMode" #default>
      <KeyBindingDisplay :item="displayKeyItem" />
    </template>
    <template v-if="keymapMode" #popover>
      <div style="text-align: center; font-size: 12px;">
        <div>ID: {{ id }}</div>
        <KeyBindingDisplay :item="displayKeyItem" tooltip />
        <div v-if="dynamicKeyType">{{ dynamicKeyType }}</div>
      </div>
    </template>
  </PlainKey>
</template>

<style scoped>
</style>
