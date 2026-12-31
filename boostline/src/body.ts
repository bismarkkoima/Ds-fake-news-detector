import { G, PI, P3, Surface, at, box, clamp, curve, cyl, ellipse, lerp, merge, mirrorZ, outline, pair, panel, patch, plate, poly, range, smooth, tube, turned } from './geo'
import { Kit } from './kit'

/** Axle positions and wheel size every other system lines up with. Metres; x forward, y up, z to the car's right. */
export const CAR = { front: 1.28, rear: -1.27, axleY: 0.325, track: 0.765, archR: 0.372 }

export interface BodySpec {
  flare: number      // mm of extra arch width
  wing: 'none' | 'lip' | 'street' | 'gt'
  kit: 'stock' | 'street' | 'race'
  hood: 'smooth' | 'vented' | 'scoop'
  stripes: boolean
}

const FRONT = 2.22, REAR = 2.27, WIDE = 0.885
const shoulder = curve([[2.25, 0.585], [2.0, 0.665], [1.65, 0.745], [1.28, 0.795], [0.8, 0.825], [0.2, 0.845], [-0.5, 0.865], [-1.0, 0.905], [-1.35, 0.93], [-1.8, 0.925], [-2.3, 0.885]])
const crown = curve([[2.0, 0], [1.85, 0.022], [1.6, 0.05], [1.28, 0.074], [0.8, 0.095], [0, 0.09], [-1.4, 0.06], [-1.95, 0.036], [-2.17, 0]])
const roof = curve([[0.98, 0], [0.8, 0.075], [0.5, 0.185], [0.2, 0.282], [0, 0.322], [-0.3, 0.338], [-0.7, 0.312], [-1.1, 0.225], [-1.45, 0.118], [-1.72, 0.035], [-1.86, 0]])
const CAN0 = 0.98, CAN1 = -1.86

function plan(th: number): [number, number] {
  const c = Math.cos(th), s = Math.sin(th)
  const n = lerp(5.0, 3.1, smooth(-0.5, 0.6, c))
  const r = Math.pow(Math.abs(c) ** n + Math.abs(s) ** n, -1 / n)
  return [(c > 0 ? FRONT : REAR) * r * c, WIDE * r * s]
}
/** Angle around the car at which its side is at x. */
export function angleAt(x: number): number {
  let a = 0, b = PI
  for (let i = 0; i < 40; i++) {
    const m = (a + b) / 2
    if (plan(m)[0] > x) a = m
    else b = m
  }
  return (a + b) / 2
}
const sill = (x: number) => {
  let y = lerp(0.175, 0.2, smooth(1.5, 2.2, Math.abs(x)))
  for (const ax of [CAR.front, CAR.rear]) {
    const d = Math.abs(x - ax)
    if (d < CAR.archR) y = Math.max(y, CAR.axleY + Math.sqrt(CAR.archR ** 2 - d * d))
  }
  return y
}

