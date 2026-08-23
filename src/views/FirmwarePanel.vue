<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, shallowRef } from 'vue';
import { useI18n } from 'vue-i18n';
import { useMessage } from 'naive-ui';
import { BootloaderFeature, WebDfuDevice, type DfuProgress, type USBDevice } from 'emi-keyboard-controller';
import type * as ekc from 'emi-keyboard-controller';
import SmoothSpan from '@/components/SmoothSpan.vue';

type FirmwareController = Pick<ekc.IKeyboardController, 'enter_bootloader' | 'detect_bootloader' | 'get_connection_state' | 'get_feature'>;
type PanelState = 'unsupported' | 'runtime' | 'waiting' | 'selecting' | 'connecting' | 'ready' | 'uploading' | 'downloading' | 'success' | 'error';

const props = defineProps<{
  controller?: FirmwareController;
}>();

const { t } = useI18n();
const message = useMessage();

const state = ref<PanelState>('runtime');
const showProgramConfirm = ref(false);
const runtimeConnected = ref(false);
const pendingAction = ref<'enter' | 'authorize' | null>(null);
const errorMessage = ref('');
const statusMessage = ref('');
const progress = ref<DfuProgress | null>(null);
const bootloaderDevices = ref<USBDevice[]>([]);
const selectedDeviceIndex = ref(0);
const dfuDevice = shallowRef<WebDfuDevice | null>(null);
const progressVersion = ref(0);
const fileInput = ref<HTMLInputElement | null>(null);
const firmwareFile = ref<File | null>(null);
const firmwareData = shallowRef<ArrayBuffer | null>(null);
const firmwareHash = ref('');
let waitTimer: ReturnType<typeof setTimeout> | null = null;
let connectionTimer: ReturnType<typeof setInterval> | null = null;
let waitCancelled = false;
let lastProgressPaintAt = 0;

const bootloaderFeature = computed(() => props.controller?.get_feature().bootloader ?? new BootloaderFeature(false));
const supportsBootloader = computed(() => bootloaderFeature.value.enable);
const externalProgrammerOnly = computed(() =>
  bootloaderFeature.value.enable &&
  !bootloaderFeature.value.download &&
  !bootloaderFeature.value.upload &&
  !bootloaderFeature.value.fetch_from_web,
);
const webUsbSupported = computed(() => typeof navigator !== 'undefined' && Boolean(navigator.usb));
const isBusy = computed(() => ['waiting', 'connecting', 'uploading', 'downloading'].includes(state.value));
const isDfuConnected = computed(() => dfuDevice.value !== null && ['ready', 'uploading', 'downloading', 'success', 'error'].includes(state.value));
const canDownload = computed(() => Boolean(
  bootloaderFeature.value.download &&
  dfuDevice.value?.capabilities.canDownload &&
  firmwareData.value &&
  ['ready', 'success'].includes(state.value),
));
const canUpload = computed(() => Boolean(
  bootloaderFeature.value.upload &&
  dfuDevice.value?.capabilities.canUpload &&
  ['ready', 'success'].includes(state.value),
));
const displayPercentage = computed(() => {
  const percentage = progress.value?.percentage ?? 0;
  return Number(percentage.toFixed(1));
});
const currentOperation = computed(() => {
  if (!progress.value) return '';
  if (progress.value.operation === 'upload') return t('firmware_panel_operation_upload');
  if (progress.value.phase === 'erase') return t('firmware_panel_operation_erase');
  return t('firmware_panel_operation_download');
});
const headerMessage = computed(() => {
  if (externalProgrammerOnly.value) return t('firmware_panel_external_programmer_hint');
  if (state.value === 'unsupported') {
    return webUsbSupported.value ? t('firmware_panel_unsupported_content') : t('firmware_panel_webusb_unsupported');
  }
  if (!isDfuConnected.value) return t('firmware_panel_first_authorization_hint');
  if (errorMessage.value) return errorMessage.value;
  if (state.value === 'waiting' || state.value === 'connecting') {
    return t('firmware_panel_first_authorization_hint');
  }
  if (state.value === 'runtime' && !runtimeConnected.value) return '';
  return statusMessage.value;
});
const headerError = computed(() => !isDfuConnected.value && errorMessage.value ? errorMessage.value : '');

