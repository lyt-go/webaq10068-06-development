// 本机演练领域模型：一次登记可对应多次演练，运行、交班、结束办理全程留痕。

export type DrillStatus = '运行中' | '已结束'

export type EndRequestStatus = '待处理' | '已同意' | '已退回'

export interface DrillMessage {
  id: string
  /** 发出 = 本机发往演示程序；回显 = 演示程序实际返回 */
  direction: '发出' | '回显' | '系统'
  text: string
  operator: string
  sessionId: string
  at: string
  ok: boolean
  echoSeq?: number
  note?: string
}

export interface EndRequest {
  id: string
  requester: string
  requesterSession: string
  /** 提交时该窗口掌握的控制权世代，用来证明这是一笔旧窗口的迟到请求 */
  controlEpoch: number
  at: string
  status: EndRequestStatus
  decidedBy?: string
  decidedAt?: string
  decisionNote?: string
}

export interface HandoverRecord {
  id: string
  fromOperator: string
  fromSession: string
  toOperator: string
  toSession: string
  at: string
  controlEpochBefore: number
}

export interface AuditEvent {
  id: string
  at: string
  operator: string
  sessionId: string
  type: string
  detail: string
}

export interface DrillRun {
  id: string
  moduleKey: string
  entryId: number
  status: DrillStatus
  /** 登记中的脚本名称与备注，只供查看，不参与运行控制 */
  scriptName: string
  portLabel: string
  terminateCondition: string
  remark: string
  startedBy: string
  /** 当前持有消息端口操作权限的页面会话 */
  ownerSession: string
  currentOperator: string
  /** 控制权世代：每交班一次加一，旧窗口凭此识别自己已经过时 */
  controlEpoch: number
  startedAt: string
  endedAt?: string
  endedBy?: string
  /** 真实的终止办理依据（同意迟到请求 / 接手人直接结束等） */
  endBasis?: string
  handovers: HandoverRecord[]
  endRequests: EndRequest[]
  messages: DrillMessage[]
  history: AuditEvent[]
}

export interface DrillMountOptions {
  moduleKey: string
  entryId: number
  onClose?: () => void
  onMutated?: () => void
}
