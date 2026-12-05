# 远程启动带 UI 的桌面程序（会话投递方案）

> 场景：手机 App → wol-agent（PC 服务）→ 需要弹出图形界面的程序（VS Code、Orca 等）。
> 关键约束：wol-agent 由 nssm 以**服务**形式运行在 **Session 0**，它直接启动的 GUI 进程没有可绘制的桌面。

现行方案只有一条：**会话投递（`INTERACTIVE`）**。计划任务路线已被它完全取代，App 不再涉及；本文只在 §6 保留它的研究记录与
可复现步骤，供旧设备或必须「以管理员权限运行」的程序参考。

| 路线 | 命令模式 | 做什么 | 状态 |
| --- | --- | --- | --- |
| **会话投递** | `INTERACTIVE` | 代理复制目标用户的登录令牌，用 `CreateProcessAsUser` 把进程投进该用户的交互会话 | **现行方案** |
| 计划任务 | `INSTANT` + `schtasks /Run` | 命令只提交一个「只在用户登录时运行」的任务，由任务引擎把进程投进会话 | **已过时**，见 §6 |

## 1. 原理

```
App（手机）
  └─ HTTP  POST api/v1/command/execute {command, mode:"INTERACTIVE", user?}
        └─ wol-agent（Session 0，LocalSystem）
              ├─ WTSEnumerateSessions → 选定目标用户的会话（Connected > Active > Disconnected）
              ├─ WTSQueryUserToken → DuplicateTokenEx(TokenPrimary)
              ├─ CreateEnvironmentBlock + 按会话补 Volatile Environment
              └─ CreateProcessAsUser(lpDesktop=winsta0\default, CREATE_NEW_CONSOLE 语义)

旧版路线：
App ── api/v1/command/execute {command:"schtasks /Run /TN WolAgent-Orca", mode:"INSTANT"}
        └─ 任务引擎把进程投递到该用户的「交互会话」桌面
```

两条路线最终都由 **Session 0 的服务/任务引擎** 在用户会话里创建进程，环境构造来源相同；
计划任务用 `LogonType=Interactive`：不存储密码、标准用户即可注册与触发，只要目标用户存在会话（RDP 断开后仍在）就能起窗。

## 2. 前置条件

| 位置 | 要求 |
| --- | --- |
| PC | `WolAgent` 服务在线（端口 32249），`devices.toml` 中该设备 `token` 与 agent 配置一致 |
| PC | **会话投递路线**：代理为最新版，且服务以 LocalSystem 运行（`install.bat` 的 nssm 安装即默认如此）——取用户会话令牌需要 `SeTcbPrivilege` |
| PC | 目标用户存在会话（本人登录过，或用「会话」按钮由路由器创建） |
| PC | 程序路径固定（用户级安装通常在 `%LOCALAPPDATA%\Programs\<app>\<App>.exe`） |
| 路由器 | 无需额外软件：只用 App 已有的 `api/v1/command/*` |

## 3. 现行用法（INTERACTIVE）

1. 电脑页展开卡片 → 「命令」面板底部「编辑」→ 新建命令
2. **执行模式选「应用」**，命令栏直接填可执行文件完整路径与参数，例如
   `C:\Users\<用户名>\AppData\Local\Programs\orca\Orca.exe`
3. 电脑可能无人登录时，勾选右侧「创建会话」；执行时会先建会话再起应用
4. `rdp_user` 对应用类命令、以及所有勾选「需要用户会话」的命令都是**必配参数**：App 把它传给代理用于挑选该用户的
   会话，执行确认弹窗写明将在哪个用户的桌面会话中执行；未配置 `rdp_user` 时确认弹窗只提示去「电脑配置」补填，
   「执行」按钮禁用、仅可关闭。
   代理侧仍保留未传 `user` 时选取当前可见会话的兜底（多个用户会话状态相同则报错列出候选，不猜），仅作旧客户端兼容

无需再注册任何计划任务。代理侧的接口只是给 `/api/v1/command/execute` 增加了第三个 `mode` 取值与可选
`user` 字段，旧客户端与旧命令完全不受影响。

## 4. 与环境（手动双击、计划任务）的等价性 —— 本机实测

在 DESKTOP-EXAMPLE 上用 `LogonType=Interactive` + `RunLevel=Limited` 的任务实测 `set` 输出，与
`CreateEnvironmentBlock` + 代理补全逐项对照：

