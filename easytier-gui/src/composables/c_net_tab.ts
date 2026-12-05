import type { NetworkTypes } from 'easytier-frontend-lib'
import { Utils } from 'easytier-frontend-lib'
// Fork-only 模块（结构调整 A3a 自 pages/home.vue 原样外置；除标注外未改逻辑）。
import { computed, reactive, ref } from 'vue'
import { collectNetworkInfo, deleteNetworkInstance, generateNetworkConfig, parseNetworkConfig, runNetworkInstance, updateNetworkConfigState } from '~/composables/backend'
import { locale, tt } from '~/composables/c_common_i18n'
import { showSnack } from '~/composables/c_global_snack'
import { invalidateWolRouterChecks, kickWolTick, numericStatValue } from '~/composables/c_pc_devices'
import { loadLastNetworkInstanceId, saveLastNetworkInstanceId } from '~/composables/config'

export function getSocks5Proxy(): string | undefined {
  if (!netRunning.value)
    return undefined
  const cfg = currentNet.value?.config as any
  if (cfg?.enable_socks5 && cfg?.socks5_port)
    return `socks5://127.0.0.1:${cfg.socks5_port}`
  return undefined
}
export function getWolPathType(): 'tunnel' | 'lan' {
  return netRunning.value ? 'tunnel' : 'lan'
}

// ==================== Network Tab ====================

export interface StoredNet { config: NetworkTypes.NetworkConfig, source: string, rawToml: string }
export const networks = ref<StoredNet[]>([])
export const netIndex = ref(-1)
export const netRunning = ref(false)
export const netConnecting = ref(false)
export const netConnectTime = ref(0)
export const netSelfIp = ref('')
export const netSelfNat = ref<any>(null)
export const netIfaceIpv4 = ref<string[]>([])
export const netIfaceIpv6 = ref<string[]>([])
export const netPeers = ref<any[]>([])
export const netServers = ref<any[]>([])
export const netExpanded = reactive<Record<string, boolean>>({})
export const netLoading = ref(false)
export const showNetEditor = ref(false)
export const editingNetToml = ref('')
export const showSwitchMenu = ref(false)
export const savingNet = ref(false)
export let netPeriod: Utils.PeriodicTask | null = null
export const showDeleteConfirm = ref(false)
export const deleteTargetIdx = ref(-1)

export function safeLastNetworkId(): string | null {
  try { return loadLastNetworkInstanceId() }
  catch { return localStorage.getItem('last_network_instance_id') }
}
export function loadNetworks() {
  const raw = localStorage.getItem('networkList'); const list: StoredNet[] = JSON.parse(raw || '[]').filter((e: any) => e.config?.instance_id); networks.value = list; const lastId = safeLastNetworkId(); let idx = list.findIndex(e => e.config.instance_id === lastId); if (idx < 0 && list.length > 0)
    idx = 0; netIndex.value = idx
}
export const currentNet = computed(() => netIndex.value >= 0 ? networks.value[netIndex.value] : null)
export const netInstId = computed(() => currentNet.value?.config?.instance_id || '')
export const netDiscovering = computed(() => netRunning.value && !netPeers.value.length && !netServers.value.length && netConnectTime.value > 0 && Date.now() - netConnectTime.value < 12000)
export const connectBounce = ref(false)

