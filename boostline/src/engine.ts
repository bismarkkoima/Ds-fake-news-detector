import * as THREE from 'three'
import { G, P3, PI, around, at, belt, box, clamp, cyl, gear, lerp, merge, plate, range, spring, taper, tube, turned } from './geo'
import { Kit, Mat, Part } from './kit'
import { Cyl, LAYOUTS, LayoutId, cylinders, exhaustLift, intakeLift, pinHeight } from './layouts'

export interface EngineSpec {
  layout: LayoutId
  bore: number; stroke: number // mm
  induction: 'na' | 'turbo' | 'twin' | 'super'
  turboSize: number // 0 small .. 1 huge
  nitrous: number
  cover: string
}
export interface EngineBuild { parts: Part[]; update(deg: number, spinDeg: number): void; rear: number; exhaustOut: P3; length: number; cyls: Cyl[] }

export const CENTRE: P3 = [1.28, 0.38, 0]
const D = PI / 180

export function buildEngine(kit: Kit, s: EngineSpec, hi: number): EngineBuild {
  const first = kit.parts.length
  const L = LAYOUTS[s.layout], cyls = cylinders(s.layout), per = L.n / L.banks.length
  const B = s.bore / 1000, r = s.stroke / 2000, rod = r * 2 * 1.62, ch = 0.03
  const flat = Math.abs(L.banks[0]) === 90, vee = L.banks.length > 1 && !flat
  const pitch = B * 1.12 + 0.006
  const deck = r + rod + ch, len = per * pitch + 0.03, caseR = r + 0.052
  const off = L.banks.length > 1 ? 0.0115 : 0
  const X = (c: Cyl) => len / 2 - 0.015 - (c.index + 0.5) * pitch + (c.bank ? -off : off)
  const headH = 0.1, coverH = 0.05
  const seg = Math.round(32 * hi)
  const [cx, cy, cz] = CENTRE
  const all: (() => void)[] = []
  const put = (p: Part, tilt = 0) => { p.inner.position.set(cx, cy, cz); p.inner.rotation.x = tilt * D; return p }
  const up = (tilt: number, k: number): P3 => [0, Math.cos(tilt * D) * k, Math.sin(tilt * D) * k]
  const add = (id: string, name: string, info: string, ex: P3, ...list: [G | G[], Mat][]) => put(kit.add(id, name, 'engine', info, ex, ...list))
  /** A point given in bank coordinates (across, along the bore) as engine coordinates. */
  const W = (tilt: number, x: number, across: number, h: number): P3 => {
    const c = Math.cos(tilt * D), q = Math.sin(tilt * D)
    return [x, h * c - across * q, h * q + across * c]
  }
  const bankName = (b: number) => (L.banks.length === 1 ? '' : L.banks[b] > 0 ? 'Right ' : 'Left ')
  const nm = (b: number, t: string) => { const q = bankName(b) + t; return q[0].toUpperCase() + q.slice(1) }
  // which side of each bank breathes in: between the banks on a V, the top on a flat engine, right side on an inline
  const inSide = (b: number) => (L.banks.length === 1 ? 1 : L.banks[b] > 0 ? -1 : 1)

  L.banks.forEach((tilt, b) => {
    const mine = cyls.filter((c) => c.bank === b)
    const y0 = vee ? Math.max(r + 0.03, (B * 0.62) / Math.tan(Math.abs(tilt) * D) * 0.8) : r + 0.03
    const width = B + 0.05
    const slab = (h0: number, h1: number, w: number, hole: number, bev = 0.003) => {
      const sh = new THREE.Shape()
      const c = 0.012, l2 = len / 2, w2 = w / 2
      sh.moveTo(-l2 + c, -w2).lineTo(l2 - c, -w2).lineTo(l2, -w2 + c).lineTo(l2, w2 - c).lineTo(l2 - c, w2).lineTo(-l2 + c, w2).lineTo(-l2, w2 - c).lineTo(-l2, -w2 + c).closePath()
      if (hole) for (const k of mine) sh.holes.push(new THREE.Path().absarc(X(k), 0, hole, 0, 2 * PI, true))
      return at(plate(sh, h1 - h0, bev, seg), 0, (h0 + h1) / 2, 0, -PI / 2, 0, 0)
    }
    const kEx = up(tilt, 1)
    const E = (k: number, x = 0): P3 => [x, kEx[1] * k, kEx[2] * k]
    const ribs = range(0, per, per).flatMap((i) => [1, -1].map((q) => at(box(0.008, deck - y0 - 0.03, 0.012, 0.003), len / 2 - 0.015 - i * pitch, (deck + y0) / 2, (q * width) / 2)))
    const block = put(kit.add(`block-${b}`, nm(b, L.banks.length > 1 ? 'cylinder bank' : 'cylinder block'), 'engine', 'Cast iron or aluminium, with a smooth bore for each piston and channels around them for coolant.', E(0),
      [[slab(y0, deck, width, B / 2 + 0.003), ...ribs, at(box(len * 0.92, 0.014, width + 0.014, 0.005), 0, deck - 0.02, 0)], 'iron']), tilt)
    block.shell = true
    put(kit.add(`liners-${b}`, nm(b, 'cylinder liners'), 'engine', 'Hard, honed sleeves the pistons slide in. Bore is their inside width.', E(0.12),
      [mine.map((c) => at(turned([[B / 2 + 0.0028, y0 - 0.01], [B / 2 + 0.0005, y0 - 0.01], [B / 2 + 0.0005, deck], [B / 2 + 0.0028, deck], [B / 2 + 0.0028, y0 - 0.01]], 'y', seg), X(c), 0, 0)), 'steel']), tilt).shell = true
    put(kit.add(`gasket-${b}`, nm(b, 'head gasket'), 'engine', 'Seals fire, oil and coolant apart. Too much boost can blow it.', E(0.42), [slab(deck + 0.0004, deck + 0.0026, width, B / 2 + 0.004, 0), 'copper']), tilt)
    const h0 = deck + 0.003, h1 = h0 + headH
    const ins = inSide(b)
    const vz = B * 0.23, lean = 0.2
    const head = put(kit.add(`head-${b}`, nm(b, 'cylinder head'), 'engine', 'Holds the valves and spark plugs. Its ports decide how well the engine breathes.', E(0.55),
      [[at(box(len - 0.004, headH, width + 0.036, 0.008), 0, (h0 + h1) / 2, 0), ...mine.flatMap((c) => [1, -1].map((q) => at(cyl(0.026, 0.02, 'z', 20), X(c), h0 + headH * 0.45, q * (width / 2 + 0.022)))),
        ...range(0, per, per).flatMap((i) => [1, -1].map((q) => at(cyl(0.008, 0.012, 'y', 6), clamp(len / 2 - 0.015 - i * pitch, -len / 2 + 0.016, len / 2 - 0.016), h1 + 0.002, q * (width / 2 + 0.004))))], 'alu']), tilt)
    head.shell = true
    const cw = width + 0.02, ch0 = h1 + 0.002
    const domes = [1, -1].map((q) => at(turned([[0, -len / 2 + 0.004], [0.038, -len / 2 + 0.006], [0.042, -len / 2 + 0.016], [0.042, len / 2 - 0.016], [0.038, len / 2 - 0.006], [0, len / 2 - 0.004]], 'x', 28), 0, ch0 + 0.012, q * cw * 0.27))
    const cover = put(kit.add(`cover-${b}`, nm(b, 'cam cover'), 'engine', 'Keeps oil in and dirt out. Pull it off to see the camshafts.', E(1.0),
      [[...domes, at(box(len - 0.01, coverH * 0.62, cw * 0.5, 0.006), 0, ch0 + 0.014, 0), at(box(len, 0.01, cw + 0.012, 0.003), 0, ch0 + 0.004, 0), ...range(1, per * 2, per * 2 - 1).map((i) => at(box(0.005, 0.008, cw * 0.4, 0.002), len / 2 - (i * len) / (per * 2 + 1), ch0 + coverH * 0.62, 0))], 'custom'],
      [[at(turned([[0, 0.03], [0.022, 0.028], [0.024, 0.02], [0.02, 0], [0, 0]].reverse() as any, 'y', 24), len / 2 - 0.05, ch0 + 0.05, cw * 0.27)], 'chrome']), tilt)
    cover.shell = true
    cover.group.userData.cover = true
    put(kit.add(`coils-${b}`, nm(b, 'ignition coils'), 'electrics', 'Turn 12 volts into about 30,000 to fire each spark plug.', E(1.25),
      [mine.map((c) => merge([at(box(0.032, 0.026, 0.045, 0.006), X(c), ch0 + coverH + 0.014, 0), at(cyl(0.011, 0.06, 'y', 14), X(c), ch0 + coverH - 0.02, 0)])), 'black'], [[tube(mine.length > 1 ? [[X(mine[0]), ch0 + coverH + 0.03, 0.03], [0, ch0 + coverH + 0.034, 0.034], [X(mine[mine.length - 1]), ch0 + coverH + 0.03, 0.03]] : [[0, 0, 0], [0.1, 0, 0]], 0.005, 20, 6)], 'red']), tilt)

    // cams: overhead pair, lobes built already phased
    for (const kind of ['in', 'ex'] as const) {
      const q = kind === 'in' ? ins : -ins
      const camY = h0 + 0.103, camZ = q * (vz + 0.033)
      const lobe = (() => {
        const sh = new THREE.Shape(), lift = 0.0095, base = 0.0135
        for (let i = 0; i < 48; i++) { // profile is the follower lift around the shaft, nose at angle 0 = pointing down the valve
          const a = (i / 48) * 360, d = a > 180 ? a - 360 : a
          const rr = base + lift * (Math.abs(d) < 61 ? Math.cos((d / 61) * (PI / 2)) ** 2 : 0)
          const px = rr * Math.cos(a * D), py = rr * Math.sin(a * D)
          i ? sh.lineTo(px, py) : sh.moveTo(px, py)
        }
        const g = plate(sh, 0.013)
        g.applyMatrix4(new THREE.Matrix4().makeBasis(new THREE.Vector3(0, -1, 0), new THREE.Vector3(0, 0, 1), new THREE.Vector3(-1, 0, 0)))
        return g
      })()
      const list: G[] = [cyl(0.0105, len - 0.01, 'x', 18)]
      for (const c of mine) for (const k of [1, -1]) list.push(at(cyl(0.0145, 0.009, 'x', 20), X(c) , 0, 0))
      const peak = kind === 'in' ? 470 : 250
      for (const c of mine) for (const k of [1, -1]) {
        const g = lobe.clone()
        g.rotateX(((c.fire + peak) / 2) * D) // undone when the cam reaches the firing angle
        list.push(at(g, X(c) + k * B * 0.21, 0, 0))
      }
      const cam = put(kit.add(`cam-${kind}-${b}`, nm(b, (kind === 'in' ? 'intake' : 'exhaust') + ' camshaft'), 'engine', 'Egg-shaped lobes push the valves open. It turns once for every two turns of the crank.', E(0.95), [list, 'steel']), tilt)
      const holder = cam.inner, o = W(tilt, 0, camZ, camY)
      holder.position.set(cx + o[0], cy + o[1], cz + o[2])
      all.push(() => { holder.rotation.x = tilt * D - (now / 2) * D })
      const sprocket = put(kit.add(`camgear-${kind}-${b}`, nm(b, (kind === 'in' ? 'intake' : 'exhaust') + ' cam gear'), 'engine', 'Turns the camshaft at half crank speed. Adjustable ones let you fine-tune valve timing.', [0.6, kEx[1] * 0.75, kEx[2] * 0.75],
        [[at(gear(0.036, 0.018, 28, 0.01).rotateY(PI / 2), len / 2 + 0.02, 0, 0), ...range(0, 4, 4).map((i) => at(cyl(0.0035, 0.022, 'x', 8), len / 2 + 0.021, Math.cos(i * 1.2566) * 0.02, Math.sin(i * 1.2566) * 0.02))], kind === 'in' ? 'blue' : 'red']), tilt)
      sprocket.inner.position.copy(holder.position)
      all.push(() => { sprocket.inner.rotation.x = tilt * D - (now / 2) * D })
      // valves, two per cylinder on each side
      for (const c of mine) {
        const stem = (x: number) => turned([[0, 0], [B * 0.172, 0.0005], [B * 0.175, 0.003], [B * 0.1, 0.0075], [0.0035, 0.018], [0.0028, 0.082], [0.0028, 0.088], [0, 0.088]], 'y', 22).translate(x, 0, 0)
        const v = put(kit.add(`valve-${kind}-${c.no}`, `${kind === 'in' ? 'Intake' : 'Exhaust'} valves, cylinder ${c.no}`, 'engine', kind === 'in' ? 'Open to let fresh air and fuel into the cylinder.' : 'Open to let burnt gas out. They glow red hot under load.', E(0.72),
          [[1, -1].map((k) => stem(k * B * 0.21)), kind === 'in' ? 'steel' : 'hot'], [[1, -1].map((k) => at(turned([[0.0135, 0.083], [0.0135, 0.087], [0, 0.087]], 'y', 18), k * B * 0.21, 0, 0)), 'chrome']), tilt)
        const sp = put(kit.add(`vspring-${kind}-${c.no}`, `Valve springs, cylinder ${c.no} ${kind === 'in' ? 'intake' : 'exhaust'}`, 'engine', 'Snap the valves shut. Weak ones let valves float at high revs and hit the pistons.', E(0.8),
          [[1, -1].map((k) => at(spring(0.011, 0.036, 0.0016, 5, 10), k * B * 0.21, 0, 0)), 'yellow']), tilt)
        const slope = q * lean
        const place = (o2: THREE.Object3D, along: number) => {
          const z = q * vz * 0.86 + Math.sin(slope) * along, y = h0 + 0.004 + Math.cos(slope) * along
          const w = W(tilt, X(c), z, y)
          o2.position.set(cx + w[0], cy + w[1], cz + w[2])
          o2.rotation.x = tilt * D + slope
        }
        const lift = kind === 'in' ? intakeLift : exhaustLift
        place(sp.inner, 0.047)
        all.push(() => {
          const k = lift(now - c.fire) * 0.0095
          place(v.inner, -k)
          sp.inner.scale.y = 1 - k / 0.036
        })
      }
    }
    for (const c of mine) {
      put(kit.add(`plug-${c.no}`, `Spark plug ${c.no}`, 'electrics', 'A spark across its small gap lights the fuel and air.', E(1.1),
        [at(cyl(0.0075, 0.045, 'y', 14), X(c), h0 + 0.066, 0), 'white'], [[at(cyl(0.0095, 0.012, 'y', 6), X(c), h0 + 0.04, 0), at(cyl(0.006, 0.026, 'y', 12), X(c), h0 + 0.02, 0), at(cyl(0.0014, 0.01, 'y', 8), X(c), h0 + 0.004, 0)], 'steel']), tilt)
      const flash = put(kit.add(`flash-${c.no}`, `Combustion, cylinder ${c.no}`, 'engine', 'Fuel and air burning at about 2,000 degrees Celsius push the piston down.', E(0),
        [at(new THREE.SphereGeometry(B * 0.44, 20, 12).scale(1, 0.34, 1), X(c), deck - 0.012, 0), 'spark']), tilt)
      flash.group.userData.flash = true
      const pt = 0.052 * (B / 0.086)
      const pistonG = turned([[0, -0.001], [B * 0.36, -0.001], [B * 0.42, 0], [B / 2 - 0.0008, 0], [B / 2 - 0.0008, -0.006], [B / 2 - 0.003, -0.006], [B / 2 - 0.003, -0.008], [B / 2 - 0.0008, -0.008], [B / 2 - 0.0008, -0.012], [B / 2 - 0.003, -0.012], [B / 2 - 0.003, -0.014], [B / 2 - 0.0008, -0.014], [B / 2 - 0.001, -pt], [B / 2 - 0.006, -pt], [B / 2 - 0.006, -0.02], [0, -0.02]].reverse() as any, 'y', seg).translate(0, ch - 0.0015, 0)
      const pis = put(kit.add(`piston-${c.no}`, `Piston ${c.no}`, 'engine', 'Pushed down by the burning gas thousands of times a minute. Forged ones survive big boost.', E(0.28, 0), [pistonG, 'alu'],
        [[-0.007, -0.013].map((h) => at(turned([[B / 2 - 0.003, -0.0009], [B / 2 - 0.0003, -0.0009], [B / 2 - 0.0003, 0.0009], [B / 2 - 0.003, 0.0009]], 'y', seg), 0, ch - 0.0015 + h, 0)), 'black'], [cyl(0.0105, B * 0.8, 'x', 18), 'chrome']), tilt)
      const beam = new THREE.Shape()
      beam.moveTo(-0.014, 0.02).lineTo(-0.009, rod - 0.012).lineTo(0.009, rod - 0.012).lineTo(0.014, 0.02).closePath()
      const eye = (R: number, i: number, y: number, w: number) => { const q = new THREE.Shape().absarc(0, 0, R, 0, 2 * PI, false) as any; q.holes.push(new THREE.Path().absarc(0, 0, i, 0, 2 * PI, true)); return at(plate(q, w, 0.001, 24), 0, y, 0, 0, PI / 2, 0) }
      const rd = put(kit.add(`rod-${c.no}`, `Connecting rod ${c.no}`, 'engine', 'Links the piston to the crank. The most stressed part in the engine.', E(0.14, 0),
        [[at(plate(beam, 0.008, 0.001), 0, 0, 0, 0, PI / 2, 0), at(plate(beam, 0.017, 0.001), 0, 0, 0, 0, PI / 2, 0).scale(1, 1, 0.45).translate(0, 0, -0.0075), at(plate(beam, 0.017, 0.001), 0, 0, 0, 0, PI / 2, 0).scale(1, 1, 0.45).translate(0, 0, 0.0075), eye(0.0165, 0.0106, rod, 0.02), eye(0.034, 0.0252, 0, 0.0205), at(box(0.018, 0.034, 0.013, 0.003), 0, 0, 0.034), at(box(0.018, 0.034, 0.013, 0.003), 0, 0, -0.034)], 'steel']), tilt)
      all.push(() => {
        const a = now - c.fire, h = pinHeight(a, r, rod)
        const w = W(tilt, X(c), 0, h)
        pis.inner.position.set(cx + w[0], cy + w[1], cz + w[2])
        const pa = (c.pin + now) * D
        rd.inner.position.set(cx + X(c), cy + Math.cos(pa) * r, cz + Math.sin(pa) * r)
        rd.inner.rotation.x = tilt * D - Math.asin(clamp((r * Math.sin(a * D)) / rod, -1, 1))
        const f = ((a % 720) + 720) % 720
        flash.inner.visible = f < 75
        flash.inner.scale.setScalar(1)
      })
    }

    // exhaust side of this bank
    const ph = h0 + headH * 0.45, pa = -ins * (width / 2 + 0.032)
    const outZ = Math.sign(W(tilt, 0, pa, ph)[2]) || -1
    const boosted = s.induction === 'turbo' || s.induction === 'twin'
    const col: P3 = boosted ? turboAt(b) : [-len * 0.36, flat ? -0.19 : vee ? -0.02 : 0.02, outZ * (flat ? 0.3 : vee ? 0.27 : 0.2)]
    const run = mine.map((c) => {
      const p0 = W(tilt, X(c), pa - -ins * 0.012, ph), p1 = W(tilt, X(c), pa - ins * 0.045, ph - 0.012)
      const spread = lerp(X(c), col[0], 0.55)
      const mid: P3 = flat ? [spread, -0.17, outZ * 0.32] : [spread, lerp(p1[1], col[1], 0.45), p1[2] + outZ * 0.02]
      return tube([p0, p1, mid, col], 0.0165, 26, 12)
    })
    const flange = at(box(len * 0.95, 0.05, 0.009, 0.004), 0, 0, 0)
    const fw = W(tilt, 0, pa + ins * 0.002, ph)
    flange.rotateX(tilt * D).translate(...fw)
    add(`header-${b}`, nm(b, 'exhaust manifold'), 'Collects burnt gas from every cylinder. Equal-length pipes make the pulses help each other out.', [0, flat ? -0.35 : 0.1, outZ * 0.6], [run, 'hot'], [flange, 'steel']).sys = 'exhaust'
  })

  function turboAt(b: number): P3 {
    const outZ = L.banks.length === 1 ? -1 : L.banks[b] > 0 ? 1 : -1
    if (flat) return [-len * 0.1 - 0.05, -0.18, outZ * 0.33]
    if (vee) return [len * 0.28, 0.06, outZ * 0.36]
    return [0.02, 0.13, -0.235]
  }

  // ---- bottom end
  const caseG: G[] = []
  const bow = (h: number, w: number) => {
    const sh = new THREE.Shape()
    const R = caseR
    const wide = flat ? R * 0.94 : (B + 0.05) / 2 + 0.012
    sh.moveTo(-wide, -0.035).lineTo(-R, -0.035).lineTo(-R, 0.02).lineTo(-wide, r + 0.055).lineTo(-wide + 0.006, h).lineTo(wide - 0.006, h).lineTo(wide, r + 0.055).lineTo(R, 0.02).lineTo(R, -0.035).closePath()
    void w
    sh.holes.push(new THREE.Path().absarc(0, 0.004, r + 0.036, 0, 2 * PI, true))
    const g = plate(sh, len, 0.002, 24)
    return at(g, 0, 0, 0, 0, PI / 2, 0)
  }
  caseG.push(bow(r + (flat ? 0.052 : 0.06), 0))
  if (vee) caseG.push(at(box(len * 0.94, 0.02, B * 0.75, 0.006), 0, deck * Math.cos(L.banks[0] * D) * 0.72, 0))
  const cc = add('crankcase', 'Crankcase', 'The lower half of the block. Holds the crank in its main bearings.', [0, -0.05, 0], [caseG, 'iron'])
  cc.shell = true
  const panTop = -0.037, panD = clamp(r + 0.1, 0.12, 0.17)
  const sump = (l: number, h: number, x: number, w = caseR * 1.96) => at(box(l, h, w, 0.018), x, panTop - h / 2, 0)
  add('oil-pan', 'Oil pan', 'Holds four to eight litres of oil that the pump sends round the engine.', [0, -0.42, 0], [[at(box(len, 0.012, caseR * 2.02, 0.004), 0, panTop, 0), sump(len * 0.98, panD * 0.55, 0), sump(len * 0.42, panD, -len * 0.25, caseR * 1.6)], 'black'], [at(cyl(0.01, 0.012, 'y', 6), -len * 0.25, panTop - panD - 0.004, 0), 'gold']).shell = true

  // crank
  const crankG: G[] = [], throwG: G[] = []
  const webShape = () => {
    const sh = new THREE.Shape()
    const w = r * 0.62 + 0.012, R = r + 0.024
    sh.moveTo(-w, 0).lineTo(-0.026, r + 0.004).absarc(0, r, 0.027, PI, 0, true).lineTo(w, 0)
    sh.absarc(0, 0, R, -0.35, -PI + 0.35, true)
    sh.closePath()
    return sh
  }
  const web = at(plate(webShape(), 0.0105, 0.0015, 14), 0, 0, 0, 0, PI / 2, 0) // shape y stays up; x goes to -z
  const slot = pitch / 2
  for (const c of cyls) {
    const x = X(c), wdt = L.banks.length > 1 ? 0.0225 : 0.03
    const a = c.pin * D
    throwG.push(at(cyl(0.0246, wdt, 'x', 28), x, Math.cos(a) * r, Math.sin(a) * r))
    const e = L.banks.length > 1 ? 0.0165 : 0.0205
    const sides = L.banks.length > 1 ? (c.bank ? [-1] : [1]) : [1, -1]
    for (const q of sides) crankG.push(at(web.clone().rotateX(a), x + q * e, 0, 0))
  }
  for (const i of range(0, per, per)) crankG.push(at(cyl(0.0275, Math.min(0.026, pitch * 0.28), 'x', 28), len / 2 - 0.015 - i * pitch, 0, 0))
  crankG.push(at(cyl(0.018, 0.09, 'x', 20), len / 2 + 0.03, 0, 0), at(cyl(0.032, 0.03, 'x', 28), -len / 2 - 0.002, 0, 0))
  void slot
  const crank = add('crank', 'Crankshaft', 'Turns the up-and-down motion of the pistons into spin. Stroke is twice the offset of its pins.', [0, -0.2, 0], [crankG, 'steel'], [throwG, 'chrome'])
  const fly = add('flywheel', 'Flywheel', 'A heavy disc that keeps the crank turning between firings. Lighter ones let revs rise faster.', [-0.32, 0, 0],
    [[at(turned([[0.02, 0], [0.142, 0], [0.142, -0.012], [0.13, -0.016], [0.04, -0.02], [0.02, -0.02]], 'x', 48), -len / 2 - 0.02, 0, 0), at(gear(0.148, 0.01, 96, 0.14).rotateY(PI / 2), -len / 2 - 0.026, 0, 0)], 'steel'], [around(at(cyl(0.007, 0.008, 'x', 6), -len / 2 - 0.042, 0.032, 0), 8, 'x'), 'gold'])
  const damper = add('damper', 'Crank pulley', 'Drives the belts and soaks up vibration in the crank.', [0.35, 0, 0], [turned([[0.012, 0], [0.066, 0], [0.066, 0.008], [0.061, 0.012], [0.066, 0.016], [0.061, 0.02], [0.066, 0.024], [0.066, 0.032], [0.05, 0.034], [0.046, 0.02], [0.012, 0.024]], 'x', 44).translate(len / 2 + 0.048, 0, 0), 'black'], [at(cyl(0.014, 0.014, 'x', 6), len / 2 + 0.078, 0, 0), 'gold'])
  all.push(() => { for (const p of [crank, fly, damper]) p.inner.rotation.x = now * D })

  // timing belt per bank plus accessory drive
  const front = len / 2 + 0.02
  L.banks.forEach((tilt, b) => {
    const hub: [number, number, number][] = [[0, 0, 0.024]]
    for (const q of [1, -1]) { const w = W(tilt, 0, q * (B * 0.23 + 0.033), deck + 0.106); hub.push([w[1], w[2], 0.0385]) }
    add(`timing-${b}`, nm(b, 'timing belt'), 'Keeps valves and pistons in step. If it snaps, they can collide.', [0.7, 0, 0], [belt(hub, front, 0.016), 'rubber'])
  })
  const ax = len / 2 + 0.066, sideZ = flat ? 0.17 : vee ? 0.17 : 0.165, ay = flat ? 0.17 : 0.09
  const wp: P3 = [ax, flat ? 0.13 : vee ? 0.16 : 0.15, 0]
  const pulley = (R: number) => turned([[0.008, -0.012], [R, -0.012], [R - 0.004, -0.006], [R, 0], [R - 0.004, 0.006], [R, 0.012], [0.02, 0.01], [0.008, 0.012]], 'x', 32)
  add('water-pump', 'Water pump', 'Pushes coolant through the block and radiator.', [0.42, 0.18, 0], [at(turned([[0, 0.03], [0.03, 0.028], [0.05, 0], [0.05, -0.03], [0, -0.035]].reverse() as any, 'x', 28), wp[0] - 0.045, wp[1], wp[2]), 'alu'], [at(pulley(0.048), ...wp), 'black']).sys = 'cooling'
  const alt = add('alternator', 'Alternator', 'Makes electricity while the engine runs and charges the battery.', [0.3, 0.05, 0.4], [[at(turned([[0, 0.05], [0.05, 0.048], [0.062, 0.035], [0.062, -0.035], [0.05, -0.048], [0, -0.05]].reverse() as any, 'x', 32), ax - 0.075, ay, sideZ), ...range(0, 11, 11).map((i) => at(box(0.004, 0.024, 0.005, 0.001), ax - 0.026, ay + Math.cos((i / 12) * 2 * PI) * 0.042, sideZ + Math.sin((i / 12) * 2 * PI) * 0.042, (i / 12) * 2 * PI))], 'alu'], [at(pulley(0.029), ax, ay, sideZ), 'chrome'])
  alt.sys = 'electrics'
  add('ac', 'Air-con compressor', 'Squeezes refrigerant to cool the cabin.', [0.3, -0.1, 0.35], [[at(cyl(0.05, 0.12, 'x', 28), ax - 0.085, -0.055, sideZ), at(box(0.05, 0.05, 0.05, 0.01), ax - 0.09, 0.0, sideZ)], 'iron'], [at(pulley(0.045), ax, -0.055, sideZ), 'black']).sys = 'cooling'
  add('drive-belt', 'Accessory belt', 'One ribbed belt runs the alternator, pumps and air-con.', [0.55, 0, 0], [belt([[0, 0, 0.066], [wp[1], 0, 0.048], [ay, sideZ, 0.029], [-0.055, sideZ, 0.045], ...(s.induction === 'super' && vee ? [[blowerY() , 0, 0.036] as [number, number, number]] : [])], ax, 0.02), 'rubber'])
  add('starter', 'Starter motor', 'Spins the flywheel to get the engine going.', [-0.1, -0.15, 0.35], [[at(cyl(0.033, 0.15, 'x', 24), -len / 2 + 0.07, -0.015, caseR + 0.045), at(cyl(0.018, 0.09, 'x', 16), -len / 2 + 0.07, 0.035, caseR + 0.05)], 'black'], [at(gear(0.018, 0.02, 11, 0.004).rotateY(PI / 2), -len / 2 - 0.018, -0.015, caseR + 0.045), 'steel']).sys = 'electrics'
  add('oil-filter', 'Oil filter', 'Traps metal dust and soot before oil goes back to the bearings.', [0.05, -0.12, 0.35], [at(turned([[0, 0.05], [0.03, 0.048], [0.037, 0.04], [0.037, -0.045], [0.03, -0.05], [0, -0.05]].reverse() as any, 'z', 24), len * 0.18, -0.06, caseR + 0.05), 'white'], [at(cyl(0.0375, 0.03, 'z', 24), len * 0.18, -0.06, caseR + 0.05), 'red'])
  add('dipstick', 'Dipstick', 'Shows how much oil is in the pan.', [0, 0.5, 0.2], [tube([[len * 0.05, -0.05, caseR], [len * 0.05, 0.06, caseR + 0.03], [len * 0.05, 0.26, caseR + 0.035]], 0.003, 16, 6), 'steel'], [at(new THREE.TorusGeometry(0.012, 0.003, 8, 20), len * 0.05, 0.272, caseR + 0.035), 'yellow'])

  // ---- intake
  function blowerY() { return deck * Math.cos(L.banks[0] * D) + (vee ? 0.1 : 0.05) }
  const headMid = deck + 0.003 + headH * 0.45, across = (B + 0.05) / 2 + 0.03
  const ports = cyls.map((c) => ({ c, p: W(c.tilt, X(c), inSide(c.bank) * across, headMid), n: W(c.tilt, X(c), inSide(c.bank) * (across + 0.05), headMid + 0.01) }))
  const single = L.banks.length === 1
  const topY = single ? headMid + 0.03 : vee ? Math.max(...ports.map((q) => q.p[1])) + 0.095 : deck * 0 + 0.29
  const pl: P3 = single ? [0, topY, across + 0.155] : [0, topY, 0]
  const pr = single ? 0.042 : 0.055
  const plen = (z: number) => turned([[0, len * 0.46], [pr * 0.8, len * 0.455], [pr, len * 0.43], [pr, -len * 0.43], [pr * 0.8, -len * 0.455], [0, -len * 0.46]].reverse() as any, 'x', 30).translate(0, pl[1], z)
  const runners = ports.map(({ c, p, n }) => {
    const z = single ? pl[2] : -Math.sign(W(c.tilt, 0, 0, 1)[2]) * 0.02 * -1
    return tube(single ? [p, n, [X(c), pl[1] - 0.05, pl[2] - 0.05], [X(c), pl[1], pl[2]]] : [p, n, [X(c), lerp(n[1], pl[1], 0.55), n[2] * 0.72], [X(c), pl[1], z]], 0.0185, 18, 14)
  })
  const tb: P3 = [len * 0.46, pl[1], pl[2]]
  const manifold = add('intake-manifold', 'Intake manifold', 'Shares the air evenly between cylinders. Short runners favour high revs, long ones favour low.', [0, single ? 0.35 : 0.85, single ? 0.5 : 0], [[plen(pl[2]), ...runners], 'alu'])
  manifold.sys = 'induction'
  add('throttle', 'Throttle body', 'A flap that opens when you press the pedal. It controls how much air gets in.', [0.35, single ? 0.35 : 0.85, single ? 0.5 : 0], [turned([[0.034, 0], [0.046, 0], [0.046, 0.006], [0.038, 0.008], [0.038, 0.05], [0.034, 0.05]], 'x', 30).translate(...tb), 'chrome'], [at(cyl(0.033, 0.0025, 'x', 28), tb[0] + 0.028, tb[1], tb[2], 0, 0, 0.5), 'gold']).sys = 'induction'
  add('injectors', 'Fuel injectors and rail', 'Spray a fine mist of fuel, timed to a thousandth of a second. They must be big enough for the power you want.', [0, single ? 0.7 : 1.05, single ? 0.25 : 0],
    [[...ports.map(({ p, n }) => tube([[lerp(p[0], n[0], 0.2), lerp(p[1], n[1], 0.2) + 0.012, lerp(p[2], n[2], 0.2)], [n[0], n[1] + (flat ? 0.05 : 0.045), lerp(p[2], n[2], single ? 0.75 : 0.8)]], 0.0065, 4, 12))], 'gold'],
    [L.banks.map((_, b) => { const q = ports.filter((o) => o.c.bank === b); const { p, n } = q[0]; return at(box(len * 0.92, 0.018, 0.018, 0.004), 0, n[1] + 0.055, lerp(p[2], n[2], 0.8)) }), 'red']).sys = 'fuel'

  let exOut: P3 = [0, 0, 0]
  const wheels: Part[] = []
  const boosted = s.induction === 'turbo' || s.induction === 'twin'
  if (boosted) {
    const size = lerp(0.8, 1.25, s.turboSize) * (s.induction === 'twin' ? 0.86 : 1)
    const snail = (R: number, r0: number, r1: number, dir: number, exit: number): G => {
      const pts: P3[] = range(0, 1, 26).map((t) => { const a = t * 2 * PI * 0.96; return [0, dir * Math.cos(a) * R * lerp(0.86, 1.06, t), Math.sin(a) * R * lerp(0.86, 1.06, t)] })
      const e = pts[pts.length - 1]
      pts.push([0, e[1], e[2] + exit])
      return taper(pts, (t) => lerp(r0, r1, Math.min(1, t * 1.05)), 60, 14)
    }
    const units: [string, P3, number][] = s.induction === 'turbo' ? [['', turboAt(L.banks.length > 1 && L.banks[0] < 0 ? 0 : L.banks.length - 1), 1]]
      : L.banks.length > 1 ? [['Right ', turboAt(L.banks[0] > 0 ? 0 : 1), 1], ['Left ', turboAt(L.banks[0] > 0 ? 1 : 0), 1]] : [['Front ', [len * 0.24, 0.13, -0.235], 1], ['Rear ', [-len * 0.2, 0.13, -0.235], 1]]
    units.forEach(([n, p, _], i) => {
      const z = Math.sign(p[2]) || -1, R = 0.062 * size
      const nmT = n ? n + 'turbo' : 'Turbo'
      const T: P3 = [p[0], p[1], p[2] + z * 0.035]
      const mv = (g: G) => at(g, ...T)
      add(`turbo-hot-${i}`, nmT + ' turbine housing', 'Exhaust gas spins a wheel in here at up to 200,000 turns a minute.', [-0.15, 0.15, z * 0.75], [[mv(snail(R, 0.012 * size, 0.026 * size, 1, 0.0).rotateX(PI)), mv(turned([[0.03 * size, 0], [R, 0.014], [R, -0.014], [0.034 * size, -0.03], [0.034 * size, -0.055], [0.044 * size, -0.055], [0.044 * size, -0.06], [0.03 * size, -0.06]], 'x', 30))], 'iron']).sys = 'induction'
      const cxOff = 0.085 * size + 0.01
      add(`turbo-cold-${i}`, nmT + ' compressor housing', 'Driven by the turbine, it packs extra air into the engine so it can burn more fuel.', [0.15, 0.15, z * 0.75], [[at(snail(R * 1.12, 0.012 * size, 0.029 * size, 1, 0), T[0] + cxOff, T[1], T[2]), at(turned([[R * 1.1, -0.014], [R * 1.1, 0.012], [0.046 * size, 0.03], [0.043 * size, 0.062], [0.047 * size, 0.064], [0.037 * size, 0.064], [0.034 * size, 0.012]], 'x', 32), T[0] + cxOff, T[1], T[2])], 'alu']).sys = 'induction'
      add(`turbo-core-${i}`, nmT + ' bearing housing', 'Holds the shaft on a film of oil.', [0, 0.3, z * 0.75], [[at(cyl(0.031 * size, cxOff - 0.02, 'x', 22), T[0] + cxOff / 2, T[1], T[2]), at(turned([[0.03, -0.006], [0.05 * size, -0.006], [0.05 * size, 0.0], [0.03, 0]], 'x', 28), T[0] + cxOff * 0.72, T[1], T[2])], 'iron'], [[tube([[T[0] + cxOff / 2, T[1], T[2]], [T[0] + cxOff / 2, T[1] - 0.09, T[2] - z * 0.02], [T[0] + cxOff / 2, T[1] - 0.16, z * (caseR + 0.01)]], 0.007, 16, 8)], 'gold']).sys = 'induction'
      const fin = (rad: number, lean: number) => at(box(0.026 * size, rad * 0.75, 0.0018, 0.0008), 0, rad * 0.6, 0, 0, lean, 0)
      const wheel = put(kit.add(`turbo-wheel-${i}`, nmT + ' wheels and shaft', 'induction', 'Turbine and compressor wheels share one shaft. A bigger pair flows more air but takes longer to spin up.', [0.3, 0.3, z * 0.75],
        [[at(cyl(0.0045, cxOff + 0.05, 'x', 12), cxOff / 2, 0, 0), around(at(fin(0.031 * size, 0.7), -0.012, 0, 0), 11, 'x'), at(cyl(0.012 * size, 0.03, 'x', 18, 0.007 * size), -0.012, 0, 0)], 'hot'], [[around(at(fin(0.034 * size, -0.7), cxOff + 0.026, 0, 0), 12, 'x'), at(cyl(0.014 * size, 0.032, 'x', 18, 0.006 * size), cxOff + 0.026, 0, 0)], 'chrome']))
      wheel.inner.position.set(cx + T[0], cy + T[1], cz + T[2])
      wheels.push(wheel)
      add(`wastegate-${i}`, nmT + ' wastegate', 'Lets exhaust skip the turbine once boost is high enough, so it cannot run away.', [0, 0.45, z * 0.7], [[at(cyl(0.022, 0.03, 'y', 24), T[0] - 0.02, T[1] + R + 0.045, T[2])], 'gold'], [at(cyl(0.004, 0.07, 'y', 8), T[0] - 0.02, T[1] + R + 0.01, T[2]), 'steel']).sys = 'induction'
      add(`airfilter-${i}`, nmT + ' air filter', 'Keeps grit out of the compressor wheel.', [0.5, 0.2, z * 0.6], [[at(turned(range(0, 22, 44).map((t) => [lerp(0.052, 0.038, t / 22) + 0.003 * Math.cos(t * 2 * PI), t * 0.0046] as [number, number]).reverse(), 'x', 26), T[0] + cxOff + 0.075, T[1], T[2])], 'blue'], [[at(cyl(0.04, 0.012, 'x', 26), T[0] + cxOff + 0.18, T[1], T[2]), at(cyl(0.05, 0.014, 'x', 26), T[0] + cxOff + 0.07, T[1], T[2])], 'chrome']).sys = 'induction'
      // charge pipe: compressor, intercooler, throttle
      const co: P3 = [cx + T[0] + cxOff, cy + T[1] - R * 1.15, cz + T[2]]
      if (i === 0 || units.length > 1) {
        const y = clamp(co[1], 0.3, 0.42)
        kit.add(`pipe-hot-${i}`, nmT + ' charge pipe', 'induction', 'Takes hot, squeezed air to the intercooler.', [0.2, -0.1, z * 0.5], [tube([[co[0], co[1] + 0.02, co[2]], [co[0] + 0.02, y - 0.02, z * 0.41], [lerp(co[0], 1.95, 0.55), 0.31, z * 0.47], [1.9, 0.33, z * 0.44], [1.94, 0.33, z * 0.35]], 0.026, 50, 14), 'alu'])
      }
      if (i === 0) exOut = [cx + T[0] - 0.05, cy + T[1], cz + T[2]]
    })
    const icz = Math.sign(units[0][1][2])
    const icX = 1.94, icW = 0.6
    const rowsIC = 7
    kit.add('intercooler', 'Intercooler', 'induction', 'Cools the squeezed air. Cooler air is denser, carries more oxygen and is less likely to knock.', [0.7, -0.15, 0],
      [[...range(0, rowsIC, rowsIC).map((i) => at(box(0.065, 0.012, icW, 0.003), icX, 0.25 + i * 0.026, 0)), ...range(0, 60 * hi, Math.round(60 * hi)).map((i) => at(new THREE.BoxGeometry(0.05, 0.19, 0.0016), icX, 0.34, lerp(-icW / 2, icW / 2, i / Math.round(60 * hi))))], 'alu'],
      [[1, -1].map((q) => at(box(0.075, 0.21, 0.07, 0.024), icX, 0.34, q * (icW / 2 + 0.03))), 'steel'])
    const tz = pl[2], thr: P3 = [cx + tb[0] + 0.05, cy + tb[1], cz + tz]
    const cs = units.length > 1 ? 1 : -icz
    kit.add('pipe-cold', 'Intake pipe', 'induction', 'Takes cooled air from the intercooler to the throttle.', [0.25, 0.45, 0.2], [tube([[1.94, 0.4, cs * 0.32], [1.88, 0.5, cs * 0.4], [1.8, clamp(thr[1] - 0.07, 0.5, 0.7), cs * 0.42], [Math.min(1.72, thr[0] + 0.12), thr[1], lerp(thr[2], cs * 0.4, 0.3)], [thr[0], thr[1], thr[2]]], 0.031, 60, 16), 'alu'])
    kit.add('bov', 'Blow-off valve', 'induction', 'Dumps trapped boost when you lift off. This is the "psssh" sound.', [0.25, 0.7, 0.2], [[at(cyl(0.024, 0.045, 'y', 24), 1.8, clamp(thr[1] - 0.07, 0.5, 0.7) + 0.05, cs * 0.42), at(cyl(0.03, 0.01, 'y', 24), 1.8, clamp(thr[1] - 0.07, 0.5, 0.7) + 0.077, cs * 0.42)], 'blue'])
  } else {
    const p: P3 = [cx + tb[0] + 0.05, cy + tb[1], cz + tb[2]]
    const e: P3 = [Math.min(p[0] + 0.12, 1.7), Math.min(p[1], 0.72), p[2] + (single ? 0.1 : 0.22)]
    kit.add('airfilter', 'Air filter', 'induction', 'Keeps grit out of the engine. A freer one adds a little power and a lot of noise.', [0.35, 0.5, 0.3], [at(turned(range(0, 26, 52).map((t) => [lerp(0.07, 0.05, t / 26) + 0.0035 * Math.cos(t * 2 * PI), t * 0.005] as [number, number]).reverse(), 'z', 28), e[0], e[1], e[2]), 'red'], [at(cyl(0.052, 0.014, 'z', 26), e[0], e[1], e[2] + 0.135), 'chrome'])
    kit.add('intake-pipe', 'Intake pipe', 'induction', 'Brings fresh air to the throttle.', [0.3, 0.45, 0.2], [tube([p, [p[0] + 0.07, lerp(p[1], e[1], 0.4), p[2] + 0.01], [e[0], e[1], lerp(p[2], e[2], 0.6)], e], 0.034, 30, 16), 'alu'])
    const s0 = L.banks.length === 1 ? -1 : 1
    exOut = [cx - len * 0.36, cy + (flat ? -0.19 : vee ? -0.02 : 0.02), cz + s0 * (flat ? 0.3 : vee ? 0.27 : 0.2)]
    if (s.induction === 'super') {
      const by = vee ? blowerY() : single ? 0.13 : 0.24, bz = single ? across + 0.06 : 0
      const lob = (sx: number) => at(turned([[0, len * 0.36], [0.04, len * 0.355], [0.046, len * 0.33], [0.046, -len * 0.33], [0.04, -len * 0.355], [0, -len * 0.36]].reverse() as any, 'x', 26), 0, by, bz + sx * 0.038)
      add('blower', 'Supercharger', 'A pump driven by the engine belt. Boost is instant, but it costs some power to turn.', [0, 0.65, single ? 0.5 : 0], [[lob(1), lob(-1), at(box(len * 0.62, 0.05, 0.09, 0.01), 0, by, bz), ...range(-3, 3, 6).map((i) => at(box(0.006, 0.105, 0.15, 0.003), i * len * 0.1, by, bz))], 'alu'], [at(pulley(0.036), ax, by, bz), 'black'], [at(cyl(0.012, ax - len * 0.34, 'x', 14), (ax + len * 0.34) / 2, by, bz), 'steel']).sys = 'induction'
    }
  }
  if (L.banks.length > 1) {
    // joins the other bank's exhaust under the engine
    const o = exOut[2] > 0 ? -1 : 1, z0 = Math.abs(exOut[2])
    if (s.induction !== 'turbo') kit.add('crossover', 'Exhaust crossover', 'exhaust', 'Joins both banks into one pipe.', [0, -0.5, 0], [tube([[exOut[0], exOut[1], o * z0], [exOut[0] - 0.08, exOut[1] - 0.08, o * z0 * 0.95], [exOut[0] - 0.2, 0.225, o * z0 * 0.6], [exOut[0] - 0.24, 0.225, -o * z0 * 0.5], [exOut[0] - 0.26, 0.235, -o * z0 * 0.88]], 0.026, 50, 12), 'hot'])
    else {
      const tz = Math.sign(exOut[2]), a = [cx + turboAt(0)[0], cy + turboAt(0)[1]]
      kit.add('crossover', 'Exhaust crossover', 'exhaust', 'Feeds the far bank into the single turbo.', [0, -0.5, 0], [tube([[a[0], a[1], -tz * Math.abs(turboAt(0)[2])], [a[0] - 0.02, a[1] - 0.12, -tz * 0.33], [a[0] + 0.0, 0.225, -tz * 0.15], [a[0], 0.225, tz * 0.15], [a[0] - 0.02, a[1] - 0.12, tz * 0.33], [a[0], a[1], tz * Math.abs(turboAt(0)[2])]], 0.022, 60, 12), 'hot'])
    }
  }
  if (s.nitrous > 0) {
    const y = cy + tb[1] , p: P3 = [cx + tb[0] + 0.045, y + 0.045, cz + tb[2]]
    kit.add('nitrous-jet', 'Nitrous nozzle', 'fuel', 'Sprays nitrous and extra fuel into the intake when you press the button.', [0.25, 0.6, 0.1], [[at(cyl(0.007, 0.04, 'y', 10), ...p), at(box(0.03, 0.03, 0.03, 0.004), p[0], p[1] + 0.03, p[2])], 'blue'])
  }

  let now = 0
  const parts = kit.parts.slice(first)
  return {
    parts, cyls, length: len, rear: cx - len / 2 - 0.045, exhaustOut: exOut,
    update(deg, spinDeg) { now = deg; for (const f of all) f(); for (const w of wheels) w.inner.rotation.x = spinDeg * D },
  }
}
