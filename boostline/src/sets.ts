// Backdrops for pictures: a photo studio, a workshop and a design studio, built as real rooms so they also light the car.
// The light in a room never moves, so it is worked out once per corner point (with shadows) and stored in the geometry.
import * as THREE from 'three'
import { G, at, box, cyl, turned, tube, PI } from './geo'

export type SetName = 'studio' | 'garage' | 'design'
type V = [number, number, number]

interface Lamp { c: V; u: V; v: V; n: V; le: V; grid: [number, number]; area: number }
interface Piece { g: G; rgb: V; group: string; skin: string; glow: boolean }

const unit = (a: V): V => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l] }
const cross = (a: V, b: V): V => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
const rgb = (hex: number): V => { const c = new THREE.Color(hex); return [c.r, c.g, c.b] }
/** Evenly spread directions over the half sphere around +y, more of them near the top, as a flat floor sees the sky. */
export const dome = (n: number): V[] => Array.from({ length: n }, (_, i) => { const u = (i + 0.5) / n, a = i * 2.399963, r = Math.sqrt(u); return [r * Math.cos(a), Math.sqrt(1 - u), r * Math.sin(a)] })
const DOME = dome(22)

/** A room full of things, and the lamps that light it. */
export class Room {
  pieces: Piece[] = []
  lamps: Lamp[] = []
  private solid: number[][] = []
  /** `lo` and `hi` are the inside of the room; `fill` is the light that bounces around in it. */
  constructor(public lo: V, public hi: V, public fill: V) {}
  /** Adds a thing. Pieces of one `group` are hidden together when they stand in front of the camera. */
  put(group: string, color: number, g: G, o: { solid?: boolean; skin?: string } = {}) {
    if (o.solid !== false) { g.computeBoundingBox(); const b = g.boundingBox; this.solid.push([b.min.x, b.min.y, b.min.z, b.max.x, b.max.y, b.max.z]) }
    this.pieces.push({ g, rgb: rgb(color), group, skin: o.skin ?? '', glow: false })
  }
  /** Adds a flat lamp: middle, two half edges, and how bright it is. It shines towards u × v. `seen` false leaves out its visible face. */
  lamp(group: string, c: V, u: V, v: V, color: number, power: number, grid: [number, number], seen = true) {
    const n = unit(cross(u, v)), k = rgb(color), le: V = [k[0] * power, k[1] * power, k[2] * power]
    this.lamps.push({ c, u, v, n, le, grid, area: 4 * Math.hypot(...u) * Math.hypot(...v) })
    if (!seen) return
    const P: number[] = [], N: number[] = [], U: number[] = []
    for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { P.push(c[0] + a * u[0] + b * v[0], c[1] + a * u[1] + b * v[1], c[2] + a * u[2] + b * v[2]); N.push(...n); U.push((a + 1) / 2, (b + 1) / 2) }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); g.setIndex([0, 1, 2, 0, 2, 3])
    this.pieces.push({ g, rgb: le, group, skin: 'glow', glow: true })
  }
  /** Distance along a ray to the first solid thing, at most `far`. `any` stops at the first hit. */
  private hit(o: V, d: V, far: number, any: boolean) {
    let t = far
    for (const b of this.solid) {
      if (o[0] > b[0] && o[0] < b[3] && o[1] > b[1] && o[1] < b[4] && o[2] > b[2] && o[2] < b[5]) continue // a round thing inside its own box
      let a = 0, z = t
      for (let i = 0; i < 3 && a < z; i++) {
        if (Math.abs(d[i]) < 1e-7) { if (o[i] < b[i] || o[i] > b[i + 3]) a = Infinity; continue }
        const k = 1 / d[i], p = (b[i] - o[i]) * k, q = (b[i + 3] - o[i]) * k
        a = Math.max(a, Math.min(p, q)); z = Math.min(z, Math.max(p, q))
      }
      if (a < z) { if (any) return a; t = a }
    }
    return t
  }
  /** Light arriving at a point that faces `n`: lamps with their shadows, and the bounced light with darker corners. */
  light(p: V, n: V): V {
    const o: V = [p[0] + n[0] * 0.015, p[1] + n[1] * 0.015, p[2] + n[2] * 0.015], out: V = [0, 0, 0]
    for (const l of this.lamps) {
      const [a, b] = l.grid, part = l.area / (a * b) / PI
      for (let i = 0; i < a; i++) for (let j = 0; j < b; j++) {
        const s = ((i + 0.5) / a) * 2 - 1, t = ((j + 0.5) / b) * 2 - 1
        const d: V = [l.c[0] + s * l.u[0] + t * l.v[0] - o[0], l.c[1] + s * l.u[1] + t * l.v[1] - o[1], l.c[2] + s * l.u[2] + t * l.v[2] - o[2]]
        const q = d[0] * d[0] + d[1] * d[1] + d[2] * d[2], r = Math.sqrt(q), here = (n[0] * d[0] + n[1] * d[1] + n[2] * d[2]) / r, there = -(l.n[0] * d[0] + l.n[1] * d[1] + l.n[2] * d[2]) / r
        if (here <= 0 || there <= 0 || this.hit(o, d, 0.985, true) < 0.985) continue
        const k = (here * there * part) / Math.max(q, 0.12); for (let c = 0; c < 3; c++) out[c] += l.le[c] * k
      }
    }
    const side = unit(Math.abs(n[1]) > 0.9 ? cross(n, [1, 0, 0]) : cross(n, [0, 1, 0])), up = cross(side, n)
    let open = 0
    for (const s of DOME) {
      const d: V = [0, 1, 2].map((i) => side[i] * s[0] + n[i] * s[1] + up[i] * s[2]) as V
      let t = 1.7; for (let i = 0; i < 3; i++) { const g = ((d[i] > 0 ? this.hi[i] : this.lo[i]) - o[i]) / (d[i] || 1e-9); if (g > 0) t = Math.min(t, g) }
      open += this.hit(o, d, t, false) / 1.7
    }
    for (let c = 0; c < 3; c++) out[c] += (this.fill[c] * open) / DOME.length
    return out
  }
  /** Turns all lamps and the bounced light up or down until the floor in the middle has the wanted brightness. */
  balance(level: number) {
    let sum = 0; const at: V[] = [[0, 0, 0], [3, 0, 0], [-3, 0, 0], [0, 0, 1.8], [0, 0, -1.8]]
    for (const p of at) { const l = this.light(p, [0, 1, 0]); sum += (l[0] + l[1] + l[2]) / 3 / at.length }
    const k = level / sum
    for (const l of this.lamps) l.le = l.le.map((v) => v * k) as V
    for (const p of this.pieces) if (p.glow) p.rgb = p.rgb.map((v) => v * k) as V
    this.fill = this.fill.map((v) => v * k) as V
  }
  /** The finished things: one geometry per group and surface, with the light in its colours. */
  bake() {
    const made = new Map<string, { group: string; skin: string; p: number[]; c: number[]; u: number[]; i: number[] }>()
    for (const q of this.pieces) {
      const key = q.group + '|' + q.skin, m = made.get(key) ?? { group: q.group, skin: q.skin, p: [], c: [], u: [], i: [] }, first = m.p.length / 3
      made.set(key, m)
      const P = q.g.attributes.position, N = q.g.attributes.normal, U = q.g.attributes.uv, seen = new Map<string, V>()
      q.g.computeBoundingBox(); const size = q.g.boundingBox.getSize(new THREE.Vector3()), mid = q.g.boundingBox.getCenter(new THREE.Vector3()), step = 0.4
      // along a side shorter than this, the light is taken as even
      const even = [size.x, size.y, size.z].map((v) => v < step)
      for (let i = 0; i < P.count; i++) {
        const p: V = [P.getX(i), P.getY(i), P.getZ(i)], n: V = [N.getX(i), N.getY(i), N.getZ(i)]
        m.p.push(...p); m.u.push(U ? U.getX(i) : 0, U ? U.getY(i) : 0)
        if (q.glow) { m.c.push(...q.rgb); continue }
        const c = [mid.x, mid.y, mid.z], at = p.map((v, i) => (even[i] ? c[i] + (Math.sign(n[i]) * Math.abs(n[i]) * [size.x, size.y, size.z][i]) / 2 : v)) as V
        const k = [...at.map((v) => v.toFixed(2)), ...n.map((v) => v.toFixed(1))].join()
        let l = seen.get(k); if (!l) { l = this.light(at, n); seen.set(k, l) }
        m.c.push(l[0] * q.rgb[0], l[1] * q.rgb[1], l[2] * q.rgb[2])
      }
      if (q.g.index) for (let i = 0; i < q.g.index.count; i++) m.i.push(first + q.g.index.getX(i)); else for (let i = 0; i < P.count; i++) m.i.push(first + i)
    }
    return [...made.values()].map((m) => {
      const g = new THREE.BufferGeometry()
      g.setAttribute('position', new THREE.Float32BufferAttribute(m.p, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(m.c, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(m.u, 2)); g.setIndex(m.i)
      g.computeBoundingSphere()
      return { group: m.group, skin: m.skin, g }
    })
  }
  /** Light on the floor, `w` × `d` points from corner to corner, four numbers each. */
  floor(w: number, d: number) {
    const out = new Float32Array(w * d * 4)
    for (let j = 0; j < d; j++) for (let i = 0; i < w; i++) {
      const x = this.lo[0] + ((i + 0.5) / w) * (this.hi[0] - this.lo[0]), z = this.lo[2] + ((j + 0.5) / d) * (this.hi[2] - this.lo[2])
      out.set([...this.light([x, 0, z], [0, 1, 0]), 1], (j * w + i) * 4)
    }
    return out
  }
}

/** A box with enough corner points for light to fade across it. */
const slab = (w: number, h: number, d: number, x: number, y: number, z: number, cell = 0.45) => {
  const n = (v: number) => Math.max(1, Math.min(48, Math.ceil(v / cell)))
  return new THREE.BoxGeometry(w, h, d, n(w), n(h), n(d)).translate(x, y, z) as G
}
/** A flat wall seen from one side only: middle, half edges, and metres per picture repeat. It faces u × v. */
function sheet(c: V, u: V, v: V, tile = 1, cell = 0.45, seen?: (s: number, t: number) => boolean): G {
  const W = 2 * Math.hypot(...u), H = 2 * Math.hypot(...v), a = Math.max(1, Math.ceil(W / cell)), b = Math.max(1, Math.ceil(H / cell)), n = unit(cross(u, v)), P: number[] = [], N: number[] = [], U: number[] = [], I: number[] = []
  for (let j = 0; j <= b; j++) for (let i = 0; i <= a; i++) { const s = (i / a) * 2 - 1, t = (j / b) * 2 - 1; P.push(c[0] + s * u[0] + t * v[0], c[1] + s * u[1] + t * v[1], c[2] + s * u[2] + t * v[2]); N.push(...n); U.push((((s + 1) / 2) * W) / tile, (((t + 1) / 2) * H) / tile) }
  for (let j = 0; j < b; j++) for (let i = 0; i < a; i++) { if (seen && !seen(((i + 0.5) / a) * 2 - 1, ((j + 0.5) / b) * 2 - 1)) continue; const k = j * (a + 1) + i; I.push(k, k + 1, k + a + 2, k, k + a + 2, k + a + 1) }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); g.setIndex(I)
  return g
}
const rod = (a: V, b: V, r: number, seg = 8) => tube([a, b], r, 2, seg)

