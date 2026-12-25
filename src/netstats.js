// Only these codes may be sent to the other player or the monitor.
export const reasons = {
  unsupported: '浏览器不支持直连',
  setup: '直连初始化失败',
  signal: '协商失败',
  timeout: '直连协商超时',
  ice: '直连路径不可用',
  channel: '数据通道关闭',
  slow: '发送积压',
  heartbeat: '直连响应超时',
  unknown: '直连不可用',
}
export function reasonCode(code) {
  return typeof code === 'string' && Object.hasOwn(reasons, code) ? code : 'unknown'
}
export function percentile(sorted, p) {
  return sorted.length ? sorted[Math.ceil(sorted.length * p) - 1] : null
}
export class LatencyWindow {
  samples = []
  add(ms) {
    this.samples.push(Math.round(ms))
    if (this.samples.length > 20) this.samples.shift()
  }
  stats() {
    const n = this.samples.length
    const deltas = this.samples.slice(1).reduce((sum, x, i) => sum + Math.abs(x - this.samples[i]), 0)
    return {
      count: n,
      jitter: n > 1 ? Math.round(deltas / (n - 1)) : null,
      p95: percentile(
        [...this.samples].sort((a, b) => a - b),
        0.95,
      ),
    }
  }
}
