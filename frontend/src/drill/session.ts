// 页面会话标识：同一标签页刷新保持不变，另一窗口/新标签页必然不同。
// 存储访问全部容错：Chromium 在 about:blank 初始文档会拒绝 storage，抛错不能中断应用。
const SESSION_KEY = 'script-guard-desk:drill-session'
const OPERATOR_KEY = 'script-guard-desk:drill-operator'

function safeSessionStorage(): Storage | null {
  try {
    return typeof window === 'undefined' ? null : window.sessionStorage
  } catch {
    return null
  }
}

function safeLocalStorage(): Storage | null {
  try {
    return typeof window === 'undefined' ? null : window.localStorage
  } catch {
    return null
  }
}

export function currentSessionId(): string {
  const session = safeSessionStorage()
  if (!session) return `s-mem-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`
  const existing = session.getItem(SESSION_KEY)
  if (existing) return existing
  const created = `s-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`
  try {
    session.setItem(SESSION_KEY, created)
  } catch {
    /* 隐私模式或初始文档下退化为内存标识 */
  }
  return created
}

export function lastOperator(): string {
  return safeLocalStorage()?.getItem(OPERATOR_KEY) ?? ''
}

export function rememberOperator(name: string): void {
  try {
    safeLocalStorage()?.setItem(OPERATOR_KEY, name.trim())
  } catch {
    /* 忽略存储失败 */
  }
}
