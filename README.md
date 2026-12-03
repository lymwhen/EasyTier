# EasyTier + WOLPlus

[![Github release](https://img.shields.io/github/v/tag/lymwhen/EasyTier)](https://github.com/lymwhen/EasyTier/releases)
[![GitHub](https://img.shields.io/github/license/lymwhen/EasyTier)](https://github.com/lymwhen/EasyTier/blob/main/LICENSE)
[![GitHub last commit](https://img.shields.io/github/last-commit/lymwhen/EasyTier)](https://github.com/lymwhen/EasyTier/commits/main)
[![GitHub issues](https://img.shields.io/github/issues/lymwhen/EasyTier)](https://github.com/lymwhen/EasyTier/issues)
[![GitHub Core Actions](https://github.com/lymwhen/EasyTier/actions/workflows/core.yml/badge.svg)](https://github.com/lymwhen/EasyTier/actions/workflows/core.yml)
[![GitHub GUI Actions](https://github.com/lymwhen/EasyTier/actions/workflows/gui.yml/badge.svg)](https://github.com/lymwhen/EasyTier/actions/workflows/gui.yml)
[![Ask DeepWiki](https://deepwiki.com/badge.svg)](https://deepwiki.com/lymwhen/EasyTier)

> ✨ 基于 Rust + Tauri v2 的跨平台异地组网与远程设备管理一体化应用
>
> EasyTier 去中心化组网引擎 + WOLPlus 电脑开机/关机/命令/会话管理 + LuCI 路由器反向代理

本仓库是 [EasyTier](https://github.com/EasyTier/EasyTier) 的定制分支：**组网内核 + 远程电脑管理**。
内核通用文档见上游 [README_CN.md](/README_CN.md)；本分支新增能力、组件依赖与安装方式见下文。

📲 **下载**：[本仓库 Releases](https://github.com/lymwhen/EasyTier/releases/latest) 提供 Android APK（arm64 / arm / x86_64 / x86）
与 Windows / macOS / Linux 桌面安装包；配套组件在
[luci-app-wolplus Releases](https://github.com/lymwhen/luci-app-wolplus/releases/latest)（路由器 ipk + 电脑 `wol-agent.exe`）。

<p align="center">
  <img src="assets/image-wol.png" width="280" alt="电脑 - WOL 设备管理">
  <img src="assets/image-network.png" width="280" alt="组网 - EasyTier VPN">
  <img src="assets/image-routers.png" width="280" alt="路由器 - LuCI 管理">
  <img src="assets/image-settings.png" width="280" alt="设置">
</p>

## 项目简介

本项目是 [EasyTier](https://github.com/EasyTier/EasyTier) 的定制分支，在保留 EasyTier 全部组网能力的基础上，
深度整合了**远程电脑管理**（开机 / 关机 / 性能监控 / 自定义命令执行 / 远程创建桌面会话）、
**LuCI 路由器反向代理管理** 与 **一键配置导入/导出**，并采用 Glassmorphism + Material You 混合风格完成了界面重构。
电脑侧能力由配套的 [luci-app-wolplus](https://github.com/lymwhen/luci-app-wolplus)（路由器插件 + 电脑代理）提供。

> **English** — A fork of EasyTier that keeps the whole meshing engine and adds remote PC management:
> wake-on-LAN and shutdown through an OpenWrt plugin, live hardware metrics, custom command execution
> (foreground or detached) with a background-task ledger, and silent RDP session creation driven from
> the router (NLA preserved, no changes on the Windows side). Ships for Android plus desktop platforms;
> download from [Releases](https://github.com/lymwhen/EasyTier/releases/latest).

应用基于 **Tauri v2** 框架构建，支持 **Windows / macOS / Linux 桌面端** 和 **Android 移动端**，App 内嵌 easytier-core 实现去中心化组网，无需中心服务器。

---

## 四大功能模块

| Tab | 功能 | 说明 |
|-----|------|------|
| 💻 **电脑** | 远程电脑管理 | 开机 / 关机 / 在线状态 / 性能图表 / 自定义命令 / 创建桌面会话，单层卡片 + 展开面板 |
| 🖥️ **路由器** | LuCI 管理面板 | HTTP 反向代理 iframe 嵌入路由器管理页面，多路由器切换，会话自动保持，路径持久化 |
| 🌐 **组网** | EasyTier 网络 | 一键连接组网，Peer 列表 + 实时速率图表，网络质量颜色分级，多网络切换管理 |
| ⚙️ **设置** | 配置与主题 | 浅色/深色双主题（深色纯黑），中英双语，一键配置导入导出，默认首页，调试模式，帮助 |

---

## 核心特性

### EasyTier 组网能力（原版保留）

- 🔒 **去中心化**：节点平等独立，无需中心化服务
- 🔐 **安全**：AES-GCM 或 WireGuard 加密，防止中间人攻击
- 🔌 **高效 NAT 穿透**：UDP / IPv6 穿透，NAT4-NAT4 也能打通
- 🌐 **子网代理**：节点可共享子网供其他节点访问
- ⚡ **高性能**：全链路零拷贝，支持 TCP / UDP / WSS / WG 协议
- 🌍 **跨平台**：Win / macOS / Linux / FreeBSD / Android，X86 / ARM / MIPS / RISC-V 全架构

### 新增增强功能

| 功能 | 说明 |
|------|------|
| 💻 远程电脑管理 | 开机 / 关机 / 状态轮询 / 性能 / 命令 / 会话集中在一层卡片；展开区"性能 ↔ 命令"互斥，动画同步 |
| ⚡ 远程命令执行 | 命令随设备存于 `devices.toml`（各电脑独立清单）；即时模式回传日志，长期模式以脱离父进程方式后台运行，App 可取消轮询 |
| 🗂 后台任务台账 | 电脑代理只记录仍在运行的进程（不设上限），App 内可查看与停止；代理或电脑重启后清零 |
| 🖥️ 创建桌面会话 | 路由器内置静态 RDP 客户端经 3389 静默登录，**可在无人登录时凭空创建会话**，NLA 保留、PC 侧零改动 |
| 🔐 双令牌鉴权 | 电脑代理 `api/v1/*` 用 `token`（电脑配置），路由器代理 `rapi/v1/*` 用 `rtoken`（路由器配置），两份配置各自独立；电脑 `/api/v1/status` 免鉴权，未配令牌的电脑也能显示在线 |
| 🖥️ LuCI 代理管理 | 通过 EasyTier 隧道反向代理路由器 LuCI 面板，多路由器切换、自动登录、Cookie 会话保持、刷新后恢复浏览路径 |
| 📊 PC 性能监控 | 展开设备卡片实时查看 CPU/内存/GPU 使用率、磁盘 IO 读写速度、网络上下行流量，SVG 面积渐变折线图，10 秒刷新 |
| 🌓 双主题系统 | 浅色 / 深色双主题（深色统一使用纯黑背景），`applyTheme()` 统一状态机管理，动态适配 Android 状态栏颜色 |
| 🌐 中英双语 | 自定义 i18n 系统，所有界面文字即时切换（不依赖 easytier-frontend-lib） |
| 📦 一键配置导入/导出 | WOL + LuCI + 网络配置打包为 JSON，deflate 压缩 + Base64URL 编码，剪贴板一键导入导出 |
| 📈 实时速率图表 | 60 点 / 3 分钟上下行速率面积渐变折线图，SVG 渲染 |
| 🎨 网络质量可视化 | 延迟/丢包率颜色分级（绿/蓝/橙/红），NAT 类型标签，P2P/Relay 隧道标签 |
| 🔄 路径模式自适应 | EasyTier 隧道（ET-LAN）与局域网直连（LAN）双模式自动识别 |
| 🎯 Material You 风格 | 毛玻璃标题栏/Tab 栏、Tonal 按钮、卡片入场顺次动画、水波涟漪连接按钮 |

---

## 电脑：开机 / 命令 / 会话

> ⚠️ 本模块需额外安装两个组件（App 只负责发起与展示）：
>
> | 组件 | 安装位置 | 下载 | 作用 |
> |------|----------|------|------|
> | `luci-app-wolplus` ipk | OpenWrt 路由器 | [Releases · latest/download/luci-app-wolplus_aarch64_cortex-a53.ipk](https://github.com/lymwhen/luci-app-wolplus/releases/latest/download/luci-app-wolplus_aarch64_cortex-a53.ipk) | 发魔术包、`rapi/v1` 鉴权代理、内置 RDP 客户端用于创建会话 |
> | `wol-agent.exe` | 每台 Windows 电脑（nssm 服务） | [Releases · latest/download/wol-agent.exe](https://github.com/lymwhen/luci-app-wolplus/releases/latest/download/wol-agent.exe) | 状态 / 性能 / 关机 / 命令执行 / 会话枚举 |
>
> 安装步骤、参数与 FAQ 见 [luci-app-wolplus README](https://github.com/lymwhen/luci-app-wolplus#四安装)。

### 链路

```
App (easytier-gui)
  ├─ 开机  : POST  http://<router_ip>/cgi-bin/rapi/v1/wake            Bearer rtoken  → etherwake
  ├─ 会话  : POST  http://<router_ip>/cgi-bin/rapi/v1/session/create   Bearer rtoken  → wol-rdp-login → 3389
  ├─ 状态  : GET   http://<pc_ip>:32249/api/v1/status                  免鉴权
  ├─ 性能  : GET   http://<pc_ip>:32249/api/v1/stats                   Bearer token
  ├─ 关机  : POST  http://<pc_ip>:32249/api/v1/shutdown                Bearer token
  ├─ 命令  : POST  http://<pc_ip>:32249/api/v1/command/execute         Bearer token
  │          GET  http://<pc_ip>:32249/api/v1/command/status?taskId=   （App 每秒轮询）
  │          GET  http://<pc_ip>:32249/api/v1/command/tasks            台账
  │          POST http://<pc_ip>:32249/api/v1/command/stop             停止后台任务
  └─ 会话态: GET   http://<pc_ip>:32249/api/v1/session/state           Bearer token

路由器 (OpenWrt / ImmortalWrt)
  ├─ easytier-core（组网节点，官方二进制）
  ├─ /www/cgi-bin/rapi（随 ipk 安装，Lua CGI，只认 rtoken，不需要登录后台）
  ├─ /usr/share/wolplus/wol-rdp-login（ipk 内置静态二进制，无需 Python / Docker）
  └─ etherwake + curl + lua-cjson（opkg 依赖自动解析）

PC (Windows)
  └─ wol-agent.exe（nssm 服务 WolAgent，监听 :32249，config.toml 提供 token）
```

### 令牌配对（最常见的失败原因）

| 令牌 | App 位置 | 对端位置 | 失败表现 |
|------|----------|----------|----------|
| `token` | 「电脑」页配置里该设备的 `token`（`devices.toml`） | 电脑 `config.toml` 的 `token` | 性能/命令/关机/会话态提示「认证失败，请检查两端配置」；LuCI 页该机关机按钮置灰 |
| `rtoken` | 「路由器」页配置里的 `rtoken`（`routers.toml`） | 路由器 `uci get wolplus.main.rtoken`（页面「App API 令牌」） | 开机 / 创建会话返回 401 |

任一侧未配置令牌时，对应接口一律 401，不会退化为匿名访问；唯一免鉴权的是电脑 `/api/v1/status`（只返回主机名/系统/开机时间）。

> 若某项功能不存在、或接口行为与本文档对不上，请先把**路由器 ipk、电脑 wol-agent、App 三者都升级到最新
> Release** 再复现：它们是一起演进的，旧版本可能还没有该接口，或仍在用改名前的配置项。

### 命令的三种类型

电脑代理以服务身份运行在 Session 0，因此「命令怎么写」取决于你要的是日志、常驻进程还是一个看得见的窗口：

| 类型 | 图标 | `mode` | 示例 | 为什么这样配 |
|------|------|--------|------|--------------|
| 即时类 | ⚡ | `INSTANT` | `ping -n 4 127.0.0.1`、`ipconfig /all`、`sc query Emby`、`net start Emby` | 自行结束并要回显日志；代理 15 秒强杀整棵进程树，App 每秒轮询、最多 30 秒，结果在 Bottom Sheet 中展示可复制 |
| 服务类 | 🖥 | `LONG_RUNNING` | `D:\tools\nginx\nginx.exe`、`C:\emby\EmbyServer.exe -nointeractive` | 需要常驻但不需要桌面；以 `DETACHED_PROCESS` / `setsid` 启动，代理与登录会话退出后仍在运行，3 秒宽限期内未退出即视为成功，进程进入后台任务台账可停止 |
| 应用类（GUI） | 🪟 | **`INTERACTIVE`** | `C:\Users\me\AppData\Local\Programs\orca\Orca.exe` | 图形界面必须落在用户交互会话，代理直接起的窗口不可见。代理复制该用户会话的登录令牌并用 `CreateProcessAsUser` 把进程投进桌面会话，环境与双击一致（注册表机器 + 用户 PATH、用户目录、中等完整性级别）；不等 15 秒强杀，整棵命令树进台账（根为 cmd 包装进程）、可在 App 一键停止 |

三条通用规则：

- 「应用」模式的命令就是 exe 完整路径，可带参数；**路径含空格时必须先用英文双引号把可执行文件整体包住**再写参数，否则报 `is not recognized`。
- 绿色结果代表进程已在该会话中创建并活过最初几秒；退出码 `3` 属正常（单实例程序把请求转交给已运行实例并唤起窗口）。
- 没有交互会话就没有可投递的桌面，冷启动必须按 **开机 → 在线 → 会话 → 起应用** 的顺序；代理需要 `SeTcbPrivilege` 才能取用户会话令牌，即以默认的 LocalSystem 身份运行（`install.bat` 的 nssm 安装即是），改用普通账户会报 `WTSQueryUserToken` 失败。

> **过时方案**：早期用 Windows 计划任务作跳板（注册 `WolAgent-<短名>`，App 端用 `INSTANT` 执行 `schtasks /Run /TN WolAgent-<短名>`）。
> 该方案已被 `INTERACTIVE` 取代，App 不再提供任何相关入口或提示；研究记录、等价性实测与注册步骤保留在
> [docs/远程GUI启动.md](docs/远程GUI启动.md) 的「过时方案」一节（含 `taskschd.msc` 手动注册步骤；配套脚本已从仓库移除）。

### 状态机

```
在线判定: 能连到电脑代理并返回 200 才算在线（可开机也要求在线）
开机: idle → waking（橙色脉冲）→ online（绿）/ offline（灰）
关机: online → shutting（红色脉冲）→ offline（灰）
命令: 展开卡片「命令」→ 点击条目 → 轮询 → Bottom Sheet / Snackbar
会话: 仅"可开机"状态提供「会话」入口 → 二次确认 → rapi/v1/session/create → 轮询 session/state
```

### 前提条件

- 路由器已安装 `luci-app-wolplus` ipk 并设置 `rtoken`；`[[router]]` 中填写同一令牌
- 每台电脑已安装 `wol-agent.exe` 服务并在 `config.toml` 写入 `token`；`[[device]]` 中填写同一令牌
- 使用「创建会话」还需该电脑开启远程桌面（Windows Home 无 RDP 服务端，不支持此功能）
- 经 EasyTier 隧道访问时，网络 TOML 必须启用 SOCKS5：`socks5_proxy = "socks5://0.0.0.0:32259"`

---

## 系统架构

```
App (Tauri v2 / easytier-gui) — Win / macOS / Linux / Android
  ├── 嵌入 easytier-core（组网引擎，Core 模式，去中心化）
  ├── Tab 1: 电脑 — 开机/关机/在线检测/性能/命令执行/创建会话
  ├── Tab 2: 路由器 — LuCI 管理面板 (HTTP 反向代理 iframe)
  ├── Tab 3: 组网 — EasyTier 网络管理 + Peer 列表 + 速率图表
  ├── Tab 4: 设置 — 主题/语言/默认首页/调试/配置导入导出/帮助/关于
  └── 底部 Tab 导航栏

路由器 (OpenWrt / ImmortalWRT)
  ├── easytier-core（官方二进制，组网节点）
  ├── luci-app-wolplus（LuCI 页面 + /cgi-bin/rapi 代理 + 内置 RDP 客户端）
  └── etherwake + curl + lua-cjson + uhttpd

PC (Windows)
  └── wol-agent.exe（Go，nssm 服务，:32249，Bearer token）
```

> **Core 模式 vs Web 模式**：本项目使用 Core 模式 — App 直接内嵌 easytier-core，通过 Tauri IPC 通信，无需登录、无需运行 easytier-web 服务。配置通过 TOML 文件管理，适合单设备组网场景。

---

## 配置说明

### 电脑配置（`devices.toml`，「电脑」页右上角入口）

由「电脑」页右上角的配置入口编辑，存储于本机 `wolDevicesToml`；「管理命令」面板的增删改同样写回这里。

```toml
[[device]]
name = "我的PC"
mac = "AA:BB:CC:DD:EE:FF"
ip = "192.168.2.2"
interface = "br-lan"
router_ip = "192.168.2.1"
agent_port = 32249
token = "<wol-agent 令牌>"
rdp_user = "<Windows 用户名>"
rdp_password = "<Windows 登录密码>"
commands = [
  { name = "Ping", command = "ping -n 4 127.0.0.1", mode = "INSTANT" },                # 即时类
  { name = "Nginx", command = "D:\\tools\\nginx\\nginx.exe", mode = "LONG_RUNNING" },   # 服务类
  { name = "启动 Orca", command = "C:\\\\Users\\\\me\\\\AppData\\\\Local\\\\Programs\\\\orca\\\\Orca.exe", mode = "INTERACTIVE" },  # 应用类（GUI）
]
```

| 字段 | 必填 | 说明 |
|------|------|------|
| `name` | 否 | 设备显示名称 |
| `mac` | **是** | 魔术包目标 MAC；缺失时整条设备被忽略 |
| `ip` | 状态/命令必填 | 电脑局域网 IP，`api/v1` 的请求目标 |
| `interface` | 否 | 路由器发唤醒包的网口，默认 `br-lan` |
| `router_ip` | 开机必填 | 该电脑所属路由器 IP，需与路由器配置里的某个 `ip` 对应 |
| `agent_port` | 否 | 电脑代理端口，默认 32249 |
| `token` | 关机/性能/命令需要 | 电脑代理的 Bearer 令牌，需与电脑 `config.toml` 的 `token` 一致；留空则该机只能开机、不能关机（状态查询免鉴权） |
| `rdp_user` / `rdp_password` | 会话必填 | 「会话」经路由器代理登录桌面使用的凭据 |
| `commands` | 否 | 该设备的命令列表（内联表数组）；**每台电脑各自一份** |

`commands[].mode` 取 `INSTANT`、`LONG_RUNNING` 或 `INTERACTIVE`；图形界面程序用 `INTERACTIVE`，命令直接写自身 exe 路径（详见「命令的三种类型」与 [docs/远程GUI启动.md](docs/远程GUI启动.md)）。

### 路由器配置（`routers.toml`，「路由器」页右上角入口）

由「路由器」页右上角的配置入口编辑，存储于本机 `luciRoutersToml`，支持多台路由器；它独立于电脑配置，`rtoken` 只写在这里。

```toml
[[router]]
name = "主路由"
ip = "192.168.2.1"
username = "root"
password = "<OpenWrt 登录密码>"
rtoken = "<rapi 令牌>"
```

| 字段 | 必填 | 说明 |
|------|------|------|
| `name` | 否 | 路由器显示名称 |
| `ip` | **是** | 路由器局域网 IP |
| `username` / `password` | 路由器页必填 | OpenWrt 后台登录凭据（App 内嵌 LuCI 自动登录） |
| `rtoken` | 开机/会话必填 | `rapi/v1` 接口的 Bearer 令牌，需与路由器 `wolplus.main.rtoken` 一致 |

### EasyTier 网络配置

多个网络配置存储在 `localStorage['networkList']`。为支持 WOL 通过 EasyTier 隧道，需添加 SOCKS5 代理：

```toml
socks5_proxy = "socks5://0.0.0.0:32259"
```

### 一键导入/导出格式

导出时 JSON 序列化后经 deflate 压缩 + Base64URL 编码，以 `ETGC:2:` 前缀标识：`wol` 段是完整的电脑配置（含每台设备各自的命令清单），`luci` 段是完整的路由器配置（含 `rtoken` 与后台密码），`net` 段是所有组网配置：

```json
{
  "v": 1,
  "wol": "<devices.toml 内容>",
  "luci": "<routers.toml 内容>",
  "net": ["<网络1 TOML>", "<网络2 TOML>"]
}
```

通过「设置 → 配置信息 → Export」写入剪贴板，Import 支持 JSON 校验 + 二次确认弹窗。

---

## 快速开始

### 安装

从 [GitHub Releases](https://github.com/lymwhen/EasyTier/releases) 下载对应平台的安装包：

| 平台 | 安装方式 |
|------|---------|
| 🪟 Windows | nsis `.exe` 安装包 |
| 🍎 macOS | `.dmg` 镜像 |
| 🐧 Linux | `.deb` / `.rpm` / `.AppImage` |
| 📱 Android | `.apk` 安装包 |

命令行安装：

```bash
# Linux（推荐）
curl -fsSL "https://github.com/lymwhen/EasyTier/blob/main/script/install.sh?raw=true" | sudo bash -s install

# macOS / Linux (Homebrew)
brew tap brewforge/chinese
brew install --cask easytier-gui

# Windows（管理员权限运行）
irm "https://github.com/lymwhen/EasyTier/blob/main/script/install.ps1?raw=true" | iex
```

### 基本使用流程

1. **装路由器**：`opkg install` 安装 [luci-app-wolplus ipk](https://github.com/lymwhen/luci-app-wolplus/releases/latest)，
   在页面「App API 令牌」里设置 `rtoken`（依赖 `etherwake`/`curl`/`lua-cjson` 自动解析）
2. **装电脑代理**：`wol-agent.exe` + `config.toml`（写 `token`）+ nssm 注册为服务 `WolAgent`
3. **配组网**：在「组网」页编辑网络 TOML（异地访问必须含 `socks5_proxy = "socks5://0.0.0.0:32259"`）并连接
4. **配设备**：「电脑」页右上角填写设备（含代理 `token` 与 RDP 凭据）；「路由器」页右上角填写路由器（含 `rtoken`）——两处独立
5. **开关机**：卡片右侧按钮开机 / 关机（均二次确认）；在线时右侧变为「性能 / 命令 / 关机」三按钮
6. **跑命令**：展开「命令」→ 点击条目 → 即时命令回传日志，长期命令进台账可停止
7. **建会话**：展开「命令」面板底部「会话」→ 由路由器静默 RDP 登录创建桌面会话（电脑可刚从关机状态唤醒）
8. **管路由器**：配置完成后，「路由器」页可直接在 App 内操作 LuCI 面板（自动登录、路径记忆）

### EasyTier 快速组网

```bash
# 节点 A 和节点 B 使用相同的网络名和密钥
sudo easytier-core -d --network-name mynetwork --network-secret mysecret -p tcp://<共享节点IP>:11010
```

更多组网方式（WireGuard 集成、子网代理、自建共享节点等）参考 [EasyTier 官方文档](https://easytier.cn)。

---

## 权限、平台与安全

### 首次运行需要的权限

| 平台 | 权限 | 用途 | 不给会怎样 |
|------|------|------|-----------|
| Android | 本地网络 / 附近设备（Android 12+ 及部分厂商 ROM） | 直接访问局域网 HTTP | 组网显示已连接，但状态、性能、命令、LuCI 页面全部失败 |
| Android | 通知 | 保持组网前台服务、快捷设置磁贴 | 后台易被回收，磁贴不可用 |
| Android | VPN 授权 | EasyTier 创建虚拟网卡 | 每次连接时弹窗，拒绝则无法组网 |
| 桌面端 | 无额外权限 | 只做对外 HTTP 请求 | — |

App 有意允许明文 HTTP 访问局域网地址（`usesCleartextTraffic`），这是内网工具的正常形态，不是配置遗漏。

### 安全与隐私

- **凭据只在本地**：`devices.toml`、组网配置与路由器账号密码全部存于本机存储，App 不上传任何配置，也不含统计上报。
- **令牌即权限**：拿到 `token` 就能让电脑关机并以服务账户（默认 `SYSTEM`）执行命令；拿到 `rtoken` 就能唤醒电脑、并用配置的凭据发起 RDP 登录。轮换令牌要同时改两端。
- **命令不设黑名单**：写什么就执行什么，破坏性命令不要放进清单；先用即时模式做只读试探，再执行变更类命令。
- **明文传输**：两端接口都是 HTTP，请只在内网或 EasyTier 隧道内使用，切勿把 32249 端口或 `/cgi-bin/rapi` 暴露到公网。
- **导出串即敏感信息**：`ETGC:2:...` 内含密码与令牌，别粘进群聊或云笔记，导入完成后清掉剪贴板。
## 构建

| 文档 | 说明 |
|------|------|
| [本地 Android 构建](docs/本地Android构建.md) | 三步构建流程、指纹稳定性、Cargo 增量编译缓存 |
| [CI 全平台构建](docs/CI全平台构建.md) | Tag 推送自动触发全平台构建 + GitHub Release 发布 |
| [项目详细架构](docs/project.md) | 功能清单、UI 设计、重难点技术方案、配置规范 |

### CI 构建矩阵

| 平台 | 产物 | 架构 |
|------|------|------|
| 🐧 Linux | deb / rpm / AppImage | x86_64, aarch64 |
| 🍎 macOS | dmg | x86_64, aarch64 |
| 🪟 Windows | nsis installer (.exe) | x86_64, i686, aarch64 |
| 📱 Android | APK | aarch64, armv7, i686, x86_64 |
| 🔧 CLI | 二进制 | 16 个目标 (含 MIPS/LoongArch/RISC-V/FreeBSD) |

---

### 深入阅读

| 文档 | 内容 |
|------|------|
| [docs/project.md](docs/project.md) | 详细架构、设计决策、相对上游的完整变更清单 |
| [docs/本地Android构建.md](docs/本地Android构建.md) | Windows/WSL 本地构建 APK 的流程与踩坑 |
| [docs/CI全平台构建.md](docs/CI全平台构建.md) | Tag 推送触发的全平台构建与 Release 发布 |
| [docs/电脑性能监测功能.md](docs/电脑性能监测功能.md) | 代理端性能接口与前端图表实现 |
| [docs/远程GUI启动.md](docs/远程GUI启动.md) | 应用类命令的会话投递方案（`INTERACTIVE`）、环境等价性实测，以及已过时的计划任务路线存档 |
| [docs/远程会话创建研究.md](../luci-app-wolplus/docs/远程会话创建研究.md) | 会话创建的方案判决矩阵与根因发现过程 |
| [docs/从零安装测试.md](../luci-app-wolplus/docs/从零安装测试.md) | 全新安装验收记录（路由器侧组件） |

**更新记录**：每个 Tag 的 Message 汇总「上一个 Tag → 本次 Tag」的变更，Release 页面展示同一份内容，
见 [Releases](https://github.com/lymwhen/EasyTier/releases)。

## 许可证

本项目基于 EasyTier，在 [LGPL-3.0](https://github.com/lymwhen/EasyTier/blob/main/LICENSE) 许可下发布。新增的 WOLPlus 整合代码同样遵循 LGPL-3.0 许可。

## 致谢

- 🙏 **[EasyTier](https://github.com/EasyTier/EasyTier)** — 去中心化组网引擎，高性能 Rust 实现，稳定的 NAT 穿透能力，基于 Tauri v2 的 App 框架
- 🙏 **[luci-app-wolplus（本套定制组件）](https://github.com/lymwhen/luci-app-wolplus)** — 路由器 LuCI 插件 + `rapi/v1` 代理 + 内置 RDP 客户端 + 电脑端 `wol-agent`
- 🙏 **[animegasan/luci-app-wolplus](https://github.com/animegasan/luci-app-wolplus)** 与 sundaqiang 的原始 wolplus 插件 — WOL 中间层思路来源
- 🙏 **[ironrdp](https://github.com/Devolutions/ironrdp)** — 纯 Rust RDP 协议栈，使"路由器凭空创建 Windows 会话"成为可能
- 🙏 **[nssm](https://nssm.cc)** — 把电脑代理托管为 Windows 服务

---

<p align="center">
  <b>EasyTier + WOLPlus</b> — 让异地组网与远程设备管理，从未如此简单
</p>
