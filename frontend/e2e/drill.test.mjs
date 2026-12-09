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

const FIXED_SCRIPT = '固定演示程序-回显版'

function seedTwoEntries(context) {
  return seedWorkerEntries(context, [
    makeWorkerEntry(1, {
      script: FIXED_SCRIPT,
      port: 'port-jia',
      condition: '结束指令关闭消息端口后不再回显',
      artifact: '稿件甲-A001',
      editor: '甲登记编辑',
      remark: '甲的备注（只读）',
    }),
    makeWorkerEntry(2, {
      script: FIXED_SCRIPT,
      port: 'port-yi',
      condition: '结束指令关闭消息端口后不再回显',
      artifact: '稿件乙-B002',
      editor: '乙登记编辑',
      remark: '乙的备注（只读）',
    }),
  ])
}

async function sendTextAndExpectEcho(page, text) {
  await page.getByTestId('drill-text').fill(text)
  await page.getByTestId('drill-send').click()
  const messages = page.getByTestId('drill-msg')
  await expect(messages.last()).toBeVisible({ timeout: 8000 })
  const rows = await messages.allInnerTexts()
  const pair = rows.slice(-2)
  assert.ok(pair[0].includes('发出') && pair[0].includes(text), `发出记录应包含文本：${pair[0]}`)
  assert.ok(pair[1].includes('回显') && pair[1].includes(`回显：${text}`), `应收到真实回显：${pair[1]}`)
  return pair
}

async function getRun(store, entryId) {
  const list = store.byEntry[`worker:${entryId}`] ?? []
  return list[list.length - 1]
}

// 直接对演示程序开一条新连接发消息：结束后的 runId 绝不能再产生成功回显。
async function probeWorkerAfterEnd(page, runId, text) {
  return page.evaluate(
    (target) =>
      new Promise((resolve, reject) => {
        const worker = new SharedWorker('/drill-demo-worker.js?v=1', 'drill-demo')
        const timer = setTimeout(() => reject(new Error('探针超时')), 6000)
        worker.port.start()
        worker.port.onmessage = (event) => {
          if (event.data.type !== 'ready') return
          const port = event.ports[0]
          port.onmessage = (inner) => {
            if (inner.data.type === 'connected') {
              port.postMessage({ type: 'echo', text: target.text, seq: 999001 })
            } else {
              clearTimeout(timer)
              resolve(inner.data)
            }
          }
        }
        worker.port.postMessage({ type: 'connect', runId: target.runId, sessionId: 'probe-after-end', role: 'observer' })
      }),
    { runId, text },
  )
}

