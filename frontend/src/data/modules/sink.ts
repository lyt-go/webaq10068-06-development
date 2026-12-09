import type { ModuleMeta } from '../types'

// 污点汇集模块元数据：按模块独立成块，进入对应路由时才下载。
export const meta: ModuleMeta = {
  "key": "sink",
  "name": "污点汇集",
  "entity": "污点汇集",
  "desc": "编辑核对汇点路径与流经标记后执行汇集污点。",
  "fields": [
    "汇点路径",
    "来源分支",
    "流经标记",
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
    "汇集污点",
    "提交确认",
    "撤回记录"
  ],
  "hold": null,
  "actionTargets": {
    "汇集污点": "已确认",
    "提交确认": "待确认",
    "撤回记录": "已撤回"
  },
  "metrics": [
    "污点汇集总数",
    "待确认污点汇集",
    "已确认污点汇集"
  ]
}
