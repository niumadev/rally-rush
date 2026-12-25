import { LatencyWindow, reasonCode } from './netstats.js'
import { courtOptions, surfaces } from './courts.js'
import { formats } from './rules.js'
import { Authority, encode, HZ } from './authority.js'
import { Presentation } from './prediction.js'
import { names } from './shots.js'
import { Peer } from './peer.js'

// Each client sees themselves at the near baseline. Local handedness and swing
// height stay the same when rotating the court through 180 degrees.
export function orient({ game, target, events }, seat) {
  game.target = target
  if (!seat) return { game, events }
  game.players.reverse()
  game.score.reverse()
  game.games?.reverse()
  for (const p of game.players) {
    p.dx = -p.dx
    p.dz = -p.dz
  }
  for (const field of ['server', 'hitter', 'winner']) {
    if (game[field] != null) game[field] = 1 - game[field]
  }
  for (const obj of [...game.players, game.ball, target, game.landing, game.shot, game.mark]) {
    if (!obj) continue
    obj.x = -obj.x
    obj.z = -obj.z
    if ('vx' in obj) {
      obj.vx = -obj.vx
      obj.vz = -obj.vz
    }
  }
  return { game, events: events.map(([type, i]) => [type, i == null ? null : 1 - i]) }
}

// The remote host is an untrusted browser. Restrict the fields reaching the HUD.
function validFrame(f) {
  const g = f?.game
  const position = (p) => p && Number.isFinite(p.x) && Number.isFinite(p.z)
  return (
    f?.type === 'frame' &&
    Number.isSafeInteger(f.tick) &&
    g &&
    ['ready', 'toss', 'play', 'retry', 'point', 'over'].includes(g.phase) &&
    typeof g.surface === 'string' &&
    Object.hasOwn(surfaces, g.surface) &&
    ['day', 'night'].includes(g.lighting) &&
    typeof g.format === 'string' &&
    Object.hasOwn(formats, g.format) &&
    Array.isArray(g.games) &&
    g.games.length === 2 &&
    g.games.every((n) => Number.isInteger(n) && n >= 0 && n <= 3) &&
    [1, 2].includes(g.attempt) &&
    Number.isSafeInteger(g.rally) &&
    Number.isSafeInteger(g.longest) &&
    Array.isArray(g.score) &&
    g.score.length === 2 &&
    g.score.every((n) => Number.isSafeInteger(n) && n >= 0) &&
    Array.isArray(g.players) &&
    g.players.length === 2 &&
    g.players.every(
      (p) =>
        position(p) &&
        [p.dx, p.dz, p.cooldown, p.slide].every(Number.isFinite) &&
        (!p.kind || (typeof p.kind === 'string' && Object.hasOwn(names, p.kind))),
    ) &&
    position(g.ball) &&
    position(f.target) &&
    (!g.shot ||
      (position(g.shot) &&
        Number.isFinite(g.shot.y) &&
        Number.isFinite(g.shot.speed) &&
        typeof g.shot.kind === 'string' &&
        Object.hasOwn(names, g.shot.kind) &&
        typeof g.shot.grade === 'string')) &&
    (!g.mark || (position(g.mark) && Number.isFinite(g.mark.life))) &&
    (!g.landing || position(g.landing)) &&
    ['', '出界', '下网', '二次落地', '双误', '擦网重发'].includes(g.reason) &&
    Array.isArray(f.events) &&
    f.events.every((e) => Array.isArray(e) && typeof e[0] === 'string') &&
    Array.isArray(f.ack) &&
    Array.isArray(f.inputs) &&
    f.inputs[0] &&
    f.inputs[1]
  )
}

