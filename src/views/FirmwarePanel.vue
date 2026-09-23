<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, shallowRef } from 'vue';
import { useI18n } from 'vue-i18n';
import { useMessage } from 'naive-ui';
import { BootloaderFeature, WebDfuDevice, type DfuProgress, type USBDevice } from 'emi-keyboard-controller';
import type * as ekc from 'emi-keyboard-controller';
import SmoothSpan from '@/components/SmoothSpan.vue';

type FirmwareController = Pick<ekc.IKeyboardController, 'enter_bootloader' | 'detect_bootloader' | 'get_connection_state' | 'get_feature'>;
type PanelState = 'unsupported' | 'runtime' | 'waiting' | 'selecting' | 'connecting' | 'ready' | 'uploading' | 'downloading' | 'success' | 'error';
// Firmware bytes read from the source file, together with what produced them.
type FirmwareSource = { file: File; data: ArrayBuffer; hash: string };

// File System Access API pieces that lib.dom does not declare yet. A
// FileSystemFileHandle can be re-read at any time, which is what makes it
// possible to pick up a firmware file that was rebuilt after selection.
type FilePickerAcceptType = { description?: string; accept: Record<string, string[]> };
type FilePickerOptions = { multiple?: boolean; excludeAcceptAllOption?: boolean; types?: FilePickerAcceptType[] };
type FilePickerWindow = Window & {
  showOpenFilePicker?(options?: FilePickerOptions): Promise<FileSystemFileHandle[]>;
};
// DataTransferItem.getAsFileSystemHandle() is not declared in lib.dom yet.
// Dropping a file yields the same live handle type as the picker, so dropped
// firmware keeps the re-read-before-flashing behaviour.
type DroppedHandle = FileSystemFileHandle | FileSystemDirectoryHandle;
type DataTransferItemWithHandle = DataTransferItem & {
  getAsFileSystemHandle?(): Promise<DroppedHandle | null>;
};

const props = defineProps<{
  controller?: FirmwareController;
}>();

const { t } = useI18n();
const message = useMessage();

const state = ref<PanelState>('runtime');
const showProgramConfirm = ref(false);
// 'reload' asks whether to re-read a modified file, 'confirm' asks to flash.
const programStep = ref<'reload' | 'confirm'>('confirm');
const pendingReload = shallowRef<FirmwareSource | null>(null);
const isCheckingFirmware = ref(false);
const isFirmwareDragOver = ref(false);
const runtimeConnected = ref(false);
const pendingAction = ref<'enter' | 'authorize' | null>(null);
const errorMessage = ref('');
// Raw browser text of the last failure, shown as a tooltip so the localized
// message stays readable without losing the technical detail.
const errorDetail = ref('');
const statusMessage = ref('');
const progress = ref<DfuProgress | null>(null);
const bootloaderDevices = ref<USBDevice[]>([]);
const selectedDeviceIndex = ref(0);
const dfuDevice = shallowRef<WebDfuDevice | null>(null);
const progressVersion = ref(0);
const fileInput = ref<HTMLInputElement | null>(null);
const firmwareHandle = shallowRef<FileSystemFileHandle | null>(null);
const firmwareFile = ref<File | null>(null);
const firmwareData = shallowRef<ArrayBuffer | null>(null);
const firmwareHash = ref('');
let waitTimer: ReturnType<typeof setTimeout> | null = null;
let connectionTimer: ReturnType<typeof setInterval> | null = null;
let waitCancelled = false;
let lastProgressPaintAt = 0;
// dragenter/dragleave fire for every nested element, so the overlay is driven by
// a depth counter rather than a plain boolean.
let firmwareDragDepth = 0;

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
// The File handle only snapshots metadata, so the displayed size follows the
// bytes actually held in memory and stays accurate after a re-read.
const firmwareSize = computed(() => firmwareData.value?.byteLength ?? firmwareFile.value?.size ?? 0);
// Browsers deliberately hide the directory a picked file lives in, so a full
// path is only available when the host shell exposes it (e.g. File.path). Fall
// back to the complete file name, which the summary shows without truncation.
const firmwareLabel = computed(() => {
  const file = firmwareFile.value as (File & { path?: string }) | null;
  return file?.path || file?.name || '';
});
const canUpload = computed(() => Boolean(
  bootloaderFeature.value.upload &&
  dfuDevice.value?.capabilities.canUpload &&
  ['ready', 'success'].includes(state.value),
));
// Dropping replaces the firmware source, which is the same thing the local
// picker does, so it is allowed exactly while that button is usable.
const canAcceptFirmwareDrop = computed(() =>
  bootloaderFeature.value.download && !isBusy.value && !isCheckingFirmware.value,
);
// The flash popconfirm doubles as the "file was modified" prompt.
const programConfirmContent = computed(() => programStep.value === 'reload'
  ? t('firmware_panel_reload_confirm_content')
  : t('firmware_panel_program_confirm_content'));
