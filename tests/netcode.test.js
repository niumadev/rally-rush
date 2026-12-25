import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Authority, encode } from '../src/authority.js'
import { Presentation, projectBall } from '../src/prediction.js'
import { orient } from '../src/online.js'

function lateBall(age) {
  const sim = new Authority()
  const g = sim.game
  g.random = () => 0.5
  Object.assign(g.ball, { x: 0, y: 1.08, z: 11.8, vx: 0, vy: 0, vz: 12 })
  Object.assign(g, { phase: 'play', rally: 2, hitter: 1, bounces: 1 })
  sim.advance(age)
  return sim
}

test('a delayed swing recovers a valid contact 150ms ago only once', () => {
  const sim = lateBall(18)
  assert.ok(sim.game.ball.z > sim.game.players[0].z + 0.57)
  sim.input(0, { seq: 1, press: true, seen: 0 }, 150)
  assert.equal(sim.game.hitter, 0)
  assert.equal(sim.game.rally, 3)
  assert.ok(sim.game.ball.vz < 0)
  sim.input(0, { seq: 1, press: true, seen: 0 }, 150)
  assert.equal(sim.game.rally, 3)
  assert.equal(sim.frame().events.filter(([e]) => e === 'hit').length, 1)
})
test('rewind rejects impossible timing, out-of-reach shots and completed points', () => {
  for (const [age, rtt] of [
    [18, 1],
    [31, 400],
  ]) {
    const sim = lateBall(age)
    sim.input(0, { seq: 1, press: true, seen: 0 }, rtt)
    assert.equal(sim.game.rally, 2)
  }
  const miss = lateBall(0)
  miss.game.players[0].x = 5
  miss.advance(18)
  miss.input(0, { seq: 1, press: true, seen: 0 }, 150)
  assert.equal(miss.game.rally, 2)
  const after = lateBall(18)
  after.game.point(1, '二次落地')
  after.input(0, { press: true, seen: 0 }, 150)
  assert.deepEqual(after.game.score, [0, 1])
  assert.equal(after.game.phase, 'point')
})

test('handoff carries the in-flight ball, server, input acknowledgements and score', () => {
  const server = new Authority()
  server.game.score = [2, 1]
  server.game.prepare()
  server.input(1, { seq: 5, press: true, aim: 1 })
  server.advance(135)
  const host = new Authority(JSON.parse(encode(server.frame())))
  host.input(1, { seq: 5, press: true, aim: -1 })
  assert.equal(host.inputs[1].aim, 1)
  for (const sim of [host, server]) sim.advance(48)
  assert.equal(host.game.server, 1)
  assert.deepEqual(host.game.score, [2, 1])
  for (const key of ['x', 'y', 'z']) assert.ok(Math.abs(server.game.ball[key] - host.game.ball[key]) < 0.001)
})

test('movement prediction responds before server acknowledgement, for either seat', () => {
  for (const i of [0, 1]) {
    const server = new Authority()
    const view = new Presentation()
    const frame = JSON.parse(encode(server.frame()))
    const { game } = orient(frame, i)
    const x = game.players[0].x
    view.push(game, 0, 0, {}, 1000)
    const cmd = view.command({ x: 1 }, false, 1000)
    const output = view.sample(1080, 200, false)
    assert.ok(output.players[0].x > x + 0.1)
    assert.equal(game.players[0].x, x)
    server.input(i, cmd)
    server.advance(10)
    const updated = JSON.parse(encode(server.frame()))
    view.push(orient(updated, i).game, updated.tick, updated.ack[i], updated.inputs[i], 1280)
    assert.equal(view.pending.length, 0)
  }
})

test('local ball projection agrees with physics over the first bounce', () => {
  const sim = new Authority()
  sim.input(0, { press: true })
  while (!sim.game.landing || sim.game.landing.time - sim.game.elapsed > 0.04) sim.advance(1)
  const projected = projectBall(sim.game, 0.075)
  sim.advance(9)
  assert.equal(sim.game.bounces, 1)
  for (const key of ['x', 'y', 'z']) assert.ok(Math.abs(sim.game.ball[key] - projected[key]) < 0.001)
})
