import { LAYOUTS, LayoutId } from './layouts'

/** Simplified engine model: good for comparing builds, not a replacement for a real dyno. */
export interface Tune {
  layout: LayoutId; bore: number; stroke: number; cr: number; redline: number
  cam: number         // 0 stock .. 3 race
  headwork: number    // 0 stock, 1 ported, 2 race
  internals: number   // 0 cast, 1 forged, 2 billet
  induction: 'na' | 'turbo' | 'twin' | 'super'
  boost: number       // bar above atmosphere
  turboSize: number   // 0..1
  intercooler: number // 0 small, 1 large, 2 huge
  injector: number    // cc/min each
  fuel: 'p95' | 'p98' | 'e85' | 'race'
  exhaust: 'stock' | 'sport' | 'race'
  nitrous: number     // hp shot
  mass: number        // kg with driver
  tyre: 'street' | 'semi' | 'slick'
  drag?: number       // drag area, square metres
  awd?: boolean
}
export const RPM = [1000, 2000, 3000, 4000, 5000, 6000, 7000, 8000, 9000, 10000]
export const LOAD = [0, 14, 29, 43, 57, 71, 86, 100] // percent
export interface Maps { fuel: number[][]; ign: number[][] } // [load][rpm]: lambda, degrees before top dead centre
export const FUELS = {
  p95: { name: 'Petrol 95', knock: 0, flow: 1 }, p98: { name: 'Petrol 98', knock: 3, flow: 1 },
  e85: { name: 'E85 ethanol', knock: 13, flow: 1.4 }, race: { name: 'Race fuel', knock: 16, flow: 1.02 },
}
const clamp = (x, a, b) => Math.min(b, Math.max(a, x))
export const displacement = (t: { layout: LayoutId; bore: number; stroke: number }) => (Math.PI / 4) * t.bore ** 2 * t.stroke * LAYOUTS[t.layout].n / 1e6 // litres
export const boosted = (t: Tune) => t.induction !== 'na'

/** Boost in bar the hardware reaches at this rpm and load. */
export function boostAt(t: Tune, rpm: number, load = 1) {
  if (!boosted(t)) return 0
  if (t.induction === 'super') return t.boost * clamp(0.55 + (0.45 * rpm) / t.redline, 0, 1) * load
  // bigger engines and smaller turbos make boost sooner; twins share the work
  const flow = displacement(t) / 3
  const size = t.induction === 'twin' ? t.turboSize * 0.7 : t.turboSize
  const spool = clamp((1700 + 3300 * size) / flow ** 0.45, 1200, t.redline)
  const up = 1 / (1 + Math.exp(-(rpm - spool) / 330))
  // a small turbo runs out of breath up top
  const choke = 1 - clamp(((rpm / t.redline) * flow * (1 + t.boost)) / (1.25 + 3.6 * t.turboSize * (t.induction === 'twin' ? 1.6 : 1)) - 0.85, 0, 0.45)
  return t.boost * up * choke * load
}
/** Charge temperature in kelvin after compressor and intercooler. */
export function chargeTemp(t: Tune, b: number) {
  if (b <= 0) return 298
  const eff = t.induction === 'super' ? 0.6 : 0.72
  const rise = (298 * ((1 + b) ** 0.286 - 1)) / eff
  const cool = t.induction === 'super' ? 0.35 + 0.1 * t.intercooler : 0.6 + 0.12 * t.intercooler
  return 298 + rise * (1 - cool)
}
/** How full the cylinders get, 0 to about 1.1. */
export function breathing(t: Tune, rpm: number) {
  const peak = t.redline * (0.6 + 0.05 * t.cam)
  const top = 0.9 + 0.035 * t.cam + 0.03 * t.headwork
  const x = (rpm - peak) / t.redline
  const width = x < 0 ? 0.78 - 0.075 * t.cam : 0.62 + 0.05 * t.cam + 0.04 * t.headwork
  return top * Math.exp(-((x / width) ** 2) * 1.1)
}
/** Spark timing that gives most torque. */
export const bestSpark = (rpm: number, load: number, b: number) => clamp(12 + 19 * Math.min(1, rpm / 4500) + 13 * (1 - load) - 6.5 * b, 5, 45)
/** Spark timing beyond which the fuel explodes instead of burning. */
export function knockLimit(t: Tune, rpm: number, load: number, lambda: number) {
  const b = boostAt(t, rpm, load)
  return 38 + 9 * (1 - load) - 3.1 * (t.cr - 10) - 13 * b - 0.09 * (chargeTemp(t, b) - 298) + FUELS[t.fuel].knock + 40 * (0.88 - clamp(lambda, 0.72, 1.05)) + 2.2 * (rpm / 5000 - 1) + 1.6 * t.cam
}
export function autoTune(t: Tune): Maps {
  const fuel = LOAD.map((l) => RPM.map((r) => {
    // lean cruise in the middle, a little rich at idle, richest where cylinder pressure and heat peak
    const push = clamp((l - 40) / 60, 0, 1) ** 1.2, full = boosted(t) ? 0.82 : 0.88
    const peak = Math.exp(-(((r - t.redline * 0.68) / (t.redline * 0.3)) ** 2)) * 0.035 + 0.02 * clamp((r - 5000) / 4000, 0, 1)
    const idle = r < 1500 && l < 30 ? 0.05 : r < 2500 && l < 20 ? 0.02 : 0
    return Math.round((1.01 - idle - (1.01 - full) * push - peak * (0.25 + 0.75 * push)) * 100) / 100
  }))
  const ign = LOAD.map((l, i) => RPM.map((r, j) => Math.round(clamp(Math.min(bestSpark(r, l / 100, boostAt(t, r, l / 100)), knockLimit(t, r, l / 100, fuel[i][j]) - 2 - 0.02 * t.nitrous), 2, 45))))
  return { fuel, ign }
}
/** Value of a table at any rpm and load, blended between cells. */
export function lookup(tab: number[][], rpm: number, load = 1) {
  const f = (axis: number[], v: number) => { const x = clamp(v, axis[0], axis[axis.length - 1]); let i = 0; while (i < axis.length - 2 && x > axis[i + 1]) i++; return [i, (x - axis[i]) / (axis[i + 1] - axis[i])] }
  const [i, a] = f(RPM, rpm), [j, b] = f(LOAD, load * 100)
  const mix = (p, q, k) => p + (q - p) * k
  return mix(mix(tab[j][i], tab[j][i + 1], a), mix(tab[j + 1][i], tab[j + 1][i + 1], a), b)
}
export interface Point { rpm: number; torque: number; power: number; boost: number; lambda: number; spark: number; limit: number; duty: number }
const HP = 745.7

