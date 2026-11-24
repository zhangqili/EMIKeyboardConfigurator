# EMI Keyboard Configurator

## Build

```bash
pnpm install
pnpm run build
```

`pnpm run build` 会先安装并构建 `emi-keyboard-controller`（控制器 + 扩展页面 + 类型声明），
再对 App 做 `vue-tsc --noEmit` 与 `vite build`。

## Run

```bash
pnpm run dev
```

`dev` 会先按控制器库的锁文件安装依赖，再构建一次控制器库并启动 Vite。
控制器库以 `link:` 方式引入，根目录的 `pnpm install` 不会安装它的依赖；
`dev` 与 `build` 共用 `build:controller` 完成安装和构建，避免缺少 `semver` 或 WebHID 类型。
App 通过包子路径
`emi-keyboard-controller/pages` 消费预编译的扩展页面，库没构建过就连启动都会失败。
库没有改动时可以改用 `pnpm run dev:fast` 跳过这一步。

## 修改控制器库

控制器与扩展页面都在 `emi-keyboard-controller/` 里，但它是以 `link:` 方式被 App 消费的
（App 读的是它的 `dist/`），所以改完必须重新构建：

```bash
# 一次性构建
pnpm --dir emi-keyboard-controller run build

# 开发期间持续重建（改动后 App 会整页刷新）
pnpm --dir emi-keyboard-controller run watch
```

新增型号扩展页面的步骤见
[emi-keyboard-controller/README.zh-CN.md](emi-keyboard-controller/README.zh-CN.md) 的
"为配置器提供扩展页面"一节。

## Test

```bash
pnpm test                                  # App 侧单测
pnpm --dir emi-keyboard-controller test    # 控制器库单测（含声明/实现一致性校验）
```
