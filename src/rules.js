import { outside } from './physics.js'

export const formats = { quick: '快赛', tiebreak: '抢七', classic: '三局胜' }
export const levels = { easy: '入门', normal: '普通', hard: '高手' }
export const formatOf = (value) =>
  typeof value === 'string' && Object.hasOwn(formats, value) ? value : 'quick'
export const levelOf = (value) =>
  typeof value === 'string' && Object.hasOwn(levels, value) ? value : 'normal'

export function nextServer({ format, score, games }) {
  const n = score[0] + score[1]
  if (format === 'classic') return (games[0] + games[1]) % 2
  return Math.floor((n + (format === 'tiebreak' ? 1 : 0)) / 2) % 2
}
// From the server's perspective, even points start on the right.
export const courtSide = (score) => ((score[0] + score[1]) % 2 ? -1 : 1)
export function serviceFault(game, x, z) {
  const side = game.server ? -1 : 1
  return (
    outside(x, z, true) ||
    z * side >= 0 ||
    (game.format !== 'quick' && x * side * courtSide(game.score) > 0.035)
  )
}
export function award(game, i) {
  const { score, games, format } = game
  score[i]++
  if (format === 'quick') return score[i] >= 7
  if (score[i] - score[1 - i] < 2) return false
  if (format === 'tiebreak') return score[i] >= 7
  if (score[i] < 4) return false
  games[i]++
  game.gameWon = true
  game.score = [0, 0]
  return games[i] >= 3
}
export function scoreText({ format, score }, i) {
  if (format !== 'classic') return String(score[i])
  const self = score[i],
    other = score[1 - i]
  if (Math.min(self, other) >= 3 && self !== other) return self > other ? 'AD' : '–'
  return ['0', '15', '30', '40'][Math.min(self, 3)]
}
export function situation(g) {
  if (g.format === 'quick') return ''
  const [a, b] = g.score
  const lead = a > b ? 0 : 1
  if (g.format === 'tiebreak') return Math.max(a, b) >= 6 && a !== b ? '赛点' : ''
  if (a === b && a >= 3) return '平分'
  if (Math.max(a, b) < 3) return ''
  const point = g.games[lead] === 2 ? '赛点' : lead === g.server ? '局点' : '破发点'
  return Math.min(a, b) >= 3 ? '占先 · ' + point : point
}
