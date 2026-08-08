<script setup lang="ts">
import { computed, h, ref, triggerRef } from 'vue'
import { DataTableColumns, MenuOption, NButton, NSpace, NTag, useMessage } from 'naive-ui'
import { useI18n } from "vue-i18n";
import * as ekc from 'emi-keyboard-controller';
import PlainKey from "@/components/PlainKey.vue";
import KeyEditCell from '@/components/KeyEditCell.vue';

const { t } = useI18n();

const message = useMessage();


const dynamic_key_tk = defineModel<ekc.IDynamicKeyToggleKey>("dynamicKey",{ 
  default: () => new ekc.DynamicKeyToggleKey()
});

</script>
<template>
<n-form class="toggle-key-layout" label-placement="top" label-width="auto" require-mark-placement="right-hanging">
    <n-form-item class="toggle-key-target" :label="t('key')">
      <div v-if="dynamic_key_tk.target_keys_location && dynamic_key_tk.target_keys_location.length > 0" class="keyboard no-select" style="height: 54px;">
        <PlainKey v-for="(item,index) in dynamic_key_tk.target_keys_location" :key="index" :width="1" :height="1" :x="index"
      :labels="['Layer '+item.layer.toString(),,,,,,item.id.toString()]"></PlainKey>
      </div>
      <div v-else style="height: 54px; display: flex; align-items: center;">
        <span>* {{ t('common_please_select_key') }}</span>
      </div>
    </n-form-item>
    <n-form-item class="toggle-key-bindings" :label="t('dynamic_key_tk_panel_key_bindings')">
      <div class="keyboard no-select" style="height: 54px;">
        <KeyEditCell v-for="(item,index) in dynamic_key_tk.bindings" :x=index
          v-model:value="dynamic_key_tk.bindings[index]"></KeyEditCell>
      </div>
    </n-form-item>
  </n-form>
</template>

<style scoped>
.toggle-key-layout { height: 100%; display: flex; align-items: flex-start; gap: 24px; }
.toggle-key-layout :deep(.n-form-item) { margin-bottom: 0; }
.toggle-key-target, .toggle-key-bindings { flex: 0 0 auto; }
</style>
