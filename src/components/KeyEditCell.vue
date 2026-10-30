<script setup lang="ts">
import { ref, computed, watch } from 'vue';
import { NButton, NModal, NCard } from 'naive-ui';
import { useI18n } from 'vue-i18n';
import KeySelector from './KeySelector.vue';
import KeyTracker from './KeyTracker.vue';
import PlainKey from './PlainKey.vue';
import KeyBindingDisplay from './KeyBindingDisplay.vue';
import { getKeyBindingDisplay } from './keyBindingDisplay';

const { t } = useI18n();

const props = defineProps<{
  value: number,
  x: number
}>();

const displayKeyItem = computed(() => getKeyBindingDisplay(props.value, t));

const emit = defineEmits<{
  (e: 'update:value', value: number): void
}>();

const showModal = ref(false);
// 【关键】本地缓冲值，防止编辑中途触发父组件逻辑
const internalBinding = ref(0);

// 监听模态框开关状态来实现“打开加载，关闭保存”
watch(showModal, (isOpen) => {
  if (isOpen) {
    // 打开时：从 props 复制值到本地
    internalBinding.value = props.value;
  } else {
    // 关闭时：比较是否有变化，如果有，提交给父组件
    // 此时父组件才会收到信号，判断是删除还是添加
    if (internalBinding.value !== props.value) {
      emit('update:value', internalBinding.value);
    }
  }
});
</script>

<template>
    <PlainKey :width="1" :height="1" :x="x"
      @click="showModal = true">
      <KeyBindingDisplay :item="displayKeyItem" />
      <template #popover>
        <KeyBindingDisplay :item="displayKeyItem" tooltip />
      </template>
    </PlainKey>

    <n-modal 
      v-model:show="showModal"
      :mask-closable="true"
    >
      <n-card
        style="width: 900px; max-width: 95vw; height: 85vh; display: flex; flex-direction: column;"
        :title="t('key_config_title')"
        :bordered="false"
        size="huge"
        role="dialog"
        aria-modal="true"
        content-style="padding: 0; display: flex; flex-direction: column; overflow: hidden;"
      >
        <template #header-extra>
           <n-button circle text @click="showModal = false" style="font-size: 20px;">✕</n-button>
        </template>

        <div style="flex: 1; overflow: hidden; padding: 12px; display: flex; flex-direction: column;" >
            <KeyTracker v-model:binding="internalBinding" style="flex-shrink: 0;"></KeyTracker>
            <KeySelector v-model:binding="internalBinding" style="flex: 1; min-height: 0;"/>
        </div>

        <template #footer>
           <div style="display: flex; justify-content: flex-end;">
             <n-button type="primary" @click="showModal = false">{{ t('done') }}</n-button>
           </div>
        </template>
      </n-card>
    </n-modal>
</template>
