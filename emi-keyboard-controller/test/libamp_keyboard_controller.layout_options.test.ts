import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
import { LibampKeyboardController } from '../src/controllers/libamp_keyboard_controller/controller';
import {
  MAX_LAYOUT_GROUPS,
  applyLayoutOptions,
  decodeLayoutOptions,
  encodeLayoutOptions,
  maxLayoutOptionIndex,
  normalizeLayoutIndices,
} from '../src/interface';
import { decodeFrame, MockHidDevice, responseFor } from './support/hid';

// zellia 60 的标签形态：单标签分组只有"非默认"一个开关，多标签分组从 0 开始枚举。
const zellia60Labels = [["Spilt backspace"], ["Spilt left shift"], ["Spilt enter"], ["7u space bar", "7u spilt space bar"]];
// zellia starlight 的空格分组有 4 个变体 —— 这是"每组 4 bit"而非 2 bit 的理由。
const starlightLabels = [["Spilt backspace"], ["Spilt enter"], ["6.25u space bar", "6.25u spilt space bar", "7u space bar", "7u spilt space bar"]];

describe('layout option encoding', () => {
  it('packs one group per 4 bits, lowest group in the lowest bits', () => {
    expect(encodeLayoutOptions([1, 0, 0, 1])).toBe(0x1001n);
    expect(encodeLayoutOptions([0, 1])).toBe(0x10n);
    expect(encodeLayoutOptions([])).toBe(0n);
  });

  it('has room for a group with four variants', () => {
    // starlight 的空格分组可取值 0..3；用 2 bit 编码时这里会溢出。
    const value = encodeLayoutOptions([0, 0, 3]);
    expect(decodeLayoutOptions(value, 3)).toEqual([0, 0, 3]);
    expect(maxLayoutOptionIndex(starlightLabels[2])).toBe(3);
  });

  it('uses all 16 groups without sign issues', () => {
    const indices = new Array(MAX_LAYOUT_GROUPS).fill(0).map((_, i) => (i % 2 === 0 ? 1 : 0));
    const decoded = decodeLayoutOptions(encodeLayoutOptions(indices), MAX_LAYOUT_GROUPS);
    expect(decoded).toEqual(indices);
    // 最高一组落在 bit 60..63，仍必须被完整取出。
    expect(decodeLayoutOptions(0xf000_0000_0000_0000n, MAX_LAYOUT_GROUPS)[MAX_LAYOUT_GROUPS - 1]).toBe(15);
  });

  it('stores unusable indices as the default variant', () => {
    expect(encodeLayoutOptions([-1, 1.5, NaN, 99])).toBe(0n);
    expect(encodeLayoutOptions([undefined as unknown as number, 1])).toBe(0x10n);
  });

  it('ignores groups beyond the 64-bit field', () => {
    const tooMany = new Array(MAX_LAYOUT_GROUPS + 4).fill(1);
    expect(decodeLayoutOptions(encodeLayoutOptions(tooMany), MAX_LAYOUT_GROUPS)).toEqual(new Array(MAX_LAYOUT_GROUPS).fill(1));
  });
});

describe('layout option normalization', () => {
  it('keeps a saved selection the current layout still offers', () => {
    expect(normalizeLayoutIndices(zellia60Labels, [1, 0, 1, 1])).toEqual([1, 0, 1, 1]);
  });

  it('treats a single-label group as a switch', () => {
    expect(maxLayoutOptionIndex(["Spilt backspace"])).toBe(1);
    expect(maxLayoutOptionIndex(zellia60Labels[3])).toBe(1);
    expect(maxLayoutOptionIndex([])).toBe(0);
  });

  it('falls back to the default variant for unusable values', () => {
    expect(normalizeLayoutIndices(zellia60Labels, undefined)).toEqual([0, 0, 0, 0]);
    expect(normalizeLayoutIndices(zellia60Labels, [1, 2, 9, 1])).toEqual([1, 0, 0, 1]);
    expect(normalizeLayoutIndices(undefined, [1])).toEqual([]);
  });
});

describe('device-backed selection', () => {
  it('returns the device value when the layout offers it', () => {
    expect(applyLayoutOptions(zellia60Labels, encodeLayoutOptions([1, 0, 0, 1]))).toEqual([1, 0, 0, 1]);
  });

  it('falls back to the default layout when the device has nothing', () => {
    expect(applyLayoutOptions(zellia60Labels, null)).toEqual([0, 0, 0, 0]);
    // 新板子上文件尚未建立时，固件回显上位机发去的全 0。
    expect(applyLayoutOptions(zellia60Labels, 0n)).toEqual([0, 0, 0, 0]);
  });

  it('repairs a value saved for a different layout', () => {
    // 设备上存的是 4 组的选择，换到只有 3 组的布局上：多出的组被丢弃，越界的退回默认。
    const savedElsewhere = encodeLayoutOptions([1, 1, 3, 1]);
    expect(applyLayoutOptions(starlightLabels, savedElsewhere)).toEqual([1, 1, 3]);
    expect(applyLayoutOptions(zellia60Labels, encodeLayoutOptions([1, 1, 3]))).toEqual([1, 1, 0, 0]);
  });
});

type ControllerInternals = {
  handleInputReport: (event: HIDInputReportEvent) => void;
};

type DecodedFrame = ReturnType<typeof decodeFrame>;

