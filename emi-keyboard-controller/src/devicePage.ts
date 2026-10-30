import type { Component, Ref } from 'vue';
import type { IAdvancedKey, IDynamicKey, IKey, IKeyboardController, IRGBConfig, Srgb } from './interface';

/**
 * 扩展页面与宿主之间的运行时契约。
 *
 * 页面组件接收 {@link DevicePageProps}：`controller` 是宿主当前设备的控制器实例；
 * `ctx` 是宿主能力集合（响应式设备状态、宿主组件、工具函数、提示、键盘钩子注册）。
 *
 * 为什么用 props 而不是 provide/inject：页面是预编译产物（会被独立打包成 chunk），
 * InjectionKey 是运行时 Symbol，跨产物容易变成两份；props 里的组件与函数按值传递，
 * 天然单实例、也天然可搬到别的宿主。
 */

/** 键盘上某个按键被点击/释放时传给页面的事件。 */
export interface DevicePageKeyEvent {
    /** 绝对键位 id（即 keymap 的列下标）。 */
    id: number;
    layer: number;
    /** 该键在当前层的绑定键码，越界时为 0。 */
    binding: number;
}

/**
 * 页面 → 宿主：声明自己如何参与键盘点击/框选。
 *
 * 在 `setup()` 中同步调用 `ctx.setHooks()` 注册即可；页面卸载时宿主会清理旧钩子，
 * 页面也可以主动传 `undefined` 注销。
 */
export interface DevicePageHooks {
    /** 键盘渲染区的选择模式；`'multiple'` 时显示框选工具条。 */
    selectionMode?: 'none' | 'multiple';
    onKeyPress?(event: DevicePageKeyEvent): void;
    onKeyRelease?(event: DevicePageKeyEvent): void;
}

/** 宿主 → 页面：一切宿主能力的唯一入口。 */
export interface DevicePageContext {
    locale: Ref<string>;
    /**
     * 与内置面板同源的反应式设备状态，直接读写即可。
     * 注意：这里改的是控制器的本地缓存，仍需用户点"应用"（save）才会下发到设备。
     */
    state: {
        keymap: Ref<number[][]>;
        advancedKeys: Ref<IAdvancedKey[]>;
        keys: Ref<IKey[]>;
        dynamicKeys: Ref<IDynamicKey[]>;
        rgbConfigs: Ref<IRGBConfig[]>;
        currentLayerIndex: Ref<number>;
        selectedKeys: Ref<number[]>;
        isConnected: Ref<boolean>;
        isReady: Ref<boolean>;
    };
    /** 宿主 UI 组件：按值传入，保证与宿主用的是同一份实例。 */
    ui: {
        KeyboardRender: Component;
        KeySelector: Component;
        KeyBadge: Component;
    };
    /** 宿主纯函数工具。 */
    utils: {
        keyCodeToString(keycode: number): { mainString: string; subString: string };
        /** 动态键类型 → 显示名；未知类型返回空串。 */
        dynamicKeyTypeToKeyName(type: number): string;
        rgbToHex(rgb: Srgb): string;
    };
    t(key: string, params?: Record<string, unknown>): string;
    message: {
        info(text: string): void;
        success(text: string): void;
        warning(text: string): void;
        error(text: string): void;
    };
    /** 注册（或传 undefined 注销）页面自己的键盘交互钩子。 */
    setHooks(hooks?: DevicePageHooks): void;
}

/** 页面组件的 props 契约。 */
export interface DevicePageProps {
    controller: IKeyboardController;
    deviceName: string;
    isDemo?: boolean;
    ctx: DevicePageContext;
}
