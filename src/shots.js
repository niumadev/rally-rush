import { clamp } from './physics.js'

export const names = {
  serve: '发球',
  flat: '平击',
  top: '上旋',
  slice: '切削',
  drop: '放短',
  lob: '挑高',
  smash: '扣杀',
}
export const colors = {
  serve: 0xeaff51,
  flat: 0xfff8ba,
  top: 0xff904a,
  slice: 0x53eeff,
  drop: 0x65ffbd,
  lob: 0xdcb1ff,
  smash: 0xff4d54,
}
export const CONTACT_WINDOW = 0.22
export const cleanContact = (dx, dz, age) => dx <= 1.7 && dz > 0.11 && age < CONTACT_WINDOW
export const inReach = (dx, dz, height, slide, charged, tapped) =>
  dz >= -0.57 &&
  dz < (tapped ? 0.76 : 0.55) &&
  height >= 0.32 &&
  height <= (charged ? 2.48 : 2.03) &&
  dx < 1.93 + (slide > 0 ? 0.55 : 0)
export const CHARGE_MS = 800,
  SWEET = 0.72,
  LIMIT = 1
export const sweet = (power) => power >= SWEET && power <= LIMIT
// A command describes intent in the sender's near-court coordinates. Never
// accept a velocity, a calculated hit grade or a special finish from a client.
export function intent(raw) {
  if (!['flat', 'top', 'slice', 'lob'].includes(raw?.kind) || !Number.isFinite(raw.power)) return null
  const shot = { kind: raw.kind, power: clamp(raw.power, 0, 1.4) }
  if (Number.isFinite(raw.x) && Number.isFinite(raw.z)) {
    shot.x = clamp(raw.x, -6, 6)
    shot.z = clamp(raw.z, -14, -1)
  }
  if (Number.isFinite(raw.aim)) shot.aim = clamp(raw.aim, -1, 1)
  return shot
}
export function shotKind(cmd, serve, y = 0) {
  if (serve) return 'serve'
  if (cmd?.kind === 'slice' && cmd.power < 0.34) return 'drop'
  if (y >= 1.7 && cmd?.power >= 0.68 && ['flat', 'top'].includes(cmd.kind)) return 'smash'
  return cmd?.kind || 'flat'
}
export function planned(cmd, serve, aim, center = 0, court = 0) {
  const kind = shotKind(cmd, serve)
  const a = cmd?.aim ?? aim
  const x =
    cmd?.x ??
    (serve && court ? -court * 2 + a * 1.47 : center * (1 - Math.abs(a)) + a * (serve ? 3.35 : 3.76))
  let z = cmd?.z ?? (serve ? -5.8 : kind === 'lob' ? -10.45 : kind === 'slice' ? -7.8 : -8.85)
  if (kind === 'drop') z = Math.max(-3.15, z)
  return { x, z }
}
