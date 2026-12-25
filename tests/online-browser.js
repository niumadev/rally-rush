import assert from 'node:assert/strict'
import { chromium } from 'playwright'

const url = process.env.GAME_URL || 'http://127.0.0.1:5174/'
const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] })
const errors = []
async function load(url) {
  const page = await browser.newPage({ viewport: { width: 720, height: 480 } })
  page.on('pageerror', (e) => {
    errors.push(e.message)
    console.error(e)
  })
  page.setDefaultTimeout(45000)
  await page.goto(url)
  await page.waitForSelector('#loading', { state: 'hidden' })
  return page
}
try {
  const a = await load(url)
  if (process.env.TEST_COURT) {
    await a.locator('#setup').click()
    await a.locator('#options [data-surface="grass"]').click()
    await a.locator('#options [data-lighting="night"]').click()
    await a.locator('#hostFormat').click()
  } else await a.locator('#online').click()
  await a.waitForSelector('#invite')
  const link = await a.locator('#invite').inputValue()
  assert.match(link, /#room=[a-f0-9]{24}$/)
  console.log('Created room')
  const b = await load(link)
  for (const page of [a, b]) {
    await page.waitForFunction(() => document.querySelector('#ai span').textContent === '好友')
  }
  console.log('Both joined')
  for (const p of [a, b]) {
    await p.waitForFunction(
      () =>
        /ms/.test(document.querySelector('#network').textContent) &&
        document.querySelector('#network').dataset.mode === 'direct',
    )
    if (process.env.TEST_COURT) {
      await p.waitForSelector('#court[data-surface="grass"][data-lighting="night"]')
      assert.equal(await p.locator('#courtLabel').textContent(), '草地 · 夜场')
    }
    console.log(await p.locator('#network').innerText())
  }
  await a.locator('#network').click()
  await a.waitForFunction(() => document.querySelector('#linkJitter').textContent.includes('ms'))
  assert.match(await a.locator('#linkPath').innerText(), /好友/)
  assert.match(await a.locator('#linkP95').innerText(), /ms/)
  if (process.env.SCREENSHOTS) await a.screenshot({ path: process.env.SCREENSHOTS + '/link.png' })
  await a.locator('#network').click()
  assert.ok(await a.locator('#linkStats').isHidden())
  await b.keyboard.down('Space')
  await a.keyboard.down('Space')
  await Promise.all(
    [a, b].map((p) => p.waitForFunction(() => Number(document.querySelector('#rally b')?.textContent) >= 3)),
  )
  await a.keyboard.up('Space')
  await b.keyboard.up('Space')
  console.log('Three strokes on both screens')
  for (const p of [a, b])
    await p.waitForFunction(
      () =>
        document.querySelector('#you strong').textContent !== '0' ||
        document.querySelector('#ai strong').textContent !== '0',
    )
  const read = (p) => p.locator('.row strong').allTextContents()
  assert.deepEqual(await read(a), (await read(b)).reverse())
  console.log('Consistent point', await read(a))
  await b.keyboard.press('Escape')
  await a.waitForFunction(() => document.querySelector('#title').textContent === '好友暂停了比赛')
  await b.locator('#quality [data-preset=low]').click()
  assert.equal(await b.locator('#court').getAttribute('data-quality'), 'low')
  assert.equal(await a.locator('#court').getAttribute('data-quality'), 'auto')
  await b.locator('#continue').click()
  await a.waitForSelector('#modal', { state: 'hidden' })
  await a.keyboard.press('Escape')
  await a.locator('#leave').click()
  await b.waitForFunction(() => document.querySelector('#notice').textContent === '对方已离开房间')
  await b.locator('#leave').click()
  for (const p of [a, b]) assert.equal(await p.locator('#ai span').textContent(), '电脑')
  if (process.env.TEST_COURT)
    for (const p of [a, b]) await p.waitForSelector('#court[data-surface="hard"][data-lighting="day"]')
  console.log('Pause, resume, exit, return to single-player passed')
  assert.deepEqual(errors, [])
} finally {
  await browser.close()
}