async function main() {
  const preview = await startPreview()
  const browser = await launchContext()
  const context = await freshContext(browser)
  await seedTwoEntries(context)
  const setupPage = await openWorkerPage(context)
  await clearDrillRuns(setupPage)
  await setupPage.close()

  try {
    // ===== 两笔登记各启动一次演练，各发一条短文本并取得真实回显 =====
    const pageA = await openWorkerPage(context) // 甲的原控制窗口（交班前打开并保留）
    await openDrillConsole(pageA, 1)
    await startRun(pageA, '原经手人甲')

    const pageB = await openWorkerPage(context) // 乙的窗口，后续也承担接班人操作
    await openDrillConsole(pageB, 2)
    await startRun(pageB, '乙经手人')

    await sendTextAndExpectEcho(pageA, '甲的第一条短文本')
    await sendTextAndExpectEcho(pageB, '乙的第一条短文本')

    let store = await drillState(pageA)
    let runJia = await getRun(store, 1)
    let runYi = await getRun(store, 2)
    assert.equal(runJia.status, '运行中')
    assert.equal(runYi.status, '运行中')
    const jiaOwnerSession = runJia.ownerSession
    const jiaRunId = runJia.id

    // ===== 接班人在另一窗口从甲的登记接受交班 =====
    await openDrillConsole(pageB, 1)
    await pageB.getByTestId('drill-accept-operator').fill('接班人丙')
    await pageB.getByTestId('drill-accept').click()
    await expect(pageB.getByTestId('drill-status')).toContainText('已接班', { timeout: 8000 })
    await expect(pageB.getByTestId('drill-running')).toHaveAttribute('data-owner', 'yes')

    // 原窗口经 storage 事件转为只读，只显示原办理回执
    await expect(pageA.getByTestId('drill-running')).toHaveAttribute('data-owner', 'no', { timeout: 8000 })
    await expect(pageA.getByTestId('drill-observer-box')).toBeVisible()

    store = await drillState(pageA)
    runJia = await getRun(store, 1)
    assert.equal(runJia.currentOperator, '接班人丙')
    assert.notEqual(runJia.ownerSession, jiaOwnerSession)
    assert.equal(runJia.controlEpoch, 2)
    assert.equal(runJia.handovers.length, 1)
    assert.equal(runJia.handovers[0].fromOperator, '原经手人甲')
    assert.equal(runJia.handovers[0].toOperator, '接班人丙')
    // 乙的运行归属不变
    runYi = await getRun(store, 2)
    assert.equal(runYi.currentOperator, '乙经手人')
    assert.equal(runYi.status, '运行中')

    // ===== 原经手人从交班前打开的页面点一次结束（迟到请求，不能停止运行）=====
    await pageA.getByTestId('drill-stale-operator').fill('原经手人甲')
    await pageA.getByTestId('drill-stale-end').click()
    await expect(pageA.getByTestId('drill-status')).toContainText('待处理', { timeout: 8000 })

    store = await drillState(pageA)
    runJia = await getRun(store, 1)
    assert.equal(runJia.status, '运行中', '迟到请求不能直接停止甲的运行')
    const pending = runJia.endRequests.find((request) => request.status === '待处理')
    assert.ok(pending, '应形成一份待处理结束请求')
    assert.equal(pending.requester, '原经手人甲')
    assert.equal(pending.controlEpoch, 1, '请求携带旧窗口的控制权世代')
    const firstRequestId = pending.id

    // 接班人未发出结束指令；同一旧窗重复提交不能产生第二份待办或第二次有效结束
    await pageA.getByTestId('drill-stale-end').click()
    await pageA.waitForTimeout(400)
    store = await drillState(pageA)
    runJia = await getRun(store, 1)
    const pendingCount = runJia.endRequests.filter((request) => request.status === '待处理').length
    assert.equal(pendingCount, 1, '重复提交不能产生第二份待办理记录')
    assert.equal(runJia.status, '运行中', '旧窗重复操作仍不能停止甲')
    runYi = await getRun(store, 2)
    assert.equal(runYi.status, '运行中', '旧窗操作不能停止乙的运行')

    // ===== 接班人在甲实际提交新短文本，仍可收到真实回显 =====
    await expect(pageB.getByTestId('drill-send-box')).toBeVisible()
    await sendTextAndExpectEcho(pageB, '接班人丙的新短文本')

    // ===== 场景一：接班人同意待处理请求，实际确认后才停止甲 =====
    await expect(pageB.getByTestId('drill-pending')).toContainText(firstRequestId)
    await pageB.getByTestId('drill-approve').click()
    await expect(pageB.getByTestId('drill-status')).toContainText('实际停止', { timeout: 8000 })

    store = await drillState(pageB)
    runJia = await getRun(store, 1)
    assert.equal(runJia.status, '已结束')
    assert.equal(runJia.endedBy, '接班人丙')
    assert.ok(runJia.endBasis.includes('同意旧窗口'), `终止依据应写明同意办理：${runJia.endBasis}`)
    const decided = runJia.endRequests.find((request) => request.id === firstRequestId)
    assert.equal(decided.status, '已同意')
    assert.equal(decided.decidedBy, '接班人丙')

    // 结束后甲的程序不再返回新的成功回显（直接探演示程序）
    const probe = await probeWorkerAfterEnd(pageB, jiaRunId, '结束后的试探消息')
    assert.ok(
      probe.type === 'echo-rejected' || probe.type === 'error',
      `结束后不应有成功回显，实际：${JSON.stringify(probe)}`,
    )
    assert.notEqual(probe.type, 'echo')

    // 乙仍可实际完成一条消息（乙的 owner 窗口仍是 pageB）
    await openDrillConsole(pageB, 2)
    await expect(pageB.getByTestId('drill-running')).toHaveAttribute('data-owner', 'yes')
    await sendTextAndExpectEcho(pageB, '乙的第二条短文本')
    // 乙独立结束，归属仍是乙经手人
    await pageB.getByTestId('drill-end-reason').fill('乙正常结束')
    await pageB.getByTestId('drill-end-direct').click()
    await expect(pageB.getByTestId('drill-status')).toContainText('实际停止', { timeout: 8000 })
    store = await drillState(pageB)
    runYi = await getRun(store, 2)
    assert.equal(runYi.status, '已结束')
    assert.equal(runYi.endedBy, '乙经手人')

    // ===== 场景二：甲登记的第二次演练演示「退回」分支 =====
    await openDrillConsole(pageB, 1)
    await expect(pageB.getByTestId('drill-idle')).toBeVisible()
    await startRun(pageB, '原经手人甲二号')

    const pageC = await openWorkerPage(context)
    await openDrillConsole(pageC, 1)
    await pageC.getByTestId('drill-accept-operator').fill('接班人丁')
    await pageC.getByTestId('drill-accept').click()
    await expect(pageC.getByTestId('drill-running')).toHaveAttribute('data-owner', 'yes', { timeout: 8000 })

    // 旧窗口提交迟到结束
    await expect(pageB.getByTestId('drill-observer-box')).toBeVisible()
    await pageB.getByTestId('drill-stale-operator').fill('原经手人甲二号')
    await pageB.getByTestId('drill-stale-end').click()
    await expect(pageB.getByTestId('drill-status')).toContainText('待处理', { timeout: 8000 })

    const storeBefore = await drillState(pageC)
    const secondRun = await getRun(storeBefore, 1)
    const secondPending = secondRun.endRequests.find((request) => request.status === '待处理')

    // 接班人退回：运行继续
    await pageC.getByTestId('drill-reject').click()
    await expect(pageC.getByTestId('drill-status')).toContainText('已退回', { timeout: 8000 })
    let store2 = await drillState(pageC)
    let run2 = await getRun(store2, 1)
    assert.equal(run2.status, '运行中', '退回后演练继续运行')
    assert.equal(
      run2.endRequests.find((request) => request.id === secondPending.id).status,
      '已退回',
    )

    // 退回后由当前接手人发起结束
    await expect(pageC.getByTestId('drill-end-direct')).toBeVisible()
    await pageC.getByTestId('drill-end-reason').fill('退回后接手人主动结束')
    await pageC.getByTestId('drill-end-direct').click()
    await expect(pageC.getByTestId('drill-status')).toContainText('实际停止', { timeout: 8000 })
    store2 = await drillState(pageC)
    run2 = await getRun(store2, 1)
    assert.equal(run2.status, '已结束')
    assert.equal(run2.endedBy, '接班人丁')
    assert.ok(run2.endBasis.includes('直接发起结束'), `终止依据应写明接手人直接结束：${run2.endBasis}`)

    // 已结束运行重复结束不能产生第二次有效结束
    const endCountBefore = run2.history.filter((event) => event.type === '结束').length
    await pageC.getByTestId('drill-end-direct').click().catch(() => undefined)
    await pageC.waitForTimeout(300)
    store2 = await drillState(pageC)
    run2 = await getRun(store2, 1)
    const endCountAfter = run2.history.filter((event) => event.type === '结束').length
    assert.equal(endCountAfter, endCountBefore, '已结束运行不能被第二次有效结束')

    // ===== 重开两个登记和控制台，核对请求、实际结束经手人与两笔独立结果 =====
    const pageReopen = await openWorkerPage(context)
    await openDrillConsole(pageReopen, 1)
    const jiaHistory = pageReopen.getByTestId('drill-run-record')
    await expect(jiaHistory.first()).toBeVisible()
    assert.equal(await jiaHistory.count(), 2, '甲登记应保留两次独立演练结果')
    const jiaText = await pageReopen.getByTestId('drill-history').innerText()
    assert.ok(jiaText.includes('原经手人甲'), '重开后应能查到甲原经手人的请求')
    assert.ok(jiaText.includes('接班人丙'), '重开后应能查到实际结束经手人丙')
    assert.ok(jiaText.includes('接班人丁'), '重开后应能查到第二次演练结束经手人丁')
    assert.ok(jiaText.includes('已同意') && jiaText.includes('已退回'), '两种迟到请求办理结果都应留痕')

    await openDrillConsole(pageReopen, 2)
    const yiText = await pageReopen.getByTestId('drill-history').innerText()
    assert.ok(yiText.includes('乙经手人'), '乙的演练归属应保持独立')
    assert.ok(yiText.includes('乙正常结束'), '乙的结束依据应可查')

    const finalStore = await drillState(pageReopen)
    const jiaRuns = finalStore.byEntry['worker:1']
    const yiRuns = finalStore.byEntry['worker:2']
    assert.equal(jiaRuns.length, 2)
    assert.equal(yiRuns.length, 1)
    assert.ok(jiaRuns.every((run) => run.status === '已结束'))
    assert.ok(yiRuns.every((run) => run.status === '已结束'))
    // 甲两次演练与乙的消息互不串号
    assert.ok(jiaRuns[0].messages.some((message) => message.text === '甲的第一条短文本'))
    assert.ok(jiaRuns[0].messages.some((message) => message.text === '接班人丙的新短文本'))
    assert.ok(yiRuns[0].messages.some((message) => message.text === '乙的第二条短文本'))
    // 甲第一次演练的迟到请求与第二次演练的退回请求各自独立
    assert.equal(jiaRuns[0].endRequests.filter((request) => request.status === '已同意').length, 1)
    assert.equal(jiaRuns[1].endRequests.filter((request) => request.status === '已退回').length, 1)

    console.log('\n交班/迟到结束演练全部通过：')
    console.log('  - 两笔同名脚本登记各自取得真实回显，运行相互独立')
    console.log('  - 交班后权限转移、原窗口只读，乙的归属不变')
    console.log('  - 迟到结束形成待处理请求且不停止运行，重复提交幂等')
    console.log('  - 同意分支与退回+直接结束分支均留下真实终止依据')
    console.log('  - 结束后演示程序不再产生成功回显，乙仍可独立完成消息')
    console.log('  - 重开控制台可核对原经手人请求、实际结束经手人与全部回执')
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
