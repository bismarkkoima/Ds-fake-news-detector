import { G, P3, PI, around, at, box, clamp, cyl, gear, lerp, merge, mirrorZ, outline, pair, panel, plate, poly, range, smooth, spring, taper, tube, turned } from './geo'
import * as THREE from 'three'
import { CAR } from './body'
import { Kit, Mat, Part } from './kit'
import { OwnWheel, wheelParts } from './skin'

export interface ChassisSpec {
  rim: number; spokes: number; dish: number; ride: number; style: 'star' | 'split' | 'twin' | 'flare' | 'mesh' | 'turbofan' | 'turbine' | 'double' | 'steel' | 'own'; tyre: number; own?: OwnWheel
  tip: 'hidden' | 'single' | 'dual' | 'quad' | 'centre' | 'side'; harness: boolean; twoTone: boolean; seats: number; ownCabin?: boolean; rhd: boolean; screens: boolean; awd: boolean
  brake: 'stock' | 'sport' | 'race'
  exhaust: 'stock' | 'sport' | 'race'
  nitrous: number
  cage: boolean
}
export interface Mounts { rear: number; exhaustOut: P3; engineW: number }

export function wheelGeo(rimInch: number, spokes: number, dish: number, hi: number, style: ChassisSpec['style'] = 'star', TYRE = 0.325) {
  const r = (rimInch * 0.0254) / 2 + 0.008, w = 0.118
  const seg = Math.round(56 * hi)
  const tyre = turned([[r, -w + 0.012], [r + 0.012, -w], [lerp(r, TYRE, 0.55), -w - 0.004], [TYRE - 0.014, -w + 0.008], [TYRE - 0.002, -w + 0.026],
    [TYRE, -0.068], [TYRE - 0.007, -0.066], [TYRE - 0.007, -0.056], [TYRE, -0.054], [TYRE, -0.024], [TYRE - 0.007, -0.022], [TYRE - 0.007, -0.012], [TYRE, -0.01],
    [TYRE, 0.01], [TYRE - 0.007, 0.012], [TYRE - 0.007, 0.022], [TYRE, 0.024], [TYRE, 0.054], [TYRE - 0.007, 0.056], [TYRE - 0.007, 0.066], [TYRE, 0.068],
    [TYRE - 0.002, w - 0.026], [TYRE - 0.014, w - 0.008], [lerp(r, TYRE, 0.82), w - 0.0005], [lerp(r, TYRE, 0.8), w - 0.004], [lerp(r, TYRE, 0.77), w - 0.004], [lerp(r, TYRE, 0.75), w + 0.002], [lerp(r, TYRE, 0.45), w + 0.005], [lerp(r, TYRE, 0.43), w + 0.001], [lerp(r, TYRE, 0.4), w + 0.001], [lerp(r, TYRE, 0.38), w + 0.005], [r + 0.03, w + 0.004], [r + 0.024, w + 0.008], [r + 0.014, w + 0.007], [r + 0.01, w], [r, w - 0.012]], 'z', seg)
  const barrel = turned([[r - 0.028, -w + 0.02], [r + 0.002, -w + 0.006], [r + 0.004, -w + 0.014], [r - 0.012, -w + 0.03], [r - 0.03, -0.03], [r - 0.03, 0.05], [r - 0.012, w - 0.03], [r + 0.004, w - 0.014], [r + 0.003, w - 0.003], [r - 0.012, w - 0.004], [r - 0.02, w - 0.018]], 'z', seg)
  // spokes: a tapered beam that bows from the hub to the rim lip
  const face = w - 0.022, hub = face - dish / 1000
  const spoke = (thin = 1, twist = 0, grow = 1) => {
    const wide = Math.min(0.05, (0.72 * 2 * PI * 0.07) / spokes) , out = Math.min(0.075, (1.5 * r) / spokes) * thin
    const pts: P3[] = []
    const g = new THREE.BufferGeometry(), idx: number[] = [], M = 10
    for (const t of range(0, 1, M)) {
      const rad = lerp(0.045, r - 0.014, t), z = lerp(hub, face, t ** 1.8), half = lerp(wide * thin, out * 0.62 * grow, t ** 0.8) * (0.5 - 0.12 * Math.sin(t * PI)), d = lerp(0.036, 0.022, t)
      const a = twist * t ** 0.8, turn = (y: number, zz: number): P3 => [rad * Math.cos(a) - y * Math.sin(a), rad * Math.sin(a) + y * Math.cos(a), zz]
      pts.push(turn(-half, z - d), turn(-half, z - 0.006), turn(-half * 0.45, z), turn(half * 0.45, z), turn(half, z - 0.006), turn(half, z - d))
    }
    for (let i = 0; i < M; i++) for (let j = 0; j < 6; j++) {
      const a = i * 6 + j, b = i * 6 + ((j + 1) % 6)
      idx.push(a, a + 6, b, b, a + 6, b + 6)
    }
    g.setAttribute('position', new THREE.Float32BufferAttribute(pts.flat(), 3))
    g.setIndex(idx)
    const f = g.toNonIndexed()
    f.computeVertexNormals()
    return f
  }
  const rise = (q: number) => (style === 'double' ? lerp(hub, face + 0.001, smooth(0.1, 0.44, q)) + 0.017 * smooth(0.72, 1.04, q) : lerp(hub, face, clamp((q * (r - 0.012) - 0.045) / (r - 0.057), 0, 1) ** 1.8))
  /** A flat-faced bar along a bent line: [out from the hub, sideways, half width], all as fractions of the rim. */
  const bar = (line: P3[], drop: number, deep: number) => {
    const pts: P3[] = [], idx: number[] = [], rows: P3[] = [], R = r - 0.012
    line.slice(1).forEach((b, i) => { const a = line[i]; for (const t of range(0, 1, 6)) if (t || !i) rows.push([lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)]) })
    rows.forEach(([x, y, w], i) => {
      const p = rows[Math.max(0, i - 1)], q = rows[Math.min(rows.length - 1, i + 1)], l = Math.hypot(q[0] - p[0], q[1] - p[1]), nx = -(q[1] - p[1]) / l, ny = (q[0] - p[0]) / l
      const put = (k: number, d: number): P3 => { const u = (x + nx * w * k) * R, v = (y + ny * w * k) * R; return [u, v, rise(Math.hypot(u, v) / R) - drop - d] }
      pts.push(put(-1, deep), put(-1, 0.002), put(-0.82, 0), put(0.82, 0), put(1, 0.002), put(1, deep))
    })
    for (let i = 0; i < rows.length - 1; i++) for (let j = 0; j < 6; j++) { const a = i * 6 + j, b = i * 6 + ((j + 1) % 6); idx.push(a, a + 6, b, b, a + 6, b + 6) }
    for (const e of [0, (rows.length - 1) * 6]) idx.push(...(e ? [e, e + 1, e + 5, e + 1, e + 4, e + 5, e + 1, e + 2, e + 4, e + 2, e + 3, e + 4] : [0, 5, 1, 1, 5, 4, 1, 4, 2, 2, 4, 3]))
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pts.flat(), 3)); g.setIndex(idx)
    const f = g.toNonIndexed(); f.computeVertexNormals(); return f
  }
  // twin: every arm is a pair of polished double bars over a black body
  const fold = 6 / spokes, both = (l: P3[]) => [l, l.map(([x, y, w]) => [x, -y, w] as P3)].map((q) => q.map(([x, y, w]) => { const a = Math.atan2(y, x) * fold, d = Math.hypot(x, y); return [d * Math.cos(a), d * Math.sin(a), w * Math.min(1, fold)] as P3 }))
  // double: pairs of straight spokes; the bright edges that face each other run down to the hub, the outer ones stop halfway
  const doubled = (line: P3[], drop: number, deep: number): G => { const k = Math.min(1.5, 5 / spokes); return merge(range(0, 2 * spokes - 1, 2 * spokes - 1).map((i) => bar(line.map(([x, y, w]) => { const a = PI / 2 + (PI / spokes) * (i + 0.5), v = y * k * (i % 2 ? -1 : 1); return [x * Math.cos(a) - v * Math.sin(a), x * Math.sin(a) + v * Math.cos(a), w * k] as P3 }), drop, deep))) }
  const twin = style === 'twin', wide = Math.min(1.5, 10 / spokes)
  // flare: flat spokes that widen into the rim, in close pairs, each with a lower step along its edges
  const paired = (line: P3[], drop: number, deep: number): G => merge(range(0, spokes - 1, spokes - 1).map((i) => bar(line.map(([x, y, w]) => { const a = PI / 2 + ((2 * PI) / spokes) * i + (spokes % 2 ? 0 : (i % 2 ? -1 : 1) * 0.035 * wide * (1.4 - x)); return [x * Math.cos(a) - y * Math.sin(a), x * Math.sin(a) + y * Math.cos(a), w * wide] as P3 }), drop, deep)))
  const dark = style === 'double' ? doubled([[1.04, 0, 0.082], [0.8, 0, 0.066], [0.6, 0.002, 0.05], [0.42, 0.006, 0.04], [0.3, 0.008, 0.036], [0.17, 0.008, 0.036]], 0.0045, 0.034) : style === 'flare' ? paired([[0.995, 0, 0.2], [0.86, 0, 0.13], [0.66, 0, 0.09], [0.4, 0, 0.08], [0.2, 0, 0.086]], 0.006, 0.026) : twin ? around(merge(both([[1.0, 0.222, 0.098], [0.4, 0.082, 0.062], [0.2, 0.04, 0.045]]).map((l) => bar(l, 0.007, 0.024))), spokes, 'z', PI / 2 + PI / spokes) : null
  // turbine: broad blades that run straight out from the hub, bend, and sweep back as they widen; one edge stands a little higher
  const turbine = () => {
    const wide = Math.min(1.5, 10 / spokes), R = r - 0.012, K: P3[] = [[0.17, 0.2, 0.05], [0.29, 0.2, 0.044], [0.385, 0.17, 0.046], [0.47, 0.08, 0.058], [0.61, -0.035, 0.08], [0.79, -0.13, 0.106], [0.995, -0.205, 0.13]]
    const rows = range(0, 1, 36).map((t) => { const q = t * (K.length - 1), i = Math.min(K.length - 2, Math.floor(q)), k = q - i, g = (j: number) => K[clamp(j, 0, K.length - 1)]; return [0, 1, 2].map((c) => 0.5 * (2 * g(i)[c] + (g(i + 1)[c] - g(i - 1)[c]) * k + (2 * g(i - 1)[c] - 5 * g(i)[c] + 4 * g(i + 1)[c] - g(i + 2)[c]) * k * k + (3 * g(i)[c] - g(i - 1)[c] - 3 * g(i + 1)[c] + g(i + 2)[c]) * k ** 3)) as P3 })
    const xy = rows.map(([d, a]) => [d * Math.cos(a), d * Math.sin(a)]), cut = rows.map(([d, , w], i) => {
      const p = xy[Math.max(0, i - 1)], q = xy[Math.min(xy.length - 1, i + 1)], l = Math.hypot(q[0] - p[0], q[1] - p[1]), nx = -(q[1] - p[1]) / l, ny = (q[0] - p[0]) / l, tilt = 0.007 * smooth(0.3, 0.7, d)
      const put = (k: number, deep: number): P3 => { const u = (xy[i][0] + nx * w * wide * k) * R, v = (xy[i][1] + ny * w * wide * k) * R; return [u, v, lerp(hub, face + 0.006, clamp((Math.hypot(u, v) - 0.045) / (R - 0.045), 0, 1) ** 1.2) - deep] }
      return [put(-1, 0.03), put(-1, 0.0025 + tilt), put(-0.92, tilt), put(0.9, 0), put(1, 0.0025), put(1, 0.032)]
    })
    // every face of the blade is its own strip, so its edges stay crisp and its length stays smooth
    return merge(range(0, 4, 4).map((j) => { const g = new THREE.BufferGeometry(), idx: number[] = []; g.setAttribute('position', new THREE.Float32BufferAttribute(cut.flatMap((c) => [...c[j], ...c[j + 1]]), 3)); for (let i = 0; i < cut.length - 1; i++) { const a = i * 2; idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3) } g.setIndex(idx); g.computeVertexNormals(); return g.toNonIndexed() }))
  }
  const arms = (): G => {
    if (style === 'turbine') return merge([around(turbine(), spokes, 'z', PI / 2), turned([[r - 0.03, face - 0.012], [r - 0.022, face - 0.001], [r - 0.006, face + 0.004], [r - 0.002, face - 0.004]].reverse() as any, 'z', seg), turned([[0.03, hub + 0.004], [0.062, hub + 0.002], [0.076, hub - 0.003], [0.082, hub - 0.014]].reverse() as any, 'z', 48)])
    if (style === 'double') return merge([doubled([[1.045, 0.062, 0.0235], [0.8, 0.05, 0.02], [0.6, 0.037, 0.0165], [0.42, 0.027, 0.0165], [0.3, 0.02, 0.018], [0.15, 0.012, 0.022]], 0, 0.012), doubled([[1.045, -0.062, 0.0235], [0.8, -0.05, 0.019], [0.68, -0.042, 0.0145], [0.58, -0.034, 0.002]], 0, 0.012),
      turned([[r - 0.004, w - 0.012], [r - 0.0025, w + 0.0015], [r + 0.001, w + 0.0065], [r + 0.009, w + 0.0085], [r + 0.012, w + 0.0055]].reverse() as any, 'z', seg), turned([[0.033, hub - 0.006], [0.036, hub + 0.003], [0.052, hub + 0.002], [0.058, hub - 0.008]].reverse() as any, 'z', 48)])
    if (twin) return merge([around(merge([...both([[0.985, 0.282, 0.036], [0.4, 0.115, 0.027], [0.27, 0.058, 0.024], [0.15, 0.03, 0.026]]), ...both([[0.99, 0.155, 0.04], [0.42, 0.045, 0.021], [0.33, 0.036, 0.004]])].map((l) => bar(l, 0, 0.012))), spokes, 'z', PI / 2 + PI / spokes),
      turned([[r - 0.02, face - 0.004], [r - 0.02, face + 0.002], [r - 0.004, face + 0.006], [r - 0.002, face - 0.004]].reverse() as any, 'z', seg), turned([[0.03, hub - 0.004], [0.034, hub + 0.0015], [0.046, hub + 0.0015], [0.05, hub - 0.006]].reverse() as any, 'z', 48)])
    const n = spokes, step = PI / n
    if (style === 'flare') return merge([paired([[0.99, 0, 0.178], [0.92, 0, 0.142], [0.8, 0, 0.096], [0.66, 0, 0.074], [0.42, 0, 0.064], [0.2, 0, 0.07]], 0, 0.014),
      turned([[r - 0.03, face - 0.012], [r - 0.022, face - 0.001], [r - 0.006, face + 0.004], [r - 0.002, face - 0.004]].reverse() as any, 'z', seg), turned([[0.036, hub + 0.0015], [0.08, hub + 0.0005], [0.09, hub - 0.008]].reverse() as any, 'z', 48)])
    if (style === 'split') return around(merge([spoke(0.8, step * 0.42, 2.1), spoke(0.8, -step * 0.42, 2.1)]), n, 'z', PI / 2)
    if (style === 'mesh') return merge([around(spoke(0.4, step * 1.05), n * 2, 'z', PI / 2), around(spoke(0.4, -step * 1.05), n * 2, 'z', PI / 2)])
    if (style === 'turbofan') return merge([around(spoke(0.7, 0.5), n * 2, 'z', PI / 2), turned([[r * 0.8, face - 0.004], [r * 0.9, face + 0.002], [r - 0.012, face - 0.002], [r - 0.012, face - 0.01], [r * 0.8, face - 0.012]].reverse() as any, 'z', seg), turned([[0.045, hub + 0.002], [r * 0.42, lerp(hub, face, 0.5)], [r * 0.42, lerp(hub, face, 0.5) - 0.01], [0.045, hub - 0.01]].reverse() as any, 'z', seg)])
    if (style === 'steel') { // pressed disc with a ring of oval openings
      const sh = new THREE.Shape().absarc(0, 0, r - 0.016, 0, 2 * PI, false) as THREE.Shape
      const k = Math.max(6, n)
      for (let i = 0; i < k; i++) { const a = (i / k) * 2 * PI; sh.holes.push(new THREE.Path().absellipse(Math.cos(a) * r * 0.7, Math.sin(a) * r * 0.7, r * 0.1, Math.min(r * 0.2, (r * 1.7) / k), 0, 2 * PI, true, a)) }
      const g = plate(sh, 0.012, 0.002, 20), q = g.attributes.position as THREE.BufferAttribute
      for (let i = 0; i < q.count; i++) { const d = Math.hypot(q.getX(i), q.getY(i)) / r; q.setZ(i, q.getZ(i) + lerp(hub - 0.008, face - 0.03, Math.min(1, d ** 2)) + 0.012 * Math.exp(-(((d - 0.45) / 0.1) ** 2))) }
      const f = g.index ? g.toNonIndexed() : g; f.computeVertexNormals(); return f
    }
    return around(spoke(), n, 'z', PI / 2)
  }
  const hubG = turned([[0.02, hub - 0.05], [0.072, hub - 0.05], [0.074, hub - 0.012], [0.062, hub - 0.002], [0.034, hub + 0.001], [0.032, hub + 0.012], [0, hub + 0.014]], 'z', 32)
  const nut = at(cyl(0.0095, 0.018, 'z', 6), 0.052, 0, hub + 0.002)
  return { tyre, barrel: merge([barrel, hubG]), arms: arms(), dark, nuts: style === 'turbine' || style === 'double' ? turned([[0, hub + 0.009], [0.024, hub + 0.0085], [0.03, hub + 0.006], [0.031, hub + 0.001]].reverse() as any, 'z', 40) : style === 'flare' ? around(at(cyl(0.0105, 0.012, 'z', 6), 0.062, 0, hub), 5, 'z', PI / 2) : around(twin ? at(cyl(0.0095, 0.018, 'z', 6), 0.066, 0, hub - 0.004) : nut, twin ? spokes : 5, 'z', twin ? PI / 2 : 0) }
}