export async function fetchNetInfo() {
  if (!netInstId.value)
    return
  const previousRunning = netRunning.value
  const previousProxy = getSocks5Proxy()
  try {
    const resp = await collectNetworkInfo(netInstId.value)
    const infoMap = resp.info?.map || {}
    const info = infoMap[netInstId.value] || Object.values(infoMap)[0]
    if (info) {
      netRunning.value = info.running
      const my = info.my_node_info
      netSelfIp.value = formatIp(my?.virtual_ipv4)
      netSelfNat.value = my?.stun_info || null
      const ifv4s = my?.ips?.interface_ipv4s || []
      const ifv6s = my?.ips?.interface_ipv6s || []
      netIfaceIpv4.value = ifv4s.map((a: any) => formatIp(a)).filter(ip => ip && !ip.startsWith('127.') && !ip.startsWith('169.254.')).sort()
      netIfaceIpv6.value = ifv6s.map((a: any) => formatIpv6(a)).filter(ip => ip && ip !== '::1' && !ip.startsWith('fe80:') && !ip.startsWith('fd') && !ip.startsWith('fc')).sort()
      const all = (info.peer_route_pairs || []).filter((p: any) => p.route?.cost > 0)
      netPeers.value = all.filter((p: any) => !isServer(p))
      netServers.value = all.filter((p: any) => isServer(p))
    }
  }
  catch { /* */ }
  updateTrafficSpeed()
  if (previousRunning !== netRunning.value || previousProxy !== getSocks5Proxy()) {
    invalidateWolRouterChecks()
    kickWolTick(0)
  }
}
export async function refreshNet() { netLoading.value = true; await fetchNetInfo(); netLoading.value = false }

export function doConnectWithBounce() {
  connectBounce.value = true
  setTimeout(() => {
    connectBounce.value = false
    doConnect()
  }, 350)
}

export async function doConnect() {
  if (!currentNet.value || netConnecting.value)
    return; netConnecting.value = true; trafficHistory.splice(0, trafficHistory.length); lastTraffic = { up: 0, down: 0, ts: 0 }
  try {
    await runNetworkInstance(currentNet.value.config, true)
    saveLastNetworkInstanceId(currentNet.value.config.instance_id)
    await new Promise(r => setTimeout(r, 2000))
    await fetchNetInfo()
    if (netRunning.value) { netConnectTime.value = Date.now(); kickWolTick(0) }
  }
  catch (e: any) { showSnack(String(e)) }
  finally { netConnecting.value = false }
}
export async function doDisconnect() {
  try {
    await updateNetworkConfigState(netInstId.value, true)
    netRunning.value = false
    netConnectTime.value = 0
    invalidateWolRouterChecks()
    kickWolTick(0)
    showSnack(tt('disconnectedToast'))
  }
  catch (e: any) {
    showSnack(String(e))
  }
}

export async function openNetEditor() {
  if (currentNet.value?.rawToml) { editingNetToml.value = currentNet.value.rawToml }
  else if (currentNet.value?.config) {
    try { editingNetToml.value = await parseNetworkConfig(currentNet.value.config) }
    catch { editingNetToml.value = '' }
  }
  else { editingNetToml.value = '' }
  showNetEditor.value = true
}
export async function saveNetConfig() {
  if (!editingNetToml.value.trim())
    return; savingNet.value = true; try {
    const config = await generateNetworkConfig(editingNetToml.value); const raw = localStorage.getItem('networkList'); const list: StoredNet[] = JSON.parse(raw || '[]'); const idx = list.findIndex(e => e.config?.instance_id === config.instance_id); const isNew = idx < 0; if (idx >= 0)
      list[idx] = { config, source: 'user', rawToml: editingNetToml.value }; else list.push({ config, source: 'user', rawToml: editingNetToml.value }); localStorage.setItem('networkList', JSON.stringify(list)); loadNetworks(); if (isNew) {
      const newIdx = networks.value.findIndex(e => e.config.instance_id === config.instance_id); if (newIdx >= 0)
        switchToNet(newIdx)
    } showNetEditor.value = false; showSnack(tt('saved'))
  }
  catch (e: any) { showSnack(String(e)) }
  finally { savingNet.value = false }
}
export function openAddNet() { editingNetToml.value = ''; showNetEditor.value = true; showSwitchMenu.value = false }
export function switchToNet(idx: number) { netIndex.value = idx; netConnectTime.value = 0; saveLastNetworkInstanceId(networks.value[idx].config.instance_id); showSwitchMenu.value = false; refreshNet() }
export function confirmDeleteNet(idx: number, e: MouseEvent) { e.stopPropagation(); deleteTargetIdx.value = idx; showDeleteConfirm.value = true; showSwitchMenu.value = false }
export async function doDeleteNet() {
  const idx = deleteTargetIdx.value
  if (idx < 0 || idx >= networks.value.length)
    return
  const instId = networks.value[idx].config.instance_id
  try { await deleteNetworkInstance(instId) }
  catch { /* */ }
  const raw = localStorage.getItem('networkList')
  const list: StoredNet[] = JSON.parse(raw || '[]')
  const newList = list.filter(e => e.config?.instance_id !== instId)
  localStorage.setItem('networkList', JSON.stringify(newList))
  editingNetToml.value = ''
  loadNetworks()
  showDeleteConfirm.value = false
  showSnack(tt('deleted'))
}

