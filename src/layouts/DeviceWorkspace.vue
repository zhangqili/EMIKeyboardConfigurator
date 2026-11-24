<script setup lang="ts">
import { onMounted, onBeforeUnmount, ref, nextTick, computed, h, markRaw, shallowRef, triggerRef, watch, provide, type Component } from "vue";
import { useI18n } from "vue-i18n";
import * as kle from "@ijprest/kle-serial";
import { useMessage, SelectOption, NLayout, NLayoutHeader, NFlex, NButton, NSplit, NScrollbar, NGi, NGrid, NDropdown, NSelect, NColorPicker, NInputNumber, NRadioGroup, NRadioButton, NIcon, NMenu, type LoadingBarProviderInst } from 'naive-ui'
import * as apis from '@/apis/api'
import * as ekc from "emi-keyboard-controller";
import { DynamicKeyToKeyName, keyBindingModifierToString, keyCodeToKeyName, keyCodeToString, KeyConfig, keyModeDisplayMap, rgbModeDisplayMap, rgbToHex, mapDynamicKey, mapBackDynamicKey, LayoutGroup, demoScriptSource } from "@/apis/utils";
import { useMainStore } from "@/store/main"
import { storeToRefs } from "pinia";
import { DebugDataItem, mqjsCompile } from '@/apis/utils';
import type { MenuOption } from 'naive-ui'
import DynamicKeyPanel from "@/views/DynamicKeyPanel.vue";
import RGBPanel from "@/views/RGBPanel.vue";
import PerformancePanel from "@/views/PerformancePanel.vue";
import KeymapPanel from "@/views/KeymapPanel.vue";
import DebugPanel from "@/views/DebugPanel.vue";
import AboutPanel from "@/views/AboutPanel.vue";
import ScriptPanel from "@/views/ScriptPanel.vue";
import MacroPanel from "@/views/MacroPanel.vue";
import OscilloscopePanel from "@/views/OscilloscopePanel.vue";
import ConsolePanel from "@/views/ConsolePanel.vue";
import FirmwarePanel from "@/views/FirmwarePanel.vue";
import StatisticsPanel from "@/views/StatisticsPanel.vue";
import KeyboardRender from "@/components/KeyboardRender.vue";
import NormalKeysCard from "@/components/NormalKeysCard.vue";
import KeySelector from "@/components/KeySelector.vue";
import KeyBadge from "@/components/KeyBadge.vue";
import cloneDeep from "lodash/cloneDeep";
import { setI18nLanguage } from "@/locales/i18n";
import SmoothSpan from '@/components/SmoothSpan.vue';
import SettingsPanel from '@/views/SettingsPanel.vue';
import { PlusFilled as PlusIcon } from '@vicons/material';
import { KeyboardOff as KeyboardOffIcon } from '@vicons/tabler';
import KeyboardRenderToolbar from '@/components/KeyboardRenderToolbar.vue';
import LayoutSubSelector from "@/components/LayoutSubSelector.vue";
import { ViewQuiltOutlined } from '@vicons/material'
import { useLayoutOptionsSync } from '@/devices/layoutOptions';
import { buildControllerEntries, mergeMenuEntries, type MenuEntry } from '@/devices/controllerMenu';
import { hasDevicePage, resolveDevicePage } from '@/devices/devicePages';
import { resolveMenuIcon } from '@/devices/deviceMenuIcons';

type SafeController = Omit<ekc.KeyboardController, 'listeners'>;

const props = defineProps<{ 
  deviceName: string;
  controller?: SafeController;
  isDemo?: boolean; 
  devicePresent?: boolean;
}>();

const controller = computed(() => props.controller);
const { t } = useI18n();
const store = useMainStore();
const { themeName, themePrimaryColors, themePrimaryColor, lang } = storeToRefs(store);
const message = useMessage();

const isConnected = ref<boolean>(false);
/** 设备配置是否已成功读取：只有读成功才算连接完成，HID 打开但读取失败时不算。 */
const configLoaded = ref<boolean>(false);
const rgbBaseConfig = ref<ekc.IRGBBaseConfig>(new ekc.RGBBaseConfig());
const dynamicKey = ref<ekc.IDynamicKey>(new ekc.DynamicKey());
const dynamicKeyIndex = ref<number>(-1);
const readmeMarkdown = ref<string>("");
const debugEvent = ref<ekc.KeyboardKeyEvent>({ keycode: 0, event: 3, is_virtual: false, key_id: 0 });
const useKeymap = ref<boolean>(false);
const keyBinding = ref<number>(0);
const firmwareVersion = ref<ekc.FirmwareVersion>({ major: 0, minor: 0, patch: 0, info: "" });
const firmwareFeature = ref(new ekc.Feature());

const scriptSource = ref<string>(demoScriptSource);
const scriptBytecode = ref<Uint8Array>(new Uint8Array());
const selectedProfileIndex = ref<number | undefined>(undefined);
const oscilloscopeSelectedKeys = ref<number[]>([]);
const macros = ref<ekc.IMacroAction[][]>([[]]);
const keyboardConfig = ref<ekc.KeyboardConfig>(new ekc.KeyboardConfig());
// 统计信息属于设备读数，由 StatisticsPanel 通过 v-model 读写。
const statistics = ref<ekc.IStatistics>(new ekc.KeyboardStatistics());
// 统计面板和上方键盘共用范围选择及计数，避免两处显示不同的读数。
const statisticsCountScope = ref<'total' | 'boot'>('total');
const statisticsCounts = computed(() => statisticsCountScope.value === 'boot'
  ? statistics.value.key_counts_since_boot
  : statistics.value.key_counts);

const keyboardKeys = ref<KeyConfig[]>([]);
const advancedKeys = ref<ekc.IAdvancedKey[]>([]);
/** 按绝对 id 索引的整张键表（模拟键 + 数字键），即固件里的 TOTAL_KEY_NUM 键表。 */
const keys = ref<ekc.IKey[]>([]);
const rgbConfigs = ref<ekc.IRGBConfig[]>([]);
const keymap = ref<number[][]>([new Array<number>()]);
const dynamicKeys = ref<ekc.IDynamicKey[]>([]);
const currentLayerIndex = ref<number>(0);
const tabSelection = ref<string | null>("PerformancePanel");
const waitingForUpdate = ref(false);
const savingConfiguration = ref(false);

// 连接 / 读取配置（waitingForUpdate）与保存配置（savingConfiguration）共用本工作区的进度条：
// 多个设备标签页同时挂载，不能用固定在整页顶部的默认 provider。
const loadingBarRef = ref<LoadingBarProviderInst | null>(null);
const deviceBusy = computed(() => waitingForUpdate.value || savingConfiguration.value);
watch(deviceBusy, (busy) => {
  if (busy) loadingBarRef.value?.start();
  else loadingBarRef.value?.finish();
});

provide('keyboardContext', {
  keyboardKeys, advancedKeys, keys, rgbBaseConfig, rgbConfigs, keymap, dynamicKeys, currentLayerIndex, tabSelection, statistics,
  statisticsCountScope, statisticsCounts
});

const latest_version = ref({ major: 0, minor: 1, patch: 0, info: "beta" });

