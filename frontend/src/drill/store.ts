import type {
  AuditEvent,
  DrillMessage,
  DrillRun,
  EndRequest,
  HandoverRecord,
} from './types'

// 演练数据独立持久化，与审查登记的 localStorage 键分开。
const DRILL_KEY = 'script-guard-desk:drill-runs'

function nowText(): string {
  return new Date().toISOString()
}

function uid(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 8)
  return `${prefix}-${Date.now().toString(36)}-${rand}`
}

type Store = {
  // 一次登记的历次演练，最新的排在最后
  byEntry: Record<string, DrillRun[]>
}

type Envelope = {
  origin: string
  // 每个登记条目的单调版本号，跨窗口合并时只接受更新的版本
  versions: Record<string, number>
  store: Store
}

let memory: Store | null = null
let versions: Record<string, number> = {}
const listeners = new Set<() => void>()
const originId = `w-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`

function safeLocalStorage(): Storage | null {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return null
    return window.localStorage
  } catch {
    // about:blank 初始文档或隐私模式下访问 localStorage 会抛 SecurityError
    return null
  }
}

function emptyEnvelope(): Envelope {
  return { origin: originId, versions: {}, store: { byEntry: {} } }
}

function readEnvelope(): Envelope {
  const storage = safeLocalStorage()
  if (!storage) return emptyEnvelope()
  const raw = storage.getItem(DRILL_KEY)
  if (!raw) return emptyEnvelope()
  try {
    const parsed = JSON.parse(raw) as Envelope
    if (!parsed.store?.byEntry) return emptyEnvelope()
    return { origin: parsed.origin ?? 'unknown', versions: parsed.versions ?? {}, store: parsed.store }
  } catch {
    return emptyEnvelope()
  }
}

function readStore(): Store {
  if (memory !== null) return memory
  const envelope = readEnvelope()
  memory = envelope.store
  versions = envelope.versions
  return memory
}

// 控制台挂载时调用：把磁盘上其它窗口已落盘、本窗口内存尚不知道的数据合并进来。
export function refreshFromDisk(): void {
  mergeEnvelope(readEnvelope(), false)
}

// 合并外部窗口的状态：按登记条目逐键合并，本窗口没有的条目直接纳入，
// 已有的条目按版本号决定新旧（无版本号的旧数据按外部更新处理）。
function mergeEnvelope(incoming: Envelope, fromSelf: boolean): boolean {
  if (fromSelf) return false
  let changed = false
  const mergedStore: Store = { byEntry: { ...(memory?.byEntry ?? {}) } }
  const mergedVersions = { ...versions }
  for (const [key, incomingRows] of Object.entries(incoming.store.byEntry)) {
    const incomingVersion = incoming.versions[key] ?? 0
    const currentVersion = mergedVersions[key] ?? 0
    const knownKey = key in mergedVersions
    // 本窗口从未见过该条目（如另一窗口新建的演练），或外部版本更新时才采纳。
    if (!knownKey || incomingVersion >= currentVersion) {
      mergedStore.byEntry[key] = incomingRows
      mergedVersions[key] = incomingVersion
      changed = true
    }
  }
  if (changed) {
    memory = mergedStore
    versions = mergedVersions
  }
  return changed
}

function writeStore(store: Store): void {
  // localStorage 是跨窗口共享的事实来源：写入前先取磁盘上的最新全量，
  // 把本窗口未触碰的其它条目保留下来，避免整体覆盖冲掉并行窗口的数据。
  const onDisk = readEnvelope()
  const baseStore: Store = { byEntry: { ...onDisk.store.byEntry, ...store.byEntry } }
  const baseVersions = { ...onDisk.versions, ...versions }
  memory = baseStore
  versions = baseVersions
  const envelope: Envelope = { origin: originId, versions: baseVersions, store: baseStore }
  try {
    safeLocalStorage()?.setItem(DRILL_KEY, JSON.stringify(envelope))
  } catch {
    /* 存储不可用时仅保留内存态 */
  }
  // 跨窗口实时同步走 BroadcastChannel：只送达其它窗口，不会回声本窗口。
  try {
    channel?.postMessage(envelope)
  } catch {
    /* 通道不可用时退化为仅本地更新 */
  }
  for (const listener of listeners) listener()
}

