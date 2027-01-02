import * as THREE from 'three'
import { G, Line, P3, PI, Surface, alongLine, clamp, curve, cutPanel, faceAway, lattice, lerp, merge, mirrorZ, pair, panel, range, smooth, tube } from './geo'
import type { Mat } from './kit'

/** A measured car body: a few smooth surfaces, stored as nets of heights, and the panels cut out of them.
 *  Axis w: the lower body, measured outwards from a rounded line around the car; x, y, z: heights along that direction. */
export interface Net { axis: 'w' | 'x' | 'y' | 'z'; a: [number, number]; b: [number, number]; na: number; nb: number; ev: [boolean, boolean]; warp?: number; folds?: Fold[]; c: number[] }
/** A crisp line: beyond it the surface bends by k. The line gives b for every a, or with `up` a for every b. */
export interface Fold { line: Line; k: Line; r: number; side: 1 | -1; up?: boolean }
/** 'panel': cut to outlines, the first ring is the edge and the others are openings. 'mesh': bars in a pattern, cut off at the ring. 'loft': rows of points in space joined to a skin.
 *  'tube': a bar along points in space. `one`: made just once, where it is drawn. Outlines that start and end on the middle of the car are mirrored into one piece, others are made for both sides. */
/** `mid`: lettering or a screen picture whose middle sits at this z. With the wheel on the other side it moves across instead of turning into its mirror image. */
export interface SkinPanel { p: string; k: 'panel' | 'mesh' | 'loft' | 'tube'; f?: string; m: Mat; r: number[][][]; lift: number; thick: number; pat?: 'hex' | 'loops' | 'diamond' | 'fins'; s?: number; w?: number; when?: 'grille'; one?: boolean; mid?: number; b?: Baked }
/** A finished shape, for bodies with flat facets and crisp edges that smooth nets cannot follow and for cabins with thousands of small details: points in tenths of a millimetre, normals and triangles, packed as text.
 *  `r` stays the outline of a 'panel'; for a 'loft' it holds two points in its middle. */
export type Baked = [string, string, string]
export interface Skin { ref: [number, number, number, number, number]; nets: Record<string, Net>; panels: SkinPanel[]; from: Outline; wheel?: OwnWheel }
/** The wheel the car came with, as finished shapes: x and y in the plane of the rim, z out of the car, drawn for a rim of `rim` inches. `turn`: the spokes sweep the same way on both sides of the car. `back`: colour of the barrel behind them. */
export interface OwnWheel { rim: number; turn: boolean; back: Mat; parts: { m: Mat; b: Baked }[] }
/** A cabin on its own, for a car whose body is drawn from outlines. */
export type Cabin = Pick<Skin, 'panels' | 'from'>
/** The side view the body was measured with. When someone drags that outline later, the measured body stretches along. */
export type Outline = Record<'front' | 'rear' | 'width' | 'axleF' | 'axleR' | 'tyre' | 'arch' | 'sill' | 'sillF' | 'sillR' | 'doorF' | 'doorM' | 'roofW', number> & Record<'shoulder' | 'crown' | 'roof', Line>
const SIZES = ['front', 'rear', 'width', 'axleF', 'axleR', 'tyre', 'arch', 'sill', 'sillF', 'sillR', 'doorF', 'doorM', 'roofW'] as const, LINES = ['shoulder', 'crown', 'roof'] as const
export const outlineOf = (c: Outline): Outline => structuredClone(Object.fromEntries([...SIZES, ...LINES].map((k) => [k, c[k]]))) as Outline
export interface Morph { at(p: P3): P3; back(x: number): number }
/** How points move when outline `a` becomes outline `b`; null when nothing changed. */
export function morphOf(a: Outline, b: Outline): Morph | null {
  if ([...SIZES, ...LINES].every((k) => JSON.stringify(a[k]) === JSON.stringify(b[k]))) return null
  const pad = a.arch + 0.04, knots = (o: Outline) => [-o.rear, o.axleR - pad, o.axleR + pad, o.doorM, o.doorF, o.axleF - pad, o.axleF + pad, o.front]
  const P = knots(a), Q = knots(b); for (let i = 1; i < P.length; i++) { P[i] = Math.max(P[i], P[i - 1] + 0.01); Q[i] = Math.max(Q[i], Q[i - 1] + 0.01) }
  const via = (from: number[], to: number[]) => (x: number) => { let i = 0; while (i < from.length - 2 && x > from[i + 1]) i++; const k = (x - from[i]) / (from[i + 1] - from[i]); return k < 0 ? to[0] + x - from[0] : k > 1 ? to[i + 1] + x - from[i + 1] : lerp(to[i], to[i + 1], k) }
  const go = via(P, Q), back = via(Q, P)
  // heights of the lower edge, the window line and the roof along the car, before and after
  const levels = (o: Outline) => { const sh = curve(o.shoulder), cr = curve(o.crown), rf = curve(o.roof), r0 = Math.max(...o.roof.map((p) => p[0])), r1 = Math.min(...o.roof.map((p) => p[0])); return (x: number) => { const low = x > 0 ? lerp(o.sill, o.sillF, smooth(o.axleF + o.arch * 0.6, o.axleF + o.arch + 0.04, x)) : lerp(o.sill, o.sillR, smooth(-o.axleR + o.arch * 0.6, -o.axleR + o.arch + 0.04, -x)); return [low, sh(x), sh(x) + cr(x) + (x < r0 && x > r1 ? rf(x) : 0)] } }
  const la = levels(a), lb = levels(b), X0 = -3.6, D = 0.01, T = range(0, 700, 700).map((i) => { const x = X0 + i * D, u = la(x), v = lb(go(x)); return [...u, v[0] - u[0], v[1] - u[1], v[2] - u[2]] })
  const wide = b.width / a.width, roofK = b.roofW / a.roofW
  const at = ([x, y, z]: P3): P3 => {
    const i = clamp((x - X0) / D, 0, 699), k = Math.floor(i), [s0, b0, r0, ds, db, dr] = T[k].map((v, j) => lerp(v, T[k + 1][j], i - k)), up = r0 - b0 > 0.02 ? smooth(b0, r0, y) : 0
    const q: P3 = [go(x), y + (y < b0 ? lerp(ds, db, smooth(s0, b0, y)) : lerp(db, dr, up)), z * wide * lerp(1, roofK, up)]
    // around a wheel the opening stays a circle on its axle
    const flank = smooth(0.45, 0.68, Math.abs(z)) * (1 - smooth(b0 - 0.25, b0 - 0.02, y))
    if (flank > 0) for (const [p, o] of [[a.axleF, b.axleF], [a.axleR, b.axleR]]) { const w = flank * (1 - smooth(a.arch + 0.02, a.arch + 0.3, Math.hypot(x - p, y - a.tyre))); if (w > 0) { q[0] = lerp(q[0], o + ((x - p) * b.arch) / a.arch, w); q[1] = lerp(q[1], b.tyre + ((y - a.tyre) * b.arch) / a.arch, w) } }
    return q
  }
  return { at, back }
}

