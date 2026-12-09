import type { ModuleMeta } from '../types'

// 导航策略模块元数据：按模块独立成块，进入对应路由时才下载。
export const meta: ModuleMeta = {
  "key": "nav",
  "name": "导航策略",
  "entity": "导航策略",
  "desc": "编辑核对目标URL与来源验证后执行确认导航。",
  "fields": [
    "目标URL",
    "打开方式",
    "来源验证",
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
    "确认导航",
    "提交确认",
    "撤回记录"
  ],
  "hold": null,
  "actionTargets": {
    "确认导航": "已确认",
    "提交确认": "待确认",
    "撤回记录": "已撤回"
  },
  "metrics": [
    "导航策略总数",
    "待确认导航策略",
    "已确认导航策略"
  ]
}
