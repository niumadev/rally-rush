import { surfaces } from './courts.js'
export const RECOVERY = 0.18,
  COOLDOWN = 1.25
// A dash is a single command. The authoritative player state holds the
// direction and elapsed recovery so snapshots never replay a held button.
export function startDash(g, i, input) {
  const p = g.players[i]
  if (g.phase !== 'play' || p.cooldown > 0) return false
  const s = i ? -1 : 1
  let x = s * (input.x || 0),
    z = s * (input.z || 0)
  if (Math.hypot(x, z) < 0.12) {
    // No stick input: cover a short ball, chase a wide one, or recover to centre.
    const receiving = i !== g.hitter
    const target = receiving ? g.landing || g.ball : { x: 0, z: s * 10 }
    x = target.x - p.x
    z = receiving ? (g.landing ? s * Math.min(12, Math.abs(target.z) + 2.6) - p.z : 0) : target.z - p.z
    if (receiving && Math.abs(x) > 1.7 && Math.abs(z) < 3) z = 0
  }
  const len = Math.hypot(x, z)
  if (len < 0.1) return false
  p.dx = x / len
  p.dz = z / len
  p.cooldown = COOLDOWN
  p.slide = surfaces[g.surface].slide
  g.emit('dash', i)
  return true
}
export function slideStep(p, dt, surface) {
  p.cooldown = Math.max(0, p.cooldown - dt)
  if (p.slide <= 0) return false
  const v = 4.6 + (9.8 * p.slide) / surface.slide
  p.vx = p.dx * v
  p.vz = p.dz * v
  p.slide = Math.max(0, p.slide - dt)
  return true
}
export const recovering = (p, surface) => p.cooldown > COOLDOWN - surface.slide - RECOVERY
