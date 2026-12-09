import assert from 'node:assert/strict'
import {
  BASE_URL,
  drillState,
  entriesState,
  freshContext,
  launchContext,
  makeWorkerEntry,
  readMeter,
  resetMeter,
  seedWorkerEntries,
  startPreview,
  stopPreview,
} from './helpers.mjs'

const BUDGET = 46800
const FIXED_SCRIPT = '固定演示程序-回显版'

function buildRows(count) {
  const rows = []
  for (let i = 1; i <= count; i += 1) {
    rows.push(
      makeWorkerEntry(i, {
        script: FIXED_SCRIPT,
        port: `port-${String(i).padStart(3, '0')}`,
        condition: '收到结束指令并关闭消息端口',
        artifact: `稿件-${String(i).padStart(3, '0')}`,
        editor: `编辑${i}`,
        remark: `第 ${i} 条登记`,
      }),
    )
  }
  return rows
}

async function measureCase(browser, count, sessionName) {
  const context = await freshContext(browser)
  await seedWorkerEntries(context, buildRows(count))
  await resetMeter(sessionName)
  await context.setExtraHTTPHeaders({ 'x-meter-session': sessionName })
  const page = await context.newPage()
  const jsRequests = []
  page.on('request', (request) => {
    if (request.resourceType() === 'script') jsRequests.push(request.url())
  })
  await page.goto(`${BASE_URL}/worker`, { waitUntil: 'domcontentloaded' })
  // 到「查询」按钮可用为止，且绝不点击「本机演练」
  const queryButton = page.getByTestId('query')
  await queryButton.waitFor({ state: 'visible', timeout: 8000 })
  assert.equal(await queryButton.isEnabled(), true, '查询按钮应可用')
  // 等一拍，确认懒加载块没有被预取
  await page.waitForTimeout(600)
  const consoleExists = await page.getByTestId('drill-console').count()
  assert.equal(consoleExists, 0, '未启动演练时控制台不应挂载')
  const meter = await readMeter(sessionName)
  const persisted = await entriesState(page)
  assert.equal(persisted.worker.length, count, `应保留 ${count} 条登记`)
  const drill = await drillState(page)
  assert.deepEqual(drill.byEntry, {}, '挑战期间不应产生任何演练记录')
  await context.close()
  return { meter, jsRequests }
}

async function main() {
  const preview = await startPreview()
  const browser = await launchContext()
  try {
    for (const count of [3, 540]) {
      const session = `budget-${count}`
      const { meter, jsRequests } = await measureCase(browser, count, session)
      console.log(`\n[预算挑战] ${count} 条登记`)
      console.log('  收到的 JS 文件：')
      for (const file of meter.jsFiles) {
        console.log(`    ${String(file.gzipBytes).padStart(7)} B  ${file.path}`)
      }
      console.log(`  累计 gzip JavaScript：${meter.js} B（预算 ${BUDGET} B）`)
      console.log(`  JS 请求数：${jsRequests.length}`)
      assert.ok(
        meter.js <= BUDGET,
        `${count} 条登记场景收到 ${meter.js} B JavaScript，超出 ${BUDGET} B 预算`,
      )
      assert.ok(
        !meter.jsFiles.some((file) => file.path.includes('console-')),
        '演练控制台块在启动前不应被下载',
      )
      assert.ok(
        !meter.jsFiles.some((file) => file.path.includes('drill-demo-worker')),
        '演示程序在启动前不应被下载',
      )
    }
    console.log('\n预算挑战通过：两个场景均未超过 46800 B，且演练相关资源零下载。')
  } finally {
    await browser.close()
    stopPreview(preview)
  }
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})
