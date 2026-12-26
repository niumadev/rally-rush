import { Match } from './game.js'
import { stepBall, outside, clamp } from './physics.js'
import { serviceFault } from './rules.js'
import { HZ } from './authority.js'
import { CHARGE_MS, SWEET, LIMIT, CONTACT_WINDOW, sweet, cleanContact, inReach } from './shots.js'

// The rendered court is always near-side first, including guest views.
// Move a private copy of the player with the actual acceleration and slide.
export function forecastContact(game, controls) {
  if (game.bounces > 1) return
  const sim = new Match(undefined, undefined, true, game)
  sim.phase = 'play'
  sim.hitter = 1
  const p = (sim.players[0] = { ...game.players[0] })
  const b = (sim.ball = { ...game.ball })
  let bounced = game.bounces
  for (let i = 1; i <= CONTACT_WINDOW * HZ; i++) {
    sim.moveHuman(0, controls, 1 / HZ)
    const event = stepBall(b, 1 / HZ, game.surface)
    if (event === 'net') break
    if (event === 'ground') {
      if (bounced++ || b.z <= 0 || outside(b.x, b.z, game.isServe)) break
      if (game.isServe && (serviceFault(game, b.x, b.z) || (b.cord && game.format !== 'quick'))) break
    }
    if (game.isServe && game.format !== 'quick' && !bounced) continue
    const dx = Math.abs(p.x - b.x),
      dz = p.z - b.z
    if (b.z >= 0.25 && inReach(dx, dz, b.y, p.slide, true, true)) {
      return { time: (i - 1) / HZ, clean: cleanContact(dx, dz, (i - 1) / HZ), height: b.y }
    }
    if (dz < -0.57) break
  }
}

// Let players prepare early. Park at the edge of the green sector until the
// ball is actually reachable. Serve timing remains independent of flight.
export function releaseCue(game, controls, heldMs) {
  const raw = heldMs / CHARGE_MS
  if (game.phase === 'ready') return { power: raw, ready: sweet(raw) }
  const contact = forecastContact(game, controls)
  const passed = game.ball.z >= game.players[0].z - 0.11 && game.ball.vz > 0
  const ceiling = contact
    ? clamp(SWEET + ((CONTACT_WINDOW - contact.time) * 1000) / CHARGE_MS, SWEET, LIMIT)
    : passed
      ? raw
      : SWEET - 0.025
  const power = Math.min(raw, ceiling)
  return {
    power,
    ready: !!contact?.clean && sweet(power),
    height: contact?.height,
    wait: !passed && raw >= SWEET && !contact,
    stretched: contact && !contact.clean,
  }
}

// The same charge assist for a far-side local keyboard. Keep the physics
// used by forecastContact inside the engine, separate from policy inputs.
export function keyboardPower(game, seat, controls, ticks) {
  const held = ticks * 1000 / HZ
  if (!seat) return releaseCue(game, controls, held).power
  const rotate = (p) => ({ ...p, x: -p.x, z: -p.z, vx: -p.vx, vz: -p.vz })
  const local = {
    phase: game.phase,
    surface: game.surface,
    format: game.format,
    server: 1 - game.server,
    score: [...game.score].reverse(),
    bounces: game.bounces,
    isServe: game.isServe,
    players: [{ ...rotate(game.players[1]), dx: -game.players[1].dx, dz: -game.players[1].dz }],
    ball: rotate(game.ball),
  }
  return releaseCue(local, controls, held).power
}
