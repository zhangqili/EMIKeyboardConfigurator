import type { Component } from 'vue';

/**
 * 本型号的扩展页面 loader 映射（`页面键 → () => import('./.../Xxx.vue')`）。
 *
 * 页面键必须与同目录 `../menuManifest.ts` 里声明的 `component ?? id` 完全一致；
 * `test/pages.test.ts` 会双向校验（声明了没实现 / 实现了没声明都会失败）。
 *
 * ⚠ 本文件与它引用的 `.vue` 都不被 tsc 编译（`tsconfig.json` 里把 `src/pages`
 * 与各型号的 `pages` 目录都排除了），只由 `vite.pages.config.mts` 打包；
 * 根 `src/pages/index.ts` 负责把各型号的表合并成对外的 `DEVICE_PAGES`。
 */
export const OHOLEO_V2_DEVICE_PAGES: Record<string, () => Promise<{ default: Component }>> = {
    'oholeo.v2.beep': () => import('./beep/BeepPanel.vue'),
};