const B3 = (t: number) => { t = Math.abs(t); return t < 1 ? (4 - 6 * t * t + 3 * t ** 3) / 6 : t < 2 ? (2 - t) ** 3 / 6 : 0 }
const ease = (t: number) => t * t * t * (t * (6 * t - 15) + 10)

/** The line around the car the lower body is measured from: a rounded box seen from above that turns smoothly. */
function guide([XF, XR, ZS, TF, TR]: Skin['ref']) {
  const M = 2000, mean = (f: (h: number) => number) => { let s = 0; for (let i = 0; i <= M; i++) s += (i % M ? 1 : 0.5) * f((ease(i / M) * PI) / 2); return s / M }
  const c = mean(Math.cos), s = mean(Math.sin), a0 = ZS - TF * c, b0 = XF - TF * s - (XR + TR * s), U = a0 + TF + b0 + TR + ZS - TR * c
  const head = (u: number) => (PI / 2) * (ease(clamp((u - a0) / TF, 0, 1)) + ease(clamp((u - a0 - TF - b0) / TR, 0, 1)))
  const N = 3000, d = U / N, xs = [XF], zs = [0]
  for (let i = 0; i < N; i++) { const h0 = head(i * d), h1 = head((i + 0.5) * d), h2 = head((i + 1) * d); xs.push(xs[i] - (d / 6) * (Math.sin(h0) + 4 * Math.sin(h1) + Math.sin(h2))); zs.push(zs[i] + (d / 6) * (Math.cos(h0) + 4 * Math.cos(h1) + Math.cos(h2))) }
  /** Position and outward direction at a distance around the car. */
  const at = (u: number): [number, number, number, number] => {
    const i = Math.min(N - 1, Math.max(0, Math.floor(u / d))), t = u - i * d, h0 = head(i * d), h1 = head(i * d + t / 2), h = head(u)
    return [xs[i] - (t / 6) * (Math.sin(h0) + 4 * Math.sin(h1) + Math.sin(h)), zs[i] + (t / 6) * (Math.cos(h0) + 4 * Math.cos(h1) + Math.cos(h)), Math.cos(h), Math.sin(h)]
  }
  return { U, at }
}
export function height(n: Net, a: number, b: number): number {
  const ta = clamp(((a - n.a[0]) / (n.a[1] - n.a[0])) * n.na, 0, n.na), tb = clamp(((b - n.b[0]) / (n.b[1] - n.b[0])) * n.nb, 0, n.nb), i0 = Math.min(Math.floor(ta), n.na - 1), j0 = Math.min(Math.floor(tb), n.nb - 1), J = n.nb + 3
  let v = 0
  for (let p = -1; p < 3; p++) {
    let i = i0 + p; const w = B3(ta - i); if (!w) continue
    if (n.ev[0]) i = Math.abs(i); if (n.ev[1] && i > n.na) i = 2 * n.na - i
    const row = (i + (n.ev[0] ? 0 : 1)) * J
    for (let q = -1; q < 3; q++) v += w * B3(tb - j0 - q) * n.c[row + j0 + q + 1]
  }
  for (const f of n.folds ?? []) { const [q, w] = f.up ? [b, a] : [a, b], t = (w - alongLine(f.line, q)) * f.side, k = alongLine(f.k, q); if (k) v += k * f.r * (t / f.r > 30 ? t / f.r : Math.log1p(Math.exp(t / f.r))) }
  return v
}

