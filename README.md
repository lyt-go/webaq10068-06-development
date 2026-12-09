# 脚本拦截看板

登记跨域脚本拦截规则，核对启用前后的请求过滤及安全风险处置。

界面使用 Vue 3 + Vite + TypeScript。业务数据由
`frontend/src/data/` 下的本地数据层提供：首次打开用示例数据播种，之后的登记、筛选与状态流转
结果都持久化在浏览器 `localStorage` 里，刷新或重开浏览器都还在。dev server 已关掉自动打开页面，
启动后按终端打印的地址手工打开。

## Worker 本机演练控制台

Worker 审查模块在确认登记之外新增「本机演练」入口（每条登记行内的按钮）。控制台与演示程序
都是点击后才下载的独立代码块，不计入 Worker 页首屏预算：

- 从选中的审查登记启动**固定演示程序**（`public/drill-demo-worker.js`，一个 SharedWorker）。
  登记里的脚本名称与备注只供查看，运行控制走固定程序，不能从登记改脚本。
- 用短文本经真实 `MessagePort` 往返核对消息端口：程序实际返回 `回显：<原文>`，「发出/回显」
  成对留痕；终止条件对应关闭端口，结束后该 runId 不再产生成功回显。
- **交班**：接班人在另一窗口打开同一登记并「接受交班」，演示程序把消息端口 owner 整体转移，
  演练记录的当前经手人、归属会话与控制权世代（control epoch）同步更新，原窗口变只读。
- **迟到结束**：已交班的旧窗口点结束不会直接停止运行，而是形成一笔「待处理」请求（携带旧的
  控制权世代）。当前接手人在结束办理入口可查明请求状态并二选一办理：
  - 同意：实际确认后才停止，终止依据写明「同意旧窗口请求」；
  - 退回：请求关闭、运行继续，再由当前接手人直接发起结束，依据写明「接手人直接结束」。
  - 同一旧窗口重复提交幂等，不产生第二份待办，也不会有第二次有效结束。
- 启动、交班、结束办理、消息往来与实际经手人全部持久化在
  `script-guard-desk:drill-runs`，重开登记和控制台即可在「本登记历次演练结果」里核对回执。
- 跨窗口实时同步采用 BroadcastChannel + 带来源标识与每登记版本号的 localStorage 合并，
  避免并行窗口互相覆盖。

## 目录结构

```text
.
├── frontend/                 Vue 3 + Vite + TypeScript 前端（唯一运行单元）
│   ├── src/views/WorkbenchView.vue   全部模块共享工作台（路由懒加载）
│   ├── src/domain/           每个模块独立数据计算与状态逻辑（按需动态 import）
│   ├── src/api/local-service.ts   本地数据服务：列表、筛选、动作流转、导出（异步）
│   ├── src/data/modules/     各模块元数据独立成块，src/data/seed/ 示例数据按模块成块
│   ├── src/drill/            本机演练：状态机 store、SharedWorker 桥接、控制台 UI
│   ├── public/drill-demo-worker.js  固定演示程序（SharedWorker，短文本回显/交班/终止）
│   ├── e2e/                  Playwright 端到端：预算挑战、交班演练、单人对照
│   ├── tools/gzip-preview.mjs    no-store 的 gzip 生产预览与 JS 流量计计量
│   └── vite.config.ts        dev server 配置（open: false，无 /api 代理）
├── .gitignore
└── docker-compose.yml
```

## 启动

```bash
cd frontend
npm ci
npm run dev
```

前端默认监听 `http://127.0.0.1:5173/`，dev server 不会自动打开浏览器，需要自己访问。

生产构建与 gzip 预览：

```bash
cd frontend
npm run build          # 类型检查 + 产出 dist/
npm run preview:gzip   # no-store 的 gzip 静态服务（默认 127.0.0.1:4173）
```

### 端到端核对（使用本机 Chromium，停用缓存）

```bash
cd frontend
npm run e2e            # 先构建，再依次跑三套核对
# 或单独跑：
npm run e2e:budget     # 3 条 / 540 条登记，开页到查询按钮可用且未启动演练，JS ≤ 46800 B
npm run e2e:drill      # 双登记同名脚本、真实回显、交班、迟到结束双分支、重开核对
npm run e2e:solo       # 单人从启动到结束普通办理，对照双窗口交班
```

预算挑战用 `--disable-http-cache` 的 Chromium 打开 gzip 生产预览，统计从开页到「查询」按钮
可用、且尚未点击「本机演练」期间实际收到的 JavaScript 传输字节；演练控制台与演示程序在该
阶段零下载。


## 业务模块

| 模块 | 目录 | 业务对象 | 主要字段 |
| --- | --- | --- | --- |
| 拦截规则 | `filtr` | 拦截规则 | 规则名称、匹配模式、生效范围 |
| 跨域白名单 | `domain` | 跨域白名单 | 域名、通配范围、协议限制 |
| 脚本标签 | `script` | 脚本标签 | 标签来源、脚本摘要、哈希校验 |
| CSP策略 | `csp` | CSP策略 | 策略名称、允许来源、报告端点 |
| 违规事件 | `violation` | 违规事件 | 受侵资源、违规类型、发生时刻 |
| 注入检测 | `inject` | 注入检测 | 检测规则、目标元素、检测时刻 |
| 沙箱隔离 | `sandbox` | 沙箱隔离 | 隔离标识、宿主页面、隔离等级 |
| 内嵌框架 | `iframe` | 内嵌框架 | 框架来源、权限声明、嵌套深度 |
| Cookie策略 | `cookie` | Cookie策略 | 站点范围、跨站行为、安全标记 |
| 重定向链 | `redirect` | 重定向链 | 起始URL、跳转次数、最终目标 |
| 表单提交 | `form` | 表单提交 | 表单编号、提交目标、字段加密 |
| 存储审计 | `storage` | 存储审计 | 存储类型、键名列表、数据体积 |
| Worker审查 | `worker` | Worker审查 | Worker脚本、消息端口、终止条件 |
| eval追踪 | `eval` | eval追踪 | 调用来源、参数预览、异常处理 |
| 导航策略 | `nav` | 导航策略 | 目标URL、打开方式、来源验证 |
| 协议检查 | `protoc` | 协议检查 | 请求URL、协议版本、证书链 |
| 资源哈希 | `hash` | 资源哈希 | 资源路径、算法名称、哈希数值 |
| 污点汇集 | `sink` | 污点汇集 | 汇点路径、来源分支、流经标记 |

## 约定

- 所有模块共享 `frontend/src/views/WorkbenchView.vue|tsx`，读写统一走
  `frontend/src/api/local-service.ts`。
- 字段、状态、动作与流转目标在 `frontend/src/data/modules/<模块>.ts`（轻量索引在
  `modules/index.ts`）；示例数据按模块放在 `frontend/src/data/seed/<模块>.ts`，两者都随路由
  按需动态加载，首屏不会下载全部 18 个模块的元数据与种子。
- 状态流转由 `local-service.ts` 统一异步落盘，模块级字段校验和动作规则在
  `frontend/src/domain/<模块>.ts`，领域规则也按模块动态 import，共享页面不写业务判断。
- 演练数据独立存于 `script-guard-desk:drill-runs`，与审查登记的 `script-guard-desk:entries`
  分开；想回到初始数据：清掉对应 localStorage 项，或调用 `resetModule(模块)`。
