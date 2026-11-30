export type WolPhase = 'idle' | 'waking' | 'shutting'
export type WolEffectiveState = 'checking' | 'routerOffline' | 'waking' | 'shutting' | 'online' | 'offline' | 'authError'
export type WolProbeState = 'checking' | 'reachable' | 'unreachable'
export type WolIntentKind = 'wake' | 'shutdown'

export interface WolStatusResponse {
  online?: unknown
  hostname?: unknown
  os?: unknown
  system_uptime_secs?: unknown
}

export interface WolDeviceStatus {
  online: boolean
  phase: WolPhase
  probeState: WolProbeState
  hostname?: string
  os?: string
  systemUptimeSecs?: number
  lastCheckedAt?: number
  lastSeenAt?: number
  consecutiveFailures: number
  /** agent 应答了但 Bearer 不匹配：机器是活的，只是两端配置不一致 */
  authFailed?: boolean
}

export interface WolRouterStatus {
  state: WolProbeState
  lastCheckedAt?: number
  consecutiveFailures: number
}

export const WOL_FAILURE_GRACE = 2

/** 唤醒等待上限：S5 冷启动（BIOS+系统+服务）常需 40~90s */
export const WOL_WAKE_DEADLINE_MS = 150_000
/** 关机等待上限：与唤醒同窗，慢机器（休眠恢复、组策略收尾脚本）不该被判成失败 */
export const WOL_SHUTDOWN_DEADLINE_MS = 150_000
/** 关机需要连续多少次“连不上”才认定已离线（区别于 401：401 说明机器还在） */
export const WOL_SHUTDOWN_OFFLINE_HITS = 2

export interface WolIntent {
  kind: WolIntentKind
  startedAt: number
  deadlineAt: number
  /** 关机：连续探测不到的次数 */
  misses?: number
}

export function createWolIntent(kind: WolIntentKind, now: number): WolIntent {
  const ttl = kind === 'wake' ? WOL_WAKE_DEADLINE_MS : WOL_SHUTDOWN_DEADLINE_MS
  return { kind, startedAt: now, deadlineAt: now + ttl, misses: 0 }
}

export function wolIntentPhase(intent?: WolIntent | null): WolPhase {
  if (!intent)
    return 'idle'
  return intent.kind === 'wake' ? 'waking' : 'shutting'
}

/** 看门狗：按墙上时钟判定，WebView 后台节流也不会让意图永生 */
export function wolIntentExpired(intent: WolIntent | undefined, now: number): boolean {
  return !intent || now >= intent.deadlineAt
}

export function createWolDeviceStatus(): WolDeviceStatus {
  return {
    online: false,
    phase: 'idle',
    probeState: 'checking',
    consecutiveFailures: 0,
  }
}

export function createWolRouterStatus(): WolRouterStatus {
  return {
    state: 'checking',
    consecutiveFailures: 0,
  }
}

export function applyWolRouterSuccess(
  status: WolRouterStatus,
  now: number,
): WolRouterStatus {
  return {
    state: 'reachable',
    lastCheckedAt: now,
    consecutiveFailures: 0,
  }
}

export function applyWolRouterFailure(
  status: WolRouterStatus,
  now: number,
  grace = WOL_FAILURE_GRACE,
): WolRouterStatus {
  const consecutiveFailures = status.consecutiveFailures + 1
  const keepReachable = status.state === 'reachable'
    && consecutiveFailures < Math.max(1, grace)
  return {
    state: keepReachable ? 'reachable' : 'unreachable',
    lastCheckedAt: now,
    consecutiveFailures,
  }
}

export function effectiveWolState(
  router: WolRouterStatus | undefined,
  device: WolDeviceStatus,
  hasRouter: boolean,
  hasIp: boolean,
  phase: WolPhase = device.phase,
): WolEffectiveState {
  if (!hasRouter || router?.state === 'unreachable')
    return 'routerOffline'
  if (!router || router.state === 'checking')
    return 'checking'
  if (!hasIp)
    return 'offline'
  if (phase === 'waking')
    return 'waking'
  if (phase === 'shutting')
    return 'shutting'
  if (device.authFailed)
    return 'authError'
  if (device.lastCheckedAt == null)
    return 'checking'
  return device.online ? 'online' : 'offline'
}

export function markWolChecking(status: WolDeviceStatus): WolDeviceStatus {
  return { ...status, probeState: 'checking' }
}

export function applyWolSuccess(
  status: WolDeviceStatus,
  response: WolStatusResponse,
  now: number,
): WolDeviceStatus {
  const online = response.online === true
  return {
    ...status,
    online,
    probeState: 'reachable',
    authFailed: false,
    hostname: typeof response.hostname === 'string' && response.hostname
      ? response.hostname
      : status.hostname,
    os: typeof response.os === 'string' && response.os
      ? response.os
      : status.os,
    systemUptimeSecs: typeof response.system_uptime_secs === 'number'
      && Number.isFinite(response.system_uptime_secs)
      ? response.system_uptime_secs
      : status.systemUptimeSecs,
    lastCheckedAt: now,
    lastSeenAt: online ? now : status.lastSeenAt,
    consecutiveFailures: 0,
  }
}

export function applyWolFailure(
  status: WolDeviceStatus,
  now: number,
  grace = WOL_FAILURE_GRACE,
): WolDeviceStatus {
  const consecutiveFailures = status.consecutiveFailures + 1
  const keepLastOnline = status.online && consecutiveFailures < Math.max(1, grace)
  return {
    ...status,
    online: keepLastOnline,
    probeState: 'unreachable',
    authFailed: false,
    lastCheckedAt: now,
    consecutiveFailures,
  }
}

/**
 * 401：agent 明确应答了，只是 token 不对。
 * 机器是活的（不能算离线），但也拿不到真实状态，交给 UI 显示“认证失败”。
 */
export function applyWolAuthError(
  status: WolDeviceStatus,
  now: number,
): WolDeviceStatus {
  return {
    ...status,
    online: false,
    probeState: 'reachable',
    authFailed: true,
    lastCheckedAt: now,
    consecutiveFailures: 0,
  }
}

export function forceWolOffline(
  status: WolDeviceStatus,
  now: number,
  keepPhase = false,
): WolDeviceStatus {
  return {
    ...status,
    online: false,
    probeState: 'reachable',
    authFailed: false,
    phase: keepPhase ? status.phase : 'idle',
    lastCheckedAt: now,
    consecutiveFailures: 0,
  }
}
