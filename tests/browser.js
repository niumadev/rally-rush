import assert from 'node:assert/strict'
import { chromium } from 'playwright'
import { createServer } from 'vite'

// Play the actual UI with WebGL and keyboard input, without a test API in the game.
const app = await createServer({ server: { host: '127.0.0.1', port: 0, hmr: false } })
await app.listen()
const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] })
try {
  const page = await browser.newPage({ viewport: { width: 840, height: 540 } })
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.setDefaultTimeout(45000)
  // Start the sequence on first serve so the scene's Three.js object count
  // cannot change the opening rally. Match captures Math.random at startup.
  await page.addInitScript(() => {
    const original = Math.random
    let playing = false
    addEventListener(
      'keydown',
      (event) => {
        if (event.code === 'Space') playing = true
      },
      true,
    )
    let seed = 481
    Math.random = () =>
      playing ? (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296 : original()
  })
  await page.goto(app.resolvedUrls.local[0])
  await page.waitForSelector('#loading', { state: 'hidden' })
  const score = () =>
    page
      .locator('strong')
      .allTextContents()
      .then((list) => list.slice(0, 2))
  assert.deepEqual(await score(), ['0', '0'])
  await page.locator('#help').click()
  assert.equal(await page.locator('#rules').isVisible(), true)
  await page.keyboard.press('Escape')
  await page.locator('#sound').click()
  assert.equal(await page.locator('#sound').getAttribute('aria-label'), '开启音效')
  await page.keyboard.down('Space')
  await page.waitForFunction(() => Number(document.querySelector('#rally b')?.innerText) >= 3)
  await page.keyboard.up('Space')
  console.log('Player serve, AI return and player return passed')
  await page.keyboard.press('Escape')
  assert.equal(await page.locator('#title').innerText(), '比赛暂停')
  await page.keyboard.press('Escape')
  // Serve whenever it is our turn, and intentionally miss the returns.
  for (let n = 0; n < 10; n++) {
    await page.waitForFunction(
      () =>
        !document.getElementById('modal').hidden ||
        document.querySelector('#hit span').textContent === '发球',
    )
    if (await page.locator('#modal').isVisible()) break
    await page.keyboard.press('Space')
    await page.waitForFunction(() => document.querySelector('#hit span').textContent !== '发球')
  }
  console.log('Final score', await score())
  assert.equal((await score())[1], '7')
  assert.equal(await page.locator('#title').innerText(), '电脑获胜')
  await page.locator('#continue').click()
  await page.waitForFunction(() => document.querySelector('#hit span').textContent === '发球')
  assert.deepEqual(await score(), ['0', '0'])
  assert.equal(await page.locator('#modal').isVisible(), false)
  assert.deepEqual(errors, [])
  console.log('Match end and restart passed')
  await page.close()
  const phone = await browser.newPage({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
  })
  phone.on('pageerror', (e) => errors.push(e.message))
  await phone.goto(app.resolvedUrls.local[0])
  await phone.waitForSelector('#loading', { state: 'hidden' })
  assert.equal(await phone.locator('#pad').isVisible(), true)
  await phone.locator('#hit').tap()
  await phone.waitForFunction(() => Number(document.querySelector('#rally b')?.innerText) > 0)
  await phone.locator('#pause').tap()
  await phone.locator('#restart').tap()
  await phone.waitForFunction(() => document.querySelector('#hit span').textContent === '发球')
  assert.deepEqual(errors, [])
  console.log('Touch serve, pause and restart passed')
} finally {
  await browser.close()
  await app.close()
}
