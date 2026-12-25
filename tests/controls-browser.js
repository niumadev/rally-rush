import assert from 'node:assert/strict'
import { chromium } from 'playwright'
import { createServer } from 'vite'

// Control only the page clock. Let real pointer events reach the WebGL court,
// and read results through the same HUD a player sees.
const app = await createServer({ server: { host: '127.0.0.1', port: 0, hmr: false } })
await app.listen()
const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] })
const errors = []
async function load(options) {
  const p = await browser.newPage(options)
  p.on('pageerror', (err) => {
    errors.push(err)
    console.error(err)
  })
  await p.clock.install({ time: new Date('2026-01-01T00:00:00Z') })
  await p.clock.pauseAt(new Date('2026-01-01T00:00:10Z'))
  // Reset only the test page's random stream before the first point.
  await p.addInitScript(() => {
    const original = Math.random
    let seed
    Math.random = () =>
      seed === undefined ? original() : (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296
    addEventListener(
      'pointerdown',
      () => {
        seed = 8
      },
      { once: true, capture: true },
    )
  })
  await p.goto(app.resolvedUrls.local[0])
  for (let i = 0; i < 3; i++) await p.clock.fastForward(40)
  assert.ok(await p.locator('#loading').isHidden())
  return p
}
async function advanceUntil(p, selector, expected, steps = 24) {
  for (let i = 0; i < steps; i++) {
    await p.clock.fastForward(120)
    if ((await p.locator(selector).textContent()).includes(expected)) return
  }
  assert.fail(
    'Waiting for ' + expected + ' in ' + selector + ' got ' + (await p.locator(selector).textContent()),
  )
}
try {
  const p = await load({ viewport: { width: 840, height: 540 } })
  assert.ok(await p.locator('.mouseGuide').isVisible())
  assert.ok(await p.locator('#hit kbd').isVisible())
  assert.ok(await p.locator('.keyGuide').isHidden())
  await p.keyboard.press('h')
  await p.locator('#scheme').evaluate((el) => el.click())
  assert.equal(await p.evaluate(() => localStorage.getItem('rally.controls')), 'keyboard')
  await p.keyboard.press('Escape')
  assert.ok(await p.locator('.keyGuide').isVisible())
  assert.ok(await p.locator('#hit kbd').isVisible())
  await p.keyboard.down('f')
  await p.clock.fastForward(860)
  assert.match(await p.locator('#charge').textContent(), /过载/)
  await p.keyboard.press('h')
  await p.keyboard.up('f')
  await p.locator('#scheme').evaluate((el) => el.click())
  await p.keyboard.press('Escape')
  await p.mouse.move(420, 217)
  await p.clock.fastForward(40)
  assert.equal(await p.locator('#court').getAttribute('data-aim'), 'in')
  assert.ok(await p.locator('#charge').isHidden())
  await p.mouse.move(100, 190)
  await p.mouse.down()
  await p.clock.fastForward(100)
  assert.match(await p.locator('#charge').innerText(), /界外/)
  await p.mouse.move(420, 217)
  await p.clock.fastForward(550)
  assert.match(await p.locator('#charge').innerText(), /松开/)
  await p.mouse.up()
  await advanceUntil(p, '#grade', '完美')
  assert.equal(await p.locator('#kind').innerText(), '发球')
  assert.ok(Number(await p.locator('#pace').innerText()) > 95)
  await advanceUntil(p, '#grade', '电脑')
  await p.mouse.move(430, 309)
  await p.mouse.down({ button: 'right' })
  await p.clock.fastForward(100)
  assert.match(await p.locator('#charge').textContent(), /放短/)
  await p.clock.fastForward(220)
  assert.match(await p.locator('#charge').textContent(), /切削/)
  await p.keyboard.press('Escape')
  await p.mouse.up({ button: 'right' })
  assert.ok(await p.locator('#charge').isHidden())
  await p.keyboard.press('Escape')
  await p.keyboard.down('l')
  assert.match(await p.locator('#charge').textContent(), /挑高/)
  await p.clock.fastForward(650)
  assert.match(await p.locator('#charge').textContent(), /等球/)
  await advanceUntil(p, '#charge', '松开')
  await p.keyboard.up('l')
  await advanceUntil(p, '#grade', '完美')
  assert.equal(await p.locator('#kind').innerText(), '挑高')
  console.log('Mouse aim, perfect serve, right-click power, pause cancel and keyboard overcharge passed')
  await p.close()
  const phone = await load({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true })
  assert.ok(await phone.locator('#hit kbd').isHidden())
  assert.equal(await phone.locator('.actions button').count(), 2)
  assert.ok((await phone.locator('.actions').boundingBox()).height <= 125)
  const session = await phone.context().newCDPSession(phone)
  const { x, y, width, height } = await phone.locator('#spin').boundingBox()
  const touch = async (type, dy = 0, dx = 0) => {
    // Chromium can coalesce touch moves until the next compositor frame.
    if (type === 'touchMove')
      await phone.evaluate(() => {
        window.moved = new Promise((resolve) =>
          window.addEventListener('pointermove', () => resolve(true), { once: true }),
        )
      })
    await session.send('Input.dispatchTouchEvent', {
      type,
      touchPoints: type === 'touchEnd' ? [] : [{ x: x + width / 2 + dx, y: y + height / 2 + dy }],
    })
    if (type === 'touchMove') await phone.evaluate(() => window.moved)
  }
  await touch('touchStart')
  await phone.clock.fastForward(650)
  await touch('touchEnd')
  await advanceUntil(phone, '#grade', '完美')
  await advanceUntil(phone, '#grade', '电脑')
  await touch('touchStart')
  await touch('touchMove', -40)
  await phone.clock.fastForward(100)
  assert.match(await phone.locator('#charge').textContent(), /挑高/)
  await touch('touchMove', 40, 45)
  await phone.clock.fastForward(230)
  await phone.clock.fastForward(30)
  assert.match(await phone.locator('#charge').textContent(), /切削/)
  await touch('touchEnd')
  assert.ok(await phone.locator('#charge').isHidden())
  console.log('Touch charge, serve, swipe up and down passed')
  assert.deepEqual(errors, [])
} finally {
  await browser.close()
  await app.close()
}
