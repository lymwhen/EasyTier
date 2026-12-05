import { writeText } from '@tauri-apps/plugin-clipboard-manager'
// Fork-only 命令体系模块（结构调整 A3b 自 pages/home.vue 原样外置，未改逻辑）。
import { nextTick, reactive, ref, watch } from 'vue'
import { httpCancel, httpRequest } from '~/composables/c_common_ipc'
import { locale, tt } from '~/composables/c_common_i18n'
import { showSnack } from '~/composables/c_global_snack'
import { getSocks5Proxy } from '~/composables/c_net_tab'
import { type AppCommand, createUuid, executeAgentCommand, getAgentCommandStatus } from '~/composables/c_pc_commands_api'
import { agentSessionSnapshot, cleanErr, getWolEffectiveState, sortedWol, type SortedWolDevice } from '~/composables/c_pc_devices'
import { type AgentSessionSnapshot, otherUserNames, userSessions } from '~/composables/c_pc_sessions'
import { findRouterEntry } from '~/composables/c_router_tab'

export type ExecStepState = 'waiting' | 'running' | 'done' | 'skipped'

export const execFlow = reactive({
  visible: false,
  pane: 'confirm' as 'confirm' | 'progress' | 'result',
  subtitle: '',
  steps: [] as { name: string, state: ExecStepState, text: string }[],
  ok: false,
  resultText: '',
  runId: 0,
  confirmIcon: 'bolt' as 'bolt' | 'dns' | 'power' | 'session',
  confirmTitle: '',
  confirmSubtitle: '',
  confirmCode: '',
  confirmBlocked: false,
})
export const execSheetEl = ref<HTMLElement | null>(null)
export const execPaneConfirm = ref<HTMLElement | null>(null)
export const execPaneProgress = ref<HTMLElement | null>(null)
export const execPaneResult = ref<HTMLElement | null>(null)
export let execRunContext: { w: SortedWolDevice, command: AppCommand } | null = null
export function commandAgentRequest(deviceId: string) {
  const device = sortedWol.value.find(item => item.deviceId === deviceId)
  if (!device?.ip)
    throw new Error(tt('noIpConfigured'))
  if (getWolEffectiveState(device) !== 'online')
    throw new Error(locale.value === 'cn' ? '设备当前不在线' : 'Device is not online')
  const token = device.token?.trim() || ''
  if (!token)
    throw new Error(tt('commandTokenRequired'))
  return {
    ip: device.ip,
    port: device.agent_port || 32249,
    proxy: getSocks5Proxy(),
    token,
  }
}
// One active polling execution at a time. Cancelling stops the loop and
// aborts the in-flight HTTP request through the Rust request registry.
export interface CommandExecution {
  cancelled: boolean
  requestId: string | null
  timer: ReturnType<typeof setTimeout> | null
}
export let activeExecution: CommandExecution | null = null

export function stopActiveExecution() {
  if (!activeExecution)
    return
  activeExecution.cancelled = true
  if (activeExecution.timer) {
    clearTimeout(activeExecution.timer)
    activeExecution.timer = null
  }
  if (activeExecution.requestId) {
    void httpCancel(activeExecution.requestId)
    activeExecution.requestId = null
  }
}

export function finishExecution() {
  if (activeExecution)
    activeExecution.cancelled = true
  activeExecution = null
}

export const execSleep = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms))

export function execActivePaneEl() {
  return execFlow.pane === 'confirm' ? execPaneConfirm.value : execFlow.pane === 'progress' ? execPaneProgress.value : execPaneResult.value
}

export function execChrome(sheet: HTMLElement) {
  const cs = getComputedStyle(sheet)
  const handle = sheet.querySelector('.md-sheet-handle') as HTMLElement | null
  const mb = handle ? Number.parseFloat(getComputedStyle(handle).marginBottom) || 0 : 0
  return (Number.parseFloat(cs.paddingTop) || 0) + (Number.parseFloat(cs.paddingBottom) || 0) + (handle?.offsetHeight || 0) + mb
}

