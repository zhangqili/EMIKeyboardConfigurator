import { defineConfig } from "vite";
import vue from "@vitejs/plugin-vue";
import { resolve } from 'path';
import AutoImport from 'unplugin-auto-import/vite';
import { NaiveUiResolver } from 'unplugin-vue-components/resolvers';
import Components from 'unplugin-vue-components/vite';
import { VitePWA } from 'vite-plugin-pwa';

// @ts-expect-error process is a nodejs global
const host = process.env.TAURI_DEV_HOST;

// https://vitejs.dev/config/
export default defineConfig(async () => ({
  plugins: [
    vue(),
    AutoImport({
      imports: [
        'vue',
        {
          'naive-ui': [
            'useDialog',
            'useMessage',
            'useNotification',
            'useLoadingBar'
          ]
        }
      ]
    }),
    Components({
      resolvers: [NaiveUiResolver()]
    }),
    VitePWA({
      registerType: 'prompt',
      injectRegister: 'auto',
      workbox: {
        globPatterns: ['**/*.{js,css,html,ico,png,svg,wasm}'],
        maximumFileSizeToCacheInBytes: 16 * 1024 * 1024,
      },
      manifest: {
        name: 'EMI Keyboard Configurator',
        short_name: 'EMI Config',
        description: 'A configurator for EMI Keyboards',
        theme_color: '#f6f6f6',
        start_url: '/',
        display: 'standalone',
        background_color: '#f6f6f6',
        icons: [
          {
            src: 'pwa-192x192.png',
            sizes: '192x192',
            type: 'image/png'
          },
          {
            src: 'pwa-512x512.png',
            sizes: '512x512',
            type: 'image/png'
          },
          {
            src: 'pwa-512x512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'any maskable'
          }
        ]
      }
    })
  ],
  resolve: {
    alias: [
      {
        find: "@",
        replacement: resolve("src"),
      },
    ],
    // 扩展页面来自 link: 的 emi-keyboard-controller，它自己也装了 vue/naive-ui；
    // 强制这些单例依赖一律解析到本项目的副本，否则会出现第二份 Vue/naive-ui，
    // 表现为主题失效、provide/inject 拿不到、组件实例比较失败。
    dedupe: ["vue", "naive-ui", "vue-i18n"],
  },

  // Vite options tailored for Tauri development and only applied in `tauri dev` or `tauri build`
  //
  // 1. prevent vite from obscuring rust errors
  clearScreen: false,
  // 2. tauri expects a fixed port, fail if that port is not available
  server: {
    port: 1420,
    strictPort: true,
    host: host || false,
  },build: {
  rollupOptions: {
    output: {
      manualChunks(id) {
        if (id.includes('node_modules')) {
          if (id.includes('monaco-editor')) {
            return 'monaco-editor';
          }

          if (id.includes('echarts')) {
            return 'echarts';
          }

          if (id.includes('naive-ui')) {
            return 'naive-ui';
          }

          return 'vendor';
        }
      },
    },
  },
},
}));
