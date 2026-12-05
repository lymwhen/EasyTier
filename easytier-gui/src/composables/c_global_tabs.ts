// Fork-only 模块（结构调整 A3a 自 pages/home.vue 原样外置；除标注外未改逻辑）。
import { computed, ref } from 'vue'
import { getSocks5Proxy, netInstId, refreshNet } from '~/composables/c_net_tab'
import { kickWolTick, manageStatsPoll, stopStatsPoll } from '~/composables/c_pc_devices'
import { lastLuciLoadAt, lastLuciPathType, LUCI_AUTO_RELOGIN_MS, luciIdx, luciLoading, luciRouters, proxyUrl, refreshLuciIframe, reloginLuciSession, startLuciProxy } from '~/composables/c_router_tab'

// --- Tabs ---
export type Tab = 'wol' | 'net' | 'luci' | 'settings'
export const defaultTab = ref<Tab>((localStorage.getItem('defaultTab') as Tab) || 'wol')
export const activeTab = ref<Tab>(defaultTab.value)
export const showDebug = ref(false)

export const SETTINGS_PALETTE = [
  { tint: 'rgba(100,181,255,0.14)', tone: '#8ab4f8' },
  { tint: 'rgba(191,90,242,0.14)', tone: '#bf5af2' },
  { tint: 'rgba(255,159,10,0.14)', tone: '#ff9f0a' },
  { tint: 'rgba(100,181,255,0.14)', tone: '#8ab4f8' },
  { tint: 'rgba(48,209,88,0.14)', tone: '#30d158' },
  { tint: 'rgba(239,83,80,0.14)', tone: '#ef5350' },
  { tint: 'rgba(100,181,255,0.14)', tone: '#8ab4f8' },
  { tint: 'rgba(255,159,10,0.14)', tone: '#ff9f0a' },
]
export const visibleSettingsKeys = computed(() => {
  const keys = ['home', 'theme', 'lang', 'debug']
  if (showDebug.value)
    keys.push('advanced')
  keys.push('config', 'help')
  return keys
})
export function settingsIconStyle(key: string): string {
  const idx = visibleSettingsKeys.value.indexOf(key)
  const c = SETTINGS_PALETTE[idx] || SETTINGS_PALETTE[0]
  return `--tint:${c.tint};--tone:${c.tone}`
}

export function switchTab(tab: Tab) {
  activeTab.value = tab
  if (tab === 'wol') { kickWolTick(0); manageStatsPoll() }
  else {
    stopStatsPoll()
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
export function setDefaultTab(tab: Tab) {
  defaultTab.value = tab
  localStorage.setItem('defaultTab', tab)
}

// 模板写入专用 setter（script-setup 导入 ref 在模板中只读）
export function setShowDebug(v: boolean) {
  showDebug.value = v
}
