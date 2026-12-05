import { describe, expect, it } from 'vitest'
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
  wolIntentExpired,
  wolIntentPhase,
  WOL_SHUTDOWN_DEADLINE_MS,
  WOL_SHUTDOWN_OFFLINE_HITS,
  WOL_WAKE_DEADLINE_MS,
} from './c_pc_status'

describe('wol status', () => {
  it('shows checking until the first router and device probes finish', () => {
    const router = createWolRouterStatus()
    const device = createWolDeviceStatus()

    expect(effectiveWolState(router, device, true, true)).toBe('checking')

    router.state = 'reachable'
    expect(effectiveWolState(router, device, true, true)).toBe('checking')
  })

  it('keeps one transient failure online and confirms the second failure', () => {
    const router = createWolRouterStatus()
    router.state = 'reachable'
    let device = applyWolSuccess(createWolDeviceStatus(), { online: true }, 1_000)

    device = applyWolFailure(device, 31_000)
    expect(effectiveWolState(router, device, true, true)).toBe('online')

    device = applyWolFailure(device, 61_000)
    expect(effectiveWolState(router, device, true, true)).toBe('offline')
  })

  it('lets router reachability take precedence over a stale device state', () => {
    const router = createWolRouterStatus()
    router.state = 'unreachable'
    const device = applyWolSuccess(createWolDeviceStatus(), { online: true }, 1_000)

    expect(effectiveWolState(router, device, true, true)).toBe('routerOffline')
  })

  it('absorbs one transient router failure before reporting offline', () => {
    let router = applyWolRouterSuccess(createWolRouterStatus(), 1_000)
    router = applyWolRouterFailure(router, 31_000)
    expect(router.state).toBe('reachable')

    router = applyWolRouterFailure(router, 61_000)
    expect(router.state).toBe('unreachable')
  })

  it('preserves a wake or shutdown phase while its probe is running', () => {
    const router = createWolRouterStatus()
    router.state = 'reachable'
    const device = applyWolSuccess(createWolDeviceStatus(), { online: false }, 1_000)
    device.phase = 'waking'

    expect(effectiveWolState(router, device, true, true)).toBe('waking')
  })
  it('surfaces an auth failure instead of reporting the device offline', () => {
    const router = createWolRouterStatus()
    router.state = 'reachable'
    let device = applyWolSuccess(createWolDeviceStatus(), { online: true }, 1_000)

    device = applyWolAuthError(device, 31_000)
    expect(effectiveWolState(router, device, true, true)).toBe('authError')
    // 401 说明 agent 应答了，机器不是离线
    expect(device.probeState).toBe('reachable')

    device = applyWolFailure(device, 61_000)
    expect(effectiveWolState(router, device, true, true)).toBe('offline')
  })

  it('derives the wake / shutdown phase from the intent instead of the status object', () => {
    const router = createWolRouterStatus()
    router.state = 'reachable'
    const device = applyWolSuccess(createWolDeviceStatus(), { online: true }, 1_000)

    expect(wolIntentPhase(createWolIntent('wake', 0))).toBe('waking')
    expect(wolIntentPhase(createWolIntent('shutdown', 0))).toBe('shutting')
    expect(wolIntentPhase(undefined)).toBe('idle')
    // 意图优先于缓存的 online=true，避免关机过程中仍显示可操作
    expect(effectiveWolState(router, device, true, true, 'shutting')).toBe('shutting')
    expect(effectiveWolState(router, device, true, true, 'idle')).toBe('online')
  })

  it('expires intents on a wall-clock deadline so a throttled timer cannot keep them alive', () => {
    const wake = createWolIntent('wake', 1_000)
    const shutdown = createWolIntent('shutdown', 1_000)

    expect(wolIntentExpired(wake, 1_000 + WOL_WAKE_DEADLINE_MS - 1)).toBe(false)
    expect(wolIntentExpired(wake, 1_000 + WOL_WAKE_DEADLINE_MS)).toBe(true)
    // 开机与关机共用同一个 150s 窗口，同样必须会到期
    expect(WOL_SHUTDOWN_DEADLINE_MS).toBe(WOL_WAKE_DEADLINE_MS)
    expect(wolIntentExpired(shutdown, 1_000 + WOL_SHUTDOWN_DEADLINE_MS - 1)).toBe(false)
    expect(wolIntentExpired(shutdown, 1_000 + WOL_SHUTDOWN_DEADLINE_MS)).toBe(true)
    expect(wolIntentExpired(shutdown, 2_000)).toBe(false)
    expect(wolIntentExpired(undefined, 2_000)).toBe(true)
  })

  it('needs consecutive unreachable probes before confirming a shutdown', () => {
    expect(WOL_SHUTDOWN_OFFLINE_HITS).toBeGreaterThan(1)
  })
})
