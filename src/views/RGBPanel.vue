<script setup lang="ts">
import { computed, ref, inject, type Component, type Ref } from 'vue'
import {
  NCard,
  NSplit,
  NForm,
  NGi,
  NFormItem,
  NFormItemGi,
  NGrid,
  NFlex,
  NColorPicker,
  NInputNumber,
  NButton,
  NScrollbar,
  NIcon,
  NText,
  NEmpty,
  NTag,
  NPopover,
} from 'naive-ui'
import { useI18n } from "vue-i18n";
import * as ekc from 'emi-keyboard-controller';
import { KeyConfig, rgbToHex } from '@/apis/utils';
import tinycolor from "tinycolor2";
import {
  getRgbBaseModeIcon,
  getRgbModeIcon,
} from './rgbIcons';

const { t } = useI18n();

const props = defineProps({
  selectedKeys: { type: Array as () => number[], required: true }
});

interface KeyboardContext {
  keyboardKeys: Ref<KeyConfig[]>;
  advancedKeys: Ref<ekc.IAdvancedKey[]>;
  rgbBaseConfig: Ref<ekc.IRGBBaseConfig>;
  rgbConfigs: Ref<ekc.IRGBConfig[]>;
  keymap: Ref<number[][]>;
  dynamicKeys: Ref<ekc.IDynamicKey[]>;
  currentLayerIndex: Ref<number>;
  tabSelection: Ref<string | null>;
}

const { 
  keyboardKeys,
  advancedKeys,
  rgbBaseConfig,
  rgbConfigs, 
  keymap, 
  currentLayerIndex, 
  tabSelection,
  dynamicKeys
} = inject<KeyboardContext>('keyboardContext')!;

const direction = ref(0);
const density = ref(10);
const rainbow_color = ref('#800000');

// ==========================================
// 全局底灯效果：直接使用工作区 ref，接收设备读取完成后的 triggerRef 通知。
// ==========================================
const base_speed = computed<number>({
  get: () => (Math.round(rgbBaseConfig.value.speed)),
  set: (value: number) => {
    rgbBaseConfig.value.speed = isNaN(value) ? 0 : Math.round(value);
  },
});
const base_mode = computed<ekc.RGBBaseMode>({
  get: () => rgbBaseConfig.value.mode,
  set: (value: ekc.RGBBaseMode) => {
    rgbBaseConfig.value.mode = value;
  },
});
const base_color = computed<string>({
  get: () => rgbToHex(rgbBaseConfig.value.rgb),
  set: (value: string) => {
    var c = tinycolor(value).toRgb();
    rgbBaseConfig.value.rgb.red = c.r;
    rgbBaseConfig.value.rgb.green = c.g;
    rgbBaseConfig.value.rgb.blue = c.b;
  },
});
const base_sub_color = computed<string>({
  get: () => rgbToHex(rgbBaseConfig.value.secondary_rgb),
  set: (value: string) => {
    var c = tinycolor(value).toRgb();
    rgbBaseConfig.value.secondary_rgb.red = c.r;
    rgbBaseConfig.value.secondary_rgb.green = c.g;
    rgbBaseConfig.value.secondary_rgb.blue = c.b;
  },
});
const base_direction = computed<number>({
  get: () => rgbBaseConfig.value.direction,
  set: (value: number) => {
    rgbBaseConfig.value.direction = value;
  },
});
const base_density = computed<number>({
  get: () => rgbBaseConfig.value.density,
  set: (value: number) => {
    rgbBaseConfig.value.density = value;
  },
});
const base_brightness = computed<number>({
  get: () => rgbBaseConfig.value.brightness,
  set: (value: number) => {
    rgbBaseConfig.value.brightness = value;
  },
});

// 通用标量属性工厂函数 (用于 mode 和 speed)
function useSharedRGBProperty(propName: keyof ekc.IRGBConfig) {
  return computed<any>({
    get: () => {
      if (!props.selectedKeys || props.selectedKeys.length === 0) return null;
      const firstVal = rgbConfigs.value[props.selectedKeys[0]][propName];
      const isAllSame = props.selectedKeys.every(id => rgbConfigs.value[id][propName] === firstVal);
      return isAllSame ? Math.round(firstVal as number) : null;
    },
    set: (val: any) => {
      if (val === null || val === undefined || (typeof val === 'number' && isNaN(val))) return;
      props.selectedKeys.forEach(id => {
        (rgbConfigs.value[id] as any)[propName] = val;
      });
    }
  });
}

