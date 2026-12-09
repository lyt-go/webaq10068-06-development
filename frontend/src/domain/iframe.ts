import type { EntryRow } from '@/data/types'
import { peekRows } from '@/data/local-store'

export const MODULE = 'iframe'
export const ENTITY = '内嵌框架'
export const NAME = '内嵌框架'
export const OPERATION_TERM = "确认框架"
export const FIELDS = ["框架来源", "权限声明", "嵌套深度", "稿件标识", "经手编辑", "登记日期", "备注"]
export const REQUIRED_FIELDS = ["框架来源", "权限声明", "嵌套深度"]
export const STATUS_ORDER = ["草稿", "待确认", "已确认", "已撤回"]
export const ACTION_RULES: Record<string, string> = {"确认框架": "已确认", "提交确认": "待确认", "撤回记录": "已撤回"}

const PERMISSIONS = ['allow-scripts', 'allow-same-origin', 'allow-forms', 'allow-popups', 'allow-modals', 'allow-downloads', 'allow-presentation', 'allow-orientation-lock', 'allow-pointer-lock', 'allow-top-navigation', 'allow-top-navigation-by-user-activation']

export function validate(values: Record<string, string>): string[] {
  const missing = REQUIRED_FIELDS.filter((field) => !values[field]?.trim())
  const warnings: string[] = []
  const perm = (values['权限声明'] || '').trim()
  if (perm && perm !== 'none' && perm !== 'all') {
    const declared = perm.split(/\s+/)
    for (const p of declared) {
      if (!PERMISSIONS.includes(p)) warnings.push(`权限声明"${p}"非标准`)
    }
  }
  const depth = parseInt((values['嵌套深度'] || '').trim(), 10)
  if (isNaN(depth) || depth < 0) warnings.push('嵌套深度必须为非负整数')
  if (!isNaN(depth) && depth > 5) warnings.push('嵌套深度超过5级')
  const docId = (values['稿件标识'] || '').trim()
  if (docId && !/^IFRM-\d{4}$/.test(docId)) warnings.push('稿件标识格式应为IFRM-XXXX')
  return missing.length ? missing : warnings
}

export function validateCrossModule(values: Record<string, string>): string[] {
  const issues: string[] = []
  const source = (values['框架来源'] || '').trim()
  if (source) {
    const sandboxes = peekRows('sandbox')
    if (sandboxes.length && !sandboxes.some(row => String(row['宿主页面'] || '').includes(source))) {
      issues.push('框架来源在沙箱隔离中未找到宿主记录')
    }
  }
  return issues
}

export function aggregations(rows: EntryRow[]) {
  const confirmed = rows.filter(row => row.status === '已确认').length
  const noPerms = rows.filter(row => String(row['权限声明'] || '') === 'none').length
  const depths = rows.map(row => parseInt(String(row['嵌套深度'] || '0'), 10)).filter(v => !isNaN(v))
  return {
    confirmedIframes: confirmed,
    framesWithoutPermissions: noPerms,
    avgDepth: depths.length ? Math.round(depths.reduce((a, b) => a + b, 0) / depths.length * 10) / 10 : 0,
    uniqueSources: new Set(rows.map(row => String(row['框架来源'] || ''))).size,
    iframeSecurityScore: Math.round(noPerms / Math.max(rows.length, 1) * 40 + (5 - Math.min(5, depths.length ? depths.reduce((a, b) => a + b, 0) / depths.length : 0)) / 5 * 60),
  }
}

export function domainSnapshot(rows: EntryRow[]) {
  return { module: MODULE, entity: ENTITY, artifact: `${ENTITY}聚合快照`, count: rows.length, abnormal: rows.filter(r => r.abnormal).length, byStatus: Object.fromEntries(STATUS_ORDER.map(s => [s, rows.filter(r => r.status === s).length])), aggregations: aggregations(rows) }
}

export function actionTarget(action: string): string | undefined { return ACTION_RULES[action] }

export function detectAnomalies(rows: EntryRow[]): { rowId: number; message: string }[] {
  const anomalies: { rowId: number; message: string }[] = []
  for (const row of rows) {
    const depth = parseInt(String(row['嵌套深度'] || '0'), 10)
    if (!isNaN(depth) && depth > 3) anomalies.push({ rowId: Number(row.id), message: `内嵌框架嵌套深度${depth}可能影响性能和安全` })
    if (String(row['权限声明']).includes('allow-scripts') && String(row['权限声明']).includes('allow-same-origin')) {
      anomalies.push({ rowId: Number(row.id), message: `同时使用allow-scripts和allow-same-origin存在安全风险` })
    }
  }
  return anomalies
}