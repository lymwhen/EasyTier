/**
 * 会话归属判定：Windows 一台机器可能同时存在多个会话（Services / Console / 其他用户），
 * 创建远程会话时必须按 rdp_user 精确匹配，不能只看“有没有交互会话”。
 */
export interface AgentSessionInfo {
  id?: number
  name?: string
  user?: string
  state?: string
}

export interface AgentSessionSnapshot {
  sessions?: AgentSessionInfo[]
  has_interactive?: boolean
}

/** 只有这些状态代表“确实有人登录着”；Idle / Listen / 无用户的 Services 等不算 */
export const WOL_LIVE_SESSION_STATES = new Set(['Active', 'Connected', 'Disconnected', 'ConnectQuery'])

export function sessionUserMatches(got: string | undefined, want: string): boolean {
  const a = (got || '').trim().toLowerCase()
  const b = want.trim().toLowerCase()
  if (!a || !b)
    return false
  // 兼容 agent 侧返回 DOMAIN\\user 的形式
  return a === b || a.endsWith(`\\${b}`)
}

export function liveSessions(snapshot?: AgentSessionSnapshot): AgentSessionInfo[] {
  return (snapshot?.sessions ?? []).filter(
    s => WOL_LIVE_SESSION_STATES.has(s.state || '') && !!(s.user || '').trim(),
  )
}

export function userSessions(snapshot: AgentSessionSnapshot | undefined, want: string): AgentSessionInfo[] {
  return liveSessions(snapshot).filter(s => sessionUserMatches(s.user, want))
}

export function otherUserNames(snapshot: AgentSessionSnapshot | undefined, want: string): string[] {
  return [...new Set(
    liveSessions(snapshot).filter(s => !sessionUserMatches(s.user, want)).map(s => (s.user || '').trim()),
  )]
}