| 项目 | 计划任务实测 | 会话投递（INTERACTIVE） |
| --- | --- | --- |
| `Path` | 37 段 = 注册表「机器 24 + 用户 12」，无缺失/无多余、无 `%VAR%` 残留 | 同一来源（注册表机器 + 用户变量） |
| `USERPROFILE` / `APPDATA` / `LOCALAPPDATA` / `HOMEPATH` / `TEMP` / `TMP` | 全部指向该用户目录 | 同 |
| 完整性级别 | `Medium Mandatory Level (S-1-16-8192)` | 同（非提升令牌，等同用户双击） |
| 桌面 | `winsta0\default` | 同 |
| `SESSIONNAME` / `CLIENTNAME` | **缺失** | **已补齐** |
| 工作目录 | 任务的「起始于」 | 该用户配置文件目录（可在命令里 `cd /d` 覆盖） |
| 台账 / 停止 | 无（进程属任务引擎） | 有，出现在「后台任务」，记账的是命令树（根为 cmd 包装），停止时整棵一起结束 |
| 代理重启后是否存活 | 存活 | 存活（不挂 job object） |

2026-12-02 真机复核（DESKTOP-EXAMPLE，代理 6,881,280 字节 / `SHA256 2F685B20…820D40EC`）：会话投递得到的 61 个变量与计划任务
**同名同值**，PATH 均为 37 段且逐条一致，`whoami` 为 `desktop-example\<用户名>`，工作目录为 `C:\Users\<用户名>`；
差异只有会话投递**额外带上了** `SESSIONNAME` 与 `CLIENTNAME`。notepad 与 VS Code 均能起窗，并可从「后台任务」停止（停止后进程消失）。

两个真机踩点（都已修进代理，记录以免回退）：

1. 启动脚本不能写在服务自己的临时目录：SYSTEM 的 `os.TempDir()` 是 `C:\Windows\TEMP`，其 ACL 拒绝普通用户读取，
   `cmd.exe` 会在打开 .bat 时就报 `Access is denied.`（进程创建本身是成功的）。现改为写入目标用户自己的
   `TEMP`（退回 `LOCALAPPDATA` / `USERPROFILE`）下的 `wol-agent-gui\`。
2. `GetUserProfileDirectory` 的首次调用**必然**返回 `ERROR_INSUFFICIENT_BUFFER` 并回填长度，把它当失败会让
   工作目录停在代理自己的目录（与计划任务、双击都不一致）；现忽略该错误并再用 `USERPROFILE` 兜底。

`SESSIONNAME`/`CLIENTNAME` 缺失是两条路线共同的老毛病：`CreateEnvironmentBlock` 取
`HKCU\Volatile Environment\<N>` 子键时用的是**调用进程自己的** session id，而服务与 taskeng 都在
Session 0（本机 `Volatile Environment\2` 里 `SESSIONNAME=RDP-Tcp#3`、`CLIENTNAME=PKR110`）。
代理额外按**目标**会话 id 读该子键并合并，因此比计划任务更接近真实登录环境。

## 5. 判读与返回码

| 现象 | 含义 |
| --- | --- |
| 会话投递显示成功 | 进程已在该会话创建并活过最初几秒，随后留在「后台任务」台账直到退出（PID 为 cmd 包装，应用是其子进程） |
| 退出码 `3` | 单实例程序（Orca、VS Code 等）把请求转交给已运行实例并唤起窗口，**属正常** |
| 退出码 `1` 且提示 `is not recognized` | 路径写错或程序不存在，按即时类的方式改命令 |
| `no interactive session for user X` | 该用户没有会话：先「创建会话」或勾选该项 |
| `WTSQueryUserToken failed` | 代理不是以 LocalSystem 运行（缺 `SeTcbPrivilege`），或该会话已注销 |
| 计划任务显示成功 | 只代表 `schtasks` 接受了指令，真实结果看 `(Get-ScheduledTaskInfo -TaskName WolAgent-Orca).LastTaskResult` |

## 6. 过时方案：注册 GUI 启动任务（计划任务路线）

> ⚠️ 本节为**过时方案**，只保留研究成果与基本步骤；现行做法见 §3。App 端已不再提供任何计划任务入口或提示。

在目标电脑上用 `taskschd.msc` 图形界面创建（**无需管理员、不保存密码**）：创建任务 → 名称 `WolAgent-<短名>` → 安全选项选「只在用户登录时运行」、
不勾「使用最高权限运行」→ 触发器留空（按需运行）→ 操作填 exe 完整路径 → 条件里取消电源相关限制 → 设置里改为不计时长运行、允许并行实例。

等价属性：`LogonType=Interactive`、`RunLevel=Limited`、`MultipleInstances=Parallel`、无执行时限。
必须「以管理员权限运行」的程序只能走这条路线——会话投递起的进程恒为该用户的中等完整性级别。

> 曾用于一键注册的 `script/register-gui-launcher-task.ps1` 已随该方案一并从仓库移除，需要时从 git 历史取回。

