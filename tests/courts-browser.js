import assert from 'node:assert/strict'
import { chromium } from 'playwright'
import { createServer } from 'vite'
const app = await createServer({ server: { host: '127.0.0.1', port: 0, hmr: false } })
await app.listen()
const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] })
const errors = []
async function run(mobile) {
  const p = await browser.newPage(
    mobile
      ? { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }
      : { viewport: { width: 1160, height: 728 } },
  )
  p.on('pageerror', (e) => {
    console.error(e)
    errors.push(e)
  })
  p.setDefaultTimeout(45000)
  await p.clock.install({ time: new Date('2026-01-01T00:00:00Z') })
  await p.clock.pauseAt(new Date('2026-01-01T00:00:10Z'))
  const frame = async () => p.clock.fastForward(80)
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
    await frame()
  }
  await p.goto(app.resolvedUrls.local[0])
  await frame()
  await frame()
  await frame()
  const canvas = p.locator('#court')
  const check = async (ground, light) => {
    assert.equal(await canvas.getAttribute('data-surface'), ground)
    assert.equal(await canvas.getAttribute('data-lighting'), light)
  }
  await check('hard', 'day')
  const venues = mobile
    ? ['grass-night', 'clay-day']
    : ['hard-night', 'clay-day', 'grass-day', 'clay-night', 'hard-day', 'grass-night']
  for (const [i, venue] of venues.entries()) {
    const [ground, light] = venue.split('-')
    await tap('#setup')
    await tap('#options [data-surface=' + ground + ']')
    await tap('#options [data-lighting=' + light + ']')
    if (!i) await snap('options')
    await tap('#continue')
    await frame()
    await check(ground, light)
    await snap(venue)
    console.log(mobile ? 'phone' : 'desktop', venue)
  }
  await tap('#setup')
  await tap('#options [data-surface=hard]')
  await tap('#cancel')
  await p.reload()
  await frame()
  await frame()
  await frame()
  await check(...venues.at(-1).split('-'))
  await tap('#hit')
  for (let i = 0; i < 13; i++) await frame()
  assert.equal(await p.locator('#kind').innerText(), '发球')
  await p.close()
}
try {
  await run(false)
  await run(true)
  assert.deepEqual(errors, [])
} finally {
  await browser.close()
  await app.close()
}
