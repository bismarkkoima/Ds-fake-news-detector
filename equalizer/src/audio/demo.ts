/** Built-in demo tracks, synthesised on the device: nothing is downloaded or sampled. */
export interface Demo {
  id: string
  title: string
  artist: string
}
export const DEMOS: Demo[] = [
  { id: 'drive', title: 'Neon Drive', artist: 'Demo, synthwave' },
  { id: 'tide', title: 'Low Tide', artist: 'Demo, slow bass' },
  { id: 'pink', title: 'Pink Noise', artist: 'Demo, for tuning by ear' },
]

const RATE = 44100
const hz = (midi: number) => 440 * 2 ** ((midi - 69) / 12)

/**
 * Each bar is rendered in its own short context and mixed together. One context for the whole
 * song would keep thousands of silent nodes alive and take a minute on a phone.
 */
export async function renderDemo(id: string): Promise<Blob> {
  if (id === 'pink') return wav(pinkNoise(20))
  const beat = id === 'tide' ? 60 / 78 : 60 / 112
  const bars = id === 'tide' ? 8 : 16
  const barLen = beat * 4
  const total = Math.ceil(bars * barLen * RATE)
  const out: Stereo = [new Float32Array(total), new Float32Array(total)]
  for (let b = 0; b < bars; b++) {
    const ctx = new OfflineAudioContext(2, Math.ceil((barLen + 1.2) * RATE), RATE)
    scoreBar(ctx, id, b, beat)
    const part = await ctx.startRendering()
    const at = Math.floor(b * barLen * RATE)
    // Tails of the last bar wrap to the start, so the track loops without a gap.
    for (let c = 0; c < 2; c++) part.getChannelData(c).forEach((v, i) => (out[c][(at + i) % total] += v))
  }
  return wav(out)
}

type Stereo = [Float32Array, Float32Array]

function pinkNoise(seconds: number): Stereo {
  const make = () => {
    const d = new Float32Array(seconds * RATE)
    let a = 0, b = 0, e = 0
    for (let i = 0; i < d.length; i++) {
      const w = Math.random() * 2 - 1
      a = 0.99765 * a + w * 0.099046
      b = 0.963 * b + w * 0.2965164
      e = 0.57 * e + w * 1.0526913
      d[i] = a + b + e + w * 0.1848
    }
    return d
  }
  return [make(), make()]
}

