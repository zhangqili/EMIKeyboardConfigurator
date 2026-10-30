import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LibampKeyboardController, SessionCancelledError, TransactionSession } from '../src/controllers/libamp_keyboard_controller/controller';
import { OholeoKeyboardV2Controller } from '../src/controllers/oholeo_keyboard_v2_controller/controller';
import { AdvancedKey, KeyboardStatistics, normalizeStatistics } from '../src/interface';
import {
  decodeFrame,
  MockHidDevice,
  responseFor,
} from './support/hid';

type ControllerInternals = {
  handleInputReport: (event: HIDInputReportEvent) => void;
};

type DecodedFrame = ReturnType<typeof decodeFrame>;
type KeyCountEntry = { key_index: number; count: number };

const internals = (controller: LibampKeyboardController) => controller as unknown as ControllerInternals;

const GET = 0x02;
const SET = 0x01;
const RECORD = 0x0e;
const RECORD_RUNTIME = 0x00;
const RECORD_KEY_COUNT = 0x01;
const RECORD_KEY_COUNT_SINCE_BOOT = 0x02;

// 测试侧独立实现的 RECORD 布局，用来交叉校验控制器内的编解码
const KEY_COUNT_HEADER_SIZE = 6;
const KEY_COUNT_ENTRY_SIZE = 6;
const KEY_COUNT_MAX_ENTRIES = 9;
const RUNTIME_OFFSET = 12;

function writeKeyCountEntries(packet: Uint8Array, entries: readonly KeyCountEntry[]): void {
  const view = new DataView(packet.buffer, packet.byteOffset, packet.byteLength);
  view.setUint16(4, entries.length, true);
  entries.forEach((entry, index) => {
    const offset = KEY_COUNT_HEADER_SIZE + index * KEY_COUNT_ENTRY_SIZE;
    view.setUint16(offset, entry.key_index, true);
    view.setUint32(offset + 2, entry.count, true);
  });
}

function readKeyCountEntries(packet: Uint8Array): KeyCountEntry[] {
  const view = new DataView(packet.buffer, packet.byteOffset, packet.byteLength);
  const length = view.getUint16(4, true);
  return Array.from({ length }, (_, index) => {
    const offset = KEY_COUNT_HEADER_SIZE + index * KEY_COUNT_ENTRY_SIZE;
    return { key_index: view.getUint16(offset, true), count: view.getUint32(offset + 2, true) };
  });
}

function writeRuntime(packet: Uint8Array, runtime: number): void {
  const view = new DataView(packet.buffer, packet.byteOffset, packet.byteLength);
  view.setUint32(RUNTIME_OFFSET, runtime >>> 0, true);
  view.setUint32(RUNTIME_OFFSET + 4, Math.floor(runtime / 0x100000000) >>> 0, true);
}

function readRuntime(packet: Uint8Array): number {
  return Number(new DataView(packet.buffer, packet.byteOffset, packet.byteLength).getBigUint64(RUNTIME_OFFSET, true));
}