export function execLayout(animate: boolean) {
  const sheet = execSheetEl.value
  if (!sheet)
    return
  const panes = [execPaneConfirm.value, execPaneProgress.value, execPaneResult.value]
  const el = execActivePaneEl()
  const chrome = execChrome(sheet)
  const cap = window.innerHeight * 0.82
  let targetH = sheet.offsetHeight
  for (const p of panes) {
    if (p && p !== el) {
      p.style.maxHeight = ''
      p.style.overflowY = ''
    }
  }
  if (el) {
    let natural = chrome + el.offsetHeight
    if (natural > cap) {
      el.style.maxHeight = `${Math.max(cap - chrome, 80)}px`
      el.style.overflowY = 'auto'
      natural = cap
    }
    else {
      el.style.maxHeight = ''
      el.style.overflowY = ''
    }
    targetH = Math.max(natural, 96)
  }
  const oldH = sheet.offsetHeight
  if (!animate) {
    sheet.style.transition = 'none'
    sheet.style.height = `${targetH}px`
    void sheet.offsetHeight
    return
  }
  sheet.style.transition = 'none'
  sheet.style.height = `${oldH}px`
  void sheet.offsetHeight
  requestAnimationFrame(() => {
    sheet.style.transition = 'height 0.45s cubic-bezier(0.2, 0, 0, 1)'
    sheet.style.height = `${targetH}px`
  })
}

export function setExecPane(pane: 'confirm' | 'progress' | 'result') {
  execFlow.pane = pane
  nextTick(() => execLayout(true))
}
export function stepSet(index: number, state: ExecStepState, text: string) {
  const step = execFlow.steps[index]
  if (step) {
    step.state = state
    step.text = text
  }
}

export function openExecFlow(pane: 'confirm' | 'progress' | 'result') {
  execFlow.pane = pane
  execFlow.visible = true
  nextTick(() => execLayout(false))
}

// 确认段的会话上下文是抽屉打开后才异步补齐的，文案变长会让底部按钮被挤出
// 固定高度的面板，因此内容变化时必须重新测量并做高度形变动画。
watch(
  () => [execFlow.confirmTitle, execFlow.confirmSubtitle, execFlow.confirmCode],
  () => {
    if (execFlow.visible && execFlow.pane === 'confirm')
      nextTick(() => execLayout(true))
  },
)

export function closeExecFlow() {
  if (execFlow.pane === 'progress')
    return
  stopActiveExecution()
  finishExecution()
  execFlow.visible = false
  execFlow.confirmBlocked = false
  execRunContext = null
}

export function cancelCommandExecution() {
  stopActiveExecution()
  finishExecution()
  execFlow.ok = false
  execFlow.resultText = locale.value === 'cn'
    ? '已取消：轮询与后续动作已停止；电脑上已开始的任务不会被中断。'
    : 'Cancelled. Polling and follow-up steps stopped; tasks already running on the PC are left untouched.'
  setExecPane('result')
}

export async function copyExecResult() {
  await writeText(execFlow.resultText)
  showSnack(tt('copied'))
}

// 代理不认识「应用」模式、cmd 会把未加引号的空格路径截断，两种硬报错都翻译成可操作提示
export function agentModeHint(error: string) {
  if (/must be INSTANT/i.test(error)) {
    return locale.value === 'cn'
      ? `电脑代理版本过旧，不认识「应用」模式：请更新 wol-agent.exe 并重启 WolAgent 服务后重试。`
      : `The agent on this PC is too old to know the App mode: update wol-agent.exe, restart the WolAgent service and retry.`
  }
  if (/is not recognized/i.test(error)) {
    const hint = locale.value === 'cn'
      ? '\n提示：命令经 cmd 批处理执行，路径含空格时必须用英文双引号把可执行文件整体包起来，再写参数。'
      : '\nHint: the command runs through a cmd batch file, so quote the executable when its path contains spaces, then the arguments.'
    return error + hint
  }
  return error
}

