import type { EntryRow } from '../types'

// worker 模块的示例数据：仅在打开该模块且本地无存档时按需加载。
export const rows: EntryRow[] = [
  {
    "id": 1,
    "status": "草稿",
    "pending": true,
    "abnormal": false,
    "Worker脚本": "Worker审查样例1",
    "消息端口": "Worker审查样例1",
    "终止条件": "Worker审查样例1",
    "稿件标识": "Worker审查样例1",
    "经手编辑": "Worker审查样例1",
    "登记日期": "2026-09-01",
    "备注": "Worker审查样例1"
  },
  {
    "id": 2,
    "status": "待确认",
    "pending": true,
    "abnormal": true,
    "Worker脚本": "Worker审查样例2",
    "消息端口": "Worker审查样例2",
    "终止条件": "Worker审查样例2",
    "稿件标识": "Worker审查样例2",
    "经手编辑": "Worker审查样例2",
    "登记日期": "2026-09-02",
    "备注": "Worker审查样例2"
  },
  {
    "id": 3,
    "status": "已确认",
    "pending": false,
    "abnormal": false,
    "Worker脚本": "Worker审查样例3",
    "消息端口": "Worker审查样例3",
    "终止条件": "Worker审查样例3",
    "稿件标识": "Worker审查样例3",
    "经手编辑": "Worker审查样例3",
    "登记日期": "2026-09-03",
    "备注": "Worker审查样例3"
  }
]