const speed = useSharedRGBProperty('speed');
const mode = useSharedRGBProperty('mode');

const color = computed<string | null>({
  get: () => {
    if (!props.selectedKeys || props.selectedKeys.length === 0) return null;
    const firstRGB = rgbConfigs.value[props.selectedKeys[0]].rgb;
    
    // 判断所有选中的按键 R,G,B 是否完全一致
    const isAllSame = props.selectedKeys.every(id => {
      const currentRGB = rgbConfigs.value[id].rgb;
      return currentRGB.red === firstRGB.red && 
             currentRGB.green === firstRGB.green && 
             currentRGB.blue === firstRGB.blue;
    });

    return isAllSame ? rgbToHex(firstRGB) : null;
  },
  set: (value: string | null) => {
    if (!value) return;
    const c = tinycolor(value).toRgb();
    props.selectedKeys.forEach(id => {
      rgbConfigs.value[id].rgb.red = c.r;
      rgbConfigs.value[id].rgb.green = c.g;
      rgbConfigs.value[id].rgb.blue = c.b;
    });
  }
});

const base_modes = computed(() =>
  [
    { key: ekc.RGBBaseMode.RgbBaseModeOff, label: t('rgb_base_mode_off'), icon: getRgbBaseModeIcon(ekc.RGBBaseMode.RgbBaseModeOff) },
    { key: ekc.RGBBaseMode.RgbBaseModeBlank, label: t('rgb_base_mode_blank'), icon: getRgbBaseModeIcon(ekc.RGBBaseMode.RgbBaseModeBlank) },
    { key: ekc.RGBBaseMode.RgbBaseModeRainbow, label: t('rgb_base_mode_rainbow'), icon: getRgbBaseModeIcon(ekc.RGBBaseMode.RgbBaseModeRainbow) },
    { key: ekc.RGBBaseMode.RgbBaseModeWave, label: t('rgb_base_mode_wave'), icon: getRgbBaseModeIcon(ekc.RGBBaseMode.RgbBaseModeWave) },
  ]
);

const modes = computed(() =>
  [
    { key: ekc.RGBMode.RgbModeFixed, label: t('rgb_mode_fixed'), icon: getRgbModeIcon(ekc.RGBMode.RgbModeFixed) },
    { key: ekc.RGBMode.RgbModeStatic, label: t('rgb_mode_static'), icon: getRgbModeIcon(ekc.RGBMode.RgbModeStatic) },
    { key: ekc.RGBMode.RgbModeCycle, label: t('rgb_mode_cycle'), icon: getRgbModeIcon(ekc.RGBMode.RgbModeCycle) },
    { key: ekc.RGBMode.RgbModeLinear, label: t('rgb_mode_linear'), icon: getRgbModeIcon(ekc.RGBMode.RgbModeLinear) },
    { key: ekc.RGBMode.RgbModeTrigger, label: t('rgb_mode_trigger'), icon: getRgbModeIcon(ekc.RGBMode.RgbModeTrigger) },
    { key: ekc.RGBMode.RgbModeString, label: t('rgb_mode_string'), icon: getRgbModeIcon(ekc.RGBMode.RgbModeString) },
    { key: ekc.RGBMode.RgbModeFadingString, label: t('rgb_mode_fading_string'), icon: getRgbModeIcon(ekc.RGBMode.RgbModeFadingString) },
    { key: ekc.RGBMode.RgbModeDiamondRipple, label: t('rgb_mode_diamond_ripple'), icon: getRgbModeIcon(ekc.RGBMode.RgbModeDiamondRipple) },
    { key: ekc.RGBMode.RgbModeFadingDiamondRipple, label: t('rgb_mode_fading_diamond_ripple'), icon: getRgbModeIcon(ekc.RGBMode.RgbModeFadingDiamondRipple) },
    { key: ekc.RGBMode.RgbModeJelly, label: t('rgb_mode_jelly'), icon: getRgbModeIcon(ekc.RGBMode.RgbModeJelly) },
    { key: ekc.RGBMode.RgbModeBubble, label: t('rgb_mode_bubble'), icon: getRgbModeIcon(ekc.RGBMode.RgbModeBubble) },
  ]
);

