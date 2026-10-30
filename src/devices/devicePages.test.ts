import { describe, expect, it } from 'vitest';
import { DEVICE_PAGES } from 'emi-keyboard-controller/pages';
import { hasDevicePage, registeredDevicePageKeys, resolveDevicePage } from './devicePages';

/**
 * 宿主侧注册表与库的 `pages` 子路径之间的契约。
 * 这些用例依赖 `emi-keyboard-controller` 已经构建过（dist/pages 存在）。
 */
describe('devicePages 注册表', () => {
  it('注册了库导出的全部页面键', () => {
    expect(registeredDevicePageKeys().sort()).toEqual(Object.keys(DEVICE_PAGES).sort());
  });

  it('hasDevicePage 只对已注册键返回 true', () => {
    for (const key of Object.keys(DEVICE_PAGES)) expect(hasDevicePage(key)).toBe(true);
    expect(hasDevicePage('not.a.page')).toBe(false);
    expect(hasDevicePage('toString')).toBe(false);
  });

  it('resolveDevicePage 能解析成组件，且结果被缓存', () => {
    const key = Object.keys(DEVICE_PAGES)[0];
    const component = resolveDevicePage(key);
    expect(component).toBeTruthy();
    expect(resolveDevicePage(key)).toBe(component);
    expect(resolveDevicePage('not.a.page')).toBeUndefined();
  });

  it('每个页面 chunk 都能加载出默认导出的组件', async () => {
    for (const [key, load] of Object.entries(DEVICE_PAGES)) {
      const module = await load();
      expect(module.default, `页面 ${key} 没有默认导出`).toBeTruthy();
    }
  });
});
