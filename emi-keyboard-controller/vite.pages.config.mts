import { defineConfig } from 'vite';
import vue from '@vitejs/plugin-vue';

/**
 * 扩展页面的独立构建，入口是聚合文件 `src/pages/index.ts`。
 *
 * 为什么要单独一条构建链：库的控制器/接口用 `tsc` 编译（编译不了 `.vue`），
 * 而页面是 SFC。所以 tsc 通过 `tsconfig.json` 的
 * `exclude: ["src/pages", "src/controllers/*\/pages"]` 跳过这两棵子树，
 * 这里用 Vite 把聚合入口打成 ESM，页面各自成为懒加载 chunk。
 *
 * 目录约定：描述符（`<型号>/menuManifest.ts`）与页面（`<型号>/pages/`）都跟着型号走，
 * 只有"引用 .vue 的 loader"进 pages/；跨型号共享的页面放 `src/pages/` 下。
 *
 * 产物：
 *   dist/pages/index.js       页面注册表（宿主 import 'emi-keyboard-controller/pages'）
 *   dist/pages/chunks/*.js    每个页面的懒加载 chunk
 *   dist/pages/style.css      所有页面样式（lib 模式必然抽出成单文件，宿主必须显式引入）
 *   dist/pages/**\/*.d.ts     由 `tsconfig.pages.json` + vue-tsc 生成（见 package.json 脚本顺序）
 */
export default defineConfig({
  plugins: [vue()],
  build: {
    outDir: 'dist/pages',
    // 只清空 dist/pages，不影响 tsc 生成的 dist/*.js / dist/*.d.ts。
    emptyOutDir: true,
    target: 'es2020',
    // 压缩交给宿主统一做：dev 期堆栈可读，产物也不会被压两遍。
    minify: false,
    sourcemap: true,
    lib: {
      entry: 'src/pages/index.ts',
      formats: ['es'],
      fileName: () => 'index.js',
      // lib 模式下 CSS 一定被抽出；Vite 会在 cssFileName 后自动补 ".css"，
      // 所以这里写 "style"，最终产物是 dist/pages/style.css。
      cssFileName: 'style',
    },
    rollupOptions: {
      /**
       * 宿主提供的一切都必须 external：
       * - vue / naive-ui / vue-i18n：宿主已有唯一实例，重复打包会破坏主题与 provide/inject；
       * - emi-keyboard-controller 自身：页面按包名引用库的运行时（如 isAdvancedKey），
       *   若被打进页面 chunk 就会出现第二份 interface.ts，instanceof 判断（isAdvancedKey）
       *   以及枚举/类实例的相等性都会失效。
       */
      external: ['vue', 'naive-ui', 'vue-i18n', /^emi-keyboard-controller(\/|$)/],
      output: {
        chunkFileNames: 'chunks/[name]-[hash].js',
        // 这里不要设置 assetFileNames：它会连 CSS 一起改名，从而盖掉 lib.cssFileName。
      },
    },
  },
});
