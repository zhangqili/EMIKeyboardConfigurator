<script setup lang="ts">
import { computed, onUnmounted, ref, watch } from 'vue';
import { NButton, NCard, NFlex, NForm, NFormItem, NInputNumber, NSlider, NSwitch, NTag, NTooltip } from 'naive-ui';
// 库自身的运行时引用必须写包名（打包时 external，宿主解析到同一份 dist）。
import { BEEP_CONFIG_DEFAULT, BEEP_DUTY_MAX, BEEP_FREQUENCY_MAX, normalizeBeepConfig } from 'emi-keyboard-controller';
import type { BeepConfig, OholeoKeyboardV2Controller } from 'emi-keyboard-controller';
import type { DevicePageProps } from '../../../../devicePage';

/**
 * 编辑固件 `BeepConfig`（按键触发的蜂鸣行为）。
 *
 * 界面：左边一张 n-card 包住实时波形（频率→疏密，占空比→高低电平比例），
 * 右边是参数；说明文字只放在 tooltip 里。
 *
 * 首次变化立即下发，连续变化每 20 ms 合并下发；设备回应不会覆盖更新的输入，重启恢复默认。
 */
const props = defineProps<DevicePageProps>();
let controller = props.controller as OholeoKeyboardV2Controller;

const config = ref<BeepConfig>(normalizeBeepConfig(controller.get_beep_config()));
const reading = ref(false);
const sending = ref(false);
const syncFailed = ref(false);
const canCommunicate = computed(() => !props.isDemo
  && Boolean(props.ctx.state?.isConnected.value)
  && Boolean(props.ctx.state?.isReady.value));
const AUTO_SEND_INTERVAL_MS = 10;
let operation = 0;
let sendErrorShown = false;
let revision = 0;
let updatingFromDevice = false;
let timer: ReturnType<typeof setTimeout> | undefined;
let pending = false;
let lastSentAt = Number.NEGATIVE_INFINITY;

function cancelScheduledSend(): void {
  clearTimeout(timer);
  timer = undefined;
  pending = false;
  lastSentAt = Number.NEGATIVE_INFINITY;
}

function updateFromDevice(value: BeepConfig): void {
  updatingFromDevice = true;
  try {
    config.value = normalizeBeepConfig(value);
  } finally {
    updatingFromDevice = false;
  }
}

function scheduleSend(): void {
  if (!canCommunicate.value || reading.value) return;
  pending = true;
  // Keep one in-flight request and one latest pending value. Continuous input
  // must not postpone the timer, otherwise dragging waits until the user stops.
  if (sending.value || timer !== undefined) return;
  const delay = Math.max(0, AUTO_SEND_INTERVAL_MS - (performance.now() - lastSentAt));
  if (delay === 0) {
    void sendLatestConfig();
  } else {
    timer = setTimeout(() => {
      timer = undefined;
      void sendLatestConfig();
    }, delay);
  }
}

watch(config, () => {
  controller.set_beep_config(config.value);
  if (updatingFromDevice) return;
  ++revision;
  scheduleSend();
}, { deep: true, flush: 'sync' });

async function readDeviceConfig(): Promise<void> {
  const token = operation;
  reading.value = true;
  try {
    const result = await controller.read_beep_config();
    if (token === operation) updateFromDevice(result);
  } catch (error) {
    if (token === operation) {
      syncFailed.value = true;
      props.ctx.message.error(text('readFailed'));
    }
  } finally {
    if (token === operation) reading.value = false;
  }
}

async function sendLatestConfig(): Promise<void> {
  if (!canCommunicate.value || reading.value || sending.value || !pending) return;
  const token = operation;
  const sentRevision = revision;
  const snapshot = normalizeBeepConfig(config.value);
  pending = false;
  lastSentAt = performance.now();
  sending.value = true;
  try {
    const result = await controller.apply_beep_config(snapshot);
    if (token === operation) {
      syncFailed.value = false;
      sendErrorShown = false;
      if (revision === sentRevision) updateFromDevice(result);
      // The controller stores the device response; keep newer local edits intact.
      else controller.set_beep_config(config.value);
    }
  } catch (error) {
    if (token === operation) {
      if (!sendErrorShown) props.ctx.message.error(text('applyFailed'));
      sendErrorShown = true;
      syncFailed.value = true;
    }
  } finally {
    if (token === operation) {
      sending.value = false;
      // At most one request is in flight; collapse queued changes to the latest value.
      if (pending) scheduleSend();
    }
  }
}

