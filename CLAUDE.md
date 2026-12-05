# EasyTier + WOLPlus — Quick Reference

## Project
Tauri v2 Android app (`easytier-gui`) — WOL device management + EasyTier VPN control.  
Detail: see `docs/project.md`（项目详细架构）。构建细节: `docs/本地Android构建.md`（本地） / `docs/CI全平台构建.md`（CI）。

## User-Facing Docs (职责分工)

| 载体 | 层次 | 必须覆盖 | 不得出现 |
|------|------|----------|----------|
| App「关于」 | 认知层 | 四大模块与各自配置文件、三件套在链路中的位置与作用、配置形态示例、命令三种类型、令牌配对、安全与隐私原则、"先升级再排查" | 详细安装教程、逐按钮操作步骤 |
| App「帮助」 | 操作层 | 每个模块怎么配怎么点怎么验证、命令示例集、首次运行权限、排错清单 | 组件构建细节、接口协议全表、已废弃方案的操作步骤 |
| 本仓 `README.md` | 客户端视角 | Fork 相对上游的差异、下载、链路与令牌、四模块速览、权限/平台、深入阅读与 Releases 变更说明 | 组件接口字段细节（指向 wolplus README） |
| `luci-app-wolplus/README(_en).md` | 部署者视角 | **安装步骤的权威位置**、`rapi/v1`/`api/v1` 接口参考、参数与限制、构建、FAQ | App 内 UI 操作说明 |

- **计划任务路线只存在于文档**：该方案已被 `INTERACTIVE` 取代，App 不再内嵌或提示它（历史上曾用 Vite `?raw` 引入脚本，已移除），
  配套的 `script/register-gui-launcher-task.ps1` 也已从仓库删除；手动注册步骤只写在 `docs/远程GUI启动.md` 的「过时方案」一节。
- **命令三种类型必须一致表述**：即时=`INSTANT` 拿日志；服务=`LONG_RUNNING` 脱离代理常驻并进台账；
  应用=`INTERACTIVE`（代理 `WTSQueryUserToken` + `CreateProcessAsUser` 投进用户会话，命令树进台账可一键停止，
  需 LocalSystem 运行与最新代理，**`rdp_user` 必填——勾选「需要用户会话」的即时/服务命令同样必填**：App 执行确认弹窗写明目标用户的桌面会话，未配置时禁用「执行」仅留「关闭」）；「计划任务 + `INSTANT`」路线已过时，App 不再提供任何入口或提示，只在文档存档。
- **命令一律写进临时 .bat 交给 cmd 执行**（即时/服务与 INTERACTIVE 同源），所以引号与批处理规则必须这样表述：只给可执行文件路径加双引号、
  参数写在引号外（整条包住会被当成一个超长文件名并报 `is not recognized`）；`&` 串联、`|` 管道、`>` 重定向、`^` 转义、字面 `%` 写 `%%`；
  `%LOCALAPPDATA%` 在 INTERACTIVE 下展开为目标用户目录（可整体加引号），在 INSTANT/LONG_RUNNING 下是服务账户目录，应用路径建议写绝对路径。
- **命令表单顺序与提示**：名称 → 执行模式 → 创建会话 → 命令；模式与会话各占一个 `.pc-field` 并带小标题，下方用 `.pc-field-hint`
  （12px / 400 / 副标题色 / opacity .78）给一句话说明，模式说明随选中项切换，应用模式必须带上路径引号要求。
- **i18n 字典约定**：`composables/c_common_i18n.ts` 中每个键的值必须是 `[英文, 中文]` 两个元素；列表项用 `\n` 分隔写在同一个字符串里，
  写成多个元素会触发 TS2322，误写成 `\\n` 会让 `split('\n')` 失效把多条并成一行。

### 帮助弹窗 UI 约定（必须遵守）

- 结构：**标题栏 + chip 行合成一条不透明 header band**（帮助已改成 `.md-help-sheet` 抽屉，标题栏不放任何关闭钮），
  其下才是滚动区（说明条 → accordion 卡片 → 固定底部）；正文由 `HELP_DOC` 驱动。
