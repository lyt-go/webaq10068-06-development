import type { ModuleMeta } from '../types'

// 存储审计模块元数据：按模块独立成块，进入对应路由时才下载。
export const meta: ModuleMeta = {
  "key": "storage",
  "name": "存储审计",
  "entity": "存储审计",
  "desc": "编辑核对存储类型与数据体积后执行审计存储。",
  "fields": [
    "存储类型",
    "键名列表",
    "数据体积",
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
    "审计存储",
    "提交确认",
    "撤回记录"
  ],
  "hold": null,
  "actionTargets": {
    "审计存储": "已确认",
    "提交确认": "待确认",
    "撤回记录": "已撤回"
  },
  "metrics": [
    "存储审计总数",
    "待确认存储审计",
    "已确认存储审计"
  ]
}
