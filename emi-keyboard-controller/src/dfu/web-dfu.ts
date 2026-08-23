import type {
  USB,
  USBAlternateInterface,
  USBConfiguration,
  USBControlTransferParameters,
  USBDevice,
  USBDeviceFilter,
  USBInTransferResult,
  USBInterface,
} from './webusb-types';

export interface DfuUsbFilter {
  vendorId?: number;
  productId?: number;
  serialNumber?: string;
}

export interface DfuInterfaceSettings {
  configuration: USBConfiguration;
  interface: USBInterface;
  alternate: USBAlternateInterface;
}

export interface DfuFunctionalDescriptor {
  willDetach: boolean;
  manifestationTolerant: boolean;
  canUpload: boolean;
  canDownload: boolean;
  transferSize: number;
  detachTimeout: number;
  dfuVersion: number;
}

export interface DfuCapabilities extends DfuFunctionalDescriptor {
  protocol: 'runtime' | 'dfu';
  interfaceName: string;
}

export type DfuOperation = 'upload' | 'download';
export type DfuPhase = 'transfer' | 'manifest';

export interface DfuProgress {
  operation: DfuOperation;
  phase: DfuPhase;
  transferred: number;
  total: number;
  percentage: number | null;
}

export interface DfuTransferOptions {
  onProgress?: (progress: DfuProgress) => void | Promise<void>;
  signal?: AbortSignal;
}

export interface DfuUploadOptions extends DfuTransferOptions {
  maxSize?: number;
}

export interface DfuDeviceInfo {
  vendorId: number;
  productId: number;
  productName: string;
  manufacturerName: string;
  serialNumber: string;
  configurationValue: number;
  interfaceNumber: number;
  alternateSetting: number;
  interfaceName: string;
  capabilities: DfuCapabilities;
}

export class DfuError extends Error {
  constructor(message: string, public readonly cause?: unknown) {
    super(message);
    this.name = 'DfuError';
  }
}

export class DfuAbortError extends DfuError {
  constructor(message = 'DFU operation aborted') {
    super(message);
    this.name = 'DfuAbortError';
  }
}

export const DFU_REQUEST = {
  DETACH: 0x00,
  DOWNLOAD: 0x01,
  UPLOAD: 0x02,
  GET_STATUS: 0x03,
  CLEAR_STATUS: 0x04,
  GET_STATE: 0x05,
  ABORT: 0x06,
} as const;

export const DFU_STATE = {
  APP_IDLE: 0,
  APP_DETACH: 1,
  IDLE: 2,
  DOWNLOAD_SYNC: 3,
  DOWNLOAD_BUSY: 4,
  DOWNLOAD_IDLE: 5,
  MANIFEST_SYNC: 6,
  MANIFEST: 7,
  MANIFEST_WAIT_RESET: 8,
  UPLOAD_IDLE: 9,
  ERROR: 10,
} as const;

const DFU_STATUS_OK = 0;
const USB_DFU_CLASS = 0xfe;
const USB_DFU_SUBCLASS = 0x01;
const USB_DFU_RUNTIME_PROTOCOL = 0x01;
const USB_DFU_PROTOCOL = 0x02;
const GET_DESCRIPTOR = 0x06;
const CONFIGURATION_DESCRIPTOR = 0x02;
const DFU_FUNCTIONAL_DESCRIPTOR = 0x21;

interface DfuStatus {
  status: number;
  pollTimeout: number;
  state: number;
}

function usb(): USB | undefined {
  if (typeof navigator === 'undefined') return undefined;
  return navigator.usb;
}

function matchesFilter(device: USBDevice, filter: DfuUsbFilter): boolean {
  if (filter.vendorId !== undefined && device.vendorId !== filter.vendorId) return false;
  if (filter.productId !== undefined && device.productId !== filter.productId) return false;
  if (filter.serialNumber !== undefined && device.serialNumber !== filter.serialNumber) return false;
  return true;
}

