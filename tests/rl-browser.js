import assert from 'node:assert/strict'
import { chromium } from 'playwright'

// Run against npm start or a dev server using GAME_URL.
const url = process.env.GAME_URL || 'http://127.0.0.1:4174/'
const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] })
const errors = []
async function check(mobile) {
  const page = await browser.newPage({
    viewport: mobile ? { width: 390, height: 844 } : { width: 1440, height: 900 },
    hasTouch: mobile,
    isMobile: mobile,
  })
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => {
    if (m.type() === 'error' || /NaN/.test(m.text())) errors.push(m.text())
  })
  const click = (selector) => mobile ? page.tap(selector) : page.click(selector)
  await page.goto(url)
  await page.waitForSelector('#loading', { state: 'hidden' })
  await click('#setup')
  await click('[data-format=classic]')
  await click('[data-level=v2]')
  await click('[data-format=tiebreak]')
  assert.equal(await page.getAttribute('[data-format=quick]', 'aria-pressed'), 'true')
  assert.match(await page.textContent('#levelNote'), /内置电脑/)
  await click('#continue')
  await page.waitForFunction(() => document.querySelector('#ai span').textContent === 'RL 冠军 V2')
  await click('#hit')
  await page.waitForFunction(() => Number(document.querySelector('#rally b')?.textContent) >= 2)
  await click('#setup')
  await click('[data-level=hard]')
  await click('[data-format=classic]')
  await click('[data-lighting=night]')
  await click('[data-surface=clay]')
  await click('#watch')
  await page.waitForSelector('#court[data-surface=clay][data-lighting=night]')
  await page.waitForFunction(() => Number(document.querySelector('#rally b')?.textContent) >= 5)
  assert.equal(await page.isVisible('#liveKeys'), !mobile)
  assert.equal(await page.isVisible('.controls'), false)
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
  await click('#challenge')
  await page.waitForFunction(() => document.querySelector('#mode').textContent === '快赛 · V2')
  assert.equal(await page.isVisible('#hit'), true)
  await click('#setup')
  await click('#watch')
  await click('#back')
  await click('[data-level=hard]')
  await click('[data-format=classic]')
  await click('#continue')
  await page.waitForFunction(() => document.querySelector('#mode').textContent.includes('高手'))
  assert.ok(await page.isVisible('.games'))
  console.log(mobile ? 'Touch' : 'Desktop', 'challenge, watch, takeover and formal play passed')
  await page.close()
}
try {
  await check(false)
  await check(true)
  assert.deepEqual(errors, [])
} finally {
  await browser.close()
}
