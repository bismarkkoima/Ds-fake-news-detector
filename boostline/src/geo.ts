import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'

export type G = THREE.BufferGeometry
export type P3 = [number, number, number]
export type Surface = (u: number, v: number) => P3

export const PI = Math.PI
export const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x))
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t
export const smooth = (a: number, b: number, x: number) => {
  const t = clamp((x - a) / (b - a), 0, 1)
  return t * t * (3 - 2 * t)
}
export const range = (a: number, b: number, n: number) => Array.from({ length: n + 1 }, (_, i) => a + ((b - a) * i) / n)

/** Smooth curve through [x, y] points (x in any order), monotone between points so it never overshoots. */
export function curve(points: [number, number][]) {
  const p = [...points].sort((a, b) => a[0] - b[0])
  const d = p.slice(1).map((q, i) => (q[1] - p[i][1]) / (q[0] - p[i][0]))
  const m = p.map((_, i) => {
    if (i === 0) return d[0]
    if (i === p.length - 1) return d[i - 1]
    return d[i - 1] * d[i] <= 0 ? 0 : (2 * d[i - 1] * d[i]) / (d[i - 1] + d[i])
  })
  return (x: number) => {
    if (x <= p[0][0]) return p[0][1]
    if (x >= p[p.length - 1][0]) return p[p.length - 1][1]
    let i = 0
    while (x > p[i + 1][0]) i++
    const h = p[i + 1][0] - p[i][0]
    const t = (x - p[i][0]) / h
    const t2 = t * t, t3 = t2 * t
    return p[i][1] * (2 * t3 - 3 * t2 + 1) + m[i] * h * (t3 - 2 * t2 + t) + p[i + 1][1] * (3 * t2 - 2 * t3) + m[i + 1] * h * (t3 - t2)
  }
}

function indexed(pos: number[], idx: number[]): G {
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setIndex(idx)
  g.computeVertexNormals()
  return g
}

/** Unit normal of a surface, by finite differences. */
export function normalAt(f: Surface, u: number, v: number): THREE.Vector3 {
  const e = 1e-3
  const a = new THREE.Vector3(...f(u + e, v)).sub(new THREE.Vector3(...f(u - e, v)))
  const b = new THREE.Vector3(...f(u, v + e)).sub(new THREE.Vector3(...f(u, v - e)))
  return a.cross(b).normalize()
}

/** A grid of points on a surface, with a small folded-in lip so panels look like real sheet, not paper. */
export function panel(f: Surface, us: number[], vs: number[], lip = 0, side = 1): G {
  const pos: number[] = [], idx: number[] = []
  const nu = us.length, nv = vs.length
  for (const u of us) for (const v of vs) pos.push(...f(u, v))
  for (let i = 0; i < nu - 1; i++)
    for (let j = 0; j < nv - 1; j++) {
      const a = i * nv + j, b = a + nv
      // alternate the diagonal so the mesh reads as a triangulated body, not stripes
      if ((i + j) % 2) idx.push(a, b, a + 1, b, b + 1, a + 1)
      else idx.push(a, b, b + 1, a, b + 1, a + 1)
    }
  const skin = indexed(pos, idx)
  if (!lip) return skin
  const edge: [number, number][] = []
  for (let i = 0; i < nu; i++) edge.push([us[i], vs[0]])
  for (let j = 1; j < nv; j++) edge.push([us[nu - 1], vs[j]])
  for (let i = nu - 2; i >= 0; i--) edge.push([us[i], vs[nv - 1]])
  for (let j = nv - 2; j >= 0; j--) edge.push([us[0], vs[j]])
  const lp: number[] = [], li: number[] = []
  const cu = (us[0] + us[nu - 1]) / 2, cv = (vs[0] + vs[nv - 1]) / 2
  edge.forEach(([u, v], k) => {
    const p = f(u, v)
    const n = normalAt(f, lerp(u, cu, 0.03), lerp(v, cv, 0.03)).multiplyScalar(-lip * side)
    lp.push(...p, p[0] + n.x, p[1] + n.y, p[2] + n.z)
    if (k) li.push(2 * k - 2, 2 * k, 2 * k - 1, 2 * k, 2 * k + 1, 2 * k - 1)
  })
  return merge([skin, indexed(lp, li)])
}