- **禁止用 sticky + 负边距去做吸顶 chip**：那样标题栏与 chip 之间总有一条透明缝，滚动内容会从缝里透出（已踩两次）。
  band 背景取 `var(--pc-surface-high)`（与内容区明显不同色）+ 底部 `--line` 分隔线，chip 自身透明。
- 内容与 band 的起始间距靠 `.md-help-dlg .md-dialog-content { padding-top: 12px !important }` 实现（更高特异度才能盖过全局 `!important`）。
- PrimeVue 4.5.5 的 Dialog **没有 `showCloseButton`**，控制内置关闭钮的 prop 是 **`closable`**；写错不会报错只会被忽略，
  内置钮（`.p-dialog-header-actions` 内的 `.p-dialog-close-button`）照样渲染，配合 `display:block` 的 header 会被挤成
  chip 下方一行「左侧一个关闭钮 + 右侧空白」。自绘标题栏时同时用 `:closable="false"` 与 CSS 兜底隐藏 `.p-dialog-header-actions`。
- **关键坑**：针对 PrimeVue 内部元素（`.p-dialog-header`、`.p-dialog-content`，以及 `:pt` 挂上去的类如 `md-dialog-content`）的样式
  **必须写在 `src/styles/c-global.css`**（结构调整 A5 起 home.vue 的 `<style>` 块仅剩该文件的 @import；原 scoped 样式已全量提升为全局，抽屉共享骨架 `.md-sheet*`、PrimeVue 内部元素 `.p-dialog*` 规则均在此文件，`components/c/` 子组件依赖它，脱离 home.vue 单独复用组件会丢样式）。写进 `<style scoped>` 会编译成带 `[data-v-...]` 的后代选择器，
  而子组件内部元素没有该 scope 属性 → 规则**静默失效**（表现：改了没反应，误判为"没解决"）。
  只有本组件模板里的元素（chip、卡片、代码块）才用 scoped 规则。
- 两级卡片要一眼可分：普通卡 `--pc-surface` 实色 + 实线描边；**进阶卡透明 + 虚线描边，标题、副标题、箭头一并减淡**
  （只改背景不动标题，会被判"区分不够明显"）。
- **代码一律进代码块**，块右上角带复制按钮；`.md-hcard-code` 右侧留 64px 内边距防止文字压到按钮；
  文本必须换行（`pre-wrap` + `overflow-wrap: anywhere` + `word-break`），**不允许出现横向滚动条**。
- 代码块**不靠注释凑行**（注释粘进配置会报错）；单行命令就用 `.md-hcard-code { min-height: 44px }` 保证块高度与复制钮不压字。
- **警示块（`.md-hcard-warn`）里的代码同样是代码框**：必须包 `.md-hcard-cw` 并带右上复制钮，不能只放一个 `<pre>` 文本。
- 块状元素一律**无边框**，靠 M3 色调分层成块：抽屉内代码框用不透明 `background: var(--pc-surface-high)`（放进白卡片或橙色警示块
  都清晰可辨）；复制钮用 surface-lowest 无描边。输入类（`.md-sheet-textarea`）无边框 + `overflow:hidden` + JS 高度自增
  （`growSheetTextarea`），滚动条只允许出现在 `md-sheet-body` 一层。
  示例集/脚本/字段块另配 `.md-hcard-blk` 小标题说明用途。
- UI 文案禁止出现 `devices.toml` / `routers.toml` / localStorage 键名等内部实现名，只说页面与入口
  （「电脑配置」「路由器配置」）；文件名只写在 README 与 docs 中。

### 抽屉式弹窗交互约定（必须遵守）

- 弹窗一律是底部抽屉（`.md-sheet` / `.cmd-confirm-card`，窄屏贴底拉通、宽屏 640px 居中）。**标题右侧禁止放 ❌ 关闭按钮**：
  关闭手段只有 底部动作区按钮 / 点遮罩 / 下拉手势 / Esc 四种，新增抽屉必须登记进 `c_global_sheets.ts` 里 `onSheetEsc` 的 `closers`（按 z-index 从上层往下）。
