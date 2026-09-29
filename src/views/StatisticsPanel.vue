<script setup lang="ts">
import { computed, h, inject, onBeforeUnmount, onMounted, ref, watch, type Ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { storeToRefs } from 'pinia'
import {
  NAlert,
  NButton,
  NCard,
  NDataTable,
  NEmpty,
  NFlex,
  NPopconfirm,
  NProgress,
  NStatistic,
  NLoadingBarProvider,
  NSwitch,
  NText,
  type DataTableColumns,
  type LoadingBarProviderInst,
} from 'naive-ui'
import * as ekc from 'emi-keyboard-controller'
import { keyCodeToString } from '@/apis/utils'
import { useMainStore } from '@/store/main'
import PlainKey from '@/components/PlainKey.vue'
import {
  buildStatisticsRows,
  formatCount,
  formatCountCompact,
  formatRuntime,
  projectRuntime,
  statisticsHeatColor,
  statisticsToCsv,
  summarizeStatistics,
  type StatisticsRow,
} from './statistics/statistics'

const { t, locale } = useI18n()
const { themeName, themePrimaryColor } = storeToRefs(useMainStore())
// 读取/重置进度用本面板自己的 Loading Bar 展示：
// 默认 provider 会把进度条 Teleport 到 body 并固定在整页顶部，这里改为内联 + 绝对定位。
const loadingBarRef = ref<LoadingBarProviderInst | null>(null)
const loadingBar: LoadingBarProviderInst = {
  start: () => loadingBarRef.value?.start(),
  finish: () => loadingBarRef.value?.finish(),
  error: () => loadingBarRef.value?.error(),
}

defineOptions({ inheritAttrs: false })

const statistics = defineModel<ekc.IStatistics>('statistics', { required: true })
const props = defineProps<{
  controller?: ekc.KeyboardController
}>()

interface KeyboardContext {
  keymap: Ref<number[][]>
  advancedKeys: Ref<ekc.IAdvancedKey[]>
}
const { keymap, advancedKeys } = inject<KeyboardContext>('keyboardContext')!

const AUTO_REFRESH_INTERVAL_MS = 10000
const RUNTIME_TICK_INTERVAL_MS = 1000

const loading = ref(false)
const connected = ref(false)
const errorMessage = ref('')
const lastUpdatedAt = ref<number | null>(null)
const autoRefresh = ref(true)
let autoRefreshTimer: number | null = null
let runtimeTickTimer: number | null = null
/** 最近一次设备读数的本地时刻与数值，用于本地推演累计使用时长。 */
const runtimeSampledAt = ref<number | null>(null)
const now = ref(Date.now())

const keyCounts = computed<number[]>(() => statistics.value?.key_counts ?? [])
const rows = computed(() => buildStatisticsRows(keyCounts.value))
const summary = computed(() => summarizeStatistics(keyCounts.value))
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

// PlainKey 的按键边长为 54px（与 KeymapPanel 中的普通按键条一致）
const NORMAL_KEY_SIZE = 54

/**
 * 普通按键：keymap 中位于高级键之后、不在键盘布局里的按键（固件的 KEY_NUM 部分）。
 * 参照 KeymapPanel 的展示方式，用 PlainKey 横向排列，标签显示触发次数与键位名称。
 */
const normalKeys = computed(() => {
  const layer = keymap.value?.[0]
  const advancedCount = advancedKeys.value?.length ?? 0
  if (!layer || layer.length <= advancedCount) return []
  const highest = Math.max(1, summary.value.maximum)
  const theme: 'light' | 'dark' = themeName.value === 'light' ? 'light' : 'dark'
  return layer.slice(advancedCount).map((_binding, offset) => {
    const index = advancedCount + offset
    const count = keyCounts.value[index] ?? 0
    const name = describeKey(index)
    const labels: string[] = []
    labels[0] = formatCount(count)
    labels[6] = name
    return {
      index,
      count,
      name,
      labels,
      tooltip: [
        `ID: ${index}`,
        name,
        `${t('statistics_panel_column_count')}: ${formatCount(count, numberLocale.value)}`,
      ],
      color: count > 0 ? statisticsHeatColor(count / highest, themePrimaryColor.value, theme) : undefined,
    }
  })
})

const columns = computed<DataTableColumns<TableRow>>(() => {
  // 在 computed 内读取主题，主题切换时列定义（含热力图配色）会一起失效重算。
  const primary = themePrimaryColor.value
  const theme: 'light' | 'dark' = themeName.value === 'light' ? 'light' : 'dark'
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
        borderRadius: 5,
        showIndicator: false,
        color: statisticsHeatColor(row.intensity, primary, theme),
      }),
    },
  ]
})

