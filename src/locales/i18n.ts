import { createI18n, I18n } from 'vue-i18n';
import zh from './zh.json';
import en from './en.json';

export const SUPPORT_LOCALES: string[] = ['en', 'zh'];

const messages = {
  zh: { ...zh },
  en: { ...en },
};

export function setupI18n(): I18n {
  const i18n = createI18n({
    legacy: false, // Use the Composition API mode
    locale: "en",
    fallbackLocale: "zh",
    messages: messages // Add messages directly here
  });
  //setI18nLanguage(i18n, options.locale);
  return i18n as I18n;
}

export function setI18nLanguage(locale: string): void {
  //lang.value = locale;
  (i18n.global.locale as any).value = locale;

  //document.querySelector('html')?.setAttribute('lang', locale);
}

/**
 * 组件外（渲染函数、注册表、错误兜底等）取文案的入口。
 * 组件内仍然用 `useI18n()`；这里为了兼容 legacy/composition 两种 global 类型做一次收窄。
 */
export function translate(key: string): string {
  return (i18n.global.t as unknown as (key: string) => string)(key);
}

export const i18n = setupI18n()