- 下拉手势由局部指令 `v-sheet-drag` 提供（响应区 = 整个面板，`.md-sheet-handle` 是保底的“必定可抓”区）。
  命中 `SHEET_DRAG_INTERACTIVE`（button/input/textarea/label/pre/`[data-no-drag]` 等自带交互的元素）时完全不介入；
  命中 `sheetScrollHost()` 找到的滚动容器时，`scrollTop > 0` 直接让位给滚动，停在顶部才在 14px 行程后接管
  （pointermove 与 touchmove 双轨认领 + 非 passive `touchmove` `preventDefault`，否则 WebView 里事件先后顺序不确定会漏判）。
- **禁止用「子元素统一 `pointer-events:none`、交互元素再恢复」实现事件穿透**：`touch-action` 沿祖先链求交集，
  根节点设 `none` 会让抽屉里所有列表/输出区失去滚动，且子元素写 `pan-y` 也救不回来；白名单还要随组件增长长期维护。
- 不允许关闭的抽屉（执行流进度段）传 `canClose: () => false`，拖拽走橡皮筋（位移 ×0.35、上限 44px），
  松手用 `cubic-bezier(0.05, 0.7, 0.1, 1)` 弹回；可关闭的抽屉 1:1 跟手，遮罩随手势同步淡出。
- 抽屉里**异步补齐**的文案（如执行流确认段的会话上下文）必须触发重新测量：`watch` 对应字段 → `execLayout(true)`，
  并给段内动作区（`.cmd-confirm-actions` / `.md-sheet-ft`）加 `position: sticky`。固定高度 + `overflow:hidden` 的抽屉
  不重算高度就会把底部按钮裁掉一半（已踩一次）。

## Documentation Index
All project documentation is in `docs/` directory:

| 文件 | 说明 |
|------|------|
| `docs/project.md` | 项目详细架构：功能清单、系统架构、产品设计、UI设计、重难点方案、配置规范 |
| `docs/本地Android构建.md` | 本地 Windows Android 构建：三步流程、.cargo/config.toml、指纹稳定性 |
| `docs/CI全平台构建.md` | CI 全平台构建：Tag 推送触发、构建矩阵、Release Draft 发布 |
| `docs/电脑性能监测功能.md` | PC 硬件性能监控：wol-agent API、前端图表渲染、Agent 部署指南 |
| `docs/远程GUI启动.md` | 远程启动带 UI 程序的方案：`INTERACTIVE` 会话投递（现行）与已过时的计划任务路线存档、脚本、环境实测 |
| `docs/图标制作与替换.md` | App 图标制作规范（发给制图 agent）与 SVG 换装处理流程（tauri icon / 自适应图标 / icon.rgba） |

> ⚠️ **文档同步规则**：每次在 `docs/` 目录下新增、删除或重命名 `.md` 文档，必须同步更新本索引表格。

## Constraints
- **Never modify `easytier/` (easytier-core)** — router uses official binary
- **Minimal changes to `easytier-gui`** — preserve `index.vue` for upstream merge
- `luci-app-wolplus` is the WOL middleware on router (`/cgi-bin/wolplus-api`)
- **Cross-platform first**: 除平台特有功能适配（如 Android 通知栏），所有更改必须采用全平台方案；方案沟通时需说明各平台适配情况

