import type { AppCommand } from '~/composables/c_pc_commands_api'
import type { AgentSessionSnapshot } from '~/composables/c_pc_sessions'
import type { WolDeviceStatus, WolEffectiveState, WolIntent, WolIntentKind, WolRouterStatus, WolStatusResponse } from '~/composables/c_pc_status'
import { readText } from '@tauri-apps/plugin-clipboard-manager'
// Fork-only 模块（结构调整 A3a 自 pages/home.vue 原样外置；除标注外未改逻辑）。
import { computed, nextTick, reactive, ref } from 'vue'
import { httpRequest } from '~/composables/c_common_ipc'
import { locale, tt } from '~/composables/c_common_i18n'
import { askConfirm } from '~/composables/c_global_sheets'
import { showSnack } from '~/composables/c_global_snack'
import { activeTab } from '~/composables/c_global_tabs'
import { editingNetToml, getSocks5Proxy, ipToNum, netRunning } from '~/composables/c_net_tab'
import { agentJson } from '~/composables/c_pc_commands_api'
import { applyWolAuthError, applyWolFailure, applyWolRouterFailure, applyWolRouterSuccess, applyWolSuccess, createWolDeviceStatus, createWolIntent, createWolRouterStatus, effectiveWolState, forceWolOffline, markWolChecking, WOL_SHUTDOWN_OFFLINE_HITS, wolIntentExpired, wolIntentPhase } from '~/composables/c_pc_status'
import { findRouterEntry, luciToml } from '~/composables/c_router_tab'

export interface WolDevice { name: string, mac: string, ip: string, interface: string, router_ip: string, agent_port: number, token?: string, rdp_user?: string, rdp_password?: string, commands?: AppCommand[] }
export interface SortedWolDevice extends WolDevice {
  deviceId: string
  status: WolDeviceStatus
  error: string
}

export const wolDevices = ref<WolDevice[]>([])
export const wolToml = ref(localStorage.getItem('wolDevicesToml') || '')
export const showWolEditor = ref(false)
export const wolStatus = reactive<Record<string, WolDeviceStatus>>({})
export const wolErrors = reactive<Record<string, string>>({})
export const wolRouters = reactive<Record<string, WolRouterStatus>>({})
export const wolDebug = ref('')
/* 唤醒 / 关机不再是“每条命令各自一条轮询链”，而是登记为意图，由唯一的轮询循环统一驱动 */
export const wolIntents = reactive<Record<string, WolIntent>>({})
export const deviceProbeTokens: Record<string, number> = {}
export let nextDeviceProbeToken = 0
export const checkingWol = ref(false)
export type DevicePanel = '' | 'stats' | 'commands'
export const devicePanel = reactive<Record<string, DevicePanel>>({})
export const sessionBusy = reactive<Record<string, boolean>>({})
export const statsHistory = reactive<Record<string, StatsSnapshot[]>>({})
export const statsRaw = reactive<Record<string, StatsRaw | null>>({})
export const statsError = reactive<Record<string, string>>({})
export const statsLoading = reactive<Record<string, boolean>>({})
export let statsTimer: ReturnType<typeof setInterval> | null = null
/* 单轮询器：一条链、串行、跑完再排下一次，间隔由是否存在活跃意图决定 */
export let wolTickTimer: ReturnType<typeof setTimeout> | null = null
export let wolLoopRunning = false
export let wolLoopRerun = false
export const WOL_STATUS_POLL_MS = 30_000
export const WOL_ACTIVE_POLL_MS = 5_000
export const WOL_STATUS_TIMEOUT_SECS = 3
export const WOL_ROUTER_TIMEOUT_SECS = 4
export const STATS_POLL_MS = 5_000
export const STATS_FETCH_TIMEOUT_SECS = 8

export function wolDeviceKey(w: Pick<WolDevice, 'mac' | 'ip' | 'agent_port'>) {
  return w.mac?.trim() || `${w.ip}:${w.agent_port || 32249}`
}

export function ensureWolStatus(deviceId: string): WolDeviceStatus {
  if (!wolStatus[deviceId]) {
    wolStatus[deviceId] = createWolDeviceStatus()
    wolErrors[deviceId] = ''
  }
  return wolStatus[deviceId]
}

export function ensureWolRouter(routerIp: string): WolRouterStatus {
  if (!wolRouters[routerIp])
    wolRouters[routerIp] = createWolRouterStatus()
  return wolRouters[routerIp]
}

export function invalidateWolRouterChecks() {
  for (const routerIp of Object.keys(wolRouters)) {
    wolRouters[routerIp] = {
      ...wolRouters[routerIp],
      state: 'checking',
      consecutiveFailures: 0,
    }
  }
  manageStatsPoll()
}

export function beginDeviceProbe(deviceId: string) {
  const token = ++nextDeviceProbeToken
  deviceProbeTokens[deviceId] = token
  wolStatus[deviceId] = markWolChecking(ensureWolStatus(deviceId))
  return token
}

export function isLatestDeviceProbe(deviceId: string, token: number) {
  return deviceProbeTokens[deviceId] === token
}

// --- Stats types ---
export interface StatsRaw {
  cpu_pct: number
  mem_pct: number
  gpu_pct: number | null
  gpu_mem_pct: number | null
  disks: { name: string, read: number, write: number }[]
  nets: { name: string, recv: number, sent: number }[]
  _ts: number
}

export interface StatsSnapshot {
  ts: number
  cpu: number
  mem: number
  gpu: number | null
  gpuMem: number | null
  disks: { name: string, readBps: number, writeBps: number }[]
  nets: { name: string, recvBps: number, sentBps: number }[]
}

export const STATS_MAX_POINTS = 60

export function numericStatValue(value: unknown): number {
  if (typeof value === 'number')
    return Number.isFinite(value) ? value : 0
  if (typeof value === 'string' && value.trim() !== '') {
    const parsed = Number(value)
    return Number.isFinite(parsed) ? parsed : 0
  }
  return 0
}

export function ensureStatsKeys(deviceId: string) {
  if (!statsHistory[deviceId])
    statsHistory[deviceId] = []
  if (!(deviceId in statsRaw))
    statsRaw[deviceId] = null
  if (!(deviceId in statsLoading))
    statsLoading[deviceId] = false
  if (!(deviceId in statsError))
    statsError[deviceId] = ''
}

