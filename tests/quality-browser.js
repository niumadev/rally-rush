import assert from 'node:assert/strict'
import { chromium } from 'playwright'
import { createServer } from 'vite'

const app = process.env.GAME_URL
  ? null
  : await createServer({ server: { host: '127.0.0.1', port: 0, hmr: false } })
await app?.listen()
const url = process.env.GAME_URL || app.resolvedUrls.local[0]
const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] })
const errors = []
async function page(options) {
  const p = await browser.newPage(options)
  p.setDefaultTimeout(45000)
  p.on('pageerror', (e) => errors.push(e.message))
  p.on('console', (m) => {
    if (m.type() === 'error' && /WebGL|THREE/.test(m.text())) errors.push(m.text())
  })
  return p
}
async function choose(p, mode) {
  const b = p.locator('#quality [data-preset=' + mode + ']')
  await b.click()
  assert.equal(await b.getAttribute('aria-pressed'), 'true')
  const state = await p.locator('#court').evaluate((c) => ({
    width: c.width,
    height: c.height,
    ...c.dataset,
    saved: localStorage.getItem('rally.quality'),
  }))
  assert.equal(state.quality, mode)
  assert.equal(state.saved, mode)
  assert.ok((await p.locator('#qualityNote').innerText()).includes(state.width + ' × ' + state.height))
  return state
}

try {
  const p = await page({ viewport: { width: 800, height: 560 } })
  await p.goto(url + '#room=bad')
  await p.waitForSelector('#notice')
  assert.match(await p.locator('#notice').innerText(), /链接不完整/)
  await p.locator('#leave').click()
  assert.equal(p.url(), url)
  await p.evaluate(() => {
    const WS = window.WebSocket
    window.WebSocket = class extends WS {
      constructor(...args) {
        window.WebSocket = WS
        throw Error('Simulated connection failure')
      }
    }
  })
  await p.locator('#online').click()
  await p.waitForFunction(() => document.querySelector('#notice').textContent.includes('浏览器无法打开'))
  assert.equal(await p.locator('#continue').innerText(), '重新连接')
  await p.locator('#continue').click()
  await p.waitForSelector('#invite')
  await p.locator('#leave').click()
  console.log('Invalid link, connection failure and retry passed')
  await p.locator('#setup').click()
  const low = await choose(p, 'low')
  const mid = await choose(p, 'medium')
  const high = await choose(p, 'high')
  assert.equal(low.shadow, '0')
  assert.ok(low.width < mid.width && mid.width < high.width)
  assert.equal(+high.shadow, 2 * mid.shadow)
  await choose(p, 'low')
  await p.reload()
  await p.waitForSelector('#loading', { state: 'hidden' })
  assert.equal(await p.locator('#court').getAttribute('data-quality'), 'low')
  await p.keyboard.press('Space')
  await p.waitForFunction(() => Number(document.querySelector('#rally b')?.innerText) > 0)
  await p.keyboard.press('Escape')
  const score = () => p.locator('.row strong').allTextContents()
  const before = await score()
  await choose(p, 'auto')
  await p.locator('#continue').click()
  assert.deepEqual(await score(), before)
  await p.waitForFunction(
    () =>
      document.querySelectorAll('.row strong').length === 2 &&
      [...document.querySelectorAll('.row strong')].some((el) => Number(el.innerText) > 0),
  )
  console.log('Presets, saved setting and paused rally passed', low.width, mid.width, high.width)
  await p.close()

  const phone = await page({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true })
  // Exercise the full mobile scene even when CI runs on SwiftShader.
  await phone.addInitScript(() => {
    const proto = WebGL2RenderingContext.prototype
    const getExtension = proto.getExtension
    proto.getExtension = function (name) {
      return name === 'WEBGL_debug_renderer_info' ? null : getExtension.call(this, name)
    }
  })
  await phone.goto(url)
  await phone.waitForSelector('#loading', { state: 'hidden' })
  await phone.locator('#setup').tap()
  assert.equal((await choose(phone, 'high')).shadow, '1024')
  assert.equal((await choose(phone, 'low')).shadow, '0')
  assert.equal((await choose(phone, 'medium')).shadow, '512')
  assert.ok(await phone.evaluate(() => document.body.scrollWidth <= innerWidth))
  if (process.env.SCREENSHOTS) await phone.screenshot({ path: process.env.SCREENSHOTS + '/phone-setup.png' })
  await phone.locator('#cancel').tap()
  await phone.locator('#hit').tap()
  await phone.waitForFunction(() => Number(document.querySelector('#rally b')?.innerText) > 0)
  await phone.locator('#pause').tap()
  await choose(phone, 'auto')
  await phone.locator('#continue').tap()
  assert.deepEqual(errors, [])
  console.log('Mobile shadows, touch serve and pause passed')
} finally {
  await browser.close()
  await app?.close()
}
