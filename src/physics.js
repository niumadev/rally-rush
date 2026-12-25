import { surfaces } from './courts.js'
// Metres and seconds. Constant vertical spin force and linear horizontal drag
// give an exact trajectory between contacts, including fractional physics steps.
export const HALF = 4.115,
  BASE = 11.885,
  SERVICE = 6.4,
  R = 0.085,
  G = 10.8
export const clamp = (v, a, b) => Math.max(a, Math.min(v, b))
export const outside = (x, z, serve) =>
  Math.abs(x) > HALF + 0.035 || Math.abs(z) > (serve ? SERVICE : BASE) + 0.035
const drag = 0.13
const travel = (t) => -Math.expm1(-drag * t) / drag
const duration = (distance) => -Math.log1p(-drag * distance) / drag
const gravity = (b) => G + (b.spin || 0) * 3.25
const netHeight = (x) => 0.92 + 0.15 * (x / 6.35) ** 2 + R
const profiles = {
  // horizontal pace, spin, minimum flight time
  serve: [23.8, 0.15, 0.435],
  flat: [20.6, 0, 0.39],
  top: [21.6, 1, 0.43],
  slice: [16.6, -0.72, 0.62],
  drop: [9.8, -1, 0.75],
  lob: [11, 0.45, 1.92],
  smash: [28.2, 0.25, 0.33],
}
export function launch(b, x, z, kind, pace, miss) {
  const [speed, spin, min] = profiles[kind]
  b.spin = spin
  b.serve = kind === 'serve'
  b.drop = kind === 'drop'
  b.cord = false
  const a = gravity(b)
  const f = Math.abs(b.z / (z - b.z))
  const net = netHeight(b.x + (x - b.x) * f)
  const height = miss === 'net' ? 0.72 : miss === 'cord' ? net - 0.035 : net + (kind === 'lob' ? 0.85 : 0.09)
  const cross = (t) => duration(f * travel(t))
  const vertical = (t) => (R - b.y) / t + a * t * 0.5
  const distance = Math.hypot(x - b.x, z - b.z)
  // Keep slow, deep balls visible in the follow camera. A driven lob flattens
  // slightly while still clearing a player standing at the net.
  let time = clamp(distance / (speed * pace), min, spin > 0 ? 1.79 : 1.98)
  // Slow serves should not bounce above a receiver's ordinary reach.
  if (kind === 'serve') time = Math.min(time, 1.2)
  if (kind === 'lob') time = clamp(min + 0.4 * (1 - pace), 1.75, 2)
  if (kind === 'drop') time = Math.min(time, 1.45)
  // Preserve pace where the geometry permits. Low contacts need a higher arc.
  const clears = (t) => {
    const u = cross(t)
    return b.y + u * (vertical(t) - 0.5 * a * u) >= height
  }
  if (!miss && !clears(time) && time < 2.1) {
    let upper = 2.1
    for (let k = 0; k < 12; k++) {
      const mid = (time + upper) * 0.5
      if (clears(mid)) upper = mid
      else time = mid
    }
    time = upper
  }
  const u = cross(time)
  b.vx = (x - b.x) / travel(time)
  b.vz = (z - b.z) / travel(time)
  b.vy = miss ? (height - b.y) / u + a * u * 0.5 : vertical(time)
  return { x, z, time, net: miss === 'net' || (!miss && !clears(time)) }
}

export function fly(b, t) {
  const scale = travel(t),
    decay = Math.exp(-drag * t)
  b.x += b.vx * scale
  b.z += b.vz * scale
  b.vx *= decay
  b.vz *= decay
  const a = gravity(b)
  b.y += t * (b.vy - a * t * 0.5)
  b.vy -= a * t
}
function groundTime(b) {
  const a = gravity(b)
  return (b.vy + Math.sqrt(Math.max(0, b.vy * b.vy + 2 * a * (b.y - R)))) / a
}
export function forecast(b) {
  const time = groundTime(b),
    distance = travel(time)
  return { time, x: b.x + b.vx * distance, z: b.z + b.vz * distance }
}
export function rebound(b, surface = 'hard') {
  const { carry, bounce } = surfaces[surface]
  const spin = b.spin || 0
  const retention = (b.drop ? 0.46 : 0.74 + 0.1 * spin) * carry
  b.y = R
  // Cap the kick of slow serves to preserve the basic return window.
  const kick = b.serve ? Math.min(bounce, 1.018) : bounce
  b.vy = Math.abs(b.vy) * (b.drop ? 0.49 : 0.72 + 0.11 * spin) * kick
  b.vx *= retention
  b.vz *= retention
  b.spin = spin * 0.38
}
// Shared by the authority and the rendering predictor. The caller owns scoring.
export function stepBall(b, dt, surface) {
  let contact
  if (b.z * (b.z + b.vz * travel(dt)) <= 0 && b.z !== 0) {
    const t = duration(-b.z / b.vz)
    fly(b, t)
    dt -= t
    b.z = 0
    const overlap = netHeight(b.x) - b.y
    if (Math.abs(b.x) < 6.35 && overlap >= 0) {
      if (overlap > 0.075) {
        b.z = -Math.sign(b.vz) * 0.11
        b.vz *= -0.12
        b.vy *= 0.13
        b.vx *= 0.3
        return 'net'
      }
      b.vz *= 0.37
      b.vx *= 0.55
      b.vy = 1.35 + Math.abs(b.vy) * 0.26
      b.cord = true
      contact = 'cord'
    }
  }
  if (b.y + dt * (b.vy - 0.5 * gravity(b) * dt) <= R) {
    const t = clamp(groundTime(b), 0, dt)
    fly(b, t)
    rebound(b, surface)
    dt -= t
    contact = 'ground'
  }
  fly(b, dt)
  return contact
}
