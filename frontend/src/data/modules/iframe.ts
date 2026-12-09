import type { ModuleMeta } from '../types'

// 内嵌框架模块元数据：按模块独立成块，进入对应路由时才下载。
export const meta: ModuleMeta = {
  "key": "iframe",
  "name": "内嵌框架",
  "entity": "内嵌框架",
  "desc": "编辑核对框架来源与权限声明后执行确认框架。",
  "fields": [
    "框架来源",
    "权限声明",
    "嵌套深度",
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
    "确认框架",
    "提交确认",
    "撤回记录"
  ],
  "hold": null,
  "actionTargets": {
    "确认框架": "已确认",
    "提交确认": "待确认",
    "撤回记录": "已撤回"
  },
  "metrics": [
    "内嵌框架总数",
    "待确认内嵌框架",
    "已确认内嵌框架"
  ]
}