const programConfirmPositiveText = computed(() => (
  programStep.value === 'reload' ? t('firmware_panel_reload_confirm_accept') : t('confirm')
));
const programConfirmNegativeText = computed(() => (
  programStep.value === 'reload' ? t('firmware_panel_reload_confirm_keep') : t('cancel')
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

// The browser's own wording (e.g. "A requested file or directory could not be
// found at the time an operation was processed.") tells a user nothing, so file
// access failures are mapped to an actionable message. The original DOMException
// name is kept inline and the full text is preserved for the tooltip.
function firmwareFileError(error: unknown): Error {
  const name = error instanceof DOMException ? error.name : '';
  const key = name === 'NotFoundError' ? 'firmware_panel_reread_not_found'
    : name === 'NotReadableError' ? 'firmware_panel_reread_not_readable'
    : (name === 'NotAllowedError' || name === 'SecurityError') ? 'firmware_panel_reread_denied'
    : '';
  if (!key) return error instanceof Error ? error : new Error(errorText(error));
  const wrapped = new Error(t(key, { name })) as Error & { rawMessage?: string };
  wrapped.rawMessage = name && error instanceof Error ? `${name}: ${error.message}` : errorText(error);
  return wrapped;
}

function errorDetailText(error: unknown): string {
  const rawMessage = (error as { rawMessage?: string } | null)?.rawMessage;
  if (rawMessage) return rawMessage;
  if (error instanceof DOMException) return `${error.name}: ${error.message}`;
  return errorText(error);
}

function applyErrorMessage(error: unknown): void {
  errorMessage.value = errorText(error);
  errorDetail.value = errorDetailText(error);
  statusMessage.value = '';
}

// A problem with the firmware file is not a problem with the bootloader session,
// so it must not put the panel into its error state: that would also grey out
// unrelated actions such as "Backup", which never touches the firmware file.
function setFirmwareFileError(error: unknown): void {
  applyErrorMessage(error);
}

function setError(error: unknown): void {
  pendingAction.value = null;
  applyErrorMessage(error);
  state.value = 'error';
}

function clearOperationMessage(): void {
  errorMessage.value = '';
  errorDetail.value = '';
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
  const picker = typeof window !== 'undefined' ? (window as FilePickerWindow).showOpenFilePicker : undefined;
  if (typeof picker !== 'function') {
    // Browsers without the File System Access API fall back to a plain input.
    fileInput.value?.click();
    return;
  }
  void pickFirmware(picker);
}

async function pickFirmware(picker: NonNullable<FilePickerWindow['showOpenFilePicker']>): Promise<void> {
  try {
    const [handle] = await picker.call(window, {
      multiple: false,
      types: [{
        description: t('firmware_panel_firmware_source'),
        accept: { 'application/octet-stream': ['.bin'] },
      }],
    });
    if (!handle) return;
    await applyFirmwareSelection(await handle.getFile(), handle);
  } catch (error) {
    if (isAbortError(error)) return; // user dismissed the picker
    setFirmwareFileError(error);
  }
}

function isAbortError(error: unknown): boolean {
  return error instanceof DOMException && error.name === 'AbortError';
}

async function sha256(data: ArrayBuffer): Promise<string> {
  if (!globalThis.crypto?.subtle) return '';
  const digest = await globalThis.crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(digest), (value) => value.toString(16).padStart(2, '0')).join('');
}

async function readFirmwareData(file: File): Promise<ArrayBuffer> {
  let data: ArrayBuffer;
  try {
    data = await file.arrayBuffer();
  } catch (error) {
    throw firmwareFileError(error);
  }
  if (data.byteLength === 0) throw new Error(t('firmware_panel_empty_file'));
  return data;
}

async function applyFirmwareSelection(file: File, handle: FileSystemFileHandle | null): Promise<void> {
  firmwareHandle.value = null;
  firmwareFile.value = null;
  firmwareData.value = null;
  firmwareHash.value = '';
  if (!file.name.toLowerCase().endsWith('.bin')) {
    setFirmwareFileError(t('firmware_panel_invalid_file'));
    return;
  }
  try {
    const data = await readFirmwareData(file);
    firmwareHandle.value = handle;
    firmwareFile.value = file;
    firmwareData.value = data;
    firmwareHash.value = await sha256(data);
    errorMessage.value = '';
    errorDetail.value = '';
    if (state.value === 'error' && dfuDevice.value) state.value = 'ready';
  } catch (error) {
    setFirmwareFileError(error);
  }
}

// Reads the firmware as it is on disk right now. With a file handle the picker
// (or a drop) keeps a live reference, so getFile() returns the current state of
// the entry. Throws when the file cannot be read at all; callers decide whether
// that matters.
async function readFirmwareFromSource(): Promise<FirmwareSource> {
  const handle = firmwareHandle.value;
  const file = handle ? await handle.getFile() : firmwareFile.value;
  if (!file) throw new Error(t('firmware_panel_no_file'));
  const data = await readFirmwareData(file);
  return { file, data, hash: await sha256(data) };
}

// Only a content change is worth interrupting the user for. An unreadable file
// (deleted, moved, permission revoked) is deliberately ignored: the firmware
// already loaded keeps being used.
function isFirmwareContentChanged(hash: string): boolean {
  return Boolean(firmwareHash.value) && hash !== firmwareHash.value;
}

function applyReloadedFirmware(source: FirmwareSource): void {
  firmwareFile.value = source.file;
  firmwareData.value = source.data;
  firmwareHash.value = source.hash;
}

function openProgramConfirm(): void {
  errorMessage.value = '';
  errorDetail.value = '';
  pendingReload.value = null;
  programStep.value = 'confirm';
  // Don't offer the confirmation if the bootloader went away during the read.
  showProgramConfirm.value = canDownload.value;
}

// Reuses the flash popconfirm for the "file was modified" question.
function promptReloadFirmware(source: FirmwareSource): void {
  pendingReload.value = source;
  programStep.value = 'reload';
  showProgramConfirm.value = true;
}

// Runs when "Program firmware" is clicked. The file is read here so a modified
// file can be re-loaded before the confirmation dialog opens.
async function checkFirmwareBeforeProgram(): Promise<void> {
  if (!dfuDevice.value || !firmwareFile.value || !firmwareData.value || !canDownload.value) return;
  isCheckingFirmware.value = true;
  let source: FirmwareSource | null = null;
  try {
    source = await readFirmwareFromSource();
  } catch {
    // Deleted or unreadable: nothing to do, keep the loaded firmware.
    source = null;
  } finally {
    isCheckingFirmware.value = false;
  }
  if (source && isFirmwareContentChanged(source.hash)) {
    promptReloadFirmware(source);
    return;
  }
  openProgramConfirm();
}

async function handleFirmwareChange(event: Event): Promise<void> {
  const input = event.target as HTMLInputElement;
  const file = input.files?.[0];
  input.value = '';
  if (!file) {
    firmwareHandle.value = null;
    firmwareFile.value = null;
    firmwareData.value = null;
    firmwareHash.value = '';
    return;
  }
  await applyFirmwareSelection(file, null);
}

function isFileDrag(event: DragEvent): boolean {
  const types = event.dataTransfer?.types;
  return Boolean(types && Array.from(types).includes('Files'));
}

function resetFirmwareDrag(): void {
  firmwareDragDepth = 0;
  isFirmwareDragOver.value = false;
}

function handleFirmwareDragEnter(event: DragEvent): void {
  if (!isFileDrag(event)) return;
  // Always claim file drags: otherwise the browser would treat a drop on the
  // panel as navigation to the file, even while the panel cannot accept it.
  event.preventDefault();
  if (!canAcceptFirmwareDrop.value) return;
  firmwareDragDepth++;
  isFirmwareDragOver.value = true;
}

function handleFirmwareDragOver(event: DragEvent): void {
  if (!isFileDrag(event)) return;
  // Without preventDefault the element is not a valid drop target.
  event.preventDefault();
  if (event.dataTransfer) {
    event.dataTransfer.dropEffect = canAcceptFirmwareDrop.value ? 'copy' : 'none';
  }
}

function handleFirmwareDragLeave(event: DragEvent): void {
  // Only track drags this panel started counting; no need to re-check the types.
  if (firmwareDragDepth === 0) return;
  // relatedTarget is null once the pointer leaves the window entirely.
  if (!event.relatedTarget) {
    resetFirmwareDrag();
    return;
  }
  firmwareDragDepth = Math.max(0, firmwareDragDepth - 1);
  if (firmwareDragDepth === 0) isFirmwareDragOver.value = false;
}

async function handleFirmwareDrop(event: DragEvent): Promise<void> {
  const allowed = canAcceptFirmwareDrop.value;
  const isFile = isFileDrag(event);
  resetFirmwareDrag();
  if (!isFile) return; // let internal drags (e.g. tab reordering) through
  event.preventDefault();
  if (!allowed) return;
  const dataTransfer = event.dataTransfer;
  const item = dataTransfer ? Array.from(dataTransfer.items).find((entry) => entry.kind === 'file') : undefined;
  if (!dataTransfer || !item) return;
  try {
    const handle = await (item as DataTransferItemWithHandle).getAsFileSystemHandle?.() ?? null;
    if (handle?.kind === 'directory') {
      setFirmwareFileError(t('firmware_panel_drop_directory'));
      return;
    }
    const fileHandle = handle?.kind === 'file' ? handle : null;
    const file = fileHandle ? await fileHandle.getFile() : item.getAsFile();
    if (!file) {
      setFirmwareFileError(t('firmware_panel_drop_directory'));
      return;
    }
    await applyFirmwareSelection(file, fileHandle);
  } catch (error) {
    setFirmwareFileError(error);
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

// Opening is driven by checkFirmwareBeforeProgram() after it validates the file;
// only close requests (cancel, click outside, confirm) are accepted here.
function onProgramConfirmShow(value: boolean): void {
  if (value) return;
  showProgramConfirm.value = false;
  // Release the staged bytes, but leave programStep alone: the popconfirm fades
  // out after closing, and switching its content mid-animation would briefly
  // show the flash confirmation. Every open path sets the step before showing.
  pendingReload.value = null;
}

async function programFirmware(): Promise<void> {
  const session = dfuDevice.value;
  const data = firmwareData.value;
  if (!session || !data || !canDownload.value) return;
  state.value = 'downloading';
  clearOperationMessage();
  try {
    await session.download(data, { onProgress: updateProgress });
    await closeCompletedSession();
    state.value = 'success';
    statusMessage.value = t('firmware_panel_program_success');
    message.success(t('firmware_panel_program_success'));
  } catch (error) {
    try { await dfuDevice.value?.abort(); } catch { /* device may have reset */ }
    setError(error);
  }
}

// The same popconfirm first asks whether to re-read a modified file and then
// asks to confirm the flash, so it has two steps and two sets of button labels.
function handleProgramConfirmPositive(): boolean {
  if (programStep.value === 'reload') {
    const source = pendingReload.value;
    if (source) applyReloadedFirmware(source);
    openProgramConfirm();
    return false; // keep the popconfirm open; it now asks to confirm the flash
  }
  showProgramConfirm.value = false;
  void programFirmware();
  return true;
}

// On the re-read step "keep current" still continues to the flash confirmation:
// otherwise a modified file could never be flashed as-is.
function handleProgramConfirmNegative(): boolean {
  if (programStep.value === 'reload') {
    openProgramConfirm();
    return false;
  }
  showProgramConfirm.value = false;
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
  <n-card
    class="firmware-panel"
    :class="{ 'firmware-panel--dragover': isFirmwareDragOver }"
    style="flex: 1; display: flex; height: 100%;"
    :header-style="{ padding: '24px' }"
    @dragenter="handleFirmwareDragEnter"
    @dragover="handleFirmwareDragOver"
    @dragleave="handleFirmwareDragLeave"
    @drop="handleFirmwareDrop"
  >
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
          :title="errorDetail && errorDetail !== errorMessage ? errorDetail : undefined"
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
        :show="showProgramConfirm"
        :positive-text="programConfirmPositiveText"
        :negative-text="programConfirmNegativeText"
        @update:show="onProgramConfirmShow"
        @positive-click="handleProgramConfirmPositive"
        @negative-click="handleProgramConfirmNegative"
      >
        <template #trigger>
          <n-button
            :disabled="!canDownload"
            :loading="isCheckingFirmware"
            @click="checkFirmwareBeforeProgram"
          >
            {{ t('firmware_panel_download') }}
          </n-button>
        </template>
        {{ programConfirmContent }}
      </n-popconfirm>
      <n-button v-if="bootloaderFeature.upload" :disabled="!canUpload" @click="backupFirmware">
        {{ t('firmware_panel_upload') }}
      </n-button>

      <n-card class="firmware-source" size="small" :content-style="{ padding: '3px' }">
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
            <span v-if="firmwareLabel">{{ firmwareLabel }} · {{ formatBytes(firmwareSize) }}</span>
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
      :status="errorMessage ? 'error' : state === 'success' ? 'success' : 'default'"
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

    <div v-if="isFirmwareDragOver" class="firmware-drop-hint">
      <span class="firmware-drop-hint__text">{{ t('firmware_panel_drop_hint') }}</span>
    </div>
  </n-card>
</template>

<style scoped>
.firmware-panel { height: 100%; min-height: 0; position: relative; }
/* The overlay covers the whole card while a file is dragged over it. */
.firmware-panel--dragover { outline: 2px dashed var(--n-primary-color, #2080f0); outline-offset: -6px; }
.firmware-drop-hint {
  position: absolute;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 16px;
  text-align: center;
  pointer-events: none;
  background: var(--n-color);
  opacity: 0.94;
}
.firmware-drop-hint__text {
  color: var(--n-primary-color, #2080f0);
  font-size: 15px;
  font-weight: 500;
}
.firmware-summary { flex: 1 1 auto; min-width: 0; overflow-wrap: anywhere; }
/* Let the source card shrink so a long name or path wraps instead of
   overflowing the panel; the summary is never truncated. */
.firmware-source { flex: 1 1 auto; min-width: 0; }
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
