<script setup lang="ts">
import { ref, computed, watch, nextTick, onMounted, onBeforeUnmount } from 'vue';
import { NButton, NIcon, NPopover, NInput, NScrollbar } from 'naive-ui';
import { PlusFilled as PlusIcon, ChevronLeftOutlined as LeftIcon, ChevronRightOutlined as RightIcon } from '@vicons/material';
import WorkspaceTab from './WorkspaceTab.vue';
import { useI18n } from 'vue-i18n';

const { t } = useI18n();
const isPopoverVisible = ref(false);
const searchQuery = ref('');
const tabRowRef = ref<HTMLElement | null>(null);
const tabViewportRef = ref<HTMLElement | null>(null);
const tabListRef = ref<HTMLElement | null>(null);
const addButtonRef = ref<HTMLElement | null>(null);
const hasOverflow = ref(false);
const canScrollLeft = ref(false);
const canScrollRight = ref(false);
let resizeObserver: ResizeObserver | undefined;

const props = defineProps<{
  tabs: any[];
  currentTab: string;
  availableDevices: any[];
}>();

// 注意：这里我们定义 add 事件会传递两个参数 (name, mode)
const emit = defineEmits(['update:currentTab', 'close', 'add', 'reorder']);

const physicalTabCounts = computed(() => {
  const counts = new Map<string, number>();
  for (const tab of props.tabs) {
    if (!tab.isDemo && tab.binding) counts.set(tab.deviceName, (counts.get(tab.deviceName) ?? 0) + 1);
  }
  return counts;
});

// 实时过滤设备列表
const filteredDevices = computed(() => {
  if (!searchQuery.value) return props.availableDevices;
  const lowerQuery = searchQuery.value.toLowerCase();
  return props.availableDevices.filter(d => 
    d.label.toLowerCase().includes(lowerQuery)
  );
});

function handleSelect(key: string, mode: 'authorize' | 'demo') {
  emit('add', key, mode);
  isPopoverVisible.value = false;
  searchQuery.value = ''; // 清空搜索记录
}

const draggedTabIndex = ref<number | null>(null);
let dragLock = false; 
const currentIndex = computed(() => props.tabs.findIndex(tab => tab.id === props.currentTab));

function switchTab(direction: number) {
  const index = currentIndex.value;
  if (index < 0 || draggedTabIndex.value !== null) return;
  const nextIndex = Math.max(0, Math.min(props.tabs.length - 1, index + direction));
  if (nextIndex !== index) emit('update:currentTab', props.tabs[nextIndex].id);
}

function handleWheel(event: WheelEvent) {
  // Preserve browser zoom, horizontal scrolling and the device picker.
  if (event.ctrlKey || event.metaKey || event.altKey || event.shiftKey ||
      isPopoverVisible.value || draggedTabIndex.value !== null ||
      props.tabs.length < 2 || event.deltaY === 0 || Math.abs(event.deltaX) > Math.abs(event.deltaY)) return;

  event.preventDefault();
  switchTab(Math.sign(event.deltaY));
}

function updateScrollState() {
  const viewport = tabViewportRef.value;
  if (!viewport) return;
  canScrollLeft.value = viewport.scrollLeft > 1;
  canScrollRight.value = viewport.scrollLeft + viewport.clientWidth < viewport.scrollWidth - 1;
}

function scrollTabs(direction: number) {
  const viewport = tabViewportRef.value;
  if (!viewport || draggedTabIndex.value !== null) return;
  viewport.scrollBy({ left: direction * viewport.clientWidth * 0.8, behavior: 'smooth' });
}

function revealActiveTab() {
  const viewport = tabViewportRef.value;
  const active = viewport?.querySelector<HTMLElement>('.custom-tab-btn.is-active');
  if (!viewport || !active) return;
  const bounds = viewport.getBoundingClientRect();
  const tabBounds = active.getBoundingClientRect();
  if (tabBounds.left < bounds.left) viewport.scrollLeft += tabBounds.left - bounds.left;
  else if (tabBounds.right > bounds.right) viewport.scrollLeft += tabBounds.right - bounds.right;
  updateScrollState();
}

function updateOverflow() {
  const row = tabRowRef.value;
  const list = tabListRef.value;
  const add = addButtonRef.value;
  if (!row || !list || !add) return;
  // Measure capacity without arrows so showing them cannot keep overflow stuck on.
  hasOverflow.value = list.scrollWidth > row.clientWidth - add.offsetWidth - 6 + 1;
  void nextTick(() => {
    revealActiveTab();
    updateScrollState();
  });
}

