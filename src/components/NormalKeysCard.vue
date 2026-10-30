<script setup lang="ts">
import { computed, inject, watch, type ComponentPublicInstance, type PropType, type Ref } from "vue";
import { NCard } from "naive-ui";
import { useI18n } from "vue-i18n";
import * as ekc from "emi-keyboard-controller";
import PlainKey from "./PlainKey.vue";
import KeyBindingDisplay from "./KeyBindingDisplay.vue";
import { getKeyBindingDisplay, type KeyBindingItem } from "./keyBindingDisplay";
import { debugKeyColor } from "./debugKeyColor";
import { DynamicKeyToKeyName, KeyConfig, oscilloscopeLineColors } from "@/apis/utils";
import { formatCount, statisticsHeatColor } from "@/views/statistics/statistics";
import { useMainStore } from "@/store/main";

interface KeyboardContext {
  keyboardKeys: Ref<KeyConfig[]>;
  keymap: Ref<number[][]>;
  dynamicKeys: Ref<ekc.IDynamicKey[]>;
  currentLayerIndex: Ref<number>;
  tabSelection: Ref<string | null>;
  statisticsCountScope: Ref<'total' | 'boot'>;
  statisticsCounts: Ref<number[]>;
  /** 按绝对 id 索引的整张键表：普通按键就是其中的数字键（固件里的 Key）。 */
  keys: Ref<ekc.IKey[]>;
}

const {
  keyboardKeys,
  keymap,
  dynamicKeys,
  currentLayerIndex,
  tabSelection,
  statisticsCountScope,
  statisticsCounts,
  // 本组件的 computed 里有个同名的局部数组 keys（键帽输出），这里改名避免遮蔽。
  keys: keyTable
} = inject<KeyboardContext>('keyboardContext')!;

const store = useMainStore();
const { t } = useI18n();

const props = defineProps({
  /** 当前选中的按键 id，仅用于高亮（例如动态键的目标键、示波器正在分析的键）。 */
  selectedKeys: { type: Array as PropType<number[]>, default: () => [] },
  /** 主按键区高度（px）：普通按键区的最高高度不超过它，超出的按键向右折行。 */
  maxHeight: { type: Number, default: 0 }
});

/** 与 KeyboardRender 一致：面板通过 press / release 处理按键动作。 */
const emit = defineEmits<{
  (e: 'press', id: number): void,
  (e: 'release', id: number): void,
}>();

/** 与 KeymapPanel / StatisticsPanel 的普通按键条一致的边长。 */
const KEY_SIZE = 54;
/** 每列最多放几个键，多出来的向右折行。 */
const MAX_ROWS = 5;
/** 面板上下内边距的估算上限（n-card action 默认为 20 + 20），用来把可用高度换算成行数：
 *  取上限可保证卡片高度不会超过主按键区，实际外框由 --key-panel-frame-y 控制、只会更小。 */
const CARD_VERTICAL_PADDING = 40;

/**
 * 每列放几个键：由主按键区高度反推（地板除，保证不超过它），
 * 例如主键盘只有一行时每列只放 1 个，10 个普通按键就横向铺开而不是纵向撑高。
 */
const rowsPerColumn = computed(() => {
  const available = props.maxHeight - CARD_VERTICAL_PADDING;
  if (!Number.isFinite(available) || available <= 0) return MAX_ROWS;
  // 留 2px 容差：主按键区高度是量出来的，恰好落在整行边界上时亚像素抖动会让整块来回重排。
  return Math.max(1, Math.min(MAX_ROWS, Math.floor((available + 2) / KEY_SIZE)));
});

/**
 * 普通按键真正参与操作的页面：映射、动态按键、宏、调试、示波器、统计信息。
 * 这些页面里按键显示各自对应的信息（宏页面与键盘上的键位一致，只展示映射内容）；
 * 其它页面只显示编号并且禁用。
 */
const ACTIVE_TABS = ['KeymapPanel', 'DynamicKeyPanel', 'MacroPanel', 'DebugPanel', 'OscilloscopePanel', 'StatisticsPanel'];
const isActive = computed(() => ACTIVE_TABS.includes(tabSelection.value ?? ''));
const keymapMode = computed(() => ['KeymapPanel', 'DynamicKeyPanel', 'MacroPanel'].includes(tabSelection.value ?? ''));

