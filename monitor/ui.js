const $ = (id) => document.getElementById(id)
const show = (id, value) => ($(id).textContent = value)
const modes = {
  waiting: '等待加入',
  connecting: '协商中',
  direct: 'WebRTC 直连',
  server: '服务器',
  relay: '转发',
}
const states = { waiting: '等待好友', paired: '已配对', paused: '已暂停', over: '比赛结束' }
const labels = {
  create: '创建房间',
  join: '好友加入',
  direct: '直连成功',
  server: '使用服务器',
  relay: '直连断开，转为转发',
  close: '房间关闭',
}
const clock = (ms) => new Date(ms).toTimeString().slice(0, 8)
const id = (n) => '#' + String(n).padStart(3, '0')
const duration = (ms) => {
  const seconds = Math.max(0, Math.floor(ms / 1000))
  return Math.floor(seconds / 60) + ' 分 ' + (seconds % 60) + ' 秒'
}
function el(tag, value, style) {
  const node = document.createElement(tag)
  node.textContent = value
  if (style) node.className = style
  return node
}
let current,
  paused = false,
  timer,
  pending
let key = location.hash.slice(1) || sessionStorage.getItem('monitorKey')
if (location.hash) history.replaceState(null, '', location.pathname)
function health(text, live = false) {
  show('health', text)
  $('health').classList.toggle('live', live)
}
function gate(reason) {
  clearTimeout(timer)
  pending?.abort()
  key = null
  sessionStorage.removeItem('monitorKey')
  current = null
  $('dashboard').hidden = true
  $('gate').hidden = false
  $('key').value = ''
  show('hint', reason)
  health('只读访问')
}
function warning(message) {
  $('warning').hidden = !message
  show('warning', message)
}
const ms = (value) => (value == null ? '—' : value + ' ms')
function paintQuality(s) {
  $('entries').replaceChildren(
    ...['create', 'join'].map((action) => {
      const q = s.entries?.[action]
      const row = document.createElement('tr')
      row.append(
        el('td', action === 'create' ? '建房' : '入房'),
        el('td', q?.samples ?? 0),
        el('td', ms(q?.median)),
        el('td', ms(q?.p95)),
      )
      return row
    }),
  )
  $('paths').replaceChildren(
    ...['direct', 'server', 'relay'].map((mode) => {
      const row = document.createElement('tr')
      const q = s.quality?.[mode]
      const label = el('td', '')
      label.append(el('span', modes[mode], 'badge ' + mode))
      row.append(
        label,
        el('td', q?.samples ?? 0),
        el('td', ms(q?.median)),
        el('td', ms(q?.p95)),
        el('td', ms(q?.jitter)),
        el('td', q?.samples ? ((100 * q.high) / q.samples).toFixed(1) + '%' : '—'),
      )
      return row
    }),
  )
  show(
    'causes',
    Object.entries(s.causes || {})
      .map(([cause, n]) => cause + ' ' + n)
      .join(' · ') || '暂无回退',
  )
  const d = s.denied
  show('denied', d ? '邀请失效 ' + d.expired + ' · 房间已满 ' + d.full + ' · 服务繁忙 ' + d.busy : '—')
}
function paintRooms() {
  if (!current) return
  const filter = $('filter').value
  const rows = current.rooms.filter((r) => filter === 'all' || r.mode === filter)
  $('rows').replaceChildren(
    ...rows.map((r) => {
      const tr = document.createElement('tr')
      const mode = el('td', '')
      mode.append(el('span', modes[r.mode], 'badge ' + r.mode))
      if (r.reason) mode.append(el('small', r.reason, 'cause'))
      tr.append(el('td', id(r.number)), el('td', states[r.state]), mode)
      for (const [i, ping] of r.ping.entries()) {
        tr.append(
          ping == null
            ? el('td', '—')
            : el(
                'td',
                ms(ping) + ' / ' + ms(r.jitter?.[i]),
                ping > 170 ? 'poor' : ping > 85 ? 'fair' : 'good',
              ),
        )
      }
      tr.append(el('td', duration(current.at - r.created)))
      return tr
    }),
  )
  $('empty').hidden = !!rows.length
  show('empty', current.rooms.length ? '没有符合筛选条件的房间' : '暂无在线房间')
}
function draw(history, snapshot) {
  const svg = $('chart')
  svg.replaceChildren()
  function add(name, attrs, label) {
    const n = document.createElementNS(svg.namespaceURI, name)
    for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v)
    if (label != null) n.textContent = label
    svg.append(n)
  }
  const peak = Math.ceil(Math.max(3, ...history.map((p) => p.rooms), snapshot.rooms.length) / 3) * 3
  const y = (value) => 142 - (value / peak) * 128
  const x = (at) => 36 + 530 * (1 - (snapshot.at - at) / 900000)
  for (let i = 0; i <= 3; i++) {
    const v = (peak * i) / 3
    add('line', { x1: 36, y1: y(v), x2: 566, y2: y(v), stroke: '#e1e9f0' })
    add('text', { x: 24, y: y(v) + 4, 'text-anchor': 'end' }, v)
    const at = snapshot.at - (3 - i) * 300000
    add('text', { x: x(at), y: 169, 'text-anchor': 'middle' }, clock(at).slice(0, 5))
  }
  for (const [field, stroke] of [
    ['rooms', '#3472ea'],
    ['direct', '#09a578'],
  ]) {
    const data = history.filter((p) => snapshot.at - p.at < 900000)
    data.push({
      at: snapshot.at,
      [field]:
        field === 'rooms' ? snapshot.rooms.length : snapshot.rooms.filter((r) => r.mode === 'direct').length,
    })
    let d = '',
      prev
    for (const p of data) {
      if (!prev || p.at - prev.at > 16000) d += 'M' + x(p.at) + ' ' + y(p[field])
      else d += 'H' + x(p.at) + 'V' + y(p[field])
      prev = p
    }
    add('path', {
      d,
      fill: 'none',
      stroke,
      'stroke-width': field === 'rooms' ? 4 : 2.5,
      'stroke-linejoin': 'round',
    })
    add('circle', { cx: x(prev.at), cy: y(prev[field]), r: field === 'rooms' ? 5 : 3, fill: stroke })
  }
}
function render({ snapshot: s, now, history }) {
  $('gate').hidden = true
  $('dashboard').hidden = false
  if (!s) {
    health('等待数据')
    warning('尚未收到游戏服务的数据，等待采集。')
    return
  }
  current = s
  const stale = now - s.at > 7000
  health(stale ? '数据中断' : '实时更新', !stale)
  warning(stale ? '采集已中断，以下为最后一次快照。' : '')
  show('stamp', '采样 ' + clock(s.at) + ' · 每 3 秒刷新')
  const count = (mode) => s.rooms.filter((r) => r.mode === mode).length
  show('rooms', s.rooms.length)
  show('paired', '已配对 ' + (s.rooms.length - count('waiting')) + ' 间')
  show(
    'players',
    s.rooms.reduce((sum, r) => sum + r.players, 0),
  )
  show('waiting', '等待好友 ' + count('waiting') + ' 人')
  show('direct', count('direct'))
  show('others', '服务器 ' + count('server') + ' · 转发 ' + count('relay') + ' · 协商 ' + count('connecting'))
  const resolved = s.success + s.failure
  show('rate', resolved ? Number(((100 * s.success) / resolved).toFixed(1)) + '%' : '—')
  show('attempts', resolved ? '成功 ' + s.success + ' / 已判定 ' + resolved : '暂无协商结果')
  show('drops', '转发回退 ' + s.drops + ' 次')
  show('since', '统计起点 ' + new Date(s.started).toLocaleString('zh-CN', { hour12: false }))
  paintRooms()
  paintQuality(s)
  draw(history, s)
  $('events').replaceChildren(
    ...s.events.map((e) => {
      const li = el('li', '')
      li.dataset.type = e.type
      li.append(
        el('b', id(e.room)),
        el('span', labels[e.type] + (e.reason ? ' · ' + e.reason : '')),
        el('time', clock(e.at)),
      )
      return li
    }),
  )
  if (!s.events.length) $('events').append(el('div', '等待首次连接', 'empty'))
}
async function update() {
  clearTimeout(timer)
  if (!key) return gate('输入只读访问密钥，或使用专属链接打开。')
  if (paused || document.hidden) return
  pending?.abort()
  const req = (pending = new AbortController())
  const timeout = setTimeout(() => req.abort(), 5000)
  try {
    const res = await fetch('./data', {
      headers: { Authorization: 'Bearer ' + key },
      cache: 'no-store',
      signal: req.signal,
    })
    if (res.status === 401) return gate('密钥无效或已过期，请使用最新链接。')
    if (!res.ok) throw Error()
    const payload = await res.json()
    if (req !== pending || !key || paused) return
    sessionStorage.setItem('monitorKey', key)
    $('key').value = ''
    render(payload)
  } catch {
    if (key && req === pending && !paused) {
      health('连接中断')
      if (!current) gate('暂时无法连接监控服务，请稍后重试。')
      else warning('无法更新数据，保留最后一次快照，正在重试。')
    }
  } finally {
    clearTimeout(timeout)
    if (key && req === pending && !paused) timer = setTimeout(update, 3000)
  }
}
$('login').onsubmit = (e) => {
  e.preventDefault()
  key = $('key').value.trim()
  update()
}
$('filter').onchange = paintRooms
$('logout').onclick = () => {
  gate('已退出，输入密钥可重新访问。')
  location.reload()
}
$('freeze').onclick = () => {
  paused = !paused
  show('freeze', paused ? '继续刷新' : '暂停刷新')
  if (paused) {
    clearTimeout(timer)
    pending?.abort()
    health('已暂停刷新')
  } else update()
}
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) update()
})
update()
