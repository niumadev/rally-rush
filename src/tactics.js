import { clamp } from './physics.js'
import { courtSide } from './rules.js'

export const profiles = {
  easy: { speed: 2.85, delay: 0.4, miss: 0.095, pace: 0.82, attack: 0.32, reach: 1.35 },
  normal: { speed: 3.55, delay: 0.23, miss: 0.026, pace: 0.96, attack: 0.62, reach: 1.46 },
  hard: { speed: 4.95, delay: 0.12, miss: 0.012, pace: 1.12, attack: 0.86, reach: 1.64 },
}

export function computerServe(g) {
  const { level, attempt, score, random } = g
  const second = attempt === 2
  const pace = profiles[level].pace * (second ? 0.86 : 1.1)
  const target = courtSide(score)
  // A second serve leaves more space to both lines and aims closer to the centre.
  const x = target * (second ? 1.35 + random() * 0.55 : 0.62 + random() * 2.98)
  const risk = profiles[level].miss + (second ? 0.008 : 0.12)
  const fault = random() < risk * (second ? 0.35 : 1)
  const net = fault && random() < 0.5
  const z = fault && !net ? 6.8 : second ? 5.12 : 5.85
  g.strike(1, x, z, true, net ? 'net' : !fault && random() < 0.024 ? 'cord' : '', 'serve', pace)
}
export function chooseReturn(g) {
  const {
    ball: b,
    players: [human, cpu],
    random,
    rally,
    level,
  } = g
  const profile = profiles[level]
  const pressure = Math.max(0, Math.abs(b.x - cpu.x) - 0.85)
  const fatigue = clamp((rally - 2) / 9, 0, 1)
  const corner = clamp((Math.abs(b.x) - 2.5) / 1.8, 0, 1)
  const rushed = clamp(((g.shot?.speed || 0) - 94) / 43, 0, 1)
  const risk =
    profile.miss +
    (1.45 - profile.attack) *
      (0.31 * fatigue + 0.26 * pressure + 0.32 * rushed + (g.isServe ? 0.025 : 0.16) * corner)
  const miss = random() < risk
  const net = miss && random() < 0.48
  const width = 1.5 + profile.attack + fatigue * 1.4
  let x = (random() * 2 - 1) * width
  let z = miss && !net ? 12.65 : 6.9 + random() * 2.5
  let kind = 'flat'
  if (!miss) {
    const opening = human.x + human.vx * 0.18
    if (Math.abs(opening) > 1.65 && random() < profile.attack)
      x = -Math.sign(opening) * (2.2 + random() * 1.42)
    if (human.z < 5.9 && random() < profile.attack) {
      kind = 'lob'
      z = 10 + random() * 1.13
    } else if (human.z > 11.4 && rally >= 3 && random() < profile.attack * 0.25) {
      kind = 'drop'
      z = 2.8 + random() * 0.62
    } else if (rally >= 3) {
      const mix = random()
      kind = mix < 0.17 ? 'slice' : mix > 0.73 ? 'top' : 'flat'
    }
  }
  return { x, z, kind, pace: profile.pace, miss: net ? 'net' : '' }
}