const versionStatusType = computed(() => {
  const current = firmwareVersion.value;
  const target = latest_version.value;
  if (current.major !== target.major || current.minor !== target.minor) return 'error';
  if (current.patch !== target.patch || current.info != target.info) return 'warning';
  return 'success';
});

const isReady = computed(() => isConnected.value &&
  configLoaded.value &&
  !waitingForUpdate.value &&
  !savingConfiguration.value &&
  (versionStatusType.value == 'warning' || versionStatusType.value == 'success'));
const emit = defineEmits(['updateStatus']);
const currentStatus = computed(() => {
  if (!isConnected.value) return 'disconnected';
  if (!configLoaded.value) return 'connected';
  return versionStatusType.value === 'error' ? 'connected' : 'ready';
});
watch(currentStatus, (newVal) => {
  emit('updateStatus', newVal);
}, { immediate: true });

const displayVersion = computed(() => {
  const v = firmwareVersion.value;
  const base = `${v.major}.${v.minor}.${v.patch}`;
  const ver = v.info ? `${base}-${v.info}` : base;
  return ((versionStatusType.value == 'warning' || versionStatusType.value == 'error') && isConnected.value) ? ver + t('need_update') : ver;
});

const splitSize = ref("400px");
const isAutoHeight = ref(true);
const contentRealHeight = ref(400);
const maxSplitSize = computed(() => (contentRealHeight.value + splitBuffer) + 'px');
const isDragging = ref(false);
const enableTransition = ref(false);
const keyboardContentRef = ref<HTMLElement | null>(null);
/** 键盘渲染本体（不含左侧普通按键卡片），分屏高度按它的高度自动计算。 */
const keyboardRenderHostRef = ref<HTMLElement | null>(null);
const selectedKeys = ref<number[]>([]);
let resizeObserver: ResizeObserver | null = null;
const splitBuffer = 4;

const selectionTool = ref<'marquee' | 'swipe'>('swipe');
const booleanMode = ref<'new' | 'toggle' | 'add' | 'subtract'>('toggle');
const keyboardRenderRef = ref<any>(null);
let subscribedController: SafeController | undefined;

const handleUpdateData = (): void => {
  updateData();
  // 设备配置读取完成后，布局选项（分裂退格、分裂空格…）也从设备端恢复。
  void layoutOptions.restore();
};
const handleUpdateDataStart = (): void => { waitingForUpdate.value = true; configLoaded.value = false; };
const handleUpdateDataEnd = (): void => { waitingForUpdate.value = false; configLoaded.value = true; };
const handleUpdateDataError = (event: Event): void => {
  waitingForUpdate.value = false;
  configLoaded.value = false;
  loadingBarRef.value?.error();
  console.error('Failed to load device configuration', (event as CustomEvent).detail?.error);
  message.error(t('main_device_load_failed'));
};
const handleDeviceDisconnected = (): void => {
  isConnected.value = false;
  configLoaded.value = false;
  waitingForUpdate.value = false;
  message.error(t('device_disconnected'));
};

function subscribeController(next: SafeController): void {
  if (subscribedController === next) return;
  if (subscribedController) {
    subscribedController.removeEventListener('updateData', handleUpdateData);
    subscribedController.removeEventListener('updateDataStart', handleUpdateDataStart);
    subscribedController.removeEventListener('updateDataEnd', handleUpdateDataEnd);
    subscribedController.removeEventListener('updateDataError', handleUpdateDataError);
    subscribedController.removeEventListener('deviceDisconnected', handleDeviceDisconnected);
  }
  subscribedController = next;
  next.addEventListener('updateData', handleUpdateData);
  next.addEventListener('updateDataStart', handleUpdateDataStart);
  next.addEventListener('updateDataEnd', handleUpdateDataEnd);
  next.addEventListener('updateDataError', handleUpdateDataError);
  next.addEventListener('deviceDisconnected', handleDeviceDisconnected);
}

onMounted(async () => {
  if (controller.value) {
    if (keyboardContentRef.value) {
      resizeObserver = new ResizeObserver((entries) => {
        for (const entry of entries) {
          const h = entry.contentRect.height;
          contentRealHeight.value = h;
          if (isAutoHeight.value) {
            splitSize.value = (h + splitBuffer) + 'px';
          } else {
            const currentSplitPx = parseFloat(splitSize.value);
            if (currentSplitPx > h + 10) {
              isAutoHeight.value = true;
              splitSize.value = (h + splitBuffer) + 'px';
            }
          }
        }
      });
      resizeObserver.observe(keyboardRenderHostRef.value || keyboardContentRef.value);
    }
  }
});

onBeforeUnmount(() => {
  if (resizeObserver) resizeObserver.disconnect();
  if (subscribedController) {
    subscribedController.removeEventListener('updateData', handleUpdateData);
    subscribedController.removeEventListener('updateDataStart', handleUpdateDataStart);
    subscribedController.removeEventListener('updateDataEnd', handleUpdateDataEnd);
    subscribedController.removeEventListener('updateDataError', handleUpdateDataError);
    subscribedController.removeEventListener('deviceDisconnected', handleDeviceDisconnected);
    subscribedController = undefined;
  }
});

function handleDragEnd() {
  isDragging.value = false;
  const currentPx = parseFloat(splitSize.value);
  if (currentPx >= contentRealHeight.value - 5) {
    isAutoHeight.value = true;
    splitSize.value = maxSplitSize.value;
  } else {
    isAutoHeight.value = false;
  }
}

function handleDragStart() {
  isAutoHeight.value = false;
  isDragging.value = true;
  enableTransition.value = false;
}

function resetToAuto() {
  isAutoHeight.value = true;
  splitSize.value = (contentRealHeight.value + splitBuffer) + 'px';
}

function toggleCollapse() {
  enableTransition.value = true;
  nextTick(() => {
    const currentPx = parseFloat(splitSize.value);
    if (currentPx < 50) resetToAuto();
    else {
      isAutoHeight.value = false;
      splitSize.value = "0px";
    }
    setTimeout(() => { enableTransition.value = false; }, 350);
  });
}

const themeLabelMap = computed(() => ({ dark: t('light'), light: t('dark') } satisfies Record<string, string>));
const themeColorPickerVisible = ref(false);
const themeColorOptions = [
  { light: '#18a058', dark: '#63e2b7' },
  { light: '#2080f0', dark: '#70c0e8' },
  { light: '#7c3aed', dark: '#c2a5f5' },
  { light: '#d03050', dark: '#e88080' },
  { light: '#f0a020', dark: '#f2c97d' },
  { light: '#0891b2', dark: '#63e2e2' },
];

function applyThemeColorOption(option: { light: string; dark: string }) {
  themePrimaryColors.value = { ...option };
  themeColorPickerVisible.value = false;
}

const keyboard_layout = ref({ json: undefined, text: JSON.stringify(kle.Serial.deserialize([]), null, 2) });
var files = ref<{ label: string; value: number }[]>([]);

function renderKeyboardFromJson(json_str: string) {
  var layout = JSON.parse(json_str);
  try {
    const parsedKeyboard = kle.Serial.deserialize(layout);
    updateKeyboard(parsedKeyboard);
  } catch (error) { message.error('Failed to parse keyboard layout'); }
}

function parseLayoutGroup(str: string): LayoutGroup | undefined {
  if (!str) return undefined;
  const [groupStr, optStr] = str.split(',');
  return { groupId: parseInt(groupStr), id: parseInt(optStr) };
}

