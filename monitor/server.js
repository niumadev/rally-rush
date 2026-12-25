import { createServer, get } from 'node:http'
import { readFileSync, chmodSync, mkdirSync, existsSync } from 'node:fs'
import { randomBytes } from 'node:crypto'
import { monitorSocket as socketPath } from '../server/telemetry.js'

if (process.argv.includes('--key')) {
  get({ socketPath, path: '/key' }, (res) => res.pipe(process.stdout)).on('error', () => {
    console.error('监控服务尚未启动')
    process.exitCode = 1
  })
} else start()

function start() {
  // During an in-place upgrade the local supervisor can pass the previous
  // key through an anonymous pipe, without persisting it or logging argv.
  const key = process.argv.includes('--key-stdin')
    ? readFileSync(0, 'utf8').trim()
    : randomBytes(24).toString('hex')
  if (!/^[a-f0-9]{48}$/.test(key)) throw Error('只读密钥格式无效')
  const pages = new Map([
    ['/monitor/', ['text/html', 'index.html']],
    ['/monitor/ui.js', ['text/javascript', 'ui.js']],
    ['/monitor/ui.css', ['text/css', 'ui.css']],
  ])
  for (const item of pages.values()) item[1] = readFileSync(new URL(item[1], import.meta.url))
  // Old hashed assets may still be serving open tabs after an upgrade.
  const css = readFileSync('dist/index.html', 'utf8').match(/href="\/assets\/([\w-]+\.css)"/)?.[1]
  if (css) {
    const fonts = readFileSync('dist/assets/' + css, 'utf8').match(/@font-face\{[^}]+\}/g) || []
    pages.get('/monitor/ui.css')[1] = fonts.join('') + pages.get('/monitor/ui.css')[1]
  }
  let snapshot = null,
    history = [],
    lastSample = 0
  const server = createServer((req, res) => {
    res.setHeader('Cache-Control', 'no-store')
    res.setHeader('Referrer-Policy', 'no-referrer')
    res.setHeader('X-Content-Type-Options', 'nosniff')
    res.setHeader(
      'Content-Security-Policy',
      "default-src 'none'; connect-src 'self'; style-src 'self'; script-src 'self'; img-src 'self'; font-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'",
    )
    if (req.url === '/key') return res.end(key + '\n')
    if (req.method === 'POST' && req.url === '/ingest') {
      let body = ''
      req.on('data', (chunk) => {
        body += chunk
        if (body.length > 65536) req.destroy()
      })
      req.on('end', () => {
        try {
          const next = JSON.parse(body)
          if (!Array.isArray(next.rooms) || !Number.isFinite(next.at)) throw Error()
          if (snapshot?.session !== next.session) {
            history = []
            lastSample = 0
          }
          if (next.at - lastSample >= 9500) {
            history.push({
              at: next.at,
              rooms: next.rooms.length,
              direct: next.rooms.filter((r) => r.mode === 'direct').length,
            })
            lastSample = next.at
            history = history.filter((p) => p.at >= next.at - 900000).slice(-91)
          }
          snapshot = next
          res.writeHead(204).end()
        } catch {
          res.writeHead(400).end()
        }
      })
      return
    }
    if (req.url === '/monitor/data') {
      if (req.headers.authorization !== 'Bearer ' + key) return res.writeHead(401).end()
      res.setHeader('Content-Type', 'application/json')
      return res.end(JSON.stringify({ snapshot, history, now: Date.now() }))
    }
    const page = pages.get(req.url)
    if (!page) return res.writeHead(404).end()
    res.setHeader('Content-Type', page[0] + '; charset=utf-8')
    res.end(page[1])
  })
  mkdirSync('.artifacts', { recursive: true })
  if (existsSync(socketPath)) throw Error('监控套接字已存在，请先检查现有服务')
  server.listen(socketPath, () => {
    chmodSync(socketPath, 0o600)
    console.log('Rally Rush monitor ready')
  })
  for (const signal of ['SIGTERM', 'SIGINT']) process.on(signal, () => server.close())
}
