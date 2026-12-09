import type { EntryRow } from '@/data/types'
import { peekRows } from '@/data/local-store'

export const MODULE = 'csp'
export const ENTITY = 'CSP策略'
export const NAME = 'CSP策略'
export const OPERATION_TERM = "部署策略"
export const FIELDS = ["策略名称", "允许来源", "报告端点", "稿件标识", "经手编辑", "登记日期", "备注"]
export const REQUIRED_FIELDS = ["策略名称", "允许来源", "报告端点"]
export const STATUS_ORDER = ["草稿", "待确认", "已确认", "已撤回"]
export const ACTION_RULES: Record<string, string> = {"部署策略": "已确认", "提交确认": "待确认", "撤回记录": "已撤回"}

const CSP_DIRECTIVES = ['default-src', 'script-src', 'style-src', 'img-src', 'font-src', 'connect-src', 'media-src', 'object-src', 'frame-src', 'worker-src', 'child-src', 'form-action', 'base-uri', 'report-uri']

export function validate(values: Record<string, string>): string[] {
  const missing = REQUIRED_FIELDS.filter((field) => !values[field]?.trim())
  const warnings: string[] = []
  const sources = (values['允许来源'] || '').trim()
  if (sources && sources !== "'self'" && sources !== "'none'" && sources !== '*' && !/^(none|self|\*)$/.test(sources)) {
    if (!sources.includes("'self'") && !sources.startsWith('https://')) {
      warnings.push('允许来源应包含https://或\'self\'')
    }
  }
  const reportEndpoint = (values['报告端点'] || '').trim()
  if (reportEndpoint && !/^https?:\/\//.test(reportEndpoint) && !reportEndpoint.startsWith('/')) {
    warnings.push('报告端点应为URL格式')
  }
  const docId = (values['稿件标识'] || '').trim()
  if (docId && !/^CSP-\d{4}$/.test(docId)) {
    warnings.push('稿件标识格式应为CSP-XXXX')
  }
  const rows = peekRows(MODULE)
  if (docId && rows.some(row => row['稿件标识'] === docId)) {
    warnings.push(`稿件标识 ${docId} 已被使用`)
  }
  return missing.length ? missing : warnings
}

export function validateCrossModule(values: Record<string, string>): string[] {
  const issues: string[] = []
  const sources = (values['允许来源'] || '').trim()
  if (sources) {
    const violations = peekRows('violation')
    if (violations.length && !violations.some(row => String(row['违规类型'] || '') === 'csp')) {
      issues.push('未找到与CSP相关的违规事件')
    }
    const scripts = peekRows('script')
    if (scripts.length && scripts.some(row => sources.includes(String(row['标签来源'] || '')))) {
      issues.push('CSP允许来源中包含脚本标签中的外部来源')
    }
  }
  return issues
}

export function aggregations(rows: EntryRow[]) {
  const confirmed = rows.filter(row => row.status === '已确认').length
  const strictPolicies = rows.filter(row => String(row['允许来源'] || '').includes("'self'") && !String(row['允许来源'] || '').includes('unsafe')).length
  const reportUris: Record<string, number> = {}
  for (const row of rows) {
    const uri = String(row['报告端点'] || 'none')
    reportUris[uri] = (reportUris[uri] || 0) + 1
  }
  return {
    confirmedPolicies: confirmed,
    strictPolicies,
    policyStrictness: rows.length ? Math.round(strictPolicies / rows.length * 100) : 0,
    uniqueEndpoints: Object.keys(reportUris).length,
    cspScore: calcCSPScore(rows),
  }
}

function calcCSPScore(rows: EntryRow[]): number {
  if (!rows.length) return 0
  const strict = rows.filter(r => String(r['允许来源']).includes("'self'")).length
  const confirmed = rows.filter(r => r.status === '已确认').length
  return Math.round((strict / rows.length * 60 + confirmed / rows.length * 40))
}

export function domainSnapshot(rows: EntryRow[]) {
  return {
    module: MODULE, entity: ENTITY, artifact: `${ENTITY}聚合快照`,
    count: rows.length, abnormal: rows.filter((row) => row.abnormal).length,
    byStatus: Object.fromEntries(STATUS_ORDER.map(s => [s, rows.filter(r => r.status === s).length])),
    aggregations: aggregations(rows),
  }
}

export function actionTarget(action: string): string | undefined { return ACTION_RULES[action] }

export function detectAnomalies(rows: EntryRow[]): { rowId: number; message: string }[] {
  const anomalies: { rowId: number; message: string }[] = []
  for (const row of rows) {
    if (String(row['允许来源'] || '').includes('unsafe-inline')) {
      anomalies.push({ rowId: Number(row.id), message: `CSP策略${row['策略名称']}使用了unsafe-inline` })
    }
  }
  return anomalies
}