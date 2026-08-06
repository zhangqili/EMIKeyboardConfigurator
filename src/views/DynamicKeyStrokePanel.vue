<script setup lang="ts">
import { computed, onBeforeUnmount, ref, triggerRef } from 'vue'
import { DataTableColumns, MenuOption, NButton, NSpace, NTag, NTable, useMessage } from 'naive-ui'
import { useI18n } from "vue-i18n";
import { useMainStore } from '@/store/main';
import * as ekc from 'emi-keyboard-controller';
import PlainKey from "@/components/PlainKey.vue";
import KeyEditCell from '@/components/KeyEditCell.vue';

const { t } = useI18n();

const message = useMessage();

const store = useMainStore();

const dynamic_key_stroke = defineModel<ekc.IDynamicKeyStroke4x4>("dynamicKey",{ 
  default: {
    type: ekc.DynamicKeyType.DynamicKeyStroke,
    keyBinding:[0,0,0,0],
    key_control:[0,0,0,0],
    press_begin_distance: 0.25, 
    press_fully_distance: 0.75,
    release_begin_distance: 0.75,
    release_fully_distance: 0.25,
  }
});

const press_begin_distance = computed<number>({
  get: () => (Math.round(dynamic_key_stroke.value.press_begin_distance * 1000) / 10),
  set: (value: number) => {
    dynamic_key_stroke.value.press_begin_distance = isNaN(value) ? 0 : Math.round(value * 10) / 1000;
  },
});
const press_fully_distance = computed<number>({
  get: () => (Math.round(dynamic_key_stroke.value.press_fully_distance * 1000) / 10),
  set: (value: number) => {
    dynamic_key_stroke.value.press_fully_distance = isNaN(value) ? 0 : Math.round(value * 10) / 1000;
  },
});
const release_begin_distance = computed<number>({
  get: () => (Math.round(dynamic_key_stroke.value.release_begin_distance * 1000) / 10),
  set: (value: number) => {
    dynamic_key_stroke.value.release_begin_distance = isNaN(value) ? 0 : Math.round(value * 10) / 1000;
  },
});
const release_fully_distance = computed<number>({
  get: () => (Math.round(dynamic_key_stroke.value.release_fully_distance * 1000) / 10),
  set: (value: number) => {
    dynamic_key_stroke.value.release_fully_distance = isNaN(value) ? 0 : Math.round(value * 10) / 1000;
  },
});

function getAction(key : number, index : number)
{
  return (dynamic_key_stroke.value.key_control[key] >> (index*2)) & 0x03;
}

interface TimelineSegment {
  start: number;
  end: number;
  isTap: boolean;
  endWithTap: boolean;
}

interface TimelineDrag {
  binding: number;
  start: number;
  end: number;
  segmentIndex: number | null;
  originX: number;
  hasPointerMoved: boolean;
  endWithTap: boolean;
}

interface TimelineSliceDrag {
  binding: number;
  row: HTMLElement;
  pointerId: number;
  slicedStages: Set<number>;
}

const stageIndexes = [0, 1, 2, 3];
const timelineHandleWidth = 36;
const dragState = ref<TimelineDrag | null>(null);
const sliceDragState = ref<TimelineSliceDrag | null>(null);
const timelineCursor = ref<{ binding: number; stage: number } | null>(null);

function getTimelineSegments(binding: number): TimelineSegment[] {
  const actions = stageIndexes.map(stage => getAction(binding, stage));
  const segments: TimelineSegment[] = [];

  for (let stage = 0; stage < actions.length;) {
    if (actions[stage] === 3) {
      const start = stage;
      while (stage + 1 < actions.length && actions[stage + 1] === 3) stage += 1;
      const endWithTap = actions[stage + 1] === 1;
      const end = endWithTap ? stage + 1 : stage;
      segments.push({ start, end, isTap: false, endWithTap });
      stage = end + 1;
      continue;
    }
    if (actions[stage] === 1) segments.push({ start: stage, end: stage, isTap: true, endWithTap: false });
    stage += 1;
  }

  return segments;
}

const timelineSegments = computed(() => stageIndexes.map(binding => getTimelineSegments(binding)));

