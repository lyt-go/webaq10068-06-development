import type { EntryRow } from '@/data/types'
import { peekRows } from '@/data/local-store'

export const MODULE = 'script'
export const ENTITY = '脚本标签'
export const NAME = '脚本标签'
export const OPERATION_TERM = "确认标签"
export const FIELDS = ["标签来源", "脚本摘要", "哈希校验", "稿件标识", "经手编辑", "登记日期", "备注"]
export const REQUIRED_FIELDS = ["标签来源", "脚本摘要", "哈希校验"]
export const STATUS_ORDER = ["草稿", "待确认", "已确认", "已撤回"]
export const ACTION_RULES: Record<string, string> = {"确认标签": "已确认", "提交确认": "待确认", "撤回记录": "已撤回"}

const HASH_ALGORITHMS = ['sha256', 'sha384', 'sha512', 'md5']

export function validate(values: Record<string, string>): string[] {
  const missing = REQUIRED_FIELDS.filter((field) => !values[field]?.trim())
  const warnings: string[] = []
  const source = (values['标签来源'] || '').trim()
  if (source && !/^https?:\/\//.test(source) && !source.startsWith('/') && !source.startsWith('self') && !source.startsWith('unsafe-inline') && !source.startsWith('nonce-')) {
    warnings.push('标签来源应为URL、/path、self、unsafe-inline或nonce-xxx')
  }
  const hash = (values['哈希校验'] || '').trim()
  const hashParts = hash.split('-')
  if (hash && hashParts.length >= 2) {
    const algo = hashParts[0].toLowerCase()
    if (HASH_ALGORITHMS.includes(algo)) {
      const hashValue = hashParts.slice(1).join('-')
      if (!/^[A-Za-z0-9+/=]+$/.test(hashValue)) {
        warnings.push('哈希值包含非Base64字符')
      }
    } else if (!hash.startsWith('nonce-') && hash.startsWith('sha')) {
      warnings.push(`哈希算法应为${HASH_ALGORITHMS.join(',')}`)
    }
  }
  const docId = (values['稿件标识'] || '').trim()
  if (docId && !/^SCPT-\d{4}$/.test(docId)) {
    warnings.push('稿件标识格式应为SCPT-XXXX')
  }
  const rows = peekRows(MODULE)
  if (docId && rows.some(row => row['稿件标识'] === docId)) {
    warnings.push(`稿件标识 ${docId} 已被使用`)
  }
  return missing.length ? missing : warnings
}

export function validateCrossModule(values: Record<string, string>): string[] {
  const issues: string[] = []
  const source = (values['标签来源'] || '').trim()
  if (source && source.startsWith('http')) {
    const hashes = peekRows('hash')
    if (hashes.length && !hashes.some(row => String(row['资源路径'] || '').includes(source))) {
      issues.push('该脚本来源在资源哈希模块中未找到')
    }
    const csp = peekRows('csp')
    if (csp.length && csp.some(row => String(row['允许来源'] || '').includes(source))) {
      issues.push('该来源已在CSP策略允许来源中')
    }
  }
  return issues
}

export function aggregations(rows: EntryRow[]) {
  const sourceTypes: Record<string, number> = { 'inline': 0, 'external': 0, 'self': 0, 'nonce': 0 }
  for (const row of rows) {
    const source = String(row['标签来源'] || '')
    if (source.startsWith('http')) sourceTypes.external++
    else if (source.startsWith('/')) sourceTypes.self++
    else if (source.startsWith('nonce-')) sourceTypes.nonce++
    else sourceTypes.inline++
  }
  const confirmed = rows.filter(row => row.status === '已确认').length
  return {
    confirmedScripts: confirmed,
    sourceTypeDistribution: sourceTypes,
    uniqueSources: new Set(rows.map(row => String(row['标签来源'] || ''))).size,
    inlineRiskScore: calcInlineRisk(sourceTypes),
  }
}

function calcInlineRisk(sourceTypes: Record<string, number>): number {
  const total = Object.values(sourceTypes).reduce((a, b) => a + b, 0)
  if (!total) return 0
  return Math.round((sourceTypes.inline / total) * 100)
}

export function domainSnapshot(rows: EntryRow[]) {
  return {
    module: MODULE, entity: ENTITY, artifact: `${ENTITY}聚合快照`,
    count: rows.length, abnormal: rows.filter(row => row.abnormal).length,
    byStatus: Object.fromEntries(STATUS_ORDER.map(s => [s, rows.filter(r => r.status === s).length])),
    aggregations: aggregations(rows),
  }
}

export function actionTarget(action: string): string | undefined { return ACTION_RULES[action] }

export function detectAnomalies(rows: EntryRow[]): { rowId: number; message: string }[] {
  const anomalies: { rowId: number; message: string }[] = []
  for (const row of rows) {
    if (String(row['标签来源']).trim() === 'unsafe-inline') {
      anomalies.push({ rowId: Number(row.id), message: `脚本使用unsafe-inline，存在XSS风险` })
    }
  }
  return anomalies
}