// --- Helpers ---
export function formatIp(ip: any): string {
  if (!ip)
    return ''; if (typeof ip === 'string')
    return ip; if (ip.address?.addr !== undefined) { const a = ip.address.addr; return `${(a >>> 24) & 0xFF}.${(a >>> 16) & 0xFF}.${(a >>> 8) & 0xFF}.${a & 0xFF}` } return ''
}
export function formatIpv6(ip: any): string {
  if (!ip)
    return ''
  if (typeof ip === 'string')
    return ip
  const p = [ip.part1, ip.part2, ip.part3, ip.part4]
  if (p.includes(undefined))
    return ''
  return p.map(x => `${(x >>> 16).toString(16)}:${(x & 0xFFFF).toString(16)}`).join(':')
}
export function ipToNum(ip: string): number { const p = ip.split('.'); return p.length === 4 ? (+p[0] << 24) + (+p[1] << 16) + (+p[2] << 8) + (+p[3]) : 0 }
export function costLabel(c: number | undefined): string { return c === undefined || c === 0 ? 'Local' : c === 1 ? 'P2P' : `Relay(${c})` }
export function costCls(c: number | undefined): string {
  if (c === undefined || c === 0)
    return 'md-rt-l'; if (c === 1)
    return 'md-rt-p'; return 'md-rt-r'
}
export function isServer(p: any): boolean { return p.route?.feature_flag?.is_public_server === true }
export function peerKey(p: any): string { return `pn-${p.route?.peer_id}` }

export function isRouterHost(hostname: string): boolean {
  if (!hostname)
    return false
  return /route|wrt|路由|home|家/i.test(hostname)
}

export function displayHostname(hostname?: string): string {
  return (hostname || '').replace(/^PublicServer_/, '')
}

export function formatBytes(b: number): string {
  const bytes = numericStatValue(b)
  if (!bytes || bytes < 0)
    return ''
  if (bytes < 1024)
    return `${bytes}B`
  if (bytes < 1048576)
    return `${(bytes / 1024).toFixed(0)}KB`
  if (bytes < 1073741824)
    return `${(bytes / 1048576).toFixed(1)}MB`
  if (bytes < 1099511627776)
    return `${(bytes / 1073741824).toFixed(1)}GB`
  return `${(bytes / 1099511627776).toFixed(1)}TB`
}

export function qualityText(lat: string, loss: string): string {
  if (!lat)
    return ''
  const l = Number.parseFloat(loss) || 0
  if (l === 0)
    return lat
  return `${loss} · ${lat}`
}

export function natTypeKey(value: unknown): string {
  if (typeof value === 'number')
    return String(value)
  if (typeof value !== 'string')
    return ''
  const trimmed = value.trim()
  return /^\d+$/.test(trimmed) ? trimmed : trimmed.toLowerCase().replace(/[^a-z0-9]/g, '')
}

