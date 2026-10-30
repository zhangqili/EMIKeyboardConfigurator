import type {
  ControllerMenuContext,
  ControllerMenuItem,
  LocalizedText,
  MenuRequirement,
} from 'emi-keyboard-controller';
import { pageItemKey } from 'emi-keyboard-controller';

/**
 * 控制器扩展菜单项的合并规则（纯函数，便于单测）。
 *
 * 菜单 = 内置面板 + 控制器声明的页面/动作，规则如下：
 * 1. 内置面板占 0..999，扩展项缺省 1000，按 order 稳定排序；
 * 2. 键重复时**内置优先**，扩展项被丢弃并给出告警；
 * 3. 页面项必须能在页面注册表里解析到组件，否则整项隐藏（避免出现点不动的死链）；
 * 4. `requires` / `available()` 只用宿主传入的快照判断，保证菜单随连接状态刷新。
 */

export interface MenuEntry {
  /** 菜单值与页面注册表键（页面项）或动作 id（动作项）。 */
  key: string;
  label: string;
  /** 语义化图标名，由 deviceMenuIcons 映射成组件。 */
  icon?: string;
  order: number;
  kind: 'page' | 'action';
  item?: ControllerMenuItem;
}

/** 内置面板使用的最大排序权重。 */
export const BUILTIN_ORDER_MAX = 999;
/** 扩展项缺省排序权重。 */
export const DEFAULT_EXTENSION_ORDER = 1000;

function warn(message: string, detail: unknown): void {
  console.warn(`[controller-menu] ${message}`, detail);
}

/** 取多语言文案；缺当前语言时回退 en。 */
export function resolveLocalizedText(text: LocalizedText | undefined, locale: string): string {
  if (!text) return '';
  return text[locale] ?? text.en ?? '';
}

/**
 * 缺省 `'always'`：控制器扩展页在**未连接时也要能看到**，页面自己用
 * `ctx.state.isConnected` 处理空状态；确实离不开设备数据的页面请显式收紧为
 * `requires: 'connection'`（已连接）或 `'configuration'`（已连接且配置读取完成）。
 */
export function meetsRequirement(
  requirement: MenuRequirement | undefined,
  context: ControllerMenuContext,
): boolean {
  switch (requirement ?? 'always') {
    case 'always':
      return true;
    case 'connection':
      return context.connected;
    case 'configuration':
      return context.connected && context.configLoaded;
  }
}

export function buildControllerEntries(options: {
  items: readonly ControllerMenuItem[];
  context: ControllerMenuContext;
  /** 页面注册表里是否有该键对应的组件；动作项不需要。 */
  hasPage: (key: string) => boolean;
  /** 宿主 i18n，用于 `titleKey`。 */
  translate: (key: string) => string;
}): MenuEntry[] {
  const { items, context, hasPage, translate } = options;
  const entries: MenuEntry[] = [];
  const seen = new Set<string>();

  for (const item of items) {
    const key = item.kind === 'page' ? pageItemKey(item) : item.id;
    if (!key) {
      warn('菜单项缺少 id / component，已忽略', item);
      continue;
    }
    if (seen.has(key)) {
      warn(`菜单键重复: ${key}`, item);
      continue;
    }
    seen.add(key);

    if (!meetsRequirement(item.requires, context)) continue;
    if (item.available && !item.available(context)) continue;
    if (item.kind === 'page' && !hasPage(key)) {
      warn(`页面未实现（宿主注册表里没有 "${key}"），该项已隐藏`, item);
      continue;
    }

    const label = item.titleKey ? translate(item.titleKey) : resolveLocalizedText(item.title, context.locale);
    if (!label) {
      warn('菜单项标题为空，已忽略', item);
      continue;
    }

    entries.push({
      key,
      label,
      icon: item.icon,
      order: item.order ?? DEFAULT_EXTENSION_ORDER,
      kind: item.kind,
      item,
    });
  }

  return entries;
}

/** 内置 + 扩展合并：同键内置优先，按 order 稳定排序。 */
export function mergeMenuEntries(
  builtins: readonly MenuEntry[],
  extensions: readonly MenuEntry[],
): MenuEntry[] {
  const byKey = new Map<string, MenuEntry>();
  for (const entry of [...builtins, ...extensions]) {
    if (byKey.has(entry.key)) {
      if (extensions.includes(entry)) warn(`扩展项与已有菜单键冲突，已丢弃: ${entry.key}`, entry.item);
      continue;
    }
    byKey.set(entry.key, entry);
  }
  return [...byKey.values()].sort((a, b) => a.order - b.order);
}