const mostPressedName = computed(() => summary.value.maximum_index >= 0
  ? describeKey(summary.value.maximum_index)
  : t('statistics_panel_none'))

function syncFromController(): void {
  const cached = props.controller?.get_statistics()
  if (!cached) return
  statistics.value = {
    runtime: cached.runtime ?? 0,
    key_counts: [...(cached.key_counts ?? [])],
  }
}

function describeError(error: unknown): string {
  if (error instanceof Error && error.message) return error.message
  return String(error)
}

async function refresh(): Promise<void> {
  const controller = props.controller
  if (!controller || loading.value) return
  if (!controller.get_connection_state()) {
    connected.value = false
    errorMessage.value = ''
    syncFromController()
    return
  }
  loading.value = true
  loadingBar.start()
  try {
    const result = await controller.read_statistics()
    statistics.value = {
      runtime: result.runtime ?? 0,
      key_counts: [...(result.key_counts ?? [])],
    }
    connected.value = true
    errorMessage.value = ''
    lastUpdatedAt.value = Date.now()
    loadingBar.finish()
  } catch (error) {
    errorMessage.value = describeError(error)
    console.error('Failed to read statistics', error)
    loadingBar.error()
  } finally {
    loading.value = false
  }
}

async function resetStatistics(): Promise<void> {
  const controller = props.controller
  if (!controller || loading.value || !controller.get_connection_state()) return
  loading.value = true
  loadingBar.start()
  try {
    await controller.reset_statistics()
    syncFromController()
    connected.value = true
    errorMessage.value = ''
    lastUpdatedAt.value = Date.now()
    loadingBar.finish()
  } catch (error) {
    errorMessage.value = describeError(error)
    console.error('Failed to reset statistics', error)
    loadingBar.error()
  } finally {
    loading.value = false
  }
}

function exportCsv(): void {
  const csv = statisticsToCsv(tableRows.value.map(row => ({ index: row.index, name: row.name, count: row.count })))
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = `keyboard-statistics-${new Date().toISOString().slice(0, 10)}.csv`
  link.click()
  URL.revokeObjectURL(url)
}

const lastUpdatedText = computed(() => lastUpdatedAt.value === null
  ? ''
  : t('statistics_panel_updated_at', { time: new Date(lastUpdatedAt.value).toLocaleTimeString() }))

function stopAutoRefresh(): void {
  if (autoRefreshTimer !== null) {
    window.clearInterval(autoRefreshTimer)
    autoRefreshTimer = null
  }
}

function startAutoRefresh(): void {
  stopAutoRefresh()
  if (!autoRefresh.value) return
  autoRefreshTimer = window.setInterval(() => { void refresh() }, AUTO_REFRESH_INTERVAL_MS)
}

watch(autoRefresh, () => { startAutoRefresh() })

// 设备读数到达（读取、同步、重置）后重新采样，本地推演从新基准继续
watch(statistics, () => {
  runtimeSampledAt.value = Date.now()
  now.value = Date.now()
})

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

/** 标签页重新可见时立即重新采样，避免后台期间本地推演与设备脱节。 */
const handleVisibilityChange = (): void => {
  now.value = Date.now()
  if (document.visibilityState === 'visible' && connected.value) void refresh()
}

const handleUpdateStatistics = (): void => { syncFromController() }
const handleUpdateData = (): void => {
  syncFromController()
  connected.value = props.controller?.get_connection_state() ?? false
  lastUpdatedAt.value = Date.now()
}
const handleDeviceDisconnected = (): void => { connected.value = false }

onMounted(() => {
  syncFromController()
  connected.value = props.controller?.get_connection_state() ?? false
  props.controller?.addEventListener('updateStatistics', handleUpdateStatistics)
  props.controller?.addEventListener('updateData', handleUpdateData)
  props.controller?.addEventListener('deviceDisconnected', handleDeviceDisconnected)
  document.addEventListener('visibilitychange', handleVisibilityChange)
  void refresh()
  startAutoRefresh()
  startRuntimeTick()
})

onBeforeUnmount(() => {
  stopAutoRefresh()
  stopRuntimeTick()
  document.removeEventListener('visibilitychange', handleVisibilityChange)
  props.controller?.removeEventListener('updateStatistics', handleUpdateStatistics)
  props.controller?.removeEventListener('updateData', handleUpdateData)
  props.controller?.removeEventListener('deviceDisconnected', handleDeviceDisconnected)
})
</script>

