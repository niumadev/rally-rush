import assert from 'node:assert/strict'
import { chromium } from 'playwright'
import { createServer } from 'vite'

// Two real browser peers, independent of WebGL speed. Load the actual Online
// module from the dev server, and use the same WebSocket endpoint as the UI.
const app = await createServer({ server: { host: '127.0.0.1', port: 0, hmr: false } })
await app.listen()
const browser = await chromium.launch()
const url = app.resolvedUrls.local[0]
const errors = []
async function player(id, noRTC, format = 'quick', court) {
  const p = await browser.newPage()
  p.setDefaultTimeout(17000)
  p.on('pageerror', (e) => {
    errors.push(e)
    console.log(e)
  })
  p.on('console', (m) => {
    if (m.type() === 'error') console.log(m.text())
  })
  await p.goto(url + 'README.md')
  await p.evaluate(
    async ({ id, noRTC, format, court }) => {
      if (noRTC) window.RTCPeerConnection = undefined
      const { Online } = await import('/src/online.js')
      window.events = []
      window.net = new Online(
        id,
        (msg) => {
          if (msg.type === 'frame') window.state = msg.game
          else window.events.push(msg.type)
        },
        format,
        court,
      )
      window.act = (hit, press = false, aim = 0) => net.input({ x: 0, z: 0, hit, aim }, press)
      window.paint = setInterval(() => net.sample(), 16)
    },
    { id, noRTC, format, court },
  )
  await p.waitForFunction(() => net.id)
  return p
}
async function check(noRTC) {
  const a = await player()
  const b = await player(await a.evaluate(() => net.id), noRTC)
  const both = async (fn, ...args) => Promise.all([a, b].map((p) => p.waitForFunction(fn, ...args)))
  await both((disabled) => window.state && (disabled ? net.failed : net.mode === 'direct'), noRTC)
  await both(() => net.ping > 0)
  console.log('Both connected', await a.evaluate(() => [net.mode, net.ping]))
  if (!noRTC) {
    // Play two match points (direct, then relay) using the same host clock.
    await a.evaluate(() => {
      net.engine.game.score = [6, 6]
      net.engine.game.prepare()
    })
    await both(() => state.score[0] === 6)
    await a.evaluate(() => act(false, true))
    await both(() => state.phase === 'over')
    await a.evaluate(() => net.send('again'))
    await b.evaluate(() => net.send('again'))
    await both(() => state.phase === 'ready' && state.score[0] === 0)
    console.log('Direct rematch accepted')
  }
  await b.evaluate(() => act(true))
  await a.evaluate(() => act(true, true))
  await both(() => state.rally >= 3)
  if (!noRTC) {
    await b.evaluate(() => net.peer.channel.close())
    await both(() => net.mode === 'relay')
    await both(() => state.rally >= 5)
    console.log('Live fallback preserved rally')
  }
  await a.evaluate(() => act(false))
  await b.evaluate(() => act(false))
  await both(() => state.score[0] + state.score[1] === 1)
  assert.deepEqual(await a.evaluate(() => state.score), await b.evaluate(() => state.score.slice().reverse()))
  await a.evaluate(() => net.send('pause'))
  await both(() => net.paused)
  await a.evaluate(() => net.send('resume'))
  await both(() => !net.paused)
  if (!noRTC) {
    await a.evaluate(() => {
      net.engine.game.score = [6, 6]
      net.engine.game.prepare()
    })
    await both(() => state.score[0] === 6)
    await a.evaluate(() => act(false, true))
    await both(() => state.phase === 'over')
    await a.evaluate(() => net.send('again'))
    await b.evaluate(() => net.send('again'))
    await both(() => net.mode === 'server' && state.phase === 'ready' && state.score[0] === 0)
    console.log('Server took over the next match')
  }
  await b.evaluate(() => net.close())
  await a.waitForFunction(() => events.includes('closed'))
  await Promise.all([a.close(), b.close()])
}
async function delayedContact(charged = false) {
  const a = await player()
  const b = await player(await a.evaluate(() => net.id))
  for (const page of [a, b]) {
    await page.waitForFunction(() => net.mode === 'direct')
    // Delay each direction by 80ms, including the probes used by the game.
    await page.evaluate(() => {
      const channel = net.peer.channel
      const deliver = channel.onmessage
      channel.onmessage = (e) => setTimeout(() => deliver(e), 80)
    })
  }
  await a.waitForFunction(() => net.ping > 120)
  await b.evaluate((charged) => {
    clearInterval(paint)
    window.paint = setInterval(() => {
      const frame = net.sample()
      if (frame.rally === 1 && frame.players[0].z - frame.ball.z < (charged ? 0.52 : 0.3) && !window.tapped) {
        window.tapped = true
        if (!charged) return act(false, true)
        net.input({ hit: false, shot: { kind: 'slice', power: 0.85, x: 2.3, z: -8 } }, true)
      }
    }, 8)
  }, charged)
  await a.evaluate(() => {
    const sim = net.engine
    const rewind = sim.rewind.bind(sim)
    sim.rewind = (i, seen, rtt, shot) => {
      const result = rewind(i, seen, rtt, shot)
      if (result) window.recovered = Math.round(((sim.tick - seen) * 1000) / 120)
      return result
    }
    act(false, true)
  })
  await a.waitForFunction(() => state.rally === 2)
  await b.waitForFunction(() => state.rally === 2)
  if (charged)
    for (const page of [a, b]) {
      assert.equal(await page.evaluate(() => state.shot.kind), 'slice')
      assert.equal(await page.evaluate(() => state.shot.grade), 'perfect')
      const x = await page.evaluate(() => state.landing.x)
      assert.ok(Math.abs(x - (page === a ? -2.3 : 2.3)) < 0.05)
    }
  const recovered = await a.evaluate(() => window.recovered)
  assert.ok(recovered >= 100 && recovered <= 250)
  console.log(
    charged ? 'Recovered charged slice at' : 'Recovered delayed tap at',
    recovered,
    'ms with 80 ms added each way',
  )
  await Promise.all([a.close(), b.close()])
}
async function formal(format) {
  const court = { surface: format === 'tiebreak' ? 'clay' : 'grass', lighting: 'night' }
  const a = await player(undefined, false, format, court)
  const b = await player(await a.evaluate(() => net.id))
  const both = (fn, arg) => Promise.all([a, b].map((p) => p.waitForFunction(fn, arg)))
  await both((f) => net.mode === 'direct' && state.format === f, format)
  const sameCourt = (c) => state.surface === c.surface && state.lighting === c.lighting
  await both(sameCourt, court)
  if (format === 'tiebreak') {
    await a.evaluate(() => {
      net.engine.game.score = [7, 7]
      net.engine.game.prepare()
    })
    await both(() => state.score[0] === 7 && state.phase === 'ready')
    const fault = () => net.input({ shot: { kind: 'flat', power: 0.8, x: 2, z: -4 } }, true)
    await b.evaluate(fault)
    await both(() => state.phase === 'play')
    await b.evaluate(() => net.input({ x: 1, z: 0, dash: true }))
    await both(() => state.players[state.server].cooldown > 0)
    await both(() => state.phase === 'retry' && state.attempt === 2)
    await b.evaluate(() => net.peer.channel.close())
    await both(() => net.mode === 'relay' && state.phase === 'ready' && state.attempt === 2)
    await both(sameCourt, court)
    await b.evaluate(fault)
    await both(() => state.reason === '双误')
    assert.deepEqual(await a.evaluate(() => state.score), [8, 7])
    assert.deepEqual(await b.evaluate(() => state.score), [7, 8])
    await both(() => state.phase === 'ready' && state.attempt === 1)
  } else {
    await a.evaluate(() => {
      net.engine.game.score = [4, 3]
      net.engine.game.games = [2, 2]
      net.engine.game.prepare()
    })
    await both(() => state.games[0] === 2)
  }
  await a.evaluate(() => act(false, true))
  await both(() => state.phase === 'over')
  assert.equal(await a.evaluate(() => state.winner), 0)
  assert.equal(await b.evaluate(() => state.winner), 1)
  await a.evaluate(() => net.send('again'))
  await b.evaluate(() => net.send('again'))
  await both(
    (f) => state.phase === 'ready' && state.format === f && state.score[0] === 0 && state.games[0] === 0,
    format,
  )
  await both(sameCourt, court)
  console.log(format, court, 'match point and rematch', await a.evaluate(() => net.mode))
  await Promise.all([a.close(), b.close()])
}
try {
  await delayedContact()
  await delayedContact(true)
  await check(false)
  await check(true)
  await formal('tiebreak')
  await formal('classic')
  assert.deepEqual(errors, [])
} finally {
  await browser.close()
  await app.close()
}