export interface Shell { U: number; on: Record<string, Surface>; raw: Record<string, Surface>; move: Morph | null; creases: Record<string, Line[]>; fine: Record<string, boolean>; over: (x: number, z: number) => number; push?: (x: number, y: number) => number }
/** Stands in for the surfaces of a car without a measured body: its cabin needs only to know how to stretch. */
export const bare = (c: Cabin, car: Outline): Shell => ({ U: 0, on: {}, raw: {}, move: morphOf(c.from, car), creases: {}, fine: {}, over: () => 0 })
/** Turns the nets into surfaces. `bulge` pushes the lower body outwards, for wider arches. */
export function shell(s: Skin, bulge: (x: number, y: number) => number = () => 0, move: Morph | null = null): Shell {
  const g = guide(s.ref), on: Record<string, Surface> = {}, creases: Record<string, Line[]> = {}
  // the mesh follows both edges of every fold
  for (const [name, n] of Object.entries(s.nets)) creases[name] = (n.folds ?? []).flatMap((f) => { const live = f.k.filter((p) => p[1]).map((p) => p[0]), x0 = Math.min(...live) - 0.3, x1 = Math.max(...live) + 0.3; return (f.up ? [-4.5, -2.2, -0.8, 0.8, 2.2, 4.5] : [-2.5, 2.5]).map((k) => f.line.filter((p, i) => p[0] >= x0 && p[0] <= x1 && (!f.up || i % 3 === 0 || i === f.line.length - 1)).map(([a, b]): [number, number] => (f.up ? [b + k * f.r, a] : [a, b + k * f.r])).sort((p, q) => p[0] - q[0])) }).filter((l) => l.length > 1)
  // panels that run across the middle of the car need the same lines on the other half
  for (const [name, n] of Object.entries(s.nets)) if (n.axis !== 'z') creases[name] = creases[name].flatMap((l) => [l, ...(n.axis === 'w' ? [0, g.U] : [0]).map((m) => l.map(([a, b]): [number, number] => [2 * m - a, b]).reverse())])
  for (const [name, n] of Object.entries(s.nets)) on[name] = n.axis === 'w'
    ? (u, y) => { let q = u, k = 1; if (q > g.U) { q = 2 * g.U - q; k = -1 } if (q < 0) { q = -q; k = -k } const [x, z, nx, nz] = g.at(q), d = height(n, q, y) + bulge(x, y) * nz ** 3; return [x + nx * d, y, k * (z + nz * d)] }
    : n.axis === 'y' ? (a, x) => [x, height(n, Math.abs(a), x), n.warp! * Math.sin((a * PI) / 2)] : n.axis === 'x' ? (z, y) => [height(n, Math.abs(z), y), y, z] : (x, y) => [x, y, height(n, x, y)]
  const roof = s.nets.roof, sh = s.nets.shield, bk = s.nets.back
  const rise = (n: Net, z: number, x: number, up: number) => { let a = n.b[0], b = n.b[1]; if ((height(n, z, b) - x) * up < 0) return 9; if ((height(n, z, a) - x) * up > 0) return a; for (let i = 0; i < 26; i++) { const m = (a + b) / 2; if ((height(n, z, m) - x) * up > 0) b = m; else a = m } return a }
  /** Height of the cabin's outer skin above a point: windshield, roof or rear window, whichever is lowest there. */
  const over = (x: number, z: number) => { z = Math.abs(z); return Math.min(height(roof, (Math.asin(Math.min(1, z / roof.warp!)) * 2) / PI, x), rise(sh, z, x, -1), rise(bk, z, x, 1)) }
  return { U: g.U, raw: on, on: move ? Object.fromEntries(Object.entries(on).map(([k, f]) => [k, (u: number, v: number) => move.at(f(u, v))])) : on, move, creases, fine: Object.fromEntries(Object.entries(s.nets).map(([k, n]) => [k, !!n.folds?.some((f) => f.up)])), over, push: bulge }
}

/** The three surfaces the aftermarket parts are placed on, taken from the measured body. */
export function skinSurfaces(s: Skin, o: { front: number; rear: number; wide: number; sill: (x: number) => number; belt: (x: number) => number; edge: number; cowl: number; rail0: number; rail1: number; bulge: (x: number, y: number) => number; move: Morph | null }) {
  const body = shell(s, o.bulge), { wall, flank, hood } = body.on, put = o.move ? o.move.at : (p: P3) => p, T: [number, number, number][] = []
  for (let i = 0; i <= 500; i++) { const u = (body.U * i) / 500, p = wall(u, 0.72); T.push([Math.atan2(Math.abs(p[2]) / o.wide, p[0] / (p[0] > 0 ? o.front : o.rear)), u, 0]) }
  const uAt = (th: number) => { th = clamp(th, 0, PI); let a = 0, b = 500; while (b - a > 1) { const m = (a + b) >> 1; if (T[m][0] > th) b = m; else a = m } return lerp(T[a][1], T[b][1], clamp((th - T[a][0]) / (T[b][0] - T[a][0] || 1), 0, 1)) }
  const around = (th: number): [number, number] => th > PI ? [uAt(2 * PI - th), -1] : th < 0 ? [uAt(-th), -1] : [uAt(th), 1]
  const plan = (th: number): [number, number] => { const [u, k] = around(th), p = put(wall(u, 0.72)); return [p[0], p[2] * k] }
  const flat: Surface = (th, v) => {
    const [u, k] = around(th), x0 = wall(u, 0.72)[0], S = o.belt(x0) - o.edge, p = wall(u, v <= 1 ? lerp(Math.min(o.sill(x0), S - 0.05), S, v) : S + o.edge * clamp((v - 1) / 0.3, 0, 1)); return [p[0], p[1], p[2] * k]
  }
  const top: Surface = (th, t) => { const e = flat(Math.abs(th), 1.3), z = e[2] * t, w = s.nets.hood.warp!; return put([e[0], e[0] > o.cowl ? hood((Math.asin(clamp(z / w, -1, 1)) * 2) / PI, e[0])[1] : e[1], z]) }
  const side: Surface = o.move ? (th, v) => put(flat(th, v)) : flat
  const rail = new Map<number, [number, number]>()
  const railAt = (x: number) => {
    const k = Math.round(x * 400), had = rail.get(k); if (had) return had
    let a = Math.min(1.05, o.belt(x)), b = 1.76; for (let i = 0; i < 24; i++) { const m = (a + b) / 2; if (body.over(x, flank(x, m)[2]) < m) b = m; else a = m }
    const r: [number, number] = [a, flank(x, a)[2]]; rail.set(k, r); return r
  }
  const cabin: Surface = (x, p) => {
    if (o.move) x = o.move.back(x)
    const m = p > PI / 2 ? -1 : 1, q = m < 0 ? PI - p : p, [yr, zr] = railAt(x)
    if (q <= o.rail1) { const y = lerp(Math.min(o.belt(x), yr), yr, clamp(q / o.rail1, 0, 1)); return put([x, y, m * flank(x, y)[2]]) }
    const z = zr * (1 - (q - o.rail1) / (PI / 2 - o.rail1)); return put([x, body.over(x, z), m * z])
  }
  return { side, top, cabin, plan }
}