const defaultConfig: BeepConfig = normalizeBeepConfig(BEEP_CONFIG_DEFAULT);

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

type PageText = { en: string; [locale: string]: string | undefined };

const TEXT = {
  title: { en: 'Buzzer', zh: '蜂鸣器' },
  frequency: { en: 'Frequency', zh: '频率' },
  frequencyTip: { en: '0 = silent. Loudest near 2.7 kHz.', zh: '0 = 不发声；板载蜂鸣器约 2.7 kHz 最响。' },
  duty: { en: 'Duty', zh: '占空比' },
  dutyTip: { en: '50 % = square wave (loudest); 0 % and 100 % are silent.', zh: '50% = 方波，最响；0% 与 100% 都不发声。' },
  duration: { en: 'Duration', zh: '持续时间' },
  durationTip: { en: '0 = keeps sounding. Ignored while follow-key is on.', zh: '0 = 一直响；跟随按键时被忽略。' },
  followKey: { en: 'Follow key', zh: '跟随按键' },
  followKeyTip: { en: 'On: sounds while a key is held. Off: one shot per press.', zh: '开：按住发声、松开停；关：每次按下响一次。' },
  silent: { en: 'muted', zh: '静音' },
  restore: { en: 'Restore defaults', zh: '恢复默认' },
  live: { en: 'Live sync', zh: '实时同步' },
  syncing: { en: 'Syncing', zh: '同步中' },
  local: { en: 'Local editing', zh: '仅本地编辑' },
  syncFailed: { en: 'Sync failed', zh: '同步失败' },
  liveTip: { en: 'Changes sync automatically until restart. Does not change the buzzer enable switch.', zh: '参数修改后自动同步，仅本次运行生效，重启恢复默认；不改变蜂鸣器使能开关。' },
  readFailed: { en: 'Could not read buzzer configuration. Check the connection and firmware support.', zh: '读取蜂鸣器配置失败，请检查连接及固件是否支持。' },
  applyFailed: { en: 'Could not apply buzzer configuration. Check the connection and firmware support.', zh: '应用蜂鸣器配置失败，请检查连接及固件是否支持。' },
} satisfies Record<string, PageText>;

type TextKey = keyof typeof TEXT;

function text(key: TextKey, params?: Record<string, string | number>): string {
  const entry = TEXT[key] as PageText;
  let out = entry[props.ctx.locale.value] ?? entry.en;
  for (const [name, value] of Object.entries(params ?? {})) out = out.replace(`{${name}}`, String(value));
  return out;
}

watch([canCommunicate, () => props.controller], ([ready]) => {
  ++operation;
  cancelScheduledSend();
  reading.value = false;
  sending.value = false;
  syncFailed.value = false;
  sendErrorShown = false;
  const nextController = props.controller as OholeoKeyboardV2Controller;
  if (controller !== nextController) {
    controller = nextController;
    updateFromDevice(normalizeBeepConfig(controller.get_beep_config()));
  }
  if (ready) void readDeviceConfig();
}, { immediate: true });
onUnmounted(() => { ++operation; cancelScheduledSend(); });

// ---- 输入桥接：空值/非法值不覆盖原值，超范围按固件语义夹取 ----

function setFrequency(value: number | null): void {
  if (value === null || !Number.isFinite(value)) return;
  config.value.frequency = clamp(value, 0, BEEP_FREQUENCY_MAX);
}

function setDuty(value: number | null): void {
  if (value === null || !Number.isFinite(value)) return;
  config.value.duty_cycle = clamp(value, 0, BEEP_DUTY_MAX);
}

/** NSlider 的 update 事件可能是区间或 null，这里只接受单值。 */
function setDutyFromSlider(value: number | [number, number] | null): void {
  if (typeof value === 'number') setDuty(value);
}

function setDuration(value: number | null): void {
  if (value === null || !Number.isFinite(value)) return;
  config.value.duration = Math.round(clamp(value, 0, DURATION_MAX_UI));
}

function setFollowKey(value: string | number | boolean): void {
  config.value.follow_key = Boolean(value);
}

function restoreDefaults(): void {
  config.value = normalizeBeepConfig(BEEP_CONFIG_DEFAULT);
}