function scoreBar(ctx: OfflineAudioContext, id: string, b: number, beat: number) {
  const master = ctx.destination
  const noise = ctx.createBuffer(2, RATE, RATE)
  for (let c = 0; c < 2; c++) {
    const d = noise.getChannelData(c)
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1
  }

  const tone = (
    type: OscillatorType, note: number, t: number, dur: number, vol: number,
    { cut = 18000, pan = 0, attack = 0.005, det = 0 } = {},
  ) => {
    const o = new OscillatorNode(ctx, { type, frequency: hz(note), detune: det })
    const f = new BiquadFilterNode(ctx, { type: 'lowpass', frequency: cut, Q: 2 })
    const g = new GainNode(ctx, { gain: 0 })
    g.gain.setValueAtTime(0, t)
    g.gain.linearRampToValueAtTime(vol, t + attack)
    g.gain.setTargetAtTime(0, t + dur * 0.7, dur * 0.12)
    f.frequency.setValueAtTime(cut, t)
    f.frequency.exponentialRampToValueAtTime(Math.max(120, cut * 0.35), t + dur)
    o.connect(f).connect(g).connect(new StereoPannerNode(ctx, { pan })).connect(master)
    o.start(t)
    o.stop(t + dur * 1.4)
  }
  const kick = (t: number, v = 0.95) => {
    const o = new OscillatorNode(ctx)
    const g = new GainNode(ctx, { gain: v })
    o.frequency.setValueAtTime(150, t)
    o.frequency.exponentialRampToValueAtTime(46, t + 0.09)
    g.gain.setTargetAtTime(0, t + 0.06, 0.09)
    o.connect(g).connect(master)
    o.start(t)
    o.stop(t + 0.6)
  }
  const hit = (t: number, v: number, freq: number, decay: number, pan = 0) => {
    const s = new AudioBufferSourceNode(ctx, { buffer: noise })
    const g = new GainNode(ctx, { gain: v })
    g.gain.setTargetAtTime(0, t, decay)
    s.connect(new BiquadFilterNode(ctx, { type: 'highpass', frequency: freq }))
      .connect(g).connect(new StereoPannerNode(ctx, { pan })).connect(master)
    s.start(t, Math.random() * 0.3)
    s.stop(t + decay * 8)
  }

  if (id === 'drive') {
    const roots = [45, 41, 48, 43]
    const triads = [[0, 3, 7, 12], [0, 4, 7, 12], [0, 4, 7, 12], [0, 4, 7, 12]]
    const lead = [76, 0, 74, 72, 0, 71, 72, 0, 69, 0, 72, 74, 0, 76, 79, 0]
    const r = roots[b % 4]
    const ch = triads[b % 4]
    for (const n of ch) for (const det of [-9, 8])
      tone('sawtooth', r + 12 + n, 0, beat * 4, 0.035, { cut: 1500, pan: det / 14, attack: 0.15, det })
    for (let s = 0; s < 16; s++) {
      const t = (s * beat) / 4
      if (s % 4 === 0) kick(t)
      else tone('sawtooth', r - 12 + (s % 4 === 3 ? 12 : 0), t, beat / 4, 0.2, { cut: 700 })
      if (s % 4 === 0) tone('sine', r - 12, t + 0.05, beat * 0.8, 0.16)
      hit(t, s % 4 === 2 ? 0.34 : 0.14, 7000, s % 4 === 2 ? 0.05 : 0.018, 0.25)
      if (b >= 2) tone('square', r + 24 + ch[(s * 3) % 4], t, beat / 4, 0.06, { cut: 9000, pan: s % 2 ? 0.7 : -0.7 })
      if (b >= 8 && lead[s]) tone('triangle', lead[s], t, beat / 2, 0.13, { pan: 0.1 })
    }
    for (const s of [1, 3]) hit(s * beat, 0.4, 1400, 0.07)
  } else {
    const roots = [38, 34, 41, 36]
    const r = roots[b % 4]
    ;[0, 7, 10, 15, 19].forEach((n, i) =>
      tone('triangle', r + 24 + n - (b % 4 && n === 15 ? -1 : 0), i * 0.03, beat * 3.6, 0.075, { cut: 2600, pan: (i - 2) / 3, attack: 0.02 }))
    kick(0)
    kick(beat * 2.5, 0.8)
    hit(beat, 0.3, 1100, 0.09)
    hit(beat * 3, 0.32, 1100, 0.09)
    tone('sine', r - 5 + 5, 0, beat * 1.8, 0.42)
    tone('sine', r + 7, beat * 2.5, beat * 1.2, 0.32)
    for (let s = 0; s < 8; s++) hit((s * beat) / 2 + (s % 2 ? beat * 0.08 : 0), s % 2 ? 0.1 : 0.18, 6500, 0.03, -0.3)
    const mel = [[62, 1], [65, 1.5], [69, 2], [67, 3], [65, 3.5]]
    if (b % 2) for (const [n, p] of mel) tone('sine', n + 12, p * beat, beat * 0.8, 0.1, { pan: -0.2, attack: 0.02 })
  }
}

function wav([l, r]: Stereo): Blob {
  let peak = 0.01
  for (let i = 0; i < l.length; i++) peak = Math.max(peak, Math.abs(l[i]), Math.abs(r[i]))
  const k = (0.8 / peak) * 32767
  const v = new DataView(new ArrayBuffer(44 + l.length * 4))
  const str = (o: number, s: string) => [...s].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)))
  str(0, 'RIFF'); v.setUint32(4, 36 + l.length * 4, true); str(8, 'WAVEfmt ')
  v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 2, true)
  v.setUint32(24, RATE, true); v.setUint32(28, RATE * 4, true)
  v.setUint16(32, 4, true); v.setUint16(34, 16, true); str(36, 'data'); v.setUint32(40, l.length * 4, true)
  for (let i = 0; i < l.length; i++) {
    v.setInt16(44 + i * 4, l[i] * k, true)
    v.setInt16(46 + i * 4, r[i] * k, true)
  }
  return new Blob([v], { type: 'audio/wav' })
}
