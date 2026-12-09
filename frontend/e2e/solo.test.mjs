import assert from 'node:assert/strict'
import {
  clearDrillRuns,
  drillState,
  expect,
  freshContext,
  launchContext,
  makeWorkerEntry,
  openDrillConsole,
  openWorkerPage,
  seedWorkerEntries,
  startPreview,
  startRun,
  stopPreview,
} from './helpers.mjs'

// 单人普通办理（无交班）：启动 → 真实回显 → 直接结束 → 重开核对回执。
// 作为双窗口交班场景的对照，确认单人路径的回显、结束结果与回执同样完整真实。
async function main() {
  const preview = await startPreview()
  const browser = await launchContext()
  const context = await freshContext(browser)
  await seedWorkerEntries(context, [
    makeWorkerEntry(1, {
      script: '固定演示程序-回显版',
      port: 'port-solo',
      condition: '结束指令关闭消息端口后不再回显',
      artifact: '稿件单-S001',
      editor: '单人编辑',
      remark: '单人演练备注（只读）',
    }),
  ])
  const setupPage = await openWorkerPage(context)
  await clearDrillRuns(setupPage)
  await setupPage.close()

  try {
    const page = await openWorkerPage(context)
    await openDrillConsole(page, 1)
    await startRun(page, '独立经办人')

    // 全程只有一个窗口持有操作权限
    await expect(page.getByTestId('drill-running')).toHaveAttribute('data-owner', 'yes')

    // 提交一条短文本，收到真实回显
    await page.getByTestId('drill-text').fill('单人短文本')
    await page.getByTestId('drill-send').click()
    await expect(page.getByTestId('drill-msg').last()).toBeVisible({ timeout: 8000 })
    const messages = await page.getByTestId('drill-msg').allInnerTexts()
    assert.ok(messages.some((line) => line.includes('回显：单人短文本')), '单人办理也应收到真实回显')

    let store = await drillState(page)
    let run = store.byEntry['worker:1'].slice(-1)[0]
    assert.equal(run.status, '运行中')
    assert.equal(run.handovers.length, 0, '单人办理不应有交班记录')
    assert.equal(run.endRequests.length, 0, '单人办理不应有迟到结束请求')
    assert.equal(run.currentOperator, '独立经办人')
    assert.equal(run.controlEpoch, 1, '无交班时控制权世代保持为 1')

    // 无待处理请求，由当前经办人直接结束
    await expect(page.getByTestId('drill-end-direct')).toBeVisible()
    await page.getByTestId('drill-end-reason').fill('单人普通办理结束')
    await page.getByTestId('drill-end-direct').click()
    await expect(page.getByTestId('drill-status')).toContainText('实际停止', { timeout: 8000 })

    store = await drillState(page)
    run = store.byEntry['worker:1'].slice(-1)[0]
    assert.equal(run.status, '已结束')
    assert.equal(run.endedBy, '独立经办人')
    assert.equal(run.startedBy, '独立经办人', '启动人与结束人应为同一经办人')
    assert.ok(run.endBasis.includes('直接发起结束'), `终止依据：${run.endBasis}`)
    assert.equal(run.history.filter((event) => event.type === '结束').length, 1)

    // 结束后再发消息不能产生成功回显（界面已无发送框）
    assert.equal(await page.getByTestId('drill-send-box').count(), 0, '结束后不应再显示发送入口')

    // 重开登记与控制台，核对回执完整
    const reopen = await openWorkerPage(context)
    await openDrillConsole(reopen, 1)
    await expect(reopen.getByTestId('drill-run-record')).toBeVisible()
    const historyText = await reopen.getByTestId('drill-history').innerText()
    assert.ok(historyText.includes('独立经办人'), '重开后应能查到经办人')
    assert.ok(historyText.includes('单人普通办理结束'), '重开后应能查到结束说明')
    const reopenedStore = await drillState(reopen)
    const reopenedRun = reopenedStore.byEntry['worker:1'][0]
    assert.equal(reopenedRun.status, '已结束')
    assert.ok(reopenedRun.messages.some((message) => message.text === '回显：单人短文本'), '回显回执应持久化')
    assert.ok(reopenedRun.messages.some((message) => message.direction === '发出'))
    assert.ok(reopenedRun.messages.some((message) => message.direction === '回显'))

    console.log('\n单人普通办理对照通过：')
    console.log('  - 单窗口启动即取得操作权限，真实回显与双窗口交班场景一致')
    console.log('  - 无交班、无迟到请求，经办人直接结束并留下真实终止依据')
    console.log('  - 重开后回执（发出/回显/结束/经手人）完整可查')
  } finally {
    await context.close()
    await browser.close()
    stopPreview(preview)
  }
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})
