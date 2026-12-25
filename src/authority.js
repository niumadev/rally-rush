import { Match, clamp } from './game.js'

export const HZ = 120
const axis = (v) => (Number.isFinite(v) ? clamp(v, -1, 1) : 0)
const sequence = (v) => (Number.isSafeInteger(v) && v >= 0 ? v : 0)
export function controls(msg) {
  return { x: axis(msg.x), z: axis(msg.z), aim: axis(msg.aim), hit: msg.hit === true }
}

// Same match clock and rules whether running in Node or on the creator's device.
export class Authority {
  constructor(snapshot, format, court) {
    this.events = []
    this.game = new Match((type, i) => this.events.push([type, i]), Math.random, true, { ...court, format })
    this.inputs = [{}, {}]
    this.ack = [0, 0]
    this.tick = 0
    this.history = []
    if (snapshot) {
      Object.assign(this.game, snapshot.game)
      this.events = []
      this.tick = snapshot.tick
      this.inputs = snapshot.inputs
      this.ack = snapshot.ack
    }
  }
  clear() {
    this.inputs = [{}, {}]
    this.history.length = 0
    this.game.buffer = 0
    if (this.game.phase !== 'toss') this.game.pending = null
  }
  input(i, msg, rtt = 0) {
    const seq = sequence(msg.seq)
    if (seq && seq <= this.ack[i]) return
    this.inputs[i] = controls(msg)
    if (seq) this.ack[i] = seq
    if (msg.dash === true) this.game.dash(i, this.inputs[i])
    if (msg.press === true && !this.rewind(i, msg.seen, rtt, msg.shot)) this.game.press(i, msg.shot)
  }
  rewind(i, seen, rtt, shot) {
    const g = this.game
    // Only consider contacts on the current incoming stroke. Never undo a line
    // call, a bounce that ended the point, or a return already made.
    if (g.phase !== 'play' || g.hitter === i || !Number.isSafeInteger(seen)) return false
    const maxAge = Math.min(30, Math.ceil(((clamp(rtt, 0, 300) + 75) * HZ) / 1000))
    const age = this.tick - seen
    if (age < 1 || age > maxAge) return false
    if (this.history.at(-age)?.tick !== seen) return false
    const past = new Match(() => {}, g.random, true)
    const events = []
    Object.assign(past, {
      ...g,
      players: [...g.players],
      holding: false,
      emit: (...e) => events.push(e),
    })
    // A faster ball can cross the entire strike zone while a buffered
    // release is in transit. Check the recorded steps in their original order.
    past.press(i, shot)
    let remaining = age
    for (; remaining > 0; remaining--) {
      const old = this.history.at(-remaining)
      past.ball = { ...old.ball }
      past.mark = old.mark
      past.landing = old.landing
      past.bounces = old.bounces
      past.players[i] = { ...old.player }
      if (past.tryReturn(i)) break
      past.buffer -= 1 / HZ
    }
    if (!remaining) return false
    // Restore only the contact. Both players keep the movement already simulated.
    g.ball = past.ball
    for (const field of [
      'hitter',
      'elapsed',
      'bounces',
      'isServe',
      'landing',
      'rally',
      'longest',
      'buffer',
      'pending',
      'shot',
      'mark',
    ])
      g[field] = past[field]
    for (const field of ['swing', 'hand', 'serve', 'reach', 'hitY', 'hitZ', 'kind'])
      g.players[i][field] = past.players[i][field]
    this.events.push(...events)
    this.history.length = 0
    for (let k = 0; k < remaining && g.phase === 'play'; k++) {
      g.players[i].swing = Math.max(0, g.players[i].swing - 1 / HZ)
      g.elapsed += 1 / HZ
      g.flight(1 / HZ)
    }
    return true
  }
  advance(steps) {
    const g = this.game
    for (let k = 0; k < steps && g.phase !== 'over'; k++) {
      const rally = g.rally
      if (g.phase === 'play') {
        this.history.push({
          tick: this.tick,
          mark: g.mark ? { ...g.mark } : null,
          landing: g.landing,
          bounces: g.bounces,
          ball: { ...g.ball },
          player: { ...g.players[1 - g.hitter] },
        })
        if (this.history.length > 30) this.history.shift()
      }
      g.tick(1 / HZ, ...this.inputs)
      if (g.phase !== 'play' || rally !== g.rally) this.history.length = 0
      this.tick++
    }
  }
  frame() {
    const result = {
      type: 'frame',
      game: this.game,
      target: this.game.target,
      events: this.events,
      tick: this.tick,
      inputs: this.inputs,
      ack: this.ack,
    }
    this.events = []
    return result
  }
}
export function encode(frame) {
  return JSON.stringify(frame, (_, v) => (typeof v === 'number' ? Math.round(v * 10000) / 10000 : v))
}
