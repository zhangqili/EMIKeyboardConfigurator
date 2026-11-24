<script setup lang="ts">
import { computed } from 'vue';
import { NIcon } from 'naive-ui';
import { useI18n } from 'vue-i18n';
import { KeyMode, type IAdvancedKeyConfiguration } from 'emi-keyboard-controller';
import { getPerformanceKeyMetrics, formatPerformancePercent } from './performanceKeyDisplay';

const props = withDefaults(defineProps<{
  config?: IAdvancedKeyConfiguration;
  keyId?: number;
  tooltip?: boolean;
}>(), {
  tooltip: false,
});

const { t } = useI18n();

const metrics = computed(() => getPerformanceKeyMetrics(props.config, t));
const isDigital = computed(() => metrics.value.mode === KeyMode.KeyDigitalMode);
const isNormal = computed(() => metrics.value.mode === KeyMode.KeyAnalogNormalMode);
const isRapid = computed(() => metrics.value.mode === KeyMode.KeyAnalogRapidMode);
const isSpeed = computed(() => metrics.value.mode === KeyMode.KeyAnalogSpeedMode);
</script>

<template>
  <!-- 提示弹窗 / Popover 视图 -->
  <div v-if="tooltip" class="perf-tooltip">
    <div class="perf-tooltip-header">
      <div class="tooltip-title">
        <n-icon v-if="metrics.modeIcon" :size="16" class="tooltip-icon">
          <component :is="metrics.modeIcon" />
        </n-icon>
        <span class="tooltip-name">{{ metrics.modeLabel }}</span>
        <span class="tooltip-badge">
          {{ metrics.shortLabel }}
        </span>
      </div>
      <div v-if="keyId !== undefined" class="tooltip-id">ID: {{ keyId }}</div>
    </div>

    <div class="perf-tooltip-divider"></div>

    <!-- 数字模式说明 -->
    <div v-if="isDigital" class="tooltip-digital-desc">
      {{ t('performance_panel_digital_desc', '基础数字输入模式，无模拟行程触发') }}
    </div>

    <!-- 模拟触发模式参数列表 -->
    <div v-else class="tooltip-metrics-grid">
      <!-- 传统模式 -->
      <template v-if="isNormal">
        <div class="tooltip-row">
          <span class="row-label"><span class="arrow">↓</span> {{ t('performance_panel_activation_value') }}:</span>
          <span class="row-value">{{ formatPerformancePercent(config?.activation_value) }}</span>
        </div>
        <div class="tooltip-row">
          <span class="row-label"><span class="arrow">↑</span> {{ t('performance_panel_deactivation_value') }}:</span>
          <span class="row-value">{{ formatPerformancePercent(config?.deactivation_value) }}</span>
        </div>
      </template>

      <!-- 快速触发 (RT) 模式 -->
      <template v-else-if="isRapid">
        <div class="tooltip-row">
          <span class="row-label"><span class="arrow">↓</span> {{ t('performance_panel_trigger_distance') }}:</span>
          <span class="row-value">{{ formatPerformancePercent(config?.trigger_distance) }}</span>
        </div>
        <div class="tooltip-row">
          <span class="row-label"><span class="arrow">↑</span> {{ t('performance_panel_release_distance') }}:</span>
          <span class="row-value">{{ formatPerformancePercent(config?.release_distance) }}</span>
        </div>
      </template>

      <!-- 差速触发 (Speed) 模式 -->
      <template v-else-if="isSpeed">
        <div class="tooltip-row">
          <span class="row-label"><span class="arrow">↓</span> {{ t('performance_panel_trigger_speed') }}:</span>
          <span class="row-value">{{ formatPerformancePercent(config?.trigger_speed) }}</span>
        </div>
        <div class="tooltip-row">
          <span class="row-label"><span class="arrow">↑</span> {{ t('performance_panel_release_speed') }}:</span>
          <span class="row-value">{{ formatPerformancePercent(config?.release_speed) }}</span>
        </div>
      </template>

      <!-- 死区参数 (RT 与 Speed) -->
      <template v-if="isRapid || isSpeed">
        <div class="tooltip-row">
          <span class="row-label"><span class="arrow">↧</span> {{ t('performance_panel_upper_deadzone') }}:</span>
          <span class="row-value">{{ formatPerformancePercent(config?.upper_deadzone) }}</span>
        </div>
        <div class="tooltip-row">
          <span class="row-label"><span class="arrow">↥</span> {{ t('performance_panel_lower_deadzone') }}:</span>
          <span class="row-value">{{ formatPerformancePercent(config?.lower_deadzone) }}</span>
        </div>
      </template>

      <!-- 归一化上下界 (如果非默认值) -->
      <div
        v-if="config?.upper_bound !== undefined && config?.lower_bound !== undefined && (config.upper_bound !== 4 || config.lower_bound !== 0)"
        class="tooltip-row bounds"
      >
        <span class="row-label">{{ t('performance_panel_bounds', '归一化范围') }}:</span>
        <span class="row-value">{{ config.lower_bound }} ~ {{ config.upper_bound }}</span>
      </div>
    </div>
  </div>

  <!-- 键帽正面视图 / Default Keycap Slot -->
  <div v-else class="perf-key-content">
    <!-- 顶部：模式标识与图标 (无药丸框，纯文本与图标，字色与其他按键完全一致) -->
    <div class="perf-header">
      <div class="perf-mode-label">
        <n-icon v-if="metrics.modeIcon" :size="10" class="mode-icon">
          <component :is="metrics.modeIcon" />
        </n-icon>
        <span class="mode-text">{{ metrics.shortLabel }}</span>
      </div>
    </div>

    <!-- 中部：核心性能指标 (模拟行程模式) -->
    <div v-if="!isDigital" class="perf-body">
      <div class="analog-center">
        <div class="metrics-row">
          <span class="metric-item" :title="t('performance_key_trigger', '触发')">
            <span class="metric-arrow">↓</span>{{ metrics.primaryValue }}
          </span>
          <span class="metric-item" :title="t('performance_key_release', '释放')">
            <span class="metric-arrow">↑</span>{{ metrics.secondaryValue }}
          </span>
        </div>

        <!-- 底部微调：RT / Speed 有死区时显示死区数值 -->
        <div v-if="metrics.hasDeadzone" class="deadzone-row">
          <span class="dz-item" :title="t('performance_panel_upper_deadzone', '顶部死区')">↧{{ metrics.upperDeadzone }}</span>
          <span class="dz-sep">·</span>
          <span class="dz-item" :title="t('performance_panel_lower_deadzone', '底部死区')">↥{{ metrics.lowerDeadzone }}</span>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
