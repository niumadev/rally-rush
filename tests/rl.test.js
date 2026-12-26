import { test } from 'node:test'
import assert from 'node:assert/strict'
import layers from '../src/rl/best.json' with { type: 'json' }
import { Policy } from '../src/rl/policy.js'
import { observe } from '../src/rl/observe.js'
import { createController } from '../src/rl/controller.js'
import { Match } from '../src/game.js'
import { normalize } from '../src/settings.js'

function random(seed) {
  return () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296
}

test('V2 mirrors both seats and only uses visible incoming marks', () => {
  const a = new Match(undefined, random(1), true)
  const b = new Match(undefined, random(1), true)
  b.score = [0, 2]
  b.prepare()
  a.press(0)
  b.press(1)
  const state = { last: [1, 1, 1, 0, 0, 0] }
  for (let i = 0; i < 140; i++) {
    a.tick(1 / 120)
    b.tick(1 / 120)
    for (const seat of [0, 1]) {
      const x = observe(a, state, seat)
      const y = observe(b, state, 1 - seat)
      assert.equal(x.length, 40)
      assert.ok(x.every((v, j) => Number.isFinite(v) && v === y[j]))
    }
  }
  assert.equal(observe(a, state, 0)[16], 0)
  assert.equal(observe(a, state, 1)[16], 1)
  a.landing.net = true
  assert.equal(observe(a, state, 1)[16], 0)
})

test('V2 protects formal formats and leaves built-in levels intact', () => {
  for (const format of ['classic', 'tiebreak']) {
    assert.equal(normalize({ format, level: 'v2' }).format, 'quick')
    for (const level of ['easy', 'normal', 'hard']) {
      const options = normalize({ format, level })
      assert.equal(options.level, level)
      assert.equal(options.format, format)
    }
  }
})

test('one V2 keyboard decides every 20 ticks and leaves the near serve to the player', () => {
  const g = new Match(undefined, random(1), true)
  let decisions = 0
  const controller = createController({
    act() {
      decisions++
      return [1, 1, 1, 1, 0, 0]
    },
  }, false)
  for (let i = 0; i < 120; i++) controller.tick(g, { x: 1 })
  assert.equal(decisions, 6)
  assert.equal(g.phase, 'ready')
  assert.ok(g.players[0].x > 2)
  g.press(0)
  for (let i = 0; i < 100; i++) controller.tick(g, {})
  assert.equal(g.hitter, 0)
  assert.equal(g.phase, 'play')
})

test('two V2 keyboards can serve, dash, return and score on each surface', () => {
  const policy = new Policy(layers)
  assert.equal(policy.forward(new Float32Array(40)).length, 21)
  for (const surface of ['hard', 'clay', 'grass']) {
    const events = new Set()
    const g = new Match((type, i) => events.add(type + i), random(31), true, { surface })
    const c = createController(policy, true, random(17))
    for (let i = 0; i < 400000 && g.phase !== 'over'; i++) c.tick(g)
    assert.equal(g.phase, 'over', surface)
    assert.equal(g.score[g.winner], 7)
    for (const type of ['serve', 'hit', 'dash'])
      for (const seat of [0, 1]) assert.ok(events.has(type + seat), surface + ' ' + type + seat)
  }
})
