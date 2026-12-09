import type { EntryRow } from '@/data/types'

// 领域规则按模块动态加载：打开对应路由时才下载该模块的校验与状态流转规则。
type DomainModule = {
  validate(values: Record<string, string>): string[]
  actionTarget(action: string): string | undefined
  domainSnapshot?(rows: EntryRow[]): unknown
}

const LOADERS: Record<string, () => Promise<DomainModule>> = {
  filtr: () => import('./filtr'),
  domain: () => import('./domain'),
  script: () => import('./script'),
  csp: () => import('./csp'),
  violation: () => import('./violation'),
  inject: () => import('./inject'),
  sandbox: () => import('./sandbox'),
  iframe: () => import('./iframe'),
  cookie: () => import('./cookie'),
  redirect: () => import('./redirect'),
  form: () => import('./form'),
  storage: () => import('./storage'),
  worker: () => import('./worker'),
  eval: () => import('./eval'),
  nav: () => import('./nav'),
  protoc: () => import('./protoc'),
  hash: () => import('./hash'),
  sink: () => import('./sink'),
}

export function domainFor(key: string): Promise<DomainModule> {
  const loader = LOADERS[key]
  if (!loader) return Promise.reject(new Error(`没有登记名为 ${key} 的本地领域模块`))
  return loader()
}
