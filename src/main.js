import { Policy } from './rl/policy.js'
import { createController } from './rl/controller.js'
import { reasons } from './netstats.js'
import { courtName, courtOptions } from './courts.js'
import { COOLDOWN } from './movement.js'
import { formats, scoreText, situation } from './rules.js'
import { descriptions, modeTitle, savedOptions, setupOptions, serviceHelp } from './settings.js'
import './style.css'
import { Online } from './online.js'
import { Match } from './game.js'
import { chargeControls } from './charge.js'
import { names, colors } from './shots.js'
import { createView } from './scene.js'

const $ = (id) => document.getElementById(id)
const keys = new Set()
const pad = { x: 0, z: 0, hit: false, swipe: 0 }
let charge, render
const grades = { normal: '', perfect: '完美', early: '偏早', late: '偏晚', stretch: '勉强', over: '过载' }
let menu = '',
  ctx,
  muted = false,
  messageTime = 0
function unlock() {
  if (!ctx && window.AudioContext) ctx = new AudioContext()
  if (ctx?.state === 'suspended') ctx.resume()
}
function effect(freq, volume, seconds, type = 'sine', delay = 0) {
  if (muted || !ctx) return
  const start = ctx.currentTime + delay
  const tone = ctx.createOscillator(),
    amp = ctx.createGain()
  tone.type = type
  tone.frequency.setValueAtTime(freq, start)
  tone.frequency.exponentialRampToValueAtTime(freq * 0.48, start + seconds)
  amp.gain.setValueAtTime(volume, start)
  amp.gain.exponentialRampToValueAtTime(0.001, start + seconds)
  tone.connect(amp).connect(ctx.destination)
  tone.start(start)
  tone.stop(start + seconds)
}
// Reuse a short, filtered noise transient for the strings and a descending
// resonant thump for the frame. The sound starts on contact, never on press.
let strings
function racketSound(shot, remote) {
  if (!ctx || muted) return
  const smash = shot?.kind === 'smash',
    perfect = shot?.grade === 'perfect'
  const gain = remote ? 0.58 : 1
  if (!strings) {
    strings = ctx.createBuffer(1, Math.round(ctx.sampleRate * 0.065), ctx.sampleRate)
    const data = strings.getChannelData(0)
    let seed = 11
    for (let i = 0; i < data.length; i++) {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
      data[i] = (seed / 2147483648 - 1) * Math.exp((-6 * i) / data.length)
    }
  }
  const source = ctx.createBufferSource(),
    filter = ctx.createBiquadFilter(),
    volume = ctx.createGain()
  source.buffer = strings
  filter.type = 'bandpass'
  filter.frequency.value = smash ? 2600 : perfect ? 3800 : 1850
  volume.gain.value = (smash ? 0.78 : perfect ? 0.65 : 0.32) * gain
  source.connect(filter).connect(volume).connect(ctx.destination)
  source.start()
  effect(smash ? 212 : remote ? 365 : 440, smash ? 0.17 : 0.094, 0.22 * gain)
  effect(smash ? 94 : 165, smash ? 0.29 : 0.14, (smash ? 0.29 : 0.13) * gain)
  if (perfect) effect(1960, 0.058, 0.075 * gain, 'triangle', 0.008)
}
function notify(text, time) {
  $('toast').innerHTML = text
  $('toast').hidden = false
  messageTime = time
}
function onEvent(type, i) {
  switch (type) {
    case 'ready':
    case 'toss':
      break
    case 'dash':
      effect(1270, i ? 0.035 : 0.075, 0.126, 'sawtooth')
      effect(830, 0.045, 0.09, 'triangle', 0.06)
      break
    case 'retry':
      charge?.cancel()
      effect(275, 0.12, 0.18)
      notify(
        (game.reason === '擦网重发' ? '擦网重发' : '一发' + game.reason) +
          '<small>' +
          (game.attempt === 2 ? '二发' : '一发') +
          '</small>',
        1.04,
      )
      break
    case 'serve':
    case 'hit':
      if (game.shot) render?.impact(game.shot)
      racketSound(game.shot, i)
      break
    case 'bounce':
      effect(235, 0.13, 0.118)
      break
    case 'perfect':
      effect(1030, 0.12, 0.11, 'sine', 0.03)
      break
    case 'cord':
      effect(580, 0.18, 0.14, 'triangle')
      break
    case 'point':
    case 'over':
      effect(i ? 211 : 730, 0.12, 0.32)
      if (!i) effect(1040, 0.13, 0.22, 'sine', 0.09)
      charge?.cancel()
      if (game.ace) effect(1430, 0.11, 0.32, 'sine', 0.15)
      if (type === 'point' && game.gameWon)
        notify(
          '<b>' +
            (i ? opponent() : near()) +
            '拿下本局</b><small>' +
            (game.ace ? 'ACE · ' : game.reason === '双误' ? '双误 · ' : '') +
            game.games.join(' : ') +
            '</small>',
          1.5,
        )
      else if (type === 'point' && game.ace)
        notify('<b class="ace">ACE</b><small>' + (i ? opponent() : near()) + '发球直接得分</small>', 1.48)
      else if (type === 'point')
        notify(
          (i ? opponent() + '得分' : '<b>' + near() + '得分了！</b>') +
            '<small>' +
            (i ? near() : opponent()) +
            game.reason +
            '</small>',
          1.45,
        )
      else openMenu('over')
  }
}
const settings = setupOptions()
let soloOptions = savedOptions()
let solo = new Match(onEvent, Math.random, false, soloOptions)
let policy, controller, watching = false, loadingPolicy = false
let game = solo,
  room = null,
  onlineStarted = false
