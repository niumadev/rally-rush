import assert from 'node:assert/strict'
import { chromium } from 'playwright'
import { createServer } from 'vite'
const app = await createServer({ server: { host: '127.0.0.1', port: 0, hmr: false } })
await app.listen()
const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] })
const errors = []
async function play(mobile) {
  const p = await browser.newPage(
    mobile
      ? { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }
      : { viewport: { width: 1200, height: 760 } },
  )
  p.on('pageerror', (e) => {
    console.error(e)
    errors.push(e)
  })
  await p.clock.install({ time: new Date('2026-01-01T00:00:00Z') })
  await p.clock.pauseAt(new Date('2026-01-01T00:00:10Z'))
  const frame = async (ms = 120) => p.clock.fastForward(ms)
  const snap = async (name) => {
    if (process.env.SCREENSHOTS)
      await p.screenshot({
        path: process.env.SCREENSHOTS + '/' + (mobile ? 'phone-' : 'desktop-') + name + '.png',
      })
  }
  const tap = async (selector) => {
    const el = p.locator(selector)
    assert.ok(await el.isVisible(), selector)
    const { x, y, width, height } = await el.boundingBox()
    await (mobile
      ? p.touchscreen.tap(x + width / 2, y + height / 2)
      : p.mouse.click(x + width / 2, y + height / 2))
    await frame(35)
  }
  const wait = async (selector, content, n = 35) => {
    for (let i = 0; i < n; i++) {
      if ((await p.locator(selector).textContent()).includes(content)) return
      await frame()
    }
    assert.fail(selector + ' ' + content + ' got ' + (await p.locator(selector).textContent()))
  }
  await p.goto(app.resolvedUrls.local[0])
  await frame()
  await frame()
  await frame()
  await tap('#setup')
  await tap('[data-format=classic]')
  await tap('[data-level=hard]')
  await snap('setup')
  await tap('#continue')
  await wait('#mode', '高手')
  assert.ok(await p.locator('.games').first().isVisible())
  await wait('#rally', '你一发')
  await snap('ready')
  if (!mobile) {
    // Aim on the wrong side twice. A single fault cannot score a point.
    for (const second of [false, true]) {
      await p.mouse.move(127, 191)
      await p.mouse.down()
      await frame(650)
      assert.match(await p.locator('#charge').textContent(), /界外/)
      await p.mouse.up()
      if (!second) {
        await wait('#hit span', '二发')
        await snap('second')
        assert.equal(await p.locator('#ai strong').innerText(), '0')
      } else {
        await wait('#ai strong', '15')
        assert.match(await p.locator('#toast').textContent(), /双误/)
        await wait('#hit span', '发球')
      }
    }
  }
  await tap('#hit')
  for (let k = 0; k < 12 && (await p.locator('#dash').isDisabled()); k++) await frame()
  assert.ok(await p.locator('#dash').isEnabled())
  if (mobile) await tap('#dash')
  else {
    await p.keyboard.down('d')
    await p.keyboard.press('e')
    await p.keyboard.up('d')
  }
  await frame(90)
  assert.ok(await p.locator('#dash').isDisabled())
  assert.match(await p.locator('#dash').textContent(), /救球/)
  await snap('dash')
  await p.keyboard.press('Escape')
  await tap('#change')
  await tap('[data-format=tiebreak]')
  await tap('#continue')
  await wait('#mode', '抢七')
  assert.ok(await p.locator('.games').first().isHidden())
  await p.reload()
  await frame()
  await frame()
  await frame()
  await wait('#mode', '抢七')
  assert.match(await p.locator('#mode').textContent(), /高手/)
  console.log(mobile ? 'Touch' : 'Desktop', 'format, difficulty, dash and persisted options passed')
  await p.close()
}
try {
  await play(false)
  await play(true)
  assert.deepEqual(errors, [])
} finally {
  await browser.close()
  await app.close()
}
