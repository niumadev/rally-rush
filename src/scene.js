import { Quality, qualityNames } from './quality.js'
import * as T from 'three'
import { venue, net } from './venue.js'
import { athlete } from './athlete.js'
import { texture, group, billboard, mesh, oval, shadowTex } from './art.js'
import { surfaces } from './courts.js'
import { courtSide } from './rules.js'
import { clamp, R, fly, HALF, SERVICE } from './physics.js'
import { colors, SWEET, LIMIT } from './shots.js'

export function createView(canvas, initial) {
  const renderer = new T.WebGLRenderer({
    canvas,
    antialias: true,
    alpha: true,
    powerPreference: 'high-performance',
  })
  const gl = renderer.getContext()
  const debug = gl.getExtension('WEBGL_debug_renderer_info')
  const software =
    debug && /swiftshader|llvmpipe|software/i.test(gl.getParameter(debug.UNMASKED_RENDERER_WEBGL))
  let preference
  try {
    preference = localStorage.getItem('rally.quality')
  } catch {}
  const quality = new Quality(preference, { mobile: matchMedia('(pointer: coarse)').matches, software })
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = T.PCFShadowMap
  const scene = new T.Scene()
  scene.background = new T.Color(0x74cdff)
  scene.fog = new T.FogExp2(0xb9e2ff, 0.0115)
  const sun = new T.DirectionalLight(0xfff2dd, 2.32)
  sun.position.set(-10, 14, 7)
  sun.castShadow = true
  Object.assign(sun.shadow.camera, { left: -19, right: 19, top: 19, bottom: -19, near: 0.1, far: 48 })
  sun.shadow.bias = -0.00022
  sun.shadow.normalBias = 0.018
  sun.shadow.radius = 2
  const ambient = new T.HemisphereLight(0xfffaff, 0xb8cfed, 1.94)
  const fill = new T.DirectionalLight(0xffebda, 0)
  fill.position.set(5, 5, 15)
  const rigs = [[sun, ambient, fill]]
  scene.add(...rigs[0])
  // On software WebGL cache the static court at a wider field of view.
  // The live camera and the cached image pan by the same projection offset.
  const arena = software ? new T.Scene() : scene
  if (software) {
    arena.background = scene.background
    arena.fog = scene.fog
    scene.background = null
    rigs.push(rigs[0].map((light) => light.clone()))
    arena.add(...rigs[1])
    rigs[1][0].shadow.mapSize.set(1024, 1024)
  }
  const setVenue = venue(arena)
  let surface, lighting
  function applyCourt(game) {
    surface = game.surface
    lighting = game.lighting
    const night = lighting === 'night'
    setVenue(surface, night)
    scene.fog.color.setHex(night ? 0x18255c : 0xb9e2ff)
    arena.background.setHex(night ? 0x050a24 : 0x74cdff)
    for (const [key, sky, front] of rigs) {
      front.intensity = night ? 1.24 : 0
      key.color.setHex(night ? 0xd9ebff : 0xfff2dd)
      key.intensity = night ? 2.22 : 2.32
      key.position.set(-10, night ? 19 : 14, night ? -8 : 7)
      sky.color.setHex(night ? 0xa3caff : 0xfffaff)
      sky.groundColor.setHex(night ? 0x8373af : 0xb8cfed)
      sky.intensity = night ? 1.48 : 1.94
    }
    canvas.dataset.surface = surface
    canvas.dataset.lighting = lighting
  }
  applyCourt(initial)
  net(scene)
  const backdrop = software && document.createElement('canvas')
  if (software) canvas.before(backdrop)
  const camera = new T.PerspectiveCamera(44, 1, 0.1, 240)
  let height,
    depth,
    pitch,
    sway = 0.687
  // Keep the cached arena and camera in CSS pixels when changing the live
  // buffer. Re-baking the backdrop on every adaptive step would stall play.
  function applyQuality() {
    const { clientWidth: w, clientHeight: h } = canvas
    if (!w || !h) return
    const size = quality.shadow
    if (sun.shadow.map && sun.shadow.mapSize.x !== size) {
      sun.shadow.map.dispose()
      sun.shadow.map = null
    }
    sun.castShadow = size > 0
    if (size) sun.shadow.mapSize.set(size, size)
    const ratio = quality.ratio(w, h, devicePixelRatio)
    if (
      canvas.width !== Math.floor(w * ratio) ||
      canvas.height !== Math.floor(h * ratio) ||
      renderer.getPixelRatio() !== ratio
    )
      renderer.setDrawingBufferSize(w, h, ratio)
    Object.assign(canvas.dataset, { quality: quality.mode, tier: quality.tier, shadow: size })
  }
  function resize() {
    const { clientWidth: w, clientHeight: h } = canvas
    if (!w || !h) return
    quality.reset()
    const aspect = w / h
    const narrow = clamp((1.42 - aspect) / 0.95, 0, 1)
    camera.aspect = aspect
    camera.fov = 44 + narrow * 16
    height = 5.25 + narrow * 4.75
    depth = 21.32 + narrow * 5.1
    pitch = ((16 + narrow * 10.5) * Math.PI) / 180
    camera.updateProjectionMatrix()
    if (software) {
      const extra = Math.round(0.46 * h),
        frameH = h + Math.round(0.22 * h),
        frameW = w + extra * 2
      camera.position.set(0.56, height, depth)
      camera.rotation.order = 'YXZ'
      camera.rotation.set(-pitch, 0.56 / 26, 0)
      camera.setViewOffset(w, h, -extra, 0, frameW, frameH)
      renderer.setDrawingBufferSize(
        frameW,
        frameH,
        Math.min(1.3, devicePixelRatio, Math.sqrt(3200000 / (frameW * frameH))),
      )
      renderer.render(arena, camera)
      backdrop.width = canvas.width
      backdrop.height = canvas.height
      backdrop.style.width = frameW + 'px'
      backdrop.style.height = frameH + 'px'
      backdrop.getContext('2d').drawImage(canvas, 0, 0)
    }
    applyQuality()
  }
  resize()
  window.addEventListener('resize', resize)
  document.addEventListener('visibilitychange', () => quality.reset())

  const shadow = shadowTex()
  const players = [0, 1].map((i) => athlete(scene, i, shadow))
  const receivers = software
    ? players.map(() => {
        const m = mesh(
          scene,
          new T.PlaneGeometry(4.8, 3.4),
          new T.ShadowMaterial({ opacity: 0.37 }),
          0,
          0,
          0,
          false,
        )
        m.receiveShadow = true
        m.rotation.x = -Math.PI / 2
        return m
      })
    : []
  const ball = group(scene)
  oval(ball, new T.MeshLambertMaterial({ color: 0xecff18, emissive: 0x798400 }), 0, 0, 0, R)
  for (const s of [-1, 1]) {
    const seam = mesh(ball, new T.TorusGeometry(R * 0.85, 0.004, 5, 24), 0xffffe7, s * R * 0.5, 0, 0, false)
    seam.rotation.y = Math.PI / 2
  }
  const halo = billboard(
    ball,
    texture(64, 64, (c) => {
      const g = c.createRadialGradient(32, 32, 10, 32, 32, 32)
      g.addColorStop(0, '#ffff65b0')
      g.addColorStop(1, '#f5ff1700')
      c.fillStyle = g
      c.fillRect(0, 0, 64, 64)
    }),
    0,
    0,
    0,
    0.51,
    0.51,
  )
  const ballShadow = billboard(scene, shadow, 0, 0.021, 0, 0.48, 0.32)
  ballShadow.rotation.x = -Math.PI / 2
  const trailAxis = new T.Vector3(0, 0, 1),
    trailDir = new T.Vector3()
  const trail = Array.from({ length: 10 }, (_, i) =>
    oval(
      scene,
      new T.MeshBasicMaterial({
        color: 0xeaff51,
        transparent: true,
        opacity: 0.54 * (1 - i / 10),
        depthWrite: false,
      }),
      0,
      0,
      0,
      R,
    ),
  )
  for (const m of trail) m.castShadow = false
  const ring = (parent, r, w, color, opacity = 1) => {
    const m = mesh(
      parent,
      new T.RingGeometry(r - w, r, 80),
      new T.MeshBasicMaterial({ color, opacity, transparent: true, depthWrite: false }),
      0,
      0.025,
      0,
      false,
    )
    m.rotation.x = -Math.PI / 2
    return m
  }
  const target = group(scene)
  ring(target, 0.57, 0.096, 0xf4ff52)
  ring(target, 0.51, 0.51, 0xe6ff33, 0.29)
  ring(target, 0.123, 0.123, 0xffffff)
  const echo = ring(target, 0.59, 0.028, 0xeaff5d)
  const serviceBox = mesh(
    scene,
    new T.PlaneGeometry(HALF, SERVICE),
    new T.MeshBasicMaterial({ color: 0xc1ff4f, transparent: true, opacity: 0.19, depthWrite: false }),
    0,
    0.018,
    0,
    false,
  )
  serviceBox.rotation.x = -Math.PI / 2
  const marker = group(scene)
  ring(marker, 0.7, 0.025, 0xe3ff44, 0.95)
  ring(marker, 0.676, 0.676, 0xe2ff65, 0.09)
  // The green segment sits on the near edge, clear of the player's shoes.
  // All geometry is static. Only the draw count and indicator angle change.
  const meter = group(marker)
  const start = Math.PI * 0.47,
    span = Math.PI * 1.56,
    maxPower = 1.25
  function arc(r, w, from, to, color, order) {
    const m = mesh(
      meter,
      new T.RingGeometry(r - w, r, 128, 1, start + span * from, span * (to - from)),
      new T.MeshBasicMaterial({ color, transparent: true, depthWrite: false }),
      0,
      0.034,
      0,
      false,
    )
    m.rotation.x = -Math.PI / 2
    m.renderOrder = 3 + order
    return m
  }
  arc(1.055, 0.245, 0, 1, 0x0b1935, 0).material.opacity = 0.91
  arc(0.995, 0.125, 0, 1, 0x475d79, 1)
  const zone = arc(1.008, 0.15, SWEET / maxPower, LIMIT / maxPower, 0x50ea89, 2)
  arc(0.995, 0.125, LIMIT / maxPower, 1, 0xcd4950, 2)
  const gaugeFill = arc(0.97, 0.075, 0, 1, 0xffffff, 3)
  const needle = arc(1.075, 0.285, 0, 0.012, 0xffffff, 4)
  const pulse = ring(meter, 1.13, 0.04, 0x55ff97)
  function showMeter(aim, p) {
    meter.visible = aim?.power != null
    marker.children[0].visible = !meter.visible
    if (!meter.visible) return
    const value = clamp(aim.power / maxPower, 0, 1)
    const hot = aim.state === 'sweet',
      danger = aim.state === 'risk'
    meter.scale.setScalar(clamp((depth - p.z) / 10, 0.9, 1.7))
    gaugeFill.geometry.setDrawRange(0, 6 * Math.round(128 * value))
    gaugeFill.material.color.setHex(danger ? 0xff887a : hot ? 0x7bff95 : 0xffffff)
    zone.material.color.setHex(hot ? 0x38ff81 : aim.state === 'wait' ? 0x768b86 : 0x29b779)
    needle.rotation.z = span * (value - 0.006)
    pulse.visible = hot
    pulse.scale.setScalar(reduce.matches ? 1 : 1 + 0.07 * Math.sin(t * 29))
  }
  const arrow = billboard(
    marker,
    texture(128, 80, (c) => {
      c.beginPath()
      for (const [x, y] of [
        [6, 5],
        [64, 23],
        [122, 5],
        [64, 74],
      ])
        c.lineTo(x, y)
      c.closePath()
      c.lineJoin = 'round'
      c.lineWidth = 8
      c.strokeStyle = '#103543'
      c.stroke()
      c.fillStyle = '#dcff39'
      c.fill()
    }),
    0,
    2.43,
    0,
    0.366,
    0.23,
  )
  const imprint = group(scene)
  const markRing = ring(imprint, 0.35, 0.063, 0xffffff)
  const markDot = ring(imprint, 0.125, 0.125, 0xffffff)
  const reticle = group(scene)
  const outline = ring(reticle, 0.55, 0.095, 0xffffff)
  ring(reticle, 0.09, 0.09, 0xffffff)
  const burst = group(scene)
  const sparks = Array.from({ length: 20 }, (_, i) => {
    const angle = i * 2.39996
    const ray = mesh(
      burst,
      new T.PlaneGeometry(1, 1),
      new T.MeshBasicMaterial({ transparent: true, depthWrite: false }),
      0,
      0,
      0,
      false,
    )
    ray.rotation.z = angle
    return ray
  })
  // A small spray of clay or clipped grass trails the sliding shoe.
  const flecks = new T.InstancedMesh(new T.OctahedronGeometry(1), new T.MeshBasicMaterial(), 32)
  flecks.frustumCulled = false
  scene.add(flecks)
  const mote = new T.Object3D()
  function skids(game) {
    flecks.count = 0
    if (surface === 'hard' || game.phase !== 'play' || reduce.matches) return
    const clay = surface === 'clay'
    flecks.material.color.setHex(clay ? 0xffbf88 : 0xb2d875)
    for (const p of game.players) {
      if (!p.slide) continue
      const progress = 1 - p.slide / surfaces[surface].slide
      for (let i = 0; i < 16; i++) {
        const age = (progress * 2 + i * 0.618) % 1
        const size = (1 - age) * (clay ? 0.045 : 0.026)
        const d = age * 1.12 + 0.16,
          across = Math.sin(i * 130) * (0.24 + 0.26 * age)
        mote.position.set(
          p.x - d * p.dx + across * p.dz,
          0.02 + age * (1 - age) * (0.38 + i * 0.04),
          p.z - d * p.dz - across * p.dx,
        )
        mote.scale.set(size, size * (clay ? 0.7 : 1.7), size * 0.65)
        mote.rotation.z = age * 6 + i
        mote.updateMatrix()
        flecks.setMatrixAt(flecks.count++, mote.matrix)
      }
    }
    if (flecks.count) flecks.instanceMatrix.needsUpdate = true
  }
  const reduce = matchMedia('(prefers-reduced-motion: reduce)')
  const caster = new T.Raycaster(),
    ground = new T.Plane(new T.Vector3(0, 1, 0), 0)
  const pt = new T.Vector3()
  let t = 0,
    stopUntil = 0,
    flash = -1,
    justHit = false,
    intensity = 0
  let lastScene
  function render(game, dt, aim) {
    lastScene = game
    if (surface !== game.surface || lighting !== game.lighting) {
      quality.reset()
      applyCourt(game)
      if (software) resize()
    }
    // Hold one contact image only. Simulation, input and network clocks keep running.
    if (!justHit && performance.now() < stopUntil && game.phase === 'play') return
    if (justHit && !reduce.matches) stopUntil = performance.now() + [0, 34, 50][intensity]
    t += dt
    if (justHit) flash = t
    justHit = false
    const p = game.players[0],
      b = game.ball
    const behind = Math.max(0, p.z - 12.32)
    const narrow = clamp((1.3 - camera.aspect) / 0.9, 0, 1)
    sway = T.MathUtils.damp(sway, p.x * (0.52 + 0.31 * narrow), 4.8, dt || 0)
    if (software) {
      const { clientWidth: w, clientHeight: h } = canvas
      const x = Math.round(clamp((sway - 0.69) * 0.078, -0.45, 0.45) * h),
        y = Math.round(behind * h * 0.085)
      backdrop.style.transform = 'translate(' + (-Math.round(0.46 * h) - x) + 'px,' + -y + 'px)'
      camera.setViewOffset(w, h, x, y, w, h)
      receivers.forEach((m, i) => {
        m.visible = sun.castShadow
        m.position.set(game.players[i].x + 0.43, 0, game.players[i].z - 0.35)
      })
    } else {
      camera.position.set(sway, height + behind * 0.35, depth + behind * 0.81)
      camera.rotation.order = 'YXZ'
      camera.rotation.set(-pitch, sway / (26 + narrow * 12), 0)
    }
    camera.updateMatrixWorld()
    players.forEach((update) => update(game, t))
    skids(game)
    const age = t - flash,
      duration = [0.14, 0.23, 0.3][intensity]
    burst.visible = age < duration && game.phase === 'play' && !reduce.matches
    if (burst.visible) {
      burst.quaternion.copy(camera.quaternion)
      for (const [i, m] of sparks.entries()) {
        m.visible = i < [7, 15, 20][intensity]
        if (!m.visible) continue
        const size = [0.68, 1.16, 1.45][intensity]
        const r = 0.11 + age * size * (i % 2 ? 1.6 : 2.35)
        m.position.set(Math.cos(m.rotation.z) * r, Math.sin(m.rotation.z) * r, 0)
        m.scale.set((i % 2 ? 0.14 : 0.26) * size * (1 - age / duration), 0.026 * size, 1)
        m.material.opacity = 1 - age / duration
      }
    }
    imprint.visible = !!game.mark
    if (imprint.visible) {
      const { x, z, life, out } = game.mark
      imprint.position.set(x, 0, z)
      for (const m of [markRing, markDot]) {
        m.material.color.setHex(out ? 0xff553d : 0x86ffad)
        m.material.opacity = Math.min(1, life * 3)
      }
      markRing.scale.setScalar(1 + 0.75 * (1 - life / 0.82))
    }
    reticle.visible = !!aim
    if (aim) {
      reticle.position.set(aim.x, 0, aim.z)
      outline.material.color.setHex(aim.fault ? 0xff4b3e : 0x55faff)
    }
    const moving = game.phase === 'play'
    ball.position.set(b.x, b.y, b.z)
    ball.visible = Math.abs(b.z) < 18.5
    ball.scale.setScalar(1 + clamp((10 - b.z) * 0.018, 0, 0.45))
    ball.rotation.z = t * 6
    halo.quaternion.copy(camera.quaternion)
    ballShadow.visible = ball.visible
    ballShadow.position.set(b.x, 0.021, b.z)
    ballShadow.scale.setScalar(0.74 + b.y * 0.25)
    const tail = { ...b }
    const smash = game.shot?.kind === 'smash',
      perfect = game.shot?.grade === 'perfect'
    const boosted = (smash || perfect) && !reduce.matches
    for (let i = 0; i < trail.length; i++) {
      const m = trail[i],
        lag = (i + 1) * 0.008
      m.visible = moving && game.elapsed > lag
      fly(tail, -0.008)
      m.visible = m.visible && tail.y >= R
      m.material.color.setHex(
        boosted
          ? smash
            ? i < 4
              ? 0xffb13e
              : 0xff4226
            : i < 4
              ? 0xfffee2
              : 0xffcc29
          : (colors[game.shot?.kind] ?? colors.flat),
      )
      m.material.opacity = (boosted ? 0.87 : 0.48) * (1 - i / trail.length)
      // oval() uses a unit sphere. Preserve the ball's metric radius and
      // stretch along the flight direction to close gaps on fast drives.
      const width = R * (1 - i / 11) * (boosted ? 1.12 : 0.89)
      trailDir.set(tail.vx, tail.vy, tail.vz)
      m.scale.set(width, width, Math.max(width, trailDir.length() * 0.0055))
      m.quaternion.setFromUnitVectors(trailAxis, trailDir.normalize())
      m.position.set(tail.x, tail.y, tail.z)
    }
    const preview = (game.phase === 'ready' || game.phase === 'toss') && !game.server
    serviceBox.visible =
      game.format !== 'quick' &&
      (game.phase === 'ready' || game.phase === 'toss' || (moving && game.isServe && !game.bounces))
    if (serviceBox.visible) {
      const side = game.server ? 1 : -1
      serviceBox.position.set((side * courtSide(game.score) * HALF) / 2, 0.018, (side * SERVICE) / 2)
    }
    const mark = preview ? game.target : game.landing
    target.visible = (!preview || !aim) && !!mark && !mark.net && (preview || game.hitter === 1)
    if (mark) {
      target.position.set(mark.x, 0, mark.z)
      echo.scale.setScalar(1 + (t % 1) * 0.55)
      echo.material.opacity = 1 - (t % 1)
    }
    marker.position.set(p.x, 0, p.z)
    marker.children[0].material.color.setHex(moving && p.slide > 0 ? 0x74ffff : 0xe3ff44)
    marker.children[0].scale.setScalar(moving && p.slide > 0 ? 1.18 : 1)
    showMeter(aim, p)
    arrow.position.y = 2.43 + Math.sin(t * 4) * 0.039
    arrow.quaternion.copy(camera.quaternion)
    arrow.visible = game.phase === 'ready' && !aim
    marker.visible = game.phase !== 'over'
    renderer.render(scene, camera)
  }
  render.aimAt = (x, y) => {
    caster.setFromCamera(
      { x: (x / canvas.clientWidth) * 2 - 1, y: 1 - (y / canvas.clientHeight) * 2 },
      camera,
    )
    if (!caster.ray.intersectPlane(ground, pt) || pt.z > 0) return null
    return { x: pt.x, z: pt.z }
  }
  render.screenAt = (p) => {
    pt.set(p.x, 2.23, p.z).project(camera)
    return { x: ((pt.x + 1) * canvas.clientWidth) / 2, y: ((1 - pt.y) * canvas.clientHeight) / 2 }
  }
  render.impact = (shot) => {
    burst.position.set(shot.x, shot.y, shot.z)
    intensity = shot.kind === 'smash' ? 2 : shot.grade === 'perfect' ? 1 : 0
    const color = intensity === 2 ? 0xff762d : intensity === 1 ? 0xffcd32 : colors[shot.kind]
    for (const [i, m] of sparks.entries()) m.material.color.setHex(i % 2 ? color : 0xffffff)
    justHit = true
    if (intensity && !reduce.matches) {
      const frames =
        intensity === 2
          ? ['0 0', '3px 4px', '-2px -3px', '1px 2px', '0 0']
          : ['0 0', '0 -2px', '0 1px', '0 0']
      for (const el of [canvas, backdrop]) {
        if (el) el.animate({ translate: frames }, intensity === 2 ? 145 : 92)
      }
    }
  }
  render.observe = (dt) => {
    if (document.hidden) quality.reset()
    else if (quality.observe(dt)) applyQuality()
  }
  render.showQuality = () => {
    quality.reset()
    for (const b of document.querySelectorAll('[data-preset]')) {
      b.setAttribute('aria-pressed', String(quality.mode === b.dataset.preset))
    }
    const rate = quality.fps ? ' · ' + quality.fps + ' FPS' : ''
    document.getElementById('qualityNote').textContent =
      (quality.mode === 'auto' ? '自动 · ' : '') +
      qualityNames[quality.tier] +
      '画质 · ' +
      canvas.width +
      ' × ' +
      canvas.height +
      rate
  }
  for (const b of document.querySelectorAll('[data-preset]'))
    b.onclick = () => {
      quality.select(b.dataset.preset)
      try {
        localStorage.setItem('rally.quality', quality.mode)
      } catch {}
      applyQuality()
      stopUntil = 0
      if (lastScene) render(lastScene, 0)
      render.showQuality()
    }
  return render
}
