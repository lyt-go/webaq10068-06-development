// gzip 生产预览：对 dist 里的文本资源按 .gz 预压缩响应，Cache-Control: no-store 模拟停用缓存。
// 同时统计每个会话实际收到的 JS 字节（gzip 传输字节），供 46800 B 预算挑战核对。
import { createGzip } from 'node:zlib'
import { createReadStream, existsSync, statSync } from 'node:fs'
import { extname, join, normalize } from 'node:path'
import { createServer } from 'node:http'

const ROOT = join(new URL('..', import.meta.url).pathname, 'dist')
const PORT = Number(process.env.PORT ?? 4173)
const TEXT = new Set(['.js', '.css', '.html', '.json', '.svg', '.txt', '.map'])
const MIME = {
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.html': 'text/html; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
}

const meters = new Map()

export function resetMeter(session = 'default') {
  meters.set(session, { js: 0, jsFiles: [], other: 0, requests: 0 })
}

export function readMeter(session = 'default') {
  return meters.get(session) ?? { js: 0, jsFiles: [], other: 0, requests: 0 }
}

function resolveFile(urlPath) {
  const clean = normalize(decodeURIComponent(urlPath.split('?')[ 0])).replace(/^(\.\.[/\\])+/, '')
  let filePath = join(ROOT, clean)
  if (existsSync(filePath) && statSync(filePath).isDirectory()) {
    filePath = join(filePath, 'index.html')
  }
  if (!existsSync(filePath)) {
    // SPA history fallback
    filePath = join(ROOT, 'index.html')
  }
  return filePath
}

const server = createServer((req, res) => {
  const url = req.url ?? '/'
  const session = String(req.headers['x-meter-session'] ?? 'default')
  if (url === '/__meter/reset') {
    resetMeter(session)
    res.writeHead(204)
    res.end()
    return
  }
  if (url === '/__meter/read') {
    res.writeHead(200, { 'content-type': 'application/json' })
    res.end(JSON.stringify(readMeter(session)))
    return
  }
  const filePath = resolveFile(url)
  const ext = extname(filePath).toLowerCase()
  const meter = meters.get(session) ?? { js: 0, jsFiles: [], other: 0, requests: 0 }
  meters.set(session, meter)
  meter.requests += 1
  const base = {
    'cache-control': 'no-store, no-cache, must-revalidate',
    'content-type': MIME[ext] ?? 'application/octet-stream',
  }
  if (TEXT.has(ext) && req.headers['accept-encoding']?.includes('gzip')) {
    // 流式 gzip，响应字节即真实传输字节
    res.writeHead(200, { ...base, 'content-encoding': 'gzip', vary: 'accept-encoding' })
    const gzip = createGzip({ level: 9 })
    let bytes = 0
    gzip.on('data', (chunk) => {
      bytes += chunk.length
      res.write(chunk)
    })
    gzip.on('end', () => {
      if (ext === '.js') {
        meter.js += bytes
        meter.jsFiles.push({ path: url, gzipBytes: bytes })
      } else {
        meter.other += bytes
      }
      res.end()
    })
    createReadStream(filePath).pipe(gzip)
    return
  }
  res.writeHead(200, base)
  const stream = createReadStream(filePath)
  stream.on('data', (chunk) => {
    if (ext === '.js') meter.other += chunk.length
    res.write(chunk)
  })
  stream.on('end', () => res.end())
})

server.listen(PORT, '127.0.0.1', () => {
  console.log(`gzip preview (no-store) on http://127.0.0.1:${PORT}`)
})