/** A shape laid on a surface: lamps, vents, badges. `shape` gives points around the outline in surface coordinates. */
export function patch(f: Surface, shape: [number, number][], lift: number, side = 1, rings = 5): G {
  const c = shape.reduce((s, p) => [s[0] + p[0] / shape.length, s[1] + p[1] / shape.length], [0, 0])
  const pos: number[] = [], idx: number[] = []
  const put = (u: number, v: number, h: number) => {
    const p = f(u, v), n = normalAt(f, u, v)
    pos.push(p[0] + n.x * h * side, p[1] + n.y * h * side, p[2] + n.z * h * side)
  }
  put(c[0], c[1], lift)
  const n = shape.length
  for (let r = 1; r <= rings + 1; r++) {
    const t = Math.min(1, r / rings)
    for (const p of shape) put(lerp(c[0], p[0], t), lerp(c[1], p[1], t), r > rings ? -0.004 : lift)
  }
  for (let i = 0; i < n; i++) idx.push(0, 1 + i, 1 + ((i + 1) % n))
  for (let r = 0; r < rings; r++)
    for (let i = 0; i < n; i++) {
      const a = 1 + r * n + i, b = 1 + r * n + ((i + 1) % n)
      idx.push(a, a + n, b, b, a + n, b + n)
    }
  return indexed(pos, idx)
}

/** Rounds a polygon into a dense smooth outline. */
export function outline(points: [number, number][], n = 40, tension = 0.5): [number, number][] {
  const c = new THREE.CatmullRomCurve3(points.map(([x, y]) => new THREE.Vector3(x, y, 0)), true, 'catmullrom', tension)
  return c.getPoints(n).slice(0, -1).map((p) => [p.x, p.y])
}
export const ellipse = (cx: number, cy: number, rx: number, ry: number, n = 28): [number, number][] =>
  Array.from({ length: n }, (_, i) => [cx + rx * Math.cos((i / n) * 2 * PI), cy + ry * Math.sin((i / n) * 2 * PI)])

export function merge(list: G[]): G {
  const clean = list.map((g) => {
    const c = g.index ? g.toNonIndexed() : g.clone()
    for (const k of Object.keys(c.attributes)) if (k !== 'position' && k !== 'normal') c.deleteAttribute(k)
    c.clearGroups()
    c.morphAttributes = {}
    return c
  })
  return clean.length === 1 ? clean[0] : mergeGeometries(clean, false)
}

const m4 = new THREE.Matrix4()
export function at(g: G, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0): G {
  m4.makeRotationFromEuler(new THREE.Euler(rx, ry, rz)).setPosition(x, y, z)
  return g.applyMatrix4(m4)
}
export const mirrorZ = (g: G): G => {
  const c = merge([g])
  c.scale(1, 1, -1)
  const flip = (a: THREE.BufferAttribute) => {
    for (let i = 0; i < a.count; i += 3) {
      const x = a.getX(i), y = a.getY(i), z = a.getZ(i)
      a.setXYZ(i, a.getX(i + 1), a.getY(i + 1), a.getZ(i + 1))
      a.setXYZ(i + 1, x, y, z)
    }
  }
  flip(c.attributes.position as THREE.BufferAttribute)
  flip(c.attributes.normal as THREE.BufferAttribute)
  return c
}
export const pair = (g: G): G => merge([g, mirrorZ(g)])
/** Turns a skin inside out, so it faces the other way. */
export const faceAway = (g: G): G => {
  const c = g.index ? g.toNonIndexed() : g.clone(), n = c.attributes.normal
  for (const a of Object.values(c.attributes) as THREE.BufferAttribute[]) for (let i = 0; i < a.count; i += 3) for (let k = 0; k < a.itemSize; k++) { const v = a.getComponent(i, k); a.setComponent(i, k, a.getComponent(i + 1, k)); a.setComponent(i + 1, k, v) }
  for (let i = 0; i < n.count; i++) n.setXYZ(i, -n.getX(i), -n.getY(i), -n.getZ(i))
  return c
}

