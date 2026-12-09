import type { EntryRow } from '../types'

// cookie 模块的示例数据：仅在打开该模块且本地无存档时按需加载。
export const rows: EntryRow[] = [
  {
    "id": 1,
    "status": "草稿",
    "pending": true,
    "abnormal": false,
    "站点范围": "Cookie策略样例1",
    "跨站行为": "Cookie策略样例1",
    "安全标记": "Cookie策略样例1",
    "稿件标识": "Cookie策略样例1",
    "经手编辑": "Cookie策略样例1",
    "登记日期": "2026-09-01",
    "备注": "Cookie策略样例1"
  },
  {
    "id": 2,
    "status": "待确认",
    "pending": true,
    "abnormal": true,
    "站点范围": "Cookie策略样例2",
    "跨站行为": "Cookie策略样例2",
    "安全标记": "Cookie策略样例2",
    "稿件标识": "Cookie策略样例2",
    "经手编辑": "Cookie策略样例2",
    "登记日期": "2026-09-02",
    "备注": "Cookie策略样例2"
  },
  {
    "id": 3,
    "status": "已确认",
    "pending": false,
    "abnormal": false,
    "站点范围": "Cookie策略样例3",
    "跨站行为": "Cookie策略样例3",
    "安全标记": "Cookie策略样例3",
    "稿件标识": "Cookie策略样例3",
    "经手编辑": "Cookie策略样例3",
    "登记日期": "2026-09-03",
    "备注": "Cookie策略样例3"
  }
]