<template>
  <div class="statistics-panel-shell">
    <n-loading-bar-provider
      ref="loadingBarRef"
      :to="false"
      container-class="statistics-panel-loading-bar"
      container-style="position: absolute; z-index: 10;"
    >
      <n-card
        class="statistics-panel"
        content-style="height: 100%; padding: 16px; display: flex; flex-direction: column; overflow: hidden;"
      >
        <n-flex justify="space-between" align="center" :wrap="false" style="flex: 0 0 auto;">
          <n-flex align="center" :size="12" :wrap="false">
            <n-button size="small" type="primary" @click="refresh">
              {{ t('statistics_panel_refresh') }}
            </n-button>
            <n-flex align="center" :size="6" :wrap="false">
              <n-switch v-model:value="autoRefresh" size="small" />
              <n-text depth="3" style="font-size: 12px;">{{ t('statistics_panel_auto_refresh') }}</n-text>
            </n-flex>
          </n-flex>
          <n-flex align="center" :size="12" :wrap="false">
            <n-text v-if="lastUpdatedText" depth="3" style="font-size: 12px;">{{ lastUpdatedText }}</n-text>
            <n-button size="small" :disabled="rows.length === 0" @click="exportCsv">
              {{ t('statistics_panel_export') }}
            </n-button>
            <n-popconfirm @positive-click="resetStatistics">
              <template #trigger>
                <n-button size="small" type="error" secondary :disabled="!connected">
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

        <div v-if="!connected" class="statistics-empty">
          <n-empty :description="t('statistics_panel_disconnected')" />
        </div>

        <div v-else class="statistics-body">
          <!-- 普通按键：不在键盘布局中的按键，布局参照 KeymapPanel -->
          <div v-if="normalKeys.length > 0" class="statistics-normal-keys">
            <div class="statistics-normal-keys-scroll">
              <div class="statistics-normal-keys-row" :style="{ width: `${NORMAL_KEY_SIZE * normalKeys.length}px` }">
                <PlainKey
                  v-for="(key, offset) in normalKeys"
                  :key="key.index"
                  :width="1"
                  :height="1"
                  :x="offset"
                  :labels="key.labels"
                  :color="key.color"
                  :tooltip="key.tooltip"
                />
              </div>
            </div>
          </div>

          <div class="statistics-workspace">
            <!-- 左侧：汇总数据（高度不足时使用 naive-ui 滚动条） -->
            <div class="statistics-data">
              <n-scrollbar class="statistics-data-scroll">
                <n-card size="small" content-style="padding: 12px;">
                  <n-statistic :label="t('statistics_panel_runtime')" :value="formatRuntime(displayRuntime)" />
                </n-card>
                <n-card size="small" content-style="padding: 12px;">
                  <n-statistic :label="t('statistics_panel_total_presses')" :value="formatCount(summary.total, numberLocale)" />
                </n-card>
                <n-card size="small" content-style="padding: 12px;">
                  <n-statistic
                    :label="t('statistics_panel_keys_used')"
                    :value="`${formatCount(summary.used, numberLocale)} / ${formatCount(rows.length, numberLocale)}`"
                  />
                </n-card>
                <n-card size="small" content-style="padding: 12px;">
                  <n-statistic :label="t('statistics_panel_most_pressed')" :value="mostPressedName">
                    <template #suffix>
                      <n-text v-if="summary.maximum > 0" depth="3" style="font-size: 12px;">
                        {{ formatCountCompact(summary.maximum) }}
                      </n-text>
                    </template>
                  </n-statistic>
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
    </n-loading-bar-provider>
  </div>
</template>

<style scoped>
.statistics-panel-shell {
  position: relative;
  height: 100%;
  /* 裁掉进度条溢出圆角的部分，并把层叠范围限制在面板内 */
  overflow: hidden;
  border-radius: var(--n-border-radius, 3px);
}
.statistics-panel { height: 100%; }
.statistics-empty { flex: 1; display: flex; align-items: center; justify-content: center; }
.statistics-body {
  flex: 1;
  min-height: 0;
  display: flex;
  flex-direction: column;
  gap: 12px;
  margin-top: 12px;
}
.statistics-normal-keys {
  flex: 0 0 auto;
  display: flex;
  align-items: center;
  min-width: 0;
}
.statistics-normal-keys-scroll { flex: 1; min-width: 0; overflow-x: auto; }
.statistics-normal-keys-row { position: relative; height: 54px; }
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
