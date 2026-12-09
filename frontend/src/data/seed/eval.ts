import type { EntryRow } from '../types'

// eval 模块的示例数据：仅在打开该模块且本地无存档时按需加载。
export const rows: EntryRow[] = [
  {
    "id": 1,
    "status": "草稿",
    "pending": true,
    "abnormal": false,
    "调用来源": "eval追踪样例1",
    "参数预览": "eval追踪样例1",
    "异常处理": "eval追踪样例1",
    "稿件标识": "eval追踪样例1",
    "经手编辑": "eval追踪样例1",
    "登记日期": "2026-09-01",
    "备注": "eval追踪样例1"
  },
  {
    "id": 2,
    "status": "待确认",
    "pending": true,
    "abnormal": true,
    "调用来源": "eval追踪样例2",
    "参数预览": "eval追踪样例2",
    "异常处理": "eval追踪样例2",
    "稿件标识": "eval追踪样例2",
    "经手编辑": "eval追踪样例2",
    "登记日期": "2026-09-02",
    "备注": "eval追踪样例2"
  },
  {
    "id": 3,
    "status": "已确认",
    "pending": false,
    "abnormal": false,
    "调用来源": "eval追踪样例3",
    "参数预览": "eval追踪样例3",
    "异常处理": "eval追踪样例3",
    "稿件标识": "eval追踪样例3",
    "经手编辑": "eval追踪样例3",
    "登记日期": "2026-09-03",
    "备注": "eval追踪样例3"
  }
]
