import { G, PI, P3, Surface, at, box, clamp, curve, cyl, ellipse, lerp, merge, mirrorZ, normalAt, outline, pair, panel, patch, plate, poly, range, smooth, tube, turned } from './geo'
import { Kit, Mat } from './kit'
import { COUPE, CarShape, Sheet, fitter } from './shape'
import { CABIN, Shell, Skin, bare, bulgeOf, morphOf, shell as shellOf, skinParts, skinSurfaces, sloping } from './skin'
import * as THREE from 'three'

/** The reference coupe every system under the skin is drawn for; car.ts then fits them to the chosen car. */
export const CAR = { front: 1.28, rear: -1.27, axleY: 0.325, track: 0.765 }

export interface BodySpec {
  flare: number; bolt: boolean; fenderVents: boolean
  wing: 'none' | 'lip' | 'duck' | 'street' | 'gt' | 'swan'; wingCarbon: boolean
  bumper: 'stock' | 'open' | 'mesh'; splitter: Level; skirts: Level; diffuser: Level; canards: boolean
  hood: 'smooth' | 'vented' | 'scoop' | 'cowl'; hoodCarbon: boolean; pins: boolean
  roof: 'none' | 'scoop' | 'fins' | 'rack' | 'rails'; roofCarbon: boolean; louvers: boolean
  heads: 'twin' | 'led' | 'round'; tails: 'round' | 'bar'; fogs: boolean
  steps: 'none' | 'board' | 'slider'; bar: 'none' | 'bull' | 'winch'; snorkel: boolean; lightbar: boolean; flaps: boolean
  mirrors: 'stock' | 'race'; graphics: 'none' | 'blades' | 'racing'; hook: boolean
}
type Level = 'none' | 'street' | 'race'

// set from the car file at the start of every build
let C: CarShape = COUPE, FRONT = 0, REAR = 0, WIDE = 0, CAN0 = 0, CAN1 = 0
let shoulder = curve(COUPE.shoulder), crown = curve(COUPE.crown), roof = curve(COUPE.roof)
let AX = { front: 0, rear: 0, axleY: 0, archR: 0 }
function use(c: CarShape) {
  C = c; FRONT = c.front; REAR = c.rear; WIDE = c.width / 2
  shoulder = curve(c.shoulder); crown = curve(c.crown); roof = curve(c.roof)
  CAN0 = Math.max(...c.roof.map((p) => p[0])); CAN1 = Math.min(...c.roof.map((p) => p[0]))
  const corner = (list: [number, number][], far: number) => {
    if (list.length < 3) return null
    // a smooth line through the points and their mirror images, looked up by angle
    const half = [...list].sort((a, b) => a[1] - b[1]).filter(([, z]) => z > 0.02), all = [...half.map(([x, z]) => [x, -z]).reverse(), [far, 0], ...half].map(([x, z]) => new THREE.Vector3(x / far, 0, z / WIDE))
    const line = new THREE.CatmullRomCurve3(all, false, 'centripetal').getPoints(900).slice(450).map((v) => [Math.atan2(v.z, v.x), Math.hypot(v.x, v.z)]).filter((q, k, l) => !k || q[0] > l[k - 1][0])
    // from the last point the side runs dead straight to the middle of the car
    const [ex, ez] = half.at(-1)!, x1 = ex / far, z1 = ez / WIDE
    for (let k = 1; k <= 60; k++) { const x = x1 * (1 - k / 60), z = lerp(z1, 1, k / 60); line.push([Math.atan2(z, x), Math.hypot(x, z)]) }
    return (a: number) => { let lo = 0, hi = line.length - 1; if (a <= line[0][0]) return line[0][1]; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (line[m][0] > a) hi = m; else lo = m } return lerp(line[lo][1], line[hi][1], clamp((a - line[lo][0]) / (line[hi][0] - line[lo][0] || 1), 0, 1)) }
  }
  planR = corner(c.plan.filter(([x]) => x > 0), FRONT); planB = corner(c.plan.filter(([x]) => x < 0).map(([x, z]) => [-x, z] as [number, number]), REAR)
  stern = c.tailProfile.length > 1 ? curve(c.tailProfile) : null
  jut = c.noseProfile.length > 1 ? curve(c.noseProfile) : null
  AX = { front: c.axleF, rear: c.axleR, axleY: c.tyre, archR: c.arch }
}
use(COUPE)

