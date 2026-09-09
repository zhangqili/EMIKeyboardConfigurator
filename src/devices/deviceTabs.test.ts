import { describe, expect, it, vi } from 'vitest';
import { bindController, createDeviceTabs, type DeviceBinding } from './deviceTabs';

const deferred = <T>() => {
  let resolve!: (value: T) => void;
  let reject!: (error: Error) => void;
  const promise = new Promise<T>((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
};

function fixture(reconnectKey: (device: object) => string = () => 'same-usb-descriptor') {
  let detected = new Map<string, object[]>();
  const tabs: DeviceBinding<object>[] = [];
  const offline = vi.fn();
  const conflict = vi.fn();
  const detect = vi.fn(async () => detected);
  const manager = createDeviceTabs({ detect, reconnectKey, added: b => tabs.push(b), offline, conflict });
  return { manager, tabs, offline, conflict, detect, set: (devices: object[], model = 'Keyboard') => {
    detected = new Map([[model, devices]]);
  } };
}

describe('device workspace identity', () => {
  it('reuses the workspace after bootloader and connects the new runtime object', async () => {
    const f = fixture(), before = {}, after = {};
    f.set([before]); await f.manager.refresh();
    const binding = f.tabs[0];
    const connect = vi.fn(async (_device: object) => true);
    const controller = { detect: async () => [before], connect, disconnect: vi.fn() };
    const getDevices = vi.fn(async () => [before]);
    bindController(controller, binding, getDevices);
    f.manager.disconnect(before);
    f.set([]); await f.manager.refresh();
    expect(await controller.detect()).toEqual([]);
    f.set([after]); getDevices.mockResolvedValue([after]); await f.manager.refresh();
    expect(f.tabs).toEqual([binding]);
    expect(binding.device).toBe(after);
    expect(await controller.detect()).toEqual([after]);
    expect(await controller.connect(before)).toBe(false);
    expect(await controller.connect(after)).toBe(true);
    expect(connect).toHaveBeenCalledWith(after);
    f.manager.disconnect(before); // A late event for the old object must not affect the new one.
    expect(binding.present).toBe(true);
    f.manager.disconnect(after);
    expect(binding.present).toBe(false);
  });

  it('does not guess between multiple offline tabs or multiple new devices', async () => {
    const f = fixture(), a = {}, b = {}, c = {}, d = {};
    f.set([a, b]); await f.manager.refresh();
    f.set([]); await f.manager.refresh();
    f.set([c, d]); await f.manager.refresh();
    expect(f.tabs.map(b => b.present)).toEqual([false, false, true, true]);

    const single = fixture();
    single.set([a]); await single.manager.refresh();
    single.set([]); await single.manager.refresh();
    single.set([c, d]); await single.manager.refresh();
    expect(single.tabs.map(b => b.present)).toEqual([false, true, true]);
  });

  it('reserves returning exact objects before reusing the remaining offline tab', async () => {
    const f = fixture(), a = {}, b = {}, replacement = {};
    f.set([a, b]); await f.manager.refresh();
    const [tabA, tabB] = f.tabs;
    f.set([]); await f.manager.refresh();
    f.set([replacement, b]); await f.manager.refresh();
    expect(f.tabs).toHaveLength(2);
    expect(tabA.device).toBe(replacement);
    expect(tabB.device).toBe(b);
    expect(tabA.present && tabB.present).toBe(true);
  });

  it('does not reuse a tab for different USB identifiers or another model', async () => {
    const f = fixture(device => (device as { usb: string }).usb);
    f.set([{ usb: 'old' }]); await f.manager.refresh();
    f.set([{ usb: 'new' }]); await f.manager.refresh();
    expect(f.tabs.map(b => b.present)).toEqual([false, true]);
    f.set([{ usb: 'old' }], 'Other model'); await f.manager.refresh();
    expect(f.tabs).toHaveLength(3);
    expect(f.tabs[2].deviceName).toBe('Other model');
  });

  it('retains bindings through reorder, unplug, reconnect and same-count replacement', async () => {
    const f = fixture();
    const a = {}, b = {}, replacement = {};
    f.set([a, b]); await f.manager.refresh();
    const [tabA, tabB] = f.tabs;
    f.tabs.reverse();
    f.set([b, a]); await f.manager.refresh();
    expect(f.tabs).toHaveLength(2);
    f.manager.disconnect(a);
    expect(tabA.present).toBe(false);
    expect(tabB.present).toBe(true);
    f.set([b]); await f.manager.refresh();
    expect(tabA.device).toBe(a);
    expect(tabB.device).toBe(b);
    f.set([b, a]); await f.manager.refresh();
    expect(tabA.present).toBe(true);
    expect(f.tabs).toHaveLength(2);
    f.set([b, replacement]); await f.manager.refresh();
    expect(tabA.present).toBe(true);
    expect(tabA.device).toBe(replacement);
    expect(tabA.ordinal).toBe(1);
    expect(tabB.device).toBe(b);
    await f.manager.refresh();
    expect(f.tabs).toHaveLength(2);
  });

  it('does not assign ambiguous devices or duplicate repeated matches', async () => {
    const f = fixture(), a = {};
    f.detect.mockResolvedValue(new Map([['One', [a, a]], ['Two', [a]]]));
    await f.manager.refresh(); await f.manager.refresh();
    expect(f.tabs).toHaveLength(0);
    expect(f.conflict).toHaveBeenCalledTimes(1);
    f.detect.mockResolvedValue(new Map([['One', [a, a]]]));
    await f.manager.refresh();
    expect(f.tabs).toHaveLength(1);
    f.detect.mockResolvedValue(new Map([['One', [a]], ['Two', [a]]]));
    await f.manager.refresh();
    expect(f.tabs[0].present).toBe(false);
  });

  it('serializes scans and discards a snapshot invalidated by an unplug event', async () => {
    const f = fixture(), a = {}, b = {};
    f.set([a]); await f.manager.refresh();
    const pending = deferred<Map<string, object[]>>();
    f.detect.mockImplementationOnce(() => pending.promise);
    const first = f.manager.refresh();
    f.manager.disconnect(a);
    f.set([b]);
    const second = f.manager.refresh();
    expect(first).toBe(second);
    expect(f.detect).toHaveBeenCalledTimes(2);
    pending.resolve(new Map([['Keyboard', [a]]]));
    await second;
    expect(f.detect).toHaveBeenCalledTimes(3);
    expect(f.tabs).toHaveLength(1);
    expect(f.tabs[0].present).toBe(true);
    expect(f.tabs[0].device).toBe(b);
  });

  it('preserves state on a failed scan and allows a later retry', async () => {
    const f = fixture(), a = {};
    f.set([a]); await f.manager.refresh();
    f.detect.mockRejectedValueOnce(new Error('enumeration failed'));
    await expect(f.manager.refresh()).rejects.toThrow('enumeration failed');
    expect(f.tabs[0].present).toBe(true);
    f.set([]); await f.manager.refresh();
    expect(f.tabs[0].present).toBe(false);
  });

  it('disposes in-flight scans and keeps numbering after closing an offline tab', async () => {
    const f = fixture(), a = {}, b = {};
    f.set([a]); await f.manager.refresh();
    f.manager.disconnect(a); f.manager.forget(a); f.tabs.pop();
    f.set([b]); await f.manager.refresh();
    expect(f.tabs[0].ordinal).toBe(2);
    const pending = deferred<Map<string, object[]>>();
    f.detect.mockImplementationOnce(() => pending.promise);
    const scan = f.manager.refresh();
    f.manager.dispose();
    pending.resolve(new Map([['Keyboard', [{}]]])); await scan;
    expect(f.tabs).toHaveLength(1);
    expect(f.tabs[0].present).toBe(false);
    await f.manager.refresh();
    expect(f.detect).toHaveBeenCalledTimes(3);
  });
});

describe('bound controller', () => {
  it('keeps a demo workspace entirely offline', async () => {
    const device = {};
    const originalConnect = vi.fn(async (_device: object) => true);
    const controller = { detect: async () => [device], connect: originalConnect, disconnect: vi.fn() };
    const getDevices = vi.fn(async () => [device]);
    bindController(controller, undefined, getDevices);
    expect(await controller.detect()).toEqual([]);
    expect(await controller.connect(device)).toBe(false);
    expect(getDevices).not.toHaveBeenCalled();
    expect(originalConnect).not.toHaveBeenCalled();
  });

  function setup() {
    const a = {}, b = {};
    const binding: DeviceBinding<object> = { device: a, deviceName: 'Keyboard', ordinal: 1, present: true, generation: 0 };
    const originalConnect = vi.fn(async (_device: object) => true);
    const controller = { detect: vi.fn(async (_silent?: boolean) => [a, b]), connect: originalConnect, disconnect: vi.fn() };
    const getDevices = vi.fn(async () => [a, b]);
    bindController(controller, binding, getDevices);
    return { a, b, binding, controller, getDevices, originalConnect };
  }

  it('never falls back to another authorized device or opens a picker', async () => {
    const f = setup();
    expect(await f.controller.detect()).toEqual([f.a]);
    f.getDevices.mockResolvedValue([f.b]);
    expect(await f.controller.detect()).toEqual([]);
    expect(await f.controller.connect(f.a)).toBe(false);
    expect(await f.controller.connect(f.b)).toBe(false);
    expect(f.originalConnect).not.toHaveBeenCalled();
  });

  it('rejects an unplug/replug during connection even when the object is online again', async () => {
    const f = setup(), pending = deferred<boolean>();
    f.originalConnect.mockImplementationOnce(() => pending.promise);
    const connecting = f.controller.connect(f.a);
    await vi.waitFor(() => expect(f.originalConnect).toHaveBeenCalledTimes(1));
    expect(await f.controller.connect(f.a)).toBe(false);
    f.binding.generation++;
    pending.resolve(true);
    expect(await connecting).toBe(false);
    expect(f.controller.disconnect).toHaveBeenCalledTimes(1);
  });

  it('rejects disconnect while checking the final authorized list', async () => {
    const f = setup(), pending = deferred<object[]>();
    f.getDevices.mockResolvedValueOnce([f.a]).mockImplementationOnce(() => pending.promise);
    const connecting = f.controller.connect(f.a);
    await vi.waitFor(() => expect(f.getDevices).toHaveBeenCalledTimes(2));
    f.binding.present = false; f.binding.generation++;
    pending.resolve([f.a]);
    expect(await connecting).toBe(false);
    expect(f.controller.disconnect).toHaveBeenCalled();
  });

  it('connects only its own object and cleans up a failed open', async () => {
    const f = setup();
    expect(await f.controller.connect(f.a)).toBe(true);
    expect(f.originalConnect).toHaveBeenCalledWith(f.a);
    f.originalConnect.mockRejectedValueOnce(new Error('open failed'));
    await expect(f.controller.connect(f.a)).rejects.toThrow('open failed');
    expect(f.controller.disconnect).toHaveBeenCalled();
    f.binding.present = false;
    expect(await f.controller.detect()).toEqual([]);
  });
});
