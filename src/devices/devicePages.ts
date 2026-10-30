import { defineComponent, defineAsyncComponent, h, markRaw, type Component, type PropType } from 'vue';
import { DEVICE_PAGES } from 'emi-keyboard-controller/pages';
// lib 模式必然把页面样式抽成单文件，必须由宿主显式引入。
import 'emi-keyboard-controller/pages/style.css';
import { translate } from '@/locales/i18n';

/**
 * 控制器扩展页面的注册表。
 *
 * 组件实现来自库的 `emi-keyboard-controller/pages` 子路径（Vite lib 预编译产物），
 * 这里只做两件事：把 id 解析成可渲染的异步组件、回答"某个 id 有没有实现"。
 *
 * 加载失败的兜底刻意不用 naive-ui：页面 chunk 拿不到时，naive-ui 的样式/主题也可能未就绪，
 * 这条错误路径要保证任何情况下都能渲染出来。
 */
/** 页面 chunk 加载中的占位，避免切页时出现一片空白。 */
const DevicePageLoading = defineComponent({
  name: 'DevicePageLoading',
  setup() {
    return () =>
      h(
        'div',
        { style: 'padding:16px;font-size:13px;opacity:0.6;' },
        translate('device_page_loading'),
      );
  },
});

const DevicePageLoadError = defineComponent({
  name: 'DevicePageLoadError',
  props: {
    error: { type: Object as PropType<unknown>, default: undefined },
    retry: { type: Function as PropType<(() => void) | undefined>, default: undefined },
  },
  setup(props) {
    return () =>
      h(
        'div',
        {
          style:
            'display:flex;flex-direction:column;gap:8px;padding:16px;border:1px solid var(--n-border-color, #e0e0e6);border-radius:6px;',
        },
        [
          h('strong', null, translate('device_page_load_failed')),
          h(
            'pre',
            { style: 'margin:0;white-space:pre-wrap;word-break:break-word;font-size:12px;opacity:0.7;' },
            String(props.error ?? ''),
          ),
          h(
            'button',
            {
              type: 'button',
              style: 'align-self:flex-start;padding:4px 12px;cursor:pointer;',
              onClick: () => props.retry?.(),
            },
            translate('device_page_retry'),
          ),
        ],
      );
  },
});

/** 已解析的异步组件缓存：同一个页面在多设备标签间复用同一个定义。 */
const resolved = new Map<string, Component>();

/** 该键是否有页面实现（菜单据此隐藏未实现项）。 */
export function hasDevicePage(key: string): boolean {
  return Object.prototype.hasOwnProperty.call(DEVICE_PAGES, key);
}

/** 页面注册表里的全部键，供测试与调试使用。 */
export function registeredDevicePageKeys(): string[] {
  return Object.keys(DEVICE_PAGES);
}

/** 解析成可渲染组件；未注册返回 undefined。 */
export function resolveDevicePage(key: string): Component | undefined {
  const cached = resolved.get(key);
  if (cached) return cached;
  const loader = DEVICE_PAGES[key];
  if (!loader) return undefined;
  const component = markRaw(
    defineAsyncComponent({
      loader,
      delay: 150,
      timeout: 20000,
      loadingComponent: DevicePageLoading,
      errorComponent: DevicePageLoadError,
      // 网络抖动或 SW 版本错配时重试一次，再失败就把错误交给 errorComponent。
      onError: (error, retry, fail, attempts) => {
        if (attempts < 2) retry();
        else fail();
        console.warn(`[device-pages] 页面加载失败: ${key}`, error);
      },
    }),
  );
  resolved.set(key, component);
  return component;
}
