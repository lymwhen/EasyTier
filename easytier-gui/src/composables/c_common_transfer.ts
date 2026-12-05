// Fork-only 模块（结构调整 A3a 自 pages/home.vue 原样外置；除标注外未改逻辑）。
import { locale, tt, ttx } from '~/composables/c_common_i18n'
import { showSnack } from '~/composables/c_global_snack'

export interface RouterTransferPayload {
  event: 'started' | 'progress' | 'finished' | 'failed'
  direction: 'upload' | 'download'
  path: string
  filename?: string | null
  error?: string | null
  transferred?: number | null
  content_length?: number | null
  duration_ms?: number | null
}

export interface NativeTransferPayload {
  status: 'saved' | 'external-started' | 'failed'
  filename: string
  error?: string | null
}

export const transferStates = new Map<string, { startedAt: number, lastShownAt: number, lastValue: number }>()

export function formatTransferBytes(value?: number | null): string {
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

export function formatTransferDuration(ms?: number | null): string {
  if (!ms || ms < 1000)
    return locale.value === 'cn' ? '不到 1 秒' : '< 1s'
  const seconds = Math.round(ms / 1000)
  if (seconds < 60)
    return locale.value === 'cn' ? `${seconds} 秒` : `${seconds}s`
  const minutes = Math.floor(seconds / 60)
  const rest = seconds % 60
  return locale.value === 'cn' ? `${minutes} 分 ${rest} 秒` : `${minutes}m ${rest}s`
}

export function transferName(payload: RouterTransferPayload | NativeTransferPayload): string {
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

export function transferAction(direction: 'upload' | 'download'): string {
  return tt(direction === 'upload' ? 'transferUpload' : 'transferDownload')
}

export function transferError(error?: string | null): string {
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

export function handleRouterTransfer(payload: RouterTransferPayload) {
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

export function handleNativeTransfer(payload: NativeTransferPayload) {
  const name = payload.filename || tt('transferUnknownFile')
  if (payload.status === 'saved')
    showSnack(ttx('transferSaved', { name }), 'success', 3500)
  else if (payload.status === 'external-started')
    showSnack(ttx('transferExternalStarted', { name }), 'progress', 3500)
  else showSnack(ttx('transferFailure', { action: tt('transferDownload'), name, error: transferError(payload.error) }), 'error', 5000)
}

export function onNativeTransferEvent(event: Event) {
  const detail = (event as CustomEvent<NativeTransferPayload>).detail
  if (detail?.status && detail.filename)
    handleNativeTransfer(detail)
}
