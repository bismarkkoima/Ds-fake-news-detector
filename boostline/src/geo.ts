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
