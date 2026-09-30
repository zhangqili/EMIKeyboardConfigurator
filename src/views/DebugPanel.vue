<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, inject, type Ref, shallowRef, triggerRef, watch, h } from 'vue'
import { NTag } from 'naive-ui'
import { useI18n } from "vue-i18n";
import type { DataTableColumns } from 'naive-ui'
import * as ekc from 'emi-keyboard-controller';
import KeyEditCell from '@/components/KeyEditCell.vue';
import ActiveKeysMonitor from '@/components/ActiveKeysMonitor.vue';
import OsKeyMonitor from '@/components/OsKeyMonitor.vue';

const { t } = useI18n();

interface KeyboardContext {
  advancedKeys: Ref<ekc.IAdvancedKey[]>;
  /** 按绝对 id 索引的整张键表：带模拟量的键 + 没有模拟量的数字键。 */
  keys: Ref<ekc.IKey[]>;
}

const { advancedKeys, keys } = inject<KeyboardContext>('keyboardContext')!;

// 手动非响应式获取初始配置，避免 watch 开销
const debugSwitch = ref(false);

const debugEvent = defineModel<ekc.KeyboardKeyEvent>("debugEvent",{ 
  default: () => new ekc.KeyboardKeyEvent()
});

const useKeymap = defineModel<boolean>("useKeymap",{ 
  default: false
});

const props = defineProps<{
    controller: ekc.KeyboardController;
}>();

async function handleChange(value: boolean) {
    if (value) {
        // 新协议下 Debug 为订阅 + 异步推流，必须先让固件开启 debug 配置位；
        // 全键位轮换由控制器内部背靠背循环驱动（request_debug 启动），不依赖 UI 循环。
        await props.controller.start_debug();
        await props.controller.request_debug();
    } else {
        await props.controller.stop_debug();
    }
}

interface DebugRow {
    id: number;
    state: boolean;
    report_state: boolean;
    /** 只有模拟键（AdvancedKey）才有原始值与归一化值；数字键没有模拟量。 */
    raw?: number;
    value?: number;
}

function toDebugRow(key: ekc.IKey, id: number): DebugRow {
    if (ekc.isAdvancedKey(key)) {
        return { id, state: key.state, report_state: key.report_state, raw: key.raw, value: key.value };
    }
    return { id, state: key.state, report_state: key.report_state };
}

const EMPTY_CELL = '—';

// 表格列定义
const columns: DataTableColumns<DebugRow> = [
    { title: t('debug_panel_index'), key: 'id', width: 40 },
    { title: t('debug_panel_state'), key: 'state', width: 40,
        render(row) {
            return h(
                NTag,
                {
                    // 按下时显示绿色(success)，松开时显示灰色(default)
                    type: row.state ? 'success' : 'default',
                    size: 'small',
                    bordered: false,
                    style: { width: '40px', justifyContent: 'center' }
                },
                { default: () => (row.state ? 'ON' : 'OFF') }
            )
        }
    },
    { title: t('debug_panel_report_state'), key: 'report_state', width: 40,
        render(row) {
            return h(
                NTag,
                {
                    type: row.report_state ? 'info' : 'default',
                    size: 'small',
                    bordered: false,
                    style: { width: '40px', justifyContent: 'center' }
                },
                { default: () => (row.report_state ? 'ON' : 'OFF') }
            )
        }
    },
    { title: t('debug_panel_raw'), key: 'raw', width: 100,
        render(row) {
            if (typeof row.raw === 'number') {
                return row.raw.toFixed(2);
            }
            return EMPTY_CELL;
        } },
    { title: t('debug_panel_value'), key: 'value', width: 100,
        render(row) {
            if (typeof row.value === 'number') {
                return row.value.toFixed(3);
            }
            return EMPTY_CELL;
        } },
]

const tableData = shallowRef<DebugRow[]>([]);
const pendingUpdatedKeys = new Set<number>();
let pendingFlushFrame: number | null = null;

function flushDebugData() {
    pendingFlushFrame = null;
    if (pendingUpdatedKeys.size === 0) {
        return;
    }

    triggerRef(advancedKeys);
    triggerRef(keys);
    // 行数与键表不一致（刚连上设备 / 切了 profile）时整体重建，避免稀疏数组落到表格里。
    if (tableData.value.length !== keys.value.length) {
        pendingUpdatedKeys.clear();
        rebuildTableData();
        return;
    }
    const newTableData = [...tableData.value];
    pendingUpdatedKeys.forEach(id => {
        const key = keys.value[id];
        if (key) {
            newTableData[id] = toDebugRow(key, id);
        }
    });
    pendingUpdatedKeys.clear();
    tableData.value = newTableData;
}

