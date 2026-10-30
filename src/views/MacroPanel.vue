<script setup lang="ts">
import { computed, ref, nextTick, watch, onMounted, onBeforeUnmount } from 'vue'
import { useI18n } from "vue-i18n";
import * as ekc from 'emi-keyboard-controller';
import { NButton, NInputNumber, NSelect, NCard, NScrollbar, NCheckbox, NList, NListItem, useMessage } from 'naive-ui'
import { keyboardEventToHidCodeMap } from '@/apis/utils';
import KeyEditCell from '@/components/KeyEditCell.vue';

const { t } = useI18n();
const message = useMessage();

interface UIMacroRow extends ekc.MacroAction {
  uuid: number;
}

type DelayAnchor = 'start' | 'first' | 'last';

const props = withDefaults(defineProps<{
    pollingRate?: number;
}>(), {
    pollingRate: 1000,
});

const macros = defineModel<ekc.IMacroAction[][]>("macros",{
  default: () => [[]]
});


const MAX_MACRO_LENGTH = 128;
const isInternalUpdate = ref(false);
// ... (宏数据管理逻辑保持不变) ...
const macroOptions = [0, 1, 2, 3].map(i => ({
  label: `${t('key_selector_macro')} ${i}`,
  value: i
}));
const currentMacroIndex = ref(0);
const createPlaceholderRow = (tickValue: number = 0): UIMacroRow => ({
  uuid: Date.now() + Math.random(),
  delay: tickValue,
  event: {
    keycode: 0,
    event: 3,
    is_virtual: true,
    key_id: 0,
  }
});
const localMacroStore = ref<UIMacroRow[][]>(Array.from({ length: 4 }, () => []));
const currentRows = ref<UIMacroRow[]>([]);

function syncFromStore() {
  if (!macros.value) return;

  for (let i = 0; i < 4; i++) {
    const sourceActions = macros.value[i] || [];

    // 1. 寻找结束符的位置
    // 固件执行宏时，遇到 keycode=0 会停止。
    // 所以我们只关心数组开头到第一个 keycode=0 之间的部分。
    let validLength = sourceActions.findIndex(a => a.event.keycode === 0);

    // 如果没找到 0 (说明宏写满了 128 项)，则取全部
    if (validLength === -1) validLength = sourceActions.length;

    // 2. 截取有效数据
    const validActions = sourceActions.slice(0, validLength);

    // 3. 转换为 UI 格式
    const uiRows: UIMacroRow[] = validActions.map(action => ({
      ...action,
      uuid: Date.now() + Math.random() // 生成唯一ID
    }));

    // 4. 计算占位行的 delay (延续最后一个有效行的 delay)
    // 如果列表是空的，delay 为 0
    const maxDelay = uiRows.length > 0 ? Math.max(...uiRows.map(r => r.delay)) : 0;

    // 5. 始终在末尾添加一个占位行 (用于添加新动作)
    // 除非已经达到 128 满额限制 (128 = 127有效 + 1结束符，或者纯粹 UI 显示限制)
    // 这里我们允许显示占位行，但在编辑时通过 handleKeycodeUpdate 限制长度
    uiRows.push(createPlaceholderRow(maxDelay));

    localMacroStore.value[i] = uiRows;
  }

  currentRows.value = localMacroStore.value[currentMacroIndex.value];
}

// ... (syncToStore 保持不变) ...
function syncToStore() {
  // 1. 上锁
  isInternalUpdate.value = true;

  const cleanMacros: ekc.IMacroAction[][] = localMacroStore.value.map(rows => {
    const placeholder = rows.find(r => r.event.keycode === 0);
    let validRows = rows
      .filter(r => r.event.keycode !== 0)
      .map(({ uuid, ...rest }) => ({ ...rest }));

    validRows.sort((a, b) => a.delay - b.delay);

    if (validRows.length >= MAX_MACRO_LENGTH) {
      validRows = validRows.slice(0, MAX_MACRO_LENGTH - 1);
    }

    const lastValidDelay = validRows.length > 0 ? validRows[validRows.length - 1].delay : 0;
    let terminatorDelay = placeholder ? placeholder.delay : lastValidDelay;

    if (terminatorDelay < lastValidDelay) {
      terminatorDelay = lastValidDelay;
    }

    validRows.push({
      delay: terminatorDelay,
      event : {
        keycode: 0,
        event: 1,
        is_virtual: false,
        key_id: 0
      }
    });

    return validRows;
  });

  // 2. 写入 Store
  macros.value = cleanMacros;

  // 3. 【关键修改】解锁：使用 setTimeout 代替 nextTick
  // nextTick 太快了，会导致 watch(macros) 在解锁后才触发，从而导致死循环和 UUID 重生
  // 50ms 足够覆盖 Pinia 的传播延迟
  setTimeout(() => {
    isInternalUpdate.value = false;
  }, 50);
}