function updateKeyboard(value: kle.Keyboard) {
  value.keys.forEach((key: kle.Key) => {
    for (const prop in key) {
      if (typeof (key as any)[prop] === "number" && !isNaN((key as any)[prop])) {
        (key as any)[prop] = parseFloat((key as any)[prop].toFixed(6));
      }
    }
  });
  keyboard_layout.value.text = JSON.stringify(value, null, 2);
  keyboardKeys.value = value.keys.map((k, i) => ({
    ...k,
    id: (Number.isNaN(parseInt(k.labels[0])) ? i : parseInt(k.labels[0])),
    layoutGroup: parseLayoutGroup(k.labels[8])
  }));
}

watch(() => props.deviceName, async (newName) => {
  if (!newName || !controller.value) return;
  if (isConnected.value) {
    await controller.value.disconnect();
    isConnected.value = false;
  }
  var layout_json: string = await controller.value.get_layout_json();
  oscilloscopeSelectedKeys.value.length = 0;
  await getController();
  renderKeyboardFromJson(layout_json);
  subscribeController(controller.value);
}, { immediate: true });

watch(() => props.devicePresent, present => {
  if (present === false) {
    isConnected.value = false;
    configLoaded.value = false;
    waitingForUpdate.value = false;
  }
});

async function connect_device() {
    if (!controller.value || props.isDemo || props.devicePresent === false) return false;
    var d = await controller.value.detect();
    if (d.length > 0) return await controller.value.connect(d[0]);
    else return false;
}

async function connectCommand() {
  if (!controller.value || savingConfiguration.value || waitingForUpdate.value) return;
  if (isConnected.value && configLoaded.value) {
    await controller.value.disconnect();
    isConnected.value = false;
    configLoaded.value = false;
    waitingForUpdate.value = false;
  } else {
    // 只开了 HID 但配置没读成功（版本不支持 / 无响应）时先断开，再重新走一遍连接。
    if (isConnected.value) {
      await controller.value.disconnect();
      isConnected.value = false;
    }
    configLoaded.value = false;
    waitingForUpdate.value = true;
    try {
      const result = await connect_device();
      isConnected.value = result;
      if (result) {
        message.success(t('main_found_device'));
      } else {
        waitingForUpdate.value = false;
        loadingBarRef.value?.error();
        message.error(t('main_device_not_found'));
      }
    } catch (error) {
      waitingForUpdate.value = false;
      loadingBarRef.value?.error();
      message.error(t('main_device_not_found'));
      console.error('Failed to connect device', error);
    }
  }
}

async function applyCommand() {
  if (!controller.value || !isReady.value) return;
  savingConfiguration.value = true;
  try {
    const argsString = "--no-column -m32";
    const { bytecode } = await mqjsCompile(scriptSource.value, argsString);
    scriptBytecode.value = bytecode;
    triggerRef(scriptBytecode);
    await controller.value.set_config(keyboardConfig.value);
    await controller.value.set_advanced_keys(advancedKeys.value);
    await controller.value.set_rgb_base_config(rgbBaseConfig.value);
    if (keymap.value != undefined) await controller.value.set_keymap(keymap.value);
    await controller.value.set_rgb_configs(rgbConfigs.value);
    await controller.value.set_dynamic_keys(dynamicKeys.value);
    await controller.value.set_macros(macros.value);
    await controller.value.set_script_source(scriptSource.value);
    await controller.value.set_script_bytecode(scriptBytecode.value);
    await controller.value.save();
  } catch (error) {
    loadingBarRef.value?.error();
    message.error(t('main_device_save_failed'));
    console.error('Failed to save device configuration', error);
  } finally {
    savingConfiguration.value = false;
  }
}

async function getController() {
  if (!controller.value) return;
  keyboardConfig.value = await controller.value.get_config();
  advancedKeys.value = await controller.value.get_advanced_keys();
  keymap.value = await controller.value.get_keymap();
  keys.value = controller.value.get_keys();
  rgbBaseConfig.value = await controller.value.get_rgb_base_config();
  rgbConfigs.value = await controller.value.get_rgb_configs();
  dynamicKeys.value = await controller.value.get_dynamic_keys();
  firmwareVersion.value = await controller.value.get_firmware_version();
  macros.value = await controller.value.get_macros();
  selectedProfileIndex.value = await controller.value.get_profile_index();
  const cnofig_file_num = await controller.value.get_profile_num();
  layoutLabels.value = await controller.value.get_layout_labels();
  readmeMarkdown.value = await controller.value.get_readme_markdown();
  firmwareFeature.value = await controller.value.get_feature();

  files.value.length = 0;
  for (let index = 0; index < cnofig_file_num; index++) {
    files.value.push({ label: t("main_tabs_profile") + ' ' + index.toString(), value: index });
  }
  currentLayerIndex.value = 0;
  triggerRef(keymap);
  triggerRef(rgbConfigs);

}

function updateData() {
  if (!controller.value) return;
  if (keymap.value != undefined) mapBackDynamicKey(keymap.value, dynamicKeys.value);
  selectedProfileIndex.value = controller.value.get_profile_index();
  macros.value = controller.value.get_macros();
  scriptSource.value = controller.value.get_script_source();
  // 键表在 reload 后重排（模拟键已换成新对象、数字键数量可能变化），重新取一次引用并触发刷新。
  keys.value = controller.value.get_keys();
  triggerRef(advancedKeys); triggerRef(keymap); triggerRef(rgbBaseConfig);
  triggerRef(keys);
  triggerRef(rgbConfigs); triggerRef(dynamicKeys); triggerRef(selectedProfileIndex);
  triggerRef(macros); triggerRef(firmwareVersion);
}

async function handleUpdateFileValue(_value: string, option: SelectOption) {
  if (!controller.value || !isReady.value) return;
  waitingForUpdate.value = true;
  try {
    await controller.value.set_profile_index(option.value as number);
  } catch (error) {
    waitingForUpdate.value = false;
    loadingBarRef.value?.error();
    message.error(t('main_device_load_failed'));
    console.error('Failed to switch profile', error);
  }
}

function applyToAllKeys() {
  // 全部键位 = 高级键 + 不在键盘布局里的普通按键，也就是 keymap 的完整长度
  const totalKeys = keymap.value?.[currentLayerIndex.value]?.length ?? advancedKeys.value.length;
  for (let index = 0; index < totalKeys; index++) {
    applyToPressedKey(index);
  }
}

/** 键盘事件里附带的当前层与绑定，扩展页据此决定怎么处理点击。 */
function currentKeyEvent(index: number): ekc.DevicePageKeyEvent {
  return {
    id: index,
    layer: currentLayerIndex.value,
    binding: keymap.value?.[currentLayerIndex.value]?.[index] ?? 0,
  };
}

