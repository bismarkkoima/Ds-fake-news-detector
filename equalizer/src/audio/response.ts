import { BANDS } from './presets'

/**
 * Magnitude response of the Web Audio biquads, computed by hand so the curve and the
 * headroom calculation work before an AudioContext exists.
 * Web Audio shelves ignore Q and always use a slope of 1.
 */
type Kind = 'lowshelf' | 'highshelf' | 'peaking'
export const BAND_Q = 1.41

export function biquadDb(kind: Kind, f0: number, gain: number, q: number, f: number, rate = 48000): number {
  if (!gain) return 0
  const A = 10 ** (gain / 40)
  const w0 = (2 * Math.PI * Math.min(f0, rate / 2 - 1)) / rate
  const c = Math.cos(w0)
  const s = Math.sin(w0)
  let b0, b1, b2, a0, a1, a2
  if (kind === 'peaking') {
    const al = s / (2 * q)
    ;[b0, b1, b2, a0, a1, a2] = [1 + al * A, -2 * c, 1 - al * A, 1 + al / A, -2 * c, 1 - al / A]
  } else {
    const k = 2 * Math.sqrt(A) * (s * Math.SQRT1_2)
    const d = kind === 'lowshelf' ? 1 : -1
    b0 = A * (A + 1 - d * (A - 1) * c + k)
    b1 = d * 2 * A * (A - 1 - d * (A + 1) * c)
    b2 = A * (A + 1 - d * (A - 1) * c - k)
    a0 = A + 1 + d * (A - 1) * c + k
    a1 = -d * 2 * (A - 1 + d * (A + 1) * c)
    a2 = A + 1 + d * (A - 1) * c - k
  }
  const w = (2 * Math.PI * f) / rate
  const mag = (x: number, y: number, z: number) =>
    (x + y * Math.cos(w) + z * Math.cos(2 * w)) ** 2 + (y * Math.sin(w) + z * Math.sin(2 * w)) ** 2
  return 10 * Math.log10(mag(b0, b1, b2) / mag(a0, a1, a2))
}

export const bandKind = (i: number): Kind => (i === 0 ? 'lowshelf' : i === BANDS.length - 1 ? 'highshelf' : 'peaking')

/** Full tone response at one frequency: ten bands plus the bass and clarity stages. */
export function responseDb(f: number, gains: number[], bassDb = 0, clarityDb = 0): number {
  let sum = biquadDb('lowshelf', 85, bassDb, 0.9, f) + biquadDb('peaking', 2800, clarityDb, 0.8, f)
  for (let i = 0; i < BANDS.length; i++) sum += biquadDb(bandKind(i), BANDS[i], gains[i], BAND_Q, f)
  return sum
}

/** Auto headroom: back off by three quarters of the tallest boost; the limiter takes the rest. */
export function headroomDb(gains: number[], bassDb: number, clarityDb: number): number {
  let peak = 0
  for (let f = 20; f < 20000; f *= 1.12) peak = Math.max(peak, responseDb(f, gains, bassDb, clarityDb))
  return -0.75 * peak
}
