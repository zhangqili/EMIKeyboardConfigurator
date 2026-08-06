<script setup lang="ts">
import { ref, computed, onMounted, onBeforeMount } from "vue";
import { useOsTheme, darkTheme, NConfigProvider } from 'naive-ui'
import Application from '@/layouts/Application.vue';
import Main from '@/layouts/Main.vue';
import * as controller from "emi-keyboard-controller"
import { setI18nLanguage } from "@/locales/i18n";
import { useMainStore } from "@/store/main";
import { storeToRefs } from "pinia";
const store = useMainStore();
const { 
  themeName,
  themePrimaryColor
} = storeToRefs(store);

const greetMsg = ref("");
const name = ref("");

themeName.value = useOsTheme().value === 'dark' ? 'dark' : 'light';
const theme = computed(() => (themeName.value === 'dark' ? darkTheme : null));

function mixHexColor(source: string, target: string, amount: number) {
  const parse = (color: string) => {
    const value = color.replace('#', '');
    return [0, 2, 4].map(index => parseInt(value.slice(index, index + 2), 16));
  };
  const [sourceRed, sourceGreen, sourceBlue] = parse(source);
  const [targetRed, targetGreen, targetBlue] = parse(target);
  const channel = (sourceChannel: number, targetChannel: number) =>
    Math.round(sourceChannel + (targetChannel - sourceChannel) * amount).toString(16).padStart(2, '0');
  return `#${channel(sourceRed, targetRed)}${channel(sourceGreen, targetGreen)}${channel(sourceBlue, targetBlue)}`;
}

const themeOverrides = computed(() => {
  const primaryColor = themePrimaryColor.value;
  return {
    common: {
      primaryColor,
      primaryColorHover: mixHexColor(primaryColor, '#ffffff', 0.16),
      primaryColorPressed: mixHexColor(primaryColor, '#000000', 0.18),
      primaryColorSuppl: mixHexColor(primaryColor, '#ffffff', 0.28),
    }
  };
});

window.addEventListener("contextmenu", (e) => e.preventDefault(), false);

</script>

<template>
  <n-config-provider :theme="theme" :theme-overrides="themeOverrides">
    <Application>
      <Main>
      </Main>
    </Application>
  </n-config-provider>
</template>

<style scoped>
</style>
<style>
:root {
  font-family: Inter, Avenir, Helvetica, Arial, sans-serif;
  font-size: 16px;
  line-height: 24px;
  font-weight: 400;

  color: #0f0f0f;
  background-color: #f6f6f6;

  font-synthesis: none;
  text-rendering: optimizeLegibility;
  -webkit-font-smoothing: antialiased;
  -moz-osx-font-smoothing: grayscale;
  -webkit-text-size-adjust: 100%;
}


.no-select {
  user-select: none; /* 禁止文本选择 */
  -webkit-user-select: none; /* 兼容 Safari */
  -ms-user-select: none; /* 兼容旧版 IE */
}
</style>
