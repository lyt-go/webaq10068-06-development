import type { EntryRow } from '@/data/types'
import { peekRows } from '@/data/local-store'

export const MODULE = 'sandbox'
export const ENTITY = '沙箱隔离'
export const NAME = '沙箱隔离'
export const OPERATION_TERM = "确认隔离"
export const FIELDS = ["隔离标识", "宿主页面", "隔离等级", "稿件标识", "经手编辑", "登记日期", "备注"]
export const REQUIRED_FIELDS = ["隔离标识", "宿主页面", "隔离等级"]
export const STATUS_ORDER = ["草稿", "待确认", "已确认", "已撤回"]
export const ACTION_RULES: Record<string, string> = {"确认隔离": "已确认", "提交确认": "待确认", "撤回记录": "已撤回"}

const ISOLATION_LEVELS = ['strict', 'moderate', 'permissive', 'custom']

export function validate(values: Record<string, string>): string[] {
  const missing = REQUIRED_FIELDS.filter((field) => !values[field]?.trim())
  const warnings: string[] = []
  const level = (values['隔离等级'] || '').trim().toLowerCase()
  if (level && !ISOLATION_LEVELS.includes(level)) {
    warnings.push(`隔离等级应为${ISOLATION_LEVELS.join(',')}之一`)
  }
  const docId = (values['稿件标识'] || '').trim()
  if (docId && !/^SAND-\d{4}$/.test(docId)) warnings.push('稿件标识格式应为SAND-XXXX')
  return missing.length ? missing : warnings
}

export function validateCrossModule(values: Record<string, string>): string[] {
  const issues: string[] = []
  const hostPage = (values['宿主页面'] || '').trim()
  if (hostPage) {
    const iframes = peekRows('iframe')
    if (iframes.length && !iframes.some(row => String(row['框架来源'] || '').includes(hostPage))) {
      issues.push('宿主页面在内嵌框架模块中未找到对应记录')
    }
  }
  return issues
}

export function aggregations(rows: EntryRow[]) {
  const levelDist: Record<string, number> = {}
  for (const row of rows) {
    levelDist[String(row['隔离等级'] || 'unknown')] = (levelDist[String(row['隔离等级'] || 'unknown')] || 0) + 1
  }
  const confirmed = rows.filter(row => row.status === '已确认').length
  const strictCount = rows.filter(row => String(row['隔离等级']).toLowerCase() === 'strict').length
  return {
    confirmedIsolations: confirmed,
    isolationLevelDistribution: levelDist,
    strictIsolationRatio: rows.length ? Math.round(strictCount / rows.length * 100) : 0,
    uniqueHosts: new Set(rows.map(row => String(row['宿主页面'] || ''))).size,
    sandboxScore: Math.round((strictCount / Math.max(rows.length, 1) * 80 + confirmed / Math.max(rows.length, 1) * 20)),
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
    if (String(row['隔离等级']).toLowerCase() === 'permissive') {
      anomalies.push({ rowId: Number(row.id), message: `沙箱${row['隔离标识']}使用宽松模式，建议升级` })
    }
  }
  return anomalies
}