watch(() => props.currentTab, revealActiveTab, { flush: 'post' });
watch(() => props.tabs.map(tab => [tab.id, tab.title]), updateOverflow, { flush: 'post' });

onMounted(() => {
  resizeObserver = new ResizeObserver(updateOverflow);
  for (const element of [tabRowRef.value, tabListRef.value, addButtonRef.value]) {
    if (element) resizeObserver.observe(element);
  }
  updateOverflow();
});

onBeforeUnmount(() => {
  resizeObserver?.disconnect();
  document.removeEventListener('dragover', handleGlobalDragOver);
});

function handleDragStart(index: number, event: DragEvent) {
  if (event.dataTransfer) {
    event.dataTransfer.effectAllowed = 'move';
    event.dataTransfer.setData('text/plain', index.toString());
  }
  setTimeout(() => { draggedTabIndex.value = index; }, 0);
  
  document.addEventListener('dragover', handleGlobalDragOver);
}

function handleGlobalDragOver(event: DragEvent) {
  event.preventDefault(); 
  
  if (draggedTabIndex.value === null || dragLock) return;

  const clientX = event.clientX;
  const tabElements = tabListRef.value?.querySelectorAll('.custom-tab-btn');
  if (!tabElements) return;
  let targetIndex = -1;

  tabElements.forEach((el, index) => {
    const rect = el.getBoundingClientRect();
    if (clientX >= rect.left && clientX <= rect.right) {
      targetIndex = index;
    }
  });

  if (targetIndex === -1 && tabElements.length > 0) {
    const lastRect = tabElements[tabElements.length - 1].getBoundingClientRect();
    const firstRect = tabElements[0].getBoundingClientRect();
    
    if (clientX > lastRect.right) targetIndex = props.tabs.length - 1;
    else if (clientX < firstRect.left) targetIndex = 0;
  }

  if (targetIndex !== -1 && targetIndex !== draggedTabIndex.value) {
    emit('reorder', draggedTabIndex.value, targetIndex);
    draggedTabIndex.value = targetIndex;

    dragLock = true;
    setTimeout(() => { dragLock = false; }, 150);
  }
}

function handleDragEnd() {
  draggedTabIndex.value = null; 
  dragLock = false; 
  document.removeEventListener('dragover', handleGlobalDragOver);
}
</script>

<template>
  <div class="tab-bar-layout" @wheel="handleWheel">
    <div ref="tabRowRef" class="tab-bar-row">
      <n-button v-if="hasOverflow" class="tab-nav-btn" circle quaternary :focusable="false"
        :aria-label="t('main_scroll_tabs_left')" :title="t('main_scroll_tabs_left')"
        :disabled="!canScrollLeft || draggedTabIndex !== null" @click="scrollTabs(-1)">
        <template #icon><n-icon><LeftIcon /></n-icon></template>
      </n-button>
      <div ref="tabViewportRef" class="tab-viewport" @scroll="updateScrollState">
        <div ref="tabListRef" class="tab-list-width">
      
          <TransitionGroup name="tab-list" tag="div" class="tab-list-container" :class="{ 'is-dragging-mode': draggedTabIndex !== null }">
            <WorkspaceTab
              v-for="(tab, index) in tabs"
              :key="tab.id"
              :title="tab.title"
              :ordinal="!tab.isDemo && (physicalTabCounts.get(tab.deviceName) ?? 0) > 1 ? tab.binding?.ordinal : undefined"
              :icon="availableDevices.find((d: any) => d.key === tab.deviceName)?.icon"
              :is-active="currentTab === tab.id"
              :is-dragging="draggedTabIndex === index"
              :status="tab.status"
              :closable="tab.isDemo || tab.binding?.present === false"
              :dimmed="!tab.isDemo && tab.binding?.present === false"
              @mousedown="$emit('update:currentTab', tab.id)"
              @select="$emit('update:currentTab', tab.id)"
              @close="$emit('close', tab.id)"
              @dragstart="handleDragStart(index, $event)"
              @dragend="handleDragEnd"
            />

          </TransitionGroup>
        </div>
      </div>
      <n-button v-if="hasOverflow" class="tab-nav-btn" circle quaternary :focusable="false"
        :aria-label="t('main_scroll_tabs_right')" :title="t('main_scroll_tabs_right')"
        :disabled="!canScrollRight || draggedTabIndex !== null" @click="scrollTabs(1)">
        <template #icon><n-icon><RightIcon /></n-icon></template>
      </n-button>
        <div ref="addButtonRef" class="add-btn-wrapper" style="cursor: default;">
          <n-popover 
            placement="bottom-start" 
            trigger="click" 
            :show-arrow="false" 
            style="padding: 0; width: 240px;" 
            v-model:show="isPopoverVisible"
          >
            <template #trigger>
              <n-button circle size="large" quaternary :focusable="false" class="add-tab-btn">
                <template #icon><n-icon><PlusIcon /></n-icon></template>
              </n-button>
            </template>
            
            <div style="padding: 8px; border-bottom: 1px solid var(--n-border-color);">
              <n-input v-model:value="searchQuery" :placeholder="t('search')" size="small" clearable />
            </div>
            
            <n-scrollbar style="max-height: 240px;">
              <n-empty v-if="filteredDevices.length === 0" style="padding: 12px; text-align: center; opacity: 0.5; font-size: 13px;">
              </n-empty>
              
              <div 
                v-else
                v-for="device in filteredDevices" 
                :key="device.key" 
                class="device-menu-item"
              >
                <div class="device-info">
                  <div class="device-icon-wrapper">
                    <component v-if="device.icon" :is="device.icon" />
                  </div>
                  <span class="device-name">{{ device.label }}</span>
                </div>
                
                <div class="device-actions">
                  <n-button size="tiny" type="primary" secondary @click.stop="handleSelect(device.key, 'authorize')">
                    {{ t('authorize') }}
                  </n-button>
                  <n-button size="tiny" secondary @click.stop="handleSelect(device.key, 'demo')">
                    {{ t('demo') }}
                  </n-button>
                </div>
              </div>

            </n-scrollbar>
          </n-popover>
        </div>
    </div>
  </div>
