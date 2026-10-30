# emi-keyboard-controller

`emi-keyboard-controller` 是 EMI Keyboard Configurator 的浏览器端键盘控制器库。它将不同键盘的 WebHID 设备筛选、连接、配置读写与布局描述封装为统一的 TypeScript 接口；应用只需根据实际硬件选择对应的控制器类。

本包面向配置器和浏览器应用开发，不需要、也不能在 Node.js 中直接连接真实键盘。libamp 设备使用 64 字节 Raw HID 与固件通信；协议细节见仓库根目录的 [LIBAMP_PROTOCOL.md](../../LIBAMP_PROTOCOL.md)。

## 环境与构建

运行时需要浏览器提供 [WebHID](https://developer.mozilla.org/docs/Web/API/WebHID_API)（即 `navigator.hid`）。请在支持 WebHID 的浏览器和安全上下文中运行；没有该能力时，`detect()` 会返回空设备列表。

控制器源码会导入键盘布局和产品说明的 `?raw` 资源，因此消费者应使用支持该资源查询的浏览器构建工具。该包不适合作为纯 Node.js HID 库。

在本仓库中构建和测试：

```bash
cd EMIKeyboardConfigurator
pnpm install
cd emi-keyboard-controller
pnpm run build
pnpm test
```

构建结果位于 `dist/`，入口为 `dist/index.js` 和 `dist/index.d.ts`。

## 选择控制器

从包根入口导入与硬件匹配的具体控制器。每个控制器的 `detect()` 都带有自己的 VID、PID 和 Usage Page 过滤条件；不要用一个型号的控制器去连接另一个型号。

| 控制器 | 对应硬件/用途 |
| --- | --- |
| `TrinityPadController` | Trinity Pad |
| `OholeoKeyboardController` | Oholeo Keyboard |
| `OholeoKeyboardV2Controller` | Oholeo Keyboard V2 |
| `Zellia80Controller` | Zellia 80 |
| `Zellia60Controller` | Zellia 60 |
| `ZelliaStarlightController` | Zellia Starlight |
| `ANSI104SampleController` | ANSI 104 示例控制器 |
| `DestrezAsuralLeftController` | Destrez Asural 左半键盘 |
| `DestrezAsuralRightController` | Destrez Asural 右半键盘 |
| `Open28SController` | Open28S |
| `AT32KeyboardController` | AT32 Keyboard |

`LibampKeyboardController` 是 libamp 协议的内部基类，并未由包根入口单独导出。需要 libamp 功能时，使用继承它的具体控制器（例如 `OholeoKeyboardV2Controller` 或 `AT32KeyboardController`）。

## 连接、读取、修改与保存

`detect(false)` 会调用浏览器的设备选择器，必须在点击等用户手势的回调中调用。`detect(true)` 不弹出选择器，只返回此前已授权且当前在线的匹配设备，适合应用启动后的恢复连接。

连接成功后，libamp 控制器会自动读取设备版本与配置。应在 `updateData` 事件之后读取或修改配置缓存。

```ts
import {
  Keycode,
  OholeoKeyboardV2Controller,
} from "emi-keyboard-controller";

function once(controller: EventTarget, type: string): Promise<Event> {
  return new Promise((resolve) => {
    controller.addEventListener(type, resolve, { once: true });
  });
}

async function configureKeyboard(): Promise<void> {
  if (!("hid" in navigator)) {
    throw new Error("当前浏览器不支持 WebHID");
  }

  const controller = new OholeoKeyboardV2Controller();

  controller.addEventListener("consoleData", ((event: CustomEvent) => {
    const { text } = event.detail as { text: string };
    console.info("键盘日志:", text);
  }) as EventListener);

  controller.addEventListener("deviceDisconnected", () => {
    console.info("键盘已断开");
  });

  // 此函数应由按钮点击等用户手势触发。
  const devices = await controller.detect(false);
  const device = devices[0];
  if (!device) {
    return; // 用户取消选择，或没有匹配的设备。
  }

  const loaded = once(controller, "updateData");
  if (!(await controller.connect(device))) {
    throw new Error("无法打开 HID 设备");
  }
  await loaded;

  // 控制器维护的是本地配置缓存；先修改缓存，再下发。
  const keymap = controller.get_keymap();
  keymap[0][0] = Keycode.Escape;
  controller.set_keymap(keymap);

  const config = controller.get_config();
  config.nkro = true;
  controller.set_config(config);

  await controller.save(); // 下发当前配置、按键、灯光、宏及受支持的脚本。
  controller.flash(); // 请求固件将当前配置持久化；该方法不返回 Promise。

  controller.disconnect();
}

document.querySelector("#connect")?.addEventListener("click", () => {
  void configureKeyboard();
});
```

如果应用已经获得过授权，可用 `await controller.detect(true)` 查询设备；随后仍需对返回的设备调用 `connect(device)`。设备选择器可能返回多个设备，应用应自行让用户选择，而不是固定取第一个。

## 核心接口与配置缓存

所有控制器都实现 `IKeyboardController`。控制器构造时会填充该型号的默认缓存；连接后的自动读取会用设备数据更新缓存。

| 数据 | 读取/设置 | 说明 |
| --- | --- | --- |
| 高级键 | `get_advanced_keys()` / `set_advanced_keys()` | `IAdvancedKey`，包含 `AdvancedKeyConfiguration`、状态与模拟量数据。 |
| 整张键表 | `get_keys()` | `IKey`（`id`、`state`、`report_state`），按绝对键位 id 索引，对应固件的 `TOTAL_KEY_NUM` 键表（`advanced_keys` 之后接数字键 `keys`）。越界索引取到 `undefined`，与固件 `keyboard_get_key(id)` 一致；数组长度即 `TOTAL_KEY_NUM`，`keys.length` 即 `KEY_NUM`。用 `isAdvancedKey(key)` 判断是否带模拟量（`raw`、`filtered_raw`、`value`）；普通 `Key` 则是该机型的 `KEY_NUM` 个数字键，只有 `state` 与 `report_state`。 |
| RGB 基础与逐键配置 | `get_rgb_base_config()`、`get_rgb_configs()` / 对应 setter | 使用 `IRGBBaseConfig`、`IRGBConfig` 和 `RGBMode`。 |
| 层键位 | `get_keymap()` / `set_keymap()` | `number[][]`；层号为第一维、键位索引为第二维，键码使用 `Keycode` 等枚举。 |
| 动态键 | `get_dynamic_keys()` / `set_dynamic_keys()` | 使用 `IDynamicKey` 和 `DynamicKeyType` 的四种具体结构。 |
| 键盘布尔配置 | `get_config()` / `set_config()` | `KeyboardConfig`，包括 NKRO、Win 锁、调试、报告和控制台开关。 |
| 宏 | `get_macros()` / `set_macros()` | `IMacroAction[][]`，每个动作含延时和 `KeyboardKeyEvent`。 |
| 脚本 | `get_script_source()`、`get_script_bytecode()` / 对应 setter | 是否可用由设备 `get_feature().script_level` 决定。 |
| 配置档位 | `get_profile_num()`、`get_profile_index()`、`set_profile_index()` | 具体数量取决于固件和控制器。 |
| 统计信息 | `get_statistics()`、`read_statistics()` / `write_statistics()`、`reset_statistics()` | `IStatistics`，包含毫秒级累计使用时长和每个键位的触发次数；可选字段 `uptime` 为 `g_keyboard_tick` 换算的本次上电时长（毫秒）。运行时长包的字节 4–11 为本次时长，字节 12–19 为累计时长，需搭配相同布局的固件。清空统计不会重置本次上电时长。字段 `key_counts_since_boot` 为按物理键位排列的本次启动触发次数，通过 RECORD 子命令 `0x02` 分页读取，读取失败时正常抛出错误。该计数由固件用累计值减去启动快照计算，写入或重置累计值后会重新读取，启动快照本身不会被重置。当前固件中，累计值小于启动快照时，本次计数会发生 `uint32_t` 下溢；上位机保留设备返回值。`read_statistics()` 读取完整统计；`read_statistics_for_scope('total' 或 'boot')` 仅读取所选按键计数及运行时长，保留另一类计数缓存。统计页的手动同步使用完整读取，实时刷新使用所选类型读取。`set_statistics()` 只更新本地缓存。属于按型号可选的能力，是否可用由 `get_feature().statistics_flag` 决定。 |
| 布局与说明 | `get_layout_json()`、`get_layout_labels()`、`get_readme_markdown()` | 用于配置器渲染键盘布局、可选布局标签和产品说明。 |

常用动作包括：

- `save()`：将当前本地缓存分批发送给设备。
- `flash()`：发送固件保存命令，使设备将当前配置写入持久化存储。
- `request_debug()`、`request_debug_at(ids)`：请求高级键调试数据；`start_debug()` 与 `stop_debug()` 控制调试。
- `calibrate()`、`system_reset()`、`factory_reset()`、`enter_bootloader()`：发送对应的固件操作命令。调用前应根据产品固件能力提供确认界面。

各型号可实现的功能不同。发送脚本、RGB、统计信息写入、配置档位或调试请求前，先读取 `get_feature()` 与该型号的默认数据规模；不要把某个型号的键数、层数或宏数量硬编码为通用规则。

## 事件

控制器继承 `EventTarget`。在 `connect()` 前注册监听器，可避免错过自动读取期间的事件。

| 事件 | `detail` | 用途 |
| --- | --- | --- |
| `updateDataStart` | 无 | 设备配置开始自动读取；可显示加载状态。 |
| `updateData` | 无 | 自动读取完成，本地缓存可用于渲染。 |
| `updateDebugData` | `{ tick, updated_keys }` | 调试请求返回后，指出采样时钟和已更新的高级键索引。 |
| `consoleData` | `{ text, data }` | 固件 Console 通道消息；`text` 为 UTF-8 解码文本，`data` 为原始 `Uint8Array`。 |
| `updateStatistics` | 无 | 统计信息读取、写入或重置后，控制器缓存被替换。 |
| `deviceDisconnected` | 无 | 浏览器报告当前 HID 设备物理断开后触发。 |

例如，调试面板可在 `updateDebugData` 后用 `get_keys()[id]` 读取对应项；事件只提供更新索引，实际状态已写入控制器缓存。模拟键带 `raw`/`filtered_raw`/`value`，数字键只有 `state`/`report_state`。

## 为配置器提供扩展页面

控制器可以向配置器贡献自己的菜单项与页面。控制器只负责**声明**，页面的 Vue 实现作为预编译产物随 `emi-keyboard-controller/pages` 子路径分发。

### 1. 声明页面

`get_menu_items()` 同步返回纯数据，基类默认返回 `[]`，因此已有型号无需任何改动：

```ts
import type { ControllerMenuItem } from 'emi-keyboard-controller';

export const EXAMPLE_PAGES: ControllerMenuItem[] = [
  {
    kind: 'page',
    id: 'example.analog-tuning',
    title: { en: 'Analog Tuning', zh: '模拟轴批量调校' },
    icon: 'tune',            // 语义化名字，由宿主映射成图标组件
    order: 1100,             // 内置面板占用 0..999
    // requires 缺省 'always'：未连接时这一页也会显示，页面自己处理空状态。
    // 离不开设备数据的页面才写 'connection' 或 'configuration'。
    available: ctx => ctx.feature.advanced_key_flag,
  },
];

// 具体控制器里：
override get_menu_items(): ControllerMenuItem[] {
  return EXAMPLE_PAGES;
}
```

规则：

- **同步纯数据**：不含组件、URL 或可执行字符串。
- 可用时机用 `requires` 表达，**缺省 `'always'`：扩展页在未连接时也会显示**。页面要用 `ctx.state.isConnected`（必要时 `isReady`）自己处理空状态：此时 `ctx.state` 里是控制器的默认缓存，示例页会把它渲染出来并提示"连接后会被设备配置覆盖，请连接后再调整"。确实离不开设备数据的页面，才显式收紧为 `'connection'`（已连接）或 `'configuration'`（已连接且配置读取完成）。
- 额外可见条件用 `available(ctx)` 表达；`ctx` 是宿主状态的只读快照（`connected`、`configLoaded`、`ready`、`feature`、`firmwareVersion`、`locale`），必须是纯函数——改读控制器内部状态会导致菜单不随连接状态刷新。
- `kind: 'action'` 的项不打开页面，点击时执行 `run(ctx)`；`ctx` 提供 `confirm()` 与 `notify()`，库因此不依赖任何 UI 框架。**类型与合并规则已就绪，但当前配置器宿主只渲染 `kind: 'page'`**，声明动作项会被忽略并在控制台告警一次。
- 目录约定：一个型号一个文件夹，声明与实现都跟着型号走——

  ```text
  src/controllers/<型号>/
    controller.ts         控制器
    menuManifest.ts       该型号的页面描述符（纯数据，被 tsc 编译、被控制器 import）
    pages/
      index.ts            该型号的 loader 表（引用 .vue，只被 Vite 编译）
      <page>/Xxx.vue      页面实现
  src/pages/index.ts      聚合入口：把各型号的 loader 表合并成对外的 DEVICE_PAGES
  ```

  ⚠ `menuManifest.ts` **必须留在 `pages/` 之外**：`pages/` 整棵子树被 tsc 排除（里面是 `.vue`），而控制器要 import 描述符，声明就必须是 tsc 能编译到的普通 `.ts`。跨型号复用的页面放 `src/pages/<name>/`，描述符里用 `component: '<共享键>'` 引用。

### 2. 实现页面

页面放在 `src/controllers/<型号>/pages/<page>/`，接收 `DevicePageProps`：

| prop | 含义 |
| --- | --- |
| `controller` | 宿主当前设备的控制器实例，直接用既有的 `IKeyboardController` API。 |
| `deviceName`、`isDemo` | 宿主上下文。 |
| `ctx` | 宿主能力：响应式设备状态、宿主 UI 组件、工具函数、`message`、`t`，以及注册键盘交互的 `setHooks()`。 |

```vue
<script setup lang="ts">
import { computed } from 'vue';
import { NCard } from 'naive-ui';
import { isAdvancedKey } from 'emi-keyboard-controller';
import type { DevicePageProps } from '../../devicePage';

const props = defineProps<DevicePageProps>();
props.ctx.setHooks({ selectionMode: 'multiple', onKeyPress: event => { /* ... */ } });
</script>
```

必须守住的纪律：

- 引用库自身**只能写包名**（`emi-keyboard-controller`），不能写相对路径。相对路径的运行时引用会被打进页面 chunk，产生第二份 `interface.ts`，`isAdvancedKey()` 这类 `instanceof` 判断随即失效。
- `vue`、`naive-ui`、`vue-i18n` 是 peerDependency 且保持 external，由宿主提供唯一实例（Vite `resolve.dedupe`）。
- 一切显式 import——宿主的 auto-import 与路径别名对预编译页面无效；宿主组件与工具函数从 `ctx` 取，不要引用宿主的源码路径。
- **类型**的相对导入（`../../devicePage`）是允许的，也是页面拿到包根未导出类型（例如 `LibampKeyboardController`）的唯一方式。

### 3. 注册与分发

注册分两级。型号自己的 loader 表放在 `src/controllers/<型号>/pages/index.ts`：

```ts
export const EXAMPLE_DEVICE_PAGES: Record<string, () => Promise<{ default: Component }>> = {
  'example.analog-tuning': () => import('./analog-tuning/AnalogTuningPanel.vue'),
};
```

根 `src/pages/index.ts` 只是聚合（新增型号时补一行）：

```ts
export const DEVICE_PAGES: Record<string, () => Promise<{ default: Component }>> = {
  ...EXAMPLE_DEVICE_PAGES,
};
export { EXAMPLE_PAGES } from '../controllers/<型号>/menuManifest';
```

`src/pages/index.ts`（含它引用的 `.vue`）是唯一被 Vite 编译的部分（`vite.pages.config.mts`）；tsc 跳过 `src/pages` 与各型号的 `pages` 目录，页面类型声明由 `vue-tsc -p tsconfig.pages.json` 产出。产物固定为 `dist/pages/index.js`、`dist/pages/chunks/*.js`、`dist/pages/style.css`。

宿主通过子路径消费，把组件注册进白名单，并**显式引入**被抽出的样式文件：

```ts
import { DEVICE_PAGES } from 'emi-keyboard-controller/pages';
import 'emi-keyboard-controller/pages/style.css';
```

构建命令：`pnpm run build`（先清空 `dist/`，再编译控制器 + 页面 + 声明）、`pnpm run watch`（宿主 dev 期间持续重建）、`pnpm run typecheck:pages`（只查页面类型）、`pnpm run clean`。`test/pages.test.ts` 会在"声明了却没有实现""有实现却无人声明""多个型号 id 冲突""`get_menu_items()` 不是同步纯数据"时直接失败。

页面本身还有 DOM 组件测试（`happy-dom` + `@vue/test-utils`，只用于测试、不进产物）。例如 `test/beep-panel.test.ts` 会真的往输入框里逐字打字，断言值在**输入过程中**就写回控制器——这类"输入框不生效"的问题类型检查和纯函数测试都抓不到（naive-ui 的 `InputNumber` 一旦传了 `precision` / `format` / `parse` 就不再逐字回写，只能等失焦）。

**新增一个型号的完整清单**：① 建 `src/controllers/<型号>/` 目录（`controller.ts`、`keyboard_layout.json`、`README.md`）；② 写 `menuManifest.ts`；③ 写 `pages/index.ts` 与页面；④ 控制器 `override get_menu_items()`；⑤ 在包根 `src/index.ts` 导出控制器类；⑥ 在 `src/pages/index.ts` 补一行聚合。App 侧无需改动。

## libamp 单包高级用法

继承 libamp 的具体控制器提供以下 `Promise<void>` 方法，适合只写入一个配置项的高级界面。它们直接发送数据包，**不会修改控制器本地缓存**；若之后调用 `save()`，缓存中的值仍会被完整下发并可能覆盖该单项写入。

| 方法 | 用途 |
| --- | --- |
| `send_advanced_key_packet(index, advancedKey)` | 写入一个高级键的完整配置。 |
| `send_keymap_packet(layer, start, length, keymap)` | 从指定层和起始索引写入一段键码。`keymap.length` 必须等于 `length`，且单包最多 27 项。 |
| `send_dynamic_key_packet(index, dynamicKey)` | 写入一个动态键；目标键位置必须满足对应动态键类型的要求。 |
| `send_rgb_base_packet(rgbBaseConfig)` | 写入 RGB 基础配置。 |
| `send_rgb_packet(index, rgbConfig)` | 写入一个 RGB 配置项。 |

```ts
const controller = new OholeoKeyboardV2Controller();
// 完成 detect、connect 与 updateData 后：
await controller.send_keymap_packet(0, 0, 2, [Keycode.Escape, Keycode.Key1]);
```

完整保存使用 `save()`。其中 RGB 项仍按协议连续分页发送，每包最多携带 7 项，而不会逐项调用 `send_rgb_packet()`。

## 错误处理与限制

- 浏览器没有 WebHID 时，设备检测会得到空列表；应用应在调用前检查 `navigator.hid` 并显示兼容性提示。
- `connect()` 可能因用户取消、设备被占用或无法打开而返回 `false`，不要在返回成功前访问设备数据。
- 单包 libamp 方法会在未连接、设备错误响应、响应超时或设备断开时 reject，应使用 `try`/`catch` 处理。批量 `save()` 的子项写入会记录失败后继续发送其余项，因此调用成功并不代表每一项均已被固件确认。
- 设备物理断开会取消正在等待的请求；监听 `deviceDisconnected` 并销毁或禁用对应 UI。
- libamp 当前不实现同步读取接口 `read()`、`read_timeout()` 与 `fetch()`；通过连接后的自动读取、各类 `get_*`/`set_*` 方法和请求式调试 API 操作数据。
- `flash()` 是异步命令投递接口，返回 `void`，不会向调用方报告固件持久化完成或失败。需要可靠提示时，应结合固件能力、Console 消息或重新连接后的读取流程设计确认机制。

## 产品资料与协议

本 README 描述的是通用集成方式。键盘的默认布局、快捷键、已支持功能和固件限制应以具体产品资料为准：

- [Oholeo Keyboard 说明](src/controllers/oholeo_keyboard_controller/README.md)
- [Oholeo Keyboard V2 说明](src/controllers/oholeo_keyboard_v2_controller/README.md)
- [libamp 0.1 协议](../../LIBAMP_PROTOCOL.md)

新增硬件时，应实现或选择对应的具体控制器、提供布局 JSON，并让 `detect()` 使用该硬件的正确 HID 过滤条件；不要修改其他型号控制器的设备筛选规则。