export function toggleDevicePanel(w: WolDevice, mode: 'stats' | 'commands') {
  const deviceId = wolDeviceKey(w)
  animatePcBody(deviceId, () => {
    if (devicePanel[deviceId] === mode) {
      devicePanel[deviceId] = ''
    }
    else {
      devicePanel[deviceId] = mode
      if (mode === 'stats') {
        const status = ensureWolStatus(deviceId)
        const router = wolRouters[w.router_ip]
        if (w.ip && status.online && router?.state === 'reachable') {
          ensureStatsKeys(deviceId)
          if (statsHistory[deviceId].length === 0)
            fetchStats(deviceId, w.ip, w.agent_port || 32249, w.token?.trim() || '')
        }
      }
    }
    manageStatsPoll()
  })
}

export function openCommandsPanel(w: WolDevice) {
  const deviceId = wolDeviceKey(w)
  if (devicePanel[deviceId] === 'commands')
    return
  animatePcBody(deviceId, () => {
    devicePanel[deviceId] = 'commands'
    manageStatsPoll()
  })
}

export function collapseDevicePanel(w: WolDevice) {
  const deviceId = wolDeviceKey(w)
  if (!devicePanel[deviceId])
    return
  animatePcBody(deviceId, () => {
    devicePanel[deviceId] = ''
    manageStatsPoll()
  })
}

/* ---- 卡片展开 / 收起 / 面板互切：统一走显式高度过渡 ---- */
/* .pc-body 常驻 DOM，Vue 的 <Transition> 钩子不会触发；这里改为“先钉住当前高度 -> 改状态 ->
   下一帧读目标高度 -> 过渡”，因此展开与收起都一定有动画，连点也从当前视觉高度接续 */
export const PC_BODY_MS = 360
export const PC_BODY_EASE = 'cubic-bezier(0.2, 0, 0, 1)'
export const pcBodyEls = new Map<string, HTMLElement>()
export const pcBodyTimers = new Map<string, ReturnType<typeof setTimeout>>()
export function setPcBodyRef(id: string, el: unknown) {
  if (el instanceof HTMLElement)
    pcBodyEls.set(id, el)
  else
    pcBodyEls.delete(id)
}
export function pcMotionReduced() {
  return window.matchMedia?.('(prefers-reduced-motion: reduce)').matches === true
}
export function pcBodyNatural(el: HTMLElement) {
  const inner = el.firstElementChild as HTMLElement | null
  return Math.round(Math.max(inner?.offsetHeight ?? 0, el.scrollHeight))
}
export function pcBodySettle(id: string) {
  const timer = pcBodyTimers.get(id)
  if (timer) {
    clearTimeout(timer)
    pcBodyTimers.delete(id)
  }
  const el = pcBodyEls.get(id)
  if (!el)
    return
  // 交还样式表（展开 auto / 收起 0），避免固定像素挡住后续内容变化
  el.style.transition = ''
  el.style.height = ''
}

export async function animatePcBody(id: string, mutate: () => void) {
  const el = pcBodyEls.get(id)
  if (!el || pcMotionReduced()) {
    mutate()
    return
  }
  const from = el.offsetHeight
  mutate()
  await nextTick()
  const to = pcBodyNatural(el)
  el.style.transition = 'none'
  el.style.height = `${from}px`
  void el.offsetHeight
  el.style.transition = `height ${PC_BODY_MS}ms ${PC_BODY_EASE}`
  el.style.height = `${to}px`
  pcBodyTimers.set(id, setTimeout(() => pcBodySettle(id), PC_BODY_MS + 120))
}
export function onPcBodyTransitionEnd(e: TransitionEvent) {
  if (e.propertyName !== 'height')
    return
  const node = e.currentTarget as HTMLElement
  pcBodySettle(node.dataset.pcBody || '')
}

export async function fetchStats(deviceId: string, ip: string, port: number, token: string) {
  ensureStatsKeys(deviceId)
  if (statsLoading[deviceId])
    return
  const proxy = getSocks5Proxy()
  statsLoading[deviceId] = true
  try {
    const text = await authedGet(`http://${ip}:${port}/api/v1/stats`, token, STATS_FETCH_TIMEOUT_SECS, proxy)
    const data = JSON.parse(text)
    statsInfo[deviceId] = data
    const prev = statsRaw[deviceId]
    const now = Date.now()

    const cpuPct = data.cpu?.usage_percent ?? 0
    const memPct = data.memory?.usage_percent ?? 0
    const gpuPct = data.gpu?.usage_percent ?? null
    const gpuMemPct = data.gpu?.vram_total_gb ? (gpuPct ?? 0) : null

    const curDisks: { name: string, read: number, write: number }[] = []
    if (data.disks) {
      for (const d of data.disks) {
        curDisks.push({
          name: d.name || '',
          read: numericStatValue(d.read_bytes),
          write: numericStatValue(d.write_bytes),
        })
      }
    }

    const curNets: { name: string, recv: number, sent: number }[] = []
    if (data.network) {
      for (const n of data.network) {
        curNets.push({
          name: n.name || '',
          recv: numericStatValue(n.recv_bytes),
          sent: numericStatValue(n.sent_bytes),
        })
      }
    }

    const diskSnaps: StatsSnapshot['disks'] = []
    for (const cd of curDisks) {
      let readBps = 0
      let writeBps = 0
      if (prev) {
        const pd = prev.disks.find(d => d.name === cd.name)
        if (pd) {
          const elapsed = Math.max(0.1, (now - prev._ts) / 1000)
          readBps = Math.max(0, (cd.read - pd.read) / elapsed)
          writeBps = Math.max(0, (cd.write - pd.write) / elapsed)
        }
      }
      diskSnaps.push({ name: cd.name, readBps, writeBps })
    }

    const netSnaps: StatsSnapshot['nets'] = []
    for (const cn of curNets) {
      let recvBps = 0
      let sentBps = 0
      if (prev) {
        const pn = prev.nets.find(n => n.name === cn.name)
        if (pn) {
          const elapsed = Math.max(0.1, (now - prev._ts) / 1000)
          recvBps = Math.max(0, (cn.recv - pn.recv) / elapsed)
          sentBps = Math.max(0, (cn.sent - pn.sent) / elapsed)
        }
      }
      netSnaps.push({ name: cn.name, recvBps, sentBps })
    }

    statsRaw[deviceId] = {
      cpu_pct: cpuPct,
      mem_pct: memPct,
      gpu_pct: gpuPct,
      gpu_mem_pct: gpuMemPct,
      disks: curDisks,
      nets: curNets,
      _ts: now,
    }

    const snap: StatsSnapshot = {
      ts: now,
      cpu: cpuPct,
      mem: memPct,
      gpu: gpuPct,
      gpuMem: gpuMemPct,
      disks: diskSnaps,
      nets: netSnaps,
    }
    statsHistory[deviceId].push(snap)
    while (statsHistory[deviceId].length > STATS_MAX_POINTS) statsHistory[deviceId].shift()
    statsError[deviceId] = ''
  }
  catch (e: any) {
    statsError[deviceId] = cleanErr(e)
  }
  statsLoading[deviceId] = false
}