export async function runAgentCommand(w: SortedWolDevice, command: AppCommand) {
  if (activeExecution)
    return
  const cn = locale.value === 'cn'
  execFlow.subtitle = cn ? `在 ${w.name} 上执行 ${command.name}` : `${command.name} on ${w.name}`
  const twoStep = command.session === true
  const appMode = command.mode === 'INTERACTIVE'
  const runLabel = appMode ? (cn ? '启动应用' : 'Launch app') : (cn ? '执行命令' : 'Run command')
  const stepRun: { name: string, state: ExecStepState, text: string } = {
    name: runLabel,
    state: 'running',
    text: appMode ? (cn ? '正在投递到桌面会话...' : 'Delivering to the desktop session...') : (cn ? '正在执行...' : 'Running...'),
  }
  const stepSession: { name: string, state: ExecStepState, text: string } = { name: cn ? '创建用户会话' : 'Create user session', state: 'running', text: cn ? '正在检测现有会话...' : 'Checking sessions...' }
  const stepWait: { name: string, state: ExecStepState, text: string } = { name: runLabel, state: 'waiting', text: cn ? '等待上一步完成...' : 'Waiting for previous step...' }
  execFlow.steps = twoStep ? [stepSession, stepWait] : [stepRun]
  if (execFlow.visible)
    setExecPane('progress')
  else
    openExecFlow('progress')

  const execution: CommandExecution = { cancelled: false, requestId: null, timer: null }
  activeExecution = execution
  execFlow.runId++

  const finishToResult = (ok: boolean, text: string) => {
    finishExecution()
    execFlow.ok = ok
    execFlow.resultText = text
    if (ok) {
      for (const s of execFlow.steps) {
        if (s.state === 'running' || s.state === 'waiting') {
          s.state = 'done'
          s.text = cn ? '执行成功' : 'Done'
        }
      }
    }
    const dwell = ok ? 900 : 200
    setTimeout(() => {
      if (execFlow.visible && execFlow.pane === 'progress')
        setExecPane('result')
    }, dwell)
  }

  let request: ReturnType<typeof commandAgentRequest>
  try {
    request = commandAgentRequest(w.deviceId)
  }
  catch (e: any) {
    finishToResult(false, cleanErr(e))
    return
  }

  const longRunning = command.mode === 'LONG_RUNNING'
  // 服务类与应用类都不等命令跑完：前者看后台是否活着，后者只看有没有投进桌面会话
  const detach = longRunning || appMode
  const startedText = cn
    ? (appMode ? '应用已投递到用户桌面会话' : '命令已成功在后台启动')
    : (appMode ? 'App delivered to the user desktop session' : 'Command started successfully in the background')
  const startedAt = Date.now()
  let taskId = ''
  let lastError = ''

  if (twoStep) {
    const outcome = await ensureSessionStep(w, execution)
    if (execution.cancelled)
      return
    if (outcome.error) {
      finishToResult(false, outcome.error)
      return
    }
    stepSet(0, outcome.skipped ? 'skipped' : 'done', outcome.skipped ? (cn ? '会话已存在，跳过' : 'Session exists, skipped') : (cn ? '会话已就绪' : 'Session ready'))
    stepSet(1, 'running', cn ? '正在执行...' : 'Running...')
    await execSleep(800)
    if (execution.cancelled)
      return
  }

  const schedule = () => {
    if (execution !== activeExecution || execution.cancelled)
      return
    execution.timer = setTimeout(() => {
      execution.timer = null
      void tick()
    }, 1000)
  }

  const tick = async () => {
    if (execution !== activeExecution || execution.cancelled)
      return
    const requestId = createUuid()
    execution.requestId = requestId
    try {
      const result = taskId
        ? await getAgentCommandStatus(request, taskId, requestId)
        : await executeAgentCommand(
          request,
          appMode ? { command: command.command, mode: command.mode, user: w.rdp_user?.trim() || '' } : command,
          requestId,
        )
      if (execution !== activeExecution || execution.cancelled)
        return
      execution.requestId = null
      if (!taskId && result.taskId)
        taskId = result.taskId
      if (result.status === 'SUCCESS') {
        if (detach)
          finishToResult(true, result.output ? `${startedText}\n${result.output}` : startedText)
        else
          finishToResult(true, result.output || (cn ? '（无输出）' : '(no output)'))
        return
      }
      if (result.status === 'FAILED') {
        finishToResult(false, result.error ? agentModeHint(result.error) : (cn ? '未知错误' : 'unknown error'))
        return
      }
      lastError = ''
    }
    catch (e: any) {
      if (execution !== activeExecution || execution.cancelled)
        return
      execution.requestId = null
      if (e?.status === 401) {
        finishToResult(false, tt('commandAuthFailed'))
        return
      }
      lastError = cleanErr(e)
    }
    const elapsed = Date.now() - startedAt
    if (detach) {
      // No FAILED within the 5s window counts as a successful background start.
      if (elapsed >= 5000) {
        if (!taskId && lastError)
          finishToResult(false, lastError)
        else
          finishToResult(true, startedText)
        return
      }
      schedule()
      return
    }
    if (elapsed >= 30000) {
      finishToResult(false, lastError || (cn ? '命令执行超时（30 秒），已停止轮询' : 'Command execution timed out (30s), polling stopped'))
      return
    }
    schedule()
  }

  void tick()
}