let channel: BroadcastChannel | null = null
if (typeof window !== 'undefined' && typeof BroadcastChannel !== 'undefined') {
  channel = new BroadcastChannel('script-guard-desk:drill-sync')
  channel.onmessage = (event: MessageEvent<Envelope>) => {
    const incoming = event.data
    if (!incoming?.store?.byEntry || incoming.origin === originId) return
    if (mergeEnvelope(incoming, false)) {
      for (const listener of listeners) listener()
    }
  }
}

if (typeof window !== 'undefined') {
  // 兜底同步通道。headless Chromium 的 storage 事件会跨同上下文页面触发，
  // 因此必须按 origin 过滤本窗口回声，并按版本号合并而不是整体替换。
  window.addEventListener('storage', (event) => {
    if (event.key !== DRILL_KEY || event.newValue === null) return
    try {
      const incoming = JSON.parse(event.newValue) as Envelope
      if (!incoming?.store?.byEntry) return
      if (mergeEnvelope(incoming, incoming.origin === originId)) {
        for (const listener of listeners) listener()
      }
    } catch {
      /* 忽略损坏数据 */
    }
  })
}

export function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

function entryKey(moduleKey: string, entryId: number): string {
  return `${moduleKey}:${entryId}`
}

export function runsFor(moduleKey: string, entryId: number): DrillRun[] {
  const store = readStore()
  return store.byEntry[entryKey(moduleKey, entryId)] ?? []
}

export function latestRun(moduleKey: string, entryId: number): DrillRun | undefined {
  const runs = runsFor(moduleKey, entryId)
  return runs[runs.length - 1]
}

function activeRun(moduleKey: string, entryId: number): DrillRun | undefined {
  return runsFor(moduleKey, entryId).find((run) => run.status === '运行中')
}

function replaceRun(run: DrillRun): void {
  const store = readStore()
  const key = entryKey(run.moduleKey, run.entryId)
  const list = [...(store.byEntry[key] ?? [])]
  const index = list.findIndex((item) => item.id === run.id)
  if (index >= 0) list[index] = run
  else list.push(run)
  // 每次落盘递增该登记的版本号，供其它窗口判断新旧、避免回声覆盖。
  versions = { ...versions, [key]: (versions[key] ?? 0) + 1 }
  writeStore({ ...store, byEntry: { ...store.byEntry, [key]: list } })
}

function audit(run: DrillRun, type: string, detail: string, operator: string, sessionId: string): AuditEvent {
  return { id: uid('evt'), at: nowText(), operator, sessionId, type, detail }
}

export type ActionOutcome = { ok: boolean; message: string; run?: DrillRun }

export type StartInput = {
  moduleKey: string
  entryId: number
  operator: string
  sessionId: string
  scriptName: string
  portLabel: string
  terminateCondition: string
  remark: string
}

export function startDrill(input: StartInput): ActionOutcome {
  const operator = input.operator.trim()
  if (!operator) return { ok: false, message: '请先填写本次演练的经手人姓名' }
  const existing = activeRun(input.moduleKey, input.entryId)
  if (existing) {
    return { ok: false, message: `该登记已有运行中的演练（${existing.id}），不能重复启动` }
  }
  const run: DrillRun = {
    id: uid('run'),
    moduleKey: input.moduleKey,
    entryId: input.entryId,
    status: '运行中',
    scriptName: input.scriptName,
    portLabel: input.portLabel,
    terminateCondition: input.terminateCondition,
    remark: input.remark,
    startedBy: operator,
    ownerSession: input.sessionId,
    currentOperator: operator,
    controlEpoch: 1,
    startedAt: nowText(),
    handovers: [],
    endRequests: [],
    messages: [],
    history: [],
  }
  run.history.push(audit(run, '启动', `由 ${operator} 从登记 ${input.entryId} 启动固定演示程序，脚本「${input.scriptName}」`, operator, input.sessionId))
  replaceRun(run)
  return { ok: true, message: '本机演练已启动，演示程序消息端口可用', run }
}

export type SendInput = {
  moduleKey: string
  entryId: number
  runId: string
  operator: string
  sessionId: string
  text: string
}