export function surfaces(spec: BodySpec) {
  const R = 0.055
  /** Lower body: th runs around the car from the nose, v from the sill (0) to the shoulder (1) and over its rounded edge (to 1.3). */
  const side: Surface = (th, v) => {
    const [x0, z0] = plan(th)
    const S = shoulder(x0), B = Math.min(sill(x0), S - R - 0.02)
    const a = clamp((v - 1) / 0.3, 0, 1) * PI * 0.42
    const y = v <= 1 ? lerp(B, S - R, v) : S - R + R * Math.sin(a)
    const h = (y - 0.17) / (S - 0.17)
    const sx = Math.cos(th), sz = Math.sin(th)
    const nose = smooth(0.62, 0.95, sx), tail = smooth(0.62, 0.95, -sx)
    // door section: tucked sill, crease two thirds up, gentle lean in at the top
    let din = 0.05 * clamp(1 - h / 0.42, 0, 1) ** 2 + 0.05 * clamp((h - 0.62) / 0.38, 0, 1) ** 1.6 + 0.012 * Math.exp(-(((h - 0.5) / 0.09) ** 2))
    const dnose = 0.03 * clamp(1 - h / 0.25, 0, 1) ** 2 + 0.17 * clamp((h - 0.42) / 0.58, 0, 1) ** 1.7
    const dtail = 0.13 * clamp(1 - h / 0.5, 0, 1) ** 1.5 + 0.05 * clamp((h - 0.6) / 0.4, 0, 1) ** 1.5
    din = lerp(lerp(din, dnose, nose), dtail, tail) + R * (1 - Math.cos(a))
    let flare = 0
    for (const ax of [CAR.front, CAR.rear]) {
      const d = Math.hypot(x0 - ax, y - CAR.axleY)
      flare += (0.03 + spec.flare / 1000) * Math.exp(-((Math.max(0, d - CAR.archR) / 0.13) ** 2)) * smooth(0.18, 0.4, y)
    }
    const L = Math.hypot(x0 / FRONT ** 2, z0 / WIDE ** 2) || 1
    const nx = lerp(0, x0 / FRONT ** 2 / L, Math.max(nose, tail)), nz = Math.sign(z0) * Math.sqrt(1 - nx * nx)
    return [x0 - nx * din, y, z0 - (Math.abs(z0) < 0.02 ? 0 : nz * din) + Math.sign(z0) * flare * (1 - Math.max(nose, tail))]
  }
  /** Hood, deck and window sills: s = -1 left edge, 0 centre, 1 right edge. */
  const top: Surface = (th, s) => {
    const e = side(Math.abs(th), 1.3)
    const z = e[2] * s
    let y = e[1] + crown(e[0]) * (1 - Math.abs(s) ** 2.4)
    // two raised lines along the hood
    y += 0.012 * Math.exp(-(((Math.abs(z) - 0.36) / 0.07) ** 2)) * smooth(0.7, 1.1, e[0]) * (1 - smooth(1.7, 2.05, e[0]))
    // leading edge of the hood curves back towards the corners
    return [e[0], y, z]
  }
  /** Cabin: u = x along the car, p = 0 right window sill, PI/2 centre line, PI left sill. */
  const cabin: Surface = (x, p) => {
    const c = Math.cos(p), s = Math.sin(p)
    const n = 2.9
    const r = Math.pow(Math.abs(c) ** n + Math.abs(s) ** n, -1 / n)
    const h = r * s
    const th = angleAt(x)
    const wide = 0.94 * (1 - 0.2 * smooth(-0.6, -1.9, x))
    const k = r * c * wide * (1 - 0.27 * h)
    const b = top(th, k)
    const ends = smooth(0.1, 0.95, x)
    return [x - 0.2 * k * k * ends + 0.12 * k * k * smooth(-0.9, -1.8, x), b[1] - 0.004 + roof(x) * h, b[2]]
  }
  return { side, top, cabin }
}