export async function ensureSessionStep(w: SortedWolDevice, execution: CommandExecution): Promise<{ error?: string, skipped?: boolean }> {
  const cn = locale.value === 'cn'
  const user = w.rdp_user?.trim() || ''
  if (!user)
    return { error: tt('rdpCredsRequired') }
  const rtoken = findRouterEntry(w.router_ip)?.rtoken?.trim() || ''
  if (!rtoken)
    return { error: tt('rtokenRequired') }
  let snapshot: AgentSessionSnapshot | undefined
  try {
    snapshot = await agentSessionSnapshot(w)
  }
  catch {
    snapshot = undefined
  }
  if (execution.cancelled)
    return { error: '' }
  if (snapshot && userSessions(snapshot, user).length > 0)
    return { skipped: true }
  stepSet(0, 'running', cn ? '正在创建会话...' : 'Creating session...')
  try {
    const res = await httpRequest({
      method: 'POST',
      url: `http://${w.router_ip}/cgi-bin/rapi/v1/session/create`,
      proxy: getSocks5Proxy(),
      timeoutSecs: 8,
      headers: { 'Authorization': `Bearer ${rtoken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ ip: w.ip, user, pass: w.rdp_password ?? '', wait: 0 }),
    })
    if (res.status === 401)
      return { error: tt('commandAuthFailed') }
    if (res.status < 200 || res.status >= 300)
      return { error: `HTTP ${res.status}` }
    const data = res.body ? JSON.parse(res.body) : {}
    if (data.success !== true)
      return { error: data.message || tt('sessionCreateFailed') }
  }
  catch (e: any) {
    return { error: cleanErr(e) }
  }
  if (execution.cancelled)
    return { error: '' }
  stepSet(0, 'running', cn ? '等待会话就绪...' : 'Waiting for session...')
  for (let i = 0; i < 10; i++) {
    await execSleep(2000)
    if (execution.cancelled)
      return { error: '' }
    try {
      if (userSessions(await agentSessionSnapshot(w), user).length > 0)
        return {}
    }
    catch { /* transient; keep polling */ }
  }
  return { error: tt('sessionCreateTimeout') }
}

export function confirmRunCommand(w: SortedWolDevice, command: AppCommand) {
  if (activeExecution || execFlow.visible)
    return
  execRunContext = { w, command }
  const cn = locale.value === 'cn'
  const long = command.mode === 'LONG_RUNNING'
  const appMode = command.mode === 'INTERACTIVE'
  const user = w.rdp_user?.trim() || ''
  execFlow.confirmIcon = appMode ? 'session' : (long ? 'dns' : 'bolt')
  execFlow.confirmTitle = appMode
    ? (cn ? `在 ${w.name} 上启动「${command.name}」？` : `Launch “${command.name}” on ${w.name}?`)
    : (cn ? `在 ${w.name} 上执行「${command.name}」？` : `Run “${command.name}” on ${w.name}?`)
  // 应用类与勾选「需要用户会话」的命令都以 rdp_user 为目标会话：必填，未配置时确认段禁用「执行」
  const needUser = appMode || command.session === true
  execFlow.confirmBlocked = needUser && !user
  execFlow.confirmSubtitle = execFlow.confirmBlocked
    ? (appMode
        ? (cn
            ? '应用类命令必须配置 rdp_user：应用会开在该用户的桌面会话里。请在「电脑配置」中为该设备填写 rdp_user 后再执行。'
            : 'App commands require rdp_user: the app opens inside that user desktop session. Fill in rdp_user for this device under PC settings before running.')
        : (cn
            ? '该命令勾选了「需要用户会话」，必须配置 rdp_user：会先创建该用户的桌面会话再执行命令。请在「电脑配置」中为该设备填写 rdp_user 后再执行。'
            : 'This command needs a user session, so rdp_user is required: a desktop session for that user is created first, then the command runs. Fill in rdp_user for this device under PC settings before running.'))
    : appMode
      ? (cn
          ? `应用会开在 ${user} 的桌面会话里，窗口与输出不回显在这里`
          : `The app opens inside ${user}'s desktop session; no window or output comes back here`)
      : long
        ? (cn ? '命令将在电脑上后台长期运行，可在“后台任务”中查看或停止' : 'The command keeps running in the background; view or stop it under Background tasks')
        : (cn ? '命令将在电脑上立即执行，完成后显示输出' : 'The command runs immediately; the output is shown when it finishes')
  execFlow.confirmCode = command.command
  openExecFlow('confirm')
  if (needUser && !execFlow.confirmBlocked)
    void enrichExecConfirm(w, command.session === true)
}

// Enrich the confirm pane with live session context (never blocks the drawer).
export async function enrichExecConfirm(w: SortedWolDevice, willCreateSession = false) {
  const cn = locale.value === 'cn'
  const user = w.rdp_user?.trim() || ''
  let snapshot: AgentSessionSnapshot | undefined
  try {
    snapshot = await agentSessionSnapshot(w)
  }
  catch {
    snapshot = undefined
  }
  if (!execRunContext || execRunContext.w.deviceId !== w.deviceId || execFlow.pane !== 'confirm')
    return
  // 未配置 rdp_user 的情况已在确认段拦下（禁用「执行」），走到这里必有用户名
  if (snapshot && userSessions(snapshot, user).length > 0) {
    if (willCreateSession)
      execFlow.confirmSubtitle = cn ? `${user} 的桌面会话已存在，将跳过创建直接执行。` : `Session for ${user} exists, so the create step is skipped.`
    else
      execFlow.confirmSubtitle = cn ? `${user} 的桌面会话已存在，应用会直接开在该会话里。` : `Session for ${user} exists; the app opens in it.`
    return
  }
  const others = snapshot ? otherUserNames(snapshot, user) : []
  if (others.length) {
    execFlow.confirmSubtitle += cn
      ? `注意：当前登录的是 ${others.join('、')}${willCreateSession
        ? '，创建会话会断开对方会话（其进程不结束，单会话系统才适用）。'
        : '，应用会直接开在对方的会话里。'}`
      : ` Note: ${others.join(', ')} is signed in${willCreateSession
        ? '; creating the session disconnects them (their processes keep running, single-session hosts only)'
        : '; the app will open in their session'}.`
    return
  }
  if (willCreateSession) {
    execFlow.confirmSubtitle += cn
      ? `将先通过路由器代理静默 RDP 登录创建 ${user} 的桌面会话，再执行命令。`
      : ` A desktop session for ${user} is created first via the router agent (silent RDP login), then the command runs.`
    return
  }
  execFlow.confirmSubtitle += cn
    ? '该用户当前没有桌面会话：请先勾选「创建会话」或用「会话」按钮建立，否则应用不会出现。'
    : ' That user has no desktop session: tick Create session (or use the Session button) first, otherwise nothing appears.'
}

export function acceptExecConfirm() {
  const ctx = execRunContext
  if (!ctx || execFlow.confirmBlocked)
    return
  void runAgentCommand(ctx.w, ctx.command)
}