export class Online {
  constructor(id, receive, format = 'quick', court) {
    this.receive = receive
    this.view = new Presentation()
    this.mode = 'server'
    this.lastTick = -1
    this.round = 0
    this.early = []
    this.resetStats()
    const url = new URL('/play', location.href)
    url.protocol = location.protocol === 'https:' ? 'wss:' : 'ws:'
    if (id) url.searchParams.set('room', id)
    else {
      url.searchParams.set('format', format)
      for (const [key, value] of Object.entries(courtOptions(court))) url.searchParams.set(key, value)
    }
    this.connectAt = performance.now()
    try {
      this.ws = new WebSocket(url)
    } catch {
      queueMicrotask(() => this.close('浏览器无法打开房间连接，请检查网页权限或更换浏览器。', true))
      return
    }
    this.slowTimer = setTimeout(() => this.receive({ type: 'slow', retry: false }), 3000)
    this.retryTimer = setTimeout(() => this.receive({ type: 'slow', retry: true }), 8000)
    this.timeout = setTimeout(() => this.close('连接房间超时，请检查网络后重试。', true), 15000)
    this.ws.onclose = () => {
      if (this.seat != null) return this.close('网络连接已断开，请重新创建房间。')
      this.close(
        navigator.onLine === false
          ? '设备已离线，请联网后重试。'
          : '无法连接游戏服务，请检查网络或 WebSocket 访问权限。',
        true,
      )
    }
    this.ws.onmessage = (e) => this.message(JSON.parse(e.data))
    this.probe = setInterval(() => this.pulse(), 1250)
  }
  clearConnectionTimers() {
    clearTimeout(this.slowTimer)
    clearTimeout(this.retryTimer)
    clearTimeout(this.timeout)
  }
  resetStats() {
    this.ping = 0
    this.stats = new LatencyWindow()
    this.reportMode = null
    this.outstanding = new Set()
  }
  awaitFrame() {
    clearTimeout(this.timeout)
    this.timeout = setTimeout(() => this.close('已配对，但未收到比赛数据。请重新建房。'), 12000)
    this.receive({ type: 'paired' })
  }
  send(type, data = {}) {
    if (this.ws?.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify({ type, ...data }))
  }
  setup() {
    if (this.failed || this.peer || this.closed) return
    if (typeof RTCPeerConnection === 'undefined') return this.fail('unsupported')
    try {
      this.peer = new Peer(
        this.seat,
        (data) => this.send('signal', { data }),
        () => this.send('direct'),
        (data) => this.route(data),
        (code) => this.fail(code),
      )
    } catch {
      this.fail('setup')
    }
  }
  fail(code) {
    if (this.failed || this.closed) return
    this.failed = true
    this.peer?.close()
    this.send('fallback', { code: reasonCode(code) })
  }
  transmit(data) {
    data.round = this.round
    if (this.mode === 'direct') this.peer?.send(data)
    else if (this.mode === 'relay') this.send('relay', { data })
  }
  pulse(entryMs) {
    if (this.closed || this.seat == null) return
    const at = performance.now()
    if (this.mode === 'direct' && at - this.lastPong > 3700) return this.fail('heartbeat')
    if (this.outstanding.size >= 8) this.outstanding.delete(this.outstanding.values().next().value)
    this.outstanding.add(at)
    if (this.mode === 'server') this.send('ping', { at, entryMs })
    else this.transmit({ type: 'ping', at })
  }
  pong(msg) {
    if (!this.outstanding.delete(msg.at)) return
    const now = performance.now()
    const sample = now - msg.at
    if (!Number.isFinite(sample) || sample < 0 || sample > 10000) return
    this.stats.add(sample)
    this.lastPong = now
    this.ping = this.ping ? 0.7 * this.ping + 0.3 * sample : sample
    // Piggyback on existing probes. No extra peer pings or game-clock events.
    if (this.current && (this.reportMode !== this.mode || now - this.reportTime >= 4900)) {
      this.reportMode = this.mode
      this.reportTime = now
      this.send('latency', {
        mode: this.mode,
        ms: Math.round(this.ping),
        sample: Math.round(sample),
        jitter: this.stats.stats().jitter,
      })
    }
    this.status()
  }
  status() {
    this.receive({
      type: 'network',
      mode: this.mode,
      ping: Math.round(this.ping),
      failed: this.failed,
      code: this.code,
      ...this.stats.stats(),
    })
  }
  route(data) {
    if (!data || this.closed || data.round !== this.round) return
    // ICE can complete before the WebSocket handoff reaches both players.
    if (this.mode === 'server') {
      if (this.early.length < 48) this.early.push(data)
      return
    }
    switch (data.type) {
      case 'ping':
        if (Number.isFinite(data.at)) this.transmit({ type: 'pong', at: data.at })
        break
      case 'pong':
        this.pong(data)
        break
      case 'input':
        if (!this.seat && !this.paused && this.engine?.game.phase !== 'over') {
          this.engine?.input(1, data, this.ping)
          this.active()
        }
        break
      case 'frame':
        if (this.seat && validFrame(data)) this.frame(data)
        break
    }
  }
  active() {
    const now = performance.now()
    if (!this.activity || now - this.activity > 30000) {
      this.send('active')
      this.activity = now
    }
  }
  frame(msg) {
    if (msg.tick < this.lastTick || (msg.tick === this.lastTick && !msg.events.length)) return
    if (this.current?.phase === 'over') return
    if (!this.current) clearTimeout(this.timeout)
    this.lastTick = msg.tick
    const { game, events } = orient(msg, this.seat)
    this.view.push(game, msg.tick, msg.ack[this.seat], msg.inputs[this.seat], performance.now())
    this.current = game
    this.receive({ type: 'frame', game, events })
  }
  message(msg) {
    switch (msg.type) {
      case 'closed':
        return this.close(msg.reason, msg.retry === true && this.seat == null)
      case 'paired':
        return this.awaitFrame()
      case 'seat': {
        const entryMs = Math.round(performance.now() - this.connectAt)
        this.clearConnectionTimers()
        this.seat = msg.seat
        this.id = msg.id
        this.format = msg.format
        this.court = courtOptions(msg)
        if (this.seat) this.awaitFrame()
        this.pulse(entryMs)
        break
      }
      case 'pong':
        if (this.mode === 'server') this.pong(msg)
        return
      case 'signal':
        this.setup()
        this.peer?.accept(msg.data)
        return
      case 'frame':
        if (this.mode === 'server') {
          this.setup()
          this.frame(msg)
        }
        return
      case 'handoff':
        this.mode = 'direct'
        this.lastPong = performance.now()
        this.resetStats()
        if (!this.seat) this.host(msg.snapshot)
        this.frame(msg.snapshot)
        for (const data of this.early) this.route(data)
        this.early = []
        this.resend()
        this.status()
        this.pulse()
        return
      case 'fallback':
        this.code = reasonCode(msg.code)
        this.failed = true
        this.peer?.close()
        this.mode = msg.mode
        this.early = []
        this.resetStats()
        this.resend()
        this.status()
        this.pulse()
        return
      case 'relay':
        if (this.mode === 'relay') this.route(msg.data)
        return
      case 'final':
        if (this.seat && validFrame(msg.data)) this.frame(msg.data)
        return
      case 'pause':
        this.paused = true
        this.engine?.clear()
        this.view.reset()
        this.lastInput = ''
        break
      case 'resume':
        this.paused = false
        this.previous = performance.now()
        break
      case 'restart':
        this.round++
        this.mode = msg.mode
        this.paused = false
        this.current = null
        this.lastTick = -1
        this.lastInput = ''
        this.view.reset()
        clearInterval(this.clock)
        this.engine = null
        if (this.mode === 'direct' && !this.seat) this.host()
        if (this.mode === 'server') {
          this.resetStats()
          this.pulse()
        }
        this.status()
        break
    }
    this.receive(msg)
  }
  host(snapshot) {
    const sim = (this.engine = new Authority(snapshot, this.format, this.court))
    this.previous = performance.now()
    let elapsed = 0
    this.clock = setInterval(() => {
      if (this.paused || this.closed) return
      const now = performance.now()
      elapsed += Math.min(0.15, (now - this.previous) / 1000)
      this.previous = now
      const steps = Math.floor(elapsed * HZ)
      elapsed -= steps / HZ
      sim.advance(steps)
      const packet = JSON.parse(encode(sim.frame()))
      if (packet.game.phase === 'over') {
        clearInterval(this.clock)
        // Publish the result before either player can vote for a rematch.
        this.send('finished', { data: packet })
      } else this.transmit(packet)
      this.frame(packet)
    }, 1000 / 30)
  }
  sample() {
    return this.view.sample(performance.now(), this.ping, !!this.engine) || this.current
  }
  command(cmd) {
    if (this.mode === 'server') this.send('input', cmd)
    else if (this.seat) this.transmit({ type: 'input', ...cmd })
    else {
      this.engine.input(0, cmd, 0)
      this.active()
    }
  }
  resend() {
    for (const { cmd } of this.view.pending.slice(-40)) this.command(cmd)
    this.lastInput = ''
  }
  input(controls, press = false) {
    if (this.paused || !this.current || this.current.phase === 'over') return
    const encoded = JSON.stringify(controls)
    const now = performance.now()
    if (!press && !controls.dash && (encoded === this.lastInput || now - this.sent < 17)) return
    this.lastInput = encoded
    this.sent = now
    this.command(this.view.command(controls, press, now))
  }
  close(reason, retry = false) {
    if (this.closed) return
    this.closed = true
    this.clearConnectionTimers()
    clearInterval(this.probe)
    clearInterval(this.clock)
    this.peer?.close()
    if (this.ws) {
      this.ws.onclose = this.ws.onmessage = null
      this.ws.close()
    }
    if (reason) this.receive({ type: 'closed', reason, retry })
  }
}