const maxValidDelay = computed(() => {
  const valid = currentRows.value.filter(r => r.event.keycode !== 0);
  return valid.length > 0 ? Math.max(...valid.map(r => r.delay)) : 0;
});

const validActionCount = computed(() => (
  currentRows.value.filter(row => row.event.keycode !== 0).length
));

const chronologicalRows = computed(() => (
  currentRows.value
    .filter(row => row.event.keycode !== 0)
    .slice()
    .sort((a, b) => {
      const delayDiff = a.delay - b.delay;
      return delayDiff !== 0 ? delayDiff : a.uuid - b.uuid;
    })
));

const firstEventDelay = computed(() => chronologicalRows.value[0]?.delay ?? 0);
const lastEventDelay = computed(() => (
  chronologicalRows.value[chronologicalRows.value.length - 1]?.delay ?? 0
));

const delayAnchorOptions = computed(() => [
  { label: t('macro_panel_delay_from_start'), value: 'start' as DelayAnchor },
  { label: t('macro_panel_delay_from_first'), value: 'first' as DelayAnchor },
  { label: t('macro_panel_delay_from_last'), value: 'last' as DelayAnchor },
]);

const addActionDelayAnchor = ref<DelayAnchor>('last');
const addActionDelay = ref(0);
const addActionDuration = ref(100);
const addActionIsVirtual = ref(true);
const addActionKeyId = ref(0);
const addActionKeycode = ref(0);

const addActionAnchorDelay = computed(() => {
  switch (addActionDelayAnchor.value) {
    case 'first': return firstEventDelay.value;
    case 'last': return lastEventDelay.value;
    case 'start':
    default: return 0;
  }
});

const addActionPressDelay = computed(() => (
  addActionAnchorDelay.value + Math.max(0, Number(addActionDelay.value) || 0)
));

const addActionReleaseDelay = computed(() => (
  addActionPressDelay.value + Math.max(0, Number(addActionDuration.value) || 0)
));

const canAddAction = computed(() => (
  validActionCount.value + 2 <= MAX_MACRO_LENGTH - 1
));
onMounted(() => { syncFromStore(); });
watch(currentMacroIndex, (newIndex) => {
  if (!localMacroStore.value[newIndex]) {
    localMacroStore.value[newIndex] = [createPlaceholderRow()];
  }
  currentRows.value = localMacroStore.value[newIndex];
});
watch(localMacroStore, () => { syncToStore(); }, { deep: true });
watch(maxValidDelay, (newMax) => {
  const placeholder = currentRows.value.find(r => r.event.keycode === 0);
  if (placeholder) {
    if (placeholder.delay < newMax) {
      placeholder.delay = newMax;
    }
  }
});
watch(macros, () => {
  // 如果是 UI 刚刚写入导致的 Store 变化，直接忽略，避免死循环
  if (isInternalUpdate.value) return;

  // 如果是外部（如下位机读取）导致的变化，执行同步
  syncFromStore();
}, { deep: true });

// ... (排序相关逻辑保持不变) ...
const sortOrder = ref<'asc' | 'desc'>('asc');
const columnsConfig = computed(() => [
  { title: t('macro_panel_tick'), width: '1fr', align: 'left' },
  { title: t('macro_panel_is_virtual'), width: '60px', align: 'center' },
  { title: t('macro_panel_key_id'), width: '1fr', align: 'left' },
  { title: t('macro_panel_event'), width: '1fr', align: 'left' },
  { title: t('macro_panel_binding'), width: '54px', align: 'left' },
  { title: t('macro_panel_action'), width: '70px', align: 'center' }
]);
const gridStyle = computed(() => ({
  '--grid-cols': columnsConfig.value.map(c => c.width).join(' '),
  '--row-gap': '12px'
}));


