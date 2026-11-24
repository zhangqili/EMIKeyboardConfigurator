<script setup lang="ts">
import { computed } from 'vue';
import { NIcon } from 'naive-ui';
import { useI18n } from 'vue-i18n';
import * as ekc from 'emi-keyboard-controller';
import { getRgbModeIcon, getRgbModeLabel } from '@/views/rgbIcons';

const props = withDefaults(defineProps<{
  mode?: ekc.RGBMode;
  speed?: number;
  color?: string;
  // null 表示默认键帽，文字继承当前主题色；未传时按配置色计算对比度。
  backgroundColor?: string | null;
  tooltip?: boolean;
}>(), {
  mode: ekc.RGBMode.RgbModeFixed,
  speed: 0,
  color: '#000000',
  tooltip: false,
});

const { t } = useI18n();

const isLight = computed(() => {
  const hex = (props.backgroundColor ?? props.color ?? '').replace('#', '');
  if (hex.length !== 6) return false;
  const r = parseInt(hex.substring(0, 2), 16) || 0;
  const g = parseInt(hex.substring(2, 4), 16) || 0;
  const b = parseInt(hex.substring(4, 6), 16) || 0;
  const brightness = (r * 299 + g * 587 + b * 114) / 1000;
  return brightness > 128;
});

const textColor = computed(() => props.backgroundColor === null
  ? 'inherit' : (isLight.value ? '#000000' : '#ffffff'));

const modeIcon = computed(() => getRgbModeIcon(props.mode));
const modeLabel = computed(() => getRgbModeLabel(props.mode, t));
</script>

<template>
  <div v-if="tooltip" class="rgb-key-tooltip">
    <div>{{ t('rgb_panel_mode') }}: {{ modeLabel }}</div>
    <div>{{ t('rgb_panel_speed') }}: {{ speed }}</div>
    <div>{{ t('rgb_panel_color') }}: {{ color }}</div>
  </div>

  <div v-else class="rgb-key-content" :style="{ color: textColor }">
    <div class="rgb-key-speed">{{ speed }}</div>
    <div class="rgb-key-mode">
      <n-icon v-if="modeIcon" :size="18" class="rgb-mode-icon">
        <component :is="modeIcon" />
      </n-icon>
    </div>
    <div class="rgb-hex-code">{{ color }}</div>
  </div>
</template>

<style scoped>
.rgb-key-content {
  width: 100%;
  height: 100%;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: space-between;
  box-sizing: border-box;
  padding: 3px 2px 2px 2px;
  overflow: hidden;
  user-select: none;
}

.rgb-key-speed {
  font-family: monospace;
  font-size: 9px;
  line-height: 1;
  font-weight: 600;
  opacity: 0.85;
}

.rgb-key-mode {
  display: flex;
  align-items: center;
  justify-content: center;
  flex: 1;
  min-height: 0;
}

.rgb-mode-icon {
  display: flex;
  align-items: center;
  justify-content: center;
}

.rgb-hex-code {
  font-family: monospace;
  font-size: 8.5px;
  line-height: 1;
  letter-spacing: -0.3px;
  opacity: 0.9;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  max-width: 100%;
}

.rgb-key-tooltip {
  text-align: center;
  font-size: 12px;
  line-height: 1.4;
}
</style>