/** 统计视图与列表共用所选范围的计数，尚未读取到时为空数组。 */
const hasStatistics = computed(() => statisticsCounts.value.length > 0);
/** 触发次数最多的按键，用于把次数换算成热力强度。 */
const statisticsHighest = computed(() => statisticsCounts.value.reduce(
  (max, count) => (Number.isFinite(count) && count > max ? count : max), 0));

/**
 * 普通按键：keymap 里有、但 KLE 布局里没有对应物理键位的按键。
 * 布局键位的 id 就是 keymap 的下标，所以直接对 id 取差集即可。
 */
const normalKeys = computed(() => {
  const layer = keymap.value?.[currentLayerIndex.value];
  if (!layer || layer.length === 0) return [];
  const layoutIds = new Set(keyboardKeys.value.map(key => key.id));
  const active = isActive.value;
  const tab = tabSelection.value;
  const theme: 'light' | 'dark' = store.themeName === 'light' ? 'light' : 'dark';
  const highest = Math.max(1, statisticsHighest.value);
  const keys: {
    id: number;
    labels: string[];
    tooltip: string[];
    color?: string;
    displayKeyItem?: KeyBindingItem;
    dynamicKeyType?: string;
  }[] = [];
  for (let id = 0; id < layer.length; id++) {
    if (layoutIds.has(id)) continue;
    const binding = layer[id];
    const labels: string[] = [];
    // 编号默认显示（统计视图读到读数后，位置让给触发次数）
    labels[0] = id.toString();
    let color: string | undefined;
    let displayKeyItem: KeyBindingItem | undefined;
    let dynamicKeyType: string | undefined;
    const tooltip: string[] = [`ID: ${id}`];
    /** 统计视图：与 Key.vue 一致，只有读到设备读数时键帽和提示才按统计信息展示。 */
    const statisticsMode = active && tab === 'StatisticsPanel' && hasStatistics.value;
    if (active) {
      if (keymapMode.value) {
        // 与布局按键及 KeyTracker 共用映射内容和提示，动态键类型补充在提示中。
        labels[0] = "";
        displayKeyItem = getKeyBindingDisplay(binding, t);
        if ((binding & 0xFF) === ekc.Keycode.DynamicKey) {
          const dynamicKey = dynamicKeys.value[(binding >> 8) & 0xFF];
          dynamicKeyType = dynamicKey ? DynamicKeyToKeyName[dynamicKey.type as ekc.DynamicKeyType] : undefined;
        }
      } else if (tab === 'OscilloscopePanel') {
        // 示波器：与键盘上的键位一致——键帽只显示编号，被分析的键补通道号并用波形同色着色
        const channel = props.selectedKeys.indexOf(id);
        if (channel >= 0) {
          labels[6] = `CH${channel + 1}`;
          color = oscilloscopeLineColors[channel % oscilloscopeLineColors.length];
        }
      } else if (tab === 'StatisticsPanel') {
        // 统计信息：键帽只放次数（尚未读到读数时仍是编号），并按使用频率上色
        const count = statisticsCounts.value[id] ?? 0;
        if (hasStatistics.value) {
          labels[0] = formatCount(count);
        }
        if (count > 0) {
          color = statisticsHeatColor(count / highest, store.themePrimaryColor, theme);
        }
      } else if (tab === 'DebugPanel') {
        const key = keyTable.value[id];
        if (key) {
          labels[6] = key.state ? 'ON' : 'OFF';
          color = debugKeyColor(key, store.themePrimaryColor, theme);
        }
      }
    }
    // 非映射页面逐行列出键帽标签，统计视图跳过次数那一行。
    labels.forEach((label, index) => {
      if (statisticsMode && index === 0) return;
      if (label && label.trim() !== "") {
        tooltip.push(label.replace(/\t/g, " "));
      }
    });
    if (statisticsMode) {
      tooltip.push(`${t('statistics_panel_column_count')}: ${formatCount(statisticsCounts.value[id] ?? 0)}`);
    }
    keys.push({ id, labels, color, tooltip, displayKeyItem, dynamicKeyType });
  }
  return keys;
});

const columns = computed(() => Math.ceil(normalKeys.value.length / rowsPerColumn.value));
const rows = computed(() => Math.min(normalKeys.value.length, rowsPerColumn.value));

const keyRefs = new Map<number, InstanceType<typeof PlainKey>>();

function setKeyRef(id: number, instance: Element | ComponentPublicInstance | null): void {
  if (instance) keyRefs.set(id, instance as InstanceType<typeof PlainKey>);
  else keyRefs.delete(id);
}