export const statsInfo = reactive<Record<string, any>>({})

export function expandedOnlineDevices(): SortedWolDevice[] {
  if (activeTab.value !== 'wol')
    return []
  return sortedWol.value.filter(w =>
    devicePanel[w.deviceId] === 'stats'
    && getWolEffectiveState(w) === 'online'
    && !!w.ip,
  )
}

export function manageStatsPoll() {
  if (statsTimer) {
    clearInterval(statsTimer)
    statsTimer = null
  }
  const devices = expandedOnlineDevices()
  if (!devices.length)
    return

  for (const device of devices) {
    ensureStatsKeys(device.deviceId)
    if (statsHistory[device.deviceId].length === 0) {
      void fetchStats(device.deviceId, device.ip!, device.agent_port || 32249, device.token?.trim() || '')
    }
  }

  statsTimer = setInterval(() => {
    const currentDevices = expandedOnlineDevices()
    if (!currentDevices.length) {
      if (statsTimer)
        clearInterval(statsTimer)
      statsTimer = null
      return
    }
    for (const device of currentDevices) {
      void fetchStats(device.deviceId, device.ip!, device.agent_port || 32249, device.token?.trim() || '')
    }
  }, STATS_POLL_MS)
}

export function resetDeviceStats(deviceId: string) {
  ensureStatsKeys(deviceId)
  statsHistory[deviceId].splice(0)
  statsRaw[deviceId] = null
  statsError[deviceId] = ''
}

export function formatSpeedBps(v: number): string {
  const bps = v * 8
  if (bps < 1000)
    return `${bps.toFixed(0)} bps`
  if (bps < 1000000)
    return `${(bps / 1000).toFixed(0)} Kbps`
  if (bps < 1000000000)
    return `${(bps / 1000000).toFixed(1)} Mbps`
  return `${(bps / 1000000000).toFixed(1)} Gbps`
}

// Template helpers — read from cached statsInfo
export function cpuModel(deviceId: string): string {
  return statsInfo[deviceId]?.cpu?.model || 'CPU'
}
export function cpuCores(deviceId: string): number {
  return statsInfo[deviceId]?.cpu?.cores || 0
}
export function memUsed(deviceId: string): string {
  return statsInfo[deviceId]?.memory?.used_gb?.toFixed(1) || '--'
}
export function memTotal(deviceId: string): string {
  const v = statsInfo[deviceId]?.memory?.total_gb
  return v ? Math.round(v).toString() : '--'
}
export function hasGPU(deviceId: string): boolean {
  return !!statsInfo[deviceId]?.gpu
}
export function gpuModel(deviceId: string): string {
  return statsInfo[deviceId]?.gpu?.model || tt('gpuUsage')
}
export function diskList(deviceId: string): any[] {
  const info = statsInfo[deviceId]
  if (!info?.disks)
    return []
  return info.disks.map((d: any) => {
    const parts = ((d.partitions || []) as any[]).map((p: any) => ({
      name: p.name,
      total: gbStr(p.total_gb),
      used: gbStr(p.used_gb),
      pct: p.total_gb > 0 ? Math.round(p.used_gb / p.total_gb * 100) : 0,
    })).sort((a: any, b: any) => a.name.localeCompare(b.name))
    // Sort key: min partition name (ASCII) → stable ordering
    const sortKey = parts.length ? parts.reduce((min: string, p: any) => p.name < min ? p.name : min, parts[0].name) : d.name
    return { name: d.name, model: d.model || '', total: gbStr(d.total_gb), used: gbStr(d.used_gb), parts, sortKey }
  }).sort((a: any, b: any) => a.sortKey.localeCompare(b.sortKey))
}
export function netList(deviceId: string): any[] {
  const info = statsInfo[deviceId]
  if (!info?.network)
    return []
  return info.network.map((n: any) => ({
    name: n.name,
    desc: n.desc || n.name,
  }))
}
export function gbStr(v: number | undefined): string {
  if (v == null)
    return '--'
  return v.toFixed(v >= 1000 ? 0 : 1)
}

// Per-disk / per-NIC chart data helpers
// Dynamic Y-axis max — pure data maximum, recalculates as points fall out of window
export function memGBHistory(deviceId: string): number[] {
  const totalGB = statsInfo[deviceId]?.memory?.total_gb || 1
  return statsHistory[deviceId]?.map(s => s.mem / 100 * totalGB) || []
}
export function diskChartMax(deviceId: string, diskName: string): number {
  let m = 0
  for (const s of (statsHistory[deviceId] || [])) {
    const d = s.disks?.find(d => d.name === diskName)
    if (d) {
      if (d.readBps > m)
        m = d.readBps
      if (d.writeBps > m)
        m = d.writeBps
    }
  }
  return Math.max(m, 1)
}
export function netChartMax(deviceId: string, netName: string): number {
  let m = 0
  for (const s of (statsHistory[deviceId] || [])) {
    const n = s.nets?.find(n => n.name === netName)
    if (n) {
      if (n.recvBps > m)
        m = n.recvBps
      if (n.sentBps > m)
        m = n.sentBps
    }
  }
  return Math.max(m, 1)
}