/** duration 在固件里是 uint32；界面软上限 1 分钟。 */
const DURATION_MAX_UI = 60000;
const FREQUENCY_PRESETS = [500, 1000, 2000, 2700];
const isDefault = computed(() => (
  config.value.frequency === defaultConfig.frequency
  && config.value.duty_cycle === defaultConfig.duty_cycle
  && config.value.duration === defaultConfig.duration
  && config.value.follow_key === defaultConfig.follow_key
));

// ---- 波形预览：频率决定疏密，占空比决定高低电平比例 ----

const WAVE = { w: 320, h: 96, mid: 48, amp: 26 };
const WAVE_TOP = WAVE.mid - WAVE.amp;
const WAVE_BOTTOM = WAVE.mid + WAVE.amp;

const wavePath = computed(() => {
  const frequency = config.value.frequency;
  const duty = clamp(config.value.duty_cycle, 0, 100);
  // 频率为 0（或 duty 到两端）都是直流，没有交变信号 → 不发声。
  if (!(frequency > 0)) return '';
  if (duty <= 0) return `M 0 ${WAVE_BOTTOM} L ${WAVE.w} ${WAVE_BOTTOM}`;
  if (duty >= 100) return `M 0 ${WAVE_TOP} L ${WAVE.w} ${WAVE_TOP}`;
  const cycles = clamp(Math.round(frequency / 125), 3, 48);
  const period = WAVE.w / cycles;
  const high = period * (duty / 100);
  let d = `M 0 ${WAVE_BOTTOM}`;
  for (let i = 0; i < cycles; i++) {
    const x = i * period;
    d += ` L ${x} ${WAVE_BOTTOM} L ${x} ${WAVE_TOP} L ${x + high} ${WAVE_TOP} L ${x + high} ${WAVE_BOTTOM} L ${x + period} ${WAVE_BOTTOM}`;
  }
  return d;
});

const NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];

/** 与固件 beep_midi_note_to_frequency() 同一套平均律（A4 = 69 = 440 Hz）。 */
const noteName = computed(() => {
  const frequency = config.value.frequency;
  if (!(frequency > 0)) return '';
  const midi = Math.round(69 + 12 * Math.log2(frequency / 440));
  return `${NOTE_NAMES[((midi % 12) + 12) % 12]}${Math.floor(midi / 12) - 1}`;
});
</script>

