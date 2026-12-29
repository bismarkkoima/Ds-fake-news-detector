import { BANDS } from './presets'
import { audio } from './useAudioEngine'

/** One FFT read per frame, shared by the 3D deck, the curve and the background glow. */
export const meter = { bins: new Uint8Array(1024), rate: 48000, bands: new Float32Array(BANDS.length), bass: 0, live: false }
let stamp = -1

export function readMeter(now: number) {
  if (now === stamp) return meter
  stamp = now
  const a = audio.analyser()
  const { playing, mic } = audio.get()
  meter.live = !!a && (playing || mic)
  if (a) {
    meter.rate = a.context.sampleRate
    a.getByteFrequencyData(meter.bins)
  }
  const hz = meter.rate / 2048
  BANDS.forEach((f, i) => {
    const lo = Math.max(1, Math.floor(f / 1.41 / hz))
    const hi = Math.max(lo + 1, Math.ceil((f * 1.41) / hz))
    let s = 0
    for (let k = lo; k < hi; k++) s += meter.bins[k] ?? 0
    meter.bands[i] += ((meter.live ? s / (hi - lo) / 255 : 0) - meter.bands[i]) * 0.35
  })
  let e = 0
  const top = Math.max(2, Math.ceil(110 / hz))
  for (let k = 1; k <= top; k++) e += (meter.bins[k] / 255) ** 2
  // Expand the top of the range so kicks stand out from sustained bass.
  const rms = meter.live ? Math.max(0, Math.sqrt(e / top) - 0.55) / 0.45 : 0
  meter.bass += (rms - meter.bass) * (rms > meter.bass ? 0.5 : 0.14)
  return meter
}
