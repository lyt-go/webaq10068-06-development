// 各模块示例数据按需加载，避免任何一个路由都下载全部种子数据。
const LOADERS: Record<string, () => Promise<{ rows: import('../types').EntryRow[] }>> = {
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

export function seedLoader(key: string) {
  const loader = LOADERS[key]
  if (!loader) return Promise.reject(new Error(`没有登记名为 ${key} 的业务模块`))
  return loader().then((m) => m.rows)
}

export const SEED_KEYS = ["filtr","domain","script","csp","violation","inject","sandbox","iframe","cookie","redirect","form","storage","worker","eval","nav","protoc","hash","sink"]
