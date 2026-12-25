import { reasonCode } from '../src/netstats.js'
import { courtOptions } from '../src/courts.js'
import { formatOf } from '../src/rules.js'
import { randomBytes } from 'node:crypto'
import { WebSocket, WebSocketServer } from 'ws'
import { Authority, encode, HZ } from '../src/authority.js'

function send(ws, data) {
  if (ws.bufferedAmount > 256 * 1024) return ws.terminate()
  if (ws.readyState === WebSocket.OPEN) ws.send(typeof data === 'string' ? data : JSON.stringify(data))
}
const broadcast = (room, data) => room.peers.forEach((peer) => send(peer, data))

// Start with server physics. A successful two-sided handshake transfers one
// snapshot to the host. Never run two clocks for the same game.
function handoff(room) {
  if (room.mode !== 'server' || room.paused !== null || room.over || !room.peers.every((p) => p.direct))
    return
  const snapshot = room.engine.frame()
  room.mode = 'direct'
  room.metrics?.update(room, 'mode')
  room.engine = null
  broadcast(room, encode({ type: 'handoff', snapshot }))
}
function fallback(room, code) {
  if (room.failed) return
  room.failed = true
  room.fallbackCode = reasonCode(code)
  if (room.mode === 'direct') room.mode = 'relay'
  room.metrics?.update(room, 'mode')
  broadcast(room, { type: 'fallback', mode: room.mode, code: room.fallbackCode })
}

