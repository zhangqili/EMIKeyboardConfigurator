/**
 * 键表（对应固件 g_keyboard_advanced_keys + g_keyboard_keys）与 debug 包多态回填。
 *
 * 固件侧：keyboard_get_key(id) 返回 Key*，id < ADVANCED_KEY_NUM 时取高级键内嵌的 Key，
 * 否则取数字键表；packet_fill_debug 对两者分别回填不同字段。
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LibampKeyboardController } from '../src/controllers/libamp_keyboard_controller/controller';
import { OholeoKeyboardV2Controller } from '../src/controllers/oholeo_keyboard_v2_controller/controller';
import { AdvancedKey, isAdvancedKey, Key } from '../src/interface';
import { MockHidDevice } from './support/hid';

const DEBUG = 0x06;
const DEBUG_HEADER_SIZE = 6;
const DEBUG_ITEM_SIZE = 10;

beforeEach(() => {
  vi.spyOn(console, 'log').mockImplementation(() => undefined);
  vi.spyOn(console, 'debug').mockImplementation(() => undefined);
  vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
});

afterEach(() => {
  vi.restoreAllMocks();
});

/** 2 个模拟键 + keymap 宽 4 → 2 个数字键（id 2 / 3）。 */
function controllerWithKeys(): LibampKeyboardController {
  const controller = new LibampKeyboardController();
  controller.advanced_keys = [new AdvancedKey(), new AdvancedKey()];
  controller.keymap = [[0, 0, 0, 0]];
  return controller;
}

function wire(controller: LibampKeyboardController): MockHidDevice {
  const device = new MockHidDevice();
  (controller as any).device = device as unknown as HIDDevice;
  device.opened = true;
  device.addEventListener('inputreport', (controller as any).handleInputReport as EventListener);
  return device;
}

interface DebugItem {
  index: number;
  state?: number;
  report_state?: number;
  raw?: number;
  filtered_raw?: number;
  value?: number;
}

/** 固件推流包：code(0x06) length(1) tick(2-5) items(6+，每项 10 字节)。 */
function debugPacket(items: DebugItem[], tick = 100): Uint8Array {
  const report = new Uint8Array(64);
  report[0] = DEBUG;
  report[1] = items.length;
  const view = new DataView(report.buffer);
  view.setUint32(2, tick, true);
  items.forEach((item, i) => {
    const base = DEBUG_HEADER_SIZE + i * DEBUG_ITEM_SIZE;
    view.setUint16(base, item.index, true);
    report[base + 2] = item.state ?? 0;
    report[base + 3] = item.report_state ?? 0;
    view.setUint16(base + 4, item.raw ?? 0, true);
    view.setUint16(base + 6, item.filtered_raw ?? 0, true);
    view.setUint16(base + 8, item.value ?? 0, true);
  });
  return report;
}

