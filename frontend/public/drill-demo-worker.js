// 固定演示程序（本机演练专用，不随首屏加载）。
// 一个 SharedWorker 实例按 runId 维护多路消息端口：
//  - owner 端口可提交短文本并取得真实回显、可移交端口、可按终止条件关闭；
//  - observer 端口只读收听状态广播，任何写入都会被拒绝；
//  - 交班通过 transfer 在同一实例内转移 owner，旧端口立刻失去写入能力；
//  - close 后会话销毁，后续请求一律 error，不再产生成功回显。
'use strict'

const sessions = new Map()

function ensureSession(runId) {
  let session = sessions.get(runId)
  if (!session) {
    session = { ownerSession: null, ports: new Map() }
    sessions.set(runId, session)
  }
  return session
}

function send(port, payload) {
  try {
    port.postMessage(payload)
  } catch (_err) {
    // 端口已关闭时忽略
  }
}

function broadcast(session, payload) {
  for (const port of session.ports.values()) send(port, payload)
}

function wirePort(session, runId, sessionId, role, port) {
  session.ports.set(sessionId, port)
  if (role === 'owner') {
    if (!session.ownerSession) session.ownerSession = sessionId
  }
  send(port, {
    type: 'connected',
    runId,
    sessionId,
    ownerSession: session.ownerSession,
    isOwner: session.ownerSession === sessionId,
  })

  port.onmessage = (event) => {
    const msg = event.data || {}
    const current = sessions.get(runId)
    if (!current) {
      send(port, { type: 'error', reason: 'closed', message: '演示程序已终止，消息端口关闭' })
      return
    }
    if (msg.type === 'echo') {
      if (current.ownerSession !== sessionId) {
        send(port, {
          type: 'echo-rejected',
          seq: msg.seq,
          reason: 'not-owner',
          message: '该窗口已不持有消息端口操作权限，回显被拒绝',
          at: new Date().toISOString(),
        })
        return
      }
      const text = String(msg.text ?? '')
      send(port, {
        type: 'echo',
        seq: msg.seq,
        text,
        echo: `回显：${text}`,
        at: new Date().toISOString(),
      })
      return
    }
    if (msg.type === 'transfer') {
      if (current.ownerSession === sessionId) {
        send(port, { type: 'error', reason: 'already-owner', message: '本窗口已持有消息端口，无需交班' })
        return
      }
      if (!current.ports.has(sessionId)) {
        send(port, { type: 'error', reason: 'no-successor', message: '接班人窗口尚未连上消息端口' })
        return
      }
      const fromSession = current.ownerSession
      current.ownerSession = sessionId
      const payload = {
        type: 'ownership-changed',
        runId,
        fromSession,
        toSession: sessionId,
        seq: msg.seq,
        at: new Date().toISOString(),
      }
      // 广播给其它端口（旧 owner 转为只读），并显式应答发起交班的端口。
      for (const [id, p] of current.ports) {
        if (id !== sessionId) send(p, payload)
      }
      send(port, payload)
      return
    }
    if (msg.type === 'close') {
      if (current.ownerSession !== sessionId) {
        send(port, { type: 'error', reason: 'not-owner', seq: msg.seq, message: '旧窗口不能直接终止演示程序' })
        return
      }
      const by = msg.by || current.ownerSession
      const basis = msg.basis || '满足登记的终止条件'
      // 先显式应答发起结束的端口，再广播并关闭全部端口。
      send(port, { type: 'closed', runId, by, basis, seq: msg.seq, at: new Date().toISOString() })
      for (const p of current.ports.values()) {
        if (p !== port) {
          send(p, { type: 'terminated', runId, by, basis, at: new Date().toISOString() })
        }
        try {
          p.close()
        } catch (_err) {
          /* noop */
        }
      }
      sessions.delete(runId)
      return
    }
    send(port, { type: 'error', reason: 'unknown-message', message: `未知指令 ${msg.type}` })
  }
}

self.onconnect = (event) => {
  const sharedPort = event.ports[0]
  sharedPort.onmessage = (e) => {
    const msg = e.data || {}
    if (msg.type !== 'connect') {
      send(sharedPort, { type: 'error', reason: 'not-connected', message: '请先建立消息端口连接' })
      return
    }
    const channel = new MessageChannel()
    const session = ensureSession(msg.runId)
    wirePort(session, msg.runId, msg.sessionId, msg.role || 'observer', channel.port1)
    sharedPort.postMessage({ type: 'ready', runId: msg.runId, sessionId: msg.sessionId }, [channel.port2])
  }
}