const handleDebugDataUpdated = (event: Event) => {
    const customEvent = event as CustomEvent;
    // 解构出当前数据包实际更新的按键数组
    const updatedKeys = customEvent.detail.updated_keys as number[];
    updatedKeys.forEach(id => pendingUpdatedKeys.add(id));
    if (pendingFlushFrame === null) {
        pendingFlushFrame = requestAnimationFrame(flushDebugData);
    }
};

onMounted(() => {
    rebuildTableData();
    props.controller.addEventListener('updateDebugData', handleDebugDataUpdated);
});

function rebuildTableData() {
    tableData.value = keys.value.map((key, id) => toDebugRow(key, id));
}

// 只在键表规模变化时整体重建；调试推流期间由 flushDebugData 增量刷新，避免每帧重建 72 行。
watch(() => keys.value.length, rebuildTableData);

onBeforeUnmount(() => {
    props.controller.stop_debug();
    if (pendingFlushFrame !== null) {
        cancelAnimationFrame(pendingFlushFrame);
        pendingFlushFrame = null;
    }
    pendingUpdatedKeys.clear();
    props.controller.removeEventListener('updateDebugData', handleDebugDataUpdated);
});

function emitCustomEvent()
{
    props.controller.emit(debugEvent.value, useKeymap.value)
}

</script>
<template>
    <n-card style="height: 100%;" content-style="flex: 1; display: flex; flex-direction: column; overflow: hidden;">
        <n-split direction="horizontal" :default-size="0.3" style="flex: 1; min-height: 0;">
          
          <template #1>
            <n-scrollbar style="height: 100%; padding-right: 16px;">
              <n-form label-placement="left":label-width="80" require-mark-placement="right-hanging">
                <n-form-item :label="t('debug_panel_enable_debug')">
                  <n-switch v-model:value="debugSwitch" @update:value="handleChange"></n-switch>
                </n-form-item>
                <n-form-item :label="t('key_id')">
                  <n-flex :align="'center'">
                      <n-input-number v-model:value="debugEvent.key_id"></n-input-number>
                  </n-flex>
                </n-form-item>
                <n-form-item :label="t('key')">
                  <n-flex :align="'center'">
                      <n-input-number v-model:value="debugEvent.keycode"></n-input-number>
                      <div class="keyboard no-select" style="height: 54px; width: 54px;">
                          <KeyEditCell :x="0" v-model:value="debugEvent.keycode"></KeyEditCell>
                      </div>
                  </n-flex>
                </n-form-item>
                <n-form-item :label="t('debug_panel_key_event')">                    
                  <n-select 
                    v-model:value="debugEvent.event"
                    :options="[{ label: t('key_press'), value: 3 }, { label: t('key_release'), value: 1 }]"
                    style="width: 320px;"
                  />
                </n-form-item>
                <n-form-item :label="t('debug_panel_others')">
                  <n-flex>
                  <n-checkbox v-model:checked="debugEvent.is_virtual">
                      {{ t('debug_panel_is_virtual') }}
                  </n-checkbox>
                  <n-checkbox v-model:checked="useKeymap">
                      {{ t('debug_panel_use_keymap') }}
                  </n-checkbox>
                  </n-flex>
                </n-form-item>
              </n-form>
              <n-button  type="primary" @click="emitCustomEvent">{{ t('send_event') }}</n-button>
            </n-scrollbar>
          </template>
          
          <template #2>
            <div style="display: flex; flex-direction: column; height: 100%; padding-left: 16px;">
                
                <ActiveKeysMonitor :data="tableData" style="margin-bottom: 4px; flex-shrink: 0;" />
                <OsKeyMonitor style="margin-bottom: 4px; flex-shrink: 0;" />
                
                <n-data-table 
                  :data="tableData" 
                  :columns="columns" 
                  :row-key="(row: DebugRow) => row.id"
                  :bordered="false" 
                  :size="'small'"
                  flex-height
                  style="flex: 1; min-height: 0;"
                />
                
            </div>
          </template>
          
        </n-split>
    </n-card>
</template>

<style scoped>
</style>