function setTimelineSegments(binding: number, segments: TimelineSegment[]) {
  let keyControl = 0;

  for (const segment of segments) {
    if (segment.isTap) {
      keyControl |= 1 << (segment.start * 2);
    } else if (segment.start === segment.end) {
      keyControl |= 3 << (segment.start * 2);
    } else {
      for (let stage = segment.start; stage < segment.end; stage++) {
        keyControl |= 3 << (stage * 2);
      }
      keyControl |= (segment.endWithTap ? 1 : 3) << (segment.end * 2);
    }
  }

  dynamic_key_stroke.value.key_control[binding] = keyControl;
  triggerRef(dynamic_key_stroke);
}

function setAction(binding: number, stage: number, action: number) {
  const actionMask = 0x03 << (stage * 2);
  dynamic_key_stroke.value.key_control[binding] &= ~actionMask;
  dynamic_key_stroke.value.key_control[binding] |= action << (stage * 2);
  triggerRef(dynamic_key_stroke);
}

function stageFromPointer(event: PointerEvent | MouseEvent, row: HTMLElement, clampToRange = true) {
  const stageCells = Array.from(row.querySelectorAll<HTMLElement>('.stroke-timeline-cell'));
  const stage = stageCells.findIndex(cell => {
    const rect = cell.getBoundingClientRect();
    return event.clientX >= rect.left && event.clientX < rect.right;
  });

  if (stage !== -1) return stage;
  if (!stageCells.length || !clampToRange) return null;
  return event.clientX < stageCells[0].getBoundingClientRect().left ? 0 : stageCells.length - 1;
}

function getStageCells(row: HTMLElement) {
  return Array.from(row.querySelectorAll<HTMLElement>('.stroke-timeline-cell'));
}

function isAtStageStart(event: PointerEvent | MouseEvent, row: HTMLElement, stage: number) {
  const rect = getStageCells(row)[stage]?.getBoundingClientRect();
  return !!rect && event.clientX >= rect.left && event.clientX - rect.left <= timelineHandleWidth;
}

function findResizeSegment(event: PointerEvent | MouseEvent, row: HTMLElement, segments: TimelineSegment[]) {
  const stageCells = getStageCells(row);
  return segments.findIndex(segment => {
    const cellRect = stageCells[segment.end]?.getBoundingClientRect();
    if (!cellRect) return false;
    const segmentEnd = segment.isTap || segment.endWithTap
      ? Math.min(cellRect.left + timelineHandleWidth, cellRect.right)
      : cellRect.right;
    return event.clientX >= segmentEnd - timelineHandleWidth && event.clientX <= segmentEnd;
  });
}

function isInStageFirstHalf(event: PointerEvent | MouseEvent, row: HTMLElement, stage: number) {
  const rect = getStageCells(row)[stage]?.getBoundingClientRect();
  return !!rect && event.clientX <= rect.left + rect.width / 2;
}

function isOccupied(segments: TimelineSegment[], stage: number) {
  return segments.some(segment => stage >= segment.start && stage <= segment.end);
}

function hasSegmentOverlap(segments: TimelineSegment[], start: number, end: number) {
  return segments.some(segment => start <= segment.end && end >= segment.start);
}

function startTimelineDrag(event: PointerEvent, binding: number) {
  if (event.button !== 0) return;
  if (!(event.target as Element).closest('.stroke-timeline-cell')) return;

  const row = event.currentTarget as HTMLElement;
  const start = stageFromPointer(event, row);
  if (start === null) return;
  const segments = timelineSegments.value[binding];
  const resizeIndex = findResizeSegment(event, row, segments);

  if (resizeIndex === -1 && (!isAtStageStart(event, row, start) || isOccupied(segments, start))) return;

  row.setPointerCapture(event.pointerId);
  timelineCursor.value = null;
  dragState.value = resizeIndex === -1
    ? { binding, start, end: start, segmentIndex: null, originX: event.clientX, hasPointerMoved: false, endWithTap: true }
    : { binding, start: segments[resizeIndex].start, end: segments[resizeIndex].end, segmentIndex: resizeIndex, originX: event.clientX, hasPointerMoved: false, endWithTap: segments[resizeIndex].isTap || segments[resizeIndex].endWithTap };
}

function sliceTimelineStage(event: PointerEvent | MouseEvent, binding: number, row: HTMLElement) {
  const stage = stageFromPointer(event, row, false);
  if (stage === null || sliceDragState.value?.slicedStages.has(stage)) return;
  sliceDragState.value?.slicedStages.add(stage);

  const action = getAction(binding, stage);
  if (action === 0) return;
  setAction(binding, stage, action === 3 && !isAtStageStart(event, row, stage) ? 1 : 0);
}

