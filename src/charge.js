import { courtSide, serviceFault } from './rules.js'
import { clamp, outside } from './physics.js'
import { LIMIT, intent, names, planned, shotKind } from './shots.js'
import { releaseCue } from './timing.js'

const bindings = { KeyF: 'flat', KeyJ: 'top', KeyK: 'slice', KeyL: 'lob' }
export function chargeControls(view, getGame, inputs, fire) {
  const court = document.getElementById('court')
  const spin = document.getElementById('spin')
  const gauge = document.getElementById('charge')
  const toggle = document.getElementById('scheme')
  let active, hover, shown
  function scheme(keyboard) {
    document.body.classList.toggle('keyboard', keyboard)
    toggle.setAttribute('aria-pressed', String(keyboard))
    toggle.textContent = keyboard ? '操作方式 · 纯键盘　切换为键鼠' : '操作方式 · 键鼠　切换为纯键盘'
    hover = null
  }
  let saved
  try {
    saved = localStorage.getItem('rally.controls')
  } catch {}
  scheme(saved === 'keyboard')
  toggle.onclick = () => {
    const keyboard = !document.body.classList.contains('keyboard')
    scheme(keyboard)
    try {
      localStorage.setItem('rally.controls', keyboard ? 'keyboard' : 'mouse')
    } catch {}
  }
  const serving = (g) => g.phase === 'ready' && !g.server
  const incoming = (g) => g.phase === 'play' && g.hitter === 1
  function begin(id, kind, e) {
    const g = getGame()
    if (active || document.querySelector('main').inert || !(serving(g) || incoming(g))) return
    active = { id, kind, start: performance.now(), serve: serving(g), rally: g.rally }
    if (e) {
      e.currentTarget.setPointerCapture(id)
      active.origin = { x: e.clientX, y: e.clientY }
      move(e)
    }
    gauge.hidden = false
    update(g)
  }
  function move(e) {
    const cursor = { x: e.clientX, y: e.clientY }
    if (
      e.currentTarget === court &&
      e.pointerType === 'mouse' &&
      !document.body.classList.contains('keyboard')
    )
      hover = cursor
    if (e.pointerId !== active?.id) return
    if (e.currentTarget === court) active.cursor = cursor
    else {
      const dy = e.clientY - active.origin.y,
        dx = e.clientX - active.origin.x
      active.kind = dy < -24 ? 'lob' : dy > 24 ? 'slice' : 'top'
      active.aim = clamp(dx / 53, -1, 1)
    }
  }
  function valid() {
    const g = getGame()
    return active && active.rally === g.rally && (active.serve ? serving(g) : incoming(g))
  }
  function read(g) {
    const { cursor, kind, start, aim } = active
    const pos = cursor && view.aimAt(cursor.x, cursor.y)
    const controls = inputs()
    const cue = releaseCue(g, controls, performance.now() - start)
    const shot = intent({ kind, power: cue.power, aim: aim ?? controls.aim, ...pos })
    return { shot, cue }
  }
  function cancel() {
    active = hover = null
    gauge.hidden = true
    court.style.cursor = ''
    delete court.dataset.aim
  }
  function release(id) {
    if (id !== active?.id) return
    const shot = valid() && read(shown).shot
    const cursor = active.cursor
    cancel()
    if (cursor) hover = cursor
    if (shot) fire(shot)
  }
  function update(g) {
    shown = g
    if (active && !valid()) return cancel()
    let aim, cue, shot
    if (!active) {
      const cursor = hover && (serving(g) || incoming(g)) && view.aimAt(hover.x, hover.y)
      if (!cursor || Math.abs(cursor.x) > 6 || cursor.z < -14) {
        delete court.dataset.aim
        return
      }
      aim = { x: cursor.x, z: Math.min(cursor.z, -1) }
    } else {
      ;({ cue, shot } = read(g))
      aim = planned(
        shot,
        active.serve,
        0,
        active.serve ? clamp(-g.players[0].x * 1.25, -2, 2) : 0,
        g.format !== 'quick' ? courtSide(g.score) : 0,
      )
    }
    const fault = serving(g) ? serviceFault(g, aim.x, aim.z) : outside(aim.x, aim.z, false)
    court.dataset.aim = fault ? 'out' : 'in'
    if (!active) return { ...aim, fault }
    const danger = shot.power > LIMIT || fault
    const kind = shotKind(shot, active.serve, cue.height)
    const state = danger ? 'risk' : cue.ready ? 'sweet' : cue.wait ? 'wait' : ''
    gauge.dataset.state = state
    gauge.textContent =
      names[kind] +
      ' · ' +
      (fault
        ? '界外'
        : danger
          ? '过载'
          : cue.ready
            ? '松开！'
            : cue.stretched
              ? '勉强'
              : cue.wait
                ? '等球'
                : '蓄力')
    const { x, y } = view.screenAt(g.players[0])
    gauge.style.left = clamp(x, 65, innerWidth - 65) + 'px'
    gauge.style.top = clamp(y, 25, innerHeight - 100) + 'px'
    return { ...aim, fault, state, power: shot.power }
  }
  court.oncontextmenu = (e) => e.preventDefault()
  court.onpointerleave = () => {
    hover = null
  }
  court.onpointerdown = (e) => {
    if (
      document.body.classList.contains('keyboard') ||
      e.pointerType === 'touch' ||
      ![0, 2].includes(e.button)
    )
      return
    begin(e.pointerId, e.button === 2 ? 'slice' : e.shiftKey ? 'lob' : 'top', e)
    if (active?.id === e.pointerId) court.style.cursor = 'crosshair'
  }
  spin.onpointerdown = (e) => begin(e.pointerId, 'top', e)
  for (const el of [court, spin]) {
    el.onpointermove = move
    el.onpointerup = (e) => {
      move(e)
      release(e.pointerId)
    }
    el.onlostpointercapture = (e) => {
      if (e.pointerId === active?.id) cancel()
    }
  }
  return {
    cancel,
    update,
    get active() {
      return !!active
    },
    down(code) {
      if (bindings[code] || code === 'Space' || code.startsWith('Arrow')) hover = null
      if (bindings[code]) begin(code, bindings[code])
    },
    up(code) {
      release(code)
    },
  }
}
