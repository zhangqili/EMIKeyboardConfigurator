import { AdvancedKey, DynamicKey, DynamicKeyType, Feature, FirmwareVersion, IAdvancedKey, IDynamicKey, IMacroAction, IRGBBaseConfig, IRGBConfig, RGBBaseConfig, RGBConfig } from 'emi-keyboard-controller'
import { defineStore } from 'pinia'
import { computed, ref, watch } from 'vue'
import { DebugDataItem, demoScriptSource, KeyConfig } from '@/apis/utils';
import { LineSeriesOption, SeriesOption } from 'echarts';

export const useMainStore = defineStore('main', 
    // 为了完整类型推理，推荐使用箭头函数
    () => {
        const themeColorsStorageKey = 'emi-keyboard-configurator.theme-primary-colors';
        const defaultThemePrimaryColors = {
            light: '#18a058',
            dark: '#63e2b7',
        };
        const isThemeColor = (value: unknown): value is string =>
            typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value);
        const restoreThemePrimaryColors = () => {
            try {
                const savedColors = JSON.parse(localStorage.getItem(themeColorsStorageKey) ?? 'null');
                if (isThemeColor(savedColors?.light) && isThemeColor(savedColors?.dark)) {
                    return { light: savedColors.light, dark: savedColors.dark };
                }
            } catch {
                // 本地存储不可用或内容无效时使用默认值。
            }
            return { ...defaultThemePrimaryColors };
        };

        // 所有这些属性都将自动推断出它们的类型
        const themeName = ref<string>('dark');
        const themePrimaryColors = ref(restoreThemePrimaryColors());
        const themePrimaryColor = computed({
            get: () => themePrimaryColors.value[themeName.value === 'dark' ? 'dark' : 'light'],
            set: (color: string) => {
                themePrimaryColors.value[themeName.value === 'dark' ? 'dark' : 'light'] = color;
            }
        });
        const lang = ref<string>("");

        watch(themePrimaryColors, (colors) => {
            try {
                localStorage.setItem(themeColorsStorageKey, JSON.stringify(colors));
            } catch {
                // 隐私模式或存储受限时不影响主题切换。
            }
        }, { deep: true });

        return {
            themeName,
            themePrimaryColors,
            themePrimaryColor,
            lang
        }
    }
  );