/** Builds the panels of one part. */
export function skinPanel(body: Shell, t: SkinPanel, N: (n: number) => number): { g: G; twin: boolean } {
  const f = t.f ? body.on[t.f] : null, end = t.f === 'wall' ? body.U : -1, mid = (a: number) => t.f !== 'flank' && (a === 0 || Math.abs(a - end) < 1e-3)
  let free = (p: P3) => p
  if (body.move && (t.k === 'loft' || t.k === 'tube')) { // free pieces go along; those that must keep their shape move as one block
    const to = body.move, all = t.r.flat() as P3[], c = [0, 1, 2].map((i) => (Math.min(...all.map((p) => p[i])) + Math.max(...all.map((p) => p[i]))) / 2) as P3, solid = t.p === 'mirror' || (t.p !== 'dash' && CABIN.includes(t.p)), home = solid ? HOLD[t.p] ?? c : c, d = to.at(home).map((v, i) => v - home[i])
    free = (p) => (solid ? (p.map((v, i) => v + d[i]) as P3) : to.at(p))
    t = { ...t, r: t.r.map((r) => r.map((p) => free(p as P3))) }
  }
  const ready = (b: Baked, at: (p: P3) => P3) => {
    const g = new THREE.BufferGeometry(), { v, n, t: tri } = unpack(b)!
    for (let i = 0; i < v.length; i += 3) v.set(at([v[i], v[i + 1], v[i + 2]]), i)
    g.setAttribute('position', new THREE.BufferAttribute(v, 3)); g.setAttribute('normal', new THREE.BufferAttribute(n, 3)); g.setIndex(new THREE.BufferAttribute(tri, 1)); return g
  }
  if (t.k === 'loft' && t.b) return { g: ready(t.b, free), twin: true }
  if (t.k === 'loft') {
    const twin = !t.r.every((r) => r[0][2] === 0), rows = t.r.map((r) => (twin ? r : [...r.slice(1).reverse().map(([x, y, z]) => [x, y, -z]), ...r]))
    const g = panel((i, j) => rows[Math.round(i)][Math.round(j)] as P3, range(0, rows.length - 1, rows.length - 1), range(0, rows[0].length - 1, rows[0].length - 1), 0)
    return { g: t.lift < 0 ? faceAway(g) : g, twin }
  }
  if (t.k === 'tube') { const p = t.r[0] as P3[], twin = p[0][2] !== 0, l = twin ? p : [...p.slice(1).reverse().map(([x, y, z]) => [x, y, -z] as P3), ...p]; return { g: tube(l, t.w ?? 0.01, Math.max(6, l.length * 3), 8), twin } }
  const outer = t.r[0], twin = !(mid(outer[0][0]) && mid(outer[outer.length - 1][0]))
  if (t.b) {
    const push = t.f === 'wall' ? body.push : null, g = ready(t.b, ([x, y, z]) => { const p: P3 = [x, y, push ? z + Math.sign(z) * push(x, y) * smooth(0.55, 0.92, Math.abs(z)) : z]; return body.move ? body.move.at(p) : p })
    return { g: twin ? g : pair(g), twin }
  }
  const join = (r: number[][]): Line => (mid(r[0][0]) && mid(r[r.length - 1][0]) ? (() => { const back = r[0][0] === 0 ? 0 : 2 * end, q = r.map(([a, b]) => [mid(a) ? (back ? end : 0) : a, b] as [number, number]); return [...q, ...q.slice(1, -1).reverse().map(([a, b]) => [back - a, b] as [number, number])] })() : r as Line)
  const other = (r: number[][]): Line => r.map(([a, b]) => [(outer[0][0] === 0 ? 0 : 2 * end) - a, b] as [number, number]).reverse()
  const rings = [join(outer), ...t.r.slice(1).flatMap((r) => (twin || (mid(r[0][0]) && mid(r[r.length - 1][0])) ? [join(r)] : [r as Line, other(r)]))]
  // outwards on this surface: away from the middle of the car
  const u0 = rings[0].reduce((s, p) => s + p[0], 0) / rings[0].length, v0 = rings[0].reduce((s, p) => s + p[1], 0) / rings[0].length, e = 1e-3, A = f!(u0, v0), U = f!(u0 + e, v0), V = f!(u0, v0 + e)
  const n = new THREE.Vector3(U[0] - A[0], U[1] - A[1], U[2] - A[2]).cross(new THREE.Vector3(V[0] - A[0], V[1] - A[1], V[2] - A[2])), flip = n.x * A[0] * 0.4 + n.y * (A[1] - 0.6) + n.z * A[2] > 0 ? 1 : -1
  if (t.k === 'mesh') return { g: lattice(f!, rings[0], pattern(rings[0], t.pat ?? 'hex', t.s ?? 0.03), t.w ?? 0.004, t.thick || 0.008, t.lift, flip), twin }
  return { g: cutPanel(f!, rings, { du: (body.fine[t.f!] ? 0.2 : 0.56) / N(12), dv: 0.26 / N(12), lift: t.lift, thick: t.thick, flip, creases: body.creases[t.f!] }), twin }
}
/** For a measured car whose roof slopes down to a deck, as on a coupe: points on the deck, and x of its rear edge for each z. Null when the back is upright. */
export function sloping(body: Shell, side: Surface, rear: number, panels: SkinPanel[] = []): { deck: (x: number, z: number) => P3; edge: (z: number) => number; half: number; clean: boolean } | null {
  const m = body.move, deck = (x: number, z: number): P3 => { const q = m ? m.back(x) : x, p: P3 = [q, body.over(q, z), z]; return m ? m.at(p) : p }
  let top = 0; for (let x = -1.6; x < 0.6; x += 0.1) top = Math.max(top, deck(x, 0)[1])
  if (top - deck(-rear + 0.5, 0)[1] < 0.2) return null
  // a ready-made lid reaches its own edge, so it needs nothing in place of a removed spoiler
  const lid = panels.filter((t) => t.b && t.p === 'tail' && t.f === 'roof' && t.m === 'paint').flatMap((t) => { const { v, n } = unpack(t.b)!; return Array.from({ length: v.length / 3 }, (_, i) => { const p: P3 = [v[3 * i], v[3 * i + 1], v[3 * i + 2]]; return { p: m ? m.at(p) : p, up: n[3 * i + 1] > 0.5 } }) })
  if (lid.length) {
    const wide = Math.max(...lid.map(({ p }) => p[2])), low = Array.from({ length: 13 }, (_, i) => (i / 12) * (wide - 0.01)).map((z): [number, number] => [z, Math.min(...lid.filter(({ p }) => Math.abs(p[2] - z) < wide / 16).map(({ p }) => p[0]))])
    const skin = lid.filter((q) => q.up).map((q) => q.p), on = (x: number, z: number): P3 => { let a = 0, b = 0; for (const p of skin) { const w = 1 / ((p[0] - x) ** 2 + (p[2] - Math.abs(z)) ** 2 + 1e-5) ** 2; a += w * p[1]; b += w } return [x, a / b, z] }
    return { deck: on, edge: (z) => alongLine(low, Math.abs(z)), half: wide - 0.06, clean: true }
  }
  const line = Array.from({ length: 60 }, (_, i) => side(PI - i * 0.022, 1)).map((p): [number, number] => [Math.abs(p[2]), p[0]]).sort((a, b) => a[0] - b[0])
  return { deck, edge: (z) => alongLine(line, Math.abs(z)), half: 0.605, clean: false }
}
/** Runs of bars that cover an outline: honeycomb, long flat loops, crossed bars or level fins. */
export function pattern(ring: Line, pat: string, s: number): Line[] {
  const a0 = Math.min(...ring.map((p) => p[0])), a1 = Math.max(...ring.map((p) => p[0])), b0 = Math.min(...ring.map((p) => p[1])), b1 = Math.max(...ring.map((p) => p[1])), out: Line[] = []
  if (pat === 'fins') { for (let b = b0 + s / 2; b < b1; b += s) out.push([[a0, b], [a1, b]]); return out }
  if (pat === 'diamond') { const h = b1 - b0, k = 1.5; for (let a = a0 - h * k; a < a1 + h * k; a += s) { out.push([[a, b0], [a + h * k, b1]]); out.push([[a, b1], [a + h * k, b0]]) } return out }
  if (pat === 'loops') {
    const h = s * 0.42, m = (a0 + a1) / 2, half = Math.ceil((a1 - a0) / s / 4) + 1, f = s * 0.66
    for (let y = b0 - h / 2; y < b1 + h; y += h) {
      const z: Line = []
      for (let i = -half; i <= half; i++) { const c = m + i * 2 * s; z.push([c - f / 2, y + h / 2], [c + f / 2, y + h / 2], [c + s - f / 2, y], [c + s + f / 2, y]); out.push([[c + f / 2, y + h / 2], [c + s - f / 2, y + h]], [[c - f / 2, y + h / 2], [c - s + f / 2, y + h]]) }
      out.push(z)
    }
    return out
  }
  // honeycomb: zigzag lines joined by short uprights
  const w = s, h = s * 0.42, rows = Math.ceil((b1 - b0) / (h * 1.5)) + 1, m = (a0 + a1) / 2, half = Math.ceil((a1 - a0) / w / 2) + 1
  for (let r = -1; r <= rows; r++) {
    const y = b0 + r * h * 1.5, off = r % 2 ? w / 2 : 0, z: Line = []
    for (let i = -half; i <= half; i++) { z.push([m + i * w + off, y], [m + i * w + w / 2 + off, y + h / 2]); out.push([[m + i * w + w / 2 + off, y + h / 2], [m + i * w + w / 2 + off, y + h * 1.5]]) }
    out.push(z)
  }
  return out
}
export const bulgeOf = (axles: number[], y0: number, r: number, mm: number) => (x: number, y: number) => { let b = 0; for (const a of axles) b += ((mm * 0.7) / 1000) * Math.exp(-((Math.max(0, Math.hypot(x - a, y - y0) - r) / 0.17) ** 2)) * smooth(0.18, 0.4, y); return b }

