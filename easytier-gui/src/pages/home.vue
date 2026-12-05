<script setup lang="ts">
import type { NetworkTypes } from 'easytier-frontend-lib'
import { listen } from '@tauri-apps/api/event'
import { readText, writeText } from '@tauri-apps/plugin-clipboard-manager'
import { openUrl } from '@tauri-apps/plugin-opener'
import { type } from '@tauri-apps/plugin-os'
import { I18nUtils, Utils } from 'easytier-frontend-lib'
import pkg from '~/../package.json'
import { bootstrapAndroidStorageKeepLocal } from '~/composables/c_global_android_compat'
import { collectNetworkInfo, deleteNetworkInstance, generateNetworkConfig, httpCancel, httpRequest, initRpcConnection, luciGetLastPath, luciProxyStart, luciProxyStop, parseNetworkConfig, runNetworkInstance, updateNetworkConfigState } from '~/composables/backend'
import {
  agentJson,
  type AgentTask,
  type AppCommand,
  commandKeyFor,
  type CommandMode,
  createUuid,
  executeAgentCommand,
  getAgentCommandStatus,
  listAgentTasks,
  parseCommandsInline,
  type RawTomlCommand,
  setDeviceCommandsInToml,
  stopAgentTask,
} from '~/composables/c_pc_commands_api'
import { loadLastNetworkInstanceId, saveLastNetworkInstanceId } from '~/composables/config'
import { listenGlobalEvents } from '~/composables/event'
import { initMobileVpnService } from '~/composables/mobile_vpn'
import { resolveTheme, applyTheme as setTheme } from '~/composables/c_global_theme'
import { type AgentSessionSnapshot, otherUserNames, userSessions } from '~/composables/c_pc_sessions'
import {
  applyWolAuthError,
  applyWolFailure,
  applyWolRouterFailure,
  applyWolRouterSuccess,
  applyWolSuccess,
  createWolDeviceStatus,
  createWolIntent,
  createWolRouterStatus,
  effectiveWolState,
  forceWolOffline,
  markWolChecking,
  wolIntentExpired,
  wolIntentPhase,
  WOL_SHUTDOWN_OFFLINE_HITS,
  type WolDeviceStatus,
  type WolEffectiveState,
  type WolIntent,
  type WolIntentKind,
  type WolRouterStatus,
  type WolStatusResponse,
} from '~/composables/c_pc_status'

const router = useRouter()
const { locale } = useI18n()

// --- snackbar ---
type SnackType = 'info' | 'progress' | 'success' | 'error'
const snackMsg = ref('')
const snackShow = ref(false)
const snackType = ref<SnackType>('info')
let snackTimer: ReturnType<typeof setTimeout> | null = null
function showSnack(msg: string, type: SnackType = 'info', duration = 2500) {
  snackMsg.value = msg
  snackType.value = type
  snackShow.value = true
  if (snackTimer)
    clearTimeout(snackTimer)
  snackTimer = setTimeout(() => { snackShow.value = false }, duration)
}

// --- i18n ---
const T: Record<string, [string, string]> = {
  pcManagement: ['PC management', '电脑管理'],
  wolDevices: ['PC Devices', '电脑设备'],
  wolDesc: ['Remote Wake & Device Management', '远程唤醒与设备管理'],
  pcs: ['PCs', '电脑'],
  channel: ['Channel', '通道'],
  refresh: ['Refresh', '刷新'],
  editConfig: ['Edit config', '编辑配置'],
  emptyWol: ['Add a PC to get started', '添加电脑以开始'],
  online: ['Online', '在线'],
  offline: ['Offline', '离线'],
  routerOffline: ['Router Offline', '路由器离线'],
  noRouterConfigured: ['No router configured', '未配置路由器'],
  detecting: ['Detecting...', '检测中...'],
  waking: ['Starting...', '正在开机'],
  shutting: ['Shutting down...', '正在关机'],
  routerLabel: ['Router IP', '路由器 IP'],
  noIpConfigured: ['No IP configured', '未配置 IP'],
  wake: ['Wake', '唤醒'],
  shutdown: ['Shutdown', '关机'],
  macLabel: ['MAC', 'MAC 地址'],
  interfaceLabel: ['Interface', '接口'],
  agentPort: ['Agent Port', 'Agent 端口'],
  connecting: ['Connecting...', '连接中...'],
  connected: ['Connected', '已连接'],
  waitingForPeers: ['Waiting for peers...', '等待节点...'],
  discoveringPeers: ['Discovering peers...', '发现节点中...'],
  switchNetwork: ['Switch network', '切换网络'],
  addNetwork: ['Add Network', '添加网络'],
  unnamed: ['Unnamed', '未命名'],
  noNetwork: ['No Network', '无网络'],
  emptyNet: ['Configure a network to get started', '配置组网以开始'],
  connect: ['Connect', '连接'],
  disconnect: ['Disconnect', '断开'],
  servers: ['Servers', '服务器'],
  server: ['Server', '服务器'],
  networkDevices: ['Network Devices', '网络设备'],
  loadingPeers: ['Loading peers...', '加载节点中...'],
  noPeersConnected: ['No peers connected', '无节点连接'],
  settings: ['Settings', '设置'],
  advancedSettings: ['Advanced Settings', '高级设置'],
  advancedSettingsDesc: ['EasyTier engine native config panel: network mode, log level, etc.', 'EasyTier 引擎原生配置面板，含网络模式、日志级别等'],
  language: ['Language', '语言'],
  languageDesc: ['Switch interface language, takes effect instantly', '切换界面显示语言，即时生效'],
  about: ['About', '关于'],
  version: ['Version', '版本'],
  network: ['Network', '组网'],
  wol: ['PC', '电脑'],
  configSaved: ['Config saved', '配置已保存'],
  signalSent: ['Signal sent', '信号已发送'],
  saved: ['Saved', '已保存'],
  cancel: ['Cancel', '取消'],
  save: ['Save', '保存'],
  saveAndRun: ['Save & Run', '保存并运行'],
  editDevicesToml: ['PC settings', '电脑配置'],
  editConfigDialog: ['Edit Config', '编辑配置'],
  disconnectedToast: ['Disconnected', '已断开'],
  english: ['English', '英文'],
  chinese: ['中文', '中文'],
  delete: ['Delete', '删除'],
  deleteNetworkConfirm: ['Delete this network?', '确定删除此网络？'],
  deleted: ['Deleted', '已删除'],
  confirm: ['Confirm', '确定'],
  debug: ['Debug Mode', '调试模式'],
  debugDesc: ['Show advanced settings entry and diagnostic information', '开启后显示高级设置入口和诊断信息'],
  clear: ['Clear', '清空'],
  paste: ['Paste', '粘贴'],
  importFromClipboard: ['From clipboard', '从剪切板导入'],
  defaultHome: ['Default Home', '默认首页'],
  defaultHomeDesc: ['Default tab shown on app launch', '启动 App 后默认显示的标签页'],
  wolTab: ['PC', '电脑'],
  netTab: ['Network', '组网'],
  luciTab: ['Router', '路由器'],
  routers: ['Routers', '路由器'],
  switchRouter: ['Switch router', '切换路由器'],
  emptyRouter: ['Configure a router to get started', '配置路由器以开始'],
  editRouter: ['Edit Router', '编辑路由器'],
  editRoutersToml: ['Router settings', '路由器配置'],
  connectingRouter: ['Connecting...', '连接中...'],
  oneClickConfig: ['Configuration', '配置信息'],
  oneClickConfigDesc: ['Export/import all configs', '一键导出/导入电脑、路由器和网络配置'],
  exportLabel: ['Export', '导出'],
  importLabel: ['Import', '导入'],
  exportedToClipboard: ['Config exported to clipboard', '配置信息已导出到剪切板'],
  importConfig: ['Import Config', '导入配置'],
  importConfirmMsg: ['This will overwrite ALL PC, router, and network configs. Continue?', '本次操作将会覆盖电脑、路由器和组网所有的配置，确定继续？'],
  importSuccess: ['Config imported', '配置已导入'],
  importFailed: ['Invalid config format', '配置格式无效'],
  help: ['Help', '帮助'],
  helpDesc: ['View usage guide for all modules, features, and config examples', '查看各模块功能说明与配置示例'],
  theme: ['Theme', '主题'],
  themeAuto: ['Auto', '自动'],
  themeLight: ['Light', '浅色'],
  themeDark: ['Dark', '深色'],
  themeDesc: ['Switch between light, dark, or follow system', '切换浅色、深色外观或跟随系统'],
  aboutSub: ['Project introduction, acknowledgments, and open source license', '项目简介、致谢与开源许可信息'],
  aboutDesc: ['EasyTier + WOLPlus is a cross-platform virtual networking and remote device management app built on Tauri v2. It retains all EasyTier networking capabilities and adds remote PC management on top of luci-app-wolplus and wol-agent: wake-on-LAN, shutdown, custom command execution, silent RDP session creation, live hardware performance charts, LuCI reverse-proxy management and one-click config import/export, all in a Material You interface. Supports Windows, macOS, Linux desktop and Android mobile.', 'EasyTier + WOLPlus 是基于 Tauri v2 的跨平台异地组网与远程设备管理一体化应用。在保留 EasyTier 全部组网能力的基础上，深度整合了 WOL 网络唤醒、远程关机、远程命令执行与桌面会话创建（通过 luci-app-wolplus 与 wol-agent）、PC 硬件性能监控、LuCI 路由器反向代理管理、一键配置导入/导出等功能，并采用 Material You 风格完成界面设计。支持 Windows、macOS、Linux 桌面端及 Android 移动端。'],
  aboutFeatTitle: ['What it does', '主要功能'],
  aboutFeatures: [
    'PC — wake a machine, shut it down, watch its hardware, run the commands you prepared and open a desktop session, all from one card\nRouter — the router admin panel inside the app, which is also the channel that makes wake and session creation possible\nNetwork — EasyTier meshing, the layer that keeps the two reachable from anywhere\nSettings — theme, language, start page and the one-tap export / import of every setting',
    '电脑 — 一张卡片完成开机、关机、硬件性能查看、执行预设命令与创建桌面会话\n路由器 — 在 App 内直接打开路由器后台，同时也是开机与创建会话所依赖的通道\n组网 — EasyTier 异地组网，让前两者在任何位置都能连通\n设置 — 主题、语言、默认首页，以及全部配置的一键导出与导入',
  ],
  aboutGuideTitle: ['Where to go next', '接下来看哪里'],
  aboutGuide: [
    'Steps and fields — the Help dialog covers every module with entry points, command examples, field notes and troubleshooting\nMoving to another device — Settings → Configuration Info exports all of it as one string and reads it back\nCompanion components — the router plugin and the PC agent come from the dependency releases; their install guide lives in that repository README\nMeshing details — field meanings and config generation belong to the official EasyTier site and its online assistant',
    '操作步骤与字段说明 — 「帮助」按模块给出入口、命令示例、字段说明与排错清单\n换设备 — 设置页「配置信息」把全部配置导出成一条字符串，也可一键导入\n配套组件 — 路由器插件与电脑代理在依赖发布页下载，安装步骤见该仓库 README\n组网细节 — 字段含义与配置生成请看 EasyTier 官网及其在线助手',
  ],
  aboutHelpBtn: ['Open help', '打开帮助'],
  helpSamplesLabel: ['Command catalogue — paste into the commands list', '命令示例集 — 可整体粘到命令清单'],
  helpFieldsLabel: ['Format example', '字段格式示例'],
  aboutDepsBtn: ['Dependency releases', '依赖组件下载'],
  aboutAppBtn: ['App releases', 'App 更新与更新日志'],
  aboutAssistantBtn: ['Config assistant', '在线配置助手'],
  aboutLinks: ['Project links', '项目地址'],
  aboutThisProject: ['EasyTier + WOLPlus (this project)', 'EasyTier + WOLPlus（本项目）'],
  aboutWolplusDep: ['luci-app-wolplus (companion)', 'luci-app-wolplus（配套组件）'],
  aboutThanks: ['Acknowledgments', '致谢'],
  aboutEasyTierDesc: ['The decentralized meshing engine this app builds on — Rust, stable NAT traversal, TCP/UDP/WSS/WG', '本项目所基于的去中心化组网引擎 —— Rust 实现、稳定的 NAT 穿透、TCP/UDP/WSS/WG 多协议'],
  aboutWolplusDesc: ['The OpenWrt companion: LuCI page, token-authenticated router proxy, built-in RDP client, plus the Windows agent behind status, performance, shutdown and commands', 'OpenWrt 配套组件：LuCI 页面、令牌鉴权的路由器代理、内置 RDP 客户端，以及负责状态、性能、关机与命令的电脑端代理'],
  aboutLicense: ['License', '许可'],
  aboutLicenseDesc: ['This app derives from EasyTier and is distributed under LGPL-3.0; the companion luci-app-wolplus components are Apache-2.0.', '本应用衍生自 EasyTier，以 LGPL-3.0 发布；配套的 luci-app-wolplus 组件为 Apache-2.0。'],
  close: ['Close', '关闭'],
  copyCode: ['Copy', '复制'],
  copiedCode: ['Copied', '已复制'],
  etLan: ['Network', '组网'],
  lanDirect: ['LAN', '局域网'],
  cpuModel: ['CPU', '处理器'],
  cores: ['cores', '核心'],
  memoryUsage: ['Memory', '内存'],
  gpuUsage: ['GPU', '显卡'],
  noGPU: ['No GPU detected', '未检测到 GPU'],
  diskIO: ['Disk IO', '磁盘 IO'],
  disk: ['Disk', '磁盘'],
  networkIO: ['Network', '网络'],
  recv: ['Recv', '接收'],
  sent: ['Sent', '发送'],
  protocols: ['Protocols', '协议'],
  loadingStats: ['Loading stats...', '加载中...'],
  retry: ['Retry', '重试'],
  copied: ['Copied', '已复制'],
  commandTokenRequired: ['Agent token is missing — fill it in under PC settings', '未配置电脑代理令牌，请在「电脑配置」中填写'],
  panelStats: ['Performance', '性能'],
  panelCommands: ['Commands', '命令'],
  panelSession: ['Session', '会话'],
  powerOn: ['Wake', '开机'],
  powerOff: ['Shut down', '关机'],
  tasksLedger: ['Background tasks', '后台任务'],
  manageCommands: ['Manage commands', '管理命令'],
  rtokenRequired: ['Router token is missing — fill it in under Router settings', '缺少路由器令牌，请在「路由器配置」中填写'],
  rdpCredsRequired: ['rdp_user / rdp_password not configured for this device', '该设备缺少 rdp_user / rdp_password 配置'],
  sessionExists: ['An interactive session already exists', '该电脑已有交互会话'],
  sessionCreating: ['Creating session via router agent...', '正在通过路由器代理创建会话...'],
  sessionCreated: ['Session created', '会话已创建'],
  sessionCreateTimeout: ['Session creation timed out', '创建会话超时，请检查路由器代理'],
  sessionCreateFailed: ['Session creation failed', '创建会话请求失败'],
  commandAuthFailed: ['Authentication failed. Check the token on both ends', '认证失败，请检查两端配置'],
  clipboardEmpty: ['Clipboard is empty', '剪贴板为空'],
  routerConnectFailed: ['Cannot connect to router {ip}', '无法连接到路由器 {ip}'],
  transferUpload: ['Upload', '上传'],
  transferDownload: ['Download', '下载'],
  transferUnknownFile: ['File', '文件'],
  transferStart: ['{action} started · {name}', '{action}开始 · {name}'],
  transferProgress: ['{action} · {name} · {value}', '{action} · {name} · {value}'],
  transferSuccess: ['{action} completed · {name} · {summary}', '{action}完成 · {name} · {summary}'],
  transferFailure: ['{action} failed · {name} · {error}', '{action}失败 · {name} · {error}'],
  transferSaved: ['Saved · {name}', '已保存 · {name}'],
  transferExternalStarted: ['System download started · {name}', '系统下载已开始 · {name}'],
  transferTimeout: ['Timed out', '操作超时'],
  transferHttpError: ['HTTP {code}', 'HTTP {code}'],
  transferUnavailable: ['File is no longer available', '文件已不可用'],
}
function tt(key: string): string {
  const entry = T[key]
  if (!entry)
    return key
  return locale.value === 'cn' ? entry[1] : entry[0]
}

function ttx(key: string, vars: Record<string, string | number>): string {
  return tt(key).replace(/\{(\w+)\}/g, (_, name: string) => String(vars[name] ?? `{${name}}`))
}

// --- Tabs ---
type Tab = 'wol' | 'net' | 'luci' | 'settings'
const defaultTab = ref<Tab>((localStorage.getItem('defaultTab') as Tab) || 'wol')
const activeTab = ref<Tab>(defaultTab.value)
const showDebug = ref(false)

const SETTINGS_PALETTE = [
  { tint: 'rgba(100,181,255,0.14)', tone: '#8ab4f8' },
  { tint: 'rgba(191,90,242,0.14)', tone: '#bf5af2' },
  { tint: 'rgba(255,159,10,0.14)', tone: '#ff9f0a' },
  { tint: 'rgba(100,181,255,0.14)', tone: '#8ab4f8' },
  { tint: 'rgba(48,209,88,0.14)', tone: '#30d158' },
  { tint: 'rgba(239,83,80,0.14)', tone: '#ef5350' },
  { tint: 'rgba(100,181,255,0.14)', tone: '#8ab4f8' },
  { tint: 'rgba(255,159,10,0.14)', tone: '#ff9f0a' },
]
const visibleSettingsKeys = computed(() => {
  const keys = ['home', 'theme', 'lang', 'debug']
  if (showDebug.value)
    keys.push('advanced')
  keys.push('config', 'help')
  return keys
})
function settingsIconStyle(key: string): string {
  const idx = visibleSettingsKeys.value.indexOf(key)
  const c = SETTINGS_PALETTE[idx] || SETTINGS_PALETTE[0]
  return `--tint:${c.tint};--tone:${c.tone}`
}

function switchTab(tab: Tab) {
  activeTab.value = tab
  if (tab === 'wol') { kickWolTick(0); manageStatsPoll() }
  else {
    if (statsTimer) { clearInterval(statsTimer); statsTimer = null }
  }
  if (tab === 'net' && netInstId.value)
    refreshNet()
  if (tab === 'luci') {
    if (!proxyUrl.value && luciRouters.value.length > 0 && !luciLoading.value) {
      luciIdx.value = luciIdx.value >= 0 ? luciIdx.value : 0
      startLuciProxy(luciRouters.value[luciIdx.value])
    }
    else if (proxyUrl.value) {
      // If path type changed (ET-LAN <-> LAN), fully restart proxy
      const curType = getSocks5Proxy() ? 'tunnel' : 'lan'
      if (lastLuciPathType.value && lastLuciPathType.value !== curType) {
        refreshLuciIframe()
      }
      // LuCI sessions expire while the page idles on another tab — re-login
      // and reload the last page instead of staying on the login screen
      else if (luciRouters.value.length > 0 && Date.now() - lastLuciLoadAt.value > LUCI_AUTO_RELOGIN_MS) {
        reloginLuciSession()
      }
    }
  }
}

async function toggleLang() {
  const next = locale.value === 'cn' ? 'en' : 'cn'
  await I18nUtils.loadLanguageAsync(next)
  locale.value = next
  showSnack(next === 'cn' ? tt('chinese') : tt('english'))
}

function setDefaultTab(tab: Tab) {
  defaultTab.value = tab
  localStorage.setItem('defaultTab', tab)
}

// ==================== WOL Tab ====================
interface WolDevice { name: string, mac: string, ip: string, interface: string, router_ip: string, agent_port: number, token?: string, rdp_user?: string, rdp_password?: string, commands?: AppCommand[] }
interface SortedWolDevice extends WolDevice {
  deviceId: string
  status: WolDeviceStatus
  error: string
}

const wolDevices = ref<WolDevice[]>([])
const wolToml = ref(localStorage.getItem('wolDevicesToml') || '')
const showWolEditor = ref(false)
const wolStatus = reactive<Record<string, WolDeviceStatus>>({})
const wolErrors = reactive<Record<string, string>>({})
const wolRouters = reactive<Record<string, WolRouterStatus>>({})
const wolDebug = ref('')
/* 唤醒 / 关机不再是“每条命令各自一条轮询链”，而是登记为意图，由唯一的轮询循环统一驱动 */
const wolIntents = reactive<Record<string, WolIntent>>({})
const deviceProbeTokens: Record<string, number> = {}
let nextDeviceProbeToken = 0
const checkingWol = ref(false)
type DevicePanel = '' | 'stats' | 'commands'
const devicePanel = reactive<Record<string, DevicePanel>>({})
const sessionBusy = reactive<Record<string, boolean>>({})
const statsHistory = reactive<Record<string, StatsSnapshot[]>>({})
const statsRaw = reactive<Record<string, StatsRaw | null>>({})
const statsError = reactive<Record<string, string>>({})
const statsLoading = reactive<Record<string, boolean>>({})
let statsTimer: ReturnType<typeof setInterval> | null = null
/* 单轮询器：一条链、串行、跑完再排下一次，间隔由是否存在活跃意图决定 */
let wolTickTimer: ReturnType<typeof setTimeout> | null = null
let wolLoopRunning = false
let wolLoopRerun = false
const WOL_STATUS_POLL_MS = 30_000
const WOL_ACTIVE_POLL_MS = 5_000
const WOL_STATUS_TIMEOUT_SECS = 3
const WOL_ROUTER_TIMEOUT_SECS = 4
const STATS_POLL_MS = 5_000
const STATS_FETCH_TIMEOUT_SECS = 8

function wolDeviceKey(w: Pick<WolDevice, 'mac' | 'ip' | 'agent_port'>) {
  return w.mac?.trim() || `${w.ip}:${w.agent_port || 32249}`
}

function ensureWolStatus(deviceId: string): WolDeviceStatus {
  if (!wolStatus[deviceId]) {
    wolStatus[deviceId] = createWolDeviceStatus()
    wolErrors[deviceId] = ''
  }
  return wolStatus[deviceId]
}

function ensureWolRouter(routerIp: string): WolRouterStatus {
  if (!wolRouters[routerIp])
    wolRouters[routerIp] = createWolRouterStatus()
  return wolRouters[routerIp]
}

function invalidateWolRouterChecks() {
  for (const routerIp of Object.keys(wolRouters)) {
    wolRouters[routerIp] = {
      ...wolRouters[routerIp],
      state: 'checking',
      consecutiveFailures: 0,
    }
  }
  manageStatsPoll()
}

function beginDeviceProbe(deviceId: string) {
  const token = ++nextDeviceProbeToken
  deviceProbeTokens[deviceId] = token
  wolStatus[deviceId] = markWolChecking(ensureWolStatus(deviceId))
  return token
}

function isLatestDeviceProbe(deviceId: string, token: number) {
  return deviceProbeTokens[deviceId] === token
}

// --- Stats types ---
interface StatsRaw {
  cpu_pct: number
  mem_pct: number
  gpu_pct: number | null
  gpu_mem_pct: number | null
  disks: { name: string, read: number, write: number }[]
  nets: { name: string, recv: number, sent: number }[]
  _ts: number
}

interface StatsSnapshot {
  ts: number
  cpu: number
  mem: number
  gpu: number | null
  gpuMem: number | null
  disks: { name: string, readBps: number, writeBps: number }[]
  nets: { name: string, recvBps: number, sentBps: number }[]
}

const STATS_MAX_POINTS = 60

function numericStatValue(value: unknown): number {
  if (typeof value === 'number')
    return Number.isFinite(value) ? value : 0
  if (typeof value === 'string' && value.trim() !== '') {
    const parsed = Number(value)
    return Number.isFinite(parsed) ? parsed : 0
  }
  return 0
}

function ensureStatsKeys(deviceId: string) {
  if (!statsHistory[deviceId])
    statsHistory[deviceId] = []
  if (!(deviceId in statsRaw))
    statsRaw[deviceId] = null
  if (!(deviceId in statsLoading))
    statsLoading[deviceId] = false
  if (!(deviceId in statsError))
    statsError[deviceId] = ''
}

function toggleDevicePanel(w: WolDevice, mode: 'stats' | 'commands') {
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

function openCommandsPanel(w: WolDevice) {
  const deviceId = wolDeviceKey(w)
  if (devicePanel[deviceId] === 'commands')
    return
  animatePcBody(deviceId, () => {
    devicePanel[deviceId] = 'commands'
    manageStatsPoll()
  })
}

function collapseDevicePanel(w: WolDevice) {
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
const PC_BODY_MS = 360
const PC_BODY_EASE = 'cubic-bezier(0.2, 0, 0, 1)'
const pcBodyEls = new Map<string, HTMLElement>()
const pcBodyTimers = new Map<string, ReturnType<typeof setTimeout>>()
function setPcBodyRef(id: string, el: unknown) {
  if (el instanceof HTMLElement)
    pcBodyEls.set(id, el)
  else
    pcBodyEls.delete(id)
}
function pcMotionReduced() {
  return window.matchMedia?.('(prefers-reduced-motion: reduce)').matches === true
}
function pcBodyNatural(el: HTMLElement) {
  const inner = el.firstElementChild as HTMLElement | null
  return Math.round(Math.max(inner?.offsetHeight ?? 0, el.scrollHeight))
}
function pcBodySettle(id: string) {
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

async function animatePcBody(id: string, mutate: () => void) {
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
function onPcBodyTransitionEnd(e: TransitionEvent) {
  if (e.propertyName !== 'height')
    return
  const node = e.currentTarget as HTMLElement
  pcBodySettle(node.dataset.pcBody || '')
}

async function fetchStats(deviceId: string, ip: string, port: number, token: string) {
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

const statsInfo = reactive<Record<string, any>>({})

function expandedOnlineDevices(): SortedWolDevice[] {
  if (activeTab.value !== 'wol')
    return []
  return sortedWol.value.filter(w =>
    devicePanel[w.deviceId] === 'stats'
    && getWolEffectiveState(w) === 'online'
    && !!w.ip,
  )
}

function manageStatsPoll() {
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

function resetDeviceStats(deviceId: string) {
  ensureStatsKeys(deviceId)
  statsHistory[deviceId].splice(0)
  statsRaw[deviceId] = null
  statsError[deviceId] = ''
}

function formatSpeedBps(v: number): string {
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
function cpuModel(deviceId: string): string {
  return statsInfo[deviceId]?.cpu?.model || 'CPU'
}
function cpuCores(deviceId: string): number {
  return statsInfo[deviceId]?.cpu?.cores || 0
}
function memUsed(deviceId: string): string {
  return statsInfo[deviceId]?.memory?.used_gb?.toFixed(1) || '--'
}
function memTotal(deviceId: string): string {
  const v = statsInfo[deviceId]?.memory?.total_gb
  return v ? Math.round(v).toString() : '--'
}
function hasGPU(deviceId: string): boolean {
  return !!statsInfo[deviceId]?.gpu
}
function gpuModel(deviceId: string): string {
  return statsInfo[deviceId]?.gpu?.model || tt('gpuUsage')
}
function diskList(deviceId: string): any[] {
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
function netList(deviceId: string): any[] {
  const info = statsInfo[deviceId]
  if (!info?.network)
    return []
  return info.network.map((n: any) => ({
    name: n.name,
    desc: n.desc || n.name,
  }))
}
function gbStr(v: number | undefined): string {
  if (v == null)
    return '--'
  return v.toFixed(v >= 1000 ? 0 : 1)
}

// Per-disk / per-NIC chart data helpers
// Dynamic Y-axis max — pure data maximum, recalculates as points fall out of window
function memGBHistory(deviceId: string): number[] {
  const totalGB = statsInfo[deviceId]?.memory?.total_gb || 1
  return statsHistory[deviceId]?.map(s => s.mem / 100 * totalGB) || []
}
function diskChartMax(deviceId: string, diskName: string): number {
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
function netChartMax(deviceId: string, netName: string): number {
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
function curDiskSpeed(deviceId: string, diskName: string): { r: number, w: number } {
  const h = statsHistory[deviceId]
  if (!h?.length)
    return { r: 0, w: 0 }
  const last = h[h.length - 1]
  const d = last.disks?.find(d => d.name === diskName)
  return { r: d?.readBps || 0, w: d?.writeBps || 0 }
}
function curNetSpeed(deviceId: string, netName: string): { r: number, s: number } {
  const h = statsHistory[deviceId]
  if (!h?.length)
    return { r: 0, s: 0 }
  const last = h[h.length - 1]
  const n = last.nets?.find(n => n.name === netName)
  return { r: n?.recvBps || 0, s: n?.sentBps || 0 }
}
function curCpuPct(deviceId: string): number {
  const h = statsHistory[deviceId]
  if (!h?.length)
    return 0
  return h[h.length - 1].cpu
}

function curMemPct(deviceId: string): number {
  const h = statsHistory[deviceId]
  if (!h?.length)
    return 0
  return h[h.length - 1].mem
}
function dkTotalPct(deviceId: string, dk: { name: string, used: string, total: string }): number {
  const info = statsInfo[deviceId]
  if (!info?.disks)
    return 0
  const raw = info.disks.find((d: any) => d.name === dk.name)
  if (!raw || !raw.total_gb)
    return 0
  return Math.round(raw.used_gb / raw.total_gb * 100)
}
function diskFillColor(pct: number): string {
  if (pct >= 90)
    return '#ef5350'
  if (pct >= 80)
    return '#ff9800'
  return '#42a5f5'
}
function curGpuPct(deviceId: string): number {
  const h = statsHistory[deviceId]
  if (!h?.length)
    return 0
  return h[h.length - 1].gpu ?? 0
}

function memLabel(deviceId: string): string {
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

function historyStartLabel(deviceId: string): string {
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

function formatChartPercent(value: number) {
  return `${Math.round(value)}%`
}

function formatChartMemory(value: number) {
  return `${value.toFixed(1)} GB`
}

function cpuChartSeries(deviceId: string) {
  return [{
    values: (statsHistory[deviceId] || []).map(item => item.cpu),
    color: 'var(--pc-series-1)',
  }]
}

function gpuChartSeries(deviceId: string) {
  return [{
    values: (statsHistory[deviceId] || []).map(item => item.gpu),
    color: 'var(--pc-series-1)',
  }]
}

function memGBChartSeries(deviceId: string) {
  return [{
    values: memGBHistory(deviceId),
    color: 'var(--pc-series-1)',
  }]
}

function diskChartSeries(deviceId: string, diskName: string) {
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

function netChartSeries(deviceId: string, netName: string) {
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

function getSocks5Proxy(): string | undefined {
  if (!netRunning.value)
    return undefined
  const cfg = currentNet.value?.config as any
  if (cfg?.enable_socks5 && cfg?.socks5_port)
    return `socks5://127.0.0.1:${cfg.socks5_port}`
  return undefined
}

function parseWolToml(t: string): WolDevice[] {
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

function loadWolConfig() {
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
function cleanErr(e: any): string {
  let s = String(e)
  s = s.replace(/^HTTP request failed: /, '')
  s = s.replace(/^error sending request for url \(https?:\/\/[^)]+\):?\s*/, '')
  return s || 'Connection failed'
}

function authHeaders(token: string): Record<string, string> | undefined {
  return token ? { Authorization: `Bearer ${token}` } : undefined
}

/* 401 必须与“连不上”区分：agent 应答即说明机器活着 */
function authError(): Error & { wolAuthFailed?: boolean } {
  return Object.assign(new Error(tt('commandAuthFailed')), { wolAuthFailed: true })
}
function isAuthError(e: any): boolean {
  return e?.wolAuthFailed === true
}
async function authedGet(url: string, token: string, timeoutSecs: number, proxy?: string): Promise<string> {
  const res = await httpRequest({ method: 'GET', url, proxy, timeoutSecs, headers: authHeaders(token) })
  if (res.status === 401)
    throw authError()
  if (res.status < 200 || res.status >= 300)
    throw new Error(`HTTP ${res.status}`)
  return res.body
}

async function authedPost(url: string, token: string, timeoutSecs: number, proxy?: string, body?: string): Promise<string> {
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

function findRouterEntry(ip?: string): LuciRouter | null {
  const target = ip?.trim()
  if (!target)
    return null
  return luciRouters.value.find(r => r.ip?.trim() === target) ?? null
}

async function agentSessionSnapshot(w: SortedWolDevice): Promise<AgentSessionSnapshot> {
  return await agentJson<AgentSessionSnapshot>(
    { ip: w.ip!, port: w.agent_port || 32249, proxy: getSocks5Proxy(), token: w.token?.trim() || '' },
    'GET',
    '/api/v1/session/state',
  )
}

function canCreateSession(w: SortedWolDevice): boolean {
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
async function doCreateSession(w: SortedWolDevice) {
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

async function runCreateSession(w: SortedWolDevice, user: string) {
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

async function checkRouterStatus(routerIp: string): Promise<boolean> {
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
type WolProbeOutcome = 'online' | 'offline' | 'auth' | 'unreachable' | 'stale'
async function probeWolDevice(w: WolDevice, proxy?: string): Promise<WolProbeOutcome> {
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

function setWolIntent(deviceId: string, kind: WolIntentKind) {
  wolIntents[deviceId] = createWolIntent(kind, Date.now())
  wolErrors[deviceId] = ''
  // 有意图时把轮询收紧到 5s，让唤醒 / 关机的确认及时
  scheduleWolTick(kind === 'wake' ? 2_000 : 1_200)
}

function clearWolIntent(deviceId: string) {
  delete wolIntents[deviceId]
}

function wolHasActiveIntent() {
  return Object.keys(wolIntents).length > 0
}

function wakeTimeoutMsg(w: WolDevice) {
  return locale.value === 'cn'
    ? `${w.name} 在 150s 内未确认上线：冷启动可能更久，请稍后手动刷新；也请确认网卡已开启 Wake-on-LAN`
    : `${w.name} is still offline after 150s; cold boots can take longer - refresh later and check Wake-on-LAN on the NIC`
}

function shutdownTimeoutMsg(w: WolDevice) {
  return locale.value === 'cn'
    ? `${w.name} 关机命令已下发，但 150s 后仍可访问`
    : `${w.name} is still reachable 150s after the shutdown command`
}

/* 看门狗：即便路由器不可达导致本轮跳过探测，意图也不会永生 */
function expireWolIntents(now: number) {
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

function settleWolIntent(w: WolDevice, outcome: WolProbeOutcome, now: number) {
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
  if (outcome === 'unreachable')
    intent.misses = (intent.misses ?? 0) + 1
  else if (outcome === 'online' || outcome === 'offline')
    intent.misses = 0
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

async function checkAllWolStatus() {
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
let wolPassActive = false
let wolPendingDelay = -1
function scheduleWolTick(delay: number) {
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
async function runWolPass() {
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
function startWolLoop() {
  if (wolLoopRunning)
    return
  wolLoopRunning = true
  scheduleWolTick(0)
}
function stopWolLoop() {
  wolLoopRunning = false
  if (wolTickTimer !== null) {
    clearTimeout(wolTickTimer)
    wolTickTimer = null
  }
  wolPendingDelay = -1
}
function kickWolTick(delay = 1_500) {
  scheduleWolTick(delay)
}
function openWolEditorFn() { wolToml.value = localStorage.getItem('wolDevicesToml') || ''; showWolEditor.value = true }
function saveWolConfig() { localStorage.setItem('wolDevicesToml', wolToml.value); loadWolConfig(); showWolEditor.value = false; kickWolTick(0); showSnack(tt('configSaved')) }

// --- Dialog textarea helpers ---
const wolTextareaRef = ref<any>(null)
const netTextareaRef = ref<any>(null)
async function readClipboard(): Promise<string> {
  try { return await readText() }
  catch { return '' }
}

async function importFromClipboard(refName: 'wol' | 'net' | 'luci') {
  const text = await readClipboard()
  if (!text) { showSnack(tt('clipboardEmpty')); return }
  if (refName === 'wol')
    wolToml.value = text
  else if (refName === 'net')
    editingNetToml.value = text
  else luciToml.value = text
}

function getWolEffectiveState(w: SortedWolDevice): WolEffectiveState {
  return effectiveWolState(
    w.router_ip ? wolRouters[w.router_ip] : undefined,
    w.status,
    !!w.router_ip,
    !!w.ip,
    wolIntentPhase(wolIntents[w.deviceId]),
  )
}

function getWolPhaseLabel(w: SortedWolDevice): string {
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

function isWolBusyState(w: SortedWolDevice) {
  const state = getWolEffectiveState(w)
  return state === 'checking' || state === 'waking' || state === 'shutting'
}

function canWakeDevice(w: SortedWolDevice) {
  return getWolEffectiveState(w) === 'offline'
    && !!w.mac
}

function canShutdownDevice(w: SortedWolDevice) {
  return getWolEffectiveState(w) === 'online'
    && !!w.ip
}

// 单层卡片：右侧（与名称/IP 同一行）内容取决于“能否控制这台电脑”
// online -> 性能 · 命令 · 关机 三段按钮（关机红色）；不显示状态标签，改为左侧图标着绿色
// wake   -> 仅一枚绿色「开机」（能下发唤醒即说明路由器已联机，按同一口径视为在线）
// busy   -> 状态标签：检测中 / 正在唤醒 / 正在关机（带动效）
// pill   -> 状态标签：路由器离线 / 未配置路由器 / 离线且未填 MAC
type PcHeadMode = 'online' | 'wake' | 'busy' | 'pill'
function pcHeadMode(w: SortedWolDevice): PcHeadMode {
  if (canShutdownDevice(w))
    return 'online'
  if (canWakeDevice(w))
    return 'wake'
  if (isWolBusyState(w))
    return 'busy'
  return 'pill'
}

function formatSystemUptime(seconds?: number) {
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

async function doWake(w: WolDevice) {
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

function doShutdown(w: WolDevice) {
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

async function sendShutdown(w: WolDevice) {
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

function getWolPathType(): 'tunnel' | 'lan' {
  return netRunning.value ? 'tunnel' : 'lan'
}

const wolRouterIps = computed(() => [...new Set(
  wolDevices.value.map(w => w.router_ip?.trim()).filter(Boolean),
)])

const wolOnlineRouterCount = computed(() =>
  wolRouterIps.value.filter(routerIp => wolRouters[routerIp]?.state === 'reachable').length,
)

const sortedWol = computed<SortedWolDevice[]>(() => {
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

const wolOnlineCount = computed(() =>
  sortedWol.value.filter(w => getWolEffectiveState(w) === 'online').length,
)

// ==================== Computer commands ====================

let longPressTimer: ReturnType<typeof setTimeout> | null = null
let longPressStart: { x: number, y: number } | null = null
let suppressNextDeviceClick = false

type ExecStepState = 'waiting' | 'running' | 'done' | 'skipped'

const execFlow = reactive({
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
const execSheetEl = ref<HTMLElement | null>(null)
const execPaneConfirm = ref<HTMLElement | null>(null)
const execPaneProgress = ref<HTMLElement | null>(null)
const execPaneResult = ref<HTMLElement | null>(null)
let execRunContext: { w: SortedWolDevice, command: AppCommand } | null = null

const commandManager = reactive({
  visible: false,
  deviceId: '',
  name: '',
  command: '',
  mode: 'INSTANT' as CommandMode,
  session: false,
  editingIndex: -1,
  error: '',
})

// One sentence per execution mode, shown under the segmented control.
const MODE_HINTS_CN: Record<CommandMode, string> = {
  INSTANT: '立即执行并等待结束，回传完整日志；超过 15 秒会被强制结束。',
  LONG_RUNNING: '以后台服务方式脱离代理启动，代理退出后仍在运行，可在「后台任务」里停止。',
  INTERACTIVE: '把程序投递到 rdp_user 用户的桌面会话（应用类命令必须配置 rdp_user，执行确认里会显示目标用户）；命令填可执行文件完整路径，路径含空格时只给路径加英文双引号，参数写在引号外面。',
}
const MODE_HINTS_EN: Record<CommandMode, string> = {
  INSTANT: 'Runs now, waits for the exit and returns the full log; the agent kills the tree after 15 seconds.',
  LONG_RUNNING: 'Started detached from the agent so it keeps running in the background; stop it from Background tasks.',
  INTERACTIVE: 'Delivers the app into the rdp_user desktop session (rdp_user is required for App commands and shown in the run confirmation); the command is the full exe path - quote only the executable when it contains spaces and keep the arguments outside the quotes.',
}
const modeHintText = computed(() => (locale.value === 'cn' ? MODE_HINTS_CN[commandManager.mode] : MODE_HINTS_EN[commandManager.mode]))

const cmdInputEl = ref<HTMLTextAreaElement | null>(null)

// The add/edit form is the only place a command must be shown in full, so the
// textarea grows with its content instead of hiding the tail behind an inner scroll.
function fitCmdInput() {
  const el = cmdInputEl.value
  if (!el)
    return
  el.style.height = 'auto'
  el.style.height = `${Math.min(el.scrollHeight + 2, 240)}px`
}

watch(() => commandManager.command, () => { void nextTick(fitCmdInput) })
watch(() => commandManager.visible, (v) => { if (v) void nextTick(fitCmdInput) })

const tasksSheet = reactive({
  visible: false,
  deviceId: '',
  deviceName: '',
  loading: false,
  error: '',
  tasks: [] as AgentTask[],
})
let tasksTimer: ReturnType<typeof setInterval> | null = null

const actionConfirm = reactive({
  visible: false,
  iconKind: 'bolt' as 'bolt' | 'dns' | 'power' | 'session',
  title: '',
  subtitle: '',
  code: '',
  okText: '',
  danger: false,
  onOk: null as null | (() => void),
})

function askConfirm(opts: {
  iconKind: 'bolt' | 'dns' | 'power' | 'session' | 'trash'
  title: string
  subtitle?: string
  code?: string
  okText: string
  danger?: boolean
  onOk: () => void
}) {
  actionConfirm.iconKind = opts.iconKind
  actionConfirm.title = opts.title
  actionConfirm.subtitle = opts.subtitle ?? ''
  actionConfirm.code = opts.code ?? ''
  actionConfirm.okText = opts.okText
  actionConfirm.danger = opts.danger ?? false
  actionConfirm.onOk = opts.onOk
  actionConfirm.visible = true
}

function closeActionConfirm() {
  actionConfirm.visible = false
  actionConfirm.onOk = null
}

function acceptActionConfirm() {
  const onOk = actionConfirm.onOk
  closeActionConfirm()
  onOk?.()
}

function commandAgentRequest(deviceId: string) {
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

function canRunComputerCommands(w: SortedWolDevice) {
  return getWolEffectiveState(w) === 'online'
}

// One active polling execution at a time. Cancelling stops the loop and
// aborts the in-flight HTTP request through the Rust request registry.
interface CommandExecution {
  cancelled: boolean
  requestId: string | null
  timer: ReturnType<typeof setTimeout> | null
}
let activeExecution: CommandExecution | null = null

function stopActiveExecution() {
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

function finishExecution() {
  if (activeExecution)
    activeExecution.cancelled = true
  activeExecution = null
}

const execSleep = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms))

function execActivePaneEl() {
  return execFlow.pane === 'confirm' ? execPaneConfirm.value : execFlow.pane === 'progress' ? execPaneProgress.value : execPaneResult.value
}

function execChrome(sheet: HTMLElement) {
  const cs = getComputedStyle(sheet)
  const handle = sheet.querySelector('.md-sheet-handle') as HTMLElement | null
  const mb = handle ? Number.parseFloat(getComputedStyle(handle).marginBottom) || 0 : 0
  return (Number.parseFloat(cs.paddingTop) || 0) + (Number.parseFloat(cs.paddingBottom) || 0) + (handle?.offsetHeight || 0) + mb
}

function execLayout(animate: boolean) {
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

function setExecPane(pane: 'confirm' | 'progress' | 'result') {
  execFlow.pane = pane
  nextTick(() => execLayout(true))
}
function stepSet(index: number, state: ExecStepState, text: string) {
  const step = execFlow.steps[index]
  if (step) {
    step.state = state
    step.text = text
  }
}

function openExecFlow(pane: 'confirm' | 'progress' | 'result') {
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

function closeExecFlow() {
  if (execFlow.pane === 'progress')
    return
  stopActiveExecution()
  finishExecution()
  execFlow.visible = false
  execFlow.confirmBlocked = false
  execRunContext = null
}

function cancelCommandExecution() {
  stopActiveExecution()
  finishExecution()
  execFlow.ok = false
  execFlow.resultText = locale.value === 'cn'
    ? '已取消：轮询与后续动作已停止；电脑上已开始的任务不会被中断。'
    : 'Cancelled. Polling and follow-up steps stopped; tasks already running on the PC are left untouched.'
  setExecPane('result')
}

async function copyExecResult() {
  await writeText(execFlow.resultText)
  showSnack(tt('copied'))
}

// 代理不认识「应用」模式、cmd 会把未加引号的空格路径截断，两种硬报错都翻译成可操作提示
function agentModeHint(error: string) {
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

async function runAgentCommand(w: SortedWolDevice, command: AppCommand) {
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

async function ensureSessionStep(w: SortedWolDevice, execution: CommandExecution): Promise<{ error?: string, skipped?: boolean }> {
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

function startDeviceLongPress(event: PointerEvent, w: SortedWolDevice) {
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

function moveDeviceLongPress(event: PointerEvent) {
  if (!longPressTimer || !longPressStart)
    return
  if (Math.hypot(event.clientX - longPressStart.x, event.clientY - longPressStart.y) > 10) {
    cancelDeviceLongPress()
  }
}

function cancelDeviceLongPress() {
  if (longPressTimer)
    clearTimeout(longPressTimer)
  longPressTimer = null
  longPressStart = null
}

function onDeviceHeadClick(w: SortedWolDevice) {
  if (suppressNextDeviceClick) {
    suppressNextDeviceClick = false
    return
  }
  // 单层卡片：名称/IP 行只负责“已展开时收起”，展开由右侧三段按钮驱动
  if (devicePanel[wolDeviceKey(w)])
    collapseDevicePanel(w)
}

function confirmRunCommand(w: SortedWolDevice, command: AppCommand) {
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
async function enrichExecConfirm(w: SortedWolDevice, willCreateSession = false) {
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

function acceptExecConfirm() {
  const ctx = execRunContext
  if (!ctx || execFlow.confirmBlocked)
    return
  void runAgentCommand(ctx.w, ctx.command)
}

const managerDevice = computed(() =>
  sortedWol.value.find(item => item.deviceId === commandManager.deviceId) || null,
)
const managerCommands = computed<AppCommand[]>(() => managerDevice.value?.commands ?? [])

// The manager list pages exactly like the command panel (5 rows a page).
// Drag-reorder stays page-local and is turned back into a global index on commit.
const mgrPage = reactive<Record<string, number>>({})

function mgrPages(): AppCommand[][] {
  const list = managerCommands.value
  const out: AppCommand[][] = []
  for (let i = 0; i < list.length; i += CMD_PAGE_SIZE)
    out.push(list.slice(i, i + CMD_PAGE_SIZE))
  return out.length ? out : [[]]
}

function mgrPageIndex(): number {
  const n = mgrPages().length
  const raw = mgrPage[commandManager.deviceId] ?? 0
  return Math.min(Math.max(raw, 0), n - 1)
}

const mgrPageItems = computed(() => {
  const p = mgrPageIndex()
  return (mgrPages()[p] ?? []).map((cmd, i) => ({ cmd, idx: p * CMD_PAGE_SIZE + i }))
})

function stepMgrPage(dir: number) {
  const n = mgrPages().length
  if (n < 2)
    return
  mgrPage[commandManager.deviceId] = (((mgrPageIndex() + dir) % n) + n) % n
}

function toRawCommandList(list: AppCommand[]): RawTomlCommand[] {
  return list.map(item => ({ name: item.name, command: item.command, mode: item.mode, session: item.session }))
}

function commitManagerCommands(list: RawTomlCommand[]) {
  const device = managerDevice.value
  if (!device?.mac) {
    commandManager.error = locale.value === 'cn' ? '设备缺少 mac 字段，无法保存命令' : 'Device has no mac field; cannot persist commands'
    return
  }
  const next = setDeviceCommandsInToml(wolToml.value, device.mac, list)
  wolToml.value = next
  localStorage.setItem('wolDevicesToml', next)
  loadWolConfig()
}

function managerFormValid() {
  return !!commandManager.name.trim() && !!commandManager.command.trim()
}

const managerDirty = computed(() =>
  commandManager.name !== '' || commandManager.command !== '' || commandManager.mode !== 'INSTANT' || commandManager.session !== false,
)

function resetManagerForm() {
  commandManager.editingIndex = -1
  commandManager.name = ''
  commandManager.command = ''
  commandManager.mode = 'INSTANT'
  commandManager.session = false
  commandManager.error = ''
}

const CMD_PAGE_SIZE = 5
const cmdPage = reactive<Record<string, number>>({})

function cmdPagesOf(w: SortedWolDevice): AppCommand[][] {
  const list = w.commands || []
  const out: AppCommand[][] = []
  for (let i = 0; i < list.length; i += CMD_PAGE_SIZE)
    out.push(list.slice(i, i + CMD_PAGE_SIZE))
  return out
}

function cmdPageIndex(w: SortedWolDevice): number {
  const pages = cmdPagesOf(w)
  if (!pages.length)
    return 0
  let page = cmdPage[w.deviceId] ?? 0
  if (page >= pages.length) {
    page = 0
    cmdPage[w.deviceId] = 0
  }
  return page
}

function curCommands(w: SortedWolDevice): AppCommand[] {
  const pages = cmdPagesOf(w)
  if (!pages.length)
    return []
  return pages[cmdPageIndex(w)]
}

function stepCmdPage(w: SortedWolDevice, dir: number) {
  const n = cmdPagesOf(w).length
  if (n < 2)
    return
  cmdPage[w.deviceId] = (((cmdPageIndex(w) + dir) % n) + n) % n
}

// Drag-to-reorder for the manager list (pointer events: mouse + touch).
// While dragging, the row follows the finger semi-transparently, a same-size
// dashed Material-style placeholder stays at its original slot, and an
// accent drop line lights up at the target (clamped so it remains visible
// above the first row). Dwelling on either side of the pager bar for
// MGR_PAGER_DWELL_MS page-turns under the finger (repeating while held), so
// a command can be dropped onto another page.
const MGR_PAGER_DWELL_MS = 1000
const mgrDrag = reactive({
  active: false,
  index: -1,
  page: -1,
  overIndex: -1,
  moved: false,
  dy: 0,
  dropTop: null as number | null,
  hotPager: '' as '' | 'prev' | 'next',
  phTop: 0,
  phHeight: 0,
})
let mgrDragStartY = 0
let mgrDragLastY = 0
let mgrDragTimer: ReturnType<typeof setTimeout> | null = null
let suppressMgrClick = false

function clearMgrDragTimer() {
  if (mgrDragTimer !== null) {
    clearTimeout(mgrDragTimer)
    mgrDragTimer = null
  }
}

// The row follows the finger only while it is on the page it started from.
function mgrLifted(i: number) {
  return mgrDrag.active && mgrDrag.index === i && mgrDrag.page === mgrPageIndex()
}

// Original-slot ghost box, same size as the source row, kept in place while
// the row itself travels with the finger.
function mgrPlaceholder() {
  return mgrDrag.active && mgrDrag.moved && mgrDrag.page === mgrPageIndex()
}

// Which pager direction the pointer dwells on. The arrows themselves are
// small, so the hit area is the whole pager band: the left arrow and
// everything left of the centre count as prev, the right arrow and
// everything right of it as next; the lit button follows the side.
function mgrPagerHotAt(x: number, y: number): '' | 'prev' | 'next' {
  if (mgrPages().length < 2)
    return ''
  const wrap = document.querySelector<HTMLElement>('.pc-mgr-pager')
  if (!wrap)
    return ''
  const r = wrap.getBoundingClientRect()
  if (y < r.top - 4 || y > r.bottom + 6)
    return ''
  const prev = wrap.querySelector<HTMLElement>('[data-mgr-dir="-1"]')
  const next = wrap.querySelector<HTMLElement>('[data-mgr-dir="1"]')
  if (!prev || !next)
    return ''
  const mid = (prev.getBoundingClientRect().right + next.getBoundingClientRect().left) / 2
  return x < mid ? 'prev' : 'next'
}

// Place the drop line at slot counted among the visible rows excluding the source.
function setMgrDropTarget(items: HTMLElement[], slot: number, listRect: DOMRect) {
  const samePage = mgrPageIndex() === mgrDrag.page
  const rows = items.filter((_, i) => !(samePage && i === mgrDrag.index))
  const clamped = Math.min(Math.max(slot, 0), rows.length)
  mgrDrag.overIndex = clamped
  if (!rows.length) {
    mgrDrag.dropTop = 0
    return
  }
  if (clamped < rows.length) {
    const r = rows[clamped]!.getBoundingClientRect()
    // Keep the line fully visible above the first row (negative tops would be
    // clipped by the sheet body's scroll viewport).
    mgrDrag.dropTop = Math.max(r.top - listRect.top - 2, 2)
  }
  else {
    const r = rows[rows.length - 1]!.getBoundingClientRect()
    mgrDrag.dropTop = r.bottom - listRect.top + 2
  }
}

function computeMgrDropFromY(clientY: number) {
  const listEl = document.querySelector('.pc-manager-list')
  if (!listEl)
    return
  const items = Array.from(listEl.querySelectorAll('.pc-manager-item')) as HTMLElement[]
  const samePage = mgrPageIndex() === mgrDrag.page
  let before = 0
  items.forEach((el, i) => {
    if (samePage && i === mgrDrag.index)
      return
    const r = el.getBoundingClientRect()
    if (clientY > r.top + r.height / 2)
      before++
  })
  setMgrDropTarget(items, before, listEl.getBoundingClientRect())
}

// Page-turn under a dwelling finger, then re-anchor the indicator on the
// new page and keep turning while the pointer stays on the same arrow.
function mgrDragTurn(dir: number) {
  if (!mgrDrag.active)
    return
  stepMgrPage(dir)
  mgrDrag.moved = true
  nextTick(() => {
    if (mgrDrag.active)
      computeMgrDropFromY(mgrDragLastY)
  })
  clearMgrDragTimer()
  if ((dir < 0 && mgrDrag.hotPager === 'prev') || (dir > 0 && mgrDrag.hotPager === 'next'))
    mgrDragTimer = setTimeout(() => mgrDragTurn(dir), MGR_PAGER_DWELL_MS)
}

function startMgrDrag(index: number, event: PointerEvent) {
  const target = event.currentTarget as HTMLElement | null
  const listEl = target?.closest('.pc-manager-list')
  if (!listEl)
    return
  const items = Array.from(listEl.querySelectorAll('.pc-manager-item')) as HTMLElement[]
  if (!items[index])
    return
  mgrDrag.active = true
  mgrDrag.index = index
  mgrDrag.page = mgrPageIndex()
  mgrDrag.overIndex = index
  mgrDrag.moved = false
  mgrDrag.dy = 0
  mgrDrag.dropTop = null
  mgrDrag.hotPager = ''
  mgrDragStartY = event.clientY
  mgrDragLastY = event.clientY
  const listRect = listEl.getBoundingClientRect()
  const rowRect = items[index]!.getBoundingClientRect()
  mgrDrag.phTop = rowRect.top - listRect.top
  mgrDrag.phHeight = rowRect.height
  window.addEventListener('pointermove', onMgrDragMove)
  window.addEventListener('pointerup', endMgrDrag)
  window.addEventListener('pointercancel', endMgrDrag)
}

function onMgrDragMove(event: PointerEvent) {
  if (!mgrDrag.active)
    return
  const dy = event.clientY - mgrDragStartY
  if (Math.abs(dy) > 3)
    mgrDrag.moved = true
  mgrDrag.dy = dy
  mgrDragLastY = event.clientY
  const hot = mgrPagerHotAt(event.clientX, event.clientY)
  if (hot !== mgrDrag.hotPager) {
    mgrDrag.hotPager = hot
    clearMgrDragTimer()
    if (hot) {
      // While dwelling on an arrow the in-page drop line is meaningless.
      mgrDrag.overIndex = -1
      mgrDrag.dropTop = null
      mgrDragTimer = setTimeout(() => mgrDragTurn(hot === 'prev' ? -1 : 1), MGR_PAGER_DWELL_MS)
    }
    else if (mgrDrag.moved) {
      // Left the arrow before the dwell elapsed: resume line tracking.
      computeMgrDropFromY(event.clientY)
    }
  }
  if (hot)
    return
  computeMgrDropFromY(event.clientY)
}

function endMgrDrag() {
  clearMgrDragTimer()
  window.removeEventListener('pointermove', onMgrDragMove)
  window.removeEventListener('pointerup', endMgrDrag)
  window.removeEventListener('pointercancel', endMgrDrag)
  if (!mgrDrag.active)
    return
  const fromLocal = mgrDrag.index
  const toLocal = mgrDrag.overIndex
  const fromPage = mgrDrag.page
  const toPage = mgrPageIndex()
  const samePage = toPage === fromPage
  const moved = mgrDrag.moved && toLocal !== -1 && !(samePage && toLocal === fromLocal)
  mgrDrag.active = false
  mgrDrag.index = -1
  mgrDrag.page = -1
  mgrDrag.overIndex = -1
  mgrDrag.dy = 0
  mgrDrag.dropTop = null
  mgrDrag.hotPager = ''
  mgrDrag.phHeight = 0
  if (!moved)
    return
  suppressMgrClick = true
  setTimeout(() => {
    suppressMgrClick = false
  }, 350)
  const device = managerDevice.value
  if (!device?.mac)
    return
  const list = toRawCommandList([...(device.commands ?? [])])
  const fromGlobal = fromPage * CMD_PAGE_SIZE + fromLocal
  let insertGlobal = toPage * CMD_PAGE_SIZE + toLocal
  // Removing the source shifts every later slot down by one; slots on a
  // previous page are unaffected.
  if (!samePage && toPage > fromPage)
    insertGlobal -= 1
  const [item] = list.splice(fromGlobal, 1)
  if (!item)
    return
  list.splice(Math.min(insertGlobal, list.length), 0, item)
  commitManagerCommands(list)
  showSnack(locale.value === 'cn' ? '已调整命令顺序' : 'Command order updated')
}

function openCommandManager(w: SortedWolDevice) {
  commandManager.deviceId = w.deviceId
  resetManagerForm()
  commandManager.visible = true
}

function startEditCommand(command: AppCommand, index: number) {
  if (suppressMgrClick)
    return
  commandManager.editingIndex = index
  commandManager.name = command.name
  commandManager.command = command.command
  commandManager.mode = command.mode
  commandManager.session = command.session === true
  commandManager.error = ''
}

function submitManagerCommand() {
  if (!managerFormValid())
    return
  const entry: RawTomlCommand = {
    name: commandManager.name.trim(),
    command: commandManager.command.trim(),
    mode: commandManager.mode,
    session: commandManager.session,
  }
  const current = managerCommands.value
  const list = commandManager.editingIndex >= 0
    ? current.map((item, idx) => (idx === commandManager.editingIndex
        ? entry
        : { name: item.name, command: item.command, mode: item.mode, session: item.session }))
    : [...toRawCommandList(current), entry]
  commitManagerCommands(list)
  if (!commandManager.error) {
    showSnack(tt('saved'))
    resetManagerForm()
  }
}

function deleteManagerCommand(index: number) {
  const target = managerCommands.value[index]
  if (!target)
    return
  // 抽屉式二次确认，复用全局 askConfirm 底部弹层
  askConfirm({
    iconKind: 'trash',
    danger: true,
    title: locale.value === 'cn' ? `删除命令「${target.name}」？` : `Delete "${target.name}"?`,
    subtitle: locale.value === 'cn'
      ? '仅从该设备的命令列表移除，不影响电脑上的任何程序。'
      : 'Removes the entry from the command list of this device; nothing on the PC is affected.',
    code: target.command,
    okText: tt('delete'),
    onOk: () => {
      const list = managerCommands.value
        .filter((_, idx) => idx !== index)
        .map(item => ({ name: item.name, command: item.command, mode: item.mode, session: item.session }))
      if (commandManager.editingIndex === index)
        resetManagerForm()
      else if (commandManager.editingIndex > index)
        commandManager.editingIndex -= 1
      commitManagerCommands(list)
    },
  })
}

// ==================== Background tasks ledger ====================

function formatTaskElapsed(secs: number) {
  const total = Math.max(0, Math.floor(secs))
  const h = Math.floor(total / 3600)
  const m = Math.floor((total % 3600) / 60)
  const s = total % 60
  if (h)
    return locale.value === 'cn' ? `${h} 小时 ${m} 分` : `${h}h ${m}m`
  if (m)
    return locale.value === 'cn' ? `${m} 分 ${s} 秒` : `${m}m ${s}s`
  return locale.value === 'cn' ? `${total} 秒` : `${total}s`
}

async function refreshAgentTasks(silent = false) {
  if (!tasksSheet.deviceId)
    return
  let request: ReturnType<typeof commandAgentRequest>
  try {
    request = commandAgentRequest(tasksSheet.deviceId)
  }
  catch {
    tasksSheet.tasks = []
    return
  }
  try {
    if (!silent)
      tasksSheet.loading = true
    tasksSheet.tasks = await listAgentTasks(request)
    tasksSheet.error = ''
  }
  catch (e: any) {
    tasksSheet.error = e?.status === 401
      ? tt('commandAuthFailed')
      : (e?.status == null ? '' : cleanErr(e))
  }
  finally {
    tasksSheet.loading = false
  }
}

function stopTasksTimer() {
  if (tasksTimer) {
    clearInterval(tasksTimer)
    tasksTimer = null
  }
}

// The agent ledger only knows the command line; the human-readable name lives in
// this device's command list, so match it back by the exact command string.
function taskName(task: AgentTask): string {
  const dev = wolDevices.value.find(d => wolDeviceKey(d) === tasksSheet.deviceId)
  return dev?.commands?.find(c => c.command === task.command)?.name ?? ''
}

function openTasksSheet(w: SortedWolDevice) {
  tasksSheet.deviceId = w.deviceId
  tasksSheet.deviceName = w.name
  tasksSheet.tasks = []
  tasksSheet.error = ''
  tasksSheet.visible = true
  void refreshAgentTasks()
  stopTasksTimer()
  tasksTimer = setInterval(() => {
    if (tasksSheet.visible)
      void refreshAgentTasks(true)
  }, 3000)
}

function closeTasksSheet() {
  tasksSheet.visible = false
  stopTasksTimer()
}

function confirmStopTask(task: AgentTask) {
  askConfirm({
    iconKind: task.mode === 'LONG_RUNNING' ? 'dns' : (task.mode === 'INTERACTIVE' ? 'session' : 'bolt'),
    title: locale.value === 'cn' ? '停止该后台任务？' : 'Stop this background task?',
    subtitle: locale.value === 'cn'
      ? `${tasksSheet.deviceName} · 进程树将被强制结束（PID ${task.pid}）`
      : `${tasksSheet.deviceName} · the whole process tree will be killed (PID ${task.pid})`,
    code: task.command,
    okText: locale.value === 'cn' ? '停止' : 'Stop',
    danger: true,
    onOk: () => { void stopTaskNow(task) },
  })
}

async function stopTaskNow(task: AgentTask) {
  try {
    const res = await stopAgentTask(commandAgentRequest(tasksSheet.deviceId), task.taskId)
    if (res.status === 'FAILED')
      showSnack(res.error || (locale.value === 'cn' ? '停止失败' : 'Failed to stop task'), 'error', 4000)
    else
      showSnack(locale.value === 'cn' ? '已停止该任务' : 'Task stopped', 'success')
  }
  catch (e: any) {
    showSnack(e?.status === 401 ? tt('commandAuthFailed') : cleanErr(e), 'error', 4000)
  }
  void refreshAgentTasks(true)
}

// ==================== Network Tab ====================

// ==================== Network Tab ====================

interface StoredNet { config: NetworkTypes.NetworkConfig, source: string, rawToml: string }
const networks = ref<StoredNet[]>([])
const netIndex = ref(-1)
const netRunning = ref(false)
const netConnecting = ref(false)
const netConnectTime = ref(0)
const netSelfIp = ref('')
const netSelfNat = ref<any>(null)
const netIfaceIpv4 = ref<string[]>([])
const netIfaceIpv6 = ref<string[]>([])
const netPeers = ref<any[]>([])
const netServers = ref<any[]>([])
const netExpanded = reactive<Record<string, boolean>>({})
const netLoading = ref(false)
const showNetEditor = ref(false)
const editingNetToml = ref('')
const showSwitchMenu = ref(false)
const savingNet = ref(false)
let netPeriod: Utils.PeriodicTask | null = null
const showDeleteConfirm = ref(false)
const deleteTargetIdx = ref(-1)

function safeLastNetworkId(): string | null {
  try { return loadLastNetworkInstanceId() }
  catch { return localStorage.getItem('last_network_instance_id') }
}
function loadNetworks() {
  const raw = localStorage.getItem('networkList'); const list: StoredNet[] = JSON.parse(raw || '[]').filter((e: any) => e.config?.instance_id); networks.value = list; const lastId = safeLastNetworkId(); let idx = list.findIndex(e => e.config.instance_id === lastId); if (idx < 0 && list.length > 0)
    idx = 0; netIndex.value = idx
}
const currentNet = computed(() => netIndex.value >= 0 ? networks.value[netIndex.value] : null)
const netInstId = computed(() => currentNet.value?.config?.instance_id || '')
const netDiscovering = computed(() => netRunning.value && !netPeers.value.length && !netServers.value.length && netConnectTime.value > 0 && Date.now() - netConnectTime.value < 12000)
const connectBounce = ref(false)

async function fetchNetInfo() {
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
async function refreshNet() { netLoading.value = true; await fetchNetInfo(); netLoading.value = false }

function doConnectWithBounce() {
  connectBounce.value = true
  setTimeout(() => {
    connectBounce.value = false
    doConnect()
  }, 350)
}

async function doConnect() {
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
async function doDisconnect() {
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

async function openNetEditor() {
  if (currentNet.value?.rawToml) { editingNetToml.value = currentNet.value.rawToml }
  else if (currentNet.value?.config) {
    try { editingNetToml.value = await parseNetworkConfig(currentNet.value.config) }
    catch { editingNetToml.value = '' }
  }
  else { editingNetToml.value = '' }
  showNetEditor.value = true
}
async function saveNetConfig() {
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
function openAddNet() { editingNetToml.value = ''; showNetEditor.value = true; showSwitchMenu.value = false }
function switchToNet(idx: number) { netIndex.value = idx; netConnectTime.value = 0; saveLastNetworkInstanceId(networks.value[idx].config.instance_id); showSwitchMenu.value = false; refreshNet() }
function confirmDeleteNet(idx: number, e: MouseEvent) { e.stopPropagation(); deleteTargetIdx.value = idx; showDeleteConfirm.value = true; showSwitchMenu.value = false }
async function doDeleteNet() {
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
function formatIp(ip: any): string {
  if (!ip)
    return ''; if (typeof ip === 'string')
    return ip; if (ip.address?.addr !== undefined) { const a = ip.address.addr; return `${(a >>> 24) & 0xFF}.${(a >>> 16) & 0xFF}.${(a >>> 8) & 0xFF}.${a & 0xFF}` } return ''
}
function formatIpv6(ip: any): string {
  if (!ip)
    return ''
  if (typeof ip === 'string')
    return ip
  const p = [ip.part1, ip.part2, ip.part3, ip.part4]
  if (p.includes(undefined))
    return ''
  return p.map(x => `${(x >>> 16).toString(16)}:${(x & 0xFFFF).toString(16)}`).join(':')
}
function ipToNum(ip: string): number { const p = ip.split('.'); return p.length === 4 ? (+p[0] << 24) + (+p[1] << 16) + (+p[2] << 8) + (+p[3]) : 0 }
function costLabel(c: number | undefined): string { return c === undefined || c === 0 ? 'Local' : c === 1 ? 'P2P' : `Relay(${c})` }
function costCls(c: number | undefined): string {
  if (c === undefined || c === 0)
    return 'md-rt-l'; if (c === 1)
    return 'md-rt-p'; return 'md-rt-r'
}
function isServer(p: any): boolean { return p.route?.feature_flag?.is_public_server === true }
function peerKey(p: any): string { return `pn-${p.route?.peer_id}` }

function isRouterHost(hostname: string): boolean {
  if (!hostname)
    return false
  return /route|wrt|路由|home|家/i.test(hostname)
}

function displayHostname(hostname?: string): string {
  return (hostname || '').replace(/^PublicServer_/, '')
}

function formatBytes(b: number): string {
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

function qualityText(lat: string, loss: string): string {
  if (!lat)
    return ''
  const l = Number.parseFloat(loss) || 0
  if (l === 0)
    return lat
  return `${loss} · ${lat}`
}

function natTypeKey(value: unknown): string {
  if (typeof value === 'number')
    return String(value)
  if (typeof value !== 'string')
    return ''
  const trimmed = value.trim()
  return /^\d+$/.test(trimmed) ? trimmed : trimmed.toLowerCase().replace(/[^a-z0-9]/g, '')
}

function natLabel(s: any): { text: string, cls: string } {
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

function buildDetail(p: any): any {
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

function netPeerTitle(p: any, isServer: boolean): string {
  const hostname = displayHostname(p.route?.hostname)
  if (isServer)
    return hostname || tt('server')
  return hostname || formatIp(p.route?.ipv4_addr) || (locale.value === 'cn' ? '网络设备' : 'Network device')
}

function netPeerInlineIp(p: any): string {
  // 名称已回退为 IP 时不再重复展示行内 IP
  if (!displayHostname(p.route?.hostname))
    return ''
  return formatIp(p.route?.ipv4_addr)
}

function netPeerVersion(p: any): string {
  const version = String(buildDetail(p).ver || '').trim()
  if (!version)
    return '--'
  return /^v/i.test(version) ? version : `v${version}`
}

function peerProtocols(p: any): string {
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

function peerPrefixes(p: any): string[] {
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

const sortedPeers = computed(() => {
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

const sortedServers = computed(() => [...netServers.value].sort((a, b) => displayHostname(a.route?.hostname).localeCompare(displayHostname(b.route?.hostname))))

// Traffic speed tracking
const netTrafficSpeed = reactive({ up: '', down: '', upBytes: 0, downBytes: 0, upTotal: '', downTotal: '', totalBytes: 0 })
const trafficHistory = reactive<{ up: number, down: number }[]>([])
const TRAFFIC_MAX_POINTS = 40 // 2 min at 3s interval
let lastTraffic = { up: 0, down: 0, ts: 0 }
const TRAFFIC_UP_COLOR = 'var(--n3-good)'
const TRAFFIC_DOWN_COLOR = 'var(--n3-primary)'

function trafficChartMax(): number {
  return Math.max(1, ...trafficHistory.map(point => Math.max(point.up, point.down)))
}

function trafficChartSeries() {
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

function updateTrafficSpeed() {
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

function formatXLabel(total: number, idx: number): string {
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

// ==================== Router Tab (LuCI proxy) ====================
interface LuciRouter { name: string, ip: string, username: string, password: string, rtoken?: string }
const luciToml = ref(localStorage.getItem('luciRoutersToml') || '')
const luciRouters = ref<LuciRouter[]>([])
const luciIdx = ref(-1)
const proxyUrl = ref('')
const luciIframeSrc = ref('')
const luciIframeKey = ref(0)
const luciIframeNonce = ref(0)
const luciLoading = ref(false)
const luciCurrentPath = ref('/cgi-bin/luci/admin/')
const showLuciEditor = ref(false)
const showLuciMenu = ref(false)
const lastLuciPathType = ref('')
const lastLuciLoadAt = ref(0)

function parseLuciToml(t: string): LuciRouter[] {
  if (!t?.trim())
    return []
  const devs: LuciRouter[] = []; const lines = t.split('\n'); let cur: Record<string, any> | null = null
  for (const line of lines) {
    const tl = line.trim(); if (!tl || tl.startsWith('#'))
      continue
    if (tl === '[[router]]') {
      if (cur?.ip)
        devs.push(cur as any); cur = {}; continue
    }
    if (cur) {
      const m = tl.match(/^(\w+)\s*=\s*(.+)$/); if (m) {
        let v: any = m[2].trim(); if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith('\'') && v.endsWith('\'')))
          v = v.slice(1, -1); cur[m[1]] = v
      }
    }
  }
  if (cur?.ip)
    devs.push(cur as any); return devs
}
function loadLuciConfig() {
  luciRouters.value = parseLuciToml(luciToml.value)
  if (luciIdx.value >= luciRouters.value.length)
    luciIdx.value = luciRouters.value.length - 1
}
const currentLuciRouter = computed(() => luciIdx.value >= 0 ? luciRouters.value[luciIdx.value] : null)

function luciRouterId(r: LuciRouter) {
  const input = `${r.ip}|${r.username}|${r.password}`
  let hash = 2166136261
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i)
    hash = Math.imul(hash, 16777619)
  }
  return `router-${(hash >>> 0).toString(16)}`
}

function buildLuciIframeUrl(path: string, routerId: string) {
  const separator = path.includes('?') ? '&' : '?'
  return `${proxyUrl.value}${path}${separator}__et_router=${encodeURIComponent(routerId)}&__et_nonce=${++luciIframeNonce.value}`
}

async function startLuciProxy(r: LuciRouter) {
  luciLoading.value = true
  luciIframeSrc.value = ''
  try {
    const socks5 = getSocks5Proxy()
    const routerId = luciRouterId(r)
    const url = await luciProxyStart(routerId, r.ip, r.username, r.password, socks5 || null)
    proxyUrl.value = url
    luciIframeSrc.value = buildLuciIframeUrl('/cgi-bin/luci/admin/', routerId)
    luciCurrentPath.value = '/cgi-bin/luci/admin/'
    lastLuciPathType.value = socks5 ? 'tunnel' : 'lan'
    luciIframeKey.value++
    lastLuciLoadAt.value = Date.now()
    localStorage.setItem('lastLuciRouterIp', r.ip)
  }
  catch (e: any) {
    showSnack(showDebug.value ? String(e) : ttx('routerConnectFailed', { ip: r.ip }), 'error', 3500)
    proxyUrl.value = ''
  }
  luciLoading.value = false
}

const LUCI_AUTO_RELOGIN_MS = 60_000

// Re-entering the router tab after an idle period: luciProxyStart always
// re-authenticates now, so re-login and reload the last page in place
// (without flashing the spinner) to replace a stale LuCI login screen.
async function reloginLuciSession() {
  const r = currentLuciRouter.value
  if (!r || luciLoading.value)
    return
  luciLoading.value = true
  try {
    const socks5 = getSocks5Proxy()
    const routerId = luciRouterId(r)
    proxyUrl.value = await luciProxyStart(routerId, r.ip, r.username, r.password, socks5 || null)
    lastLuciPathType.value = socks5 ? 'tunnel' : 'lan'
    const path = await luciGetLastPath(routerId).catch(() => luciCurrentPath.value || '/cgi-bin/luci/admin/')
    luciCurrentPath.value = path
    luciIframeSrc.value = buildLuciIframeUrl(path, routerId)
    luciIframeKey.value++
    lastLuciLoadAt.value = Date.now()
  }
  catch { /* keep the current iframe; proxy_request re-logs in on demand */ }
  luciLoading.value = false
}

async function stopLuciProxyFn() {
  try { await luciProxyStop() }
  catch { /* */ }
  proxyUrl.value = ''
}

async function refreshLuciIframe() {
  const r = currentLuciRouter.value
  if (!r)
    return
  luciLoading.value = true
  luciIframeSrc.value = '' // hide iframe immediately, show spinner during restart
  try {
    const socks5 = getSocks5Proxy()
    const routerId = luciRouterId(r)
    const prevPath = await luciGetLastPath(routerId).catch(() => '/cgi-bin/luci/admin/')
    const url = await luciProxyStart(routerId, r.ip, r.username, r.password, socks5 || null)
    proxyUrl.value = url
    luciCurrentPath.value = prevPath
    luciIframeSrc.value = buildLuciIframeUrl(prevPath, routerId)
    lastLuciPathType.value = socks5 ? 'tunnel' : 'lan'
    luciIframeKey.value++
    lastLuciLoadAt.value = Date.now()
    localStorage.setItem('lastLuciRouterIp', r.ip)
  }
  catch (e: any) {
    // Keep the previous proxy URL so the page stays usable; the proxy
    // re-authenticates on demand once the router is reachable again.
    showSnack(showDebug.value ? String(e) : ttx('routerConnectFailed', { ip: r.ip }), 'error', 3500)
  }
  luciLoading.value = false
}

function deleteLuciRouter(idx: number, e: MouseEvent) {
  e.stopPropagation()
  const wasCurrent = idx === luciIdx.value
  luciRouters.value.splice(idx, 1)
  const lines = luciRouters.value.map(r => `[[router]]
name = "${r.name}"
ip = "${r.ip}"
username = "${r.username}"
password = "${r.password}"${r.rtoken ? `\nrtoken = "${r.rtoken}"` : ''}
`)
  luciToml.value = lines.join('\n')
  saveLuciConfigSilent()
  if (wasCurrent) {
    proxyUrl.value = ''
    luciIframeSrc.value = ''
    if (luciRouters.value.length > 0) {
      luciIdx.value = Math.min(idx, luciRouters.value.length - 1)
      startLuciProxy(luciRouters.value[luciIdx.value])
    }
    else {
      luciIdx.value = -1
    }
  }
  else if (idx < luciIdx.value) {
    luciIdx.value--
  }
}

function saveLuciConfigSilent() {
  localStorage.setItem('luciRoutersToml', luciToml.value)
  loadLuciConfig()
}

async function switchLuciRouter(idx: number) {
  luciIdx.value = idx; showLuciMenu.value = false
  const r = luciRouters.value[idx]
  if (r)
    await startLuciProxy(r)
}

function openLuciEditorFn() {
  luciToml.value = localStorage.getItem('luciRoutersToml') || ''
  showLuciEditor.value = true
  showLuciMenu.value = false
}
function saveLuciConfig() {
  localStorage.setItem('luciRoutersToml', luciToml.value)
  loadLuciConfig()
  showLuciEditor.value = false
  showSnack(tt('configSaved'))
  const cur = luciRouters.value[luciIdx.value] || luciRouters.value[0]
  if (cur) {
    const idx = luciRouters.value.findIndex(r => r.ip === cur.ip)
    luciIdx.value = idx >= 0 ? idx : 0
    startLuciProxy(luciRouters.value[luciIdx.value])
  }
}

function onLuciDocClick(e: MouseEvent) {
  const t = e.target as HTMLElement
  if (!t.closest('.md-switch-menu') && !t.closest('.md-switch-btn'))
    showLuciMenu.value = false
}

// ==================== Help Dialog ====================
const showHelpDlg = ref(false)
const showAboutDlg = ref(false)
const ABOUT_EASYTIER_URL = 'https://github.com/EasyTier/EasyTier'
const ABOUT_WOLPLUS_URL = 'https://github.com/animegasan/luci-app-wolplus'
const ABOUT_THIS_URL = 'https://github.com/lymwhen/EasyTier'
const ABOUT_WOLPLUS_DEP_URL = 'https://github.com/lymwhen/luci-app-wolplus'
const ABOUT_DEPS_RELEASE_URL = 'https://github.com/lymwhen/luci-app-wolplus/releases/latest'
const ABOUT_APP_RELEASE_URL = 'https://github.com/lymwhen/EasyTier/releases/latest'
const ABOUT_README_URL = 'https://github.com/lymwhen/luci-app-wolplus#%E5%9B%9B%E5%AE%89%E8%A3%85'
const ABOUT_EASYTIER_SITE_URL = 'https://easytier.cn'
const ABOUT_ASSISTANT_URL = 'https://easytier.cn/assistant/'

async function openHelpUrl(url: string) {
  try {
    await openUrl(url)
  }
  catch {
    window.open(url, '_system')
  }
}

const HELP_CFG_WOL = `[[device]]
name = "My PC"
mac = "AA:BB:CC:DD:EE:FF"
ip = "192.168.1.100"
interface = "br-lan"
router_ip = "192.168.1.1"
agent_port = 32249
token = "pc-agent-token"
rdp_user = "your-windows-user"
rdp_password = "your-windows-password"
commands = [
  { name = "Ping", command = "ping -n 4 127.0.0.1", mode = "INSTANT" },
  { name = "Nginx", command = "D:\\tools\\nginx\\nginx.exe", mode = "LONG_RUNNING" },
  { name = "Orca", command = "C:\\Users\\me\\AppData\\Local\\Programs\\orca\\Orca.exe", mode = "INTERACTIVE" },
]`

const HELP_CFG_LUCI = `[[router]]
name = "Home Router"
ip = "192.168.1.1"
username = "root"
password = ""
rtoken = "app-api-token"`


// Copy-paste catalogue for the command panel, one group per command kind.
const HELP_CMD_SAMPLES = `commands = [
  # --- instant: returns a readable log ---
  { name = "Ping", command = "ping -n 4 127.0.0.1", mode = "INSTANT" },
  { name = "IP config", command = "ipconfig /all", mode = "INSTANT" },
  { name = "Emby status", command = "sc query Emby", mode = "INSTANT" },
  { name = "Start Emby", command = "net start Emby", mode = "INSTANT" },
  { name = "Processes", command = "tasklist", mode = "INSTANT" },

  # --- service: detached, survives the agent, listed in the task ledger ---
  { name = "Nginx", command = "D:\\\\tools\\\\nginx\\\\nginx.exe", mode = "LONG_RUNNING" },
  { name = "Emby server", command = "C:\\\\emby\\\\EmbyServer.exe -nointeractive", mode = "LONG_RUNNING" },

  # --- desktop app: requires rdp_user, opens inside that user desktop session ---
  { name = "Orca", command = "C:\\\\Users\\\\me\\\\AppData\\\\Local\\\\Programs\\\\orca\\\\Orca.exe", mode = "INTERACTIVE" },
  { name = "VS Code", command = "\"C:\\\\Program Files\\\\Microsoft VS Code\\\\Code.exe\"", mode = "INTERACTIVE" },
]`

// Help content lives here as data so the dialog stays a chip + accordion layout.
// Text is user-facing only: entry points and behaviour, never internal file names.
type HL = [string, string]
interface HelpDocCard {
  id: string
  title: HL
  sub?: HL
  badge?: string
  adv?: boolean
  items?: { l: HL, t: HL }[]
  codes?: string[]
  warn?: { l: HL, t: HL, codes?: string[] }
  catalogue?: boolean
  cfg?: 'wol' | 'luci'
  links?: { label: HL, url: string }[]
}
interface HelpDocTab { id: string, tab: HL, tip: HL, cards: HelpDocCard[] }

const HELP_DOC: HelpDocTab[] = [
  {
    id: 'pc',
    tab: ['PC', '电脑'],
    tip: ['Everything on this page hinges on "online": the app must reach the agent on the PC and get a 200. Wake goes through the router, everything else straight to the agent.', '本页一切以「在线」为前提：能连上电脑代理并拿到 200 才算在线。开机走路由器，其余直连电脑代理。'],
    cards: [
      {
        id: 'pc_power',
        title: ['Wake / shut down', '开机与关机'],
        sub: ['Magic packet via the router, shutdown via the agent, both confirmed', '经路由器发魔术包开机，经代理关机，均需二次确认'],
        items: [
          { l: ['Entry', '入口'], t: ['The power buttons on the right of each card; shutdown is the red one.', '卡片右侧的电源按钮，关机为红色按钮。'] },
          { l: ['How', '机制'], t: ['Wake sends an etherwake magic packet from the router and only needs the router token; shutdown asks the agent and needs the matching PC token - without one the shutdown button stays grey.', '开机由路由器代发魔术包，只需要路由器令牌；关机由代理执行（5 秒后生效且不可取消），需要与该电脑一致的代理令牌，未配置时关机按钮为灰色。'] },
          { l: ['Status', '状态'], t: ['Amber pulse = waking (up to 150 s), red pulse = shutting down (up to 150 s), green dot = online and controllable.', '橙闪=开机中（最多 150 秒），红闪=关机中（最多 150 秒），绿点=在线且可控。'] },
          { l: ['If nothing happens', '没反应时'], t: ['Check Wake-on-LAN in BIOS/UEFI, and whether the PC sits on another VLAN that never receives the broadcast.', '检查 BIOS/UEFI 是否开启网卡唤醒，以及电脑是否在其他 VLAN 收不到广播。'] },
        ],
      },
      {
        id: 'pc_perf',
        title: ['Performance', '性能监控'],
        sub: ['Live CPU / memory / GPU / disk / NIC charts', 'CPU / 内存 / GPU / 磁盘 / 网卡实时曲线'],
        items: [
          { l: ['Entry', '入口'], t: ['Expand the card and pick Performance; it shares the area with the command list.', '展开卡片后选「性能」，与「命令」共用展开区。'] },
          { l: ['Refresh', '刷新'], t: ['Every 10 seconds, keeping history for the trend lines; the polling pauses whenever the panel is collapsed.', '每 10 秒一次并保留历史形成趋势；收起面板即停止轮询。'] },
          { l: ['Needs', '前提'], t: ['The agent must be online with a matching token — otherwise the chart area stays empty.', '代理需在线且令牌正确，否则图表区无数据。'] },
        ],
      },
      {
        id: 'pc_cmd_instant',
        title: ['Instant commands', '即时类命令'],
        badge: 'INSTANT',
        sub: ['Check a state or read an output; it ends by itself', '查状态、看输出，执行完立刻结束'],
        items: [
          { l: ['Flow', '机制'], t: ['Polls every second, then a sheet with stdout / stderr and a copy button.', '每秒轮询一次，结束后在弹层展示 stdout / stderr 并可复制。'] },
          { l: ['Limits', '超时'], t: ['The agent kills the whole process tree after 15 s; the app stops polling after 30 s.', '代理侧 15 秒强杀整棵进程树；App 侧最多轮询 30 秒。'] },
          { l: ['Examples', '示例'], t: ['', ''] },
        ],
        codes: ['ping -n 4 127.0.0.1', 'sc query Emby', 'net start Emby'],
      },
      {
        id: 'pc_cmd_service',
        title: ['Service commands', '服务类命令'],
        badge: 'LONG_RUNNING',
        sub: ['A daemon that outlives the agent', '常驻后台，脱离父进程独立运行'],
        items: [
          { l: ['Flow', '机制'], t: ['Started detached: it keeps running after the agent and the logon session are gone.', '以脱离父进程方式启动，代理与登录会话退出后依然存活。'] },
          { l: ['Confirm', '确认'], t: ['A 5 second silent check decides success; the process then appears in the task ledger where you can stop it.', '由 5 秒静默校验判定成功；进程随后出现在后台任务台账中，可随时停止。'] },
          { l: ['Examples', '示例'], t: ['', ''] },
        ],
        codes: ['nginx', 'embyserver'],
      },
      {
        id: 'pc_cmd_gui',
        title: ['Desktop app commands', '应用类命令'],
        badge: 'GUI',
        sub: ['Has a window and needs a logged-on user', '带图形界面，需要用户已登录'],
        items: [
          { l: ['Why', '前提'], t: ['The agent runs as a service in session 0, where a window has no desktop. It copies the logged-on user token and starts the process inside that session, so the window lands on the desktop.', '代理是 Session 0 里的服务，图形界面没有可绘制的桌面。它会复制该用户的登录令牌并在其会话里起进程，窗口直接出现在桌面上。'] },
          { l: ['Mode', '用法'], t: ['Pick App as the execution mode and put the full exe path in the command field, arguments allowed - App commands need rdp_user on the device and open inside that user desktop session. Tick Create session when the PC may be unattended.', '执行模式选「应用」，命令栏填 exe 完整路径（可带参数）；应用类命令要求设备已配置 rdp_user，应用会开在该用户的桌面会话里，未配置时无法执行。电脑可能无人登录时，再勾选「创建会话」。'] },
          { l: ['Environment', '环境变量'], t: ['The process gets the environment a real logon builds: machine plus user PATH from the registry, that user USERPROFILE / APPDATA / LOCALAPPDATA / TEMP, and medium integrity - like a double-click.', '进程拿到与登录一致的环境：注册表里的机器 + 用户 PATH、该用户的 USERPROFILE / APPDATA / LOCALAPPDATA / TEMP，以及中等完整性级别，与双击打开一致。'] },
          { l: ['Ledger', '台账'], t: ['The launch is recorded as a process tree, so it keeps showing under Background tasks until it exits, and the whole tree can be stopped from there.', '应用以命令树记账，退出前会一直出现在「后台任务」里，可整棵停止。'] },
          { l: ['Quoting', '路径引号'], t: ['Quote only the executable and write the arguments outside the quotes. Wrapping the whole line makes cmd look for one impossibly long file name and it reports is not recognized; an argument that itself contains spaces gets its own quotes.', '只给可执行文件加引号，参数写在引号外面。把整条命令一起包住，cmd 会当成一个超长文件名去找，直接报 is not recognized；参数本身含空格时，那个参数再单独加引号。'] },
          { l: ['Batch rules', '批处理语义'], t: ['Every command is written into a temporary .bat and run by cmd, so the batch operators all work: & chains commands, | pipes, > redirects, ^ escapes - that is how the explorer restart sample runs two commands at once. A literal percent sign must be written as %%.', '所有命令都是写进临时 .bat 交给 cmd 执行，因此批处理规则同样成立：& 串联命令、| 管道、> 重定向、^ 转义 ——「重启资源管理器」正是靠 & 一次跑两条命令。要输出字面的百分号，需要写成 %%。'] },
          { l: ['Variables', '变量展开'], t: ['In App mode the process inherits that user logon environment, so %LOCALAPPDATA% expands to the user own directory and quoting the whole expanded path is fine. Instant and service commands run in the service account environment, where the same variable points at LocalSystem - use an absolute path there.', '「应用」模式的进程继承该用户的登录环境，%LOCALAPPDATA% 会展开成该用户自己的目录，因此把展开后的完整路径整体加引号是可行的。即时与服务模式跑在服务的账户环境里，同一个变量指向的是系统账户目录，那种场景建议直接写绝对路径。'] },
          { l: ['Needs', '依赖'], t: ['That user needs a session already - logged in physically or brought up with the Session button. Windows Home ships no RDP server, so no remote session there.', '需要该用户已有会话：已物理登录，或先用「会话」按钮拉起。Windows Home 无 RDP 服务端，无法远程建会话。'] },
        ],
        codes: [
          '"C:\\Program Files\\Microsoft VS Code\\Code.exe" --folder "D:\\my project"',
          '"%LOCALAPPDATA%\\Programs\\orca\\Orca.exe"',
        ],
        warn: {
          l: ['Did the window really appear?', '怎么确认真的起来了？'],
          t: ['A green result means the process was created inside that session and survived the first seconds. Exit code 3 is normal: a single-instance app hands the request to the running instance and raises its window.', '绿色结果代表进程已在该会话中创建并活过最初几秒。退出码 3 属正常：单实例程序会把请求转交给已运行的实例并唤起它的窗口。'],
          codes: ['taskkill /IM Orca.exe /F'],
        },
      },
      {
        id: 'pc_session',
        title: ['Desktop session', '创建会话'],
        sub: ['Bring up a user session when nobody is logged in', '在无人登录时把用户会话拉起来'],
        items: [
          { l: ['Entry', '入口'], t: ['The session button at the bottom of the expanded command panel.', '展开「命令」面板底部的「会话」。'] },
          { l: ['Requires', '前置'], t: ['rdp_user names the Windows account whose session is brought up; commands ticking "requires user session" are blocked in their confirmation until it is set.', '设备须先配置 rdp_user，它就是要拉起会话的 Windows 账号；勾选「需要用户会话」的命令同样强制要求，未配置时执行确认会禁用执行。'] },
          { l: ['How', '机制'], t: ['The router performs a silent RDP login on your behalf: NLA stays enabled and the PC needs no change at all.', '由路由器发起一次静默 RDP 登录：NLA 全程保留，电脑侧零改动。'] },
          { l: ['The dialog', '确认框'], t: ['On a single-session machine the other user gets disconnected while their processes keep running; multi-session setups are unaffected.', '单会话主机会断开对方会话（其进程继续运行）；多会话环境互不影响。'] },
          { l: ['Order', '顺序'], t: ['Cold machine: wake → wait until online → session → desktop app. Remote Desktop must be enabled; Windows Home has no RDP server.', '冷启动：开机 → 等在线 → 会话 → 再起应用。前提是本机已开启远程桌面，Windows Home 无服务端不可用。'] },
        ],
      },
      {
        id: 'pc_ledger',
        title: ['Background tasks', '后台任务台账'],
        sub: ['Only the service daemons you started, and you can stop them', '只列服务类命令拉起的常驻进程，可随时停止'],
        items: [
          { l: ['Scope', '范围'], t: ['Every still-running process, without any limit on the count; instant commands appear while they run too.', '只记录仍在运行的进程，数量不设上限；即时命令在执行期间同样可见。'] },
          { l: ['Lifetime', '生命周期'], t: ['Kept in memory: an agent or PC restart clears the list, and a process that exited on its own disappears at once.', '台账在内存中：代理或电脑重启即清零，进程自然退出也会立即消失。'] },
        ],
      },
      {
        id: 'pc_manage',
        title: ['Command list', '命令清单管理'],
        sub: ['Add, edit, reorder, hold arrows to move across pages', '增删改 · 拖动排序 · 悬停箭头跨页'],
        items: [
          { l: ['Entry', '入口'], t: ['Expand the card, then the manage-commands button at the bottom.', '展开卡片后，点底部的「管理命令」。'] },
          { l: ['Per device', '按设备'], t: ['Each machine keeps its own list, so services and paths never mix between PCs.', '每台电脑各自维护一份清单，服务名与路径不会在设备之间串用。'] },
          { l: ['Rules', '规则'], t: ['Drag to reorder, five entries per page with looping arrows; saving is blocked while the name or the command is empty; tapping an entry loads it back into the form for editing.', '可拖动排序，每页 5 条且首尾循环；点击条目回填表单进行修改；名称或命令为空时不允许保存。'] },
        ],
        catalogue: true,
      },
      {
        id: 'pc_fields',
        adv: true,
        title: ['Device fields', '设备字段说明'],
        sub: ['Edited from the settings button at the top-right of the PC page', '在「电脑」页右上角的配置入口里填写'],
        items: [
          { l: ['mac', 'mac'], t: ['Required — the network card the magic packet targets; an entry without it is skipped.', '必填 —— 魔术包目标网卡，缺失时该条设备被忽略。'] },
          { l: ['ip · agent_port', 'ip · agent_port'], t: ['Where the agent is reached for status, performance, shutdown and commands; the port defaults to 32249.', '访问电脑代理的地址与端口，默认 32249，状态、性能、关机、命令都走它。'] },
          { l: ['interface · router_ip', 'interface · router_ip'], t: ['Which router interface sends the packet and which router owns this machine.', '发唤醒包的网口，以及这台电脑归属哪台路由器。'] },
          { l: ['token', 'token'], t: ['Must equal the token in the agent configuration on the PC. Only shutdown, performance, commands and session state need it - the status check is public, so a device without a token still shows as online (and its shutdown button is greyed out).', '需与电脑代理配置文件里的 token 完全一致。只有关机、性能、命令、会话态需要它；状态查询免鉴权，因此留空也能看到在线，只是关机按钮为灰色。'] },
          { l: ['rdp_user · rdp_password', 'rdp_user · rdp_password'], t: ['The Windows credentials used when creating a session. App commands require rdp_user - without it the run confirmation blocks the command.', '创建会话时登录桌面所用的 Windows 凭据；「应用」类命令必须配置 rdp_user，未配置时确认弹窗会禁用执行。'] },
        ],
        cfg: 'wol',
      },
      {
        id: 'pc_faq',
        adv: true,
        title: ['PC page issues', '电脑页常见问题'],
        items: [
          { l: ['Authentication failed', '提示认证失败'], t: ['The two tokens differ — compare the device token with the agent configuration on the PC.', '两端 token 不一致，请比对设备配置里的令牌与电脑代理配置文件。'] },
          { l: ['Offline although powered on', '明明开着却显示离线'], t: ['Wrong ip, port blocked by the Windows firewall, or the agent service is not running.', 'ip 填错、防火墙拦了 32249，或代理服务未运行。'] },
          { l: ['Commands greyed out', '命令置灰'], t: ['The machine is offline by design; wake it first.', '设计上离线就不可点，先开机。'] },
          { l: ['Cancel during a command', '执行中点了取消'], t: ['Only polling stops; the command keeps running on the PC.', '只中断轮询，电脑上的执行继续。'] },
        ],
      },
    ],
  },
  {
    id: 'router',
    tab: ['Router', '路由器'],
    tip: ['This page opens the router admin inside the app, and its settings are what make waking and session creation possible on the PC page.', '本页在 App 内直接打开路由器后台；电脑页的开机与创建会话能力，来自本页的配置。'],
    cards: [
      {
        id: 'rt_panel',
        title: ['Router admin', '在 App 内管理路由器'],
        sub: ['Auto login · multi-router · position memory', '自动登录 · 多路由器 · 位置记忆'],
        items: [
          { l: ['Login', '自动登录'], t: ['Saved credentials log you in automatically; browsing position is restored after a refresh.', '使用保存的账号自动完成登录，刷新后回到上次浏览位置。'] },
          { l: ['Several routers', '多台路由器'], t: ['Switch at the top of the page; each PC points at one of them.', '页面顶部切换；每台电脑各自指明归属的路由器。'] },
          { l: ['Over the tunnel', '隧道访问'], t: ['Remote management needs the meshing connection plus the SOCKS5 proxy setting on the network side.', '异地管理需要先连上组网，并且组网配置里启用了 SOCKS5 代理。'] },
        ],
      },
      {
        id: 'rt_token',
        title: ['Router token', '路由器令牌'],
        sub: ['One string on each side', '两端各填同一个字符串'],
        items: [
          { l: ['On the router', '路由器侧'], t: ['Services → Wake on LAN → the App API token card.', '服务 → 网络唤醒 → App API 令牌 卡片。'] },
          { l: ['In the app', 'App 侧'], t: ['The rtoken field of that router in the settings at the top-right of this page.', '本页右上角配置入口中该路由器的 rtoken 字段。'] },
          { l: ['If they differ', '不一致时'], t: ['Wake and session creation fail with an authentication error; nothing degrades to anonymous access.', '开机与创建会话都会报认证失败，且不会退化为匿名访问。'] },
        ],
      },
      {
        id: 'rt_fields',
        adv: true,
        title: ['Router fields', '路由器字段说明'],
        cfg: 'luci',
        items: [
          { l: ['ip', 'ip'], t: ['LAN address of the router.', '路由器的局域网地址。'] },
          { l: ['username · password', 'username · password'], t: ['Admin credentials, used for the embedded panel.', '后台账号密码，用于内嵌管理页面。'] },
          { l: ['rtoken', 'rtoken'], t: ['The token guarding wake and session requests.', '保护开机与创建会话请求的令牌。'] },
        ],
      },
      {
        id: 'rt_faq',
        adv: true,
        title: ['Router page issues', '路由器页常见问题'],
        items: [
          { l: ['Blank panel', '页面空白'], t: ['Check the address and credentials, and whether the tunnel actually reaches the router.', '确认地址与账号，以及隧道是否真的通到路由器。'] },
          { l: ['Asked to log in again', '反复要求登录'], t: ['The admin session timed out; reopen the page.', '后台会话超时，重新进入本页即可。'] },
        ],
      },
    ],
  },
  {
    id: 'net',
    tab: ['Network', '组网'],
    tip: ['The meshing engine is the official EasyTier, kept in sync on purpose — read its fields on the official site or generate a config with the online assistant.', '组网内核就是官方 EasyTier，本应用刻意保持同步；字段说明请看官网，或直接用在线配置助手生成配置。'],
    cards: [
      {
        id: 'net_use',
        title: ['Connect and switch', '连接与切换'],
        sub: ['P2P first, relay as fallback', '优先直连，自动中继回退'],
        items: [
          { l: ['Entry', '入口'], t: ['Each profile is edited and started from this page; several profiles can coexist.', '本页管理多份网络配置，可随时切换。'] },
          { l: ['Quality', '质量'], t: ['Latency, packet loss and bandwidth are charted and colour-coded; peer entries show P2P or relay.', '延迟、丢包与带宽实时成图并按颜色分级，节点条目标出直连或中继。'] },
          { l: ['Where to learn more', '延伸阅读'], t: ['Field meanings, listeners, subnet proxy and exit node are documented by the official site and the assistant below.', '字段含义、监听、子网代理、出口节点等请见下方的官网与在线助手。'] },
        ],
        links: [
          { label: ['Official docs', '官方文档'], url: ABOUT_EASYTIER_SITE_URL },
          { label: ['Config assistant', '在线配置助手'], url: ABOUT_ASSISTANT_URL },
        ],
      },
      {
        id: 'net_socks',
        title: ['The one local requirement', '本项目唯一要求'],
        sub: ['A SOCKS5 proxy so the other pages work over the tunnel', '必须启用 SOCKS5 代理，否则另两页在隧道下失效'],
        items: [
          { l: ['Why', '原因'], t: ['App traffic bypasses the VPN on purpose, so the router and PC addresses are reached through this proxy.', 'App 流量有意绕开自身 VPN，路由器与电脑地址靠该代理送达。'] },
          { l: ['What to add', '需要添加'], t: ['One line in the network config; the port is yours to choose as long as both sides match.', '在组网配置里加一行即可，端口自定但两端要一致。'] },
          { l: ['Symptom', '典型症状'], t: ['The tunnel looks connected while every PC and router request fails.', '组网显示已连接，但电脑页与路由器页全都连不上。'] },
        ],
        codes: ['socks5_proxy = "socks5://0.0.0.0:32259'],
      },
      {
        id: 'net_faq',
        adv: true,
        title: ['Network issues', '组网常见问题'],
        items: [
          { l: ['Relay only', '一直走中继'], t: ['Usually NAT or firewall traversal; try another protocol or a nearer peer.', '多为 NAT 或穿透问题，可换协议或更近的节点。'] },
          { l: ['No address', '拿不到地址'], t: ['Check the network name and secret against the other side.', '确认网络名与密钥与对端一致。'] },
        ],
      },
    ],
  },
  {
    id: 'app',
    tab: ['Settings', '设置'],
    tip: ['Everything the app stores is local, and this page is where you move it between devices.', '本应用的所有配置都存在本机，本页负责在设备之间搬运。'],
    cards: [
      {
        id: 'set_backup',
        title: ['Export and import', '导出与导入'],
        sub: ['One string carries everything', '一条字符串带走全部配置'],
        items: [
          { l: ['Contains', '内容'], t: ['PCs with their command lists, routers with tokens and credentials, and every network profile.', '电脑设备（含各自的命令清单）、路由器（含令牌与凭据）、以及全部组网配置。'] },
          { l: ['Behaviour', '行为'], t: ['Export writes one string to the clipboard; import reads it back and replaces everything after a confirmation.', '导出写入剪贴板；导入读回后整体覆盖，操作前有二次确认。'] },
          { l: ['Careful', '注意'], t: ['The string holds passwords and tokens in clear text — never paste it into a chat, and clear the clipboard afterwards.', '字符串明文含密码与令牌，不要粘到群聊或云笔记，用完清掉剪贴板。'] },
        ],
      },
      {
        id: 'set_look',
        title: ['Look and behaviour', '外观与行为'],
        sub: ['Theme · language · start page · debug', '主题 · 语言 · 默认首页 · 调试'],
        items: [
          { l: ['Theme', '主题'], t: ['Light, dark or follow the system; dark uses a true black surface and the status bar follows.', '浅色 / 深色 / 跟随系统，深色为纯黑并联动状态栏颜色。'] },
          { l: ['Language', '语言'], t: ['Switches the whole interface instantly.', '切换后全部界面即时生效。'] },
          { l: ['Start page', '默认首页'], t: ['Choose which of the four pages opens first; debug mode adds the request log used when reporting an issue.', '指定启动页；调试模式会输出请求日志，便于反馈问题。'] },
        ],
      },
      {
        id: 'set_perm',
        title: ['Permissions', '首次运行的权限'],
        sub: ['Android needs three grants', 'Android 需要三项授权'],
        items: [
          { l: ['Local network', '本地网络'], t: ['Reach LAN addresses directly; without it status, commands and the router panel all fail while the tunnel still looks fine.', '访问局域网地址。不给就会出现组网看着正常、但状态/命令/后台全失败。'] },
          { l: ['Notifications', '通知'], t: ['Keep the meshing service alive and provide the quick-settings tile.', '保持组网服务常驻，并提供快捷设置磁贴。'] },
          { l: ['VPN', 'VPN'], t: ['Owned by EasyTier, asked once per connect.', '由 EasyTier 发起，每次连接时授权一次。'] },
          { l: ['Desktop', '桌面端'], t: ['No extra permission; the app only makes outbound requests.', '无需额外权限，只发起对外请求。'] },
        ],
      },
      {
        id: 'set_sec',
        title: ['Security', '安全与隐私'],
        sub: ['Nothing leaves the device on its own', '不会主动上传任何东西'],
        items: [
          { l: ['Local only', '只在本地'], t: ['Credentials and configs stay on this device; there is no telemetry and no cloud sync.', '凭据与配置全部留在本机，无统计上报、无云同步。'] },
          { l: ['Token equals access', '令牌即权限'], t: ['Holding the agent token means the holder can shut the PC down and run your commands; holding the router token means waking machines and creating sessions.', '持有代理令牌即可关机并执行你的命令；持有路由器令牌即可唤醒电脑、创建会话。'] },
          { l: ['No filter', '不做过滤'], t: ['Commands run exactly as written, so keep destructive ones out of the list and probe read-only first.', '命令按原样执行，破坏性命令不要入清单，先用只读命令试探。'] },
          { l: ['Plain HTTP', '明文传输'], t: ['Both agents speak HTTP without TLS on purpose — stay inside the LAN or the tunnel and never forward the ports.', '两端接口是刻意不加密的 HTTP，请只在内网或隧道内使用，勿映射到公网。'] },
        ],
      },
      {
        id: 'set_update',
        title: ['Update first', '遇到问题先升级'],
        sub: ['Router, agent and app evolve together', '路由器插件、电脑代理与 App 同步演进'],
        items: [
          { l: ['Why', '原因'], t: ['An older piece may simply lack the endpoint or still use a renamed option, which looks like a failure of the feature.', '较旧的组件可能还没有对应接口，或仍在用改名前的配置项，表现就是功能不可用。'] },
          { l: ['Do', '做法'], t: ['Update the router plugin, replace the PC agent and restart its service, then install the newest app — and retry.', '升级路由器 ipk、替换电脑代理并重启服务、再安装最新 App，然后重新验证。'] },
        ],
        links: [
          { label: ['Dependency releases', '依赖组件下载'], url: ABOUT_DEPS_RELEASE_URL },
          { label: ['Install guide', '安装步骤'], url: ABOUT_README_URL },
          { label: ['App releases', 'App 更新与更新日志'], url: ABOUT_APP_RELEASE_URL },
        ],
      },
    ],
  },
]

const helpTab = ref('pc')
const helpOpen = reactive<Record<string, boolean>>({})
const hl = (p?: HL) => (!p ? '' : (locale.value === 'cn' ? p[1] : p[0]))
const helpCardsOf = (id: string) => HELP_DOC.find(x => x.id === id)?.cards ?? []
const helpTipOf = (id: string) => hl(HELP_DOC.find(x => x.id === id)?.tip)
const helpCfgOf = (c: HelpDocCard) => (c.cfg === 'luci' ? HELP_CFG_LUCI : HELP_CFG_WOL)
function toggleHelpCard(id: string) {
  helpOpen[id] = !helpOpen[id]
}

// Folding state is not remembered: every card starts collapsed next time.
watch(showHelpDlg, (v) => {
  if (!v) {
    for (const k of Object.keys(helpOpen))
      delete helpOpen[k]
  }
})

const copiedIdx = ref<string | number>('')
async function copyHelpCfg(text: string, idx: string | number) {
  try {
    await writeText(text)
    copiedIdx.value = idx
    setTimeout(() => { copiedIdx.value = -1 }, 2000)
  }
  catch {
    /* ignore */
  }
}

// ==================== Theme State Machine ====================
const themeMode = ref(localStorage.getItem('themeMode') || 'auto')

function applyTheme() {
  setTheme(resolveTheme(themeMode.value))
}

watch(themeMode, () => {
  localStorage.setItem('themeMode', themeMode.value)
  applyTheme()
})

// Follow system dark mode changes
if (typeof window !== 'undefined') {
  window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => {
    if (themeMode.value === 'auto')
      applyTheme()
  })
}

// ==================== One-Click Config (Export/Import) ====================
const showImportDlg = ref(false)
const showImportConfirm = ref(false)
const importText = ref('')
const importPendingData = ref<any>(null)
const importTextareaRef = ref<any>(null)
watch(showWolEditor, (v) => {
  if (v)
    nextTick(() => wolTextareaRef.value?.focus())
})
watch(showNetEditor, (v) => {
  if (v)
    nextTick(() => netTextareaRef.value?.focus())
})
watch(showImportDlg, (v) => {
  if (v)
    nextTick(() => importTextareaRef.value?.focus())
})

function toBase64Url(bytes: Uint8Array): string {
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_'
  let result = ''
  const len = bytes.length
  for (let i = 0; i < len; i += 3) {
    const b0 = bytes[i]; const b1 = i + 1 < len ? bytes[i + 1] : 0; const b2 = i + 2 < len ? bytes[i + 2] : 0
    result += chars[(b0 >> 2) & 0x3F]
    result += chars[((b0 & 0x3) << 4) | ((b1 >> 4) & 0xF)]
    if (i + 1 < len)
      result += chars[((b1 & 0xF) << 2) | ((b2 >> 6) & 0x3)]
    if (i + 2 < len)
      result += chars[b2 & 0x3F]
  }
  return result
}

function fromBase64Url(str: string): Uint8Array {
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_'
  const lookup = new Uint8Array(128)
  for (let i = 0; i < 64; i++) lookup[chars.charCodeAt(i)] = i
  const len = str.length
  const bytes = new Uint8Array(Math.floor(len * 3 / 4))
  let j = 0
  for (let i = 0; i < len; i += 4) {
    const c0 = lookup[str.charCodeAt(i)]; const c1 = i + 1 < len ? lookup[str.charCodeAt(i + 1)] : 0
    const c2 = i + 2 < len ? lookup[str.charCodeAt(i + 2)] : 0; const c3 = i + 3 < len ? lookup[str.charCodeAt(i + 3)] : 0
    bytes[j++] = (c0 << 2) | (c1 >> 4)
    if (i + 2 < len)
      bytes[j++] = ((c1 & 0xF) << 4) | (c2 >> 2)
    if (i + 3 < len)
      bytes[j++] = ((c2 & 0x3) << 6) | c3
  }
  return j < bytes.length ? bytes.slice(0, j) : bytes
}

async function compressDeflate(text: string): Promise<Uint8Array> {
  const blob = new Blob([text])
  const cs = new CompressionStream('deflate')
  const stream = blob.stream().pipeThrough(cs)
  const reader = stream.getReader()
  const chunks: Uint8Array[] = []
  while (true) {
    const { done, value } = await reader.read()
    if (done)
      break
    chunks.push(value)
  }
  const total = chunks.reduce((s, c) => s + c.length, 0)
  const result = new Uint8Array(total)
  let offset = 0
  for (const c of chunks) { result.set(c, offset); offset += c.length }
  return result
}

async function decompressDeflate(bytes: Uint8Array): Promise<string> {
  const blob = new Blob([bytes])
  const ds = new DecompressionStream('deflate')
  const stream = blob.stream().pipeThrough(ds)
  const reader = stream.getReader()
  const chunks: Uint8Array[] = []
  while (true) {
    const { done, value } = await reader.read()
    if (done)
      break
    chunks.push(value)
  }
  const total = chunks.reduce((s, c) => s + c.length, 0)
  const result = new Uint8Array(total)
  let offset = 0
  for (const c of chunks) { result.set(c, offset); offset += c.length }
  return new TextDecoder().decode(result)
}

async function decodeExportData(raw: string): Promise<any> {
  const trimmed = raw.trim()
  if (trimmed.startsWith('ETGC:2:')) {
    const bytes = fromBase64Url(trimmed.slice(7))
    const json = await decompressDeflate(bytes)
    return JSON.parse(json)
  }
  throw new Error('Invalid format')
}

async function doExport() {
  const nets: StoredNet[] = JSON.parse(localStorage.getItem('networkList') || '[]')
  const netTomls: string[] = []
  for (const n of nets) {
    if (n.rawToml) { netTomls.push(n.rawToml); continue }
    if (n.config) {
      try { netTomls.push(await parseNetworkConfig(n.config)) }
      catch { /* skip */ }
    }
  }
  const data = {
    v: 1,
    wol: wolToml.value,
    luci: luciToml.value,
    net: netTomls,
  }
  const json = JSON.stringify(data)
  const compressed = await compressDeflate(json)
  const encoded = `ETGC:2:${toBase64Url(compressed)}`
  try { await writeText(encoded) }
  catch { /* ignore */ }
  showSnack(tt('exportedToClipboard'))
}

function openImportDlg() {
  importText.value = ''
  showImportDlg.value = true
}

async function doImportFromClipboard() {
  const text = await readClipboard()
  if (!text) { showSnack(tt('clipboardEmpty')); return }
  importText.value = text
}

async function confirmImport() {
  let data: any
  try { data = await decodeExportData(importText.value) }
  catch { showSnack(tt('importFailed')); return }
  if (!data || typeof data.v !== 'number' || typeof data.wol !== 'string' || typeof data.luci !== 'string' || !Array.isArray(data.net) || !data.net.every((s: any) => typeof s === 'string')) {
    showSnack(tt('importFailed')); return
  }
  importPendingData.value = data
  showImportConfirm.value = true
}

async function executeImport() {
  const data = importPendingData.value
  if (!data)
    return
  showImportConfirm.value = false
  showImportDlg.value = false

  if (netRunning.value)
    await doDisconnect()

  localStorage.setItem('wolDevicesToml', data.wol)
  wolToml.value = data.wol
  loadWolConfig()

  localStorage.setItem('luciRoutersToml', data.luci)
  luciToml.value = data.luci
  loadLuciConfig()
  if (activeTab.value === 'luci' && luciRouters.value.length > 0) {
    luciIdx.value = 0
    startLuciProxy(luciRouters.value[0])
  }

  // Delete all old network instances
  const oldList: StoredNet[] = JSON.parse(localStorage.getItem('networkList') || '[]')
  for (const n of oldList) {
    try { await deleteNetworkInstance(n.config.instance_id) }
    catch { /* */ }
  }
  // Generate new network configs from TOML
  const newList: StoredNet[] = []
  for (const toml of data.net) {
    if (!toml.trim())
      continue
    try {
      const config = await generateNetworkConfig(toml)
      newList.push({ config, source: 'user', rawToml: toml })
    }
    catch { /* skip invalid */ }
  }
  localStorage.setItem('networkList', JSON.stringify(newList))
  loadNetworks()

  importPendingData.value = null
  showSnack(tt('importSuccess'))
}

function netName(): string { const n = currentNet.value; return n ? ((n.config as any).instance_name || n.config.network_name || tt('unnamed')) : tt('noNetwork') }

function growSheetTextarea(el: any) {
  if (!(el instanceof HTMLTextAreaElement))
    return
  el.style.height = 'auto'
  el.style.height = `${el.scrollHeight + 2}px`
}

const SHEET_DISMISS_MS = 220
const SHEET_SNAP_MS = 300

const SHEET_DRAG_INTERACTIVE = 'button, a, input, textarea, select, summary, label, pre, [role="button"], [role="tab"], [role="switch"], [contenteditable="true"], [data-no-drag]'
const SHEET_DRAG_CLAIM_PX = 8
/* 起点落在滚动容器里时多让一点行程，避免“刚想滚列表就掉抽屉” */
const SHEET_DRAG_HOST_PX = 14
const SHEET_DRAG_SLOP_PX = 10

// 命中链上最近的“自己会滚”的容器（含抽屉根本身，例如二次确认卡片 overflow:auto）
function sheetScrollHost(from: Element | null, root: HTMLElement): HTMLElement | null {
  let n = from as HTMLElement | null
  while (n) {
    if (n.scrollHeight > n.clientHeight + 1) {
      const oy = getComputedStyle(n).overflowY
      if (oy === 'auto' || oy === 'scroll')
        return n
    }
    if (n === root)
      return null
    n = n.parentElement
  }
  return null
}

/*
 * 抽屉下拉关闭：手柄仍是“保证可抓”的区域，其余面板区域（标题、正文、卡片
 * 间距、背景）统一委托给面板根节点。命中按钮/输入框/标签等自带交互的元素时
 * 完全不介入；命中滚动容器时，只有它停在顶部才接管，列表真滚起来立刻交还。
 */
const vSheetDrag = {
  mounted(el: HTMLElement, binding: { value?: { close?: () => void, canClose?: () => boolean } }) {
    const sheet = el.closest('.md-sheet, .cmd-confirm-card') as HTMLElement | null
    if (!sheet)
      return
    const handler = binding.value
    const seen = new WeakSet<PointerEvent>()
    const isClosable = () => !!handler?.close && (handler.canClose ? handler.canClose() : true)
    let pid = -1
    let startY = 0
    let startX = 0
    let dy = 0
    let pending = false
    let claimed = false
    let fromHandle = false
    let host: HTMLElement | null = null
    let lastY = 0
    let lastT = 0
    let velocity = 0
    let scrim: HTMLElement | null = null
    let scrimBase = 1

    const drop = () => {
      pending = false
      claimed = false
      host = null
      pid = -1
      sheet.classList.remove('sheet-dragging')
    }

    const onDown = (e: PointerEvent, handleZone: boolean) => {
      if (seen.has(e) || (e.pointerType === 'mouse' && e.button !== 0))
        return
      seen.add(e)
      const t = e.target as Element | null
      if (!handleZone && t?.closest(SHEET_DRAG_INTERACTIVE))
        return
      const h = sheetScrollHost(t, sheet)
      if (h && h.scrollTop > 0)
        return
      fromHandle = handleZone
      host = h
      pending = true
      claimed = false
      pid = e.pointerId
      startY = e.clientY
      startX = e.clientX
      dy = 0
      lastY = e.clientY
      lastT = e.timeStamp
      velocity = 0
      scrim = sheet.closest('.md-sheet-scrim, .cmd-confirm-scrim') as HTMLElement | null
      scrimBase = Math.max(sheet.offsetHeight, 1)
      sheet.style.transition = 'none'
      sheet.style.willChange = 'transform'
      if (scrim)
        scrim.style.transition = 'none'
      if (handleZone)
        e.preventDefault()
    }

    const claim = () => {
      claimed = true
      sheet.classList.add('sheet-dragging')
      if (pid >= 0 && sheet.setPointerCapture)
        sheet.setPointerCapture(pid)
    }

    const finish = (closing: boolean) => {
      const h = sheet.offsetHeight
      const moved = dy
      drop()
      if (closing) {
        sheet.style.transition = `transform ${SHEET_DISMISS_MS}ms cubic-bezier(0.4, 0, 1, 1)`
        sheet.style.transform = `translateY(${h + 24}px)`
        if (scrim) {
          scrim.style.transition = `opacity ${SHEET_DISMISS_MS}ms ease`
          scrim.style.opacity = '0'
        }
        setTimeout(() => handler?.close?.(), SHEET_DISMISS_MS)
      }
      else if (moved) {
        sheet.style.transition = `transform ${SHEET_SNAP_MS}ms cubic-bezier(0.05, 0.7, 0.1, 1)`
        sheet.style.transform = ''
        if (scrim) {
          scrim.style.transition = `opacity ${SHEET_SNAP_MS}ms ease`
          scrim.style.opacity = ''
        }
      }
      else {
        sheet.style.transition = ''
        if (scrim) {
          scrim.style.transition = ''
          scrim.style.opacity = ''
        }
      }
      setTimeout(() => {
        sheet.style.willChange = ''
        if (scrim)
          scrim.style.willChange = ''
        scrim = null
      }, SHEET_SNAP_MS)
    }

    const onMove = (e: PointerEvent) => {
      if (!pending || e.pointerId !== pid)
        return
      const rawY = e.clientY - startY
      const rawX = e.clientX - startX
      if (!claimed) {
        if (fromHandle) {
          if (Math.abs(rawY) < 1)
            return
          claim()
        }
        else {
          if (rawY < -SHEET_DRAG_SLOP_PX || Math.abs(rawX) > Math.abs(rawY) + SHEET_DRAG_SLOP_PX) {
            drop()
            return
          }
          if (rawY < (host ? SHEET_DRAG_HOST_PX : SHEET_DRAG_CLAIM_PX))
            return
          // 浏览器接管滚动时不会继续发 move（而是 pointercancel）：能走到这里
          // 说明顶部列表没有真的滚起来，此时接管成抽屉位移
          claim()
        }
      }
      if (host && host.scrollTop > 0) {
        finish(false)
        return
      }
      const moved = Math.max(0, rawY)
      // 可关闭的抽屉完全跟手；不可关闭的（命令执行过程）给出橡皮筋阻力后弹回
      dy = isClosable() ? moved : Math.min(moved * 0.35, 44)
      const dt = Math.max(1, e.timeStamp - lastT)
      velocity = (e.clientY - lastY) / dt * 1000
      lastY = e.clientY
      lastT = e.timeStamp
      sheet.style.transform = `translateY(${dy}px)`
      if (scrim)
        scrim.style.opacity = `${Math.max(0.45, 1 - (dy / scrimBase) * 0.55)}`
    }

    // 与 pointermove 双轨认领：不同 WebView 里 touchmove / pointermove 的先后
    // 顺序不一致，任一条先到都要能在滚动被浏览器接管前抢下手势
    const onTouchMove = (e: TouchEvent) => {
      if (!pending || fromHandle)
        return
      const t = e.touches[0]
      if (!t)
        return
      const rawY = t.clientY - startY
      const rawX = t.clientX - startX
      if (!claimed) {
        if (rawY < (host ? SHEET_DRAG_HOST_PX : SHEET_DRAG_CLAIM_PX))
          return
        if (Math.abs(rawX) > Math.abs(rawY) + SHEET_DRAG_SLOP_PX) {
          drop()
          return
        }
        claim()
      }
      if (e.cancelable)
        e.preventDefault()
    }

    const onUp = (e: PointerEvent) => {
      if (!pending || e.pointerId !== pid)
        return
      const h = sheet.offsetHeight
      finish(claimed && isClosable() && (dy > Math.min(120, h * 0.3) || velocity > 450))
    }

    const onCancel = () => {
      if (pending)
        finish(false)
    }

    sheet.addEventListener('pointerdown', (e: PointerEvent) => onDown(e, false))
    el.addEventListener('pointerdown', (e: PointerEvent) => onDown(e, true))
    sheet.addEventListener('pointermove', onMove)
    sheet.addEventListener('pointerup', onUp)
    sheet.addEventListener('pointercancel', onCancel)
    sheet.addEventListener('touchmove', onTouchMove, { passive: false, capture: true })
  },
}

/* Esc：按 z-index 从最上层往下关；执行流在进度段由 closeExecFlow 自行拒绝 */
function onSheetEsc(e: KeyboardEvent) {
  if (e.key !== 'Escape')
    return
  const closers: Array<{ isOpen: () => boolean, close: () => void }> = [
    { isOpen: () => actionConfirm.visible, close: () => closeActionConfirm() },
    { isOpen: () => execFlow.visible, close: () => closeExecFlow() },
    { isOpen: () => tasksSheet.visible, close: () => closeTasksSheet() },
    { isOpen: () => commandManager.visible, close: () => { commandManager.visible = false } },
    { isOpen: () => showImportConfirm.value, close: () => { showImportConfirm.value = false } },
    { isOpen: () => showDeleteConfirm.value, close: () => { showDeleteConfirm.value = false } },
    { isOpen: () => showImportDlg.value, close: () => { showImportDlg.value = false } },
    { isOpen: () => showHelpDlg.value, close: () => { showHelpDlg.value = false } },
    { isOpen: () => showAboutDlg.value, close: () => { showAboutDlg.value = false } },
    { isOpen: () => showLuciEditor.value, close: () => { showLuciEditor.value = false } },
    { isOpen: () => showNetEditor.value, close: () => { showNetEditor.value = false } },
    { isOpen: () => showWolEditor.value, close: () => { showWolEditor.value = false } },
  ]
  for (const c of closers) {
    if (c.isOpen()) {
      c.close()
      return
    }
  }
}

function onDocClick(e: MouseEvent) {
  const t = e.target as HTMLElement; if (!t.closest('.md-switch-menu') && !t.closest('.md-switch-btn'))
    showSwitchMenu.value = false
}

interface RouterTransferPayload {
  event: 'started' | 'progress' | 'finished' | 'failed'
  direction: 'upload' | 'download'
  path: string
  filename?: string | null
  error?: string | null
  transferred?: number | null
  content_length?: number | null
  duration_ms?: number | null
}

interface NativeTransferPayload {
  status: 'saved' | 'external-started' | 'failed'
  filename: string
  error?: string | null
}

const transferStates = new Map<string, { startedAt: number, lastShownAt: number, lastValue: number }>()

function formatTransferBytes(value?: number | null): string {
  if (!value || value <= 0)
    return ''
  const units = ['B', 'KB', 'MB', 'GB', 'TB']
  let size = value
  let unit = 0
  while (size >= 1024 && unit < units.length - 1) {
    size /= 1024
    unit++
  }
  return `${size >= 10 || unit === 0 ? size.toFixed(0) : size.toFixed(1)} ${units[unit]}`
}

function formatTransferDuration(ms?: number | null): string {
  if (!ms || ms < 1000)
    return locale.value === 'cn' ? '不到 1 秒' : '< 1s'
  const seconds = Math.round(ms / 1000)
  if (seconds < 60)
    return locale.value === 'cn' ? `${seconds} 秒` : `${seconds}s`
  const minutes = Math.floor(seconds / 60)
  const rest = seconds % 60
  return locale.value === 'cn' ? `${minutes} 分 ${rest} 秒` : `${minutes}m ${rest}s`
}

function transferName(payload: RouterTransferPayload | NativeTransferPayload): string {
  if (payload.filename)
    return payload.filename
  // Cache-busting queries (e.g. LuCI static assets ship "?h=<hash>") must not leak into the name.
  const base = 'path' in payload ? payload.path.split('?')[0].split('#')[0].split('/').pop() || '' : ''
  if (!base)
    return tt('transferUnknownFile')
  try {
    return decodeURIComponent(base)
  }
  catch {
    return base
  }
}

function transferAction(direction: 'upload' | 'download'): string {
  return tt(direction === 'upload' ? 'transferUpload' : 'transferDownload')
}

function transferError(error?: string | null): string {
  const raw = (error || '').trim()
  if (!raw)
    return tt('transferTimeout')
  if (/timed out|timeout/i.test(raw))
    return tt('transferTimeout')
  if (/no longer available/i.test(raw))
    return tt('transferUnavailable')
  const http = raw.match(/HTTP\s+(\d+)/i)
  if (http)
    return `${ttx('transferHttpError', { code: http[1] })} · ${raw.replace(/^.*?:\s*/, '')}`
  return raw
}

function handleRouterTransfer(payload: RouterTransferPayload) {
  const key = `${payload.direction}:${payload.path}`
  const name = transferName(payload)
  const action = transferAction(payload.direction)
  const now = Date.now()

  if (payload.event === 'started') {
    const state = transferStates.get(key)
    if (state && now - state.startedAt < 1000)
      return
    transferStates.set(key, { startedAt: now, lastShownAt: now, lastValue: 0 })
    const size = formatTransferBytes(payload.content_length)
    showSnack(ttx('transferStart', { action, name: size ? `${name} · ${size}` : name }), 'progress', 3500)
    return
  }

  if (payload.event === 'progress') {
    const state = transferStates.get(key) || { startedAt: now, lastShownAt: 0, lastValue: 0 }
    const value = payload.content_length
      ? Math.min(100, Math.round((payload.transferred || 0) * 100 / payload.content_length))
      : formatTransferBytes(payload.transferred)
    const numericValue = typeof value === 'number' ? value : state.lastValue
    // The snackbar replaces itself on every showSnack and replays its enter
    // animation; refresh at most every 2s, with 4.5s life so the transfer stays
    // visible between ticks, and always surface the final percentage once.
    const terminal = typeof value === 'number' && value >= 99 && value > state.lastValue
    if (now - state.lastShownAt < 2000 && !terminal)
      return
    transferStates.set(key, { ...state, lastShownAt: now, lastValue: numericValue })
    showSnack(ttx('transferProgress', { action, name, value: typeof value === 'number' ? `${value}%` : value }), 'progress', 4500)
    return
  }

  transferStates.delete(key)
  if (payload.event === 'finished') {
    const summary = [formatTransferBytes(payload.content_length || payload.transferred), formatTransferDuration(payload.duration_ms)].filter(Boolean).join(' · ')
    showSnack(ttx('transferSuccess', { action, name, summary: summary || 'OK' }), 'success', 4000)
  }
  else {
    showSnack(ttx('transferFailure', { action, name, error: transferError(payload.error) }), 'error', 5000)
  }
}

function handleNativeTransfer(payload: NativeTransferPayload) {
  const name = payload.filename || tt('transferUnknownFile')
  if (payload.status === 'saved')
    showSnack(ttx('transferSaved', { name }), 'success', 3500)
  else if (payload.status === 'external-started')
    showSnack(ttx('transferExternalStarted', { name }), 'progress', 3500)
  else showSnack(ttx('transferFailure', { action: tt('transferDownload'), name, error: transferError(payload.error) }), 'error', 5000)
}

function onNativeTransferEvent(event: Event) {
  const detail = (event as CustomEvent<NativeTransferPayload>).detail
  if (detail?.status && detail.filename)
    handleNativeTransfer(detail)
}

onMounted(async () => {
  applyTheme()

  if (type() === 'android') {
    try { await initMobileVpnService() }
    catch { /* */ }
    // Fork 适配层：迁移配置到 native 安全存储并注册状态，但保留 localStorage 键
    // （init_rpc_connection 等命令在 v2.7.1 的 Android 分支依赖该存储已初始化）
    try { await bootstrapAndroidStorageKeepLocal() }
    catch (e: any) { console.error('bootstrap android storage failed', e) }
  }
  cleanupFns.push(await listenGlobalEvents())
  cleanupFns.push(await listen<RouterTransferPayload>('router-transfer', ({ payload }) => handleRouterTransfer(payload)))
  window.addEventListener('easytier-native-transfer', onNativeTransferEvent)

  // 配置展示只依赖 localStorage，先于 RPC 初始化加载，避免后端异常导致列表空白
  loadWolConfig(); startWolLoop()
  loadNetworks(); loadLuciConfig()
  try { await initRpcConnection(true) }
  catch (e: any) { console.error('init rpc connection failed', e) }
  if (netInstId.value)
    refreshNet(); netPeriod = new Utils.PeriodicTask(fetchNetInfo, 3000); netPeriod.start()
  if (activeTab.value === 'luci' && luciRouters.value.length > 0) {
    const lastIp = localStorage.getItem('lastLuciRouterIp')
    const idx = lastIp ? luciRouters.value.findIndex(r => r.ip === lastIp) : -1
    luciIdx.value = idx >= 0 ? idx : 0
    startLuciProxy(luciRouters.value[luciIdx.value])
  }
  document.addEventListener('click', onDocClick)
  document.addEventListener('click', onLuciDocClick)
  document.addEventListener('keydown', onSheetEsc)
})
const cleanupFns: Array<() => void> = []

onUnmounted(() => {
  window.removeEventListener('easytier-native-transfer', onNativeTransferEvent)
  cleanupFns.forEach(fn => fn())
  stopWolLoop()
  netPeriod?.stop()
  if (statsTimer)
    clearInterval(statsTimer)
  stopLuciProxyFn()
  for (const id of Object.keys(wolIntents)) clearWolIntent(id)
  stopActiveExecution()
  closeTasksSheet()
  cancelDeviceLongPress()
  if (snackTimer)
    clearTimeout(snackTimer)

  document.removeEventListener('click', onDocClick)
  document.removeEventListener('click', onLuciDocClick)
  document.removeEventListener('keydown', onSheetEsc)
})
</script>

<template>
  <div class="md-app">
    <!-- ==================== WOL Tab ==================== -->
    <div v-show="activeTab === 'wol'" class="md-page pc-page" :class="{ 'page-active': activeTab === 'wol' }">
      <header class="md-hdr">
        <span class="md-hdr-title">{{ tt('pcManagement') }}</span>
        <div class="flex-1" />
        <button class="md-settings-btn md-settings-btn-white" @click="openWolEditorFn">
          <svg width="18" height="18" viewBox="0 0 1024 1024" fill="currentColor"><path d="M714.965 128l-85.333 85.333H213.333v597.334h597.334V394.368L896 309.035v544.298A42.667 42.667 0 0 1 853.333 896H170.667A42.667 42.667 0 0 1 128 853.333V170.667A42.667 42.667 0 0 1 170.667 128h544.298z m159.062-38.4l60.373 60.416-392.192 392.192-60.245 0.128-0.086-60.459L874.027 89.6z" /></svg>
          {{ locale === 'cn' ? '编辑' : 'Edit' }}
        </button>
      </header>
      <div v-if="showDebug && wolDebug && sortedWol.length" class="px-4 py-1 text-xs opacity-60" style="color:var(--md-secondary);font-family:monospace;word-break:break-all;position:absolute;top:calc(var(--safe-top) + 56px);left:0;right:0;z-index:5">
        {{ wolDebug }}
      </div>
      <div class="md-scroll-view">
        <div class="md-scroll-content" :class="{ 'pc-content-center': !sortedWol.length }">
          <!-- WOL Hero Card -->
          <div v-if="sortedWol.length" class="md-card md-hero md-hero-purple">
            <div class="md-hero-head">
              <div class="flex-1 min-w-0">
                <div class="md-hero-title">
                  {{ tt('wolDevices') }}
                </div>
                <div class="md-hero-text">
                  {{ tt('wolDesc') }}
                </div>
              </div>
              <button class="md-settings-btn md-settings-btn-green" @click="checkAllWolStatus">
                <svg class="md-refresh-icon" :class="{ 'animate-spin': checkingWol }" width="18" height="18" viewBox="0 0 1024 1024" fill="currentColor"><path d="M128 170.666667l92.330667 92.330666A382.378667 382.378667 0 0 1 512 128c211.754667 0 384 172.288 384 384h-85.333333c0-164.693333-134.016-298.666667-298.666667-298.666667a297.557333 297.557333 0 0 0-231.125333 110.208L384 426.666667H128V170.666667z m768 682.666666v-256h-256l103.125333 103.125334A297.514667 297.514667 0 0 1 512 810.666667c-164.650667 0-298.666667-134.016-298.666667-298.666667H128c0 211.754667 172.245333 384 384 384a382.378667 382.378667 0 0 0 291.669333-134.997333L896 853.333333z" /></svg>
                {{ locale === 'cn' ? '刷新' : 'Refresh' }}
              </button>
            </div>
            <div class="md-hero-metrics">
              <div class="md-hero-metric">
                <div class="md-hero-mv">
                  {{ wolOnlineCount }} / {{ sortedWol.length }}
                </div>
                <div class="md-hero-ml">
                  {{ tt('pcs') }}
                </div>
              </div>
              <div class="md-hero-metric">
                <div class="md-hero-mv">
                  {{ wolRouterIps.length ? `${wolOnlineRouterCount} / ${wolRouterIps.length}` : '--' }}
                </div>
                <div class="md-hero-ml">
                  {{ locale === 'cn' ? '路由器' : 'Router' }}
                </div>
              </div>
              <div class="md-hero-metric">
                <div class="md-hero-mv">
                  {{ getWolPathType() === 'tunnel' ? (locale === 'cn' ? '组网' : 'Network') : (locale === 'cn' ? '局域网' : 'LAN') }}
                </div>
                <div class="md-hero-ml">
                  {{ tt('channel') }}
                </div>
              </div>
            </div>
          </div>

          <div v-if="!sortedWol.length" class="pc-empty-state">
            <div class="md-empty">
              <div class="md-empty-ico" aria-hidden="true">
                <svg width="44" height="44" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="5" width="16" height="14" rx="3" /><path d="M7 9h10" /><path d="M7 13h6" /></svg>
              </div>
              <div class="md-empty-text">
                {{ tt('emptyWol') }}
              </div>
            </div>
          </div>
          <div v-if="sortedWol.length" class="pc-list-head">
            <h2>{{ locale === 'cn' ? `设备 (${sortedWol.length})` : `Devices (${sortedWol.length})` }}</h2>
          </div>

          <div
            v-for="(w, i) in sortedWol"
            :key="w.deviceId"
            class="pc-card"
            :style="{ '--pc-i': i }"
            :class="{
              'pc-card-open': !!devicePanel[w.deviceId],
              'pc-card-dim': getWolEffectiveState(w) === 'routerOffline',
            }"
          >
            <article>
              <div
                class="pc-head sl"
                @click="onDeviceHeadClick(w)"
                @contextmenu.prevent="openCommandsPanel(w)"
                @pointerdown="startDeviceLongPress($event, w)"
                @pointermove="moveDeviceLongPress($event)"
                @pointercancel="cancelDeviceLongPress"
                @pointerup="cancelDeviceLongPress"
              >
                <div
                  class="pc-avatar"
                  :class="{ 'pc-avatar-online': getWolEffectiveState(w) === 'online' }"
                  :aria-label="getWolEffectiveState(w) === 'online' ? (locale === 'cn' ? '在线' : 'Online') : undefined"
                  :aria-hidden="getWolEffectiveState(w) === 'online' ? undefined : true"
                >
                  <svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor"><path d="M21 2H3c-1.1 0-2 .9-2 2v12c0 1.1.9 2 2 2h7v2H8v2h8v-2h-2v-2h7c1.1 0 2-.9 2-2V4c0-1.1-.9-2-2-2zm0 14H3V4h18v12z" /></svg>
                </div>
                <div class="pc-title">
                  <h3 class="pc-name" :title="w.name">
                    {{ w.name }}
                  </h3>
                  <div class="pc-meta">
                    <span class="pc-ip mono">{{ w.ip || tt('noIpConfigured') }}</span>
                    <span v-if="w.status.os" class="pc-os">{{ w.status.os }}</span>
                  </div>
                </div>
                <div class="pc-side">
                  <div
                    v-if="pcHeadMode(w) === 'online'"
                    class="pc-seg"
                    role="group"
                    :aria-label="locale === 'cn' ? `${w.name} 的面板` : `Panels for ${w.name}`"
                  >
                    <button
                      class="pc-seg-btn sl"
                      type="button"
                      :class="{ 'pc-seg-on': devicePanel[w.deviceId] === 'stats' }"
                      :aria-pressed="devicePanel[w.deviceId] === 'stats'"
                      :title="tt('panelStats')"
                      @click.stop="toggleDevicePanel(w, 'stats')"
                    >
                      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="18" y1="20" x2="18" y2="10" /><line x1="12" y1="20" x2="12" y2="4" /><line x1="6" y1="20" x2="6" y2="14" /></svg>
                      <span class="pc-seg-label">{{ tt('panelStats') }}</span>
                    </button>
                    <button
                      class="pc-seg-btn sl"
                      type="button"
                      :class="{ 'pc-seg-on': devicePanel[w.deviceId] === 'commands' }"
                      :aria-pressed="devicePanel[w.deviceId] === 'commands'"
                      :title="tt('panelCommands')"
                      @click.stop="toggleDevicePanel(w, 'commands')"
                    >
                      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="4 17 10 11 4 5" /><line x1="12" y1="19" x2="20" y2="19" /></svg>
                      <span class="pc-seg-label">{{ tt('panelCommands') }}</span>
                    </button>
                    <button
                      class="pc-seg-btn sl pc-seg-shut"
                      type="button"
                      :title="tt('shutdown')"
                      :aria-label="`${tt('shutdown')}：${w.name}`"
                      @click.stop="doShutdown(w)"
                    >
                      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M18.36 6.64a9 9 0 1 1-12.73 0" /><line x1="12" y1="2" x2="12" y2="12" /></svg>
                      <span class="pc-seg-label">{{ tt('powerOff') }}</span>
                    </button>
                  </div>
                  <div v-else-if="pcHeadMode(w) === 'wake'" class="pc-seg">
                    <button
                      class="pc-seg-btn sl pc-seg-wake"
                      type="button"
                      :title="tt('wake')"
                      :aria-label="`${tt('wake')}：${w.name}`"
                      @click.stop="doWake(w)"
                    >
                      <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 3c3.87 0 7 3.13 7 7 0 2.42-1.22 4.55-3.08 5.81l-1.15-1.64A4.79 4.79 0 0 0 16 10a4 4 0 1 0-8 0c0 1.29.59 2.44 1.51 3.2l-1.27 1.55A6.98 6.98 0 0 1 5 10c0-3.87 3.13-7 7-7m0 6h2l-3 8v-5H9z" /></svg>
                      <span class="pc-seg-label">{{ tt('powerOn') }}</span>
                    </button>
                  </div>
                  <span
                    v-else
                    class="pc-status"
                    :class="`pc-status-${getWolEffectiveState(w)}`"
                    role="status"
                  >
                    <span class="pc-status-dot" />
                    <span>{{ getWolPhaseLabel(w) }}</span>
                  </span>
                </div>
              </div>

              <div
                :ref="(el) => setPcBodyRef(w.deviceId, el)"
                class="pc-body"
                :class="{ 'pc-body-open': !!devicePanel[w.deviceId] }"
                :data-pc-body="w.deviceId"
                :inert="!devicePanel[w.deviceId]"
                @transitionend="onPcBodyTransitionEnd"
              >
                <div class="pc-body-inner">
                  <div v-if="devicePanel[w.deviceId] === 'commands'" class="pc-cmd-panel">
                    <div class="pc-cmd-head">
                      {{ locale === 'cn' ? `在 ${w.name} 上执行` : `Run on ${w.name}` }}
                    </div>
                    <div v-if="!canRunComputerCommands(w)" class="pc-cmd-note">
                      {{ locale === 'cn' ? '设备未在线，暂不能执行命令' : 'Device is offline, commands unavailable' }}
                    </div>
                    <div v-if="!(w.commands || []).length" class="pc-cmd-note">
                      {{ locale === 'cn' ? '还没有自定义命令' : 'No custom commands yet' }}
                    </div>
                    <button
                      v-for="(command, cIdx) in curCommands(w)"
                      :key="command.id || `${w.deviceId}-${cmdPageIndex(w)}-${cIdx}`"
                      class="pc-cmd-row sl"
                      type="button"
                      :disabled="!canRunComputerCommands(w)"
                      :title="command.command"
                      @click="confirmRunCommand(w, command)"
                    >
                      <span class="pc-cmd-icon" aria-hidden="true">
                        <svg v-if="command.mode === 'LONG_RUNNING'" width="20" height="20" viewBox="0 0 24 24" fill="currentColor"><path d="M7.5 6q-.625 0-1.062.438T6 7.5t.438 1.063T7.5 9t1.063-.437T9 7.5t-.437-1.062T7.5 6m0 10q-.625 0-1.062.438T6 17.5t.438 1.063T7.5 19t1.063-.437T9 17.5t-.437-1.062T7.5 16M4 3h16q.425 0 .713.288T21 4v7q0 .425-.288.713T20 12H4q-.425 0-.712-.288T3 11V4q0-.425.288-.712T4 3m0 10h16q.425 0 .713.288T21 14v7q0 .425-.288.713T20 22H4q-.425 0-.712-.288T3 21v-7q0-.425.288-.712T4 13" /></svg>
                        <svg v-else-if="command.mode === 'INTERACTIVE'" width="20" height="20" viewBox="0 0 24 24" fill="currentColor"><path d="M21 2H3c-1.1 0-2 .9-2 2v12c0 1.1.9 2 2 2h7l-1 2H7v2h10v-2h-2l-1-2h7c1.1 0 2-.9 2-2V4c0-1.1-.9-2-2-2m0 14H3V4h18v12" /></svg>
                        <svg v-else width="20" height="20" viewBox="0 0 24 24" fill="currentColor"><path d="M9 15H5.9q-.6 0-.888-.537t.063-1.038l7.475-10.75q.25-.35.65-.487t.825.012t.625.525t.15.8L14 10h3.875q.65 0 .913.575t-.163 1.075L10.4 21.5q-.275.325-.675.425t-.775-.075t-.587-.537t-.163-.788z" /></svg>
                      </span>
                      <span class="pc-cmd-text">
                        <span class="pc-cmd-name">{{ command.name }}</span>
                        <small class="mono">{{ command.command }}</small>
                      </span>
                    </button>
                    <div v-if="cmdPagesOf(w).length > 1" class="pc-cmd-pager">
                      <button class="pc-pager-btn sl" type="button" :aria-label="locale === 'cn' ? '上一页' : 'Previous page'" @click.stop="stepCmdPage(w, -1)">
                        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m15 18-6-6 6-6" /></svg>
                      </button>
                      <span class="pc-pager-text mono">{{ cmdPageIndex(w) + 1 }} / {{ cmdPagesOf(w).length }}</span>
                      <button class="pc-pager-btn sl" type="button" :aria-label="locale === 'cn' ? '下一页' : 'Next page'" @click.stop="stepCmdPage(w, 1)">
                        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9 18 6-6-6-6" /></svg>
                      </button>
                    </div>
                    <div class="pc-cmd-foot">
                      <div class="pc-seg pc-foot-seg" role="group" :aria-label="locale === 'cn' ? `${w.name} 的任务` : `Tasks on ${w.name}`">
                        <button
                          class="pc-seg-btn sl"
                          type="button"
                          :disabled="!canCreateSession(w) || sessionBusy[w.deviceId]"
                          :title="tt('panelSession')"
                          @click.stop="doCreateSession(w)"
                        >
                          <svg v-if="!sessionBusy[w.deviceId]" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M16 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" /><circle cx="8.5" cy="7" r="4" /><line x1="20" y1="8" x2="20" y2="14" /><line x1="23" y1="11" x2="17" y2="11" /></svg>
                          <svg v-else class="pc-seg-spin" width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 4V2A10 10 0 0 0 2 12h2a8 8 0 0 1 8-8z" /></svg>
                          <span class="pc-seg-label">{{ tt('panelSession') }}</span>
                        </button>
                        <button class="pc-seg-btn sl" type="button" :title="tt('tasksLedger')" @click.stop="openTasksSheet(w)">
                          <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M5 21q-.825 0-1.412-.587T3 19V5q0-.825.588-1.412T5 3h4.2q.325-.9 1.088-1.45T12 1t1.713.55T14.8 3H19q.825 0 1.413.588T21 5v14q0 .825-.587 1.413T19 21zm3-4h5q.425 0 .713-.288T14 16t-.288-.712T13 15H8q-.425 0-.712.288T7 16t.288.713T8 17m0-4h8q.425 0 .713-.288T17 12t-.288-.712T16 11H8q-.425 0-.712.288T7 12t.288.713T8 13m0-4h8q.425 0 .713-.288T17 8t-.288-.712T16 7H8q-.425 0-.712.288T7 8t.288.713T8 9m4.538-4.962q.212-.213.212-.538t-.213-.537T12 2.75t-.537.213t-.213.537t.213.538t.537.212t.538-.213" /></svg>
                          <span class="pc-seg-label">{{ locale === 'cn' ? '后台' : tt('tasksLedger') }}</span>
                        </button>
                        <button class="pc-seg-btn sl" type="button" :title="tt('manageCommands')" @click.stop="openCommandManager(w)">
                          <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M4 21q-.425 0-.712-.288T3 20v-2.425q0-.4.15-.763t.425-.637L16.2 3.575q.3-.275.663-.425t.762-.15t.775.15t.65.45L20.425 5q.3.275.437.65T21 6.4q0 .4-.138.763t-.437.662l-12.6 12.6q-.275.275-.638.425t-.762.15zM17.6 7.8L19 6.4L17.6 5l-1.4 1.4z" /></svg>
                          <span class="pc-seg-label">{{ locale === 'cn' ? '编辑' : tt('manageCommands') }}</span>
                        </button>
                        <button class="pc-seg-btn sl pc-collapse-btn" type="button" :title="locale === 'cn' ? '收起' : 'Collapse'" :aria-label="locale === 'cn' ? '收起' : 'Collapse'" @click.stop="collapseDevicePanel(w)">
                          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m18 15-6-6-6 6" /></svg>
                        </button>
                      </div>
                    </div>
                  </div>
                  <div v-else-if="devicePanel[w.deviceId] === 'stats'" class="pc-panel">
                    <div class="pc-info">
                      <span>{{ locale === 'cn' ? '系统' : 'System' }} <b>{{ w.status.os || '--' }}</b></span>
                      <span>{{ locale === 'cn' ? '已运行' : 'Uptime' }} <b>{{ formatSystemUptime(w.status.systemUptimeSecs) }}</b></span>
                      <span v-if="showDebug">{{ tt('macLabel') }} <b class="mono">{{ w.mac }}</b></span>
                    </div>

                    <div v-if="getWolEffectiveState(w) !== 'online'" class="pc-offline-state">
                      <svg v-if="isWolBusyState(w)" class="pc-busy-spinner" width="36" height="36" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 4V2A10 10 0 0 0 2 12h2a8 8 0 0 1 8-8z" /></svg>
                      <svg v-else width="40" height="40" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M21 2H3c-1.1 0-2 .9-2 2v12c0 1.1.9 2 2 2h7v2H8v2h8v-2h-2v-2h7c1.1 0 2-.9 2-2V4c0-1.1-.9-2-2-2zm0 14H3V4h18v12zM8.7 13.3 11 11 8.7 8.7l1.4-1.4L12.4 9.6l2.3-2.3 1.4 1.4-2.3 2.3 2.3 2.3-1.4 1.4-2.3-2.3-2.3 2.3z" /></svg>
                      <p>{{ getWolPhaseLabel(w) }}</p>
                      <button v-if="canWakeDevice(w)" class="pc-tonal-btn pc-power-on" type="button" @click="doWake(w)">
                        <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 22c1.1 0 2-.9 2-2h-4c0 1.1.89 2 2 2zm6-6v-5c0-3.07-1.64-5.64-4.5-6.32V4c0-.83-.67-1.5-1.5-1.5s-1.5.67-1.5 1.5v.68C7.63 5.36 6 7.92 6 11v5l-2 2v1h16v-1l-2-2z" /></svg>
                        {{ tt('wake') }}
                      </button>
                    </div>

                    <div v-else-if="statsLoading[w.deviceId] && !statsHistory[w.deviceId]?.length" class="pc-loading-state">
                      <i class="pi pi-spin pi-spinner" />
                      <span>{{ tt('loadingStats') }}</span>
                    </div>

                    <div v-else-if="statsError[w.deviceId] && !statsHistory[w.deviceId]?.length" class="pc-error-state">
                      <p>{{ statsError[w.deviceId] }}</p>
                      <button class="pc-tonal-btn" type="button" @click="fetchStats(w.deviceId, w.ip, w.agent_port || 32249, w.token?.trim() || '')">
                        {{ tt('retry') }}
                      </button>
                    </div>

                    <div v-else class="pc-metrics">
                      <div v-if="statsError[w.deviceId]" class="pc-inline-error">
                        <span>{{ statsError[w.deviceId] }}</span>
                        <button class="pc-tonal-btn" type="button" @click="fetchStats(w.deviceId, w.ip, w.agent_port || 32249, w.token?.trim() || '')">
                          {{ tt('retry') }}
                        </button>
                      </div>
                      <section class="pc-metric">
                        <div class="pc-metric-head">
                          <span class="pc-metric-icon" aria-hidden="true">
                            <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor"><path d="M15 9H9v6h6V9zm-2 4h-2v-2h2v2zm8-2V9h-2V7c0-1.1-.9-2-2-2h-2V3h-2v2H9V3H7v2H5c-1.1 0-2 .9-2 2v2H1v2h2v2H1v2h2v2c0 1.1.9 2 2 2h2v-2h2v2h2v-2h2v2h2c1.1 0 2-.9 2-2v-2h2v-2h-2v-2h2zm-4 6H7V7h10v10z" /></svg>
                          </span>
                          <div class="pc-metric-name">
                            <div class="pc-metric-label">
                              CPU
                            </div>
                            <div class="pc-metric-spec" :title="cpuModel(w.deviceId)">
                              {{ cpuModel(w.deviceId) }}<template v-if="cpuCores(w.deviceId)">
                                · {{ cpuCores(w.deviceId) }} {{ locale === 'cn' ? '核' : 'cores' }}
                              </template>
                            </div>
                          </div>
                          <div class="pc-metric-value">
                            {{ curCpuPct(w.deviceId).toFixed(0) }}<small>%</small>
                          </div>
                        </div>
                        <CComputerChart
                          :series="cpuChartSeries(w.deviceId)"
                          :max="100"
                          :name="locale === 'cn' ? 'CPU 使用率' : 'CPU usage'"
                          :format="formatChartPercent"
                          :area="true"
                          :x-start-label="historyStartLabel(w.deviceId)"
                          :sample-interval-secs="5"
                          :capacity="STATS_MAX_POINTS"
                          :locale="locale"
                        />
                      </section>

                      <section v-if="hasGPU(w.deviceId)" class="pc-metric">
                        <div class="pc-metric-head">
                          <span class="pc-metric-icon" aria-hidden="true">
                            <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor"><path d="M22 9V7h-2V5c0-1.1-.9-2-2-2H4c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h14c1.1 0 2-.9 2-2v-2h2v-2h-2v-2h2v-2h-2V9h2zm-4 10H4V5h14v14zM6 13h5v4H6v-4zm6-6h4v3h-4V7zM6 7h5v5H6V7zm6 4h4v6h-4v-6z" /></svg>
                          </span>
                          <div class="pc-metric-name">
                            <div class="pc-metric-label">
                              GPU
                            </div>
                            <div class="pc-metric-spec" :title="gpuModel(w.deviceId)">
                              {{ gpuModel(w.deviceId) }}
                            </div>
                          </div>
                          <div class="pc-metric-value">
                            {{ curGpuPct(w.deviceId).toFixed(0) }}<small>%</small>
                          </div>
                        </div>
                        <CComputerChart
                          :series="gpuChartSeries(w.deviceId)"
                          :max="100"
                          :name="locale === 'cn' ? 'GPU 使用率' : 'GPU usage'"
                          :format="formatChartPercent"
                          :area="true"
                          :x-start-label="historyStartLabel(w.deviceId)"
                          :sample-interval-secs="5"
                          :capacity="STATS_MAX_POINTS"
                          :locale="locale"
                        />
                      </section>

                      <section class="pc-metric">
                        <div class="pc-metric-head">
                          <span class="pc-metric-icon" aria-hidden="true">
                            <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor"><path d="M3 7h18c.55 0 1 .45 1 1v8c0 .55-.45 1-1 1h-1v2h-2v-2h-3v2h-2v-2H8v2H6v-2H3c-.55 0-1-.45-1-1V8c0-.55.45-1 1-1zm1 2v6h16V9H4zm2 1h2v4H6v-4zm4 0h2v4h-2v-4zm4 0h2v4h-2v-4z" /></svg>
                          </span>
                          <div class="pc-metric-name">
                            <div class="pc-metric-label">
                              {{ tt('memoryUsage') }}
                            </div>
                            <div class="pc-metric-spec" :title="memLabel(w.deviceId)">
                              {{ memLabel(w.deviceId) }}
                            </div>
                          </div>
                          <div class="pc-metric-value">
                            {{ curMemPct(w.deviceId).toFixed(0) }}<small>%</small>
                          </div>
                        </div>
                        <div class="pc-metric-sub">
                          <span>{{ locale === 'cn' ? '已用' : 'Used' }} <b>{{ memUsed(w.deviceId) }}G / {{ memTotal(w.deviceId) }}G</b></span>
                          <span>{{ locale === 'cn' ? '可用' : 'Available' }} <b>{{ Math.max(0, Number(memTotal(w.deviceId)) - Number(memUsed(w.deviceId))).toFixed(1) }}G</b></span>
                        </div>
                        <CComputerChart
                          :series="memGBChartSeries(w.deviceId)"
                          :max="Math.max(0.1, Number(memTotal(w.deviceId)) || 1)"
                          :name="locale === 'cn' ? '内存占用' : 'Memory usage'"
                          :format="formatChartMemory"
                          :area="true"
                          :x-start-label="historyStartLabel(w.deviceId)"
                          :sample-interval-secs="5"
                          :capacity="STATS_MAX_POINTS"
                          :locale="locale"
                        />
                      </section>

                      <section v-for="dk in diskList(w.deviceId)" :key="`disk-${dk.name}`" class="pc-metric">
                        <div class="pc-metric-head">
                          <span class="pc-metric-icon" aria-hidden="true">
                            <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor"><path d="M20 3H4c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h16c1.1 0 2-.9 2-2V5c0-1.1-.9-2-2-2zm0 16H4V5h16v14zM6 7h5v5H6V7zm6 0h6v2h-6V7zm0 4h6v2h-6v-2z" /></svg>
                          </span>
                          <div class="pc-metric-name">
                            <div class="pc-metric-label">
                              {{ tt('disk') }}
                            </div>
                            <div class="pc-metric-spec" :title="dk.model || dk.name">
                              {{ dk.model || dk.name }}
                            </div>
                          </div>
                          <div class="pc-metric-value">
                            {{ dkTotalPct(w.deviceId, dk) }}<small>%</small>
                          </div>
                        </div>
                        <div class="pc-metric-sub pc-disk-sub">
                          <span>{{ dk.used }}GB / {{ dk.total }}GB</span>
                          <span class="pc-usage-bar"><i :style="{ width: `${dkTotalPct(w.deviceId, dk)}%` }" /></span>
                          <span class="pc-key" style="--pc-key: var(--pc-series-1)">{{ locale === 'cn' ? '读取' : 'Read' }} <b>{{ formatSpeedBps(curDiskSpeed(w.deviceId, dk.name).r) }}</b></span>
                          <span class="pc-key" style="--pc-key: var(--pc-series-2)">{{ locale === 'cn' ? '写入' : 'Write' }} <b>{{ formatSpeedBps(curDiskSpeed(w.deviceId, dk.name).w) }}</b></span>
                        </div>
                        <CComputerChart
                          :series="diskChartSeries(w.deviceId, dk.name)"
                          :max="diskChartMax(w.deviceId, dk.name)"
                          :name="locale === 'cn' ? '硬盘读写速度' : 'Disk throughput'"
                          :format="formatSpeedBps"
                          :x-start-label="historyStartLabel(w.deviceId)"
                          :sample-interval-secs="5"
                          :capacity="STATS_MAX_POINTS"
                          :locale="locale"
                        />
                        <div v-if="dk.parts?.length" class="pc-partitions">
                          <div v-for="part in dk.parts" :key="part.name" class="pc-partition">
                            <span>{{ part.name }}</span>
                            <span class="pc-usage-bar"><i :style="{ width: `${part.pct}%`, background: diskFillColor(part.pct) }" /></span>
                            <span>{{ part.used }}GB / {{ part.total }}GB</span>
                          </div>
                        </div>
                      </section>

                      <section v-for="nc in netList(w.deviceId)" :key="`net-${nc.name}`" class="pc-metric">
                        <div class="pc-metric-head">
                          <span class="pc-metric-icon" aria-hidden="true">
                            <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor"><path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm-1 17.93c-3.95-.49-7-3.85-7-7.93 0-.62.08-1.21.21-1.79L9 15v1c0 1.1.9 2 2 2v1.93zm6.9-2.54c-.26-.81-1-1.39-1.9-1.39h-1v-3c0-.55-.45-1-1-1H8v-2h2c.55 0 1-.45 1-1V7h2c1.1 0 2-.9 2-2v-.41c2.93 1.19 5 4.06 5 7.41 0 2.08-.8 3.97-2.1 5.39z" /></svg>
                          </span>
                          <div class="pc-metric-name">
                            <div class="pc-metric-label">
                              {{ locale === 'cn' ? '网络' : 'Network' }}
                            </div>
                            <div class="pc-metric-spec" :title="nc.desc">
                              {{ nc.desc }}
                            </div>
                          </div>
                          <div class="pc-metric-value">
                            {{ formatSpeedBps(curNetSpeed(w.deviceId, nc.name).r) }}
                          </div>
                        </div>
                        <div class="pc-metric-sub">
                          <span class="pc-key" style="--pc-key: var(--pc-series-1)">{{ locale === 'cn' ? '下行' : 'Down' }} <b>{{ formatSpeedBps(curNetSpeed(w.deviceId, nc.name).r) }}</b></span>
                          <span class="pc-key" style="--pc-key: var(--pc-series-2)">{{ locale === 'cn' ? '上行' : 'Up' }} <b>{{ formatSpeedBps(curNetSpeed(w.deviceId, nc.name).s) }}</b></span>
                        </div>
                        <CComputerChart
                          :series="netChartSeries(w.deviceId, nc.name)"
                          :max="netChartMax(w.deviceId, nc.name)"
                          :name="locale === 'cn' ? '网络流量' : 'Network traffic'"
                          :format="formatSpeedBps"
                          :x-start-label="historyStartLabel(w.deviceId)"
                          :sample-interval-secs="5"
                          :capacity="STATS_MAX_POINTS"
                          :locale="locale"
                        />
                      </section>
                    </div>

                    <div v-if="showDebug" class="pc-debug-info">
                      {{ w.mac }} · {{ w.router_ip }} · {{ w.interface || 'br-lan' }} · {{ w.agent_port || 32249 }}
                    </div>
                    <div class="pc-collapse-row">
                      <button class="pc-tonal-btn" type="button" @click="collapseDevicePanel(w)">
                        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m18 15-6-6-6 6" /></svg>
                        <span>{{ locale === 'cn' ? '收起' : 'Collapse' }}</span>
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            </article>
          </div>
        </div>
      </div>
    </div>

    <!-- ==================== Network Tab ==================== -->
    <div v-show="activeTab === 'net'" class="md-page md-page-bg" :class="{ 'page-active': activeTab === 'net' }">
      <header class="md-hdr">
        <template v-if="netRunning">
          <span class="md-hdr-title">{{ locale === 'cn' ? '组网' : 'Network' }}</span>
          <div class="flex-1" />
          <button class="md-settings-btn md-settings-btn-red" @click="doDisconnect">
            <svg width="18" height="18" viewBox="0 0 1024 1024" fill="currentColor"><path d="M797.248 111.936a210.944 210.944 0 0 1 114.816 114.816c10.624 25.728 16 53.312 15.936 81.216a210.624 210.624 0 0 1-61.888 150.016L744.32 580.48a11.264 11.264 0 0 1-8.256 3.328 11.2 11.2 0 0 1-8.256-3.328l-56.768-56.768a11.264 11.264 0 0 1-3.392-8.32 11.264 11.264 0 0 1 3.392-8.192l122.24-122.24a109.12 109.12 0 0 0-118.848-177.792 108.288 108.288 0 0 0-35.392 23.68L517.12 353.088a11.392 11.392 0 0 1-8.256 3.328 11.52 11.52 0 0 1-8.256-3.328l-56.768-56.832a11.456 11.456 0 0 1 0-16.128l122.176-122.24a210.88 210.88 0 0 1 150.016-61.888c27.84-0.128 55.488 5.312 81.28 15.936zM299.584 217.664a31.04 31.04 0 0 0-44.224 0l-36.224 36.096a31.168 31.168 0 0 0-6.784 34.24 31.36 31.36 0 0 0 6.784 10.24l488.384 488.32a30.976 30.976 0 0 0 34.24 6.848 30.912 30.912 0 0 0 10.176-6.848l36.16-36.16a31.36 31.36 0 0 0 0-44.416l-488.512-488.32z m224 451.136a11.2 11.2 0 0 0-8.32-3.392 11.328 11.328 0 0 0-8.192 3.392l-122.24 122.24a108.352 108.352 0 0 1-76.992 31.808 108.16 108.16 0 0 1-77.12-31.872 109.184 109.184 0 0 1 0-154.176l122.688-122.048a11.392 11.392 0 0 0 3.328-8.32 11.52 11.52 0 0 0-3.328-8.192L296.576 441.6a11.52 11.52 0 0 0-8.256-3.328 11.392 11.392 0 0 0-8.192 3.328l-122.24 122.24a210.752 210.752 0 0 0-61.888 150.016 210.496 210.496 0 0 0 61.888 150.016 210.368 210.368 0 0 0 150.016 61.888 210.752 210.752 0 0 0 150.08-61.888l122.176-122.24a11.52 11.52 0 0 0 0-16.192l-56.576-56.704z" /></svg>
            {{ tt('disconnect') }}
          </button>
        </template>
        <template v-else>
          <div class="flex-1 flex items-center gap-2 min-w-0">
            <span class="md-hdr-title truncate">{{ netName() }}</span>
            <span v-if="netConnecting" class="md-dot md-dot-on flex-shrink-0 ml-2 animate-pulse" />
            <span v-if="netConnecting" class="md-connected-text">{{ tt('connecting') }}</span>
          </div>
          <button class="md-hdr-btn md-hdr-btn-glass" :title="tt('editConfig')" @click="openNetEditor">
            <svg width="20" height="20" viewBox="0 0 1024 1024" fill="currentColor"><path d="M714.965 128l-85.333 85.333H213.333v597.334h597.334V394.368L896 309.035v544.298A42.667 42.667 0 0 1 853.333 896H170.667A42.667 42.667 0 0 1 128 853.333V170.667A42.667 42.667 0 0 1 170.667 128h544.298z m159.062-38.4l60.373 60.416-392.192 392.192-60.245 0.128-0.086-60.459L874.027 89.6z" /></svg>
          </button>
          <div style="position:relative">
            <button class="md-hdr-btn md-hdr-btn-glass md-switch-btn" :title="tt('switchNetwork')" @click.stop="showSwitchMenu = !showSwitchMenu">
              <svg width="20" height="20" viewBox="0 0 1024 1024" fill="currentColor"><path d="M900.4 424.87c19.47 0 37.03-11.73 44.49-29.73 7.46-17.98 3.33-38.7-10.43-52.48L713.97 122.19c-7.3-7.3-19.12-7.3-26.42 0l-41.69 41.69c-7.3 7.3-7.3 19.13 0 26.42l138.28 138.27H86.32c-10.19 0-18.46 8.26-18.46 18.46v59.39c0 10.19 8.26 18.46 18.46 18.46H900.4zM937.65 598.72H123.8c-19.47 0-37.03 11.73-44.49 29.73-7.46 17.98-3.33 38.7 10.43 52.48l220.49 220.48c7.3 7.3 19.12 7.3 26.42 0l41.69-41.69c7.3-7.3 7.3-19.13 0-26.42L240.06 695.02h697.59c10.32 0 18.68-8.37 18.68-18.68v-58.93c0-10.32-8.36-18.69-18.68-18.69z" /></svg>
            </button>
            <div v-if="showSwitchMenu" class="md-switch-menu" @click.stop>
              <div class="md-sw-accent" @click="openAddNet">
                <span class="md-sw-ico"><svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M19 13h-6v6h-2v-6H5v-2h6V5h2v6h6v2z" /></svg></span>
                <span class="md-sw-label">{{ tt('addNetwork') }}</span>
              </div>
              <template v-if="networks.length">
                <div class="md-sw-divider" />
                <div class="md-sw-list">
                  <div v-for="(n, i) in networks" :key="n.config.instance_id" class="md-sw-item" :class="{ 'md-sw-item-on': i === netIndex }" @click="switchToNet(i)">
                    <span class="md-sw-ico" aria-hidden="true">
                      <svg v-if="i === netIndex" width="18" height="18" viewBox="0 0 24 24" fill="currentColor"><path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm-2 15-5-5 1.41-1.41L10 14.17l7.59-7.59L19 8l-9 9z" /></svg>
                    </span>
                    <span class="md-sw-label">{{ (n.config as any).instance_name || n.config.network_name || tt('unnamed') }}</span>
                    <button class="md-sw-del" :title="tt('delete')" @click.stop="confirmDeleteNet(i, $event)">
                      <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M19 6.41 17.59 5 12 10.59 6.41 5 5 6.41l5.59 5.59L5 17.59 6.41 19l5.59-5.59L17.59 19 19 17.59 13.41 12z" /></svg>
                    </button>
                  </div>
                </div>
              </template>
            </div>
          </div>
        </template>
      </header>

      <!-- No networks configured -->
      <div v-if="!networks.length && !netRunning && !netConnecting" class="md-scroll-view" style="display:flex;align-items:center;justify-content:center">
        <div class="md-empty">
          <div class="md-empty-ico" aria-hidden="true">
            <svg width="44" height="44" viewBox="-4 -4 32 32" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="m12.83 2.18a2 2 0 0 0-1.66 0L2.6 6.08a1 1 0 0 0 0 1.83l8.58 3.91a2 2 0 0 0 1.66 0l8.58-3.9a1 1 0 0 0 0-1.83Z" /><path d="m22 17.65-9.17 4.16a2 2 0 0 1-1.66 0L2 17.65" /><path d="m22 12.65-9.17 4.16a2 2 0 0 1-1.66 0L2 12.65" /></svg>
          </div>
          <div class="md-empty-text">
            {{ tt('emptyNet') }}
          </div>
        </div>
      </div>

      <!-- Connect button (disconnected / connecting) -->
      <div v-if="(networks.length && !netRunning && !netConnecting) || (netConnecting && !netRunning)" class="md-scroll-view" style="display:flex;align-items:center;justify-content:center">
        <button class="md-connect-btn" :class="{ 'md-connect-btn-bounce': connectBounce, 'md-connect-btn-loading': netConnecting && !netRunning }" :disabled="netConnecting" @click="doConnectWithBounce">
          <div class="md-connect-ico">
            <svg class="md-connect-icon" :class="{ 'ico-hidden': netConnecting }" width="32" height="32" viewBox="0 0 1024 1024" fill="currentColor"><path d="M594.6 716.6a10.68 10.68 0 0 0-15 0l-154.9 154.9c-71.75 71.67-192.79 79.35-272 0-79.35-79.35-71.67-200.25 0-272l154.9-154.9a10.68 10.68 0 0 0 0-15.07l-53.02-53.1a10.68 10.68 0 0 0-15.07 0L84.62 531.41a288.23 288.23 0 0 0 0 407.96 288.3 288.3 0 0 0 407.96 0l154.9-154.9a10.68 10.68 0 0 0 0-15.07l-52.8-52.8z m344.84-631.97a288.16 288.16 0 0 0-407.96 0l-155.05 154.9a10.68 10.68 0 0 0 0 15.07l52.95 52.95a10.68 10.68 0 0 0 15 0l154.97-154.98c71.67-71.67 192.79-79.28 271.92 0 79.35 79.35 71.75 200.32 0 272.07L716.37 579.46a10.68 10.68 0 0 0 0 15.07l53.1 53.02a10.68 10.68 0 0 0 15.07 0l154.9-154.9a288.67 288.67 0 0 0 0-408.1zM642.8 325.82a10.68 10.68 0 0 0-15.07 0L325.75 627.66a10.68 10.68 0 0 0 0 15.07l52.8 52.8a10.68 10.68 0 0 0 15.07 0l301.84-301.9a10.68 10.68 0 0 0 0-15.07l-52.66-52.73z" /></svg>
            <svg class="animate-spin" :class="{ 'ico-hidden': !netConnecting }" width="32" height="32" viewBox="0 0 24 24" fill="currentColor"><path d="M12 4V2A10 10 0 0 0 2 12h2a8 8 0 0 1 8-8z" /></svg>
          </div>
          <span>{{ netConnecting ? tt('connecting') : tt('connect') }}</span>
        </button>
      </div>

      <!-- Connected -->
      <template v-if="netRunning">
        <div class="md-scroll-view">
          <div class="md-scroll-content">
            <!-- Network Hero Card (integrates connection info + green accent) -->
            <div class="md-card md-hero md-hero-connected">
              <div class="md-hero-head">
                <div class="flex-1 min-w-0">
                  <div class="md-hero-title">
                    {{ netName() }}
                  </div>
                  <div class="md-hero-conn-info">
                    <span class="md-hero-ip">{{ netSelfIp || '...' }}</span>
                  </div>
                </div>
                <div class="md-hero-head-right">
                  <span v-if="natLabel(netSelfNat).text" class="md-chip md-chip-nat" :class="natLabel(netSelfNat).cls">{{ natLabel(netSelfNat).text }}</span>
                  <span class="md-status-pill"><span class="md-status-dot" />{{ tt('connected') }}</span>
                </div>
              </div>
              <div v-if="showDebug && (netIfaceIpv4.length || netIfaceIpv6.length)" class="md-hero-iface">
                <div v-for="ip in netIfaceIpv4" :key="`v4-${ip}`" class="md-hero-iface-row">
                  {{ ip }}
                </div>
                <div v-for="ip in netIfaceIpv6" :key="`v6-${ip}`" class="md-hero-iface-row">
                  {{ ip }}
                </div>
              </div>
              <div class="md-hero-metrics">
                <div class="md-hero-metric">
                  <div class="md-hero-mv">
                    {{ netPeers.length }}
                  </div>
                  <div class="md-hero-ml">
                    {{ locale === 'cn' ? '节点' : 'Peers' }}
                  </div>
                </div>
                <div class="md-hero-metric">
                  <div class="md-hero-mv">
                    {{ netServers.length }}
                  </div>
                  <div class="md-hero-ml">
                    {{ locale === 'cn' ? '服务器' : 'Servers' }}
                  </div>
                </div>
                <div class="md-hero-metric">
                  <div class="md-hero-mv">
                    {{ netTrafficSpeed.totalBytes ? formatBytes(netTrafficSpeed.totalBytes) : '--' }}
                  </div>
                  <div class="md-hero-ml">
                    {{ locale === 'cn' ? '流量' : 'Traffic' }}
                  </div>
                </div>
              </div>
            </div>

            <!-- Traffic Chart -->
            <div v-if="trafficHistory.length" class="md-card md-traffic-card">
              <div class="md-traffic-hdr">
                <div class="md-traffic-total">
                  <span class="md-traffic-label" :style="{ color: TRAFFIC_UP_COLOR }">&#8593; {{ netTrafficSpeed.upTotal }}</span>
                  <span class="md-traffic-label" :style="{ color: TRAFFIC_DOWN_COLOR }">&#8595; {{ netTrafficSpeed.downTotal }}</span>
                </div>
                <div class="md-traffic-current">
                  <span class="md-traffic-label" :style="{ color: TRAFFIC_UP_COLOR }">&#8593; {{ netTrafficSpeed.up || '--' }}</span>
                  <span class="md-traffic-label" :style="{ color: TRAFFIC_DOWN_COLOR }">&#8595; {{ netTrafficSpeed.down || '--' }}</span>
                </div>
              </div>
              <CComputerChart
                :series="trafficChartSeries()"
                :max="trafficChartMax()"
                :name="locale === 'cn' ? '组网流量' : 'Network traffic'"
                :format="formatSpeedBps"
                :area="false"
                :x-start-label="formatXLabel(trafficHistory.length, 0)"
                :sample-interval-secs="3"
                :capacity="TRAFFIC_MAX_POINTS"
                :locale="locale"
              />
            </div>

            <!-- Network Devices -->
            <div v-if="netPeers.length" class="md-section">
              <div class="md-sec-hdr">
                <span class="md-sec-title">{{ tt('networkDevices') }} ({{ netPeers.length }})</span>
              </div>
              <article
                v-for="(p, pi) in sortedPeers"
                :key="peerKey(p)"
                class="net-peer-card"
                :class="{ 'net-peer-card-open': netExpanded[peerKey(p)] }"
                :style="{ '--card-i': pi + 2 }"
                role="button"
                tabindex="0"
                :aria-expanded="!!netExpanded[peerKey(p)]"
                @click="netExpanded[peerKey(p)] = !netExpanded[peerKey(p)]"
                @keydown.enter.prevent="netExpanded[peerKey(p)] = !netExpanded[peerKey(p)]"
                @keydown.space.prevent="netExpanded[peerKey(p)] = !netExpanded[peerKey(p)]"
              >
                <div class="net-peer-main">
                  <div class="net-peer-avatar" aria-hidden="true">
                    <svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor"><path d="M12 21l3.5-4.36c-.9-.56-1.94-.9-3.5-.9s-2.6.34-3.5.9L12 21zm0-8c1.8 0 3.4.72 4.6 1.88l1.4-1.76C16.9 11.9 14.6 11 12 11s-4.9.9-6 2.12l1.4 1.76C8.6 13.72 10.2 13 12 13zm0-5c3.03 0 5.78 1.21 7.78 3.17l1.42-1.76C18.22 7.22 15.32 6 12 6S5.78 7.22 2.8 9.41l1.42 1.76C6.22 9.21 8.97 8 12 8z" /></svg>
                  </div>
                  <div class="net-peer-body">
                    <div class="net-peer-row">
                      <div class="net-peer-title">
                        <span class="net-peer-name" :title="netPeerTitle(p, false)">{{ netPeerTitle(p, false) }}</span>
                        <template v-if="netPeerInlineIp(p)">
                          <span class="net-peer-dot" aria-hidden="true">·</span>
                          <span class="net-peer-ip mono">{{ netPeerInlineIp(p) }}</span>
                        </template>
                      </div>
                      <span v-if="buildDetail(p).lat" class="net-peer-ping">{{ qualityText(buildDetail(p).lat, buildDetail(p).loss) }}</span>
                      <span v-else class="net-peer-ping net-peer-ping-muted">--</span>
                    </div>
                    <div class="net-peer-row net-peer-row-bottom">
                      <div class="net-peer-left">
                        <span v-if="natLabel(p.route?.stun_info).text" class="md-chip md-chip-nat" :class="natLabel(p.route?.stun_info).cls">{{ natLabel(p.route?.stun_info).text }}</span>
                        <span v-for="px in peerPrefixes(p)" :key="px" class="md-chip md-chip-prefix">{{ px }}</span>
                        <span v-if="peerProtocols(p)" class="md-chip md-chip-proto">{{ peerProtocols(p) }}</span>
                      </div>
                      <span class="md-rt" :class="costCls(p.route?.cost)">{{ costLabel(p.route?.cost) }}</span>
                    </div>
                  </div>
                </div>
                <div class="net-peer-expand" :inert="!netExpanded[peerKey(p)]">
                  <div class="net-peer-expand-inner">
                    <div class="net-peer-info">
                      <span v-if="buildDetail(p).up" class="net-flow-up">&#8593; <b class="mono">{{ buildDetail(p).up }}</b></span>
                      <span v-if="buildDetail(p).down" class="net-flow-down">&#8595; <b class="mono">{{ buildDetail(p).down }}</b></span>
                      <span>{{ tt('version') }} <b class="mono">{{ netPeerVersion(p) }}</b></span>
                    </div>
                  </div>
                </div>
              </article>
            </div>

            <!-- Servers -->
            <div v-if="netServers.length" class="md-section">
              <div class="md-sec-hdr">
                <span class="md-sec-title">{{ tt('servers') }} ({{ netServers.length }})</span>
              </div>
              <article
                v-for="(p, si) in sortedServers"
                :key="peerKey(p)"
                class="net-peer-card net-peer-card-server"
                :class="{ 'net-peer-card-open': netExpanded[peerKey(p)] }"
                :style="{ '--card-i': si + 2 }"
                role="button"
                tabindex="0"
                :aria-expanded="!!netExpanded[peerKey(p)]"
                @click="netExpanded[peerKey(p)] = !netExpanded[peerKey(p)]"
                @keydown.enter.prevent="netExpanded[peerKey(p)] = !netExpanded[peerKey(p)]"
                @keydown.space.prevent="netExpanded[peerKey(p)] = !netExpanded[peerKey(p)]"
              >
                <div class="net-peer-main">
                  <div class="net-peer-avatar" aria-hidden="true">
                    <svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor"><path d="M7.5 6q-.625 0-1.062.438T6 7.5t.438 1.063T7.5 9t1.063-.437T9 7.5t-.437-1.062T7.5 6m0 10q-.625 0-1.062.438T6 17.5t.438 1.063T7.5 19t1.063-.437T9 17.5t-.437-1.062T7.5 16M4 3h16q.425 0 .713.288T21 4v7q0 .425-.288.713T20 12H4q-.425 0-.712-.288T3 11V4q0-.425.288-.712T4 3m0 10h16q.425 0 .713.288T21 14v7q0 .425-.288.713T20 22H4q-.425 0-.712-.288T3 21v-7q0-.425.288-.712T4 13" /></svg>
                  </div>
                  <div class="net-peer-body">
                    <div class="net-peer-row">
                      <span class="net-peer-name" :title="netPeerTitle(p, true)">{{ netPeerTitle(p, true) }}</span>
                      <span v-if="buildDetail(p).lat" class="net-peer-ping">{{ qualityText(buildDetail(p).lat, buildDetail(p).loss) }}</span>
                      <span v-else class="net-peer-ping net-peer-ping-muted">--</span>
                    </div>
                    <div class="net-peer-row net-peer-row-bottom">
                      <div class="net-peer-left">
                        <span v-if="natLabel(p.route?.stun_info).text" class="md-chip md-chip-nat" :class="natLabel(p.route?.stun_info).cls">{{ natLabel(p.route?.stun_info).text }}</span>
                        <span v-for="px in peerPrefixes(p)" :key="px" class="md-chip md-chip-prefix">{{ px }}</span>
                        <span v-if="peerProtocols(p)" class="md-chip md-chip-proto">{{ peerProtocols(p) }}</span>
                      </div>
                      <span class="md-rt" :class="costCls(p.route?.cost)">{{ costLabel(p.route?.cost) }}</span>
                    </div>
                  </div>
                </div>
                <div class="net-peer-expand" :inert="!netExpanded[peerKey(p)]">
                  <div class="net-peer-expand-inner">
                    <div class="net-peer-info">
                      <span v-if="buildDetail(p).up" class="net-flow-up">&#8593; <b class="mono">{{ buildDetail(p).up }}</b></span>
                      <span v-if="buildDetail(p).down" class="net-flow-down">&#8595; <b class="mono">{{ buildDetail(p).down }}</b></span>
                      <span>{{ tt('version') }} <b class="mono">{{ netPeerVersion(p) }}</b></span>
                    </div>
                  </div>
                </div>
              </article>
            </div>

            <div v-if="!netPeers.length && !netServers.length" class="flex flex-col items-center justify-center py-12 gap-3 opacity-50">
              <template v-if="netDiscovering || netLoading">
                <i class="pi pi-spin pi-spinner text-xl md-text-muted" /><div class="text-base md-text-muted">
                  {{ tt('discoveringPeers') }}
                </div>
              </template>
              <template v-else>
                <div class="text-base md-text-muted">
                  {{ tt('noPeersConnected') }}
                </div>
              </template>
            </div>
          </div>
        </div>
      </template>
    </div>

    <!-- ==================== Router Tab ==================== -->
    <div v-show="activeTab === 'luci'" class="md-page md-page-bg" :class="{ 'page-active': activeTab === 'luci' }">
      <header class="md-hdr">
        <span class="md-hdr-title">{{ currentLuciRouter?.ip || tt('routers') }}</span>
        <span v-if="currentLuciRouter && getWolPathType() === 'tunnel'" class="md-chip">{{ tt('etLan') }}</span>
        <span v-else-if="currentLuciRouter && getWolPathType() === 'lan'" class="md-chip">{{ tt('lanDirect') }}</span>
        <div class="flex-1" />
        <button v-if="proxyUrl" class="md-hdr-btn md-hdr-btn-glass" :title="tt('refresh')" @click="refreshLuciIframe">
          <svg width="20" height="20" viewBox="0 0 1024 1024" fill="currentColor"><path d="M128 170.666667l92.330667 92.330666A382.378667 382.378667 0 0 1 512 128c211.754667 0 384 172.288 384 384h-85.333333c0-164.693333-134.016-298.666667-298.666667-298.666667a297.557333 297.557333 0 0 0-231.125333 110.208L384 426.666667H128V170.666667z m768 682.666666v-256h-256l103.125333 103.125334A297.514667 297.514667 0 0 1 512 810.666667c-164.650667 0-298.666667-134.016-298.666667-298.666667H128c0 211.754667 172.245333 384 384 384a382.378667 382.378667 0 0 0 291.669333-134.997333L896 853.333333z" /></svg>
        </button>
        <div style="position:relative">
          <button class="md-hdr-btn md-hdr-btn-glass md-switch-btn" :title="tt('switchRouter')" @click.stop="showLuciMenu = !showLuciMenu">
            <svg width="20" height="20" viewBox="0 0 1024 1024" fill="currentColor"><path d="M900.4 424.87c19.47 0 37.03-11.73 44.49-29.73 7.46-17.98 3.33-38.7-10.43-52.48L713.97 122.19c-7.3-7.3-19.12-7.3-26.42 0l-41.69 41.69c-7.3 7.3-7.3 19.13 0 26.42l138.28 138.27H86.32c-10.19 0-18.46 8.26-18.46 18.46v59.39c0 10.19 8.26 18.46 18.46 18.46H900.4zM937.65 598.72H123.8c-19.47 0-37.03 11.73-44.49 29.73-7.46 17.98-3.33 38.7 10.43 52.48l220.49 220.48c7.3 7.3 19.12 7.3 26.42 0l41.69-41.69c7.3-7.3 7.3-19.13 0-26.42L240.06 695.02h697.59c10.32 0 18.68-8.37 18.68-18.68v-58.93c0-10.32-8.36-18.69-18.68-18.69z" /></svg>
          </button>
          <div v-if="showLuciMenu" class="md-switch-menu" @click.stop>
            <div class="md-sw-accent" @click="openLuciEditorFn">
              <span class="md-sw-ico"><svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M3 17.25V21h3.75L17.81 9.94l-3.75-3.75L3 17.25zM20.71 7.04c.39-.39.39-1.02 0-1.41l-2.34-2.34a.9959.9959 0 0 0-1.41 0l-1.83 1.83 3.75 3.75 1.83-1.83z" /></svg></span>
              <span class="md-sw-label">{{ tt('editRouter') }}</span>
            </div>
            <template v-if="luciRouters.length">
              <div class="md-sw-divider" />
              <div class="md-sw-list">
                <div v-for="(r, i) in luciRouters" :key="r.ip" class="md-sw-item" :class="{ 'md-sw-item-on': i === luciIdx }" @click="switchLuciRouter(i)">
                  <span class="md-sw-ico" aria-hidden="true">
                    <svg v-if="i === luciIdx" width="18" height="18" viewBox="0 0 24 24" fill="currentColor"><path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm-2 15-5-5 1.41-1.41L10 14.17l7.59-7.59L19 8l-9 9z" /></svg>
                  </span>
                  <span class="md-sw-label">{{ r.name || r.ip }}</span>
                  <span v-if="r.name" class="md-sw-sub mono">{{ r.ip }}</span>
                </div>
              </div>
            </template>
          </div>
        </div>
      </header>
      <div class="md-iframe-area">
        <div v-if="!luciRouters.length" class="md-empty">
          <div class="md-empty-ico" aria-hidden="true">
            <svg width="44" height="44" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="8" /><path d="m15.2 8.8-1.7 4.7-4.7 1.7 1.7-4.7 4.7-1.7Z" /></svg>
          </div>
          <div class="md-empty-text">
            {{ tt('emptyRouter') }}
          </div>
        </div>
        <iframe v-else-if="luciIframeSrc" :key="luciIframeKey" :src="luciIframeSrc" class="luci-iframe" />
        <div v-else class="flex flex-col items-center justify-center h-full gap-3">
          <svg class="animate-spin" width="32" height="32" viewBox="0 0 24 24" fill="var(--muted)"><path d="M12 4V2A10 10 0 0 0 2 12h2a8 8 0 0 1 8-8z" /></svg>
          <div class="text-base md-text-muted">
            {{ tt('connectingRouter') }}
          </div>
        </div>
      </div>
    </div>

    <!-- ==================== Settings Tab ==================== -->
    <div v-show="activeTab === 'settings'" class="md-page md-page-bg" :class="{ 'page-active': activeTab === 'settings' }">
      <header class="md-hdr">
        <span class="md-hdr-title">{{ tt('settings') }}</span>
        <div class="flex-1" />
        <div style="width:36px" />
      </header>
      <div class="md-scroll-view">
        <div class="md-scroll-content">
          <!-- Settings Hero Card -->
          <div class="md-card md-hero md-hero-blue">
            <div class="md-hero-head">
              <div class="flex-1 min-w-0">
                <div class="md-hero-title">
                  EasyTier
                </div>
                <div class="md-hero-text">
                  {{ locale === 'cn' ? '异地组网和远程设备管理' : 'Virtual networking & remote device management' }}
                </div>
              </div>
              <button class="md-settings-btn md-settings-btn-primary" style="white-space:nowrap" @click="showAboutDlg = true">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10" /><line x1="12" y1="16" x2="12" y2="12" /><line x1="12" y1="8" x2="12.01" y2="8" /></svg>
                v{{ pkg.version }}
              </button>
            </div>
            <div class="md-hero-metrics">
              <div class="md-hero-metric">
                <div class="md-hero-mv">
                  {{ wolDevices.length }}
                </div>
                <div class="md-hero-ml">
                  {{ locale === 'cn' ? '电脑' : 'PCs' }}
                </div>
              </div>
              <div class="md-hero-metric">
                <div class="md-hero-mv">
                  {{ luciRouters.length }}
                </div>
                <div class="md-hero-ml">
                  {{ locale === 'cn' ? '路由器' : 'Routers' }}
                </div>
              </div>
              <div class="md-hero-metric">
                <div class="md-hero-mv">
                  {{ networks.length }}
                </div>
                <div class="md-hero-ml">
                  {{ locale === 'cn' ? '网络' : 'Networks' }}
                </div>
              </div>
            </div>
          </div>

          <div class="md-card md-settings-card">
            <div class="md-row">
              <div class="md-symbol" :style="settingsIconStyle('home')">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" /><polyline points="9 22 9 12 15 12 15 22" /></svg>
              </div>
              <div class="flex-1">
                <div class="md-name">
                  {{ tt('defaultHome') }}
                </div>
                <div class="md-sub">
                  {{ tt('defaultHomeDesc') }}
                </div>
              </div>
              <select class="md-select" :value="defaultTab" @change="setDefaultTab(($event.target as HTMLSelectElement).value as Tab)" @click.stop>
                <option value="wol">
                  {{ tt('wolTab') }}
                </option>
                <option value="luci">
                  {{ tt('luciTab') }}
                </option>
                <option value="net">
                  {{ tt('netTab') }}
                </option>
              </select>
            </div>
          </div>
          <div class="md-card md-settings-card">
            <div class="md-row">
              <div class="md-symbol" :style="settingsIconStyle('theme')">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="5" /><line x1="12" y1="1" x2="12" y2="3" /><line x1="12" y1="21" x2="12" y2="23" /><line x1="4.22" y1="4.22" x2="5.64" y2="5.64" /><line x1="18.36" y1="18.36" x2="19.78" y2="19.78" /><line x1="1" y1="12" x2="3" y2="12" /><line x1="21" y1="12" x2="23" y2="12" /><line x1="4.22" y1="19.78" x2="5.64" y2="18.36" /><line x1="18.36" y1="5.64" x2="19.78" y2="4.22" /></svg>
              </div>
              <div class="flex-1">
                <div class="md-name">
                  {{ tt('theme') }}
                </div>
                <div class="md-sub">
                  {{ tt('themeDesc') }}
                </div>
              </div>
              <select class="md-select" :value="themeMode" @change="themeMode = ($event.target as HTMLSelectElement).value" @click.stop>
                <option value="auto">
                  {{ tt('themeAuto') }}
                </option>
                <option value="light">
                  {{ tt('themeLight') }}
                </option>
                <option value="dark">
                  {{ tt('themeDark') }}
                </option>
              </select>
            </div>
          </div>
          <div class="md-card md-settings-card" @click="toggleLang">
            <div class="md-row">
              <div class="md-symbol" :style="settingsIconStyle('lang')">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10" /><path d="M2 12h20" /><path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z" /></svg>
              </div>
              <div class="flex-1">
                <div class="md-name">
                  {{ tt('language') }}
                </div>
                <div class="md-sub">
                  {{ tt('languageDesc') }}
                </div>
              </div>
              <span class="md-label-stack"><b>{{ locale === 'cn' ? '中文' : 'English' }}</b><span>{{ locale === 'cn' ? 'Chinese' : '英文' }}</span></span>
            </div>
          </div>
          <div class="md-card md-settings-card" @click="showDebug = !showDebug">
            <div class="md-row">
              <div class="md-symbol" :style="settingsIconStyle('debug')">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="16 18 22 12 16 6" /><polyline points="8 6 2 12 8 18" /></svg>
              </div>
              <div class="flex-1">
                <div class="md-name">
                  {{ tt('debug') }}
                </div>
                <div class="md-sub">
                  {{ tt('debugDesc') }}
                </div>
              </div>
              <span class="md-toggle" :class="{ 'md-toggle-on': showDebug }" />
            </div>
          </div>
          <div v-if="showDebug" class="md-card md-settings-card" @click="router.push('/')">
            <div class="md-row">
              <div class="md-symbol" :style="settingsIconStyle('advanced')">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z" /></svg>
              </div>
              <div class="flex-1">
                <div class="md-name">
                  {{ tt('advancedSettings') }}
                </div>
                <div class="md-sub">
                  {{ tt('advancedSettingsDesc') }}
                </div>
              </div>
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="var(--muted)" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" opacity="0.5"><path d="M9 18l6-6-6-6" /></svg>
            </div>
          </div>
          <div class="md-card md-settings-card">
            <div class="md-row">
              <div class="md-symbol" :style="settingsIconStyle('config')">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" /><polyline points="7 10 12 15 17 10" /><line x1="12" y1="15" x2="12" y2="3" /></svg>
              </div>
              <div class="flex-1">
                <div class="md-name">
                  {{ tt('oneClickConfig') }}
                </div>
                <div class="md-sub">
                  {{ tt('oneClickConfigDesc') }}
                </div>
              </div>
              <button class="md-settings-btn md-settings-btn-export" @click.stop="doExport">
                {{ tt('exportLabel') }}
              </button>
              <button class="md-settings-btn md-settings-btn-primary" @click.stop="openImportDlg">
                {{ tt('importLabel') }}
              </button>
            </div>
          </div>
          <div class="md-card md-settings-card" @click="showHelpDlg = true">
            <div class="md-row">
              <div class="md-symbol" :style="settingsIconStyle('help')">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10" /><path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3" /><line x1="12" y1="17" x2="12.01" y2="17" /></svg>
              </div>
              <div class="flex-1">
                <div class="md-name">
                  {{ tt('help') }}
                </div>
                <div class="md-sub">
                  {{ tt('helpDesc') }}
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>

    <!-- ==================== Bottom Tab Bar ==================== -->
    <nav class="md-tabs" aria-label="Tab bar">
      <button class="md-tab" :class="{ 'md-tab-active': activeTab === 'wol' }" :aria-current="activeTab === 'wol' ? 'page' : 'false'" @click="switchTab('wol')">
        <span class="md-tab-icon"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="5" width="16" height="14" rx="3" /><path d="M7 9h10" /><path d="M7 13h6" /></svg></span>
        <span class="md-tab-label">{{ tt('wol') }}</span>
      </button>
      <button class="md-tab" :class="{ 'md-tab-active': activeTab === 'luci' }" :aria-current="activeTab === 'luci' ? 'page' : 'false'" @click="switchTab('luci')">
        <span class="md-tab-icon"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="8" /><path d="m15.2 8.8-1.7 4.7-4.7 1.7 1.7-4.7 4.7-1.7Z" /></svg></span>
        <span class="md-tab-label">{{ tt('routers') }}</span>
      </button>
      <button class="md-tab" :class="{ 'md-tab-active': activeTab === 'net' }" :aria-current="activeTab === 'net' ? 'page' : 'false'" @click="switchTab('net')">
        <span class="md-tab-icon"><svg viewBox="-4 -4 32 32" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="m12.83 2.18a2 2 0 0 0-1.66 0L2.6 6.08a1 1 0 0 0 0 1.83l8.58 3.91a2 2 0 0 0 1.66 0l8.58-3.9a1 1 0 0 0 0-1.83Z" /><path d="m22 17.65-9.17 4.16a2 2 0 0 1-1.66 0L2 17.65" /><path d="m22 12.65-9.17 4.16a2 2 0 0 1-1.66 0L2 12.65" /></svg></span>
        <span class="md-tab-label">{{ tt('network') }}</span>
      </button>
      <button class="md-tab" :class="{ 'md-tab-active': activeTab === 'settings' }" :aria-current="activeTab === 'settings' ? 'page' : 'false'" @click="switchTab('settings')">
        <span class="md-tab-icon"><svg viewBox="-4 -4 32 32" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z" /></svg></span>
        <span class="md-tab-label">{{ tt('settings') }}</span>
      </button>
    </nav>

    <!-- ==================== Dialogs ==================== -->
    <div v-if="showWolEditor" class="md-sheet-scrim" @click.self="showWolEditor = false">
      <div class="md-sheet" role="dialog" aria-modal="true" :aria-label="tt('editDevicesToml')">
        <div v-sheet-drag="{ close: () => showWolEditor = false }" class="md-sheet-handle" aria-hidden="true" />
        <div class="md-sheet-head">
          <div class="md-sheet-titles">
            <div class="md-sheet-title">
              {{ tt('editDevicesToml') }}
            </div>
          </div>
        </div>
        <div class="md-sheet-body">
          <div class="md-sheet-field">
            <textarea ref="wolTextareaRef" v-model="wolToml" rows="14" class="md-sheet-textarea" spellcheck="false" placeholder="[[device]]&#10;name = &quot;My PC&quot;&#10;mac = &quot;AA:BB:CC:DD:EE:FF&quot;&#10;ip = &quot;192.168.2.2&quot;&#10;interface = &quot;br-lan&quot;&#10;router_ip = &quot;192.168.2.1&quot;&#10;agent_port = 32249&#10;token = &quot;pc-agent-token&quot;&#10;rdp_user = &quot;user&quot;&#10;rdp_password = &quot;pass&quot;&#10;commands = [&#10; { name = &quot;Ping&quot;, command = &quot;ping -n 4 127.0.0.1&quot;, mode = &quot;INSTANT&quot; },&#10;]" @focus="growSheetTextarea($event.target)" @input="growSheetTextarea($event.target)" />
          </div>
        </div>
        <div class="md-sheet-ft">
          <button class="md-dlg-btn" @click="importFromClipboard('wol')">
            {{ tt('importFromClipboard') }}
          </button>
          <div class="flex-1" />
          <button class="md-dlg-btn" @click="showWolEditor = false">
            {{ tt('cancel') }}
          </button>
          <button class="pc-btn-filled" @click="saveWolConfig">
            {{ tt('save') }}
          </button>
        </div>
      </div>
    </div>

    <div v-if="showNetEditor" class="md-sheet-scrim" @click.self="showNetEditor = false">
      <div class="md-sheet" role="dialog" aria-modal="true" :aria-label="tt('editConfigDialog')">
        <div v-sheet-drag="{ close: () => showNetEditor = false }" class="md-sheet-handle" aria-hidden="true" />
        <div class="md-sheet-head">
          <div class="md-sheet-titles">
            <div class="md-sheet-title">
              {{ tt('editConfigDialog') }}
            </div>
          </div>
        </div>
        <div class="md-sheet-body">
          <div class="md-sheet-field">
            <textarea ref="netTextareaRef" v-model="editingNetToml" rows="16" class="md-sheet-textarea" spellcheck="false" placeholder="instance_name = &quot;my-network&quot;&#10;..." @focus="growSheetTextarea($event.target)" @input="growSheetTextarea($event.target)" />
          </div>
        </div>
        <div class="md-sheet-ft">
          <button class="md-dlg-btn" @click="importFromClipboard('net')">
            {{ tt('importFromClipboard') }}
          </button>
          <div class="flex-1" />
          <button class="md-dlg-btn" @click="showNetEditor = false">
            {{ tt('cancel') }}
          </button>
          <button class="pc-btn-filled" :disabled="savingNet" @click="saveNetConfig">
            {{ savingNet ? '...' : tt('save') }}
          </button>
        </div>
      </div>
    </div>

    <!-- LuCI Router Config Editor -->
    <div v-if="showLuciEditor" class="md-sheet-scrim" @click.self="showLuciEditor = false">
      <div class="md-sheet" role="dialog" aria-modal="true" :aria-label="tt('editRoutersToml')">
        <div v-sheet-drag="{ close: () => showLuciEditor = false }" class="md-sheet-handle" aria-hidden="true" />
        <div class="md-sheet-head">
          <div class="md-sheet-titles">
            <div class="md-sheet-title">
              {{ tt('editRoutersToml') }}
            </div>
          </div>
        </div>
        <div class="md-sheet-body">
          <div class="md-sheet-field">
            <textarea v-model="luciToml" rows="12" class="md-sheet-textarea" spellcheck="false" placeholder="[[router]]&#10;name = &quot;Home Router&quot;&#10;ip = &quot;192.168.2.1&quot;&#10;username = &quot;root&quot;&#10;password = &quot;admin&quot;&#10;rtoken = &quot;app-api-token&quot;" @focus="growSheetTextarea($event.target)" @input="growSheetTextarea($event.target)" />
          </div>
        </div>
        <div class="md-sheet-ft">
          <button class="md-dlg-btn" @click="importFromClipboard('luci')">
            {{ tt('importFromClipboard') }}
          </button>
          <div class="flex-1" />
          <button class="md-dlg-btn" @click="showLuciEditor = false">
            {{ tt('cancel') }}
          </button>
          <button class="pc-btn-filled" @click="saveLuciConfig">
            {{ tt('save') }}
          </button>
        </div>
      </div>
    </div>

    <!-- Command execution flow drawer: confirm -> progress -> result -->
    <div v-if="execFlow.visible" class="md-sheet-scrim" @click.self="closeExecFlow">
      <div ref="execSheetEl" class="md-sheet exec-flow-sheet" role="dialog" aria-modal="true">
        <div v-sheet-drag="{ close: closeExecFlow, canClose: () => execFlow.pane !== 'progress' }" class="md-sheet-handle" aria-hidden="true" />
        <div class="exec-flow-track" :class="`exec-at-${execFlow.pane}`">
          <div ref="execPaneConfirm" class="exec-flow-pane">
            <span class="exec-confirm-icon" aria-hidden="true">
              <svg v-if="execFlow.confirmIcon === 'power'" width="32" height="32" viewBox="0 0 24 24" fill="currentColor"><path d="M13 3h-2v10h2V3zm4.83 2.17-1.42 1.42C17.99 7.86 19 9.81 19 12c0 3.87-3.13 7-7 7s-7-3.13-7-7c0-2.19 1.01-4.14 2.58-5.42L6.17 5.17C4.23 6.82 3 9.26 3 12c0 4.97 4.03 9 9 9s9-4.03 9-9c0-2.74-1.23-5.18-3.17-6.83z" /></svg>
              <svg v-else-if="execFlow.confirmIcon === 'dns'" width="32" height="32" viewBox="0 0 24 24" fill="currentColor"><path d="M7.5 6q-.625 0-1.062.438T6 7.5t.438 1.063T7.5 9t1.063-.437T9 7.5t-.437-1.062T7.5 6m0 10q-.625 0-1.062.438T6 17.5t.438 1.063T7.5 19t1.063-.437T9 17.5t-.437-1.062T7.5 16M4 3h16q.425 0 .713.288T21 4v7q0 .425-.288.713T20 12H4q-.425 0-.712-.288T3 11V4q0-.425.288-.712T4 3m0 10h16q.425 0 .713.288T21 14v7q0 .425-.288.713T20 22H4q-.425 0-.712-.288T3 21v-7q0-.425.288-.712T4 13" /></svg>
              <svg v-else-if="execFlow.confirmIcon === 'session'" width="32" height="32" viewBox="0 0 24 24" fill="currentColor"><path d="M13 21q-.425 0-.712-.288T12 20t.288-.712T13 19h6V5h-6q-.425 0-.712-.288T12 4t.288-.712T13 3h6q.825 0 1.413.588T21 5v14q0 .825-.587 1.413T19 21zm-1.825-8H4q-.425 0-.712-.288T3 12t.288-.712T4 11h7.175L9.3 9.125q-.275-.275-.275-.675t.275-.7t.7-.313t.725.288L14.3 11.3q.3.3.3.7t-.3.7l-3.575 3.575q-.3.3-.712.288T9.3 16.25q-.275-.3-.262-.712t.287-.688z" /></svg>
              <svg v-else width="32" height="32" viewBox="0 0 24 24" fill="currentColor"><path d="M9 15H5.9q-.6 0-.888-.537t.063-1.038l7.475-10.75q.25-.35.65-.487t.825.012t.625.525t.15.8L14 10h3.875q.65 0 .913.575t-.163 1.075L10.4 21.5q-.275.325-.675.425t-.775-.075t-.587-.537t-.163-.788z" /></svg>
            </span>
            <h3 class="exec-confirm-title">
              {{ execFlow.confirmTitle }}
            </h3>
            <p v-if="execFlow.confirmSubtitle" class="cmd-confirm-text">
              {{ execFlow.confirmSubtitle }}
            </p>
            <pre v-if="execFlow.confirmCode" class="cmd-confirm-code mono">{{ execFlow.confirmCode }}</pre>
            <div class="cmd-confirm-actions">
              <button class="md-dlg-btn" type="button" @click="closeExecFlow">
                {{ execFlow.confirmBlocked ? tt('close') : tt('cancel') }}
              </button>
              <button class="pc-btn-filled" type="button" :disabled="execFlow.confirmBlocked" @click="acceptExecConfirm">
                {{ locale === 'cn' ? '执行' : 'Run' }}
              </button>
            </div>
          </div>
          <div ref="execPaneProgress" class="exec-flow-pane">
            <div class="exec-flow-head">
              <div class="exec-flow-titles">
                <div class="md-sheet-title">
                  {{ locale === 'cn' ? '正在执行命令' : 'Running command' }}
                </div>
                <div class="md-sheet-sub">
                  {{ execFlow.subtitle }}
                </div>
              </div>
            </div>
            <div class="exec-seg-progress" aria-hidden="true">
              <div v-for="(s, si) in execFlow.steps" :key="`seg${si}-${execFlow.runId}`" class="exec-seg">
                <div class="exec-seg-fill" :class="{ full: s.state === 'done' || s.state === 'skipped' }" />
              </div>
            </div>
            <div class="exec-steps">
              <div v-for="(s, si) in execFlow.steps" :key="`step${si}-${execFlow.runId}`" class="exec-step" :class="s.state" :style="{ animationDelay: `${si * 0.1}s` }">
                <span class="exec-step-icon"><span class="exec-step-spinner" /><span class="exec-step-check" /></span>
                <div class="exec-step-info">
                  <div class="exec-step-name">
                    {{ s.name }}
                  </div>
                  <div class="exec-step-state">
                    {{ s.text }}
                  </div>
                </div>
              </div>
            </div>
            <div class="md-sheet-ft">
              <div class="flex-1" />
              <button class="md-dlg-btn" type="button" @click="cancelCommandExecution">
                {{ locale === 'cn' ? '取消' : 'Cancel' }}
              </button>
            </div>
          </div>
          <div ref="execPaneResult" class="exec-flow-pane">
            <div class="exec-flow-head">
              <span class="md-sheet-dot" :class="execFlow.ok ? 'md-sheet-dot-ok' : 'md-sheet-dot-err'" aria-hidden="true" />
              <div class="exec-flow-titles">
                <div class="md-sheet-title">
                  {{ execFlow.ok ? (locale === 'cn' ? '执行完成' : 'Completed') : (locale === 'cn' ? '执行失败' : 'Failed') }}
                </div>
                <div class="md-sheet-sub">
                  {{ execFlow.subtitle }}
                </div>
              </div>
            </div>
            <pre class="pc-output mono" :class="{ 'pc-output-err': !execFlow.ok }">{{ execFlow.resultText }}</pre>
            <div class="md-sheet-ft">
              <button class="pc-tonal-btn" type="button" @click="copyExecResult">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M16 1H4c-1.1 0-2 .9-2 2v14h2V3h12V1zm3 4H8c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h11c1.1 0 2-.9 2-2V7c0-1.1-.9-2-2-2zm0 16H8V7h11v14z" /></svg>
                {{ locale === 'cn' ? '复制' : 'Copy' }}
              </button>
              <div class="flex-1" />
              <button class="pc-tonal-btn" type="button" @click="closeExecFlow">
                {{ tt('close') }}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>

    <!-- Manage custom commands bottom sheet -->
    <div v-if="commandManager.visible" class="md-sheet-scrim" @click.self="commandManager.visible = false">
      <div class="md-sheet" role="dialog" aria-modal="true" :aria-label="locale === 'cn' ? '管理自定义命令' : 'Manage custom commands'">
        <div v-sheet-drag="{ close: () => commandManager.visible = false }" class="md-sheet-handle" aria-hidden="true" />
        <div class="md-sheet-head">
          <div class="md-sheet-titles">
            <div class="md-sheet-title">
              {{ locale === 'cn' ? '管理自定义命令' : 'Manage custom commands' }}
            </div>
            <div class="md-sheet-sub">
              {{ managerDevice?.name }} · {{ managerDevice?.status.os || '--' }}
            </div>
          </div>
        </div>

        <div class="md-sheet-body">
          <div v-if="!managerCommands.length" class="pc-command-empty">
            <p>{{ locale === 'cn' ? '暂无命令' : 'No commands' }}</p>
          </div>
          <div v-else class="pc-manager-list">
            <div
              v-if="mgrPlaceholder()"
              class="pc-mgr-placeholder"
              :style="{ top: `${mgrDrag.phTop}px`, height: `${mgrDrag.phHeight}px` }"
              aria-hidden="true"
            />
            <div
              v-if="mgrDrag.active && mgrDrag.dropTop !== null"
              class="pc-mgr-drop-line"
              :style="{ top: `${mgrDrag.dropTop}px` }"
              aria-hidden="true"
            />
            <div
              v-for="(row, i) in mgrPageItems"
              :key="row.cmd.id || row.idx"
              class="pc-manager-item"
              :class="{ 'pc-manager-item-edit': commandManager.editingIndex === row.idx, 'pc-mgr-lift': mgrLifted(i) }"
              :style="mgrLifted(i) ? { transform: `translateY(${mgrDrag.dy}px)` } : null"
              role="button"
              tabindex="0"
              @click="startEditCommand(row.cmd, row.idx)"
              @keydown.enter.prevent="startEditCommand(row.cmd, row.idx)"
            >
              <span class="pc-mgr-grip" aria-hidden="true" @pointerdown.prevent.stop="startMgrDrag(i, $event)" @click.stop>
                <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor"><path d="M12 8c1.1 0 2-.9 2-2s-.9-2-2-2-2 .9-2 2 .9 2 2 2zm0 2c-1.1 0-2 .9-2 2s.9 2 2 2 2-.9 2-2-.9-2-2-2zm0 6c-1.1 0-2 .9-2 2s.9 2 2 2 2-.9 2-2-.9-2-2-2z" /></svg>
              </span>
              <span class="pc-menu-icon" aria-hidden="true">
                <svg v-if="row.cmd.mode === 'LONG_RUNNING'" width="20" height="20" viewBox="0 0 24 24" fill="currentColor"><path d="M7.5 6q-.625 0-1.062.438T6 7.5t.438 1.063T7.5 9t1.063-.437T9 7.5t-.437-1.062T7.5 6m0 10q-.625 0-1.062.438T6 17.5t.438 1.063T7.5 19t1.063-.437T9 17.5t-.437-1.062T7.5 16M4 3h16q.425 0 .713.288T21 4v7q0 .425-.288.713T20 12H4q-.425 0-.712-.288T3 11V4q0-.425.288-.712T4 3m0 10h16q.425 0 .713.288T21 14v7q0 .425-.288.713T20 22H4q-.425 0-.712-.288T3 21v-7q0-.425.288-.712T4 13" /></svg>
                <svg v-else-if="row.cmd.mode === 'INTERACTIVE'" width="20" height="20" viewBox="0 0 24 24" fill="currentColor"><path d="M21 2H3c-1.1 0-2 .9-2 2v12c0 1.1.9 2 2 2h7l-1 2H7v2h10v-2h-2l-1-2h7c1.1 0 2-.9 2-2V4c0-1.1-.9-2-2-2m0 14H3V4h18v12" /></svg>
                <svg v-else width="20" height="20" viewBox="0 0 24 24" fill="currentColor"><path d="M9 15H5.9q-.6 0-.888-.537t.063-1.038l7.475-10.75q.25-.35.65-.487t.825.012t.625.525t.15.8L14 10h3.875q.65 0 .913.575t-.163 1.075L10.4 21.5q-.275.325-.675.425t-.775-.075t-.587-.537t-.163-.788z" /></svg>
              </span>
              <div class="pc-command-text">
                <span>{{ row.cmd.name }}</span>
                <small class="mono" :title="row.cmd.command">{{ row.cmd.command }}</small>
              </div>
              <button class="pc-icon-btn pc-danger-icon" type="button" :aria-label="locale === 'cn' ? `删除 ${row.cmd.name}` : `Delete ${row.cmd.name}`" @click.stop="deleteManagerCommand(row.idx)">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M6 19c0 1.1.9 2 2 2h8c1.1 0 2-.9 2-2V7H6v12zM19 4h-3.5l-1-1h-5l-1 1H5v2h14V4z" /></svg>
              </button>
            </div>
          </div>

          <div v-if="mgrPages().length > 1" class="pc-cmd-pager pc-mgr-pager">
            <button class="pc-pager-btn sl" :class="{ 'pc-pager-btn-hot': mgrDrag.active && mgrDrag.hotPager === 'prev' }" type="button" data-mgr-dir="-1" :aria-label="locale === 'cn' ? '上一页' : 'Previous page'" @click.stop="stepMgrPage(-1)">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m15 18-6-6 6-6" /></svg>
            </button>
            <span class="pc-pager-text mono">{{ mgrPageIndex() + 1 }} / {{ mgrPages().length }}</span>
            <button class="pc-pager-btn sl" :class="{ 'pc-pager-btn-hot': mgrDrag.active && mgrDrag.hotPager === 'next' }" type="button" data-mgr-dir="1" :aria-label="locale === 'cn' ? '下一页' : 'Next page'" @click.stop="stepMgrPage(1)">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9 18 6-6-6-6" /></svg>
            </button>
          </div>

          <div class="pc-manager-title">
            {{ commandManager.editingIndex >= 0 ? (locale === 'cn' ? '编辑命令' : 'Edit command') : (locale === 'cn' ? '新建命令' : 'New command') }}
          </div>
          <div v-if="commandManager.error" class="pc-run-error">
            {{ commandManager.error }}
          </div>

          <label class="pc-field">
            <span>{{ locale === 'cn' ? '名称' : 'Name' }}</span>
            <input v-model="commandManager.name" maxlength="24" autocomplete="off" :placeholder="locale === 'cn' ? '例如：重启资源管理器' : 'Example: Flush DNS cache'">
          </label>

          <div class="pc-field">
            <span>{{ locale === 'cn' ? '执行模式' : 'Execution mode' }}</span>
            <div class="pc-mode-row">
              <div class="pc-mode-seg" role="group" :aria-label="locale === 'cn' ? '执行模式' : 'Execution mode'">
                <button type="button" :aria-checked="commandManager.mode === 'INSTANT'" @click="commandManager.mode = 'INSTANT'">
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M9 15H5.9q-.6 0-.888-.537t.063-1.038l7.475-10.75q.25-.35.65-.487t.825.012t.625.525t.15.8L14 10h3.875q.65 0 .913.575t-.163 1.075L10.4 21.5q-.275.325-.675.425t-.775-.075t-.587-.537t-.163-.788z" /></svg>
                  {{ locale === 'cn' ? '即时' : 'Instant' }}
                </button>
                <button type="button" :aria-checked="commandManager.mode === 'LONG_RUNNING'" @click="commandManager.mode = 'LONG_RUNNING'">
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M7.5 6q-.625 0-1.062.438T6 7.5t.438 1.063T7.5 9t1.063-.437T9 7.5t-.437-1.062T7.5 6m0 10q-.625 0-1.062.438T6 17.5t.438 1.063T7.5 19t1.063-.437T9 17.5t-.437-1.062T7.5 16M4 3h16q.425 0 .713.288T21 4v7q0 .425-.288.713T20 12H4q-.425 0-.712-.288T3 11V4q0-.425.288-.712T4 3m0 10h16q.425 0 .713.288T21 14v7q0 .425-.288.713T20 22H4q-.425 0-.712-.288T3 21v-7q0-.425.288-.712T4 13" /></svg>
                  {{ locale === 'cn' ? '长期' : 'Long-running' }}
                </button>
                <button type="button" :aria-checked="commandManager.mode === 'INTERACTIVE'" @click="commandManager.mode = 'INTERACTIVE'">
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M21 2H3c-1.1 0-2 .9-2 2v12c0 1.1.9 2 2 2h7l-1 2H7v2h10v-2h-2l-1-2h7c1.1 0 2-.9 2-2V4c0-1.1-.9-2-2-2m0 14H3V4h18v12" /></svg>
                  {{ locale === 'cn' ? '应用' : 'App' }}
                </button>
              </div>
            </div>
            <div class="pc-field-hint">{{ modeHintText }}</div>
          </div>

          <div class="pc-field">
            <span>{{ locale === 'cn' ? '用户会话' : 'User session' }}</span>
            <div class="pc-mode-row">
              <label class="pc-session-check" :class="{ on: commandManager.session }">
                <input v-model="commandManager.session" type="checkbox">
                <span class="pc-session-box" aria-hidden="true"><svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12" /></svg></span>
                <span>{{ locale === 'cn' ? '需要用户会话' : 'Requires user session' }}</span>
              </label>
            </div>
            <div class="pc-field-hint">{{ locale === 'cn' ? '勾选后命令将在 rdp_user 的桌面会话里执行（必要时先创建）。应用类命令与本选项都要求设备已配置 rdp_user，否则无法执行。' : 'The command then runs inside the rdp_user desktop session, created first when needed. App commands and this option both require rdp_user, otherwise the command cannot run.' }}</div>
          </div>

          <label class="pc-field">
            <span>{{ locale === 'cn' ? '命令' : 'Command' }}</span>
            <textarea ref="cmdInputEl" v-model="commandManager.command" rows="2" maxlength="300" class="mono" spellcheck="false" :placeholder="locale === 'cn' ? '例如：taskkill /f /im explorer.exe & start explorer.exe' : 'Example: ping -n 4 127.0.0.1'" />
          </label>
        </div>

        <div class="md-sheet-ft">
          <button v-if="commandManager.editingIndex >= 0" class="md-dlg-btn" type="button" @click="resetManagerForm">
            {{ locale === 'cn' ? '取消修改' : 'Discard edits' }}
          </button>
          <button v-else-if="managerDirty" class="md-dlg-btn" type="button" @click="resetManagerForm">
            {{ locale === 'cn' ? '清空' : 'Clear' }}
          </button>
          <div class="flex-1" />
          <button v-if="commandManager.editingIndex >= 0" class="pc-btn-filled" type="button" :disabled="!managerFormValid()" @click="submitManagerCommand">
            {{ locale === 'cn' ? '保存修改' : 'Save changes' }}
          </button>
          <button v-else-if="managerDirty" class="pc-btn-filled" type="button" :disabled="!managerFormValid()" @click="submitManagerCommand">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M19 13h-6v6h-2v-6H5v-2h6V5h2v6h6z" /></svg>
            {{ locale === 'cn' ? '新增' : 'Add' }}
          </button>
          <button v-else class="pc-btn-filled" type="button" @click="commandManager.visible = false">
            {{ locale === 'cn' ? '完成' : 'Done' }}
          </button>
        </div>
      </div>
    </div>

    <!-- Background tasks bottom sheet -->
    <div v-if="tasksSheet.visible" class="md-sheet-scrim" @click.self="closeTasksSheet">
      <div class="md-sheet" role="dialog" aria-modal="true" :aria-label="locale === 'cn' ? '后台任务' : 'Background tasks'">
        <div v-sheet-drag="{ close: closeTasksSheet }" class="md-sheet-handle" aria-hidden="true" />
        <div class="md-sheet-head">
          <div class="md-sheet-titles">
            <div class="md-sheet-title">
              {{ locale === 'cn' ? '后台任务' : 'Background tasks' }}
            </div>
            <div class="md-sheet-sub">
              {{ tasksSheet.deviceName }} · {{ locale === 'cn' ? '每 3 秒自动刷新' : 'auto-refreshes every 3s' }}
            </div>
          </div>
        </div>

        <div class="md-sheet-body">
          <div v-if="tasksSheet.error" class="pc-run-error">
            {{ tasksSheet.error }}
          </div>
          <div v-if="!tasksSheet.tasks.length" class="pc-command-empty">
            <p>{{ locale === 'cn' ? '没有运行中的任务' : 'No running tasks' }}</p>
          </div>
          <div v-else class="pc-manager-list">
            <div v-for="task in tasksSheet.tasks" :key="task.taskId" class="pc-manager-item pc-task-item">
              <span class="pc-menu-icon" aria-hidden="true">
                <svg v-if="task.mode === 'LONG_RUNNING'" width="20" height="20" viewBox="0 0 24 24" fill="currentColor"><path d="M7.5 6q-.625 0-1.062.438T6 7.5t.438 1.063T7.5 9t1.063-.437T9 7.5t-.437-1.062T7.5 6m0 10q-.625 0-1.062.438T6 17.5t.438 1.063T7.5 19t1.063-.437T9 17.5t-.437-1.062T7.5 16M4 3h16q.425 0 .713.288T21 4v7q0 .425-.288.713T20 12H4q-.425 0-.712-.288T3 11V4q0-.425.288-.712T4 3m0 10h16q.425 0 .713.288T21 14v7q0 .425-.288.713T20 22H4q-.425 0-.712-.288T3 21v-7q0-.425.288-.712T4 13" /></svg>
                <svg v-else-if="task.mode === 'INTERACTIVE'" width="20" height="20" viewBox="0 0 24 24" fill="currentColor"><path d="M21 2H3c-1.1 0-2 .9-2 2v12c0 1.1.9 2 2 2h7l-1 2H7v2h10v-2h-2l-1-2h7c1.1 0 2-.9 2-2V4c0-1.1-.9-2-2-2m0 14H3V4h18v12" /></svg>
                <svg v-else width="20" height="20" viewBox="0 0 24 24" fill="currentColor"><path d="M9 15H5.9q-.6 0-.888-.537t.063-1.038l7.475-10.75q.25-.35.65-.487t.825.012t.625.525t.15.8L14 10h3.875q.65 0 .913.575t-.163 1.075L10.4 21.5q-.275.325-.675.425t-.775-.075t-.587-.537t-.163-.788z" /></svg>
              </span>
              <div class="pc-task-main">
                <span v-if="taskName(task)" class="pc-task-name">{{ taskName(task) }}</span>
                <span class="pc-task-cmd mono" :title="task.command">{{ task.command }}</span>
                <span class="pc-task-sub">PID {{ task.pid }} · {{ locale === 'cn' ? '已运行' : 'up' }} {{ formatTaskElapsed(task.elapsedSecs) }}</span>
              </div>
              <button class="pc-icon-btn pc-danger-icon" type="button" :aria-label="locale === 'cn' ? '停止该任务' : 'Stop task'" @click.stop="confirmStopTask(task)">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M9 16h6q.425 0 .713-.288T16 15V9q0-.425-.288-.712T15 8H9q-.425 0-.712.288T8 9v6q0 .425.288.713T9 16m3 6q-2.075 0-3.9-.788t-3.175-2.137T2.788 15.9T2 12t.788-3.9t2.137-3.175T8.1 2.788T12 2t3.9.788t3.175 2.137T21.213 8.1T22 12t-.788 3.9t-2.137 3.175t-3.175 2.138T12 22" /></svg>
              </button>
            </div>
          </div>
        </div>

        <div class="md-sheet-ft">
          <button class="pc-tonal-btn" type="button" :disabled="tasksSheet.loading" @click="refreshAgentTasks()">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M17.65 6.35a7.95 7.95 0 0 0-6.48-2.31c-4.24.37-7.57 3.9-7.14 8.14.35 3.86 3.61 6.84 7.48 6.84 1.24 0 2.41-.32 3.44-.87l-1.43-1.43a5.1 5.1 0 0 1-7.27-4.94c.24-2.71 2.49-4.86 5.21-4.93.27-.01.52 0 .77.03 1.1.16 2.1.67 2.88 1.42L12 13h8V5z" /></svg>
            {{ locale === 'cn' ? '刷新' : 'Refresh' }}
          </button>
          <div class="flex-1" />
          <button class="pc-btn-filled" type="button" @click="closeTasksSheet">
            {{ tt('close') }}
          </button>
        </div>
      </div>
    </div>

    <!-- Shared action confirmation dialog (run / shutdown / stop) -->
    <div v-if="actionConfirm.visible" class="cmd-confirm-scrim" @click.self="closeActionConfirm">
      <div class="cmd-confirm-card" role="alertdialog" aria-modal="true" :aria-label="actionConfirm.title">
        <div v-sheet-drag="{ close: closeActionConfirm }" class="md-sheet-handle" aria-hidden="true" />
        <span class="cmd-confirm-icon" :class="{ danger: actionConfirm.danger }" aria-hidden="true">
          <svg v-if="actionConfirm.iconKind === 'power'" width="32" height="32" viewBox="0 0 24 24" fill="currentColor"><path d="M13 3h-2v10h2V3zm4.83 2.17-1.42 1.42C17.99 7.86 19 9.81 19 12c0 3.87-3.13 7-7 7s-7-3.13-7-7c0-2.19 1.01-4.14 2.58-5.42L6.17 5.17C4.23 6.82 3 9.26 3 12c0 4.97 4.03 9 9 9s9-4.03 9-9c0-2.74-1.23-5.18-3.17-6.83z" /></svg>
          <svg v-else-if="actionConfirm.iconKind === 'dns'" width="32" height="32" viewBox="0 0 24 24" fill="currentColor"><path d="M7.5 6q-.625 0-1.062.438T6 7.5t.438 1.063T7.5 9t1.063-.437T9 7.5t-.437-1.062T7.5 6m0 10q-.625 0-1.062.438T6 17.5t.438 1.063T7.5 19t1.063-.437T9 17.5t-.437-1.062T7.5 16M4 3h16q.425 0 .713.288T21 4v7q0 .425-.288.713T20 12H4q-.425 0-.712-.288T3 11V4q0-.425.288-.712T4 3m0 10h16q.425 0 .713.288T21 14v7q0 .425-.288.713T20 22H4q-.425 0-.712-.288T3 21v-7q0-.425.288-.712T4 13" /></svg>
          <svg v-else-if="actionConfirm.iconKind === 'session'" width="32" height="32" viewBox="0 0 24 24" fill="currentColor"><path d="M13 21q-.425 0-.712-.288T12 20t.288-.712T13 19h6V5h-6q-.425 0-.712-.288T12 4t.288-.712T13 3h6q.825 0 1.413.588T21 5v14q0 .825-.587 1.413T19 21zm-1.825-8H4q-.425 0-.712-.288T3 12t.288-.712T4 11h7.175L9.3 9.125q-.275-.275-.275-.675t.275-.7t.7-.313t.725.288L14.3 11.3q.3.3.3.7t-.3.7l-3.575 3.575q-.3.3-.712.288T9.3 16.25q-.275-.3-.262-.712t.287-.688z" /></svg>
          <svg v-else-if="actionConfirm.iconKind === 'trash'" width="32" height="32" viewBox="0 0 24 24" fill="currentColor"><path d="M6 19c0 1.1.9 2 2 2h8c1.1 0 2-.9 2-2V7H6v12zM19 4h-3.5l-1-1h-5l-1 1H5v2h14V4z" /></svg>
          <svg v-else width="32" height="32" viewBox="0 0 24 24" fill="currentColor"><path d="M9 15H5.9q-.6 0-.888-.537t.063-1.038l7.475-10.75q.25-.35.65-.487t.825.012t.625.525t.15.8L14 10h3.875q.65 0 .913.575t-.163 1.075L10.4 21.5q-.275.325-.675.425t-.775-.075t-.587-.537t-.163-.788z" /></svg>
        </span>
        <h3 class="cmd-confirm-title">
          {{ actionConfirm.title }}
        </h3>
        <p v-if="actionConfirm.subtitle" class="cmd-confirm-text">
          {{ actionConfirm.subtitle }}
        </p>
        <pre v-if="actionConfirm.code" class="cmd-confirm-code mono">{{ actionConfirm.code }}</pre>
        <div class="cmd-confirm-actions">
          <button class="md-dlg-btn" type="button" @click="closeActionConfirm">
            {{ tt('cancel') }}
          </button>
          <button class="pc-btn-filled" :class="{ danger: actionConfirm.danger }" type="button" @click="acceptActionConfirm">
            {{ actionConfirm.okText }}
          </button>
        </div>
      </div>
    </div>

    <!-- Delete Confirm Dialog -->
    <div v-if="showDeleteConfirm" class="md-sheet-scrim" @click.self="showDeleteConfirm = false">
      <div class="md-sheet" role="dialog" aria-modal="true" :aria-label="tt('delete')">
        <div v-sheet-drag="{ close: () => showDeleteConfirm = false }" class="md-sheet-handle" aria-hidden="true" />
        <div class="md-sheet-head">
          <div class="md-sheet-titles">
            <div class="md-sheet-title">
              {{ tt('delete') }}
            </div>
          </div>
        </div>
        <div class="md-sheet-body">
          <p class="md-sheet-msg">
            {{ tt('deleteNetworkConfirm') }}
          </p>
        </div>
        <div class="md-sheet-ft">
          <div class="flex-1" />
          <button class="md-dlg-btn" @click="showDeleteConfirm = false">
            {{ tt('cancel') }}
          </button>
          <button class="pc-btn-filled danger" @click="doDeleteNet">
            {{ tt('confirm') }}
          </button>
        </div>
      </div>
    </div>

    <!-- Import Config Dialog -->
    <div v-if="showImportDlg" class="md-sheet-scrim" @click.self="showImportDlg = false">
      <div class="md-sheet" role="dialog" aria-modal="true" :aria-label="tt('importConfig')">
        <div v-sheet-drag="{ close: () => showImportDlg = false }" class="md-sheet-handle" aria-hidden="true" />
        <div class="md-sheet-head">
          <div class="md-sheet-titles">
            <div class="md-sheet-title">
              {{ tt('importConfig') }}
            </div>
          </div>
        </div>
        <div class="md-sheet-body">
          <div class="md-sheet-field">
            <textarea ref="importTextareaRef" v-model="importText" rows="16" class="md-sheet-textarea" spellcheck="false" placeholder="{ &quot;v&quot;: 1, &quot;wol&quot;: &quot;...&quot;, &quot;luci&quot;: &quot;...&quot;, &quot;net&quot;: [&quot;...&quot;] }" @focus="growSheetTextarea($event.target)" @input="growSheetTextarea($event.target)" />
          </div>
        </div>
        <div class="md-sheet-ft">
          <button class="md-dlg-btn" @click="doImportFromClipboard">
            {{ tt('importFromClipboard') }}
          </button>
          <div class="flex-1" />
          <button class="md-dlg-btn" @click="showImportDlg = false">
            {{ tt('cancel') }}
          </button>
          <button class="pc-btn-filled" @click="confirmImport">
            {{ tt('save') }}
          </button>
        </div>
      </div>
    </div>

    <!-- Import Confirm Dialog -->
    <div v-if="showImportConfirm" class="md-sheet-scrim" @click.self="showImportConfirm = false">
      <div class="md-sheet" role="dialog" aria-modal="true" :aria-label="tt('importConfig')">
        <div v-sheet-drag="{ close: () => showImportConfirm = false }" class="md-sheet-handle" aria-hidden="true" />
        <div class="md-sheet-head">
          <div class="md-sheet-titles">
            <div class="md-sheet-title">
              {{ tt('importConfig') }}
            </div>
          </div>
        </div>
        <div class="md-sheet-body">
          <p class="md-sheet-msg">
            {{ tt('importConfirmMsg') }}
          </p>
        </div>
        <div class="md-sheet-ft">
          <div class="flex-1" />
          <button class="md-dlg-btn" @click="showImportConfirm = false">
            {{ tt('cancel') }}
          </button>
          <button class="pc-btn-filled" @click="executeImport">
            {{ tt('confirm') }}
          </button>
        </div>
      </div>
    </div>

    <!-- Help Dialog -->
    <div v-if="showHelpDlg" class="md-sheet-scrim" @click.self="showHelpDlg = false">
      <div class="md-sheet md-help-sheet" role="dialog" aria-modal="true" :aria-label="tt('help')">
        <div v-sheet-drag="{ close: () => showHelpDlg = false }" class="md-sheet-handle" aria-hidden="true" />
        <div class="md-sheet-head">
          <div class="md-sheet-titles">
            <div class="md-sheet-title">
              {{ tt('help') }}
            </div>
          </div>
        </div>
        <div class="md-help-tabs" role="tablist">
          <button v-for="t in HELP_DOC" :key="t.id" type="button" role="tab" class="md-help-chip" :class="{ 'md-help-chip-on': helpTab === t.id }" :aria-selected="helpTab === t.id" @click="helpTab = t.id">
            {{ hl(t.tab) }}
          </button>
        </div>
        <div class="md-sheet-body">
          <!-- Tab tip -->
          <div class="md-help-tip">
            {{ helpTipOf(helpTab) }}
          </div>

          <!-- Cards -->
          <div v-for="c in helpCardsOf(helpTab)" :key="c.id" class="md-hcard" :class="[{ 'md-hcard-open': helpOpen[c.id] }, c.adv ? 'md-hcard-adv' : '']">
            <div class="md-hcard-hd" @click="toggleHelpCard(c.id)">
              <div class="md-hcard-grp">
                <div class="md-hcard-tt">
                  {{ hl(c.title) }}
                  <span v-if="c.badge" class="md-hcard-badge" :class="`md-hcard-badge-${c.badge.toLowerCase()}`">{{ c.badge }}</span>
                </div>
                <div v-if="c.sub" class="md-hcard-ts">
                  {{ hl(c.sub) }}
                </div>
              </div>
              <svg class="md-hcard-ar" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="6 9 12 15 18 9" /></svg>
            </div>
            <div class="md-hcard-wp">
              <div class="md-hcard-in">
                <div v-for="(it, i) in c.items ?? []" :key="`i${i}`" class="md-hcard-li">
                  <b>{{ hl(it.l) }}</b><template v-if="it.t[0] || it.t[1]">{{ hl(it.t) }}</template>
                </div>
                <div v-for="(cd, i) in c.codes ?? []" :key="`c${i}`" class="md-hcard-cw">
                  <pre class="md-hcard-code">{{ cd }}</pre>
                  <button class="md-hcard-copy" @click="copyHelpCfg(cd, `${c.id}-${i}`)">
                    {{ copiedIdx === `${c.id}-${i}` ? tt('copiedCode') : tt('copyCode') }}
                  </button>
                </div>
                <div v-if="c.catalogue" class="md-hcard-blk">
                  {{ tt('helpSamplesLabel') }}
                </div>
                <div v-if="c.catalogue" class="md-hcard-cw md-hcard-cw--scroll">
                  <pre class="md-hcard-code md-hcard-code--scroll">{{ HELP_CMD_SAMPLES }}</pre>
                  <button class="md-hcard-copy" @click="copyHelpCfg(HELP_CMD_SAMPLES, `${c.id}-cat`)">
                    {{ copiedIdx === `${c.id}-cat` ? tt('copiedCode') : tt('copyCode') }}
                  </button>
                </div>
                <div v-if="c.cfg" class="md-hcard-blk">
                  {{ tt('helpFieldsLabel') }}
                </div>
                <div v-if="c.cfg" class="md-hcard-cw md-hcard-cw--scroll">
                  <pre class="md-hcard-code md-hcard-code--scroll">{{ helpCfgOf(c) }}</pre>
                  <button class="md-hcard-copy" @click="copyHelpCfg(helpCfgOf(c), `${c.id}-cfg`)">
                    {{ copiedIdx === `${c.id}-cfg` ? tt('copiedCode') : tt('copyCode') }}
                  </button>
                </div>
                <div v-if="c.warn" class="md-hcard-warn">
                  <div class="md-hcard-warn-t">
                    {{ hl(c.warn.l) }}
                  </div>
                  <div>
                    {{ hl(c.warn.t) }}
                  </div>
                  <div v-for="(wc, i) in c.warn.codes ?? []" :key="`w${i}`" class="md-hcard-cw">
                    <pre class="md-hcard-code md-hcard-code--in">{{ wc }}</pre>
                    <button class="md-hcard-copy" @click="copyHelpCfg(wc, `${c.id}-w${i}`)">
                      {{ copiedIdx === `${c.id}-w${i}` ? tt('copiedCode') : tt('copyCode') }}
                    </button>
                  </div>
                </div>
                <div v-if="c.links" class="md-about-links">
                  <a v-for="(lk, i) in c.links" :key="`l${i}`" class="md-settings-btn md-settings-btn-primary md-help-link" @click.prevent="openHelpUrl(lk.url)">
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6" /><polyline points="15 3 21 3 21 9" /><line x1="10" y1="14" x2="21" y2="3" /></svg>
                    {{ hl(lk.label) }}
                  </a>
                </div>
              </div>
            </div>
          </div>
        </div>
        <div class="md-sheet-ft">
          <div class="flex-1" />
          <button class="md-dlg-btn" @click="showHelpDlg = false">
            {{ tt('close') }}
          </button>
        </div>
      </div>
    </div>

    <!-- About Dialog -->
    <div v-if="showAboutDlg" class="md-sheet-scrim" @click.self="showAboutDlg = false">
      <div class="md-sheet md-about-dlg" role="dialog" aria-modal="true" :aria-label="tt('about')">
        <div v-sheet-drag="{ close: () => showAboutDlg = false }" class="md-sheet-handle" aria-hidden="true" />
        <div class="md-sheet-head">
          <div class="md-sheet-titles">
            <div class="md-sheet-title">
              {{ tt('about') }}
            </div>
          </div>
        </div>
        <div class="md-sheet-body">
          <!-- Positioning -->
          <div class="md-help-section">
            <div class="md-help-title">
              EasyTier + WOLPlus <span class="md-about-ver">v{{ pkg.version }}</span>
            </div>
            <div class="md-help-desc">
              {{ tt('aboutDesc') }}
            </div>
          </div>

          <!-- What it does -->
          <hr class="md-help-divider">
          <div class="md-help-section">
            <div class="md-help-title">
              {{ tt('aboutFeatTitle') }}
            </div>
            <div v-for="(p, i) in tt('aboutFeatures').split('\n')" :key="`af${i}`" class="md-help-param">
              <code>{{ p.split(' — ')[0] }}</code> — {{ p.split(' — ').slice(1).join(' — ') }}
            </div>
          </div>

          <!-- Where to go next -->
          <hr class="md-help-divider">
          <div class="md-help-section">
            <div class="md-help-title">
              {{ tt('aboutGuideTitle') }}
            </div>
            <div v-for="(p, i) in tt('aboutGuide').split('\n')" :key="`ag${i}`" class="md-help-param">
              <code>{{ p.split(' — ')[0] }}</code> — {{ p.split(' — ').slice(1).join(' — ') }}
            </div>
            <div class="md-about-links">
              <a class="md-settings-btn md-settings-btn-primary md-help-link" @click.prevent="showHelpDlg = true; showAboutDlg = false">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10" /><path d="M9.1 9a3 3 0 0 1 5.8 1c0 2-2.9 2.5-2.9 4" /><line x1="12" y1="17.5" x2="12.01" y2="17.5" /></svg>
                {{ tt('aboutHelpBtn') }}
              </a>
              <a class="md-settings-btn md-settings-btn-primary md-help-link" @click.prevent="openHelpUrl(ABOUT_DEPS_RELEASE_URL)">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" /><polyline points="7 10 12 15 17 10" /><line x1="12" y1="15" x2="12" y2="3" /></svg>
                {{ tt('aboutDepsBtn') }}
              </a>
              <a class="md-settings-btn md-settings-btn-primary md-help-link" @click.prevent="openHelpUrl(ABOUT_APP_RELEASE_URL)">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" /><polyline points="7 10 12 15 17 10" /><line x1="12" y1="15" x2="12" y2="3" /></svg>
                {{ tt('aboutAppBtn') }}
              </a>
              <a class="md-settings-btn md-settings-btn-primary md-help-link" @click.prevent="openHelpUrl(ABOUT_ASSISTANT_URL)">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6" /><polyline points="15 3 21 3 21 9" /><line x1="10" y1="14" x2="21" y2="3" /></svg>
                {{ tt('aboutAssistantBtn') }}
              </a>
            </div>
          </div>

          <!-- 项目地址 -->
          <hr class="md-help-divider">
          <div class="md-help-section">
            <div class="md-help-title">
              {{ tt('aboutLinks') }}
            </div>
            <div class="md-help-desc" style="margin-bottom:4px">
              {{ tt('aboutThisProject') }}
            </div>
            <a class="md-settings-btn md-settings-btn-primary md-help-link" @click.prevent="openHelpUrl(ABOUT_THIS_URL)">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6" /><polyline points="15 3 21 3 21 9" /><line x1="10" y1="14" x2="21" y2="3" /></svg>
              github.com/lymwhen/EasyTier
            </a>
            <div class="md-help-desc" style="margin-top:10px;margin-bottom:4px">
              {{ tt('aboutWolplusDep') }}
            </div>
            <a class="md-settings-btn md-settings-btn-primary md-help-link" @click.prevent="openHelpUrl(ABOUT_WOLPLUS_DEP_URL)">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6" /><polyline points="15 3 21 3 21 9" /><line x1="10" y1="14" x2="21" y2="3" /></svg>
              github.com/lymwhen/luci-app-wolplus
            </a>
          </div>

          <!-- 致谢与许可 -->
          <hr class="md-help-divider">
          <div class="md-help-section">
            <div class="md-help-title">
              {{ tt('aboutThanks') }}
            </div>
            <div class="md-help-desc" style="margin-bottom:4px">
              <b>EasyTier</b> — {{ tt('aboutEasyTierDesc') }}
            </div>
            <a class="md-settings-btn md-settings-btn-primary md-help-link" @click.prevent="openHelpUrl(ABOUT_EASYTIER_URL)">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6" /><polyline points="15 3 21 3 21 9" /><line x1="10" y1="14" x2="21" y2="3" /></svg>
              github.com/EasyTier/EasyTier
            </a>
            <div class="md-help-desc" style="margin-top:10px;margin-bottom:4px">
              <b>luci-app-wolplus</b> — {{ tt('aboutWolplusDesc') }}
            </div>
            <a class="md-settings-btn md-settings-btn-primary md-help-link" @click.prevent="openHelpUrl(ABOUT_WOLPLUS_URL)">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6" /><polyline points="15 3 21 3 21 9" /><line x1="10" y1="14" x2="21" y2="3" /></svg>
              github.com/animegasan/luci-app-wolplus
            </a>
            <div class="md-help-desc" style="margin-top:12px">
              <b>{{ tt('aboutLicense') }}</b> — {{ tt('aboutLicenseDesc') }}
            </div>
          </div>
        </div>
        <div class="md-sheet-ft">
          <div class="flex-1" />
          <button class="md-dlg-btn" @click="showAboutDlg = false">
            {{ tt('close') }}
          </button>
        </div>
      </div>
    </div>

    <!-- Snackbar -->
    <div v-if="snackShow" class="md-snackbar" :class="`md-snack-${snackType}`">
      <span class="md-snack-indicator" aria-hidden="true" />
      <span class="md-snack-message">{{ snackMsg }}</span>
    </div>
  </div>
</template>

<style>
:root {
  font-size: 15px;
  font-family:
    -apple-system, BlinkMacSystemFont, 'SF Pro Display', 'SF Pro Text', 'Segoe UI', Roboto, 'PingFang SC',
    'Microsoft YaHei', sans-serif;
  color-scheme: light;
  --bg: #f1f1f0;
  --ink: #0d1117;
  --muted: #6f716f;
  --line: rgba(36, 38, 36, 0.12);
  --panel: rgba(252, 252, 250, 0.2);
  --panel-strong: rgba(255, 255, 255, 0.82);
  --accent: #0a84ff;
  --accent-soft: rgba(10, 132, 255, 0.14);
  --green: #30d158;
  --chart-cpu: #1976d2;
  --chart-mem: #e57373;
  --chart-gpu: #7c4dff;
  --chart-disk-r: #43a047;
  --chart-disk-w: #ff9800;
  --chart-net-up: #43a047;
  --chart-net-down: #1e88e5;
  --pc-series-1: #2a78d6;
  --pc-series-2: #eb6834;
  --pc-grid: rgba(68, 71, 78, 0.14);
  --pc-good: #0ca30c;
  --pc-good-container: #c4eed0;
  --pc-warn: #fab219;
  --pc-off: #8e9099;
  --pc-bg: #f9f9ff;
  --pc-surface-lowest: #fff;
  --pc-surface-low: #f3f3fa;
  --pc-surface: #ededf4;
  --pc-surface-high: #e7e8ee;
  --pc-surface-highest: #e2e2e9;
  --pc-card-bg: #fff;
  --pc-card-open-bg: #fff;
  --pc-child-bg: #f5f6f9;
  --pc-child-icon-bg: #fff;
  --pc-on-surface: #191c20;
  --pc-on-surface-var: #44474e;
  --pc-outline: #74777f;
  --pc-outline-var: #c4c6d0;
  --pc-primary: #415f91;
  --pc-primary-container: #d6e3ff;
  --pc-on-primary-container: #001b3e;
  --pc-secondary-container: #dae2f9;
  --pc-on-secondary-container: #131c2b;
  --pc-error: #ba1a1a;
  --pw-on-bg: var(--n3-good-container);
  --pw-on-fg: var(--n3-on-good-container);
  --pw-off-bg: var(--n3-error-container);
  --pw-off-fg: var(--n3-on-error-container);
  --md-primary: #0a84ff;
  --md-text: #0d1117;
  --md-secondary: #6f716f;
  --md-muted: #6f716f;
  --md-border: rgba(36, 38, 36, 0.12);
  --md-shadow: 0 12px 34px rgba(45, 57, 76, 0.08);
  --md-radius: 22px;
  --n3-surface: #fff;
  --n3-surface-container-low: #f3f4f9;
  --n3-surface-container-high: #e6e8ee;
  --n3-on-surface-var: #44474e;
  --n3-outline-variant: #d9dbe2;
  --n3-primary: #2f6fed;
  --n3-primary-container: #d9e7ff;
  --n3-on-primary-container: #001b3f;
  --n3-secondary-container: #e0e2ec;
  --n3-on-secondary-container: #1a1c22;
  --n3-tertiary-container: #e8def8;
  --n3-on-tertiary-container: #1d192b;
  --n3-good: #1e7d3f;
  --n3-good-container: #e2f4e7;
  --n3-on-good-container: #0f3d1e;
  --n3-warn: #8a5a00;
  --n3-warn-container: #fdeecd;
  --n3-on-warn-container: #2b1d00;
  --n3-error: #d93025;
  --n3-error-container: #fde7e5;
  --n3-on-error-container: #410002;
  --n3-card-border: transparent;
  --n3-card-shadow: 0 1px 2px rgba(16, 18, 24, 0.08), 0 1px 3px 1px rgba(16, 18, 24, 0.06);
  --n3-hero-pink-a: #fdeef1;
  --n3-hero-pink-b: #fdf4f6;
  --n3-hero-green-a: #e6f5ec;
  --n3-hero-green-b: #f1f9f4;
  --n3-hero-blue-a: #e8f1ff;
  --n3-hero-blue-b: #f3f7ff;
  --safe-top: env(safe-area-inset-top, 0px);
  --safe-bottom: env(safe-area-inset-bottom, 0px);
}
html[data-theme='dark'] {
  color-scheme: dark;
  --bg: #000;
  --ink: #f7f7f7;
  --muted: #a0a0a0;
  --line: rgba(255, 255, 255, 0.13);
  --panel: rgba(0, 0, 0, 0.2);
  --panel-strong: rgba(12, 12, 12, 0.9);
  --accent: #8ab4f8;
  --accent-soft: rgba(138, 180, 248, 0.18);
  --green: #44d46f;
  --pc-series-1: #3987e5;
  --pc-series-2: #d95926;
  --pc-grid: rgba(196, 198, 208, 0.12);
  --pc-good: #8fdc8a;
  --pc-good-container: #1a4021;
  --pc-warn: #fab219;
  --pc-off: #8e9099;
  --pc-bg: #000;
  --pc-surface-lowest: #000;
  --pc-surface-low: #0b0b0d;
  --pc-surface: #111214;
  --pc-surface-high: #18191c;
  --pc-surface-highest: #202125;
  --pc-card-bg: #1c1f24;
  --pc-card-open-bg: #1c1f24;
  --pc-child-bg: #000;
  --pc-child-icon-bg: #111214;
  --pc-on-surface: #e2e2e9;
  --pc-on-surface-var: #c4c6d0;
  --pc-outline: #8e9099;
  --pc-outline-var: #2e3137;
  --pc-primary: #aac7ff;
  --pc-primary-container: #1d3a66;
  --pc-on-primary-container: #d6e3ff;
  --pc-secondary-container: #262d3a;
  --pc-on-secondary-container: #dae2f9;
  --pc-error: #ffb4ab;
  --pw-on-bg: var(--n3-good-container);
  --pw-on-fg: var(--n3-on-good-container);
  --pw-off-bg: var(--n3-error-container);
  --pw-off-fg: var(--n3-on-error-container);
  --md-primary: #8ab4f8;
  --md-text: #f7f7f7;
  --md-secondary: #a0a0a0;
  --md-muted: #a0a0a0;
  --md-border: rgba(255, 255, 255, 0.13);
  --md-shadow: 0 12px 34px rgba(0, 0, 0, 0.5);
  --n3-surface: #1c1f24;
  --n3-surface-container-low: #181a1f;
  --n3-surface-container-high: #2a2d33;
  --n3-on-surface-var: #c4c6d0;
  --n3-outline-variant: #3a3d44;
  --n3-primary: #a9c7ff;
  --n3-primary-container: #1d3a66;
  --n3-on-primary-container: #d6e3ff;
  --n3-secondary-container: #2c3038;
  --n3-on-secondary-container: #e0e2ec;
  --n3-tertiary-container: #4a4458;
  --n3-on-tertiary-container: #e6dff8;
  --n3-good: #8fd6a4;
  --n3-good-container: #1e3d28;
  --n3-on-good-container: #b8ecc6;
  --n3-warn: #eec26a;
  --n3-warn-container: #3d2e10;
  --n3-on-warn-container: #fdeecd;
  --n3-error: #ffb4ab;
  --n3-error-container: #5c0a0a;
  --n3-on-error-container: #ffdad6;
  --n3-card-border: #26282e;
  --n3-card-shadow: none;
  --n3-hero-pink-a: #2c1d23;
  --n3-hero-pink-b: #20181d;
  --n3-hero-green-a: #18271d;
  --n3-hero-green-b: #161e18;
  --n3-hero-blue-a: #121c28;
  --n3-hero-blue-b: #0d1319;
  background: #000;
}

.md-app {
  position: relative;
  overflow: hidden;
  height: 100vh;
  height: 100dvh;
  color: var(--ink);
  -webkit-text-size-adjust: 100%;
  -webkit-tap-highlight-color: transparent;
  background: var(--bg);
}
.md-page {
  position: absolute;
  inset: 0;
}
/* Net, router & settings pages reuse the computer page background (light #f9f9ff / dark #000) */
.md-page-bg {
  background: var(--pc-bg);
}

html[data-theme='dark'] .p-dialog {
  background: rgba(12, 12, 12, 0.95) !important;
}
html[data-theme='dark'] .p-dialog-header,
html[data-theme='dark'] .p-dialog-content,
html[data-theme='dark'] .p-dialog-footer {
  background: transparent !important;
}
.overflow-y-auto {
  scrollbar-width: none;
}
.overflow-y-auto::-webkit-scrollbar {
  display: none;
}
.md-text-muted {
  color: var(--muted);
}

.md-dlg-btn {
  padding: 8px 14px;
  border: none;
  border-radius: 10px;
  font-size: 0.85rem;
  font-weight: 600;
  cursor: pointer;
  background: transparent;
  color: var(--accent);
  min-width: 64px;
  letter-spacing: 0.3px;
  transition:
    transform 160ms ease,
    background-color 160ms ease;
}
.md-dlg-btn:active {
  background: rgba(10, 132, 255, 0.15);
  transform: scale(0.92);
}
</style>

<style scoped>
/* ===== Glass Header ===== */
.md-hdr {
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 0 12px 0 16px;
  height: calc(var(--safe-top) + 56px);
  padding-top: var(--safe-top);
  background: linear-gradient(180deg, rgba(255, 255, 255, 0.36), rgba(238, 246, 255, 0.14)), var(--panel);
  border-bottom: 1px solid rgba(38, 56, 82, 0.075);
  backdrop-filter: saturate(260%) contrast(1.12) blur(22px);
  -webkit-backdrop-filter: saturate(260%) contrast(1.12) blur(22px);
  box-shadow:
    0 8px 20px rgba(40, 60, 90, 0.055),
    inset 0 -1px 0 rgba(255, 255, 255, 0.2);
  z-index: 10;
}
.md-hdr::before {
  content: '';
  position: absolute;
  inset: 0;
  z-index: 0;
  background: linear-gradient(180deg, #fcfcfc 0%, transparent 34%);
  opacity: 1;
  pointer-events: none;
}
.md-hdr > * {
  position: relative;
  z-index: 1;
}
html[data-theme='dark'] .md-hdr {
  background: linear-gradient(180deg, rgba(18, 18, 18, 0.34), rgba(0, 0, 0, 0.1)), rgba(0, 0, 0, 0.08);
  border-bottom-color: rgba(255, 255, 255, 0.09);
  backdrop-filter: brightness(1.04) saturate(360%) contrast(1.02) blur(18px);
  -webkit-backdrop-filter: brightness(1.04) saturate(360%) contrast(1.02) blur(18px);
  box-shadow:
    0 8px 20px rgba(0, 0, 0, 0.38),
    inset 0 -1px 0 rgba(255, 255, 255, 0.075);
}
html[data-theme='dark'] .md-hdr::before {
  background: linear-gradient(180deg, var(--bg) 0%, transparent 34%);
}
.md-hdr-title {
  /* bigger but lighter; the bar height is fixed so this cannot grow it */
  font-size: 1.375rem;
  font-weight: 400;
  min-width: 0;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  letter-spacing: -0.01em;
  margin-left: 2px;
}
.md-connected-text {
  font-size: 0.78rem;
  color: var(--green);
  font-weight: 600;
  white-space: nowrap;
}
.md-hdr-btn {
  display: inline-grid;
  place-items: center;
  width: 40px;
  height: 40px;
  flex: none;
  padding: 0;
  border: none;
  border-radius: 20px;
  background: transparent;
  color: var(--n3-on-surface-var);
  cursor: pointer;
  transition:
    transform 120ms ease,
    background-color 180ms ease,
    color 180ms ease;
}
.md-hdr-btn:hover:not(:disabled) {
  transform: scale(1.04);
}
.md-hdr-btn:active:not(:disabled) {
  transform: scale(0.94);
  background: color-mix(in srgb, currentColor 10%, transparent);
}
.md-hdr-btn-glass {
  background: transparent;
  backdrop-filter: none;
  -webkit-backdrop-filter: none;
  box-shadow: none;
}
.md-hdr-btn-glass:active:not(:disabled) {
  background: color-mix(in srgb, currentColor 12%, transparent);
  transform: scale(0.94);
}

/* Scroll view */
.md-scroll-view {
  position: absolute;
  top: 0;
  bottom: 0;
  left: 0;
  right: 0;
  overflow-y: auto;
  -webkit-overflow-scrolling: touch;
  overscroll-behavior: auto;
  scrollbar-width: none;
}
.md-scroll-view::-webkit-scrollbar {
  display: none;
}
.md-scroll-content {
  padding: calc(var(--safe-top) + 66px) 12px calc(var(--safe-bottom) + 88px);
}
/* For Router tab iframe area */
.md-iframe-area {
  position: absolute;
  top: calc(var(--safe-top) + 56px);
  bottom: calc(var(--safe-bottom) + 76px);
  left: 0;
  right: 0;
}
/* Connection info is now integrated into the hero card (no separate bar) */
.md-hero-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
}
/* Connected hero card: green-tinted accent */
.md-hero-connected {
  background: linear-gradient(135deg, var(--n3-hero-green-a), var(--n3-hero-green-b)) !important;
}
html[data-theme='dark'] .md-hero-connected {
  background: linear-gradient(135deg, var(--n3-hero-green-a), var(--n3-hero-green-b)) !important;
}
.md-status-pill {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 32px;
  padding: 0 12px;
  border-radius: 8px;
  background: var(--n3-good-container);
  color: var(--n3-on-good-container);
  font-size: 13px;
  font-weight: 500;
  flex-shrink: 0;
}
.md-status-dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: currentColor;
}
.md-hero-head-right {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  flex-shrink: 0;
}
.md-hero-conn-info {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px 10px;
  margin-top: 4px;
}
.md-hero-iface {
  margin-top: 10px;
}
.md-hero-iface-row {
  font-size: 0.72rem;
  color: var(--muted);
  line-height: 1.6;
  word-break: break-all;
}
.md-hero-ip {
  font-size: 14px;
  font-weight: 400;
  color: var(--n3-on-surface-var);
  font-variant-numeric: tabular-nums;
}

/* Chips */
.md-chip {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 32px;
  padding: 0 12px;
  border-radius: 8px;
  background: var(--n3-primary-container);
  color: var(--n3-on-primary-container);
  font-size: 13px;
  font-weight: 500;
  white-space: nowrap;
}

/* NAT colors (chip with semantic colors) */
.md-nat-g {
  background: var(--n3-good-container);
  color: var(--n3-on-good-container);
}
.md-nat-b {
  background: var(--n3-primary-container);
  color: var(--n3-on-primary-container);
}
.md-nat-o {
  background: var(--n3-tertiary-container);
  color: var(--n3-on-tertiary-container);
}

.md-connect-btn {
  position: relative;
  overflow: visible;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 10px;
  padding: 30px 44px;
  border: none;
  border-radius: 26px;
  min-width: 140px;
  background: var(--accent);
  color: #fff;
  font-size: 1.05rem;
  font-weight: 700;
  cursor: pointer;
  box-shadow: var(--md-shadow);
  transition:
    background 0.4s ease,
    color 0.4s ease,
    box-shadow 0.4s ease,
    transform 0.15s ease;
}
.md-connect-ico {
  position: relative;
  width: 32px;
  height: 32px;
  flex-shrink: 0;
}
.md-connect-ico svg {
  position: absolute;
  inset: 0;
  transition: opacity 0.3s ease;
}
.ico-hidden {
  opacity: 0;
  pointer-events: none;
}
.md-connect-btn-bounce {
  animation: connect-bounce 0.4s cubic-bezier(0.34, 1.56, 0.64, 1) forwards !important;
}
@keyframes connect-bounce {
  0% {
    transform: scale(1) !important;
  }
  35% {
    transform: scale(0.88);
  }
  100% {
    transform: scale(1);
  }
}
.md-connect-btn-loading {
  background: color-mix(in srgb, var(--accent) 60%, rgba(0, 0, 0, 0.25));
  color: #fff;
  cursor: not-allowed;
  box-shadow: none;
}
.md-connect-btn-loading::before,
.md-connect-btn-loading::after {
  content: '';
  position: absolute;
  inset: 0;
  border-radius: inherit;
  pointer-events: none;
  animation: connect-ripple 1.6s cubic-bezier(0, 0.6, 0.4, 1) infinite;
}
.md-connect-btn-loading::before {
  background: color-mix(in srgb, var(--accent) 45%, transparent);
  transform: scale(1);
  opacity: 0;
}
.md-connect-btn-loading::after {
  background: color-mix(in srgb, var(--accent) 45%, transparent);
  transform: scale(1);
  opacity: 0;
  animation-delay: 0.55s;
}
html[data-theme='dark'] .md-connect-btn {
  background: var(--n3-primary-container);
  color: var(--n3-on-primary-container);
  box-shadow: var(--md-shadow);
}
html[data-theme='dark'] .md-connect-btn-loading {
  background: color-mix(in srgb, var(--n3-primary-container) 65%, rgba(0, 0, 0, 0.35));
  color: var(--n3-on-primary-container);
  box-shadow: none;
}
html[data-theme='dark'] .md-connect-btn-loading::before,
html[data-theme='dark'] .md-connect-btn-loading::after {
  background: color-mix(in srgb, var(--n3-primary-container) 60%, transparent);
}
html[data-theme='dark'] .md-connect-btn-loading svg {
  color: color-mix(in srgb, var(--n3-on-primary-container) 85%, transparent);
}
.md-connect-btn-loading svg {
  color: rgba(255, 255, 255, 0.8);
}
.md-connect-btn-loading:active {
  transform: none;
}
@keyframes connect-ripple {
  0% {
    transform: scale(1);
    opacity: 0.45;
  }
  100% {
    transform: scale(1.25);
    opacity: 0;
  }
}

/* Section */
.md-section {
  margin-bottom: 4px;
}
.md-sec-hdr {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 2px 8px 12px;
}
.md-sec-title {
  font-size: 14px;
  font-weight: 500;
  color: var(--pc-primary);
  letter-spacing: 0.1px;
  flex: 1;
}

/* Card */
.md-card {
  background: var(--panel-strong);
  border-radius: var(--md-radius);
  box-shadow: var(--md-shadow);
  margin-bottom: 10px;
  cursor: pointer;
  transition:
    opacity 0.3s,
    box-shadow 0.3s,
    transform 0.3s;
}
html[data-theme='dark'] .md-card {
  box-shadow: var(--md-shadow);
}
.md-card-dim {
  opacity: 0.55;
}
.md-card-item {
  margin-bottom: 10px;
}
.md-settings-card {
  margin-bottom: 10px;
}
.md-row {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 14px 16px;
}
.md-row-top {
  padding-bottom: 1px;
  align-items: center;
}
.md-row-bot {
  padding-top: 1px;
  align-items: flex-end;
}
.md-name {
  font-size: 0.9rem;
  font-weight: 760;
}
.md-sub {
  font-size: 0.76rem;
  color: var(--muted);
  margin-top: 2px;
  line-height: 1.3;
}
.md-chevron {
  width: 18px;
  height: 18px;
  opacity: 0.45;
  transition: transform 0.2s;
  flex-shrink: 0;
  color: var(--muted);
}
.md-chevron-open {
  transform: rotate(180deg);
}
.md-extra {
  margin: 0;
  padding: 8px 16px 12px;
  font-size: 0.76rem;
  color: var(--muted);
  line-height: 1.6;
  border-top: 1px solid var(--line);
}

/* Dot */
.md-dot {
  width: 11px;
  height: 11px;
  border-radius: 50%;
  flex-shrink: 0;
}
.md-dot-on {
  background: var(--green);
}
.md-dot-off {
  background: rgba(127, 127, 127, 0.35);
}
.md-dot-ph {
  animation: md-pulse 1s infinite;
}
.md-dot-waking {
  background: #ff9f0a;
}
.md-dot-shutting {
  background: #ef5350;
}
@keyframes md-pulse {
  0%,
  100% {
    opacity: 1;
  }
  50% {
    opacity: 0.3;
  }
}
@keyframes pulse {
  0%,
  100% {
    opacity: 1;
  }
  50% {
    opacity: 0.4;
  }
}
.animate-pulse {
  animation: pulse 1.5s ease-in-out infinite;
}

/* Route tag (chip with semantic colors) */
.md-rt {
  display: inline-flex;
  align-items: center;
  height: 28px;
  padding: 0 10px;
  border-radius: 8px;
  font-size: 12px;
  font-weight: 500;
  text-transform: uppercase;
  letter-spacing: 0;
  flex-shrink: 0;
}
.md-rt-l {
  background: var(--n3-primary-container);
  color: var(--n3-on-primary-container);
}
.md-rt-p {
  background: var(--n3-good-container);
  color: var(--n3-on-good-container);
}
.md-rt-r {
  background: var(--n3-secondary-container);
  color: var(--n3-on-secondary-container);
}

/* Switch menu — mirrors the PC-page expanded elements (pc-card + pc-cmd-row) */
@keyframes md-sw-in {
  from {
    opacity: 0;
    transform: translateY(-6px) scale(0.94);
  }
  to {
    opacity: 1;
    transform: none;
  }
}
.md-switch-menu {
  position: absolute;
  right: 0;
  top: 48px;
  z-index: 200;
  min-width: 224px;
  max-width: 300px;
  padding: 10px;
  border: 0;
  border-radius: 24px;
  background: var(--pc-card-bg);
  color: var(--pc-on-surface);
  box-shadow: var(--md-shadow);
  transform-origin: top right;
  animation: md-sw-in 180ms cubic-bezier(0.2, 0, 0, 1);
}
.md-sw-list {
  max-height: 264px;
  overflow-y: auto;
  overscroll-behavior: contain;
  scrollbar-width: thin;
}
.md-sw-item,
.md-sw-accent {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 11px 12px;
  border: 0;
  border-radius: 14px;
  background: var(--pc-child-bg);
  color: var(--pc-on-surface);
  font-size: 14px;
  font-weight: 500;
  cursor: pointer;
  white-space: nowrap;
  user-select: none;
  -webkit-user-select: none;
  -webkit-tap-highlight-color: transparent;
  transition:
    background-color 0.16s ease,
    color 0.16s ease;
}
.md-sw-item + .md-sw-item {
  margin-top: 8px;
}
.md-sw-accent {
  color: var(--pc-primary);
}
.md-sw-item:hover,
.md-sw-accent:hover {
  background: var(--pc-surface-high);
}
.md-sw-item:active,
.md-sw-accent:active {
  background: var(--pc-surface-highest);
}
.md-sw-item-on,
.md-sw-item-on:hover,
.md-sw-item-on:active {
  background: var(--pc-primary-container);
  color: var(--pc-on-primary-container);
}
.md-sw-ico {
  flex: none;
  width: 20px;
  height: 20px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
}
.md-sw-ico svg {
  display: block;
}
.md-sw-label {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
}
.md-sw-sub {
  flex: none;
  font-size: 11px;
  font-weight: 400;
  color: var(--pc-on-surface-var);
  opacity: 0.62;
}
.md-sw-item-on .md-sw-sub {
  color: inherit;
  opacity: 0.75;
}
.md-sw-divider {
  height: 1px;
  border: 0;
  background: var(--pc-surface-highest);
  margin: 8px 4px;
}
.md-sw-del {
  flex: none;
  width: 32px;
  height: 32px;
  border: none;
  border-radius: 10px;
  background: transparent;
  cursor: pointer;
  color: var(--pc-on-surface-var);
  display: flex;
  align-items: center;
  justify-content: center;
  opacity: 0;
  pointer-events: none;
  -webkit-tap-highlight-color: transparent;
  transition:
    opacity 0.16s ease,
    background-color 0.16s ease,
    color 0.16s ease;
}
.md-sw-item:hover .md-sw-del {
  opacity: 1;
  pointer-events: auto;
}
.md-sw-del:hover {
  background: var(--pc-surface-high);
  color: var(--pc-error);
  opacity: 1;
  pointer-events: auto;
}
.md-sw-del:active {
  background: rgba(186, 26, 26, 0.14);
  color: var(--pc-error);
  opacity: 1;
  pointer-events: auto;
}
@media (hover: none) {
  .md-sw-del {
    opacity: 1;
    pointer-events: auto;
  }
}

.md-about-ver {
  font-size: 0.75rem;
  font-weight: 400;
  color: var(--muted);
  margin-left: 8px;
}

/* Toggle switch */
.md-toggle {
  width: 48px;
  height: 28px;
  border-radius: 999px;
  background: var(--n3-surface-container-high);
  border: 2px solid var(--pc-outline);
  box-sizing: border-box;
  flex-shrink: 0;
  position: relative;
  cursor: pointer;
  transition:
    background 0.2s,
    border-color 0.2s;
}
.md-toggle::after {
  content: '';
  position: absolute;
  top: 50%;
  left: 4px;
  width: 16px;
  height: 16px;
  border-radius: 50%;
  background: var(--pc-outline);
  transform: translateY(-50%);
  transition:
    left 0.25s cubic-bezier(0.2, 0, 0, 1),
    width 0.25s cubic-bezier(0.2, 0, 0, 1),
    height 0.25s cubic-bezier(0.2, 0, 0, 1),
    background-color 0.2s;
}
.md-toggle-on {
  background: var(--accent);
  border-color: var(--accent);
}
.md-toggle-on::after {
  left: 20px;
  width: 22px;
  height: 22px;
  background: #fff;
}
html[data-theme='dark'] .md-toggle-on::after {
  background: #0d1117;
}

/* Select dropdown — matches button style */
.md-select {
  height: 34px;
  padding: 0 26px 0 12px;
  border: none;
  border-radius: 17px;
  font-size: 13px;
  font-weight: 500;
  cursor: pointer;
  line-height: 34px;
  background-color: var(--n3-secondary-container);
  color: var(--n3-on-secondary-container);
  flex-shrink: 0;
  appearance: none;
  -webkit-appearance: none;
  background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='10' height='10' viewBox='0 0 24 24'%3E%3Cpath d='M7 10l5 5 5-5z' fill='%236f716f'/%3E%3C/svg%3E");
  background-repeat: no-repeat;
  background-position: right 8px center;
  background-size: 9px 9px;
  transition:
    transform 160ms ease,
    background-color 160ms ease;
}
.md-select::-webkit-calendar-picker-indicator {
  opacity: 0;
  width: 0;
  height: 0;
}
.md-select:active {
  transform: scale(0.95);
  background-color: var(--n3-surface-container-high);
}
.md-select:focus {
  outline: none;
}

/* ===== Bottom Navigation ===== */
.md-tabs {
  position: absolute;
  bottom: 0;
  left: 0;
  right: 0;
  height: calc(var(--safe-bottom) + 76px);
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  padding: 6px 16px calc(var(--safe-bottom) + 8px);
  overflow: hidden;
  background:
    linear-gradient(180deg, rgba(252, 255, 255, 0.075), rgba(222, 244, 255, 0.018)), rgba(246, 252, 255, 0.04);
  backdrop-filter: brightness(1.045) saturate(520%) contrast(1.03) blur(14px);
  -webkit-backdrop-filter: brightness(1.045) saturate(520%) contrast(1.03) blur(14px);
  border-top: 1px solid rgba(38, 56, 82, 0.07);
  box-shadow:
    0 -5px 16px rgba(36, 52, 76, 0.038),
    inset 0 1px 0 rgba(255, 255, 255, 0.14);
  z-index: 10;
}
.md-tabs::before {
  content: '';
  position: absolute;
  inset: 0;
  z-index: 0;
  background:
    linear-gradient(180deg, transparent 66%, rgba(252, 252, 252, 0.96) 100%),
    linear-gradient(180deg, rgba(255, 255, 255, 0.055), rgba(211, 239, 255, 0.015));
  pointer-events: none;
}
.md-tabs > * {
  position: relative;
  z-index: 1;
}
html[data-theme='dark'] .md-tabs {
  background: linear-gradient(180deg, rgba(10, 10, 10, 0.1), rgba(0, 0, 0, 0.02)), rgba(0, 0, 0, 0.06);
  border-top-color: rgba(255, 255, 255, 0.085);
  box-shadow:
    0 -5px 16px rgba(0, 0, 0, 0.34),
    inset 0 1px 0 rgba(255, 255, 255, 0.07);
}
html[data-theme='dark'] .md-tabs::before {
  background:
    linear-gradient(180deg, transparent 66%, #000 100%),
    linear-gradient(180deg, rgba(255, 255, 255, 0.025), rgba(255, 255, 255, 0.008));
}
.md-tab {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: flex-start;
  gap: 4px;
  min-width: 0;
  padding: 4px 0;
  border-radius: 0;
  background: transparent;
  border: none;
  color: var(--n3-on-surface-var);
  cursor: pointer;
  font-size: 12px;
  font-weight: 500;
  transition:
    color 180ms ease,
    transform 120ms ease;
}
.md-tab:active {
  transform: scale(0.96);
}
.md-tab-active {
  color: var(--n3-primary);
  background: transparent;
  box-shadow: none;
}
.md-tab-icon {
  display: grid;
  place-items: center;
  width: 56px;
  height: 32px;
  border-radius: 16px;
  transition:
    background-color 180ms ease,
    color 180ms ease;
}
.md-tab-active .md-tab-icon {
  background: var(--n3-primary-container);
  color: var(--n3-on-primary-container);
}
.md-tab-icon svg {
  width: 22px;
  height: 22px;
}
.md-tab-label {
  font-size: 12px;
  line-height: 16px;
  font-weight: 500;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  max-width: 100%;
}

@keyframes spin {
  from {
    transform: rotate(0deg);
  }
  to {
    transform: rotate(360deg);
  }
}
.animate-spin {
  animation: spin 1s linear infinite;
}

/* Snackbar */
.md-snackbar {
  position: fixed;
  bottom: calc(var(--safe-bottom) + 80px);
  left: 50%;
  transform: translateX(-50%);
  display: flex;
  align-items: center;
  gap: 9px;
  padding: 10px 18px;
  border-radius: 999px;
  font-size: 0.84rem;
  font-weight: 600;
  background: var(--ink);
  color: var(--bg);
  box-shadow: 0 8px 28px rgba(0, 0, 0, 0.28);
  z-index: 999;
  animation: md-snack-in 0.25s ease-out;
  width: max-content;
  max-width: min(88vw, 560px);
}
.md-snack-message {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.md-snack-indicator {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  flex: 0 0 auto;
  background: currentColor;
  opacity: 0.82;
}
.md-snack-progress .md-snack-indicator {
  animation: md-snack-pulse 1.1s ease-in-out infinite;
}
.md-snack-success {
  background: #18794e;
  color: #fff;
}
.md-snack-error {
  background: #b3261e;
  color: #fff;
}
.md-snack-info,
.md-snack-progress {
  background: var(--ink);
  color: var(--bg);
}
@keyframes md-snack-pulse {
  0%,
  100% {
    transform: scale(0.8);
    opacity: 0.55;
  }
  50% {
    transform: scale(1.2);
    opacity: 1;
  }
}
@keyframes md-snack-in {
  from {
    opacity: 0;
    transform: translateX(-50%) translateY(12px);
  }
  to {
    opacity: 1;
    transform: translateX(-50%) translateY(0);
  }
}

/* Traffic speed chart */
.md-traffic-card {
  --panel: var(--panel-strong);
  --muted: var(--n3-on-surface-var);
  padding: 16px;
  margin-top: 6px;
  margin-bottom: 16px;
  cursor: default;
}
/* Dark mode: list-style cards share the network list item surface */
html[data-theme='dark'] .md-settings-card,
html[data-theme='dark'] .md-traffic-card {
  background: var(--n3-surface);
}
.md-traffic-hdr {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  font-size: 12px;
  font-weight: 600;
  margin-bottom: 6px;
}
.md-traffic-label {
  display: inline-flex;
  align-items: center;
  margin: 0;
  white-space: nowrap;
}
.md-traffic-total,
.md-traffic-current {
  display: flex;
  align-items: center;
  gap: 12px;
  font-size: 12px;
  font-weight: 600;
  flex-shrink: 0;
}
.md-traffic-total {
  text-align: left;
}
.md-traffic-current {
  justify-content: flex-end;
}
.md-traffic-up-sub {
  color: var(--green);
  font-size: 0.7rem;
}
.md-traffic-down-sub {
  color: var(--accent);
  font-size: 0.7rem;
}

/* Network peer / server cards: n3 list layout, no hover state. */
.net-peer-card {
  margin-bottom: 12px;
  overflow: hidden;
  border: 0;
  border-radius: 24px;
  background: var(--n3-surface);
  box-shadow: var(--md-shadow);
  cursor: pointer;
  transition:
    background-color 0.3s,
    border-color 0.3s,
    box-shadow 0.3s;
}
.net-peer-card:focus-visible {
  outline: 2px solid var(--n3-primary);
  outline-offset: 2px;
}
.net-peer-main {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 12px 14px;
}
.net-peer-avatar {
  display: grid;
  place-items: center;
  width: 40px;
  height: 40px;
  flex: none;
  border-radius: 12px;
  background: var(--n3-secondary-container);
  color: var(--n3-on-secondary-container);
}
.net-peer-body {
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: 4px;
  min-width: 0;
}
.net-peer-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  min-width: 0;
}
.net-peer-row-bottom {
  align-items: center;
}
.net-peer-title {
  display: flex;
  align-items: baseline;
  gap: 4px;
  flex: 1;
  min-width: 0;
}
.net-peer-dot {
  flex: none;
  color: var(--n3-on-surface-var);
  font-size: 12px;
  line-height: 16px;
  opacity: 0.6;
}
.net-peer-name {
  flex: 0 1 auto;
  min-width: 0;
  overflow: hidden;
  font-size: 15px;
  line-height: 22px;
  font-weight: 500;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.net-peer-ping {
  flex: none;
  color: var(--n3-primary);
  font-size: 12px;
  line-height: 16px;
  font-weight: 500;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}
.net-peer-ping-muted {
  color: var(--n3-on-surface-var);
}
.net-peer-ip {
  flex: none;
  color: var(--n3-on-surface-var);
  font-size: 12px;
  line-height: 16px;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}
.net-peer-left {
  display: flex;
  align-items: center;
  gap: 8px;
  flex: 1;
  min-width: 0;
}
.net-peer-left .md-chip {
  height: 24px;
  padding: 0 8px;
  font-size: 11px;
}
.net-peer-left .md-chip-proto {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
}

.net-peer-left .md-chip-prefix {
  background: #eaddff;
  color: #21005d;
}
html[data-theme='dark'] .net-peer-left .md-chip-prefix {
  background: #4d3b78;
  color: #eaddff;
}
.net-peer-row-bottom > .md-rt {
  height: 24px;
  padding: 0 8px;
  font-size: 11px;
}
.net-peer-expand {
  display: grid;
  grid-template-rows: 0fr;
  transition: grid-template-rows 0.4s cubic-bezier(0.2, 0, 0, 1);
}
.net-peer-card-open .net-peer-expand {
  grid-template-rows: 1fr;
}
.net-peer-expand-inner {
  min-height: 0;
  overflow: hidden;
}
.net-peer-info {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin: 0 14px 12px;
  padding-top: 10px;
  border-top: 1px solid var(--n3-outline-variant);
  opacity: 0;
  transform: translateY(-4px);
  transition:
    opacity 0.25s ease,
    transform 0.35s cubic-bezier(0.2, 0, 0, 1);
}
.net-peer-card-open .net-peer-info {
  opacity: 1;
  transform: none;
}
.net-peer-info span {
  display: inline-flex;
  align-items: center;
  min-width: 0;
  height: 28px;
  padding: 0 12px;
  border-radius: 8px;
  background: var(--n3-secondary-container);
  color: var(--n3-on-surface-var);
  font-size: 12px;
}
.net-peer-info b {
  max-width: 100%;
  margin-left: 6px;
  overflow: hidden;
  color: var(--ink);
  font-weight: 500;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.net-peer-info .net-flow-up {
  background: var(--n3-good-container);
}
.net-peer-info .net-flow-down {
  background: var(--n3-primary-container);
}
/* Parent-child hierarchy: parent remains primary, children form an indented tree workspace */
.md-device-group {
  position: relative;
  margin-bottom: 12px;
}
.md-device-parent {
  position: relative;
  z-index: 1;
  margin-bottom: 0;
}
.md-device-group-open > .md-device-parent {
  border: 1px solid color-mix(in srgb, var(--accent) 22%, transparent);
  box-shadow:
    var(--md-shadow),
    inset 0 0 0 1px color-mix(in srgb, var(--accent) 12%, transparent);
}
.md-device-children {
  position: relative;
  margin: 0 0 2px 18px;
  padding: 0 0 0 20px;
}
.md-device-children::before {
  content: '';
  position: absolute;
  left: 5px;
  top: -8px;
  height: 32px;
  width: 2px;
  border-radius: 999px;
  background: color-mix(in srgb, var(--accent) 38%, transparent);
}
.md-stats-card {
  padding: 12px 16px;
  margin-bottom: 8px;
  cursor: default;
  position: relative;
  border: 1px solid var(--line);
  border-radius: 16px;
  background: color-mix(in srgb, var(--panel-strong) 76%, transparent);
  box-shadow: none;
}
.md-device-children > .md-stats-card::before {
  content: '';
  position: absolute;
  left: -15px;
  top: 24px;
  width: 15px;
  border-top: 2px solid color-mix(in srgb, var(--accent) 30%, transparent);
  border-radius: 999px;
}
.md-device-children > .md-stats-card:not(:last-child)::after {
  content: '';
  position: absolute;
  left: -15px;
  top: 24px;
  height: calc(100% + 8px);
  width: 2px;
  border-radius: 999px;
  background: color-mix(in srgb, var(--accent) 26%, transparent);
}
.md-device-children > .md-stats-card:last-of-type {
  margin-bottom: 6px;
}
.md-stats-loading-card {
  padding: 8px 16px;
}
.md-stats-info-card {
  padding: 10px 16px;
}
.md-stats-info {
  font-size: 0.68rem;
  color: var(--muted);
  opacity: 0.85;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.md-stats-loading {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  padding: 16px 0;
  color: var(--muted);
  font-size: 0.82rem;
}
.md-stats-collapse {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 4px;
  margin-top: -2px;
  margin-bottom: 2px;
  padding: 2px 0;
  color: var(--muted);
  font-size: 0.75rem;
  font-weight: 600;
  cursor: pointer;
  transition: color 0.2s;
}
.md-stats-collapse:active {
  color: var(--accent);
}
.md-stats-hdr {
  display: flex;
  align-items: baseline;
  flex-wrap: wrap;
  gap: 4px 8px;
  margin-bottom: 2px;
}
.md-stats-legends {
  margin-left: auto;
  display: flex;
  flex-wrap: wrap;
  justify-content: flex-end;
  gap: 2px 10px;
}
.md-stats-label {
  font-size: 0.76rem;
  font-weight: 700;
  color: var(--ink);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.md-stats-svg {
  width: 100%;
  height: 90px;
  display: block;
}
.md-stats-chart-wrap {
  position: relative;
}
.md-stats-legend {
  font-size: 0.68rem;
  font-weight: 600;
  flex-shrink: 0;
}
.md-disk-total,
.md-part-row {
  position: relative;
  height: 20px;
  border-radius: 6px;
  background: rgba(127, 127, 127, 0.06);
  overflow: hidden;
  margin: 2px 0;
  display: flex;
  align-items: center;
  padding: 0 6px;
}
.md-part-fill-bg {
  position: absolute;
  left: 0;
  top: 0;
  height: 100%;
  border-radius: 6px;
  background: var(--accent);
  transition: width 0.3s;
  opacity: 0.22;
}
.md-disk-total-usage,
.md-part-usage {
  position: relative;
  z-index: 1;
  font-size: 0.64rem;
  color: var(--ink);
  flex-shrink: 0;
  margin-left: auto;
  opacity: 0.7;
}
.md-part-label {
  position: relative;
  z-index: 1;
  font-size: 0.68rem;
  color: var(--muted);
  flex-shrink: 0;
}

/* LuCI iframe */
.luci-iframe {
  width: 100%;
  height: 100%;
  border: none;
}

/* Settings action buttons (tonal-btn style) */
.md-settings-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  height: 40px;
  padding: 0 18px;
  border: none;
  border-radius: 20px;
  font-size: 14px;
  font-weight: 500;
  cursor: pointer;
  flex-shrink: 0;
  transition:
    transform 120ms ease,
    background-color 200ms ease,
    color 200ms ease;
  background: var(--n3-secondary-container);
  color: var(--n3-on-secondary-container);
}
.md-settings-btn svg {
  width: 20px;
  height: 20px;
  flex-shrink: 0;
}
.md-hdr .md-settings-btn {
  height: 34px;
  padding: 0 12px;
  gap: 6px;
  font-size: 0.78rem;
  font-weight: 500;
  border-radius: 17px;
}
.md-hdr .md-settings-btn svg {
  width: 16px;
  height: 16px;
}
.md-refresh-icon {
  display: inline-block;
}
.md-settings-btn:hover:not(:disabled) {
  transform: scale(1.02);
}
.md-settings-btn:active:not(:disabled) {
  transform: scale(0.95);
}
.md-settings-btn:disabled {
  opacity: 0.4;
  cursor: default;
}
.md-settings-btn-export,
.md-settings-btn-green {
  background: var(--n3-good-container);
  color: var(--n3-on-good-container);
}
.md-settings-btn-primary {
  background: var(--n3-primary-container);
  color: var(--n3-on-primary-container);
}
.md-settings-btn-white {
  background: var(--n3-secondary-container);
  color: var(--n3-on-secondary-container);
}
.md-settings-btn-red {
  background: var(--n3-error-container);
  color: var(--n3-on-error-container);
}
/* Compact tonal buttons inside hero cards and settings rows */
.md-hero .md-settings-btn,
.md-settings-card .md-settings-btn {
  height: 34px;
  padding: 0 12px;
  gap: 6px;
  border-radius: 17px;
  font-size: 13px;
}
.md-hero .md-settings-btn svg,
.md-settings-card .md-settings-btn svg {
  width: 16px;
  height: 16px;
}

/* ==================== Help dialog: chips + accordions ==================== */
.md-help-hd-top {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 13px 12px 4px 18px;
}
.md-help-hd-title {
  flex: 1;
  min-width: 0;
  font-size: 0.95rem;
  font-weight: 700;
  color: var(--ink);
}
.md-help-hd-x {
  flex: none;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 32px;
  height: 32px;
  border: 0;
  border-radius: 50%;
  background: transparent;
  color: var(--muted);
  cursor: pointer;
  -webkit-tap-highlight-color: transparent;
}
.md-help-hd-x:hover {
  background: rgba(127, 127, 127, 0.16);
}
.md-help-tabs {
  display: flex;
  gap: 8px;
  overflow-x: auto;
  padding: 2px 18px 12px;
  scrollbar-width: none;
}
.md-help-tabs::-webkit-scrollbar {
  display: none;
}
.md-help-chip {
  flex: none;
  padding: 8px 18px;
  border: 0;
  border-radius: 999px;
  background: var(--pc-surface-low);
  color: var(--pc-on-surface-var);
  font-size: 0.84rem;
  font-weight: 600;
  line-height: 1;
  white-space: nowrap;
  cursor: pointer;
  transition: background 0.2s ease, color 0.2s ease;
  -webkit-tap-highlight-color: transparent;
}
.md-help-chip-on {
  background: var(--pc-primary-container);
  color: var(--pc-on-primary-container);
}
.md-help-tip {
  margin: 10px 0 12px;
  padding: 10px 12px;
  border-radius: 14px;
  background: var(--pc-surface-low);
  color: var(--pc-on-surface-var);
  font-size: 0.79rem;
  line-height: 1.55;
  overflow-wrap: anywhere;
}
.md-hcard {
  margin-bottom: 10px;
  border-radius: 16px;
  background: var(--pc-card-bg);
  color: var(--pc-on-surface);
  overflow: hidden;
}
.md-hcard-hd {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 12px 14px;
  cursor: pointer;
  user-select: none;
  -webkit-user-select: none;
  -webkit-tap-highlight-color: transparent;
}
.md-hcard-grp { flex: 1; min-width: 0; }
.md-hcard-tt {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
  font-size: 0.92rem;
  font-weight: 600;
}
.md-hcard-ts {
  margin-top: 3px;
  font-size: 0.75rem;
  line-height: 1.4;
  color: var(--pc-on-surface-var);
  overflow-wrap: anywhere;
}
.md-hcard-badge {
  padding: 2px 8px;
  border-radius: 999px;
  font-size: 0.6rem;
  font-weight: 700;
  letter-spacing: 0.4px;
}
.md-hcard-badge-instant { background: rgba(48, 209, 88, 0.16); color: #1d7a3c; }
.md-hcard-badge-long_running { background: rgba(235, 104, 52, 0.16); color: #a13c14; }
.md-hcard-badge-gui { background: rgba(124, 77, 255, 0.16); color: #5b2bd9; }
html[data-theme='dark'] .md-hcard-badge-instant { color: #7ee2a0; }
html[data-theme='dark'] .md-hcard-badge-long_running { color: #ffb59a; }
html[data-theme='dark'] .md-hcard-badge-gui { color: #c9b3ff; }
.md-hcard-ar {
  flex: none;
  color: var(--pc-on-surface-var);
  transition: transform 0.3s cubic-bezier(0.2, 0, 0, 1);
}
.md-hcard-open .md-hcard-ar { transform: rotate(180deg); }
.md-hcard-wp {
  display: grid;
  grid-template-rows: 0fr;
  transition: grid-template-rows 0.3s cubic-bezier(0.2, 0, 0, 1);
}
.md-hcard-open .md-hcard-wp { grid-template-rows: 1fr; }
.md-hcard-in {
  min-height: 0;
  overflow: hidden;
  padding: 0 14px;
}
.md-hcard-open .md-hcard-in { padding-bottom: 12px; }
.md-hcard-li {
  margin-bottom: 7px;
  font-size: 0.81rem;
  line-height: 1.6;
  color: var(--pc-on-surface-var);
  overflow-wrap: anywhere;
}
.md-hcard-li b {
  display: block;
  font-size: 0.7rem;
  font-weight: 700;
  letter-spacing: 0.3px;
  color: var(--pc-on-surface-var);
  opacity: 0.72;
}
.md-hcard-blk {
  margin: 10px 0 4px;
  font-size: 0.7rem;
  font-weight: 700;
  letter-spacing: 0.3px;
  color: var(--pc-on-surface-var);
  opacity: 0.78;
}
.md-hcard-cw { position: relative; margin: 6px 0; }
.md-hcard-code {
  margin: 0;
  min-height: 44px;
  padding: 10px 64px 10px 12px;
  border-radius: 12px;
  background: var(--pc-surface-high);
  color: var(--pc-on-surface);
  font-size: 0.74rem;
  line-height: 1.5;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  word-break: break-word;
  font-family: 'Cascadia Code', 'Fira Code', 'JetBrains Mono', 'SF Mono', 'Consolas', monospace;
}
.md-hcard-code--scroll {
  max-height: 230px;
  overflow-y: auto;
  overscroll-behavior: contain;
}
.md-hcard-code--in { margin-top: 6px; }
.md-hcard-copy {
  position: absolute;
  top: 6px;
  right: 6px;
  padding: 4px 10px;
  border: none;
  border-radius: 8px;
  font-size: 0.7rem;
  font-weight: 700;
  cursor: pointer;
  background: var(--pc-surface-lowest);
  color: var(--pc-on-surface-var);
}
.md-hcard-warn {
  margin: 10px 0 2px;
  padding: 10px 12px;
  border-radius: 14px;
  background: rgba(255, 152, 0, 0.1);
  font-size: 0.79rem;
  line-height: 1.6;
  color: var(--pc-on-surface-var);
  overflow-wrap: anywhere;
}
.md-hcard-warn-t { margin-bottom: 3px; font-weight: 700; color: var(--pc-on-surface); }
.md-hcard-adv {
  background: var(--pc-surface);
}
.md-hcard-adv .md-hcard-tt {
  font-size: 0.85rem;
  font-weight: 600;
  color: var(--pc-on-surface-var);
  opacity: 0.82;
}
.md-hcard-adv .md-hcard-ts { opacity: 0.7; }
.md-hcard-adv .md-hcard-ar { opacity: 0.45; }
.md-hcard-adv .md-hcard-in { padding-bottom: 0; }
.md-hcard-adv.md-hcard-open .md-hcard-in { padding-bottom: 10px; }

/* Help / About dialog content */
.md-help-section {
  padding: 12px 0;
}
.md-help-section + .md-help-section {
  border-top: 1px solid var(--line);
}
.md-about-dlg .md-help-section + .md-help-section {
  border-top: none;
}
.md-help-divider {
  border: none;
  border-top: 1px solid var(--line);
  margin: 0;
}
.md-help-title {
  font-size: 0.92rem;
  font-weight: 700;
  color: var(--ink);
  margin-bottom: 4px;
}
.md-help-desc {
  font-size: 0.82rem;
  color: var(--muted);
  line-height: 1.5;
  margin-bottom: 4px;
}
.md-help-dep {
  font-size: 0.78rem;
  color: var(--muted);
  line-height: 1.4;
  margin-bottom: 8px;
}
.md-help-link {
  text-decoration: none;
  margin-bottom: 10px;
}
.md-about-links {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin: 10px 0 2px;
}
.md-about-links .md-help-link {
  margin-bottom: 0;
}
.md-help-cfg-label {
  font-size: 0.75rem;
  font-weight: 700;
  color: var(--muted);
  margin-bottom: 4px;
  text-transform: uppercase;
  letter-spacing: 0.5px;
}
.md-help-cfg-wrap {
  position: relative;
}
.md-help-code {
  font-size: 0.76rem;
  line-height: 1.55;
  padding: 10px 12px;
  margin: 0 0 4px;
  border-radius: 10px;
  background: rgba(127, 127, 127, 0.06);
  color: var(--ink);
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  word-break: break-word;
  font-family: 'Cascadia Code', 'Fira Code', 'JetBrains Mono', 'SF Mono', 'Consolas', monospace;
}
html[data-theme='dark'] .md-help-code {
  background: rgba(255, 255, 255, 0.04);
}
/* long blocks (command catalogue, task script) scroll instead of growing */
.md-help-code--scroll {
  max-height: 240px;
  overflow-y: auto;
  overscroll-behavior: contain;
}
.md-help-subtitle {
  font-size: 0.8rem;
  font-weight: 700;
  color: var(--ink);
  opacity: 0.75;
  margin: 10px 0 2px;
}
.md-help-copy {
  position: absolute;
  top: 6px;
  right: 8px;
  padding: 3px 10px;
  border: none;
  border-radius: 6px;
  font-size: 0.72rem;
  font-weight: 700;
  cursor: pointer;
  background: rgba(127, 127, 127, 0.15);
  color: var(--muted);
  transition: opacity 0.15s;
}
.md-help-copy:active {
  opacity: 0.8;
}
html[data-theme='dark'] .md-help-copy {
  background: rgba(255, 255, 255, 0.1);
}
.md-help-param {
  font-size: 0.78rem;
  color: var(--muted);
  line-height: 1.6;
  margin-bottom: 2px;
}
.md-help-param code {
  font-size: 0.75rem;
  font-weight: 700;
  color: var(--ink);
  margin-right: 8px;
}
.md-help-note {
  padding: 10px 12px;
  border-radius: 10px;
  background: rgba(127, 127, 127, 0.06);
  font-size: 0.78rem;
  color: var(--muted);
  line-height: 1.5;
  margin-top: 8px;
}
html[data-theme='dark'] .md-help-note {
  background: rgba(255, 255, 255, 0.04);
}
.md-help-note code {
  font-size: 0.75rem;
  color: var(--ink);
}

/* Symbol icon (settings items, list items) */
.md-symbol {
  display: grid;
  place-items: center;
  width: 46px;
  height: 46px;
  border-radius: 16px;
  background: var(--tint, var(--accent-soft));
  color: var(--tone, var(--accent));
  flex-shrink: 0;
}
.md-symbol svg {
  width: 22px;
  height: 22px;
  stroke-width: 2.15;
}
.md-settings-card .md-symbol {
  width: 40px;
  height: 40px;
  border-radius: 14px;
}
.md-settings-card .md-symbol svg {
  width: 18px;
  height: 18px;
}
.md-settings-card .md-name {
  font-size: 16px;
  line-height: 24px;
  font-weight: 400;
}
/* Label stack (right-aligned meta info) — bordered label style */
.md-label-stack {
  display: grid;
  gap: 2px;
  justify-items: end;
  flex-shrink: 0;
  padding: 4px 10px;
  border-radius: 8px;
  background: var(--n3-secondary-container);
  color: var(--n3-on-secondary-container);
}
.md-label-stack b {
  color: currentColor;
  font-size: 11px;
  line-height: 14px;
  font-weight: 500;
}
.md-label-stack span {
  color: currentColor;
  font-size: 10px;
  line-height: 12px;
  opacity: 0.72;
}

/* Hero card (top of each tab) */
.md-hero {
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding: 20px;
  margin-bottom: 16px;
  border: 0;
  border-radius: 28px;
  box-shadow: var(--md-shadow);
  background: linear-gradient(135deg, var(--n3-hero-blue-a), var(--n3-hero-blue-b));
  cursor: default;
}
html[data-theme='dark'] .md-hero {
  background: linear-gradient(135deg, var(--n3-hero-blue-a), var(--n3-hero-blue-b));
  box-shadow: var(--md-shadow);
}
/* Per-tab hero tints: 电脑=粉, 组网=绿, 设置=蓝 */
.md-hero-purple {
  background: linear-gradient(135deg, var(--n3-hero-pink-a), var(--n3-hero-pink-b)) !important;
}
html[data-theme='dark'] .md-hero-purple {
  background: linear-gradient(135deg, var(--n3-hero-pink-a), var(--n3-hero-pink-b)) !important;
}
.md-hero-blue {
  background: linear-gradient(135deg, var(--n3-hero-blue-a), var(--n3-hero-blue-b)) !important;
}
html[data-theme='dark'] .md-hero-blue {
  background: linear-gradient(135deg, var(--n3-hero-blue-a), var(--n3-hero-blue-b)) !important;
}
.md-hero-title {
  margin: 0;
  font-size: 20px;
  font-weight: 500;
  line-height: 28px;
  flex: 1;
  min-width: 0;
  word-break: break-word;
}
.md-hero-text {
  margin-top: 4px;
  color: var(--n3-on-surface-var);
  font-size: 13px;
  line-height: 20px;
  font-weight: 400;
}
.md-hero-metrics {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 10px;
}
.md-hero-metric {
  padding: 10px 14px 8px;
  border-radius: 16px;
  border: 0;
  background: var(--n3-surface);
  box-shadow: none;
}
html[data-theme='dark'] .md-hero-metric {
  background: #111214;
  box-shadow: none;
}
.md-hero-mv {
  font-size: 15px;
  font-weight: 500;
  line-height: 22px;
  letter-spacing: 0.15px;
  font-variant-numeric: tabular-nums;
}
.md-hero-ml {
  margin-top: 2px;
  color: var(--n3-on-surface-var);
  font-size: 12px;
  line-height: 16px;
  font-weight: 400;
}

/* ===== n2 computer list ===== */
.pc-page {
  color: var(--pc-on-surface);
  background: var(--pc-bg);
}

.pc-page .md-scroll-content {
  width: 100%;
  padding-right: 16px;
  padding-left: 16px;
}

.pc-empty-state {
  display: flex;
  min-height: min(52vh, 420px);
  align-items: center;
  justify-content: center;
  color: var(--pc-on-surface-var);
}
/* Vertically center the empty state within the viewport when no PCs exist */
.pc-page .md-scroll-content.pc-content-center {
  display: flex;
  flex-direction: column;
  justify-content: center;
  box-sizing: border-box;
  min-height: 100dvh;
}

/* Unified Material You empty state for PC / Router / Network tabs */
.md-empty {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 16px;
  padding: 24px;
  text-align: center;
}
.md-iframe-area .md-empty {
  height: 100%;
}
.md-empty-ico {
  display: grid;
  place-items: center;
  width: 80px;
  height: 80px;
  flex: none;
  border-radius: 24px;
  background: var(--n3-secondary-container);
  color: var(--n3-on-secondary-container);
}
.md-empty-text {
  font-size: 15px;
  line-height: 22px;
  font-weight: 500;
  color: var(--n3-on-surface-var);
}

.pc-head.sl {
  position: relative;
  overflow: hidden;
  isolation: isolate;
}

.pc-list-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 2px 8px 12px;
  color: var(--pc-on-surface-var);
}

.pc-list-head h2 {
  margin: 0;
  color: var(--pc-primary);
  font-size: 14px;
  font-weight: 500;
  letter-spacing: 0.1px;
}



.pc-card {
  --card-i: var(--pc-i, 0);
  position: relative;
  margin-bottom: 12px;
  overflow: hidden;
  border-radius: 24px;
  background: var(--pc-card-bg);
  box-shadow: var(--md-shadow);
  transition:
    background-color 0.3s,
    box-shadow 0.3s,
    opacity 0.3s;
}

@keyframes pc-card-in {
  from {
    opacity: 0;
    transform: translateY(14px);
  }
  to {
    transform: translateY(0);
  }
}

html[data-theme='dark'] .pc-card {
  background: var(--pc-card-bg);
  box-shadow: var(--md-shadow);
}

.pc-card-open {
  background: var(--pc-card-open-bg);
}

/* 展开时：head 让出 8px，交给面板的 padding-top（见 .pc-panel / .pc-cmd-panel）。
   IP 与展开内容之间的视觉间距仍是 6 + 8 = 14px 不变，但 .pc-body 的裁切线上移了 8px，
   面板挂载动画 translateY(-8px) 的那 8px 落进这段空白里，不再被裁成平切硬边 */
.pc-card-open .pc-head {
  padding-bottom: 6px;
}

.pc-card-dim {
  opacity: 0.55;
}
.pc-head {
  display: flex;
  gap: 6px 12px;
  align-items: center;
  min-width: 0;
  padding: 14px 16px;
  transition: padding-bottom 0.36s cubic-bezier(0.2, 0, 0, 1);
  border-radius: 24px 24px 12px 12px;
  cursor: pointer;
  user-select: none;
  -webkit-user-select: none;
}
.pc-seg {
  display: inline-flex;
  flex: none;
  gap: 2px;
  align-items: center;
  padding: 3px;
  border-radius: 12px;
  background: var(--pc-surface-low);
}

.pc-seg-btn {
  position: relative;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  min-width: 40px;
  height: 36px;
  padding: 0 10px;
  border: 0;
  border-radius: 10px;
  background: transparent;
  color: var(--pc-on-surface-var);
  font-size: 13px;
  font-weight: 500;
  line-height: 1;
  cursor: pointer;
  transition:
    background 0.2s ease,
    color 0.2s ease,
    box-shadow 0.2s ease;
  -webkit-tap-highlight-color: transparent;
}

.pc-seg-btn svg {
  flex: none;
}

.pc-seg-btn:disabled {
  opacity: 0.42;
  cursor: default;
}

.pc-seg-on {
  background: var(--pc-primary-container);
  color: var(--pc-on-primary-container);
  box-shadow: 0 1px 3px rgba(0, 0, 0, 0.05);
}

.pc-seg-spin {
  animation: pc-rotate 0.9s linear infinite;
}

@keyframes pc-rotate {
  to {
    transform: rotate(360deg);
  }
}

.pc-cmd-panel {
  padding: 8px 10px 14px;
  animation: pc-panel-in 0.3s cubic-bezier(0.2, 0, 0, 1) both;
}

.pc-cmd-head {
  font-size: 12px;
  font-weight: 600;
  letter-spacing: 0.02em;
  color: var(--pc-on-surface-var);
  opacity: 0.8;
  padding: 0 8px 6px;
}

.pc-cmd-note {
  font-size: 12px;
  color: var(--pc-on-surface-var);
  opacity: 0.7;
  padding: 8px;
}

.pc-cmd-row {
  display: flex;
  align-items: center;
  gap: 10px;
  width: 100%;
  padding: 11px 12px;
  border: 0;
  border-radius: 14px;
  background: var(--pc-child-bg);
  color: var(--pc-on-surface);
  text-align: start;
  cursor: pointer;
}

.pc-cmd-row + .pc-cmd-row {
  margin-top: 8px;
}

.pc-cmd-row:hover:not(:disabled) {
  background: var(--pc-surface-high);
}

.pc-cmd-row:disabled {
  opacity: 0.45;
  cursor: default;
}

.pc-cmd-icon {
  display: grid;
  place-items: center;
  width: 34px;
  height: 34px;
  flex: none;
  border-radius: 10px;
  background: var(--pc-child-icon-bg);
  color: var(--pc-primary);
}

.pc-cmd-text {
  display: flex;
  flex-direction: column;
  gap: 1px;
  min-width: 0;
}

.pc-cmd-icon svg {
  width: 18px;
  height: 18px;
}

.pc-cmd-name {
  font-size: 14px;
  font-weight: 500;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.pc-cmd-text small {
  font-size: 11px;
  color: var(--pc-on-surface-var);
  opacity: 0.62;
  line-height: 14px;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
  white-space: normal;
  overflow-wrap: anywhere;
}

.pc-cmd-foot {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  align-items: center;
  margin-top: 12px;
  justify-content: flex-start;
}

/* 命令面板底部：会话 · 后台 · 编辑（图标+文字）+ 收起（仅图标），整组不拉通 */
.pc-foot-seg {
  flex: 0 0 auto;
}

.pc-foot-seg .pc-seg-btn {
  flex: 0 0 auto;
}

/* 该组需要 hover（顶部三段按钮按需求保持无 hover） */
.pc-foot-seg .pc-seg-btn:hover:not(:disabled) {
  background: var(--pc-surface-highest);
}

/* 窄屏也不隐藏文字 */
@media (max-width: 420px) {
  .pc-foot-seg .pc-seg-label {
    display: inline;
  }
}

.pc-cmd-pager {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 14px;
  padding: 10px 0 2px;
}

.pc-pager-btn {
  display: inline-grid;
  place-items: center;
  width: 36px;
  height: 32px;
  border: 0;
  border-radius: 10px;
  background: var(--pc-surface-low);
  color: var(--pc-on-surface-var);
  cursor: pointer;
}

.pc-pager-btn:hover {
  background: var(--pc-surface-highest);
}

.pc-pager-text {
  font-size: 12px;
  color: var(--pc-on-surface-var);
}

.pc-collapse-row {
  display: flex;
  justify-content: center;
  padding: 12px 0 0;
}

.pc-collapse-btn {
  padding: 0 8px;
}

.pc-side {
  display: flex;
  flex: none;
  gap: 8px;
  align-items: center;
}

/* 开机：与三段按钮同形态，绿色（浅底 + 绿字，Material You 容器色） */
.pc-seg-wake {
  background: var(--pw-on-bg);
  color: var(--pw-on-fg);
}

/* 关机：红色（浅底 + 红字） */
.pc-seg-shut {
  background: color-mix(in srgb, var(--pc-error) 12%, transparent);
  color: var(--pc-error);
}

.pc-mgr-grip {
  display: grid;
  place-items: center;
  width: 24px;
  height: 36px;
  flex: none;
  margin-left: -4px;
  color: var(--pc-on-surface-var);
  opacity: 0.5;
  cursor: grab;
  touch-action: none;
}

/* 跟手悬浮的拖动行（半透明） */
.pc-mgr-lift {
  position: relative;
  z-index: 3;
  opacity: 0.5;
  box-shadow: 0 6px 18px rgba(0, 0, 0, 0.16);
  background: var(--pc-card-bg);
  will-change: transform;
}

/* 拖动中原位置的占位框：与原始行等高，M3 虚线描边风格 */
.pc-mgr-placeholder {
  position: absolute;
  left: 0;
  right: 0;
  box-sizing: border-box;
  z-index: 1;
  border: 2px dashed color-mix(in srgb, var(--accent) 45%, transparent);
  border-radius: 12px;
  background: color-mix(in srgb, var(--accent) 8%, transparent);
  pointer-events: none;
}

/* 拖动时目标槽位亮起的插入指示线 */
.pc-mgr-drop-line {
  position: absolute;
  left: 30px;
  right: 8px;
  height: 3px;
  margin-top: -1.5px;
  border-radius: 999px;
  background: var(--accent);
  box-shadow: 0 0 0 3px color-mix(in srgb, var(--accent) 18%, transparent);
  pointer-events: none;
  z-index: 4;
  transition: top 120ms ease;
}

.pc-mgr-drop-line::before {
  content: '';
  position: absolute;
  left: -5px;
  top: 50%;
  width: 7px;
  height: 7px;
  transform: translateY(-50%);
  border-radius: 50%;
  background: var(--accent);
}

/* 拖动中悬停在翻页箭头上的亮起态 */
.pc-pager-btn {
  transition:
    transform 150ms ease,
    background 150ms ease,
    box-shadow 150ms ease,
    color 150ms ease;
}

.pc-pager-btn-hot {
  background: var(--accent-soft);
  box-shadow: inset 0 0 0 2px var(--accent);
  color: var(--accent);
  transform: scale(1.12);
}

/* 名称与 IP 上下两行（在线状态改为左侧图标着色，无边框） */
.pc-avatar {
  display: grid;
  place-items: center;
  width: 40px;
  height: 40px;
  flex: none;
  border-radius: 12px;
  background: var(--n3-secondary-container);
  color: var(--n3-on-secondary-container);
  transition:
    background-color 0.3s,
    color 0.3s;
}

.pc-avatar-online {
  background: var(--n3-good-container);
  color: var(--n3-good);
}

.pc-title {
  display: flex;
  flex: 1 1 auto;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

/* 在线（可控）：名称前绿色圆点，替代右侧状态标签；圆点始终占位，避免不同状态卡片的名称起始位置错位 */
.pc-dot {
  width: 8px;
  height: 8px;
  flex: none;
  border-radius: 50%;
  background: transparent;
  transition: background-color 0.3s;
}

.pc-dot-on {
  background: var(--pc-good);
}

.pc-name {
  margin: 0;
  overflow: hidden;
  color: var(--pc-on-surface);
  font-size: 16px;
  font-weight: 500;
  line-height: 24px;
  letter-spacing: 0.15px;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.pc-meta {
  display: flex;
  gap: 8px;
  min-width: 0;
  overflow: hidden;
  color: var(--pc-on-surface-var);
  font-size: 13px;
  white-space: nowrap;
}

.pc-ip {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
}

.pc-os {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
}

.pc-os::before {
  content: '·';
  margin-right: 8px;
}

.pc-status {
  display: inline-flex;
  flex: none;
  gap: 6px;
  align-items: center;
  min-width: 0;
  max-width: 100%;
  height: 32px;
  min-height: 32px;
  max-height: 32px;
  box-sizing: border-box;
  overflow: hidden;
  padding: 0 12px;
  border: 0;
  border-radius: 8px;
  background: var(--n3-secondary-container);
  color: var(--pc-on-surface-var);
  font-size: 13px;
  font-weight: 500;
  line-height: 20px;
  white-space: nowrap;
}

.pc-status > span:last-child {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
}

.pc-status-dot {
  width: 8px;
  height: 8px;
  flex: none;
  border-radius: 50%;
  background: var(--pc-off);
}

.pc-status-checking .pc-status-dot,
.pc-status-routerOffline .pc-status-dot {
  background: var(--pc-off);
  animation: pc-pulse 1.2s ease-in-out infinite;
}

.pc-status-waking .pc-status-dot,
.pc-status-shutting .pc-status-dot {
  width: 10px;
  height: 10px;
  border: 2px solid var(--pc-warn);
  border-right-color: transparent;
  background: transparent;
  animation: pc-spin 0.9s linear infinite;
}

/* 鉴权失败：agent 应答了但 token 不一致，机器其实是活的 */
.pc-status-authError {
  background: var(--pw-off-bg);
  color: var(--pw-off-fg);
}

.pc-status-authError .pc-status-dot {
  background: var(--pc-error);
}

@keyframes pc-spin {
  to {
    transform: rotate(360deg);
  }
}

@keyframes pc-pulse {
  50% {
    opacity: 0.35;
    transform: scale(0.82);
  }
}

.pc-icon-btn {
  position: relative;
  display: inline-grid;
  place-items: center;
  width: 40px;
  height: 40px;
  flex: none;
  padding: 0;
  border: 0;
  border-radius: 20px;
  background: transparent;
  color: var(--pc-on-surface-var);
  cursor: pointer;
  transition:
    transform 0.12s ease,
    background-color 0.18s ease,
    color 0.18s ease;
}

.pc-icon-btn:not(:disabled):hover {
  transform: scale(1.04);
}
.pc-icon-btn:not(:disabled):active {
  transform: scale(0.94);
  background: color-mix(in srgb, currentColor 12%, transparent);
}
.pc-icon-btn:disabled {
  opacity: 0.38;
  cursor: default;
}

.pc-power:disabled {
  background: transparent;
  color: var(--pc-on-surface-var);
  box-shadow: inset 0 0 0 1px var(--n3-outline-variant);
}

/* 高度过渡由 animatePcBody 写入内联样式，样式表只给两个静止端点 */
.pc-body {
  overflow: hidden;
  height: 0;
}

.pc-body-open {
  height: auto;
}

.pc-body-inner {
  min-height: 0;
}

@keyframes pc-panel-in {
  from {
    opacity: 0;
    transform: translateY(-8px);
  }
  to {
    opacity: 1;
    transform: none;
  }
}

.pc-panel {
  position: relative;
  padding: 8px 20px 14px;
  animation: pc-panel-in 0.3s cubic-bezier(0.2, 0, 0, 1) both;
}

/* 收起时面板内容跟随包裹层一起淡出 */
.pc-body.pc-body-closing .pc-panel {
  opacity: 0;
}

.pc-info {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin: 0 0 12px;
}

.pc-info span {
  display: inline-flex;
  align-items: center;
  min-width: 0;
  height: 28px;
  padding: 0 12px;
  border-radius: 8px;
  background: var(--pc-surface-high);
  color: var(--pc-on-surface-var);
  font-size: 12px;
}

.pc-info b {
  max-width: 220px;
  margin-left: 6px;
  overflow: hidden;
  color: var(--pc-on-surface);
  font-weight: 500;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.pc-offline-state,
.pc-loading-state,
.pc-error-state,
.pc-command-empty {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 12px;
  min-height: 150px;
  padding: 28px 16px;
  border-radius: 16px;
  background: var(--pc-child-bg);
  color: var(--pc-on-surface-var);
  text-align: center;
}

.pc-offline-state p,
.pc-error-state p,
.pc-command-empty p {
  margin: 0;
}

.pc-loading-state {
  min-height: 96px;
  flex-direction: row;
}

.pc-busy-spinner {
  color: var(--pc-primary);
  animation: pc-spin 0.9s linear infinite;
}

.pc-error-state {
  color: var(--pc-error);
}

html[data-theme='dark'] .pc-error-state {
  color: var(--pc-error);
}

.pc-inline-error {
  display: flex;
  grid-column: 1 / -1;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 10px 12px;
  border: 1px solid color-mix(in srgb, var(--pc-error) 28%, transparent);
  border-radius: 12px;
  background: color-mix(in srgb, var(--pc-error) 8%, var(--pc-surface-lowest));
  color: var(--pc-error);
  font-size: 12px;
  overflow-wrap: anywhere;
}

.pc-inline-error .pc-tonal-btn {
  min-height: 32px;
  flex: none;
  padding: 0 12px;
  font-size: 12px;
}

.pc-tonal-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  min-height: 40px;
  padding: 0 16px;
  border: 0;
  border-radius: 20px;
  background: var(--n3-secondary-container);
  color: var(--n3-on-secondary-container);
  font-size: 14px;
  font-weight: 500;
  cursor: pointer;
}

.pc-tonal-btn:disabled {
  opacity: 0.38;
  cursor: default;
}

.pc-tonal-btn.pc-power-on {
  background: var(--pw-on-bg);
  color: var(--pw-on-fg);
}

html[data-theme='dark'] .pc-tonal-btn.pc-power-on {
  background: var(--pw-on-bg);
  color: var(--pw-on-fg);
}

.pc-metrics {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px;
}

.pc-metric {
  --panel: var(--pc-child-bg);
  --muted: var(--pc-on-surface-var);
  --chart-grid: var(--pc-grid);
  min-width: 0;
  padding: 16px 16px 12px;
  border-radius: 16px;
  background: var(--pc-child-bg);
  transition: background-color 0.3s;
}

html[data-theme='dark'] .pc-metric {
  background: var(--pc-child-bg);
}

.pc-metric-head {
  display: flex;
  align-items: center;
  gap: 12px;
  min-width: 0;
}

.pc-metric-head + .computer-chart {
  margin-top: 12px;
}

.pc-metric-icon {
  display: grid;
  place-items: center;
  width: 36px;
  height: 36px;
  flex: none;
  border-radius: 12px;
  background: var(--pc-child-icon-bg);
  color: var(--pc-on-surface-var);
}

.pc-metric-name {
  flex: 1;
  min-width: 0;
}

.pc-metric-label {
  color: var(--pc-on-surface);
  font-size: 14px;
  font-weight: 500;
}

.pc-metric-spec {
  overflow: hidden;
  color: var(--pc-on-surface-var);
  font-size: 12px;
  line-height: 16px;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.pc-metric-value {
  flex: none;
  color: var(--pc-on-surface);
  font-size: 28px;
  font-weight: 400;
  line-height: 36px;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}

.pc-metric-value small {
  margin-left: 2px;
  color: var(--pc-on-surface-var);
  font-size: 14px;
}

.pc-metric-sub {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px 16px;
  min-height: 20px;
  margin: 8px 0;
  color: var(--pc-on-surface-var);
  font-size: 12px;
  font-variant-numeric: tabular-nums;
}

.pc-metric-sub b {
  color: var(--pc-on-surface);
  font-weight: 500;
}

.pc-disk-sub {
  gap: 6px 10px;
}

.pc-usage-bar {
  display: block;
  flex: 1 1 100%;
  height: 8px;
  overflow: hidden;
  border-radius: 4px;
  background: var(--pc-surface-highest);
}

.pc-usage-bar i {
  display: block;
  height: 100%;
  border-radius: 4px;
  background: var(--pc-series-1);
}

.pc-key {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}

.pc-key::before {
  width: 12px;
  height: 2px;
  border-radius: 1px;
  background: var(--pc-key);
  content: '';
}

.pc-partitions {
  display: grid;
  gap: 4px;
  margin-top: 8px;
}

.pc-partition {
  display: grid;
  grid-template-columns: minmax(48px, auto) minmax(60px, 1fr) auto;
  align-items: center;
  gap: 8px;
  color: var(--pc-on-surface-var);
  font-size: 11px;
}

.pc-debug-info {
  margin: 12px 0 0;
  grid-column: 1 / -1;
  overflow: hidden;
  padding: 10px 12px;
  border-radius: 10px;
  background: var(--pc-surface-high);
  color: var(--pc-on-surface-var);
  font-family: monospace;
  font-size: 11px;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.pc-menu-icon {
  display: grid;
  place-items: center;
  width: 32px;
  height: 32px;
  flex: none;
  border-radius: 10px;
  background: var(--pc-surface-highest);
  color: var(--pc-on-surface-var);
}.pc-command-text{
  display: flex;
  flex: 1;
  flex-direction: column;
  min-width: 0;
}.pc-command-text small{
  overflow: hidden;
  color: var(--pc-on-surface-var);
  font-size: 11px;
  line-height: 16px;
  white-space: normal;
  overflow-wrap: anywhere;
  word-break: break-all;
}

/* Command text in the manager list: at most two lines. */
.pc-command-text small {
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
}

.pc-output {
  max-height: 260px;
  margin: 0;
  padding: 10px;
  overflow: auto;
  border-radius: 10px;
  background: rgba(0, 0, 0, 0.72);
  color: #e6edf3;
  font-family: 'Roboto Mono', 'JetBrains Mono', Consolas, monospace;
  font-size: 11px;
  line-height: 1.5;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  overscroll-behavior: contain;
}

.pc-run-error {
  margin-top: 6px;
  color: var(--pc-on-surface-var);
  font-size: 11px;
  line-height: 1.45;
}

.pc-run-error {
  color: var(--pc-error);
}

html[data-theme='dark'] .pc-run-error {
  color: var(--pc-error);
}


.pc-manager-title {
  color: var(--pc-primary);
  font-size: 13px;
  font-weight: 700;
}

.pc-field {
  display: grid;
  gap: 5px;
  min-width: 0;
  color: var(--pc-on-surface-var);
  font-size: 12px;
  font-weight: 600;
}

.pc-field input,
.pc-field select {
  width: 100%;
  min-width: 0;
  height: 40px;
  padding: 0 12px;
  border: 1px solid var(--pc-outline);
  border-radius: 10px;
  outline: none;
  background: rgba(255, 255, 255, 0.55);
  color: var(--pc-on-surface);
  font-size: 14px;
}

html[data-theme='dark'] .pc-field input,
html[data-theme='dark'] .pc-field select {
  background: rgba(255, 255, 255, 0.06);
}

.pc-field input:focus,
.pc-field select:focus {
  border-color: var(--pc-primary);
}

.pc-manager-list {
  position: relative;
  display: grid;
  gap: 4px;
  margin-left: 0;
}

.pc-manager-item {
  display: flex;
  align-items: center;
  min-width: 0;
  gap: 8px;
  padding: 6px 4px 6px 12px;
  border-radius: 12px;
  background: var(--pc-surface-high);
}

.pc-danger-icon {
  color: var(--pc-error);
}

/* Shared page-entry animation: replays whenever a tab becomes active. */
.md-page.page-active .md-hero,
.md-page.page-active .md-hero-metric,
.md-page.page-active .md-settings-card,
.md-page.page-active .md-traffic-card,
.md-page.page-active .net-peer-card,
.md-page.page-active .md-empty,
.md-page.page-active .pc-card {
  animation: pc-card-in 0.35s ease-out both;
  animation-delay: calc(var(--card-i, 0) * 60ms);
}

.md-page.page-active .md-hero {
  --card-i: 0;
}
.md-page.page-active .md-hero-metric:nth-child(2) {
  --card-i: 1;
}
.md-page.page-active .md-hero-metric:nth-child(3) {
  --card-i: 2;
}
.md-page.page-active .md-hero-metric:nth-child(4) {
  --card-i: 3;
}
.md-page.page-active .md-settings-card:nth-child(2) {
  --card-i: 1;
}
.md-page.page-active .md-settings-card:nth-child(3) {
  --card-i: 2;
}
.md-page.page-active .md-settings-card:nth-child(4) {
  --card-i: 3;
}
.md-page.page-active .md-settings-card:nth-child(5) {
  --card-i: 4;
}
.md-page.page-active .md-settings-card:nth-child(6) {
  --card-i: 5;
}
.md-page.page-active .md-settings-card:nth-child(7) {
  --card-i: 6;
}
.md-page.page-active .md-settings-card:nth-child(8) {
  --card-i: 7;
}
.md-page.page-active .md-settings-card:nth-child(9) {
  --card-i: 8;
}
.md-page.page-active .md-traffic-card {
  --card-i: 1;
}

@media (max-width: 720px) {
  .pc-metrics {
    grid-template-columns: minmax(0, 1fr);
  }
}

@media (max-width: 600px) {
  .pc-page .md-scroll-content {
    padding-right: 12px;
    padding-left: 12px;
  }

  .pc-list-head {
    padding: 0 4px 8px;
  }

  .pc-head {
    gap: 4px 12px;
    padding: 14px 12px;
  }

  .pc-avatar {
    width: 40px;
    height: 40px;
    border-radius: 12px;
  }
  .pc-status {
    padding: 0 8px;
    font-size: 11px;
  }

  .pc-os {
    display: none;
  }

  .pc-panel {
    padding: 8px 12px 14px;
  }

  .pc-info b {
    max-width: 150px;
  }

  .pc-metric {
    padding: 14px 12px 10px;
  }

  .pc-metric-value {
    font-size: 24px;
    line-height: 32px;
  }

  .pc-metric-icon {
    width: 32px;
    height: 32px;
  }

  .pc-metric-head {
    gap: 8px;
  }

  .net-peer-main {
    gap: 10px;
    padding: 14px;
  }

  .net-peer-name {
    font-size: 15px;
  }

  .net-peer-left {
    gap: 6px;
  }
}

@media (max-width: 420px) {
  .pc-head {
    gap: 4px 12px;
  }

  .pc-seg-label {
    display: none;
  }

  .pc-seg-btn {
    padding: 9px 11px;
  }

  .pc-icon-btn {
    width: 36px;
    height: 36px;
    border-radius: 18px;
  }

  .pc-name {
    font-size: 15px;
  }

  .pc-meta {
    font-size: 12px;
  }

  .pc-metric-value {
    font-size: 21px;
    line-height: 28px;
  }

  .pc-info span {
    max-width: 100%;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
}

@media (prefers-reduced-motion: reduce) {.pc-card,.md-page.page-active .md-hero,.md-page.page-active .md-hero-metric,.md-page.page-active .md-settings-card,.md-page.page-active .md-traffic-card,.md-page.page-active .net-peer-card,.net-peer-expand,.net-peer-info,.pc-head,.pc-body,.pc-panel,.pc-cmd-panel,.pc-status-dot{
    transition: none !important;
    animation: none !important;
  }
}

/* ==================== Remote command execution ==================== */

@keyframes exec-fade {
  from {
    opacity: 0;
  }
}

.md-sheet-scrim {
  position: fixed;
  inset: 0;
  z-index: 220;
  display: flex;
  align-items: flex-end;
  justify-content: center;
  background: rgba(0, 0, 0, 0.45);
  animation: exec-fade 0.18s ease-out;
}

.md-sheet {
  display: flex;
  flex-direction: column;
  width: min(640px, 100%);
  max-height: 82vh;
  padding: 10px 20px calc(16px + env(safe-area-inset-bottom, 0px));
  border-radius: 28px 28px 0 0;
  background: var(--pc-surface-high);
  color: var(--pc-on-surface);
  box-shadow: 0 -2px 12px rgba(0, 0, 0, 0.22);
  animation: sheet-in 0.24s cubic-bezier(0.2, 0, 0, 1);
}

@keyframes sheet-in {
  from {
    transform: translateY(40px);
    opacity: 0.6;
  }
}

.md-sheet-handle {
  position: relative;
  flex: none;
  width: 32px;
  height: 4px;
  margin: 0 auto 12px;
  border-radius: 2px;
  background: var(--pc-outline-var);
  touch-action: none;
  cursor: grab;
}
.md-sheet-handle::before {
  content: '';
  position: absolute;
  top: -14px;
  right: -60px;
  bottom: -14px;
  left: -60px;
}

/* 面板拖拽进行中：抑制文字选区，桌面端不会把下拉变成划选文本 */
.sheet-dragging {
  -webkit-user-select: none;
  user-select: none;
}

.md-sheet-head {
  display: flex;
  align-items: center;
  gap: 12px;
  margin-bottom: 10px;
}

.md-sheet-titles {
  flex: 1;
  min-width: 0;
}

.md-sheet-title {
  font-size: 16px;
  font-weight: 600;
}

.md-sheet-sub {
  overflow: hidden;
  font-size: 12px;
  color: var(--pc-on-surface-var);
  text-overflow: ellipsis;
  white-space: nowrap;
}

.md-sheet-dot {
  flex: none;
  width: 10px;
  height: 10px;
  border-radius: 50%;
}

.md-sheet-dot-ok {
  background: var(--pc-good);
}

.md-sheet-dot-err {
  background: var(--pc-error);
}

.md-sheet-body {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  padding-right: 4px;
}

.md-sheet-ft {
  display: flex;
  flex: none;
  align-items: center;
  gap: 8px;
  padding-top: 14px;
}
/* ==================== exec flow drawer ==================== */
.exec-flow-sheet {
  overflow: hidden;
  padding-right: 0;
  padding-left: 0;
}
.exec-flow-track {
  display: flex;
  width: 300%;
  flex: none;
  align-items: flex-start;
  transition: transform 0.45s cubic-bezier(0.2, 0, 0, 1);
}
.exec-flow-track.exec-at-confirm {
  transform: translateX(0);
}
.exec-flow-track.exec-at-progress {
  transform: translateX(-33.3333%);
}
.exec-flow-track.exec-at-result {
  transform: translateX(-66.6667%);
}
.exec-flow-pane {
  width: 33.3333%;
  flex: none;
  box-sizing: border-box;
  display: flex;
  flex-direction: column;
  gap: 14px;
  padding: 2px 20px 4px;
}
.exec-flow-head {
  display: flex;
  align-items: flex-start;
  gap: 10px;
}
.exec-flow-head .md-sheet-title {
  line-height: 24px;
}
.exec-flow-head .md-sheet-dot {
  /* 10px 圆点在 24px 行框内垂直居中：(24 - 10) / 2 */
  margin-top: 7px;
}
/* 段内内容超高时按钮行吸底，避免“执行 / 取消 / 复制”被滚出可视区 */
.exec-flow-pane > .cmd-confirm-actions,
.exec-flow-pane > .md-sheet-ft {
  position: sticky;
  bottom: -4px;
  z-index: 1;
  padding-bottom: 8px;
  background: var(--pc-surface-high);
}
.exec-flow-titles {
  flex: 1;
  min-width: 0;
}
.exec-confirm-icon {
  align-self: center;
  margin-top: 4px;
  color: var(--pc-primary);
}
.exec-confirm-title {
  margin: 0;
  font-size: 20px;
  line-height: 26px;
  font-weight: 600;
  text-align: center;
  overflow-wrap: anywhere;
}
.exec-seg-progress {
  display: flex;
  width: 100%;
  gap: 6px;
  height: 6px;
}
.exec-seg {
  flex: 1;
  overflow: hidden;
  border-radius: 3px;
  background: var(--pc-surface-highest);
}
.exec-seg-fill {
  width: 0;
  height: 100%;
  border-radius: 3px;
  background: var(--pc-primary);
  transition: width 0.5s ease;
}
.exec-seg-fill.full {
  width: 100%;
}
.exec-steps {
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.exec-step {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 12px 16px;
  border-radius: 16px;
  background: var(--pc-surface-lowest);
  opacity: 0;
  transform: translateY(10px);
  animation: exec-step-in 0.35s cubic-bezier(0.175, 0.885, 0.32, 1.275) forwards;
}
@keyframes exec-step-in {
  to {
    opacity: 1;
    transform: none;
  }
}
.exec-step-icon {
  position: relative;
  display: flex;
  flex: none;
  align-items: center;
  justify-content: center;
  width: 24px;
  height: 24px;
  box-sizing: border-box;
  border: 2px solid var(--pc-outline);
  border-radius: 50%;
  transition:
    border-color 0.3s ease,
    background 0.3s ease;
}
.exec-step.running .exec-step-icon {
  border-color: var(--pc-primary);
  background: var(--pc-primary-container);
}
.exec-step.done .exec-step-icon,
.exec-step.skipped .exec-step-icon {
  border-color: var(--pc-good);
  background: var(--pc-good-container);
}
.exec-step-spinner {
  display: none;
  width: 14px;
  height: 14px;
  border: 2px solid transparent;
  border-top-color: var(--pc-primary);
  border-radius: 50%;
  animation: exec-spin 0.8s linear infinite;
}
.exec-step.running .exec-step-spinner {
  display: block;
}
@keyframes exec-spin {
  to {
    transform: rotate(360deg);
  }
}
.exec-step-check {
  display: none;
  width: 10px;
  height: 5px;
  border-bottom: 2px solid var(--pc-good);
  border-left: 2px solid var(--pc-good);
  transform: rotate(-45deg) translate(1px, -1px);
}
.exec-step.done .exec-step-check,
.exec-step.skipped .exec-step-check {
  display: block;
  animation: exec-pop-check 0.4s cubic-bezier(0.175, 0.885, 0.32, 1.275);
}
@keyframes exec-pop-check {
  0% {
    transform: rotate(-45deg) translate(1px, -1px) scale(0);
  }
  50% {
    transform: rotate(-45deg) translate(1px, -1px) scale(1.3);
  }
  100% {
    transform: rotate(-45deg) translate(1px, -1px) scale(1);
  }
}
.exec-step-info {
  flex: 1;
  min-width: 0;
}
.exec-step-name {
  font-size: 14px;
  font-weight: 600;
  color: var(--pc-on-surface);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.exec-step-state {
  margin-top: 2px;
  font-size: 12px;
  color: var(--pc-on-surface-var);
}
@media (prefers-reduced-motion: reduce) {
  .exec-step,
  .exec-step-check {
    animation-duration: 0.01ms;
  }
  .exec-flow-track {
    transition-duration: 0.01ms;
  }
}

/* session checkbox in command manager */
.pc-mode-row {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}
/* hint under a form field: lighter and smaller, like a subtitle */
.pc-field-hint {
  font-size: 12px;
  line-height: 1.5;
  font-weight: 400;
  color: var(--pc-on-surface-var);
  opacity: 0.78;
}
.pc-session-check {
  position: relative;
  display: inline-flex;
  align-items: center;
  gap: 8px;
  height: 40px;
  padding: 0 12px;
  border-radius: 20px;
  cursor: pointer;
  color: var(--pc-on-surface-var);
  font-size: 13px;
  font-weight: 500;
  user-select: none;
  -webkit-user-select: none;
  -webkit-tap-highlight-color: transparent;
  transition: color 0.15s ease;
}
.pc-session-check input {
  position: absolute;
  width: 1px;
  height: 1px;
  opacity: 0;
  pointer-events: none;
}
.pc-session-box {
  display: grid;
  place-items: center;
  width: 18px;
  height: 18px;
  box-sizing: border-box;
  border: 2px solid var(--pc-outline);
  border-radius: 5px;
  color: transparent;
  transition:
    background 0.15s ease,
    border-color 0.15s ease,
    color 0.15s ease;
}
.pc-session-check.on {
  color: var(--pc-on-surface);
}
.pc-session-check.on .pc-session-box {
  border-color: var(--pc-primary);
  background: var(--pc-primary);
  color: #fff;
}
html[data-theme='dark'] .pc-session-check.on .pc-session-box {
  color: #002b59;
}
.pc-session-check:active .pc-session-box {
  transform: scale(0.92);
}

.md-sheet-field {
  overflow: hidden;
  border-radius: 16px;
  background: var(--pc-surface-lowest);
}
.md-sheet-textarea {
  display: block;
  width: 100%;
  min-height: 120px;
  border: none;
  border-radius: 0;
  padding: 14px;
  background: transparent;
  color: var(--pc-on-surface);
  font-family: 'Courier New', monospace;
  font-size: 13px;
  line-height: 1.6;
  outline: none;
  box-shadow: none;
  resize: none;
  overflow: hidden;
  box-sizing: border-box;
  -webkit-appearance: none;
  appearance: none;
}
.md-sheet-msg {
  margin: 0;
  color: var(--pc-on-surface-var);
  font-size: 14px;
  line-height: 22px;
}
.md-help-sheet .md-help-tabs {
  flex: none;
  padding: 2px 4px 10px;
}

.pc-output-err {
  color: var(--pc-error);
}

.pc-manager-item-edit {
  border-color: var(--pc-primary);
  background: var(--pc-secondary-container);
}

.pc-mode-seg {
  display: inline-flex;
  width: fit-content;
  overflow: hidden;
  border: 1px solid var(--pc-outline-var);
  border-radius: 999px;
}

.pc-mode-seg button {
  padding: 8px 18px;
  border: none;
  border-radius: 0 !important;
  background: transparent;
  color: var(--pc-on-surface-var);
  font-size: 13px;
  cursor: pointer;
  transition: background 0.15s;
}

.pc-mode-seg button + button {
  border-left: 1px solid var(--pc-outline-var) !important;
}

.pc-mode-seg button:hover {
  background: rgba(128, 128, 128, 0.12);
}html[data-theme='dark'] .cmd-confirm-card{
  box-shadow: 0 0 0 1px #2a2c31;
}

.pc-manager-item {
  background: var(--pc-surface-highest);
  cursor: pointer;
  user-select: none;
  transition: background-color 0.15s;
}

.pc-manager-item:hover {
  background: color-mix(in srgb, var(--pc-on-surface) 8%, var(--pc-surface-highest));
}

.pc-task-item {
  cursor: default;
}

.pc-task-item:hover {
  background: var(--pc-surface-highest);
}

.pc-task-main {
  display: flex;
  flex: 1;
  min-width: 0;
  flex-direction: column;
  gap: 2px;
}

.pc-task-name {
  overflow: hidden;
  font-size: 13px;
  font-weight: 500;
  line-height: 18px;
  text-overflow: ellipsis;
  white-space: nowrap;
}

/* Lists show a command in at most two lines and never widen their row. */
.pc-task-cmd {
  display: -webkit-box;
  overflow: hidden;
  font-size: 13px;
  line-height: 18px;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  white-space: normal;
  overflow-wrap: anywhere;
}

.pc-task-sub {
  font-size: 11px;
  line-height: 16px;
  color: var(--pc-on-surface-var);
}

.pc-field textarea {
  width: 100%;
  min-width: 0;
  min-height: 64px;
  resize: none;
  padding: 10px 12px;
  border: 1px solid var(--pc-outline);
  border-radius: 10px;
  outline: none;
  background: rgba(255, 255, 255, 0.55);
  color: var(--pc-on-surface);
  font-size: 14px;
  line-height: 1.5;
  resize: vertical;
}

html[data-theme='dark'] .pc-field textarea {
  background: rgba(255, 255, 255, 0.06);
}

.pc-field textarea:focus {
  border-color: var(--pc-primary);
}

.pc-mode-seg {
  display: inline-flex;
  height: 40px;
  overflow: hidden;
  border: 1px solid var(--pc-outline);
  border-radius: 20px;
}

.pc-mode-seg button {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 0 16px;
  border: none;
  border-radius: 0 !important;
  background: transparent;
  color: var(--pc-on-surface-var);
  font-size: 13px;
  font-weight: 500;
  cursor: pointer;
}

.pc-mode-seg button + button {
  border-left: 1px solid var(--pc-outline) !important;
}

.pc-mode-seg button:hover {
  background: rgba(128, 128, 128, 0.12);
}

.pc-mode-seg [aria-checked='true'] {
  background: var(--pc-secondary-container) !important;
  color: var(--pc-on-secondary-container) !important;
}

.cmd-confirm-scrim {
  position: fixed;
  inset: 0;
  z-index: 240;
  display: flex;
  align-items: flex-end;
  justify-content: center;
  padding: 0;
  background: rgba(0, 0, 0, 0.45);
  animation: exec-fade 0.15s ease-out;
}

.cmd-confirm-card {
  display: flex;
  flex-direction: column;
  gap: 16px;
  width: min(640px, 100%);
  max-height: 82vh;
  padding: 8px 20px calc(14px + env(safe-area-inset-bottom, 0px));
  overflow: auto;
  border-radius: 28px 28px 0 0;
  background: var(--pc-surface-high);
  color: var(--pc-on-surface);
  box-shadow: 0 -2px 12px rgba(0, 0, 0, 0.22);
  animation: cmd-confirm-in 0.25s cubic-bezier(0.2, 0, 0, 1);
}

@keyframes cmd-confirm-in {
  from {
    opacity: 0;
    transform: translateY(40px);
  }
}

.cmd-confirm-icon {
  align-self: center;
  color: var(--pc-primary);
}

.cmd-confirm-icon.danger {
  color: var(--pc-error);
}

.cmd-confirm-title {
  margin: 0;
  font-size: 24px;
  line-height: 32px;
  font-weight: 400;
  text-align: center;
  overflow-wrap: anywhere;
}

.cmd-confirm-text {
  margin: 0;
  color: var(--pc-on-surface-var);
  font-size: 14px;
  line-height: 20px;
  overflow-wrap: anywhere;
}

.cmd-confirm-code {
  /* detail view: five lines at 12px / 1.5, the rest stays reachable by scrolling */
  max-height: 90px;
  margin: -8px 0 0;
  padding: 10px 12px;
  overflow: auto;
  border-radius: 12px;
  background: var(--pc-surface-highest);
  color: var(--pc-on-surface-var);
  font-size: 12px;
  line-height: 1.5;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}

.cmd-confirm-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  justify-content: flex-end;
  margin-top: 8px;
}

.pc-btn-filled {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  height: 40px;
  padding: 0 24px;
  border: 0;
  border-radius: 20px;
  background: var(--pc-primary);
  color: #fff;
  font-size: 14px;
  font-weight: 500;
  cursor: pointer;
}

html[data-theme='dark'] .pc-btn-filled {
  color: #002b59;
}

.pc-btn-filled.danger {
  background: var(--pc-error);
  color: #fff;
}

html[data-theme='dark'] .pc-btn-filled.danger {
  color: #410e0b;
}

.pc-btn-filled:disabled {
  opacity: 0.38;
  cursor: default;
}

/* 展开 / 收起 / 面板互切的动画实现在 script 的 animatePcBody（内联 height 过渡），此处无需额外规则 */
</style>