自检：

```powershell
schtasks /Query /TN WolAgent-Orca /FO LIST
(Get-ScheduledTaskInfo -TaskName WolAgent-Orca) | Select-Object LastRunTime, LastTaskResult
```
```

## 7. App 端命令配置

```toml
[[device]]
name = "PC-3070"
# token / rdp_user / rdp_password 略
commands = [
  # 现行：直接起应用
  { name = "启动 Orca", command = "C:\\Users\\<用户名>\\AppData\\Local\\Programs\\orca\\Orca.exe", mode = "INTERACTIVE" },
  # 需要会话时用路由器把用户拉起来（可与应用模式叠加）
  { name = "启动 VSCode", command = "C:\\Users\\<用户名>\\AppData\\Local\\Programs\\Microsoft VS Code\\Code.exe", mode = "INTERACTIVE", session = true },
  # 旧版代理 / 需要管理员权限
  { name = "启动 Orca（任务）", command = "schtasks /Run /TN WolAgent-Orca", mode = "INSTANT" },
]
```

## 8. 冷启动 / 无人登录时的正确顺序

1. 开机：App → 路由器 `rapi/v1/wake`（魔术包）
2. 等该设备变为在线（agent 应答）
3. 「会话」：App → 路由器 `rapi/v1/session/create`（由路由器发起一次无头 RDP 登录，把用户会话拉起来）
   —— 给应用命令勾上「创建会话」即自动执行这一步
4. 起应用

跳过第 3 步时，会话投递会明确报「无交互会话」，计划任务则提交成功但没有窗口。

## 9. 新增一个 GUI 的 SOP

**现行路线**：定位 exe → 在 App 里新建「应用」模式命令 → 执行 → 到桌面确认窗口（并可从「后台任务」停止）。

**过时路线（计划任务，仅存档）**：

1. 定位 exe：`Get-ItemProperty HKCU:\SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall\* | Where-Object DisplayName -match '<app>' | Select-Object DisplayName, DisplayIcon`，或直接看 `%LOCALAPPDATA%\Programs`
2. 按 §6 在 `taskschd.msc` 里注册 `WolAgent-<短名>`（触发器留空，按需运行）
3. `schtasks /Run /TN WolAgent-<短名>`，再用 `Get-ScheduledTaskInfo` 看 `LastTaskResult`，并确认桌面出现窗口
4. 在 App 的 `devices.toml` 里加一条 `INSTANT` 命令

## 10. 本机已注册清单（DESKTOP-EXAMPLE / 用户 <用户名>）

| 任务 | 目标程序 | 验证情况 |
| --- | --- | --- |
| `WolAgent-VSCode` | `%LOCALAPPDATA%\Programs\Microsoft VS Code\Code.exe` | 已实测：`LastTaskResult=0`，窗口出现在用户会话 |
| `WolAgent-Orca` | `%LOCALAPPDATA%\Programs\orca\Orca.exe`（stablyai Orca 1.4.281） | 已实测触发：注册/触发机制用探针任务验证为 0；本次因 Orca 已有实例运行，`LastTaskResult=3`（单实例转交） |

> 会话投递路线不依赖这两条任务；保留它们用于旧设备与提权场景。

## 11. 安全注意

- 两条路线起出来的进程权限都等同该用户的普通交互进程。**任何能访问 agent 命令接口并持有 token 的一方，
  都能以你的身份启动程序**（`INTERACTIVE` 与 `INSTANT` 同样如此，接口本身就是任意命令执行）。
- token 泄漏 ≈ 桌面操作权限：`devices.toml` 与其导出文件都按敏感信息管理。
- 服务在用户会话创建进程会命中 EDR 的 `T1134.002`（Access Token Manipulation）/`T1569.002` 特征。
  Windows Defender 对 LocalSystem 服务通常不告警，公司环境（第三方 EDR）建议提前报备。

## 12. 已知缺口

- 路由器侧 `rdpy3`（Python RDP 库）目前是手工打的 py3 兼容补丁，**刷机即丢**：还需沉淀成仓库内的一键重放脚本（第 8 节依赖它）。
- 会话投递起的是**非提升**进程：需要管理员权限的程序只能走计划任务（勾「使用最高权限运行」）。
- 无人登录时计划任务失败的具体 `LastTaskResult` 取值未实测（不能在用户在线时注销其会话验证），表中为 Task Scheduler 的通用语义。
- 起应用的命令经 cmd 批处理执行，**路径含空格必须整体加英文双引号**，否则报 `is not recognized`（App 结果段会追加这条提示）。
- 台账记录的 PID 是 cmd 包装进程（应用为其子进程），停止走 `taskkill /T` 整棵结束。
