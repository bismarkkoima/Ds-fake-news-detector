import { LayoutId, cylinders } from './layouts'

/** Engine note made from the real firing pattern: one thump per cylinder, looped at the speed the crank turns. */
export class Sound {
  ctx: AudioContext | null = null
  muted = false
  private src: AudioBufferSourceNode; private low: BiquadFilterNode; private out: GainNode
  private whistle: OscillatorNode; private wGain: GainNode
  private key = ''
  private master: GainNode
  start(layout: LayoutId) {
    try {
      this.ctx ??= new AudioContext()
      this.ctx.resume()
    } catch { return }
    const c = this.ctx
    if (!this.master) {
      this.master = c.createGain(); this.master.gain.value = 0.5
      const comp = c.createDynamicsCompressor()
      this.master.connect(comp).connect(c.destination)
      this.out = c.createGain(); this.out.gain.value = 0
      this.low = c.createBiquadFilter(); this.low.type = 'lowpass'; this.low.Q.value = 0.8
      const drive = c.createWaveShaper()
      drive.curve = new Float32Array(257).map((_, i) => Math.tanh(((i - 128) / 128) * 2.6))
      const centre = c.createBiquadFilter(); centre.type = 'highpass'; centre.frequency.value = 22
      this.low.connect(drive).connect(centre).connect(this.out).connect(this.master)
      this.whistle = c.createOscillator(); this.wGain = c.createGain(); this.wGain.gain.value = 0
      this.whistle.connect(this.wGain).connect(this.master); this.whistle.start()
    }
    if (this.key !== layout) {
      this.key = layout
      const n = c.sampleRate, cyc = Math.round(n * 0.12), reps = 6, buf = c.createBuffer(1, cyc * reps, n), d = buf.getChannelData(0)
      for (let r = 0; r < reps; r++) for (const cy of cylinders(layout)) {
        const at = Math.round((r + cy.fire / 720) * cyc), amp = (cy.bank ? 0.82 : 1) * (0.92 + Math.random() * 0.16)
        for (let i = 0; i < cyc * 0.7; i++) {
          const t = i / n
          d[(at + i) % d.length] += amp * Math.exp(-t * 62) * (Math.sin(2 * Math.PI * 62 * t) + 0.55 * Math.sin(2 * Math.PI * 131 * t + 0.6) + 0.22 * (Math.random() * 2 - 1))
        }
      }
      // centre the wave first: many cylinders add up to a constant offset that would use up the drive stage and leave the note faint
      const mean = d.reduce((a, x) => a + x, 0) / d.length
      const max = d.reduce((a, x) => Math.max(a, Math.abs(x - mean)), 0)
      for (let i = 0; i < d.length; i++) d[i] = (d[i] - mean) / max
      this.src?.stop()
      this.src = c.createBufferSource(); this.src.buffer = buf; this.src.loop = true
      this.src.connect(this.low); this.src.start()
    }
  }
  set(rpm: number, load: number, boost: number) {
    if (!this.out) return
    const t = this.ctx.currentTime, on = rpm > 80 && !this.muted
    this.src.playbackRate.setTargetAtTime(Math.max(0.05, rpm / 1000), t, 0.02)
    this.low.frequency.setTargetAtTime(260 + rpm * 0.16 + load * 1500, t, 0.05)
    this.out.gain.setTargetAtTime(on ? 0.3 + 0.35 * load : 0, t, 0.05)
    this.whistle.frequency.setTargetAtTime(1500 + 4200 * Math.min(1.5, boost), t, 0.08)
    this.wGain.gain.setTargetAtTime(on ? 0.018 * Math.min(1.4, boost) : 0, t, 0.08)
  }
  blowOff() {
    if (!this.ctx || !this.master || this.muted) return
    const c = this.ctx, b = c.createBuffer(1, c.sampleRate * 0.5, c.sampleRate), d = b.getChannelData(0)
    for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * Math.exp(-i / d.length * 6)
    const s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain()
    s.buffer = b; f.type = 'bandpass'; f.frequency.value = 3200; f.Q.value = 0.7; g.gain.value = 0.28
    s.connect(f).connect(g).connect(this.master); s.start()
  }
}
