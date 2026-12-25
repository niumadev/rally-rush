import * as T from 'three'
import { seeded, texture, group, box, cylinder, oval, rod, batch, billboard, mesh } from './art.js'
import { palettes, surfaceMap, nightSky, stadiumLights } from './courtArt.js'

function coast(night) {
  return texture(4096, 1536, (c, w, h) => {
    const rand = seeded(76)
    function poly(color, pts) {
      c.beginPath()
      for (const [x, y] of pts) c.lineTo(x, y)
      c.fillStyle = color
      c.fill()
    }
    function grad(a, b, stops) {
      const g = c.createLinearGradient(0, a, 0, b)
      for (const [i, color] of stops) g.addColorStop(i, color)
      return g
    }
    if (night) nightSky(c, w, h)
    else {
      c.fillStyle = grad(210, 790, [
        [0, '#218aec'],
        [0.58, '#6fcafa'],
        [1, '#d0eff8'],
      ])
      c.fillRect(0, 0, w, h)
      for (let i = 0; i < 52; i++) {
        const x = rand() * w,
          y = 280 + rand() * 381,
          s = rand() * 74 + 12
        const g = grad(y - s * 1.2, y + s * 0.18, [
          [0, '#ffffff'],
          [0.6, '#fffdf4'],
          [1, '#e3f4fc'],
        ])
        c.globalAlpha = 0.86
        c.fillStyle = g
        c.beginPath()
        for (let j = -6; j <= 6; j++) {
          const r = (0.17 + 0.52 * Math.cos(j * 0.245)) * (0.52 + rand() * 0.8)
          const px = x + j * s * 0.36,
            py = y - s * r * 0.78
          c.moveTo(px, py)
          c.ellipse(px, py, s * r * 1.84, s * r, 0, 0, Math.PI * 2)
        }
        c.fill()
      }
      c.globalAlpha = 1
      c.fillStyle = grad(768, 1230, [
        [0, '#65c3e7'],
        [0.22, '#299dd5'],
        [0.64, '#2dccd8'],
        [1, '#a0f1db'],
      ])
      c.fillRect(0, 768, w, 800)
      for (let i = 0; i < 3900; i++) {
        c.fillStyle = rand() < 0.8 ? '#ceffff60' : '#187ebe4a'
        c.fillRect(rand() * w, 768 + rand() * 310, rand() * 32, rand() * 2.5)
      }
    }
    // Overlapping coastal ridges and sunlit houses on the headlands.
    for (let i = 0; i < 4; i++) {
      const y = 773 + i * 26,
        offset = i * 4 + 1
      const ridge = (x) =>
        y -
        Math.max(
          -8,
          Math.min(285, Math.abs(x - 2150) * 0.33 - i * 38) +
            Math.sin(x * 0.012 + offset) * 44 +
            Math.sin(x * 0.025 + offset) * 14 +
            Math.sin(x * 0.059) * 6 -
            (i === 0 ? -13 : 27),
        )
      const pts = [[0, y]]
      for (let x = 0; x <= w; x += 5) pts.push([x, Math.min(y, ridge(x) + rand() * 4)])
      poly(
        (night ? ['#36346d', '#242b5d', '#191f49', '#0c1739'] : ['#a2d5ed', '#84bcd9', '#619fbc', '#488fa1'])[
          i
        ],
        [...pts, [w, y]],
      )
      if (i === 3) {
        for (let j = 0; j < 2100; j++) {
          const x = rand() * w,
            t = ridge(x),
            by = t + rand() * (y - t)
          if (by > y - 7 || t > y - 15) continue
          const size = rand() * 10 + 4
          if (night) {
            c.fillStyle = j % 2 ? '#192544' : '#101936'
            c.fillRect(x, by, size, size * 0.65)
            if (j % 4 !== 0) {
              c.fillStyle = j % 3 ? '#ffd291' : '#ff965e'
              c.fillRect(x + 1, by + 1, 2.6, 2.6)
              if (j % 5 === 0) {
                c.fillStyle = '#ffb15a60'
                c.fillRect(x, 854 + rand() * 45, 1.7, rand() * 23)
              }
            }
            continue
          }
          c.fillStyle = ['#fbe9cd', '#fff6e5', '#bdd7de', '#91b8c8', '#80b9b4'][j % 5]
          c.fillRect(x, by, size, size * 0.65)
          c.fillStyle = '#cf9478'
          c.fillRect(x, by, size, 2.8)
          c.fillStyle = '#709ba3'
          c.fillRect(x + 3, by + 5, 2, 4)
        }
      }
    }
    for (const [x, y, s] of [
      [2250, 828, 1],
      [1975, 797, 0.57],
      [2400, 865, 1.2],
      [1750, 851, 0.84],
      [2100, 792, 0.35],
    ]) {
      c.save()
      c.globalAlpha = night ? 0.5 : 1
      c.translate(x, y)
      c.scale(s, s)
      poly('#ffffff', [
        [0, -76],
        [0, -9],
        [-27, -9],
      ])
      poly('#fff4d9', [
        [3, -64],
        [4, -9],
        [25, -9],
      ])
      poly('#fff', [
        [28, -5],
        [22, 1],
        [-18, 1],
        [-29, -5],
      ])
      poly('#76e1ec', [
        [21, 4],
        [-21, 5],
        [-7, 36],
      ])
      c.restore()
    }
  })
}

