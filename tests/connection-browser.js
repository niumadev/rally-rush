import assert from 'node:assert/strict'
import { chromium } from 'playwright'
import { createServer } from 'vite'

const app = process.env.GAME_URL
  ? null
  : await createServer({ server: { host: '127.0.0.1', port: 0, hmr: false } })
await app?.listen()
const url = process.env.GAME_URL || app.resolvedUrls.local[0]
const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] })
try {
  const p = await browser.newPage({ viewport: { width: 960, height: 600 } })
  const errors = []
  p.on('pageerror', (e) => errors.push(e.message))
  await p.clock.install({ time: new Date('2026-01-01T00:00:00Z') })
  await p.clock.pauseAt(new Date('2026-01-01T00:00:10Z'))
  // Delay seat delivery without connecting to a real room or sleeping.
  await p.addInitScript(() => {
    const Native = window.WebSocket
    window.connections = []
    window.WebSocket = class extends Native {
      constructor(address, ...args) {
        if (new URL(address, location.href).pathname !== '/play') return new Native(address, ...args)
        const ws = {
          url: String(address),
          readyState: Native.OPEN,
          sent: [],
          send(raw) {
            this.sent.push(JSON.parse(raw))
          },
          close() {
            this.readyState = Native.CLOSED
          },
          seat(seat) {
            this.onmessage?.({
              data: JSON.stringify({
                type: 'seat',
                id: 'e'.repeat(24),
                seat,
                format: 'quick',
                surface: 'hard',
                lighting: 'day',
              }),
            })
          },
        }
        window.connections.push(ws)
        return ws
      }
    }
  })
  const time = (ms) => p.clock.fastForward(ms)
  const click = (sel) => p.locator(sel).evaluate((b) => b.click())
  const notice = () => p.locator('#notice').innerText()
  const snap = async (name) => {
    if (process.env.SCREENSHOTS) await p.screenshot({ path: process.env.SCREENSHOTS + '/' + name + '.png' })
  }
  async function load(href) {
    await p.goto(href)
    for (let i = 0; i < 3; i++) await time(40)
    assert.ok(await p.locator('#loading').isHidden())
  }
  await load(url)
  await snap('desktop')
  await click('#online')
  assert.match(await notice(), /正在创建/)
  await time(2999)
  assert.match(await notice(), /正在创建/)
  await time(1)
  assert.match(await notice(), /时间稍长/)
  await time(4999)
  assert.ok(await p.locator('#continue').isHidden())
  await time(1)
  assert.equal(await p.locator('#continue').innerText(), '重新连接')
  await snap('slow')
  await click('#continue')
  assert.deepEqual(await p.evaluate(() => connections.map((c) => c.readyState)), [3, 1])
  assert.ok(await p.locator('#continue').isHidden())
  await time(350)
  await p.evaluate(() => connections[1].seat(0))
  await time(20000)
  assert.ok(await p.locator('#invite').isVisible())
  assert.deepEqual(
    await p.evaluate(() => connections[1].sent.filter((m) => m.entryMs != null).map((m) => m.entryMs)),
    [350],
  )
  await click('#leave')
  await click('#online')
  await time(2000)
  await click('#leave')
  await time(16000)
  assert.ok(await p.locator('#modal').isHidden())
  console.log('3/8s thresholds, retry cleanup, host waiting and cancellation passed')
  const invite = url + '?court=hard-day#room=' + 'e'.repeat(24)
  await load(invite)
  assert.match(await notice(), /正在加入/)
  await time(15000)
  assert.match(await notice(), /连接房间超时/)
  assert.equal(p.url(), invite)
  await click('#continue')
  await time(8000)
  assert.ok(await p.locator('#continue').isVisible())
  await click('#continue')
  assert.equal(await p.evaluate(() => new Set(connections.map((c) => c.url)).size), 1)
  await time(8200)
  await p.evaluate(() => connections[2].seat(1))
  assert.equal(await p.evaluate(() => connections[2].sent[0].entryMs), 8200)
  assert.ok(await p.locator('#continue').isHidden())
  await time(11000)
  assert.match(await notice(), /正在同步/)
  await time(1000)
  assert.match(await notice(), /未收到比赛数据/)
  assert.ok(await p.locator('#continue').isHidden())
  assert.deepEqual(errors, [])
  console.log('Guest timeout, reuse invite, late seat and separate first frame timeout passed')
} finally {
  await browser.close()
  await app?.close()
}