const displayData = computed(() => {
  const allRows = [...currentRows.value];

  allRows.sort((a, b) => {
    // 1. 优先按 Delay 排序
    const diff = a.delay - b.delay;
    if (diff !== 0) return sortOrder.value === 'asc' ? diff : -diff;

    // 2. 【核心修改】Delay 相同，占位行 (keycode 0) 必须排在最后 (Asc) 或最前 (Desc)
    // 假设是升序(asc)，我们希望占位行在底部 -> 权重最大
    const isAPlaceholder = a.event.keycode === 0;
    const isBPlaceholder = b.event.keycode === 0;

    if (isAPlaceholder && !isBPlaceholder) return sortOrder.value === 'asc' ? 1 : -1;
    if (!isAPlaceholder && isBPlaceholder) return sortOrder.value === 'asc' ? -1 : 1;

    // 3. 最后的兜底：按 UUID 排序，保证稳定性
    return sortOrder.value === 'asc' ? a.uuid - b.uuid : b.uuid - a.uuid;
  });

  return allRows;
});

// 【核心新增】判断列表是否已满
const isListFull = computed(() => validActionCount.value >= MAX_MACRO_LENGTH - 1);

const inputRefs = ref<Record<number, any>>({});
const setInputRef = (el: any, uuid: number) => { if (el) inputRefs.value[uuid] = el; };

// ... (helper functions) ...
function handleDelayUpdate(row: UIMacroRow, val: number | null) {
  if (val !== null) {
    // 如果是占位行，不允许小于最大有效值
    if (row.event.keycode === 0 && val < maxValidDelay.value) {
      row.delay = maxValidDelay.value;
    } else {
      row.delay = val;
    }

    nextTick(() => {
      const cmp = inputRefs.value[row.uuid];
      const nativeInput = cmp?.$el?.querySelector('input');
      const target = nativeInput || cmp;
      if (target?.focus) target.focus({ preventScroll: true });
    });
  }
}

function deleteRow(row: UIMacroRow) {
  const index = currentRows.value.findIndex(item => item.uuid === row.uuid);
  if (index !== -1) { delete inputRefs.value[row.uuid]; currentRows.value.splice(index, 1); }
}
function toggleSort() { sortOrder.value = sortOrder.value === 'asc' ? 'desc' : 'asc'; }
function handleKeycodeUpdate(row: UIMacroRow, newValue: number) {
  const oldValue = row.event.keycode;
  if (oldValue === 0 && newValue !== 0) {
    // 双重保险：虽然UI禁用了，但逻辑层也检查一下
    if (currentRows.value.length >= MAX_MACRO_LENGTH) {
      message.warning(t('macro_panel_limit_reached'));
      nextTick(() => { row.event.keycode = 0; });
      return;
    }
    row.event.keycode = newValue;
    currentRows.value.push(createPlaceholderRow(row.delay));
  } else if (newValue === 0 && oldValue !== 0) {
    deleteRow(row);
  } else {
    row.event.keycode = newValue;
  }
}

function handleAddAction() {
  if (!canAddAction.value) {
    message.warning(t('macro_panel_add_action_limit'));
    return;
  }

  if (addActionKeycode.value === 0) {
    message.warning(t('macro_panel_binding_required'));
    return;
  }

  const placeholderIndex = currentRows.value.findIndex(row => row.event.keycode === 0);
  if (placeholderIndex === -1) {
    message.warning(t('macro_panel_limit_reached'));
    return;
  }

  const keyId = addActionIsVirtual.value
    ? 0
    : Math.max(0, Number(addActionKeyId.value) || 0);
  const createAction = (delay: number, event: 1 | 3): UIMacroRow => ({
    uuid: Date.now() + Math.random(),
    delay,
    event: {
      keycode: addActionKeycode.value,
      event,
      is_virtual: addActionIsVirtual.value,
      key_id: keyId,
    },
  });

  currentRows.value.splice(
    placeholderIndex,
    0,
    createAction(addActionPressDelay.value, 3),
    createAction(addActionReleaseDelay.value, 1),
  );
}

function handleClear() {
  // 重置为单个占位行，且默认勾选 Virtual
  const newRow = createPlaceholderRow(0);
  // 确保重置的数组是全新的引用
  localMacroStore.value[currentMacroIndex.value] = [newRow];
  // 强制更新当前视图引用
  currentRows.value = localMacroStore.value[currentMacroIndex.value];
}

const isRecording = ref(false);
const recordedEventCount = ref(0);
const recordingStartTime = ref(0);
const recordingBaseDelay = ref(0);
const recordingTickRate = computed(() => (
  Number.isFinite(props.pollingRate) && props.pollingRate > 0
    ? props.pollingRate
    : 1000
));
const recordedKeycodes = new Set<number>();
const mouseButtonToKeycode: Record<number, number> = {
  0: ekc.Keycode.MouseCollection,
  1: (2 << 8) | ekc.Keycode.MouseCollection,
  2: (1 << 8) | ekc.Keycode.MouseCollection,
  3: (4 << 8) | ekc.Keycode.MouseCollection,
  4: (3 << 8) | ekc.Keycode.MouseCollection,
};

