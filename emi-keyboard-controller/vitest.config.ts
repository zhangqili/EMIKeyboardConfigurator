import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';
import vue from '@vitejs/plugin-vue';

export default defineConfig({
  // 页面是 .vue，组件测试需要 SFC 编译。
  plugins: [vue()],
  resolve: {
    alias: {
      // 页面里按包名引用库自身（打包时是 external），测试里映射回源码。
      'emi-keyboard-controller': fileURLToPath(new URL('./src/index.ts', import.meta.url)),
    },
  },
  test: {
    // 默认跑在 node 环境；需要 DOM 的用例在文件头用 `// @vitest-environment happy-dom` 覆盖。
    environment: 'node',
    setupFiles: ['./test/setup.ts'],
    restoreMocks: true,
  },
});
