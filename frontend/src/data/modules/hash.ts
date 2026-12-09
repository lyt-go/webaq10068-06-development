import type { ModuleMeta } from '../types'

// 资源哈希模块元数据：按模块独立成块，进入对应路由时才下载。
export const meta: ModuleMeta = {
  "key": "hash",
  "name": "资源哈希",
  "entity": "资源哈希",
  "desc": "编辑核对资源路径与哈希数值后执行验证哈希。",
  "fields": [
    "资源路径",
    "算法名称",
    "哈希数值",
    "稿件标识",
    "经手编辑",
    "登记日期",
    "备注"
  ],
  "statuses": [
    "草稿",
    "待确认",
    "已确认",
    "已撤回"
  ],
  "actions": [
    "验证哈希",
    "提交确认",
    "撤回记录"
  ],
  "hold": null,
  "actionTargets": {
    "验证哈希": "已确认",
    "提交确认": "待确认",
    "撤回记录": "已撤回"
  },
  "metrics": [
    "资源哈希总数",
    "待确认资源哈希",
    "已确认资源哈希"
  ]
}
