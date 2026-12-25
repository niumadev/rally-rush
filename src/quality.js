// Device-local rendering policy. Neither the match clock nor the packet rate
// depends on the frame budget. Never allocate a buffer above the pixel cap.
export const qualityNames = { auto: '自动', high: '高', medium: '中', low: '低' }
const tiers = ['low', 'low', 'medium', 'high']
export class Quality {
  constructor(mode, { mobile = false, software = false } = {}) {
    this.mobile = mobile
    this.software = software
    this.select(mode)
  }
  select(mode) {
    this.mode = typeof mode === 'string' && Object.hasOwn(qualityNames, mode) ? mode : 'auto'
    this.index =
      this.mode === 'auto' ? (this.software ? 1 : this.mobile ? 2 : 3) : tiers.lastIndexOf(this.mode)
    this.fps = 0
    this.reset()
  }
  reset() {
    this.frames = 0
    this.seconds = 0
    this.fast = 0
    this.slow = 0
    this.warmup = 0.6
  }
  get tier() {
    return tiers[this.index]
  }
  get shadow() {
    return (this.mobile || this.software ? [0, 0, 512, 1024] : [0, 0, 1024, 2048])[this.index]
  }
  ratio(w, h, dpr) {
    const cap = this.software ? 1 : this.mobile ? 1.8 : 2
    const base = Math.min(dpr, cap, Math.sqrt((this.software ? 1500000 : 3400000) / (w * h)))
    return Math.min(base * [0.6, 0.74, 0.88, 1][this.index], [0.85, 1, 1.45, 2][this.index])
  }
  observe(dt) {
    // A suspended tab can resume with a large gap. Keep sub-2 FPS
    // samples so a struggling device can still step down.
    if (!Number.isFinite(dt) || dt <= 0 || dt > 2) {
      this.reset()
      return false
    }
    if (this.warmup > 0) {
      this.warmup -= dt
      return false
    }
    this.frames++
    this.seconds += dt
    if (this.seconds < 1.25) return false
    this.fps = Math.round(this.frames / this.seconds)
    this.frames = this.seconds = 0
    if (this.mode !== 'auto') return false
    // Drop quickly under sustained pressure. Require much more headroom
    // before stepping up to avoid oscillating around a single threshold.
    this.fast = this.fps >= 56 ? this.fast + 1 : 0
    this.slow = this.fps < 43 ? this.slow + 1 : 0
    if (this.index > 0 && (this.fps < 27 || this.slow >= 2)) this.index--
    else if (this.index < 3 && this.fast >= 6) this.index++
    else return false
    this.reset()
    return true
  }
}
