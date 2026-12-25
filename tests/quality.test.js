import test from 'node:test'
import assert from 'node:assert/strict'
import { Quality } from '../src/quality.js'

function run(q, fps, seconds) {
  for (let i = 0; i < fps * seconds; i++) q.observe(1 / fps)
}

test('auto quality needs sustained slow or fast frames and ignores background gaps', () => {
  const q = new Quality('bad-setting')
  assert.equal(q.mode, 'auto')
  assert.equal(q.tier, 'high')
  run(q, 35, 2)
  assert.equal(q.tier, 'high')
  q.observe(10)
  run(q, 35, 2)
  assert.equal(q.tier, 'high')
  run(q, 35, 1.5)
  assert.equal(q.tier, 'medium')
  run(q, 20, 2.25)
  assert.equal(q.tier, 'low')
  const low = q.ratio(900, 600, 1)
  run(q, 20, 2.25)
  assert.ok(q.ratio(900, 600, 1) < low)
  run(q, 60, 7)
  assert.ok(q.ratio(900, 600, 1) < low)
  run(q, 60, 2)
  assert.equal(q.ratio(900, 600, 1), low)
  run(q, 60, 18)
  assert.equal(q.tier, 'high')
})

test('very slow foreground frames still allow recovery to low quality', () => {
  const q = new Quality('auto')
  run(q, 1, 7)
  assert.equal(q.tier, 'low')
})

test('presets stay fixed, bound pixel budgets and use smaller mobile shadows', () => {
  assert.equal(new Quality('auto', { mobile: true }).tier, 'medium')
  assert.equal(new Quality('auto', { software: true }).tier, 'low')
  for (const [mode, shadow] of [
    ['high', 2048],
    ['medium', 1024],
    ['low', 0],
  ]) {
    for (const device of [{}, { mobile: true }, { software: true }]) {
      const q = new Quality(mode, device)
      run(q, 10, 8)
      run(q, 60, 20)
      assert.equal(q.tier, mode)
      assert.equal(q.shadow, device.mobile || device.software ? shadow / 2 : shadow)
      const pixels = 3840 * 2160 * q.ratio(3840, 2160, 3) ** 2
      assert.ok(Math.round(pixels) <= (device.software ? 1500000 : 3400000))
    }
  }
})
