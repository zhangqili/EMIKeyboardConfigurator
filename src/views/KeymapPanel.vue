<script setup lang="ts">
import KeyTracker from '@/components/KeyTracker.vue';
import KeySelector from '@/components/KeySelector.vue';
import OsKeyMonitor from '@/components/OsKeyMonitor.vue';

/** 当前待写入的键值：由 KeyTracker / KeySelector 选择，键盘渲染区（含左侧普通按键卡片）按下按键时写入 keymap。 */
const keyBinding = defineModel<number>("keyBinding", {
  default: 0
});
</script>

<template>
  <n-card style="height: 100%;" content-style="flex: 1; display: flex; flex-direction: column; overflow: hidden;">

    <n-split direction="horizontal" :default-size="0.3" style="flex: 1; min-height: 0;">
      <template #1>
        <div style="height: 100%; overflow-y: auto; display: flex; flex-direction: column;">
          <OsKeyMonitor style="margin-bottom: 12px; flex-shrink: 0;" />
          <KeyTracker v-model:binding="keyBinding"></KeyTracker>
        </div>
      </template>

      <template #2>
        <div style="height: 100%; display: flex; flex-direction: column; overflow: hidden;">

          <KeySelector v-model:binding="keyBinding" style="flex: 1; min-height: 0; width: 100%;"></KeySelector>

        </div>
      </template>
    </n-split>

  </n-card>
</template>

<style></style>