const deviceOptions = computed(() => bootloaderDevices.value.map((device, index) => ({
  label: `${device.productName || t('firmware_panel_bootloader')} (${formatUsbId(device)})`,
  value: index,
})));

function formatUsbId(device: USBDevice): string {
  return `${device.vendorId.toString(16).padStart(4, '0')}:${device.productId.toString(16).padStart(4, '0')}`;
}

function formatBytes(size: number): string {
  if (size < 1024) return `${size} B`;
  if (size < 1024 * 1024) return `${(size / 1024).toFixed(1)} KiB`;
  return `${(size / (1024 * 1024)).toFixed(2)} MiB`;
}

function errorText(error: unknown): string {
  if (error instanceof Error && error.message) return error.message;
  return String(error || t('firmware_panel_unknown_error'));
}

function setError(error: unknown): void {
  pendingAction.value = null;
  errorMessage.value = errorText(error);
  statusMessage.value = '';
  state.value = 'error';
}

function clearOperationMessage(): void {
  errorMessage.value = '';
  statusMessage.value = '';
  progress.value = null;
  progressVersion.value++;
  lastProgressPaintAt = 0;
}

function wait(ms: number): Promise<void> {
  return new Promise((resolve) => {
    waitTimer = setTimeout(() => {
      waitTimer = null;
      resolve();
    }, ms);
  });
}

function cancelWaiting(): void {
  waitCancelled = true;
  if (waitTimer) {
    clearTimeout(waitTimer);
    waitTimer = null;
  }
}

function refreshRuntimeConnection(): void {
  runtimeConnected.value = Boolean(props.controller?.get_connection_state());
}

const handleUsbDisconnect: EventListener = (event) => {
  const disconnectedDevice = (event as Event & { device?: USBDevice }).device;
  if (!disconnectedDevice || disconnectedDevice !== dfuDevice.value?.device) return;

  // DFUSe/STM32/AT32 bootloaders may reset and disappear immediately after
  // manifest. That disconnect is the successful end of the flash operation.
  if (state.value === 'downloading' && progress.value?.phase === 'manifest') return;

  const session = dfuDevice.value;
  dfuDevice.value = null;
  bootloaderDevices.value = [];
  pendingAction.value = null;
  errorMessage.value = t('firmware_panel_device_disconnected');
  statusMessage.value = '';
  state.value = 'error';
  void session.close();
};

async function connectDevice(device: USBDevice): Promise<void> {
  state.value = 'connecting';
  clearOperationMessage();
  try {
    await dfuDevice.value?.close();
    dfuDevice.value = await WebDfuDevice.connect(device);
    if (dfuDevice.value.capabilities.protocol !== 'dfu') {
      await dfuDevice.value.close();
      dfuDevice.value = null;
      throw new Error(t('firmware_panel_runtime_interface'));
    }
    pendingAction.value = null;
    state.value = 'ready';
    statusMessage.value = t('firmware_panel_ready');
  } catch (error) {
    pendingAction.value = null;
    dfuDevice.value = null;
    setError(error);
  }
}

async function discoverAuthorizedDevice(): Promise<boolean> {
  if (!props.controller || !supportsBootloader.value || !webUsbSupported.value) return false;
  const devices = await props.controller.detect_bootloader(true);
  bootloaderDevices.value = devices;
  selectedDeviceIndex.value = 0;
  if (devices.length === 1) {
    await connectDevice(devices[0]);
    return true;
  }
  if (devices.length > 1) {
    state.value = 'selecting';
    statusMessage.value = t('firmware_panel_multiple_devices');
    return true;
  }
  return false;
}

