// WebSocket carries only trickled ICE and SDP during setup. No microphone,
// camera, or media tracks are involved.
export class Peer {
  constructor(seat, signal, ready, receive, failed) {
    this.seat = seat
    this.signal = signal
    this.failed = failed
    this.pending = []
    const pc = (this.pc = new RTCPeerConnection({
      iceServers: [{ urls: 'stun:stun.cloudflare.com:3478' }],
    }))
    const channel = (this.channel = pc.createDataChannel('rally-rush', {
      negotiated: true,
      id: 0,
      ordered: true,
    }))
    pc.onicecandidate = (e) => {
      if (e.candidate) signal({ candidate: e.candidate.toJSON() })
    }
    pc.onconnectionstatechange = () => {
      if (pc.connectionState === 'failed') this.fail('ice')
    }
    channel.onopen = () => {
      clearTimeout(this.timer)
      ready()
    }
    channel.onmessage = (e) => {
      if (typeof e.data !== 'string' || e.data.length > 16384) return this.fail()
      try {
        receive(JSON.parse(e.data))
      } catch {
        this.fail()
      }
    }
    channel.onclose = channel.onerror = () => this.fail()
    this.timer = setTimeout(() => this.fail('timeout'), 10000)
    // Serialize description changes with candidate additions.
    this.work = seat ? Promise.resolve() : this.describe().catch(() => this.fail('signal'))
  }
  async describe() {
    await this.pc.setLocalDescription()
    if (!this.closed) this.signal({ description: this.pc.localDescription.toJSON() })
  }
  accept(data) {
    this.work = this.work
      .then(async () => {
        if (this.closed) return
        const pc = this.pc
        if (data?.description?.type === (this.seat ? 'offer' : 'answer')) {
          await pc.setRemoteDescription(data.description)
          if (this.seat) await this.describe()
          for (const c of this.pending) await pc.addIceCandidate(c)
          this.pending = []
        } else if (data?.candidate) {
          if (!pc.remoteDescription) this.pending.push(data.candidate)
          else await pc.addIceCandidate(data.candidate)
        }
      })
      .catch(() => this.fail('signal'))
  }
  send(data) {
    const c = this.channel
    if (c.readyState !== 'open') return this.fail()
    if (c.bufferedAmount > 65536) return this.fail('slow')
    try {
      c.send(JSON.stringify(data))
    } catch {
      this.fail()
    }
  }
  fail(code = 'channel') {
    if (this.closed) return
    this.close()
    this.failed(code)
  }
  close() {
    this.closed = true
    clearTimeout(this.timer)
    this.pc.onicecandidate = null
    this.channel.close()
    this.pc.close()
  }
}
