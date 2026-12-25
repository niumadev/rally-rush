import test from 'node:test'
import assert from 'node:assert/strict'
import { Match } from '../src/game.js'
import { courtOptions, surfaces } from '../src/courts.js'
import { rebound } from '../src/physics.js'
import { Authority, encode } from '../src/authority.js'
import { Presentation, projectBall } from '../src/prediction.js'
import { orient } from '../src/online.js'
import { formats, levels } from '../src/rules.js'

const types = Object.keys(surfaces)
const step = 1 / 120
function rally(surface, lighting = 'day') {
  const g = new Match(
    () => {},
    () => 0.5,
    true,
    { surface, lighting },
  )
  g.press()
  for (let i = 0; i < 100; i++) g.tick(step)
  return g
}
test('unrecognized courts fall back to the day hard court, solo rematches retain choices', () => {
  assert.deepEqual(courtOptions({ surface: 'constructor', lighting: ['night'] }), {
    surface: 'hard',
    lighting: 'day',
  })
  assert.deepEqual(courtOptions(null), { surface: 'hard', lighting: 'day' })
  for (const surface of types) {
    const g = new Match(() => {}, Math.random, false, {
      format: 'classic',
      level: 'hard',
      surface,
      lighting: 'night',
    })
    g.reset()
    assert.deepEqual(courtOptions(g), { surface, lighting: 'night' })
    assert.equal(g.format, 'classic')
    assert.equal(g.level, 'hard')
  }
})
test('clay slows down and kicks higher, grass skids, for both spins and drop shots', () => {
  for (const [spin, drop] of [
    [-1, true],
    [-0.72, false],
    [0, false],
    [1, false],
  ]) {
    const balls = {}
    for (const surface of types) {
      const b = (balls[surface] = { vx: -4, vy: -7, vz: 15, spin, drop })
      rebound(b, surface)
      assert.ok(b.vx < 0 && b.vz > 0 && b.vz < 15)
    }
    const { clay, grass, hard } = balls
    assert.ok(clay.vy > hard.vy && grass.vy < hard.vy)
    assert.ok(clay.vz < hard.vz && grass.vz > hard.vz)
  }
})
test('the same serve can be returned on every court, with unchanged day and night trajectories', () => {
  for (const surface of types) {
    const a = rally(surface),
      b = rally(surface, 'night')
    for (let i = 0; i < 350 && a.rally === 1; i++) {
      for (const g of [a, b]) g.tick(step, {}, { hit: true })
      assert.deepEqual(a.ball, b.ball)
    }
    assert.equal(a.rally, 2, surface)
    for (const level of ['easy', 'normal', 'hard']) {
      for (const attempt of [1, 2]) {
        const g = new Match(
          () => {},
          () => 0.5,
          false,
          { format: 'classic', surface, level },
        )
        g.games = [1, 0]
        g.prepare()
        g.attempt = attempt
        for (let n = 0; n < 850 && g.rally < 2; n++) g.tick(step, { hit: true })
        assert.equal(g.rally, 2, surface + ' ' + level + ' ' + attempt)
      }
    }
  }
})
test('different traction changes sprint distance and braking while cooldown stays fixed', () => {
  const distance = {},
    drift = {}
  for (const surface of types) {
    const g = rally(surface)
    const p = g.players[0],
      start = p.x
    assert.ok(g.dash(0, { x: 1 }))
    for (let i = 0; i < 60; i++) g.moveHuman(0, {}, step)
    distance[surface] = p.x - start
    assert.ok(Math.abs(p.cooldown - 0.75) < 1e-8)
    Object.assign(p, { x: 0, vx: 6.35, cooldown: 0 })
    for (let i = 0; i < 40; i++) g.moveHuman(0, {}, step)
    drift[surface] = p.x
  }
  assert.ok(distance.clay > distance.hard && distance.hard > distance.grass)
  assert.ok(drift.clay > drift.grass && drift.grass > drift.hard)
})
test('authority, predicted guest bounce and transferred host agree for each surface', () => {
  for (const surface of types) {
    const sim = new Authority(undefined, 'tiebreak', { surface, lighting: 'night' })
    sim.input(0, { seq: 1, press: true })
    while (!sim.game.landing || sim.game.landing.time - sim.game.elapsed > 0.032) sim.advance(1)
    const packet = JSON.parse(encode(sim.frame()))
    const host = new Authority(packet)
    const guest = orient(structuredClone(packet), 1).game
    const predicted = projectBall(guest, step * 10)
    host.advance(10)
    sim.advance(10)
    assert.equal(host.game.bounces, 1)
    assert.equal(host.game.surface, surface)
    assert.equal(host.game.lighting, 'night')
    for (const k of ['x', 'y', 'z', 'vx', 'vy', 'vz']) {
      const sign = k.endsWith('y') ? 1 : -1
      assert.ok(Math.abs(host.game.ball[k] - sign * predicted[k]) < 0.001)
      assert.ok(Math.abs(sim.game.ball[k] - host.game.ball[k]) < 0.002)
    }
  }
})
test('local movement prediction replays surface-specific dash for both seats', () => {
  for (const surface of types)
    for (const seat of [0, 1]) {
      const sim = new Authority(undefined, 'quick', { surface })
      sim.input(0, { press: true })
      sim.advance(100)
      const frame = JSON.parse(encode(sim.frame())),
        view = new Presentation()
      const { game } = orient(frame, seat)
      view.push(game, 100, 0, {}, 1000)
      const cmd = view.command({ dash: true, x: 1, z: 0 }, false, 1000)
      const predicted = view.sample(1200, 100, false).players[0]
      sim.input(seat, cmd)
      sim.advance(24)
      assert.ok(Math.abs((seat ? -1 : 1) * sim.game.players[seat].x - predicted.x) < 0.002)
    }
})

test('all courts, rules and AI levels allow a full match and restart', () => {
  let initial = 457
  for (const surface of types)
    for (const format of Object.keys(formats))
      for (const level of Object.keys(levels)) {
        const options = { surface, format, level, lighting: 'night' }
        const scenario = JSON.stringify(options)
        let seed = initial++
        const random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296
        const g = new Match(() => {}, random, false, options)
        for (let i = 0; i < 1800 / step && g.phase !== 'over'; i++) {
          if (g.phase === 'ready' && !g.server) g.press()
          g.tick(step, { hit: true })
          assert.ok(Number.isFinite(g.ball.x + g.ball.y + g.ball.z), scenario)
        }
        assert.equal(g.phase, 'over', scenario)
        assert.ok([0, 1].includes(g.winner), scenario)
        g.reset()
        assert.equal(g.phase, 'ready', scenario)
        assert.deepEqual(g.score, [0, 0])
        assert.deepEqual(g.games, [0, 0])
        for (const [key, value] of Object.entries(options)) assert.equal(g[key], value)
      }
})