function isDfuAlternate(alternate: USBAlternateInterface): boolean {
  return alternate.interfaceClass === USB_DFU_CLASS &&
    alternate.interfaceSubclass === USB_DFU_SUBCLASS &&
    (alternate.interfaceProtocol === USB_DFU_RUNTIME_PROTOCOL || alternate.interfaceProtocol === USB_DFU_PROTOCOL);
}

export function findDfuInterfaces(device: USBDevice): DfuInterfaceSettings[] {
  const matches: DfuInterfaceSettings[] = [];
  for (const configuration of device.configurations ?? []) {
    for (const intf of configuration.interfaces ?? []) {
      for (const alternate of intf.alternates ?? []) {
        if (isDfuAlternate(alternate)) {
          matches.push({ configuration, interface: intf, alternate });
        }
      }
    }
  }
  return matches;
}

/**
 * Discover authorized or user-selected USB DFU devices.
 * A runtime device is not returned: callers receive only devices exposing a
 * standard DFU interface, ready to be passed to WebDfuDevice.connect().
 */
export async function detectUSBDevice(
  filter: DfuUsbFilter | undefined,
  silent = false,
): Promise<USBDevice[]> {
  const usbApi = usb();
  if (!usbApi || !filter) return [];

  if (silent) {
    const devices = await usbApi.getDevices();
    return devices.filter((device) => matchesFilter(device, filter) && findDfuInterfaces(device).length > 0);
  }

  try {
    const device = await usbApi.requestDevice({ filters: [filter as USBDeviceFilter] });
    if (!matchesFilter(device, filter) || findDfuInterfaces(device).length === 0) return [];
    return [device];
  } catch (error) {
    const name = typeof DOMException !== 'undefined' && error instanceof DOMException ? error.name : '';
    if (name === 'AbortError' || name === 'NotFoundError') return [];
    throw error;
  }
}

function descriptorIndex(device: USBDevice, configuration: USBConfiguration): number {
  const index = device.configurations.indexOf(configuration);
  return index >= 0 ? index : 0;
}

function ensureData(result: USBInTransferResult, label: string): DataView {
  if (result.status !== 'ok' || !result.data) {
    throw new DfuError(`${label} failed: ${result.status}`);
  }
  return result.data;
}

function isDisconnectError(error: unknown): boolean {
  const text = String(error);
  return text.includes('NotFoundError') ||
    text.includes('Device unavailable') ||
    text.includes('device was disconnected') ||
    text.includes('Unable to reset the device');
}

function asAbortError(signal?: AbortSignal): DfuAbortError | undefined {
  return signal?.aborted ? new DfuAbortError() : undefined;
}

export class WebDfuDevice {
  private activeOperation: DfuOperation | null = null;
  private aborted = false;
  private opened = false;

  private constructor(
    public readonly device: USBDevice,
    public readonly settings: DfuInterfaceSettings,
    public readonly capabilities: DfuCapabilities,
  ) {}

  static async connect(device: USBDevice, interfaceIndex = 0): Promise<WebDfuDevice> {
    const interfaces = findDfuInterfaces(device);
    if (interfaces.length === 0) {
      throw new DfuError('The selected USB device does not expose a standard DFU interface.');
    }
    const settings = interfaces[interfaceIndex];
    if (!settings) throw new DfuError(`DFU interface ${interfaceIndex} was not found.`);

    const instance = new WebDfuDevice(device, settings, {
      willDetach: false,
      manifestationTolerant: false,
      canUpload: settings.alternate.interfaceProtocol === USB_DFU_PROTOCOL,
      canDownload: settings.alternate.interfaceProtocol === USB_DFU_PROTOCOL,
      transferSize: 1024,
      detachTimeout: 0,
      dfuVersion: 0,
      protocol: settings.alternate.interfaceProtocol === USB_DFU_RUNTIME_PROTOCOL ? 'runtime' : 'dfu',
      interfaceName: settings.alternate.interfaceName || '',
    });

    await instance.open();
    const descriptor = await instance.readFunctionalDescriptor();
    if (descriptor) {
      Object.assign(instance.capabilities, descriptor);
    }
    return instance;
  }

