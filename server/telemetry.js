import { percentile, reasonCode, reasons } from '../src/netstats.js'
import { randomBytes } from 'node:crypto'
import { request } from 'node:http'
import { resolve } from 'node:path'

export const monitorSocket = resolve('.artifacts/monitor.sock')

const validMs = (ms) => Number.isInteger(ms) && ms >= 0 && ms <= 10000
const routesMeasured = ['direct', 'server', 'relay']
function distribution(values) {
  const sorted = values.slice().sort((a, b) => a - b)
  return { samples: sorted.length, median: percentile(sorted, 0.5), p95: percentile(sorted, 0.95) }
}
function summary(samples) {
  const jitter = samples.map((s) => s.jitter).filter(validMs)
  return {
    ...distribution(samples.map((s) => s.ms)),
    jitter: jitter.length ? Math.round(jitter.reduce((total, ms) => total + ms, 0) / jitter.length) : null,
    high: samples.filter((s) => s.ms > 170).length,
  }
}

// Keep only aggregate counters, bounded connection events and anonymous live rows.
// Never export the invitation code, client addresses, SDP, ICE or gameplay inputs.
export class RoomMetrics {
  constructor(now = Date.now()) {
    this.started = now
    this.session = randomBytes(5).toString('hex')
    this.live = new Map()
    this.events = []
    this.sequence = 0
    this.success = 0
    this.failure = 0
    this.drops = 0
    this.latencies = Object.fromEntries(routesMeasured.map((mode) => [mode, []]))
    this.entries = { create: [], join: [] }
    this.causes = {}
    this.denied = { expired: 0, full: 0, busy: 0 }
  }
  log(row, type, now, reason) {
    this.events.unshift({ room: row.number, type, at: now, reason })
    if (this.events.length > 50) this.events.pop()
  }
  update(room, action, now = Date.now()) {
    let row = this.live.get(room)
    if (action === 'join') {
      if (!row) {
        row = {
          number: ++this.sequence,
          created: now,
          mode: 'waiting',
          latency: [null, null],
          reported: [false, false],
        }
        this.live.set(room, row)
        this.log(row, 'create', now)
      } else {
        row.mode = 'connecting'
        row.joined = now
        this.log(row, 'join', now)
      }
      return
    }
    if (!row) return
    if (action === 'close') {
      this.live.delete(room)
      this.log(row, 'close', now)
      return
    }
    if (action === 'mode') {
      if (room.mode === row.mode) return
      if (room.mode === 'direct') this.success++
      if (room.mode === 'server' && row.mode === 'connecting') this.failure++
      if (room.mode === 'relay') this.drops++
      let reason
      if (room.mode === 'relay' || (room.mode === 'server' && row.mode === 'connecting')) {
        reason = reasons[reasonCode(room.fallbackCode)]
        this.causes[reason] = (this.causes[reason] || 0) + 1
        row.reason = reason
      }
      row.mode = room.mode
      row.latency = [null, null]
      this.log(row, room.mode, now, reason)
    }
  }
  reportEntry(room, seat, ms) {
    const row = this.live.get(room)
    if (!row || row.reported[seat] !== false || !Number.isInteger(ms) || ms < 0 || ms > 15000) return
    row.reported[seat] = true
    const bucket = seat === 0 ? this.entries.create : this.entries.join
    bucket.push(ms)
    if (bucket.length > 1024) bucket.shift()
  }
  report(room, seat, msg, now = Date.now()) {
    const row = this.live.get(room)
    if (!row || !routesMeasured.includes(row.mode) || row.mode !== msg.mode || !validMs(msg.ms)) return
    if (row.latency[seat] && now - row.latency[seat].at < 3500) return
    const jitter = validMs(msg.jitter) ? msg.jitter : null
    row.latency[seat] = { ms: msg.ms, jitter, at: now }
    // Legacy clients only supply smoothed ping. Don't mix it into raw RTT percentiles.
    if (validMs(msg.sample)) {
      const bucket = this.latencies[row.mode]
      bucket.push({ ms: msg.sample, jitter })
      if (bucket.length > 1024) bucket.shift()
    }
  }
  snapshot(now = Date.now()) {
    const rooms = []
    for (const [room, row] of this.live) {
      rooms.push({
        number: row.number,
        created: row.created,
        mode: row.mode,
        players: room.peers.length,
        state:
          room.peers.length === 1
            ? 'waiting'
            : room.over
              ? 'over'
              : room.paused !== null
                ? 'paused'
                : 'paired',
        reason: row.reason,
        jitter: row.latency.map((sample) => (sample && now - sample.at < 15000 ? sample.jitter : null)),
        ping: row.latency.map((sample) => (sample && now - sample.at < 15000 ? sample.ms : null)),
      })
    }
    return {
      session: this.session,
      started: this.started,
      at: now,
      success: this.success,
      failure: this.failure,
      drops: this.drops,
      quality: Object.fromEntries(routesMeasured.map((mode) => [mode, summary(this.latencies[mode])])),
      entries: { create: distribution(this.entries.create), join: distribution(this.entries.join) },
      causes: { ...this.causes },
      denied: { ...this.denied },
      rooms,
      events: this.events.slice(),
    }
  }
}

// Best effort, one small async write at a time. A slow or offline monitor cannot
// block the simulation or accumulate queued snapshots.
export function publish(metrics, socketPath = monitorSocket) {
  let pending
  const timer = setInterval(() => {
    if (pending) return
    const done = () => {
      pending = null
    }
    pending = request({ socketPath, path: '/ingest', method: 'POST', agent: false, timeout: 900 }, (res) => {
      res.resume()
    })
    pending.once('timeout', () => pending?.destroy())
    pending.on('error', () => {})
    pending.once('close', done)
    pending.end(JSON.stringify(metrics.snapshot()))
  }, 2000)
  timer.unref()
  return () => {
    clearInterval(timer)
    pending?.destroy()
  }
}

// Only expose the viewer and its read-only API. The management and ingestion
// endpoints are reachable solely over the private Unix socket.
const routes = new Set(['/monitor/', '/monitor/ui.js', '/monitor/ui.css', '/monitor/data'])
export function viewer(req, res, socketPath = monitorSocket) {
  if (!routes.has(req.url) || req.method !== 'GET') return false
  const upstream = request(
    {
      socketPath,
      path: req.url,
      method: 'GET',
      agent: false,
      timeout: 1800,
      headers: { authorization: req.headers.authorization || '' },
    },
    (response) => {
      res.writeHead(response.statusCode, response.headers)
      response.pipe(res)
    },
  )
  upstream.once('timeout', () => upstream.destroy())
  upstream.on('error', () => {
    if (!res.headersSent) res.writeHead(503, { 'content-type': 'text/plain; charset=utf-8' })
    res.end('监控服务暂不可用')
  })
  res.on('close', () => upstream.destroy())
  upstream.end()
  return true
}