function applyToPressedKey(index: number) {
  // 扩展页通过注册的钩子接管键盘点击，内置面板继续走下面的 switch。
  if (isExtensionPage.value) {
    pageHooks.value?.onKeyPress?.(currentKeyEvent(index));
    return;
  }
  let id = index;
  switch (tabSelection.value) {
    case "KeymapPanel":
      if (keymap.value != undefined) keymap.value[currentLayerIndex.value][id] = keyBinding.value;
      break;
    case "DynamicKeyPanel":
      if (dynamicKey.value.type != ekc.DynamicKeyType.DynamicKeyNone) {
        switch (dynamicKey.value.type) {
          case ekc.DynamicKeyType.DynamicKeyMutex:
            var dynamic_key_mutex = dynamicKey.value as ekc.DynamicKeyMutex;
            if (keymap.value != undefined) {
              if (dynamic_key_mutex.target_keys_location.length == 0) {
                dynamic_key_mutex.is_key2_primary = false;
                const binding = keymap.value[currentLayerIndex.value][id];
                dynamic_key_mutex.target_keys_location[0] = { layer: currentLayerIndex.value, id: id };
                keymap.value[currentLayerIndex.value][id] = ((ekc.Keycode.DynamicKey & 0xFF) | ((dynamicKeyIndex.value & 0xFF) << 8));
                dynamic_key_mutex.set_primary_binding(binding);
                dynamicKey.value = dynamic_key_mutex;
              } else if (dynamic_key_mutex.target_keys_location.length == 1) {
                dynamic_key_mutex.is_key2_primary = true;
                const binding = keymap.value[currentLayerIndex.value][id];
                dynamic_key_mutex.target_keys_location[1] = { layer: currentLayerIndex.value, id: id };
                keymap.value[currentLayerIndex.value][id] = ((ekc.Keycode.DynamicKey & 0xFF) | ((dynamicKeyIndex.value & 0xFF) << 8));
                dynamic_key_mutex.set_primary_binding(binding);
                dynamicKey.value = dynamic_key_mutex;
              } else {
                if (dynamic_key_mutex.is_key2_primary) {
                  const last_binding = dynamicKey.value.get_primary_binding();
                  keymap.value[dynamicKey.value.target_keys_location[1].layer][dynamicKey.value.target_keys_location[1].id] = last_binding;
                  const binding = keymap.value[currentLayerIndex.value][id];
                  dynamicKey.value.target_keys_location[1] = { layer: currentLayerIndex.value, id: id };
                  keymap.value[currentLayerIndex.value][id] = ((ekc.Keycode.DynamicKey & 0xFF) | ((dynamicKeyIndex.value & 0xFF) << 8));
                  dynamicKey.value.set_primary_binding(binding);
                } else {
                  const last_binding = dynamicKey.value.get_primary_binding();
                  keymap.value[dynamicKey.value.target_keys_location[0].layer][dynamicKey.value.target_keys_location[0].id] = last_binding;
                  const binding = keymap.value[currentLayerIndex.value][id];
                  dynamicKey.value.target_keys_location[0] = { layer: currentLayerIndex.value, id: id };
                  keymap.value[currentLayerIndex.value][id] = ((ekc.Keycode.DynamicKey & 0xFF) | ((dynamicKeyIndex.value & 0xFF) << 8));
                  dynamicKey.value.set_primary_binding(binding);
                }
              }
              dynamicKeys.value[dynamicKeyIndex.value] = dynamicKey.value;
              triggerRef(dynamicKey); mapDynamicKey(keymap.value, dynamicKeys.value);
            }
            break;
          default:
            if (keymap.value != undefined) {
              if (dynamicKey.value.target_keys_location.length == 0) {
                const binding = keymap.value[currentLayerIndex.value][id];
                dynamicKey.value.target_keys_location[0] = { layer: currentLayerIndex.value, id: id };
                keymap.value[currentLayerIndex.value][id] = ((ekc.Keycode.DynamicKey & 0xFF) | ((dynamicKeyIndex.value & 0xFF) << 8));
                dynamicKey.value.set_primary_binding(binding);
              } else {
                const last_binding = dynamicKey.value.get_primary_binding();
                keymap.value[dynamicKey.value.target_keys_location[0].layer][dynamicKey.value.target_keys_location[0].id] = last_binding;
                const binding = keymap.value[currentLayerIndex.value][id];
                dynamicKey.value.target_keys_location[0] = { layer: currentLayerIndex.value, id: id };
                keymap.value[currentLayerIndex.value][id] = ((ekc.Keycode.DynamicKey & 0xFF) | ((dynamicKeyIndex.value & 0xFF) << 8));
                dynamicKey.value.set_primary_binding(binding);
              }
              dynamicKeys.value[dynamicKeyIndex.value] = dynamicKey.value;
              mapDynamicKey(keymap.value, dynamicKeys.value);
            }
            break;
        }
      }
      break;
    case "DebugPanel":
      if (controller.value) {
        debugEvent.value.key_id = id;
        debugEvent.value.event = 3;
        controller.value.emit(debugEvent.value, useKeymap.value);
      }
      break;
    case "OscilloscopePanel":
      // 点击已选中的按键时取消选择，未选中则加入（最多同时分析 4 个按键）
      if (oscilloscopeSelectedKeys.value.includes(id)) {
        oscilloscopeSelectedKeys.value = oscilloscopeSelectedKeys.value.filter(k => k !== id);
      } else {
        const currentKeys = [...oscilloscopeSelectedKeys.value];
        if (currentKeys.length < 4) currentKeys.push(id); 
        oscilloscopeSelectedKeys.value = currentKeys;
      }
      break;
    default: break;
  }
}

function applyToReleasedKey(index: number) {
  if (isExtensionPage.value) {
    pageHooks.value?.onKeyRelease?.(currentKeyEvent(index));
    return;
  }
  let id = index;
  switch (tabSelection.value) {
    case "DebugPanel":
      if (controller.value) {
        debugEvent.value.key_id = id;
        debugEvent.value.event = 1;
        controller.value.emit(debugEvent.value, useKeymap.value);
      }
      break;
    default: break;
  }
}

interface IConfig { device: string; advancedKeys: ekc.IAdvancedKey[]; rgbBaseConfig: ekc.IRGBBaseConfig; keymap: number[][]; rgbConfigs: ekc.IRGBConfig[]; dynamicKeys: ekc.IDynamicKey[]; }

async function loadDefaultConfig() {
  if (!controller.value) return;
  controller.value.reset_to_default();
  advancedKeys.value = await controller.value.get_advanced_keys();
  keymap.value = await controller.value.get_keymap();
  keys.value = controller.value.get_keys();
  rgbConfigs.value = await controller.value.get_rgb_configs();
  dynamicKeys.value = await controller.value.get_dynamic_keys();
}

async function importConfig() {
  if (!(window as any).showOpenFilePicker) return;
  try {
    const [fileHandle] = await (window as any).showOpenFilePicker({ types: [{ description: "JSON Files", accept: { "application/json": [".json"] } }], multiple: false });
    const file = await fileHandle.getFile();
    const configData = JSON.parse(await file.text()) as IConfig;
    
    if (props.deviceName == configData.device) {
      advancedKeys.value.forEach((item, index) => {
        const importedKey = configData.advancedKeys[index];
        if (importedKey) {
          advancedKeys.value[index] = ekc.normalizeAdvancedKey(importedKey as any);
        }
      });
      if (keymap.value != undefined) {
        keymap.value = keymap.value.map((item, index) => item.map((item1, index1) => configData.keymap[index][index1]));
      }
      rgbBaseConfig.value = configData.rgbBaseConfig;
      rgbConfigs.value.forEach((item, index) => { rgbConfigs.value[index] = configData.rgbConfigs[index]; });
      dynamicKeys.value.forEach((item, index) => { dynamicKeys.value[index] = configData.dynamicKeys[index]; });
      // 导入把高级键换成了新对象，键表视图要跟着重建（get_keys 会顺带重排 id）。
      if (controller.value) keys.value = controller.value.get_keys();
      mapDynamicKey(keymap.value, dynamicKeys.value);
    } else {
      message.error(t('main_device_mistatch')); return;
    }
    message.success(t('main_import_success'));
  } catch (error) { message.error(t('main_import_failed')); console.error(error); }
}