function court(scene) {
  const sky = billboard(scene, null, 0, 5.5, -100, 294, 110.25, {
    depthWrite: true,
    transparent: false,
    fog: false,
  })
  const ground = mesh(scene, new T.PlaneGeometry(26, 39), new T.MeshLambertMaterial(), 0, 0, 0, false)
  ground.rotation.x = -Math.PI / 2
  ground.receiveShadow = true
  const surround = mesh(scene, new T.PlaneGeometry(70, 72), new T.MeshLambertMaterial(), 0, -0.025, 0, false)
  surround.rotation.x = -Math.PI / 2
  const lights = stadiumLights(scene)
  let previousNight
  return (surface, night) => {
    if (night !== previousNight) {
      sky.material.map?.dispose()
      sky.material.map = coast(night)
      previousNight = night
    }
    lights.visible = night
    ground.material.map?.dispose()
    ground.material.map = surfaceMap(surface, night)
    surround.material.color.set(night ? '#091431' : palettes[surface][0])
  }
}
export function net(scene) {
  const g = group(scene)
  const netMap = texture(1024, 256, (c, w, h) => {
    c.fillStyle = 'rgba(3,24,51,.14)'
    c.fillRect(0, 0, w, h)
    c.fillStyle = '#0a2437'
    for (let i = 0; i < 128; i++) c.fillRect(i * 8, 0, 1.5, h)
    for (let i = 0; i < 16; i++) c.fillRect(0, i * 16, w, 2.6)
    c.fillStyle = '#fffef3'
    c.fillRect(0, 0, w, 15)
    c.fillStyle = '#263e50'
    c.fillRect(0, h - 6, w, 6)
  })
  const geom = new T.PlaneGeometry(12.7, 1, 36)
  const pos = geom.attributes.position
  for (let i = 0; i < pos.count; i++) {
    pos.setY(i, pos.getY(i) > 0 ? 0.925 + 0.15 * (pos.getX(i) / 6.35) ** 2 : 0.025)
  }
  mesh(
    scene,
    geom,
    new T.MeshBasicMaterial({ map: netMap, transparent: true, side: T.DoubleSide }),
    0,
    0,
    0,
    false,
  )
  box(g, 0xfbf8e3, 0, 0.465, 0.012, 0.056, 0.925, 0.041)
  for (const s of [-1, 1]) {
    cylinder(g, 0x132d44, s * 6.35, 0.59, 0, 0.073, 0.078, 1.18)
    cylinder(g, 0xfaf5de, s * 6.35, 1.16, 0, 0.075, 0.075, 0.05)
    cylinder(g, 0x192c3d, s * 6.35, 0.045, 0, 0.14, 0.14, 0.09)
  }
}
function branding(scene) {
  const map = texture(1024, 200, (c) => {
    c.transform(1, 0, -0.22, 1, 38, 0)
    c.font = 'italic 1000 136px sans-serif'
    c.textAlign = 'center'
    c.fillStyle = '#ffffff'
    c.fillText('RALLY', 307, 152)
    c.fillStyle = '#d5fc48'
    c.fillText('RUSH', 767, 152)
  })
  for (const x of [-6.1, 6.1]) billboard(scene, map, x, 1.1, -17.38, 4.46, 0.87)
  for (const s of [-1, 1])
    for (const z of [-10, 2.8, 13.5]) {
      billboard(scene, map, s * 10.38, 0.8, z, 3.7, 0.72).rotation.y = (-s * Math.PI) / 2
    }
}
function palm(g, x, z, h, r) {
  const tree = group(g, x, 0, z)
  const lean = (r() - 0.5) * 2.2
  for (let k = 0; k < 9; k++) {
    const t = k / 9,
      u = (k + 1) / 9
    rod(
      tree,
      k % 2 ? 0x9c7051 : 0x996345,
      [lean * t * t, h * t, 0],
      [lean * u * u, h * u, 0],
      0.22 - t * 0.09,
      0.186 - u * 0.09,
      8,
    )
  }
  const crown = group(tree, lean, h, 0)
  for (let i = 0; i < 14; i++) {
    const leaf = group(crown)
    leaf.rotation.y = i * 2.4
    const m = i % 3,
      length = (2 + r() * 1.7) * (h / 7),
      rise = 1.1 + m * 0.66,
      drop = 2.5 - m * 0.16
    const color = [0x147656, 0x208452, 0x68aa43, 0x429835][i % 4]
    for (let j = 0; j < 9; j++) {
      const t = j / 9,
        f = (j + 1) / 9
      const point = (u) => [u * length, rise * Math.sin(u * 1.89) - drop * u * u, 0]
      const a = point(t),
        b = point(f)
      const width = 0.085 + 0.47 * Math.sin(f * Math.PI)
      rod(leaf, color, a, b, 0.08, 0.058, 5)
      for (const s of [-1, 1]) {
        const blade = box(
          leaf,
          color,
          (a[0] + b[0]) / 2,
          (a[1] + b[1]) / 2 - 0.048,
          s * width * 0.46,
          length / 7.6,
          0.055,
          width,
        )
        blade.rotation.order = 'ZXY'
        blade.rotation.set(s * 0.44, -s * 0.32, Math.atan2(b[1] - a[1], b[0] - a[0]), 'ZXY')
      }
    }
  }
}
function stands(g, s, r) {
  const white = 0xfff5da,
    navy = 0x153d60
  for (let row = 0; row < 4; row++) {
    const x = s * (11.24 + row * 0.91),
      y = 1.1 + row * 0.54
    box(g, 0xdce3dd, x, y / 2, -4, 1, y, 23)
    for (let j = 0; j < 24; j++) {
      const z = -14.85 + j * 0.94
      if (j % 8 === 0) continue
      box(g, navy, x + s * 0.29, y + 0.39, z, 0.12, 0.58, 0.65)
      box(g, 0x337ea5, x, y + 0.22, z, 0.6, 0.1, 0.67)
      if (r() < 0.33) continue
      const skin = [0xb86f4d, 0xf3ae75, 0x8d4d36, 0xffc58d][Math.floor(r() * 4)]
      const shirt = [0xff7951, white, 0x54cfc3, 0xffd346, 0x3086ef, 0xe8585b, 0xffffff][Math.floor(r() * 7)]
      cylinder(g, shirt, x, y + 0.55, z, 0.237, 0.19, 0.56, 7)
      oval(g, skin, x - s * 0.05, y + 0.987, z, 0.159, 0.19, 0.166, true)
      oval(g, r() < 0.42 ? white : 0x392937, x - s * 0.038, y + 1.09, z, 0.18, 0.12, 0.185, true)
      for (const a of [-1, 1]) {
        rod(g, skin, [x, y + 0.71, z + a * 0.21], [x - s * 0.31, y + 0.47, z + a * 0.18], 0.069)
        rod(g, navy, [x, y + 0.31, z + a * 0.1], [x - s * 0.34, y + 0.28, z + a * 0.12], 0.105)
      }
    }
  }
  for (const z of [-15, -8, 0, 7]) {
    cylinder(g, white, 15 * s, 3.2, z, 0.069, 0.09, 6.4)
    rod(g, white, [s * 15, 5, z], [s * 11.3, 6, z], 0.064)
  }
  for (let i = 0; i < 35; i++) {
    const canopy = box(g, i % 2 ? 0x1e978f : white, s * 13.67, 6.24, -15.62 + i * 0.68, 5.9, 0.09, 0.686)
    canopy.rotation.z = s * 0.086
    box(g, i % 2 ? 0x1e978f : white, s * 10.74, 5.87, -15.62 + i * 0.68, 0.07, 0.29, 0.686)
  }
}
function chair(g, s, z) {
  const club = group(g, s * 8.25, 0, z)
  const bone = 0xfff6de
  for (const j of [-1, 1]) {
    for (const k of [-1, 1]) rod(club, bone, [j * 0.69, 0, k * 0.64], [j * 0.39, 2.13, k * 0.43], 0.043)
    rod(club, bone, [-0.44, 2.3, j * 0.45], [0.45, 2.3, j * 0.45], 0.044)
  }
  for (let i = 0; i < 6; i++)
    box(club, bone, -s * (0.66 - i * 0.046), 0.23 + i * 0.31, 0, 0.12, 0.055, 1.02 - i * 0.04)
  box(club, 0x132e57, 0, 2.03, 0, 1, 0.15, 1.03)
  box(club, 0x173558, s * 0.43, 2.39, 0, 0.14, 0.69, 0.97)
  cylinder(club, bone, s * 0.65, 2, 0, 0.036, 0.036, 4)
  cylinder(club, 0xf56b44, s * 0.55, 4, 0, 0.12, 1.5, 0.48, 12)
  cylinder(club, bone, s * 0.55, 3.75, 0, 1.5, 1.5, 0.1, 12)
}
export function venue(scene) {
  const apply = court(scene)
  const g = group(scene),
    background = group(scene),
    rand = seeded(11)
  branding(scene)
  const navy = 0x113552
  box(g, navy, 0, 1.06, -17.55, 23, 2.12, 0.29)
  box(g, 0x32647a, 0, 2.14, -17.55, 23, 0.055, 0.34)
  for (let i = -5; i <= 5; i++) box(g, 0x204862, i * 2.05, 1.06, -17.39, 0.022, 2.12, 0.03)
  for (const s of [-1, 1]) {
    box(g, navy, s * 10.56, 0.81, 0, 0.31, 1.62, 35)
    box(g, 0x427386, s * 10.56, 1.64, 0, 0.34, 0.06, 35)
    stands(background, s, rand)
    for (const [x, z, h] of [
      [10.8, -17.95, 8.6],
      [6.75, -21, 7.25],
      [14.5, -16.8, 11],
      [17, -10, 9],
      [16, 1, 13],
    ]) {
      palm(background, s * x, z, h + (rand() - 0.5) * 2, rand)
    }
    for (let i = 0; i < 76; i++) {
      const x = (4 + rand() * 13) * s,
        z = -18.95 - rand() * 4
      oval(
        background,
        [0x377f40, 0x67aa43, 0x2d9350, 0x327b55][i % 4],
        x,
        1.6 + rand() * 0.98,
        z,
        0.5 + rand(),
        0.6 + rand() * 0.94,
        1.1,
        true,
      )
      if (i % 2 === 0)
        oval(background, i % 4 ? 0xfc6579 : 0xff9753, x, 2.26 + rand() * 0.44, -18.09, 0.45, 0.37, 0.34, true)
    }
    for (const z of [-11, -6, 5]) {
      const x = s * 9.32
      box(g, 0x104b57, x, 0.27, z, 0.81, 0.54, 2.9)
      for (let i = 0; i < 16; i++) {
        oval(
          g,
          i % 3 ? 0x52aa50 : 0x24794a,
          x + rand() * 0.4 - 0.2,
          0.62 + rand() * 0.23,
          z + rand() * 2.65 - 1.32,
          0.32,
          0.34,
          0.35,
          true,
        )
        oval(
          g,
          i % 2 ? 0xff7148 : 0xffbec1,
          x + rand() * 0.43 - 0.215,
          0.89 + rand() * 0.21,
          z + rand() * 2.6 - 1.3,
          0.174,
          0.15,
          0.22,
          true,
        )
      }
    }
    // Pair of stadium lights behind the far corners.
    const light = group(background, 13.5 * s, 0, -21.8)
    cylinder(light, 0x50667a, 0, 5.4, 0, 0.099, 0.17, 10.8)
    box(light, 0x28455d, 0, 10.9, 0, 2.7, 1.35, 0.26)
    for (let j = -2; j <= 2; j++)
      for (let k of [-1, 1]) box(light, 0xfffced, j * 0.506, 10.9 + k * 0.31, 0.14, 0.441, 0.51, 0.09)
  }
  chair(g, -1, 0)
  for (let i = 0; i < 4; i++) box(g, 0xfef6df, 8.98, 0.52 + i * 0.15, 0, 0.16, 0.11, 3.25)
  box(g, 0xe4e4d3, 8.71, 0.48, 0, 0.62, 0.147, 3.25)
  for (const s of [-1, 1]) box(g, navy, 8.71, 0.22, 1.3 * s, 0.49, 0.44, 0.12)
  const walls = batch(g)
  const crowd = batch(background, false)
  return (surface, night) => {
    apply(surface, night)
    walls.material.color.setHex(night ? 0x9cadd7 : 0xffffff)
    crowd.material.color.setHex(night ? 0x60629b : 0xffffff)
  }
}
