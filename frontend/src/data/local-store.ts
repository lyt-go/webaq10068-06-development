import { seedLoader } from './seed'
import type { EntryRow } from './types'

// 本地持久化：数据放在 localStorage 里，刷新、关掉再打开都还在。
const STORAGE_KEY = 'script-guard-desk:entries'

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T
}

function safeLocalStorage(): Storage | null {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return null
    return window.localStorage
  } catch {
    // about:blank 初始文档或隐私模式下访问 localStorage 会抛 SecurityError
    return null
  }
}

function readPersisted(): Record<string, EntryRow[]> {
  const storage = safeLocalStorage()
  if (!storage) {
    return {}
  }
  const raw = storage.getItem(STORAGE_KEY)
  if (!raw) return {}
  try {
    return JSON.parse(raw) as Record<string, EntryRow[]>
  } catch {
    return {}
  }
}

function writePersisted(data: Record<string, EntryRow[]>): void {
  try {
    safeLocalStorage()?.setItem(STORAGE_KEY, JSON.stringify(data))
  } catch {
    /* 存储不可用时仅保留内存态 */
  }
}

let cache: Record<string, EntryRow[]> | null = null

// 模块种子改为按需加载：首屏只载入当前路由所需模块，避免下载全部 18 个模块的数据。
const inflight = new Map<string, Promise<EntryRow[]>>()

export function ensureModuleRows(key: string): Promise<EntryRow[]> {
  if (cache === null) {
    cache = readPersisted()
  }
  if (cache[key]) {
    return Promise.resolve(cache[key])
  }
  const pending = inflight.get(key)
  if (pending) return pending
  const task = seedLoader(key)
    .then((seed) => {
      const rows = clone(seed)
      if (cache === null) cache = {}
      cache[key] = rows
      const persisted = readPersisted()
      if (!persisted[key]) {
        writePersisted({ ...readPersisted(), [key]: rows })
      }
      inflight.delete(key)
      return rows
    })
    .catch((error) => {
      inflight.delete(key)
      throw error
    })
  inflight.set(key, task)
  return task
}

export async function listRows(key: string): Promise<EntryRow[]> {
  return ensureModuleRows(key)
}

export async function saveRows(key: string, rows: EntryRow[]): Promise<void> {
  await ensureModuleRows(key)
  if (cache === null) cache = {}
  cache = { ...cache, [key]: rows }
  writePersisted(cache)
}

export async function resetRows(key: string): Promise<EntryRow[]> {
  const seed = await seedLoader(key)
  const rows = clone(seed)
  await saveRows(key, rows)
  return rows
}

// 概览页使用：只汇总本地已有存档，不触发任何模块种子下载。
export function persistedRows(): Record<string, EntryRow[]> {
  if (cache === null) {
    cache = readPersisted()
  }
  return cache
}

// 领域规则内部的跨记录校验只读已有存档：在当前模块路由下该模块种子必然已加载，
// 其它模块若从未打开过则按空表处理，不额外下载种子块。
export function peekRows(key: string): EntryRow[] {
  return persistedRows()[key] ?? []
}

export function storageKey(): string {
  return STORAGE_KEY
}
