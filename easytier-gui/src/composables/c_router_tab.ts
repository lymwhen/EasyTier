// Fork-only 模块（结构调整 A3a 自 pages/home.vue 原样外置；除标注外未改逻辑）。
import { computed, ref } from 'vue'
import { luciGetLastPath, luciProxyStart, luciProxyStop } from '~/composables/c_common_ipc'
import { tt, ttx } from '~/composables/c_common_i18n'
import { showSnack } from '~/composables/c_global_snack'
import { showDebug } from '~/composables/c_global_tabs'
import { getSocks5Proxy } from '~/composables/c_net_tab'

export function findRouterEntry(ip?: string): LuciRouter | null {
  const target = ip?.trim()
  if (!target)
    return null
  return luciRouters.value.find(r => r.ip?.trim() === target) ?? null
}
export interface LuciRouter { name: string, ip: string, username: string, password: string, rtoken?: string }
export const luciToml = ref(localStorage.getItem('luciRoutersToml') || '')
export const luciRouters = ref<LuciRouter[]>([])
export const luciIdx = ref(-1)
export const proxyUrl = ref('')
export const luciIframeSrc = ref('')
export const luciIframeKey = ref(0)
export const luciIframeNonce = ref(0)
export const luciLoading = ref(false)
export const luciCurrentPath = ref('/cgi-bin/luci/admin/')
export const showLuciEditor = ref(false)
export const showLuciMenu = ref(false)
export const lastLuciPathType = ref('')
export const lastLuciLoadAt = ref(0)

export function parseLuciToml(t: string): LuciRouter[] {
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
export function loadLuciConfig() {
  luciRouters.value = parseLuciToml(luciToml.value)
  if (luciIdx.value >= luciRouters.value.length)
    luciIdx.value = luciRouters.value.length - 1
}
export const currentLuciRouter = computed(() => luciIdx.value >= 0 ? luciRouters.value[luciIdx.value] : null)

export function luciRouterId(r: LuciRouter) {
  const input = `${r.ip}|${r.username}|${r.password}`
  let hash = 2166136261
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i)
    hash = Math.imul(hash, 16777619)
  }
  return `router-${(hash >>> 0).toString(16)}`
}

export function buildLuciIframeUrl(path: string, routerId: string) {
  const separator = path.includes('?') ? '&' : '?'
  return `${proxyUrl.value}${path}${separator}__et_router=${encodeURIComponent(routerId)}&__et_nonce=${++luciIframeNonce.value}`
}

export async function startLuciProxy(r: LuciRouter) {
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

export const LUCI_AUTO_RELOGIN_MS = 60_000

// Re-entering the router tab after an idle period: luciProxyStart always
// re-authenticates now, so re-login and reload the last page in place
// (without flashing the spinner) to replace a stale LuCI login screen.
export async function reloginLuciSession() {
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

export async function stopLuciProxyFn() {
  try { await luciProxyStop() }
  catch { /* */ }
  proxyUrl.value = ''
}

export async function refreshLuciIframe() {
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

export function deleteLuciRouter(idx: number, e: MouseEvent) {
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

export function saveLuciConfigSilent() {
  localStorage.setItem('luciRoutersToml', luciToml.value)
  loadLuciConfig()
}

export async function switchLuciRouter(idx: number) {
  luciIdx.value = idx; showLuciMenu.value = false
  const r = luciRouters.value[idx]
  if (r)
    await startLuciProxy(r)
}

export function openLuciEditorFn() {
  luciToml.value = localStorage.getItem('luciRoutersToml') || ''
  showLuciEditor.value = true
  showLuciMenu.value = false
}
export function saveLuciConfig() {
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

export function onLuciDocClick(e: MouseEvent) {
  const t = e.target as HTMLElement
  if (!t.closest('.md-switch-menu') && !t.closest('.md-switch-btn'))
    showLuciMenu.value = false
}

// 模板写入专用 setter（script-setup 导入 ref 在模板中只读）
export function setShowLuciEditor(v: boolean) {
  showLuciEditor.value = v
}

export function setShowLuciMenu(v: boolean) {
  showLuciMenu.value = v
}