function applyRainbowEffect() {
  keyboardKeys.value.forEach((key) => {
    // 拦截：仅计算被选中的按键
    if (!props.selectedKeys.includes(key.id)) return;

    // 如果因为混合状态 color 为 null，默认给个红色基准进行推算
    var reference_color = tinycolor(rainbow_color.value).toHsv();
    var direction_c = direction.value / 360 * 2 * Math.PI;
    var vertical_distance = (key.x + key.width/2) * Math.cos(direction_c) + (key.y + key.height/2) * Math.sin(direction_c);
    
    reference_color.h = (reference_color.h + vertical_distance * density.value) % 360;
    if (reference_color.h < 0) {
      reference_color.h += 360;
    }
    
    var real_color = tinycolor(reference_color).toRgb();
    rgbConfigs.value[key.id].rgb.red = real_color.r;
    rgbConfigs.value[key.id].rgb.green = real_color.g;
    rgbConfigs.value[key.id].rgb.blue = real_color.b;
  });
}
</script>

<template>
  <div class="rgb-panel-container">
    <n-split direction="horizontal" :default-size="0.4" style="flex: 1; min-height: 0;">
      <!-- 左侧：全局底灯效果 (Base Layer) -->
      <template #1>
        <n-card class="panel-card" :content-scrollable="true" :title="t('rgb_panel_main_title')">
          <n-scrollbar>
            <div class="card-inner">
              <n-form
                class="base-params-form"
                label-placement="left"
                :label-width="t('rgb_panel_secondary_color').length > 5 ? 120 : 72"
                :show-feedback="false"
              >
                <n-grid :cols="2" :x-gap="24" :y-gap="12">
                  <!-- 模式选择行（跨双列，模式标签在左，选择器在右，右端与第二列项目右端对齐） -->
                  <n-form-item-gi :span="2" :label="t('rgb_panel_mode')">
                    <div class="base-mode-selector">
                      <n-button
                        v-for="item in base_modes"
                        :key="item.key"
                        :type="base_mode === item.key ? 'primary' : 'default'"
                        :secondary="base_mode !== item.key"
                        class="base-mode-btn"
                        :title="item.label"
                        @click="base_mode = item.key"
                      >
                        <template #icon>
                          <n-icon :size="16">
                            <component :is="item.icon" />
                          </n-icon>
                        </template>
                        <span class="mode-btn-text">{{ item.label }}</span>
                      </n-button>
                    </div>
                  </n-form-item-gi>

                  <!-- 当底灯关闭时展示 Naive UI 原生空状态 -->
                  <n-gi v-if="base_mode === ekc.RGBBaseMode.RgbBaseModeOff" :span="2">
                    <div class="empty-state">
                      <n-empty :description="t('rgb_panel_base_off_desc')" />
                    </div>
                  </n-gi>

                  <!-- 颜色 (主要颜色) -->
                  <n-form-item-gi v-if="base_mode !== ekc.RGBBaseMode.RgbBaseModeOff" :span="1" :label="t('rgb_panel_color')">
                    <n-color-picker v-model:value="base_color" :show-preview="true" :show-alpha="false" />
                  </n-form-item-gi>

                  <!-- 次要颜色 (仅波浪模式) -->
                  <n-form-item-gi v-if="base_mode === ekc.RGBBaseMode.RgbBaseModeWave" :span="1" :label="t('rgb_panel_secondary_color')">
                    <n-color-picker v-model:value="base_sub_color" :show-preview="true" :show-alpha="false" />
                  </n-form-item-gi>

                  <!-- 亮度 (所有非关闭模式) -->
                  <n-form-item-gi v-if="base_mode !== ekc.RGBBaseMode.RgbBaseModeOff" :span="1" :label="t('rgb_panel_brightness')">
                    <n-input-number v-model:value="base_brightness" :min="0" :max="255" />
                  </n-form-item-gi>

                  <!-- 速度 (彩虹与波浪模式) -->
                  <n-form-item-gi
                    v-if="base_mode === ekc.RGBBaseMode.RgbBaseModeRainbow || base_mode === ekc.RGBBaseMode.RgbBaseModeWave"
                    :span="1"
                    :label="t('rgb_panel_speed')"
                  >
                    <n-input-number v-model:value="base_speed" :min="0" :max="255" />
                  </n-form-item-gi>

                  <!-- 方向 (彩虹与波浪模式) -->
                  <n-form-item-gi
                    v-if="base_mode === ekc.RGBBaseMode.RgbBaseModeRainbow || base_mode === ekc.RGBBaseMode.RgbBaseModeWave"
                    :span="1"
                    :label="t('rgb_panel_direction')"
                  >
                    <n-input-number v-model:value="base_direction" :min="0" :max="360">
                      <template #suffix>°</template>
                    </n-input-number>
                  </n-form-item-gi>

                  <!-- 密度 (彩虹与波浪模式) -->
                  <n-form-item-gi
                    v-if="base_mode === ekc.RGBBaseMode.RgbBaseModeRainbow || base_mode === ekc.RGBBaseMode.RgbBaseModeWave"
                    :span="1"
                    :label="t('rgb_panel_density')"
                  >
                    <n-input-number v-model:value="base_density" :min="0" :max="255" />
                  </n-form-item-gi>
                </n-grid>
              </n-form>
            </div>
          </n-scrollbar>
        </n-card>
      </template>

      <!-- 右侧：按键灯效 (Key RGB Effect) -->
      <template #2>
        <n-card class="panel-card" :content-scrollable="true" :title="t('rgb_panel_sub_title')">
          <template #header-extra>
            <n-flex align="center" :size="8">
              <n-tag v-if="props.selectedKeys.length > 0 && mode === null" size="small" type="warning" :bordered="false" round>
                {{ t('common_multiple_modes') }}
              </n-tag>
              <n-tag v-if="props.selectedKeys.length > 0 && color === null" size="small" type="warning" :bordered="false" round>
                {{ t('common_multiple_values') }}
              </n-tag>
              <n-popover trigger="click" placement="bottom-end">
                <template #trigger>
                  <n-button
                    size="small"
                    secondary
                    type="primary"
                    :disabled="props.selectedKeys.length === 0"
                  >
                    <template #icon>
                      <n-icon :size="16">
                        <component :is="getRgbBaseModeIcon(ekc.RGBBaseMode.RgbBaseModeRainbow)" />
                      </n-icon>
                    </template>
                    {{ t('rgb_panel_rainbow_preset') }}
                  </n-button>
                </template>
              <div class="rainbow-popover-content">
                <div class="popover-title">
                  <n-icon :size="16">
                    <component :is="getRgbBaseModeIcon(ekc.RGBBaseMode.RgbBaseModeRainbow)" />
                  </n-icon>
                  <span>{{ t('rgb_panel_rainbow_preset') }}</span>
                </div>
                <n-form label-placement="left" label-width="auto" :show-feedback="false" class="rainbow-popover-form">
                  <n-form-item :label="t('rgb_panel_rainbow_direction')">
                    <n-input-number size="small" :placeholder="t('rgb_panel_rainbow_direction')" v-model:value="direction" :min="0" :max="360" />
                  </n-form-item>
                  <n-form-item :label="t('rgb_panel_rainbow_density')">
                    <n-input-number size="small" :placeholder="t('rgb_panel_rainbow_density')" v-model:value="density" :min="0" :max="255" />
                  </n-form-item>
                  <n-form-item :label="t('rgb_panel_color')">
                    <n-color-picker size="small" v-model:value="rainbow_color" :show-preview="true" :show-alpha="false" />
                  </n-form-item>
                </n-form>
                <n-button size="small" type="primary" block @click="applyRainbowEffect" style="margin-top: 10px;">
                  {{ t('apply') }}
                </n-button>
              </div>
            </n-popover>
            </n-flex>
          </template>

          <n-scrollbar>
            <div v-if="props.selectedKeys.length === 0" class="empty-state">
              <n-empty :description="t('common_please_select_key')" />
            </div>

            <div v-else class="card-inner key-rgb-layout">
              <!-- 左列：模式与速度 -->
              <div class="key-rgb-controls">
                <n-form
                  class="key-params-form"
                  label-placement="left"
                  :label-width="t('rgb_panel_secondary_color').length > 5 ? 120 : 72"
                  :show-feedback="false"
                >
                  <!-- 模式行：模式标签与模式选择器同行 -->
                  <n-form-item :label="t('rgb_panel_mode')" class="mode-form-item">
                    <div class="mode-grid">
                      <n-button
                        v-for="item in modes"
                        :key="item.key"
                        :type="mode === item.key ? 'primary' : 'default'"
                        :secondary="mode !== item.key"
                        class="mode-btn"
                        :title="item.label"
                        @click="mode = item.key"
                      >
                        <template #icon>
                          <n-icon :size="16">
                            <component :is="item.icon" />
                          </n-icon>
                        </template>
                        <span class="mode-btn-text">{{ item.label }}</span>
                      </n-button>
                    </div>
                  </n-form-item>

                  <!-- 速度行：速度数字输入框延伸至右端 -->
                  <n-form-item :label="t('rgb_panel_speed')">
                    <n-input-number
                      v-model:value="speed"
                      :placeholder="speed === null ? t('common_multiple_values') : t('rgb_panel_speed')"
                      style="width: 100%;"
                    />
                  </n-form-item>
                </n-form>
              </div>

              <!-- 右列：内嵌调色盘 (不显示“颜色”header) -->
              <div class="key-rgb-color-wrapper">
                <div class="inline-color-picker">
                  <n-color-picker v-model:value="color" :show="true" :to="false" :show-preview="true" :show-alpha="false" />
                </div>
              </div>
            </div>
          </n-scrollbar>
        </n-card>
      </template>
    </n-split>
  </div>