export function attachRooms(server, metrics) {
  const rooms = new Map()
  const wss = new WebSocketServer({ noServer: true, maxPayload: 16384 })
  function upgrade(req, socket, head) {
    if (!req.url.startsWith('/play')) return
    const url = new URL(req.url, 'http://localhost')
    if (url.pathname !== '/play') return
    if (!['http://' + req.headers.host, 'https://' + req.headers.host].includes(req.headers.origin)) {
      socket.destroy()
      return
    }
    wss.handleUpgrade(req, socket, head, (ws) =>
      connect(
        ws,
        url.searchParams.get('room'),
        formatOf(url.searchParams.get('format')),
        courtOptions(Object.fromEntries(url.searchParams)),
      ),
    )
  }
  server.on('upgrade', upgrade)
  function closeRoom(room, reason) {
    if (!rooms.delete(room.id)) return
    metrics?.update(room, 'close')
    for (const peer of room.peers) {
      send(peer, { type: 'closed', reason })
      peer.close()
    }
  }
  function connect(ws, id, format, court) {
    ws.on('error', () => ws.terminate())
    if (wss.clients.size > 128) {
      if (metrics) metrics.denied.busy++
      send(ws, { type: 'closed', reason: '当前服务器已满，请稍后重试。', retry: true })
      return ws.close()
    }
    const seat = id === null ? 0 : 1
    let room
    if (!seat) {
      id = randomBytes(12).toString('hex')
      room = {
        id,
        metrics,
        format,
        court,
        engine: new Authority(undefined, format, court),
        mode: 'server',
        peers: [],
        paused: null,
        votes: new Set(),
        last: Date.now(),
      }
      rooms.set(id, room)
    } else {
      room = rooms.get(id)
      if (!room || room.peers.length !== 1) {
        if (metrics) metrics.denied[room ? 'full' : 'expired']++
        send(ws, { type: 'closed', reason: room ? '房间已满' : '房间已失效' })
        ws.close()
        return
      }
    }
    room.peers.push(ws)
    metrics?.update(room, 'join')
    room.last = Date.now()
    send(ws, { type: 'seat', id, seat, format: room.format, ...room.court })
    if (seat) send(room.peers[0], { type: 'paired' })
    ws.alive = true
    ws.on('pong', () => (ws.alive = true))
    ws.on('close', () => closeRoom(room, '对方已离开房间'))
    let credits = 120,
      lastPacket = Date.now(),
      signals = 0
    ws.on('message', (raw) => {
      const now = Date.now()
      credits = Math.min(120, credits + (now - lastPacket) * 0.095) - 1
      lastPacket = now
      if (credits < 0) return ws.close(1008)
      if (!rooms.has(id)) return
      let msg
      try {
        msg = JSON.parse(raw)
      } catch {
        return
      }
      if (!msg || typeof msg.type !== 'string') return
      if (msg.type === 'ping' && Number.isFinite(msg.at)) {
        // The first ping can arrive while the host is still alone.
        if (msg.entryMs !== undefined) metrics?.reportEntry(room, seat, msg.entryMs)
        return send(ws, { type: 'pong', at: msg.at })
      }
      if (room.peers.length !== 2) return
      const other = room.peers[1 - seat]
      switch (msg.type) {
        case 'latency':
          metrics?.report(room, seat, msg)
          return
        case 'signal':
          if (!room.failed && ++signals <= 64) send(other, { type: 'signal', data: msg.data })
          return
        case 'direct':
          if (!room.failed) {
            ws.direct = true
            handoff(room)
          }
          return
        case 'fallback':
          return fallback(room, msg.code)
        case 'relay':
          // Strict routing. A guest cannot publish frames or impersonate room controls.
          if (room.mode !== 'relay' || !msg.data) return
          if (
            ['ping', 'pong'].includes(msg.data.type) ||
            (seat ? msg.data.type === 'input' : msg.data.type === 'frame')
          )
            send(other, { type: 'relay', data: msg.data })
          if (msg.data.type !== 'input') return
          break
        case 'input':
          if (room.paused !== null || room.over || !room.engine) return
          room.engine.input(seat, msg, ws.rtt || 0)
          break
        case 'active':
          if (seat || room.engine) return
          break
        case 'finished':
          if (seat || room.engine || room.over || msg.data?.game?.phase !== 'over') return
          room.over = true
          room.paused = null
          // Reliable terminal snapshot even if the peer link drops on match point.
          send(other, { type: 'final', data: msg.data })
          break
        case 'pause':
          if (room.over || room.paused !== null) return
          room.paused = seat
          room.engine?.clear()
          broadcast(room, { type: 'pause', seat })
          break
        case 'resume':
          if (room.paused !== seat) return
          room.paused = null
          broadcast(room, { type: 'resume' })
          handoff(room)
          break
        case 'again':
          if (!room.over) return
          room.votes.add(seat)
          if (room.votes.size === 2) {
            room.votes.clear()
            room.over = false
            if (room.mode !== 'direct') {
              room.mode = 'server'
              metrics?.update(room, 'mode')
              room.engine = new Authority(undefined, room.format, room.court)
            }
            broadcast(room, { type: 'restart', mode: room.mode })
            if (!room.failed) handoff(room)
          } else broadcast(room, { type: 'again', seat })
          break
        default:
          return
      }
      room.last = now
    })
    // WebSocket ping control frames measure the actual path to this endpoint.
    ws.on('pong', (data) => {
      const rtt = Date.now() - Number(data.toString())
      if (rtt >= 0 && rtt < 5000) ws.rtt = rtt
    })
    ws.ping(String(Date.now()))
  }
  const heartbeat = setInterval(() => {
    for (const peer of wss.clients) {
      if (!peer.alive) peer.terminate()
      else {
        peer.alive = false
        peer.ping(String(Date.now()))
      }
    }
    for (const room of rooms.values()) {
      if (Date.now() - room.last > 15 * 60 * 1000) closeRoom(room, '房间长时间未操作，已关闭')
    }
  }, 15000)
  let previous = performance.now(),
    elapsed = 0
  const clock = setInterval(() => {
    const now = performance.now()
    elapsed += Math.min(0.1, (now - previous) / 1000)
    previous = now
    const steps = Math.floor(elapsed * HZ)
    elapsed -= steps / HZ
    for (const room of rooms.values()) {
      const { peers, engine } = room
      if (!engine || peers.length !== 2 || room.paused !== null || room.over) continue
      engine.advance(steps)
      room.over = engine.game.phase === 'over'
      broadcast(room, encode(engine.frame()))
    }
  }, 1000 / 30)
  function dispose() {
    clearInterval(clock)
    clearInterval(heartbeat)
    server.off('upgrade', upgrade)
    for (const ws of wss.clients) ws.terminate()
    wss.close()
  }
  server.once('close', dispose)
  return wss
}
