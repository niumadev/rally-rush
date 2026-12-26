// Frozen V2 policy. The last logit is the critic and is not an action.
const widths = [3, 3, 3, 6, 3, 2]
const temperature = 1.0

export class Policy {
  constructor(layers) {
    this.layers = layers.map(({ weight, bias }) => ({
      weight: weight.map((row) => new Float32Array(row)),
      bias: new Float32Array(bias),
      y: new Float32Array(bias.length),
    }))
  }
  forward(x) {
    for (const { weight, bias, y } of this.layers) {
      for (let j = 0; j < y.length; ++j) {
        const w = weight[j]
        let v = bias[j]
        for (let k = 0; k < w.length; ++k) v += w[k] * x[k]
        y[j] = y.length === 21 ? v : Math.tanh(v)
      }
      x = y
    }
    return x
  }
  act(obs, random = Math.random) {
    const y = this.forward(obs)
    let start = 0
    return widths.map((w) => {
      const top = Math.max(...y.subarray(start, start + w))
      let total = 0
      const cumulative = []
      for (let i = 0; i < w; ++i) {
        total += Math.exp((y[start + i] - top) / temperature)
        cumulative.push(total)
      }
      const u = random() * total
      let pick = 0
      while (pick + 1 < w && u >= cumulative[pick]) ++pick
      start += w
      return pick
    })
  }
}