// ---- photo studio: a seamless grey sweep with softboxes around it
export const SWEEP = 7.4
function studio() {
  const r = new Room([-10, 0, -10], [10, 7, 10], [0.26, 0.27, 0.3]), bend = 2.2, grey = 0xaeb3bd
  // the sweep: the floor runs into the wall through one big curve, all the way round
  const prof: [number, number][] = [[SWEEP - 0.02, 0]]; for (let i = 1; i <= 9; i++) { const a = (i / 9) * (PI / 2); prof.push([SWEEP + Math.sin(a) * bend, bend - Math.cos(a) * bend]) }
  for (let y = bend + 0.45; y < 6.4; y += 0.45) prof.push([SWEEP + bend, y])
  const P: number[] = [], N: number[] = [], I: number[] = [], seg = 64, len = prof.length
  for (let s = 0; s <= seg; s++) for (let i = 0; i < len; i++) {
    const a = (s / seg) * 2 * PI, [q, y] = prof[i], t = Math.min(1, Math.max(0, i / 9)) * (PI / 2)
    P.push(Math.cos(a) * q, y, Math.sin(a) * q); N.push(-Math.sin(t) * Math.cos(a), Math.cos(t), -Math.sin(t) * Math.sin(a))
  }
  for (let s = 0; s < seg; s++) for (let i = 0; i < len - 1; i++) { const k = s * len + i; I.push(k, k + len + 1, k + 1, k, k + len, k + len + 1) }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setIndex(I)
  r.put('room', grey, g, { solid: false })
  // the big box over the car, and its rails
  r.lamp('top', [0, 4.1, 0], [3.1, 0, 0], [0, 0, 1.15], 0xfffaf2, 9, [6, 3])
  r.put('top', 0x08090a, slab(6.4, 0.22, 2.5, 0, 4.23, 0), { solid: false })
  for (const x of [-2.6, 2.6]) r.put('top', 0x15171a, rod([x, 4.3, 0], [x, 6.9, 0], 0.025), { solid: false })
  // lights behind the car's back that only wash the wall
  for (const [x, z] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) r.lamp('room', [x * 0.5, 2.1, z * 0.5], z ? [-z * 1.6, 0, 0] : [0, 0, x * 1.6], [0, -0.7, 0], 0xf3f6ff, 13, [2, 1], false)
  const soft = (name: string, x: number, y: number, z: number, w: number, h: number, power: number, sides: 4 | 8, low = 0.62) => {
    const m = new THREE.Matrix4().lookAt(new THREE.Vector3(x, y, z), new THREE.Vector3(0, low, 0), new THREE.Vector3(0, 1, 0)), e = m.elements
    const X: V = [e[0], e[1], e[2]], Y: V = [e[4], e[5], e[6]], Z: V = [e[8], e[9], e[10]], put = (q: V, k: number): V => [q[0] + Z[0] * k, q[1] + Z[1] * k, q[2] + Z[2] * k], c: V = [x, y, z]
    // black cloth behind a white face; Z points away from the car
    const cone = new THREE.CylinderGeometry(Math.SQRT1_2 * 0.3, sides === 4 ? Math.SQRT1_2 : 0.5, 0.52, sides, 1, true).rotateY(PI / sides).rotateX(PI / 2).scale(w, h, 1).translate(0, 0, 0.26) as G
    m.setPosition(x, y, z)
    r.put(name, 0x0b0c0e, cone.applyMatrix4(m), { solid: false })
    const cap = new THREE.CylinderGeometry(0.1, 0.1, 0.34, 16).rotateX(PI / 2).translate(0, 0, 0.64) as G; r.put(name, 0x1a1c20, cap.applyMatrix4(m), { solid: false })
    if (sides === 4) r.lamp(name, put(c, 0.01), [X[0] * -w / 2, X[1] * -w / 2, X[2] * -w / 2], [Y[0] * h / 2, Y[1] * h / 2, Y[2] * h / 2], 0xfffaf2, power, [2, 3])
    else {
      r.lamp(name, put(c, 0.01), [X[0] * -w * 0.41, X[1] * -w * 0.41, X[2] * -w * 0.41], [Y[0] * h * 0.41, Y[1] * h * 0.41, Y[2] * h * 0.41], 0xfffaf2, power, [2, 2], false)
      const face = new THREE.CircleGeometry(0.5, 8, PI / 8).rotateY(PI).scale(w, h, 1).translate(0, 0, 0.01) as G, l = r.lamps[r.lamps.length - 1]
      r.pieces.push({ g: face.applyMatrix4(m), rgb: l.le, group: name, skin: 'glow', glow: true })
    }
    const b = put(c, 0.66); r.put(name, 0x16181b, rod([b[0], b[1], b[2]], [b[0], 0.55, b[2]], 0.017), { solid: false }); r.put(name, 0x202328, rod([b[0], 1.4, b[2]], [b[0], 0.3, b[2]], 0.024), { solid: false })
    for (let i = 0; i < 3; i++) { const a = (i / 3) * 2 * PI + 0.5, f: V = [b[0] + Math.cos(a) * 0.62, 0.02, b[2] + Math.sin(a) * 0.62]; r.put(name, 0x16181b, rod([b[0], 0.72, b[2]], f, 0.014), { solid: false }); r.put(name, 0x16181b, rod([b[0], 0.3, b[2]], [(b[0] + f[0]) / 2, 0.36, (b[2] + f[2]) / 2], 0.009), { solid: false }) }
  }
  soft('right-back', 4.6, 2.5, -3.1, 1.15, 1.7, 5, 4); soft('left-back', -4.7, 2.9, -2.9, 1.7, 1.7, 5, 8)
  soft('right-front', 4.9, 2.2, 3.3, 1.0, 1.9, 5, 4); soft('left-front', -4.6, 2.4, 3.5, 1.15, 1.7, 5, 4)
  return r
}

