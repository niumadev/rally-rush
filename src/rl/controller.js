import { HZ } from '../authority.js'
import { keyboardPower } from '../timing.js'
import { observe, visible, view } from './observe.js'

const interval = HZ / 6
const chargeTicks = [12, 36, 72]
const tapTicks = [12, 16, 19]
const kinds = [null, null, 'slice', 'flat', 'top', 'lob']
const eligible = (g, i) =>
  (g.phase === 'ready' && g.server === i) || (g.phase === 'play' && g.hitter !== i)

function keyboard() {
  return { last: [1, 1, 1, 0, 0, 0], controls: {}, charge: null }
}

// Match rotates each seat's local inputs internally. Both policies decide
// before either keyboard sends commands, so neither gets to see the other move first.
export function createController(policy, watch, random = Math.random) {
  const seats = watch ? [0, 1] : [1]
  let state = [keyboard(), keyboard()]
  let frame = 0

  function decide(g) {
    const actions = seats.map((i) => policy.act(observe(g, state[i], i), random))
    for (const [index, i] of seats.entries()) {
      const k = state[i]
      k.prev = visible(view(g, i))
      k.last = actions[index]
      const [x, z, aim, shot, duration, dash] = k.last
      k.controls = { x: x - 1, z: z - 1, aim: aim - 1, hit: false }
      if (dash) g.dash(i, k.controls)
      if (k.charge) continue
      if (shot === 1) g.press(i)
      else if (shot >= 2 && eligible(g, i))
        k.charge = { key: shot, limit: chargeTicks[duration], t: 0 }
    }
  }

  function tick(g, human) {
    if (!g.multiplayer || g.format !== 'quick') throw Error('V2 requires a two-seat quick match')
    if (g.phase === 'point' || g.phase === 'over') return g.tick(1 / HZ)
    if (frame === 0) decide(g)
    for (const i of seats) {
      const k = state[i]
      const { controls, charge, last } = k
      if (charge && charge.t === charge.limit) {
        const power = keyboardPower(g, i, controls, charge.t)
        k.charge = null
        g.press(i, { kind: kinds[charge.key], power, aim: controls.aim })
      }
      controls.hit = !k.charge && last[3] === 1 && frame < tapTicks[last[4]]
    }
    g.tick(1 / HZ, watch ? state[0].controls : human, state[1].controls)
    frame = (frame + 1) % interval
    if (g.phase === 'point' || g.phase === 'over') {
      state = [keyboard(), keyboard()]
      frame = 0
      return
    }
    for (const i of seats) {
      const k = state[i]
      if (!eligible(g, i)) k.charge = null
      else if (k.charge) ++k.charge.t
    }
  }
  return {
    tick,
    keys(i) {
      const { controls: c, charge, last } = state[i]
      return [
        c.z < 0, c.x < 0, c.z > 0, c.x > 0, c.aim < 0, c.aim > 0,
        c.hit, ...[2, 3, 4, 5].map((s) => charge?.key === s), !!last[5],
      ]
    },
  }
}
