export interface DecodedFrame {
  channel: number;
  flags: number;
  status: number;
  sessionId: number;
  requestId: number;
  opcode: number;
  payload: Uint8Array;
}

type InputReportListener = (event: HIDInputReportEvent) => void;
type DisconnectListener = (event: HIDConnectionEvent) => void;

function toUint8Array(data: BufferSource): Uint8Array {
  if (data instanceof ArrayBuffer) return new Uint8Array(data);
  return new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
}

export class MockHidDevice {
  opened = false;
  readonly sentReports: Uint8Array[] = [];
  onSend?: (report: Uint8Array) => void | Promise<void>;
  private readonly inputListeners = new Set<InputReportListener>();

  async open(): Promise<void> { this.opened = true; }
  async close(): Promise<void> { this.opened = false; }

  async sendReport(_reportId: number, data: BufferSource): Promise<void> {
    const report = new Uint8Array(toUint8Array(data));
    this.sentReports.push(report);
    await this.onSend?.(report);
  }

  addEventListener(type: string, listener: EventListener): void {
    if (type === 'inputreport') this.inputListeners.add(listener as InputReportListener);
  }

  removeEventListener(type: string, listener: EventListener): void {
    if (type === 'inputreport') this.inputListeners.delete(listener as InputReportListener);
  }

  emitInput(frame: Uint8Array): void {
    const data = new DataView(frame.buffer, frame.byteOffset, frame.byteLength);
    const event = { data } as HIDInputReportEvent;
    this.inputListeners.forEach(listener => listener(event));
  }

  get inputListenerCount(): number { return this.inputListeners.size; }
}

export class MockHidManager {
  private readonly disconnectListeners = new Set<DisconnectListener>();

  addEventListener(type: string, listener: EventListener): void {
    if (type === 'disconnect') this.disconnectListeners.add(listener as DisconnectListener);
  }

  removeEventListener(type: string, listener: EventListener): void {
    if (type === 'disconnect') this.disconnectListeners.delete(listener as DisconnectListener);
  }

  emitDisconnect(device: MockHidDevice): void {
    const event = { device } as HIDConnectionEvent;
    this.disconnectListeners.forEach(listener => listener(event));
  }

  get disconnectListenerCount(): number { return this.disconnectListeners.size; }
}

export function installMockNavigator(hid = new MockHidManager()): MockHidManager {
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { hid } });
  return hid;
}

export function decodeFrame(report: Uint8Array): DecodedFrame {
  const view = new DataView(report.buffer, report.byteOffset, report.byteLength);
  const payloadLength = view.getUint16(10, true);
  return {
    channel: report[2] >> 4,
    flags: report[2] & 0x0f,
    status: report[3],
    sessionId: view.getUint16(4, true),
    requestId: view.getUint16(6, true),
    opcode: view.getUint16(8, true),
    payload: report.slice(12, 12 + payloadLength),
  };
}

export function makeFrame({
  channel = 0,
  flags = 0,
  status = 0,
  sessionId = 1,
  requestId = 0,
  opcode,
  payload = new Uint8Array(),
}: Partial<DecodedFrame> & Pick<DecodedFrame, 'opcode'>): Uint8Array {
  if (payload.length > 52) throw new Error('AMP v4 payload exceeds 52 bytes');
  const frame = new Uint8Array(64);
  const view = new DataView(frame.buffer);
  frame[0] = 0x41;
  frame[1] = 4;
  frame[2] = (channel << 4) | flags;
  frame[3] = status;
  view.setUint16(4, sessionId, true);
  view.setUint16(6, requestId, true);
  view.setUint16(8, opcode, true);
  view.setUint16(10, payload.length, true);
  frame.set(payload, 12);
  return frame;
}

export function responseFor(
  request: DecodedFrame,
  payload = new Uint8Array(),
  options: { status?: number; channel?: number; opcode?: number } = {},
): Uint8Array {
  return makeFrame({
    channel: options.channel ?? request.channel,
    flags: 0x01,
    status: options.status ?? 0,
    sessionId: request.sessionId,
    requestId: request.requestId,
    opcode: options.opcode ?? request.opcode,
    payload,
  });
}

export function flushPromises(): Promise<void> {
  return new Promise(resolve => queueMicrotask(resolve));
}