async function waitForBootloader(): Promise<void> {
  if (!props.controller) return;
  waitCancelled = false;
  state.value = 'waiting';
  statusMessage.value = t('firmware_panel_waiting_bootloader');
  while (!waitCancelled) {
    try {
      if (await discoverAuthorizedDevice()) return;
    } catch (error) {
      setError(error);
      return;
    }
    await wait(250);
  }
}

async function enterBootloader(): Promise<void> {
  if (!props.controller || isBusy.value) return;
  clearOperationMessage();
  if (!supportsBootloader.value) {
    state.value = 'unsupported';
    return;
  }
  try {
    pendingAction.value = 'enter';
    props.controller.enter_bootloader();
    if (externalProgrammerOnly.value) {
      pendingAction.value = null;
      statusMessage.value = t('firmware_panel_external_programmer_hint');
      return;
    }
    if (!webUsbSupported.value) {
      state.value = 'unsupported';
      statusMessage.value = t('firmware_panel_webusb_unsupported');
      return;
    }
    await waitForBootloader();
  } catch (error) {
    setError(error);
  }
}

async function authorizeBootloader(): Promise<void> {
  if (!props.controller || ['uploading', 'downloading'].includes(state.value) || !supportsBootloader.value || !webUsbSupported.value) return;
  cancelWaiting();
  state.value = 'connecting';
  pendingAction.value = 'authorize';
  clearOperationMessage();
  try {
    const devices = await props.controller.detect_bootloader(false);
    bootloaderDevices.value = devices;
    if (devices.length === 0) {
      pendingAction.value = null;
      state.value = 'runtime';
      statusMessage.value = runtimeConnected.value ? t('firmware_panel_runtime_ready') : '';
      return;
    }
    await connectDevice(devices[0]);
  } catch (error) {
    setError(error);
  }
}

async function selectDevice(): Promise<void> {
  const device = bootloaderDevices.value[selectedDeviceIndex.value];
  if (device) await connectDevice(device);
}

function chooseFirmware(): void {
  fileInput.value?.click();
}

async function sha256(data: ArrayBuffer): Promise<string> {
  if (!globalThis.crypto?.subtle) return '';
  const digest = await globalThis.crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(digest), (value) => value.toString(16).padStart(2, '0')).join('');
}

async function handleFirmwareChange(event: Event): Promise<void> {
  const input = event.target as HTMLInputElement;
  const file = input.files?.[0];
  input.value = '';
  firmwareFile.value = null;
  firmwareData.value = null;
  firmwareHash.value = '';
  if (!file) return;
  if (!file.name.toLowerCase().endsWith('.bin')) {
    setError(t('firmware_panel_invalid_file'));
    return;
  }
  try {
    const data = await file.arrayBuffer();
    if (data.byteLength === 0) throw new Error(t('firmware_panel_empty_file'));
    firmwareFile.value = file;
    firmwareData.value = data;
    firmwareHash.value = await sha256(data);
    errorMessage.value = '';
    if (state.value === 'error' && dfuDevice.value) state.value = 'ready';
  } catch (error) {
    setError(error);
  }
}

async function updateProgress(value: DfuProgress): Promise<void> {
  progress.value = { ...value };
  progressVersion.value++;

  const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const shouldPaint = lastProgressPaintAt === 0 ||
    value.percentage === 100 ||
    now - lastProgressPaintAt >= 50;
  if (!shouldPaint) return;

  await nextTick();
  await new Promise<void>((resolve) => setTimeout(resolve, 0));
  lastProgressPaintAt = typeof performance !== 'undefined' ? performance.now() : Date.now();
}

async function closeCompletedSession(): Promise<void> {
  const session = dfuDevice.value;
  dfuDevice.value = null;
  bootloaderDevices.value = [];
  await session?.close();
}