## File Map
| Path | Role |
|------|------|
| `easytier-gui/src/pages/home.vue` | **页面壳层（~140 行）**：onMounted 编排 + 底部导航 + 组件装配 + 样式 @import；逻辑在 `composables/c_*`，视图在 `components/c/`（结构调整 A0–A5 已全部完成） |
| `easytier-gui/src/styles/c-global.css` | 全部定制样式（~3.7k 行，非 scoped；前缀隔离，上游页面无同名类） |
| `easytier-gui/src/composables/backend.ts` | Tauri IPC wrappers (`httpGet`, `httpPost`, `httpRequest`, `httpCancel`, `tcpPing`, etc.) |
| `easytier-gui/src/composables/c_pc_commands_api.ts` | PC remote command API client (`execute`/`status`/`tasks`/`stop`, Bearer auth; per-device commands live inline in `devices.toml` `[[device]] commands = [...]`, Bearer token from the `token` key, requests carry an abortable requestId) |
| `easytier-gui/src/composables/c_*.ts` | Fork 自研前端模块（总前缀 `c_` + 功能域）：`c_common_*`：i18n/ipc/transfer/help_doc；`c_global_*`：sheets/snack/tabs/theme/config_io/android_compat；`c_pc_*`：devices（设备/电源/性能统计）/status/sessions/session_flow/commands_api/exec_flow/command_manager/tasks；`c_net_tab`；`c_router_tab` |
| `easytier-gui/src/components/c/` | Fork 视图组件目录（`CComputerChart.vue`、`CExecFlowSheet.vue`…）；`home.vue` 全局 style 块中的 `.md-sheet*` 共享骨架是这些抽屉组件的样式依赖 |
| `easytier-gui/src-tauri/src/c_http_bridge.rs` / `c_luci_proxy.rs` | Fork 后端模块（HTTP 桥 / LuCI 流式反代理 + 下载缓存），`lib.rs` 仅存 mod 声明与 generate_handler 限定名（对上游 diff +13 行） |
| `easytier-gui/src-tauri/src/lib.rs` | Rust Tauri commands (`http_get`, `http_post`, `http_request` + `http_cancel`, `tcp_ping`) — `http_request` accepts `requestId`, in-flight requests can be aborted via `http_cancel` |
| `easytier-gui/src-tauri/Cargo.toml` | Rust deps (reqwest with `socks` feature) |
| `easytier-gui/src-tauri/gen/android/.../MainActivity.kt` | Android activity (theme bridge for status bar) |
| `easytier-gui/src/composables/mobile_vpn.ts` | VPN service setup (routes, `disallowedApplications`) |
| `easytier-gui/src/composables/c_global_theme.ts` | Theme state machine (resolveTheme, applyTheme, pure-black dark support) |

## Build

本地 Android 构建详见 [docs/本地Android构建.md](docs/本地Android构建.md)，本地构建 Android APK 时，必须严格按照此文档进行。
- **本机（Windows）无 MSVC / VS Build Tools / gcc / Windows SDK**：禁止直接 `cargo check` / `cargo build`（含宿主机形式）验证 Rust，改动后的 Rust 编译验证唯一入口是 `script/build-android-windows.ps1`（流程与验收标准见 [docs/本地Android构建.md](docs/本地Android构建.md)）；严禁伪造 `wintun.dll`、`Packet.dll` 等打包资源或改动构建配置来绕过构建检查。
CI 全平台构建详见 [docs/CI全平台构建.md](docs/CI全平台构建.md)。
图标更换详见 [docs/图标制作与替换.md](docs/图标制作与替换.md)：制作规范在该文档第一节（可直接发给制图 agent），拿到 SVG 后按第二节流程处理。

## Key Architecture Decisions

### WOL HTTP routing
App traffic bypasses own VPN (`disallowedApplications` in mobile_vpn.ts) → reqwest can't reach `192.168.2.x` through EasyTier tunnel. **Fix**: route through easytier-core SOCKS5 proxy (`socks5://127.0.0.1:<port>`).

```toml
# Network TOML must include:
socks5_proxy = "socks5://0.0.0.0:32259"
```

`getSocks5Proxy()` reads port from `currentNet.value.config.enable_socks5` + `socks5_port`.

### Router detection
ET mode: `httpGet(router_ip/cgi, proxy)` via SOCKS5.  
LAN mode: `tcpPing(router_ip, 80)` directly.

### Path Labels
- **ET-LAN** (blue): `netRunning` is true → route through EasyTier tunnel
- **LAN** (blue): otherwise → direct LAN connection

> Same logic applies to WOL: `getWolPathType()` returns `'tunnel' | 'lan'` based on `netRunning`

### Two independent config stores