// ---- workshop: painted brick, roof lights with sun coming through, lifts and tools
export const ROOF = 6.1, BAY = 5.6
function garage() {
  const X = 9, Z = 7, H = ROOF, r = new Room([-X, 0, -Z], [X, H, Z], [0.2, 0.205, 0.22])
  const wall = (c: V, u: V, v: V, color: number, skin = 'brick', seen?: (s: number, t: number) => boolean) => r.put('room', color, sheet(c, u, v, 2.4, 0.5, seen), { solid: false, skin })
  const low = 1.35, top = (H + low) / 2, hh = (H - low) / 2
  for (const [c, u, l] of [[[0, 0, -Z], [1, 0, 0], X], [[0, 0, Z], [-1, 0, 0], X], [[X, 0, 0], [0, 0, 1], Z], [[-X, 0, 0], [0, 0, -1], Z]] as [V, V, number][]) {
    const U: V = [u[0] * l, 0, u[2] * l]
    wall([c[0], low / 2, c[2]], U, [0, low / 2, 0], 0x6e4a43); wall([c[0], top, c[2]], U, [0, hh, 0], 0xc9c6bd)
    r.put('room', 0x1d1f22, slab(Math.abs(U[0]) * 2 || 0.04, 0.05, Math.abs(U[2]) * 2 || 0.04, c[0], low, c[2]), { solid: false })
  }
  // roof with three long roof lights across the car
  r.put('roof', 0x3b3d41, sheet([0, H, 0], [-X, 0, 0], [0, 0, -Z], 1, 0.5), { solid: false })
  for (const x of [-BAY, 0, BAY]) {
    r.lamp('roof', [x, H - 0.02, 0], [1.1, 0, 0], [0, 0, 4.6], 0xdcebff, 5, [2, 7])
    for (let i = 0; i <= 11; i++) r.put('roof', 0x1c1e22, slab(2.24, 0.1, 0.06, x, H - 0.06, -4.6 + i * 0.8364), { solid: false })
    for (const k of [-1.12, -0.37, 0.37, 1.12]) r.put('roof', 0x1c1e22, slab(0.06, 0.12, 9.24, x + k, H - 0.06, 0), { solid: false })
    for (const k of [-1.3, 1.3]) r.put('roof', 0x2a2c30, slab(0.3, 0.3, 14, x + k, H - 0.16, 0), { solid: false })
  }
  // steel frame
  for (const x of [-8.4, -BAY / 2, BAY / 2, 8.4]) {
    for (const s of [-1, 1]) { for (const d of [-0.11, 0.11]) r.put('frame', 0x3c4249, slab(0.24, 5.4, 0.025, x, 2.7, s * (Z - 0.2) + d)); r.put('frame', 0x3c4249, slab(0.025, 5.4, 0.2, x, 2.7, s * (Z - 0.2)), { solid: false }) }
    r.put('roof', 0x3a4047, slab(0.2, 0.05, 14, x, 5.5, 0), { solid: false }); r.put('roof', 0x3a4047, slab(0.2, 0.05, 14, x, 5.05, 0), { solid: false })
    for (let i = 0; i < 14; i++) r.put('roof', 0x343a41, rod([x, i % 2 ? 5.48 : 5.07, -7 + i], [x, i % 2 ? 5.07 : 5.48, -6 + i], 0.022, 6), { solid: false })
  }
  for (const z of [-4.2, 4.2]) r.put('roof', 0xb98a1a, slab(17.6, 0.06, 0.06, 0, 4.95, z), { solid: false })
  for (const x of [-6.9, -BAY / 2, BAY / 2, 6.9]) for (const z of [-3.1, 0, 3.1]) {
    r.lamp('roof', [x, 4.62, z], [0.045, 0, 0], [0, 0, 0.75], 0xfff6e6, 26, [1, 3]); r.put('roof', 0xd8dadb, slab(0.2, 0.05, 1.56, x, 4.66, z), { solid: false })
    for (const k of [-0.6, 0.6]) r.put('roof', 0x222428, rod([x, 4.68, z + k], [x, 5.05, z + k], 0.006, 5), { solid: false })
  }
  // windows high in the long walls
  for (const s of [-1, 1]) for (const x of [-BAY, 0, BAY]) {
    r.lamp('room', [x, 3.95, s * (Z - 0.03)], [1.25, 0, 0], [0, -0.62 * s, 0], 0xd9e8ff, 2.6, [2, 1])
    for (let i = 0; i <= 4; i++) r.put('room', 0x23262a, slab(0.05, 1.3, 0.06, x - 1.25 + i * 0.625, 3.95, s * (Z - 0.05)), { solid: false })
    for (const y of [3.33, 3.95, 4.57]) r.put('room', 0x23262a, slab(2.55, 0.05, 0.06, x, y, s * (Z - 0.05)), { solid: false })
    r.put('room', 0x8d8a82, slab(2.8, 0.09, 0.2, x, 3.25, s * (Z - 0.1)), { solid: false })
  }
  // roller door with light under it, and the door frame
  for (let i = 0; i < 34; i++) r.put('room', i % 2 ? 0x6f7b88 : 0x556070, slab(0.05 + (i % 2) * 0.03, 0.1, 3.9, -X + 0.06, 0.2 + i * 0.1, 0), { solid: false })
  r.lamp('room', [-X + 0.05, 0.075, 0], [0, 0, -1.9], [0, 0.07, 0], 0xe6f0ff, 9, [4, 1]); r.put('room', 0x33373d, slab(0.4, 0.42, 4.2, -X + 0.2, 3.78, 0))
  for (const s of [-1, 1]) { r.put('room', 0xc79a1c, slab(0.14, 3.6, 0.12, -X + 0.08, 1.8, s * 2.05)); for (let i = 0; i < 6; i++) r.put('room', 0x111214, slab(0.15, 0.28, 0.125, -X + 0.08, 0.35 + i * 0.6, s * 2.05), { solid: false }) }
  // two-post lifts
  const lift = (name: string, x: number, z: number, color: number) => {
    for (const s of [-1, 1]) {
      const q = z + s * 1.45
      r.put(name, color, slab(0.3, 3.75, 0.05, x, 1.9, q + s * 0.12)); for (const k of [-0.13, 0.13]) r.put(name, color, slab(0.05, 3.75, 0.26, x + k, 1.9, q), { solid: false })
      r.put(name, 0x17191c, slab(0.5, 0.04, 0.5, x, 0.02, q)); r.put(name, color, slab(0.24, 0.5, 0.2, x, 0.62, q - s * 0.06), { solid: false })
      for (const k of [-1, 1]) { r.put(name, color, rod([x + k * 0.08, 0.42, q - s * 0.16], [x + k * 0.95, 0.42, q - s * 0.3], 0.05), { solid: false }); r.put(name, 0x15171a, cyl(0.07, 0.07, 'y', 16).translate(x + k * 0.95, 0.5, q - s * 0.3), { solid: false }) }
      for (let i = 0; i < 5; i++) r.put(name, 0xe5b322, slab(0.302, 0.08, 0.052, x, 0.3 + i * 0.16, q + s * 0.121), { solid: false })
    }
    r.put(name, color, slab(0.24, 0.16, 3.2, x, 3.84, z)); r.put(name, 0x2a2d31, slab(0.26, 0.42, 0.2, x + 0.28, 1.6, z + 1.55)); r.put(name, 0x8f979e, cyl(0.09, 0.3, 'y', 16).translate(x + 0.28, 1.98, z + 1.55), { solid: false })
  }
  lift('lift-red', -6.1, -4.2, 0xb01217); lift('lift-blue', 6.2, -4.2, 0x1741a0)
  // tool cabinets: body, drawers with dark gaps, handles, wheels
  const chest = (name: string, x: number, z: number, w: number, h: number, color: number, face: 1 | -1, tall = false) => {
    const d = 0.5, y0 = 0.14; r.put(name, color, slab(w, h, d, x, y0 + h / 2, z)); r.put(name, 0x17181a, slab(w + 0.02, 0.03, d + 0.02, x, y0 + h + 0.015, z), { solid: false })
    const n = Math.round(h / 0.13)
    for (let i = 0; i < n; i++) { const y = y0 + 0.05 + ((i + 0.5) * (h - 0.08)) / n; r.put(name, color, slab(w - 0.07, (h - 0.08) / n - 0.016, 0.016, x, y, z + face * (d / 2 + 0.008)), { solid: false }); r.put(name, 0xc9ced2, slab(w - 0.16, 0.018, 0.024, x, y + 0.03, z + face * (d / 2 + 0.024)), { solid: false }) }
    for (const a of [-1, 1]) for (const b of [-1, 1]) r.put(name, 0x101113, cyl(0.06, 0.035, 'x', 14).translate(x + a * (w / 2 - 0.07), 0.065, z + b * 0.18), { solid: false })
    if (tall) { r.put(name, color, slab(w * 0.94, 0.42, 0.38, x, y0 + h + 0.24, z - face * 0.05)); for (let i = 0; i < 3; i++) r.put(name, 0xc9ced2, slab(w * 0.8, 0.016, 0.02, x, y0 + h + 0.13 + i * 0.12, z + face * 0.15), { solid: false }) }
  }
  chest('chests', -3.3, -6.55, 0.95, 0.86, 0xa81116, 1, true); chest('chests', -2.2, -6.55, 0.95, 0.86, 0x1b1d20, 1); chest('chest-front', 2.6, 6.55, 1.1, 0.86, 0xa81116, -1, true); chest('trolley', 4.35, -1.9, 0.62, 0.72, 0xa81116, 1)
  // workbench with a board of tools
  const bench = (x: number, z: number, s: 1 | -1, w = 2.6) => {
    const n = 'bench' + s; r.put(n, 0x6d4d2c, slab(w, 0.06, 0.68, x, 0.9, z)); for (const a of [-1, 1]) for (const b of [-1, 1]) r.put(n, 0x30363d, slab(0.07, 0.87, 0.07, x + a * (w / 2 - 0.08), 0.435, z + b * 0.27), { solid: false })
    r.put(n, 0x30363d, slab(w - 0.1, 0.03, 0.55, x, 0.25, z)); r.put(n, 0x38424c, slab(w, 0.95, 0.03, x, 1.62, z - s * 0.36))
    for (let i = 0; i < 15; i++) { const q = x - w / 2 + 0.14 + i * ((w - 0.28) / 14), l = 0.14 + ((i * 7) % 5) * 0.05; r.put(n, i % 4 === 2 ? 0xb01217 : 0xaeb5bb, slab(0.022, l, 0.014, q, 1.86 - l / 2, z - s * 0.335), { solid: false }); r.put(n, 0xaeb5bb, slab(0.05, 0.05, 0.014, q, 1.86, z - s * 0.335), { solid: false }); if (i % 3 === 0) r.put(n, 0xd9a21b, slab(0.13, 0.05, 0.03, q, 1.35, z - s * 0.33), { solid: false }) }
    r.put(n, 0x28527a, slab(0.16, 0.12, 0.3, x + w / 2 - 0.3, 0.99, z + s * 0.1)); r.put(n, 0x28527a, slab(0.14, 0.1, 0.08, x + w / 2 - 0.3, 1.06, z + s * 0.27), { solid: false })
    r.put(n, 0xb01217, slab(0.26, 0.3, 0.16, x - w / 2 + 0.3, 1.08, z)); r.put(n, 0x202327, slab(0.42, 0.2, 0.24, x - 0.2, 1.03, z - s * 0.1)); r.put(n, 0x2b2e33, slab(0.5, 0.3, 0.4, x - 0.5, 0.42, z)); r.put(n, 0x8c6a34, slab(0.55, 0.36, 0.42, x + 0.4, 0.45, z))
  }
  bench(1.3, -6.58, 1); bench(-2.4, 6.58, -1)
  // shelves with boxes, tins and tyres
  const shelf = (n: string, x: number, z: number, w: number) => {
    for (const a of [-1, 1]) for (const b of [-1, 1]) r.put(n, 0x2f4f7c, slab(0.045, 2.3, 0.045, x + a * w / 2, 1.15, z + b * 0.24), { solid: false })
    for (let k = 0; k < 4; k++) {
      const y = 0.15 + k * 0.68; r.put(n, 0xc2641c, slab(w, 0.05, 0.5, x, y, z))
      for (let i = 0, q = -w / 2 + 0.2; q < w / 2 - 0.1 && k < 3.5; i++) { const s = 0.2 + ((i * 5 + k * 3) % 4) * 0.06, h = 0.16 + ((i * 3 + k * 5) % 5) * 0.06; if ((i + k) % 5 !== 4) r.put(n, [0x9a7540, 0x24272b, 0x8c1a1e, 0x3a5d3c, 0x9a7540, 0xc2c6c8][(i * 2 + k) % 6], (i + k) % 3 === 1 ? (cyl(s * 0.45, h, 'y', 14).translate(x + q + s / 2 - 0.1, y + 0.03 + h / 2, z) as G) : slab(s, h, 0.3, x + q + s / 2 - 0.1, y + 0.03 + h / 2, z), { solid: s > 0.3 }); q += s + 0.05 }
    }
  }
  shelf('shelf-back', 3.75, -6.66, 1.7); shelf('shelf-front', 5.2, 6.66, 2.2); shelf('shelf-front', -5.2, 6.66, 2.2)
  const tyre = (() => { const p: [number, number][] = [[0.2, -0.1], [0.24, -0.115], [0.31, -0.112], [0.335, -0.085], [0.34, 0], [0.335, 0.085], [0.31, 0.112], [0.24, 0.115], [0.2, 0.1], [0.19, 0], [0.2, -0.1]]; return () => turned(p, 'y', 26) })()
  const stack = (n: string, x: number, z: number, k: number) => { for (let i = 0; i < k; i++) r.put(n, 0x17181a, tyre().translate(x + ((i * 7) % 3) * 0.02, 0.12 + i * 0.235, z + ((i * 5) % 3) * 0.02)) }
  stack('tyres-a', -8.2, -6.2, 5); stack('tyres-a', -7.45, -6.35, 4); stack('tyres-b', 8.2, 6.2, 5); stack('tyres-b', 7.5, 6.35, 3); stack('tyres-c', -7.9, 4.6, 4)
  const drum = (n: string, x: number, z: number, color: number) => { r.put(n, color, turned([[0, 0], [0.285, 0], [0.29, 0.02], [0.28, 0.05], [0.28, 0.28], [0.292, 0.3], [0.28, 0.32], [0.28, 0.56], [0.292, 0.58], [0.28, 0.6], [0.28, 0.84], [0.29, 0.87], [0.27, 0.88], [0.27, 0.85], [0, 0.85]], 'y', 26).translate(x, 0, z)) }
  drum('drums', 8.3, -6.2, 0x17457d); drum('drums', 7.65, -6.4, 0x8c3a17); drum('drums', 8.35, -5.5, 0x8d1216); drum('drums-b', -8.3, 6.2, 0x17457d); drum('drums-b', -7.6, 6.3, 0x2c2f33)
  // engine crane
  for (const s of [-1, 1]) r.put('crane', 0xb01217, rod([5.9, 0.12, 4.3 + s * 0.12], [4.3, 0.12, 4.3 + s * 0.5], 0.045), { solid: false })
  r.put('crane', 0xb01217, slab(0.11, 1.7, 0.11, 5.75, 0.95, 4.3)); r.put('crane', 0xb01217, rod([5.75, 1.72, 4.3], [4.35, 2.15, 4.3], 0.055), { solid: false }); r.put('crane', 0x22252a, rod([5.7, 0.95, 4.3], [5.05, 1.9, 4.3], 0.04), { solid: false }); r.put('crane', 0x8f979e, rod([4.4, 2.1, 4.3], [4.4, 1.5, 4.3], 0.012), { solid: false })
  for (const [x, z] of [[5.95, 4.2], [5.95, 4.4], [4.3, 3.8], [4.3, 4.8]]) r.put('crane', 0x111214, cyl(0.055, 0.04, 'z', 14).translate(x, 0.055, z), { solid: false })
  // fire extinguishers, hoses, signs without words
  for (const [x, z] of [[-1.15, -6.86], [0.1, 6.86]]) { r.put('room', 0xc01318, cyl(0.075, 0.42, 'y', 16).translate(x, 1.1, z), { solid: false }); r.put('room', 0x111214, cyl(0.03, 0.1, 'y', 10).translate(x, 1.36, z), { solid: false }) }
  for (const [x, z, s] of [[-0.55, -6.9, 1], [7.0, -6.9, 1]] as const) for (let i = 0; i < 4; i++) r.put('room', 0xc98a12, new THREE.TorusGeometry(0.21 - i * 0.012, 0.014, 6, 26).translate(x, 2.05, z + s * 0.03 * i) as G, { solid: false })
  return r
}