// 与主键盘一致：只对计数发生变化的键播放动画，初次读取和切换类型不触发。
watch(() => [[...statisticsCounts.value], statisticsCountScope.value] as const,
  ([counts, scope], [previousCounts, previousScope]) => {
    if (tabSelection.value !== 'StatisticsPanel' || scope !== previousScope) return;
    for (const key of normalKeys.value) {
      const count = counts[key.id];
      const previousCount = previousCounts[key.id];
      if (count !== undefined && previousCount !== undefined && count !== previousCount) {
        keyRefs.get(key.id)?.triggerRipple();
      }
    }
  }, { flush: 'post' });

/** 自上而下、从右往左填充：先排最右列，再向左一列一列铺开。 */
function gridX(index: number): number {
  return columns.value - 1 - Math.floor(index / rowsPerColumn.value);
}
function gridY(index: number): number {
  return index % rowsPerColumn.value;
}

// ==========================================
// 按键事件：与 KeyboardRender 的布局按键保持一致
//   - 左键按下 / 按住左键划入 → press（映射、动态按键、调试、示波器都靠它生效）
//   - 松开 / 按住左键划出     → release（调试面板需要）
// 只在有实际作用的页面响应；其它页面按键是禁用状态。
// 这里不写 selectedKeys：RGB / 性能面板会按 id 直接索引 advancedKeys、rgbConfigs，
// 而普通按键的 id 超出了它们的长度，参与选择会让那些面板取到 undefined。
// ==========================================
function handleKeyMouseDown(event: MouseEvent, id: number) {
  if (!isActive.value) return;
  if (event.button !== 0) return;
  event.stopPropagation();
  event.preventDefault();
  emit('press', id);
}

function handleKeyMouseEnter(event: MouseEvent, id: number) {
  if (!isActive.value) return;
  if (event.buttons !== 1) return;
  emit('press', id);
}

function handleKeyMouseUp(event: MouseEvent, id: number) {
  if (!isActive.value) return;
  if (event.button !== 0) return;
  emit('release', id);
}

function handleKeyMouseLeave(event: MouseEvent, id: number) {
  if (!isActive.value) return;
  if (event.buttons === 1) {
    emit('release', id);
  }
}
</script>

<template>
  <n-card
    v-if="normalKeys.length > 0"
    class="normal-keys-card"
    style="width: max-content; cursor: default;
      --n-padding-bottom: var(--key-panel-frame-y, 20px);
      --n-padding-left: var(--key-panel-frame-x, 24px);"
    :bordered="false"
  >
    <template #action>
      <div
        class="normal-keys no-select"
        :style="{ width: `${columns * KEY_SIZE}px`, height: `${rows * KEY_SIZE}px` }"
      >
        <PlainKey
          v-for="(key, index) in normalKeys"
          :key="key.id"
          :ref="instance => setKeyRef(key.id, instance)"
          :x="gridX(index)"
          :y="gridY(index)"
          :width="1"
          :height="1"
          :rotation-angle="0"
          :animate-position="false"
          :labels="key.labels"
          :color="key.color"
          :animate-color="tabSelection !== 'DebugPanel'"
          :pressed="tabSelection === 'DebugPanel' ? (keyTable[key.id]?.state ?? false) : undefined"
          :tooltip="key.tooltip"
          :selected="props.selectedKeys.includes(key.id)"
          :style="{
            opacity: (props.selectedKeys.length === 0 || props.selectedKeys.includes(key.id)) ? 1 : 0.25,
            transition: 'opacity 0.2s ease'
          }"
          @mousedown="(event: MouseEvent) => handleKeyMouseDown(event, key.id)"
          @mouseenter="(event: MouseEvent) => handleKeyMouseEnter(event, key.id)"
          @mouseup="(event: MouseEvent) => handleKeyMouseUp(event, key.id)"
          @mouseleave="(event: MouseEvent) => handleKeyMouseLeave(event, key.id)"
        >
          <template v-if="key.displayKeyItem" #default>
            <KeyBindingDisplay :item="key.displayKeyItem" />
          </template>
          <template v-if="key.displayKeyItem" #popover>
            <div style="text-align: center; font-size: 12px;">
              <div>ID: {{ key.id }}</div>
              <KeyBindingDisplay :item="key.displayKeyItem" tooltip />
              <div v-if="key.dynamicKeyType">{{ key.dynamicKeyType }}</div>
            </div>
          </template>
        </PlainKey>
      </div>
    </template>
  </n-card>
</template>

<style scoped>
.normal-keys {
  position: relative;
}
</style>