function startTimelineSliceDrag(event: PointerEvent, binding: number) {
  if (event.button !== 2) return;
  if (!(event.target as Element).closest('.stroke-timeline-cell')) return;

  const row = event.currentTarget as HTMLElement;
  event.preventDefault();
  row.setPointerCapture(event.pointerId);
  sliceDragState.value = { binding, row, pointerId: event.pointerId, slicedStages: new Set() };
  window.addEventListener('pointermove', handleGlobalSlicePointerMove);
  window.addEventListener('pointerup', handleGlobalSlicePointerEnd);
  window.addEventListener('pointercancel', handleGlobalSlicePointerEnd);
  sliceTimelineStage(event, binding, row);
}

function handleTimelinePointerDown(event: PointerEvent, binding: number) {
  if (event.button === 2) startTimelineSliceDrag(event, binding);
  else startTimelineDrag(event, binding);
}

function updateTimelineDrag(event: PointerEvent, binding: number) {
  if (dragState.value?.binding !== binding) return;

  const row = event.currentTarget as HTMLElement;
  const pointedStage = stageFromPointer(event, row);
  if (Math.abs(event.clientX - dragState.value.originX) >= 1) dragState.value.hasPointerMoved = true;
  if (pointedStage !== null) {
    const end = Math.max(dragState.value.start, pointedStage);
    dragState.value.end = end;
    if (dragState.value.hasPointerMoved) {
      dragState.value.endWithTap = isInStageFirstHalf(event, row, end);
    }
  }
}

function updateTimelineCursor(event: PointerEvent, binding: number) {
  if (dragState.value?.binding === binding) {
    updateTimelineDrag(event, binding);
    return;
  }
  if (!(event.target as Element).closest('.stroke-timeline-cell')) {
    timelineCursor.value = null;
    return;
  }

  const row = event.currentTarget as HTMLElement;
  const stage = stageFromPointer(event, row);
  if (stage === null) return;
  const segments = timelineSegments.value[binding];
  const resizeIndex = findResizeSegment(event, row, segments);

  timelineCursor.value = resizeIndex !== -1
    ? { binding, stage: segments[resizeIndex].end }
    : !isOccupied(segments, stage) && isAtStageStart(event, row, stage)
      ? { binding, stage }
      : null;
}

function handleTimelinePointerMove(event: PointerEvent, binding: number) {
  if (sliceDragState.value?.binding === binding) {
    sliceTimelineStage(event, binding, event.currentTarget as HTMLElement);
    return;
  }
  updateTimelineCursor(event, binding);
}

function removeGlobalSliceListeners() {
  window.removeEventListener('pointermove', handleGlobalSlicePointerMove);
  window.removeEventListener('pointerup', handleGlobalSlicePointerEnd);
  window.removeEventListener('pointercancel', handleGlobalSlicePointerEnd);
}

function finishTimelineSliceDrag(pointerId: number) {
  const sliceDrag = sliceDragState.value;
  if (!sliceDrag || sliceDrag.pointerId !== pointerId) return false;
  if (sliceDrag.row.hasPointerCapture(pointerId)) sliceDrag.row.releasePointerCapture(pointerId);
  sliceDragState.value = null;
  removeGlobalSliceListeners();
  clearTimelineCursor(sliceDrag.binding);
  return true;
}

function handleGlobalSlicePointerMove(event: PointerEvent) {
  const sliceDrag = sliceDragState.value;
  if (!sliceDrag || sliceDrag.pointerId !== event.pointerId) return;
  sliceTimelineStage(event, sliceDrag.binding, sliceDrag.row);
}

function handleGlobalSlicePointerEnd(event: PointerEvent) {
  finishTimelineSliceDrag(event.pointerId);
}

function clearTimelineCursor(binding: number) {
  if (timelineCursor.value?.binding === binding) timelineCursor.value = null;
}

const dragPreview = computed<TimelineSegment | null>(() => {
  const drag = dragState.value;
  if (!drag) return null;
  const sourceSegment = drag.segmentIndex === null
    ? null
    : timelineSegments.value[drag.binding][drag.segmentIndex];
  const end = Math.max(drag.start, drag.end);
  return {
    start: drag.start,
    end,
    isTap: (sourceSegment?.isTap === true && end === sourceSegment.end && !drag.hasPointerMoved)
      || (end === drag.start && drag.endWithTap),
    endWithTap: end > drag.start && drag.endWithTap,
  };
});

