import { describe, expect, it } from 'vitest'
import { otherUserNames, userSessions, sessionUserMatches } from './c_pc_sessions'

// 直接取本机 agent /api/v1/session/state 的真实形态：
// Services 无用户 / Console 属于别人 / 目标用户处于 Disconnected / Listen 无用户
const snapshot = {
  has_interactive: true,
  sessions: [
    { id: 0, name: 'Services', user: '', state: 'Disconnected' },
    { id: 1, name: 'Console', user: 'otheruser', state: 'Active' },
    { id: 2, name: '', user: 'myuser', state: 'Disconnected' },
    { id: 65536, name: '31C5CE94259D4006A9E4', user: '', state: 'Listen' },
    { id: 65537, name: 'RDP-Tcp', user: '', state: 'Listen' },
  ],
}

describe('wol session matching', () => {
  it('finds the configured user even when another user owns the active session', () => {
    expect(userSessions(snapshot, 'myuser').map(s => s.id)).toEqual([2])
    expect(otherUserNames(snapshot, 'myuser')).toEqual(['otheruser'])
  })

  it('reports no session for a user that is not signed in', () => {
    expect(userSessions(snapshot, 'someoneelse')).toEqual([])
    expect(otherUserNames(snapshot, 'someoneelse')).toEqual(['otheruser', 'myuser'])
  })

  it('ignores sessions without a user and non-interactive states', () => {
    expect(userSessions(snapshot, '')).toEqual([])
    const idle = { sessions: [{ id: 1, user: 'ghost', state: 'Idle' }, { id: 2, user: '', state: 'Active' }] }
    expect(userSessions(idle, 'ghost')).toEqual([])
    expect(otherUserNames(idle, 'nobody')).toEqual([])
  })

  it('matches the user case-insensitively and tolerates a DOMAIN prefix', () => {
    expect(sessionUserMatches('MYUSER', 'myuser')).toBe(true)
    expect(sessionUserMatches('DESKTOP-EXAMPLE\\myuser', 'myuser')).toBe(true)
    expect(sessionUserMatches('myuser', 'myusery')).toBe(false)
    expect(sessionUserMatches(undefined, 'myuser')).toBe(false)
  })
})
