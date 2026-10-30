import { describe, expect, it } from 'vitest';
import * as ekc from '../src/index';
import { DEVICE_PAGES } from '../src/pages/index';

/**
 * 控制器"声明"的扩展页面（`get_menu_items()` → `src/pages/manifest.ts`）与
 * "实现"（`src/pages/index.ts` 的 loader 表）必须严格一一对应：
 * 少一边就会在宿主里表现为菜单项点不动、或者页面永远不出现。
 */

function controllerClasses(): (new () => ekc.KeyboardController)[] {
    return Object.values(ekc).filter(
        (value): value is new () => ekc.KeyboardController =>
            typeof value === 'function' && value.prototype instanceof ekc.KeyboardController,
    );
}

function pageKeysOf(controller: ekc.KeyboardController): string[] {
    return controller.get_menu_items()
        .filter((item): item is ekc.ControllerPageItem => item.kind === 'page')
        .map(item => ekc.pageItemKey(item));
}

describe('控制器扩展页面', () => {
    it('能从包根枚举出所有具体控制器', () => {
        expect(controllerClasses().length).toBeGreaterThan(0);
    });

    it('声明的页面都有实现', () => {
        for (const Controller of controllerClasses()) {
            const controller = new Controller();
            for (const key of pageKeysOf(controller)) {
                expect(DEVICE_PAGES, `${Controller.name} 声明的页面 "${key}" 没有页面实现`).toHaveProperty(key);
            }
        }
    });

    it('DEVICE_PAGES 里没有无人声明的孤儿页面', () => {
        const declared = new Set<string>();
        for (const Controller of controllerClasses()) {
            for (const key of pageKeysOf(new Controller())) declared.add(key);
        }
        for (const key of Object.keys(DEVICE_PAGES)) {
            expect(declared, `页面 "${key}" 没有任何控制器声明，永远不会显示`).toContain(key);
        }
    });

    it('页面键全局唯一，且每项都有标题', () => {
        const owners = new Map<string, string>();
        for (const Controller of controllerClasses()) {
            const controller = new Controller();
            for (const item of controller.get_menu_items()) {
                if (item.kind !== 'page') continue;
                const key = ekc.pageItemKey(item);
                expect(owners.has(key), `页面键 "${key}" 被多个控制器声明`).toBe(false);
                owners.set(key, Controller.name);
                expect(item.titleKey ?? item.title?.en, `${Controller.name} 的 "${key}" 缺少标题`).toBeTruthy();
            }
        }
    });

    it('get_menu_items() 是同步纯数据，可重复调用', () => {
        for (const Controller of controllerClasses()) {
            const controller = new Controller();
            const items = controller.get_menu_items();
            expect(Array.isArray(items)).toBe(true);
            expect(items).not.toBeInstanceOf(Promise);
            expect(controller.get_menu_items()).toEqual(items);
        }
    });
});
