import type { EntryRow } from '@/data/types'
import { peekRows } from '@/data/local-store'

export const MODULE = 'cookie'
export const ENTITY = 'Cookie策略'
export const NAME = 'Cookie策略'
export const OPERATION_TERM = "确认策略"
export const FIELDS = ["站点范围", "跨站行为", "安全标记", "稿件标识", "经手编辑", "登记日期", "备注"]
export const REQUIRED_FIELDS = ["站点范围", "跨站行为", "安全标记"]
export const STATUS_ORDER = ["草稿", "待确认", "已确认", "已撤回"]
export const ACTION_RULES: Record<string, string> = {"确认策略": "已确认", "提交确认": "待确认", "撤回记录": "已撤回"}

const CROSS_SITE_BEHAVIORS = ['none', 'lax', 'strict', 'none+secure', 'lax+secure', 'strict+secure']
const SECURE_FLAGS = ['HttpOnly', 'Secure', 'SameSite', 'None']
const SITE_SCOPES = ['domain-level', 'host-only', 'subdomain', 'tld', 'wildcard']

export function validate(values: Record<string, string>): string[] {
  const missing = REQUIRED_FIELDS.filter((field) => !values[field]?.trim())
  const warnings: string[] = []
  const scope = (values['站点范围'] || '').trim().toLowerCase()
  if (scope && !SITE_SCOPES.includes(scope)) warnings.push(`站点范围应为${SITE_SCOPES.join(',')}之一`)
  const flags = (values['安全标记'] || '').trim()
  const declared = flags.split(/[,;\s]+/).map(f => f.trim()).filter(Boolean)
  const missingSecure = SECURE_FLAGS.filter(f => !declared.some(d => d.startsWith(f)))
  if (missingSecure.length) warnings.push(`建议添加安全标记：${missingSecure.join(',')}`)
  const docId = (values['稿件标识'] || '').trim()
  if (docId && !/^COOK-\d{4}$/.test(docId)) warnings.push('稿件标识格式应为COOK-XXXX')
  return missing.length ? missing : warnings
}

export function validateCrossModule(values: Record<string, string>): string[] {
  const issues: string[] = []
  const dom = (values['站点范围'] || '').trim()
  if (dom) {
    const redirects = peekRows('redirect')
    if (redirects.length && redirects.some(row => String(row['起始URL'] || '').includes(dom))) {
      issues.push('站点范围在重定向链中被引用')
    }
  }
  return issues
}

export function aggregations(rows: EntryRow[]) {
  const confirmed = rows.filter(row => row.status === '已确认').length
  const httpOnly = rows.filter(row => String(row['安全标记'] || '').includes('HttpOnly')).length
  const secure = rows.filter(row => String(row['安全标记'] || '').includes('Secure')).length
  const sameSite = rows.filter(row => String(row['安全标记'] || '').includes('SameSite')).length
  return {
    confirmedCookies: confirmed,
    httpOnlyRatio: rows.length ? Math.round(httpOnly / rows.length * 100) : 0,
    secureRatio: rows.length ? Math.round(secure / rows.length * 100) : 0,
    sameSiteRatio: rows.length ? Math.round(sameSite / rows.length * 100) : 0,
    cookieSecurityScore: Math.round((httpOnly / Math.max(rows.length, 1) * 40 + secure / Math.max(rows.length, 1) * 40 + sameSite / Math.max(rows.length, 1) * 20)),
  }
}

export function domainSnapshot(rows: EntryRow[]) {
  return { module: MODULE, entity: ENTITY, artifact: `${ENTITY}聚合快照`, count: rows.length, abnormal: rows.filter(r => r.abnormal).length, byStatus: Object.fromEntries(STATUS_ORDER.map(s => [s, rows.filter(r => r.status === s).length])), aggregations: aggregations(rows) }
}

export function actionTarget(action: string): string | undefined { return ACTION_RULES[action] }

export function detectAnomalies(rows: EntryRow[]): { rowId: number; message: string }[] {
  const anomalies: { rowId: number; message: string }[] = []
  for (const row of rows) {
    if (!String(row['安全标记'] || '').includes('HttpOnly')) anomalies.push({ rowId: Number(row.id), message: `Cookie缺失HttpOnly标记` })
    if (!String(row['安全标记'] || '').includes('Secure')) anomalies.push({ rowId: Number(row.id), message: `Cookie缺失Secure标记` })
    if (!String(row['安全标记'] || '').includes('SameSite')) anomalies.push({ rowId: Number(row.id), message: `Cookie缺失SameSite属性` })
  }
  return anomalies
}