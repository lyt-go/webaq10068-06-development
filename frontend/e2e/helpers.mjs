import { spawn } from 'node:child_process'
import { chromium } from '/usr/local/lib/node_modules/playwright/index.mjs'
import { expect } from '/usr/local/lib/node_modules/playwright/test.mjs'

export { expect }

export const PREVIEW_PORT = 4173
export const BASE_URL = `http://127.0.0.1:${PREVIEW_PORT}`
export const CHROME_PATH = '/opt/s11-playwright-browsers/chromium-1194/chrome-linux/chrome'

const ENTRIES_KEY = 'script-guard-desk:entries'
export const DRILL_KEY = 'script-guard-desk:drill-runs'

export function startPreview() {
  const child = spawn(process.execPath, ['tools/gzip-preview.mjs'], {
    cwd: new URL('..', import.meta.url).pathname,
    stdio: ['ignore', 'pipe', 'inherit'],
    env: { ...process.env, PORT: String(PREVIEW_PORT) },
  })
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('preview server start timeout')), 8000)
    child.stdout.on('data', (chunk) => {
      if (String(chunk).includes('gzip preview')) {
        clearTimeout(timer)
        resolve(child)
      }
    })
    child.on('exit', (code) => reject(new Error(`preview exited early: ${code}`)))
  })
}

export function stopPreview(child) {
  child.kill('SIGTERM')
}

export function launchContext(options = {}) {
  return chromium.launch({
    headless: true,
    executablePath: CHROME_PATH,
    // 停用浏览器缓存，并使用临时用户目录，保证每次都是全新存档。
    args: ['--disable-http-cache', '--no-sandbox', '--disable-dev-shm-usage'],
    ...options,
  })
}

export async function freshContext(browser) {
  const context = await browser.newContext({
    bypassCSP: false,
    serviceWorkers: 'allow',
  })
  await context.setExtraHTTPHeaders({ 'x-meter-session': 'challenge' })
  // 缓存停用由 --disable-http-cache 启动参数与预览服务器的 no-store 响应头保证，
  // 不再改写请求头，避免干扰 SharedWorker 抓取演示程序脚本。
  return context
}

// 直接预置 Worker 审查登记（两笔不同稿件、脚本同名），绕过界面登记步骤。
export async function seedWorkerEntries(context, rows) {
  await context.addInitScript(
    ([key, payload]) => {
      // about:blank 初始文档会拒绝 storage，忽略该文档；真实导航后仍会执行并成功播种。
      try {
        window.localStorage.setItem(key, JSON.stringify(payload))
      } catch {
        /* 初始空白文档，跳过 */
      }
    },
    [
      ENTRIES_KEY,
      { worker: rows },
    ],
  )
}

export function makeWorkerEntry(id, draft) {
  return {
    id,
    status: '已确认',
    pending: false,
    abnormal: false,
    Worker脚本: draft.script,
    消息端口: draft.port,
    终止条件: draft.condition,
    稿件标识: draft.artifact,
    经手编辑: draft.editor,
    登记日期: '2026-12-01',
    备注: draft.remark ?? '',
  }
}

export async function readMeter(session = 'challenge') {
  const response = await fetch(`http://127.0.0.1:${PREVIEW_PORT}/__meter/read`, {
    headers: { 'x-meter-session': session },
  })
  return response.json()
}

export async function resetMeter(session = 'challenge') {
  await fetch(`http://127.0.0.1:${PREVIEW_PORT}/__meter/reset`, {
    method: 'POST',
    headers: { 'x-meter-session': session },
  })
}

export async function drillState(page) {
  return page.evaluate((key) => {
    const raw = window.localStorage.getItem(key)
    if (!raw) return { byEntry: {} }
    const parsed = JSON.parse(raw)
    // 新结构为信封 { origin, versions, store: { byEntry } }，兼容旧的裸 { byEntry }
    return parsed.store ?? parsed
  }, DRILL_KEY)
}

export async function entriesState(page) {
  return page.evaluate((key) => JSON.parse(window.localStorage.getItem(key) ?? '{}'), ENTRIES_KEY)
}

export async function clearDrillRuns(page) {
  // 只在指定页面清一次：不能用 addInitScript，否则每个新文档都会删除共享存储里的演练数据。
  await page.evaluate((key) => window.localStorage.removeItem(key), DRILL_KEY)
}

export async function openWorkerPage(context) {
  const page = await context.newPage()
  await page.goto(`${BASE_URL}/worker`, { waitUntil: 'domcontentloaded' })
  await page.getByTestId('query').waitFor({ state: 'visible' })
  await page.waitForTimeout(200)
  return page
}

export async function openDrillConsole(page, entryId) {
  await page.getByTestId(`open-drill-${entryId}`).click()
  await page.getByTestId('drill-console').waitFor({ state: 'visible' })
}

export async function startRun(page, operator) {
  await page.getByTestId('drill-operator').fill(operator)
  await page.getByTestId('drill-start').click()
  await page.getByTestId('drill-running').waitFor({ state: 'visible' })
  await expectStatusContains(page, '演示程序已启动')
}

export async function expectStatusContains(page, text) {
  await expect(page.getByTestId('drill-status')).toContainText(text, { timeout: 8000 })
}
