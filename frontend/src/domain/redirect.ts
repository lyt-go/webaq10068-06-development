import type { EntryRow } from '@/data/types'
import { peekRows } from '@/data/local-store'

export const MODULE = 'redirect'
export const ENTITY = '重定向链'
export const NAME = '重定向链'
export const OPERATION_TERM = "追踪跳转"
export const FIELDS = ["起始URL", "跳转次数", "最终目标", "稿件标识", "经手编辑", "登记日期", "备注"]
export const REQUIRED_FIELDS = ["起始URL", "跳转次数", "最终目标"]
export const STATUS_ORDER = ["草稿", "待确认", "已确认", "已撤回"]
export const ACTION_RULES: Record<string, string> = {"追踪跳转": "已确认", "提交确认": "待确认", "撤回记录": "已撤回"}

export function validate(values: Record<string, string>): string[] {
  const missing = REQUIRED_FIELDS.filter((field) => !values[field]?.trim())
  const warnings: string[] = []
  const startUrl = (values['起始URL'] || '').trim()
  if (startUrl && !/^https?:\/\//.test(startUrl)) warnings.push('起始URL应以http://或https://开头')
  const targetUrl = (values['最终目标'] || '').trim()
  if (targetUrl && !/^https?:\/\//.test(targetUrl)) warnings.push('最终目标应以http://或https://开头')
  if (startUrl && targetUrl && startUrl === targetUrl) warnings.push('起始URL与最终目标相同，无实际跳转')
  const hops = parseInt((values['跳转次数'] || '').trim(), 10)
  if (isNaN(hops) || hops < 0) warnings.push('跳转次数必须为非负整数')
  if (!isNaN(hops) && hops > 10) warnings.push('跳转次数超过10级，存在重定向循环风险')
  const docId = (values['稿件标识'] || '').trim()
  if (docId && !/^REDI-\d{4}$/.test(docId)) warnings.push('稿件标识格式应为REDI-XXXX')
  return missing.length ? missing : warnings
}

export function validateCrossModule(values: Record<string, string>): string[] {
  const issues: string[] = []
  const targetUrl = (values['最终目标'] || '').trim()
  if (targetUrl) {
    const domains = peekRows('domain')
    const hostname = new URL(targetUrl).hostname || ''
    if (hostname && domains.length && !domains.some(row => String(row['域名'] || '').includes(hostname))) {
      issues.push(`最终目标域名${hostname}未在跨域白名单中`)
    }
  }
  return issues
}

export function aggregations(rows: EntryRow[]) {
  const confirmed = rows.filter(row => row.status === '已确认').length
  const hops = rows.map(r => parseInt(String(r['跳转次数'] || '0'), 10)).filter(v => !isNaN(v))
  const chains = rows.filter(r => parseInt(String(r['跳转次数'] || '0'), 10) > 3).length
  let internalRedirect = 0
  for (const row of rows) {
    try {
      const start = new URL(String(row['起始URL'] || '')).hostname
      const end = new URL(String(row['最终目标'] || '')).hostname
      if (start && start === end) internalRedirect++
    } catch { /**/ }
  }
  return {
    confirmedRedirects: confirmed,
    longChains: chains,
    internalRedirects: internalRedirect,
    avgHops: hops.length ? Math.round(hops.reduce((a, b) => a + b, 0) / hops.length * 10) / 10 : 0,
    redirectRiskScore: Math.round(Math.max(0, 100 - chains * 10)),
  }
}

export function domainSnapshot(rows: EntryRow[]) {
  return { module: MODULE, entity: ENTITY, artifact: `${ENTITY}聚合快照`, count: rows.length, abnormal: rows.filter(r => r.abnormal).length, byStatus: Object.fromEntries(STATUS_ORDER.map(s => [s, rows.filter(r => r.status === s).length])), aggregations: aggregations(rows) }
}

export function actionTarget(action: string): string | undefined { return ACTION_RULES[action] }

export function detectAnomalies(rows: EntryRow[]): { rowId: number; message: string }[] {
  const anomalies: { rowId: number; message: string }[] = []
  for (const row of rows) {
    try {
      const start = new URL(String(row['起始URL'] || ''))
      const end = new URL(String(row['最终目标'] || ''))
      if (start.protocol === 'http:' && end.protocol === 'https:') {
        anomalies.push({ rowId: Number(row.id), message: `HTTP重定向到HTTPS，正常升级` })
      }
    } catch { /**/ }
    const hops = parseInt(String(row['跳转次数'] || '0'), 10)
    if (!isNaN(hops) && hops > 5) anomalies.push({ rowId: Number(row.id), message: `跳转${hops}级可能为重定向循环` })
  }
  return anomalies
}