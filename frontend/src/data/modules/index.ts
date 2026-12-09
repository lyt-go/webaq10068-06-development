import type { ModuleMeta } from '../types'

// 只保留轻量的键名/名称索引；完整元数据按路由动态加载，避免首屏下载全部 18 个模块。
export const MODULE_KEYS: { key: string; name: string }[] = [
  {
    "key": "filtr",
    "name": "拦截规则"
  },
  {
    "key": "domain",
    "name": "跨域白名单"
  },
  {
    "key": "script",
    "name": "脚本标签"
  },
  {
    "key": "csp",
    "name": "CSP策略"
  },
  {
    "key": "violation",
    "name": "违规事件"
  },
  {
    "key": "inject",
    "name": "注入检测"
  },
  {
    "key": "sandbox",
    "name": "沙箱隔离"
  },
  {
    "key": "iframe",
    "name": "内嵌框架"
  },
  {
    "key": "cookie",
    "name": "Cookie策略"
  },
  {
    "key": "redirect",
    "name": "重定向链"
  },
  {
    "key": "form",
    "name": "表单提交"
  },
  {
    "key": "storage",
    "name": "存储审计"
  },
  {
    "key": "worker",
    "name": "Worker审查"
  },
  {
    "key": "eval",
    "name": "eval追踪"
  },
  {
    "key": "nav",
    "name": "导航策略"
  },
  {
    "key": "protoc",
    "name": "协议检查"
  },
  {
    "key": "hash",
    "name": "资源哈希"
  },
  {
    "key": "sink",
    "name": "污点汇集"
  }
]

const LOADERS: Record<string, () => Promise<ModuleMeta>> = {
  filtr: () => import('./filtr').then((m) => m.meta),
  domain: () => import('./domain').then((m) => m.meta),
  script: () => import('./script').then((m) => m.meta),
  csp: () => import('./csp').then((m) => m.meta),
  violation: () => import('./violation').then((m) => m.meta),
  inject: () => import('./inject').then((m) => m.meta),
  sandbox: () => import('./sandbox').then((m) => m.meta),
  iframe: () => import('./iframe').then((m) => m.meta),
  cookie: () => import('./cookie').then((m) => m.meta),
  redirect: () => import('./redirect').then((m) => m.meta),
  form: () => import('./form').then((m) => m.meta),
  storage: () => import('./storage').then((m) => m.meta),
  worker: () => import('./worker').then((m) => m.meta),
  eval: () => import('./eval').then((m) => m.meta),
  nav: () => import('./nav').then((m) => m.meta),
  protoc: () => import('./protoc').then((m) => m.meta),
  hash: () => import('./hash').then((m) => m.meta),
  sink: () => import('./sink').then((m) => m.meta),
}

export function loadModuleMeta(key: string): Promise<ModuleMeta> {
  const loader = LOADERS[key]
  if (!loader) return Promise.reject(new Error(`没有登记名为 ${key} 的业务模块`))
  return loader()
}
