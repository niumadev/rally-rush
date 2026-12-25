import * as T from 'three'
import { seeded, texture, group, box, cylinder, billboard, batch } from './art.js'
import { BASE, HALF, SERVICE } from './physics.js'

export const palettes = {
  hard: ['#389d91', '#287bcc', '#2e85d5'],
  clay: ['#b35232', '#c66139', '#d26b3f'],
  grass: ['#26714e', '#39844d', '#449551'],
}
function grass(c, r) {
  // Alternating mowing direction, then lighter patches where players turn.
  for (let i = -9; i < 10; i += 2) {
    c.fillStyle = 'rgba(195,238,121,.135)'
    c.fillRect(-13, (i - 0.5) * 2.38, 26, 2.38)
  }
  for (const side of [-1, 1]) {
    c.save()
    c.translate(0, side * 12)
    c.scale(1, 0.24)
    const wear = c.createRadialGradient(0, 0, 0.2, 0, 0, 4.9)
    wear.addColorStop(0, '#e6bc6638')
    wear.addColorStop(1, '#dabd6c00')
    c.fillStyle = wear
    c.fillRect(-5, -5, 10, 10)
    c.restore()
  }
  for (let i = 0; i < 43000; i++) {
    c.fillStyle = i % 2 ? '#efffac28' : '#093f2924'
    c.fillRect((r() - 0.5) * 23, (r() - 0.5) * 36, 0.013, 0.03 + 0.072 * r())
  }
}
function clay(c, r) {
  // Brush tracks in the dust, scuffed arcs and clusters of loose grains.
  for (let i = 0; i < 640; i++) {
    c.beginPath()
    const x = (r() - 0.5) * 24
    c.lineWidth = 0.008 + r() * 0.03
    c.strokeStyle = i % 2 ? '#fff3a913' : '#6924190e'
    c.moveTo(x, -18)
    c.quadraticCurveTo(x + 0.8, 0, x - 0.3, 18)
    c.stroke()
  }
  for (let i = 0; i < 135; i++) {
    const x = (r() - 0.5) * 11,
      z = (i % 2 ? 1 : -1) * (i < 90 ? 10.5 + r() * 3.6 : 2 + r() * 8)
    const tilt = (r() - 0.5) * 0.85,
      length = 0.25 + r() * 0.95
    for (let n = 0; n < 6; n++) {
      c.beginPath()
      c.strokeStyle = n === 5 ? '#ffca943b' : '#7a281c20'
      c.lineWidth = 0.018
      c.moveTo(x, z + n * 0.027)
      c.quadraticCurveTo(
        x + length * 0.48,
        z + n * 0.027 + 0.09 + tilt / 2,
        x + length * r() * 0.35 + 0.65 * length,
        z + tilt + n * 0.024,
      )
      c.stroke()
    }
  }
}
export function surfaceMap(surface, night) {
  return texture(2048, 3072, (c, w, h) => {
    const r = seeded(607)
    c.translate(w / 2, h / 2)
    c.scale(w / 26, h / 39)
    const [field, alley, playing] = palettes[surface]
    c.fillStyle = field
    c.fillRect(-13, -19.5, 26, 39)
    c.fillStyle = alley
    c.fillRect(-5.485, -BASE, 10.97, 2 * BASE)
    c.fillStyle = playing
    c.fillRect(-HALF, -BASE, 2 * HALF, 2 * BASE)
    if (surface === 'grass') grass(c, r)
    if (surface === 'clay') clay(c, r)
    if (night) {
      c.save()
      c.scale(1, 1.68)
      const pool = c.createRadialGradient(0, 0, 1, 0, 0, 12)
      pool.addColorStop(0, '#b9dbff0d')
      pool.addColorStop(0.51, '#14276212')
      pool.addColorStop(0.8, '#10144489')
      pool.addColorStop(1, '#030720d9')
      c.fillStyle = pool
      c.fillRect(-13, -13, 26, 26)
      c.restore()
    }
    c.strokeStyle = '#fcffff'
    c.lineWidth = 0.073
    c.strokeRect(-5.485, -BASE, 10.97, BASE * 2)
    c.strokeRect(-HALF, -BASE, HALF * 2, BASE * 2)
    c.strokeRect(-HALF, -SERVICE, HALF * 2, SERVICE * 2)
    c.beginPath()
    c.moveTo(0, -SERVICE)
    c.lineTo(0, SERVICE)
    for (const i of [-1, 1]) {
      c.moveTo(0, BASE * i)
      c.lineTo(0, (BASE - 0.23) * i)
    }
    c.stroke()
    const view = c.getImageData(0, 0, w, h),
      d = view.data
    const grain = surface === 'clay' ? 36 : surface === 'grass' ? 26 : 16
    for (let i = 0; i < d.length; i += 4) {
      const n = (r() - 0.5) * grain
      d[i] += n
      d[i + 1] += n
      d[i + 2] += n
    }
    c.putImageData(view, 0, 0)
  })
}
export function nightSky(c, w, h) {
  const r = seeded(326)
  const grad = c.createLinearGradient(0, 430, 0, 780)
  grad.addColorStop(0, '#030921')
  grad.addColorStop(0.63, '#172462')
  grad.addColorStop(0.88, '#483f99')
  grad.addColorStop(1, '#e77d9f')
  c.fillStyle = grad
  c.fillRect(0, 0, w, h)
  for (let i = 0; i < 3600; i++) {
    const x = r() * w,
      y = r() * 750,
      size = r() ** 5 * 2 + 0.75
    c.fillStyle = i % 3 ? '#dbeeff99' : '#fff1d6'
    c.fillRect(x, y, size, size)
  }
  const mx = 2165,
    my = 677
  const glow = c.createRadialGradient(mx, my, 18, mx, my, 141)
  glow.addColorStop(0, '#bfe7ff99')
  glow.addColorStop(0.35, '#9eceff38')
  glow.addColorStop(1, '#7eafff00')
  c.fillStyle = glow
  c.fillRect(mx - 145, my - 145, 290, 290)
  c.beginPath()
  c.arc(mx, my, 22, 0, Math.PI * 2)
  c.fillStyle = '#fff9df'
  c.fill()
  const sea = c.createLinearGradient(0, 768, 0, 1070)
  sea.addColorStop(0, '#5353a1')
  sea.addColorStop(0.35, '#15386e')
  sea.addColorStop(1, '#080e32')
  c.fillStyle = sea
  c.fillRect(0, 768, w, h)
  for (let i = 0; i < 4800; i++) {
    c.fillStyle = i % 3 ? '#5baef638' : '#071a4c44'
    c.fillRect(r() * w, 768 + r() * 308, r() * 41, r() * 2.2)
  }
  for (let i = 0; i < 180; i++) {
    const depth = r() * 225
    c.fillStyle = i % 3 ? '#b9ddff77' : '#ffedc6b5'
    c.fillRect(mx + (r() - 0.5) * (28 + 0.54 * depth) - 12, 768 + depth, r() * 29 + 4, 1.6)
  }
}

