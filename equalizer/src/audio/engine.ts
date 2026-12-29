import { BANDS } from './presets'
import { BAND_Q, bandKind, headroomDb } from './response'

export const ROOMS = ['Studio', 'Room', 'Hall', 'Plate'] as const
export type Room = (typeof ROOMS)[number]

export interface Sound {
  gains: number[]
  bass: number // 0–100
  virtualizer: number // 0–100
  clarity: number // 0–100
  loudness: number // 0–100
  reverb: number // 0–100
  room: Room
  preamp: number // dB
  balance: number // -100…100
  headroom: boolean
  on: boolean
}

export const bassDb = (pct: number) => (pct / 100) * 15
export const clarityDb = (pct: number) => (pct / 100) * 8
const lin = (db: number) => 10 ** (db / 20)

/** decay seconds, pre-delay seconds, low-pass coefficient (1 = bright) */
const IR: Record<Room, [number, number, number]> = {
  Studio: [0.35, 0.002, 0.7],
  Room: [0.9, 0.008, 0.45],
  Hall: [2.8, 0.024, 0.28],
  Plate: [1.7, 0, 0.9],
}

function impulse(ctx: BaseAudioContext, room: Room): AudioBuffer {
  const [decay, pre, bright] = IR[room]
  const start = Math.floor(pre * ctx.sampleRate)
  const buf = ctx.createBuffer(2, start + Math.floor(decay * ctx.sampleRate), ctx.sampleRate)
  for (let ch = 0; ch < 2; ch++) {
    const d = buf.getChannelData(ch)
    let lp = 0
    for (let i = start; i < d.length; i++) {
      const t = (i - start) / (d.length - start)
      // Tail gets darker as it decays, like air and soft walls absorbing treble.
      lp += (Math.random() * 2 - 1 - lp) * bright * (1 - 0.7 * t)
      d[i] = lp * 10 ** (-3 * t) * Math.min(1, (i - start) / 64)
    }
  }
  return buf
}

/** Unity below 0.8, then a smooth knee that never passes 0.98: catches what the limiter lets through. */
function softClip(): Float32Array<ArrayBuffer> {
  const c = new Float32Array(4097)
  for (let i = 0; i < c.length; i++) {
    const x = (i / 2048 - 1) * 1
    const a = Math.abs(x)
    c[i] = a < 0.8 ? x : Math.sign(x) * (0.8 + 0.18 * Math.tanh((a - 0.8) / 0.18))
  }
  return c
}

/**
 * source → preamp → 10 bands → bass → clarity → mid/side width → balance → reverb send
 *        → loudness drive → limiter → soft clip → analyser → volume → destination
 */
export class AudioGraph {
  readonly input: GainNode
  readonly output: AudioNode
  readonly analyser: AnalyserNode
  readonly limiter: DynamicsCompressorNode
  private bands: BiquadFilterNode[]
  private bass: BiquadFilterNode
  private clarity: BiquadFilterNode
  private side: GainNode
  private haas: GainNode
  private pan: StereoPannerNode
  private wet: GainNode
  private dry: GainNode
  private conv: ConvolverNode
  private drive: GainNode
  private volume: GainNode
  private room: Room | null = null
  private irs = new Map<Room, AudioBuffer>()
  private swap = 0
  private first = true