| Store | Edited from | Holds | Fields |
|-------|-------------|-------|--------|
| `devices.toml` (`localStorage['wolDevicesToml']`) | PC page → top-right | `[[device]]` | `mac`(required) · `ip` · `interface` · `router_ip` · `agent_port` · `token` · `rdp_user` · `rdp_password` · `commands[]` |
| `routers.toml` (`localStorage['luciRoutersToml']`) | Router page → top-right | `[[router]]` | `ip` · `username` · `password` · `rtoken` |

Never surface these file names in UI copy — users see 「电脑配置」/「路由器配置」 entry points only.
Help dialog content is data-driven (`HELP_DOC`), About copy lives in the `T` dictionary; both must stay free of internal implementation names.


### WOL Config (TOML, localStorage `wolDevicesToml`)
```toml
[[device]]
name = "3070"
mac = "AA:BB:CC:DD:EE:FF"
ip = "192.168.2.2"
interface = "br-lan"
router_ip = "192.168.2.1"
agent_port = 32249
```

Fields: `name`, `mac`, `ip`, `interface`, `router_ip`, `agent_port`.

### i18n
Custom `tt(key)` function with inline dictionary in home.vue — NOT easytier-frontend-lib's i18n system.

### NAT Labels
`Open(1)→Open(green)`, `FullCone(3)→NAT1(green)`, `Restricted(4)→NAT2(green)`, `PortRestr(5)→NAT3(blue)`, `Sym(6)→NAT4(orange)`.

### Network Quality Colors
Red: `loss>10% || lat>300` | Orange: `loss>5% || lat>100` | Blue: `loss>3% || lat>50` | Green: normal.

### Peer Sorting
Router first (hostname matches `/route|wrt|路由|home|家/i`), then by IP. Servers by hostname alpha.

## Critical Gotchas
- **Never accidentally delete variable declarations** (e.g. `let wolPeriod`) when inserting new code
- `settings.json` set to `"default": "allow"` for build efficiency — revert when done
- CSS vars (`--md-*`) must be on `:root` not `.md-app` — Dialog renders outside app div
- `:root { font-size: 15px }` affects ALL pages including original app
- Dialog buttons are custom `<button>` not PrimeVue `<Button>`
- Network cards: P2P/RELAY tags are at **bottom-right** (before tcp/nat chips)
- Text selection context menu on Android — ✅ 已修复（main.ts 中 contextmenu 仅拦截非 INPUT/TEXTAREA 元素）

## Commit

- **改动必须落在分支上**：任务会话中产生的任何代码/文档改动，会话结束前必须提交到分支；未明确指定分支时，即指 `main` 分支。
  禁止让成果只停留在工作区或会话检查点（t3 checkpoints）中——2026-12-03 命令弹窗跨页拖拽功能因未提交被清理工作区而丢失，即为前车之鉴。

- **格式**：标题行 + 空行 + 分点正文，模板：

```
{type}: {提交总结}

- {分点描述，每点一行}
- {分点描述，每点一行}
```

- **type**：`feat` / `fix` / `build` / `docs` / `chore` / `refactor` 中选一个，后接 `: ` 与单行中文总结
- **正文**：每点一行 `- ` 分点，内容与 diff 一一对应，避免空泛
- **禁止**以 `@` 开头，禁止在 commit message 两端使用 `@'...'@` 包裹
- **Windows 多行正文**：先写入临时文件再 `git commit -F <文件>`，直接传多行字符串会被 shell 截断
- **推送前**检查 `git log -1 --format=%B` 确认格式正确

### 提交与推送授权（单次有效）

- **默认禁止 `git commit` / `git push`**：除非用户明确要求提交或推送，一律不得执行；代码改完并本地验证后停下汇报，等用户指示
- 用户要求推送时，**默认不持续跟踪 GitHub Actions 执行结果**，除非用户明确要求观察
- 用户对提交 / 推送 / 观察 CI 的授权**默认仅对当次操作有效**，不代表后续同样允许，每轮都需重新获得要求或确认

## Tag Release