async function exportConfig() {
  const jsonStr = JSON.stringify({
    device: props.deviceName,
    advancedKeys: advancedKeys.value, keymap: keymap.value, rgbBaseConfig: rgbBaseConfig.value,
    rgbConfigs: rgbConfigs.value, dynamicKeys: dynamicKeys.value,
  }, null, 2);
  const blob = new Blob([jsonStr], { type: "application/json" });

  if ((window as any).showSaveFilePicker) {
    try {
      const handle = await (window as any).showSaveFilePicker({ suggestedName: "keyboard-config.json", types: [{ description: "JSON Files", accept: { "application/json": [".json"] } }] });
      const writable = await handle.createWritable();
      await writable.write(blob); await writable.close();
      message.success("Profile exported.");
    } catch (error) { console.error(error); }
  }
}

const advanced_options = computed(() => [
  { label: t('toolbar_device_flash_configuration'), key: 'flash config' },
  { label: t('toolbar_device_reset'), key: 'system reset' },
  { label: t('toolbar_device_factory_reset'), key: 'factory reset' }
]);
const language_options = computed(() => [{ label: 'English', value: 'en' }, { label: '简体中文', value: 'zh' }]);

/**
 * 内置面板的排序权重：控制器扩展项缺省 1000，正好排在内置设备面板之后、
 * Console/Settings/About 这些通用面板之前。
 */
const BUILTIN_ORDER: Record<string, number> = {
  PerformancePanel: 100,
  KeymapPanel: 200,
  RGBPanel: 300,
  DynamicKeyPanel: 400,
  MacroPanel: 500,
  ScriptPanel: 600,
  DebugPanel: 700,
  OscilloscopePanel: 800,
  StatisticsPanel: 900,
  ConsolePanel: 2000,
  SettingsPanel: 2100,
  FirmwarePanel: 2200,
  AboutPanel: 2300,
};

/** 控制器只能读这份快照：菜单是 computed，只有快照变化才会重算。 */
const menuContext = computed<ekc.ControllerMenuContext>(() => ({
  connected: isConnected.value,
  configLoaded: configLoaded.value,
  ready: isReady.value,
  feature: firmwareFeature.value || new ekc.Feature(),
  firmwareVersion: firmwareVersion.value,
  locale: lang.value,
}));

const builtinMenuEntries = computed<MenuEntry[]>(() => {
  const entries: MenuEntry[] = [];
  const push = (key: string, label: string) => {
    entries.push({ key, label, order: BUILTIN_ORDER[key] ?? 1000, kind: 'page' });
  };
  const f = firmwareFeature.value || new ekc.Feature();
  if (f.advanced_key_flag) push('PerformancePanel', t('main_tabs_performance'));
  push('KeymapPanel', t('main_tabs_keymap'));
  if ((rgbBaseConfig.value || rgbConfigs.value.length > 0) && f.rgb_flag == true) push('RGBPanel', t('main_tabs_rgb'));
  if (dynamicKeys.value.length != 0) push('DynamicKeyPanel', t('main_tabs_dynamic_key'));
  if (macros.value.length != 0 && macros.value[0]?.length > 0) push('MacroPanel', t('main_tabs_macro'));
  if (f.script_level != ekc.ScriptLevel.Disable) push('ScriptPanel', t('main_tabs_script'));
  if (f.advanced_key_flag) {
    push('DebugPanel', t('main_tabs_debug'));
    push('OscilloscopePanel', t('main_tabs_oscilloscope'));
  }
  if (f.statistics_flag) push('StatisticsPanel', t('main_tabs_statistics'));
  push('ConsolePanel', t('main_tabs_console'));
  push('SettingsPanel', t('main_tabs_settings'));
  if (f.bootloader.enable) push('FirmwarePanel', t('main_firmware'));
  push('AboutPanel', t('main_tabs_about'));
  return entries;
});

/**
 * 控制器为此型号声明的扩展页面/动作（同步纯数据）。
 * 对旧产物做特性探测，避免 dist 未重建时整个工作区崩掉。
 */
const controllerMenuItems = computed<readonly ekc.ControllerMenuItem[]>(() => {
  const get = controller.value?.get_menu_items;
  return typeof get === 'function' ? controller.value!.get_menu_items() : [];
});

const menuEntries = computed(() => mergeMenuEntries(
  builtinMenuEntries.value,
  buildControllerEntries({
    items: controllerMenuItems.value,
    context: menuContext.value,
    hasPage: hasDevicePage,
    translate: key => t(key),
  }),
));

const menuOptions = computed<MenuOption[]>(() => menuEntries.value
  .filter(entry => entry.kind === 'page')
  .map(entry => ({ label: entry.label, key: entry.key, icon: resolveMenuIcon(entry.icon) })));

/**
 * 当前宿主只渲染 `kind: 'page'`：动作项（`kind: 'action'`）还没有合适的落点
 * （header 下拉尚未接线）。这里对每个动作只告警一次，避免控制器"声明了却没反应"。
 */
const warnedActions = new Set<string>();
watch(menuEntries, entries => {
  for (const entry of entries) {
    if (entry.kind !== 'action' || warnedActions.has(entry.key)) continue;
    warnedActions.add(entry.key);
    console.warn(`[controller-menu] 当前配置器版本还不支持控制器动作项，已忽略: ${entry.key}`);
  }
});

// ---- 控制器扩展页的宿主能力 ----

/** 当前扩展页注册的键盘交互钩子（页面切换时由宿主清理）。 */
const pageHooks = shallowRef<ekc.DevicePageHooks | undefined>();

/**
 * 传给扩展页的全部宿主能力。
 * 组件按值传入：页面是预编译产物，只有拿到宿主同一份实例才能保证 naive-ui 主题、
 * Vue 单实例与 provide/inject 正常。
 */
const pageContext = computed<ekc.DevicePageContext>(() => ({
  locale: lang,
  state: {
    keymap, advancedKeys, keys, dynamicKeys, rgbConfigs,
    currentLayerIndex, selectedKeys, isConnected, isReady,
  },
  ui: { KeyboardRender, KeySelector, KeyBadge },
  utils: {
    keyCodeToString,
    dynamicKeyTypeToKeyName: type => DynamicKeyToKeyName[type as ekc.DynamicKeyType] ?? '',
    rgbToHex,
  },
  t: (key, params) => (params ? t(key, params) : t(key)),
  message: {
    info: text => message.info(text),
    success: text => message.success(text),
    warning: text => message.warning(text),
    error: text => message.error(text),
  },
  setHooks: hooks => { pageHooks.value = hooks ? markRaw(hooks) : undefined; },
}));

