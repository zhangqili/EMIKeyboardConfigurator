import { computed, watch, type Ref } from 'vue';
import { applyLayoutOptions, encodeLayoutOptions } from 'emi-keyboard-controller';

/**
 * 布局选项（分裂退格、分裂空格…）在设备端的读写。
 *
 * 同一块键盘的同一个物理位置可能有多种装配，KLE 布局用 `labels[8]` 的
 * `<groupId>,<optionId>` 标注变体，KeyboardRender 只绘制当前选中的那一种。
 * 选择本身存在设备端（不透明 64 位字段），因此连接后要按设备上的值恢复渲染，
 * 用户改动时再写回设备。
 */

export interface LayoutOptionsController {
  get_connection_state(): boolean;
  get_layout_options(): Promise<bigint | null>;
  set_layout_options(options: bigint): Promise<void>;
}

export interface LayoutOptionsSyncOptions {
  /** 该型号的布局标签，来自 `get_layout_labels()`；空标签表示没有可选装配。 */
  labels: Ref<readonly (readonly string[])[] | undefined>;
  /** 绑定到布局选择器的每组的选中下标。 */
  indices: Ref<number[]>;
  controller: Ref<LayoutOptionsController | undefined>;
}

export function useLayoutOptionsSync({ labels, indices, controller }: LayoutOptionsSyncOptions) {
  /** 没有布局标签的型号不参与设备端读写。 */
  const supported = computed(() => (labels.value ?? []).some(group => group.length > 0));
  /** 最近一次与设备一致的取值：与它相同的选择来自设备恢复，不需要再写回。 */
  let synced: bigint | null = null;

  /**
   * 连接后按设备端保存的装配恢复选择。
   * 设备没有存过该字段（或读取失败）时返回 null，此时保留当前选择。
   */
  async function restore(): Promise<void> {
    const current = controller.value;
    if (!current || !supported.value || !current.get_connection_state()) return;
    let value: bigint | null;
    try {
      value = await current.get_layout_options();
    } catch (error) {
      console.warn('Failed to read layout options', error);
      return;
    }
    if (value === null) return;
    const next = applyLayoutOptions(labels.value, value);
    // 先记录设备状态再更新选择，恢复动作本身不会触发回写。
    synced = encodeLayoutOptions(next);
    indices.value = next;
  }

  /** 用户改动布局选择后写回设备，下次连接时即可恢复。 */
  async function persist(): Promise<void> {
    const current = controller.value;
    if (!current || !supported.value || !current.get_connection_state()) return;
    const value = encodeLayoutOptions(indices.value);
    if (value === synced) return;
    try {
      await current.set_layout_options(value);
      synced = value;
    } catch (error) {
      console.warn('Failed to write layout options', error);
    }
  }

  watch(indices, () => { void persist(); }, { deep: true });

  return { supported, restore, persist };
}