// ---- design studio: white room, light ceiling, drawings on a wall, a clay model and a red grid on the floor
function design() {
  const X = 9, Z = 6.4, H = 4.9, r = new Room([-X, 0, -Z], [X, H, Z], [0.34, 0.345, 0.35])
  for (const [c, u, l] of [[[0, 0, -Z], [1, 0, 0], X], [[0, 0, Z], [-1, 0, 0], X], [[X, 0, 0], [0, 0, 1], Z], [[-X, 0, 0], [0, 0, -1], Z]] as [V, V, number][]) {
    r.put('room', 0xd3d4d4, sheet([c[0], H / 2, c[2]], [u[0] * l, 0, u[2] * l], [0, H / 2, 0]), { solid: false })
    r.put('room', 0x3a3c3f, slab(u[0] ? l * 2 : 0.03, 0.1, u[2] ? l * 2 : 0.03, c[0], 0.05, c[2]), { solid: false })
  }
  r.put('roof', 0x54565a, sheet([0, H, 0], [-X, 0, 0], [0, 0, -Z]), { solid: false })
  r.lamp('roof', [0, H - 0.3, 0.2], [3.7, 0, 0], [0, 0, 1.35], 0xffffff, 7, [6, 3]); r.put('roof', 0x0b0c0d, slab(7.9, 0.2, 0.25, 0, H - 0.22, 1.68), { solid: false }); r.put('roof', 0x0b0c0d, slab(7.9, 0.2, 0.25, 0, H - 0.22, -1.28), { solid: false })
  for (const s of [-1, 1]) r.put('roof', 0x0b0c0d, slab(0.25, 0.2, 3.2, s * 3.82, H - 0.22, 0.2), { solid: false })
  for (const z of [-4.9, 4.9]) { r.lamp('roof', [0, H - 0.06, z], [6.5, 0, 0], [0, 0, 0.09], 0xffffff, 9, [7, 1]); r.put('roof', 0x111214, slab(13.2, 0.08, 0.28, 0, H - 0.02, z), { solid: false }) }
  for (const x of [-6.6, 6.6]) for (const s of [-1, 1]) r.put('frame', 0x2b2d30, slab(0.3, H, 0.3, x, H / 2, s * (Z - 0.3)))
  // partition with pictures of the car, and a screen
  const wall = (n: string, x: number, z: number, s: 1 | -1) => {
    r.put(n, 0xc6c7c8, slab(6.4, 3.1, 0.24, x, 1.55, z)); const f = z + s * 0.135
    const frame = (cx: number, cy: number, w: number, h: number, dark = false) => { r.put(n, dark ? 0x0a0b0c : 0xe9e9e7, slab(w + 0.08, h + 0.08, 0.03, cx, cy, f), { solid: false }); for (const a of [-1, 1]) for (const b of [-1, 1]) r.put(n, 0x17181a, cyl(0.018, 0.02, 'z', 10).translate(cx + a * (w / 2 + 0.015), cy + b * (h / 2 + 0.015), f + s * 0.02), { solid: false }) }
    frame(x - 1.75 * s, 2.28, 2.0, 1.0); frame(x - 1.75 * s, 1.08, 2.0, 1.0); frame(x + 0.95 * s, 1.95, 2.1, 1.18, true)
    for (const [cx, cy, w, h, k] of [[x - 1.75 * s, 2.28, 2, 1, 'side'], [x - 1.75 * s, 1.08, 2, 1, 'front'], [x + 0.95 * s, 1.95, 2.1, 1.18, 'mesh']] as [number, number, number, number, string][]) { const g = sheet([cx, cy, f + s * 0.018], [(w / 2) * s, 0, 0], [0, h / 2, 0], 1, 9); g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 0, 1, 1, 1], 2)); r.put(n, 0xffffff, g, { solid: false, skin: 'art-' + k }) }
  }
  wall('wall-back', 0.7, -4.3, 1); wall('wall-front', -0.7, 4.9, -1)
  // pedestals: the one at the back carries the clay model
  r.put('pedestal', 0xe2e2e0, slab(2.0, 0.82, 1.05, -5.2, 0.41, -3.6)); r.put('pedestal', 0x3a3c3f, slab(2.04, 0.05, 1.09, -5.2, 0.845, -3.6))
  // measuring arms hanging from the ceiling
  const arm = (x: number, z: number, t: number) => {
    const c = Math.cos(t), s = Math.sin(t), at3 = (d: number, y: number): V => [x + c * d, y, z + s * d]
    r.put('arms', 0xd9dadb, rod([x, H, z], [x, 3.95, z], 0.07, 14), { solid: false }); r.put('arms', 0xe6e6e6, rod(at3(0, 3.9), at3(1.15, 3.55), 0.065, 14), { solid: false }); r.put('arms', 0xe6e6e6, rod(at3(1.15, 3.55), at3(0.35, 3.05), 0.05, 14), { solid: false }); r.put('arms', 0x8b8f94, rod(at3(0.35, 3.05), at3(0.62, 2.72), 0.02, 10), { solid: false })
    for (const [d, y, q] of [[0, 3.9, 0.1], [1.15, 3.55, 0.095], [0.35, 3.05, 0.075]] as const) { const p = at3(d, y); r.put('arms', 0x1a1b1d, cyl(q, 0.19, 'z', 20).rotateY(-t).translate(...p) as G, { solid: false }); r.put('arms', 0xe6e6e6, cyl(q * 0.7, 0.2, 'z', 20).rotateY(-t).translate(...p) as G, { solid: false }) }
  }
  arm(-7.4, -4.6, 0.3); arm(-4.2, -5.2, 0.2)
  // desks with screens
  const desk = (n: string, x: number, z: number, s: 1 | -1) => {
    r.put(n, 0xdcdcda, slab(2.2, 0.045, 0.85, x, 0.74, z)); for (const a of [-1, 1]) for (const b of [-1, 1]) r.put(n, 0x8f9397, rod([x + a * 0.95, 0.72, z + b * 0.1], [x + a * 0.95, 0, z + b * 0.36], 0.02, 8), { solid: false })
    for (const a of [-0.5, 0.5]) { r.put(n, 0x0c0d0e, slab(0.78, 0.46, 0.035, x + a, 1.14, z - s * 0.12)); r.put(n, 0x0c0d0e, slab(0.05, 0.22, 0.04, x + a, 0.86, z - s * 0.14), { solid: false }); r.lamp(n, [x + a, 1.14, z - s * 0.095], [0.36 * s, 0, 0], [0, 0.205, 0], 0x6f8fae, 0.7, [1, 1]) }
    r.put(n, 0xf0f0ee, slab(0.42, 0.015, 0.13, x + 0.3, 0.77, z + s * 0.18), { solid: false })
    r.put(n, 0x23252a, slab(0.46, 0.07, 0.46, x, 0.47, z + s * 0.75)); r.put(n, 0x23252a, slab(0.44, 0.5, 0.06, x, 0.82, z + s * 0.97)); r.put(n, 0x8f9397, rod([x, 0.45, z + s * 0.75], [x, 0.06, z + s * 0.75], 0.025, 10), { solid: false }); for (let i = 0; i < 5; i++) { const a = (i / 5) * 2 * PI; r.put(n, 0x23252a, rod([x, 0.08, z + s * 0.75], [x + Math.cos(a) * 0.28, 0.05, z + s * 0.75 + Math.sin(a) * 0.28], 0.018, 6), { solid: false }) }
  }
  desk('desk-back', 6.4, -4.9, 1); desk('desk-front', 5.6, 5.1, -1)
  r.put('cabinets', 0xbfc0c0, slab(3.4, 0.8, 0.5, -6.6, 0.4, 6.0)); for (let i = 0; i < 4; i++) r.put('cabinets', 0xd6d7d6, slab(0.8, 0.72, 0.02, -7.9 + i * 0.85, 0.42, 5.74), { solid: false })
  return r
}

