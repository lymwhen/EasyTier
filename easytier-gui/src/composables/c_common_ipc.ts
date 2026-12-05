// Fork-only Tauri IPC 封装（结构调整 C 自 composables/backend.ts 尾部原样迁出）：
// 电脑代理 HTTP 通道、TCP 探活与 LuCI 代理控制。backend.ts 已还原为上游版本。
import { invoke } from '@tauri-apps/api/core'

// ── Custom commands for WOL/LuCI ──

export async function httpGet(url: string, proxy?: string, timeoutSecs?: number) {
  return await invoke<string>('http_get', { url, proxy: proxy || null, timeoutSecs: timeoutSecs ?? null })
}

export async function httpPost(url: string, proxy?: string, timeoutSecs?: number) {
  return await invoke<string>('http_post', { url, proxy: proxy || null, timeoutSecs: timeoutSecs ?? null })
}

export interface HttpRequestOptions {
  method: string
  url: string
  proxy?: string
  timeoutSecs?: number
  headers?: Record<string, string>
  body?: string
  requestId?: string
}

export interface HttpRequestResult {
  status: number
  headers: Record<string, string>
  body: string
}

export async function httpRequest(options: HttpRequestOptions): Promise<HttpRequestResult> {
  return await invoke<HttpRequestResult>('http_request', {
    method: options.method,
    url: options.url,
    proxy: options.proxy || null,
    timeoutSecs: options.timeoutSecs ?? 10,
    headers: options.headers || null,
    body: options.body ?? null,
    requestId: options.requestId ?? null,
  })
}

// Aborts an in-flight httpRequest that was started with the given requestId.
export async function httpCancel(requestId: string): Promise<boolean> {
  return await invoke<boolean>('http_cancel', { requestId })
}

export async function tcpPing(host: string, port: number) {
  return await invoke<string>('tcp_ping', { host, port })
}

export async function luciProxyStart(
  routerId: string,
  routerIp: string,
  username: string,
  password: string,
  socks5Proxy: string | null,
) {
  return await invoke<string>('luci_proxy_start', {
    routerId,
    routerIp,
    username,
    password,
    socks5Proxy,
  })
}

export async function luciProxyStop() {
  return await invoke<void>('luci_proxy_stop')
}

export async function luciGetLastPath(routerId?: string) {
  return await invoke<string>('luci_get_last_path', { routerId: routerId || null })
}
