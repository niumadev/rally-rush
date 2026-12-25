import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Match } from '../src/game.js'
import { projectBall } from '../src/prediction.js'
import { Authority, encode } from '../src/authority.js'
import { orient } from '../src/online.js'
import { intent } from '../src/shots.js'

function until(g, check) {
  for (let i = 0; i < 900; i++) {
    if (check()) return
    g.tick(1 / 120)
  }
  assert.fail('Timed out: ' + check)
}
function contact(kind = 'flat', power = 0.82, y = 1.1, options = {}, age = 0, dz = 0.52) {
  const g = new Match(
    () => {},
    () => 0.75,
    true,
  )
  Object.assign(g, { phase: 'play', hitter: 1, rally: 1, bounces: 1 })
  Object.assign(g.ball, { x: 0.46, y, z: g.players[0].z - dz })
  g.press(0, { kind, power, ...options })
  g.buffer -= age
  assert.equal(g.tryReturn(0), true)
  return g
}
test('sweet spot boosts real exit velocity and accuracy, early or late contact loses pace', () => {
  const normal = contact('flat', 0.68),
    sweet = contact(),
    early = contact('flat', 0.82, 1.1, {}, 0.31),
    late = contact('flat', 0.82, 1.1, {}, 0, -0.1)
  assert.equal(sweet.shot.grade, 'perfect')
  assert.equal(early.shot.grade, 'early')
  assert.equal(late.shot.grade, 'late')
  assert.equal(sweet.shot.speed, Math.round(3.6 * Math.hypot(sweet.ball.vx, sweet.ball.vy, sweet.ball.vz)))
  for (const g of [normal, early, late]) {
    assert.ok(g.shot.speed < sweet.shot.speed)
    assert.ok(Math.abs(g.landing.x) > Math.abs(sweet.landing.x))
  }
})
test('topspin kicks forward, slice stays low, a soft slice drops short, lobs and overheads are distinct', () => {
  const top = contact('top'),
    slice = contact('slice'),
    flat = contact(),
    drop = contact('slice', 0.19)
  const lob = contact('lob'),
    smash = contact('top', 0.9, 2.16)
  assert.equal(smash.shot.kind, 'smash')
  assert.ok(smash.shot.speed > top.shot.speed)
  assert.equal(drop.shot.kind, 'drop')
  assert.ok(Math.abs(drop.landing.z) < 3.5)
  assert.ok(lob.landing.time > 1.6 * flat.landing.time)
  for (const g of [top, slice, flat, drop, lob, smash]) {
    until(g, () => g.landing.time - g.elapsed < 0.03)
    const projected = projectBall(g, 0.075)
    for (let k = 0; k < 9; k++) g.tick(1 / 120)
    assert.equal(g.bounces, 1)
    for (const key of ['x', 'y', 'z', 'vx', 'vy', 'vz'])
      assert.ok(Math.abs(projected[key] - g.ball[key]) < 1e-6)
    assert.equal(g.mark.out, false)
  }
  assert.ok(top.ball.vy > flat.ball.vy && flat.ball.vy > slice.ball.vy)
  assert.ok(top.ball.vz < flat.ball.vz && flat.ball.vz < slice.ball.vz)
})
test('an aimed out, an overcharged serve and a clean ace use the same line judge', () => {
  const wide = contact('top', 0.88, 1.12, { x: 4.85, z: -7.5 })
  until(wide, () => wide.phase === 'point')
  assert.equal(wide.reason, '出界')
  assert.ok(wide.mark.out)
  for (const power of [0.84, 1.25]) {
    const g = new Match(
      () => {},
      () => 0.5,
      true,
    )
    g.press(0, { kind: 'flat', power })
    until(g, () => g.phase === 'point')
    assert.equal(g.ace, power < 1)
    assert.equal(g.shot.grade, power < 1 ? 'perfect' : 'over')
    assert.equal(g.reason, power < 1 ? '二次落地' : '出界')
    until(g, () => g.phase === 'ready')
    assert.equal(g.ace, false)
    assert.equal(g.mark, null)
  }
})
test('a net cord deflects live and replaces the landing estimate', () => {
  const g = new Match(
    () => {},
    () => 0.5,
    true,
  )
  Object.assign(g.ball, { x: 0, y: 1, z: -10 })
  g.strike(1, 0, 8, false, 'cord')
  until(g, () => g.ball.cord)
  assert.equal(g.phase, 'play')
  const z = g.landing.z
  assert.ok(z > 0 && z < 7)
  until(g, () => !!g.mark)
  assert.equal(g.mark.z, z)
})
test('guest aim survives a mid-toss handoff and rotates with the contact and bounce', () => {
  const sim = new Authority()
  sim.game.score = [1, 1]
  sim.game.prepare()
  sim.input(1, { press: true, seq: 2, shot: { kind: 'top', x: 2.4, z: -5, power: 0.8 } })
  sim.advance(42)
  const host = new Authority(JSON.parse(encode(sim.frame())))
  host.advance(45)
  assert.ok(Math.abs(host.game.landing.x + 2.4) < 0.05)
  assert.ok(Math.abs(host.game.landing.z - 5) < 0.05)
  until(host.game, () => !!host.game.mark)
  const { game } = orient(JSON.parse(encode(host.frame())), 1)
  assert.ok(game.mark.x > 2 && game.mark.z < 0 && game.shot.z > 11)
  assert.equal(game.shot.grade, 'perfect')
})
test('rewind keeps a charged guest shot and sanitizes user-supplied parameters', () => {
  const sim = new Authority()
  const g = sim.game
  Object.assign(g, { phase: 'play', rally: 1, hitter: 0, bounces: 1 })
  Object.assign(g.ball, { x: 0, y: 1.08, z: g.players[1].z + 0.5, vx: 0, vy: 0, vz: -12 })
  sim.advance(18)
  sim.input(1, { press: true, seen: 0, seq: 1, shot: { kind: 'slice', power: 0.85, x: 2, z: -7 } }, 155)
  assert.equal(g.shot.kind, 'slice')
  assert.equal(g.shot.grade, 'perfect')
  assert.ok(g.ball.spin < 0 && Math.abs(g.landing.x + 2) < 0.05 && Math.abs(g.landing.z - 7) < 0.05)
  assert.equal(intent({ kind: 'smash', power: 0.95 }), null)
  assert.equal(intent({ kind: 'slice', power: NaN }), null)
  assert.deepEqual(intent({ kind: 'top', power: 99, x: -999, z: 60, vy: 99 }), {
    kind: 'top',
    power: 1.4,
    x: -6,
    z: -1,
  })
})

test('default serve stays in reach through a normal late tap at either baseline', () => {
  for (const server of [0, 1]) {
    const g = new Match(() => {}, () => 0.5, true)
    g.score = server ? [1, 1] : [0, 0]
    g.prepare()
    g.press(server)
    const receiver = 1 - server
    until(g, () => g.bounces === 1 && Math.abs(g.ball.z - g.players[receiver].z) < 0.15)
    g.press(receiver)
    g.tick(1 / 120)
    assert.equal(g.hitter, receiver)
    assert.equal(g.shot.kind, 'flat')
  }
})