// 本机短文本回显：先落「发出」，演示程序真实返回后再落「回显」。
export function recordEcho(
  input: SendInput,
  reply: { ok: boolean; text: string; echoSeq?: number; note?: string },
): ActionOutcome {
  const run = runsFor(input.moduleKey, input.entryId).find((item) => item.id === input.runId)
  if (!run) return { ok: false, message: '演练记录不存在' }
  const text = input.text.trim()
  const outgoing: DrillMessage = {
    id: uid('msg'),
    direction: '发出',
    text,
    operator: input.operator,
    sessionId: input.sessionId,
    at: nowText(),
    ok: true,
  }
  const incoming: DrillMessage = {
    id: uid('msg'),
    direction: reply.ok ? '回显' : '系统',
    text: reply.text,
    operator: '演示程序',
    sessionId: run.id,
    at: nowText(),
    ok: reply.ok,
    echoSeq: reply.echoSeq,
    note: reply.note,
  }
  run.messages.push(outgoing, incoming)
  run.history.push(
    audit(
      run,
      reply.ok ? '消息' : '消息被拒',
      reply.ok ? `${input.operator} 提交短文本「${text}」，收到真实回显「${reply.text}」` : `短文本「${text}」未取得成功回显：${reply.note ?? '运行已终止'}`,
      input.operator,
      input.sessionId,
    ),
  )
  replaceRun(run)
  return reply.ok
    ? { ok: true, message: `演示程序实际回显：${reply.text}`, run }
    : { ok: false, message: reply.text, run }
}

export type HandoverInput = {
  moduleKey: string
  entryId: number
  runId: string
  fromOperator: string
  fromSession: string
  toOperator: string
  toSession: string
}

// 交班：接班人窗口凭原登记接受交班，消息端口操作权限整体转移，原窗口变只读。
export function acceptHandover(input: HandoverInput): ActionOutcome {
  const run = runsFor(input.moduleKey, input.entryId).find((item) => item.id === input.runId)
  if (!run) return { ok: false, message: '演练记录不存在' }
  if (run.status !== '运行中') return { ok: false, message: '演练已结束，不能再交班' }
  const toOperator = input.toOperator.trim()
  if (!toOperator) return { ok: false, message: '请填写接班人姓名' }
  if (run.ownerSession !== input.fromSession) {
    return { ok: false, message: '只有当前持有操作权限的窗口可以交出本次演练' }
  }
  if (input.toSession === input.fromSession) {
    return { ok: false, message: '接班人必须在另一个窗口接受交班' }
  }
  const before = run.controlEpoch
  const record: HandoverRecord = {
    id: uid('handover'),
    fromOperator: run.currentOperator,
    fromSession: input.fromSession,
    toOperator,
    toSession: input.toSession,
    at: nowText(),
    controlEpochBefore: before,
  }
  run.handovers.push(record)
  run.currentOperator = toOperator
  run.ownerSession = input.toSession
  run.controlEpoch = before + 1
  run.history.push(
    audit(
      run,
      '交班',
      `${run.handovers[run.handovers.length - 1].fromOperator} 交班给 ${toOperator}，控制权世代 ${before} → ${run.controlEpoch}`,
      toOperator,
      input.toSession,
    ),
  )
  replaceRun(run)
  return { ok: true, message: `交班完成，${toOperator} 取得本次演练操作权限`, run }
}

export type EndRequestInput = {
  moduleKey: string
  entryId: number
  runId: string
  operator: string
  sessionId: string
  controlEpoch: number
}

// 旧窗口的迟到结束：控制权世代落后即判定为旧窗操作，不能直接停止运行。
export function submitEndRequest(input: EndRequestInput): ActionOutcome {
  const run = runsFor(input.moduleKey, input.entryId).find((item) => item.id === input.runId)
  if (!run) return { ok: false, message: '演练记录不存在' }
  if (run.status !== '运行中') {
    return { ok: false, message: '演练已经结束，迟到的结束请求不再形成办理记录' }
  }
  if (run.ownerSession === input.sessionId) {
    return { ok: false, message: '当前持有操作权限的窗口请直接使用结束办理入口，不走迟到请求' }
  }
  if (input.controlEpoch >= run.controlEpoch) {
    return { ok: false, message: '该窗口掌握当前控制权，不属于旧窗口迟到请求' }
  }
  // 同一旧窗口重复提交：既有待处理请求则幂等返回，绝不产生第二份待办。
  const pendingSame = run.endRequests.find(
    (request) => request.status === '待处理' && request.requesterSession === input.sessionId,
  )
  if (pendingSame) {
    return { ok: false, message: `该旧窗口的结束请求已在待处理队列（${pendingSame.id}），重复提交未新增记录` }
  }
  const pendingAny = run.endRequests.find((request) => request.status === '待处理')
  if (pendingAny) {
    return { ok: false, message: `已有待处理的结束请求（${pendingAny.id}），当前只保留一份待办` }
  }
  const request: EndRequest = {
    id: uid('endreq'),
    requester: input.operator,
    requesterSession: input.sessionId,
    controlEpoch: input.controlEpoch,
    at: nowText(),
    status: '待处理',
  }
  run.endRequests.push(request)
  run.history.push(
    audit(
      run,
      '迟到结束请求',
      `${input.operator} 的旧窗口（控制权世代 ${input.controlEpoch}，当前世代 ${run.controlEpoch}）提交结束，列为待处理，未停止运行`,
      input.operator,
      input.sessionId,
    ),
  )
  replaceRun(run)
  return { ok: true, message: `旧窗口结束请求 ${request.id} 已登记为待处理，运行未停止`, run }
}

