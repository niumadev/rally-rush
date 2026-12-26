// All coordinates in the observation are relative to the near baseline.
export function visible(g) {
  const [p, q] = g.players,
    b = g.ball
  return Math.abs(b.z) < 18.5 ? [p.x, p.z, q.x, q.z, b.x, b.y, b.z] : [p.x, p.z, q.x, q.z, 0, 0, 0]
}
function features(g, { prev = visible(g), last, charge }, { cooldown, slide }) {
  const [x, z, qx, qz, bx, by, bz] = visible(g)
  const incoming = g.phase === 'play' && g.hitter === 1
  const mark = incoming && g.landing && !g.landing.net ? g.landing : null
  return new Float32Array([
    x / 4,
    (z - 9) / 5,
    qx / 4,
    (qz + 9) / 5,
    bx / 4,
    (by - 1) / 2,
    bz / 12,
    (bx - x) / 4,
    (bz - z) / 12,
    x - prev[0],
    z - prev[1],
    qx - prev[2],
    qz - prev[3],
    (bx - prev[4]) / 2,
    (by - prev[5]) / 2,
    (bz - prev[6]) / 4,
    +!!mark,
    mark ? mark.x / 4 : 0,
    mark ? mark.z / 10 : 0,
    mark ? (mark.x - x) / 4 : 0,
    mark ? (mark.z - z) / 5 : 0,
    +(g.phase === 'ready'),
    +(g.phase === 'toss'),
    +incoming,
    g.server ? -1 : 1,
    (g.shot?.speed || 0) / 100,
    +(g.surface === 'clay'),
    +(g.surface === 'grass'),
    last[0] - 1,
    last[1] - 1,
    last[2] - 1,
    Math.min(last[3], 2) / 2,
    cooldown / 1.25,
    slide / 0.4,
    charge ? charge.t / 96 : 0,
    charge ? charge.key / 5 : 0,
    charge ? (charge.limit - charge.t) / 72 : 0,
    last[3] / 5,
    last[4] / 2,
    last[5],
  ])
}

export function view(g, i) {
  const s = i ? -1 : 1,
    p = g.players[i],
    q = g.players[1 - i],
    b = g.ball
  const incoming = g.phase === 'play' && g.hitter !== i
  const mark = incoming && g.landing && !g.landing.net ? g.landing : null
  return {
    players: [
      { x: p.x * s, z: p.z * s },
      { x: q.x * s, z: q.z * s },
    ],
    ball: { x: b.x * s, y: b.y, z: b.z * s },
    phase: g.phase,
    surface: g.surface,
    server: +(g.server !== i),
    hitter: +incoming,
    shot: { speed: g.shot?.speed },
    landing: mark ? { x: mark.x * s, z: mark.z * s } : null,
  }
}

export function observe(g, state, i) {
  return features(view(g, i), state, g.players[i])
}