function appendRecordedAction(keycode: number, action: 1 | 3) {
  const validRows = currentRows.value.filter(row => row.event.keycode !== 0);
  if (validRows.length >= MAX_MACRO_LENGTH - 1) return false;

  const placeholderIndex = currentRows.value.findIndex(row => row.event.keycode === 0);
  if (placeholderIndex === -1) return false;

  currentRows.value.splice(placeholderIndex, 0, {
    uuid: Date.now() + Math.random(),
    delay: recordingBaseDelay.value + Math.round(
      (performance.now() - recordingStartTime.value) * recordingTickRate.value / 1000,
    ),
    event: {
      keycode,
      event: action,
      is_virtual: true,
      key_id: 0,
    },
  });
  console.log(props.pollingRate);
  recordedEventCount.value += 1;
  return true;
}

function stopRecording() {
  if (!isRecording.value) return;

  // 鼠标移出时，为仍按住的按键补一个释放事件，避免回放时出现卡键。
  for (const keycode of recordedKeycodes) {
    appendRecordedAction(keycode, 1);
  }
  recordedKeycodes.clear();
  isRecording.value = false;
  window.removeEventListener('keydown', handleRecordedKeyDown, true);
  window.removeEventListener('keyup', handleRecordedKeyUp, true);
  window.removeEventListener('mousedown', handleRecordedMouseDown, true);
  window.removeEventListener('mouseup', handleRecordedMouseUp, true);
  window.removeEventListener('contextmenu', preventRecordedMouseDefault, true);
  window.removeEventListener('auxclick', preventRecordedMouseDefault, true);
}

function stopRecordingAtLimit() {
  message.warning(t('macro_panel_recorder_limit'));
  stopRecording();
}

function recordKeyPress(keycode: number) {
  if (recordedKeycodes.has(keycode)) return;

  // 为这次按下预留一个位置给对应的释放事件。
  const validCount = currentRows.value.filter(row => row.event.keycode !== 0).length;
  if (validCount + recordedKeycodes.size + 2 > MAX_MACRO_LENGTH - 1 || !appendRecordedAction(keycode, 3)) {
    stopRecordingAtLimit();
    return;
  }
  recordedKeycodes.add(keycode);
}

function recordKeyRelease(keycode: number) {
  if (!recordedKeycodes.has(keycode)) return;

  if (!appendRecordedAction(keycode, 1)) {
    stopRecordingAtLimit();
    return;
  }
  recordedKeycodes.delete(keycode);
}

function handleRecordedKeyDown(event: KeyboardEvent) {
  if (!isRecording.value) return;

  const keycode = keyboardEventToHidCodeMap[event.code];
  if (keycode === undefined) return;

  event.preventDefault();
  event.stopPropagation();
  if (event.repeat || recordedKeycodes.has(keycode)) return;
  recordKeyPress(keycode);
}

function handleRecordedKeyUp(event: KeyboardEvent) {
  if (!isRecording.value) return;

  const keycode = keyboardEventToHidCodeMap[event.code];
  if (keycode === undefined || !recordedKeycodes.has(keycode)) return;

  event.preventDefault();
  event.stopPropagation();
  recordKeyRelease(keycode);
}

function handleRecordedMouseDown(event: MouseEvent) {
  if (!isRecording.value) return;

  const keycode = mouseButtonToKeycode[event.button];
  if (keycode === undefined) return;

  event.preventDefault();
  event.stopPropagation();
  recordKeyPress(keycode);
}

function handleRecordedMouseUp(event: MouseEvent) {
  if (!isRecording.value) return;

  const keycode = mouseButtonToKeycode[event.button];
  if (keycode === undefined || !recordedKeycodes.has(keycode)) return;

  event.preventDefault();
  event.stopPropagation();
  recordKeyRelease(keycode);
}

function preventRecordedMouseDefault(event: MouseEvent) {
  if (!isRecording.value) return;

  event.preventDefault();
  event.stopPropagation();
}

