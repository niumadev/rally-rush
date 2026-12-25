import { spawn, execFileSync } from 'node:child_process'
import { once } from 'node:events'
import { mkdtempSync, mkdirSync, symlinkSync, rmSync } from 'node:fs'
import { resolve } from 'node:path'
import assert from 'node:assert/strict'
import { chromium } from 'playwright'
import WebSocket from 'ws'

mkdirSync('.artifacts', { recursive: true })
const cwd = mkdtempSync(resolve('.artifacts/panel-'))
symlinkSync(resolve(process.env.TEST_DIST || 'dist'), cwd + '/dist')
const children = []
const sockets = []
async function start(script) {
  const p = spawn(process.execPath, [resolve(script)], {
    cwd,
    env: { ...process.env, PORT: '0', RALLY_MONITOR: '1' },
    stdio: ['ignore', 'pipe', 'inherit'],
  })
  children.push(p)
  return String((await once(p.stdout, 'data', { signal: AbortSignal.timeout(10000) }))[0]).trim()
}
let browser
try {
  await start('monitor/server.js')
  const origin = (await start('server/start.js')).split(' ').pop()
  const key = execFileSync(process.execPath, [resolve('monitor/server.js'), '--key'], {
    cwd,
    encoding: 'utf8',
  }).trim()
  const url = origin + '/monitor/'
  for (const path of ['key', 'ingest', 'monitor/key', 'monitor/ingest']) {
    assert.equal((await fetch(origin + '/' + path)).status, 404)
  }
  assert.equal((await fetch(url + 'data')).status, 401)
  assert.equal((await fetch(url + 'data', { headers: { Authorization: 'Bearer wrong' } })).status, 401)
  const join = async (id, expected = 'seat') => {
    const ws = new WebSocket(origin + '/play' + (id ? '?room=' + id : ''), { origin })
    const msg = JSON.parse((await once(ws, 'message'))[0])
    assert.equal(msg.type, expected)
    if (msg.type === 'seat') sockets.push(ws)
    return { id: msg.id, send: (type, fields = {}) => ws.send(JSON.stringify({ type, ...fields })) }
  }
  const a = await join()
  a.send('ping', { at: 10, entryMs: 125 })
  const b = await join(a.id)
  b.send('ping', { at: 12, entryMs: 410 })
  a.send('direct')
  b.send('direct')
  setTimeout(() => {
    a.send('latency', { mode: 'direct', ms: 29, sample: 27, jitter: 4 })
    b.send('latency', { mode: 'direct', ms: 38, sample: 45, jitter: 8 })
  }, 120)
  const other = await join(),
    guest = await join(other.id)
  guest.send('fallback', { code: 'timeout' })
  await join()
  await join(a.id, 'closed')
  await join('a'.repeat(24), 'closed')
  browser = await chromium.launch()
  const p = await browser.newPage({ viewport: { width: 1280, height: 910 } })
  const errors = []
  p.on('pageerror', (e) => errors.push(e.message))
  await p.goto(url + '#' + key)
  await p.waitForFunction(() => document.querySelector('#rows').textContent.includes('38 ms'))
  assert.equal(p.url(), url)
  assert.match(await p.locator('#rows').innerText(), /38 ms \/ 8 ms/)
  assert.match(await p.locator('#paths').innerText(), /45 ms/)
  assert.deepEqual(await p.locator('#entries td').allTextContents(), [
    '建房',
    '1',
    '125 ms',
    '125 ms',
    '入房',
    '1',
    '410 ms',
    '410 ms',
  ])
  assert.match(await p.locator('#causes').innerText(), /协商超时/)
  assert.match(await p.locator('#denied').innerText(), /邀请失效 1 · 房间已满 1/)
  assert.equal(await p.locator('#rate').textContent(), '50%')
  assert.equal(await p.locator('#players').textContent(), '5')
  assert.ok(!(await p.locator('body').textContent()).includes(a.id))
  await p.evaluate(() => document.fonts.ready)
  await p.screenshot({ path: '.artifacts/panel.png', fullPage: true })
  await p.locator('#filter').selectOption('direct')
  assert.equal(await p.locator('#rows tr').count(), 1)
  await p.locator('#freeze').click()
  b.send('fallback')
  await p.locator('#freeze').click()
  await p.waitForFunction(() => document.querySelector('#direct').textContent === '0')
  assert.equal(await p.locator('#rate').textContent(), '50%')
  await p.setViewportSize({ width: 375, height: 800 })
  await p.locator('#filter').selectOption('all')
  assert.ok(await p.evaluate(() => document.body.scrollWidth <= innerWidth))
  await p.locator('#logout').click()
  await p.waitForSelector('#gate')
  assert.deepEqual(errors, [])
  children[0].kill()
  await once(children[0], 'exit')
  assert.equal((await fetch(url + 'data')).status, 503)
  await new Promise((done) => setTimeout(done, 2200))
  assert.equal((await fetch(origin)).status, 200)
  assert.ok(sockets.every((s) => s.readyState === WebSocket.OPEN))
  console.log(
    'Isolated monitor: auth, live stats, fallback, filters, mobile, logout, independent failure passed',
  )
} finally {
  for (const ws of sockets) ws.terminate()
  await browser?.close()
  for (const p of children) if (p.exitCode == null && !p.killed) p.kill()
  rmSync(cwd, { recursive: true, force: true })
}