export function at(t: Tune, m: Maps, rpm: number, load = 1): Point {
  const V = displacement(t), b = boostAt(t, rpm, load)
  const lambda = lookup(m.fuel, rpm, load), spark = lookup(m.ign, rpm, load), limit = knockLimit(t, rpm, load, lambda)
  const eff = (1 - t.cr ** -0.35) / (1 - 10.5 ** -0.35)
  const dens = ((1 + b) * 298) / chargeTemp(t, b) * (b ? 1 : 0.25 + 0.75 * load)
  const mix = clamp(1 - 2.1 * (lambda - 0.87) ** 2 * (lambda > 0.87 ? 1.8 : 1), 0.4, 1)
  const timing = clamp(1 - 0.00085 * (bestSpark(rpm, load, b) - spark) ** 2, 0.4, 1)
  const knocking = Math.max(0, spark - limit)
  const pipe = { stock: 0.95, sport: 0.99, race: 1.02 }[t.exhaust] - (b ? { stock: 0.05, sport: 0.01, race: 0 }[t.exhaust] * b : 0)
  const friction = (0.07 + 0.09 * (rpm / 7000) ** 2 * (t.stroke / 86)) * 100 * V
  let torque = 136 * V * breathing(t, rpm) * dens * eff * mix * timing * pipe * (1 - Math.min(0.3, knocking * 0.03)) - friction
  if (t.induction === 'super') torque -= 9 * V * b
  let power = (torque * rpm * Math.PI) / 30 / HP
  if (t.nitrous && rpm > 2800 && load > 0.9) { power += t.nitrous; torque = (power * HP * 30) / Math.PI / rpm }
  // injectors: past 100% they simply cannot supply the fuel
  const need = (power * 5.2 * FUELS[t.fuel].flow * (0.87 / lambda) ** 0.6) / LAYOUTS[t.layout].n
  const duty = (need / t.injector) * 100
  if (duty > 100) { torque *= 100 / duty; power *= 100 / duty }
  return { rpm, torque: Math.max(0, torque), power: Math.max(0, power), boost: b, lambda, spark, limit, duty }
}
export function dyno(t: Tune, m: Maps, step = 100): Point[] {
  const out: Point[] = []
  for (let r = 1500; r <= t.redline; r += step) out.push(at(t, m, r))
  return out
}
export interface Warning { level: 'stop' | 'care'; title: string; text: string }
export function strength(t: Tune) { // torque per cylinder the bottom end survives
  return [92, 185, 300][t.internals] * (t.bore / 86) ** 2 * (t.stroke / 86) ** 0.5
}
export function check(t: Tune, m: Maps, run = dyno(t, m)): Warning[] {
  const w: Warning[] = [], n = LAYOUTS[t.layout].n
  const knock = run.filter((p) => p.spark > p.limit)
  if (knock.length) {
    const worst = knock.reduce((a, b) => (b.spark - b.limit > a.spark - a.limit ? b : a))
    w.push({ level: worst.spark - worst.limit > 4 ? 'stop' : 'care', title: 'Knock', text: `Fuel is exploding too early around ${worst.rpm} rpm. Lower the spark ${Math.ceil(worst.spark - worst.limit)}° there, or use less boost, less compression or better fuel.` })
  }
  const lean = run.filter((p) => p.lambda > (boosted(t) ? 0.92 : 0.99))
  if (lean.length) w.push({ level: boosted(t) ? 'stop' : 'care', title: 'Running lean', text: `Not enough fuel near ${lean[lean.length >> 1].rpm} rpm at full throttle. Pistons can melt. Lower lambda in the top row of the fuel map.` })
  const duty = Math.max(...run.map((p) => p.duty))
  if (duty > 90) w.push({ level: duty > 100 ? 'stop' : 'care', title: 'Injectors maxed out', text: `They are at ${Math.round(duty)}%. Fit at least ${Math.ceil((t.injector * duty) / 80 / 50) * 50} cc/min.` })
  const tq = Math.max(...run.map((p) => p.torque)) / n, lim = strength(t)
  if (tq > lim * 0.92) w.push({ level: tq > lim ? 'stop' : 'care', title: tq > lim ? 'Rods and pistons will fail' : 'Internals near their limit', text: `Peak torque is ${Math.round((tq / lim) * 100)}% of what these internals hold.` + (t.internals < 2 ? ` Fit ${t.internals ? 'billet' : 'forged'} parts or turn the boost down.` : ' Turn the boost down.') })
  const speed = (t.stroke / 1000) * t.redline / 30, max = [22.5, 26, 29][t.internals]
  if (speed > max) w.push({ level: speed > max * 1.08 ? 'stop' : 'care', title: 'Revving too high', text: `Pistons reach ${speed.toFixed(1)} m/s; these internals are safe to ${max}. Shorten the stroke or lower the redline.` })
  if (boosted(t) && t.boost > 1.1 && t.intercooler === 0) w.push({ level: 'care', title: 'Intake air is hot', text: 'This much boost needs a bigger intercooler.' })
  if (t.nitrous > 100 && t.internals === 0) w.push({ level: 'stop', title: 'Too much nitrous', text: 'Stock pistons crack above a 100 hp shot.' })
  return w.sort((a, b) => (a.level === b.level ? 0 : a.level === 'stop' ? -1 : 1))
}
export interface Sprint { to100: number | null; quarter: number; trap: number; top: number }
/** Launches the car on paper: grip, gearing, drag. */
export function sprint(t: Tune, m: Maps): Sprint {
  const run = dyno(t, m, 100), ratios = [3.55, 2.1, 1.45, 1.08, 0.84, 0.68], R = 0.325, area = t.drag ?? 0.66
  const grip = { street: 0.92, semi: 1.12, slick: 1.35 }[t.tyre]
  const peak = Math.max(...run.map((p) => p.power))
  // axle ratio picked so sixth tops out near the speed the power can hold
  const vmax = Math.cbrt((peak * HP * 0.85) / (0.5 * 1.2 * area))
  const axle = clamp(((t.redline * Math.PI) / 30) * R / (vmax * 1.03) / ratios[5], 2.6, 5.4)
  const tq = (r: number) => { const i = clamp((r - 1500) / 100, 0, run.length - 1), k = Math.min(run.length - 2, Math.floor(i)); return run[k].torque + (run[k + 1].torque - run[k].torque) * (i - k) }
  let v = 0, x = 0, s = 0, g = 0, shift = 0, to100: number | null = null, quarter = 0, trap = 0, top = 0
  const dt = 0.005
  while (s < 120) {
    const ratio = ratios[g] * axle, rpm = Math.max((v / R) * ratio * (30 / Math.PI), g === 0 ? Math.min(4000, t.redline * 0.55) : 0)
    if (rpm >= t.redline * 0.985 && g < 5) { g++; shift = 0.18 }
    const drive = shift > 0 || rpm > t.redline ? 0 : (tq(rpm) * ratio * 0.85) / R
    shift -= dt
    const load = t.mass * 9.81 * 0.53
    let F = drive
    for (let i = 0; i < 3; i++) F = Math.min(drive, grip * (t.awd ? t.mass * 9.81 * 0.97 : load + (t.mass * 0.48 * (F / t.mass)) / 2.55))
    const a = (F - 0.5 * 1.2 * area * v * v - 0.013 * t.mass * 9.81) / t.mass
    v = Math.max(0, v + a * dt); x += v * dt; s += dt
    if (to100 === null && v >= 27.78) to100 = s
    if (!quarter && x >= 402.3) { quarter = s; trap = v * 3.6 }
    top = Math.max(top, v * 3.6)
    if (quarter && s > 30 && Math.abs(a) < 0.004 && shift <= 0) break
  }
  return { to100, quarter, trap, top }
}