let drawnPlan: ((th: number) => [number, number]) | null = null // set for a measured body
let planR: ((a: number) => number) | null = null, planB: ((a: number) => number) | null = null, jut: ((y: number) => number) | null = null, stern: ((y: number) => number) | null = null
function plan(th: number): [number, number] {
  if (drawnPlan) return drawnPlan(th)
  const c = Math.cos(th), s = Math.sin(th)
  if (planB && c < 0) { const r = planB(PI - Math.abs(Math.atan2(s, c))); return [REAR * r * c, WIDE * r * s] }
  if (planR && c > 0) { const r = planR(Math.abs(Math.atan2(s, c))); return [FRONT * r * c, WIDE * r * s] }
  const n = lerp(C.tailSquare, C.noseSquare, smooth(-0.5, 0.6, c))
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
const sill = (x: number) => sillOf(C, AX, x)
const sillOf = (C: CarShape, AX: { front: number; rear: number; axleY: number; archR: number }, x: number) => {
  let y = x > 0 ? lerp(C.sill, C.sillF, smooth(AX.front + AX.archR * 0.6, AX.front + AX.archR + 0.04, x)) : lerp(C.sill, C.sillR, smooth(-AX.rear + AX.archR * 0.6, -AX.rear + AX.archR + 0.04, -x))
  for (const ax of [AX.front, AX.rear]) {
    const d = Math.abs(x - ax)
    if (d < AX.archR) y = Math.max(y, AX.axleY + Math.sqrt(AX.archR ** 2 - d * d))
  }
  return y
}

/** Where the raised middle of the hood starts to fall and where it ends, as fractions of the half width. */
const DOME = [0.56, 0.62]
const creaseY = (x: number) => lerp(C.sill, shoulder(x), C.line)

const bulgeFor = ({ from }: Skin, mm: number) => bulgeOf([from.axleF, from.axleR], from.tyre, from.arch, mm)
export function surfaces(spec: BodySpec, car: CarShape = COUPE) {
  use(car); drawnPlan = null
  if (car.skin) {
    const { from } = car.skin, was = { ...car, ...from }, ax = { front: from.axleF, rear: from.axleR, axleY: from.tyre, archR: from.arch }
    const made = skinSurfaces(car.skin, { front: from.front, rear: from.rear, wide: from.width / 2, sill: (x) => sillOf(was, ax, x), belt: curve(from.shoulder), edge: C.edge, cowl: C.cowl, rail0: C.glassTop, rail1: C.glassEdge, bulge: bulgeFor(car.skin, spec.flare), move: morphOf(from, car) })
    drawnPlan = made.plan
    return { side: made.side, top: made.top, cabin: made.cabin }
  }
  const R = C.edge, seam = (creaseY(0) - C.sill) / (shoulder(0) - R - C.sill)
  /** Lower body: th runs around the car from the nose, v from the sill (0) to the shoulder (1) and over its rounded edge (to 1.3). */
  const side: Surface = (th, v) => {
    const [x0, z0] = plan(th)
    const S = shoulder(x0), B = Math.min(sill(x0), S - R - 0.02)
    const a = clamp((v - 1) / 0.3, 0, 1) * PI * 0.42
    const sx = Math.cos(th), sz = Math.sin(th)
    const nose = jut ? smooth(FRONT - 0.55, FRONT - 0.3, x0) : smooth(0.62, 0.95, sx), tail = stern ? smooth(REAR - 0.5, REAR - 0.25, -x0) : smooth(0.62, 0.95, -sx)
    // rows of the mesh follow the crease, so it stays a clean sharp line even where the wheel arch cuts in
    const C0 = clamp(creaseY(x0), B + 0.01, S - R - 0.01), even = lerp(B, S - R, v), kept = v < seam ? lerp(B, C0, v / seam) : lerp(C0, S - R, (v - seam) / (1 - seam))
    const y = v <= 1 ? lerp(kept, even, Math.max(nose, tail)) : S - R + R * Math.sin(a)
    const h = Math.max(0, (y - C.sill) / (S - C.sill)), hc = (C0 - C.sill) / (S - C.sill)
    // door section: tucked sill, crease two thirds up, gentle lean in at the top
    // flat below the crease with a slight hollow, then folding inwards above it
    let din = 0.05 * clamp(1 - h / 0.24, 0, 1) ** 2 + (C.layered ? 0.04 * smooth(0.45, 1.05, h) ** 1.5 : h < hc ? 0.02 * smooth(0.15, 0.5, h / hc) * Math.min(1, (1 - h / hc) * 2.2) + C.crease * 0.6 * (1 - h / hc) : (0.034 * (h - hc)) / (1.0001 - hc))
    const dnose = jut ? -jut(y) : 0.03 * clamp(1 - h / 0.25, 0, 1) ** 2 + C.noseRake * clamp((h - 0.42) / 0.58, 0, 1) ** 1.7
    const dtail = stern ? -stern(y) : C.tailRake * clamp(1 - h / 0.5, 0, 1) ** 1.5 + 0.05 * clamp((h - 0.6) / 0.4, 0, 1) ** 1.5
    din = lerp(lerp(din, dnose, nose), dtail, tail) + R * (1 - Math.cos(a))
    let flare = 0
    for (const ax of [AX.front, AX.rear]) {
      const d = Math.hypot(x0 - ax, y - AX.axleY)
      flare += (0.008 + (spec.flare * 0.7) / 1000) * Math.exp(-((Math.max(0, d - AX.archR) / 0.17) ** 2)) * smooth(0.18, 0.4, y)
    }
    const L = Math.hypot(x0 / FRONT ** 2, z0 / WIDE ** 2) || 1
    let gx = x0 / FRONT ** 2 / L
    if ((sx > 0 && planR) || (sx < 0 && planB)) { const [ax, az] = plan(th - 0.004), [bx, bz] = plan(th + 0.004), l = Math.hypot(bx - ax, bz - az) || 1; gx = Math.sign(sx) * clamp(Math.abs(bz - az) / l, 0, 1) }
    const nx = lerp(0, gx, Math.max(nose, tail)), nz = Math.sign(z0) * Math.sqrt(Math.max(0, 1 - nx * nx))
    return [x0 - nx * din, y, z0 - (Math.abs(z0) < 0.02 ? 0 : nz * din) + Math.sign(z0) * flare * (1 - Math.max(nose, tail))]
  }
  /** Hood, deck and window sills: s = -1 left edge, 0 centre, 1 right edge. */
  const top: Surface = (th, s) => {
    const e = side(Math.abs(th), 1.3)
    const z = e[2] * s
    let y = e[1] + crown(e[0]) * (1 - Math.abs(s) ** 2.4)
    // two raised lines along the hood
    y += 0.016 * clamp((DOME[1] - Math.abs(s)) / (DOME[1] - DOME[0]), 0, 1) * smooth(C.cowl - 0.23, C.cowl + 0.17, e[0]) * (1 - smooth(FRONT - 0.52, FRONT - 0.17, e[0]))
    // leading edge of the hood curves back towards the corners
    return [e[0], y, z]
  }
  /** Cabin: u = x along the car, p = 0 right window sill, PI/2 centre line, PI left sill. */
  const cabin: Surface = (x, p) => {
    const c = Math.cos(p), s = Math.sin(p)
    const n = C.boxy
    const r = Math.pow(Math.abs(c) ** n + Math.abs(s) ** n, -1 / n)
    const h = r * s
    const th = angleAt(C.tailgate ? Math.max(x, -REAR + 0.32) : x)
    const wide = C.roofW * (1 - C.taper * smooth(-0.6, CAN1, x))
    const k = r * c * wide * (1 - C.lean * h)
    const b = top(th, k)
    const ends = smooth(CAN0 - 0.88, CAN0 - 0.03, x)
    return [x - (C.layered ? 0.36 : 0.2) * k * k * ends + (C.tailgate ? 0.2 * k ** 4 : 0.12 * k * k) * smooth(CAN1 + 0.9, CAN1, x), b[1] - 0.004 + roof(x) * h, b[2]]
  }
  return { side, top, cabin }
}

/** A raised strip that follows a line drawn on a surface. */
function bead(f: Surface, pts: [number, number][], w: number, lift: number, flip: number, blade = false, crisp = false): G {
  const line = new THREE.SplineCurve(pts.map(([a, b]) => new THREE.Vector2(a, b))), n = crisp ? (pts.length - 1) * 8 : Math.max(12, pts.length * 5)
  const P = range(0, 1, n).map((t) => { const i = Math.min(pts.length - 2, Math.floor(t * (pts.length - 1) + 1e-9)), k = t * (pts.length - 1) - i, q = crisp ? { x: lerp(pts[i][0], pts[i + 1][0], k), y: lerp(pts[i][1], pts[i + 1][1], k) } : line.getPoint(t); return { p: new THREE.Vector3(...f(q.x, q.y)), n: normalAt(f, q.x, q.y).multiplyScalar(flip) } })
  return panel((i, a) => {
    const k = Math.round(i), { p, n: N } = P[k], T = P[Math.min(n, k + 1)].p.clone().sub(P[Math.max(0, k - 1)].p).normalize(), B = N.clone().cross(T).normalize()
    const end = k === 0 || k === n ? 0 : blade && w > 0.08 ? 0.25 + 0.75 * smooth(0, 0.14, Math.min(k, n - k) / n) : 1, q = p.clone().addScaledVector(B, (Math.cos(a) * w) / 2).addScaledVector(N, end * lift * (blade ? Math.min(1, Math.sin(a) * 5) * (0.72 + 0.28 * Math.cos(a) * -Math.sign(B.y || 1)) : Math.sin(a) ** 0.55) - 0.002 * (1 - end))
    return [q.x, q.y, q.z]
  }, range(0, n, n), range(0, PI, 8))
}

/** A panel through feature lines: rows of [around, height, lift]. */
function sheet(f: Surface, t: Sheet, flip: number, N: (n: number) => number): G {
  let rows = t.rows
  if (rows.every((r) => r[0][0] === 0)) rows = rows.map((r) => [...r.slice(1).reverse().map((p) => [-p[0], ...p.slice(1)]), ...r])
  const K = rows[0].length, spot = (p: number[]) => new THREE.Vector3(...f(p[0], p[1])), len = (a: number[], b: number[]) => spot(a).distanceTo(spot(b))
  // every line is cut into the same number of steps, so neighbours line up
  const cuts = range(0, K - 2, Math.max(1, K - 2)).slice(0, K - 1).map((_, i) => Math.max(1, Math.ceil(Math.max(...rows.map((r) => len(r[i], r[i + 1]))) / (0.34 / N(12))))), at: [number, number][] = []
  cuts.forEach((n, i) => { for (let k = 0; k < n; k++) at.push([i, k / n]) }); at.push([K - 2, 1])
  const lines = rows.map((r) => {
    const v = r.map((p) => new THREE.Vector3(p[0], p[1], (p[2] ?? 0))), c = t.curve > 0 && K > 2 ? new THREE.CatmullRomCurve3(v, false, 'catmullrom', t.curve) : null
    return at.map(([i, k]) => (c ? c.getPoint((i + k) / (K - 1)) : v[i].clone().lerp(v[i + 1], k)))
  })
  const put = (p: THREE.Vector3, more = 0): P3 => { const q = f(p.x, p.y), n = normalAt(f, p.x, p.y), h = (t.lift + p.z + more) * flip; return [q[0] + n.x * h, q[1] + n.y * h, q[2] + n.z * h] }
  const grid = lines.map((l) => l.map((p) => put(p))), W = at.length, bands: G[] = []
  const steps = (i: number) => Math.max(1, Math.min(14, Math.ceil(Math.max(...range(0, W - 1, 8).map((j) => new THREE.Vector3(...grid[i][Math.round(j)]).distanceTo(new THREE.Vector3(...grid[i + 1][Math.round(j)])))) / (0.4 / N(12)))))
  const fill = (from: number, to: number) => { // all rows between two lines as one smooth piece
    const all: THREE.Vector3[][] = []
    for (let i = from; i < to; i++) { const n = steps(i); for (let k = 0; k < n; k++) all.push(lines[i].map((p, j) => p.clone().lerp(lines[i + 1][j], k / n))) }
    all.push(lines[to]); const pts = all.map((l) => l.map((p) => put(p)))
    return panel((i, j) => pts[i][j], pts.map((_, i) => i), range(0, W - 1, W - 1), 0)
  }
  if (t.soft) bands.push(fill(0, rows.length - 1)); else for (let i = 0; i < rows.length - 1; i++) bands.push(fill(i, i + 1))
  // returned edges, so the panel looks like solid metal
  if (t.thick > 0) {
    const last = rows.length - 1, border = [...lines[0], ...range(1, last, Math.max(1, last - 1)).slice(0, last).map((i) => lines[i][W - 1]), ...lines[last].slice(0, -1).reverse(), ...range(1, last, Math.max(1, last - 1)).slice(0, last).map((i) => lines[last - i][0])]
    const a = border.map((p) => put(p)), b = border.map((p) => put(p, -t.thick))
    bands.push(panel((i, j) => (j ? b : a)[i % border.length], range(0, border.length, border.length), [0, 1], 0))
  }
  return faceOut(merge(bands), f, lines, flip)
}
/** A bar bent along a closed outline: the frames of a grille. */
function ring3(f: Surface, t: Sheet, flip: number, N: (n: number) => number): G {
  // a second row draws the inside of the frame, for bars that are not the same width all round
  const mirrored = (half: number[][]) => half[0][0] === 0 && half[half.length - 1][0] === 0 ? [...half, ...half.slice(1, -1).reverse().map((p) => [-p[0], ...p.slice(1)])] : half
  const whole = mirrored(t.rows[0]), hole = t.rows[1] ? mirrored(t.rows[1]) : null, inner: THREE.Vector3[] = []
  const pts: { p: THREE.Vector3; n: THREE.Vector3 }[] = [], hard: number[] = []
  whole.forEach((a, i) => { const b = whole[(i + 1) % whole.length], d = new THREE.Vector3(...f(a[0], a[1])).distanceTo(new THREE.Vector3(...f(b[0], b[1]))), n = Math.max(1, Math.ceil(d / (0.5 / N(12)))); hard.push(pts.length); for (let k = 0; k < n; k++) { const u = lerp(a[0], b[0], k / n), v = lerp(a[1], b[1], k / n); pts.push({ n: normalAt(f, u, v).multiplyScalar(flip), p: new THREE.Vector3(...f(u, v)).addScaledVector(normalAt(f, u, v), flip * lerp(a[2] ?? 0, b[2] ?? 0, k / n)) }); if (hole) { const c = hole[i], d = hole[(i + 1) % hole.length], x = lerp(c[0], d[0], k / n), y = lerp(c[1], d[1], k / n); inner.push(new THREE.Vector3(...f(x, y)).addScaledVector(normalAt(f, x, y), flip * lerp(c[2] ?? 0, d[2] ?? 0, k / n))) } } })
  const M = pts.length, c = pts.reduce((s, q) => s.add(q.p), new THREE.Vector3()).multiplyScalar(1 / M)
  const turn = pts.map((q, i) => { // direction into the outline, lengthened at corners so the bar keeps its width
    const d0 = q.p.clone().sub(pts[(i + M - 1) % M].p).normalize(), d1 = pts[(i + 1) % M].p.clone().sub(q.p).normalize(), a = q.n.clone().cross(d0).normalize(), b = q.n.clone().cross(d1).normalize(), m = a.clone().add(b).normalize()
    return m.multiplyScalar(1 / Math.max(0.35, m.dot(a)))
  })
  // which way is in: the average step towards the middle
  const inward = pts.reduce((s, q, i) => s + turn[i].dot(c.clone().sub(q.p)), 0) < 0 ? -1 : 1
  const h = t.lift, cross: [number, number][] = [[0, -t.thick], [0.02, h - 0.004], [0.16, h], [0.86, h - 0.004], [1, h - 0.009], [1, -t.thick]], bands = cross.slice(1).map((e, i) => panel((j, k) => {
    const q = pts[j % M], [w, up] = k ? e : cross[i], o = (hole ? q.p.clone().lerp(inner[j % M], w) : q.p.clone().addScaledVector(turn[j % M], w * t.w * inward)).addScaledVector(q.n, up); return [o.x, o.y, o.z] }, range(0, M, M), [0, 1], 0))
  return faceOut(merge(bands), f, [[new THREE.Vector3(whole[1][0], whole[1][1], 0)]], flip)
}
/** Turns triangles so that most of them look away from the car. */
function faceOut(g: G, f: Surface, lines: THREE.Vector3[][], flip: number): G {
  const l = lines[Math.floor(lines.length / 2)], p = l[Math.floor(l.length / 2)], n = normalAt(f, p.x, p.y).multiplyScalar(flip), q = g.attributes.normal
  let s = 0; for (let i = 0; i < q.count; i++) s += q.getX(i) * n.x + q.getY(i) * n.y + q.getZ(i) * n.z
  if (s < 0) { const x = g.index; if (x) for (let i = 0; i < x.count; i += 3) { const a = x.getX(i); x.setX(i, x.getX(i + 1)); x.setX(i + 1, a) } else for (const a of Object.values(g.attributes) as THREE.BufferAttribute[]) for (let i = 0; i < a.count; i += 3) for (let k = 0; k < a.itemSize; k++) { const v = a.getComponent(i, k); a.setComponent(i, k, a.getComponent(i + 1, k)); a.setComponent(i + 1, k, v) }
    for (let i = 0; i < q.count; i++) q.setXYZ(i, -q.getX(i), -q.getY(i), -q.getZ(i)) }
  return g
}

export function buildBody(kit: Kit, spec: BodySpec, hi: number, car: CarShape = COUPE, brings = new Set<string>(), swap = false) {
  // the panels of a measured body come from the car file; the simple ones are then left out
  const skin = car.skin
  const { side, top, cabin } = surfaces(spec, car)
  const N = (n: number) => Math.max(4, Math.round(n * hi))
  const A = angleAt, gap = 0.0035
  const fold = (creaseY(0) - C.sill) / (shoulder(0) - C.edge - C.sill)
  /** Rows with three tight ones on every fold line, which is what makes an edge catch the light. */
  const tight = (list: number[], at: number[], e: number) => { const lo = Math.min(...list), hi = Math.max(...list), add = at.flatMap((a) => [a - e, a, a + e]).filter((x) => x > lo + e && x < hi - e); return [...list.filter((x) => add.every((a) => Math.abs(x - a) > e * 1.5) || x === lo || x === hi), ...add].sort((p, q) => p - q) }
  const vs = (a: number, b: number, n: number) => tight(range(a, b, N(n)), [fold], 0.006)
  /** Stations around the car between two x positions, packed around the wheel arch so its edge stays round. */
  const stations = (x0: number, x1: number, n: number) => {
    const xs = range(x0, x1, N(n))
    for (const ax of [AX.front, AX.rear])
      if (ax < x0 && ax > x1) {
        const inside = range(0, PI, N(26)).map((a) => ax + AX.archR * 0.99999 * Math.cos(a))
        return [...range(x0, inside[0], N(5)).slice(0, -1), ...inside, ...range(inside[inside.length - 1], x1, N(5)).slice(1)].filter((x) => x <= x0 && x >= x1).map(A)
      }
    return xs.map(A)
  }
  const cowl = C.cowl, doorF = C.doorF, doorR = C.doorR, deck = Math.max(CAN1 + 0.08, -REAR + 0.24)
  const near = C.layered ? 0.012 : 0.068, bumpF = Math.min(AX.front + AX.archR + near, FRONT - 0.2), bumpR = Math.max(AX.rear - AX.archR - (C.layered ? 0.012 : 0.078), -REAR + 0.2)
  const hoodTip = FRONT - 0.195, deckEnd = -REAR + 0.225
  const hoodMat: Mat = spec.hoodCarbon ? 'carbon' : 'paint', wingMat: Mat = spec.wingCarbon ? 'carbon' : 'paint'
  const LIP = 0.014
  const both = (g: G) => [g, mirrorZ(g)]
  const upper = [1.02, 1.08, 1.15, 1.22, 1.3]

  // ---- panels
  const sunk = (th: number[], s: number[]) => panel((u, v) => { const p = top(u, v); return [p[0], p[1] - 0.022, p[2]] }, th, s, 0)
  const af = A(bumpF), ar = A(bumpR), join = C.layered ? 0 : gap
  const noseTop = 0.8
  // panels from the car file, grouped by name: what a sheet is called is the part it belongs to
  const drawn = new Map<string, { at: string; list: [G, Mat][] }>()
  for (const t of C.sheets) {
    const f: Surface = t.at === 'front' ? side : (u, v) => side(PI - u, v), g = t.kind === 'ring' ? ring3(f, t, t.at === 'front' ? -1 : 1, N) : sheet(f, t, t.at === 'front' ? -1 : 1, N)
    if (!drawn.has(t.name)) drawn.set(t.name, { at: t.at, list: [] })
    drawn.get(t.name)!.list.push([t.rows.every((r) => r[0][0] === 0) ? g : pair(g), t.mat])
  }
  const own = (name: string) => { const d = drawn.get(name); drawn.delete(name); return d ? d.list : [] }
  const deep: Surface = (u, v) => { const p = side(u, v), n = normalAt(side, u, v); return [p[0] + n.x * 0.05, p[1] + n.y * 0.05, p[2] + n.z * 0.05] }
  const hoodS = (x: number) => (C.layered ? lerp(0.845, 0.93, clamp((x - cowl) / 0.71, 0, 1)) : 0.93)
  let sqr!: G, sql!: G
  if (!skin) {
  if (C.layered) {
    kit.add('bumper-f', 'Front bumper', 'body', 'Shapes the airflow into the radiator and intercooler, and crushes first in a small knock.', [0.75, 0, 0],
      [panel(deep, range(-af + gap, af - gap, N(56)), range(0, noseTop, N(12)), 0), 'dark'], ...own('Front bumper'))
    kit.add('nose', 'Nose panel', 'body', 'Joins the bumper, headlamps and hood.', [0.6, 0.15, 0],
      [panel(deep, range(-af + gap, af - gap, N(56)), [...range(noseTop, 1, N(4)), ...upper], 0), 'dark'], [sunk([0.004, 0.1, 0.2, ...range(0.3, A(bumpF - 0.1), N(12))], range(-0.97, 0.97, N(30))), 'dark'], ...own('Nose panel'))
  } else kit.add('bumper-f', 'Front bumper', 'body', 'Shapes the airflow into the radiator and intercooler, and crushes first in a small knock.', [0.75, 0, 0],
    [panel(side, range(-af + gap, af - gap, N(56)), vs(0, noseTop, 13), LIP, -1), 'paint'])
  if (!C.layered) kit.add('nose', 'Nose panel', 'body', 'Joins the bumper, headlamps and hood.', [0.6, 0.15, 0],
    [panel(side, range(-af + gap, af - gap, N(56)), [...vs(noseTop + 0.015, 1, 4), ...upper], LIP, -1), 'paint'],
    [panel(top, [0.002, 0.08, 0.17, ...range(0.26, A(hoodTip + 0.005), N(5))], tight(range(-1, 1, N(24)), [-DOME[1], -DOME[0], DOME[0], DOME[1]], 0.005), 0), 'paint'],
    // dark strips under the gaps around the hood
    [merge([sunk(range(A(hoodTip + 0.05), A(hoodTip - 0.05), 4), range(-0.99, 0.99, N(30))), ...[1, -1].map((q) => sunk(range(A(hoodTip), A(cowl), N(22)), [0.9 * q, 0.93 * q, 0.965 * q].sort((a, b) => a - b)))]), 'black'])
  const fender = merge([panel(side, stations(bumpF - join, doorF + gap, 20), [...vs(0, 1, 12), ...upper], LIP, -1),
    panel((u, k) => (C.layered ? ((p) => [p[0], p[1] - 0.012 * (1 - k) ** 2, p[2]] as P3)(top(u, lerp(hoodS(top(u, 0.9)[0]) + 0.018, 1, k))) : top(u, lerp(0.936, 1, k))), range(A(C.layered ? bumpF : hoodTip - 0.005), A(doorF + gap), N(26)), range(0, 1, 3), 0)])
  const [fr, fl] = both(fender)
  const four0 = C.doors === 4
  // dark strips behind the panel gaps, so no light shows through
  const seam = (x: number) => panel((u, v) => { const p = side(A(x + u), v); return [p[0] - (Math.abs(x) > 1 ? Math.sign(x) * 0.004 : 0), p[1], p[2] - (C.layered ? 0.004 : 0.014)] }, range(0.022, -0.022, 2), [...vs(0.02, 1, 10), ...upper], 0)
  const [sfr, sfl] = both(merge([seam(bumpF), seam(doorF), ...(four0 ? [seam(C.doorM)] : [])])); [sqr, sql] = both(merge([seam(bumpR), seam(doorR)]))
  kit.add('fender-r', 'Right front fender', 'body', 'Covers the front wheel. Bolts on, so it can be swapped after a knock.', [0.15, 0.05, 0.6], [fr, 'paint'], [sfr, 'black'])
  kit.add('fender-l', 'Left front fender', 'body', 'Covers the front wheel. Bolts on, so it can be swapped after a knock.', [0.15, 0.05, -0.6], [fl, 'paint'], [sfl, 'black'])
  }
  const doorOf = (x0: number, x1: number) => {
    const th = stations(x0 - gap, x1 + gap, 26 * ((x0 - x1) / 1.22) + 4)
    return merge([panel(side, th, [...vs(C.layered ? 0.012 : 0.1, 1, 15), ...upper], 0.05, -1), panel(top, th, range(0.935, 1, 3), 0)])
  }
  const four = C.doors === 4, frontEnd = four ? C.doorM : doorR
  const door = skin ? null : doorOf(doorF, frontEnd), at0m = skin && C.mirrorAt[2] ? morphOf(skin.from, car)?.at(C.mirrorAt) ?? C.mirrorAt : C.mirrorAt, mx = at0m[2] ? at0m[0] : doorF - (C.layered ? 0.24 : 0.18), my = at0m[2] ? at0m[1] : shoulder(mx) + crown(mx) * 0.25 + (C.layered ? 0.03 : 0.125), mk = C.mirror, mz = at0m[2] ? at0m[2] : WIDE + (C.layered ? -0.005 : 0.055 * mk ** 2)
  const race = spec.mirrors === 'race'
  const boxy = C.mirror > 1.2 && !race, mg = mk / 1.45
  // housing: flat towards the driver, domed towards the front, a squared oval seen from ahead
  const shell = panel((a, b) => { const c = Math.cos(a), q = Math.sin(a), k = Math.sin(b) ** 0.7 * (Math.abs(c) ** 4.5 + Math.abs(q) ** 4.5) ** (-1 / 4.5), z = 0.13 * k * q; return [(Math.cos(b) > 0 ? 0.1 : 0.02) * Math.cos(b) - 0.18 * Math.max(0, z), 0.078 * k * c * (1 - 0.9 * z), z] }, range(0, 2 * PI, N(40)), range(0.001, PI - 0.001, N(22)), 0).scale(mg, mg, mg).translate(mx, my + 0.05, mz)
  const mirror = boxy ? merge([shell]) : merge([    turned([[0, 0.055], [0.045, 0.045], [0.066, 0.01], [0.07, -0.035], [0.066, -0.04], [0, -0.04]], 'x', N(20)).scale(1, (race ? 0.55 : 0.78) * mk, (race ? 1.05 : 1.25) * mk).translate(mx, my, mz),
    ...(race ? [-0.02, 0.02] : [0]).map((d) => tube([[mx + d, my - 0.05, mz - 0.14], [mx + 0.01 + d, my - 0.035, mz - 0.08], [mx + d, my - 0.015, mz - 0.02]], race ? 0.006 : 0.016, 8, 8))])
  const handleAt = (x: number) => C.handle !== 'trim' ? bead((a, v) => side(A(a), v), C.layered ? [[x + 0.29, 0.848], [x + 0.18, 0.852], [x + 0.07, 0.852]] : [[x + 0.25, 0.76], [x + 0.17, 0.765], [x + 0.08, 0.77]], C.layered ? 0.012 : 0.03, C.layered ? 0.034 : 0.026, 1) : patch(side, outline([[A(x + 0.24), 0.75], [A(x + 0.1), 0.75], [A(x + 0.1), 0.82], [A(x + 0.24), 0.82]], 28, 0.3), 0.012, -1, 3)
  // a fat body-coloured grip that stands off the door, with the bright strip along its lower edge
  const grip = (x: number): [G, Mat][] => (C.layered && C.handle !== 'trim' ? [[bead((a, v) => side(A(a), v), [[x + 0.3, 0.872], [x + 0.18, 0.876], [x + 0.06, 0.876]], 0.036, 0.034, 1), 'paint']] : [])
  const handle = skin ? null : handleAt(frontEnd)
  const glassR = turned([[0, 0], [0.06, 0]], 'x', 20).scale(1, (race ? 0.52 : 0.76) * mk, (race ? 1.02 : 1.22) * mk).translate(mx - 0.041, my, mz)
  for (const [s, n, k] of [[1, 'Right', 'r'], [-1, 'Left', 'l']] as const) {
    const f = (g: G) => (s > 0 ? g : mirrorZ(g))
    if (door && handle) kit.add('door-' + k, n + ' door', 'body', 'Holds the window, lock and a steel bar that protects you in a side impact.', [0, 0.05, 0.85 * s], [f(door), 'paint'], [f(handle), C.handle], ...grip(frontEnd).map(([g, m]) => [f(g), m] as [G, Mat]))
    if (four && !skin) kit.add('door-rear-' + k, n + ' rear door', 'body', 'Lets passengers into the back seats.', [-0.05, 0.05, 0.85 * s], [f(doorOf(C.doorM, doorR)), 'paint'], [f(handleAt(doorR + (C.tailgate && four ? 0.06 : 0))), C.handle], ...grip(doorR + (C.tailgate && four ? 0.06 : 0)).map(([g, m]) => [f(g), m] as [G, Mat]))
    if (race || !skin?.panels.some((t) => t.p === 'mirror')) kit.add('mirror-' + k, n + ' mirror', 'body', 'Lets the driver see behind and beside the car.', [0.1, 0.1, 1.05 * s], [f(mirror), race ? 'carbon' : 'paint'], [f(boxy ? at(box(0.006, (C.layered ? 0.095 : 0.12) * mg, (C.layered ? 0.165 : 0.2) * mg, 0.002), mx - (C.layered ? 0.03 : 0.05) * mg, my + (C.layered ? 0.05 : 0.02), mz + (C.layered ? 0 : -0.005), 0, C.layered ? 0.12 : 0.16) : glassR), 'chrome'],
      ...(boxy ? [[f(at(box(0.135 * mg, 0.014, 0.245 * mg, 0.006), mx + 0.022, my - 0.016, mz - 0.01, 0, 0.16)), 'chrome'], [f(merge([at(box(0.12 * mg, 0.07 * mg, 0.235 * mg, 0.03 * mg), mx + 0.016, my - 0.045 * mg, mz - 0.014, 0, 0.16), at(box(0.06, 0.05, 0.12, 0.02), mx + 0.01, my - 0.075, mz - 0.13 * mg, 0.5)])), 'black']] as [G, Mat][] : []))
  }
  const split = C.split, tg = C.tailgate, hoodParts: [G, Mat][] = []
  if (!skin) {
  const quarter = merge([panel(side, stations(doorR - gap, bumpR + join, 20), [...vs(0, 1, 13), ...upper], LIP, -1),
    panel(top, range(A(doorR - gap), A(deck), N(16)), range(0.74, 1, N(4)), 0)])
  const [qr, ql] = both(quarter)
  const qi = 'The rear side of the body. Welded to the shell, so it carries load as well as looking good.'
  kit.add('quarter-r', 'Right rear quarter', 'body', qi, [-0.15, 0.05, 0.6], [qr, 'paint'], [sqr, 'black'])
  kit.add('quarter-l', 'Left rear quarter', 'body', qi, [-0.15, 0.05, -0.6], [ql, 'paint'], [sql, 'black'])
  const wrap = C.layered ? C.wrap : split, at0 = tg ? PI - 0.7 : ar // a tailgate is narrower than a tail panel
  if (tg) for (const p of kit.parts.filter((q) => /^quarter-/.test(q.id))) {
    const g = panel(side, range(ar - 0.0005, at0 - gap, N(16)), [...vs(wrap + (C.layered ? 0.006 : 0.015), 1, 8), ...upper], LIP, -1), t = panel(top, range(A(-REAR + 0.3), at0 - gap, N(10)), range(0.86, 1, 4), 0)
    const m = p.meshes[0], b = p.meshes[1]
    const crack = panel((u, v) => { const q = side(at0 + u, v), n = normalAt(side, at0 + u, v); return [q[0] + n.x * 0.014, q[1] + n.y * 0.014, q[2] + n.z * 0.014] }, range(-0.03, 0.03, 4), [...vs(split, 1, 10), ...upper], 0)
    b.geometry = merge([b.geometry, p.id === 'quarter-r' ? crack : mirrorZ(crack)])
    if (wrap > split + 0.05) { const under = panel((u, v) => { const q = side(u, v), n = normalAt(side, u, v); return [q[0] + n.x * 0.014, q[1], q[2] + n.z * 0.014] }, range(ar - 0.02, at0 + 0.02, N(12)), [wrap - 0.03, wrap, wrap + 0.04], 0); b.geometry = merge([b.geometry, p.id === 'quarter-r' ? under : mirrorZ(under)]) }
    m.geometry = merge([m.geometry, ...[g, t].map((q) => (p.id === 'quarter-r' ? q : mirrorZ(q)))])
  }
  kit.add('bumper-r', 'Rear bumper', 'body', 'Covers the crash beam and frames the exhaust and diffuser.', [-0.75, 0, 0],
    [panel(side, range(ar + join, 2 * PI - ar - join, N(50)), vs(0, split, 9), LIP, -1), 'paint'],
    ...(wrap > split + 0.05 ? [[pair(panel(side, range(ar + join, at0 - gap, N(16)), vs(split - 0.03, wrap, 8), LIP, -1)), 'paint'] as [G, Mat]] : []), ...own('Rear bumper'))
  kit.add('tail', tg ? 'Tailgate' : 'Tail panel', 'body', tg ? 'Opens upwards to load the back. Carries the number plate.' : 'Carries the tail lamps and number plate.', [-0.6, 0.12, 0],
    [panel(side, range(at0 + gap, 2 * PI - at0 - gap, N(50)), [...vs(split + 0.015, 1, 7), ...upper], LIP, -1), 'paint'],
    [panel(top, range(A(deckEnd - 0.005), PI - 0.0001, N(7)), range(-1, 1, N(24)), 0), 'paint'], ...own('Tailgate'))

  const R0 = C.edge
  const hoodTh = range(A(hoodTip), A(cowl - 0.02), N(26))
  // a hood whose front edge follows its own line
  const edgeX = C.hoodEdge.length > 1 ? curve(C.hoodEdge) : null, half0 = (x: number) => side(A(Math.min(x, FRONT - 0.6)), 1.3)[2]
  const swept: Surface = (t, s) => {
    const a0 = Math.abs(s), x = lerp(edgeX!(a0 * half0(FRONT)), cowl - 0.02 - 0.15 * a0 * a0, t), a = (a0 / 0.93) * hoodS(x), [p0, y0] = x < FRONT - 0.62 ? top(A(x), a) : [x, 0]
    const y = x < FRONT - 0.62 ? y0 : shoulder(x) - 0.03 * R0 + crown(x) * (1 - a ** 2.4) + 0.016 * clamp((DOME[1] - a) / (DOME[1] - DOME[0]), 0, 1) * (1 - smooth(FRONT - 0.52, FRONT - 0.17, x))
    return [p0, y - 0.016 * (1 - smooth(0, 0.04, t)) ** 2, Math.sign(s) * a * half0(x)]
  }
  // dark apron from the hood's front edge down to the recess, so the engine stays hidden
  if (edgeX && C.layered) {
    const gutter = panel((x, k) => { const p = top(A(x), hoodS(x) + lerp(-0.03, 0.04, k)); return [p[0], p[1] - 0.02, p[2]] }, range(C.hoodEdge.at(-1)![1], doorF, N(20)), [0, 1], 0)
    const apron = panel((i, k) => { const s = lerp(-0.93, 0.93, i / 40), p = swept(0.02, s); return k ? deep(Math.atan2(p[2] / WIDE, p[0] / FRONT), 0.86) : [p[0], p[1] - 0.014, p[2]] }, range(0, 40, 40), [0, 1], 0)
    // the shut line beside the hood: a dark edge that shows from the side
    const shut = panel((t, k) => { const p = swept(t, 0.93); return [p[0], p[1] - 0.001 - 0.02 * k, p[2] + 0.0015 + 0.004 * k] }, range(0.02, 1, N(30)), [0, 1], 0)
    const nose = kit.parts.find((p) => p.id === 'nose')!; nose.meshes[0].geometry = merge([nose.meshes[0].geometry, apron, pair(gutter), pair(shut)])
  }
  hoodParts.push([panel(edgeX ? swept : top, edgeX ? [0, 0.004, 0.012, 0.025, 0.045, ...range(0.075, 1, N(26))] : hoodTh, tight(range(-0.93, 0.93, N(30)), [-DOME[1], -DOME[0], DOME[0], DOME[1]], 0.005), edgeX ? 0.012 : 0.02, 1), hoodMat])
  }
  const hx = (C.cowl + hoodTip) / 2 - 1.475 // hood features move with the hood
  if (spec.hood === 'vented')
    for (const s of [1, -1]) for (let i = 0; i < 4; i++) {
      const x = 1.5 + hx - i * 0.1
      hoodParts.push([patch(top, outline([[A(x), 0.2 * s], [A(x - 0.02), 0.52 * s], [A(x - 0.06), 0.52 * s], [A(x - 0.04), 0.2 * s]], 28, 0.2), 0.004, s > 0 ? 1 : 1, 2), 'black'])
    }
  if (spec.hood === 'scoop') {
    const sc = panel((u, v) => {
      const x = lerp(1.55, 1.02, u) + hx, h = 0.075 * Math.sin(Math.min(1, u * 5) * PI / 2) * (1 - smooth(0.45, 1, u)) * (1 - Math.abs(v) ** 4)
      const b = top(A(x), v * 0.26)
      return [b[0], b[1] + 0.002 + h, b[2]]
    }, range(0.12, 1, N(14)), range(-1, 1, N(16)))
    hoodParts.push([sc, hoodMat], [patch(top, outline([[A(1.5 + hx), -0.2], [A(1.5 + hx), 0.2], [A(1.4 + hx), 0.22], [A(1.4 + hx), -0.22]], 24, 0.2), 0.02, 1, 3), 'black'])
  }
  if (spec.hood === 'cowl') {
    const lift = panel((u, v) => {
      const b = top(A(lerp(hoodTip - 0.3, cowl + 0.0, u)), v * 0.42)
      return [b[0], b[1] + 0.002 + 0.06 * smooth(0, 1, u) * (1 - Math.abs(v) ** 5), b[2]]
    }, range(0, 1, N(18)), range(-1, 1, N(18)))
    const mouthB = panel((u, v) => { const b = top(A(cowl), v * 0.42); return [b[0] - 0.002, b[1] + 0.004 + u * 0.056 * (1 - Math.abs(v) ** 5), b[2]] }, [0, 0.5, 1], range(-0.96, 0.96, 12))
    hoodParts.push([lift, hoodMat], [mouthB, 'black'])
  }
  if (spec.pins) hoodParts.push([pair(merge([hoodTip - 0.13].map((x) => { const b = top(A(x), 0.62); return merge([at(cyl(0.024, 0.004, 'y', 22), b[0], b[1] + 0.004, b[2]), at(cyl(0.006, 0.022, 'y', 10), b[0], b[1] + 0.012, b[2]), at(cyl(0.003, 0.05, 'z', 8), b[0], b[1] + 0.014, b[2])]) }))), 'chrome'])
  /** A measured car whose roof runs down to a deck: height of the deck and where its rear edge lies. */
  const fast = skin ? sloping(shellOf(skin, bulgeFor(skin, spec.flare), morphOf(skin.from, car)), side, REAR, skin.panels) : null
  if (skin) {
    const body: Shell = shellOf(skin, bulgeFor(skin, spec.flare), morphOf(skin.from, car))
    for (const p of skinParts(skin, body, N, (t) => (t.p !== 'wing' || spec.wing === 'lip' || (!!fast && !['none', 'duck'].includes(spec.wing))) && (t.p !== 'mirror' || !race) && (t.when !== 'grille' || spec.bumper === 'stock') && (!CABIN.includes(t.p) || brings.has(t.p)), spec.bumper === 'stock' ? null : spec.bumper, swap)) {
      const own: Mat | null = p.id === 'hood' ? hoodMat : p.id === 'wing' ? wingMat : p.id === 'roof' && spec.roofCarbon ? 'carbon' : null
      kit.add(p.id, p.name, p.sys, p.info, p.explode, ...p.list.map(([g, m]) => [g, own && m === 'paint' ? own : m] as [G, Mat]), ...(p.id === 'hood' ? hoodParts : []))
    }
  } else {
    kit.add('hood', 'Hood', 'body', 'Covers the engine bay. Vents let hot air out; a scoop feeds cool air in.', [0.25, 0.7, 0], ...hoodParts)
    if (car.cabin) for (const p of skinParts(car.cabin, bare(car.cabin, car), N, (t) => !CABIN.includes(t.p) || brings.has(t.p), null, swap)) {
      const had = kit.parts.find((q) => q.id === p.id)
      if (had) kit.fill(had, ...p.list); else kit.add(p.id, p.name, p.sys, p.info, p.explode, ...p.list)
    }
  }
  if (!skin && !car.cabin) kit.add('deck', 'Rear deck', 'body', 'The strip behind the rear window. The wing bolts here.', [-0.35, 0.5, 0],
    [panel(top, range(A(tg ? -REAR + 0.7 : deck), A(deckEnd), N(8)), range(-1, 1, N(30)), LIP, 1), 'paint'])

  // ---- cabin
  const lo = 0.02, rail0 = C.glassTop, rail1 = C.glassEdge, ws = C.roofF, bk = C.roofR
  /** Cabin stations spaced evenly along the roof line, so a steep hatch gets as many as a long slope. */
  const along = (x0: number, x1: number, n: number) => {
    const xs = range(x0, x1, 200), L = [0]
    for (let i = 1; i < xs.length; i++) L.push(L[i - 1] + Math.hypot(xs[i] - xs[i - 1], roof(xs[i]) - roof(xs[i - 1])))
    return range(0, L[200], n).map((d) => { let i = 0; while (i < 199 && L[i + 1] < d) i++; return lerp(xs[i], xs[i + 1], clamp((d - L[i]) / (L[i + 1] - L[i] || 1), 0, 1)) })
  }
  if (!skin) {
  const cx = along(CAN0 - 0.05, CAN1 + (tg ? 0.012 : 0.04), N(56))
  const rails = panel(cabin, cx, C.layered ? [rail0 - 0.014, ...range(rail0, rail1, 4)] : range(rail0, rail1, 4), 0) // laps under the pillar, so no crack shows between them
  const sills = panel(cabin, cx, [0, lo, 0.05], 0)
  const post = (x: number) => panel(cabin, range(x + 0.05, x - 0.05, 3), range(lo, rail0, N(9)), 0.012, 1)
  const posts = four ? [C.doorM, doorR + 0.02] : [doorR + 0.07]
  const bPillar = merge(posts.map(post))
  /** Rear edge of the last side window at each height: a point, or upright when the car file does not lean it. */
  const endAt = (p: number) => { const f = (p - lo) / (rail0 - lo); return C.pillarC + (f < C.kickAt ? C.kick[0] * (1 - f / C.kickAt) : C.kick[1] * ((f - C.kickAt) / (1 - C.kickAt))) }
  const tip = lo + (rail0 - lo) * C.kickAt, rowsC = C.kick[0] + C.kick[1] > 0 ? tight(range(lo, rail0, N(9)), [tip], 0.012) : range(lo, rail0, N(9))
  const cEnds = along(C.pillarC, CAN1 + (tg ? 0.012 : 0.05), N(14)), cPillar = panel((i, p) => { const k = Math.round(i), x = cEnds[k], t = 1 - k / (cEnds.length - 1); return cabin(x + (endAt(p) - C.pillarC) * t, p) }, range(0, cEnds.length - 1, cEnds.length - 1), rowsC, 0)
  const paneF = C.layered ? CAN0 - 0.15 : doorF + 0.012, aPillar = panel(cabin, range(CAN0 - 0.05, paneF + 0.008, N(5)), range(lo, rail0, N(9)), 0)
  kit.add('roof', 'Roof and pillars', 'body', 'The cage of steel around the cabin. The pillars hold the roof up in a rollover.', [0, 0.95, 0],
    [pair(merge([rails, sills, cPillar, aPillar])), 'paint'], [pair(bPillar), 'trim'], [panel(cabin, range(ws, bk, N(18)), range(rail1, PI - rail1, N(26)), LIP, 1), spec.roofCarbon ? 'carbon' : 'paint'],
    [panel(cabin, range(ws + 0.02, ws + 0.002, 1), range(rail1, PI - rail1, N(26)), 0), 'black'])
  kit.add('cowl', 'Cowl', 'body', 'The black strip below the windshield. Rain drains here and the cabin draws fresh air from it.', [0.2, 0.55, 0],
    [panel((t, s) => (C.layered ? ((p) => [p[0], p[1] - 0.004, p[2]] as P3)(top(A(lerp(cowl - 0.024 - 0.15 * s * s, doorF, t)), s)) : top(lerp(A(cowl - 0.024), A(Math.max(doorF, cowl - 0.31)), t), s)), range(0, 1, N(6)), C.layered ? range(-0.85, 0.85, N(26)) : range(-0.87, 0.87, N(26)), 0), 'black'],
    ...(C.layered ? [] : [[pair(panel(top, range(A(cowl - 0.024), A(Math.max(doorF, cowl - 0.31)), N(6)), range(0.87, 0.995, 4), 0)), 'paint'] as [G, Mat]]))
  kit.add('windshield', 'Windshield', 'glass', 'Laminated glass: two layers with plastic between, so it cracks but does not shatter.', [0.45, 0.85, 0],
    [panel(cabin, range(CAN0 - 0.045, ws + 0.02, N(16)), range(rail1, PI - rail1, N(26)), 0), 'glass'],
    [[...[0.32, -0.28].map((z) => { // wipers rest along the bottom edge of the glass
      const p = (x: number, k: number): P3 => { const q = cabin(x, k); return [q[0] + 0.004, q[1] + 0.012, q[2]] }
      const a = z > 0 ? 1.05 : 1.65
      return merge([tube([p(CAN0 - 0.08, a), p(CAN0 - 0.12, a + 0.25), p(CAN0 - 0.14, a + 0.5)], 0.006, 12, 6), tube([p(CAN0 - 0.12, a + 0.02), p(CAN0 - 0.15, a + 0.32), p(CAN0 - 0.155, a + 0.62)], 0.004, 14, 5)])
    })], 'black'])
  kit.add('rear-glass', 'Rear window', 'glass', 'Tempered glass with thin heating wires that clear fog.', [-0.45, 0.8, 0],
    [panel(cabin, along(bk - 0.004, CAN1 + (tg ? 0.015 : 0.08), N(18)), range(rail1, PI - rail1, N(26)), 0), C.privacy ? 'privacy' : 'glass'])
  const panes: [number, number][] = [[paneF, posts[0] + 0.056], ...posts.slice(1).map((x, i) => [posts[i] - 0.056, x + 0.056] as [number, number])]
  if (posts[posts.length - 1] - 0.056 > C.pillarC + 0.07) panes.push([posts[posts.length - 1] - 0.056, C.pillarC + 0.008])
  const lastEnd = (i: number, b: number, p: number) => (i === panes.length - 1 && b < C.pillarC + 0.02 ? endAt(p) + 0.008 : b)
  const win = panes.map(([a, b], i) => panel((t, p) => cabin(lerp(a, lastEnd(i, b, p), t), p), range(0, 1, N(16 * (a - b))), rowsC.map((p) => clamp(p, lo + 0.01, rail0 - 0.004)), 0))
  // black rubber around each pane
  /** A thin tube round a window, with enough points on every edge to keep the edges straight. */
  const loop = (c: [number, number][]) => { const q = c.flatMap(([x, p], i) => { const [x2, p2] = c[(i + 1) % c.length]; return range(0, 1, 10).slice(0, 10).map((t) => cabin(lerp(x, x2, t), lerp(p, p2, t))) }); return tube(q, 0.006, q.length * 2, 5, true) }
  const seals = panes.map(([a, b], i) => { const last = C.kick[1] > 0 && i === panes.length - 1, y0 = lo + 0.012, y1 = rail0 - 0.006; return loop(last ? [[a, y0], [lastEnd(i, b, lo), y0], [lastEnd(i, b, tip), tip], [lastEnd(i, b, rail0), y1], [a, y1]] : [[a, y0], [b, y0], [b, y1], [a, y1]]) })
  const [wr, wl] = both(C.privacy && win.length > 1 ? win[0] : merge(win)), [pr, pl] = C.privacy && win.length > 1 ? both(merge(win.slice(1))) : [null, null], [sr, sl] = both(merge(seals))
  kit.add('window-r', 'Right side windows', 'glass', 'Tempered glass that breaks into small blunt pieces.', [0, 0.45, 0.95], [wr, 'glass'], ...(pr ? [[pr, 'privacy'] as [G, Mat]] : []), [sr, 'black'])
  kit.add('window-l', 'Left side windows', 'glass', 'Tempered glass that breaks into small blunt pieces.', [0, 0.45, -0.95], [wl, 'glass'], ...(pl ? [[pl, 'privacy'] as [G, Mat]] : []), [sl, 'black'])

  }

  // ---- lamps: swept ovals on the front corners, round pairs at the back
  const lampShape = outline(C.head, 88, C.lampSharp)
  const shrink = (p: [number, number][], k: number): [number, number][] => { const c = p.reduce((q, a) => [q[0] + a[0] / p.length, q[1] + a[1] / p.length], [0, 0]); return p.map(([a, b]) => [lerp(c[0], a, k), lerp(c[1], b, k)]) }
  const ring = (u: number, v: number, r: number, lift: number) => patch(side, ellipse(u, v, r * 0.42, r * 1.95, 30), lift, -1, 4)
  /** A lamp with depth: polished bowl, dark ring, bright projector lens. */
  const bowl = (u: number, v: number, r: number): [G, G, G] => {
    const at0 = side(u, v), n = normalAt(side, u, v).multiplyScalar(-1)
    const m = new THREE.Matrix4().makeRotationFromQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), n.clone().lerp(new THREE.Vector3(1, 0, 0), 0.45).normalize())).setPosition(at0[0] + n.x * 0.002, at0[1] + n.y * 0.002, at0[2] + n.z * 0.002)
    const R = r * 0.62
    return [turned([[R * 1.06, 0.004], [R, 0.009], [R * 0.94, 0.004], [R * 0.7, -0.008], [R * 0.5, -0.012]].reverse() as any, 'y', 34).applyMatrix4(m),
      turned([[R * 0.55, -0.011], [R * 0.52, 0.006], [R * 0.47, 0.008], [R * 0.45, -0.004]].reverse() as any, 'y', 30).applyMatrix4(m), turned([[0, 0.012], [R * 0.2, 0.0105], [R * 0.36, 0.006], [R * 0.46, -0.002]].reverse() as any, 'y', 30).applyMatrix4(m)]
  }
  const rings = spec.heads === 'round' && !skin ? [[C.head.reduce((a, p) => a + p[0] / C.head.length, 0), C.headRings[0][1], C.headRings[0][2] * 1.35] as [number, number, number]] : C.headRings
  /** A true circle on the measured body: a bright ring with a red dome in it. */
  const dome = ([u, v, r]: readonly [number, number, number]): [G, G] => {
    const at0 = side(PI - u, v), n = normalAt(side, PI - u, v).multiplyScalar(-1), R = r * 0.62
    const m = new THREE.Matrix4().makeRotationFromQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), n)).setPosition(at0[0], at0[1], at0[2])
    return [turned([[R * 1.12, -0.006], [R * 1.12, 0.009], [R * 1.05, 0.013], [R * 0.98, 0.010], [R * 0.97, 0.002]].reverse() as any, 'y', 40).applyMatrix4(m), turned([[0, 0.017], [R * 0.35, 0.0162], [R * 0.7, 0.013], [R * 0.9, 0.008], [R * 0.98, 0.003]].reverse() as any, 'y', 40).applyMatrix4(m)]
  }
  const slim = C.lampSkew < 0.5 && spec.heads !== 'round'
  const bowls = (slim ? [] : rings).map(([u, v, r]) => bowl(u, v, r * (spec.heads === 'led' ? 0.72 : 1)))
  // daytime strip runs along the lower edge of the lamp
  const edge = shrink(lampShape, 0.86).filter(([, v]) => v < C.head.reduce((a, p) => a + p[1] / C.head.length, 0) - 0.02)
  const strip = !slim && edge.length > 3 ? tube(edge.sort((a, b) => a[0] - b[0]).map(([u, v]) => { const p = side(u, v), n = normalAt(side, u, v); return [p[0] - n.x * 0.009, p[1] - n.y * 0.009, p[2] - n.z * 0.009] as P3 }), 0.005, 40, 8) : null
  const back = (p: [number, number][]) => p.map(([u, v]) => [PI - u, v] as [number, number])
  const tailShape = outline(back(C.tail), 88, Math.min(0.35, C.lampSharp))
  for (const [s, n, k] of [[1, 'Right', 'r'], [-1, 'Left', 'l']] as const) {
    const f = (g: G) => (s > 0 ? g : mirrorZ(g))
    if (skin) {
      if (bowls.length) kit.add('headlamp-round-' + k, n + ' round headlamp', 'glass', 'A round lamp with a polished bowl and a projector.', [0.95, 0.12, 0.35 * s], [bowls.map((b) => f(b[0])), 'chrome'], [bowls.map((b) => f(b[1])), 'trim'], [bowls.map((b) => f(b[2])), 'lens'])
      if (spec.tails === 'round') kit.add('taillamp-round-' + k, n + ' round tail lamp', 'glass', 'Round lamps in the style of classic coupes.', [-0.95, 0.08, 0.35 * s], [C.tailRings.map((q) => f(dome(q)[0])), 'chrome'], [C.tailRings.map((q) => f(dome(q)[1])), 'redlens'])
      continue
    }
    kit.add('headlamp-' + k, n + ' headlamp', 'glass', 'Low beam and high beam behind one clear cover, each with its own reflector.', [0.85, 0.12, 0.35 * s],
      [f(patch(side, lampShape, C.layered ? -0.024 : 0.004, -1, 10)), C.layered ? 'dark' : 'black'], [bowls.map((b) => f(b[0])), 'chrome'], [bowls.map((b) => f(b[1])), 'trim'], [[...bowls.map((b) => f(b[2])), ...(spec.heads === 'led' && strip ? [f(strip)] : [])], 'lens'],
      [f(patch(side, lampShape, C.layered ? 0.004 : 0.021, -1, 10)), 'clear'])
    const tl = (u: number, v: number, r: number, lift: number) => patch(side, ellipse(PI - u, v, r * 0.42, r * 1.75, 26), lift, -1, 4)
    const bar = spec.tails === 'bar'
    const lit = C.tailRings.map(([u, v, r], i) => [bar ? null : tl(u, v, r, 0.008), C.tailRings.length > 1 && i === C.tailRings.length - 1] as [G | null, boolean])
    const ledBar = bar && C.tailLit.length ? [patch(side, outline(back(C.tailLit), 48, 0.02), 0.009, -1, 6)] : bar ? [patch(side, shrink(tailShape, 0.86).map(([u, v]) => [u, lerp(v, C.tailRings[0][1], 0.62)] as [number, number]), 0.008, -1, 4)] : []
    kit.add('taillamp-' + k, n + ' tail lamp', 'glass', 'Brake, tail and turn lights in one unit.', [-0.85, 0.08, 0.35 * s],
      [f(patch(side, tailShape, 0.004, -1, 10)), 'black'], [[...lit.filter(([g, a]) => g && !a).map(([g]) => f(g)), ...ledBar.map(f)], 'redlens'], ...(bar || !lit.some(([, a]) => a) ? [] : [[lit.filter(([, a]) => a).map(([g]) => f(g)), 'amber'] as [G[], Mat]]), [f(patch(side, tailShape, 0.014, -1, 5)), 'clear'])
    kit.add('indicator-' + k, n + ' turn signal', 'glass', 'Flashes to show which way you are turning.', [0.9, -0.05, 0.4 * s], [f(patch(side, outline(C.signal, 28, 0.3), 0.005, -1, 3)), 'amber'])
  }
  if (spec.fogs) kit.add('fogs', 'Fog lamps', 'glass', 'Low, wide beams that light the road edge under fog.', [1.0, -0.12, 0], (() => { const [u, v] = [C.duct.reduce((a, p) => a + p[0] / C.duct.length, 0), 0.27], b = bowl(u, v, 0.075); return [pair(merge([b[0]])), 'chrome'] as [G, Mat] })(), (() => { const [u, v] = [C.duct.reduce((a, p) => a + p[0] / C.duct.length, 0), 0.27], b = bowl(u, v, 0.075); return [pair(merge([b[2]])), 'yellow'] as [G, Mat] })())

  // ---- openings and kit
  const gridSheets = own('Front grille')
  const mouth: [number, number][] = C.slats ? C.mouth : spec.bumper === 'stock' ? shrink(C.mouth, 0.86) : spec.bumper === 'open' ? shrink(C.mouth, 1.12) : C.mouth
  const ducts = pair(patch(side, outline(C.duct, 40, 0.3), 0.005, -1, 10))
  const half = Math.max(...mouth.map((p) => p[0])) * 0.84, v0 = Math.min(...mouth.map((p) => p[1])), v1 = Math.max(...mouth.map((p) => p[1]))
  const line = (a: [number, number], b: [number, number]) => tube(range(0, 1, 6).map((t) => { const p = side(lerp(a[0], b[0], t), lerp(a[1], b[1], t)); return [p[0] + 0.007, p[1], p[2]] as P3 }), 0.0022, 8, 4)
  const widthAt = (pts: [number, number][], v: number) => { // half width of an opening at one height
    let w = 0
    pts.forEach((p, i) => { const q = pts[(i + 1) % pts.length]; if ((p[1] - v) * (q[1] - v) <= 0 && p[1] !== q[1]) w = Math.max(w, lerp(p[0], q[0], (v - p[1]) / (q[1] - p[1]))) })
    return w
  }
  const solid = C.slats > 0 && spec.bumper === 'stock'
  // a set-back mouth (layered nose) gets a real woven grid or a bare intercooler core, cut to the shape of the opening
  const inside = (u: number, v: number) => { let c = false; mouth.forEach((p, i) => { const q = mouth[(i + 1) % mouth.length]; if (p[1] > v !== q[1] > v && u < ((q[0] - p[0]) * (v - p[1])) / (q[1] - p[1]) + p[0]) c = !c }); return c }
  const weave = (): G[] => range(-34, 34, 68).flatMap((i) => [1, -1].flatMap((q) => {
    const runs: P3[][] = [[]]
    for (const v of range(v0, v1, 36)) { const u = i * 0.024 + (v - v0) * 0.34 * q; if (inside(u * 1.09, v * 1.02 + 0.004)) { const p = side(u, v); runs.at(-1)!.push([p[0] - 0.012, p[1], p[2]]) } else if (runs.at(-1)!.length) runs.push([]) }
    return runs.filter((r) => r.length > 2).map((r) => tube(r, 0.0032, r.length, 4))
  }))
  const core = (): G[] => range(v0 + 0.03, v1 - 0.03, 26).map((v, i) => { const w = widthAt(mouth, v) * 0.96; return bead((u, k) => { const p = side(u, k); return [p[0] - 0.04, p[1], p[2]] }, range(-w, w, 14).map((u) => [u, v] as [number, number]), i % 5 ? 0.007 : 0.014, 0.008, -1) })
  const slats: G[] = C.layered && spec.bumper !== 'stock' ? (spec.bumper === 'mesh' ? weave() : core()) : solid
    ? (() => {
      const at = range(0, 1, C.slats - 1).map((t) => { const v = lerp(v0 + (C.loops ? 0.13 : 0.05), v1 - 0.035, t); return { v, w: widthAt(mouth, v) * (C.loops ? 0.93 : 0.97) } }), thick = (C.loops ? 0.42 : 0.5) * ((v1 - v0) / C.slats) * (shoulder(FRONT) - C.sillF)
      // the two bars of a loop end at the same place
      for (let i = 0; i < C.loops && at[i * 2 + 1]; i++) at[i * 2].w = at[i * 2 + 1].w = Math.min(at[i * 2].w, at[i * 2 + 1].w)
      const y = (u: number, v: number) => v - 0.012 * (u / half) ** 2
      const bars = at.map(({ v, w }) => bead(side, range(-w, w, 24).map((u) => [u, y(u, v)] as [number, number]), thick, 0.03, -1, true))
      const caps = range(0, C.loops - 1, Math.max(1, C.loops - 1)).slice(0, C.loops).filter((i) => at[i * 2 + 1]).flatMap((i) => [1, -1].map((q) => bead(side, [0, 0.5, 1].map((t) => { const p = at[i * 2], r = at[i * 2 + 1], u = lerp(p.w, r.w, t) * q * 0.995; return [u, y(u, lerp(p.v, r.v, t))] as [number, number] }), thick, 0.029, -1, false, true)))
      return [...bars, ...caps]
    })()
    : spec.bumper === 'mesh'
    ? range(-9, 9, 18).flatMap((i) => [1, -1].map((q) => { const u = (i / 9) * half * 0.86, w = half * 0.14; return line([u - w * q, v0 + 0.04], [u + w * q, v1 - 0.04]) }))
    : (spec.bumper === 'open' ? [0.5] : [0.25, 0.5, 0.75]).map((t) => lerp(v0, v1, t)).map((v) => panel((u, k) => { const p = side(u, v + k * 0.018); return [p[0] + 0.007, p[1], p[2]] }, range(-half, half, N(20)), [0, 0.5, 1]))
  if (!skin) {
  const fromFile = gridSheets
  if (fromFile.length && spec.bumper === 'stock') kit.add('grille', 'Front grille', 'body', 'Lets air through to the intercooler and radiator, and keeps stones out.', [0.95, -0.05, 0], ...fromFile)
  else kit.add('grille', 'Front grille', 'body', 'Lets air through to the intercooler and radiator, and keeps stones out.', [0.95, -0.05, 0],
    ...(C.layered ? [] : [[[patch(side, outline(mouth, 90, C.slats ? 0.12 : 0.35), C.slats ? 0.009 : 0.003, -1, 12), ducts], 'black'] as [G[], Mat]]), [slats, solid || (C.layered && spec.bumper === 'open') ? 'steel' : 'trim'])
  }
  // ---- details described by the car file
  let k0 = 0
  for (const [name, d] of drawn) kit.add(`sheet-${k0++}`, name, d.list.every(([, m]) => m === 'lens' || m === 'redlens' || m === 'amber') ? 'glass' : 'body', 'A panel that belongs to this car.', d.at === 'front' ? [0.95, 0, 0] : [-0.95, 0.05, 0], ...d.list)
  C.trims.forEach((t, i) => {
    const f: Surface = t.at === 'front' ? side : t.at === 'rear' ? (u, v) => side(PI - u, v) : t.at === 'side' ? (x, v) => side(A(x), v) : cabin
    const flip = t.at === 'cabin' ? 1 : t.at === 'rear' || t.at === 'side' ? 1 : -1
    const g = t.kind === 'strip' ? bead(f, t.pts, t.w, t.lift, flip, t.mat === 'paint', t.sharp === 0) : patch(f, outline(t.pts, 60, t.sharp), t.lift, flip, 10)
    const middle = t.at !== 'side' && t.at !== 'cabin' && t.pts.some((p) => p[0] < 0)
    kit.add(`trim-${i}`, t.name, t.mat === 'redlens' || t.mat === 'lens' || t.mat === 'amber' ? 'glass' : 'body', 'A detail that belongs to this car.', t.at === 'front' ? [1, 0, 0] : t.at === 'rear' ? [-0.95, 0.05, 0] : [0, 0.3, 0], [middle ? g : pair(g), t.mat])
  })
  if (spec.splitter !== 'none') {
    const out = spec.splitter === 'race' ? 0.095 : 0.045
    const lipF = panel((u, v) => {
      const p = side(u, 0), k = v < 0.5 ? v * 2 : 1, d = v < 0.5 ? 0 : (v - 0.5) * 2
      const f = Math.max(0.15, Math.cos(u)) * out * k
      return [p[0] + f - (v < 0.02 ? 0.03 : 0), p[1] - 0.012 - 0.028 * d - 0.015 * k, p[2] + Math.sin(u) * out * 0.4 * k]
    }, range(-af + 0.01, af - 0.01, N(50)), [0, 0.25, 0.5, 0.75, 1])
    kit.add('splitter', 'Front splitter', 'body', 'Keeps fast air above the car and slow air out from under it, which presses the nose down.', [0.7, -0.3, 0], [lipF, spec.splitter === 'race' ? 'carbon' : 'black'], ...(spec.splitter === 'race' ? [[pair(merge([0.2, 0.42].map((z) => { const p = side(Math.asin(clamp(z / WIDE, 0, 0.9)), 0.1); return tube([[p[0] - 0.02, p[1] + 0.09, z], [p[0] + 0.055, p[1] - 0.035, z]], 0.005, 4, 8) }))), 'chrome'] as [G, Mat]] : []))
  }
  if (spec.skirts !== 'none') {
    const skirt = panel((u, v) => {
      const x = lerp(AX.front - AX.archR - 0.02, AX.rear + AX.archR + 0.02, u), p = side(A(x), 0.12)
      const e = 1 + 0.5 * Math.cos(u * 2 * PI) ** 2
      const prof: [number, number][] = [[0, 0], [0.026, -0.03], [0.03, -0.075], [0.005, -0.09]]
      const i = Math.min(2, Math.floor(v)), f = v - i
      return [x, p[1] + lerp(prof[i][1], prof[i + 1][1], f), p[2] + 0.004 + lerp(prof[i][0], prof[i + 1][0], f) * e]
    }, range(0, 1, N(30)), range(0, 3, 9))
    kit.add('skirts', 'Side skirts', 'body', 'Seal the gap between car and road so air cannot slip under from the sides.', [0, -0.35, 0], [pair(skirt), spec.skirts === 'race' ? 'carbon' : 'paint'])
  }
  if (spec.diffuser !== 'none') {
    const low = side(PI, 0), rx = fast ? low[0] - 0.01 : -REAR, ry = fast ? low[1] - 0.012 : C.sill, deep = spec.diffuser === 'race' ? 1.35 : 1
    const fins = (deep > 1 ? [-0.48, -0.32, -0.16, 0, 0.16, 0.32, 0.48] : [-0.36, -0.18, 0, 0.18, 0.36]).map((z) => at(plate(poly([[-0.05 * (deep - 1) * 3, 0.01], [0.3, 0.02], [0.3, -0.035], [0.02 - 0.05 * (deep - 1) * 3, -0.05 * deep]]), 0.008), rx + 0.07, ry + 0.025, z))
    kit.add('diffuser', 'Rear diffuser', 'body', 'Slows the air leaving from under the car, which pulls the back end down.', [-0.6, -0.35, 0],
      [[...fins, at(box(0.34, 0.01, 0.95), rx + 0.23, ry + 0.03, 0, 0, 0, -0.08)], deep > 1 ? 'carbon' : 'black'])
  }
  if (spec.canards && skin) { // fins that follow the corner of the measured bumper
    const fin = (y: number, w: number) => {
      const x0 = AX.front + AX.archR + 0.215, edge = (t: number, out: number, up: number): P3 => { const th = A(x0 - 0.2 * t), a = side(th, 0), b = side(th, 1), v = (y + 0.055 * t * t - a[1]) / (b[1] - a[1]), p = side(th, v), n = normalAt(side, th, v), k = w * Math.sin(Math.min(1, t * 1.5 + 0.06) * PI * 0.5) * out - 0.004, l = Math.hypot(n.x, n.z); return [p[0] - (n.x / l) * k, p[1] + up + 0.012 * out, p[2] - (n.z / l) * k] }
      return merge([0.0025, -0.0025].map((up) => panel((t, o) => edge(t, o, up), range(0, 1, N(12)), [0, 0.5, 1], 0)).concat(panel((t, o) => edge(t, 1, lerp(-0.0025, 0.0025, o)), range(0, 1, N(12)), [0, 1], 0)))
    }
    kit.add('canards', 'Canards', 'body', 'Small corner fins that add grip at the front.', [0.6, 0, 0], [pair(merge([fin(C.sill + 0.16, 0.075), fin(C.sill + 0.27, 0.06)])), 'carbon'])
  } else if (spec.canards) {
    const can = pair(merge([0.24, 0.33].map((y, i) => at(plate(poly([[0, 0], [0.17, 0.05], [0.16, 0.075], [-0.01, 0.012]]), 0.075 - i * 0.015, 0.002), FRONT - 0.32, side(0, 0)[1] + y - 0.2, side(A(FRONT - 0.24), 0.1)[2] - 0.012, 0.12, 0.5))))
    kit.add('canards', 'Canards', 'body', 'Small corner fins that add grip at the front.', [0.6, 0, 0], [can, 'carbon'])
  }
  // ---- wing
  if (fast?.clean && spec.wing === 'none') { /* the boot lid ends in an edge of its own */ }
  else if (fast && (spec.wing === 'none' || spec.wing === 'duck')) {
    const up = spec.wing === 'duck' ? (fast.clean ? 0.055 : 0.085) : 0, fade = fast.clean ? 1 : 0.8, half = fast.half, long = fast.clean ? 0.11 : 0.3
    const blade = (k: number, v: number): P3 => { const z = lerp(-half, half, v), x = fast.edge(z) - 0.012 + long * (1 - k), d = fast.deck(x, z); return [d[0], d[1] + 0.004 + up * k * k * (1 - fade * Math.abs(v * 2 - 1) ** 5), d[2]] }
    const V = range(0, 1, N(40)), back = panel((j, v) => { const p = blade(1, v), z = lerp(-half, half, v); return [p[0] + 0.02 * j, lerp(p[1], fast.deck(p[0], z)[1] - (fast.clean ? 0.012 : 0.085), j), z] }, range(0, 1, 4), V)
    const ends = (v: number, m: number) => panel((k, j) => { const p = blade(k, v); return [p[0], p[1] - (0.035 + up * k * 0.2) * j, p[2] + m * 0.022 * j] }, range(0, 1, 12), range(0, 1, 3))
    kit.add('wing', up ? 'Ducktail' : 'Shaved tail edge', 'body', up ? 'A raised edge that breaks the airflow cleanly off the tail.' : 'The tail without its spoiler.', [-0.5, 0.75, 0], [[panel(blade, range(0, 1, 12), V), back, ...(fast.clean ? [] : [ends(0, -1), ends(1, 1)])], up ? wingMat : 'paint'])
  } else if (spec.wing !== 'none') {
    const foil = (chord: number, thick: number) => {
      const pts: [number, number][] = []
      for (const t of range(0, 1, 14)) pts.push([-t * chord, thick * 2.6 * (Math.sqrt(t) - t) * 0.55 + 0.1 * chord * t * t])
      for (const t of range(1, 0, 14).slice(1, -1)) pts.push([-t * chord, -thick * 1.4 * (Math.sqrt(t) - t) + 0.1 * chord * t * t])
      return poly(pts)
    }
    const slice = (chord: number, thick: number, span: number) => merge(range(0, 1, 13).map((t) => at(plate(foil(chord, thick), span / 14), 0, 0, lerp(-span / 2, span / 2, (t * 13 + 0.5) / 14))))
    const wx = Math.min(-REAR + 0.39, CAN1 + 0.02), deckX = Math.max(wx - 0.04, -REAR + 0.24), deckY = top(A(deckX), 0.55)[1]
    const hatch = !fast && CAN1 < -REAR + 0.3 // no deck: the wing stands on the roof edge
    if (skin && spec.wing === 'lip') { /* the car's own spoiler is one of its panels */ }
    else if (hatch && C.layered && spec.wing === 'lip') {
      // a deep roof spoiler: roof skin, a rear face with the high brake light, and a dark underside
      const V = range(0, 1, N(34)), long = 0.185, face = 0.052
      const skin = (k: number, v: number): P3 => { const b = cabin(bk + 0.03, lerp(rail1 + 0.02, PI - rail1 - 0.02, v)), e = Math.abs(v * 2 - 1); return [b[0] - long * k * (1 - 0.3 * e ** 4), b[1] + 0.006 - 0.012 * k * k, b[2] * (1 - 0.02 * k)] }
      const back = (j: number, v: number): P3 => { const p = skin(1, v), e = Math.abs(v * 2 - 1); return [p[0] + 0.016 * j, p[1] - face * j * (1 - 0.25 * e ** 6), p[2] * (1 - 0.012 * j)] }
      const below = (j: number, v: number): P3 => { const p = back(1, v), g = cabin(bk - 0.075, lerp(rail1 + 0.02, PI - rail1 - 0.02, v)); return [lerp(p[0], g[0], j), lerp(p[1], g[1], j) + 0.01 * Math.sin(j * PI), lerp(p[2], g[2], j)] }
      const cap = (v: number) => panel((k, j) => { const a = skin(k, v), g = below(1 - k, v); return [lerp(a[0], g[0], j), lerp(a[1], g[1], j), lerp(a[2], g[2], j)] }, range(0, 1, 6), [0, 1], 0)
      const lampG = panel((u, j) => { const p = back(0.12 + 0.62 * j, 0.5 + u * 0.1); return [p[0] - 0.003, p[1], p[2]] }, range(-1, 1, 10), [0, 1])
      kit.add('wing', 'Roof spoiler', 'body', 'Lengthens the roof so the air leaves cleanly, and carries the high brake light.', [-0.5, 0.95, 0], [[panel(skin, range(0, 1, 8), V, 0), panel(back, range(0, 1, 3), V, 0)], wingMat], [[panel(below, range(0, 1, 5), V, 0), cap(0), cap(1)], 'gloss'], [lampG, 'wine'])
    } else if (hatch && (spec.wing === 'lip' || spec.wing === 'duck')) {
      const long = spec.wing === 'duck' ? 0.26 : 0.16
      const blade = (d: number) => panel((k, v) => { const b = cabin(bk + 0.03, lerp(rail1 - 0.02, PI - rail1 + 0.02, v)); return [b[0] - long * k * (1 - 0.25 * Math.abs(v * 2 - 1) ** 3), b[1] + 0.006 - d * (1 - k * 0.8) - 0.018 * k * k + (spec.wing === 'duck' ? 0.05 * k * k : 0), b[2]] }, range(0, 1, 8), range(0, 1, N(30)))
      const lampG = panel((u, k) => { const b = cabin(bk + 0.03, PI / 2 + u * 0.14); return [b[0] - long * 0.985, b[1] - 0.024 + 0.012 * k + (spec.wing === 'duck' ? 0.05 : 0), b[2]] }, range(-1, 1, 10), [0, 1])
      kit.add('wing', 'Roof spoiler', 'body', 'Lengthens the roof so the air leaves cleanly, and carries the high brake light.', [-0.5, 0.95, 0], [[blade(0), blade(0.045)], wingMat], [lampG, 'redlens'])
    } else if (spec.wing === 'lip' || spec.wing === 'duck')
      kit.add('wing', spec.wing === 'duck' ? 'Ducktail' : 'Lip spoiler', 'body', 'A small edge that breaks the airflow cleanly off the tail.', [-0.5, 0.75, 0],
        [panel((u, v) => { const big = spec.wing === 'duck' ? 2.1 : 1, b = top(A(-REAR + 0.27 - 0.09 * v), u); return [b[0] - 0.05 * v * big, b[1] + 0.002 + 0.055 * big * v * v * (1 - 0.6 * Math.abs(u) ** 4), b[2]] }, range(-0.95, 0.95, N(36)), range(0, 1, 6)), wingMat])
    else {
      const swan = spec.wing === 'swan', gt = spec.wing === 'gt' || swan, h = hatch ? 0.1 : gt ? 0.33 : 0.21, span = (gt ? 1.62 : 1.42) * (WIDE / 0.885), ch = gt ? 0.29 : 0.24
      const x = hatch ? C.roofR - 0.12 : fast ? fast.edge(0) + 0.2 : wx, base = hatch ? cabin(C.roofR + 0.02, PI / 2)[1] - 0.02 : fast ? fast.deck(x - 0.1, 0.42)[1] : deckY
      const stand = (z: number) => swan ? at(plate(poly([[0.1, -0.02], [-0.04, -0.02], [0.02, h * 0.55], [0.03, h + 0.06], [-0.13, h + 0.075], [-0.13, h + 0.05], [-0.0, h + 0.1], [0.09, h + 0.09]].slice(0, 4).concat([[-0.12, h + 0.045], [-0.12, h + 0.075], [0.06, h + 0.105], [0.09, h * 0.6]]) as any), 0.012, 0.002), x, base, z)
        : at(plate(poly([[0.05, -0.02], [-0.13, -0.02], [-0.2, h - 0.01], [-0.06, h + 0.005]]), 0.012, 0.002), x, base, z)
      const end = (s: number) => at(plate(poly([[0.03, -0.045], [-ch - 0.01, -0.05], [-ch - 0.05, 0.055], [0.0, 0.035]]), 0.012, 0.002), x - 0.02, base + h, (s * span) / 2)
      kit.add(fast ? 'wing-top' : 'wing', swan ? 'Swan-neck wing' : gt ? 'GT wing' : 'Street wing', 'body', swan ? 'Hangs from above, so the underside, which does most of the work, stays clean.' : 'An upside-down aircraft wing: the faster you go, the harder it presses the rear tyres into the road.', [-0.45, 0.95, 0],
        [[at(slice(ch, 0.05, span), x - 0.02, base + h, 0, 0, 0, -0.08), ...(gt ? [at(slice(0.09, 0.02, span), x - ch - 0.0, base + h + 0.055, 0, 0, 0, -0.35)] : []), end(1), end(-1)], wingMat], [[stand(0.42), stand(-0.42)], gt ? 'alu' : 'paint'])
    }
  }
  // ---- wheel arch lips: a flat band with a crisp outer step, laid out in rings around the wheel
  if (C.archLip > 0 && !spec.bolt) {
    const w = 0.045 + C.archLip * 0.9, out = C.archLip + (spec.flare * 0.3) / 1000
    const lipOf = (ax: number) => {
      // from the sill on one side to the bumper's lower edge on the other
      const end = (dir: number) => { let a = PI / 2; for (let i = 0; i < 90; i++) { const x = ax + AX.archR * Math.cos(a), y = AX.axleY + AX.archR * Math.sin(a), low = Math.abs(x) < Math.abs(ax) ? C.sill : ax > 0 ? C.sillF : C.sillR; if (y < low + 0.012) break; a += dir * 0.025 } return a }
      return panel((a, k) => {
        const R = AX.archR - 0.001 + w * clamp(k, 0, 1), x = ax + R * Math.cos(a), y = AX.axleY + R * Math.sin(a), q = clamp(x, -REAR + 0.12, FRONT - 0.12), th = A(q)
        let lo2 = 0, hi2 = 1; for (let i = 0; i < 22; i++) { const m = (lo2 + hi2) / 2; if (side(th, m)[1] < y) lo2 = m; else hi2 = m }
        const p = side(th, (lo2 + hi2) / 2)
        return k < 0 ? [x, y, p[2] - 0.05] : [x, y, p[2] + (k > 0.9 ? -0.006 : 0.003 + out * (1 - 0.25 * k))]
      }, range(end(-1), end(1), N(44)), [-1, 0, 0.02, 0.3, 0.6, 0.86, 0.88, 1])
    }
    const [lr, ll] = both(merge([lipOf(AX.front), lipOf(AX.rear)]))
    kit.add('arch-lips', 'Wheel arch lips', 'body', 'Folded metal around the wheel openings. It stiffens the edge and covers the tyre.', [0, 0.08, 0], [[lr, ll], 'paint'])
  }
  // ---- bolt-on parts
  if (spec.bolt) {
    const over = (ax: number) => panel((a, k) => {
      const R = AX.archR + 0.004 + 0.085 * k, x = ax + R * Math.cos(a), y = AX.axleY + R * Math.sin(a)
      const p = side(A(clamp(x, -REAR + 0.3, FRONT - 0.3)), clamp((y - sill(x)) / (shoulder(x) - 0.055 - sill(x)), 0, 1))
      return [x, y, p[2] + 0.004 + (0.034 + spec.flare / 2500) * (1 - k) ** 1.4 + 0.004]
    }, range(0.12, PI - 0.12, N(34)), range(0, 1, 6))
    const rivets = (ax: number) => range(0.25, PI - 0.25, 11).map((a) => { const R = AX.archR + 0.075, x = ax + R * Math.cos(a), y = AX.axleY + R * Math.sin(a), p = side(A(clamp(x, -REAR + 0.3, FRONT - 0.3)), clamp((y - sill(x)) / (shoulder(x) - 0.055 - sill(x)), 0, 1)); return at(cyl(0.0075, 0.008, 'z', 6), x, y, p[2] + 0.012) })
    kit.add('overfenders', 'Bolt-on overfenders', 'body', 'Riveted arches that cover wider wheels without cutting new body panels.', [0, 0.1, 0], [pair(merge([over(AX.front), over(AX.rear)])), 'black'], [pair(merge([...rivets(AX.front), ...rivets(AX.rear)])), 'chrome'])
  }
  if (spec.fenderVents) {
    const x = AX.front - AX.archR - 0.05
    kit.add('fender-vents', 'Fender vents', 'body', 'Let trapped high-pressure air out from behind the front wheels.', [0.1, 0.1, 0], [pair(merge([0.42, 0.55, 0.68].map((v) => patch(side, outline([[A(x), v], [A(x - 0.12), v - 0.01], [A(x - 0.14), v + 0.055], [A(x - 0.02), v + 0.065]], 24, 0.25), 0.003, -1, 2)))), 'black'])
  }
  if (spec.roof === 'scoop') {
    const rf = (u: number, v: number): P3 => { const x = lerp(ws - 0.02, ws - 0.38, u), p = cabin(x, PI / 2 + v * 0.3); return [p[0], p[1] + 0.003 + 0.07 * Math.min(1, u * 6 + 0.75) * (1 - smooth(0.3, 1, u)) * (1 - Math.abs(v) ** 5), p[2]] }
    kit.add('roof-scoop', 'Roof scoop', 'body', 'Rally-style: feeds fresh air to the cabin or gearbox cooler.', [0, 1.1, 0], [panel(rf, range(0, 1, N(14)), range(-1, 1, N(14))), spec.roofCarbon ? 'carbon' : 'paint'], [panel((u, v) => { const a = rf(0, v), b = cabin(ws - 0.02, PI / 2 + v * 0.3); return [a[0] + 0.001, lerp(b[1], a[1] - 0.004, u), a[2]] }, [0, 1], range(-0.96, 0.96, 12)), 'black'])
  }
  if (spec.roof === 'fins') kit.add('roof-fins', 'Vortex fins', 'body', 'Small fins that help air stick to the sloping rear window and reach the wing.', [0, 1.1, 0], [range(-4, 4, 8).map((i) => { const p = cabin(bk + 0.07, PI / 2 + i * 0.1); return at(plate(poly([[0.05, 0], [-0.06, 0], [-0.065, 0.034]]), 0.004), p[0], p[1] - 0.003, p[2]) }), 'black'])
  if (spec.roof === 'rack') {
    const xs = [lerp(ws, bk, 0.18), lerp(ws, bk, 0.86)], y = Math.max(...xs.map((x) => cabin(x, PI / 2)[1])) + 0.07, w = cabin(xs[0], rail1)[2] + 0.02
    kit.add('roof-rack', 'Roof rack', 'body', 'Carries spare wheels or luggage.', [0, 1.15, 0], [[...xs.flatMap((x) => [at(cyl(0.013, w * 2 + 0.08, 'z', 14), x, y, 0), ...[1, -1].map((q) => { const p = cabin(x, rail1); return tube([[x, y, q * w], [x, lerp(y, p[1], 0.6), q * (w + 0.012)], [x, p[1], q * p[2]]], 0.01, 8, 8) })]), ...range(-2, 2, 4).map((i) => at(cyl(0.008, xs[0] - xs[1] + 0.12, 'x', 10), (xs[0] + xs[1]) / 2, y + 0.02, i * w * 0.42))], 'black'])
  }
  if (spec.roof === 'rails') {
    const r = range(ws - 0.12, bk + 0.1, 12).map((x, i) => { const p = cabin(x, rail1 + 0.02); return [p[0], p[1] + (i === 0 || i === 12 ? -0.006 : 0.024), p[2]] as P3 })
    kit.add('roof-rails', 'Roof rails', 'body', 'Mounting points for cross bars, boxes and tents.', [0, 1.12, 0], [pair(tube(r, 0.011, 60, 10)), 'alu'])
  }
  if (spec.steps !== 'none') {
    const x0 = AX.front - AX.archR - 0.05, x1 = AX.rear + AX.archR + 0.05, y = C.sill - 0.055, z = side(A(0), 0.05)[2]
    if (spec.steps === 'board') kit.add('steps', 'Running boards', 'body', 'A flat step that makes a tall car easier to climb into.', [0, -0.3, 0], [pair(at(box(x0 - x1, 0.05, 0.17, 0.02), (x0 + x1) / 2, y, z + 0.015)), 'black'], [pair(merge([at(box(x0 - x1 + 0.004, 0.018, 0.012, 0.004), (x0 + x1) / 2, y + 0.004, z + 0.1), ...(C.layered ? [] : range(0, 1, 5)).map((t) => at(box((x0 - x1) * 0.12, 0.004, 0.09, 0.001), lerp(x0 - 0.18, x1 + 0.18, t), y + 0.027, z + 0.03))])), 'alu'])
    else kit.add('steps', 'Rock sliders', 'body', 'Steel tubes that take the hit when the car drops onto a rock.', [0, -0.3, 0], [pair(merge([tube([[x0, y + 0.02, z - 0.04], [x0 - 0.12, y, z + 0.09], [x1 + 0.12, y, z + 0.09], [x1, y + 0.02, z - 0.04]], 0.028, 50, 12), at(cyl(0.028, x0 - x1, 'x', 14), (x0 + x1) / 2, y, z - 0.05), ...range(0.12, 0.88, 5).map((t) => at(cyl(0.017, 0.15, 'z', 10), lerp(x0, x1, t), y, z + 0.02))])), 'black'])
  }
  if (spec.bar !== 'none') {
    const f0 = side(0, 0.1), x = f0[0] + 0.1, y0 = f0[1] + 0.02, y1 = shoulder(FRONT) - 0.06, w = WIDE * 0.5
    const hoop = tube([[x - 0.1, y0, w * 1.02], [x, y0 + 0.08, w], [x - 0.02, y1 - 0.08, w * 0.94], [x - 0.04, y1, w * 0.78], [x - 0.02, y1 + 0.01, 0], [x - 0.04, y1, -w * 0.78], [x - 0.02, y1 - 0.08, -w * 0.94], [x, y0 + 0.08, -w], [x - 0.1, y0, -w * 1.02]], 0.03, 90, 14)
    const mid = tube([[x - 0.01, lerp(y0, y1, 0.55), w * 0.97], [x + 0.02, lerp(y0, y1, 0.55), 0], [x - 0.01, lerp(y0, y1, 0.55), -w * 0.97]], 0.022, 30, 12)
    const wings = pair(tube([[x - 0.02, y0 + 0.2, w], [x - 0.1, y0 + 0.22, WIDE * 0.82], [x - 0.36, y0 + 0.22, WIDE + 0.0]], 0.024, 24, 12))
    if (spec.bar === 'bull') kit.add('bull-bar', 'Bull bar', 'body', 'Protects the lamps and radiator from animals and branches.', [1.15, -0.05, 0], [[hoop, mid], 'chrome'], [at(plate(poly([[-0.16, 0], [0.02, 0.02], [0.0, 0.16], [-0.12, 0.05]]), w * 1.8, 0.004), x - 0.06, y0 - 0.06, 0), 'alu'])
    else {
      const by = y0 + 0.13
      kit.add('winch-bar', 'Winch bumper', 'body', 'A steel off-road bumper with a winch that can pull the car out of mud.', [1.15, -0.05, 0],
        [[at(box(0.2, 0.2, w * 2.1, 0.03), x - 0.05, by, 0), pair(at(box(0.18, 0.15, 0.34, 0.03), x - 0.13, by + 0.02, w * 1.32, 0, 0.42)), wings, tube([[x - 0.06, by + 0.08, w * 0.6], [x - 0.02, by + 0.34, w * 0.5], [x - 0.02, by + 0.34, -w * 0.5], [x - 0.06, by + 0.08, -w * 0.6]], 0.026, 50, 12)], 'black'],
        [[at(cyl(0.05, 0.3, 'z', 28), x - 0.03, by + 0.14, 0), at(box(0.02, 0.07, 0.24, 0.01), x + 0.055, by, 0)], 'steel'], [pair(at(new THREE.TorusGeometry(0.035, 0.012, 10, 24), x + 0.08, by - 0.02, w * 0.72, 0, PI / 2)), 'red'])
    }
  }
  if (spec.snorkel) {
    const base = top(A(cowl + 0.12), 0.95), o = (x: number, p: number, d: number): P3 => { const q = cabin(x, p); return [q[0] + 0.03, q[1] + 0.01, q[2] + d] }
    const up = o(ws + 0.08, rail0 - 0.02, 0.05), pipe = tube([[base[0] + 0.12, base[1] - 0.16, base[2] + 0.02], [base[0], base[1] - 0.03, base[2] + 0.05], o(CAN0 - 0.2, 0.12, 0.06), o(lerp(CAN0, ws, 0.55), 0.32, 0.055), up, [up[0], up[1] + 0.12, up[2]]], 0.034, 60, 14)
    kit.add('snorkel', 'Snorkel', 'induction', 'Moves the engine’s air intake to roof height for deep water and dust.', [0.2, 0.3, 0.7], [[pipe, at(box(0.11, 0.13, 0.09, 0.025), up[0] + 0.02, up[1] + 0.16, up[2])], 'black'], [at(box(0.01, 0.1, 0.066, 0.004), up[0] + 0.078, up[1] + 0.16, up[2]), 'trim'])
  }
  if (spec.lightbar) {
    const p = cabin(ws - 0.06, PI / 2), w = Math.min(1.2, cabin(ws - 0.06, rail1)[2] * 2)
    kit.add('light-bar', 'Roof light bar', 'glass', 'A row of bright LEDs for dark trails. Not legal on the road.', [0.15, 1.2, 0], [[at(box(0.07, 0.07, w, 0.012), p[0], p[1] + 0.075, 0), ...[1, -1].map((q) => at(box(0.03, 0.09, 0.02, 0.004), p[0], p[1] + 0.03, q * w * 0.44))], 'black'], [range(-0.5, 0.5, 13).slice(0, -1).map((t) => at(box(0.008, 0.045, w * 0.062, 0.006), p[0] + 0.036, p[1] + 0.077, (t + 0.0385) * w * 0.95)), 'lens'])
  }
  if (spec.flaps) kit.add('mud-flaps', 'Mud flaps', 'body', 'Stop the wheels throwing stones at the car and the cars behind.', [0, -0.2, 0], [pair(merge([AX.front, AX.rear].map((x) => at(box(0.012, 0.3, 0.27, 0.004), x - AX.archR - 0.03, C.sill - 0.07, WIDE - 0.16, 0, 0, 0.06)))), 'rubber'])
  if (C.badge) {
    const p = side(PI, lerp(split, 1, 0.52)), g = new THREE.PlaneGeometry(0.62, 0.0775, 8, 2).toNonIndexed()
    g.rotateY(-PI / 2); g.translate(p[0] - 0.007, p[1], 0)
    const b = kit.add('badge', 'Rear lettering', 'body', 'Change the words on the Tune screen.', [-1.0, 0.1, 0]), m = new THREE.Mesh(g); m.userData.mat = 'badge'; m.name = 'Rear lettering'; b.inner.add(m)
  }
  if (spec.louvers) {
    const xs = along(bk - 0.05, CAN1 + 0.12, 7)
    kit.add('louvers', 'Rear window louvers', 'body', 'Slats that keep the sun out while you can still see through.', [-0.45, 1.0, 0], [xs.slice(0, -1).map((x, i) => panel((u, v) => { const a = cabin(x, PI / 2 + v * (PI / 2 - rail1 - 0.05)), b = cabin(xs[i + 1], PI / 2 + v * (PI / 2 - rail1 - 0.05)); return [lerp(a[0], b[0], u * 0.8), lerp(a[1], b[1], u * 0.8) + 0.012 + 0.03 * u, lerp(a[2], b[2], u * 0.8)] }, [0, 0.5, 1], range(-1, 1, 14), 0.006)), 'black'])
  }
  if (spec.hook) { const u = -0.24, p = side(u, 0.12); kit.add('tow-hook', 'Tow hook', 'body', 'A strong ring for pulling the car out of gravel. Racing rules require one.', [0.9, -0.1, 0], [at(new THREE.TorusGeometry(0.034, 0.009, 10, 28), p[0] + 0.07, p[1], p[2], PI / 2), 'red'], [at(cyl(0.009, 0.08, 'x', 10), p[0] + 0.005, p[1], p[2]), 'red']) }
  if (spec.graphics === 'racing') {
    const lane = (z0: number, z1: number) => {
      const on = (g: Surface, us: number[], c: (z: number, u: number) => number, up: number) => panel((u, k) => { const s = c(lerp(z0, z1, k), u), p = g(u, s), rise = spec.hood === 'cowl' && g === top && p[0] > cowl - 0.05 ? 0.002 + 0.06 * smooth(0, 1, clamp((hoodTip - 0.3 - p[0]) / (hoodTip - 0.3 - cowl), 0, 1)) * Math.max(0, 1 - Math.abs(s / 0.42) ** 5) : 0; return [p[0], p[1] + up + rise, p[2]] }, us, [0, 0.5, 1])
      const flat = (z: number, th: number) => clamp(z / (side(Math.abs(th), 1.3)[2] || 1), -0.98, 0.98)
      const roofP = (z: number, x: number) => { let a = rail1, b = PI - rail1; for (let i = 0; i < 24; i++) { const m = (a + b) / 2; if (cabin(x, m)[2] > z) a = m; else b = m } return (a + b) / 2 }
      if (skin) { // on a measured body the stripes run from edge to edge of the hood and the roof
        const net = shellOf(skin, () => 0, morphOf(skin.from, car))
        const thAt = (x: number) => { let a = 0, b = PI / 2; for (let i = 0; i < 26; i++) { const m = (a + b) / 2; if (side(m, 1.3)[0] > x) a = m; else b = m } return (a + b) / 2 }
        const run = (part: 'hood' | 'roof') => {
          const rim = skin.panels.find((t) => t.p === part && t.f === part && t.m === 'paint')?.r[0]; if (!rim) return []
          const w = skin.nets[part].warp ?? 1, along = (z: number) => (Math.asin(clamp(z / w, -1, 1)) * 2) / PI
          const ends = (z: number) => { const a = Math.abs(along(z)), x: number[] = []; rim.forEach((q, i) => { const o = rim[(i + 1) % rim.length]; if (q[0] !== o[0] && Math.min(q[0], o[0]) <= a && a <= Math.max(q[0], o[0])) x.push(lerp(q[1], o[1], (a - q[0]) / (o[0] - q[0]))) }); return [Math.max(...x) - 0.002, Math.min(...x) + 0.002] }
          return [panel((u, k) => {
            const z = lerp(z0, z1, k), [x0, x1] = ends(z), p = net.on[part](along(z), lerp(x0, x1, u)), hump = part === 'hood' && spec.hood === 'cowl' ? 0.06 * smooth(0, 1, clamp((hoodTip - 0.3 - p[0]) / (hoodTip - 0.3 - cowl), 0, 1)) * Math.max(0, 1 - Math.abs(z / side(thAt(p[0]), 1.3)[2] / 0.42) ** 5) : 0
            return [p[0], p[1] + hump + 0.0035, z]
          }, range(0, 1, N(30)), [0, 0.25, 0.5, 0.75, 1])]
        }
        return [...run('hood'), ...run('roof')]
      }
      return [on(top, range(A(hoodTip), A(cowl - 0.015), N(24)), flat, 0.0035), on(cabin, range(ws - 0.005, bk + 0.005, N(14)), roofP, 0.0035), on(top, range(A(deck), A(deckEnd), N(6)), flat, 0.0035)]
    }
    kit.add('stripes', 'Racing stripes', 'body', 'Twin stripes over the hood, roof and tail.', [0, 0.72, 0], [[...lane(0.06, 0.26), ...lane(-0.26, -0.06)], 'paint2'])
  }
  if (spec.graphics === 'blades') {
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
    const g = pair(merge([blade(doorF + 0.2, doorR - 0.18, 0.42, 0.62, 0.085), blade(doorF - 0.1, doorR - 0.1, 0.24, 0.42, 0.05), blade(doorF - 0.4, doorR - 0.2, 0.66, 0.84, 0.035)]))
    kit.add('stripes', 'Side graphics', 'body', 'Vinyl wrap cut to shape. It adds nothing but attitude.', [0, 0.05, 0], [g, 'paint2'])
  }
  // ---- structure underneath
  const liner = (x: number) => pair(at(turned([[AX.archR + 0.004, -0.15], [AX.archR + 0.004, 0.1], [0.05, 0.1]].reverse() as any, 'z', 36), x, AX.axleY, WIDE - 0.165, PI))
  const liners = merge([AX.front, AX.rear].map((x) => liner(x)))
  // a measured body narrows towards the sills: the liner's edge stays behind its skin all the way round
  if (car.skin) {
    const p = liners.attributes.position
    for (let i = 0; i < p.count; i++) {
      const z = p.getZ(i), x = p.getX(i), ax = x > 0 ? AX.front : AX.rear
      if (Math.abs(z) > WIDE - 0.1 && Math.hypot(x - ax, p.getY(i) - AX.axleY) > AX.archR - 0.01) p.setZ(i, Math.sign(z) * Math.min(Math.abs(z), Math.abs(side(A(x), 0)[2]) - 0.014))
    }
  }
  // keep only the part of the liner above the road line
  const pos = liners.attributes.position, keep: number[] = []
  for (let i = 0; i < pos.count; i += 3) if (Math.min(pos.getY(i), pos.getY(i + 1), pos.getY(i + 2)) > AX.axleY - 0.14) keep.push(i, i + 1, i + 2)
  liners.setIndex(keep)
  kit.add('liners', 'Wheel arch liners', 'body', 'Stop mud and stones from the tyres hitting the engine bay and body.', [0, -0.15, 0], [liners, 'black'])
  const rail = tube([[1.95, 0.36, 0.47], [1.3, 0.4, 0.42], [0.8, 0.24, 0.42], [-0.6, 0.22, 0.45], [-1.2, 0.4, 0.42], [-2.05, 0.4, 0.42]], 0.032, N(40), 4)
  const fit = fitter(C)
  const floor = kit.add('chassis', 'Floor and frame rails', 'body', 'The backbone of the car. Everything else bolts to it.', [0, -0.55, 0],
    [[pair(rail), at(box(0.06, 0.09, 0.96), 1.98, 0.4, 0), at(box(0.06, 0.09, 1.1), -2.06, 0.42, 0)], 'steel'],
    [[at(box(1.75, 0.012, 0.62), -0.18, 0.2, 0.48), at(box(1.75, 0.012, 0.62), -0.18, 0.2, -0.48), at(box(1.6, 0.012, 0.36, 0.005), -0.1, 0.33, 0), at(box(1.6, 0.13, 0.012), -0.1, 0.265, 0.18), at(box(1.6, 0.13, 0.012), -0.1, 0.265, -0.18),
      at(box(0.012, 0.52, 1.3), 0.73, 0.55, 0), at(box(0.85, 0.012, 1.0), -1.63, 0.52, 0), at(box(0.45, 0.012, 0.9), -1.1, 0.45, 0, 0, 0, -0.32)], 'black'])
  for (const m of floor.meshes) { fit.warp(m.geometry); fit.under(m.geometry) }
  return { cowl }
}