### 版本号格式
`v` + 上游版本号 + `-c` + 定制化版本号（从 1 递增）

示例：`v2.6.4-c5`、`v2.6.4-c6`

- **上游版本号**：跟随 `package.json` 中的 `pkg.version`（当前 `2.6.4`）
- **定制化版本号**：`c1`、`c2`、`c3`... 依次递增
- **上游升级时**：定制化版本号重置为 `c1`（如上游升至 `2.7.1`，则下个 tag 为 `v2.7.1-c1`）

### Tag Message 规范

**内容范围**：描述**上一个 Tag 到本次 Tag 之间的全部 commit**（`git log <上一个tag>..<新tag> --oneline`），
采用"总—分"结构——首行版本 + 简短标题，随后按分类列出变更。GitHub Release 页面直接展示它，
读者只需知道"这次比上次多了什么"，因此不要写与本区间无关的历史内容。

必须包含分类变更列表，格式如下：

```
vX.Y.Z-cN — 简短标题

[Category] 分类名
- 变更条目1
- 变更条目2

[Category] 分类名
- 变更条目1
```

分类名使用英文标签（Docs / UI / Features / Fix / Assets），内容使用中文。

### 多行文本处理（Windows 必读）
`git tag -m "多行字符串"` 在 Windows shell 中会**截断多行内容**，仅保留第一行。
**正确做法**：将 message 写入临时文件，用 `-F` 读取：

```powershell
# 错误（Windows 下会截断）
git tag -a v2.6.4-c6 -m "v2.6.4-c6 — 标题
- 第一行
- 第二行"

# 正确
# 1. 写入文件
echo "v2.6.4-c6 — 标题
- 第一行
- 第二行" > /tmp/tag_msg.txt

# 2. 用 -F 读取
git tag -a v2.6.4-c6 -F /tmp/tag_msg.txt
```

### 推送命令
```bash
# 推送 tag（首次）
git push origin v2.6.4-c6

# 如需覆盖已有 tag（⚠️ 慎用）
git push origin v2.6.4-c6 --force
```

推送后校验 tag 指向已推送的 HEAD：`git ls-remote --tags origin` 中 `refs/tags/<tag>` 与 `refs/tags/<tag>^{}`
两行都应存在，后者的 sha 即 tag 指向的 commit，应等于远端分支 HEAD。

### GitHub Release

- **由 CI 自动发布**：`release-tag.yml` 在 tag push 时触发全平台构建并管理 Release
  （Android APK ×4 架构、桌面 deb/rpm/AppImage/dmg/setup.exe、CLI 压缩包、Magisk、Web Dashboard）。
  典型耗时 1–2 小时；用户未明确要求时不持续跟踪 Actions 结果。
- **Release 正文与 Tag Message 同源**：同一份"总—分"文案，覆盖上一个 Tag 至今的变更，
  便于在 Release 页面直接阅读；事后修正正文用 `gh release edit <tag> --notes-file <文件>`。

### 发布流程（规范）

**标准流程（推荐）：先建 Release，再推 tag**。GitHub 允许 tag 尚未推送时先创建 Release；
CI 的 release job 检测到同名 Release 已存在时**不改动正文**，只构建并上传资产。

```powershell
# 1. 代码推送到 main 后，用"总—分"更新日志先建 Release（无需 --verify-tag）
gh release create vX.Y.Z-cN --title vX.Y.Z-cN --notes-file 更新日志.md
# 2. 打 tag（多行 message 用 -F 文件，见上文），推送后 CI 自动构建并挂载全部产物
git tag -a vX.Y.Z-cN -F tag_msg.txt
git push origin vX.Y.Z-cN
```

**直接推 tag（兜底）**：Release 不存在时，CI 自动生成更新日志——基准优先取"最近一个
真实存在 Release 的 tag"（某次 tag 漏建 Release 时，其变更会并入下一次，不会丢失），
取不到再用 git describe 的上一个 tag；列出区间内 --no-merges 提交并附 Full Changelog 链接；
区间内无提交才退回 --generate-notes。