// Get current speed values for legend display
export function curDiskSpeed(deviceId: string, diskName: string): { r: number, w: number } {
  const h = statsHistory[deviceId]
  if (!h?.length)
    return { r: 0, w: 0 }
  const last = h[h.length - 1]
  const d = last.disks?.find(d => d.name === diskName)
  return { r: d?.readBps || 0, w: d?.writeBps || 0 }
}
export function curNetSpeed(deviceId: string, netName: string): { r: number, s: number } {
  const h = statsHistory[deviceId]
  if (!h?.length)
    return { r: 0, s: 0 }
  const last = h[h.length - 1]
  const n = last.nets?.find(n => n.name === netName)
  return { r: n?.recvBps || 0, s: n?.sentBps || 0 }
}
export function curCpuPct(deviceId: string): number {
  const h = statsHistory[deviceId]
  if (!h?.length)
    return 0
  return h[h.length - 1].cpu
}

export function curMemPct(deviceId: string): number {
  const h = statsHistory[deviceId]
  if (!h?.length)
    return 0
  return h[h.length - 1].mem
}
export function dkTotalPct(deviceId: string, dk: { name: string, used: string, total: string }): number {
  const info = statsInfo[deviceId]
  if (!info?.disks)
    return 0
  const raw = info.disks.find((d: any) => d.name === dk.name)
  if (!raw || !raw.total_gb)
    return 0
  return Math.round(raw.used_gb / raw.total_gb * 100)
}
export function diskFillColor(pct: number): string {
  if (pct >= 90)
    return '#ef5350'
  if (pct >= 80)
    return '#ff9800'
  return '#42a5f5'
}
export function curGpuPct(deviceId: string): number {
  const h = statsHistory[deviceId]
  if (!h?.length)
    return 0
  return h[h.length - 1].gpu ?? 0
}

export function memLabel(deviceId: string): string {
  const m = statsInfo[deviceId]?.memory
  if (!m)
    return tt('memoryUsage')
  let label = ''
  if (m.ddr_type)
    label += `${m.ddr_type} `
  label += `${Math.round(m.total_gb || 0)}GB`
  if (m.speed_mhz)
    label += ` ${m.speed_mhz}MHz`
  return label
}

export function historyStartLabel(deviceId: string): string {
  const length = statsHistory[deviceId]?.length || 0
  if (length === 0)
    return locale.value === 'cn' ? '暂无数据' : 'No data'
  if (length === 1)
    return locale.value === 'cn' ? '现在' : 'Now'
  const seconds = (length - 1) * (STATS_POLL_MS / 1000)
  if (seconds < 60)
    return locale.value === 'cn' ? `${seconds} 秒前` : `${seconds}s ago`
  const minutes = Math.round(seconds / 60)
  return locale.value === 'cn' ? `${minutes} 分钟前` : `${minutes}m ago`
}

export function formatChartPercent(value: number) {
  return `${Math.round(value)}%`
}

export function formatChartMemory(value: number) {
  return `${value.toFixed(1)} GB`
}

export function cpuChartSeries(deviceId: string) {
  return [{
    values: (statsHistory[deviceId] || []).map(item => item.cpu),
    color: 'var(--pc-series-1)',
  }]
}

export function gpuChartSeries(deviceId: string) {
  return [{
    values: (statsHistory[deviceId] || []).map(item => item.gpu),
    color: 'var(--pc-series-1)',
  }]
}

export function memGBChartSeries(deviceId: string) {
  return [{
    values: memGBHistory(deviceId),
    color: 'var(--pc-series-1)',
  }]
}

export function diskChartSeries(deviceId: string, diskName: string) {
  const history = statsHistory[deviceId] || []
  return [
    {
      values: history.map(item => item.disks?.find(disk => disk.name === diskName)?.readBps ?? null),
      color: 'var(--pc-series-1)',
      label: locale.value === 'cn' ? '读取' : 'Read',
    },
    {
      values: history.map(item => item.disks?.find(disk => disk.name === diskName)?.writeBps ?? null),
      color: 'var(--pc-series-2)',
      label: locale.value === 'cn' ? '写入' : 'Write',
    },
  ]
}

export function netChartSeries(deviceId: string, netName: string) {
  const history = statsHistory[deviceId] || []
  return [
    {
      values: history.map(item => item.nets?.find(net => net.name === netName)?.recvBps ?? null),
      color: 'var(--pc-series-1)',
      label: locale.value === 'cn' ? '下行' : 'Down',
    },
    {
      values: history.map(item => item.nets?.find(net => net.name === netName)?.sentBps ?? null),
      color: 'var(--pc-series-2)',
      label: locale.value === 'cn' ? '上行' : 'Up',
    },
  ]
}
export async function agentSessionSnapshot(w: SortedWolDevice): Promise<AgentSessionSnapshot> {
  return await agentJson<AgentSessionSnapshot>(
    { ip: w.ip!, port: w.agent_port || 32249, proxy: getSocks5Proxy(), token: w.token?.trim() || '' },
    'GET',
    '/api/v1/session/state',
  )
}
export async function checkRouterStatus(routerIp: string): Promise<boolean> {
  const proxy = netRunning.value ? getSocks5Proxy() : undefined
  if (netRunning.value && !proxy) {
    wolDebug.value = `${routerIp}: EasyTier SOCKS5 proxy is not configured`
    return false
  }

  const via = proxy ? `ET ${proxy}` : 'LAN'
  const rtoken = findRouterEntry(routerIp)?.rtoken?.trim() || ''
  if (!rtoken) {
    wolDebug.value = `${via} ${routerIp}: rtoken missing in router settings`
    return false
  }
  try {
    const res = await httpRequest({
      method: 'GET',
      url: `http://${routerIp}/cgi-bin/rapi/v1/status`,
      proxy,
      timeoutSecs: WOL_ROUTER_TIMEOUT_SECS,
      headers: { Authorization: `Bearer ${rtoken}` },
    })
    if (res.status === 401) {
      wolDebug.value = `${via} ${routerIp}: ${tt('commandAuthFailed')}`
      return false
    }
    if (res.status < 200 || res.status >= 300)
      throw new Error(`HTTP ${res.status}`)
    const payload = JSON.parse(res.body)
    if (!payload || typeof payload !== 'object' || (!('online' in payload) && !('error' in payload)))
      throw new Error('rapi returned an unexpected response')
    wolDebug.value = `${via} ${routerIp}: OK`
    return true
  }
  catch (e: any) {
    wolDebug.value = `${via} ${routerIp}: ${cleanErr(e)}`
    return false
  }
}