/** 扩展页只接收 DevicePageProps：内置面板那包 v-model 不能落到第三方页面根元素上。 */
const extensionPageProps = computed(() => ({
  controller: controller.value!,
  deviceName: props.deviceName,
  isDemo: props.isDemo,
  ctx: pageContext.value,
}));

watch(menuOptions, (newOpts) => {
  const currentTabExists = newOpts.some(opt => opt.key === tabSelection.value);
  if (!currentTabExists && newOpts.length > 0) tabSelection.value = newOpts[0].key as string;
});

function handleAdvancedMenu(key: string | number) {
  if (!controller.value) return;
  if (isConnected.value) {
    switch (key) {
      case advanced_options.value[0].key: controller.value.flash(); break;
      case advanced_options.value[1].key: controller.value.system_reset(); break;
      case advanced_options.value[2].key: controller.value.factory_reset(); break;
    }
  }
}

function handleLanguageMenu(key: string) { setI18nLanguage(key); }

const layers = computed(() => {
  if (keymap.value != undefined) return keymap.value.map((item, index) => ({ value: index, label: 'layer ' + index.toString() }));
});

/**
 * 内置面板注册表。键与菜单项的值一致；控制器扩展页不在这里，
 * 由 @/devices/devicePages 的白名单注册表解析（未注册即视为不存在）。
 */
const BUILTIN_PANELS: Record<string, Component> = {
  PerformancePanel,
  KeymapPanel,
  RGBPanel,
  DynamicKeyPanel,
  DebugPanel,
  SettingsPanel,
  OscilloscopePanel,
  StatisticsPanel,
  ConsolePanel,
  MacroPanel,
  ScriptPanel,
  FirmwarePanel,
  AboutPanel,
};

const currentPanel = computed(() => {
  const key = tabSelection.value;
  if (!key) return null;
  return BUILTIN_PANELS[key] ?? resolveDevicePage(key) ?? null;
});

/** 当前显示的是控制器扩展页（内置面板继续用原来那一整包 v-model props）。 */
const isExtensionPage = computed(() => !!tabSelection.value
  && !(tabSelection.value in BUILTIN_PANELS)
  && currentPanel.value !== null);

// 离开扩展页时清理它注册的键盘钩子；扩展页之间切换时由新页面的 setHooks 覆盖。
watch(isExtensionPage, extension => { if (!extension) pageHooks.value = undefined; });

function handleThemeUpdate() { themeName.value = themeName.value === 'dark' ? 'light' : 'dark'; }

let layoutLabels = ref<Array<Array<string>> | undefined>([[]]);
const selectedIndices = ref<number[]>([]);

watch(layoutLabels, (newLabels) => {
  if (newLabels) {
    selectedIndices.value = new Array(newLabels.length).fill(0);
  }
}, { immediate: true });

// 布局选项（分裂退格、分裂空格…）存在设备端：连接后恢复，用户改动时写回。
const layoutOptions = useLayoutOptionsSync({ labels: layoutLabels, indices: selectedIndices, controller });

const displayLayerPage = computed({
  get: () => currentLayerIndex.value + 1,
  set: (val: number) => { 
    currentLayerIndex.value = val - 1; 
  }
});

const totalLayers = computed(() => {
  return keymap.value ? keymap.value.length : 1;
});

function handleLayerWheel(event: WheelEvent) {
  if (event.ctrlKey || event.metaKey || event.altKey || event.shiftKey ||
      totalLayers.value < 2 || event.deltaY === 0 || Math.abs(event.deltaX) > Math.abs(event.deltaY)) return;

  event.preventDefault();
  event.stopPropagation();
  displayLayerPage.value = Math.max(1, Math.min(totalLayers.value,
    displayLayerPage.value + Math.sign(event.deltaY)));
}

const selectionMode = computed(() => {
  // 扩展页自己声明选择模式（'multiple' 时显示框选工具条）。
  if (isExtensionPage.value) return pageHooks.value?.selectionMode ?? 'none';
  switch (tabSelection.value) {
    case "PerformancePanel":
      return 'multiple';
    case "RGBPanel":
      return 'multiple';
    case "KeymapPanel":
      return 'none';
    case "DynamicKeyPanel":
      return 'none';
    case "DebugPanel":
      return 'none';
    case "OscilloscopePanel":
      return 'none';
    default: break;
  }
  return 'none';
});
</script>