  get info(): DfuDeviceInfo {
    return {
      vendorId: this.device.vendorId,
      productId: this.device.productId,
      productName: this.device.productName || '',
      manufacturerName: this.device.manufacturerName || '',
      serialNumber: this.device.serialNumber || '',
      configurationValue: this.settings.configuration.configurationValue,
      interfaceNumber: this.settings.interface.interfaceNumber,
      alternateSetting: this.settings.alternate.alternateSetting,
      interfaceName: this.capabilities.interfaceName,
      capabilities: this.capabilities,
    };
  }

  private async open(): Promise<void> {
    if (!this.device.opened) await this.device.open();
    const configurationValue = this.settings.configuration.configurationValue;
    if (!this.device.configuration || this.device.configuration.configurationValue !== configurationValue) {
      await this.device.selectConfiguration(configurationValue);
    }
    const intfNumber = this.settings.interface.interfaceNumber;
    const selectedInterface = this.device.configuration?.interfaces[intfNumber];
    if (!selectedInterface) throw new DfuError(`DFU interface ${intfNumber} is unavailable.`);
    if (!selectedInterface.claimed) await this.device.claimInterface(intfNumber);
    const alternateSetting = this.settings.alternate.alternateSetting;
    if (!selectedInterface.alternate ||
        selectedInterface.alternate.alternateSetting !== alternateSetting ||
        selectedInterface.alternates.length > 1) {
      await this.device.selectAlternateInterface(intfNumber, alternateSetting);
    }
    this.opened = true;
  }

  async close(): Promise<void> {
    this.aborted = true;
    this.activeOperation = null;
    this.opened = false;
    if (this.device.opened) {
      try {
        await this.device.close();
      } catch {
        // The bootloader may have reset and disappeared after manifestation.
      }
    }
  }

  private ensureReady(): void {
    if (!this.opened || !this.device.opened) throw new DfuError('The DFU device is not open.');
  }

  private ensureNotAborted(signal?: AbortSignal): void {
    const aborted = asAbortError(signal);
    if (aborted || this.aborted) throw aborted ?? new DfuAbortError();
  }

  private async requestOut(request: number, data?: ArrayBuffer | ArrayBufferView, value = 0): Promise<number> {
    this.ensureReady();
    const result = await this.device.controlTransferOut({
      requestType: 'class',
      recipient: 'interface',
      request,
      value,
      index: this.settings.interface.interfaceNumber,
    }, data);
    if (result.status !== 'ok') throw new DfuError(`DFU request ${request} failed: ${result.status}`);
    return result.bytesWritten;
  }

  private async requestIn(request: number, length: number, value = 0): Promise<DataView> {
    this.ensureReady();
    const result = await this.device.controlTransferIn({
      requestType: 'class',
      recipient: 'interface',
      request,
      value,
      index: this.settings.interface.interfaceNumber,
    }, length);
    return ensureData(result, `DFU request ${request}`);
  }

