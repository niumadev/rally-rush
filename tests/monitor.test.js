import test from 'node:test'
import assert from 'node:assert/strict'
import { RoomMetrics } from '../server/telemetry.js'
import { LatencyWindow, reasonCode } from '../src/netstats.js'

test('telemetry tracks one first negotiation per paired room and preserves anonymity', () => {
  const data = new RoomMetrics(1)
  const room = { id: 'private-invite', peers: [{ ip: 'private-address' }], paused: null }
  data.update(room, 'join')
  assert.equal(data.snapshot().rooms[0].mode, 'waiting')
  room.peers.push({})
  data.update(room, 'join')
  room.mode = 'direct'
  data.update(room, 'mode')
  data.update(room, 'mode')
  const snapshot = data.snapshot()
  assert.equal(snapshot.success, 1)
  assert.ok(!JSON.stringify(snapshot).includes('private-'))
  room.mode = 'relay'
  data.update(room, 'mode')
  room.mode = 'server'
  data.update(room, 'mode')
  assert.equal(data.snapshot().failure, 0)
  assert.equal(data.snapshot().drops, 1)
  data.update(room, 'close')
  assert.equal(data.snapshot().rooms.length, 0)
  assert.equal(data.snapshot().success, 1)
  const second = { peers: [{}, {}], mode: 'server' }
  data.update(second, 'join')
  data.update(second, 'join')
  data.update(second, 'mode')
  assert.equal(data.snapshot().failure, 1)
})

test('ping reports are seat-specific, expire, and cannot survive transport changes', () => {
  const data = new RoomMetrics()
  const room = { peers: [{}, {}], mode: 'direct', paused: 1 }
  for (const event of ['join', 'join', 'mode']) data.update(room, event)
  data.report(room, 0, { mode: 'direct', ms: 49 }, 1100)
  data.report(room, 1, { mode: 'direct', ms: 53 }, 2100)
  data.report(room, 1, { mode: 'direct', ms: -10 }, 3100)
  data.report(room, 1, { mode: 'server', ms: 9999 }, 3100)
  assert.deepEqual(data.snapshot(4000).rooms[0].ping, [49, 53])
  assert.equal(data.snapshot(4000).rooms[0].state, 'paused')
  assert.deepEqual(data.snapshot(16100).rooms[0].ping, [null, 53])
  room.mode = 'relay'
  data.update(room, 'mode')
  assert.deepEqual(data.snapshot(16500).rooms[0].ping, [null, null])
})

test('quality aggregates are bounded and exclude duplicate, smoothed and wrong-route samples', () => {
  const data = new RoomMetrics()
  const room = { peers: [{}, {}], mode: 'direct' }
  for (const event of ['join', 'join', 'mode']) data.update(room, event)
  data.report(room, 0, { mode: 'direct', ms: 99 }, 0)
  data.report(room, 0, { mode: 'direct', ms: 88, sample: 80, jitter: 3 }, 5000)
  data.report(room, 0, { mode: 'direct', ms: 112, sample: 600, jitter: 99 }, 5100)
  data.report(room, 1, { mode: 'direct', ms: 150, sample: 190, jitter: 9 }, 6000)
  const snap = data.snapshot(20000)
  assert.deepEqual(snap.rooms[0].jitter, [null, 9])
  assert.deepEqual(snap.quality.direct, { samples: 2, median: 80, p95: 190, high: 1, jitter: 6 })
  room.mode = 'relay'
  room.fallbackCode = 'private-credential'
  data.update(room, 'mode')
  data.report(room, 0, { mode: 'direct', ms: 50, sample: 90 }, 21000)
  for (let i = 0; i <= 1024; i++)
    data.report(room, 0, { mode: 'relay', ms: 90, sample: i ? 170 : 199 }, 25000 + i * 5000)
  const result = data.snapshot()
  assert.equal(result.quality.relay.samples, 1024)
  assert.equal(result.quality.relay.high, 0)
  assert.equal(result.quality.direct.samples, 2)
  assert.equal(result.quality.server.samples, 0)
  assert.deepEqual(result.causes, { 直连不可用: 1 })
  assert.ok(!JSON.stringify(result).includes('private-credential'))
})

test('recent latency uses the last 20 probes in arrival order for jitter and nearest rank for P95', () => {
  const window = new LatencyWindow()
  assert.deepEqual(window.stats(), { count: 0, jitter: null, p95: null })
  window.add(500)
  assert.equal(window.stats().jitter, null)
  for (let i = 1; i <= 20; i++) window.add(i)
  assert.deepEqual(window.stats(), { count: 20, jitter: 1, p95: 19 })
  window.add(58)
  assert.deepEqual(window.stats(), { count: 20, jitter: 3, p95: 20 })
  assert.equal(reasonCode('toString'), 'unknown')
  assert.equal(reasonCode('heartbeat'), 'heartbeat')
})

test('entry metrics count each seat once, independent of route, and bound each distribution', () => {
  const data = new RoomMetrics()
  const room = { peers: [{}] }
  data.update(room, 'join')
  for (const bad of [undefined, null, NaN, -1, 3.5, '17', 15001]) data.reportEntry(room, 0, bad)
  assert.deepEqual(data.snapshot().entries.create, { samples: 0, median: null, p95: null })
  data.reportEntry(room, 0, 14950)
  room.peers.push({})
  data.update(room, 'join')
  data.reportEntry(room, 1, 55)
  room.mode = 'direct'
  data.update(room, 'mode')
  data.reportEntry(room, 1, 260)
  data.reportEntry(room, 0, 600)
  data.update(room, 'close')
  assert.deepEqual(data.snapshot().entries, {
    create: { samples: 1, median: 14950, p95: 14950 },
    join: { samples: 1, median: 55, p95: 55 },
  })
  for (let n = 1; n <= 1024; n++) {
    data.update(room, 'join')
    data.reportEntry(room, 0, n)
    data.update(room, 'close')
  }
  assert.deepEqual(data.snapshot().entries.create, { samples: 1024, median: 512, p95: 973 })
  assert.equal(data.snapshot().entries.join.samples, 1)
})