**已知坑（v2.7.1-c8 新增）**：tag 未推送时先建 Release，GitHub 会立刻在目标 commit 上创建**轻量 tag**；
若因 gh token 缺 `workflow` scope 改用 `gh api POST /repos/.../releases` 再想换成附注 tag，删除该轻量 tag 时
**GitHub 会连带删除挂在其上的 Release**——正确做法：删 tag → 推附注 tag → 重新 POST 创建 Release（赶在 release job
上传资产前），并取消由轻量 tag 触发的那条重复 Release (Tag) run。
**已知坑（v2.7.1-c1/c2/c5 曾中招）**：--generate-notes 只统计**已合并的 Pull Request**。
本 fork 直接 push main、无合并 PR，用它创建 Release 只会得到一行 "Full Changelog"。
想要 c3 那种分类精修日志，必须走标准流程。

**失败自动重试**：`release-tag-retry.yml` 在 Release (Tag) 失败或被取消时自动重跑失败 job，
最多 2 次（针对托管 macOS runner 容量不足导致的 "The job was not acquired by Runner of type
hosted" 平台取消，如 v2.7.1-c4）；仍失败时人工 Re-run failed jobs。
- **资产命名保持稳定**（如 `app-arm64-release.apk`），文档与 App 内下载入口只引用固定名字，
  不要把带时间戳的临时产物名写进长期文档
- **不覆盖已发布资产**：已分享出去的 Release 默认不替换资产或改名；确需修正时新建 Tag 发布，
  避免历史链接指向的内容漂移
- 用户向文档（`README.md`）中的下载链接一律使用
  `https://github.com/lymwhen/EasyTier/releases/latest`，不指向具体 tag

## Upstream Tracking

- **一切对上游的改动必须补充到** `docs/project.md` 的「相对上游变更清单」表格中
- 每次新增/修改对上游文件的变更时，同步更新该表格：文件路径、变更说明、必要性（必要/Fork适配/附带）

## 安全与脱敏规范（强制，对人与 AI 代理同样生效）

任何代码、文档、示例配置、测试数据、提交信息、Release notes 中**禁止**出现真实凭据与个人标识，包括：

| 类别 | 禁止项 | 文档/测试应使用 |
|------|--------|-----------------|
| 用户名 | Windows/Linux 真实登录名，含 `C:\Users\...` 路径中的真名 | 文档 `<用户名>`；测试数据 `myuser` / `otheruser` |
| 密码 | LuCI、RDP、EasyTier network_secret 等真实口令 | `<OpenWrt 登录密码>`、`<Windows 登录密码>` 类占位符 |
| MAC 地址 | 真实网卡地址 | `AA:BB:CC:DD:EE:FF` |
| 域名 | 个人/私有域名 | `example.com` / `example.net`（RFC 2606） |
| 公网 IP | 个人服务器、路由器 WAN 地址 | `198.51.100.x` / `203.0.113.x`（RFC 5737） |
| Token/密钥 | agent token、rtoken、API key、私钥 | `<wol-agent 令牌>`、`<rapi 令牌>`、`your-secret-token` |

补充条款：

1. 设备主机名等可识别个人的信息同样脱敏（如 `DESKTOP-EXAMPLE`）；内网示例 IP 可用 `192.168.x.x`。
2. 路径示例优先 `C:\Users\myuser` / `%USERPROFILE%` / `~`，不写死真实用户目录。
3. 提交前自查：对 `git diff --cached` 输出做脱敏 grep（真实用户名、主机名、12 位以上随机 token、完整 MAC 均不得命中）。
4. 发现真实凭据已进公开仓库时处置顺序固定：**①先在设备上轮换真实凭据 → ②修 HEAD 提交 → ③ git filter-repo 清洗全历史 → ④ force push 分支与全部受影响 tag → ⑤通知协作者/清 CI 缓存**。历史清洗不能替代轮换（GitHub GC 滞后、fork 与搜索缓存不受控）。
5. 本仓库代理指令入口为 `AGENTS.md`（引用本文件）；对读不到 `CLAUDE.md` 的代理工具，本节同样生效。
