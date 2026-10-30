import type { ControllerMenuItem } from '../../controllerMenu';

/**
 * Oholeo Keyboard V2 的扩展页面描述符（纯数据，被 tsc 编译进
 * `dist/controllers/oholeo_keyboard_v2_controller/menuManifest.js`）。
 *
 * 这里是"声明"的唯一来源：控制器 `get_menu_items()` 返回它，
 * 同目录 `pages/index.ts` 的 loader 表按同一批键注册组件实现。
 * 两侧不一致时 `test/pages.test.ts` 会直接失败。
 *
 * ⚠ 本文件必须留在 `pages/` 之外：`pages/` 整棵子树被 tsc 排除（里面是 .vue），
 * 而控制器要 import 这份声明，声明就必须是 tsc 能编译到的普通 .ts。
 */
export const OHOLEO_V2_PAGES: ControllerMenuItem[] = [
    {
        kind: 'page',
        id: 'oholeo.v2.beep',
        title: { en: 'Buzzer', zh: '蜂鸣器' },
        // 内置面板占用 0..999，扩展项从 1000 起排在内置设备面板之后、Console 之前。
        order: 1100,
        // 不写 requires 就是缺省的 'always'：未连接时也显示（这一页只编辑本地配置，
        // 尚未与固件通信，所以本来也不需要连接）。
        // 确实离不开设备数据的页面才需要写 requires: 'connection' / 'configuration'。
        //
        // 也不写 icon：菜单项默认不显示图标；需要时给一个语义名（宿主在
        // src/devices/deviceMenuIcons.ts 里映射成图标组件）。
    },
];