export type DecisionInput = {
  moduleKey: string
  entryId: number
  runId: string
  requestId: string
  operator: string
  sessionId: string
  approve: boolean
  note?: string
}

// 接班人在结束办理入口对迟到请求作实际办理：同意才真正停止；退回则请求关闭、运行继续。
export function decideEndRequest(input: DecisionInput): ActionOutcome {
  const run = runsFor(input.moduleKey, input.entryId).find((item) => item.id === input.runId)
  if (!run) return { ok: false, message: '演练记录不存在' }
  if (run.status !== '运行中') return { ok: false, message: '演练已结束，不能再办理结束请求' }
  if (run.ownerSession !== input.sessionId) {
    return { ok: false, message: '只有当前接手人可以办理结束请求' }
  }
  const request = run.endRequests.find((item) => item.id === input.requestId)
  if (!request) return { ok: false, message: '结束请求不存在' }
  if (request.status !== '待处理') {
    return { ok: false, message: `该请求已是「${request.status}」终态，不能重复办理` }
  }
  request.decidedBy = input.operator
  request.decidedAt = nowText()
  request.decisionNote = input.note?.trim() || (input.approve ? '同意旧窗口的结束请求' : '退回旧窗口的结束请求')
  if (input.approve) {
    request.status = '已同意'
    run.status = '已结束'
    run.endedAt = nowText()
    run.endedBy = input.operator
    run.endBasis = `当前接手人 ${input.operator} 同意旧窗口（${request.requester}，请求 ${request.id}）的结束请求，凭同意办理实际停止`
    run.history.push(audit(run, '结束', run.endBasis, input.operator, input.sessionId))
  } else {
    request.status = '已退回'
    run.history.push(
      audit(
        run,
        '退回结束请求',
        `当前接手人 ${input.operator} 退回旧窗口（${request.requester}，请求 ${request.id}）的结束请求，运行继续`,
        input.operator,
        input.sessionId,
      ),
    )
  }
  replaceRun(run)
  return input.approve
    ? { ok: true, message: '已同意迟到请求，演示程序实际停止', run }
    : { ok: true, message: '迟到请求已退回，演练继续运行', run }
}

export type DirectEndInput = {
  moduleKey: string
  entryId: number
  runId: string
  operator: string
  sessionId: string
  reason: string
}

// 当前接手人直接发起结束（无待办，或迟到请求已退回之后）。
export function endDirectly(input: DirectEndInput): ActionOutcome {
  const run = runsFor(input.moduleKey, input.entryId).find((item) => item.id === input.runId)
  if (!run) return { ok: false, message: '演练记录不存在' }
  if (run.status !== '运行中') return { ok: false, message: '演练已结束，重复结束不产生第二次有效终止' }
  if (run.ownerSession !== input.sessionId) {
    return { ok: false, message: '只有当前持有操作权限的接手人可以直接结束' }
  }
  const pending = run.endRequests.find((request) => request.status === '待处理')
  if (pending) {
    return { ok: false, message: `存在待处理结束请求（${pending.id}），请先在结束办理入口同意或退回` }
  }
  const reason = input.reason.trim() || '当前接手人发起结束'
  run.status = '已结束'
  run.endedAt = nowText()
  run.endedBy = input.operator
  run.endBasis = `当前接手人 ${input.operator} 直接发起结束（${reason}），凭结束办理实际停止`
  run.history.push(audit(run, '结束', run.endBasis, input.operator, input.sessionId))
  replaceRun(run)
  return { ok: true, message: '演示程序已实际停止', run }
}

export function drillStorageKey(): string {
  return DRILL_KEY
}