export function natLabel(s: any): { text: string, cls: string } {
  const t = natTypeKey(s?.udp_nat_type ?? s?.udpNatType)
  const m: Record<string, { text: string, cls: string }> = {
    1: { text: 'Open', cls: 'md-nat-g' },
    openinternet: { text: 'Open', cls: 'md-nat-g' },
    3: { text: 'NAT1', cls: 'md-nat-g' },
    fullcone: { text: 'NAT1', cls: 'md-nat-g' },
    4: { text: 'NAT2', cls: 'md-nat-g' },
    restricted: { text: 'NAT2', cls: 'md-nat-g' },
    5: { text: 'NAT3', cls: 'md-nat-b' },
    portrestricted: { text: 'NAT3', cls: 'md-nat-b' },
    6: { text: 'NAT4', cls: 'md-nat-o' },
    symmetric: { text: 'NAT4', cls: 'md-nat-o' },
  }
  return m[t] || { text: '', cls: '' }
}

export function buildDetail(p: any): any {
  const r = p.route; const pr = p.peer; const d: any = { cost: r?.cost, host: r?.hostname, ver: r?.version }
  if (pr?.conns?.length) {
    let lat = 0; let loss = 0; let up = 0; let down = 0
    for (const c of pr.conns) {
      lat += numericStatValue(c.stats?.latency_us)
      loss += numericStatValue(c.loss_rate)
      up += numericStatValue(c.stats?.tx_bytes)
      down += numericStatValue(c.stats?.rx_bytes)
    }
    const n = pr.conns.length
    if (lat > 0) { d.lat = `${Math.round(lat / 1000 / n)}ms`; d.latNum = Math.round(lat / 1000 / n) }
    d.loss = n > 0 ? `${Math.round(loss / n * 100)}%` : ''
    if (up > 0)
      d.up = formatBytes(up)
    if (down > 0)
      d.down = formatBytes(down)
  }
  return d
}

export function netPeerTitle(p: any, isServer: boolean): string {
  const hostname = displayHostname(p.route?.hostname)
  if (isServer)
    return hostname || tt('server')
  return hostname || formatIp(p.route?.ipv4_addr) || (locale.value === 'cn' ? '网络设备' : 'Network device')
}

export function netPeerInlineIp(p: any): string {
  // 名称已回退为 IP 时不再重复展示行内 IP
  if (!displayHostname(p.route?.hostname))
    return ''
  return formatIp(p.route?.ipv4_addr)
}

export function netPeerVersion(p: any): string {
  const version = String(buildDetail(p).ver || '').trim()
  if (!version)
    return '--'
  return /^v/i.test(version) ? version : `v${version}`
}

export function peerProtocols(p: any): string {
  const seen = new Set<string>()
  const list: string[] = []
  for (const c of p.peer?.conns || []) {
    const last = String(c.tunnel?.tunnel_type || '').split('-').filter(Boolean).pop()
    if (!last)
      continue
    const name = last.toUpperCase()
    if (seen.has(name))
      continue
    seen.add(name)
    list.push(name)
  }
  return list.join('/')
}

export function peerPrefixes(p: any): string[] {
  const seen = new Set<string>()
  const list: string[] = []
  for (const c of p.peer?.conns || []) {
    const parts = String(c.tunnel?.tunnel_type || '').split('-').filter(Boolean)
    for (const head of parts.slice(0, -1)) {
      const name = head.toUpperCase()
      if (seen.has(name))
        continue
      seen.add(name)
      list.push(name)
    }
  }
  return list
}

export const sortedPeers = computed(() => {
  const list = [...netPeers.value]
  list.sort((a, b) => {
    const aRtr = isRouterHost(a.route?.hostname || '')
    const bRtr = isRouterHost(b.route?.hostname || '')
    if (aRtr !== bRtr)
      return aRtr ? -1 : 1
    return ipToNum(formatIp(a.route?.ipv4_addr)) - ipToNum(formatIp(b.route?.ipv4_addr))
  })
  return list
})

export const sortedServers = computed(() => [...netServers.value].sort((a, b) => displayHostname(a.route?.hostname).localeCompare(displayHostname(b.route?.hostname))))