async function programFirmware(): Promise<void> {
  if (!dfuDevice.value || !firmwareData.value || !canDownload.value) return;
  state.value = 'downloading';
  clearOperationMessage();
  try {
    await dfuDevice.value?.download(firmwareData.value as ArrayBuffer, { onProgress: updateProgress });
    await closeCompletedSession();
    state.value = 'success';
    statusMessage.value = t('firmware_panel_program_success');
    message.success(t('firmware_panel_program_success'));
  } catch (error) {
    try { await dfuDevice.value?.abort(); } catch { /* device may have reset */ }
    setError(error);
  }
}

function confirmProgramFirmware(): true {
  showProgramConfirm.value = false;
  void programFirmware();
  return true;
}

function saveBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  URL.revokeObjectURL(url);
}

async function backupFirmware(): Promise<void> {
  if (!dfuDevice.value || !canUpload.value) return;
  state.value = 'uploading';
  clearOperationMessage();
  try {
    const blob = await dfuDevice.value.upload({ onProgress: updateProgress });
    saveBlob(blob, 'firmware-backup.bin');
    updateProgress({
      operation: 'upload',
      phase: 'transfer',
      transferred: blob.size,
      total: blob.size,
      percentage: 100,
    });
    state.value = 'success';
    statusMessage.value = t('firmware_panel_backup_success');
    message.success(t('firmware_panel_backup_success'));
  } catch (error) {
    try { await dfuDevice.value.abort(); } catch { /* device may have reset */ }
    setError(error);
  }
}

onMounted(async () => {
  refreshRuntimeConnection();
  connectionTimer = setInterval(refreshRuntimeConnection, 250);

  if (!supportsBootloader.value) {
    state.value = 'unsupported';
    return;
  }
  if (externalProgrammerOnly.value) {
    state.value = 'runtime';
    statusMessage.value = t('firmware_panel_external_programmer_hint');
    return;
  }
  if (!webUsbSupported.value) {
    state.value = 'unsupported';
    statusMessage.value = t('firmware_panel_webusb_unsupported');
    return;
  }
  navigator.usb?.addEventListener('disconnect', handleUsbDisconnect);
  try {
    await discoverAuthorizedDevice();
    if (state.value === 'runtime' && runtimeConnected.value) statusMessage.value = t('firmware_panel_runtime_ready');
  } catch (error) {
    setError(error);
  }
});

onBeforeUnmount(() => {
  cancelWaiting();
  navigator.usb?.removeEventListener('disconnect', handleUsbDisconnect);
  if (connectionTimer) {
    clearInterval(connectionTimer);
    connectionTimer = null;
  }
  void dfuDevice.value?.close();
});
</script>

