import { nextTick, ref } from 'vue';
import { describe, expect, it, vi } from 'vitest';
import { encodeLayoutOptions } from 'emi-keyboard-controller';
import { useLayoutOptionsSync, type LayoutOptionsController } from './layoutOptions';

// 与 Zellia 60 / Oholeo V2 相同的形态：两个单标签分组，各自提供"默认 / 非默认"开关。
const labels = [['Spilt backspace'], ['Spilt spacebar']];

function fixture(options: { device?: bigint | null; connected?: boolean; labels?: string[][] } = {}) {
  const device = options.device ?? null;
  const connected = options.connected ?? true;
  const controller: LayoutOptionsController = {
    get_connection_state: () => connected,
    get_layout_options: vi.fn(async () => device),
    set_layout_options: vi.fn(async () => undefined),
  };
  const labelsRef = ref<readonly (readonly string[])[] | undefined>(options.labels ?? labels);
  const indices = ref<number[]>([0, 0]);
  const sync = useLayoutOptionsSync({ labels: labelsRef, indices, controller: ref(controller) });
  return { controller, indices, sync, set: controller.set_layout_options as ReturnType<typeof vi.fn> };
}

describe('layout options sync', () => {
  it('restores the selection stored on the device', async () => {
    const f = fixture({ device: encodeLayoutOptions([1, 0]) });
    await f.sync.restore();
    expect(f.indices.value).toEqual([1, 0]);
  });

  it('does not write the restored value back to the device', async () => {
    const f = fixture({ device: encodeLayoutOptions([1, 1]) });
    await f.sync.restore();
    await nextTick();
    expect(f.indices.value).toEqual([1, 1]);
    expect(f.set).not.toHaveBeenCalled();
  });

  it('keeps the current selection when the device has nothing stored', async () => {
    const f = fixture({ device: null });
    f.indices.value = [0, 1];
    await nextTick();
    f.set.mockClear();
    await f.sync.restore();
    await nextTick();
    // null 不能退化成"默认装配"，否则用户当前的选择会被重置。
    expect(f.indices.value).toEqual([0, 1]);
    expect(f.set).not.toHaveBeenCalled();
  });

  it('falls back to the default variant for a value saved for another layout', async () => {
    // 组 0 只有两个选项，设备上的 3 属于越界值。
    const f = fixture({ device: encodeLayoutOptions([3, 1]) });
    await f.sync.restore();
    expect(f.indices.value).toEqual([0, 1]);
  });

  it('writes a user change once and remembers it', async () => {
    const f = fixture({ device: 0n });
    await f.sync.restore();
    f.indices.value[1] = 1;
    await nextTick();
    expect(f.set).toHaveBeenCalledTimes(1);
    expect(f.set).toHaveBeenCalledWith(encodeLayoutOptions([0, 1]));
  });

  it('ignores a change that matches what the device already has', async () => {
    const f = fixture({ device: encodeLayoutOptions([1, 0]) });
    await f.sync.restore();
    f.indices.value[0] = 1; // 与恢复出来的选择相同
    await nextTick();
    expect(f.set).not.toHaveBeenCalled();
  });

  it('neither reads nor writes while the keyboard is not connected', async () => {
    const f = fixture({ device: 1n, connected: false });
    await f.sync.restore();
    f.indices.value[0] = 1;
    await nextTick();
    expect(f.controller.get_layout_options).not.toHaveBeenCalled();
    expect(f.set).not.toHaveBeenCalled();
  });

  it('skips models without layout labels', async () => {
    const f = fixture({ labels: [[]], device: encodeLayoutOptions([1, 1]) });
    await f.sync.restore();
    f.indices.value[0] = 1;
    await nextTick();
    expect(f.sync.supported.value).toBe(false);
    expect(f.controller.get_layout_options).not.toHaveBeenCalled();
    expect(f.set).not.toHaveBeenCalled();
  });

  it('keeps working when the device read fails', async () => {
    const f = fixture();
    (f.controller.get_layout_options as ReturnType<typeof vi.fn>).mockRejectedValueOnce(new Error('timeout'));
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    await expect(f.sync.restore()).resolves.toBeUndefined();
    expect(f.indices.value).toEqual([0, 0]);
    warn.mockRestore();
  });
});
