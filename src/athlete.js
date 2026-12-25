import { surfaces } from './courts.js'
import * as T from 'three'
import { group, mesh, oval, cylinder, box, rod, batch, align, billboard, texture } from './art.js'
import { clamp } from './game.js'

const v = (x, y, z) => new T.Vector3(x, y, z)
const white = 0xfffcf1,
  navy = 0x14223d,
  lime = 0xcafe36

function racketModel(root, accent) {
  const racket = group(root)
  const solid = group(racket)
  cylinder(solid, navy, 0, 0.11, 0, 0.025, 0.026, 0.25)
  cylinder(solid, white, 0, 0.084, 0, 0.028, 0.029, 0.175)
  cylinder(solid, accent, 0, 0.005, 0, 0.033, 0.033, 0.02)
  for (let s of [-1, 1]) {
    rod(solid, navy, [0, 0.205, 0], [s * 0.106, 0.384, 0], 0.019, 0.014)
    rod(solid, accent, [0, 0.217, 0], [s * 0.065, 0.31, 0], 0.02, 0.016)
  }
  mesh(solid, new T.TorusGeometry(0.199, 0.018, 8, 44), navy, 0, 0.594, 0).scale.y = 1.28
  for (const a of [0, Math.PI]) {
    const arc = mesh(solid, new T.TorusGeometry(0.199, 0.019, 6, 14, 0.95), accent, 0, 0.594, 0)
    arc.scale.y = 1.28
    arc.geometry.rotateZ(a - 0.475)
  }
  batch(solid)
  const strings = texture(160, 200, (c) => {
    c.ellipse(80, 100, 80, 100, 0, 0, Math.PI * 2)
    c.clip()
    c.fillStyle = '#ffffffb8'
    for (let i = 0; i < 20; i++) {
      c.fillRect(i * 12, 0, 1.8, 200)
      c.fillRect(0, i * 12, 160, 1.8)
    }
  })
  billboard(racket, strings, 0, 0.594, 0, 0.396, 0.505, { side: T.DoubleSide })
  return racket
}

// Mid joint on the circle where two limb segments of known length meet.
function joint(a, b, pole, len) {
  const d = b.clone().sub(a)
  const bend = Math.sqrt(Math.max(0.0004, len * len - d.lengthSq() / 4))
  d.normalize()
  return a
    .clone()
    .lerp(b, 0.5)
    .addScaledVector(pole.addScaledVector(d, -pole.dot(d)).normalize(), bend)
}

