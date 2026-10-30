<script setup lang="ts">
import { reactive, onMounted } from 'vue';
import { useI18n } from 'vue-i18n';
import { NCard, NSwitch, NButton, NFlex, NPopconfirm } from 'naive-ui';
import * as ekc from 'emi-keyboard-controller';

const { t } = useI18n();

const keyboardConfig = defineModel<ekc.KeyboardConfig>('keyboardConfig', { default: () => new ekc.KeyboardConfig() });

const props = defineProps<{
    controller: ekc.KeyboardController;
}>();
// 组件挂载时：获取当前配置并同步到 UI
onMounted(async () => {
});

// 当任何开关被拨动时：更新 Controller 数据并下发给下位机
async function syncConfig() {
}
</script>
<template>
  <n-card class="settings-panel" style="height: 100%; background: transparent;" content-style="padding: 24px; overflow-y: auto;" :bordered="false">
    
    <div class="settings-grid">
      
      <div class="settings-grid-item">
        <n-card size="small" hoverable embedded>
          <n-flex justify="space-between" align="center" :wrap="false">
            <span>{{ t('setting_nkro') }}</span>
            <n-switch v-model:value="keyboardConfig.nkro" @update:value="syncConfig" />
          </n-flex>
        </n-card>
      </div>

      <div class="settings-grid-item">
        <n-card size="small" hoverable embedded>
          <n-flex justify="space-between" align="center" :wrap="false">
            <span>{{ t('setting_winlock') }}</span>
            <n-switch v-model:value="keyboardConfig.winlock" @update:value="syncConfig" />
          </n-flex>
        </n-card>
      </div>

      <div class="settings-grid-item">
        <n-card size="small" hoverable embedded>
          <n-flex justify="space-between" align="center" :wrap="false">
            <span>{{ t('setting_debug') }}</span>
            <n-switch v-model:value="keyboardConfig.debug" @update:value="syncConfig" />
          </n-flex>
        </n-card>
      </div>

      <div class="settings-grid-item">
        <n-card size="small" hoverable embedded>
          <n-flex justify="space-between" align="center" :wrap="false">
            <span>{{ t('setting_enable_report') }}</span>
            <n-switch v-model:value="keyboardConfig.enable_report" @update:value="syncConfig" />
          </n-flex>
        </n-card>
      </div>

      <div class="settings-grid-item">
        <n-card size="small" hoverable embedded>
          <n-flex justify="space-between" align="center" :wrap="false">
            <span>{{ t('setting_continuous_poll') }}</span>
            <n-switch v-model:value="keyboardConfig.continuous_poll" @update:value="syncConfig" />
          </n-flex>
        </n-card>
      </div>

      <div class="settings-grid-item">
        <n-card size="small" hoverable embedded>
          <n-flex justify="space-between" align="center" :wrap="false">
            <span>{{ t('setting_calibrate') }}</span>
            <n-popconfirm @positive-click="controller.calibrate()" :positive-text="t('confirm')" :negative-text="t('cancel')">
              <template #trigger>
                <n-button type="warning" ghost size="small">{{ t('confirm') }}</n-button>
              </template>
              {{ t('setting_calibrate_confirm') }}
            </n-popconfirm>
          </n-flex>
        </n-card>
      </div>

      <div class="settings-grid-item">
        <n-card size="small" hoverable embedded>
          <n-flex justify="space-between" align="center" :wrap="false">
            <span>{{ t('setting_enter_bootloader') }}</span>
            <n-popconfirm @positive-click="controller.enter_bootloader()" :positive-text="t('confirm')" :negative-text="t('cancel')">
              <template #trigger>
                <n-button type="warning" ghost size="small">{{ t('confirm') }}</n-button>
              </template>
              {{ t('setting_enter_bootloader_confirm') }}
            </n-popconfirm>
          </n-flex>
        </n-card>
      </div>

      <div class="settings-grid-item">
        <n-card size="small" hoverable embedded>
          <n-flex justify="space-between" align="center" :wrap="false">
            <span>{{ t('setting_device_reset') }}</span>
            <n-popconfirm @positive-click="controller.system_reset()" :positive-text="t('confirm')" :negative-text="t('cancel')">
              <template #trigger>
                <n-button type="warning" ghost size="small">{{ t('confirm') }}</n-button>
              </template>
              {{ t('setting_device_reset_confirm') }}
            </n-popconfirm>
          </n-flex>
        </n-card>
      </div>

      <div class="settings-grid-item">
        <n-card size="small" hoverable embedded>
          <n-flex justify="space-between" align="center" :wrap="false">
            <span>{{ t('setting_device_factory_reset') }}</span>
            <n-popconfirm @positive-click="controller.factory_reset()" :positive-text="t('confirm')" :negative-text="t('cancel')">
              <template #trigger>
                <n-button type="error" ghost size="small">{{ t('confirm') }}</n-button>
              </template>
              {{ t('setting_device_factory_reset_confirm') }}
            </n-popconfirm>
          </n-flex>
        </n-card>
      </div>

      <div class="settings-grid-item">
        <n-card size="small" hoverable embedded>
          <n-flex justify="space-between" align="center" :wrap="false">
            <span>{{ t('setting_device_format_storage') }}</span>
            <n-popconfirm @positive-click="controller.format_storage()" :positive-text="t('confirm')" :negative-text="t('cancel')">
              <template #trigger>
                <n-button type="error" ghost size="small">{{ t('confirm') }}</n-button>
              </template>
              {{ t('setting_device_format_storage_confirm') }}
            </n-popconfirm>
          </n-flex>
        </n-card>
      </div>

    </div>

  </n-card>
</template>

<style scoped>
.settings-grid {
  display: grid;
  grid-template-columns: repeat(1, minmax(0, 1fr));
  grid-auto-rows: 52px;
  gap: 12px 16px;
}
.settings-grid-item {
  min-width: 0;
}
.settings-grid-item :deep(.n-card) {
  width: 100%;
  height: 100%;
  min-height: 0;
  max-height: none;
}
.settings-grid-item :deep(.n-card-content),
.settings-grid-item :deep(.n-card__content) {
  display: flex;
  height: 100%;
  box-sizing: border-box;
  align-items: center;
  padding: 0 16px;
}
.settings-grid-item :deep(.n-card-content > .n-flex),
.settings-grid-item :deep(.n-card__content > .n-flex) {
  width: 100%;
  min-width: 0;
}
.settings-grid-item :deep(.n-card-content > .n-flex > span),
.settings-grid-item :deep(.n-card__content > .n-flex > span) {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.settings-grid-item :deep(.n-button) {
  min-width: 64px;
}
.settings-grid-item :deep(.n-switch),
.settings-grid-item :deep(.n-button),
.settings-grid-item :deep(.n-popconfirm) {
  flex-shrink: 0;
}

@media (min-width: 640px) {
  .settings-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
}

@media (min-width: 1024px) {
  .settings-grid { grid-template-columns: repeat(3, minmax(0, 1fr)); }
}

@media (min-width: 1536px) {
  .settings-grid { grid-template-columns: repeat(4, minmax(0, 1fr)); }
}
</style>