type Sys = 'body' | 'glass' | 'interior' | 'steering'
const NAMES: Record<string, [string, Sys, string, P3]> = {
  shell: ['Inner body shell', 'body', 'The welded structure behind the outer panels.', [0, -0.05, 0]],
  'bumper-f': ['Front bumper', 'body', 'Shapes the airflow into the radiator and intercooler, and crushes first in a small knock.', [0.75, 0, 0]],
  grille: ['Front grille', 'body', 'Lets air through to the intercooler and radiator, and keeps stones out.', [0.95, -0.05, 0]],
  hood: ['Hood', 'body', 'Covers the engine bay. Vents let hot air out; a scoop feeds cool air in.', [0.25, 0.7, 0]],
  cowl: ['Cowl', 'body', 'The black strip below the windshield. Rain drains here and the cabin draws fresh air from it.', [0.2, 0.55, 0]],
  fender: ['front fender', 'body', 'Covers the front wheel. Bolts on, so it can be swapped after a knock.', [0.15, 0.05, 0.6]],
  sill: ['Side sills', 'body', 'The strong lower edge between the wheels, with a bright strip along it.', [0, -0.1, 0.5]],
  door: ['door', 'body', 'Holds the window, lock and a steel bar that protects you in a side impact.', [0, 0.05, 0.85]],
  'door-rear': ['rear door', 'body', 'Lets passengers into the back seats.', [-0.05, 0.05, 0.85]],
  quarter: ['rear quarter', 'body', 'The rear side of the body. Welded to the shell, so it carries load as well as looking good.', [-0.15, 0.05, 0.6]],
  'bumper-r': ['Rear bumper', 'body', 'Covers the crash beam and frames the exhaust and diffuser.', [-0.75, 0, 0]],
  tail: ['Tailgate', 'body', 'Opens upwards to load the back.', [-0.6, 0.12, 0]],
  roof: ['Roof and pillars', 'body', 'The cage of steel around the cabin. The pillars hold the roof up in a rollover.', [0, 0.95, 0]],
  wing: ['Rear spoiler', 'body', 'A raised edge at the back that lets the air leave cleanly.', [-0.5, 0.95, 0]],
  windshield: ['Windshield', 'glass', 'Laminated glass: two layers with plastic between, so it cracks but does not shatter.', [0.45, 0.85, 0]],
  'rear-glass': ['Rear window', 'glass', 'Tempered glass with thin heating wires that clear fog.', [-0.45, 0.8, 0]],
  window: ['side windows', 'glass', 'Tempered glass that breaks into small blunt pieces.', [0, 0.45, 0.95]],
  headlamp: ['headlamp', 'glass', 'Low beam and high beam behind one clear cover, each with its own projector.', [0.85, 0.12, 0.35]],
  taillamp: ['tail lamp', 'glass', 'Brake, tail and turn lights in one unit.', [-0.85, 0.08, 0.35]],
  mirror: ['mirror', 'body', 'Lets the driver see behind and beside the car.', [0.1, 0.1, 1.05]],
  indicator: ['turn signal', 'glass', 'Flashes to show which way you are turning.', [0.9, -0.05, 0.4]],
  dash: ['Dashboard', 'interior', 'Holds the vents, the screens and the airbags.', [0.1, 0.65, 0]],
  screens: ['Centre screen', 'interior', 'Maps, music, cameras and climate on one curved touch screen.', [-0.15, 0.8, 0]],
  gauges: ['Driver display', 'interior', 'Speed, revs and warnings, right behind the steering wheel.', [-0.1, 0.9, 0.1]],
  console: ['Centre console', 'interior', 'Covers the gearbox tunnel. Carries the gear selector, cup holders and armrest.', [0, 0.45, 0]],
  'steering-wheel': ['Steering wheel', 'steering', 'Turns the front wheels. Buttons on the spokes work the phone, music and cruise control.', [-0.25, 0.55, 0.1]],
  pedals: ['Pedals', 'interior', 'Brake and throttle, with a rest for the left foot.', [0.1, 0.3, 0.35]],
  seat: ['seat', 'interior', 'Broad comfort seat with soft sides. Pick harness belts to swap both front seats for buckets.', [0, 0.75, 0.3]],
  'seat-rear': ['Rear bench', 'interior', 'Seats the passengers in the back. Leave it out to save weight.', [-0.1, 0.8, 0]],
  'fender-trim': ['Fender vent trims', 'body', 'Dark blades behind the front wheels that let air out of the wheel arch.', [0.1, 0.1, 0]],
}
/** Points that whole pieces hang on when the body is stretched. */
const FRONT_ROW: P3 = [0.62, 0.95, 0.3]
const HOLD: Record<string, P3> = { mirror: [0.55, 1.22, 0.92], screens: FRONT_ROW, gauges: FRONT_ROW, 'steering-wheel': FRONT_ROW, console: FRONT_ROW, pedals: FRONT_ROW, seat: [-0.2, 0.5, 0.39], 'seat-rear': [-1.2, 0.6, 0] }
/** How far a cabin piece that keeps its shape travels when the body is stretched. */
export const shiftOf = (m: Morph, p: string): P3 => { const h = HOLD[p], q = m.at(h); return [q[0] - h[0], q[1] - h[1], q[2] - h[2]] }
/** Cabin pieces a car file can bring itself; they take the place of the app's own. Those a driver sits behind change sides with the steering wheel. */
export const CABIN = ['dash', 'screens', 'gauges', 'console', 'steering-wheel', 'pedals', 'seat', 'seat-rear']
const TWIN = new Set(['seat', 'fender', 'door', 'door-rear', 'quarter', 'window', 'headlamp', 'taillamp', 'indicator', 'mirror'])
export type SkinPart = { id: string; name: string; sys: Sys; info: string; explode: P3; list: [G, Mat][] }
const PEDALS = 0.77
/** All parts cut from the measured body, or the pieces of a cabin on its own. */
export function skinParts(s: Cabin, body: Shell, N: (n: number) => number, keep: (t: SkinPanel) => boolean, grid: 'open' | 'mesh' | null = null, swap = false): SkinPart[] {
  const out = new Map<string, SkinPart>()
  const put = (id: string, name: string, sys: Sys, info: string, explode: P3, g: G, m: Mat) => { if (!out.has(id)) out.set(id, { id, name, sys, info, explode, list: [] }); const l = out.get(id)!.list, had = l.find((x) => x[1] === m); if (had) had[0] = merge([had[0], g]); else l.push([g, m]) }
  for (const own of s.panels) {
    if (!keep(own)) continue
    // other bumpers swap the bars in the openings for a wide woven grid or a bare intercooler core
    const t: SkinPanel = own.k === 'mesh' && grid ? (grid === 'mesh' ? { ...own, pat: 'diamond', s: 0.05, w: 0.005, m: 'trim' } : { ...own, pat: 'fins', s: 0.017, w: 0.008, lift: own.lift - 0.012, m: 'steel' }) : own
    const { g, twin } = skinPanel(body, t, N), [name, sys, info, ex] = NAMES[t.p] ?? [t.p, /console|carpet|boot|lining|trim/i.test(t.p) ? 'interior' : 'body', 'A panel that belongs to this car.', [0, 0.3, 0]], over = swap && CABIN.includes(t.p)
    if (TWIN.has(t.p) && t.one) { // on one side only; with `mid` it belongs to the driver or the passenger and changes sides with the steering wheel
      const own = swap && t.mid !== undefined ? g.translate(0, 0, -2 * t.mid) : g; own.computeBoundingBox(); const q = own.boundingBox!.min.z + own.boundingBox!.max.z > 0 ? 1 : -1
      put(`${t.p}-${q > 0 ? 'r' : 'l'}`, `${q > 0 ? 'Right' : 'Left'} ${name}`, sys, info, [ex[0], ex[1], ex[2] * q], own, t.m)
    } else if (TWIN.has(t.p)) for (const [q, w, k] of [[1, 'Right', 'r'], [-1, 'Left', 'l']] as const) put(`${t.p}-${k}`, `${w} ${name}`, sys, info, [ex[0], ex[1], ex[2] * q], q > 0 ? g.clone() : mirrorZ(g), t.m)
    else put(NAMES[t.p] ? t.p : 'extra-' + t.p.toLowerCase().replace(/[^a-z0-9]+/g, '-'), name, sys, info, over ? [ex[0], ex[1], -ex[2]] : ex, twin && !t.one ? pair(g) : over ? (t.p === 'pedals' ? g.translate(0, 0, own.r[0][0][2] > 0 ? -PEDALS : PEDALS) : t.mid !== undefined ? g.translate(0, 0, -2 * t.mid) : mirrorZ(g)) : g, t.m)
  }
  return [...out.values()]
}