</template>

<style scoped>
.rgb-panel-container {
  flex: 1;
  display: flex;
  height: 100%;
  min-height: 0;
}

.panel-card {
  height: 100%;
}

.card-inner {
  padding: 4px 8px 12px 8px;
}

/* 底灯模式选择器：与第二列项目右端对齐 */
.base-mode-selector {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 12px;
  width: 100%;
}

.base-mode-btn {
  width: 100%;
  justify-content: center;
  padding: 0 4px;
  height: 34px;
  font-size: 13px;
}

.base-mode-btn :deep(.n-button__content) {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  min-width: 0;
  display: flex;
  align-items: center;
}

/* 底灯参数表单：采用 Naive UI 原生风格 */
.base-params-form :deep(.n-form-item) {
  margin-bottom: 0;
}

.base-params-form :deep(.n-form-item-blank) {
  min-width: 0;
}

.base-params-form :deep(.n-color-picker),
.base-params-form :deep(.n-input-number) {
  width: 100%;
}

/* 按键灯效双列布局：左侧控制区，右侧调色盘 */
.key-rgb-layout {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 240px;
  column-gap: 20px;
  align-items: start;
}

.key-rgb-controls {
  display: flex;
  flex-direction: column;
  min-width: 0;
}

/* 按键灯效表单：原生 Naive UI 风格，行距统一为 12px 以保持两卡片水平对齐 */
.key-params-form :deep(.n-form-item) {
  margin-bottom: 12px;
}

