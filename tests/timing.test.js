import test from 'node:test'
import assert from 'node:assert/strict'
import { Match } from '../src/game.js'
import { Authority, HZ, encode } from '../src/authority.js'
import { orient } from '../src/online.js'
import { releaseCue } from '../src/timing.js'
import { surfaces } from '../src/courts.js'

const dt = 1 / HZ
const flat = (power) => ({ kind: 'flat', power })
const match = (surface = 'hard') => new Match(undefined, () => 0.5, true, { surface })

test('real exit speeds increase with clean power, without sacrificing the return or baseline rally', () => {
  for (const surface of Object.keys(surfaces)) {
    for (const charged of [false, true]) {
      const g = match(surface)
      g.press(0, charged ? flat(0.86) : undefined)
      for (let i = 0; i < 1200 && g.rally < 5 && g.phase !== 'point'; i++) {
        if (g.rally === 2 && charged && !g.buffer && g.ball.z > 10.5) g.press(0, flat(0.86))
        const before = g.rally
        g.tick(dt, { hit: !charged || g.rally !== 2 }, { hit: true })
        if (g.rally === before) continue
        assert.equal(g.shot.speed, Math.round(3.6 * Math.hypot(g.ball.vx, g.ball.vy, g.ball.vz)))
        if (g.rally === 1) assert.ok(g.shot.speed >= (charged ? 120 : 85))
        if (g.rally === 3) assert.ok(g.shot.speed >= (charged ? 100 : 75))
      }
      assert.equal(g.rally, 5, surface)
    }
  }
})

test('holding from the start of a return waits for the ball and first green is playable on every court', () => {
  for (const surface of Object.keys(surfaces)) {
    const g = match(surface)
    g.press()
    for (let i = 0; i < 400 && g.rally < 2; i++) g.tick(dt, {}, { hit: true })
    assert.equal(g.rally, 2)
    let ready = false,
      waited = false
    for (let n = 0; n < 250 && g.rally === 2 && g.phase === 'play'; n++) {
      const before = encode(g)
      const cue = releaseCue(g, {}, n * 1000 * dt)
      assert.equal(encode(g), before)
      if (n === 78) {
        assert.equal(cue.ready, false)
        assert.ok(cue.wait)
        waited = true
      }
      if (cue.ready && !ready) {
        ready = true
        g.press(0, flat(cue.power))
      }
      g.tick(dt)
    }
    assert.ok(waited && ready)
    assert.equal(g.rally, 3)
    assert.equal(g.shot.grade, 'perfect')
  }
})

test('the green cue excludes wide balls, missed contacts and illegal pre-bounce returns', () => {
  const g = match()
  assert.ok(releaseCue(g, {}, 650).ready)
  assert.ok(releaseCue(g, {}, 850).power > 1)
  Object.assign(g, { phase: 'play', hitter: 1, bounces: 0, isServe: true, format: 'classic', server: 1 })
  const p = g.players[0]
  Object.assign(g.ball, { x: p.x, y: 1, z: p.z - 0.52, vx: 0, vy: 0, vz: 16 })
  assert.ok(!releaseCue(g, {}, 650).ready)
  g.bounces = 1
  assert.ok(releaseCue(g, {}, 650).ready)
  g.ball.x += 3
  assert.ok(!releaseCue(g, {}, 650).ready)
  g.ball.x = p.x
  g.ball.z = p.z + 0.22
  assert.ok(!releaseCue(g, {}, 650).ready)
})

test('a guest releasing just ahead of contact still receives the green result through latency', () => {
  const sim = new Authority()
  const g = sim.game
  Object.assign(g, { phase: 'play', hitter: 0, rally: 1, bounces: 1 })
  Object.assign(g.ball, { x: g.players[1].x, y: 1, z: g.players[1].z + 2.2, vx: 0, vy: 0, vz: -23 })
  const seen = orient(JSON.parse(encode(sim.frame())), 1).game
  const cue = releaseCue(seen, {}, 900)
  assert.ok(cue.ready)
  sim.advance(23)
  assert.ok(g.ball.z < g.players[1].z - 0.57)
  sim.input(1, { press: true, seen: 0, shot: flat(cue.power), seq: 1 }, 185)
  assert.equal(g.rally, 2)
  assert.equal(g.shot.grade, 'perfect')
  assert.ok(g.ball.vz > 0)
})