/* 单次状态探测的四种结局——“连不上”和“鉴权失败”必须区分，否则 401 会被当成关机完成 */
export type WolProbeOutcome = 'online' | 'offline' | 'auth' | 'unreachable' | 'stale'
export async function probeWolDevice(w: WolDevice, proxy?: string): Promise<WolProbeOutcome> {
  const deviceId = wolDeviceKey(w)
  if (!w.ip)
    return 'unreachable'

  const token = beginDeviceProbe(deviceId)
  try {
    // /api/v1/status 免鉴权：不带令牌，未配置令牌的电脑同样能判在线
    const text = await authedGet(
      `http://${w.ip}:${w.agent_port || 32249}/api/v1/status`,
      '',
      WOL_STATUS_TIMEOUT_SECS,
      proxy,
    )
    const data = JSON.parse(text)
    if (!data || typeof data !== 'object' || !('online' in data))
      throw new Error('Agent returned an invalid status response')
    if (!isLatestDeviceProbe(deviceId, token))
      return 'stale'

    const previous = ensureWolStatus(deviceId)
    const next = applyWolSuccess(previous, data as WolStatusResponse, Date.now())
    wolStatus[deviceId] = next
    wolErrors[deviceId] = ''
    if (previous.online && !next.online)
      resetDeviceStats(deviceId)
    return next.online ? 'online' : 'offline'
  }
  catch (e: any) {
    if (!isLatestDeviceProbe(deviceId, token))
      return 'stale'
    const previous = ensureWolStatus(deviceId)
    if (isAuthError(e)) {
      // agent 应答了 = 机器活着，只是 token 不一致：不能记为离线
      wolStatus[deviceId] = applyWolAuthError(previous, Date.now())
      wolErrors[deviceId] = cleanErr(e)
      return 'auth'
    }
    const next = applyWolFailure(previous, Date.now())
    wolStatus[deviceId] = next
    wolErrors[deviceId] = cleanErr(e)
    if (previous.online && !next.online)
      resetDeviceStats(deviceId)
    return 'unreachable'
  }
}

export function setWolIntent(deviceId: string, kind: WolIntentKind) {
  wolIntents[deviceId] = createWolIntent(kind, Date.now())
  wolErrors[deviceId] = ''
  // 有意图时把轮询收紧到 5s，让唤醒 / 关机的确认及时
  scheduleWolTick(kind === 'wake' ? 2_000 : 1_200)
}

export function clearWolIntent(deviceId: string) {
  delete wolIntents[deviceId]
}

export function wolHasActiveIntent() {
  return Object.keys(wolIntents).length > 0
}

export function wakeTimeoutMsg(w: WolDevice) {
  return locale.value === 'cn'
    ? `${w.name} 在 150s 内未确认上线：冷启动可能更久，请稍后手动刷新；也请确认网卡已开启 Wake-on-LAN`
    : `${w.name} is still offline after 150s; cold boots can take longer - refresh later and check Wake-on-LAN on the NIC`
}

export function shutdownTimeoutMsg(w: WolDevice) {
  return locale.value === 'cn'
    ? `${w.name} 关机命令已下发，但 150s 后仍可访问`
    : `${w.name} is still reachable 150s after the shutdown command`
}

/* 看门狗：即便路由器不可达导致本轮跳过探测，意图也不会永生 */
export function expireWolIntents(now: number) {
  for (const [deviceId, intent] of Object.entries(wolIntents)) {
    if (!wolIntentExpired(intent, now))
      continue
    const w = wolDevices.value.find(d => wolDeviceKey(d) === deviceId)
    clearWolIntent(deviceId)
    if (w)
      showSnack(intent.kind === 'wake' ? wakeTimeoutMsg(w) : shutdownTimeoutMsg(w), 'error', 5000)
    manageStatsPoll()
  }
}

export function settleWolIntent(w: WolDevice, outcome: WolProbeOutcome, now: number) {
  const deviceId = wolDeviceKey(w)
  const intent = wolIntents[deviceId]
  if (!intent || outcome === 'stale')
    return
  if (intent.kind === 'wake') {
    if (outcome === 'online') {
      clearWolIntent(deviceId)
      resetDeviceStats(deviceId)
      manageStatsPoll()
      showSnack(`${w.name} ${tt('online')}`)
      return
    }
    if (outcome === 'auth') {
      clearWolIntent(deviceId)
      showSnack(`${w.name}：${tt('commandAuthFailed')}`, 'error', 5000)
      return
    }
    if (wolIntentExpired(intent, now)) {
      clearWolIntent(deviceId)
      showSnack(wakeTimeoutMsg(w), 'error', 5000)
    }
    return
  }
  // 关机：agent 侧有 5s 延时，必须“连续连不上”才算完成；401 说明机器还活着
  if (outcome === 'unreachable') {
    intent.misses = (intent.misses ?? 0) + 1
  }
  else if (outcome === 'online' || outcome === 'offline') {
    intent.misses = 0
  }
  else if (outcome === 'auth') {
    clearWolIntent(deviceId)
    showSnack(`${w.name}：${tt('commandAuthFailed')}`, 'error', 5000)
    return
  }
  if ((intent.misses ?? 0) >= WOL_SHUTDOWN_OFFLINE_HITS) {
    clearWolIntent(deviceId)
    wolStatus[deviceId] = forceWolOffline(ensureWolStatus(deviceId), now)
    resetDeviceStats(deviceId)
    manageStatsPoll()
    showSnack(`${w.name} ${tt('offline')}`)
    return
  }
  if (wolIntentExpired(intent, now)) {
    clearWolIntent(deviceId)
    showSnack(shutdownTimeoutMsg(w), 'error', 5000)
    manageStatsPoll()
  }
}