export const box = (w: number, h: number, d: number, r = 0.006): G =>
  new RoundedBoxGeometry(w, h, d, 2, Math.min(r, w / 2.01, h / 2.01, d / 2.01))

/** Cylinder along an axis, centred. */
export function cyl(r: number, len: number, axis: 'x' | 'y' | 'z' = 'y', seg = 24, r2 = r, open = false): G {
  const g = new THREE.CylinderGeometry(r2, r, len, seg, 1, open)
  if (axis === 'x') g.rotateZ(-PI / 2)
  if (axis === 'z') g.rotateX(PI / 2)
  return g
}
/** Turned part: profile is [radius, position along axis]. */
export function turned(profile: [number, number][], axis: 'x' | 'y' | 'z' = 'y', seg = 32): G {
  const g = new THREE.LatheGeometry(profile.map(([r, h]) => new THREE.Vector2(Math.max(r, 1e-5), h)), seg)
  if (axis === 'x') g.rotateZ(-PI / 2)
  if (axis === 'z') g.rotateX(PI / 2)
  return g
}
export function tube(points: P3[], r: number, seg = 24, radial = 10, closed = false): G {
  const c = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p)), closed, 'catmullrom', 0.35)
  return new THREE.TubeGeometry(c, seg, r, radial, closed)
}
/** Tube whose radius changes along its length: turbo housings, intake horns. */
export function taper(points: P3[], radius: (t: number) => number, seg = 40, radial = 14): G {
  const c = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p)))
  const g = new THREE.TubeGeometry(c, seg, 1, radial, false)
  const a = g.attributes.position as THREE.BufferAttribute
  for (let i = 0; i <= seg; i++) {
    const p = c.getPointAt(i / seg), r = radius(i / seg)
    for (let j = 0; j <= radial; j++) {
      const k = i * (radial + 1) + j
      a.setXYZ(k, p.x + (a.getX(k) - p.x) * r, p.y + (a.getY(k) - p.y) * r, p.z + (a.getZ(k) - p.z) * r)
    }
  }
  g.computeVertexNormals()
  return g
}
/** Flat shape in x-y, thickened along z and centred. */
export function plate(shape: THREE.Shape, depth: number, bevel = 0, curveSegments = 16): G {
  const g = new THREE.ExtrudeGeometry(shape, {
    depth: depth - bevel * 2, bevelEnabled: bevel > 0, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 2, curveSegments,
  })
  g.translate(0, 0, -(depth - bevel * 2) / 2)
  return g
}
export const poly = (pts: [number, number][]) => new THREE.Shape(pts.map(([x, y]) => new THREE.Vector2(x, y)))
export function spring(r: number, len: number, wire: number, turns: number, seg = 12): G {
  const pts: P3[] = range(0, 1, Math.round(turns * seg)).map((t) => [r * Math.cos(t * turns * 2 * PI), t * len, r * Math.sin(t * turns * 2 * PI)])
  const c = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p)))
  return new THREE.TubeGeometry(c, pts.length * 1, wire, 6, false)
}
/** Copies of a geometry around an axis. */
export function around(g: G, n: number, axis: 'x' | 'y' | 'z', start = 0): G {
  return merge(Array.from({ length: n }, (_, i) => {
    const c = g.clone(), a = start + (i / n) * 2 * PI
    return axis === 'x' ? c.rotateX(a) : axis === 'y' ? c.rotateY(a) : c.rotateZ(a)
  }))
}
export function gear(r: number, width: number, teeth: number, bore = 0.01): G {
  const pts: [number, number][] = []
  const h = (2.2 * r) / teeth
  for (let i = 0; i < teeth; i++)
    for (const [f, rr] of [[0, r - h], [0.28, r - h], [0.4, r + h * 0.6], [0.72, r + h * 0.6], [0.86, r - h]] as [number, number][]) {
      const a = ((i + f) / teeth) * 2 * PI
      pts.push([rr * Math.cos(a), rr * Math.sin(a)])
    }
  const s = poly(pts)
  s.holes.push(new THREE.Path().absarc(0, 0, bore, 0, 2 * PI, true))
  return plate(s, width)
}
/** Belt or chain loop around pulleys given as [y, z, radius], at a fixed x. */
export function belt(pulleys: [number, number, number][], x: number, width: number, thick = 0.004): G {
  const pts: THREE.Vector2[] = []
  for (const [y, z, r] of pulleys) for (let i = 0; i < 40; i++) pts.push(new THREE.Vector2(z + r * Math.cos((i / 40) * 2 * PI), y + r * Math.sin((i / 40) * 2 * PI)))
  // convex hull is the path a tight belt takes
  pts.sort((a, b) => a.x - b.x || a.y - b.y)
  const cross = (o, a, b) => (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x)
  const half = (list: THREE.Vector2[]) => {
    const h: THREE.Vector2[] = []
    for (const p of list) {
      while (h.length > 1 && cross(h[h.length - 2], h[h.length - 1], p) <= 0) h.pop()
      h.push(p)
    }
    h.pop()
    return h
  }
  const hull = [...half(pts), ...half([...pts].reverse())]
  const s = new THREE.Shape(hull)
  const c = hull.reduce((a, p) => a.add(p), new THREE.Vector2()).divideScalar(hull.length)
  s.holes.push(new THREE.Path(hull.map((p) => p.clone().sub(c).multiplyScalar(1 - thick / 0.12).add(c)).reverse()))
  const g = plate(s, width)
  g.applyMatrix4(new THREE.Matrix4().makeBasis(new THREE.Vector3(0, 0, 1), new THREE.Vector3(0, 1, 0), new THREE.Vector3(-1, 0, 0)))
  g.translate(x, 0, 0)
  return g
}