export function buildBody(kit: Kit, spec: BodySpec, hi: number) {
  const { side, top, cabin } = surfaces(spec)
  const N = (n: number) => Math.max(4, Math.round(n * hi))
  const A = angleAt, gap = 0.0035
  const vs = (a: number, b: number, n: number) => range(a, b, N(n))
  /** Stations around the car between two x positions, packed around the wheel arch so its edge stays round. */
  const stations = (x0: number, x1: number, n: number) => {
    const xs = range(x0, x1, N(n))
    for (const ax of [CAR.front, CAR.rear])
      if (ax < x0 && ax > x1) {
        const inside = range(0, PI, N(26)).map((a) => ax + CAR.archR * 0.99999 * Math.cos(a))
        return [...range(x0, inside[0], N(5)).slice(0, -1), ...inside, ...range(inside[inside.length - 1], x1, N(5)).slice(1)].filter((x) => x <= x0 && x >= x1).map(A)
      }
    return xs.map(A)
  }
  const cowl = 0.93, doorF = 0.6, doorR = -0.62, bumpF = 1.72, bumpR = -1.72, deck = -1.78
  const LIP = 0.014
  const both = (g: G) => [g, mirrorZ(g)]
  const upper = [1.02, 1.08, 1.15, 1.22, 1.3]

  // ---- panels
  const af = A(bumpF), ar = A(bumpR)
  const noseTop = 0.8
  kit.add('bumper-f', 'Front bumper', 'body', 'Shapes the airflow into the radiator and intercooler, and crushes first in a small knock.', [0.75, 0, 0],
    [panel(side, range(-af + gap, af - gap, N(56)), vs(0, noseTop, 13), LIP, -1), 'paint'])
  kit.add('nose', 'Nose panel', 'body', 'Joins the bumper, headlamps and hood.', [0.6, 0.15, 0],
    [panel(side, range(-af + gap, af - gap, N(56)), [...vs(noseTop + 0.015, 1, 4), ...upper], LIP, -1), 'paint'],
    [panel(top, [0.002, 0.08, 0.17, ...range(0.26, A(2.03), N(5))], range(-1, 1, N(24)), 0), 'paint'])
  const fender = merge([panel(side, stations(bumpF - gap, doorF + gap, 20), [...vs(0, 1, 12), ...upper], LIP, -1),
    panel(top, range(A(2.02), A(doorF + gap), N(26)), range(0.936, 1, 3), 0)])
  const [fr, fl] = both(fender)
  // dark strips behind the panel gaps, so no light shows through
  const seam = (x: number) => panel((u, v) => { const p = side(A(x + u), v); return [p[0] - (Math.abs(x) > 1 ? Math.sign(x) * 0.004 : 0), p[1], p[2] - 0.014] }, range(0.022, -0.022, 2), [...vs(0.02, 1, 10), ...upper], 0)
  const [sfr, sfl] = both(merge([seam(bumpF), seam(doorF)])), [sqr, sql] = both(merge([seam(bumpR), seam(doorR)]))
  kit.add('fender-r', 'Right front fender', 'body', 'Covers the front wheel. Bolts on, so it can be swapped after a knock.', [0.15, 0.05, 0.6], [fr, 'paint'], [sfr, 'black'])
  kit.add('fender-l', 'Left front fender', 'body', 'Covers the front wheel. Bolts on, so it can be swapped after a knock.', [0.15, 0.05, -0.6], [fl, 'paint'], [sfl, 'black'])
  const doorTh = stations(doorF - gap, doorR + gap, 26)
  const door = merge([panel(side, doorTh, [...vs(0.1, 1, 15), ...upper], 0.05, -1), panel(top, doorTh, range(0.935, 1, 3), 0)])
  const mirror = merge([
    turned([[0, 0.055], [0.045, 0.045], [0.066, 0.01], [0.07, -0.035], [0.066, -0.04], [0, -0.04]], 'x', N(20)).scale(1, 0.78, 1.25).translate(0.42, 0.98, 0.94),
    tube([[0.42, 0.935, 0.8], [0.43, 0.945, 0.86], [0.42, 0.965, 0.92]], 0.016, 8, 8)])
  const handle = patch(side, outline([[A(-0.38), 0.75], [A(-0.52), 0.75], [A(-0.52), 0.82], [A(-0.38), 0.82]], 28, 0.3), 0.012, -1, 3)
  const glassR = turned([[0, 0], [0.06, 0]], 'x', 20).scale(1, 0.76, 1.22).translate(0.379, 0.98, 0.94)
  for (const [s, n, k] of [[1, 'Right', 'r'], [-1, 'Left', 'l']] as const) {
    const f = (g: G) => (s > 0 ? g : mirrorZ(g))
    kit.add('door-' + k, n + ' door', 'body', 'Holds the window, lock and a steel bar that protects you in a side impact.', [0, 0.05, 0.85 * s], [f(door), 'paint'], [f(handle), 'trim'])
    kit.add('mirror-' + k, n + ' mirror', 'body', 'Lets the driver see behind and beside the car.', [0.1, 0.1, 1.05 * s], [f(mirror), 'paint'], [f(glassR), 'chrome'])
  }
  const quarter = merge([panel(side, stations(doorR - gap, bumpR + gap, 20), [...vs(0, 1, 13), ...upper], LIP, -1),
    panel(top, range(A(doorR - gap), A(deck), N(16)), range(0.74, 1, N(4)), 0)])
  const [qr, ql] = both(quarter)
  const qi = 'The rear side of the body. Welded to the shell, so it carries load as well as looking good.'
  kit.add('quarter-r', 'Right rear quarter', 'body', qi, [-0.15, 0.05, 0.6], [qr, 'paint'], [sqr, 'black'])
  kit.add('quarter-l', 'Left rear quarter', 'body', qi, [-0.15, 0.05, -0.6], [ql, 'paint'], [sql, 'black'])
  const split = 0.58
  kit.add('bumper-r', 'Rear bumper', 'body', 'Covers the crash beam and frames the exhaust and diffuser.', [-0.75, 0, 0],
    [panel(side, range(ar + gap, 2 * PI - ar - gap, N(50)), vs(0, split, 9), LIP, -1), 'paint'])
  kit.add('tail', 'Tail panel', 'body', 'Carries the tail lamps and number plate.', [-0.6, 0.12, 0],
    [panel(side, range(ar + gap, 2 * PI - ar - gap, N(50)), [...vs(split + 0.015, 1, 7), ...upper], LIP, -1), 'paint'],
    [panel(top, range(A(-2.05), PI - 0.0001, N(7)), range(-1, 1, N(24)), 0), 'paint'])

  const hoodTh = range(A(2.025), A(cowl - 0.02), N(26))
  const hoodParts: [G, 'paint' | 'black' | 'trim'][] = [[panel(top, hoodTh, range(-0.93, 0.93, N(30)), 0.02, 1), 'paint']]
  if (spec.hood === 'vented')
    for (const s of [1, -1]) for (let i = 0; i < 4; i++) {
      const x = 1.5 - i * 0.1
      hoodParts.push([patch(top, outline([[A(x), 0.2 * s], [A(x - 0.02), 0.52 * s], [A(x - 0.06), 0.52 * s], [A(x - 0.04), 0.2 * s]], 28, 0.2), 0.004, s > 0 ? 1 : 1, 2), 'black'])
    }
  if (spec.hood === 'scoop') {
    const sc = panel((u, v) => {
      const x = lerp(1.55, 1.02, u), h = 0.075 * Math.sin(Math.min(1, u * 5) * PI / 2) * (1 - smooth(0.45, 1, u)) * (1 - Math.abs(v) ** 4)
      const b = top(A(x), v * 0.26)
      return [b[0], b[1] + 0.002 + h, b[2]]
    }, range(0.12, 1, N(14)), range(-1, 1, N(16)))
    hoodParts.push([sc, 'paint'], [patch(top, outline([[A(1.5), -0.2], [A(1.5), 0.2], [A(1.4), 0.22], [A(1.4), -0.22]], 24, 0.2), 0.02, 1, 3), 'black'])
  }
  kit.add('hood', 'Hood', 'body', 'Covers the engine bay. Vents let hot air out; a scoop feeds cool air in.', [0.25, 0.7, 0], ...hoodParts)
  kit.add('deck', 'Rear deck', 'body', 'The strip behind the rear window. The wing bolts here.', [-0.35, 0.5, 0],
    [panel(top, range(A(deck + 0.0), A(-2.045), N(8)), range(-1, 1, N(30)), LIP, 1), 'paint'])

  // ---- cabin
  const lo = 0.02, rail0 = 0.6, rail1 = 0.76, ws = 0.13, bk = -0.72
  const cx = range(CAN0 - 0.05, CAN1 + 0.04, N(56))
  const rails = panel(cabin, cx, range(rail0, rail1, 4), 0)
  const sills = panel(cabin, cx, [0, lo, 0.05], 0)
  const bPillar = panel(cabin, range(-0.5, -0.6, 3), range(lo, rail0, N(9)), 0.012, 1)
  const cPillar = panel(cabin, range(-1.18, CAN1 + 0.05, N(10)), range(lo, rail0, N(9)), 0)
  const aPillar = panel(cabin, range(CAN0 - 0.05, 0.62, N(5)), range(lo, rail0, N(9)), 0)
  kit.add('roof', 'Roof and pillars', 'body', 'The cage of steel around the cabin. The pillars hold the roof up in a rollover.', [0, 0.95, 0],
    [[pair(merge([rails, sills, bPillar, cPillar, aPillar])), panel(cabin, range(ws, bk, N(18)), range(rail1, PI - rail1, N(26)), LIP, 1)], 'paint'],
    [panel(cabin, range(ws + 0.02, ws + 0.002, 1), range(rail1, PI - rail1, N(26)), 0), 'black'])
  kit.add('cowl', 'Cowl', 'body', 'The black strip below the windshield. Rain drains here and the cabin draws fresh air from it.', [0.2, 0.55, 0],
    [panel(top, range(A(cowl - 0.024), A(0.62), N(6)), range(-0.995, 0.995, N(26)), 0), 'black'])
  kit.add('windshield', 'Windshield', 'glass', 'Laminated glass: two layers with plastic between, so it cracks but does not shatter.', [0.45, 0.85, 0],
    [panel(cabin, range(CAN0 - 0.045, ws + 0.02, N(16)), range(rail1, PI - rail1, N(26)), 0), 'glass'],
    [[...[0.32, -0.28].map((z) => { // wipers rest along the bottom edge of the glass
      const p = (x: number, k: number): P3 => { const q = cabin(x, k); return [q[0] + 0.004, q[1] + 0.012, q[2]] }
      const a = z > 0 ? 1.05 : 1.65
      return merge([tube([p(0.9, a), p(0.86, a + 0.25), p(0.84, a + 0.5)], 0.006, 12, 6), tube([p(0.86, a + 0.02), p(0.83, a + 0.32), p(0.825, a + 0.62)], 0.004, 14, 5)])
    })], 'black'])
  kit.add('rear-glass', 'Rear window', 'glass', 'Tempered glass with thin heating wires that clear fog.', [-0.45, 0.8, 0],
    [panel(cabin, range(bk - 0.004, CAN1 + 0.1, N(18)), range(rail1, PI - rail1, N(26)), 0), 'glass'])
  const win = panel(cabin, range(0.612, -0.494, N(18)), range(lo + 0.01, rail0 - 0.004, N(9)), 0)
  const qwin = panel(cabin, range(-0.606, -1.172, N(9)), range(lo + 0.01, rail0 - 0.004, N(9)), 0)
  const [wr, wl] = both(merge([win, qwin]))
  kit.add('window-r', 'Right side windows', 'glass', 'Tempered glass that breaks into small blunt pieces.', [0, 0.45, 0.95], [wr, 'glass'])
  kit.add('window-l', 'Left side windows', 'glass', 'Tempered glass that breaks into small blunt pieces.', [0, 0.45, -0.95], [wl, 'glass'])

  // ---- lamps: swept ovals on the front corners, round pairs at the back
  const lampShape = outline([[0.36, 0.8], [0.5, 0.75], [0.66, 0.78], [0.765, 0.92], [0.7, 1.08], [0.52, 1.1], [0.38, 1.0]], 44, 0.5)
  const lampBack = patch(side, lampShape, 0.004, -1, 6)
  const ring = (u: number, v: number, r: number, lift: number) => patch(side, ellipse(u, v, r * 0.42, r * 1.95, 26), lift, -1, 4)
  const lampRings = merge([ring(0.63, 0.92, 0.12, 0.009), ring(0.5, 0.92, 0.105, 0.009)])
  const lampCore = merge([ring(0.63, 0.92, 0.07, 0.015), ring(0.5, 0.92, 0.06, 0.015)])
  for (const [s, n, k] of [[1, 'Right', 'r'], [-1, 'Left', 'l']] as const) {
    const f = (g: G) => (s > 0 ? g : mirrorZ(g))
    kit.add('headlamp-' + k, n + ' headlamp', 'glass', 'Low beam and high beam side by side, each with its own reflector.', [0.85, 0.12, 0.35 * s],
      [f(lampBack), 'black'], [f(lampRings), 'chrome'], [f(lampCore), 'lens'])
    const tail = (u: number, r: number, lift: number) => patch(side, ellipse(PI - u, 0.83, r * 0.42, r * 1.75, 26), lift, -1, 4)
    kit.add('taillamp-' + k, n + ' tail lamp', 'glass', 'Brake, tail and turn lights in one unit.', [-0.85, 0.08, 0.35 * s],
      [f(patch(side, outline([[PI - 0.33, 0.68], [PI - 0.74, 0.68], [PI - 0.78, 0.83], [PI - 0.73, 0.98], [PI - 0.33, 0.98], [PI - 0.29, 0.83]], 44, 0.35), 0.003, -1, 5)), 'black'],
      [[f(tail(0.42, 0.095, 0.009)), f(tail(0.535, 0.095, 0.009))], 'redlens'], [f(tail(0.65, 0.095, 0.009)), 'amber'])
    kit.add('indicator-' + k, n + ' turn signal', 'glass', 'Flashes to show which way you are turning.', [0.9, -0.05, 0.4 * s],
      [f(patch(side, outline([[0.55, 0.56], [0.78, 0.56], [0.8, 0.63], [0.56, 0.64]], 28, 0.3), 0.005, -1, 3)), 'amber'])
  }

  // ---- openings and kit
  const mouth: [number, number][] = spec.kit === 'stock' ? [[-0.3, 0.12], [0.3, 0.12], [0.32, 0.3], [0.28, 0.42], [-0.28, 0.42], [-0.32, 0.3]]
    : [[-0.37, 0.09], [0.37, 0.09], [0.4, 0.3], [0.35, 0.5], [-0.35, 0.5], [-0.4, 0.3]]
  const ducts = pair(patch(side, outline([[0.47, 0.12], [0.7, 0.14], [0.74, 0.3], [0.66, 0.42], [0.47, 0.42]], 32, 0.35), 0.003, -1, 4))
  const slats = [0.18, 0.26, 0.34].map((v) => panel((u, k) => { const p = side(u, v + k * 0.018); return [p[0] + 0.007, p[1], p[2]] }, range(-0.33, 0.33, N(20)), [0, 0.5, 1]))
  kit.add('grille', 'Front grille', 'body', 'Lets air through to the intercooler and radiator, and keeps stones out.', [0.95, -0.05, 0],
    [[patch(side, outline(mouth, 60, 0.35), 0.003, -1, 6), ducts], 'black'], [slats, 'trim'],
    [patch(side, outline([[-0.16, 0.62], [0.16, 0.62], [0.16, 0.7], [-0.16, 0.7]], 30, 0.2), 0.004, -1, 3), 'black'])
  kit.add('plate-r', 'Number plate', 'body', 'Shows the build name on this car.', [-0.95, 0, 0],
    [patch(side, [[PI - 0.13, 0.63], [PI + 0.13, 0.63], [PI + 0.13, 0.8], [PI - 0.13, 0.8]].map((p) => p as [number, number]), 0.007, -1, 2), 'white'])
  if (spec.kit !== 'stock') {
    const out = spec.kit === 'race' ? 0.085 : 0.045
    const lipF = panel((u, v) => {
      const p = side(u, 0), k = v < 0.5 ? v * 2 : 1, d = v < 0.5 ? 0 : (v - 0.5) * 2
      const f = Math.max(0.15, Math.cos(u)) * out * k
      return [p[0] + f - (v < 0.02 ? 0.03 : 0), p[1] - 0.012 - 0.028 * d - 0.015 * k, p[2] + Math.sin(u) * out * 0.4 * k]
    }, range(-af + 0.01, af - 0.01, N(50)), [0, 0.25, 0.5, 0.75, 1])
    kit.add('splitter', 'Front splitter', 'body', 'Keeps fast air above the car and slow air out from under it, which presses the nose down.', [0.7, -0.3, 0], [lipF, 'black'])
    const skirt = panel((u, v) => {
      const x = lerp(CAR.front - CAR.archR - 0.02, CAR.rear + CAR.archR + 0.02, u), p = side(A(x), 0.12)
      const e = 1 + 0.5 * Math.cos(u * 2 * PI) ** 2
      const prof: [number, number][] = [[0, 0], [0.026, -0.03], [0.03, -0.075], [0.005, -0.09]]
      const i = Math.min(2, Math.floor(v)), f = v - i
      return [x, p[1] + lerp(prof[i][1], prof[i + 1][1], f), p[2] + 0.004 + lerp(prof[i][0], prof[i + 1][0], f) * e]
    }, range(0, 1, N(30)), range(0, 3, 9))
    kit.add('skirts', 'Side skirts', 'body', 'Seal the gap between car and road so air cannot slip under from the sides.', [0, -0.35, 0], [pair(skirt), spec.kit === 'race' ? 'black' : 'paint'])
    const fins = [-0.36, -0.18, 0, 0.18, 0.36].map((z) => at(plate(poly([[0, 0], [0.3, 0.02], [0.3, -0.035], [0.02, -0.05]]), 0.008), -2.2, 0.2, z))
    kit.add('diffuser', 'Rear diffuser', 'body', 'Slows the air leaving from under the car, which pulls the back end down.', [-0.6, -0.35, 0],
      [[...fins, at(box(0.34, 0.01, 0.95), -2.04, 0.205, 0, 0, 0, -0.08)], 'black'])
  }
  if (spec.kit === 'race') {
    const can = pair(merge([0.24, 0.33].map((y, i) => at(plate(poly([[0, 0], [0.17, 0.05], [0.16, 0.075], [-0.01, 0.012]]), 0.075 - i * 0.015, 0.002), 1.9, y, 0.79, 0.12, 0.5))))
    kit.add('canards', 'Canards', 'body', 'Small corner fins that add grip at the front.', [0.6, 0, 0], [can, 'black'])
  }
  // ---- wing
  if (spec.wing !== 'none') {
    const foil = (chord: number, thick: number) => {
      const pts: [number, number][] = []
      for (const t of range(0, 1, 14)) pts.push([-t * chord, thick * 2.6 * (Math.sqrt(t) - t) * 0.55 + 0.1 * chord * t * t])
      for (const t of range(1, 0, 14).slice(1, -1)) pts.push([-t * chord, -thick * 1.4 * (Math.sqrt(t) - t) + 0.1 * chord * t * t])
      return poly(pts)
    }
    const slice = (chord: number, thick: number, span: number) => merge(range(0, 1, 13).map((t) => at(plate(foil(chord, thick), span / 14), 0, 0, lerp(-span / 2, span / 2, (t * 13 + 0.5) / 14))))
    const deckY = top(A(-1.92), 0.55)[1]
    if (spec.wing === 'lip')
      kit.add('wing', 'Lip spoiler', 'body', 'A small edge that breaks the airflow cleanly off the tail.', [-0.5, 0.75, 0],
        [panel((u, v) => { const b = top(A(-2.0 - 0.13 * v), u); return [b[0] - 0.06 * v, b[1] + 0.002 + 0.055 * v * v * (1 - 0.6 * Math.abs(u) ** 4), b[2]] }, range(-0.95, 0.95, N(36)), range(0, 1, 6)), 'paint'])
    else {
      const gt = spec.wing === 'gt', h = gt ? 0.33 : 0.21, span = gt ? 1.62 : 1.42, ch = gt ? 0.29 : 0.24, x = -1.88
      const stand = (z: number) => at(plate(poly([[0.05, -0.02], [-0.13, -0.02], [-0.2, h - 0.01], [-0.06, h + 0.005]]), 0.012, 0.002), x, deckY, z)
      const end = (s: number) => at(plate(poly([[0.03, -0.045], [-ch - 0.01, -0.05], [-ch - 0.05, 0.055], [0.0, 0.035]]), 0.012, 0.002), x - 0.02, deckY + h, (s * span) / 2)
      kit.add('wing', gt ? 'GT wing' : 'Street wing', 'body', 'An upside-down aircraft wing: the faster you go, the harder it presses the rear tyres into the road.', [-0.45, 0.95, 0],
        [[at(slice(ch, 0.05, span), x - 0.02, deckY + h, 0, 0, 0, -0.08), end(1), end(-1)], gt ? 'trim' : 'paint'], [[stand(0.42), stand(-0.42)], gt ? 'alu' : 'paint'])
    }
  }
  if (spec.stripes) {
    // an original slash graphic: three blades that sweep back and thin out
    const blade = (x0: number, x1: number, v0: number, v1: number, w: number) => {
      const topE: [number, number][] = [], low: [number, number][] = []
      for (const t of range(0, 1, 30)) {
        const x = lerp(x0, x1, t), v = lerp(v0, v1, t) + 0.05 * Math.sin(t * PI), k = w * Math.sin(Math.min(1, t * 1.1 + 0.02) * PI) ** 0.7
        topE.push([x, v + k]); low.push([x, v - k * 0.55])
      }
      return panel((t, k) => {
        const i = clamp(Math.round(t), 0, 30)
        const p: Surface = (a, b) => side(A(a), b)
        const u = topE[i][0], v = lerp(low[i][1], topE[i][1], k)
        const q = p(u, v)
        return [q[0], q[1], q[2] + 0.0035]
      }, range(0, 30, 30), [0, 0.33, 0.66, 1])
    }
    const g = pair(merge([blade(0.8, -0.8, 0.42, 0.62, 0.085), blade(0.5, -0.72, 0.24, 0.42, 0.05), blade(0.2, -0.82, 0.66, 0.84, 0.035)]))
    kit.add('stripes', 'Side graphics', 'body', 'Vinyl wrap cut to shape. It adds nothing but attitude.', [0, 0.05, 0], [g, 'paint2'])
  }
  // ---- structure underneath
  const liner = (x: number) => pair(at(turned([[CAR.archR + 0.004, -0.15], [CAR.archR + 0.004, 0.1], [0.05, 0.1]].reverse() as any, 'z', 36), x, CAR.axleY, 0.72, PI))
  const liners = merge([CAR.front, CAR.rear].map((x) => liner(x)))
  // keep only the part of the liner above the road line
  const pos = liners.attributes.position, keep: number[] = []
  for (let i = 0; i < pos.count; i += 3) if (Math.min(pos.getY(i), pos.getY(i + 1), pos.getY(i + 2)) > CAR.axleY - 0.14) keep.push(i, i + 1, i + 2)
  liners.setIndex(keep)
  kit.add('liners', 'Wheel arch liners', 'body', 'Stop mud and stones from the tyres hitting the engine bay and body.', [0, -0.15, 0], [liners, 'black'])
  const rail = tube([[1.95, 0.36, 0.47], [1.3, 0.4, 0.42], [0.8, 0.24, 0.42], [-0.6, 0.22, 0.45], [-1.2, 0.4, 0.42], [-2.05, 0.4, 0.42]], 0.032, N(40), 4)
  kit.add('chassis', 'Floor and frame rails', 'body', 'The backbone of the car. Everything else bolts to it.', [0, -0.55, 0],
    [[pair(rail), at(box(0.06, 0.09, 0.96), 1.98, 0.4, 0), at(box(0.06, 0.09, 1.1), -2.06, 0.42, 0)], 'steel'],
    [[at(box(1.75, 0.012, 0.62), -0.18, 0.2, 0.48), at(box(1.75, 0.012, 0.62), -0.18, 0.2, -0.48), at(box(1.6, 0.012, 0.36, 0.005), -0.1, 0.33, 0), at(box(1.6, 0.13, 0.012), -0.1, 0.265, 0.18), at(box(1.6, 0.13, 0.012), -0.1, 0.265, -0.18),
      at(box(0.012, 0.52, 1.3), 0.73, 0.55, 0), at(box(0.85, 0.012, 1.0), -1.63, 0.52, 0), at(box(0.45, 0.012, 0.9), -1.1, 0.45, 0, 0, 0, -0.32)], 'black'])
  void cyl
  return { cowl }
}