function endTimelineDrag(event: PointerEvent, binding: number) {
  const row = event.currentTarget as HTMLElement;
  if (row.hasPointerCapture(event.pointerId)) row.releasePointerCapture(event.pointerId);

  if (dragState.value?.binding === binding) {
    updateTimelineDrag(event, binding);
    const drag = dragState.value;
    const preview = dragPreview.value;
    const segments = timelineSegments.value[binding].filter((segment, index) =>
      index !== drag.segmentIndex
      && (!preview || !hasSegmentOverlap([segment], preview.start, preview.end))
    );

    if (preview) {
      setTimelineSegments(binding, [...segments, preview]);
    }
  }
  dragState.value = null;
  clearTimelineCursor(binding);
}

function endTimelineSliceDrag(event: PointerEvent, binding: number) {
  return sliceDragState.value?.binding === binding && finishTimelineSliceDrag(event.pointerId);
}

function handleTimelinePointerUp(event: PointerEvent, binding: number) {
  if (!endTimelineSliceDrag(event, binding)) endTimelineDrag(event, binding);
}

function suppressTimelineContextMenu(event: MouseEvent) {
  event.preventDefault();
}

function timelineSegmentStyle(segment: TimelineSegment) {
  const stageSpan = segment.end - segment.start;
  return {
    width: segment.isTap
      ? `${timelineHandleWidth}px`
      : segment.endWithTap
        ? `calc(${stageSpan * 100}% + ${timelineHandleWidth}px)`
        : `${(stageSpan + 1) * 100}%`,
  };
}

onBeforeUnmount(removeGlobalSliceListeners);

</script>
<template>
  <n-form class="stroke-layout" label-placement="top" label-width="auto" require-mark-placement="right-hanging">
    <n-form-item class="stroke-target" :label="t('key')">
      <div v-if="dynamic_key_stroke?.target_keys_location?.length > 0" class="keyboard no-select" style="height: 54px;">
        <PlainKey
          v-for="(item, index) in dynamic_key_stroke.target_keys_location"
          :key="index" :width="1" :height="1" :x="index"
          :labels="['Layer ' + (item?.layer ?? '?'), , , , , , (item?.id ?? '?')]"
        />
      </div>
      <div v-else class="stroke-empty-key">
        <span>* {{ t('common_please_select_key') }}</span>
      </div>
    </n-form-item>

    <n-form-item class="stroke-control" :label="t('dynamic_key_s_panel_key_control')">
      <n-table class="stroke-table" :single-line="false" size="small">
        <thead>
          <tr>
            <th class="stroke-binding-header">{{ t('dynamic_key_s_panel_key_bindings') }}</th>
            <th>
              <label class="stroke-stage-heading">
                <span>{{ t('dynamic_key_s_panel_press_begin') }}</span>
                <n-input-number class="stroke-stage-input" size="small" v-model:value="press_begin_distance" :min="0" :max="100"><template #suffix>%</template></n-input-number>
              </label>
            </th>
            <th>
              <label class="stroke-stage-heading">
                <span>{{ t('dynamic_key_s_panel_press_fully') }}</span>
                <n-input-number class="stroke-stage-input" size="small" v-model:value="press_fully_distance" :min="0" :max="100"><template #suffix>%</template></n-input-number>
              </label>
            </th>
            <th>
              <label class="stroke-stage-heading">
                <span>{{ t('dynamic_key_s_panel_release_begin') }}</span>
                <n-input-number class="stroke-stage-input" size="small" v-model:value="release_begin_distance" :min="0" :max="100"><template #suffix>%</template></n-input-number>
              </label>
            </th>
            <th>
              <label class="stroke-stage-heading">
                <span>{{ t('dynamic_key_s_panel_release_fully') }}</span>
                <n-input-number class="stroke-stage-input" size="small" v-model:value="release_fully_distance" :min="0" :max="100"><template #suffix>%</template></n-input-number>
              </label>
            </th>
          </tr>
        </thead>
        <tbody>
          <tr
            v-for="binding in stageIndexes"
            :key="binding"
            class="stroke-timeline-row"
            :class="{ 'is-dragging': dragState?.binding === binding }"
            @pointerdown="handleTimelinePointerDown($event, binding)"
            @pointermove="handleTimelinePointerMove($event, binding)"
            @pointerup="handleTimelinePointerUp($event, binding)"
            @pointercancel="handleTimelinePointerUp($event, binding)"
            @pointerleave="clearTimelineCursor(binding)"
            @contextmenu="suppressTimelineContextMenu($event)"
          >
            <td class="stroke-binding-cell">
              <div class="keyboard no-select stroke-binding-key">
                <KeyEditCell :x="0" :y="0" v-model:value="dynamic_key_stroke.bindings[binding]" />
              </div>
            </td>
            <td
              v-for="stage in stageIndexes"
              :key="stage"
              class="stroke-timeline-cell"
              :class="{ 'is-resize-ready': timelineCursor?.binding === binding && timelineCursor.stage === stage }"
            >
              <div class="stroke-timeline-slot">
                <span
                  v-if="!isOccupied(timelineSegments[binding], stage)"
                  class="timeline-drag-start"
                  aria-hidden="true"
                >+</span>
                <span
                  v-for="(segment, index) in timelineSegments[binding].filter(item => item.start === stage)"
                  :key="`${segment.start}-${segment.end}-${index}`"
                  class="timeline-segment"
                  :class="{ 'is-tap': segment.isTap }"
                  :style="timelineSegmentStyle(segment)"
                />
                <span
                  v-if="dragState?.binding === binding && dragPreview && dragPreview.start === stage"
                  class="timeline-segment is-preview"
                  :style="timelineSegmentStyle(dragPreview)"
                />
              </div>
            </td>
          </tr>
        </tbody>
      </n-table>
    </n-form-item>
  </n-form>
