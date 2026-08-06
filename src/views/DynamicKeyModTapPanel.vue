<script setup lang="ts">
import { useI18n } from "vue-i18n";
import * as ekc from 'emi-keyboard-controller';
import PlainKey from "@/components/PlainKey.vue";
import KeyEditCell from '@/components/KeyEditCell.vue';

const { t } = useI18n();


const dynamic_key_mt = defineModel<ekc.IDynamicKeyModTap>("dynamicKey",{ 
  default: {
    keyBinding:[0,0],
    duration: 100,
  }
});

</script>
<template>
<n-form class="mod-tap-layout" label-placement="top" label-width="auto" require-mark-placement="right-hanging">
    <n-form-item class="mod-tap-target" :label="t('key')">
      <div v-if="dynamic_key_mt.target_keys_location && dynamic_key_mt.target_keys_location.length > 0" class="keyboard no-select" style="height: 54px;">
        <PlainKey v-for="(item,index) in dynamic_key_mt.target_keys_location" :key="index" :width="1" :height="1" :x="index"
      :labels="['Layer '+item.layer.toString(),,,,,,item.id.toString()]"></PlainKey>
      </div>
      <div v-else style="height: 54px; display: flex; align-items: center;">
        <span style="color: var(--n-text-color-3); font-size: 13px;">* {{ t('common_please_select_key') }}</span>
      </div>
    </n-form-item>
    <n-form-item class="mod-tap-duration" :label="t('dynamic_key_mt_panel_duration')">
      <n-input-number v-model:value="dynamic_key_mt.duration" placeholder="Duration" :min="0" :max="4294967295" />
    </n-form-item>
    <n-form-item class="mod-tap-bindings" :label="t('dynamic_key_mt_panel_key_bindings')">
      <div class="keyboard no-select" style="height: 54px;">
        <KeyEditCell v-for="(item,index) in dynamic_key_mt.bindings" :x=index
          v-model:value="dynamic_key_mt.bindings[index]"></KeyEditCell>
      </div>
    </n-form-item>
  </n-form>
</template>

<style scoped>
.mod-tap-layout { height: 100%; display: flex; align-items: flex-start; gap: 24px; }
.mod-tap-layout :deep(.n-form-item) { margin-bottom: 0; }
.mod-tap-target, .mod-tap-bindings { flex: 0 0 auto; }
.mod-tap-duration { flex: 0 0 190px; }
.mod-tap-duration :deep(.n-input-number) { width: 100%; }
</style>