<template>
  <n-layout style="display: flex; flex-direction: column;  height: 100%; width: 100%;">
    <n-loading-bar-provider
      ref="loadingBarRef"
      :to="false"
      container-style="position: absolute; z-index: 10;" />
    <n-layout-header class="header" bordered>
      <n-flex justify="space-between" :align="'center'" style="width: 100%;">
  
        <n-flex :align="'center'" :wrap="false">

          <n-button 
            @click="connectCommand" 
            :disabled="(!isConnected && (!controller || props.devicePresent === false)) || isDemo || savingConfiguration || waitingForUpdate"
            :type="isConnected && configLoaded ? 'error' : 'primary'" 
            :secondary="isConnected && configLoaded"
            style="transition: all 0.3s;"
          >
            <SmoothSpan :text="isDemo ? t('demo_mode', '演示模式') : (isConnected && configLoaded ? t('toolbar_disconnect') : t('toolbar_connect'))" />
          </n-button>
        
          <n-button @click="applyCommand" :disabled="!isReady">
            {{ t('toolbar_apply') }}
          </n-button>
          <n-button  v-if="files.length > 0" @click="controller?.flash();" :disabled="!isReady">
            {{ t('toolbar_device_flash_configuration') }}
          </n-button>        
          <n-button tertiary :focusable="false" :type="versionStatusType">
            {{ displayVersion }}
          </n-button>
        </n-flex>
      
        <n-flex :align="'center'">
          <n-color-picker
            v-model:value="themePrimaryColor"
            v-model:show="themeColorPickerVisible"
            placement="bottom-end"
            :show-alpha="false"
            :modes="['hex']"
          >
            <template #trigger="{ value, onClick, ref: triggerRef }">
              <n-button
                :ref="triggerRef"
                circle
                quaternary
                :title="t('toolbar_theme_color')"
                :aria-label="t('toolbar_theme_color')"
                @click="onClick"
              >
                <span class="theme-color-swatch" :style="{ backgroundColor: value || themePrimaryColor }" />
              </n-button>
            </template>
            <template #action>
              <div class="theme-color-options">
                <button
                  v-for="option in themeColorOptions"
                  :key="`${option.light}-${option.dark}`"
                  class="theme-color-option"
                  :class="{ 'is-active': option.light === themePrimaryColors.light && option.dark === themePrimaryColors.dark }"
                  :title="`${t('light')}: ${option.light} · ${t('dark')}: ${option.dark}`"
                  type="button"
                  @click="applyThemeColorOption(option)"
                >
                  <span :style="{ backgroundColor: option.light }" />
                  <span :style="{ backgroundColor: option.dark }" />
                </button>
              </div>
            </template>
          </n-color-picker>
          <n-button @click="handleThemeUpdate">
            {{ themeLabelMap[themeName as 'light' | 'dark'] }}
          </n-button>
          <n-select 
            @update:value="handleLanguageMenu" 
            style="width: 110px;" 
            v-model:value="lang" 
            :options="language_options" 
          />
        </n-flex>

      </n-flex>
    </n-layout-header>

    <n-layout v-if="controller" has-sider class="main-body">
      <n-layout-sider class="device-sidebar" bordered :width="lang === 'zh' ? 200 : 200" style="flex-shrink: 0;" content-style="display: flex; flex-direction: column; height: 100%; transition: width 0.3s ease;">
        <div style="flex-shrink: 0; padding: 8px;">
          <n-select v-if="files.length > 1"
            style="font-size: 14px;
            margin-bottom: 8px;"
            size="large"
            :placeholder="t('main_tabs_profile')"
            @update:value="handleUpdateFileValue"
            v-model:value="selectedProfileIndex"
            v-model:options="files"
            :disabled="waitingForUpdate || !isReady"/>

          <n-grid :cols="3" :x-gap="4" style="">
            <n-gi><n-button size="tiny" block @click="loadDefaultConfig">{{ t('default') }}</n-button></n-gi>
            <n-gi><n-button size="tiny" block @click="importConfig">{{ t('import') }}</n-button></n-gi>
            <n-gi><n-button size="tiny" block @click="exportConfig">{{ t('export') }}</n-button></n-gi>
          </n-grid>
        </div>

        <n-scrollbar style="flex: 1; min-height: 0;" content-style="padding-bottom: 12px">
          <n-menu 
            class="device-navigation"
            :options="menuOptions" 
            v-model:value="tabSelection" 
          />
        </n-scrollbar>
      </n-layout-sider>

      <n-layout-content content-style="display: flex; flex-direction: column; height: 100%; overflow: hidden;">
        <n-split direction="vertical" v-model:size="splitSize" :min="0" :max="maxSplitSize" :pane1-style="{
          overflow: 'hidden',
          transition: (!isDragging && enableTransition) ? 'flex-basis 0.3s cubic-bezier(0.4, 0, 0.2, 1)' : 'none'
        }" @drag-start="handleDragStart" @drag-end="handleDragEnd" :resize-trigger-size="36">
          <template #1>
            <div style="height: 100%; position: relative; display: flex; flex-direction: column;">
              <div v-show="isDragging" style="position: absolute; inset: 0; z-index: 100; cursor: ns-resize;"></div>
              <n-scrollbar style="flex: 1; min-height: 0;" :style="{ pointerEvents: isDragging ? 'none' : 'auto' }" trigger="hover">
                <div ref="keyboardContentRef" class="keyboard-content">
                  <div class="keyboard-side-keys">
                    <NormalKeysCard
                      :max-height="contentRealHeight"
                      :selected-keys="selectedKeys"
                      @press="applyToPressedKey"
                      @release="applyToReleasedKey" />
                  </div>
                  <div ref="keyboardRenderHostRef" class="keyboard-render-host">
                    <KeyboardRender 
                    ref="keyboardRenderRef"
                    v-model:keys="keyboardKeys"
                    v-model:selected-keys="selectedKeys"
                    :mode="selectionMode"
                    v-model:selected-indices="selectedIndices"
                    @press="applyToPressedKey"
                    @release="applyToReleasedKey"
                    v-model:selection-tool="selectionTool" 
                    v-model:boolean-mode="booleanMode" />
                  </div>
                </div>
              </n-scrollbar>
            </div>
          </template>

          <template #resize-trigger>
            <div class="custom-resize-trigger" :class="{ 'dark': themeName === 'dark' }">
              <div style="position: absolute; inset: 0; z-index: 0; pointer-events: auto;" @dblclick="resetToAuto"></div>
              <div class="trigger-left" style="z-index: 1;">
                <div @mousedown.stop style="pointer-events: auto; display: flex; align-items: center; gap: 8px;">

                  <n-button 
                    v-if="tabSelection == 'KeymapPanel'" 
                    key="apply-all-btn"
                    size="medium" 
                    secondary 
                    style="height: 32px;"
                    @click="applyToAllKeys"
                  >
                    {{ t('apply_to_all') }}
                  </n-button>
                
                  <KeyboardRenderToolbar 
                    v-if="selectionMode == 'multiple'"
                    key="render-toolbar"
                    v-model:selection-tool="selectionTool"
                    v-model:boolean-mode="booleanMode"
                    @selectAll="keyboardRenderRef?.selectAll()"
                    @deselectAll="keyboardRenderRef?.deselectAll()"
                    @invertSelection="keyboardRenderRef?.invertSelection()"
                  />

                </div>
              </div>

              <div class="trigger-center" style="z-index: 1;">
                <Transition name="fade" mode="out-in">
                  <div v-if="tabSelection == 'KeymapPanel' || tabSelection == 'DynamicKeyPanel'" key="layer-selector" @mousedown.stop style="display: flex; align-items: center; justify-content: center; pointer-events: auto;">
                    <!-- <n-radio-group v-if="layers && layers.length > 0" :key="(props.deviceName) + '-' + layers.length" v-model:value="currentLayerIndex" size="small">
                      <n-radio-button v-for="item in layers" :key="item.value" :value="item.value" :label="item.label" />
                    </n-radio-group> -->
                    <n-pagination  v-model:page="displayLayerPage" :page-count="totalLayers"
                      @wheel="handleLayerWheel"
                      size="large"></n-pagination>
                  </div>
                  <div v-else key="handle-bar" style="display: flex; align-items: center; justify-content: center; width: 100%; height: 100%;">
                    <div class="handle-bar" :class="{ 'active': isAutoHeight }"></div>
                  </div>
                </Transition>
              </div>
              <div class="trigger-right" style="z-index: 1;">
                <div 
                  v-if="layoutLabels && layoutLabels.length > 0 && layoutLabels[0].length != 0" 
                  @mousedown.stop 
                  style="margin-right: 12px; pointer-events: auto; display: flex; align-items: center;"
                >
                  <n-popover raw placement="top-end" trigger="hover" :show-arrow="true">
                    <template #trigger>
                      <n-button size="medium" secondary style="height: 32px; width: 32px;">
                        <template #icon>
                          <NIcon>
                            <ViewQuiltOutlined />
                          </NIcon>
                        </template>
                      </n-button>
                    </template>
                    <n-card :title="t('keyboard_render_edit_layout')" style="width: 240px;">
                      <n-flex vertical>
                        <LayoutSubSelector 
                          v-for="(value, index) in layoutLabels" 
                          :key="index"
                          v-model:selected-index="selectedIndices[index as number]" 
                          :labels="value"
                        />
                      </n-flex>
                    </n-card>
                  </n-popover>
                </div>
                <div class="toggle-btn" @click="toggleCollapse" @mousedown.stop style="pointer-events: auto;">
                  <n-icon size="16">
                    <svg v-if="parseFloat(splitSize) < 50" viewBox="0 0 24 24"><path fill="currentColor" d="M7.41 8.59L12 13.17l4.59-4.58L18 10l-6 6l-6-6l1.41-1.41z" /></svg>
                    <svg v-else viewBox="0 0 24 24"><path fill="currentColor" d="M7.41 15.41L12 10.83l4.59 4.58L18 14l-6-6l-6 6l1.41 1.41z" /></svg>
                  </n-icon>
                </div>
              </div>
            </div>
          </template>

          <template #2>
            <div style="height: 100%; overflow-y: auto; display: flex; flex-direction: column;">
              <Transition name="fade" mode="out-in">
                <!-- 内置面板：通过 v-model 传递面板参数；RGB 配置共享 keyboardContext 中的 ref。 -->
                <component v-if="!isExtensionPage" :is="currentPanel" 
                v-model:selectedKeys="selectedKeys"
                v-model:dynamicKey="dynamicKey"
                v-model:dynamicKeyIndex="dynamicKeyIndex"
                v-model:debugEvent="debugEvent"
                v-model:useKeymap="useKeymap"
                v-model:keyBinding="keyBinding"
                v-model:scriptSource="scriptSource"
                v-model:scriptBytecode="scriptBytecode"
                v-model:oscilloscopeSelectedKeys="oscilloscopeSelectedKeys"
                v-model:macros="macros"
                v-model:keyboardConfig="keyboardConfig"
                v-model:statistics="statistics"
                :controller="controller"
                :readme-markdown="readmeMarkdown"
                :polling-rate="firmwareFeature.polling_rate"/>
                <!--
                  控制器扩展页：只接收 DevicePageProps（controller / deviceName / isDemo / ctx），
                  避免上面那包 v-model 作为 fallthrough attrs 落到页面根元素上。
                -->
                <component v-else :is="currentPanel" v-bind="extensionPageProps" />
              </Transition>
            </div>
          </template>
        </n-split>
      </n-layout-content>
    </n-layout>
    <div v-else class="empty-state-placeholder">
      <n-card style="width: auto; max-width: 480px;">
        <n-empty :description="t('no_keyboard_connected')">
          <template #icon>
            <n-icon>
              <KeyboardOffIcon />
            </n-icon>
          </template>
          <template #extra>
          </template>
        </n-empty>
        <template #action>
        <div style="text-align: left; margin-top: 16px;">
          <h3 style="font-size: 16px; font-weight: 600; color: var(--n-text-color);">
            {{ t('how_to_connect_title') }}
          </h3>
          <ol>
              <li>{{ t('connect_step_1') }}</li>
                <li>
                  {{ t('connect_step_2_prefix') }}
                  <b><n-icon style="vertical-align: -0.15em;"><PlusIcon /></n-icon></b>
                  {{ t('connect_step_2_suffix') }}
                </li>
                <li>{{ t('connect_step_3') }}</li>
                <li>
                  {{ t('connect_step_4_prefix') }}
                  <b>{{ t('authorize') }}</b>
                  {{ t('connect_step_4_suffix') }}
                </li>
                <li>{{ t('connect_step_5') }}</li>
                <li>{{ t('connect_step_6') }}</li>
          </ol>
        </div>
        </template>
      </n-card>
    </div>
  </n-layout>