</template>

<style scoped>
.stroke-layout { height: 100%; display: flex; align-items: flex-start; gap: 24px; }
.stroke-layout :deep(.n-form-item) { margin-bottom: 0; }
.stroke-target { flex: 0 0 auto; }
.stroke-control { flex: 1 1 0; min-width: 0; }
.stroke-empty-key { display: flex; align-items: center; height: 54px; color: var(--n-text-color-3); font-size: 13px; }
.stroke-table { width: 100%; table-layout: fixed; }
.stroke-binding-header { width: 80px; }
.stroke-stage-heading { display: flex; align-items: center; gap: 8px; white-space: nowrap; }
.stroke-stage-heading > span { flex: 0 0 auto; }
.stroke-stage-input { flex: 1 1 auto; min-width: 112px; width: 0; }
.stroke-binding-cell { padding: 6px 8px; background: var(--n-td-color-hover); }
.stroke-binding-key { position: relative; width: 54px; height: 54px; margin: 0 auto; }
.stroke-timeline-row.is-dragging { cursor: grabbing; }
.stroke-timeline-cell { position: relative; padding: 6px 0; vertical-align: middle; touch-action: none; user-select: none; }
.stroke-timeline-cell.is-resize-ready { cursor: ew-resize; }
.stroke-timeline-slot { position: relative; height: 42px; }
.timeline-drag-start { position: absolute; top: 50%; left: 0; z-index: 1; display: grid; width: 36px; height: 30px; place-items: center; transform: translateY(-50%); border-radius: var(--n-border-radius); background: var(--n-action-color); box-shadow: inset 0 0 0 1px var(--n-border-color); color: var(--n-text-color-2); font-size: 18px; line-height: 1; pointer-events: none; }
.timeline-segment { position: absolute; top: 50%; left: 0; z-index: 2; height: 30px; min-width: 36px; box-sizing: border-box; transform: translateY(-50%); pointer-events: none; }
.timeline-segment::before { position: absolute; top: 0; right: 17px; bottom: 0; left: 0; content: ''; border: 1px solid var(--n-color-target); border-right: 0; border-radius: var(--n-border-radius) 0 0 var(--n-border-radius); background: var(--n-color-target); box-shadow: var(--n-box-shadow); }
.timeline-segment::after { position: absolute; top: 0; right: 0; width: 18px; height: 30px; content: ''; background: var(--n-color-target); clip-path: polygon(0 0, 100% 50%, 0 100%); }
.timeline-segment.is-preview { opacity: 0.55; outline: 2px dashed var(--n-color-target); outline-offset: 2px; }
</style>