/** How each room is used: floor pattern, light on top of the room's own, and camera exposure. */
export const LOOK: Record<SetName, { kind: number; level: number; expose: number; key: V; power: number; color: number; fits: boolean; sun: number }> = {
  studio: { kind: 0, level: 0.95, expose: 0.92, key: [1.2, 6, 1.6], power: 0.9, color: 0xfffaf2, fits: true, sun: 0 },
  garage: { kind: 1, level: 0.85, expose: 0.98, key: [-2.6, 6, 2.9], power: 5.2, color: 0xfff0d6, fits: false, sun: 1 },
  design: { kind: 2, level: 0.95, expose: 0.95, key: [0.8, 6, 1.4], power: 0.9, color: 0xffffff, fits: true, sun: 0 },
}
const made = new Map<SetName, Room>()
export function room(name: SetName): Room {
  if (!made.has(name)) { const r = { studio, garage, design }[name](); r.balance(LOOK[name].level); made.set(name, r) }
  return made.get(name)
}

/** Sunlight through the roof lights: 1 where it gets through. Shared by the floor and the car's own surfaces. */
export const SUN = `uniform vec4 uSun; uniform vec4 uOff;
float sunAt(vec3 w){ if(uSun.w<.5) return 1.; vec3 p=(w-uOff.xyz)/uOff.w; vec2 q=p.xz+uSun.xz*((${ROOF.toFixed(2)}-p.y)/uSun.y); float x=q.x-${BAY.toFixed(2)}*clamp(floor(q.x/${BAY.toFixed(2)}+.5),-1.,1.);
  float a=1.-smoothstep(1.04,1.14,abs(x)), b=1.-smoothstep(4.55,4.65,abs(q.y)); vec2 m=abs(fract(vec2(x/.7467,q.y/.8364)+vec2(0.,0.))-.5); m=(.5-m)*vec2(.7467,.8364); return a*b*smoothstep(.0,.07,m.x)*smoothstep(.0,.07,m.y); }`

