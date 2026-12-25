import WebSocket from 'ws'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { orient } from '../src/online.js'
const origin = new URL(process.env.GAME_URL || 'http://127.0.0.1:5174').origin
const connect = (id) =>
  new WebSocket(origin + '/play' + (id ? '?room=' + id : ''), { origin, handshakeTimeout: 10000 })
const get = async (ws) => JSON.parse((await once(ws, 'message'))[0])
const a = connect()
const { id } = await get(a)
assert.ok(id)
const b = connect(id)
assert.equal((await get(b)).seat, 1)
const extra = connect(id)
assert.equal((await get(extra)).reason, '房间已满')
console.log('Room capacity enforced')
const peers = [a, b]
const timeout = setTimeout(() => {
  throw Error('room timeout')
}, 100000)
let count = 0,
  votes = 0,
  restarts = 0
for (const [index, peer] of peers.entries()) {
  peer.on('message', (data) => {
    const msg = JSON.parse(data)
    if (msg.type === 'restart') {
      restarts++
      return
    }
    if (msg.type !== 'frame') return
    const { game } = orient(msg, index)
    if (restarts === 2 && game.score[0] + game.score[1] === 0) {
      restarts++
      console.log('Both rematch requests accepted, fresh match')
      clearTimeout(timeout)
      for (const p of peers) p.close()
    } else if (game.phase === 'over') {
      assert.deepEqual(game.score, index ? [6, 7] : [7, 6])
      assert.equal(game.winner, index)
      assert.equal(count, 13)
      console.log('Final score in seat', index, game.score)
      votes++
      peer.send(JSON.stringify({ type: 'again' }))
    } else if (game.phase === 'ready' && !game.server && game.score[0] + game.score[1] === count && !votes) {
      assert.equal(index, Math.floor(count / 2) % 2)
      count++
      peer.send(JSON.stringify({ type: 'input', press: true }))
    }
  })
}