  private async readFunctionalDescriptor(): Promise<DfuFunctionalDescriptor | undefined> {
    const index = descriptorIndex(this.device, this.settings.configuration);
    const headerResult = await this.device.controlTransferIn({
      requestType: 'standard',
      recipient: 'device',
      request: GET_DESCRIPTOR,
      value: CONFIGURATION_DESCRIPTOR << 8 | index,
      index: 0,
    }, 4);
    const header = ensureData(headerResult, 'Configuration descriptor header');
    const length = header.getUint16(2, true);
    const result = await this.device.controlTransferIn({
      requestType: 'standard',
      recipient: 'device',
      request: GET_DESCRIPTOR,
      value: CONFIGURATION_DESCRIPTOR << 8 | index,
      index: 0,
    }, length);
    const data = ensureData(result, 'Configuration descriptor');

    let currentInterface: { number: number; alternate: number } | undefined;
    for (let offset = 9; offset + 2 <= data.byteLength;) {
      const descriptorLength = data.getUint8(offset);
      if (descriptorLength < 2 || offset + descriptorLength > data.byteLength) break;
      const descriptorType = data.getUint8(offset + 1);
      if (descriptorType === 0x04 && descriptorLength >= 9) {
        currentInterface = {
          number: data.getUint8(offset + 2),
          alternate: data.getUint8(offset + 3),
        };
      } else if (descriptorType === DFU_FUNCTIONAL_DESCRIPTOR && descriptorLength >= 9 &&
                 currentInterface?.number === this.settings.interface.interfaceNumber &&
                 currentInterface.alternate === this.settings.alternate.alternateSetting) {
        const attributes = data.getUint8(offset + 2);
        return {
          willDetach: (attributes & 0x08) !== 0,
          manifestationTolerant: (attributes & 0x04) !== 0,
          canUpload: (attributes & 0x02) !== 0,
          canDownload: (attributes & 0x01) !== 0,
          transferSize: data.getUint16(offset + 5, true) || 1024,
          detachTimeout: data.getUint16(offset + 3, true),
          dfuVersion: data.getUint16(offset + 7, true),
        };
      }
      offset += descriptorLength;
    }
    return undefined;
  }

  private async getStatus(): Promise<DfuStatus> {
    const data = await this.requestIn(DFU_REQUEST.GET_STATUS, 6);
    return {
      status: data.getUint8(0),
      pollTimeout: data.getUint8(1) | (data.getUint8(2) << 8) | (data.getUint8(3) << 16),
      state: data.getUint8(4),
    };
  }

  private async clearStatus(): Promise<void> {
    await this.requestOut(DFU_REQUEST.CLEAR_STATUS);
  }

  private async clearErrorState(): Promise<void> {
    const state = (await this.requestIn(DFU_REQUEST.GET_STATE, 1)).getUint8(0);
    if (state === DFU_STATE.ERROR) await this.clearStatus();
  }

  private async pollUntil(predicate: (state: number) => boolean, signal?: AbortSignal): Promise<DfuStatus> {
    let status = await this.getStatus();
    while (!predicate(status.state) && status.state !== DFU_STATE.ERROR) {
      this.ensureNotAborted(signal);
      await new Promise((resolve) => window.setTimeout(resolve, status.pollTimeout));
      status = await this.getStatus();
    }
    return status;
  }

  private begin(operation: DfuOperation): void {
    if (this.activeOperation) throw new DfuError(`A DFU ${this.activeOperation} operation is already running.`);
    this.ensureReady();
    this.aborted = false;
    this.activeOperation = operation;
  }

  private end(): void {
    this.activeOperation = null;
  }

  async abort(): Promise<void> {
    this.aborted = true;
    if (!this.opened || !this.device.opened) {
      this.activeOperation = null;
      return;
    }
    try {
      await this.requestOut(DFU_REQUEST.ABORT);
    } finally {
      this.activeOperation = null;
    }
  }

