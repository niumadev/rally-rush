import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Match, HALF, BASE, SERVICE } from '../src/game.js'

const step = 1 / 120
function advance(game, done, input = {}, seconds = 12) {
  for (let tick = 0; tick < seconds / step; tick++) {
    if (done()) return
    game.tick(step, input)
  }
  assert.fail('Timed out waiting for ' + done + ' during ' + game.phase + ', rally ' + game.rally)
}
function incoming(game, x = 0, z = 8, miss = '') {
  Object.assign(game.ball, { x: 0, y: 1.1, z: -10.7 })
  game.strike(1, x, z, false, miss)
}
test('serve toss, bounce, AI reception, held return and more than one exchange', () => {
  const events = []
  const g = new Match(
    (e) => events.push(e),
    () => 0.5,
  )
  g.press()
  assert.equal(g.phase, 'toss')
  advance(g, () => g.phase === 'play')
  assert.equal(g.hitter, 0)
  assert.ok(g.landing.x < 0 && g.landing.z >= -SERVICE)
  advance(g, () => g.rally >= 5, { hit: true })
  assert.ok(events.includes('bounce'))
  assert.equal(events.filter((e) => e === 'hit').length, 4)
  assert.deepEqual(g.score, [0, 0])
})
test('holding an arrow directs a serve, and aiming cannot affect the AI serve', () => {
  const g = new Match()
  g.press()
  advance(g, () => g.rally === 1, { aim: 1 })
  assert.ok(g.landing.x > 3 && g.landing.x < HALF)
  g.score = [1, 1]
  g.prepare()
  assert.equal(g.server, 1)
  const initial = g.target.x
  advance(g, () => g.rally === 1, { aim: -1 })
  assert.equal(g.landing.x, initial)
})
test('a buffered tap hits toward the requested sideline, a very early tap expires', () => {
  for (const direction of [-1, 1]) {
    const g = new Match(
      () => {},
      () => 0.5,
    )
    incoming(g)
    advance(g, () => g.ball.z >= 8.5)
    g.press()
    advance(g, () => g.hitter === 0, { aim: direction })
    assert.ok(g.landing.x * direction > 3.5)
  }
  const g = new Match()
  incoming(g)
  g.press()
  advance(g, () => g.phase === 'point')
  assert.equal(g.reason, '二次落地')
  assert.deepEqual(g.score, [0, 1])
})
test('long and wide balls go out, automatic returns leave faults alone', () => {
  for (const [x, z] of [
    [0, BASE + 0.15],
    [HALF + 0.2, 8],
    [-HALF - 0.2, 8],
  ]) {
    const g = new Match()
    incoming(g, x, z)
    advance(g, () => g.phase === 'point', { hit: true })
    assert.equal(g.reason, '出界')
    assert.deepEqual(g.score, [1, 0])
  }
})
test('a ball landing on the baseline or sideline is in', () => {
  for (const [x, z] of [
    [0, BASE],
    [HALF, 8],
  ]) {
    const g = new Match()
    incoming(g, x, z)
    advance(g, () => g.phase === 'point')
    assert.equal(g.reason, '二次落地')
    assert.deepEqual(g.score, [0, 1])
  }
})
test('a net hit or service fault awards a single point to the receiver', () => {
  const g = new Match()
  incoming(g, 1, 9, 'net')
  advance(g, () => g.phase === 'point')
  assert.equal(g.reason, '下网')
  advance(g, () => g.phase === 'ready')
  assert.deepEqual(g.score, [1, 0])
  Object.assign(g.ball, { x: 0, y: 2.55, z: 12 })
  g.strike(0, 0, -SERVICE - 0.3, true)
  advance(g, () => g.phase === 'point')
  assert.equal(g.reason, '出界')
  assert.deepEqual(g.score, [1, 1])
})
test('complete matches reach seven without deuce, swap service every two points and restart cleanly', () => {
  for (const winner of [0, 1]) {
    const g = new Match(
      () => {},
      () => 0.5,
    )
    for (let n = 0; n < 13; n++) {
      assert.equal(g.server, Math.floor(n / 2) % 2)
      const scoreFor = n < 12 ? n % 2 : winner
      incoming(g, scoreFor === 0 ? 5 : 0)
      advance(g, () => g.phase === 'point' || g.phase === 'over')
      assert.equal(g.score[0] + g.score[1], n + 1)
      if (n < 12) advance(g, () => g.phase === 'ready')
    }
    assert.equal(g.phase, 'over')
    assert.equal(g.winner, winner)
    assert.equal(g.score[winner], 7)
    g.reset()
    assert.deepEqual(g.score, [0, 0])
    assert.equal(g.longest, 0)
    assert.equal(g.phase, 'ready')
    assert.equal(g.server, 0)
  }
})

test('multiplayer requires the designated human server and mirrors the guest controller', () => {
  const g = new Match(
    () => {},
    () => 0.5,
    true,
  )
  g.score = [1, 1]
  g.prepare()
  const start = g.players[1].x
  g.press(0)
  for (let i = 0; i < 360; i++) g.tick(step, {})
  assert.equal(g.phase, 'ready')
  g.tick(step, {}, { x: 1 })
  assert.ok(g.players[1].x < start)
  g.press(1)
  while (g.phase === 'toss') g.tick(step, {}, { aim: 1 })
  assert.equal(g.hitter, 1)
  assert.ok(g.landing.x < -3)
  assert.ok(g.landing.z > 0)
})

test('a network player never has their shot returned by an AI stand-in', () => {
  const g = new Match(
    () => {},
    () => 0.5,
    true,
  )
  g.press()
  advance(g, () => g.phase === 'point')
  assert.deepEqual(g.score, [1, 0])
  assert.equal(g.rally, 1)
})
