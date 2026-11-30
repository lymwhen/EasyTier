# 远程启动带 UI 的桌面程序（计划任务方案）

> 场景：手机 App → wol-agent（PC 服务）→ 需要弹出图形界面的程序（VS Code、Orca 等）。
> 关键约束：wol-agent 由 nssm 以**服务**形式运行在 **Session 0**，它直接启动的 GUI 进程不会出现在用户桌面。

## 1. 原理

```
App（手机）
  └─ HTTP  api/v1/command/execute  ──► wol-agent（Session 0 服务）
                                          └─ schtasks /Run /TN WolAgent-<Name>
                                                └─ 任务引擎把进程投递到该用户的「交互会话」桌面
```

计划任务用 `LogonType=Interactive`：不存储密码、标准用户即可注册与触发；只要目标用户存在会话（RDP 断开后仍在）就能起窗。

## 2. 前置条件

| 位置 | 要求 |
| --- | --- |
| PC | `WolAgent` 服务在线（端口 32249），`devices.toml` 中该设备 `token` 与 agent 配置一致 |
| PC | 目标用户存在已登录会话（冷启动时需先「创建会话」，见第 5 节） |
| PC | 程序路径固定（用户级安装通常在 `%LOCALAPPDATA%\Programs\<app>\<App>.exe`） |
| 路由器 | 无需额外软件：本方案只用到 App 已有的 `api/v1/command/*` |

## 3. 注册 GUI 启动任务

用仓库脚本 `script/register-gui-launcher-task.ps1`（在目标用户下执行，**无需管理员**）：

```powershell
cd D:\projects\projectsAlpha\EasyTier

# VS Code
.\script\register-gui-launcher-task.ps1 -Name VSCode `
  -Exe "$env:LOCALAPPDATA\Programs\Microsoft VS Code\Code.exe"

# Orca
.\script\register-gui-launcher-task.ps1 -Name Orca `
  -Exe "$env:LOCALAPPDATA\Programs\orca\Orca.exe"

# 需要参数 / 工作目录
.\script\register-gui-launcher-task.ps1 -Name MyIde `
  -Exe "C:\path\App.exe" -Arguments "--folder D:\proj" -WorkingDirectory "D:\proj"
```

任务名固定为 `WolAgent-<Name>`，属性：`LogonType=Interactive`、`RunLevel=Limited`、`MultipleInstances=Parallel`、无执行时限。

> 该脚本已内置到 App 的「帮助 → 电脑 — 远程命令」，通过 Vite 的 `?raw` 直接引用本文件（单一真源），
> 用户在 App 里即可复制全文；同时那里还给出了等价的「任务计划程序」图形界面手动创建步骤。
> 改这个脚本会同步改变 App 帮助页展示的正文，无需另行维护副本。

查询与自检：

```powershell
schtasks /Query /TN WolAgent-Orca /FO LIST
(Get-ScheduledTaskInfo -TaskName WolAgent-Orca) | Select-Object LastRunTime, LastTaskResult
```

## 4. App 端命令配置

在电脑页右上角「编辑」打开 `devices.toml`，给该设备的 `commands` 追加（或用「管理命令」面板逐条添加）：

```toml
[[device]]
name = "PC-3070"
# token / rdp_user / rdp_password 略
commands = [
  { name = "启动 Orca", command = "schtasks /Run /TN WolAgent-Orca", mode = "INSTANT" },
  { name = "启动 VSCode", command = "schtasks /Run /TN WolAgent-VSCode", mode = "INSTANT" },
]
```

- **模式选 `INSTANT`**：`schtasks /Run` 是异步提交、秒级返回；GUI 进程归属于任务引擎而不是 agent，不会被 15s 强杀，也不需要 `LONG_RUNNING`。
- 输出形如：`SUCCESS: Attempted to run the scheduled task "WolAgent-Orca".`

**返回码语义（最容易误判的地方）**

| 现象 | 含义 |
| --- | --- |
| App 显示成功 | 只代表 `schtasks.exe` 把任务提交成功，**不代表 GUI 真的起来了** |
| `LastTaskResult = 0` | 动作执行完毕且程序返回 0（首次启动 VS Code 即此值） |
| `LastTaskResult = 3` | 程序自身的退出码。Orca 是单实例应用：已有实例时新进程转交请求后以 3 退出，窗口被唤起，**属正常** |
| `LastTaskResult` 为登录类错误 | 该用户当前没有交互会话 → 先执行「会话」再跑本命令 |

想让命令自己回报结果，可用自检版（agent 侧把命令写进临时 `.bat` 后用 `cmd.exe /c` 执行，因此 `&&`、管道、重定向都可用；注意 `%` 会被 cmd 当作变量展开）：

```
schtasks /Run /TN WolAgent-Orca && timeout /t 3 /nobreak >nul && (tasklist /FI "IMAGENAME eq Orca.exe" | find /i "Orca.exe" >nul && echo Orca RUNNING || echo Orca NOT RUNNING)
```

## 5. 冷启动 / 无人登录时的正确顺序

1. 开机：App → 路由器 `rapi/v1/wake`（魔术包）
2. 等该设备变为在线（agent 应答）
3. 命令面板底部「会话」：App → 路由器 `rapi/v1/session/create`（由路由器发起一次无头 RDP 登录，把用户会话拉起来）
4. 再执行「启动 Orca / 启动 VSCode」

跳过第 3 步时任务会因无交互会话而失败。

## 6. 新增一个 GUI 的 SOP

1. 定位 exe：`Get-ItemProperty HKCU:\SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall\* | Where-Object DisplayName -match '<app>' | Select-Object DisplayName, DisplayIcon`，或直接看 `%LOCALAPPDATA%\Programs`
2. `script/register-gui-launcher-task.ps1 -Name <短名> -Exe <完整路径>`
3. `schtasks /Run /TN WolAgent-<短名>`，再用 `Get-ScheduledTaskInfo` 看 `LastTaskResult`，并确认桌面出现窗口
4. 在 App 的 `devices.toml` 里加一条 `INSTANT` 命令

## 7. 本机已注册清单（DESKTOP-EXAMPLE / 用户 myuser）

| 任务 | 目标程序 | 验证情况 |
| --- | --- | --- |
| `WolAgent-VSCode` | `%LOCALAPPDATA%\Programs\Microsoft VS Code\Code.exe` | 已实测：`LastTaskResult=0`，窗口出现在用户会话 |
| `WolAgent-Orca` | `%LOCALAPPDATA%\Programs\orca\Orca.exe`（stablyai Orca 1.4.281） | 已实测触发：注册/触发机制用探针任务验证为 0；本次因 Orca 已有实例运行，`LastTaskResult=3`（单实例转交） |

## 8. 安全注意

- 计划任务不存密码，运行权限等同该用户的普通交互进程。任何能访问 agent 命令接口并持有 token 的一方，都能以你的身份启动这些程序。
- token 泄漏 ≈ 桌面操作权限：`devices.toml` 与其导出文件都按敏感信息管理。

## 9. 已知缺口

- 路由器侧 `rdpy3`（Python RDP 库）目前是手工打的 py3 兼容补丁，**刷机即丢**：还需把补丁沉淀成仓库内的一键重放脚本（第 5 节依赖它）。
- 无人登录时任务失败的具体 `LastTaskResult` 取值未实测（不能在用户在线时注销其会话验证），表中为 Task Scheduler 的通用语义。
