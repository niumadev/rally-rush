import { courtOptions, surfaces } from './courts.js'
import { award, nextServer, courtSide, serviceFault, formatOf, levelOf } from './rules.js'
import { chooseReturn, computerServe, profiles } from './tactics.js'
import { startDash, slideStep, recovering } from './movement.js'
import {
  HALF,
  BASE,
  SERVICE,
  R,
  G,
  clamp,
  outside,
  fly,
  launch,
  stepBall,
  forecast,
  rebound,
} from './physics.js'
import { intent, sweet, cleanContact, inReach, planned, shotKind, LIMIT } from './shots.js'
export { HALF, BASE, SERVICE, R, G, clamp }
const toward = (v, to, step) => v + clamp(to - v, -step, step)
const side = (i) => (i ? -1 : 1)
const player = () => ({
  x: 0,
  z: 0,
  vx: 0,
  vz: 0,
  step: 0,
  slide: 0,
  cooldown: 0,
  dx: 0,
  dz: 0,
  swing: 0,
  hand: 1,
  serve: false,
  reach: 1,
  hitY: 1,
  hitZ: 0.45,
})

export class Match {
  constructor(emit = () => {}, random = Math.random, multiplayer = false, options = {}) {
    this.multiplayer = multiplayer
    this.emit = emit
    this.random = random
    this.players = [player(), player()]
    this.ball = {}
    this.reset(options)
  }
  reset({ format = this.format, level = this.level, surface = this.surface, lighting = this.lighting } = {}) {
    Object.assign(this, courtOptions({ surface, lighting }))
    this.format = formatOf(format)
    this.level = levelOf(level)
    this.games = [0, 0]
    this.score = [0, 0]
    this.longest = 0
    this.winner = null
    this.prepare()
  }
  prepare(retry = false) {
    if (!retry) this.attempt = 1
    this.gameWon = false
    this.server = nextServer(this)
    const sign = side(this.server) * courtSide(this.score)
    Object.assign(this.players[this.server], player(), { x: 1.32 * sign, z: side(this.server) * 12.32 })
    Object.assign(this.players[1 - this.server], player(), { x: -sign * 0.92, z: -side(this.server) * 11.15 })
    this.phase = 'ready'
    this.elapsed = 0
    this.aim = 0
    this.buffer = 0
    this.rally = 0
    this.pending = null
    this.shot = null
    this.mark = null
    this.ace = false
    this.bounces = 0
    this.isServe = false
    this.reason = ''
    this.landing = null
    this.hitter = this.server
    this.placeBall()
    this.emit('ready')
  }
  placeBall() {
    const p = this.players[this.server]
    Object.assign(this.ball, {
      x: p.x - side(this.server) * 0.54,
      y: 1.06,
      spin: 0,
      cord: false,
      drop: false,
      serve: false,
      z: p.z - side(this.server) * 0.4,
      vx: 0,
      vy: 0,
      vz: 0,
    })
  }
  get target() {
    const serve = this.phase === 'ready' || this.phase === 'toss'
    if (serve && this.server && !this.multiplayer) return { x: -this.players[1].x * 1.08, z: 5.8 }
    if (serve && this.pending) {
      const s = side(this.server)
      const { x, z } = planned(
        this.pending,
        true,
        this.aim * s,
        clamp(-this.players[this.server].x * s * 1.25, -2, 2),
        this.format === 'quick' ? 0 : courtSide(this.score),
      )
      return { x: x * s, z: z * s }
    }
    if (serve && this.format !== 'quick') {
      const s = side(this.server)
      const { x, z } = planned({ aim: this.aim * s }, true, 0, 0, courtSide(this.score))
      return { x: x * s, z: z * s }
    }
    const center = serve ? clamp(-this.players[this.server].x * 1.25, -2, 2) : 0
    return {
      x: center * (1 - Math.abs(this.aim)) + this.aim * (serve ? 3.35 : 3.75),
      z: side(this.server) * (serve ? -5.8 : -8.8),
    }
  }
  press(i = 0, command) {
    if (this.phase === 'ready' && this.server === i) {
      this.pending = intent(command)
      this.toss()
    } else if (this.phase === 'play' && this.hitter !== i) {
      this.pending = intent(command)
      this.buffer = this.multiplayer ? 0.58 : 0.48
    }
  }
  toss() {
    this.phase = 'toss'
    this.players[this.server].vx = 0
    if (this.aim) this.aim = Math.sign(this.aim)
    this.elapsed = 0
    this.emit('toss')
  }
  dash(i = 0, input = {}) {
    return startDash(this, i, input)
  }
  move(i, dx, dz, dt) {
    const p = this.players[i]
    const max = i && !this.multiplayer ? this.aiSpeed : 6.35
    const mag = Math.max(1, Math.hypot(dx, dz))
    const surface = surfaces[this.surface]
    if (!slideStep(p, dt, surface)) {
      const speed = recovering(p, surface) ? max * 0.27 : max
      p.vx = toward(p.vx, (dx / mag) * speed, dt * surface.grip)
      p.vz = toward(p.vz, (dz / mag) * speed, dt * surface.grip)
    }
    const serving = this.phase === 'ready' && this.server === i
    if (serving) p.vz = 0
    p.x = clamp(p.x + p.vx * dt, serving ? -3.9 : -6, serving ? 3.9 : 6)
    if (serving && this.format !== 'quick') {
      const sign = side(i) * courtSide(this.score)
      p.x = sign * clamp(p.x * sign, 0.35, 3.9)
    }
    if (!serving) p.z = side(i) * clamp(side(i) * (p.z + p.vz * dt), 1.15, 14.3)
    p.step += Math.hypot(p.vx, p.vz) * dt * 2.85
  }
  moveHuman(i, controls, dt) {
    const p = this.players[i],
      b = this.ball
    let dx = side(i) * (controls.x || 0)
    if (
      this.phase === 'play' &&
      this.hitter !== i &&
      !dx &&
      b.z * side(i) > 2 &&
      Math.abs(b.x - p.x) < 2.65
    ) {
      const gap = b.x - p.x
      dx = (Math.sign(gap) || side(i)) * clamp((Math.abs(gap) - 0.97) * 0.86, -0.23, 0.39)
    }
    this.move(i, dx, side(i) * (controls.z || 0), dt)
  }
  // Grade the release here, so all game modes apply the same reward and risk.
  humanShot(i, serve, dx = 0, dz = 0) {
    const cmd = this.pending,
      s = side(i)
    const kind = shotKind(cmd, serve, this.ball.y)
    const age = (this.multiplayer ? 0.58 : 0.48) - this.buffer
    const over = cmd?.power > LIMIT
    const stretched = !serve && (dx > 1.7 || dz < -0.32)
    const late = !serve && dz < 0.06
    const early = !serve && this.buffer > 0 && age > 0.26
    const clean = serve || (this.buffer > 0 && cleanContact(dx, dz, age))
    const perfect = clean && (cmd ? sweet(cmd.power) : !serve)
    const grade = over
      ? 'over'
      : stretched
        ? 'stretch'
        : late
          ? 'late'
          : early
            ? 'early'
            : perfect
              ? 'perfect'
              : 'normal'
    let pace = cmd ? 0.81 + 0.39 * Math.min(cmd.power, 1) : 1
    if (perfect) pace *= serve ? 1.29 : 1.23
    if (late || early || stretched) pace *= 0.87
    const target = serve ? this.target : planned(cmd, false, this.aim * s)
    let x = target.x * (serve ? 1 : s),
      z = target.z * (serve ? 1 : s)
    let miss = ''
    if (!serve || cmd) {
      const err = perfect ? 0.04 : over ? 1.15 : stretched ? 0.8 : late || early ? 0.47 : 0.19
      const offset = (this.random() * 2 - 1) * err
      x += offset + (early ? -0.19 : late ? 0.32 : 0) * s
      z += s * (this.random() * 2 - 1) * err * (serve ? 0.8 : 1.6)
      if (over) z -= s * (serve ? 1 : 2.65)
      const risk = stretched ? 0.24 : over ? 0.21 : cmd && (late || early) ? 0.085 : 0
      if (risk && this.random() < risk) {
        const roll = this.random()
        if (roll < 0.46) miss = 'net'
        else if (roll < 0.68) miss = 'cord'
        else z = -s * (serve ? 7.1 : 12.65)
      }
      z = -s * Math.max(0.65, -s * z)
    }
    this.strike(i, x, z, serve, miss, kind, pace, grade)
    if (perfect) this.emit('perfect', i)
  }
  strike(i, x, z, serve = false, miss = '', kind = serve ? 'serve' : 'flat', pace = 1, grade = 'normal') {
    const b = this.ball,
      p = this.players[i]
    this.landing = launch(b, x, z, kind, pace, miss)
    this.shot = { kind, grade, speed: Math.round(Math.hypot(b.vx, b.vy, b.vz) * 3.6), x: b.x, y: b.y, z: b.z }
    this.pending = null
    p.kind = kind
    p.hand = serve ? 1 : Math.sign((b.x - p.x) * side(i)) || 1
    p.swing = 0.43
    p.serve = serve
    p.reach = Math.abs(b.x - p.x)
    p.hitY = b.y
    p.hitZ = side(i) * (p.z - b.z)
    this.phase = 'play'
    this.elapsed = 0
    this.hitter = i
    this.isServe = serve
    this.bounces = 0
    this.buffer = 0
    this.rally++
    this.longest = Math.max(this.rally, this.longest)
    if (!i && !this.multiplayer) {
      const profile = profiles[this.level]
      this.aiSpeed = profile.speed + (this.random() - 0.5) * 1.16
      this.reaction = profile.delay * 0.84 + this.random() * 0.21
      this.planReception()
    }
    this.emit(serve ? 'serve' : 'hit', i)
  }
  planReception() {
    const b = { ...this.ball }
    fly(b, this.landing.time)
    rebound(b, this.surface)
    // Short balls require coming forward before the second bounce.
    const after = clamp((-10.75 - b.z) / b.vz, 0.06, forecast(b).time * 0.62)
    fly(b, after)
    this.aiX = b.x - (Math.sign(b.x - this.players[1].x) || 1) * 0.82
    this.aiZ = clamp(b.z - 0.4, -13.7, -1.4)
  }
  aiReturn() {
    const { x, z, kind, miss, pace } = chooseReturn(this)
    this.strike(1, x, z, false, miss, kind, pace)
  }
  serviceCall(reason) {
    if (this.format === 'quick') return this.point(1 - this.server, reason)
    if (reason !== '擦网重发') {
      if (this.attempt === 2) return this.point(1 - this.server, '双误')
      this.attempt = 2
    }
    this.phase = 'retry'
    this.elapsed = 0
    this.landing = null
    this.reason = reason
    this.buffer = 0
    this.pending = null
    this.emit('retry', this.server)
  }
  point(winner, reason) {
    this.ace = this.isServe && this.rally === 1 && reason === '二次落地' && winner === this.server
    this.winner = winner
    this.reason = reason
    this.phase = award(this, winner) ? 'over' : 'point'
    this.elapsed = 0
    this.landing = null
    this.emit(this.phase, winner)
  }
  flight(dt) {
    const b = this.ball,
      i = this.hitter,
      j = 1 - i
    const contact = stepBall(b, dt, this.surface)
    if (contact === 'net') return this.isServe ? this.serviceCall('下网') : this.point(j, '下网')
    if (contact === 'cord') {
      this.landing = { ...forecast(b), net: false }
      if (!this.multiplayer && !i) this.planReception()
      this.emit('cord')
    }
    if (contact === 'ground') {
      if (this.bounces++) return this.point(i, '二次落地')
      const { x, z } = this.landing
      this.landing = null
      const out = this.isServe ? serviceFault(this, x, z) : outside(x, z, false) || side(i) * z >= 0
      this.mark = { x, z, out, life: 0.82 }
      if (out) return this.isServe ? this.serviceCall('出界') : this.point(j, '出界')
      if (this.isServe && b.cord && this.format !== 'quick') return this.serviceCall('擦网重发')
      this.emit('bounce')
    }
    this.tryReturn(j)
  }
  tryReturn(j) {
    if (this.format !== 'quick' && this.isServe && !this.bounces) return
    const b = this.ball
    const p = this.players[j],
      dz = side(j) * (p.z - b.z),
      dx = Math.abs(b.x - p.x)
    if (side(j) * b.z < 0.25) return
    // Leave predicted faults alone. A deliberate tap can still volley a long ball.
    if (
      this.landing &&
      outside(this.landing.x, this.landing.z, this.isServe) &&
      ((j && !this.multiplayer) || !this.buffer)
    )
      return
    if (j && !this.multiplayer) {
      if (
        dx < profiles[this.level].reach &&
        dz >= -0.57 &&
        dz < 0.52 &&
        b.y >= 0.32 &&
        b.y <= 2.03 &&
        (this.bounces || b.vy < 0)
      )
        this.aiReturn()
    } else if (
      (this.buffer > 0 || this.holding) &&
      inReach(dx, dz, b.y, p.slide, this.pending?.power >= 0.68, this.buffer > 0)
    ) {
      this.humanShot(j, false, dx, dz)
      return true
    }
  }
  tick(dt, input = {}, guest = {}) {
    this.elapsed += dt
    if (this.mark && (this.mark.life -= dt) <= 0) this.mark = null
    for (const p of this.players) p.swing = Math.max(0, p.swing - dt)
    const b = this.ball
    if (this.phase === 'point' || this.phase === 'over' || this.phase === 'retry') {
      if (this.elapsed < 1.4) {
        b.y += b.vy * dt
        b.vy -= G * dt
        b.z += b.vz * dt
        b.x += b.vx * dt
        if (b.y < R) {
          b.y = R
          b.vy *= -0.38
          b.vx *= 0.65
          b.vz *= 0.65
        }
      }
      if (this.phase === 'point' && this.elapsed > 1.65) this.prepare()
      if (this.phase === 'retry' && this.elapsed > 1.12) this.prepare(true)
      return
    }
    // The receiver owns the swing buffer. Both controllers use near-court coordinates.
    const active = this.multiplayer && (this.phase === 'play' ? 1 - this.hitter : this.server)
    const controls = active ? guest : input
    this.holding = controls.hit
    if (this.phase !== 'toss' || controls.aim)
      this.aim = toward(this.aim, side(active) * (controls.aim || 0), dt * 8)
    if (this.phase === 'toss') {
      const t = this.elapsed
      const p = this.players[this.server],
        s = side(this.server)
      b.y = 1.06 + 5.96 * t - (G * t * t) / 2
      b.x = p.x + s * (-0.54 + 1.52 * t)
      b.z = p.z - s * 0.38
      if (t >= 0.68) {
        if (this.server && !this.multiplayer && this.format !== 'quick') computerServe(this)
        else if (this.server && !this.multiplayer) this.strike(1, this.target.x, this.target.z, true)
        else this.humanShot(this.server, true)
      }
      return
    }
    const q = this.players[1]
    for (let i = 0; i < (this.multiplayer ? 2 : 1); i++) {
      this.moveHuman(i, i ? guest : input, dt)
    }
    if (this.phase === 'ready') {
      this.placeBall()
      if (!this.multiplayer && this.server && this.elapsed > 1.95) this.toss()
    } else {
      if (!this.multiplayer) {
        const chase = !this.hitter && this.elapsed >= this.reaction
        const tx = chase ? this.aiX : this.hitter ? 0 : q.x
        const tz = chase ? this.aiZ : -10.9
        this.aiSpeed ||= profiles[this.level].speed
        this.move(1, (tx - q.x) * (this.hitter ? 0.62 : 2.8), (tz - q.z) * 2.8, dt)
      }
      this.flight(dt)
      if (this.phase === 'play' && this.buffer > 0 && this.buffer <= dt && !this.holding) {
        // Show a missed swing when the early-input window runs out.
        const p = this.players[1 - this.hitter]
        const hand = Math.sign(b.x - p.x) * side(1 - this.hitter) || 1
        Object.assign(p, {
          swing: 0.43,
          serve: false,
          kind: 'flat',
          hand,
          reach: 1.05,
          hitY: 1.12,
          hitZ: 0.55,
        })
      }
      this.buffer = Math.max(0, this.buffer - dt)
      if (!this.buffer) this.pending = null
    }
  }
}