function startRecording() {
  if (isRecording.value || isListFull.value) return;

  recordedEventCount.value = 0;
  recordedKeycodes.clear();
  recordingBaseDelay.value = maxValidDelay.value;
  recordingStartTime.value = performance.now();
  isRecording.value = true;
  window.addEventListener('keydown', handleRecordedKeyDown, true);
  window.addEventListener('keyup', handleRecordedKeyUp, true);
  window.addEventListener('mousedown', handleRecordedMouseDown, true);
  window.addEventListener('mouseup', handleRecordedMouseUp, true);
  window.addEventListener('contextmenu', preventRecordedMouseDefault, true);
  window.addEventListener('auxclick', preventRecordedMouseDefault, true);
}

onBeforeUnmount(() => {
  stopRecording();
  window.removeEventListener('keydown', handleRecordedKeyDown, true);
  window.removeEventListener('keyup', handleRecordedKeyUp, true);
  window.removeEventListener('mousedown', handleRecordedMouseDown, true);
  window.removeEventListener('mouseup', handleRecordedMouseUp, true);
  window.removeEventListener('contextmenu', preventRecordedMouseDefault, true);
  window.removeEventListener('auxclick', preventRecordedMouseDefault, true);
});
</script>

<template>
  <div class="macro-panel">
      <n-card class="macro-card" content-style="flex: 1; display: flex; flex-direction: column; overflow: hidden; padding: 0;">
        <template #header>
          <div class="macro-toolbar">
            <div class="toolbar-selection">
              <n-select v-model:value="currentMacroIndex" :options="macroOptions" size="small" class="macro-selector" />
              <span class="macro-count">
                {{ validActionCount }} / {{ MAX_MACRO_LENGTH - 1 }}
              </span>
            </div>
            <div class="toolbar-actions">
              <n-button size="small" type="warning" secondary @click="handleClear">
                {{ t('clear')}}
              </n-button>
              <n-button size="small" secondary @click="toggleSort">
                <template #icon>
                  <span v-if="sortOrder === 'asc'" style="font-size: 12px;">▼</span>
                  <span v-else style="font-size: 12px;">▲</span>
                </template>
                {{ sortOrder === 'asc' ? t('macro_panel_sort_asc') : t('macro_panel_sort_desc') }}
              </n-button>
            </div>
          </div>
        </template>

        <div class="macro-workspace">
          <aside
            class="macro-recorder"
            :class="{ 'is-recording': isRecording, 'is-full': isListFull }"
            role="region"
            :aria-label="t('macro_panel_recorder_title')"
            @mouseenter="startRecording"
            @mouseleave="stopRecording"
          >
            <div class="recorder-status">
              <span class="recording-indicator" aria-hidden="true"></span>
              <span>{{ isRecording ? t('macro_panel_recorder_active') : t('macro_panel_recorder_ready') }}</span>
            </div>
            <div class="recorder-copy">
              <strong>{{ t('macro_panel_recorder_title') }}</strong>
              <p>{{ isListFull ? t('macro_panel_recorder_full') : t('macro_panel_recorder_hint') }}</p>
            </div>
            <div class="recorder-count">
              <span>{{ recordedEventCount }}</span>
              {{ t('macro_panel_recorder_events') }}
            </div>
          </aside>

          <n-card
            class="macro-add-card"
            size="small"
            :bordered="true"
            content-style="flex: 1; min-height: 0; padding: 0; display: flex; flex-direction: column; overflow: hidden;"
            role="region"
            :aria-label="t('macro_panel_add_action')"
          >
            <template #header>
              <div class="add-card-header">
                <strong>{{ t('macro_panel_add_action') }}</strong>
              </div>
            </template>
            <template #header-extra>
              <n-button
                size="small"
                type="primary"
                :disabled="!canAddAction || addActionKeycode === 0"
                @click="handleAddAction"
              >
                {{ t('macro_panel_add') }}
              </n-button>
            </template>

            <n-scrollbar class="macro-add-scrollbar" content-style="padding: 10px 14px; min-height: 100%; display: flex; flex-direction: column;">
              <div class="macro-add-form">
                <!-- 按键配置区块 -->
                <div class="form-section">
                  <div class="field-label-row">
                    <span class="field-label">{{ t('macro_panel_binding') }}</span>
                    <span v-if="addActionKeycode === 0" class="hint-text">
                      {{ t('macro_panel_binding_required') }}
                    </span>
                  </div>
                  <div class="key-config-content">
                    <div class="keycap-container">
                      <KeyEditCell v-model:value="addActionKeycode" :x="0" />
                    </div>
                    <div class="key-options">
                      <n-checkbox v-model:checked="addActionIsVirtual" size="small">
                        {{ t('macro_panel_is_virtual') }}
                      </n-checkbox>
                      <div class="key-id-row">
                        <span class="sub-label">{{ t('macro_panel_key_id') }}</span>
                        <n-input-number
                          v-model:value="addActionKeyId"
                          :min="0"
                          :disabled="addActionIsVirtual"
                          :aria-label="t('macro_panel_key_id')"
                          size="small"
                          class="key-id-input"
                        />
                      </div>
                    </div>
                  </div>
                </div>

                <div class="section-divider"></div>

                <!-- 延时配置区块 -->
                <div class="form-section">
                  <div class="form-field full-width">
                    <div class="field-label-row">
                      <span class="field-label">{{ t('macro_panel_delay_anchor') }}</span>
                    </div>
                    <n-select
                      v-model:value="addActionDelayAnchor"
                      :options="delayAnchorOptions"
                      :aria-label="t('macro_panel_delay_anchor')"
                      size="small"
                    />
                  </div>

                  <div class="timing-inputs-grid">
                    <div class="form-field">
                      <div class="field-label-row">
                        <span class="field-label">{{ t('macro_panel_delay') }}</span>
                        <span class="unit-text">ms</span>
                      </div>
                      <n-input-number
                        v-model:value="addActionDelay"
                        :min="0"
                        :step="50"
                        :aria-label="t('macro_panel_delay')"
                        size="small"
                      />
                    </div>

                    <div class="form-field">
                      <div class="field-label-row">
                        <span class="field-label">{{ t('macro_panel_duration') }}</span>
                        <span class="unit-text">ms</span>
                      </div>
                      <n-input-number
                        v-model:value="addActionDuration"
                        :min="0"
                        :step="50"
                        :aria-label="t('macro_panel_duration')"
                        size="small"
                      />
                    </div>
                  </div>
                </div>

                <!-- 紧凑时序预览条 -->
                <div class="timing-summary-badge">
                  <span class="badge-item press-badge">
                    <span class="badge-dot"></span>
                    <span>{{ t('key_press') }} {{ addActionPressDelay }}ms</span>
                  </span>
                  <span class="badge-arrow">→</span>
                  <span class="badge-item release-badge">
                    <span class="badge-dot"></span>
                    <span>{{ t('key_release') }} {{ addActionReleaseDelay }}ms</span>
                  </span>
                </div>
              </div>
            </n-scrollbar>
          </n-card>

          <section class="macro-editor" :style="gridStyle">
            <div class="list-container">
              <n-scrollbar x-scrollable>
                <n-list hoverable clickable bordered class="custom-list">
                  <template #header>
                    <div class="grid-row header-text">
                      <div v-for="(col, index) in columnsConfig" :key="index" :style="{ justifyContent: col.align === 'center' ? 'center' : 'flex-start' }" style="display: flex;">
                        {{ col.title }}
                      </div>
                    </div>
                  </template>

                  <TransitionGroup name="list" tag="div" class="list-transition-group">
                    <n-list-item v-for="row in displayData" :key="row.uuid" class="list-item-row"
                      :style="{ opacity: (row.event.keycode === 0 && isListFull) ? 0.8 : 1 }"
                    >

                      <div class="grid-row">

                        <div>
                          <n-input-number
                            :ref="(el) => setInputRef(el, row.uuid)"
                            :value="row.delay"
                            @update:value="(v) => handleDelayUpdate(row, v)"
                            size="small" :step="50"
                            :placeholder="row.event.keycode === 0 ? 'End' : ''"
                            :min="row.event.keycode === 0 ? maxValidDelay : 0"
                            :disabled="false"
                          />
                        </div>

                        <div class="center-cell">
                          <n-checkbox
                            v-model:checked="row.event.is_virtual"
                            :disabled="row.event.keycode === 0"
                          />
                        </div>

                        <div>
                          <n-input-number
                            v-model:value="row.event.key_id"
                            size="small" :min="0" placeholder=""
                            :disabled="row.event.is_virtual || row.event.keycode === 0"
                          />
                        </div>

                        <div>
                          <n-select
                            v-model:value="row.event.event"
                            size="small"
                            :options="[{ label: t('key_press'), value: 3 }, { label: t('key_release'), value: 1 }]"
                            :disabled="row.event.keycode === 0"
                          />
                        </div>

                        <div>
                          <div style="height: 40px; display: flex; align-items: center;">
                            <div style="height: 54px;"
                                 :style="(row.event.keycode === 0 && isListFull) ? { pointerEvents: 'none', opacity: 0.5, filter: 'grayscale(1)' } : {}"
                                 :title="(row.event.keycode === 0 && isListFull) ? t('macro_panel_recorder_full') : ''"
                            >
                                <KeyEditCell
                                  :value="row.event.keycode" :x="0"
                                  @update:value="(val) => handleKeycodeUpdate(row, val)"
                                />
                            </div>
                          </div>
                        </div>

                        <div class="center-cell">
                          <n-button v-if="row.event.keycode !== 0" type="error" size="tiny" quaternary @click="deleteRow(row)">
                            {{ t('delete') }}
                          </n-button>
                          <span v-else-if="isListFull" style="font-size: 10px; color: #999;">
                            END
                          </span>
                        </div>
                      </div>
                    </n-list-item>
                  </TransitionGroup>

                </n-list>
              </n-scrollbar>
            </div>
          </section>
        </div>
      </n-card>
  </div>