/** Reads a baked shape: three base64 strings holding points in tenths of a millimetre, normals and triangles. */
function unpack(b: any): { v: Float32Array; n: Float32Array; t: Uint16Array } | null {
  if (!Array.isArray(b) || b.length !== 3 || !b.every((x) => typeof x === 'string' && x.length < 600000)) return null
  const raw = (s: string) => { const t = atob(s), u = new Uint8Array(t.length); for (let i = 0; i < t.length; i++) u[i] = t.charCodeAt(i); return u.buffer }
  try {
    const v = new Int16Array(raw(b[0])), n = new Int8Array(raw(b[1])), t = new Uint16Array(raw(b[2])), c = v.length / 3
    if (!c || v.length % 3 || n.length !== v.length || !t.length || t.length % 3 || t.some((i) => i >= c)) return null
    return { v: Float32Array.from(v, (x) => x / 1e4), n: Float32Array.from(n, (x) => x / 127), t }
  } catch { return null }
}
/** The car's own wheel at another rim size: it grows in the plane of the rim and keeps its depth. */
export function wheelParts(w: OwnWheel, rim: number): [G, Mat][] {
  const k = (rim * 0.0254 + 0.016) / (w.rim * 0.0254 + 0.016)
  return w.parts.map(({ m, b }) => {
    const { v, n, t } = unpack(b)!, g = new THREE.BufferGeometry(); for (let i = 0; i < v.length; i++) if (i % 3 < 2) v[i] *= k
    g.setAttribute('position', new THREE.BufferAttribute(v, 3)); g.setAttribute('normal', new THREE.BufferAttribute(n, 3)); g.setIndex(new THREE.BufferAttribute(t, 1)); return [g, m]
  })
}
const readWheel = (j: any, mats: readonly string[]): OwnWheel | undefined => {
  if (!j || typeof j !== 'object' || !Number.isFinite(j.rim) || j.rim < 13 || j.rim > 26 || !Array.isArray(j.parts)) return undefined
  const parts = j.parts.slice(0, 20).filter((t: any) => t && mats.includes(t.m) && unpack(t.b)).map((t: any) => ({ m: t.m, b: t.b }))
  return parts.length ? { rim: j.rim, turn: j.turn === true, back: mats.includes(j.back) ? j.back : 'rim', parts } : undefined
}
const num = (x: any, a: number, b: number, d: number) => (Number.isFinite(x) ? clamp(x, a, b) : d)
const pts = (l: any, n: number, most: number) => Array.isArray(l) && l.length >= 2 && l.length <= most && l.every((p: any) => Array.isArray(p) && p.length === n && p.every((x: any) => Number.isFinite(x) && Math.abs(x) < 20))
const readPanels = (list: any, mats: readonly string[], nets: Record<string, Net>): SkinPanel[] => (Array.isArray(list) ? list : []).slice(0, 900).filter((t: any) => t && ['panel', 'mesh', 'loft', 'tube'].includes(t.k) && mats.includes(t.m) && Array.isArray(t.r) && t.r.length > 0 && t.r.length <= 160 && (t.b === undefined || ((t.k === 'panel' || t.k === 'loft') && !!unpack(t.b))) && (t.k === 'panel' || t.k === 'mesh' ? nets[t.f] && t.r.every((r: any) => pts(r, 2, 200) && r.length >= 3) : t.r.every((r: any) => pts(r, 3, 120)) && (t.k === 'tube' || t.r.every((r: any) => r.length === t.r[0].length))))
    .map((t: any): SkinPanel => ({ p: String(t.p ?? 'Panel').slice(0, 40), k: t.k, f: t.f, m: t.m, r: t.r, lift: num(t.lift, -0.2, 0.1, 0), thick: num(t.thick, 0, 0.1, 0), pat: ['hex', 'loops', 'diamond', 'fins'].includes(t.pat) ? t.pat : 'hex', s: num(t.s, 0.008, 0.2, 0.03), w: num(t.w, 0.001, 0.1, 0.004), when: t.when === 'grille' ? 'grille' : undefined, one: t.one === true || undefined, mid: Number.isFinite(t.mid) ? clamp(t.mid, -1, 1) : undefined, ...(t.b === undefined ? {} : { b: t.b }) }))
