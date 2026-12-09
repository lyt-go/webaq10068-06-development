// 演示程序消息端口桥接：一个页面通过固定 SharedWorker 为每个演练 runId 维护独立的可移交 MessagePort。

type AnyMessage = {
  type: string
  [field: string]: unknown
}

type PendingCall = {
  resolve: (message: AnyMessage) => void
  reject: (error: Error) => void
  timer: ReturnType<typeof setTimeout>
}

type Listener = (message: AnyMessage) => void
type ReadyWaiter = {
  resolve: (port: MessagePort) => void
  reject: (error: Error) => void
  timer: ReturnType<typeof setTimeout>
}

type Session = {
  runId: string
  sessionId: string
  port: MessagePort
  connected: boolean
  seq: number
  pending: Map<number, PendingCall>
  listeners: Set<Listener>
}

const REQUEST_TIMEOUT_MS = 4000

class DemoBridge {
  private worker: SharedWorker | null = null
  private readyWaiters: ReadyWaiter[] = []
  private sessions = new Map<string, Session>()

  private ensureWorker(): SharedWorker {
    if (this.worker) return this.worker
    // 固定演示程序位于 public 目录，URL 带版本号避免缓存到旧脚本。
    const worker = new SharedWorker(`${import.meta.env.BASE_URL}drill-demo-worker.js?v=1`, 'drill-demo')
    worker.port.start()
    // 每次 connect 握手都会通过 transfer 带回一个会话 MessagePort。
    worker.port.onmessage = (event: MessageEvent<AnyMessage>) => {
      const message = event.data
      if (message.type !== 'ready') return
      const sessionPort = event.ports[0]
      const waiters = this.readyWaiters.splice(0)
      if (!sessionPort) {
        for (const waiter of waiters) {
          clearTimeout(waiter.timer)
          waiter.reject(new Error('演示程序未返回消息端口'))
        }
        return
      }
      for (const waiter of waiters) {
        clearTimeout(waiter.timer)
        waiter.resolve(sessionPort)
      }
    }
    worker.onerror = () => {
      const error = new Error('演示程序连接异常')
      for (const waiter of this.readyWaiters.splice(0)) {
        clearTimeout(waiter.timer)
        waiter.reject(error)
      }
      for (const session of this.sessions.values()) this.failSession(session, error)
    }
    this.worker = worker
    return worker
  }

  isOpen(runId: string): boolean {
    return this.sessions.get(runId)?.connected ?? false
  }

  onBroadcast(runId: string, listener: Listener): () => void {
    const session = this.sessions.get(runId)
    if (!session) return () => undefined
    session.listeners.add(listener)
    return () => session.listeners.delete(listener)
  }

  // role=owner 时尝试取得消息端口；observer 为只读收听。
  async connect(runId: string, sessionId: string, role: 'owner' | 'observer'): Promise<void> {
    const existing = this.sessions.get(runId)
    if (existing?.connected) return
    const worker = this.ensureWorker()
    const port = await this.handshake(worker, runId, sessionId, role)
    const session: Session = {
      runId,
      sessionId,
      port,
      connected: false,
      seq: 0,
      pending: new Map(),
      listeners: new Set(),
    }
    this.sessions.set(runId, session)
    port.onmessage = (event: MessageEvent<AnyMessage>) => this.handle(session, event.data)
    port.start()
    await this.waitForType(session, 'connected', REQUEST_TIMEOUT_MS)
    session.connected = true
  }

  private handshake(worker: SharedWorker, runId: string, sessionId: string, role: 'owner' | 'observer'): Promise<MessagePort> {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.readyWaiters = this.readyWaiters.filter((waiter) => waiter.timer !== timer)
        reject(new Error('演示程序握手超时'))
      }, REQUEST_TIMEOUT_MS)
      this.readyWaiters.push({ resolve, reject, timer })
      worker.port.postMessage({ type: 'connect', runId, sessionId, role })
    })
  }

  private waitForType(session: Session, type: string, timeoutMs: number): Promise<AnyMessage> {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error(`等待演示程序 ${type} 超时`)), timeoutMs)
      const off = this.onBroadcast(session.runId, (message) => {
        if (message.type === type) {
          clearTimeout(timer)
          off()
          resolve(message)
        }
      })
    })
  }

  private request(session: Session, payload: Record<string, unknown>): Promise<AnyMessage> {
    return new Promise((resolve, reject) => {
      const callSeq = ++session.seq
      const timer = setTimeout(() => {
        session.pending.delete(callSeq)
        reject(new Error('演示程序响应超时'))
      }, REQUEST_TIMEOUT_MS)
      session.pending.set(callSeq, { resolve, reject, timer })
      session.port.postMessage({ ...payload, seq: callSeq })
    })
  }

  private handle(session: Session, message: AnyMessage): void {
    const seq = Number(message.seq)
    const call = session.pending.get(seq)
    if (call) {
      clearTimeout(call.timer)
      session.pending.delete(seq)
      if (message.type === 'error' || message.type === 'echo-rejected') {
        call.reject(new Error(String(message.message ?? '演示程序拒绝了请求')))
      } else {
        call.resolve(message)
      }
      return
    }
    for (const listener of session.listeners) listener(message)
    if (message.type === 'terminated') {
      session.connected = false
    }
  }

  private failSession(session: Session, error: Error): void {
    for (const call of session.pending.values()) {
      clearTimeout(call.timer)
      call.reject(error)
    }
    session.pending.clear()
  }

  private require(runId: string): Session {
    const session = this.sessions.get(runId)
    if (!session || !session.connected) throw new Error('消息端口未连接')
    return session
  }

  async echo(runId: string, text: string): Promise<{ echo: string; echoSeq: number; at: string }> {
    const session = this.require(runId)
    const reply = (await this.request(session, { type: 'echo', text })) as unknown as {
      echo: string
      seq: number
      at: string
    }
    return { echo: reply.echo, echoSeq: reply.seq, at: reply.at }
  }

  // 接班人窗口（observer 连接）发起后，演示程序把 owner 转给当前请求会话。
  async transfer(runId: string): Promise<void> {
    const session = this.require(runId)
    await this.request(session, { type: 'transfer' })
  }

  async close(runId: string, by: string, basis: string): Promise<void> {
    const session = this.require(runId)
    await this.request(session, { type: 'close', by, basis })
    session.connected = false
  }

  dispose(): void {
    for (const session of this.sessions.values()) {
      this.failSession(session, new Error('控制台已关闭'))
      try {
        session.port.close()
      } catch {
        /* noop */
      }
    }
    this.sessions.clear()
    try {
      this.worker?.port.close()
    } catch {
      /* noop */
    }
    this.worker = null
    this.readyWaiters = []
  }
}

// 一个页面会话共用一条到演示程序的连接（内含多个 runId 的会话端口）。
let bridge: DemoBridge | null = null

export function demoBridge(): DemoBridge {
  if (!bridge) bridge = new DemoBridge()
  return bridge
}

export function resetDemoBridge(): void {
  bridge?.dispose()
  bridge = null
}
