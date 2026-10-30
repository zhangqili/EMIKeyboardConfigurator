import type { Component } from 'vue';
import { OHOLEO_V2_DEVICE_PAGES } from '../controllers/oholeo_keyboard_v2_controller/pages';

/**
 * 扩展页面的聚合入口：把各型号 `pages/index.ts` 的 loader 表合并成一张对外的注册表。
 *
 * 这是**唯一被 Vite 编译的入口**（`vite.pages.config.mts`），页面各自成为懒加载 chunk。
 * 它自己与各型号的页面目录都被 tsc 排除（含 `.vue`）；包根 `src/index.ts` **不要**导出这里，
 * 否则只连控制器的消费者会被强塞 vue / naive-ui。宿主通过子路径
 * `emi-keyboard-controller/pages` 引入。
 *
 * 新增型号时在下面补一行；跨型号复用的页面实现可以直接放在本目录（`src/pages/<name>/`），
 * 描述符里用 `component: '<共享键>'` 引用。
 */
export const DEVICE_PAGES: Record<string, () => Promise<{ default: Component }>> = {
    ...OHOLEO_V2_DEVICE_PAGES,
};

export { OHOLEO_V2_PAGES } from '../controllers/oholeo_keyboard_v2_controller/menuManifest';