</template>

<style scoped>
/* 保持原有布局样式... */
.tab-bar-layout { flex: 0 0 auto; min-width: 0; padding: 6px 8px; background-color: var(--n-color-embedded); border-bottom: 1px solid var(--n-border-color); }
.tab-bar-row { display: flex; align-items: center; gap: 6px; height: 40px; min-width: 0; }
.tab-viewport { flex: 0 1 auto; min-width: 0; overflow-x: auto; scrollbar-width: none; }
.tab-viewport::-webkit-scrollbar { display: none; }
.tab-list-width { width: max-content; }
.tab-nav-btn { flex: 0 0 32px; width: 32px; height: 32px; }
.tab-list-container { display: flex; align-items: center; height: 40px; }
.add-btn-wrapper { display: flex; align-items: center; flex-shrink: 0; }
.add-tab-btn { width: 32px; height: 32px; }

.tab-list-move, .tab-list-enter-active, .tab-list-leave-active { transition: all 0.35s cubic-bezier(0.25, 1, 0.5, 1); }
.tab-list-enter-from, .tab-list-leave-to { opacity: 0; max-width: 0px !important; min-width: 0px !important; padding-left: 0px !important; padding-right: 0px !important; margin-right: 0px !important; border-width: 0px !important; transform: scale(1); }
.tab-list-container.is-dragging-mode > * { transition: none !important; }
/* 核心改动区：绝对定位悬浮 + 动态 Padding 过渡 */
.device-menu-item {
  position: relative; /* 为按钮的绝对定位提供参考系 */
  display: flex;
  align-items: center;
  padding: 8px 12px;
  color: var(--n-text-color);
  font-size: 14px;
}

.device-menu-item:hover {
  background-color: rgba(128, 128, 128, 0.1);
}

/* 核心改动区：极简 Flex 自适应布局 */
.device-menu-item {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 8px 12px;
  color: var(--n-text-color);
  font-size: 14px;
  cursor: default; /* 提升鼠标悬浮时的交互感 */
}

.device-menu-item:hover {
  background-color: rgba(128, 128, 128, 0.1);
}

/* 文字信息容器 */
.device-info {
  display: flex;
  align-items: center;
  flex: 1;
  min-width: 0; /* 允许 flex 子元素内部截断 */
}

/* 保护图标不被长文字挤压变形 */
.device-icon-wrapper {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 24px;
  margin-right: 8px;
  flex-shrink: 0; 
}

/* 名字过长时显示省略号 */
.device-name {
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

/* 按钮组默认完全隐藏，不占空间 */
.device-actions {
  display: none;
  gap: 6px;
  flex-shrink: 0; /* 绝对保证按钮完整显示，不被长文字挤压 */
  margin-left: 8px; /* 悬浮时，给左侧的省略号留出呼吸空间 */
}

/* 悬浮时瞬间显示按钮，Flexbox 自动计算宽度，多语言完美自适应！ */
.device-menu-item:hover .device-actions {
  display: flex;
}
</style>
