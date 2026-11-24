<script setup lang="ts">
import { computed, inject, ref, type Ref } from 'vue'
import { NCard, NButton, NCollapseTransition, NForm, NFormItem, NInputNumber, NScrollbar, NIcon, NEmpty } from 'naive-ui'
import { useI18n } from "vue-i18n";
import * as ekc from 'emi-keyboard-controller';
import { getPerformanceModeIcon } from './performanceIcons';

const { t } = useI18n();

const props = defineProps({
  selectedKeys: { type: Array as () => number[], required: true }
});

const advancedOpen = ref(false);

interface KeyboardContext {
  advancedKeys: Ref<ekc.IAdvancedKey[]>;
}
const { advancedKeys } = inject<KeyboardContext>('keyboardContext')!;

function useSharedProperty(propName: keyof ekc.IAdvancedKeyConfiguration, isPercentage = true) {
  return computed<any>({
    get: () => {
      if (!props.selectedKeys || props.selectedKeys.length === 0) return null;
      
      // 取第一个选中的按键作为基准
      const firstVal = advancedKeys.value[props.selectedKeys[0]].config[propName];
      
      // 检查是否所有选中的按键该属性都相同
      const isAllSame = props.selectedKeys.every(id => advancedKeys.value[id].config[propName] === firstVal);

      // 如果不相同，返回 null（在 UI 上表现为“混合状态”或空输入框）
      if (!isAllSame) return null; 

      // 如果全部相同，则返回值（并处理百分比缩放）
      return isPercentage ? Math.round((firstVal as number) * 1000) / 10 : firstVal;
    },
    set: (val: any) => {
      // 如果用户没有输入有效值（清空了），则不覆盖原有数据
      if (val === null || val === undefined || (typeof val === 'number' && isNaN(val))) return;

      const realVal = isPercentage ? Math.round(val * 10) / 1000 : val;

      // 批量将新值应用到所有被选中的按键上
      props.selectedKeys.forEach(id => {
        (advancedKeys.value[id].config as any)[propName] = realVal;
      });
    }
  });
}

const mode = useSharedProperty('mode', false);
const activation_value = useSharedProperty('activation_value');
const deactivation_value = useSharedProperty('deactivation_value');
const trigger_distance = useSharedProperty('trigger_distance');
const release_distance = useSharedProperty('release_distance');
const trigger_speed = useSharedProperty('trigger_speed');
const release_speed = useSharedProperty('release_speed');
const upper_deadzone = useSharedProperty('upper_deadzone');
const lower_deadzone = useSharedProperty('lower_deadzone');
const upper_bound = useSharedProperty('upper_bound', false);
const lower_bound = useSharedProperty('lower_bound', false);

const modes = computed(()=> [
  { value: ekc.KeyMode.KeyDigitalMode, label: t('performance_panel_digital'), icon: getPerformanceModeIcon(ekc.KeyMode.KeyDigitalMode) },
  { value: ekc.KeyMode.KeyAnalogNormalMode, label: t('performance_panel_analog_normal'), icon: getPerformanceModeIcon(ekc.KeyMode.KeyAnalogNormalMode) },
  { value: ekc.KeyMode.KeyAnalogRapidMode, label: t('performance_panel_analog_rapid'), icon: getPerformanceModeIcon(ekc.KeyMode.KeyAnalogRapidMode) },
  { value: ekc.KeyMode.KeyAnalogSpeedMode, label: t('performance_panel_analog_speed'), icon: getPerformanceModeIcon(ekc.KeyMode.KeyAnalogSpeedMode) }
]);

function selectMode(nextMode: ekc.KeyMode) {
  if (mode.value !== nextMode) mode.value = nextMode;
}
</script>

