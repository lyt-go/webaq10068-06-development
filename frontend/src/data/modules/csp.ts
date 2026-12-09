import type { ModuleMeta } from '../types'

// CSP策略模块元数据：按模块独立成块，进入对应路由时才下载。
export const meta: ModuleMeta = {
  "key": "csp",
  "name": "CSP策略",
  "entity": "CSP策略",
  "desc": "编辑核对策略名称与报告端点后执行部署策略。",
  "fields": [
    "策略名称",
    "允许来源",
    "报告端点",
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
    "部署策略",
    "提交确认",
    "撤回记录"
  ],
  "hold": null,
  "actionTargets": {
    "部署策略": "已确认",
    "提交确认": "待确认",
    "撤回记录": "已撤回"
  },
  "metrics": [
    "CSP策略总数",
    "待确认CSP策略",
    "已确认CSP策略"
  ]
}
