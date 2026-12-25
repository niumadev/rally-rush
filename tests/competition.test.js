import test from 'node:test'
import assert from 'node:assert/strict'
import { Match } from '../src/game.js'
import { scoreText, situation, serviceFault } from '../src/rules.js'
import { chooseReturn, computerServe } from '../src/tactics.js'
import { Authority, encode } from '../src/authority.js'
import { Presentation } from '../src/prediction.js'
import { orient } from '../src/online.js'

const match = (format = 'classic') =>
  new Match(
    () => {},
    () => 0.5,
    true,
    { format },
  )
function until(g, done) {
  for (let i = 0; i < 800; i++) {
    if (done()) return
    g.tick(1 / 120)
  }
  assert.fail('Timeout ' + g.phase)
}
function win(g, seat) {
  g.point(seat, '二次落地')
  if (g.phase !== 'over') until(g, () => g.phase === 'ready')
}
function serve(g, x, z, miss = '') {
  Object.assign(g.ball, { x: g.players[g.server].x, y: 2.6, z: g.server ? -12 : 12 })
  g.strike(g.server, x, z, true, miss)
  until(g, () => g.phase !== 'play')
}
test('classic plays repeated deuce, advantage, break point, games, match and clean reset', () => {
  const g = match()
  for (const [i, text] of [
    [0, '15'],
    [1, '15'],
    [0, '30'],
    [1, '30'],
    [1, '40'],
    [0, '40'],
  ]) {
    win(g, i)
    assert.equal(scoreText(g, i), text)
  }
  assert.equal(situation(g), '平分')
  for (let k = 0; k < 4; k++) {
    win(g, 1)
    assert.equal(scoreText(g, 1), 'AD')
    assert.match(situation(g), /破发点/)
    win(g, 0)
    assert.equal(situation(g), '平分')
  }
  win(g, 0)
  win(g, 0)
  assert.deepEqual(g.games, [1, 0])
  assert.deepEqual(g.score, [0, 0])
  assert.equal(g.server, 1)
  for (const i of [1, 0, 1, 0]) {
    for (let n = 0; n < 3; n++) win(g, i)
    if (g.games[i] === 2) assert.equal(situation(g), '赛点')
    win(g, i)
  }
  assert.deepEqual(g.games, [3, 2])
  assert.equal(g.phase, 'over')
  g.reset()
  assert.equal(g.format, 'classic')
  assert.deepEqual(g.games, [0, 0])
  assert.equal(g.attempt, 1)
})
test('tiebreak rotates after one then every two, requires a two point lead', () => {
  const g = match('tiebreak')
  for (let i = 0; i < 16; i++) {
    assert.equal(g.server, [0, 1, 1, 0][i % 4])
    win(g, i % 2)
    assert.equal(g.phase, 'ready')
  }
  win(g, 1)
  win(g, 1)
  assert.equal(g.phase, 'over')
  assert.deepEqual(g.score, [8, 10])
})
test('wrong box, net and double fault, then alternate sides. Both service lines are inclusive', () => {
  const g = match()
  assert.ok(!serviceFault(g, 0, -6.4))
  serve(g, 2, -5)
  assert.equal(g.phase, 'retry')
  assert.equal(g.attempt, 2)
  assert.deepEqual(g.score, [0, 0])
  until(g, () => g.phase === 'ready')
  assert.equal(g.server, 0)
  assert.ok(g.players[0].x > 0)
  serve(g, -2, -5, 'net')
  assert.equal(g.reason, '双误')
  assert.deepEqual(g.score, [0, 1])
  until(g, () => g.phase === 'ready')
  assert.equal(g.attempt, 1)
  assert.ok(g.players[0].x < 0)
  assert.ok(g.target.x > 0)
  serve(g, 4.115, -6.4)
  assert.equal(g.ace, true)
  assert.deepEqual(g.score, [1, 1])
})
test('legal net cord replays the same service, including a second serve. Wide cord counts as a fault', () => {
  const g = match()
  serve(g, -2, -5, 'cord')
  assert.equal(g.reason, '擦网重发')
  assert.equal(g.attempt, 1)
  until(g, () => g.phase === 'ready')
  serve(g, 2, -5, 'cord')
  assert.equal(g.attempt, 2)
  until(g, () => g.phase === 'ready')
  serve(g, -2, -5, 'cord')
  assert.equal(g.reason, '擦网重发')
  assert.equal(g.attempt, 2)
  assert.deepEqual(g.score, [0, 0])
  until(g, () => g.phase === 'ready')
  serve(g, -2, -5)
  assert.equal(g.ace, true)
})
test('formal service cannot be intercepted before it bounces and aiming follows both courts', () => {
  for (const server of [0, 1])
    for (const odd of [0, 1]) {
      const g = match()
      g.games = [server, 0]
      g.score = [odd, 0]
      g.prepare()
      const sign = (server ? -1 : 1) * (odd ? -1 : 1)
      const c = { x: -sign * (server ? -1 : 1), aim: 1 }
      for (let i = 0; i < 90; i++) g.tick(1 / 120, c, c)
      assert.ok(g.players[server].x * sign > 0)
      assert.ok(g.target.x * sign < 0)
      g.press(server)
      until(g, () => g.phase === 'play')
      assert.ok(!serviceFault(g, g.landing.x, g.landing.z))
      const r = g.players[1 - server]
      Object.assign(g.ball, { x: r.x, z: r.z, y: 1 })
      g.press(1 - server)
      assert.ok(!g.tryReturn(1 - server))
    }
})
test('dash has inertia, reach, recovery, cooldown, court limits and no repeated input', () => {
  const g = match()
  assert.ok(!g.dash(0, { x: 1 }))
  Object.assign(g, { phase: 'play', hitter: 1, rally: 1, bounces: 1 })
  const p = g.players[0]
  Object.assign(g.ball, { x: p.x + 2.27, z: p.z - 0.45, y: 1 })
  g.press()
  assert.ok(!g.tryReturn(0))
  assert.ok(g.dash(0, { x: 1 }))
  assert.ok(g.tryReturn(0))
  for (let i = 0; i < 38; i++) g.moveHuman(0, { x: -1 }, 1 / 120)
  assert.ok(p.x > 4 && p.vx > 0)
  assert.ok(!g.dash(0, { x: 1 }))
  for (let i = 0; i < 120; i++) g.moveHuman(0, { x: 1 }, 1 / 120)
  assert.equal(p.x, 6)
  assert.ok(g.dash(0, { x: -1 }))
})
test('guest dash rotates, survives handoff, is predicted once, and respects sequence IDs', () => {
  const sim = new Authority(undefined, 'tiebreak')
  sim.game.press()
  sim.advance(90)
  const frame = JSON.parse(encode(sim.frame()))
  const view = new Presentation()
  const { game } = orient(frame, 1)
  view.push(game, 90, 0, {}, 1000)
  const cmd = view.command({ dash: true, x: 1, z: 0 }, false, 1000)
  assert.ok(view.sample(1080, 100, false).players[0].x > game.players[0].x + 0.8)
  sim.input(1, cmd)
  sim.advance(9)
  const host = new Authority(JSON.parse(encode(sim.frame())))
  host.input(1, cmd)
  const guest = orient(JSON.parse(encode(host.frame())), 1).game
  assert.equal(guest.format, 'tiebreak')
  assert.equal(guest.players[0].dx, 1)
  assert.ok(guest.players[0].slide < 0.26 && guest.players[0].slide > 0.22)
  assert.ok(guest.players[0].x > game.players[0].x + 0.8)
})
test('AI chooses space, lob, drop, changes pace, makes more errors under pressure and serves safer on second', () => {
  const g = match()
  g.random = () => 0.4
  g.players[0].x = -3
  g.rally = 3
  g.shot = { speed: 60 }
  g.ball.x = g.players[1].x
  assert.ok(chooseReturn(g).x > 2)
  g.players[0].z = 3
  assert.equal(chooseReturn(g).kind, 'lob')
  g.players[0].z = 13
  g.random = () => 0.13
  assert.equal(chooseReturn(g).kind, 'drop')
  g.shot.speed = 115
  assert.equal(chooseReturn(g).miss, 'net')
  g.random = () => 0.5
  g.level = 'easy'
  const easy = chooseReturn(g).pace
  g.level = 'hard'
  assert.ok(chooseReturn(g).pace > easy)
  g.games = [0, 1]
  g.prepare()
  Object.assign(g.ball, { y: 2.6 })
  computerServe(g)
  const speed = g.shot.speed
  g.attempt = 2
  computerServe(g)
  assert.ok(g.shot.speed < speed)
  assert.ok(!serviceFault(g, g.landing.x, g.landing.z))
})

test('ordinary assisted returns can reach central second serves at all three levels', () => {
  for (const level of ['easy', 'normal', 'hard']) {
    const g = new Match(
      () => {},
      () => 0.5,
      false,
      { format: 'classic', level },
    )
    g.games = [1, 0]
    g.prepare()
    g.attempt = 2
    for (let i = 0; i < 900 && g.rally < 2; i++) g.tick(1 / 120, { hit: true })
    assert.equal(g.rally, 2, level)
  }
})