export type Line = [number, number][]
/** Moves every corner of a closed outline inwards by d metres, measured on the surface. Points on the centre line stay on it. */
export function shrinkBy(f: Surface, pts: Line, d: number): Line {
  const area = pts.reduce((s, p, i) => { const q = pts[(i + 1) % pts.length]; return s + p[0] * q[1] - q[0] * p[1] }, 0), sg = area > 0 ? 1 : -1
  return pts.map((p, i) => {
    const e = 1e-3, L = (a: P3, b: P3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) / (2 * e)
    const mu = L(f(p[0] + e, p[1]), f(p[0] - e, p[1])) || 1, mv = L(f(p[0], p[1] + e), f(p[0], p[1] - e)) || 1
    const dir = (a: [number, number], b: [number, number]) => { const x = (b[0] - a[0]) * mu, y = (b[1] - a[1]) * mv, l = Math.hypot(x, y); return l > 1e-7 ? [x / l, y / l] : null }
    const a = dir(pts[(i + pts.length - 1) % pts.length], p) ?? dir(p, pts[(i + 1) % pts.length])!, b = dir(p, pts[(i + 1) % pts.length]) ?? a
    const n0 = [-a[1] * sg, a[0] * sg], n1 = [-b[1] * sg, b[0] * sg], m = [n0[0] + n1[0], n0[1] + n1[1]], k = d / Math.max(0.35, (1 + n0[0] * n1[0] + n0[1] * n1[1]))
    return [Math.abs(p[0]) < 1e-6 ? 0 : p[0] + (m[0] * k) / mu, p[1] + (m[1] * k) / mv] as [number, number]
  })
}
/** Height of a line at x; level beyond its ends. */
export function alongLine(l: Line, x: number): number { if (x <= l[0][0]) return l[0][1]; for (let i = 1; i < l.length; i++) if (x <= l[i][0]) return lerp(l[i - 1][1], l[i][1], (x - l[i - 1][0]) / (l[i][0] - l[i - 1][0])); return l[l.length - 1][1] }
/** A panel with an exact outline and any number of openings, laid on a surface. The region is sliced into upright strips at every corner, so all edges stay sharp however coarse the mesh is.
 *  Normals come from the surface itself, so neighbouring panels shade as one piece. `thick` folds all edges inwards; the mesh also follows `creases`, so folds in the surface stay crisp. */