const spectating = () => watching && !room
const near = () => spectating() ? '近端 V2' : '你'
function opponent() {
  if (room) return '好友'
  return watching ? '远端 V2' : controller ? 'RL 冠军 V2' : '电脑'
}
const caps = ['近端', '远端'].map((label) => {
  const row = document.createElement('div')
  row.textContent = label
  $('liveKeys').prepend(row)
  return ['W', 'A', 'S', 'D', '←', '→', '空格', 'K', 'F', 'J', 'L', 'E'].map((key) => {
    const cap = document.createElement('kbd')
    cap.textContent = key
    row.appendChild(cap)
    return cap
  })
})

function syncSeats() {
  const watch = spectating()
  $('watchBar').hidden = !watch
  document.querySelector('.controls').hidden = watch
  $('court').inert = watch
  $('court').setAttribute('aria-label', watch ? '海滨网球场，V2 对战 V2' : '海滨网球场，玩家在球场近端')
  $('you').querySelector('span').textContent = watch ? near() : '玩家'
  if (!room) $('ai').querySelector('span').textContent = opponent()
}

async function launch(options, watch = false) {
  const v2 = options.level === 'v2'
  if (v2 && !policy) {
    loadingPolicy = true
    $('modal').inert = true
    $('levelNote').textContent = '正在加载冠军模型…'
    try {
      const weights = await import('./rl/best.json')
      policy = new Policy(weights.default)
    } catch {
      $('levelNote').textContent = '模型加载失败，请刷新重试或选择内置电脑。'
      return false
    } finally {
      loadingPolicy = false
      $('modal').inert = false
    }
  }
  soloOptions = options
  watching = watch
  controller = v2 ? createController(policy, watch) : null
  solo = new Match(onEvent, Math.random, v2, options)
  game = solo
  syncSeats()
  lastView = ''
  messageTime = 0
  openMenu('')
  return true
}

