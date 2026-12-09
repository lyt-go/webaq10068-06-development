import { demoBridge, resetDemoBridge } from './bridge'
import { currentSessionId, lastOperator, rememberOperator } from './session'
import {
  acceptHandover,
  decideEndRequest,
  endDirectly,
  recordEcho,
  refreshFromDisk,
  runsFor,
  startDrill,
  submitEndRequest,
  subscribe,
} from './store'
import type { DrillMountOptions, DrillRun, EndRequest } from './types'
import './console.css'

// 控制台用原生 DOM 渲染，避免把框架代码计入演练块体积。
export function createConsole(host: HTMLElement, options: DrillMountOptions): { unmount: () => void } {
  const sessionId = currentSessionId()
  const root = document.createElement('section')
  root.className = 'drill-console'
  root.dataset.testid = 'drill-console'
  host.replaceChildren(root)

  let entry: Record<string, string> | null = null
  let statusLine = ''
  let busy = false

  async function loadEntry(): Promise<Record<string, string> | null> {
    const { listEntries } = await import('@/api/local-service')
    const page = await listEntries(options.moduleKey)
    const found = page.items.find((row) => Number(row.id) === options.entryId)
    return found ? (found as unknown as Record<string, string>) : null
  }

  function active(): DrillRun | undefined {
    return runsFor(options.moduleKey, options.entryId).find((run) => run.status === '运行中')
  }

  function isOwner(run: DrillRun): boolean {
    return run.ownerSession === sessionId
  }

  // 交班后留在旧窗口里的控制权世代，提交迟到结束请求时使用，刷新后仍可从记录推算。
  function staleEpoch(run: DrillRun): number {
    const handover = [...run.handovers].reverse().find((item) => item.toSession !== sessionId)
    if (handover) return handover.controlEpochBefore
    return run.controlEpoch - 1
  }

  function setBusy(value: boolean, message = ''): void {
    busy = value
    statusLine = message
    render()
  }

  function esc(text: unknown): string {
    return String(text ?? '').replace(/[&<>"']/g, (ch) =>
      ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch] as string,
    )
  }

  function field(name: string): string {
    return entry?.[name] ?? ''
  }

  async function ensureWorker(run: DrillRun, role: 'owner' | 'observer'): Promise<void> {
    const bridge = demoBridge()
    if (!bridge.isOpen(run.id)) {
      await bridge.connect(run.id, sessionId, role)
    }
  }

  async function handleStart(operator: string): Promise<void> {
    if (!entry) return
    setBusy(true, '正在启动固定演示程序…')
    try {
      const result = startDrill({
        moduleKey: options.moduleKey,
        entryId: options.entryId,
        operator,
        sessionId,
        scriptName: field('Worker脚本'),
        portLabel: field('消息端口'),
        terminateCondition: field('终止条件'),
        remark: field('备注'),
      })
      if (!result.ok || !result.run) throw new Error(result.message)
      rememberOperator(operator)
      // 运行状态先落盘并渲染控制面；消息端口连接在后台进行，失败只提示不阻断办理。
      busy = false
      statusLine = '演练已登记，正在接通演示程序消息端口…'
      render()
      try {
        await ensureWorker(result.run, 'owner')
        statusLine = '演示程序已启动：消息端口可用，可提交短文本核对回显'
      } catch (error) {
        statusLine = `演练已启动，但消息端口连接异常：${error instanceof Error ? error.message : '未知错误'}`
      }
    } catch (error) {
      statusLine = error instanceof Error ? error.message : '启动失败'
    } finally {
      busy = false
      render()
    }
  }

  async function handleSend(run: DrillRun, text: string, operator: string): Promise<void> {
    if (!text.trim()) {
      statusLine = '请输入要发送的短文本'
      render()
      return
    }
    setBusy(true, '正在通过消息端口提交短文本…')
    try {
      await ensureWorker(run, 'owner')
      const reply = await demoBridge().echo(run.id, text.trim())
      const outcome = recordEcho(
        { moduleKey: options.moduleKey, entryId: options.entryId, runId: run.id, operator, sessionId, text },
        { ok: true, text: reply.echo, echoSeq: reply.echoSeq, note: `消息端口 ${run.portLabel} 真实往返` },
      )
      statusLine = outcome.message
    } catch (error) {
      recordEcho(
        { moduleKey: options.moduleKey, entryId: options.entryId, runId: run.id, operator, sessionId, text },
        { ok: false, text: `未取得成功回显：${error instanceof Error ? error.message : '端口错误'}`, note: '消息端口拒绝' },
      )
      statusLine = error instanceof Error ? error.message : '回显失败'
    } finally {
      busy = false
      render()
    }
  }

  async function handleAccept(run: DrillRun, operator: string): Promise<void> {
    setBusy(true, '正在接受交班…')
    try {
      // 接班人先以只读 observer 连上同一演示程序，再由演示程序把消息端口 owner 转过来。
      await ensureWorker(run, 'observer')
      const ownerSession = run.ownerSession
      const result = acceptHandover({
        moduleKey: options.moduleKey,
        entryId: options.entryId,
        runId: run.id,
        fromOperator: run.currentOperator,
        fromSession: ownerSession,
        toOperator: operator,
        toSession: sessionId,
      })
      if (!result.ok || !result.run) throw new Error(result.message)
      rememberOperator(operator)
      await demoBridge().transfer(run.id)
      statusLine = `已接班：消息端口操作权限转移到本窗口（${operator}）`
    } catch (error) {
      statusLine = error instanceof Error ? error.message : '接受交班失败'
    } finally {
      busy = false
      render()
    }
  }

  async function handleStaleEnd(run: DrillRun, operator: string): Promise<void> {
    setBusy(true, '旧窗口正在提交结束请求…')
    try {
      const result = submitEndRequest({
        moduleKey: options.moduleKey,
        entryId: options.entryId,
        runId: run.id,
        operator,
        sessionId,
        controlEpoch: staleEpoch(run),
      })
      statusLine = result.message
    } catch (error) {
      statusLine = error instanceof Error ? error.message : '请求失败'
    } finally {
      busy = false
      render()
    }
  }

  async function handleDecision(run: DrillRun, request: EndRequest, approve: boolean, operator: string): Promise<void> {
    setBusy(true, approve ? '正在同意结束请求并停止演示程序…' : '正在退回结束请求…')
    try {
      await ensureWorker(run, 'owner')
      const result = decideEndRequest({
        moduleKey: options.moduleKey,
        entryId: options.entryId,
        runId: run.id,
        requestId: request.id,
        operator,
        sessionId,
        approve,
      })
      if (!result.ok) throw new Error(result.message)
      if (approve) {
        await demoBridge().close(run.id, operator, result.run?.endBasis ?? '满足登记的终止条件')
      }
      statusLine = result.message
      options.onMutated?.()
    } catch (error) {
      statusLine = error instanceof Error ? error.message : '办理失败'
    } finally {
      busy = false
      render()
    }
  }

  async function handleDirectEnd(run: DrillRun, operator: string, reason: string): Promise<void> {
    setBusy(true, '正在结束演练并关闭消息端口…')
    try {
      await ensureWorker(run, 'owner')
      const result = endDirectly({
        moduleKey: options.moduleKey,
        entryId: options.entryId,
        runId: run.id,
        operator,
        sessionId,
        reason,
      })
      if (!result.ok) throw new Error(result.message)
      await demoBridge().close(run.id, operator, result.run?.endBasis ?? reason)
      statusLine = result.message
      options.onMutated?.()
    } catch (error) {
      statusLine = error instanceof Error ? error.message : '结束失败'
    } finally {
      busy = false
      render()
    }
  }

  function render(): void {
    if (!entry) {
      root.innerHTML = '<p class="drill-loading">正在读取审查登记…</p>'
      return
    }
    const run = active()
    const history = runsFor(options.moduleKey, options.entryId)
    const operatorDefault = lastOperator()
    root.innerHTML = `
      <div class="drill-head">
        <div>
          <h3>本机演练控制台 · 登记 #${options.entryId}</h3>
          <p class="drill-sub">会话 ${esc(sessionId)} · 启动、交班与结束均回写到原登记可查的演练记录</p>
        </div>
        <button class="btn drill-close" data-testid="drill-close" type="button">收起控制台</button>
      </div>
      <dl class="drill-meta">
        <dt>Worker脚本（只读）</dt><dd>${esc(field('Worker脚本'))}</dd>
        <dt>消息端口</dt><dd>${esc(field('消息端口'))}</dd>
        <dt>终止条件（只读）</dt><dd>${esc(field('终止条件'))}</dd>
        <dt>稿件标识</dt><dd>${esc(field('稿件标识'))}</dd>
        <dt>备注（只读）</dt><dd>${esc(field('备注')) || '—'}</dd>
      </dl>
      ${statusLine ? `<p class="drill-status" data-testid="drill-status">${esc(statusLine)}</p>` : ''}
      ${run ? renderRunning(run, operatorDefault) : renderIdle(operatorDefault)}
      ${renderHistory(history)}
    `
    bindEvents(run, operatorDefault)
  }

  function renderIdle(operatorDefault: string): string {
    return `
      <div class="drill-panel" data-testid="drill-idle">
        <p>当前没有运行中的演练。固定演示程序提供短文本回显，用于核对消息端口与终止条件。</p>
        <label class="drill-field"><span>本次经手人</span>
          <input data-testid="drill-operator" value="${esc(operatorDefault)}" placeholder="填写姓名后启动" />
        </label>
        <button class="btn primary" data-testid="drill-start" type="button" ${busy ? 'disabled' : ''}>启动本机演练</button>
      </div>`
  }

  function renderRunning(run: DrillRun, operatorDefault: string): string {
    const owner = isOwner(run)
    const pending = run.endRequests.find((request) => request.status === '待处理')
    const operator = owner ? run.currentOperator : operatorDefault
    return `
      <div class="drill-panel ${owner ? '' : 'drill-readonly'}" data-testid="drill-running" data-owner="${owner ? 'yes' : 'no'}">
        <div class="drill-badges">
          <span class="badge">运行中</span>
          <span class="badge">控制权世代 ${run.controlEpoch}</span>
          <span class="badge">${owner ? '本窗口持有操作权限' : '本窗口只读（旧办理回执）'}</span>
          <span class="badge">当前经手人：${esc(run.currentOperator)}</span>
        </div>
        ${
          owner
            ? `
        <div class="drill-box" data-testid="drill-send-box">
          <h4>短文本回显核对</h4>
          <input data-testid="drill-text" placeholder="输入一条短文本" />
          <button class="btn primary" data-testid="drill-send" type="button" ${busy ? 'disabled' : ''}>提交并核对回显</button>
        </div>
        <div class="drill-box" data-testid="drill-end-box">
          <h4>结束办理入口</h4>
          ${
            pending
              ? `<p class="drill-pending" data-testid="drill-pending">
                   旧窗口 <strong>${esc(pending.requester)}</strong> 的结束请求（${esc(pending.id)}，提交时世代 ${pending.controlEpoch}）待处理。
                 </p>
                 <button class="btn primary" data-testid="drill-approve" data-request="${esc(pending.id)}" type="button" ${busy ? 'disabled' : ''}>同意并实际停止</button>
                 <button class="btn" data-testid="drill-reject" data-request="${esc(pending.id)}" type="button" ${busy ? 'disabled' : ''}>退回请求</button>`
              : `<p>没有待处理的迟到请求，可由当前接手人直接发起结束（终止条件：${esc(run.terminateCondition)}）。</p>
                 <input data-testid="drill-end-reason" placeholder="结束说明（可选）" />
                 <button class="btn primary" data-testid="drill-end-direct" type="button" ${busy ? 'disabled' : ''}>发起结束</button>`
          }
        </div>`
            : `
        <div class="drill-box" data-testid="drill-observer-box">
          <h4>旧窗口（只读）</h4>
          <p>交班已完成，本窗口不再持有消息端口。可提交一次迟到的结束请求，由当前接班人办理；该操作不会直接停止运行。</p>
          <input data-testid="drill-stale-operator" value="${esc(operatorDefault || run.startedBy)}" placeholder="原经手人姓名" />
          <button class="btn" data-testid="drill-stale-end" type="button" ${busy ? 'disabled' : ''}>提交迟到结束</button>
          ${pending ? `<p class="drill-pending">请求 ${esc(pending.id)} 正在等待接班人处理，重复提交不会新增待办。</p>` : ''}
        </div>`
        }
        ${
          !owner
            ? `
        <div class="drill-box" data-testid="drill-accept-box">
          <h4>接班人接受交班</h4>
          <p>从原登记接受交班后，本窗口取得消息端口操作权限，原窗口转为只读。</p>
          <input data-testid="drill-accept-operator" value="${esc(operatorDefault)}" placeholder="接班人姓名" />
          <button class="btn primary" data-testid="drill-accept" type="button" ${busy ? 'disabled' : ''}>接受交班并取得操作权限</button>
        </div>`
            : ''
        }
        ${renderMessages(run)}
      </div>`
  }

  function renderMessages(run: DrillRun): string {
    return `
      <div class="drill-box" data-testid="drill-messages">
        <h4>消息端口往来（真实回显）</h4>
        <ol class="drill-msg-list">
          ${
            run.messages.length
              ? run.messages
                  .map(
                    (message) => `<li class="drill-msg ${message.ok ? '' : 'drill-msg-bad'}" data-testid="drill-msg">
                      <span class="drill-msg-dir">${esc(message.direction)}</span>
                      <span class="drill-msg-text">${esc(message.text)}</span>
                      <span class="drill-msg-meta">${esc(message.operator)} · ${esc(message.at)}</span>
                    </li>`,
                  )
                  .join('')
              : '<li class="drill-empty">暂无消息</li>'
          }
        </ol>
      </div>`
  }

  function renderHistory(historyRuns: DrillRun[]): string {
    if (!historyRuns.length) return ''
    return `
      <div class="drill-box" data-testid="drill-history">
        <h4>本登记历次演练结果与经手人</h4>
        <ol class="drill-run-list">
          ${historyRuns
            .map(
              (run) => `<li class="drill-run" data-testid="drill-run-record" data-run-id="${esc(run.id)}">
              <div><strong>${esc(run.id)}</strong> · ${esc(run.status)} · 启动人 ${esc(run.startedBy)} · 当前经手人 ${esc(run.currentOperator)}</div>
              <div>启动 ${esc(run.startedAt)}${run.endedAt ? ` · 结束 ${esc(run.endedAt)} · 结束经手人 ${esc(run.endedBy ?? '—')}` : ''}</div>
              ${run.endBasis ? `<div class="drill-basis" data-testid="drill-end-basis">终止依据：${esc(run.endBasis)}</div>` : ''}
              <ul class="drill-sub-list">
                ${run.handovers
                  .map((item) => `<li>交班：${esc(item.fromOperator)} → ${esc(item.toOperator)} @ ${esc(item.at)}</li>`)
                  .join('')}
                ${run.endRequests
                  .map(
                    (request) =>
                      `<li data-testid="drill-request-record">迟到请求 ${esc(request.id)}：${esc(request.status)}（${esc(request.requester)} 世代 ${request.controlEpoch}）${
                        request.decidedBy ? ` · 办理人 ${esc(request.decidedBy)} @ ${esc(request.decidedAt)} · ${esc(request.decisionNote)}` : ''
                      }</li>`,
                  )
                  .join('')}
              </ul>
            </li>`,
            )
            .join('')}
        </ol>
      </div>`
  }

  function valueOf(testid: string): string {
    const input = root.querySelector<HTMLInputElement>(`[data-testid="${testid}"]`)
    return input?.value.trim() ?? ''
  }

  function bindEvents(run: DrillRun | undefined, _operatorDefault: string): void {
    root.querySelector('[data-testid="drill-close"]')?.addEventListener('click', () => {
      options.onClose?.()
      unmount()
    })
    root.querySelector('[data-testid="drill-start"]')?.addEventListener('click', () => {
      void handleStart(valueOf('drill-operator'))
    })
    if (!run) return
    root.querySelector('[data-testid="drill-send"]')?.addEventListener('click', () => {
      void handleSend(run, valueOf('drill-text'), run.currentOperator)
    })
    root.querySelector('[data-testid="drill-accept"]')?.addEventListener('click', () => {
      void handleAccept(run, valueOf('drill-accept-operator'))
    })
    root.querySelector('[data-testid="drill-stale-end"]')?.addEventListener('click', () => {
      void handleStaleEnd(run, valueOf('drill-stale-operator'))
    })
    root.querySelector('[data-testid="drill-end-direct"]')?.addEventListener('click', () => {
      void handleDirectEnd(run, run.currentOperator, valueOf('drill-end-reason'))
    })
    root.querySelectorAll<HTMLButtonElement>('[data-testid="drill-approve"], [data-testid="drill-reject"]').forEach((button) => {
      button.addEventListener('click', () => {
        const requestId = button.dataset.request ?? ''
        const request = run.endRequests.find((item) => item.id === requestId)
        if (request) void handleDecision(run, request, button.dataset.testid === 'drill-approve', run.currentOperator)
      })
    })
  }

  const unsubscribe = subscribe(() => {
    render()
  })

  function unmount(): void {
    unsubscribe()
    resetDemoBridge()
    host.replaceChildren()
  }

  void (async () => {
    // 先合并磁盘上其它窗口已落盘的数据，避免晚打开的窗口只看到自己的空内存缓存。
    refreshFromDisk()
    entry = await loadEntry()
    const run = active()
    if (run) {
      // 重开控制台时按当前归属决定连接角色；已结束的运行不再连端口。
      ensureWorker(run, isOwner(run) ? 'owner' : 'observer').catch(() => undefined)
    }
    render()
  })()

  return { unmount }
}
