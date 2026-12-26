import { courtOptions, surfaces } from './courts.js'
import { formats, levels, formatOf, levelOf } from './rules.js'

const $ = (id) => document.getElementById(id)
export const descriptions = {
  quick: '快赛先得 7 分获胜，每两分换发。',
  tiebreak: '抢七至少得 7 分且净胜 2 分，首分后每两分换发。',
  classic: '先赢 3 局获胜。每局按 15、30、40 计分，平分后需连赢两分，每局换发。',
}
export const serviceHelp = (format) =>
  format === 'quick'
    ? '每分一次发球，落在对面任一发球区即可。'
    : '对角发入高亮区。失误可二发，双误丢分，擦网落在有效区重发。接发须等落地。'
const tips = {
  v2: '自我对弈训练的冠军，专精 7 分快赛。',
  easy: '移动较慢，回球偏中路，适合练习球种。',
  normal: '寻找空当，交替使用上旋、切削和挑高。',
  hard: '反应更快，追击空当，用短球和挑高调动你。',
}
export function normalize(value) {
  const level = value?.level === 'v2' ? 'v2' : levelOf(value?.level)
  const format = level === 'v2' ? 'quick' : formatOf(value?.format)
  return { format, level, ...courtOptions(value) }
}
export function savedOptions() {
  try {
    return normalize(JSON.parse(localStorage.getItem('rally.settings')))
  } catch {
    return normalize()
  }
}

export function setupOptions() {
  const draft = {}
  const select = (name, value) => {
    if (name === 'format' && draft.level === 'v2' && value !== 'quick') {
      $('levelNote').textContent = 'V2 专精 7 分快赛，正式赛制请先选内置电脑。'
      return
    }
    if (name === 'level' && value === 'v2') select('format', 'quick')
    draft[name] = value
    for (const b of $('options').querySelectorAll('[data-' + name + ']')) {
      b.setAttribute('aria-pressed', String(b.dataset[name] === value))
    }
    $('formatNote').textContent =
      descriptions[draft.format] + (draft.format === 'quick' ? ' 每分一次发球。' : ' 对角发球，有二发。')
    $('groundNote').textContent = surfaces[draft.surface].hint
    $('grounds').classList.toggle('night', draft.lighting === 'night')
    $('levelNote').textContent = tips[draft.level]
  }
  for (const key of ['format', 'level', 'surface', 'lighting']) {
    for (const b of $('options').querySelectorAll('[data-' + key + ']'))
      b.onclick = () => select(key, b.dataset[key])
  }
  return {
    show(g) {
      Object.assign(draft, { format: g.format, level: g.level }, courtOptions(g))
      for (const key of Object.keys(draft)) select(key, draft[key])
    },
    apply(watch = false) {
      if (watch) select('level', 'v2')
      try {
        localStorage.setItem('rally.settings', JSON.stringify(draft))
      } catch {}
      return { ...draft }
    },
    get court() {
      return courtOptions(draft)
    },
    get format() {
      return draft.format
    },
  }
}
export function modeTitle(game, online) {
  return formats[game.format] + (online ? '' : ' · ' + levels[game.level])
}