<template>
  <n-card class="beep-panel" size="small" :title="text('title')" content-style="padding: 12px 16px 16px;">
    <template #header-extra>
      <n-tooltip trigger="hover" :delay="200">
        <template #trigger>
          <n-button size="tiny" quaternary :disabled="isDefault || reading" @click="restoreDefaults">
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"
                 stroke-linecap="round" stroke-linejoin="round">
              <path d="M3 12a9 9 0 1 0 2.6-6.4" />
              <path d="M3 4v5h5" />
            </svg>
          </n-button>
        </template>
        {{ text('restore') }}
      </n-tooltip>
    </template>

    <div class="beep-grid">
      <!-- 左：波形预览 -->
      <n-card class="beep-figure" size="small" content-style="height: 100%; display: flex; flex-direction: column; gap: 8px;">
        <div class="beep-wave">
          <svg class="beep-svg" viewBox="0 0 320 96" role="img">
            <line x1="0" :y1="WAVE.mid" x2="320" :y2="WAVE.mid"
                  stroke="var(--n-border-color, #e5e7eb)" stroke-dasharray="3 4" />
            <path v-if="wavePath" :d="wavePath" fill="none" stroke="var(--n-primary-color, #18a058)"
                  stroke-width="2.5" stroke-linejoin="round" />
            <g v-else stroke="var(--n-text-color-3, #999)" stroke-width="2" fill="none" stroke-linecap="round">
              <path d="M138 40 L150 40 L162 30 L162 66 L150 56 L138 56 Z" />
              <line x1="170" y1="30" x2="188" y2="66" />
            </g>
          </svg>
        </div>
        <n-flex align="center" :size="6">
          <n-tag size="small" :bordered="false">{{ noteName || text('silent') }}</n-tag>
        </n-flex>
      </n-card>

      <!-- 右：参数 -->
      <n-form :disabled="reading" label-placement="left" label-width="92" size="small" class="beep-form">
        <n-form-item>
          <template #label>
            <n-tooltip trigger="hover" :delay="300">
              <template #trigger><span class="beep-label">{{ text('frequency') }}</span></template>
              {{ text('frequencyTip') }}
            </n-tooltip>
          </template>
          <n-flex align="center" :size="6" :wrap="true">
            <!--
              不要加 :precision —— naive-ui 的 InputNumber 只有在 precision === undefined 时
              才会在输入过程中回写（updateValueOnInput），否则要等失焦才生效，
              并且会把显示格式化成 "1000.0"。固件本来也是把频率四舍五入成整数的。
            -->
            <n-input-number class="beep-number" :value="config.frequency" :min="0" :max="BEEP_FREQUENCY_MAX"
                            :step="50" @update:value="setFrequency">
              <template #suffix>Hz</template>
            </n-input-number>
            <n-button v-for="preset in FREQUENCY_PRESETS" :key="preset" size="tiny" secondary
                      :disabled="reading" @click="setFrequency(preset)">
              {{ preset >= 1000 ? `${preset / 1000}k` : preset }}
            </n-button>
          </n-flex>
        </n-form-item>

        <n-form-item>
          <template #label>
            <n-tooltip trigger="hover" :delay="300">
              <template #trigger><span class="beep-label">{{ text('duty') }}</span></template>
              {{ text('dutyTip') }}
            </n-tooltip>
          </template>
          <n-flex align="center" :size="10" style="width: 100%;">
            <n-slider class="beep-slider" :value="config.duty_cycle" :min="0" :max="BEEP_DUTY_MAX" :step="1"
                      @update:value="setDutyFromSlider" />
            <n-input-number class="beep-number beep-number--narrow" :value="config.duty_cycle" :min="0"
                            :max="BEEP_DUTY_MAX" :step="5" @update:value="setDuty">
              <template #suffix>%</template>
            </n-input-number>
          </n-flex>
        </n-form-item>

        <n-form-item>
          <template #label>
            <n-tooltip trigger="hover" :delay="300">
              <template #trigger><span class="beep-label">{{ text('duration') }}</span></template>
              {{ text('durationTip') }}
            </n-tooltip>
          </template>
          <n-input-number class="beep-number" :value="config.duration" :min="0" :max="DURATION_MAX_UI" :step="5"
                          :disabled="config.follow_key || reading" @update:value="setDuration">
            <template #suffix>ms</template>
          </n-input-number>
        </n-form-item>

        <n-form-item>
          <template #label>
            <n-tooltip trigger="hover" :delay="300">
              <template #trigger><span class="beep-label">{{ text('followKey') }}</span></template>
              {{ text('followKeyTip') }}
            </n-tooltip>
          </template>
          <n-switch :value="config.follow_key" @update:value="setFollowKey" />
        </n-form-item>
        <n-form-item>
          <n-tooltip trigger="hover">
            <template #trigger>
              <n-tag size="small" :bordered="false" :type="syncFailed ? 'error' : 'default'">
                {{ text(!canCommunicate ? 'local' : syncFailed ? 'syncFailed' : reading || sending ? 'syncing' : 'live') }}
              </n-tag>
            </template>
            {{ text('liveTip') }}
          </n-tooltip>
        </n-form-item>
      </n-form>
    </div>
  </n-card>
</template>

<style scoped>
.beep-panel {
  height: 100%;
}
/* 让卡片内容撑满面板高度：图形区上下填充，避免下方留一大片空白 */
.beep-panel :deep(.n-card__content) {
  flex: 1;
  min-height: 0;
  display: flex;
  flex-direction: column;
}
.beep-grid {
  flex: 1;
  min-height: 0;
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(300px, 1fr));
  gap: 16px;
  align-items: stretch;
}
.beep-figure {
  min-height: 0;
}
.beep-figure :deep(.n-card__content) {
  flex: 1;
  min-height: 0;
}
.beep-wave {
  flex: 1;
  min-height: 72px;
  display: flex;
}
.beep-svg {
  width: 100%;
  height: 100%;
  display: block;
}
.beep-form {
  align-self: start;
}
.beep-label {
  border-bottom: 1px dashed var(--n-border-color, #cbd5e1);
  cursor: help;
}
.beep-number {
  width: 132px;
}
.beep-number--narrow {
  width: 108px;
}
.beep-slider {
  flex: 1;
  min-width: 90px;
}
.beep-form :deep(.n-form-item) {
  margin-bottom: 6px;
}
</style>
