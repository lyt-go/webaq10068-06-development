import type { EntryRow } from '@/data/types'
import { peekRows } from '@/data/local-store'

export const MODULE = 'violation'
export const ENTITY = '违规事件'
export const NAME = '违规事件'
export const OPERATION_TERM = "记录违规"
export const FIELDS = ["受侵资源", "违规类型", "发生时刻", "稿件标识", "经手编辑", "登记日期", "备注"]
export const REQUIRED_FIELDS = ["受侵资源", "违规类型", "发生时刻"]
export const STATUS_ORDER = ["草稿", "待确认", "已确认", "已撤回"]
export const ACTION_RULES: Record<string, string> = {"记录违规": "已确认", "提交确认": "待确认", "撤回记录": "已撤回"}

const VIOLATION_TYPES = ['csp', 'xss', 'mixed-content', 'insecure-cookie', 'clickjacking', 'mime-sniffing', 'cors', 'sri', 'eval', 'inline-script', 'referrer-leak', 'trusted-types']

export function validate(values: Record<string, string>): string[] {
  const missing = REQUIRED_FIELDS.filter((field) => !values[field]?.trim())
  const warnings: string[] = []
  const violationType = (values['违规类型'] || '').trim().toLowerCase()
  if (violationType && !VIOLATION_TYPES.includes(violationType)) {
    warnings.push(`违规类型应为${VIOLATION_TYPES.join(',')}之一`)
  }
  const timestamp = (values['发生时刻'] || '').trim()
  if (timestamp && !/\d{4}-\d{2}-\d{2}/.test(timestamp)) warnings.push('发生时刻格式异常')
  const docId = (values['稿件标识'] || '').trim()
  if (docId && !/^VIOL-\d{4}$/.test(docId)) warnings.push('稿件标识格式应为VIOL-XXXX')
  const rows = peekRows(MODULE)
  if (docId && rows.some(row => row['稿件标识'] === docId)) warnings.push(`稿件标识 ${docId} 已被使用`)
  return missing.length ? missing : warnings
}

export function validateCrossModule(values: Record<string, string>): string[] {
  const issues: string[] = []
  const resource = (values['受侵资源'] || '').trim()
  if (resource) {
    const hashes = peekRows('hash')
    if (hashes.length && !hashes.some(row => String(row['资源路径'] || '').includes(resource))) {
      issues.push('受侵资源在资源哈希模块中未找到')
    }
    const csps = peekRows('csp')
    if (csps.length && csps.some(row => String(row['报告端点'] || '').includes(resource))) {
      issues.push('受侵资源在CSP报告端点中被引用')
    }
  }
  return issues
}

export function aggregations(rows: EntryRow[]) {
  const typeDist: Record<string, number> = {}
  const severityScores: Record<string, number> = { 'csp': 6, 'xss': 9, 'mixed-content': 5, 'eval': 8, 'cors': 4, 'sri': 7 }
  let totalSeverity = 0
  for (const row of rows) {
    const t = String(row['违规类型'] || 'other')
    typeDist[t] = (typeDist[t] || 0) + 1
    totalSeverity += severityScores[t] || 3
  }
  const confirmed = rows.filter(row => row.status === '已确认').length
  return {
    confirmedViolations: confirmed,
    typeDistribution: typeDist,
    uniqueResources: new Set(rows.map(row => String(row['受侵资源'] || ''))).size,
    totalSeverity,
    avgSeverity: rows.length ? Math.round(totalSeverity / rows.length * 10) / 10 : 0,
    violationRiskScore: Math.round(Math.min(100, totalSeverity * 2)),
  }
}

export function domainSnapshot(rows: EntryRow[]) {
  return {
    module: MODULE, entity: ENTITY, artifact: `${ENTITY}聚合快照`,
    count: rows.length, abnormal: rows.filter(r => r.abnormal).length,
    byStatus: Object.fromEntries(STATUS_ORDER.map(s => [s, rows.filter(r => r.status === s).length])),
    aggregations: aggregations(rows),
  }
}

export function actionTarget(action: string): string | undefined { return ACTION_RULES[action] }

export function detectAnomalies(rows: EntryRow[]): { rowId: number; message: string }[] {
  const anomalies: { rowId: number; message: string }[] = []
  for (const row of rows) {
    if (String(row['违规类型'] || '') === 'xss') {
      anomalies.push({ rowId: Number(row.id), message: `XSS违规事件影响资源${row['受侵资源']}，需紧急处理` })
    }
  }
  return anomalies
}