<template>
  <n-card class="performance-panel" content-style="height: 100%; padding: 16px; display: flex; flex-direction: column; overflow: hidden;">
    <div v-if="props.selectedKeys.length === 0" class="empty-state">
      <n-empty :description="t('common_please_select_key')" />
    </div>
    <div v-else class="performance-workspace">
      <div class="mode-layout">
      <div class="mode-cards" :class="{ 'is-mixed': mode === null }">
        <n-card
          v-for="m in modes"
          :key="m.value"
          class="mode-card"
          :class="{ 'is-active': mode === m.value }"
          content-style="padding: 0; flex: 1; min-height: 0; display: flex; flex-direction: column;"
          header-style="padding: 14px 12px; border-bottom: 1px solid var(--n-border-color);"
        >
          <template #header>
            <span v-if="mode === m.value" class="mode-card-header-title">
              <n-icon v-if="m.icon" class="mode-card-header-icon" :size="18">
                <component :is="m.icon" />
              </n-icon>
              <span>{{ m.label }}</span>
            </span>
          </template>
          <template #header-extra>
            <n-button
              v-if="mode === m.value"
              size="small"
              :type="advancedOpen ? 'primary' : 'default'"
              :aria-pressed="advancedOpen"
              @click="advancedOpen = !advancedOpen"
            >
              {{ t('performance_panel_advanced_options') }}
            </n-button>
          </template>
          <button
            type="button"
            class="mode-card-trigger"
            :aria-pressed="mode === m.value"
            @click="selectMode(m.value)"
          >
            <n-icon v-if="m.icon" class="mode-card-trigger-icon" :size="20">
              <component :is="m.icon" />
            </n-icon>
            <span class="mode-card-title">{{ m.label }}</span>
          </button>

          <Transition name="mode-card-content">
            <div v-if="mode === m.value" class="mode-card-content" @click.stop>
              <n-scrollbar class="mode-scrollbar">
                <div v-if="m.value === ekc.KeyMode.KeyDigitalMode" class="digital-mode-copy">
                  <n-icon v-if="m.icon" class="digital-mode-icon" :size="48">
                    <component :is="m.icon" />
                  </n-icon>
                  <span>{{ t('performance_panel_digital') }}</span>
                </div>

              <template v-else>
                <n-form class="mode-form" label-placement="top" label-width="auto" require-mark-placement="right-hanging">
                <n-form-item v-if="m.value === ekc.KeyMode.KeyAnalogNormalMode" :label="t('performance_panel_activation_value')">
                  <n-input-number
                    v-model:value="activation_value"
                    :placeholder="activation_value === null ? t('common_multiple_values') : t('performance_panel_activation_value')"
                    :min="0" :max="100"
                  >
                    <template #suffix>%</template>
                  </n-input-number>
                </n-form-item>

                <n-form-item v-if="m.value === ekc.KeyMode.KeyAnalogNormalMode" :label="t('performance_panel_deactivation_value')">
                  <n-input-number
                    v-model:value="deactivation_value"
                    :placeholder="deactivation_value === null ? t('common_multiple_values') : t('performance_panel_deactivation_value')"
                    :min="0" :max="100"
                  >
                    <template #suffix>%</template>
                  </n-input-number>
                </n-form-item>

                <n-form-item v-if="m.value === ekc.KeyMode.KeyAnalogRapidMode" :label="t('performance_panel_trigger_distance')">
                  <n-input-number
                    v-model:value="trigger_distance"
                    :placeholder="trigger_distance === null ? t('common_multiple_values') : t('performance_panel_trigger_distance')"
                    :min="0" :max="100"
                  >
                    <template #suffix>%</template>
                  </n-input-number>
                </n-form-item>

                <n-form-item v-if="m.value === ekc.KeyMode.KeyAnalogRapidMode" :label="t('performance_panel_release_distance')">
                  <n-input-number
                    v-model:value="release_distance"
                    :placeholder="release_distance === null ? t('common_multiple_values') : t('performance_panel_release_distance')"
                    :min="0" :max="100"
                  >
                    <template #suffix>%</template>
                  </n-input-number>
                </n-form-item>

                <n-form-item v-if="m.value === ekc.KeyMode.KeyAnalogSpeedMode" :label="t('performance_panel_trigger_speed')">
                  <n-input-number
                    v-model:value="trigger_speed"
                    :placeholder="trigger_speed === null ? t('common_multiple_values') : t('performance_panel_trigger_speed')"
                    :min="0" :max="100"
                  >
                    <template #suffix>%</template>
                  </n-input-number>
                </n-form-item>

                <n-form-item v-if="m.value === ekc.KeyMode.KeyAnalogSpeedMode" :label="t('performance_panel_release_speed')">
                  <n-input-number
                    v-model:value="release_speed"
                    :placeholder="release_speed === null ? t('common_multiple_values') : t('performance_panel_release_speed')"
                    :min="0" :max="100"
                  >
                    <template #suffix>%</template>
                  </n-input-number>
                </n-form-item>

                <n-form-item :label="t('performance_panel_upper_deadzone')">
                  <n-input-number
                    v-model:value="upper_deadzone"
                    :placeholder="upper_deadzone === null ? t('common_multiple_values') : t('performance_panel_upper_deadzone')"
                    :min="0" :max="100"
                  >
                    <template #suffix>%</template>
                  </n-input-number>
                </n-form-item>

                <n-form-item :label="t('performance_panel_lower_deadzone')">
                  <n-input-number
                    v-model:value="lower_deadzone"
                    :placeholder="lower_deadzone === null ? t('common_multiple_values') : t('performance_panel_lower_deadzone')"
                    :min="0" :max="100"
                  >
                    <template #suffix>%</template>
                  </n-input-number>
                </n-form-item>
                </n-form>

                <n-collapse-transition :show="advancedOpen">
                  <n-form class="mode-form" label-placement="top" label-width="auto" require-mark-placement="right-hanging">
                    <n-form-item :label="t('performance_panel_upper_bound')">
                      <n-input-number v-model:value="upper_bound" :placeholder="upper_bound === null ? t('common_multiple_values') : t('performance_panel_upper_bound')" />
                    </n-form-item>
                    <n-form-item :label="t('performance_panel_lower_bound')">
                      <n-input-number v-model:value="lower_bound" :placeholder="lower_bound === null ? t('common_multiple_values') : t('performance_panel_lower_bound')" />
                    </n-form-item>
                  </n-form>
                </n-collapse-transition>
                </template>
              </n-scrollbar>
            </div>
          </Transition>
        </n-card>
      </div>
        <p v-if="mode === null" class="mixed-mode-hint">
          * {{ t('common_multiple_modes') }}
        </p>
      </div>
    </div>
  </n-card>
