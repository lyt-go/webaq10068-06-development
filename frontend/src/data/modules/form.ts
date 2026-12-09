import type { ModuleMeta } from '../types'

// 表单提交模块元数据：按模块独立成块，进入对应路由时才下载。
export const meta: ModuleMeta = {
  "key": "form",
  "name": "表单提交",
  "entity": "表单提交",
  "desc": "编辑核对表单编号与提交目标后执行确认提交。",
  "fields": [
    "表单编号",
    "提交目标",
    "字段加密",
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
    "确认提交",
    "提交确认",
    "撤回记录"
  ],
  "hold": null,
  "actionTargets": {
    "确认提交": "已确认",
    "提交确认": "待确认",
    "撤回记录": "已撤回"
  },
  "metrics": [
    "表单提交总数",
    "待确认表单提交",
    "已确认表单提交"
  ]
}