<template>
  <n-card class="firmware-panel" style="flex: 1; display: flex; height: 100%;" :header-style="{ padding: '24px' }">
    <template #header>
      <n-flex align="center" :wrap="false" :size="12">
        <n-button
          type="primary"
          :loading="state === 'waiting' || state === 'connecting'"
          :disabled="isDfuConnected || !runtimeConnected || !supportsBootloader || isBusy"
          @click="enterBootloader"
        >
          <SmoothSpan :text="isDfuConnected ? t('firmware_panel_connected') : t('firmware_panel_enter_bootloader')" />
        </n-button>
        <span
          v-if="headerMessage"
          class="header-hint"
          :class="{ error: Boolean(errorMessage), warning: !isDfuConnected || state === 'waiting' || state === 'connecting' || state === 'unsupported' }"
        >
          {{ headerMessage }}
          <n-button
            v-if="!isDfuConnected && !externalProgrammerOnly"
            type="primary"
            class="firmware-authorize"
            :disabled="!supportsBootloader || !webUsbSupported || ['uploading', 'downloading'].includes(state) || pendingAction === 'authorize'"
            @click="authorizeBootloader"
          >
            {{ t('firmware_panel_authorize') }}
          </n-button>
          <span v-if="headerError" class="header-error">{{ headerError }}</span>
        </span>
      </n-flex>
    </template>

    <n-flex v-if="!externalProgrammerOnly" :wrap="false" align="center">
      <n-popconfirm
        v-if="bootloaderFeature.download"
        v-model:show="showProgramConfirm"
        :positive-text="t('confirm')"
        :negative-text="t('cancel')"
        @positive-click="confirmProgramFirmware"
      >
        <template #trigger>
          <n-button :disabled="!canDownload">
            {{ t('firmware_panel_download') }}
          </n-button>
        </template>
        {{ t('firmware_panel_program_confirm_content') }}
      </n-popconfirm>
      <n-button v-if="bootloaderFeature.upload" :disabled="!canUpload" @click="backupFirmware">
        {{ t('firmware_panel_upload') }}
      </n-button>

      <n-card size="small" :content-style="{ padding: '3px' }">
        <n-flex align="center" :wrap="false">
          <n-button v-if="bootloaderFeature.download" secondary size="small" @click="chooseFirmware">
            {{ t('firmware_panel_select_local_firmware') }}
          </n-button>
          <n-button v-if="bootloaderFeature.fetch_from_web" secondary size="small" disabled>
            {{ t('firmware_panel_download_firmware_from_remote') }}
          </n-button>
          <n-button
            v-if="state === 'selecting'"
            secondary
            size="small"
            @click="selectDevice"
          >
            {{ t('firmware_panel_connect') }}
          </n-button>
          <n-select
            v-if="state === 'selecting'"
            v-model:value="selectedDeviceIndex"
            size="small"
            :options="deviceOptions"
            style="min-width: 220px;"
          />
          <div class="firmware-summary">
            <span v-if="firmwareFile">{{ firmwareFile.name }} · {{ formatBytes(firmwareFile.size) }}</span>
            <span v-else>{{ t('firmware_panel_no_file') }}</span>
          </div>
        </n-flex>
      </n-card>
      <input ref="fileInput" hidden type="file" accept=".bin,application/octet-stream" @change="handleFirmwareChange" />
    </n-flex>

    <n-progress
      v-if="!externalProgrammerOnly"
      :key="progressVersion"
      type="line"
      :percentage="displayPercentage"
      :status="state === 'error' ? 'error' : state === 'success' ? 'success' : 'default'"
      :show-indicator="false"
      :border-radius="0"
      :fill-border-radius="0"
    />
    <div v-if="!externalProgrammerOnly && (currentOperation || progress)" class="progress-info">
      <span v-if="currentOperation" class="progress-operation">{{ currentOperation }}</span>
      <span v-if="progress" class="progress-meta">
        {{ formatBytes(progress.transferred) }} / {{ progress.total ? formatBytes(progress.total) : '?' }}
        <span v-if="progress.percentage !== null">({{ progress.percentage.toFixed(1) }}%)</span>
      </span>
    </div>
    <div v-if="!externalProgrammerOnly && firmwareHash" class="hash">SHA-256: {{ firmwareHash }}</div>
  </n-card>
</template>

<style scoped>
.firmware-panel { height: 100%; min-height: 0; }
.firmware-summary { min-width: 0; max-width: 360px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.header-hint { flex: 1 1 auto; min-width: 0; max-width: none; overflow: visible; text-overflow: clip; white-space: normal; overflow-wrap: anywhere; color: var(--n-info-color); font-size: 13px; line-height: 1.4; }
.header-hint.warning { color: var(--n-warning-color); }
.header-hint.error { color: var(--n-error-color); }
.firmware-authorize { margin-left: 8px; vertical-align: baseline; }
.header-error { display: inline-block; margin-left: 8px; }
.progress-info { display: flex; align-items: center; gap: 12px; flex-wrap: wrap; }
.progress-meta, .hash { color: var(--n-text-color-3); font-size: 13px; }
.progress-operation { color: var(--n-text-color-2); font-size: 13px; }
.hash { word-break: break-all; font-family: monospace; }
</style>
