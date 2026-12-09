import type { EntryRow } from '@/data/types'
import { peekRows } from '@/data/local-store'

export const MODULE = 'inject'
export const ENTITY = '注入检测'
export const NAME = '注入检测'
export const OPERATION_TERM = "启动检测"
export const FIELDS = ["检测规则", "目标元素", "检测时刻", "稿件标识", "经手编辑", "登记日期", "备注"]
export const REQUIRED_FIELDS = ["检测规则", "目标元素", "检测时刻"]
export const STATUS_ORDER = ["草稿", "待确认", "已确认", "已撤回"]
export const ACTION_RULES: Record<string, string> = {"启动检测": "已确认", "提交确认": "待确认", "撤回记录": "已撤回"}

export function validate(values: Record<string, string>): string[] {
  const missing = REQUIRED_FIELDS.filter((field) => !values[field]?.trim())
  const warnings: string[] = []
  const day = (values['检测时刻'] || '').trim()
  if (day && !/\d{4}-\d{2}-\d{2}/.test(day)) warnings.push('检测时刻格式异常')
  const docId = (values['稿件标识'] || '').trim()
  if (docId && !/^INJC-\d{4}$/.test(docId)) warnings.push('稿件标识格式应为INJC-XXXX')
  return missing.length ? missing : warnings
}

export function validateCrossModule(values: Record<string, string>): string[] {
  const issues: string[] = []
  const element = (values['目标元素'] || '').trim()
  if (element) {
    const sinks = peekRows('sink')
    if (sinks.length && sinks.some(row => String(row['汇点路径'] || '').includes(element))) {
      issues.push('该目标元素在污点汇集模块中已被标记')
    }
  }
  return issues
}

export function aggregations(rows: EntryRow[]) {
  const confirmed = rows.filter(row => row.status === '已确认').length
  const uniqueElements = new Set(rows.map(row => String(row['目标元素'] || ''))).size
  return {
    confirmedDetections: confirmed,
    uniqueElements,
    detectionCoverage: Math.round(uniqueElements * 10),
    injectionScore: Math.round(confirmed / Math.max(rows.length, 1) * 100),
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
    const el = String(row['目标元素'] || '')
    if (el.match(/document\.|\binnerHTML\b|\bouterHTML\b/)) {
      anomalies.push({ rowId: Number(row.id), message: `检测目标${el}可能涉及DOM注入入口` })
    }
  }
  return anomalies
}