/* ==========================================
   键帽正面样式 (Keycap View) - 字体颜色与其他按键完全一致 (color: inherit)
   ========================================== */
.perf-key-content {
  width: 100%;
  height: 100%;
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  align-items: center;
  box-sizing: border-box;
  padding: 4px 2px 3px 2px;
  overflow: hidden;
  user-select: none;
  font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Noto Sans Mono", monospace;
  position: relative;
  color: inherit;
}

.perf-header {
  display: flex;
  align-items: center;
  justify-content: center;
  max-width: 100%;
  line-height: 1;
  color: inherit;
}

/* 模式显示：不使用药丸框，纯文本与图标，字色完全继承按键原文字色 */
.perf-mode-label {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 2.5px;
  line-height: 1;
  color: inherit;
}

.mode-icon {
  display: flex;
  align-items: center;
  justify-content: center;
  color: inherit;
}

.mode-text {
  font-size: 9px;
  line-height: 1;
  font-family: "Noto Sans Mono", monospace;
  font-weight: 700;
  letter-spacing: 0.3px;
  color: inherit;
}

.perf-body {
  width: 100%;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  flex: 1;
  min-height: 0;
  margin-top: 1px;
  color: inherit;
}

.analog-center {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 2.5px;
  max-width: 100%;
  color: inherit;
}

.metrics-row {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 4px;
  max-width: 100%;
  box-sizing: border-box;
  color: inherit;
}

.metric-item {
  display: inline-flex;
  align-items: baseline;
  font-size: 9.5px;
  font-weight: 600;
  font-family: "Noto Sans Mono", monospace;
  line-height: 1;
  letter-spacing: -0.3px;
  color: inherit;
  white-space: nowrap;
}

.metric-arrow {
  font-size: 8px;
  font-weight: 700;
  margin-right: 0.5px;
  opacity: 0.8;
  color: inherit;
}

.deadzone-row {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 3px;
  max-width: 100%;
  font-size: 7.5px;
  opacity: 0.75;
  font-family: "Noto Sans Mono", monospace;
  line-height: 1;
  letter-spacing: -0.3px;
  white-space: nowrap;
  color: inherit;
}

.dz-item {
  display: inline-flex;
  align-items: baseline;
  color: inherit;
}

.dz-sep {
  opacity: 0.5;
  font-size: 7px;
  line-height: 1;
  color: inherit;
}

/* ==========================================
   提示弹窗样式 (Tooltip View)
   ========================================== */
.perf-tooltip {
  min-width: 160px;
  font-size: 12px;
  line-height: 1.5;
  box-sizing: border-box;
}

.perf-tooltip-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding-bottom: 4px;
}

.tooltip-title {
  display: flex;
  align-items: center;
  gap: 6px;
  font-weight: 600;
}

.tooltip-icon {
  display: flex;
  align-items: center;
  opacity: 0.85;
}

.tooltip-badge {
  padding: 1px 4px;
  border-radius: 3px;
  font-size: 10px;
  font-weight: 700;
  border: 1px solid var(--n-border-color, rgba(128, 128, 128, 0.28));
  background-color: var(--n-color-modal, rgba(128, 128, 128, 0.1));
}

.tooltip-id {
  font-family: monospace;
  font-size: 11px;
  opacity: 0.65;
}

.perf-tooltip-divider {
  height: 1px;
  background-color: var(--n-border-color, rgba(128, 128, 128, 0.2));
  margin: 4px 0 6px 0;
}

.tooltip-digital-desc {
  font-size: 11px;
  opacity: 0.7;
  padding: 2px 0;
}

.tooltip-metrics-grid {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.tooltip-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  font-size: 11.5px;
}

.row-label {
  display: flex;
  align-items: center;
  gap: 3px;
  opacity: 0.8;
}

.row-value {
  font-family: "Noto Sans Mono", monospace;
  font-weight: 600;
}

.arrow {
  font-weight: bold;
  opacity: 0.85;
}
</style>
