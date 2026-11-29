<#
.SYNOPSIS
  WolAgent 远程 GUI 启动 —— 计划任务注册脚本
.DESCRIPTION
  WolAgent 服务运行在 Session 0, 其直接启动的 GUI 进程无法显示在用户桌面。
  本脚本注册一个"仅当用户登录时以交互身份运行"的计划任务(LogonType=Interactive,
  无需存储密码, 标准用户即可注册)。服务/Agent 侧只需执行:
      schtasks /Run /TN WolAgent-<Name>
  任务引擎便会把进程投递到该用户的活动会话桌面。
  注: 目标用户必须处于已登录状态(会话存在即可, RDP 断开后重连仍能看到窗口)。
.EXAMPLE
  .\register-gui-launcher-task.ps1 -Name VSCode -Exe "$env:LOCALAPPDATA\Programs\Microsoft VS Code\Code.exe"
#>
param(
    [Parameter(Mandatory)][string]$Name,              # 任务短名, 最终任务名为 WolAgent-<Name>
    [Parameter(Mandatory)][string]$Exe,               # 程序完整路径
    [string]$Arguments = '',                          # 启动参数(可选)
    [string]$WorkingDirectory = '',                   # 工作目录(可选)
    [string]$RunAsUser = "$env:USERDOMAIN\$env:USERNAME"  # 交互运行用户, 默认当前用户
)

$ErrorActionPreference = 'Stop'

if (-not (Test-Path -LiteralPath $Exe)) { throw "程序不存在: $Exe" }
$exeFull = (Resolve-Path -LiteralPath $Exe).Path
$taskId  = "WolAgent-$Name"

$actionParams = @{ Execute = $exeFull }
if ($Arguments)        { $actionParams['Argument'] = $Arguments }
if ($WorkingDirectory) { $actionParams['WorkingDirectory'] = $WorkingDirectory }
$action = New-ScheduledTaskAction @actionParams

$principal = New-ScheduledTaskPrincipal -UserId $RunAsUser -LogonType Interactive -RunLevel Limited

$settings = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries `
    -ExecutionTimeLimit ([TimeSpan]::Zero) -MultipleInstances Parallel

Register-ScheduledTask -TaskName $taskId -Action $action -Principal $principal -Settings $settings `
    -Description "WolAgent 远程启动 GUI: $exeFull $Arguments" -Force | Out-Null

Write-Host "OK 已注册计划任务: $taskId (运行用户: $RunAsUser)"
Write-Host "   App 端命令请配置为: schtasks /Run /TN $taskId"
schtasks /Query /TN $taskId /FO LIST