// Traffic speed tracking
export const netTrafficSpeed = reactive({ up: '', down: '', upBytes: 0, downBytes: 0, upTotal: '', downTotal: '', totalBytes: 0 })
export const trafficHistory = reactive<{ up: number, down: number }[]>([])
export const TRAFFIC_MAX_POINTS = 40 // 2 min at 3s interval
export let lastTraffic = { up: 0, down: 0, ts: 0 }
export const TRAFFIC_UP_COLOR = 'var(--n3-good)'
export const TRAFFIC_DOWN_COLOR = 'var(--n3-primary)'

export function trafficChartMax(): number {
  return Math.max(1, ...trafficHistory.map(point => Math.max(point.up, point.down)))
}

export function trafficChartSeries() {
  return [
    {
      values: trafficHistory.map(point => point.up),
      color: TRAFFIC_UP_COLOR,
      label: locale.value === 'cn' ? '上行' : 'Up',
    },
    {
      values: trafficHistory.map(point => point.down),
      color: TRAFFIC_DOWN_COLOR,
      label: locale.value === 'cn' ? '下行' : 'Down',
    },
  ]
}

export function updateTrafficSpeed() {
  let up = 0; let down = 0
  for (const p of [...netPeers.value, ...netServers.value]) {
    const pr = p.peer
    if (pr?.conns?.length) {
      for (const c of pr.conns) {
        up += numericStatValue(c.stats?.tx_bytes)
        down += numericStatValue(c.stats?.rx_bytes)
      }
    }
  }
  netTrafficSpeed.upTotal = formatBytes(up)
  netTrafficSpeed.downTotal = formatBytes(down)
  netTrafficSpeed.totalBytes = up + down
  const now = Date.now()
  if (lastTraffic.ts > 0 && now > lastTraffic.ts) {
    const sec = (now - lastTraffic.ts) / 1000
    netTrafficSpeed.upBytes = Math.max(0, Math.round((up - lastTraffic.up) / sec))
    netTrafficSpeed.downBytes = Math.max(0, Math.round((down - lastTraffic.down) / sec))
    netTrafficSpeed.up = `${formatBytes(netTrafficSpeed.upBytes)}/s`
    netTrafficSpeed.down = `${formatBytes(netTrafficSpeed.downBytes)}/s`
    trafficHistory.push({ up: netTrafficSpeed.upBytes, down: netTrafficSpeed.downBytes })
    if (trafficHistory.length === 1) {
      trafficHistory.push({ up: netTrafficSpeed.upBytes, down: netTrafficSpeed.downBytes })
    }
    while (trafficHistory.length > TRAFFIC_MAX_POINTS) trafficHistory.shift()
  }
  lastTraffic = { up, down, ts: now }
}

export function formatXLabel(total: number, idx: number): string {
  const sec = (total - 1 - idx) * 3
  if (sec === 0)
    return 'now'
  if (sec < 50)
    return `-${sec}s`
  const min = sec / 60
  // Round to nearest 0.5 to avoid floating point quirks
  const r = Math.round(min * 2) / 2
  const t = r.toFixed(1)
  return `-${t.endsWith('0') ? t.slice(0, -2) : t}m`
}

export function startNetPeriod() {
  netPeriod = new Utils.PeriodicTask(fetchNetInfo, 3000)
  netPeriod.start()
}

export function stopNetPeriod() {
  netPeriod?.stop()
  netPeriod = null
}

// 模板写入专用 setter（script-setup 导入 ref 在模板中只读）
export function setShowNetEditor(v: boolean) {
  showNetEditor.value = v
}

export function setShowDeleteConfirm(v: boolean) {
  showDeleteConfirm.value = v
}

export function setShowSwitchMenu(v: boolean) {
  showSwitchMenu.value = v
}

export function netName(): string { const n = currentNet.value; return n ? ((n.config as any).instance_name || n.config.network_name || tt('unnamed')) : tt('noNetwork') }

/* Esc：按 z-index 从最上层往下关；执行流在进度段由 closeExecFlow 自行拒绝 */

export function onDocClick(e: MouseEvent) {
  const t = e.target as HTMLElement; if (!t.closest('.md-switch-menu') && !t.closest('.md-switch-btn'))
    showSwitchMenu.value = false
}