function lobby(mode, title, notice, action) {
  openMenu(mode)
  $('title').textContent = title
  $('lobby').hidden = false
  $('notice').classList.toggle('connecting', mode === 'connect')
  $('notice').textContent = notice
  $('continue').hidden = !action
  $('continue').textContent = action || ''
  $('leave').hidden = false
  $('leave').textContent = mode === 'closed' ? '返回单机' : mode === 'connect' ? '取消连接' : '退出房间'
  $('restart').hidden = true
}
let retryRoom
function linkPanel(open) {
  $('linkStats').hidden = !open
  $('network').setAttribute('aria-expanded', String(open))
}
$('network').onclick = () => linkPanel($('linkStats').hidden)
window.addEventListener('pointerdown', (e) => {
  if (!$('linkStats').hidden && !e.target.closest('#network,#linkStats')) linkPanel(false)
})
function showNetwork(msg) {
  const badge = $('network')
  const name =
    msg.mode === 'direct' ? '直连' : msg.mode === 'relay' ? '转发' : msg.failed ? '服务器' : '连接中'
  const ms = (value) => (value == null ? '—' : value + ' ms')
  badge.hidden = !onlineStarted
  badge.dataset.mode = msg.mode
  badge.dataset.failed = String(!!msg.failed)
  const poor = msg.ping > 170 || msg.jitter > 55
  badge.dataset.quality = poor ? 'poor' : msg.ping > 85 || msg.jitter > 22 ? 'fair' : 'good'
  badge.textContent = name + (msg.count ? ' · ' + ms(msg.ping) : '')
  $('linkPath').textContent =
    msg.mode === 'server' ? '本机 ↔ 服务器' : msg.mode === 'direct' ? '本机 ↔ 好友' : '本机 ↔ 好友（转发）'
  $('linkPing').textContent = ms(msg.count ? msg.ping : null)
  $('linkJitter').textContent = ms(msg.jitter)
  $('linkP95').textContent = ms(msg.p95)
  const hint = msg.code
    ? reasons[msg.code] + '，已使用' + name + '。'
    : name === '连接中'
      ? '正在尝试直连，可先开赛。'
      : ''
  $('linkDetail').textContent = hint + (msg.count ? '最近 ' + msg.count + ' 次测量' : '正在测量…')
}
function leaveRoom(reason, retry) {
  const started = onlineStarted
  retryRoom = retry
  linkPanel(false)
  room?.close()
  room = null
  onlineStarted = false
  game = solo
  lastView = ''
  messageTime = 0
  $('network').hidden = true
  $('online').hidden = false
  syncSeats()
  if (!retry && location.hash.startsWith('#room=')) {
    const url = new URL(location.href)
    url.searchParams.delete('court')
    url.hash = ''
    history.replaceState(null, '', url)
  }
  if (reason) {
    const guidance =
      reason === '房间已失效' ? '，请让房主重新发起邀请。' : reason === '房间已满' ? '，每间球场限两人。' : ''
    lobby(
      'closed',
      started ? '联机已结束' : '未能进入房间',
      reason + guidance,
      retry ? '重新连接' : undefined,
    )
  } else openMenu(game.phase === 'over' ? 'over' : '')
}
function startRoom(id, format = solo.format, court = solo) {
  if (room) return
  const retry = () => startRoom(id, format, court)
  messageTime = 0
  retryRoom = null
  lobby('connect', '好友对战', id ? '正在加入好友房间…' : '正在创建房间…')
  $('online').hidden = true
  // Warm the static arena before opening a socket so software WebGL doesn't
  // spend the ICE negotiation window baking two courts at the same time.
  if (!id && (court.surface !== solo.surface || court.lighting !== solo.lighting)) {
    render({ ...solo, ...courtOptions(court), target: solo.target }, 0)
  }
  room = new Online(
    id,
    (msg) => {
      switch (msg.type) {
        case 'slow':
          $('notice').textContent = msg.retry ? '仍在连接，可以继续等待或重新连接。' : '连接时间稍长，请稍候…'
          if (msg.retry) {
            retryRoom = retry
            $('continue').textContent = '重新连接'
            $('continue').hidden = false
          }
          break
        case 'network':
          showNetwork(msg)
          break
        case 'paired':
          lobby('connect', '已配对', '正在同步比赛…')
          break
        case 'seat':
          retryRoom = null
          if (!msg.seat) {
            lobby(
              'waiting',
              '等待好友加入 · ' + formats[msg.format],
              courtName(msg) +
                '。把链接发给一位好友。对方打开后即可开赛，你将率先发球。直连可能向好友透露你的公网 IP。',
              '复制邀请链接',
            )
            const url = new URL(location.pathname, location.origin)
            url.searchParams.set('court', msg.surface + '-' + msg.lighting)
            url.hash = 'room=' + msg.id
            $('invite').value = url.href
            $('invite').hidden = false
          }
          break
        case 'frame':
          game = msg.game
          if (!onlineStarted) {
            onlineStarted = true
            room.status()
            $('ai').querySelector('span').textContent = '好友'
            openMenu('')
            lastView = ''
            notify(formats[game.format] + (game.server ? ' · 好友发球' : ' · 你先发球'), 1.6)
          }
          for (const [event, i] of msg.events) onEvent(event, i)
          break
        case 'pause':
          if (msg.seat !== room.seat) lobby('remote', '好友暂停了比赛', '等待好友继续…')
          else if (menu !== 'help') openMenu('pause')
          break
        case 'resume':
          openMenu('')
          break
        case 'again':
          if (msg.seat === room.seat) {
            $('continue').disabled = true
            $('continue').textContent = '等待好友同意…'
          } else $('continue').textContent = '接受再战邀请'
          break
        case 'restart':
          openMenu('')
          break
        case 'closed':
          leaveRoom(msg.reason, msg.retry ? retry : undefined)
          break
      }
    },
    format,
    court,
  )
  syncSeats()
}
function pressHit(shot) {
  if (spectating() || charge?.active || menu) return
  if (room) room.input({ ...inputs(), shot }, true)
  else game.press(0, shot)
}
function dash() {
  if (spectating() || menu || game.phase !== 'play' || game.players[0].cooldown > 0) return
  if (room) room.input({ ...inputs(), dash: true })
  else game.dash(0, inputs())
}
let returnMenu = ''
function configure() {
  if (room) return
  returnMenu = menu
  settings.show(soloOptions)
  openMenu('settings')
}
function help() {
  if (menu) {
    if (menu === 'help') pause()
    return
  }
  if (room) room.send('pause')
  openMenu('help')
}
async function primary() {
  if (menu === 'connect' && retryRoom && room && room.seat == null) {
    room.close()
    room = null
    return retryRoom()
  }
  if (menu === 'settings') {
    return launch(settings.apply())
  }
  if (menu === 'waiting') {
    try {
      await navigator.clipboard.writeText($('invite').value)
      if (menu === 'waiting') $('continue').textContent = '链接已复制'
    } catch {
      $('invite').select()
      $('notice').textContent = '请手动复制下方链接，发给好友即可开赛。'
    }
  } else if (menu === 'closed') {
    if (retryRoom) retryRoom()
    else leaveRoom()
  } else if (menu === 'over') {
    if (room) room.send('again')
    else restart()
  } else if (menu === 'pause' || menu === 'help') pause()
}