const readFrom = (f: any, shape: Outline): Outline => {
  const sound = f && SIZES.every((k) => Number.isFinite(f[k]) && Math.abs(f[k]) < 4) && LINES.every((k) => pts(f[k], 2, 40)) && f.width > 1 && f.roofW > 0.5 && f.arch > 0.2 && f.front > f.axleF && f.rear > -f.axleR
  return outlineOf(sound ? f : shape)
}
/** Reads a cabin that comes without a measured body: free pieces only. */
export function parseCabin(j: any, mats: readonly string[], shape: Outline): Cabin | undefined {
  const panels = j && typeof j === 'object' ? readPanels(j.panels, mats, {}) : []
  return panels.length ? { panels, from: readFrom(j.from, shape) } : undefined
}
/** Reads the measured body of a car file; anything out of order makes the whole body fall back to the simple shape. */
export function parseSkin(j: any, mats: readonly string[], shape: Outline): Skin | undefined {
  if (!j || typeof j !== 'object' || !j.nets || !pts([j.ref, j.ref], 5, 2)) return undefined
  const nets: Record<string, Net> = {}
  for (const name of ['wall', 'hood', 'shield', 'flank', 'roof', 'back']) {
    const n = j.nets[name], na = Math.round(n?.na), nb = Math.round(n?.nb)
    if (!n || n.axis !== { wall: 'w', hood: 'y', shield: 'x', flank: 'z', roof: 'y', back: 'x' }[name] || !(na >= 2 && na <= 80 && nb >= 2 && nb <= 60) || !pts([n.a, n.b], 2, 2) || !(n.a[1] > n.a[0]) || !(n.b[1] > n.b[0]) || !Array.isArray(n.ev) || !Array.isArray(n.c)) return undefined
    const ev: [boolean, boolean] = [n.ev[0] === true, n.ev[1] === true]
    if (n.c.length !== (na + 1 + (ev[0] ? 0 : 1) + (ev[1] ? 0 : 1)) * (nb + 3) || !n.c.every((x: any) => Number.isFinite(x) && Math.abs(x) < 6)) return undefined
    const folds = (Array.isArray(n.folds) ? n.folds : []).slice(0, 12).filter((f: any) => f && pts(f.line, 2, 40) && pts(f.k, 2, 40)).map((f: any) => ({ line: f.line, k: f.k, r: num(f.r, 0.002, 0.2, 0.012), side: f.side === -1 ? -1 : 1, up: f.up === true }))
    nets[name] = { axis: n.axis, a: n.a, b: n.b, na, nb, ev, warp: num(n.warp, 0.4, 1.3, 1), folds, c: n.c }
  }
  const panels = readPanels(j.panels, mats, nets), wheel = readWheel(j.wheel, [...mats, 'rim'])
  return panels.length ? { ref: j.ref, nets, panels, from: readFrom(j.from, shape), ...(wheel ? { wheel } : {}) } : undefined
}
