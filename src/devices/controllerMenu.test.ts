import { describe, expect, it, vi } from 'vitest';
import type { ControllerMenuContext, ControllerMenuItem } from 'emi-keyboard-controller';
import { Feature, OholeoKeyboardV2Controller, ScriptLevel } from 'emi-keyboard-controller';
import {
  buildControllerEntries,
  meetsRequirement,
  mergeMenuEntries,
  resolveLocalizedText,
  type MenuEntry,
} from './controllerMenu';

function context(overrides: Partial<ControllerMenuContext> = {}): ControllerMenuContext {
  const feature = new Feature();
  feature.advanced_key_flag = true;
  feature.script_level = ScriptLevel.Disable;
  return {
    connected: true,
    configLoaded: true,
    ready: true,
    feature,
    firmwareVersion: { major: 0, minor: 1, patch: 0, info: '' },
    locale: 'zh',
    ...overrides,
  };
}

const page = (overrides: Partial<ControllerMenuItem> = {}): ControllerMenuItem => ({
  kind: 'page',
  id: 'model.page',
  title: { en: 'Page', zh: '页面' },
  ...overrides,
} as ControllerMenuItem);

const builtin = (key: string, order: number, label = key): MenuEntry => ({ key, label, order, kind: 'page' });

describe('meetsRequirement', () => {
  it('缺省是 always：未连接时扩展页也显示', () => {
    const disconnected = context({ connected: false, configLoaded: false });
    expect(meetsRequirement(undefined, disconnected)).toBe(true);
    expect(meetsRequirement('always', disconnected)).toBe(true);
  });

  it('connection / configuration 是需要显式声明的收紧项', () => {
    const disconnected = context({ connected: false, configLoaded: false });
    expect(meetsRequirement('connection', disconnected)).toBe(false);
    expect(meetsRequirement('connection', context({ configLoaded: false }))).toBe(true);
    expect(meetsRequirement('configuration', context({ configLoaded: false }))).toBe(false);
    expect(meetsRequirement('configuration', context())).toBe(true);
  });
});

describe('resolveLocalizedText', () => {
  it('按当前语言取，缺失时回退 en，空文本返回空串', () => {
    expect(resolveLocalizedText({ en: 'Page', zh: '页面' }, 'zh')).toBe('页面');
    expect(resolveLocalizedText({ en: 'Page', zh: '页面' }, 'ja')).toBe('Page');
    expect(resolveLocalizedText(undefined, 'zh')).toBe('');
  });
});

describe('buildControllerEntries', () => {
  const options = {
    context: context(),
    hasPage: () => true,
    translate: (key: string) => `t:${key}`,
  };

  it('过滤未满足 requires / available 的项', () => {
    const items: ControllerMenuItem[] = [
      page({ id: 'a', requires: 'always' }),
      page({ id: 'b', requires: 'configuration' }),
      page({ id: 'c', available: ctx => !ctx.connected }),
    ];
    expect(buildControllerEntries({ ...options, items }).map(entry => entry.key)).toEqual(['a', 'b']);
  });

  it('未连接时，没写 requires 的页面仍然出现在菜单里', () => {
    const items: ControllerMenuItem[] = [
      page({ id: 'shown.when.disconnected' }),
      page({ id: 'needs.connection', requires: 'connection' }),
      page({ id: 'needs.configuration', requires: 'configuration' }),
    ];
    const entries = buildControllerEntries({
      ...options,
      items,
      context: context({ connected: false, configLoaded: false }),
    });
    expect(entries.map(entry => entry.key)).toEqual(['shown.when.disconnected']);
  });

  it('页面没有实现时整项隐藏，动作项不需要实现', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const items: ControllerMenuItem[] = [
      page({ id: 'missing' }),
      { kind: 'action', id: 'act', title: { en: 'Do' }, run: () => {} },
    ];
    const entries = buildControllerEntries({ ...options, items, hasPage: () => false });
    expect(entries.map(entry => entry.key)).toEqual(['act']);
    expect(warn).toHaveBeenCalled();
    warn.mockRestore();
  });

  it('component 覆盖注册键，未给时用 id', () => {
    const items: ControllerMenuItem[] = [
      page({ id: 'model.a', component: 'shared.page' }),
      page({ id: 'model.b' }),
    ];
    expect(buildControllerEntries({ ...options, items }).map(entry => entry.key)).toEqual(['shared.page', 'model.b']);
  });

  it('titleKey 优先于 title，缺省 order 为 1000', () => {
    const items: ControllerMenuItem[] = [
      page({ id: 'a', titleKey: 'main_tabs_keymap', title: { en: 'ignored' } }),
      page({ id: 'b', order: 5 }),
    ];
    const entries = buildControllerEntries({ ...options, items });
    expect(entries[0]).toMatchObject({ label: 't:main_tabs_keymap', order: 1000 });
    expect(entries[1].order).toBe(5);
  });

  it('同一次声明里的重复键只保留第一个', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const items: ControllerMenuItem[] = [page({ id: 'dup' }), page({ id: 'dup' })];
    expect(buildControllerEntries({ ...options, items })).toHaveLength(1);
    warn.mockRestore();
  });

  it('空标题的项被忽略', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const items: ControllerMenuItem[] = [page({ id: 'a', title: { en: '' } })];
    expect(buildControllerEntries({ ...options, items })).toHaveLength(0);
    warn.mockRestore();
  });
});

describe('mergeMenuEntries', () => {
  it('内置优先且按 order 稳定排序', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const entries = mergeMenuEntries(
      [builtin('KeymapPanel', 200, '键位'), builtin('AboutPanel', 2300, '关于')],
      [
        { key: 'KeymapPanel', label: '扩展', order: 1000, kind: 'page' },
        { key: 'model.page', label: '扩展页', order: 1100, kind: 'page' },
      ],
    );
    expect(entries.map(entry => entry.key)).toEqual(['KeymapPanel', 'model.page', 'AboutPanel']);
    expect(entries[0].label).toBe('键位');
    warn.mockRestore();
  });

  it('相同 order 保持先内置后扩展的顺序', () => {
    const entries = mergeMenuEntries(
      [builtin('a', 1000)],
      [{ key: 'b', label: 'b', order: 1000, kind: 'page' }],
    );
    expect(entries.map(entry => entry.key)).toEqual(['a', 'b']);
  });
});

describe('未连接时的可见性（走真实控制器）', () => {
  it('Oholeo V2 声明的扩展页在未连接时也进菜单', () => {
    // 控制器构造会调用 getEMIPathIdentifier()，Node 环境需要 self。
    if (!('self' in globalThis)) {
      Object.defineProperty(globalThis, 'self', { value: globalThis, configurable: true });
    }
    const controller = new OholeoKeyboardV2Controller();
    const entries = buildControllerEntries({
      items: controller.get_menu_items(),
      context: {
        connected: false,
        configLoaded: false,
        ready: false,
        feature: controller.get_feature(),
        firmwareVersion: controller.get_firmware_version(),
        locale: 'zh',
      },
      hasPage: () => true,
      translate: key => key,
    });
    expect(entries.map(entry => entry.key)).toEqual(['oholeo.v2.beep']);
    // 蜂鸣页只做本地编辑，未连接时也要能用。
    expect(entries[0].label).toBe('蜂鸣器');
    // 未连接时页面拿到的是控制器默认缓存（页面要自己提示这一点）。
    expect(controller.get_advanced_keys().length).toBeGreaterThan(0);
  });
});
