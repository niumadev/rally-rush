import { Match, clamp } from './game.js'
import { stepBall } from './physics.js'
import { HZ } from './authority.js'

function interpolate(from, to, f) {
  const result = { ...to }
  for (const key of ['x', 'y', 'z', 'step', 'swing']) {
    if (key in to) result[key] = from[key] + (to[key] - from[key]) * f
  }
  return result
}

// Project only free flight. Stop at uncertain contacts so local estimates
// cannot award points or manufacture another player's shot.
export function projectBall(game, seconds) {
  return projectFlight(game, seconds).ball
}
function projectFlight(game, seconds) {
  const b = { ...game.ball }
  if (game.phase !== 'play') return { ball: b, bounces: game.bounces }
  let bounced = game.bounces
  for (let left = seconds; left > 0; left -= 1 / HZ) {
    const dt = Math.min(left, 1 / HZ)
    const contact = stepBall(b, dt, game.surface)
    if (contact === 'net' || (contact === 'ground' && bounced++)) break
  }
  return { ball: b, bounces: bounced }
}

export class Presentation {
  constructor() {
    this.motion = new Match(() => {}, Math.random, true)
    this.frames = []
    this.jitter = 0
    this.nextSeq = 0
    this.pending = []
  }
  reset() {
    this.frames = []
    this.pending = []
    this.lastPlayer = null
    this.seen = undefined
    this.cursor = undefined
    this.lastRender = undefined
    this.jitter = 0
  }
  command(controls, press, now) {
    const cmd = { ...controls, seq: ++this.nextSeq, seen: this.seen, press }
    this.pending.push({ cmd, at: now })
    if (this.pending.length > 120) this.pending.shift()
    return cmd
  }
  push(game, tick, ack, base, now) {
    const prev = this.frames.at(-1)
    if (prev && (prev.game.phase !== game.phase || prev.game.rally !== game.rally)) {
      this.frames = []
      if (game.phase === 'ready') this.lastPlayer = null
    } else if (prev) {
      const jitter = Math.abs(now - prev.at - ((tick - prev.tick) * 1000) / HZ)
      this.jitter += 0.14 * (Math.min(100, jitter) - this.jitter)
    }
    this.frames.push({ game, tick, at: now, base })
    if (this.frames.length > 10) this.frames.shift()
    this.pending = this.pending.filter((entry) => entry.cmd.seq > ack)
  }
  predict(frame, now, rtt, dt) {
    const { game, at, base } = frame
    const motion = this.motion
    motion.format = game.format
    motion.surface = game.surface
    motion.score = game.score
    motion.landing = game.landing
    motion.phase = game.phase
    motion.hitter = game.hitter
    motion.server = game.server
    motion.ball = game.ball
    const p = (motion.players[0] = { ...game.players[0] })
    // Re-apply changes newer than the last acknowledged command, factoring
    // in the round trip between a controller change and its visible result.
    const first = this.pending[0]
    let start = Math.max(now - 300, Math.min(at - rtt, first?.at ?? now))
    let controls = base
    const advance = (end) => {
      while (start < end) {
        const delta = Math.min(1000 / HZ, end - start)
        motion.moveHuman(0, controls, delta / 1000)
        start += delta
      }
    }
    for (const entry of this.pending) {
      advance(entry.at)
      controls = entry.cmd
      if (controls.dash) motion.dash(0, controls)
    }
    advance(now)
    // Correct small differences gradually while preserving immediate acceleration.
    const last = this.lastPlayer
    if (last && Math.hypot(last.x - p.x, last.z - p.z) < 1.25) {
      const keep = Math.exp(-dt * 25)
      for (const axis of ['x', 'z']) {
        const predicted = last[axis] + p['v' + axis] * dt
        p[axis] += clamp(predicted - p[axis], -0.19, 0.19) * keep
      }
    }
    this.lastPlayer = p
    return p
  }
  sample(now, rtt, local) {
    const latest = this.frames.at(-1)
    if (!latest) return
    const { game, tick, at } = latest
    const dt = clamp((now - (this.lastRender ?? now - 16)) / 1000, 0, 0.08)
    this.lastRender = now
    const delay = local ? 0 : clamp(16 + this.jitter * 1.4, 16, 88)
    const desired = tick + ((now - at - delay) * HZ) / 1000
    const first = this.frames[0]
    // Adjust the display clock gradually as jitter changes. Never play backwards.
    const previous = this.cursor ?? first.tick
    const next = previous + dt * HZ
    const sampleTick = clamp(Math.max(previous, next + (desired - next) * 0.35), first.tick, tick + 12)
    this.cursor = sampleTick
    this.seen = Math.round(sampleTick)
    const to = this.frames.findIndex((f) => f.tick >= sampleTick)
    const a = to > 0 ? this.frames[to - 1] : to === 0 ? first : latest
    const b = to >= 0 ? this.frames[to] : latest
    const k = clamp((sampleTick - a.tick) / Math.max(1, b.tick - a.tick), 0, 1)
    const ahead = clamp((sampleTick - tick) / HZ, 0, 0.1)
    // Preserve the bounce and velocity at the displayed instant. The release
    // indicator must never predict a second copy of an interpolated bounce.
    const { ball, bounces } =
      a === b
        ? projectFlight(a.game, ahead)
        : a.game.bounces !== b.game.bounces
          ? projectFlight(a.game, (sampleTick - a.tick) / HZ)
          : { ball: interpolate(a.game.ball, b.game.ball, k), bounces: b.game.bounces }
    const remote = interpolate(a.game.players[1], b.game.players[1], k)
    if (game.phase === 'play') {
      remote.x += remote.vx * ahead
      remote.z += remote.vz * ahead
    }
    const player =
      game.phase === 'play' || game.phase === 'ready'
        ? this.predict(latest, now, local ? 0 : clamp(rtt, 0, 240), dt)
        : game.players[0]
    if (game.phase === 'ready' && !game.server) {
      ball.x = player.x - 0.54
      ball.z = player.z - 0.4
    }
    return { ...game, players: [player, remote], ball, bounces }
  }
}