.key-params-form :deep(.n-form-item:last-child) {
  margin-bottom: 0;
}

.key-params-form :deep(.n-form-item-blank) {
  min-width: 0;
  width: 100%;
}

.key-params-form :deep(.n-input-number) {
  width: 100%;
}

.key-params-form .mode-form-item :deep(.n-form-item-label) {
  height: 34px;
  align-items: center;
}

/* 按键模式网格：与基础层模式选择器统一项目间距 (12px) 与高度 (34px)，并采用 4 列排布实现行对齐 */
.mode-grid {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 12px;
  width: 100%;
}

.mode-btn {
  justify-content: flex-start;
  padding: 0 6px;
  height: 34px;
  font-size: 13px;
}

.mode-btn :deep(.n-button__content) {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  min-width: 0;
  display: flex;
  align-items: center;
}

.mode-btn-text {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  min-width: 0;
  margin-left: 2px;
}

/* 彩虹预设弹出面板 */
.rainbow-popover-content {
  width: 260px;
  padding: 4px;
}

.popover-title {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 13px;
  font-weight: 600;
  margin-bottom: 12px;
  color: var(--n-text-color, #fff);
}

.rainbow-popover-form {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.rainbow-popover-form :deep(.n-form-item) {
  margin-bottom: 0;
}

.rainbow-popover-form :deep(.n-input-number),
.rainbow-popover-form :deep(.n-color-picker) {
  width: 100%;
}

/* 右列调色盘容器 */
.key-rgb-color-wrapper {
  width: 240px;
  min-width: 0;
  display: flex;
  flex-direction: column;
}

/* NColorPicker 没有公开的内嵌面板模式，将其弹出层放回当前表单流中。 */
.inline-color-picker {
  width: 100%;
}

.inline-color-picker :deep(.n-color-picker) {
  display: none;
}

.inline-color-picker :deep(.v-binder-follower-container) {
  position: static;
  height: auto;
  pointer-events: auto;
}

.inline-color-picker :deep(.v-binder-follower-content) {
  position: static;
  transform: none !important;
}

.inline-color-picker :deep(.n-color-picker-panel) {
  margin: 0;
}

.empty-state {
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 40px 0;
}
</style>
