import type { Feature, FirmwareVersion } from './interface';

/**
 * 控制器为配置器菜单贡献页面/动作的声明类型。
 *
 * 设计原则：控制器只"声明有什么"，**不返回组件、不返回 URL、不返回任何可执行字符串**。
 * 页面的 Vue 实现由子路径 `emi-keyboard-controller/pages` 提供（预编译产物），
 * 宿主应用按 id 在自己的白名单注册表里解析；菜单是否显示、如何排序、用什么图标
 * 全部由宿主决定。
 */

/** 库不依赖 vue-i18n：标题自带文案，至少提供 en。 */
export interface LocalizedText {
    en: string;
    [locale: string]: string | undefined;
}

/**
 * 菜单项何时可用：
 * - `always`：随时可见（**缺省值**：控制器扩展页在未连接时也会显示，
 *   页面用 `DevicePageContext.state.isConnected` 自行处理空状态）；
 * - `connection`：HID 已连接；
 * - `configuration`：已连接且配置读取完成。
 */
export type MenuRequirement = 'always' | 'connection' | 'configuration';

/**
 * 宿主构建菜单时喂给控制器的只读快照。
 *
 * 控制器只能读它，**不能读自身可变状态**：菜单由宿主的 computed 派生，
 * 只有这个快照变化才会重算，读内部状态会出现"菜单不刷新"。
 */
export interface ControllerMenuContext {
    /** HID 已打开。 */
    connected: boolean;
    /** 设备配置读取完成。 */
    configLoaded: boolean;
    /** 可下发/保存（已连接、配置已读取、版本匹配、没有进行中的读写）。 */
    ready: boolean;
    feature: Feature;
    firmwareVersion: FirmwareVersion;
    /** 当前界面语言，用于页面内的宿主侧文案。 */
    locale: string;
}

interface ControllerMenuItemBase {
    /** 全局唯一；建议 `"<model>.<page>"`，例如 `"oholeo.v2.analog"`。 */
    id: string;
    /** 菜单标题：与 titleKey 二选一（titleKey 优先）。 */
    title?: LocalizedText;
    /** 宿主 i18n 键；页面文案已统一维护在宿主 locales 时使用。 */
    titleKey?: string;
    /** 语义化图标名（如 `"tune"`），由宿主的图标表映射成组件。 */
    icon?: string;
    /** 排序权重。内置面板占 0..999，扩展项缺省 1000。 */
    order?: number;
    /** 可选分组标题。 */
    group?: LocalizedText;
    /** 可用时机，缺省 `'always'`（未连接也显示）；依赖设备数据的页面请显式收紧。 */
    requires?: MenuRequirement;
    /** 额外可见条件；必须是 ctx 的纯函数，且不能做异步操作。 */
    available?(ctx: ControllerMenuContext): boolean;
}

/** 菜单里的一个页面：宿主按 `component`（缺省 id）在页面注册表里找 Vue 组件。 */
export interface ControllerPageItem extends ControllerMenuItemBase {
    kind: 'page';
    /** 宿主页面注册表键；缺省与 id 相同。多个型号可复用同一个页面实现。 */
    component?: string;
}

/** 宿主提供给动作代码的能力，避免控制器依赖任何 UI 库。 */
export interface ControllerActionContext {
    menu: ControllerMenuContext;
    /** 弹出确认框；用户取消返回 false。 */
    confirm(options: { title?: string; content?: string }): Promise<boolean>;
    notify(type: 'info' | 'success' | 'warning' | 'error', message: string): void;
}

/**
 * 菜单里的一个动作（不打开页面，直接执行）。
 *
 * 注意：类型与合并规则已经就绪，但当前配置器宿主只渲染 `kind: 'page'`，
 * 声明动作项会被忽略（并在控制台告警一次）。等宿主接好动作落点后再使用。
 */
export interface ControllerActionItem extends ControllerMenuItemBase {
    kind: 'action';
    run(ctx: ControllerActionContext): void | Promise<void>;
}

export type ControllerMenuItem = ControllerPageItem | ControllerActionItem;

/** 页面项在宿主注册表里的键：`component` 缺省回退到 `id`。 */
export function pageItemKey(item: ControllerPageItem): string {
    return item.component ?? item.id;
}

export function isPageItem(item: ControllerMenuItem): item is ControllerPageItem {
    return item.kind === 'page';
}