  constructor(readonly ctx: BaseAudioContext) {
    const gain = (v = 1) => new GainNode(ctx, { gain: v })
    this.input = new GainNode(ctx, { channelCount: 2, channelCountMode: 'explicit' })
    this.bands = BANDS.map(
      (frequency, i) => new BiquadFilterNode(ctx, { type: bandKind(i), frequency, Q: BAND_Q, gain: 0 }),
    )
    this.bass = new BiquadFilterNode(ctx, { type: 'lowshelf', frequency: 85, Q: 0.9 })
    this.clarity = new BiquadFilterNode(ctx, { type: 'peaking', frequency: 2800, Q: 0.8 })
    const tone = [this.input, ...this.bands, this.bass, this.clarity].reduce((a, b) => (a.connect(b), b))

    // Mid/side. A short delayed copy of the mid is added to the side only, so mono
    // recordings open up too, yet the effect cancels completely when summed to mono.
    const split = new ChannelSplitterNode(ctx, { numberOfOutputs: 2 })
    const mid = gain()
    const rawSide = gain()
    const [ml, mr, sl, sr] = [gain(0.5), gain(0.5), gain(0.5), gain(-0.5)]
    tone.connect(split)
    split.connect(ml, 0).connect(mid)
    split.connect(mr, 1).connect(mid)
    split.connect(sl, 0).connect(rawSide)
    split.connect(sr, 1).connect(rawSide)
    this.side = gain()
    this.haas = gain(0)
    rawSide.connect(this.side)
    mid
      .connect(new DelayNode(ctx, { delayTime: 0.012, maxDelayTime: 0.05 }))
      .connect(new BiquadFilterNode(ctx, { type: 'highpass', frequency: 260 }))
      .connect(this.haas)
      .connect(this.side)
    const merge = new ChannelMergerNode(ctx, { numberOfInputs: 2 })
    mid.connect(merge, 0, 0)
    mid.connect(merge, 0, 1)
    this.side.connect(merge, 0, 0)
    this.side.connect(gain(-1)).connect(merge, 0, 1)

    this.pan = new StereoPannerNode(ctx)
    merge.connect(this.pan)

    this.drive = gain()
    this.dry = gain()
    this.wet = gain(0)
    this.conv = new ConvolverNode(ctx)
    this.pan.connect(this.dry).connect(this.drive)
    this.pan.connect(this.conv).connect(this.wet).connect(this.drive)

    this.limiter = new DynamicsCompressorNode(ctx, {
      threshold: -1.5, ratio: 12, knee: 0, attack: 0.002, release: 0.18,
    })
    // The spec'd compressor adds its own make-up gain (about 0.8 dB here); take it back out.
    const trim = gain(lin(-0.83))
    const clip = new WaveShaperNode(ctx, { curve: softClip() })
    this.analyser = new AnalyserNode(ctx, { fftSize: 2048, smoothingTimeConstant: 0.82 })
    this.volume = gain()
    this.drive.connect(this.limiter).connect(trim).connect(clip).connect(this.analyser).connect(this.volume)
    this.output = this.volume
  }

  private to(param: AudioParam, v: number) {
    if (this.first) param.value = v
    else param.setTargetAtTime(v, this.ctx.currentTime, 0.025)
  }

  apply(s: Sound) {
    const on = s.on ? 1 : 0
    const bass = on * bassDb(s.bass)
    const clar = on * clarityDb(s.clarity)
    const gains = s.gains.map((g) => g * on)
    const width = (on * s.virtualizer) / 100
    const wet = (on * s.reverb) / 100
    this.bands.forEach((b, i) => this.to(b.gain, gains[i]))
    this.to(this.bass.gain, bass)
    this.to(this.clarity.gain, clar)
    this.to(this.input.gain, lin(on * s.preamp + (s.headroom ? headroomDb(gains, bass, clar) : 0)))
    this.to(this.side.gain, 1 + width * 1.1)
    this.to(this.haas.gain, width * 0.22)
    this.to(this.pan.pan, (on * s.balance) / 100)
    this.to(this.drive.gain, lin(((on * s.loudness) / 100) * 10))
    this.to(this.dry.gain, 1 - wet * 0.35)
    if (s.room !== this.room) this.setRoom(s.room, wet)
    else this.to(this.wet.gain, wet * 0.9)
    this.first = false
  }

  setVolume(v: number) {
    this.volume.gain.setTargetAtTime(v, this.ctx.currentTime, 0.025)
  }

  /** Fade the tail out, swap the impulse response, fade back in: no click. */
  private setRoom(room: Room, wet: number) {
    const load = () => {
      if (!this.irs.has(room)) this.irs.set(room, impulse(this.ctx, room))
      this.conv.buffer = this.irs.get(room)!
      this.wet.gain.setTargetAtTime(this.lastWet, this.ctx.currentTime, 0.025)
    }
    this.lastWet = wet * 0.9
    const initial = this.room === null
    this.room = room
    clearTimeout(this.swap)
    if (initial) return load()
    this.wet.gain.setTargetAtTime(0, this.ctx.currentTime, 0.025)
    this.swap = setTimeout(load, 130) as unknown as number
  }
  private lastWet = 0
}