</template>

<style scoped>
.performance-panel { height: 100%; }
.empty-state { height: 100%; display: flex; align-items: center; justify-content: center; }
.performance-workspace { flex: 1; min-height: 0; }
.mode-layout { height: 100%; min-height: 0; display: flex; gap: 12px; }
.mixed-mode-hint { flex: 0 0 auto; align-self: flex-start; margin: 0; color: var(--n-text-color); font-size: 13px; }
.mode-cards { flex: 1; min-height: 0; display: flex; gap: 12px; overflow: hidden; }
.mode-cards.is-mixed { flex: 0 1 auto; }
.mode-card {
  flex: 0 0 58px;
  min-width: 58px;
  height: 100%;
  overflow: hidden;
  transition: flex 0.32s cubic-bezier(0.2, 0, 0, 1), box-shadow 0.2s ease;
}
.mode-card :deep(.n-card__content) { height: 100%; box-sizing: border-box; }
.mode-card.is-active { flex: 1 1 0; min-width: 0; box-shadow: inset 0 0 0 1px var(--n-color-target); }
.mode-card:not(.is-active):hover { box-shadow: inset 0 0 0 2px var(--n-color-target); }
.mode-card:not(.is-active):hover .mode-card-trigger { background: color-mix(in srgb, var(--n-color-target) 13%, var(--n-color)); color: var(--n-color-target); }
.mode-card-trigger {
  width: 100%;
  min-height: 100%;
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 14px;
  border: 0;
  background: transparent;
  color: var(--n-text-color);
  cursor: pointer;
  font: inherit;
  text-align: left;
  transition: background-color 0.2s ease, color 0.2s ease;
}
.mode-card:not(.is-active) .mode-card-trigger { justify-content: flex-start; flex-direction: column; }
.mode-card-trigger-icon {
  font-size: 20px;
  flex-shrink: 0;
  transition: transform 0.2s ease;
}
.mode-card:not(.is-active):hover .mode-card-trigger-icon {
  transform: scale(1.1);
}
.mode-card-title { font-weight: 600; white-space: nowrap; }
.mode-card:not(.is-active) .mode-card-title { writing-mode: vertical-rl; }
.mode-card.is-active .mode-card-trigger { display: none; }
.mode-card :deep(.n-card-header__main) { font-size: var(--n-font-size); font-weight: 600; }
.mode-card-header-title {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  white-space: nowrap;
}
.mode-card-header-icon {
  font-size: 18px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  color: var(--n-color-target);
}
.mode-card-content { flex: 1; min-height: 0; overflow: hidden; padding: 16px; }
.mode-scrollbar { height: 100%; }
.mode-scrollbar :deep(.n-scrollbar-content) {
  min-height: 100%;
  box-sizing: border-box;
  display: flex;
  flex-direction: column;
}
.mode-scrollbar :deep(.n-scrollbar-content) > * { flex: 0 0 auto; }
.mode-card-content-enter-active { transition: opacity 0.2s ease 0.12s, transform 0.28s cubic-bezier(0.2, 0, 0, 1) 0.12s; }
.mode-card-content-leave-active { transition: opacity 0.12s ease, transform 0.16s ease; }
.mode-card-content-enter-from, .mode-card-content-leave-to { opacity: 0; transform: translateX(12px); }
.mode-form { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); column-gap: 16px; }
.mode-form :deep(.n-form-item) { margin-bottom: 16px; }
.mode-form :deep(.n-input-number) { width: 100%; }
.digital-mode-copy {
  flex: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 12px;
  color: var(--n-text-color-3, var(--n-text-color));
}
.digital-mode-icon {
  font-size: 48px;
  opacity: 0.6;
}

@media (max-width: 760px) {
  .mode-cards { gap: 8px; }
  .mode-card { flex-basis: 46px; min-width: 46px; }
  .mode-card-trigger { padding: 10px; }
  .mode-card-trigger-icon { font-size: 18px; }
  .mode-card-content { padding: 12px; }
  .mode-form { grid-template-columns: 1fr; }
}
</style>