export async function checkAllWolStatus() {
  if (!wolDevices.value.length) {
    for (const id of Object.keys(wolIntents))
      clearWolIntent(id)
    return
  }
  if (checkingWol.value) {
    wolLoopRerun = true
    return
  }

  checkingWol.value = true
  try {
    do {
      wolLoopRerun = false
      const routerIps = [...new Set(
        wolDevices.value.map(w => w.router_ip?.trim()).filter(Boolean),
      )]
      const routerResults = await Promise.all(routerIps.map(async (routerIp) => {
        const reachable = await checkRouterStatus(routerIp)
        const previous = ensureWolRouter(routerIp)
        wolRouters[routerIp] = reachable
          ? applyWolRouterSuccess(previous, Date.now())
          : applyWolRouterFailure(previous, Date.now())
        return [routerIp, reachable] as const
      }))
      const reachableRouters = new Set(
        routerResults.filter(([, reachable]) => reachable).map(([routerIp]) => routerIp),
      )
      const proxy = getSocks5Proxy()

      await Promise.all(wolDevices.value.map(async (w) => {
        if (!w.router_ip || !reachableRouters.has(w.router_ip))
          return
        const outcome = await probeWolDevice(w, proxy)
        settleWolIntent(w, outcome, Date.now())
      }))
      expireWolIntents(Date.now())
      manageStatsPoll()
    } while (wolLoopRerun)
  }
  finally {
    checkingWol.value = false
    wolLoopRerun = false
  }
}

/* ---- 唯一的轮询循环：一条自串的链，永不重叠 ---- */
export let wolPassActive = false
export let wolPendingDelay = -1
export function scheduleWolTick(delay: number) {
  if (!wolLoopRunning)
    return
  if (wolPassActive) {
    wolLoopRerun = true
    return
  }
  // 只允许把下一轮提前，不能把已经排好的更快一轮推迟
  if (wolTickTimer !== null && wolPendingDelay <= delay)
    return
  if (wolTickTimer !== null)
    clearTimeout(wolTickTimer)
  wolPendingDelay = delay
  wolTickTimer = setTimeout(() => { void runWolPass() }, delay)
}
export async function runWolPass() {
  if (!wolLoopRunning || wolPassActive)
    return
  wolTickTimer = null
  wolPendingDelay = -1
  wolPassActive = true
  try {
    await checkAllWolStatus()
  }
  finally {
    wolPassActive = false
  }
  const immediate = wolLoopRerun
  wolLoopRerun = false
  if (immediate)
    scheduleWolTick(0)
  else
    scheduleWolTick(wolHasActiveIntent() ? WOL_ACTIVE_POLL_MS : WOL_STATUS_POLL_MS)
}
export function startWolLoop() {
  if (wolLoopRunning)
    return
  wolLoopRunning = true
  scheduleWolTick(0)
}
export function stopWolLoop() {
  wolLoopRunning = false
  if (wolTickTimer !== null) {
    clearTimeout(wolTickTimer)
    wolTickTimer = null
  }
  wolPendingDelay = -1
}
export function kickWolTick(delay = 1_500) {
  scheduleWolTick(delay)
}
export function openWolEditorFn() { wolToml.value = localStorage.getItem('wolDevicesToml') || ''; showWolEditor.value = true }
export function saveWolConfig() { localStorage.setItem('wolDevicesToml', wolToml.value); loadWolConfig(); showWolEditor.value = false; kickWolTick(0); showSnack(tt('configSaved')) }

// --- Dialog textarea helpers ---
export const wolTextareaRef = ref<any>(null)
export const netTextareaRef = ref<any>(null)
export async function readClipboard(): Promise<string> {
  try { return await readText() }
  catch { return '' }
}

export async function importFromClipboard(refName: 'wol' | 'net' | 'luci') {
  const text = await readClipboard()
  if (!text) { showSnack(tt('clipboardEmpty')); return }
  if (refName === 'wol')
    wolToml.value = text
  else if (refName === 'net')
    editingNetToml.value = text
  else luciToml.value = text
}

export function getWolEffectiveState(w: SortedWolDevice): WolEffectiveState {
  return effectiveWolState(
    w.router_ip ? wolRouters[w.router_ip] : undefined,
    w.status,
    !!w.router_ip,
    !!w.ip,
    wolIntentPhase(wolIntents[w.deviceId]),
  )
}

export function getWolPhaseLabel(w: SortedWolDevice): string {
  if (!w.router_ip)
    return tt('noRouterConfigured')
  switch (getWolEffectiveState(w)) {
    case 'checking':
      return tt('detecting')
    case 'routerOffline':
      return tt('routerOffline')
    case 'waking':
      return tt('waking')
    case 'shutting':
      return tt('shutting')
    case 'online':
      return tt('online')
    case 'authError':
      return locale.value === 'cn' ? '认证失败' : 'Auth failed'
    default:
      return w.ip ? tt('offline') : tt('noIpConfigured')
  }
}

export function isWolBusyState(w: SortedWolDevice) {
  const state = getWolEffectiveState(w)
  return state === 'checking' || state === 'waking' || state === 'shutting'
}

export function canWakeDevice(w: SortedWolDevice) {
  return getWolEffectiveState(w) === 'offline'
    && !!w.mac
}

export function canShutdownDevice(w: SortedWolDevice) {
  return getWolEffectiveState(w) === 'online'
    && !!w.ip
}

// 单层卡片：右侧（与名称/IP 同一行）内容取决于“能否控制这台电脑”
// online -> 性能 · 命令 · 关机 三段按钮（关机红色）；不显示状态标签，改为左侧图标着绿色
// wake   -> 仅一枚绿色「开机」（能下发唤醒即说明路由器已联机，按同一口径视为在线）
// busy   -> 状态标签：检测中 / 正在唤醒 / 正在关机（带动效）
// pill   -> 状态标签：路由器离线 / 未配置路由器 / 离线且未填 MAC
export type PcHeadMode = 'online' | 'wake' | 'busy' | 'pill'
export function pcHeadMode(w: SortedWolDevice): PcHeadMode {
  if (canShutdownDevice(w))
    return 'online'
  if (canWakeDevice(w))
    return 'wake'
  if (isWolBusyState(w))
    return 'busy'
  return 'pill'
}

