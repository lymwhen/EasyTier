import type { SortedWolDevice } from '~/composables/c_pc_devices'
import type { AgentSessionSnapshot } from '~/composables/c_pc_sessions'
// Fork-only 模块（结构调整 A3a 自 pages/home.vue 原样外置；除标注外未改逻辑）。
import { httpRequest } from '~/composables/c_common_ipc'
import { locale, tt } from '~/composables/c_common_i18n'
import { askConfirm } from '~/composables/c_global_sheets'
import { showSnack } from '~/composables/c_global_snack'
import { getSocks5Proxy } from '~/composables/c_net_tab'
import { agentSessionSnapshot, cleanErr, getWolEffectiveState, kickWolTick, sessionBusy } from '~/composables/c_pc_devices'
import { otherUserNames, userSessions } from '~/composables/c_pc_sessions'
import { findRouterEntry } from '~/composables/c_router_tab'

export function canCreateSession(w: SortedWolDevice): boolean {
  return getWolEffectiveState(w) === 'online'
    && !!w.ip
    && !!findRouterEntry(w.router_ip)?.rtoken?.trim()
}

/**
 * 点击「会话」：先问 agent 当前会话归属，再决定行为
 * - 已存在 rdp_user 的会话 -> 直接告知，不重复登录
 * - 只有其他用户在线 -> 照常创建，但在二次确认里说明对方会话会被断开
 * - agent 不可达 -> 按“无会话”继续，由创建后的轮询确认兜底
 */
export async function doCreateSession(w: SortedWolDevice) {
  const deviceId = w.deviceId
  const user = w.rdp_user?.trim() || ''
  if (sessionBusy[deviceId] || !w.ip)
    return
  if (!user) {
    showSnack(tt('rdpCredsRequired'), 'error', 4500)
    return
  }
  if (!findRouterEntry(w.router_ip)?.rtoken?.trim()) {
    showSnack(tt('rtokenRequired'), 'error', 4500)
    return
  }
  sessionBusy[deviceId] = true
  let snapshot: AgentSessionSnapshot | undefined
  try {
    snapshot = await agentSessionSnapshot(w)
  }
  catch {
    snapshot = undefined
  }
  finally {
    sessionBusy[deviceId] = false
  }
  if (snapshot && userSessions(snapshot, user).length > 0) {
    showSnack(locale.value === 'cn'
      ? `${user} 的桌面会话已存在，无需重复创建`
      : `A desktop session for ${user} already exists`, 'info', 4500)
    return
  }
  const others = snapshot ? otherUserNames(snapshot, user) : []
  const subtitle = others.length
    ? (locale.value === 'cn'
        ? `当前登录的是 ${others.join('、')}；继续将以 ${user} 静默 RDP 登录。单会话系统会断开对方会话（其进程不结束）；已启用多会话（如 RDPWrap）时互不影响。`
        : `${others.join(', ')} is signed in now. Continuing signs in as ${user} via a silent RDP login. A single-session host disconnects that session (its processes keep running); multi-session hosts (e.g. RDPWrap) are unaffected.`)
    : (locale.value === 'cn'
        ? '将通过路由器代理发起一次静默 RDP 登录创建桌面会话；若您正在观看该桌面，视图会被短暂接管。'
        : 'A silent RDP login via the router agent creates the desktop session. An open remote view may be briefly taken over.')
  askConfirm({
    iconKind: 'session',
    title: locale.value === 'cn' ? `在 ${w.name} 上创建会话？` : `Create a session on ${w.name}?`,
    subtitle,
    okText: locale.value === 'cn' ? '创建会话' : 'Create',
    onOk: () => { void runCreateSession(w, user) },
  })
}

export async function runCreateSession(w: SortedWolDevice, user: string) {
  const deviceId = w.deviceId
  if (sessionBusy[deviceId] || !w.ip)
    return
  const rtoken = findRouterEntry(w.router_ip)?.rtoken?.trim() || ''
  if (!rtoken) {
    showSnack(tt('rtokenRequired'), 'error', 4500)
    return
  }
  if (!user) {
    showSnack(tt('rdpCredsRequired'), 'error', 4500)
    return
  }
  sessionBusy[deviceId] = true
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
      throw new Error(tt('commandAuthFailed'))
    if (res.status < 200 || res.status >= 300)
      throw new Error(`HTTP ${res.status}`)
    const data = res.body ? JSON.parse(res.body) : {}
    if (data.success !== true)
      throw new Error(data.message || tt('sessionCreateFailed'))
    showSnack(tt('sessionCreating'))
    for (let i = 0; i < 10; i++) {
      await new Promise(resolve => setTimeout(resolve, 2000))
      let ok = false
      try {
        // 只认 rdp_user 的会话：其他用户的会话不能算创建成功
        ok = userSessions(await agentSessionSnapshot(w), user).length > 0
      }
      catch { /* transient; keep polling */ }
      if (ok) {
        showSnack(tt('sessionCreated'))
        kickWolTick(0)
        return
      }
    }
    showSnack(tt('sessionCreateTimeout'), 'error', 4500)
  }
  catch (e: any) {
    showSnack(cleanErr(e), 'error', 4500)
  }
  finally {
    sessionBusy[deviceId] = false
  }
}