beforeEach(() => {
  vi.spyOn(console, 'log').mockImplementation(() => undefined);
  vi.spyOn(console, 'debug').mockImplementation(() => undefined);
  vi.spyOn(console, 'warn').mockImplementation(() => undefined);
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

function wireInput(controller: LibampKeyboardController): MockHidDevice {
  const device = new MockHidDevice();
  controller.device = device as unknown as HIDDevice;
  device.opened = true;
  device.addEventListener('inputreport', internals(controller).handleInputReport as EventListener);
  return device;
}

/** 把测试记录的帧还原成完整 Report，便于按绝对偏移解析。 */
function framePacket(frame: DecodedFrame): Uint8Array {
  const packet = new Uint8Array(64);
  packet[0] = frame.code;
  packet[1] = frame.id;
  packet[2] = frame.type;
  packet.set(frame.body, 3);
  return packet;
}

function statisticsPacket(subCommand: number, id = 99): Uint8Array {
  const packet = new Uint8Array(64);
  packet[0] = GET;
  packet[1] = id;
  packet[2] = RECORD;
  packet[3] = subCommand;
  return packet;
}

/** 72 keys = ADVANCED_KEY_NUM(69) + KEY_NUM(3) on the reference firmware. */
const TOTAL_KEY_NUM = 72;

function makeController(keyCount: number = TOTAL_KEY_NUM): LibampKeyboardController {
  const controller = new LibampKeyboardController();
  controller.keymap = [new Array<number>(keyCount).fill(0)];
  controller.advanced_keys = new Array(keyCount).fill(null).map(() => new AdvancedKey());
  return controller;
}

/** 用于配置读取流程的最小状态：1 个高级键、3 个键位、无动态键/宏/脚本。 */
function minimalController(): LibampKeyboardController {
  const controller = new LibampKeyboardController();
  controller.keymap = [new Array<number>(3).fill(0)];
  controller.advanced_keys = [new AdvancedKey()];
  controller.dynamic_keys = [];
  controller.macros = [[]];
  controller.profile_number = 1;
  controller.feature.rgb_flag = false;
  controller.feature.script_level = 0;
  return controller;
}

/** 用给定的按键计数与运行时长模拟固件的 RECORD 回包。 */
function statisticsResponder(
  counts: number[],
  runtime: number,
  sent: DecodedFrame[] = [],
  bootCounts: number[] = [],
) {
  return (request: DecodedFrame): Uint8Array => {
    sent.push(request);
    const response = responseFor(request);
    if (request.code === GET && request.type === RECORD) {
      if (request.body[0] === RECORD_RUNTIME) {
        writeRuntime(response, runtime);
      } else if (request.body[0] === RECORD_KEY_COUNT) {
        writeKeyCountEntries(response, readKeyCountEntries(response).map(entry => ({
          key_index: entry.key_index,
          count: counts[entry.key_index] ?? 0,
        })));
      } else if (request.body[0] === RECORD_KEY_COUNT_SINCE_BOOT) {
        writeKeyCountEntries(response, readKeyCountEntries(response).map(entry => ({
          key_index: entry.key_index,
          count: bootCounts[entry.key_index] ?? 0,
        })));
      }
    }
    return response;
  };
}

describe('libamp RECORD packet layout', () => {
  it('writes key count entries at the layout offsets used by the firmware', async () => {
    const controller = makeController(3);
    const sent: DecodedFrame[] = [];
    wireAutoResponder(controller, statisticsResponder([0, 0, 0], 0, sent));

    await controller.write_key_counts([7, 9, 11]);

    const packet = framePacket(sent[0]);
    const view = new DataView(packet.buffer);
    expect([packet[0], packet[2], packet[3]]).toEqual([SET, RECORD, RECORD_KEY_COUNT]);
    expect(view.getUint16(4, true)).toBe(3); // length
    expect(view.getUint16(6, true)).toBe(0); // data[0].key_index
    expect(view.getUint32(8, true)).toBe(7); // data[0].count
    expect(view.getUint16(12, true)).toBe(1);
    expect(view.getUint32(14, true)).toBe(9);
    expect(view.getUint16(18, true)).toBe(2);
    expect(view.getUint32(20, true)).toBe(11);
  });

  it('writes counters missing from the array as zero', async () => {
    const controller = makeController(3);
    const sent: DecodedFrame[] = [];
    wireAutoResponder(controller, statisticsResponder([0, 0, 0], 0, sent));

    await controller.write_key_counts([5]);

    expect(readKeyCountEntries(framePacket(sent[0]))).toEqual([
      { key_index: 0, count: 5 },
      { key_index: 1, count: 0 },
      { key_index: 2, count: 0 },
    ]);
  });

  it('round-trips a runtime larger than 32 bits', async () => {
    const controller = makeController(1);
    const sent: DecodedFrame[] = [];
    wireAutoResponder(controller, statisticsResponder([0], 0, sent));
    const runtime = 0x1_0000_0000 + 4242;

    await controller.write_runtime(runtime);
    expect(readRuntime(framePacket(sent[0]))).toBe(runtime);
    expect(sent[0].body[0]).toBe(RECORD_RUNTIME);

    // 设备回报超过 32 位的运行时长时也必须完整解析
    wireAutoResponder(controller, request => {
      const response = responseFor(request);
      if (request.code === GET && request.body[0] === RECORD_RUNTIME) {
        new DataView(response.buffer).setBigUint64(RUNTIME_OFFSET, BigInt(runtime), true);
      }
      return response;
    });
    await expect(controller.read_runtime()).resolves.toBe(runtime);
  });

  it('pages key indices into reports of at most nine entries', async () => {
    const controller = makeController(20);
    const sent: DecodedFrame[] = [];
    wireAutoResponder(controller, statisticsResponder(new Array(20).fill(0), 0, sent));

    await controller.read_key_counts();

    expect(sent).toHaveLength(3);
    const pages = sent.map(frame => readKeyCountEntries(framePacket(frame)).map(entry => entry.key_index));
    expect(pages).toEqual([
      [0, 1, 2, 3, 4, 5, 6, 7, 8],
      [9, 10, 11, 12, 13, 14, 15, 16, 17],
      [18, 19],
    ]);
    for (const frame of sent) {
      const entries = readKeyCountEntries(framePacket(frame));
      expect(entries.length).toBeLessThanOrEqual(KEY_COUNT_MAX_ENTRIES);
      // GET 请求只填索引，计数由固件回填
      expect(entries.every(entry => entry.count === 0)).toBe(true);
    }
  });

  it('caps the number of requested keys', () => {
    const controller = makeController(300);
    expect(controller.get_statistics_key_count()).toBe(256);
    const fallback = new LibampKeyboardController();
    fallback.keymap = [];
    fallback.advanced_keys = new Array(5).fill(null).map(() => new AdvancedKey());
    expect(fallback.get_statistics_key_count()).toBe(5);
  });

  it('normalizes statistics snapshots and copies key counts', () => {
    const source = [1, 2, 3];
    const statistics = normalizeStatistics({ runtime: 1500, key_counts: source });
    expect(statistics).toBeInstanceOf(KeyboardStatistics);
    expect(statistics.runtime).toBe(1500);
    expect(statistics.key_counts).toEqual(source);
    expect(statistics.key_counts).not.toBe(source);
    expect(normalizeStatistics().key_counts).toEqual([]);
  });
});

describe('statistics capability flag', () => {
  it('is opt-in per controller', () => {
    // 统计信息属于可选能力：基类默认关闭，由支持该固件能力的型号显式启用
    expect(new LibampKeyboardController().get_feature().statistics_flag).toBe(false);
    expect(new OholeoKeyboardV2Controller().get_feature().statistics_flag).toBe(true);
  });

  it('skips the statistics read during configuration load while disabled', async () => {
    const controller = minimalController();
    expect(controller.get_feature().statistics_flag).toBe(false);
    const sent: DecodedFrame[] = [];
    wireAutoResponder(controller, request => {
      sent.push(request);
      return responseFor(request);
    });

    await controller.read_data();

    expect(sent.length).toBeGreaterThan(0);
    expect(sent.some(frame => frame.type === RECORD)).toBe(false);
    expect(controller.get_statistics().key_counts).toEqual([]);
  });

  it('reads statistics during configuration load when enabled', async () => {
    const controller = minimalController();
    controller.feature.statistics_flag = true;
    const sent: DecodedFrame[] = [];
    wireAutoResponder(controller, request => {
      sent.push(request);
      return responseFor(request);
    });

    await controller.read_data();

    // 3 个键位 = 累计计数 + 本次启动计数 + 运行时长
    expect(sent.filter(frame => frame.type === RECORD).map(frame => frame.body[0]))
      .toEqual([RECORD_KEY_COUNT, RECORD_KEY_COUNT_SINCE_BOOT, RECORD_RUNTIME]);
    expect(controller.get_statistics().key_counts).toEqual([0, 0, 0]);
  });
});

describe('LibampKeyboardController statistics', () => {
  it.each(['total', 'boot'] as const)('only reads %s counters and runtime when a scope is selected', async scope => {
    const controller = makeController();
    const cachedTotals = new Array(TOTAL_KEY_NUM).fill(100);
    const cachedBootCounts = new Array(TOTAL_KEY_NUM).fill(2);
    controller.set_statistics(new KeyboardStatistics({
      key_counts: cachedTotals, key_counts_since_boot: cachedBootCounts,
    }));
    const totals = Array.from({ length: TOTAL_KEY_NUM }, (_, index) => 1000 + index);
    const bootCounts = Array.from({ length: TOTAL_KEY_NUM }, (_, index) => index * 2);
    const sent: DecodedFrame[] = [];
    const responder = statisticsResponder(totals, 9000, sent, bootCounts);
    wireAutoResponder(controller, request => {
      const response = responder(request);
      if (request.body[0] === RECORD_RUNTIME) new DataView(response.buffer).setBigUint64(4, 500n, true);
      return response;
    });
    const updated = vi.fn();
    controller.addEventListener('updateStatistics', updated);

    const statistics = await controller.read_statistics_for_scope(scope);

    expect(sent.map(frame => frame.body[0])).toEqual([
      ...new Array(8).fill(scope === 'total' ? RECORD_KEY_COUNT : RECORD_KEY_COUNT_SINCE_BOOT),
      RECORD_RUNTIME,
    ]);
    expect(sent.every(frame => frame.code === GET && frame.type === RECORD)).toBe(true);
    expect(statistics.key_counts).toEqual(scope === 'total' ? totals : cachedTotals);
    expect(statistics.key_counts_since_boot).toEqual(scope === 'boot' ? bootCounts : cachedBootCounts);
    expect(statistics.runtime).toBe(9000);
    expect(statistics.uptime).toBe(500);
    expect(controller.get_statistics()).toBe(statistics);
    expect(updated).toHaveBeenCalledTimes(1);
  });

  it('updates the newly selected scope while keeping the last reading of the previous scope', async () => {
    const controller = makeController(3);
    const sent: DecodedFrame[] = [];
    wireAutoResponder(controller, statisticsResponder([100, 200, 300], 9000, sent, [1, 2, 3]));

    await controller.read_statistics_for_scope('total');
    await controller.read_statistics_for_scope('boot');

    expect(sent.map(frame => frame.body[0])).toEqual([
      RECORD_KEY_COUNT, RECORD_RUNTIME, RECORD_KEY_COUNT_SINCE_BOOT, RECORD_RUNTIME,
    ]);
    expect(controller.get_statistics()).toMatchObject({
      key_counts: [100, 200, 300], key_counts_since_boot: [1, 2, 3],
    });
  });

  it('reads paged boot counts independently of the persisted totals', async () => {
    const controller = makeController();
    const totals = Array.from({ length: TOTAL_KEY_NUM }, (_, index) => 1000 + index);
    const bootCounts = Array.from({ length: TOTAL_KEY_NUM }, (_, index) => index * 2);
    bootCounts[TOTAL_KEY_NUM - 1] = 0xffffffff;
    const sent: DecodedFrame[] = [];
    wireAutoResponder(controller, statisticsResponder(totals, 9000, sent, bootCounts));
    const updated = vi.fn();
    controller.addEventListener('updateStatistics', updated);

    const statistics = await controller.read_statistics();

    expect(statistics.key_counts).toEqual(totals);
    expect(statistics.key_counts_since_boot).toEqual(bootCounts);
    expect(sent.map(frame => frame.body[0])).toEqual([
      ...new Array(8).fill(RECORD_KEY_COUNT),
      ...new Array(8).fill(RECORD_KEY_COUNT_SINCE_BOOT),
      RECORD_RUNTIME,
    ]);
    expect(sent.every(frame => frame.code === GET)).toBe(true);
    expect(readKeyCountEntries(framePacket(sent[8]))).toEqual(
      Array.from({ length: 9 }, (_, key_index) => ({ key_index, count: 0 })),
    );
    expect(updated).toHaveBeenCalledTimes(1);
  });


  it('accepts supported boot counters when all keys have zero presses', async () => {
    const controller = makeController(3);
    wireAutoResponder(controller, statisticsResponder([100, 200, 300], 4000, [], [0, 0, 0]));
    expect((await controller.read_statistics()).key_counts_since_boot).toEqual([0, 0, 0]);
  });


  it('propagates session cancellation while reading boot counters', async () => {
    const controller = makeController(3);
    const session = new TransactionSession('statistics');
    session.cancel('profile changed');
    wireAutoResponder(controller, statisticsResponder([1, 2, 3], 5000));
    await expect(controller.read_key_counts_since_boot(session)).rejects.toBeInstanceOf(SessionCancelledError);
  });

  it('rejects a statistics read when the boot counter request times out', async () => {
    vi.useFakeTimers();
    const controller = makeController(3);
    const responder = statisticsResponder([7, 8, 9], 5000);
    wireAutoResponder(controller, request => request.body[0] === RECORD_KEY_COUNT_SINCE_BOOT
      ? undefined : responder(request));
    const reading = controller.read_statistics();
    const rejected = expect(reading).rejects.toThrow('Timeout waiting for packet');
    await vi.advanceTimersByTimeAsync(201);
    await rejected;
  });

  it('merges unsolicited boot counters without overwriting totals or uptime', () => {
    const controller = makeController(3);
    controller.set_statistics(new KeyboardStatistics({
      runtime: 1000, uptime: 200, key_counts: [50, 60, 70], key_counts_since_boot: [1, 2, 3],
    }));
    const device = wireInput(controller);
    const bootPacket = statisticsPacket(RECORD_KEY_COUNT_SINCE_BOOT);
    writeKeyCountEntries(bootPacket, [{ key_index: 1, count: 4 }]);
    device.emitInput(bootPacket);
    const totalPacket = statisticsPacket(RECORD_KEY_COUNT);
    writeKeyCountEntries(totalPacket, [{ key_index: 1, count: 62 }]);
    device.emitInput(totalPacket);
    const runtimePacket = statisticsPacket(RECORD_RUNTIME);
    writeRuntime(runtimePacket, 1100);
    new DataView(runtimePacket.buffer).setBigUint64(4, 300n, true);
    device.emitInput(runtimePacket);

    expect(controller.get_statistics()).toMatchObject({
      runtime: 1100, uptime: 300, key_counts: [50, 62, 70], key_counts_since_boot: [1, 4, 3],
    });
  });

  it('rereads boot counters after writing totals without writing the boot baseline', async () => {
    const controller = makeController(3);
    const sent: DecodedFrame[] = [];
    wireAutoResponder(controller, statisticsResponder([0, 0, 0], 0, sent, [0xfffffff0, 0, 5]));

    await controller.reset_statistics();

    expect(controller.get_statistics().key_counts).toEqual([0, 0, 0]);
    expect(controller.get_statistics().key_counts_since_boot).toEqual([0xfffffff0, 0, 5]);
    expect(sent.map(frame => [frame.code, frame.body[0]])).toEqual([
      [SET, RECORD_KEY_COUNT], [SET, RECORD_RUNTIME], [GET, RECORD_KEY_COUNT_SINCE_BOOT],
    ]);
  });

  it('copies boot counter arrays when constructing and normalizing statistics', () => {
    const counts = [1, 2, 3];
    const statistics = new KeyboardStatistics({ key_counts_since_boot: counts });
    const normalized = normalizeStatistics(statistics);
    counts[0] = 99;
    statistics.key_counts_since_boot[1] = 88;
    expect(normalized.key_counts_since_boot).toEqual([1, 2, 3]);
    expect(new KeyboardStatistics().key_counts_since_boot).toEqual([]);
  });

  it('reads boot uptime independently of the persisted runtime and preserves it on reset', async () => {
    const controller = makeController(3);
    const responder = statisticsResponder([1, 2, 3], 900000);
    wireAutoResponder(controller, request => {
      const response = responder(request);
      if (request.code === GET && request.body[0] === RECORD_RUNTIME) {
        // uptime(4..11), persisted runtime(12..19).
        new DataView(response.buffer).setBigUint64(4, 12345n, true);
      }
      return response;
    });

    const statistics = await controller.read_statistics();
    expect(statistics.runtime).toBe(900000);
    expect(statistics.uptime).toBe(12345);
    await controller.reset_statistics();
    expect(controller.get_statistics().runtime).toBe(0);
    expect(controller.get_statistics().uptime).toBe(12345);
  });

  it('reads zero uptime without a validity marker', async () => {
    const controller = makeController(1);
    const responder = statisticsResponder([0], 1000);
    wireAutoResponder(controller, responder);
    const statistics = await controller.read_statistics();
    expect(statistics.uptime).toBe(0);
    expect(statistics.runtime).toBe(1000);
  });

  it('preserves uptime when unsolicited key counters arrive', () => {
    const controller = makeController(3);
    const device = wireInput(controller);
    const packet = statisticsPacket(RECORD_RUNTIME);
    writeRuntime(packet, 100000);
    new DataView(packet.buffer).setBigUint64(4, 0x100000001n, true);
    device.emitInput(packet);
    const counters = statisticsPacket(RECORD_KEY_COUNT);
    writeKeyCountEntries(counters, [{ key_index: 0, count: 1 }]);
    device.emitInput(counters);
    expect(controller.get_statistics().uptime).toBe(0x100000001);
  });

  it('reads runtime and paged key counts and caches them', async () => {
    const controller = makeController();
    const counts = Array.from({ length: TOTAL_KEY_NUM }, (_, index) => index * 3);
    const runtime = 987654;
    const sent: DecodedFrame[] = [];
    wireAutoResponder(controller, statisticsResponder(counts, runtime, sent));
    const updateSpy = vi.fn();
    controller.addEventListener('updateStatistics', updateSpy);

    const statistics = await controller.read_statistics();

    expect(sent).toHaveLength(17);
    expect(sent.slice(0, 8).map(frame => frame.body[0])).toEqual(new Array(8).fill(RECORD_KEY_COUNT));
    expect(sent.slice(8, 16).map(frame => frame.body[0])).toEqual(new Array(8).fill(RECORD_KEY_COUNT_SINCE_BOOT));
    expect(sent[16].body[0]).toBe(RECORD_RUNTIME);
    expect(sent.every(frame => frame.code === GET && frame.type === RECORD)).toBe(true);
    // 第一页带上 0..8 号按键索引，计数字段由固件填充
    expect(readKeyCountEntries(framePacket(sent[0]))).toEqual(
      [0, 1, 2, 3, 4, 5, 6, 7, 8].map(key_index => ({ key_index, count: 0 })),
    );

    expect(statistics.runtime).toBe(runtime);
    expect(statistics.key_counts).toEqual(counts);
    expect(controller.get_statistics()).toBe(statistics);
    expect(updateSpy).toHaveBeenCalledTimes(1);
  });

  it('parses a handcrafted key count response from raw packet bytes', async () => {
    const controller = makeController();
    const device = new MockHidDevice();
    controller.device = device as unknown as HIDDevice;
    device.opened = true;
    device.addEventListener('inputreport', internals(controller).handleInputReport as EventListener);
    device.onSend = report => {
      const request = decodeFrame(report);
      const response = responseFor(request);
      if (request.body[0] === RECORD_RUNTIME) {
        // code(0) id(1) type(2) sub_cmd(3) uptime(4..11) runtime(12..19)
        new DataView(response.buffer).setBigUint64(12, 5000n, true);
      } else {
        // length(4..5) 然后每项 key_index(2) + count(4)
        const view = new DataView(response.buffer);
        view.setUint16(4, 1, true);
        view.setUint16(6, request.id % TOTAL_KEY_NUM, true);
        view.setUint32(8, 777, true);
      }
      device.emitInput(response);
    };

    const statistics = await controller.read_statistics();

    expect(statistics.runtime).toBe(5000);
    expect(statistics.key_counts.filter(count => count === 777)).toHaveLength(8);
  });

  it('writes all counters and the runtime baseline on reset', async () => {
    const controller = makeController();
    const counts = Array.from({ length: TOTAL_KEY_NUM }, () => 1234);
    const sent: DecodedFrame[] = [];
    wireAutoResponder(controller, statisticsResponder(counts, 42, sent));

    await controller.reset_statistics();

    expect(sent).toHaveLength(17);
    expect(sent.slice(0, 8).every(frame => frame.code === SET && frame.body[0] === RECORD_KEY_COUNT)).toBe(true);
    expect(sent[8].code).toBe(SET);
    expect(sent[8].body[0]).toBe(RECORD_RUNTIME);
    expect(readRuntime(framePacket(sent[8]))).toBe(0);
    for (const frame of sent.slice(0, 8)) {
      expect(readKeyCountEntries(framePacket(frame)).every(entry => entry.count === 0)).toBe(true);
    }
    expect(controller.get_statistics().key_counts).toEqual(new Array(TOTAL_KEY_NUM).fill(0));
    expect(controller.get_statistics().runtime).toBe(0);
  });

  it('restores a statistics snapshot taken from another keyboard', async () => {
    const controller = makeController();
    const counts = Array.from({ length: TOTAL_KEY_NUM }, (_, index) => index + 1);
    const sent: DecodedFrame[] = [];
    wireAutoResponder(controller, statisticsResponder(new Array(TOTAL_KEY_NUM).fill(0), 0, sent));

    await controller.write_statistics(new KeyboardStatistics({ runtime: 60000, key_counts: counts }));

    const written = sent.slice(0, 8).flatMap(frame => readKeyCountEntries(framePacket(frame)));
    expect(written).toHaveLength(TOTAL_KEY_NUM);
    written.forEach((entry, index) => {
      expect(entry.key_index).toBe(index);
      expect(entry.count).toBe(counts[index]);
    });
    expect(readRuntime(framePacket(sent[8]))).toBe(60000);
  });

  it('keeps loading the configuration when the firmware does not answer RECORD packets', async () => {
    vi.useFakeTimers();
    const controller = makeController();
    controller.dynamic_keys = [];
    controller.macros = [[]];
    controller.profile_number = 1;
    controller.feature.rgb_flag = false;
    controller.feature.script_level = 0;
    controller.feature.statistics_flag = true;
    const sent: DecodedFrame[] = [];
    wireAutoResponder(controller, request => {
      sent.push(request);
      if (request.type === RECORD) {
        return undefined;
      }
      return responseFor(request);
    });
    const updateSpy = vi.fn();
    controller.addEventListener('updateData', updateSpy);

    const reading = controller.read_data();
    await vi.advanceTimersByTimeAsync(200 * 12);
    await expect(reading).resolves.toBeUndefined();

    expect(sent.some(frame => frame.type === RECORD)).toBe(true);
    expect(updateSpy).toHaveBeenCalledTimes(1);
    expect(controller.get_statistics().key_counts).toEqual([]);
  });

  it('applies an unmatched RECORD packet to the cache', () => {
    const controller = makeController();
    const device = wireInput(controller);

    // 没有在途事务的序号：回包不被事务消费，交给 packet_process 更新缓存
    const keyCountPacket = statisticsPacket(RECORD_KEY_COUNT);
    writeKeyCountEntries(keyCountPacket, [
      { key_index: 3, count: 55 },
      { key_index: TOTAL_KEY_NUM + 12, count: 1 },
    ]);
    device.emitInput(keyCountPacket);

    expect(controller.get_statistics().key_counts).toHaveLength(TOTAL_KEY_NUM);
    expect(controller.get_statistics().key_counts[3]).toBe(55);
    expect(controller.get_statistics().key_counts.reduce((sum, count) => sum + count, 0)).toBe(55);

    const runtimePacket = statisticsPacket(RECORD_RUNTIME, 98);
    writeRuntime(runtimePacket, 4321);
    device.emitInput(runtimePacket);

    expect(controller.get_statistics().runtime).toBe(4321);
    expect(controller.get_statistics().key_counts[3]).toBe(55);
  });

  it('ignores RECORD packets with an unknown sub-command', () => {
    const controller = makeController();
    const device = wireInput(controller);
    const unknown = statisticsPacket(0x7f);
    writeRuntime(unknown, 999);
    device.emitInput(unknown);
    expect(controller.get_statistics().runtime).toBe(0);
    expect(controller.get_statistics().key_counts).toEqual([]);
  });
});
