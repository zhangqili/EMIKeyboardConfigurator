<script setup lang="ts">
import { computed, h, inject, onBeforeUnmount, onMounted, ref, watch, type Ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { storeToRefs } from 'pinia'
import {
  NAlert,
  NButton,
  NCard,
  NDataTable,
  NFlex,
  NPopconfirm,
  NProgress,
  NRadioButton,
  NRadioGroup,
  NStatistic,
  NText,
  type DataTableColumns,
} from 'naive-ui'
import * as ekc from 'emi-keyboard-controller'
import { keyCodeToString } from '@/apis/utils'
import { useMainStore } from '@/store/main'
import { createStatisticsRefresh } from './statistics/refresh'
import {
  buildStatisticsRows,
  formatCount,
  formatRuntime,
  projectRuntime,
  statisticsToCsv,
  summarizeStatistics,
  type StatisticsRow,
} from './statistics/statistics'

const { t, locale } = useI18n()
const { themePrimaryColor } = storeToRefs(useMainStore())

defineOptions({ inheritAttrs: false })

const statistics = defineModel<ekc.IStatistics>('statistics', { required: true })
const props = defineProps<{
  controller?: ekc.KeyboardController
}>()

interface KeyboardContext {
  keymap: Ref<number[][]>
  statisticsCountScope: Ref<'total' | 'boot'>
  statisticsCounts: Ref<number[]>
}
const {
  keymap,
  statisticsCountScope: countScope,
  statisticsCounts: keyCounts,
} = inject<KeyboardContext>('keyboardContext')!

const RUNTIME_TICK_INTERVAL_MS = 1000

const loading = ref(false)
const connected = ref(false)
const errorMessage = ref('')
const lastUpdatedAt = ref<number | null>(null)
const refreshMode = ref<'manual' | 'realtime'>('manual')
const resetting = ref(false)
const pageVisible = ref(document.visibilityState !== 'hidden')
let panelMounted = false
const refreshLoop = createStatisticsRefresh(refresh, () =>
  panelMounted && refreshMode.value === 'realtime' && connected.value
  && pageVisible.value && !resetting.value)

let runtimeTickTimer: number | null = null
/** 最近一次设备读数的本地时刻与数值，用于本地推演累计使用时长。 */
const runtimeSampledAt = ref<number | null>(null)
const uptimeSampledAt = ref<number | null>(null)
const now = ref(Date.now())

const totalSummary = computed(() => summarizeStatistics(statistics.value?.key_counts ?? []))
const bootSummary = computed(() => summarizeStatistics(statistics.value?.key_counts_since_boot ?? []))
const rows = computed(() => buildStatisticsRows(keyCounts.value))
const numberLocale = computed(() => locale.value === 'zh' ? 'zh-CN' : 'en-US')

/**
 * 累计使用时长按本地时间自然增长：以设备最后一次读数为基准，
 * 加上自采样以来本地流逝的毫秒数；每次读取到达后都会重新采样。
 */
const displayRuntime = computed(() => {
  const sampled = runtimeSampledAt.value
  if (sampled === null || !connected.value) return statistics.value?.runtime ?? 0
  return projectRuntime(statistics.value?.runtime ?? 0, now.value - sampled)
})

const displaySessionRuntime = computed(() => {
  const uptime = statistics.value?.uptime
  if (uptime === undefined) return null
  if (uptimeSampledAt.value === null || !connected.value) return uptime
  return projectRuntime(uptime, now.value - uptimeSampledAt.value)
})

/** 物理按键名称取自基础层（layer 0），统计计数与物理按键一一对应。 */
function describeKey(index: number): string {
  const binding = keymap.value?.[0]?.[index]
  if (binding === undefined) return `${t('statistics_panel_key_label')} ${index}`
  const { mainString, subString } = keyCodeToString(binding)
  const name = [mainString, subString].filter(part => part && part.trim() !== '').join(' ')
  return name || `${t('statistics_panel_key_label')} ${index}`
}

const tableRows = computed(() => rows.value.map(row => ({ ...row, name: describeKey(row.index) })))
type TableRow = StatisticsRow & { name: string }

const columns = computed<DataTableColumns<TableRow>>(() => {
  // 主题色变化时同步更新进度条颜色。
  const primary = themePrimaryColor.value
  return [
    {
      title: t('statistics_panel_column_index'),
      key: 'index',
      width: 84,
      sorter: (a, b) => a.index - b.index,
    },
    {
      title: t('statistics_panel_column_key'),
      key: 'name',
      ellipsis: { tooltip: true },
      sorter: (a, b) => a.name.localeCompare(b.name),
    },
    {
      title: t('statistics_panel_column_count'),
      key: 'count',
      width: 120,
      align: 'right',
      defaultSortOrder: 'descend',
      sorter: (a, b) => a.count - b.count,
      render: row => formatCount(row.count, numberLocale.value),
    },
    {
      title: t('statistics_panel_column_share'),
      key: 'share',
      width: 190,
      sorter: (a, b) => a.count - b.count,
      render: row => h(NProgress, {
        type: 'line',
        percentage: Math.round(row.share * 1000) / 10,
        height: 10,
        borderRadius: 0,
        showIndicator: false,
        color: primary,
      }),
    },
  ]
})

function syncFromController(): void {
  const cached = props.controller?.get_statistics()
  if (!cached) return
  statistics.value = {
    runtime: cached.runtime ?? 0,
    uptime: cached.uptime,
    key_counts: [...(cached.key_counts ?? [])],
    key_counts_since_boot: [...cached.key_counts_since_boot],
  }
}

function describeError(error: unknown): string {
  if (error instanceof Error && error.message) return error.message
  return String(error)
}

async function refresh(): Promise<void> {
  const controller = props.controller
  if (!panelMounted || !controller || resetting.value || loading.value) return
  if (!controller.get_connection_state()) {
    connected.value = false
    errorMessage.value = ''
    syncFromController()
    return
  }
  loading.value = true
  try {
    const result = refreshMode.value === 'realtime'
      ? await controller.read_statistics_for_scope(countScope.value)
      : await controller.read_statistics()
    if (!panelMounted || !controller.get_connection_state()) return
    statistics.value = {
      runtime: result.runtime ?? 0,
      uptime: result.uptime,
      key_counts: [...(result.key_counts ?? [])],
      key_counts_since_boot: [...result.key_counts_since_boot],
    }
    connected.value = true
    errorMessage.value = ''
    lastUpdatedAt.value = Date.now()
  } catch (error) {
    if (!panelMounted || !controller.get_connection_state()) return
    errorMessage.value = describeError(error)
    refreshMode.value = 'manual'
    console.error('Failed to read statistics', error)
  } finally {
    loading.value = false
  }
}

async function resetStatistics(): Promise<void> {
  const controller = props.controller
  if (!controller || resetting.value || !controller.get_connection_state()) return
  resetting.value = true
  refreshLoop.stop()
  try {
    // 等当前读取结束后再重置，避免读取结果覆盖重置后的统计。
    await refreshLoop.waitForIdle()
    if (!panelMounted || !controller.get_connection_state()) return
    loading.value = true
    await controller.reset_statistics()
    if (!panelMounted || !controller.get_connection_state()) return
    syncFromController()
    connected.value = true
    errorMessage.value = ''
    lastUpdatedAt.value = Date.now()
  } catch (error) {
    if (!panelMounted || !controller.get_connection_state()) return
    errorMessage.value = describeError(error)
    refreshMode.value = 'manual'
    console.error('Failed to reset statistics', error)
  } finally {
    loading.value = false
    resetting.value = false
    refreshLoop.reschedule()
  }
}

function exportCsv(): void {
  const csv = statisticsToCsv(tableRows.value.map(row => ({ index: row.index, name: row.name, count: row.count })))
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = `keyboard-statistics-${countScope.value}-${new Date().toISOString().slice(0, 10)}.csv`
  link.click()
  URL.revokeObjectURL(url)
}

const lastUpdatedText = computed(() => lastUpdatedAt.value === null
  ? ''
  : t('statistics_panel_updated_at', { time: new Date(lastUpdatedAt.value).toLocaleTimeString() }))

watch([refreshMode, connected, pageVisible], () => {
  refreshLoop.reschedule()
})

watch(countScope, async () => {
  // 先等旧类型的读取结束，再同步，避免切换期间的刷新被在途请求合并掉。
  await refreshLoop.waitForIdle()
  if (panelMounted && connected.value && pageVisible.value) await refreshLoop.refresh()
})

// 设备读数到达（读取、同步、重置）后重新采样，本地推演从新基准继续
watch(statistics, () => {
  runtimeSampledAt.value = Date.now()
  now.value = Date.now()
})
watch(() => statistics.value?.uptime, () => {
  uptimeSampledAt.value = Date.now()
}, { immediate: true })

function startRuntimeTick(): void {
  stopRuntimeTick()
  runtimeTickTimer = window.setInterval(() => { now.value = Date.now() }, RUNTIME_TICK_INTERVAL_MS)
}

function stopRuntimeTick(): void {
  if (runtimeTickTimer !== null) {
    window.clearInterval(runtimeTickTimer)
    runtimeTickTimer = null
  }
}

/** 页面隐藏时暂停实时读取；恢复可见后只在实时模式下继续。 */
const handleVisibilityChange = (): void => {
  now.value = Date.now()
  pageVisible.value = document.visibilityState !== 'hidden'
}

const handleUpdateStatistics = (): void => { syncFromController() }
const handleUpdateData = (): void => {
  syncFromController()
  connected.value = props.controller?.get_connection_state() ?? false
  lastUpdatedAt.value = Date.now()
}
const handleDeviceDisconnected = (): void => {
  connected.value = false
  refreshMode.value = 'manual'
  refreshLoop.stop()
}

onMounted(() => {
  panelMounted = true
  syncFromController()
  connected.value = props.controller?.get_connection_state() ?? false
  props.controller?.addEventListener('updateStatistics', handleUpdateStatistics)
  props.controller?.addEventListener('updateData', handleUpdateData)
  props.controller?.addEventListener('deviceDisconnected', handleDeviceDisconnected)
  document.addEventListener('visibilitychange', handleVisibilityChange)
  startRuntimeTick()
  void refreshLoop.refresh()
})

onBeforeUnmount(() => {
  panelMounted = false
  refreshLoop.stop()
  stopRuntimeTick()
  document.removeEventListener('visibilitychange', handleVisibilityChange)
  props.controller?.removeEventListener('updateStatistics', handleUpdateStatistics)
  props.controller?.removeEventListener('updateData', handleUpdateData)
  props.controller?.removeEventListener('deviceDisconnected', handleDeviceDisconnected)
})
</script>

<template>
  <div class="statistics-panel-shell">
      <n-card
        class="statistics-panel"
        content-style="height: 100%; padding: 16px; display: flex; flex-direction: column; overflow: hidden;"
      >
        <n-flex justify="space-between" align="center" style="flex: 0 0 auto;">
          <n-flex align="center" :size="12">
            <n-radio-group v-model:value="countScope" size="small" :aria-label="t('statistics_panel_count_scope')">
              <n-radio-button value="total">
                {{ t('statistics_panel_scope_total') }}
              </n-radio-button>
              <n-radio-button value="boot">
                {{ t('statistics_panel_scope_boot') }}
              </n-radio-button>
            </n-radio-group>
            <n-radio-group v-model:value="refreshMode" size="small" :aria-label="t('statistics_panel_refresh_mode')">
              <n-radio-button value="manual">{{ t('statistics_panel_manual_sync') }}</n-radio-button>
              <n-radio-button value="realtime">{{ t('statistics_panel_realtime_refresh') }}</n-radio-button>
            </n-radio-group>
            <n-button
              v-if="refreshMode === 'manual'"
              size="small"
              type="primary"
              :loading="loading"
              :disabled="!connected || resetting"
              @click="refreshLoop.refresh()"
            >
              {{ t('statistics_panel_sync_now') }}
            </n-button>
          </n-flex>
          <n-flex align="center" :size="12" :wrap="false">
            <n-text v-if="lastUpdatedText" depth="3" style="font-size: 12px;">{{ lastUpdatedText }}</n-text>
            <n-button size="small" :disabled="rows.length === 0" @click="exportCsv">
              {{ t('statistics_panel_export') }}
            </n-button>
            <n-popconfirm
              :positive-text="t('confirm')"
              :negative-text="t('cancel')"
              @positive-click="resetStatistics"
            >
              <template #trigger>
                <n-button size="small" type="error" secondary :disabled="!connected || resetting">
                  {{ t('statistics_panel_reset') }}
                </n-button>

              </template>
              {{ t('statistics_panel_reset_confirm') }}
            </n-popconfirm>
          </n-flex>
        </n-flex>

        <n-alert v-if="errorMessage" type="warning" style="margin-top: 12px; flex: 0 0 auto;">
          {{ t('statistics_panel_failed') }}
          <n-text depth="3" style="font-size: 12px;">{{ errorMessage }}</n-text>
        </n-alert>

        <div class="statistics-body">

          <div class="statistics-workspace">
            <!-- 左侧：汇总数据（高度不足时使用 naive-ui 滚动条） -->
            <div class="statistics-data">
              <n-scrollbar class="statistics-data-scroll">
                <n-card size="small" content-style="padding: 12px;">
                  <n-statistic :label="t('statistics_panel_runtime')" :value="formatRuntime(displayRuntime)" />
                </n-card>
                <n-card size="small" content-style="padding: 12px;">
                  <n-statistic
                    :label="t('statistics_panel_session_runtime')"
                    :value="displaySessionRuntime === null ? '—' : formatRuntime(displaySessionRuntime)"
                  />
                </n-card>
                <n-card size="small" content-style="padding: 12px;">
                  <n-statistic :label="t('statistics_panel_total_presses')" :value="formatCount(totalSummary.total, numberLocale)" />
                </n-card>
                <n-card size="small" content-style="padding: 12px;">
                  <n-statistic
                    :label="t('statistics_panel_boot_presses')"
                    :value="formatCount(bootSummary.total, numberLocale)"
                  />
                </n-card>
              </n-scrollbar>
            </div>

            <!-- 右侧：按键列表 -->
            <div class="statistics-list">
              <n-data-table
                class="statistics-table"
                size="small"
                :columns="columns"
                :data="tableRows"
                :row-key="(row: TableRow) => row.index"
                :bordered="false"
                :single-line="false"
                flex-height
              />
            </div>
          </div>
        </div>
      </n-card>
  </div>
</template>

<style scoped>
.statistics-panel-shell {
  position: relative;
  height: 100%;
  /* 保持面板内容在卡片圆角内。 */
  overflow: hidden;
  border-radius: var(--n-border-radius, 3px);
}
.statistics-panel { height: 100%; }
.statistics-body {
  flex: 1;
  min-height: 0;
  display: flex;
  flex-direction: column;
  gap: 12px;
  margin-top: 12px;
}
.statistics-workspace {
  flex: 1;
  min-height: 0;
  display: flex;
  align-items: stretch;
  gap: 12px;
}
.statistics-data {
  flex: 0 0 220px;
  min-width: 0;
  min-height: 0;
  display: flex;
  flex-direction: column;
}
.statistics-data-scroll { flex: 1; min-height: 0; }
.statistics-data-scroll :deep(.n-scrollbar-content) {
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding-right: 6px;
}
.statistics-data :deep(.n-statistic-value) { overflow-wrap: anywhere; }
.statistics-list {
  flex: 1;
  min-width: 0;
  min-height: 0;
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.statistics-table { flex: 1; min-height: 0; }

@media (max-width: 760px) {
  .statistics-workspace { flex-direction: column; }
  /* 窄屏时数据列转为上方一行，超出高度仍由 naive-ui 滚动条接管 */
  .statistics-data { flex: 0 0 auto; max-height: 40vh; }
  .statistics-list { min-height: 320px; }
}
</style>