/** The floor of every backdrop: pattern, room light, the model's soft shadow, and a reflection that is sharper where it is wet. */
export const FLOOR = {
  name: 'set-floor',
  uniforms: {
    color: { value: null }, tDiffuse: { value: null }, textureMatrix: { value: null }, uKind: { value: 0 }, uLight: { value: null }, uRoom: { value: new THREE.Vector2(1, 1) }, uShade: { value: null }, uRect: { value: new THREE.Vector4(0, 0, 1, 1) },
    uMirror: { value: 1 }, uLod: { value: 0 }, uSun: { value: new THREE.Vector4(0, 1, 0, 0) }, uOff: { value: new THREE.Vector4(0, 0, 0, 1) }, uSunColor: { value: new THREE.Color(0) }, uCar: { value: new THREE.Vector4(-2.4, 2.4, 1, 1.4) }, uThick: { value: 1 },
  },
  vertexShader: 'uniform mat4 textureMatrix; varying vec4 vUv; varying vec3 w; void main(){ vUv=textureMatrix*vec4(position,1.); w=(modelMatrix*vec4(position,1.)).xyz; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
  fragmentShader: `varying vec4 vUv; varying vec3 w; uniform sampler2D tDiffuse,uLight,uShade; uniform vec4 uRect,uCar; uniform vec2 uRoom; uniform vec3 uSunColor; uniform float uKind,uMirror,uLod,uThick;
    ${SUN}
    float h2(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
    float vn(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h2(i),h2(i+vec2(1,0)),f.x),mix(h2(i+vec2(0,1)),h2(i+vec2(1,1)),f.x),f.y); }
    float fb(vec2 p){ float s=0.,a=.5,px=max(length(dFdx(p)),length(dFdy(p))); for(int i=0;i<6;i++){ s+=a*mix(vn(p),.5,smoothstep(.4,1.1,px)); p=mat2(1.6,1.2,-1.2,1.6)*p+7.3; a*=.5; px*=2.; } return s; }
    float line(float d,float half_){ float f=fwidth(d)*.75; return 1.-smoothstep(half_-f,half_+f+1e-5,abs(d)); }
    void main(){
      vec2 p=(w.xz-uOff.xz)/uOff.w; vec2 s=(w.xz-uRect.xy)/uRect.zw*.5+.5; s.y=1.-s.y;
      vec2 in01=smoothstep(vec2(0.),vec2(.14),s)*smoothstep(vec2(0.),vec2(.14),1.-s); vec2 sh=texture2D(uShade,s).rg*in01.x*in01.y;
      if(uKind>2.5&&uKind<3.5){ gl_FragColor=vec4(vec3(1.-.86*sh.r),1.); gl_FragColor=sRGBTransferOETF(gl_FragColor); return; }
      vec3 v=normalize(cameraPosition-w); float ndv=max(v.y,0.), fres=.04+.96*pow(1.-ndv,5.);
      vec3 alb=vec3(.42); float gloss=.3, blur=3.;
      vec3 lit=texture2D(uLight,p/uRoom*.5+.5).rgb;
      if(uKind<.5){ if(length(p)>${SWEEP.toFixed(1)}) discard; alb=vec3(.423,.451,.508)*(.985+.03*fb(p*2.)); gloss=.45; blur=3.4; }
      else if(uKind<1.5){
        float big=fb(p*.45+3.1), mid=fb(p*2.3), fine=fb(p*23.);
        alb=mix(vec3(.17,.168,.162),vec3(.34,.335,.322),clamp(big*1.5-.28+mid*.35-.1,0.,1.))*(.72+.56*fine);
        float oil=smoothstep(.56,.7,fb(p*.8+11.)); alb*=1.-.55*oil;
        float crack=abs(fb(p*.9+20.)-.5); crack=(1.-smoothstep(.0,.0035,crack))*smoothstep(.55,.75,vn(p*.55+4.)); alb*=1.-.38*crack;
        vec2 j=abs(fract(p/3.-vec2(.5,.17))-.5)*3.; float jd=min(j.x,j.y); alb*=1.-.65*line(jd,.006);
        float bay=max(line(abs(p.y)-2.05,.05)*step(abs(p.x),3.4),line(p.x+3.35,.05)*step(abs(p.y),2.1)); alb=mix(alb,vec3(.62,.38,.03)*(.7+.5*fine),bay*smoothstep(.36,.52,fb(p*3.1+2.)));
        float wet=smoothstep(.53,.62,fb(p*.62+31.)+.04*(mid-.5)); alb*=mix(1.,.5,wet); gloss=mix(.55,1.,wet); blur=mix(3.1,.6,wet); fres=mix(fres*.9+.015,fres*1.25+.02,wet);
      }
      else if(uKind<2.5){
        float big=fb(p*.5+5.), fine=fb(p*17.); alb=vec3(.60,.60,.595)*(.84+.22*big+.12*fine); gloss=.6; blur=2.6;
        // red layout lines: the outline of the car, its axles and a grid
        vec2 a=vec2(uCar.y+.28,uCar.z+.28), b=vec2(uCar.x-.28,-uCar.z-.28); float inx=step(b.x-.35,p.x)*step(p.x,a.x+.35), iny=step(b.y-.35,p.y)*step(p.y,a.y+.35), red=0.;
        vec2 g=abs(fract(p/.5-.5)-.5)*.5; red=max(line(g.x,.0016*uThick),line(g.y,.0016*uThick))*.5*inx*iny;
        red=max(red,max(line(p.x-a.x,.006),line(p.x-b.x,.006))*iny); red=max(red,max(line(p.y-a.y,.006),line(p.y-b.y,.006))*inx); red=max(red,line(p.y,.004)*inx*.8); red=max(red,line(abs(p.x)-uCar.w,.004)*iny*.8);
        vec2 c=vec2(p.x>0.?a.x+.0:b.x,p.y>0.?a.y:b.y); red=max(red,line(length(p-c)-.13,.005));
        alb=mix(alb,vec3(.95,.035,.03),red*.85); }
      else { alb=vec3(.012); gloss=1.; blur=1.4; fres=fres*1.1+.03; }
      float sun=sunAt(w)*uSun.w; vec3 c=alb*lit*(1.-sh.r)+alb*uSunColor*sun*(1.-sh.g);
      if(uMirror>.5){ vec2 u=vUv.xy/vUv.w; vec3 r=vec3(0.); float k=0., wide=exp2(blur)*.0011; for(int i=-1;i<=1;i++) for(int j=-1;j<=1;j++){ float g=exp(-float(i*i+j*j)*.5); r+=g*min(textureLod(tDiffuse,u+vec2(float(i),float(j)*1.6)*wide*exp2(uLod),blur+uLod).rgb,vec3(6.)); k+=g; } c+=r/k*fres*gloss; }
      else c+=lit*fres*gloss*.5;
      gl_FragColor=vec4(c,1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`,
}
void at; void box
