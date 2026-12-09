import type { ModuleMeta } from '../types'

// 注入检测模块元数据：按模块独立成块，进入对应路由时才下载。
export const meta: ModuleMeta = {
  "key": "inject",
  "name": "注入检测",
  "entity": "注入检测",
  "desc": "编辑核对检测规则与目标元素后执行启动检测。",
  "fields": [
    "检测规则",
    "目标元素",
    "检测时刻",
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
    "启动检测",
    "提交确认",
    "撤回记录"
  ],
  "hold": null,
  "actionTargets": {
    "启动检测": "已确认",
    "提交确认": "待确认",
    "撤回记录": "已撤回"
  },
  "metrics": [
    "注入检测总数",
    "待确认注入检测",
    "已确认注入检测"
  ]
}