export function cutPanel(f: Surface, rings: Line[], o: { du: number; dv: number; lift?: number; thick?: number; flip?: number; walls?: boolean[]; creases?: Line[] }): G {
  const lift = o.lift ?? 0, flip = o.flip ?? 1, seen = new Map<string, number>(), pos: number[] = [], nor: number[] = [], idx: number[] = []
  const spot = (u: number, v: number): number => {
    const key = `${Math.round(u * 1e6)},${Math.round(v * 1e6)}`, had = seen.get(key); if (had !== undefined) return had
    const p = f(u, v), n = normalAt(f, u, v).multiplyScalar(flip); pos.push(p[0] + n.x * lift, p[1] + n.y * lift, p[2] + n.z * lift); nor.push(n.x, n.y, n.z)
    seen.set(key, pos.length / 3 - 1); return pos.length / 3 - 1
  }
  const edges = rings.flatMap((r) => r.map((p, i) => [p, r[(i + 1) % r.length]] as const)).filter(([a, b]) => Math.abs(a[0] - b[0]) > 1e-7)
  const all = rings.flat(), end0 = Math.min(...all.map((p) => p[0])), end1 = Math.max(...all.map((p) => p[0])), folds = (o.creases ?? []).filter((l) => l[0][0] < end1 && l[l.length - 1][0] > end0)
  const marks = [...new Set([...all, ...folds.flat().filter((p) => p[0] > end0 && p[0] < end1)].map((p) => Math.round(p[0] * 1e6) / 1e6))].sort((a, b) => a - b), us: number[] = []
  marks.forEach((a, i) => { if (!i) return us.push(a); const b = marks[i - 1], n = Math.ceil((a - b) / o.du); for (let k = 1; k <= n; k++) us.push(b + ((a - b) * k) / n) })
  for (let i = 1; i < us.length; i++) {
    const a = us[i - 1], b = us[i], m = (a + b) / 2, on = ([p, q]: readonly [[number, number], [number, number]], u: number) => p[1] + ((q[1] - p[1]) * (u - p[0])) / (q[0] - p[0])
    const cross = edges.filter(([p, q]) => (p[0] < m) !== (q[0] < m)).map((e) => ({ m: on(e, m), a: on(e, a), b: on(e, b) })).sort((x, y) => x.m - y.m)
    const bends = folds.filter((l) => l[0][0] < b - 1e-7 && l[l.length - 1][0] > a + 1e-7).map((l) => [alongLine(l, a), alongLine(l, b)])
    for (let k = 0; k + 1 < cross.length; k += 2) {
      const lo = cross[k], hi = cross[k + 1], y0 = Math.min(lo.a, lo.b), y1 = Math.max(hi.a, hi.b)
      for (let r = Math.floor(y0 / o.dv + 1e-6); r * o.dv < y1 - 1e-7; r++) {
        let poly: [number, number][] = [[a, lo.a], [b, lo.b], [b, hi.b], [a, hi.a]]
        for (const [at, s] of [[r * o.dv, 1], [(r + 1) * o.dv, -1]]) {
          const out: [number, number][] = []
          poly.forEach((p, j) => { const q = poly[(j + 1) % poly.length], ip = (p[1] - at) * s >= -1e-9, iq = (q[1] - at) * s >= -1e-9; if (ip) out.push(p); if (ip !== iq) { const t = (at - p[1]) / (q[1] - p[1]); out.push([p[0] + (q[0] - p[0]) * t, at]) } })
          poly = out
        }
        let cells = [poly]
        for (const [va, vb] of bends) cells = cells.flatMap((c) => {
          const g = c.map(([u, v]) => v - lerp(va, vb, (u - a) / (b - a)))
          if (g.every((x) => x > -1e-7) || g.every((x) => x < 1e-7)) return [c]
          return [1, -1].map((s) => { const out: [number, number][] = []; c.forEach((p, j) => { const k = (j + 1) % c.length, q = c[k], ip = g[j] * s >= 0, iq = g[k] * s >= 0; if (ip) out.push(p); if (ip !== iq) { const t = g[j] / (g[j] - g[k]); out.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]) } }); return out })
        })
        for (const c of cells) {
          const id = c.map(([u, v]) => spot(u, v)).filter((x, j, l) => x !== l[(j + 1) % l.length])
          for (let j = 1; j + 1 < id.length; j++) if (id[0] !== id[j] && id[j] !== id[j + 1] && id[0] !== id[j + 1]) idx.push(id[0], id[j], id[j + 1])
        }
      }
    }
  }
  // all triangles face the same way as the normals
  const V = (i: number) => new THREE.Vector3(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2])
  for (let i = 0; i < idx.length; i += 3) { const a = V(idx[i]), g = V(idx[i + 1]).sub(a).cross(V(idx[i + 2]).sub(a)), k = idx[i] * 3; if (g.x * nor[k] + g.y * nor[k + 1] + g.z * nor[k + 2] < 0) { const t = idx[i + 1]; idx[i + 1] = idx[i + 2]; idx[i + 2] = t } }
  const make = (p: number[], n: number[], ix: number[]) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3)); g.setIndex(ix); return g }
  const out = [make(pos, nor, idx)]
  if (o.thick) rings.forEach((ring, ri) => {
    if (o.walls && !o.walls[ri]) return
    const area = ring.reduce((s, p, i) => { const q = ring[(i + 1) % ring.length]; return s + p[0] * q[1] - q[0] * p[1] }, 0), wp: number[] = [], wn: number[] = [], wi: number[] = []
    ring.forEach((p, i) => {
      const q = ring[(i + 1) % ring.length]; if (Math.abs(p[0]) < 1e-6 && Math.abs(q[0]) < 1e-6) return
      const A = new THREE.Vector3(...f(...p)), B = new THREE.Vector3(...f(...q)), l = A.distanceTo(B); if (l < 1e-6) return
      const n = Math.max(1, Math.ceil(l / 0.03)), base = wp.length / 3
      for (let k = 0; k <= n; k++) {
        const u = lerp(p[0], q[0], k / n), v = lerp(p[1], q[1], k / n), P = new THREE.Vector3(...f(u, v)), N = normalAt(f, u, v).multiplyScalar(flip), T = B.clone().sub(A).normalize()
        const out = T.cross(N).multiplyScalar(area * (normalAt(f, u, v).dot(N) > 0 ? 1 : -1) > 0 ? 1 : -1).multiplyScalar(ri ? -1 : 1).normalize(), a = P.clone().addScaledVector(N, lift), b = P.clone().addScaledVector(N, lift - o.thick!), top = out.clone().add(N).normalize()
        wp.push(a.x, a.y, a.z, b.x, b.y, b.z); wn.push(top.x, top.y, top.z, out.x, out.y, out.z)
        if (k) { const s = base + k * 2, tri = (x: number, y: number, z: number) => { const g = (j: number) => new THREE.Vector3(wp[j * 3], wp[j * 3 + 1], wp[j * 3 + 2]), c = g(y).sub(g(x)).cross(g(z).sub(g(x))); c.dot(out) < 0 ? wi.push(x, z, y) : wi.push(x, y, z) }; tri(s - 2, s, s - 1); tri(s, s + 1, s - 1) }
      }
    })
    if (wi.length) out.push(make(wp, wn, wi))
  })
  return merge(out)
}
/** Is a point inside a closed outline? */
export const within = (r: Line, u: number, v: number) => { let c = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) if (r[i][1] > v !== r[j][1] > v && u < ((r[j][0] - r[i][0]) * (v - r[i][1])) / (r[j][1] - r[i][1]) + r[i][0]) c = !c; return c }
/** Thin bars laid on a surface and cut off at the edge of an outline: each bar is a run of points. */
export function lattice(f: Surface, ring: Line, runs: Line[], w: number, deep: number, lift: number, flip = 1): G {
  const pos: number[] = [], idx: number[] = []
  for (const run of runs) {
    const pts: ([number, number] | null)[] = []
    run.slice(1).forEach((b, i) => { const a = run[i], n = Math.max(2, Math.ceil(Math.hypot((b[0] - a[0]) * 1.4, b[1] - a[1]) / 0.004)); for (let k = i ? 1 : 0; k <= n; k++) { const u = lerp(a[0], b[0], k / n), v = lerp(a[1], b[1], k / n); pts.push(within(ring, u, v) ? (k % n ? (k === 1 || k === n - 1 ? [u, v] : [u, v]) : [u, v]) : null) } })
    let cur: [number, number][] = []; const parts: [number, number][][] = []
    for (const p of [...pts, null]) if (p) cur.push(p); else { if (cur.length > 1) parts.push(cur); cur = [] }
    for (const c of parts) {
      // keep only the corners: points where the direction changes
      const keep = c.filter((p, i) => { if (!i || i === c.length - 1) return true; const a = c[i - 1], b = c[i + 1]; return Math.abs((p[0] - a[0]) * (b[1] - p[1]) - (p[1] - a[1]) * (b[0] - p[0])) > 1e-9 || i % 12 === 0 })
      const base = pos.length / 3
      keep.forEach((p, i) => {
        const P = new THREE.Vector3(...f(...p)), N = normalAt(f, ...p).multiplyScalar(flip), a = new THREE.Vector3(...f(...keep[Math.max(0, i - 1)])), b = new THREE.Vector3(...f(...keep[Math.min(keep.length - 1, i + 1)])), B = N.clone().cross(b.sub(a)).normalize()
        for (const [k, h] of [[-0.5, lift - deep], [-0.32, lift], [0.32, lift], [0.5, lift - deep]]) { const q = P.clone().addScaledVector(B, k * w).addScaledVector(N, h); pos.push(q.x, q.y, q.z) }
        if (i) for (let j = 0; j < 3; j++) { const s = base + i * 4 + j, t = s - 4; idx.push(t, s, t + 1, s, s + 1, t + 1) }
      })
    }
  }
  if (!idx.length) return new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 0, 0, 0, 0, 0, 0], 3)).setAttribute('normal', new THREE.Float32BufferAttribute([0, 1, 0, 0, 1, 0, 0, 1, 0], 3))
  const g = indexed(pos, idx).toNonIndexed(); g.computeVertexNormals()
  // make sure the bars face outwards
  const n = g.attributes.normal, P = g.attributes.position; let s = 0
  for (let i = 0; i < Math.min(n.count, 3000); i++) { const l = Math.hypot(P.getX(i), P.getZ(i)); s += (n.getX(i) * P.getX(i) + n.getZ(i) * P.getZ(i)) / l }
  if (s < 0) for (const a of [n, P] as THREE.BufferAttribute[]) for (let i = 0; i < a.count; i += 3) { const x = a.getX(i), y = a.getY(i), z = a.getZ(i); a.setXYZ(i, a.getX(i + 1), a.getY(i + 1), a.getZ(i + 1)); a.setXYZ(i + 1, x, y, z) }
  if (s < 0) for (let i = 0; i < n.count; i++) (n as THREE.BufferAttribute).setXYZ(i, -n.getX(i), -n.getY(i), -n.getZ(i))
  return g
}