  async upload(options: DfuUploadOptions = {}): Promise<Blob> {
    if (!this.capabilities.canUpload) throw new DfuError('This DFU interface does not support upload.');
    this.begin('upload');
    try {
      await this.clearErrorState();
      const transferSize = this.capabilities.transferSize || 1024;
      const maxSize = options.maxSize ?? Infinity;
      const blocks: ArrayBuffer[] = [];
      let transaction = 0;
      let transferred = 0;
      let result: DataView;
      let requestedLength = transferSize;
      do {
        this.ensureNotAborted(options.signal);
        requestedLength = Math.min(transferSize, maxSize - transferred);
        result = await this.requestIn(DFU_REQUEST.UPLOAD, requestedLength, transaction++);
        if (result.byteLength > 0) {
          const buffer = new Uint8Array(result.byteLength);
          buffer.set(new Uint8Array(result.buffer, result.byteOffset, result.byteLength));
          blocks.push(buffer.buffer);
          transferred += result.byteLength;
        }
        await options.onProgress?.({
          operation: 'upload',
          phase: 'transfer',
          transferred,
          total: Number.isFinite(maxSize) ? maxSize : 0,
          percentage: Number.isFinite(maxSize) && maxSize > 0 ? Math.min(100, transferred / maxSize * 100) : null,
        });
      } while (transferred < maxSize && result.byteLength === requestedLength);

      if (Number.isFinite(maxSize) && transferred >= maxSize) {
        await this.abortToIdle();
      }
      return new Blob(blocks, { type: 'application/octet-stream' });
    } finally {
      this.end();
    }
  }

  async download(data: ArrayBuffer | Uint8Array, options: DfuTransferOptions = {}): Promise<void> {
    if (!this.capabilities.canDownload) throw new DfuError('This DFU interface does not support download.');
    this.begin('download');
    try {
      await this.clearErrorState();
      const bytes = data instanceof Uint8Array ? data : new Uint8Array(data);
      if (bytes.byteLength === 0) throw new DfuError('The firmware file is empty.');
      const transferSize = this.capabilities.transferSize || 1024;
      let transaction = 0;
      let transferred = 0;
      await options.onProgress?.({ operation: 'download', phase: 'transfer', transferred: 0, total: bytes.byteLength, percentage: 0 });

      while (transferred < bytes.byteLength) {
        this.ensureNotAborted(options.signal);
        const end = Math.min(transferred + transferSize, bytes.byteLength);
        const chunk = bytes.slice(transferred, end);
        const bytesWritten = await this.requestOut(DFU_REQUEST.DOWNLOAD, chunk, transaction++);
        const status = await this.pollUntil((state) => state === DFU_STATE.DOWNLOAD_IDLE, options.signal);
        if (status.status !== DFU_STATUS_OK) throw new DfuError(`DFU download failed with status ${status.status}.`);
        transferred = Math.min(transferred + bytesWritten, bytes.byteLength);
        await options.onProgress?.({ operation: 'download', phase: 'transfer', transferred, total: bytes.byteLength, percentage: transferred / bytes.byteLength * 100 });
      }

      await this.requestOut(DFU_REQUEST.DOWNLOAD, new ArrayBuffer(0), transaction++);
      await options.onProgress?.({ operation: 'download', phase: 'manifest', transferred, total: bytes.byteLength, percentage: 100 });

      if (this.capabilities.manifestationTolerant) {
        const status = await this.pollUntil((state) => state === DFU_STATE.IDLE || state === DFU_STATE.MANIFEST_WAIT_RESET, options.signal);
        if (status.status !== DFU_STATUS_OK) throw new DfuError(`DFU manifest failed with status ${status.status}.`);
      } else {
        try {
          const status = await this.getStatus();
          if (status.status !== DFU_STATUS_OK) throw new DfuError(`DFU manifest failed with status ${status.status}.`);
        } catch (error) {
          if (!isDisconnectError(error)) throw error;
        }
      }

      try {
        await this.device.reset();
      } catch (error) {
        if (!isDisconnectError(error)) throw error;
      }
    } finally {
      this.end();
    }
  }

  private async abortToIdle(): Promise<void> {
    await this.requestOut(DFU_REQUEST.ABORT);
    let state = (await this.requestIn(DFU_REQUEST.GET_STATE, 1)).getUint8(0);
    if (state === DFU_STATE.ERROR) {
      await this.clearStatus();
      state = (await this.requestIn(DFU_REQUEST.GET_STATE, 1)).getUint8(0);
    }
    if (state !== DFU_STATE.IDLE) throw new DfuError(`Failed to return DFU device to idle state: ${state}.`);
  }
}