const internals = (controller: LibampKeyboardController) => controller as unknown as ControllerInternals;

const GET = 0x02;
const SET = 0x01;
const LAYOUT_OPTIONS = 0x0f;
const REPORT_SIZE = 64;
/** 固件 PacketLayoutOptions：code(1)+id(1)+type(1)+layout_options(8, uint64 LE) */
const LAYOUT_OPTIONS_OFFSET = 3;
const LAYOUT_OPTIONS_BYTES = 8;

beforeEach(() => {
  vi.spyOn(console, 'log').mockImplementation(() => undefined);
  vi.spyOn(console, 'debug').mockImplementation(() => undefined);
  vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

function wireAutoResponder(
  controller: LibampKeyboardController,
  responder: (request: DecodedFrame) => Uint8Array | undefined,
): MockHidDevice {
  const device = new MockHidDevice();
  controller.device = device as unknown as HIDDevice;
  device.opened = true;
  device.addEventListener('inputreport', internals(controller).handleInputReport as EventListener);
  device.onSend = report => {
    const response = responder(decodeFrame(report));
    if (response) {
      device.emitInput(response);
    }
  };
  return device;
}

/** 把测试记录的帧还原成完整 Report，便于按绝对偏移解析。 */
function framePacket(frame: DecodedFrame): Uint8Array {
  const packet = new Uint8Array(REPORT_SIZE);
  packet[0] = frame.code;
  packet[1] = frame.id;
  packet[2] = frame.type;
  packet.set(frame.body, 3);
  return packet;
}

/** 固件把 8 字节原样存成文件；这里用它作为响应体（body 起始即绝对偏移 3）。 */
function layoutOptionsBody(value: bigint): Uint8Array {
  const body = new Uint8Array(REPORT_SIZE - LAYOUT_OPTIONS_OFFSET);
  new DataView(body.buffer).setBigUint64(0, value, true);
  return body;
}

function readLayoutOptions(packet: Uint8Array): bigint {
  return new DataView(packet.buffer, packet.byteOffset, packet.byteLength)
    .getBigUint64(LAYOUT_OPTIONS_OFFSET, true);
}

describe('layout options packet', () => {
  it('reads the stored value with a GET packet whose payload starts zeroed', async () => {
    const controller = new LibampKeyboardController();
    const sent: DecodedFrame[] = [];
    const stored = 0x1234_5678_9abc_def0n;
    wireAutoResponder(controller, request => {
      sent.push(request);
      return responseFor(request, layoutOptionsBody(stored));
    });

    await expect(controller.get_layout_options()).resolves.toBe(stored);

    const packet = framePacket(sent[0]);
    expect([packet[0], packet[2]]).toEqual([GET, LAYOUT_OPTIONS]);
    // 未知 type 的包在固件里也会被原样回显，所以请求必须是全 0：
    // 这样不支持该包的旧固件回显出来的就是"全部使用默认装配"，而不是随机值。
    expect(packet.slice(LAYOUT_OPTIONS_OFFSET, LAYOUT_OPTIONS_OFFSET + LAYOUT_OPTIONS_BYTES))
      .toEqual(new Uint8Array(LAYOUT_OPTIONS_BYTES));
  });

  it('writes the value as a little-endian uint64 right after the header', async () => {
    const controller = new LibampKeyboardController();
    const sent: DecodedFrame[] = [];
    wireAutoResponder(controller, request => {
      sent.push(request);
      return responseFor(request);
    });

    const value = 0x0000_0000_0000_1001n;
    await controller.set_layout_options(value);

    const packet = framePacket(sent[0]);
    expect([packet[0], packet[2]]).toEqual([SET, LAYOUT_OPTIONS]);
    expect(readLayoutOptions(packet)).toBe(value);
    // 字节序断言：小端下 0x1001 落在 offset 3、4，其余字节为 0。
    expect([packet[3], packet[4]]).toEqual([0x01, 0x10]);
    expect(packet.slice(5, 5 + LAYOUT_OPTIONS_BYTES - 2)).toEqual(new Uint8Array(LAYOUT_OPTIONS_BYTES - 2));
  });

  it('round-trips a value through a simulated device file', async () => {
    const controller = new LibampKeyboardController();
    let stored = 0n;
    wireAutoResponder(controller, request => {
      if (request.type === LAYOUT_OPTIONS && request.code === SET) {
        stored = readLayoutOptions(framePacket(request));
      }
      return responseFor(request, layoutOptionsBody(stored));
    });

    await controller.set_layout_options(0x0000_0000_0000_3001n);
    await expect(controller.get_layout_options()).resolves.toBe(0x3001n);
  });

  it('keeps the high bit usable and does not sign-extend', async () => {
    const controller = new LibampKeyboardController();
    wireAutoResponder(controller, request => {
      return responseFor(request, layoutOptionsBody(0xffff_ffff_ffff_ffffn));
    });

    await expect(controller.get_layout_options()).resolves.toBe(0xffff_ffff_ffff_ffffn);
  });

  it('returns null instead of throwing when the device does not answer', async () => {
    const controller = new LibampKeyboardController();
    // 不应答 → enqueueCommand 在 200ms 后超时，读取必须退化为 null 而不是抛出。
    wireAutoResponder(controller, () => undefined);

    await expect(controller.get_layout_options()).resolves.toBeNull();
  });
});
