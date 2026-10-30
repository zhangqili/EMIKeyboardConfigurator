import { h, type Component, type VNodeChild } from 'vue';
import { NIcon } from 'naive-ui';
import { Volume2 } from '@vicons/tabler';
import { ExtensionOutlined } from '@vicons/material';

/**
 * 控制器只在描述符里给"语义化图标名"，具体用哪个图标组件由宿主决定：
 * 库不应该、也无法返回 VNode，换图标不需要动控制器。
 *
 * 当前型号的扩展页都没有声明 icon（菜单项不显示图标）；这里保留映射表，
 * 控制器需要时写 `icon: 'beep'` 即可。
 */
const MENU_ICONS: Record<string, Component> = {
  beep: Volume2,
  extension: ExtensionOutlined,
};

const FALLBACK_ICON: Component = ExtensionOutlined;

/** 返回 naive-ui MenuOption 可用的图标渲染函数；未给图标名时不渲染图标。 */
export function resolveMenuIcon(name?: string): (() => VNodeChild) | undefined {
  if (!name) return undefined;
  const icon = MENU_ICONS[name] ?? FALLBACK_ICON;
  return () => h(NIcon, null, { default: () => h(icon) });
}