export function formatSystemUptime(seconds?: number) {
  if (!seconds || seconds <= 0)
    return '--'
  const days = Math.floor(seconds / 86400)
  const hours = Math.floor((seconds % 86400) / 3600)
  const minutes = Math.floor((seconds % 3600) / 60)
  if (locale.value === 'cn') {
    if (days)
      return `${days} 天 ${hours} 小时`
    if (hours)
      return `${hours} 小时 ${minutes} 分`
    return `${minutes} 分钟`
  }
  if (days)
    return `${days}d ${hours}h`
  if (hours)
    return `${hours}h ${minutes}m`
  return `${minutes}m`
}

export async function doWake(w: WolDevice) {
  const deviceId = wolDeviceKey(w)
  if (!w.mac) {
    showSnack(locale.value === 'cn' ? '未填写 MAC，无法唤醒' : 'MAC address is required to wake this device', 'error', 4500)
    return
  }
  const rtoken = findRouterEntry(w.router_ip)?.rtoken?.trim() || ''
  if (!rtoken) {
    showSnack(tt('rtokenRequired'), 'error', 4500)
    return
  }
  // 没有 IP 就无法回捞状态，只发信号不登记意图
  if (!w.ip) {
    showSnack(locale.value === 'cn' ? '未配置 IP，只发送唤醒信号、不确认结果' : 'No IP configured; sending the wake signal without confirming it', 'info', 4500)
  }
  else {
    // 先登记意图：按钮立刻变成“正在唤醒”，请求失败再回滚
    setWolIntent(deviceId, 'wake')
  }
  const proxy = getSocks5Proxy()
  try {
    const text = await authedPost(
      `http://${w.router_ip}/cgi-bin/rapi/v1/wake`,
      rtoken,
      6,
      proxy,
      JSON.stringify({ mac: w.mac, iface: w.interface || 'br-lan' }),
    )
    const data = JSON.parse(text)
    wolErrors[deviceId] = ''
    if (data.success !== true) {
      clearWolIntent(deviceId)
      showSnack(
        data.message || (locale.value === 'cn' ? '唤醒请求失败' : 'Wake request failed'),
        'error',
      )
      return
    }
    showSnack(tt('signalSent'))
  }
  catch (e: any) {
    clearWolIntent(deviceId)
    wolErrors[deviceId] = cleanErr(e)
    showSnack(e.message, 'error')
  }
}

export function doShutdown(w: WolDevice) {
  askConfirm({
    iconKind: 'power',
    title: locale.value === 'cn' ? `关闭 ${w.name}？` : `Shut down ${w.name}?`,
    subtitle: locale.value === 'cn' ? '设备上未保存的工作可能会丢失。' : 'Unsaved work on this device may be lost.',
    okText: locale.value === 'cn' ? '关机' : 'Shut down',
    danger: true,
    onOk: () => {
      // 确认后先收起面板：机器即将离线，停留在展开态没有意义
      collapseDevicePanel(w)
      void sendShutdown(w)
    },
  })
}

export async function sendShutdown(w: WolDevice) {
  const deviceId = wolDeviceKey(w)
  // 先登记意图：关机按钮立刻变成“正在关机”，下发失败再回滚
  setWolIntent(deviceId, 'shutdown')
  const proxy = getSocks5Proxy()
  try {
    const text = await authedPost(`http://${w.ip}:${w.agent_port || 32249}/api/v1/shutdown`, w.token?.trim() || '', 5, proxy)
    const data = JSON.parse(text)
    if (data?.success !== true)
      throw new Error(data?.message || 'Agent rejected the shutdown request')
    wolErrors[deviceId] = ''
  }
  catch (e: any) {
    clearWolIntent(deviceId)
    wolErrors[deviceId] = cleanErr(e)
    showSnack(isAuthError(e) ? tt('commandAuthFailed') : cleanErr(e), 'error', 5000)
  }
}
export const wolRouterIps = computed(() => [...new Set(
  wolDevices.value.map(w => w.router_ip?.trim()).filter(Boolean),
)])

export const wolOnlineRouterCount = computed(() =>
  wolRouterIps.value.filter(routerIp => wolRouters[routerIp]?.state === 'reachable').length,
)

export const sortedWol = computed<SortedWolDevice[]>(() => {
  const list = wolDevices.value.map((w) => {
    const deviceId = wolDeviceKey(w)
    return {
      ...w,
      deviceId,
      status: ensureWolStatus(deviceId),
      error: wolErrors[deviceId] || '',
    }
  })
  list.sort((a, b) => {
    const byIp = ipToNum(a.ip) - ipToNum(b.ip)
    return byIp || a.name.localeCompare(b.name)
  })
  return list
})

export const wolOnlineCount = computed(() =>
  sortedWol.value.filter(w => getWolEffectiveState(w) === 'online').length,
)

// 供 Tab 切换调用（原 switchTab 内联的 statsTimer 清理，行为一致）
export function stopStatsPoll() {
  if (statsTimer) {
    clearInterval(statsTimer)
    statsTimer = null
  }
}