export function stadiumLights(scene) {
  const rig = group(scene),
    hardware = group(rig)
  const halo = texture(256, 256, (c) => {
    const light = c.createRadialGradient(128, 128, 0, 128, 128, 128)
    light.addColorStop(0, '#ffffffec')
    light.addColorStop(0.22, '#bdedff9d')
    light.addColorStop(0.48, '#6cb9ff52')
    light.addColorStop(1, '#4f83ff00')
    c.fillStyle = light
    c.fillRect(0, 0, 256, 256)
  })
  const led = new T.MeshBasicMaterial({ color: 0xebfbff, fog: false })
  const strip = new T.MeshBasicMaterial({ color: 0x6faaff, fog: false })
  const bulbs = new T.BoxGeometry(0.302, 0.175, 0.08)
  for (const s of [-1, 1]) {
    const x = s * 8.9
    cylinder(hardware, 0x263452, x, 4, -16.9, 0.068, 0.105, 8)
    box(hardware, 0x10152d, x, 8, -16.9, 2.32, 0.86, 0.22)
    // One light panel per side, with an additive halo facing the camera.
    const light = group(rig, x, 8, -16.74)
    const panel = new T.InstancedMesh(bulbs, led, 18)
    const offset = new T.Matrix4()
    let index = 0
    for (let i = -2.5; i <= 2.5; i++)
      for (let j = -1; j <= 1; j++)
        panel.setMatrixAt(index++, offset.makeTranslation(i * 0.365, j * 0.245, 0))
    light.add(panel)
    billboard(light, halo, 0, 0, 0.11, 7, 4.9, { blending: T.AdditiveBlending, fog: false })
    box(rig, strip, s * 10.36, 1.62, 0, 0.035, 0.04, 34.9).castShadow = false
  }
  box(rig, strip, 0, 2.108, -17.38, 20.9, 0.037, 0.042).castShadow = false
  batch(hardware, false)
  return rig
}