export function buildChassis(kit: Kit, s: ChassisSpec, m: Mounts, hi: number) {
  const spin: Part[] = []
  const Y = CAR.axleY, T = CAR.track
  const corners = [['fr', 'Front right', CAR.front, 1], ['fl', 'Front left', CAR.front, -1], ['rr', 'Rear right', CAR.rear, 1], ['rl', 'Rear left', CAR.rear, -1]] as const
  // the wheel that came with the car, when it brought one
  const own = s.style === 'own' ? s.own : undefined, W = wheelGeo(s.rim, s.spokes, own ? 80 : s.dish, hi, s.style, s.tyre), mine = own ? wheelParts(own, s.rim) : []
  const discR = { stock: 0.142, sport: 0.165, race: 0.182 }[s.brake]
  const low = s.ride / 1000

  for (const [id, label, x, side] of corners) {
    const f = (g: G) => (side > 0 ? g.clone() : mirrorZ(g)), turn = (g: G) => (side < 0 && (own ? own.turn : s.style === 'turbine') ? g.clone().rotateY(PI) : f(g)) // turbine blades sweep the same way on both sides, like on the real wheels
    const front = x > 0
    const wheel = kit.add('wheel-' + id, label + ' wheel', 'wheels', 'Alloy rim and radial tyre. A bigger rim leaves room for bigger brakes; the tyre is the only thing touching the road.', [0, 0, 1.15 * side],
      [f(W.tyre), 'rubber'], [f(W.barrel), s.twoTone ? 'gloss' : own ? own.back : 'rim'], ...(own ? mine.map(([g, m]): [G, Mat] => [turn(g), m]) : [[turn(W.arms), 'rim'], [f(W.nuts), 'chrome']] as [G, Mat][]), ...(W.dark ? [[f(W.dark), s.twoTone ? 'gloss' : 'rim'] as [G, Mat]] : []))
    wheel.inner.position.set(x, Y, T * side)
    spin.push(wheel)
    const holes: G[] = []
    for (let i = 0; i < 24; i++) for (const q of [0.72, 0.84]) {
      const a = ((i + (q > 0.8 ? 0.5 : 0)) / 24) * 2 * PI
      holes.push(at(cyl(0.0035, 0.031, 'z', 6), Math.cos(a) * discR * q, Math.sin(a) * discR * q, -0.015))
    }
    const disc = kit.add('disc-' + id, label + ' brake disc', 'brakes', 'The pads squeeze this iron disc to slow the wheel. The holes shed heat and water.', [0, 0, 0.82 * side],
      [f(merge([turned([[discR * 0.58, -0.028], [discR, -0.028], [discR, -0.018]], 'z', 48), turned([[discR, -0.012], [discR, -0.002], [discR * 0.58, -0.002]], 'z', 48), around(at(box(discR * 0.4, 0.004, 0.007), discR * 0.79, 0, -0.015), 28, 'z')])), 'steel'],
      [f(merge([turned([[0.03, 0.028], [0.07, 0.028], [discR * 0.58, 0.0], [discR * 0.58, -0.02]], 'z', 32), ...(s.brake === 'stock' ? [] : holes)])), 'iron'])
    disc.inner.position.set(x, Y, (T - 0.05) * side)
    spin.push(disc)
    const pots = s.brake === 'stock' ? 1 : s.brake === 'sport' ? 2 : 3
    const caliperShape = new THREE.Shape()
    const a0 = front ? PI - 0.62 : -0.62, a1 = a0 + 1.24
    caliperShape.absarc(0, 0, discR + 0.022, a0, a1, false)
    caliperShape.absarc(0, 0, discR * 0.62, a1, a0, true)
    const cal = merge([at(plate(caliperShape, 0.075, 0.006), 0, 0, -0.015), ...range(-0.35, 0.35, Math.max(1, pots - 1)).map((d) => {
      const a = PI * (front ? 1 : 0) + (pots === 1 ? 0 : d)
      return at(cyl(0.017, 0.012, 'z', 18), Math.cos(a) * discR * 0.84, Math.sin(a) * discR * 0.84, 0.024)
    })])
    kit.add('caliper-' + id, label + ' brake caliper', 'brakes', 'Holds the pistons that push the pads onto the disc.', [front ? -0.2 : 0.2, 0.12, 0.9 * side], [f(at(cal, x, Y, T - 0.05)), 'caliper'])

    // hub, arms, coilover
    const z = T - 0.1, inner = 0.36
    kit.add('hub-' + id, label + ' hub', 'suspension', 'Holds the wheel bearing. The arms, brakes and wheel all mount to it.', [0, 0, 0.62 * side],
      [f(merge([at(cyl(0.05, 0.07, 'z', 24), x, Y, z), at(box(0.05, 0.24, 0.035, 0.012), x, Y, z - 0.03), at(cyl(0.032, 0.09, 'z', 20), x, Y, z + 0.06)])), 'iron'])
    const arm = (y: number, yi: number, spread: number, r: number): G => merge([
      tube([[x, y, z - 0.03], [x + spread * 0.6, lerp(y, yi, 0.5), lerp(z, inner, 0.5)], [x + spread, yi, inner]], r, 14, 8),
      tube([[x, y, z - 0.03], [x - spread * 0.6, lerp(y, yi, 0.5), lerp(z, inner, 0.5)], [x - spread, yi, inner]], r, 14, 8),
      at(cyl(r * 1.7, 0.05, 'x', 14), x + spread, yi, inner), at(cyl(r * 1.7, 0.05, 'x', 14), x - spread, yi, inner), at(cyl(r * 1.5, 0.04, 'y', 14), x, y, z - 0.03)])
    kit.add('arm-low-' + id, label + ' lower arm', 'suspension', 'Keeps the wheel in line while it moves up and down.', [0, -0.35, 0.42 * side], [f(arm(Y - 0.11, Y - 0.1 - low * 0.5, 0.15, 0.015)), 'alu'])
    kit.add('arm-up-' + id, label + ' upper arm', 'suspension', 'Works with the lower arm to keep the tyre flat on the road in corners.', [0, 0.32, 0.42 * side], [f(arm(Y + 0.12, Y + 0.13 - low * 0.5, 0.1, 0.011)), 'alu'])
    const len = 0.36 - low * 0.8, off = front ? 0.05 : -0.05
    const coil = (g: G) => { // leans inwards towards the top mount
      const c = g.clone()
      c.rotateX(-0.2)
      return at(c, x + off, Y - 0.07, z - 0.09)
    }
    kit.add('coilover-' + id, label + ' coilover', 'suspension', 'A spring with a shock absorber through its middle. The spring carries the car; the shock stops it bouncing. Screw it down to lower the car.', [0, 0.55, 0.35 * side],
      [f(coil(at(spring(0.046, len * 0.66, 0.0065, 6.5, 16), 0, len * 0.3, 0))), 'yellow'],
      [f(coil(merge([at(cyl(0.024, len * 0.5, 'y', 20), 0, len * 0.27, 0), at(cyl(0.052, 0.012, 'y', 24), 0, len * 0.29, 0), at(cyl(0.05, 0.014, 'y', 24), 0, len * 0.97, 0), at(cyl(0.062, 0.02, 'y', 24), 0, len + 0.02, 0)]))), 'blue'],
      [f(coil(at(cyl(0.009, len * 0.55, 'y', 12), 0, len * 0.72, 0))), 'chrome'])
  }
  const bar = (x: number, d: number) => tube([[x + d, 0.27, -0.6], [x + d, 0.29, -0.5], [x + d * 2, 0.33, -0.4], [x + d * 2, 0.33, 0.4], [x + d, 0.29, 0.5], [x + d, 0.27, 0.6]], 0.012, 40, 8)
  kit.add('swaybars', 'Anti-roll bars', 'suspension', 'Link left and right wheels so the car leans less in corners.', [0, -0.45, 0], [[bar(CAR.front, 0.13), bar(CAR.rear, -0.13)], 'red'])
  kit.add('strut-brace', 'Strut brace', 'suspension', 'Ties the two front towers together so the body flexes less.', [0, 0.85, 0],
    [[at(tube([[0, 0.0, -0.46], [-0.05, 0.03, -0.3], [-0.05, 0.03, 0.3], [0, 0, 0.46]], 0.013, 30, 10), CAR.front - 0.24, 0.72, 0), at(box(0.1, 0.01, 0.1), CAR.front - 0.24, 0.715, 0.48), at(box(0.1, 0.01, 0.1), CAR.front - 0.24, 0.715, -0.48)], 'blue'])

  // steering
  const rx = CAR.front - 0.2
  kit.add('rack', 'Steering rack', 'steering', 'Turns the spin of the steering wheel into a side-to-side push on the front wheels.', [0, -0.3, 0],
    [[at(cyl(0.024, 0.62, 'z', 18), rx, 0.245, 0), at(cyl(0.032, 0.09, 'y', 16), rx, 0.27, -0.2)], 'alu'],
    [pair(at(turned(range(0, 8, 32).map((t) => [0.024 + 0.006 * Math.cos(t * 2 * PI) - t * 0.0012, t * 0.013] as [number, number]), 'z', 16), rx, 0.245, 0.31)), 'rubber'],
    [pair(tube([[rx, 0.245, 0.41], [rx + 0.03, 0.26, 0.55], [rx + 0.07, 0.275, 0.63]], 0.009, 10, 8)), 'steel'])
  const col: P3[] = [[rx, 0.3, -0.2], [0.85, 0.47, -0.3], [0.62, 0.68, -0.37], [0.32, 0.755, -0.37]]
  kit.add('column', 'Steering column', 'steering', 'Links the steering wheel to the rack. It folds up in a crash.', [-0.1, 0.35, -0.2], [tube(col, 0.012, 30, 10), 'steel'])
  const sw = merge([new THREE.TorusGeometry(0.168, 0.015, 12, 48), at(cyl(0.045, 0.03, 'z', 24), 0, 0, 0.0)])
  const swSp = merge([0, PI * 0.5 + 0.5, PI * 1.5 - 0.5].map((a) => at(box(0.032, 0.15, 0.006, 0.003), -Math.sin(a + PI) * 0.09, Math.cos(a + PI) * 0.09, 0, 0, 0, a + PI)))
  const swAt = (g: G) => { g.rotateY(-PI / 2); g.rotateZ(-0.32); return at(g, 0.29, 0.77, -0.37) }
  kit.add('steering-wheel', 'Steering wheel', 'steering', 'Deep-dish three-spoke wheel.', [-0.25, 0.55, -0.1], [swAt(sw), 'cloth'], [swAt(swSp), 'alu'])

  // cooling
  const core = (w: number, h: number, d: number, rows: number) => {
    const g: G[] = []
    for (let i = 0; i < rows; i++) g.push(at(box(d, (h / rows) * 0.36, w, 0.001), 0, lerp(-h / 2, h / 2, (i + 0.5) / rows), 0))
    for (let i = 0; i < 40 * hi; i++) g.push(at(new THREE.BoxGeometry(d * 0.85, h, 0.0015), 0, 0, lerp(-w / 2, w / 2, (i + 0.5) / (40 * hi)), 0, 0, 0))
    return merge(g)
  }
  kit.add('radiator', 'Radiator', 'cooling', 'Hot coolant from the engine passes through thin tubes here and gives its heat to the air.', [0.45, 0.35, 0],
    [at(core(0.6, 0.34, 0.03, 16), 1.79, 0.46, 0), 'alu'], [[at(box(0.05, 0.36, 0.045, 0.012), 1.79, 0.46, 0.32), at(box(0.05, 0.36, 0.045, 0.012), 1.79, 0.46, -0.32), at(cyl(0.022, 0.03, 'y', 16), 1.79, 0.65, -0.32)], 'black'])
  const blade = at(box(0.004, 0.1, 0.042, 0.002), 0, 0.075, 0, 0, 0.55, 0)
  const fans = kit.add('fans', 'Cooling fans', 'cooling', 'Pull air through the radiator when the car is slow or stopped.', [0.1, 0.45, 0],
    [[0.155, -0.155].flatMap((z) => [at(turned([[0.142, -0.02], [0.147, -0.02], [0.147, 0.02], [0.142, 0.02]], 'x', 40), 1.74, 0.46, z), at(cyl(0.032, 0.04, 'x', 20), 1.735, 0.46, z), at(around(blade, 7, 'x'), 1.74, 0.46, z)]), 'black'])
  void fans
  const front = m.rear + 2 * (1.28 - m.rear) // engine front face mirrored around its centre
  const ef = Math.min(front, 1.66)
  kit.add('hoses', 'Coolant hoses', 'cooling', 'Carry coolant between engine and radiator.', [0.1, 0.55, 0.1],
    [[tube([[1.77, 0.6, 0.31], [1.7, 0.67, 0.27], [ef - 0.02, 0.63, 0.12], [ef - 0.08, 0.58, 0.06]], 0.019, 26, 10), tube([[1.77, 0.33, -0.31], [1.7, 0.29, -0.26], [ef + 0.02, 0.35, -0.12], [ef - 0.04, 0.42, -0.05]], 0.019, 26, 10)], 'rubber'])
  kit.add('coolant-tank', 'Coolant tank', 'cooling', 'Gives hot coolant somewhere to expand.', [0.1, 0.6, -0.4], [at(box(0.13, 0.13, 0.1, 0.02), 1.02, 0.63, -0.53), 'white'], [at(cyl(0.024, 0.02, 'y', 18), 1.02, 0.705, -0.53), 'blue'])

  // drivetrain
  const g0 = m.rear, bell = 0.17
  const gbEnd = Math.min(g0 - 0.72, 0.1)
  kit.add('clutch', 'Clutch', 'drivetrain', 'Connects the engine to the gearbox. Pressing the pedal lets go so you can change gear.', [0, 0.45, 0.35],
    [turned([[0.03, 0], [0.115, 0], [0.118, 0.012], [0.105, 0.03], [0.05, 0.036], [0.03, 0.03]].map(([r, h]) => [r, -h] as [number, number]), 'x', 40).translate(g0 - 0.035, 0.38, 0), 'red'])
  kit.add('gearbox', 'Gearbox', 'drivetrain', 'Six forward gears. Low gears multiply torque to launch; high gears let the engine relax at speed.', [-0.1, -0.5, 0],
    [turned([[0.175, 0], [0.178, -0.015], [0.165, -bell * 0.6], [0.1, -bell], [0.098, -bell - 0.02], [0.105, -bell - 0.03], [0.1, -bell - 0.2], [0.106, -bell - 0.21], [0.106, -bell - 0.225], [0.085, -bell - 0.24], [0.07, gbEnd - g0 + 0.05], [0.045, gbEnd - g0 + 0.03], [0.045, gbEnd - g0]], 'x', 36).translate(g0 - 0.02, 0.38, 0), 'alu'],
    [[at(box(0.2, 0.06, 0.12, 0.01), g0 - bell - 0.13, 0.29, 0), ...range(0, 5, 5).map((i) => at(turned([[0.1, -0.003], [0.108, -0.003], [0.108, 0.003], [0.1, 0.003]], 'x', 30), g0 - bell - 0.05 - i * 0.03, 0.38, 0))], 'iron'])
  const gears = range(0, 5, 5).flatMap((i) => {
    const a = 0.026 + i * 0.005
    return [at(gear(a, 0.018, 16 + i * 3, 0.01).rotateY(PI / 2), g0 - bell - 0.05 - i * 0.03, 0.41, 0), at(gear(0.072 - a + 0.006, 0.018, 34 - i * 3, 0.01).rotateY(PI / 2), g0 - bell - 0.05 - i * 0.03, 0.337, 0)]
  })
  kit.add('gears', 'Gear set', 'drivetrain', 'Pairs of gears, always meshed. The shifter picks which pair carries the power.', [-0.1, -0.85, 0],
    [[...gears, at(cyl(0.011, 0.3, 'x', 12), g0 - bell - 0.125, 0.41, 0), at(cyl(0.011, 0.3, 'x', 12), g0 - bell - 0.125, 0.337, 0)], 'steel'])
  kit.add('shifter', 'Gear shifter', 'drivetrain', 'Moves the forks inside the gearbox to choose a gear.', [0, 0.6, 0.1],
    [tube([[gbEnd + 0.14, 0.43, 0], [gbEnd + 0.13, 0.52, 0], [gbEnd + 0.09, 0.63, 0]], 0.007, 12, 8), 'chrome'], [[at(new THREE.SphereGeometry(0.024, 20, 14), gbEnd + 0.09, 0.64, 0)], 'white'],
    [at(turned([[0.06, 0], [0.045, 0.02], [0.05, 0.03], [0.03, 0.055], [0.034, 0.063], [0.012, 0.09]], 'y', 24), gbEnd + 0.14, 0.45, 0), 'cloth'])
  const dx = CAR.rear
  const shaft = kit.add('driveshaft', 'Driveshaft', 'drivetrain', 'Spins the power back to the rear axle.', [0, -0.6, 0],
    [cyl(0.034, gbEnd - dx - 0.32, 'x', 24), 'steel'], [[-1, 1].flatMap((e) => [at(box(0.05, 0.075, 0.024, 0.006), (e * (gbEnd - dx - 0.27)) / 2, 0, 0), at(box(0.05, 0.024, 0.075, 0.006), (e * (gbEnd - dx - 0.22)) / 2, 0, 0)]), 'iron'])
  shaft.inner.position.set((gbEnd + dx + 0.14) / 2 - 0.01, 0.345, 0)
  shaft.inner.rotation.z = Math.atan2(0.05, gbEnd - dx)
  kit.add('diff', 'Limited-slip differential', 'drivetrain', 'Lets the rear wheels turn at different speeds in a corner, while still driving both.', [-0.1, -0.5, 0],
    [[at(turned([[0, -0.1], [0.06, -0.095], [0.1, -0.05], [0.112, 0], [0.1, 0.05], [0.06, 0.095], [0, 0.1]], 'z', 32), dx, 0.34, 0), at(cyl(0.065, 0.12, 'x', 24, 0.045), dx + 0.13, 0.34, 0)], 'iron'], [around(at(cyl(0.007, 0.012, 'x', 6), -0.112, 0.07, 0), 1, 'x').translate(dx, 0.34, 0), 'steel'],
    [range(-2, 2, 4).map((i) => at(box(0.05, 0.13, 0.006, 0.002), dx - 0.09, 0.34, i * 0.026)), 'alu'])
  const half = kit.add('axles', 'Drive axles', 'drivetrain', 'Carry power from the differential to each rear wheel, with joints that bend as the wheel moves.', [-0.15, 0.3, 0],
    [[at(cyl(0.015, 1.1, 'z', 14), 0, 0, 0)], 'steel'],
    [pair(merge([0.2, 0.55].map((z, i) => at(turned(range(0, 5, 20).map((t) => [0.028 + 0.005 * Math.cos(t * 2 * PI) + t * 0.0028, (i ? t : -t) * 0.013] as [number, number]), 'z', 20), 0, 0, z)))), 'rubber'])
  half.inner.position.set(dx, 0.332, 0)
  spin.push(half)

  // exhaust from the engine's outlet back
  const [ex, ey, ez] = m.exhaustOut, er = { stock: 0.026, sport: 0.034, race: 0.041 }[s.exhaust]
  const pipe: P3[] = [[ex, ey, ez], [ex - 0.1, ey - 0.1, ez], [ex - 0.24, 0.24, ez * 0.9], [0.4, 0.2, ez * 0.8], [-0.2, 0.2, ez * 0.8]]
  kit.add('downpipe', 'Downpipe', 'exhaust', 'The first length of pipe after the engine. A wider one lets a turbo spin up sooner.', [0, -0.55, Math.sign(ez) * 0.3], [tube(pipe, er, 60, 14), 'hot'])
  const cz = ez * 0.8
  if (s.exhaust !== 'race')
    kit.add('cat', 'Catalytic converter', 'exhaust', 'A honeycomb coated in precious metals that turns toxic gases into safer ones.', [0, -0.7, Math.sign(ez) * 0.3],
      [turned([[er, 0.17], [0.06, 0.11], [0.062, -0.11], [er, -0.17]].reverse() as any, 'x', 24).translate(-0.02, 0.2, cz), 'steel'])
  kit.add('midpipe', 'Mid pipe', 'exhaust', 'Runs under the floor to the back.', [-0.1, -0.6, 0], [tube([[-0.2, 0.2, cz], [-0.7, 0.2, cz], [-1.0, 0.2, -0.3], [-1.35, 0.23, -0.34], [-1.6, 0.27, -0.42], [-1.74, 0.29, -0.46]], er, 60, 14), 'steel'])
  const mr = { stock: 0.085, sport: 0.08, race: 0.065 }[s.exhaust]
  const side = s.tip === 'side', tr = s.tip === 'quad' || s.tip === 'dual' ? 0.042 : s.tip === 'centre' ? 0.05 : 0.055
  const tips = { hidden: [], single: [-0.48], dual: [-0.42, -0.54], quad: [-0.42, -0.53, 0.42, 0.53], centre: [-0.058, 0.058], side: [] }[s.tip]
  // pipes from the muffler to wherever the tips are
  const links: G[] = s.tip === 'quad' ? [tube([[-1.95, 0.27, -0.42], [-2.06, 0.27, -0.2], [-2.06, 0.27, 0.2], [-2.0, 0.28, 0.46], [-2.12, 0.285, 0.475]], er, 40, 12)] : s.tip === 'centre' ? [tube([[-2.08, 0.285, -0.44], [-2.11, 0.285, -0.3], [-2.11, 0.285, -0.12], [-2.14, 0.285, -0.02]], er, 24, 12)] : []
  if (side) kit.add('side-exit', 'Side-exit exhaust', 'exhaust', 'Dumps out just ahead of the rear wheel. Shortest, lightest and loudest.', [0, -0.3, -0.6], [tube([[-0.45, 0.2, cz], [-0.62, 0.19, lerp(cz, -0.8, 0.35)], [-0.68, 0.18, -0.76]], er, 24, 12), 'steel'], [turned([[tr * 0.6, 0.02], [tr, -0.01], [tr, -0.14], [tr - 0.004, -0.142], [tr - 0.004, -0.02]].reverse() as any, 'z', 28).rotateY(0).translate(-0.68, 0.18, -0.77), 'hot'])
  if (!side) kit.add('muffler', 'Muffler', 'exhaust', 'Chambers inside cancel out sound waves. Less muffler means more noise and slightly more power.', [-0.45, -0.35, 0],
    [turned([[er, 0.02], [mr * 0.9, 0], [mr, -0.02], [mr, -0.36], [mr * 0.9, -0.38], [0.03, -0.39]].reverse() as any, 'x', 32).scale(1, 1, s.exhaust === 'race' ? 1 : 1.35).translate(-1.74, 0.29, -0.47), 'chrome'],
    [tips.map((z) => turned([[tr * 0.6, 0.02], [tr, -0.01], [tr, -0.16], [tr - 0.004, -0.162], [tr - 0.004, -0.02]].reverse() as any, 'x', 28).translate(-2.13, 0.285, z)), 'hot'], [links, 'steel'])

  // fuel
  kit.add('fuel-tank', 'Fuel tank', 'fuel', 'Sits ahead of the rear axle, the best protected spot in the car.', [0.1, -0.6, 0], [at(box(0.34, 0.17, 0.86, 0.05), -0.86, 0.3, 0.02), 'black'], [[at(box(0.36, 0.006, 0.03), -0.86, 0.212, 0.25), at(box(0.36, 0.006, 0.03), -0.86, 0.212, -0.25)], 'steel'])
  kit.add('fuel-pump', 'Fuel pump', 'fuel', 'Pushes fuel forward to the engine. More power needs a bigger pump.', [0.1, 0.5, 0.3], [[at(cyl(0.032, 0.12, 'y', 24), -0.86, 0.36, 0.2), at(cyl(0.055, 0.012, 'y', 28), -0.86, 0.392, 0.2)], 'gold'])
  kit.add('fuel-lines', 'Fuel lines', 'fuel', 'Steel lines from tank to fuel rail.', [0, -0.45, 0.2],
    [[0, 0.014].map((d) => tube([[-0.8, 0.39, 0.2 + d], [-0.62, 0.24, 0.34 + d], [0.3, 0.215, 0.36 + d], [0.78, 0.3, 0.34 + d], [1.0, 0.55, 0.3 + d], [1.15, 0.63, 0.24 + d]], 0.0045, 60, 6)), 'red'])
  if (s.nitrous > 0) {
    const n = s.nitrous > 100 ? 2 : 1
    const bottle = (z: number) => at(turned([[0, -0.24], [0.07, -0.235], [0.085, -0.2], [0.085, 0.14], [0.07, 0.19], [0.03, 0.215], [0.028, 0.24], [0, 0.24]], 'x', 32), -1.62, 0.63, z, 0, 0, 0.12)
    const zs = n === 2 ? [0.12, -0.12] : [0]
    kit.add('nitrous', 'Nitrous bottles', 'fuel', 'Nitrous oxide releases extra oxygen when it burns, so the engine can use more fuel for a few seconds. Too much and pistons melt.', [-0.35, 0.7, 0],
      [zs.map(bottle), 'blue'], [zs.flatMap((z) => [at(cyl(0.017, 0.05, 'y', 14), -1.36, 0.68, z), at(cyl(0.026, 0.012, 'y', 18), -1.36, 0.71, z), at(cyl(0.02, 0.014, 'z', 18), -1.34, 0.67, z + 0.02)]), 'gold'],
      [zs.flatMap((z) => [-1.72, -1.5].map((x) => at(turned([[0.086, -0.012], [0.09, -0.012], [0.09, 0.012], [0.086, 0.012]], 'x', 32), x, 0.63 + (x + 1.62) * 0.12, z, 0, 0, 0.12))), 'steel'])
    kit.add('nitrous-line', 'Nitrous line', 'fuel', 'Braided line from the bottle to the intake.', [0, 0.35, 0.25], [tube([[-1.34, 0.68, 0], [-1.1, 0.5, 0.15], [-0.6, 0.225, 0.3], [0.4, 0.22, 0.31], [0.78, 0.34, 0.3], [1.05, 0.62, 0.26]], 0.006, 60, 6), 'blue'])
  }

  // electrics
  kit.add('battery', 'Battery', 'electrics', 'Starts the engine and steadies the electrical supply.', [0, 0.6, 0.45], [at(box(0.2, 0.16, 0.14, 0.01), 0.98, 0.6, 0.53), 'black'],
    [[at(cyl(0.011, 0.02, 'y', 14), 1.05, 0.69, 0.49)], 'red'], [[at(cyl(0.011, 0.02, 'y', 14), 0.91, 0.69, 0.49), at(box(0.22, 0.006, 0.02), 0.98, 0.683, 0.55)], 'steel'])
  const fins = range(0, 8, 8).map((i) => at(box(0.13, 0.008, 0.004, 0.001), 0.6, 0.402, 0.44 + i * 0.012))
  kit.add('ecu', 'Engine computer (ECU)', 'electrics', 'Reads the sensors and decides fuel and spark for every single firing. This is what the MAP screen programs.', [0.1, 0.35, 0.55], [[at(box(0.15, 0.03, 0.12, 0.006), 0.6, 0.38, 0.488), ...fins], 'alu'], [at(box(0.03, 0.022, 0.09), 0.685, 0.38, 0.488), 'black'])
  const wire = (pts: P3[], r = 0.006) => tube(pts, r, 50, 6)
  // in a car with its own carpet the wires run under the floor and up the engine side of the bulkhead
  const wires: P3[][] = s.ownCabin
    ? [[[0.7, 0.19, 0.49], [1.0, 0.24, 0.52], [1.08, 0.5, 0.52], [1.14, 0.7, 0.45], [1.6, 0.62, 0.56], [2.0, 0.55, 0.55]], [[1.08, 0.5, 0.52], [1.07, 0.66, 0], [1.07, 0.66, -0.4], [1.2, 0.64, -0.58], [1.98, 0.55, -0.55]], [[0.6, 0.18, 0.45], [0.3, 0.19, 0.68], [-0.7, 0.19, 0.68], [-1.0, 0.22, 0.6], [-1.5, 0.42, 0.52], [-1.9, 0.5, 0.55], [-2.12, 0.6, 0.4], [-2.12, 0.6, -0.4]]]
    : [[[0.7, 0.38, 0.49], [0.78, 0.5, 0.5], [1.0, 0.72, 0.42], [1.6, 0.62, 0.56], [2.0, 0.55, 0.55]], [[0.78, 0.5, 0.5], [0.76, 0.66, 0], [0.8, 0.66, -0.4], [1.2, 0.64, -0.58], [1.98, 0.55, -0.55]], [[0.6, 0.36, 0.45], [0.3, 0.23, 0.68], [-0.7, 0.23, 0.68], [-1.0, 0.5, 0.52], [-1.9, 0.6, 0.55], [-2.05, 0.7, 0.4], [-2.05, 0.7, -0.4]]]
  kit.add('harness', 'Wiring harness', 'electrics', 'The nerves of the car: over a kilometre of wire in a modern one.', [0, 0.4, 0], [wires.map((w, i) => wire(w, i ? 0.006 : 0.008)), 'black'])

  // interior
  const seat = (z: number) => {
    const cush = at(box(0.48, 0.12, 0.4, 0.05), -0.12, 0.36, z, 0, 0, 0.1)
    const bols = [0.2, -0.2].flatMap((d) => [at(box(0.44, 0.11, 0.07, 0.033), -0.11, 0.405, z + d, 0, 0, 0.1), at(box(0.13, 0.42, 0.07, 0.034), -0.36, 0.66, z + d, 0, 0, 0.26)])
    const back = at(box(0.1, 0.56, 0.38, 0.045), -0.42, 0.66, z, 0, 0, 0.26)
    const head = at(box(0.08, 0.2, 0.25, 0.038), -0.515, 0.99, z, 0, 0, 0.26)
    return { a: merge([cush, back, head]), b: merge(bols) }
  }
  for (const [z, n, k] of [[0.37, 'Right seat', 'r'], [-0.37, 'Left seat', 'l']] as const) {
    const q = seat(z)
    kit.add('seat-' + k, n, 'interior', 'Bucket seat with tall sides that hold you in place through corners.', [0, 0.75, z * 0.8], [q.a, 'leather'], [q.b, 'accent'], ...(s.harness ? [[merge([0.07, -0.07].map((d) => tube([[-0.5, 0.86, z + d], [-0.36, 0.72, z + d], [-0.24, 0.52, z + d * 0.7], [-0.14, 0.44, z + d * 0.2]], 0.013, 16, 6).scale(1, 1, 1))), 'yellow'] as any] : []), [[at(box(0.42, 0.02, 0.03), -0.14, 0.25, z + 0.14), at(box(0.42, 0.02, 0.03), -0.14, 0.25, z - 0.14)], 'steel'])
  }
  if (s.seats > 3) {
    const w = 1.12, b = (h: number) => at(box(0.1, 0.5, w, 0.045), -1.2, 0.68, 0, 0, 0, 0.28 + h)
    kit.add('seat-rear', 'Rear bench', 'interior', 'Seats the passengers in the back. Leave it out to save weight.', [-0.1, 0.8, 0], [[at(box(0.46, 0.13, w, 0.05), -0.95, 0.38, 0, 0, 0, 0.12), b(0)], 'leather'], [(s.seats === 5 ? [-0.37, 0, 0.37] : [-0.33, 0.33]).map((z) => at(box(0.08, 0.17, 0.24, 0.036), -1.29, 0.99, z, 0, 0, 0.28)), 'leather'], [pair(at(box(0.006, 0.44, 0.012, 0.002), -1.142, 0.69, 0.185, 0, 0, 0.28)), 'black'])
  }
  if (!s.ownCabin) { // hides the pipes, the gearbox and the bare metal from someone sitting in the car
    const top = (x: number) => 0.275 + 0.33 * smooth(0.6, 0.72, x) + 0.16 * smooth(-0.78, -1.02, x), hump = (x: number) => lerp(0.14, 0.27, smooth(0.02, 0.5, x)), wide = (x: number) => 0.065 * smooth(0.02, 0.5, x)
    const mat: (x: number, z: number) => P3 = (x, z) => [x, Math.max(top(x), 0.27 + hump(x) * (1 - smooth(0.1 + wide(x), 0.18 + wide(x), Math.abs(z)))), z]
    const zs = [-0.79, -0.6, -0.4, ...range(-0.26, 0.26, 26), 0.4, 0.6, 0.79], kick: (z: number, y: number) => P3 = (z, y) => [lerp(0.66, 0.565, smooth(0.66, 0.8, z)), y, z]
    kit.add('carpet', 'Carpet', 'interior', 'Covers the floor and the tunnel and keeps the noise out.', [0, -0.25, 0], [[panel(mat, [-1.02, -0.94, -0.86, -0.78, -0.4, 0, 0.2, 0.34, 0.48, 0.58, 0.62, 0.66, 0.7, 0.73], zs), pair(panel(kick, range(0.5, 0.82, 10), [0.26, 0.5, 0.7, 0.88]))], 'cloth'])
  }
  const dashSec = plate(outlineShape([[0.75, 0.5], [0.76, 0.86], [0.6, 0.87], [0.45, 0.82], [0.42, 0.74], [0.5, 0.66], [0.55, 0.5]]), 1.3, 0.01, 8)
  kit.add('dash', 'Dashboard', 'interior', 'Holds the gauges, vents, screen and airbags.', [0.1, 0.65, 0], [dashSec, 'cloth'], [at(box(0.02, 0.09, 1.24, 0.009), 0.44, 0.71, 0, 0, 0, -0.3), 'leather'],
    [[at(box(0.012, 0.1, 0.18, 0.005), 0.425, 0.735, 0), ...[0.45, 0.6, -0.6].map((z) => at(cyl(0.035, 0.02, 'x', 20), 0.43, 0.77, z))], 'black'], [[at(box(0.014, 0.075, 0.13, 0.004), 0.42, 0.738, 0)], 'spark'])
  if (s.screens) kit.add('screens', 'Dash screens', 'interior', 'One screen for maps and music, one below it for the climate.', [-0.1, 0.8, 0],
    [[at(box(0.016, 0.125, 0.36, 0.008), 0.415, 0.905, 0, 0, 0, -0.12), at(box(0.016, 0.12, 0.27, 0.008), 0.405, 0.725, 0, 0, 0, -0.12), pair(at(box(0.03, 0.12, 0.022, 0.006), 0.4, 0.725, 0.155, 0, 0, -0.12))], 'black'],
    [[at(box(0.004, 0.105, 0.29, 0.002), 0.405, 0.905, 0.025, 0, 0, -0.12), at(box(0.004, 0.095, 0.24, 0.002), 0.395, 0.727, 0, 0, 0, -0.12)], 'blue'], [[pair(at(cyl(0.026, 0.03, 'x', 24), 0.395, 0.645, 0.15)), at(cyl(0.02, 0.02, 'x', 20), 0.402, 0.875, -0.15), at(box(0.8, 0.012, 0.03, 0.004), 0.05, 0.462, 0.08), at(box(0.8, 0.012, 0.03, 0.004), 0.05, 0.462, -0.08)], 'alu'])
  const pod = (y: number, z: number, r: number, x = 0.42) => merge([at(turned([[r, 0.03], [r + 0.004, -0.02], [r, -0.022], [r - 0.003, -0.01]], 'x', 28), x, y, z)])
  const dial = (y: number, z: number, r: number, x = 0.425) => at(cyl(r - 0.002, 0.004, 'x', 28), x, y, z)
  const G: [number, number, number, number?][] = [[0.845, -0.43, 0.048], [0.845, -0.31, 0.048], [0.92, -0.12, 0.03, 0.55], [0.92, -0.04, 0.03, 0.55], [0.92, 0.04, 0.03, 0.55]]
  kit.add('gauges', 'Gauges', 'interior', 'Speed, revs, boost, oil pressure and coolant temperature.', [-0.15, 0.85, 0], [G.map((g) => pod(...g)), 'trim'], [G.map((g) => dial(g[0], g[1], g[2], (g[3] ?? 0.42) + 0.005)), 'white'],
    // marks from seven o'clock round to five o'clock, and a needle at rest
    [G.flatMap(([y, z, r, x = 0.42]) => range(0, 1, r > 0.03 ? 24 : 12).map((t, i) => { const a = ((t * 270 - 135) * PI) / 180, long = r * (i % 3 ? 0.1 : 0.2); return at(at(box(0.0012, long, r * (i % 3 ? 0.022 : 0.045), 0.0003), 0, r * 0.84 - long / 2, 0), 0, 0, 0, a).translate(x + 0.0035, y, z) })), 'black'],
    [G.flatMap(([y, z, r, x = 0.42]) => [at(at(box(0.0014, r * 0.78, r * 0.05, 0.0003), 0, r * 0.3, 0), 0, 0, 0, ((s.rhd ? 128 : -128) * PI) / 180).translate(x + 0.0025, y, z), at(cyl(r * 0.11, 0.003, 'x', 16), x + 0.002, y, z)]), 'red'])
  kit.add('console', 'Centre console', 'interior', 'Covers the gearbox tunnel.', [0, 0.45, 0], [[at(box(0.95, 0.12, 0.17, 0.03), 0.05, 0.4, 0), at(box(0.012, 0.09, 0.02, 0.004), -0.05, 0.5, -0.06, 0, 0, 0.9)], 'cloth'])
  kit.add('pedals', 'Pedals', 'interior', 'Clutch, brake and throttle.', [0.1, 0.3, -0.35], [[-0.46, -0.37, -0.28].map((z, i) => merge([at(box(0.012, i === 2 ? 0.13 : 0.06, 0.055, 0.004), 0.6, 0.33, z, 0, 0, -0.5), at(box(0.01, 0.2, 0.012, 0.003), 0.66, 0.42, z, 0, 0, -0.35)])), 'alu'])
  if (s.cage) {
    const R = 0.02
    const hoop: P3[] = [[-0.62, 0.22, 0.62], [-0.63, 0.7, 0.6], [-0.63, 1.05, 0.5], [-0.63, 1.12, 0.36], [-0.63, 1.12, -0.36], [-0.63, 1.05, -0.5], [-0.63, 0.7, -0.6], [-0.62, 0.22, -0.62]]
    kit.add('cage', 'Roll cage', 'interior', 'Steel tubes that keep the cabin from crushing and stiffen the whole body.', [0, 1.1, 0],
      [[tube(hoop, R, 70, 10), pair(tube([[0.62, 0.24, 0.62], [0.6, 0.72, 0.6], [0.2, 1.06, 0.5], [-0.1, 1.11, 0.47], [-0.63, 1.08, 0.46]], R, 50, 10)), pair(tube([[-0.63, 1.08, 0.44], [-1.35, 0.6, 0.42]], R, 10, 10)), tube([[-0.63, 1.06, 0.48], [-0.625, 0.3, -0.58]], R, 10, 10), tube([[0.2, 1.065, 0.48], [0.2, 1.075, -0.48]], R * 0.9, 10, 10)], 'steel'])
  }
  if (s.awd) {
    const x = CAR.front, y = CAR.axleY
    kit.add('front-diff', 'Front differential and shafts', 'drivetrain', 'Sends part of the power to the front wheels for grip in snow, sand and hard launches.', [0.1, -0.6, 0],
      [[new THREE.SphereGeometry(0.085, 26, 18).scale(1.15, 1, 1).translate(x, y - 0.12, -0.16) as G], 'alu'], [[tube([[x, y - 0.12, 0.62], [x, y - 0.12, -0.16], [x, y - 0.12, -0.62]], 0.016, 20, 10), tube([[x - 0.05, y - 0.12, -0.16], [0.35, 0.24, -0.16], [0.1, 0.27, -0.08]], 0.022, 20, 12)], 'steel'])
  }
  // the throttle stays the right-hand pedal, so the pedals move across instead of being mirrored
  if (s.rhd) for (const p of kit.parts) if (/^(steering-wheel|column|gauges|pedals)$/.test(p.id)) { for (const m of p.meshes) m.geometry = p.id === 'pedals' ? m.geometry.translate(0, 0, 0.74) : mirrorZ(m.geometry); p.explode.z *= -1 }
  return { spin }
}
const outlineShape = (p: [number, number][]) => poly(outline(p, 40, 0.3))
export function taperHorn(points: P3[], a: number, b: number) { return taper(points, (t) => lerp(a, b, t)) }