</template>

<style scoped>
.macro-panel { flex: 1; display: flex; height: 100%; min-width: 0; }
.macro-card { width: 100%; height: 100%; }
.macro-toolbar, .toolbar-selection, .toolbar-actions { display: flex; align-items: center; }
.macro-toolbar { justify-content: space-between; gap: 12px; }
.toolbar-selection, .toolbar-actions { gap: 8px; }
.macro-selector { width: 148px; }
.macro-count { font-size: 12px; color: var(--n-text-color-3); white-space: nowrap; }
.macro-workspace { flex: 1; min-height: 0; display: flex; gap: 16px; padding: 0px 16px 16px; overflow: hidden; }
.macro-recorder {
  box-sizing: border-box;
  width: clamp(190px, 19vw, 240px);
  min-width: 190px;
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  gap: 16px;
  padding: 16px;
  border: 1px dashed var(--n-border-color);
  border-radius: var(--n-border-radius);
  background: color-mix(in srgb, var(--n-color) 88%, var(--n-primary-color));
  color: var(--n-text-color);
  cursor: crosshair;
  transition: border-color 0.2s ease, background-color 0.2s ease, box-shadow 0.2s ease;
}
.macro-add-card {
  box-sizing: border-box;
  width: clamp(260px, 24vw, 320px);
  min-width: 260px;
  height: 100%;
  flex: 0 0 clamp(260px, 24vw, 320px);
}
.macro-recorder:hover, .macro-recorder.is-recording { border-color: var(--n-primary-color); }
.macro-recorder.is-recording { background: color-mix(in srgb, var(--n-primary-color) 14%, var(--n-color)); box-shadow: 0 0 0 3px color-mix(in srgb, var(--n-primary-color) 13%, transparent); }
.macro-recorder.is-full { cursor: not-allowed; opacity: 0.7; }
.recorder-status { display: flex; align-items: center; gap: 8px; color: var(--n-text-color-3); font-size: 12px; }
.recording-indicator { width: 9px; height: 9px; border-radius: 50%; background: var(--n-text-color-3); }
.is-recording .recording-indicator { background: var(--n-error-color); animation: recording-pulse 1s ease-in-out infinite; }
.recorder-copy { display: grid; gap: 6px; }
.recorder-copy strong { font-size: 16px; }
.recorder-copy p { margin: 0; color: var(--n-text-color-3); font-size: 13px; line-height: 1.6; }
.recorder-count { display: flex; align-items: baseline; gap: 4px; color: var(--n-text-color-3); font-size: 12px; }
.recorder-count span { color: var(--n-primary-color); font-size: 28px; font-variant-numeric: tabular-nums; }
.add-card-header { display: flex; align-items: center; gap: 8px; }
.macro-add-scrollbar {
  flex: 1;
  min-height: 0;
  height: 100%;
}
.macro-add-form {
  min-height: 0;
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.form-section {
  display: flex;
  flex-direction: column;
  gap: 5px;
}
.section-divider {
  height: 1px;
  background-color: var(--n-border-color);
  opacity: 0.5;
  margin: 1px 0;
}
.field-label-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  line-height: 1.2;
}
.field-label {
  font-size: 12px;
  font-weight: 500;
  color: var(--n-text-color-2);
  white-space: nowrap;
}
.unit-text {
  font-size: 11px;
  color: var(--n-text-color-3);
}
.hint-text {
  font-size: 11px;
  color: var(--n-warning-color);
}
.key-config-content {
  display: flex;
  align-items: center;
  gap: 12px;
}
.keycap-container {
  width: 54px;
  height: 54px;
  position: relative;
  flex-shrink: 0;
  display: flex;
  align-items: center;
  justify-content: center;
}
.keycap-container :deep(.key) {
  width: 54px;
  height: 54px;
}
.key-options {
  display: flex;
  flex-direction: column;
  justify-content: center;
  gap: 6px;
  flex: 1;
  min-width: 0;
}
.key-id-row {
  display: flex;
  align-items: center;
  gap: 8px;
}
.sub-label {
  font-size: 12px;
  color: var(--n-text-color-2);
  white-space: nowrap;
}
.key-id-input {
  flex: 1;
  min-width: 0;
}
.full-width {
  width: 100%;
}
.timing-inputs-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8px;
}
.form-field {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}
.form-field :deep(.n-input-number),
.form-field :deep(.n-select) {
  width: 100%;
  min-width: 0;
}
.timing-summary-badge {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 5px 8px;
  background-color: var(--n-action-color);
  border-radius: var(--n-border-radius);
  border: 1px solid var(--n-border-color);
  font-size: 11px;
  margin-top: 2px;
}
.badge-item {
  display: flex;
  align-items: center;
  gap: 4px;
  font-weight: 500;
  font-variant-numeric: tabular-nums;
}
.badge-dot {
  width: 5px;
  height: 5px;
  border-radius: 50%;
  flex-shrink: 0;
}
.press-badge {
  color: var(--n-primary-color);
}
.press-badge .badge-dot {
  background-color: var(--n-primary-color);
}
.release-badge {
  color: var(--n-warning-color);
}
.release-badge .badge-dot {
  background-color: var(--n-warning-color);
}
.badge-arrow {
  color: var(--n-text-color-3);
  font-size: 11px;
  padding: 0 2px;
}
.macro-editor { flex: 1; min-width: 0; min-height: 0; display: flex; overflow: hidden; border: 1px solid var(--n-border-color); border-radius: var(--n-border-radius); }
.list-container { flex: 1; min-width: 0; overflow: hidden; padding: 0; }
.custom-list { background: transparent; min-width: 440px; }
:deep(.custom-list .n-list__header) {
  position: sticky;
  top: 0;
  z-index: 10;
  padding: 6px 12px;
  background-color: var(--n-color);
  border-bottom: 1px solid var(--n-border-color);
}
.grid-row { display: grid; grid-template-columns: var(--grid-cols); gap: var(--row-gap); align-items: center; }
.header-text { font-weight: 500; color: rgb(118, 124, 130); font-size: 13px; }
:global(.dark) .header-text { color: rgba(255, 255, 255, 0.8); }
.list-item-row { background-color: var(--n-color); transition: background-color 0.3s; will-change: transform; transform: translate3d(0, 0, 0); backface-visibility: hidden; z-index: 1; }
:deep(.n-list-item) { padding: 0px 12px; }
.center-cell { display: flex; justify-content: center; align-items: center; height: 100%; }
.n-input-number, .n-select { width: 100%; }
.list-transition-group { position: relative; min-height: 50px; }
.list-item-row:hover { z-index: 2; }
.list-move { transition: transform 0.5s cubic-bezier(0.2, 0, 0.2, 1); z-index: 100 !important; position: relative; box-shadow: 0 4px 12px rgba(0,0,0,0.1); }
.list-enter-active, .list-leave-active { transition: all 0.5s cubic-bezier(0.2, 0, 0.2, 1); z-index: 0; }
.list-enter-from, .list-leave-to { opacity: 0; transform: translateX(30px); }
.list-leave-active { position: absolute; width: 100%; left: 0; right: 0; }

@keyframes recording-pulse { 50% { opacity: 0.35; transform: scale(0.75); } }

@media (max-width: 960px) {
  .macro-workspace { flex-direction: column; overflow-y: auto; }
  .macro-recorder { width: 100%; min-width: 0; min-height: 126px; }
  .macro-add-card { width: 100%; min-width: 0; height: auto; flex: 0 0 auto; }
  .macro-add-form { overflow: visible; }
  .macro-editor { min-height: 350px; }
}

@media (max-width: 560px) {
  .macro-workspace { padding: 12px; gap: 12px; }
  .macro-toolbar { align-items: flex-start; flex-direction: column; }
  .toolbar-actions { width: 100%; justify-content: flex-end; }
  .timing-inputs-grid { grid-template-columns: 1fr; }
}
</style>