</template>

<style scoped>
.header {
  flex: 0 0 64px; /* 固定高度 64px */
  padding: 16px 24px;
}
.main-body {
  flex: 1; /* 撑满剩下的所有纵向空间，这解决了菜单栏填充问题 */
  min-height: 0; /* 配合 flex:1 锁死高度溢出，这解决了原生滚动条问题 */
  background: transparent;
}
.device-sidebar {
  user-select: none;
  -webkit-user-select: none;
  -moz-user-select: none;
  -ms-user-select: none;
}
/* Keep the visual spacing inside each clickable row instead of between rows. */
.device-navigation :deep(.n-menu-item) {
  margin-top: 0;
  height: calc(var(--n-item-height) + 6px);
}
.device-navigation :deep(.n-menu-item-content::before) {
  top: 3px;
  bottom: 3px;
}
/* 键盘渲染区：键盘始终居中，普通按键卡片贴在键盘左侧、不参与居中计算。 */
.keyboard-content {
  padding-bottom: 4px;
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr);
  column-gap: 12px;
  justify-content: center;
  align-items: center;
  /* 两块面板（键盘 / 普通按键）键位外框的宽高 */
  --key-panel-frame-y: 10px;
  --key-panel-frame-x: 12px;
}
.keyboard-side-keys {
  grid-column: 1;
  grid-row: 1;
  justify-self: end;
  /* 顶部与主按键区对齐（键盘本体仍在行内垂直居中） */
  align-self: start;
  /* 普通按键比键盘左侧的空白更宽时内部横向滚动，避免被窗口裁掉 */
  max-width: 100%;
  overflow-x: auto;
}
.keyboard-render-host {
  grid-column: 2;
  grid-row: 1;
  min-width: 0;
}
:deep(.n-layout-scroll-container) {
  display: flex;
  flex-direction: column;
  height: 100%;
  overflow: hidden !important; 
}
.empty-state-placeholder {
  flex: 1;
  display: flex;
  align-items: center;
  justify-content: center;
  height: 100%;
}
:deep(.n-layout) { display: flex !important; flex-direction: column !important; height: 100%; }
.keyboard_render { flex-shrink: 0; }
.v-enter-active, .v-leave-active { transition: opacity 0.5s ease; }
.v-enter-from, .v-leave-to { opacity: 0; }
.list-move, .list-enter-active, .list-leave-active { transition: all 0.5s ease; }
.list-enter-from, .list-leave-to { opacity: 0; }
.list-leave-active { position: absolute; }
.fade-enter-active, .fade-leave-active { transition: opacity 0.25s ease-in-out; }
.fade-enter-from, .fade-leave-to { opacity: 0; }
.nav-end { display: flex; align-items: center; }
.custom-resize-trigger { height: 36px; background-color: #f5f5f5; border-top: 1px solid #eee; border-bottom: 1px solid #eee; display: flex; align-items: center; justify-content: space-between; padding: 0 12px; position: relative; transition: background-color 0.2s; cursor: ns-resize; }
.custom-resize-trigger.dark { background-color: #26262a; border-color: #333; }
.trigger-left { flex: 1; display: flex; justify-content: flex-start; align-items: center; pointer-events: none; }
.trigger-center { flex: 2; display: flex; justify-content: center; align-items: center; height: 100%; }
.trigger-right { flex: 1; display: flex; justify-content: flex-end; align-items: center; pointer-events: none; }
.handle-bar { width: 40px; height: 4px; background-color: #ccc; border-radius: 2px; transition: all 0.3s; }
.handle-bar.active { background-color: #18a058; }
.toggle-btn { cursor: pointer; display: flex; align-items: center; color: #666; padding: 4px; border-radius: 4px; }
.toggle-btn:hover { background-color: rgba(0, 0, 0, 0.05); }
.theme-color-swatch { display: block; width: 20px; height: 20px; box-sizing: border-box; border: 2px solid var(--n-border-color); border-radius: 50%; box-shadow: inset 0 0 0 2px rgb(255 255 255 / 20%), 0 1px 4px rgb(0 0 0 / 15%); }
.theme-color-options { display: grid; grid-template-columns: repeat(3, 1fr); width: 180px; gap: 6px; padding-top: 4px; }
.theme-color-option { display: flex; height: 22px; padding: 0; overflow: hidden; border: 1px solid var(--n-border-color); border-radius: var(--n-border-radius); background: transparent; cursor: pointer; }
.theme-color-option span { flex: 1; }
.theme-color-option.is-active { outline: 2px solid var(--n-primary-color); outline-offset: 1px; }
</style>