describe('键表（Key / AdvancedKey 层级）', () => {
  it('实体机型（oholeo v2：69 模拟键 + 3 数字键）与固件的键表一致', () => {
    const controller = new OholeoKeyboardV2Controller();

    // 固件：ADVANCED_KEY_NUM = 69、KEY_NUM = 3、TOTAL_KEY_NUM = 72
    const keys = controller.get_keys();
    expect(keys).toHaveLength(72);              // TOTAL_KEY_NUM = get_keys().length
    expect(controller.keys).toHaveLength(3);    // KEY_NUM = 数字键表长度
    expect(keys.slice(0, 69).every(key => isAdvancedKey(key))).toBe(true);
    expect(keys.slice(69).map(key => key.id)).toEqual([69, 70, 71]);
    expect(keys.slice(69).every(key => !isAdvancedKey(key))).toBe(true);
    // 越界（固件里 keyboard_get_key 的 TOTAL_KEY_NUM 保护）
    expect(keys[72]).toBeUndefined();
  });

  it('按绝对 id 排列：模拟键是 AdvancedKey，数字键是 Key', () => {
    const controller = controllerWithKeys();

    const keys = controller.get_keys();
    expect(keys).toHaveLength(4);              // 对应固件 TOTAL_KEY_NUM
    expect(controller.keys).toHaveLength(2);   // 对应固件 KEY_NUM
    expect(keys[0]).toBe(controller.advanced_keys[0]);
    expect(keys[1]).toBe(controller.advanced_keys[1]);
    expect(keys[2]).toBe(controller.keys[0]);
    expect(keys[3]).toBe(controller.keys[1]);

    // 与固件 keyboard.c 一致：高级键 id = 下标，数字键 id = ADVANCED_KEY_NUM + i
    expect(keys.map(key => key.id)).toEqual([0, 1, 2, 3]);
    expect(keys[2]).toBeInstanceOf(Key);
    expect(isAdvancedKey(keys[0])).toBe(true);
    expect(isAdvancedKey(keys[2])).toBe(false);
  });

  it('按绝对 id 索引，越界取到 undefined（等价于固件 keyboard_get_key 的边界）', () => {
    const controller = controllerWithKeys();
    const keys = controller.get_keys();

    expect(keys[0]).toBe(controller.advanced_keys[0]);
    expect(keys[2]).toBe(controller.keys[0]);
    expect(keys[3]).toBe(controller.keys[1]);
    expect(keys[4]).toBeUndefined();
    expect(keys[99]).toBeUndefined();
    expect(keys[-1]).toBeUndefined();
    expect(keys[1.5]).toBeUndefined();
  });

  it('高级键被整体替换（reset_to_default / 导入配置）后键表视图自动重建', () => {
    const controller = controllerWithKeys();
    const before = controller.get_keys();
    expect(before).toHaveLength(4);

    // 3 个模拟键 + keymap 宽 4 → 只剩 1 个数字键，且高级键换成了新对象
    controller.advanced_keys = [new AdvancedKey(), new AdvancedKey(), new AdvancedKey()];
    const after = controller.get_keys();

    expect(after).toHaveLength(4);
    expect(after[0]).toBe(controller.advanced_keys[0]);
    expect(after[3]).toBe(controller.keys[0]);
    expect(controller.keys).toHaveLength(1);
    expect(after.map(key => key.id)).toEqual([0, 1, 2, 3]);
  });
});

describe('debug 包的多态回填', () => {
  it('模拟键回填 raw/filtered_raw/value，数字键只回填 state/report_state', () => {
    const controller = controllerWithKeys();
    const device = wire(controller);
    const updates = vi.fn();
    controller.addEventListener('updateDebugData', updates);

    device.emitInput(debugPacket([
      { index: 0, state: 1, report_state: 1, raw: 1111, filtered_raw: 2222, value: 32768 },
      // 数字键：固件会把 raw/filtered_raw/value 伪造成 state*65535，这里必须被忽略
      { index: 2, state: 1, report_state: 0, raw: 65535, filtered_raw: 65535, value: 65535 },
    ], 4242));

    const analog = controller.advanced_keys[0];
    expect(analog).toMatchObject({ state: true, report_state: true, raw: 1111, filtered_raw: 2222 });
    expect(analog.value).toBeCloseTo(32768 / 65535);

    const digital = controller.get_keys()[2]!;
    expect(digital.state).toBe(true);
    expect(digital.report_state).toBe(false);
    expect(isAdvancedKey(digital)).toBe(false);
    // 数字键没有模拟量字段（固件 Key 结构体里也没有）
    expect((digital as any).raw).toBeUndefined();
    expect((digital as any).value).toBeUndefined();

    expect(updates).toHaveBeenCalledTimes(1);
    expect(updates.mock.calls[0][0].detail).toEqual({ tick: 4242, updated_keys: [0, 2] });
  });

  it('越界 id 只上报 id，不写入任何键（与固件上界保护一致）', () => {
    const controller = controllerWithKeys();
    const device = wire(controller);
    const updates = vi.fn();
    controller.addEventListener('updateDebugData', updates);

    device.emitInput(debugPacket([
      { index: 1, state: 1 },
      { index: 99, state: 1, report_state: 1, raw: 123 },
    ]));

    expect(controller.advanced_keys[1].state).toBe(true);
    expect(controller.get_keys()[99]).toBeUndefined();
    expect(controller.get_keys()).toHaveLength(4);
    expect(updates.mock.calls[0][0].detail.updated_keys).toEqual([1, 99]);
  });

  it('start_debug 清掉上一次会话残留的数字键状态', () => {
    const controller = controllerWithKeys();
    controller.get_keys()[2].state = true;
    controller.get_keys()[2].report_state = true;

    controller.start_debug();

    expect(controller.keys[0]).toMatchObject({ state: false, report_state: false });
  });
});