export function parseWolToml(t: string): WolDevice[] {
  if (!t?.trim())
    return []
  const devs: WolDevice[] = []
  const lines = t.split('\n')
  let cur: Record<string, any> | null = null
  const finish = () => {
    if (cur?.mac)
      devs.push(cur as any); cur = null
  }
  for (let i = 0; i < lines.length; i++) {
    const tl = lines[i].trim()
    if (!tl || tl.startsWith('#'))
      continue
    if (tl === '[[device]]') { finish(); cur = {}; continue }
    if (cur && /^\[.+\]$/.test(tl)) { finish(); continue }
    if (!cur)
      continue
    const m = tl.match(/^(\w+)\s*=\s*(.+)$/)
    if (!m)
      continue
    if (m[1] === 'commands' && m[2].trim().startsWith('[')) {
      // gather the (possibly multi-line) inline-table array value
      let text = ''
      let depth = 0
      let quote: string | null = null
      let end = i
      for (let j = i; j < lines.length; j++) {
        const seg = lines[j]
        text += (j > i ? '\n' : '') + seg
        for (let k = 0; k < seg.length; k++) {
          const c = seg[k]
          if (quote) {
            if (quote === '"' && c === '\\') { k++; continue }
            if (c === quote)
              quote = null
            continue
          }
          if (c === '"' || c === '\'') { quote = c; continue }
          if (c === '[') {
            depth++
          }
          else if (c === ']') {
            depth--
            if (depth === 0) { end = j; break }
          }
        }
        if (depth === 0)
          break
      }
      const open = text.indexOf('[')
      const close = text.lastIndexOf(']')
      const entries = parseCommandsInline(open !== -1 && close > open ? text.slice(open, close + 1) : '')
      cur.commands = entries.map((entry, idx) => ({ ...entry, id: commandKeyFor(String(cur?.mac ?? ''), idx) }))
      i = end
      continue
    }
    let v: any = m[2].trim()
    if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith('\'') && v.endsWith('\'')))
      v = v.slice(1, -1)
    if (/^\d+$/.test(v))
      v = Number.parseInt(v)
    cur[m[1]] = v
  }
  finish()
  return devs
}

export function loadWolConfig() {
  wolDevices.value = parseWolToml(wolToml.value)
  const validIds = new Set(wolDevices.value.map(wolDeviceKey))
  const validRouterIps = new Set(
    wolDevices.value.map(w => w.router_ip?.trim()).filter(Boolean),
  )
  for (const w of wolDevices.value) {
    const deviceId = wolDeviceKey(w)
    ensureWolStatus(deviceId)
    if (w.router_ip)
      ensureWolRouter(w.router_ip)
  }
  for (const id of Object.keys(devicePanel)) {
    if (!validIds.has(id))
      delete devicePanel[id]
  }
  // 配置里被删掉的设备：一并丢弃其唤醒 / 关机意图，避免幽灵计时器
  for (const id of Object.keys(wolIntents)) {
    if (!validIds.has(id))
      clearWolIntent(id)
  }
  for (const id of Object.keys(wolStatus)) {
    if (validIds.has(id))
      continue
    delete wolStatus[id]
    delete wolErrors[id]
    delete deviceProbeTokens[id]
    delete statsHistory[id]
    delete statsRaw[id]
    delete statsInfo[id]
    delete statsError[id]
    delete statsLoading[id]
  }
  for (const routerIp of Object.keys(wolRouters)) {
    if (!validRouterIps.has(routerIp))
      delete wolRouters[routerIp]
  }
  manageStatsPoll()
}
export function cleanErr(e: any): string {
  let s = String(e)
  s = s.replace(/^HTTP request failed: /, '')
  s = s.replace(/^error sending request for url \(https?:\/\/[^)]+\):?\s*/, '')
  return s || 'Connection failed'
}

export function authHeaders(token: string): Record<string, string> | undefined {
  return token ? { Authorization: `Bearer ${token}` } : undefined
}

/* 401 必须与“连不上”区分：agent 应答即说明机器活着 */
export function authError(): Error & { wolAuthFailed?: boolean } {
  return Object.assign(new Error(tt('commandAuthFailed')), { wolAuthFailed: true })
}
export function isAuthError(e: any): boolean {
  return e?.wolAuthFailed === true
}
export async function authedGet(url: string, token: string, timeoutSecs: number, proxy?: string): Promise<string> {
  const res = await httpRequest({ method: 'GET', url, proxy, timeoutSecs, headers: authHeaders(token) })
  if (res.status === 401)
    throw authError()
  if (res.status < 200 || res.status >= 300)
    throw new Error(`HTTP ${res.status}`)
  return res.body
}

export async function authedPost(url: string, token: string, timeoutSecs: number, proxy?: string, body?: string): Promise<string> {
  const headers = body
    ? { ...authHeaders(token), 'Content-Type': 'application/json' }
    : authHeaders(token)
  const res = await httpRequest({ method: 'POST', url, proxy, timeoutSecs, headers, body })
  if (res.status === 401)
    throw authError()
  if (res.status < 200 || res.status >= 300)
    throw new Error(`HTTP ${res.status}`)
  return res.body
}

// 模板写入专用 setter（script-setup 导入 ref 在模板中只读）
export function setShowWolEditor(v: boolean) {
  showWolEditor.value = v
}

export let longPressTimer: ReturnType<typeof setTimeout> | null = null
export let longPressStart: { x: number, y: number } | null = null
export let suppressNextDeviceClick = false
export function canRunComputerCommands(w: SortedWolDevice) {
  return getWolEffectiveState(w) === 'online'
}
export function startDeviceLongPress(event: PointerEvent, w: SortedWolDevice) {
  if (event.pointerType !== 'touch' || event.button !== 0)
    return
  if ((event.target as Element | null)?.closest('button'))
    return
  cancelDeviceLongPress()
  longPressStart = { x: event.clientX, y: event.clientY }
  longPressTimer = setTimeout(() => {
    suppressNextDeviceClick = true
    const deviceId = wolDeviceKey(w)
    animatePcBody(deviceId, () => {
      devicePanel[deviceId] = 'commands'
      manageStatsPoll()
    })
    longPressTimer = null
    longPressStart = null
  }, 500)
}

export function moveDeviceLongPress(event: PointerEvent) {
  if (!longPressTimer || !longPressStart)
    return
  if (Math.hypot(event.clientX - longPressStart.x, event.clientY - longPressStart.y) > 10) {
    cancelDeviceLongPress()
  }
}

export function cancelDeviceLongPress() {
  if (longPressTimer)
    clearTimeout(longPressTimer)
  longPressTimer = null
  longPressStart = null
}

export function onDeviceHeadClick(w: SortedWolDevice) {
  if (suppressNextDeviceClick) {
    suppressNextDeviceClick = false
    return
  }
  // 单层卡片：名称/IP 行只负责“已展开时收起”，展开由右侧三段按钮驱动
  if (devicePanel[wolDeviceKey(w)])
    collapseDevicePanel(w)
}