function clearControls() {
  charge?.cancel()
  keys.clear()
  Object.assign(pad, { x: 0, z: 0, hit: false, swipe: 0 })
  $('pad').firstElementChild.style.transform = ''
}
function openMenu(mode) {
  clearControls()
  menu = mode
  $('modal').hidden = !mode
  document.querySelector('main').inert = !!mode
  if (!mode) return
  linkPanel(false)
  $('continue').hidden = false
  $('continue').disabled = false
  $('lobby').hidden = true
  $('invite').hidden = true
  $('leave').hidden = !room
  $('leave').textContent = '退出房间'
  const over = mode === 'over'
  const config = mode === 'settings'
  $('modeHelp').textContent = descriptions[game.format]
  $('serveHelp').textContent = serviceHelp(game.format)
  $('options').hidden = !config
  $('quality').hidden = !config && mode !== 'pause'
  if (!$('quality').hidden) render?.showQuality()
  $('watch').hidden = $('hostFormat').hidden = $('cancel').hidden = !config
  $('change').hidden = !!room || !['over', 'pause'].includes(mode)
  $('title').textContent = over
    ? game.winner
      ? opponent() + '获胜'
      : spectating()
        ? near() + '获胜'
        : '你赢了！'
    : mode === 'help'
      ? '玩法说明'
      : '比赛暂停'
  $('rules').hidden = mode !== 'help'
  $('scheme').hidden = mode !== 'help' && !config
  $('stats').hidden = !over
  $('stats').innerHTML =
    '<strong>' +
    (game.format === 'classic' ? game.games : game.score).join(' : ') +
    '</strong>' +
    (game.ace ? '<b class="ace">ACE</b>　' : game.reason === '双误' ? '双误　' : '') +
    '最长回合　' +
    game.longest +
    ' 拍'
  $('restart').hidden = !!room || over || mode === 'help'
  $('continue').textContent = over ? '再来一局' : mode === 'help' ? '回到球场' : '继续比赛'
  if (config) {
    $('title').textContent = '比赛设置'
    $('restart').hidden = true
    $('continue').textContent =
      game.phase === 'ready' && !game.score.some(Boolean) && !game.games.some(Boolean) && game.attempt === 1
        ? '开始单机比赛'
        : '重新开始单机比赛'
  }
  $('continue').focus({ preventScroll: true })
}
function restart() {
  launch(soloOptions, watching)
}
function pause() {
  if (menu === 'settings') return openMenu(returnMenu)
  if (menu === 'closed') return leaveRoom()
  if (room) {
    if (menu === 'waiting' || menu === 'connect') return leaveRoom()
    if (menu === 'pause' || menu === 'help') room.send('resume')
    else if (!menu) room.send('pause')
    return
  }
  if (menu !== 'over') openMenu(menu ? '' : 'pause')
}
function toggleSound() {
  muted = !muted
  $('sound').classList.toggle('muted', muted)
  $('sound').setAttribute('aria-label', muted ? '开启音效' : '关闭音效')
  effect(640, 0.09, 0.1)
}
$('setup').onclick = $('change').onclick = configure
$('cancel').onclick = () => openMenu(returnMenu)
$('watch').onclick = () => launch(settings.apply(true), true)
$('challenge').onclick = () => launch(soloOptions)
$('back').onclick = configure
$('hostFormat').onclick = () => startRoom(undefined, settings.format, settings.court)
$('dash').onpointerdown = dash
$('dash').onclick = (e) => {
  if (!e.detail) dash()
}
$('continue').onclick = primary
$('online').onclick = () => startRoom()
$('invite').onclick = () => $('invite').select()
$('leave').onclick = () => leaveRoom()
$('restart').onclick = restart
$('pause').onclick = pause
$('sound').onclick = toggleSound
$('help').onclick = help
window.addEventListener('blur', () => {
  clearControls()
  if (room) {
    if (!menu) room.input(inputs())
    return
  }
  if (!menu && (spectating() || game.phase !== 'ready' || game.server)) openMenu('pause')
})
window.addEventListener('keydown', (e) => {
  if (loadingPolicy || e.ctrlKey || e.altKey || e.metaKey) return
  const code = e.code
  if (code === 'Space' || code.startsWith('Arrow')) e.preventDefault()
  if (e.repeat) return
  unlock()
  if (code === 'Escape' || code === 'KeyP') return pause()
  if (code === 'KeyM') return toggleSound()
  if (code === 'KeyH') return help()
  if (menu) {
    if (menu === 'settings') return
    if (code === 'Space' || code === 'Enter') {
      e.preventDefault()
      $('continue').click()
    }
    return
  }
  if (spectating()) return
  keys.add(code)
  charge?.down(code)
  if (code === 'Space') pressHit()
  if (code === 'KeyE') dash()
})
window.addEventListener('keyup', (e) => {
  keys.delete(e.code)
  charge?.up(e.code)
})
window.addEventListener('pointerdown', unlock)
function holdButton(button, on, off) {
  button.addEventListener('pointerdown', (e) => {
    button.setPointerCapture(e.pointerId)
    on(e)
  })
  button.addEventListener('lostpointercapture', off)
}
let startX
holdButton(
  $('hit'),
  (e) => {
    pad.hit = true
    startX = e.clientX
    pressHit()
  },
  () => {
    pad.hit = false
    pad.swipe = 0
  },
)
$('hit').addEventListener('pointermove', (e) => {
  if (!pad.hit || e.pointerType !== 'touch') return
  const delta = e.clientX - startX
  pad.swipe = Math.abs(delta) > 16 ? Math.sign(delta) : 0
})
$('hit').onclick = (e) => {
  if (!e.detail) pressHit()
}
function drag(e) {
  const padEl = $('pad')
  if (!padEl.hasPointerCapture(e.pointerId)) return
  const r = padEl.getBoundingClientRect()
  const dx = e.clientX - r.x - r.width / 2,
    dz = e.clientY - r.y - r.height / 2
  const max = Math.max(34, Math.hypot(dx, dz))
  pad.x = dx / max
  pad.z = dz / max
  padEl.firstElementChild.style.transform = 'translate(' + pad.x * 34 + 'px,' + pad.z * 34 + 'px)'
}
holdButton($('pad'), drag, () => {
  pad.x = pad.z = 0
  $('pad').firstElementChild.style.transform = ''
})
$('pad').addEventListener('pointermove', drag)
function inputs() {
  return {
    x: pad.x || keys.has('KeyD') - keys.has('KeyA'),
    z: pad.z || keys.has('KeyS') - keys.has('KeyW'),
    aim: pad.swipe || keys.has('ArrowRight') - keys.has('ArrowLeft'),
    hit: !charge?.active && (pad.hit || keys.has('Space')),
  }
}
let lastView = ''
function hud(dt) {
  if (spectating() && !menu) {
    caps.forEach((row, i) => {
      const held = controller.keys(i)
      row.forEach((cap, j) => cap.classList.toggle('on', !!held[j]))
    })
  }
  messageTime -= dt
  if (messageTime <= 0) $('toast').hidden = true
  const incoming = game.phase === 'play' && game.hitter === 1
  const gap = game.players[0].z - game.ball.z
  $('hit').classList.toggle(
    'timing',
    incoming && gap < 5 && gap > -0.4 && Math.abs(game.players[0].x - game.ball.x) < 2.2,
  )
  const player = game.players[0]
  const active = game.phase === 'play'
  const cooling = active && player.cooldown > 0
  const button = $('dash')
  button.disabled = !active || cooling
  button.style.setProperty('--progress', cooling ? 1 - player.cooldown / COOLDOWN : 0)
  button.classList.toggle('sliding', active && player.slide > 0)
  const dashText = cooling ? (player.slide > 0 ? '救球' : player.cooldown.toFixed(1) + 's') : '冲刺'
  if (button.lastElementChild.textContent !== dashText) button.lastElementChild.textContent = dashText
  const state = [
    game.format,
    game.level,
    game.surface,
    game.lighting,
    game.phase,
    ...game.games,
    ...game.score,
    game.attempt,
    game.rally,
    onlineStarted,
  ].join()
  if (state === lastView) return
  lastView = state
  $('mode').textContent = spectating()
    ? 'AI 观战'
    : controller && !room
      ? '快赛 · V2'
      : modeTitle(game, onlineStarted)
  $('courtLabel').hidden = game.phase !== 'ready'
  $('courtLabel').textContent = courtName(game)
  $('courtLabel').dataset.ground = game.surface
  $('setup').disabled = !!room
  ;['you', 'ai'].forEach((id, i) => {
    $(id).querySelector('strong').textContent = scoreText(game, i)
    const games = $(id).querySelector('.games')
    games.hidden = game.format !== 'classic'
    games.textContent = game.games[i] + ' 局'
    $(id).classList.toggle('serving', game.server === i)
  })
  const shot = game.shot
  $('readout').hidden = !shot
  if (shot) {
    $('pace').textContent = shot.speed
    $('kind').textContent = names[shot.kind]
    $('readout').style.setProperty('--shot', '#' + colors[shot.kind].toString(16).padStart(6, '0'))
    $('grade').textContent = game.hitter ? opponent() : grades[shot.grade] || near()
    $('grade').dataset.grade = game.hitter ? '' : shot.grade
  }
  const ready = game.phase === 'ready'
  $('hit').querySelector('span').textContent =
    ready && !game.server
      ? game.attempt === 2
        ? '二发'
        : '发球'
      : game.phase === 'play' && game.rally < 3
        ? '按住挥拍'
        : '挥拍'
  const formal = game.format !== 'quick'
  const status = situation(game)
  $('rally').hidden = !active && !(ready && (game.server || formal))
  if (ready) {
    const service = formal ? (game.attempt === 2 ? '二发' : '一发') : '发球'
    $('rally').textContent = (status ? status + ' · ' : '') + (game.server ? opponent() : near()) + service
  } else $('rally').innerHTML = '回合　<b>' + game.rally + '</b> 拍'
}
async function start() {
  if (soloOptions.level === 'v2' && !(await launch(soloOptions))) {
    soloOptions = { ...soloOptions, level: solo.level }
    notify('模型加载失败，已切回普通电脑', 3)
  }
  const invited = location.hash.startsWith('#room=')
  if (invited) $('loading').querySelector('small').textContent = '正在准备好友球场…'
  const invite = location.hash.match(/^#room=([0-9a-f]{24})$/)
  // The URL only hints which materials to preload. The room controls play.
  const [surface, lighting] = (new URLSearchParams(location.search).get('court') || '').split('-')
  const preview = invite ? { ...solo, ...courtOptions({ surface, lighting }), target: solo.target } : null
  try {
    render = createView($('court'), preview || game)
    charge = chargeControls(render, () => game, inputs, pressHit)
  } catch (error) {
    $('loading').querySelector('small').textContent =
      '无法加载球场，请使用支持 WebGL 2 的浏览器并开启硬件加速。'
    throw error
  }
  let prev = performance.now(),
    acc = 0
  function frame(now) {
    const elapsed = (now - prev) / 1000
    const dt = Math.max(0, Math.min(0.125, elapsed))
    prev = now
    if (!menu) {
      if (room) room.input(inputs())
      else {
        acc += dt
        const input = inputs()
        while (acc >= 1 / 120 && !menu) {
          if (controller) controller.tick(game, input)
          else game.tick(1 / 120, input)
          acc -= 1 / 120
        }
      }
      const seen = !$('loading').hidden && preview ? preview : room?.sample() || game
      render.observe(elapsed)
      render(seen, dt, spectating() ? undefined : charge.update(seen))
      if (!$('loading').hidden) {
        $('loading').hidden = true
        if (invite) startRoom(invite[1])
        else if (invited) leaveRoom('邀请链接不完整，请重新复制完整链接。')
      }
    }
    hud(menu ? 0 : dt)
    requestAnimationFrame(frame)
  }
  requestAnimationFrame(frame)
}
requestAnimationFrame(start)