export function athlete(scene, index, shadow) {
  const root = group(scene)
  if (index) root.rotation.y = Math.PI
  const skin = index ? 0x9e5537 : 0xe28c52
  const hair = index ? 0x281926 : 0x402431
  const top = index ? 0xffc630 : 0xfe462b,
    trim = index ? navy : 0xff8023
  const shorts = index ? navy : white
  const cap = index ? 0xffebaf : white
  const body = group(root),
    head = group(body, 0, 0.75, -0.045)
  // Shaped athletic shirt with a fitted waist, shoulder yoke and sleeve piping.
  function ring(y, radTop, radBottom, height, color, ratio = 0.66) {
    const m = cylinder(body, color, 0, y, 0, radTop, radBottom, height, 28)
    m.scale.z = ratio
  }
  ring(0.222, 0.266, 0.207, 0.454, top)
  ring(0.475, 0.172, 0.266, 0.105, top)
  ring(0.045, 0.22, 0.216, 0.054, trim)
  ring(0.502, 0.15, 0.207, 0.039, white)
  ring(0.545, 0.098, 0.111, 0.13, skin, 0.9)
  ring(0.523, 0.118, 0.136, 0.032, top, 0.8)
  ring(-0.044, 0.21, 0.244, 0.176, shorts, 0.76)
  ring(0.002, 0.213, 0.216, 0.041, navy, 0.73)
  for (const s of [-1, 1]) {
    rod(body, trim, [s * 0.19, 0.1, 0.076], [s * 0.239, 0.425, 0.078], 0.016)
    rod(body, white, [s * 0.106, 0.505, 0.062], [s * 0.248, 0.431, 0.069], 0.015)
    box(body, navy, s * 0.033, 0.393, 0.169, 0.033, 0.078, 0.01).rotation.z = -0.51
    oval(head, skin, s * 0.222, -0.024, 0.009, 0.048, 0.07, 0.037)
    oval(head, navy, s * 0.094, -0.042, -0.193, 0.021, 0.037, 0.017)
    oval(head, white, s * 0.09, -0.031, -0.208, 0.007)
    rod(head, hair, [s * 0.06, 0.021, -0.205], [s * 0.133, 0.026, -0.182], 0.012)
  }
  oval(head, skin, 0, -0.007, -0.014, 0.228, 0.245, 0.217)
  oval(head, hair, 0, 0.057, 0.056, 0.245, 0.24, 0.224)
  for (let i = 0; i < 11; i++) {
    const a = (i - 5) * 0.31
    oval(
      head,
      hair,
      0.182 * Math.sin(a),
      -0.02 + Math.cos(i * 5) * 0.019,
      0.164 * Math.cos(a) + 0.036,
      0.071,
      0.111,
      0.067,
    )
  }
  oval(head, cap, 0, 0.16, 0.015, 0.265, 0.157, 0.266)
  cylinder(head, cap, 0, 0.11, 0.015, 0.259, 0.263, 0.084, 36)
  oval(head, cap, 0, 0.1, -0.244, 0.25, 0.027, 0.201).rotation.x = -0.09
  oval(head, hair, 0, 0.079, 0.269, 0.099, 0.053, 0.013)
  box(head, cap, 0, 0.063, 0.28, 0.212, 0.042, 0.019)
  box(head, index ? white : navy, 0, 0.063, 0.293, 0.064, 0.043, 0.011)
  cylinder(head, top, 0, 0.318, 0.012, 0.033, 0.033, 0.02)
  batch(body)
  const legs = [],
    arms = []
  for (const s of [-1, 1]) {
    const foot = group(root)
    oval(foot, white, 0, 0.095, -0.049, 0.109, 0.091, 0.198)
    oval(foot, navy, 0, 0.045, -0.05, 0.111, 0.041, 0.21)
    oval(foot, white, 0, 0.058, -0.05, 0.115, 0.041, 0.21)
    oval(foot, top, 0, 0.103, 0.076, 0.105, 0.066, 0.064)
    rod(foot, navy, [s * 0.102, 0.088, -0.109], [s * 0.102, 0.134, 0.037], 0.014)
    for (let j = 0; j < 3; j++) box(foot, white, 0, 0.167, -0.107 + j * 0.035, 0.123, 0.018, 0.018)
    batch(foot)
    const thigh = cylinder(root, skin, 0, 0, 0, 0.099, 0.113, 1)
    const pants = cylinder(root, shorts, 0, 0, 0, 0.143, 0.129, 1, 18)
    const cuff = cylinder(root, navy, 0, 0, 0, 0.144, 0.144, 1, 18)
    const knee = oval(root, skin, 0, 0, 0, 0.098)
    const shin = cylinder(root, skin, 0, 0, 0, 0.064, 0.095, 1)
    const sock = cylinder(root, white, 0, 0, 0, 0.075, 0.086, 1)
    const stripe = cylinder(root, navy, 0, 0, 0, 0.087, 0.087, 1)
    legs.push({ s, foot, thigh, pants, cuff, knee, shin, sock, stripe })
    const sleeve = cylinder(root, top, 0, 0, 0, 0.099, 0.113, 1)
    const hem = cylinder(root, white, 0, 0, 0, 0.102, 0.102, 1)
    const shoulder = oval(root, top, 0, 0, 0, 0.114)
    const upper = cylinder(root, skin, 0, 0, 0, 0.073, 0.086, 1)
    const elbow = oval(root, skin, 0, 0, 0, 0.074)
    const lower = cylinder(root, skin, 0, 0, 0, 0.055, 0.077, 1)
    const wrist = cylinder(root, s < 0 ? navy : white, 0, 0, 0, 0.071, 0.074, 1)
    const hand = oval(root, skin, 0, 0, 0, 0.074, 0.091, 0.077)
    arms.push({ s, sleeve, hem, shoulder, upper, elbow, lower, wrist, hand })
  }
  const racket = racketModel(root, index ? 0xff7027 : lime)
  const shade = billboard(root, shadow, 0, 0.014, 0, 1.55, 0.78)
  shade.rotation.x = -Math.PI / 2
  const lerp = (a, b, t) => a.clone().lerp(b, t)
  return (game, time) => {
    const p = game.players[index],
      active = game.phase === 'play' || game.phase === 'ready'
    const run = active ? Math.min(1, Math.hypot(p.vx, p.vz) / 5) : 0
    const direction = index ? -1 : 1
    root.position.set(p.x, 0, p.z)
    const lunge = active && p.slide > 0 ? Math.sin((Math.PI * p.slide) / surfaces[game.surface].slide) : 0
    const gait = Math.sin(p.step)
    const server = index === game.server
    const toss = server && game.phase === 'toss' ? game.elapsed : 0
    const hold = server && game.phase === 'ready'
    const swing = p.swing / 0.43
    const hit = swing ? 1 - swing : 0
    const windup =
      game.phase === 'play' && game.hitter !== index ? clamp(1 - Math.abs(game.ball.z - p.z) / 5, 0, 1) : 0
    const back = (swing ? p.hand : Math.sign(direction * (game.ball.x - p.x))) === -1
    const approaching = direction * (p.z - game.ball.z)
    const prepare =
      windup && approaching > 0 && (index || game.holding || game.buffer > 0)
        ? clamp((2 - approaching) / 1.47, 0, 1)
        : 0
    const lean =
      swing && !p.serve
        ? Math.max(0, p.reach - 1.1) * p.hand * swing
        : prepare * clamp(Math.abs(game.ball.x - p.x) - 1.1, 0, 0.8) * (back ? -1 : 1)
    body.position.set(
      lean * 0.6 + direction * p.dx * lunge * 0.16,
      0.884 + Math.sin(time * 3.6) * 0.014 + Math.abs(gait) * run * 0.062 + 0.105 * toss - 0.21 * lunge,
      0,
    )
    body.rotation.order = 'YXZ'
    body.rotation.set(
      -0.2 + run * 0.09 + toss * 0.37 + direction * p.dz * lunge * 0.22,
      -0.29 +
        0.28 * run -
        0.55 * (windup * (back ? -1 : 1) + swing * p.hand) +
        Math.sin(hit * Math.PI) * 0.94 * p.hand,
      -0.18 * lean - direction * p.vx * 0.019,
    )
    const local = (x, y, z) => v(x, y, z).applyQuaternion(body.quaternion).add(body.position)
    for (const leg of legs) {
      const { s, foot, thigh, pants, cuff, knee, shin, sock, stripe } = leg
      const hip = local(s * 0.113, -0.044, 0)
      const stride = s * gait * run * (1 - lunge)
      const lift = Math.max(0, -s * Math.cos(p.step)) * run * 0.25 * (1 - lunge)
      foot.position.set(
        s * (0.304 + 0.24 * lunge) + stride * p.vx * 0.055 * direction,
        0.003 + lift,
        s * (0.122 + 0.21 * lunge * Math.abs(p.dz)) + stride * p.vz * 0.06 * direction,
      )
      foot.rotation.y = -s * 0.26 - p.vx * direction * 0.1
      const ankle = foot.position.clone().add(v(0, 0.133, 0.018))
      const k = joint(hip, ankle, v(s * 0.45, 0, -1), 0.405)
      align(thigh, hip, k)
      align(pants, hip, lerp(hip, k, 0.59))
      align(cuff, lerp(hip, k, 0.51), lerp(hip, k, 0.56))
      knee.position.copy(k)
      align(shin, k, ankle)
      align(sock, lerp(k, ankle, 0.51), ankle)
      align(stripe, lerp(k, ankle, 0.59), lerp(k, ankle, 0.66))
    }
    let grip = v(0.61, 1.074 + run * gait * 0.16, -0.27),
      axis = v(0.73, 0.64, -0.26).normalize()
    let left = v(-0.49, 1.023, -0.368)
    if (hold) left.set(-0.49, 1, -0.37)
    if (toss) {
      left.lerp(v(-0.36, 1.91, -0.28), Math.min(1, toss * 4))
      grip.lerp(v(0.64, 1.7, 0.17), Math.min(1, toss * 2.6))
      axis.lerp(v(0.36, 0.29, 0.91), Math.min(1, toss * 4))
      const t = clamp((toss - 0.49) / 0.19, 0, 1)
      grip.lerp(v(0.43, 2.03, -0.236), t)
      axis.lerp(v(0.12, 1, -0.28), t)
    } else if (swing) {
      const serve = p.serve
      const contact = v(p.hand * p.reach, p.hitY, -p.hitZ)
      const out = serve
        ? v(0.12, 1, -0.28)
        : contact
            .clone()
            .sub(v(0.06, 1.23, -0.22))
            .normalize()
      const start = serve ? v(0.43, 2.02, -0.236) : contact.addScaledVector(out, -0.51)
      const phase = clamp(hit * 1.63, 0, 1)
      const finish = { top: 1.84, lob: 1.97, slice: 0.86, drop: 1.03, smash: 0.75 }[p.kind] ?? 1.5
      const follow = v(-p.hand * 0.54, finish, -0.46)
      grip = lerp(start, follow, phase)
      grip.z -= Math.sin(phase * Math.PI) * 0.34
      axis = lerp(out, v(-p.hand, 0.65, 0.1), phase)
      axis.z -= Math.sin(phase * Math.PI)
      grip.lerp(v(0.61, 1.074, -0.27), clamp((hit - 0.6) * 2.5, 0, 1))
      axis.lerp(v(0.73, 0.64, -0.26), clamp((hit - 0.6) * 2.5, 0, 1))
    } else {
      grip.lerp(v(back ? -0.38 : 0.81, 1.19, back ? -0.38 : 0.07), windup)
      axis.lerp(v(back ? -1 : 0.95, 0.28, 0.42), windup)
      if (prepare) {
        const contact = v(
          clamp(direction * (game.ball.x - p.x), -1.93, 1.93),
          clamp(game.ball.y, 0.38, 2.02),
          -0.53,
        )
        const out = contact
          .clone()
          .sub(v(0.06, 1.23, -0.22))
          .normalize()
        grip.lerp(contact.addScaledVector(out, -0.51), prepare)
        axis.lerp(out, prepare)
      }
      left.y += run * gait * 0.17
    }
    for (const arm of arms) {
      const { s, sleeve, hem, shoulder, upper, elbow, lower, wrist, hand } = arm
      const a = local(s * 0.228, 0.407, 0),
        b = s === 1 ? grip : left
      const k = joint(a, b, v(0.57 * s, -0.75, 0.62), 0.332)
      shoulder.position.copy(a)
      align(sleeve, a, lerp(a, k, 0.61))
      align(hem, lerp(a, k, 0.53), lerp(a, k, 0.61))
      align(upper, a, k)
      elbow.position.copy(k)
      align(lower, k, b)
      align(wrist, lerp(k, b, 0.57), lerp(k, b, 0.81))
      hand.position.copy(b)
    }
    axis.normalize()
    racket.position.copy(grip).addScaledVector(axis, -0.085)
    racket.quaternion.setFromUnitVectors(v(0, 1, 0), axis)
  }
}
