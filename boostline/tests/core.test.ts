import * as THREE from 'three'
import test from 'node:test'
import assert from 'node:assert/strict'
import { LAYOUTS, LayoutId, cylinders, exhaustLift, intakeLift, pinHeight, strokeName } from '../src/layouts'
import { Tune, at, autoTune, boostAt, check, displacement, dyno, sprint } from '../src/sim'
import { files, make } from './make'
import { buildCar } from '../src/car'
import { buildFor, carFile, expand, fresh, parse, slim, squeeze, store, whole } from '../src/state'
import { CarShape, parseShape } from '../src/shape'
import { shell } from '../src/skin'
import { measure, pieces } from '../src/picture'
import { Room, room } from '../src/sets'

const base: Tune = { layout: 'I6', bore: 86, stroke: 86, cr: 10, redline: 7000, cam: 0, headwork: 0, internals: 0, induction: 'na', boost: 0, turboSize: 0.4, intercooler: 1, injector: 440, fuel: 'p98', exhaust: 'stock', nitrous: 0, mass: 1500, tyre: 'street' }
const turbo: Tune = { ...base, cr: 8.5, induction: 'turbo', boost: 0.8, injector: 650, internals: 1 }
const peak = (t: Tune, m = autoTune(t)) => Math.max(...dyno(t, m).map((p) => p.power))

test('firing orders list every cylinder once, evenly spaced', () => {
  for (const [id, l] of Object.entries(LAYOUTS)) {
    assert.deepEqual([...l.order].sort((a, b) => a - b), Array.from({ length: l.n }, (_, i) => i + 1), id)
    assert.equal(new Set(cylinders(id as LayoutId).map((c) => c.fire)).size, l.n)
  }
})
test('each piston is at the top when its cylinder fires', () => {
  for (const id of Object.keys(LAYOUTS) as LayoutId[]) for (const c of cylinders(id)) {
    const d = (((c.pin + c.fire - c.tilt) % 360) + 360) % 360
    assert.ok(d < 1e-6 || d > 360 - 1e-6, `${id} cylinder ${c.no}`)
  }
  assert.ok(Math.abs(pinHeight(0, 43, 139) - pinHeight(180, 43, 139) - 86) < 1e-9)
})
test('V8 and V10 cylinder pairs share a crank pin, as in real ones', () => {
  for (const id of ['V8', 'V10', 'V12'] as LayoutId[]) {
    const pins = new Map<number, Set<number>>()
    for (const c of cylinders(id)) pins.set(c.index, (pins.get(c.index) ?? new Set()).add(Math.round(c.pin) % 360))
    for (const s of pins.values()) assert.equal(s.size, 1, id)
  }
})
test('valves follow the four strokes', () => {
  assert.equal(strokeName(90), 'Power'); assert.equal(strokeName(630), 'Compression')
  assert.equal(exhaustLift(60) + intakeLift(60), 0)
  assert.ok(exhaustLift(250) > 0.95 && intakeLift(470) > 0.95)
  assert.equal(exhaustLift(660) + intakeLift(660), 0)
})
test('power figures are believable', () => {
  assert.ok(Math.abs(displacement(base) - 2.997) < 0.01)
  const na = peak(base), tb = peak(turbo)
  assert.ok(na > 190 && na < 270, `3.0 NA makes ${na}`)
  assert.ok(tb > 310 && tb < 430, `3.0 at 0.8 bar makes ${tb}`)
  const i4 = peak({ ...base, layout: 'I4', stroke: 86, cr: 10.5 }); assert.ok(i4 > 120 && i4 < 185, `2.0 NA makes ${i4}`)
  const v8 = peak({ ...base, layout: 'V8', bore: 103, stroke: 92, redline: 6600 }); assert.ok(v8 > 390 && v8 < 520, `6.2 V8 makes ${v8}`)
})
test('bigger turbo spools later', () => assert.ok(boostAt({ ...turbo, turboSize: 0.1 }, 2800) > boostAt({ ...turbo, turboSize: 0.9 }, 2800)))
test('a fresh auto-tune is safe, and mistakes are caught', () => {
  assert.deepEqual(check(base, autoTune(base)), [])
  assert.deepEqual(check(turbo, autoTune(turbo)), [])
  const m = autoTune(turbo)
  m.ign[7] = m.ign[7].map((x) => x + 12); m.fuel[7] = m.fuel[7].map(() => 1.05)
  const t = check(turbo, m).map((w) => w.title)
  assert.ok(t.includes('Knock') && t.includes('Running lean'))
  const wild = { ...turbo, boost: 2, internals: 0 }
  assert.ok(check(wild, autoTune(wild)).some((w) => w.level === 'stop'))
})
test('knock and lean mixtures cost power', () => {
  const m = autoTune(turbo), n = structuredClone(m)
  n.ign[7] = n.ign[7].map((x) => x + 12)
  assert.ok(at(turbo, n, 5000).torque < at(turbo, m, 5000).torque)
})
test('sprint times make sense', () => {
  const a = sprint(base, autoTune(base)), b = sprint(turbo, autoTune(turbo))
  assert.ok(a.to100 > 5.5 && a.to100 < 8.5, `${a.to100}`); assert.ok(b.quarter < a.quarter)
  assert.ok(a.quarter > 13.5 && a.quarter < 16.5, `${a.quarter}`); assert.ok(a.top > 215 && a.top < 280, `${a.top}`)
})
test('every engine builds with clean geometry', () => {
  for (const layout of Object.keys(LAYOUTS) as LayoutId[]) for (const induction of ['na', 'turbo', 'twin', 'super'] as const) {
    const c = buildCar({ body: { ...fresh().body, wing: 'gt', hood: 'scoop' }, chassis: { ...(fresh().chassis as any), exhaust: 'race', nitrous: 150, awd: true }, engine: { layout, bore: 95, stroke: 90, induction, turboSize: 0.5, nitrous: 150, cover: '' }, detail: 0.4 })
    c.update(123, 0, 0)
    assert.equal(new Set(c.kit.parts.map((p) => p.id)).size, c.kit.parts.length, `duplicate id in ${layout}`)
    for (const p of c.kit.parts) for (const m of p.meshes) {
      const a = m.geometry.attributes.position.array
      assert.ok(a.length && a.every(Number.isFinite), `${layout} ${induction} ${p.id}`)
      assert.ok(m.geometry.attributes.normal.array.every(Number.isFinite), `normals ${p.id}`)
    }
  }
})

/** Outer size of a car's body panels, without mirrors. */
const extent = (c: ReturnType<typeof make>, only = /^(bumper|tail$|tailgate|door|quarter|fender-[rl]|nose|roof$|sheet-)/) => {
  const lo = [9, 9, 9], hi = [-9, -9, -9]
  for (const p of c.kit.parts) if (only.test(p.id)) for (const m of p.meshes) {
    const a = m.geometry.attributes.position; for (let i = 0; i < a.count; i++) for (const [k, v] of [a.getX(i) + p.home.x, a.getY(i) + p.home.y, a.getZ(i) + p.home.z].entries()) { lo[k] = Math.min(lo[k], v); hi[k] = Math.max(hi[k], v) }
  }
  return { long: hi[0] - lo[0], tall: hi[1], wide: hi[2] - lo[2], lo, hi }
}
const near = (x: number, want: number, off: number, what: string) => assert.ok(Math.abs(x - want) < off, `${what} ${x}`)
test('the Lexus has the size on its data sheet', () => {
  const car = files.find((c) => c.name.startsWith('Lexus')), b = buildFor(car), e = extent(make(b, car, 1))
  near(e.long, 5.1, 0.06, 'length'); near(e.wide, 1.99, 0.09, 'width'); near(e.tall, 1.89, 0.04, 'height')
  assert.deepEqual(check(b.tune, autoTune(b.tune)), [], 'its engine is safe as delivered')
  const p = peak(b.tune), s = sprint(b.tune, autoTune(b.tune)); assert.ok(p > 420 && p < 490, `power ${p}`); assert.ok(s.to100 > 5.3 && s.to100 < 7.6, `0-100 ${s.to100}`)
})
test('the Range Rover Sport has the size on its data sheet and brings its own cabin', () => {
  const car = files.find((c) => c.name.startsWith('Range')), b = buildFor(car), c = make(b, car, 1), e = extent(c)
  assert.ok(car.skin, 'its measured body is read'); near(e.long, 4.946, 0.05, 'length'); near(e.wide, 2.01, 0.06, 'width')
  near(e.tall, 1.775, 0.02, 'height') // as it stands in the photos; lists give 1.81 to 1.82 m for the highest point of the car
  assert.deepEqual(check(b.tune, autoTune(b.tune)), [], 'its engine is safe as delivered')
  const s = sprint(b.tune, autoTune(b.tune)); assert.ok(s.to100 > 5.3 && s.to100 < 8, `0-100 ${s.to100}`)
  const mid = (id: string, c1 = c) => { const q = extent(c1, new RegExp(`^${id}$`)); return (q.lo[2] + q.hi[2]) / 2 }
  assert.ok(mid('steering-wheel') > 0.3 && mid('gauges') > 0.3, 'right-hand drive')
  b.chassis.drive = 'left'; const l = make(b, car); assert.ok(mid('steering-wheel', l) < -0.3 && mid('gauges', l) < -0.3 && mid('pedals', l) < -0.3, 'and it can be switched to the left')
})
test('the Arteon has the size on its data sheet, its own cabin and turbine rims', () => {
  const car = files.find((c) => c.name.startsWith('VW Arteon')), b = buildFor(car), c = make(b, car, 1), e = extent(c)
  near(e.long, 4.862, 0.04, 'length'); near(e.wide, 1.871, 0.04, 'width'); near(e.tall, 1.435, 0.025, 'height')
  assert.ok(car.skin.nets.hood.folds.some((f) => f.up), 'the ridges along its hood are read'); assert.equal(b.chassis.style, 'turbine')
  assert.deepEqual(check(b.tune, autoTune(b.tune)), [], 'its engine is safe as delivered')
  const p = peak(b.tune), s = sprint(b.tune, autoTune(b.tune)); assert.ok(p > 262 && p < 292, `power ${p}`); assert.ok(s.to100 > 5.2 && s.to100 < 6.1, `0-100 ${s.to100}`)
  for (const [wing, id, name] of [['lip', 'wing', 'Rear spoiler'], ['none', 'wing', 'Shaved tail edge'], ['duck', 'wing', 'Ducktail'], ['gt', 'wing-top', 'GT wing']]) {
    b.body.wing = wing as any; const k = make(b, car); assert.equal(k.kit.parts.find((q) => q.id === id).name, name); const w = extent(k, new RegExp(`^${id}$`)); assert.ok(w.lo[0] < -2.3 && w.lo[1] > 0.9 && w.lo[1] < 1.05 && w.hi[1] < 1.5, `${name} stands on the deck: ${w.lo} ${w.hi}`)
  }
  const wheel = extent(c, /^steering-wheel$/); assert.ok(wheel.lo[2] + wheel.hi[2] > 0.6, 'right-hand drive')
})
test('the X6 has the size and power on its data sheet, its own cabin and paired spokes', () => {
  const car = files.find((c) => c.name.startsWith('BMW X6')), b = buildFor(car), c = make(b, car, 1), e = extent(c)
  near(e.long, 4.96, 0.05, 'length'); near(e.wide, 2.004, 0.05, 'width'); near(e.tall, 1.69, 0.03, 'height'); assert.equal(b.chassis.style, 'double')
  assert.deepEqual(check(b.tune, autoTune(b.tune)), [], 'its engine is safe as delivered')
  const p = peak(b.tune), s = sprint(b.tune, autoTune(b.tune)); assert.ok(p > 274 && p < 290, `power ${p}`); assert.ok(s.to100 > 6 && s.to100 < 7, `0-100 ${s.to100}`)
  for (const [wing, id, name] of [['lip', 'wing', 'Rear spoiler'], ['none', 'wing', 'Shaved tail edge'], ['duck', 'wing', 'Ducktail'], ['gt', 'wing-top', 'GT wing']]) {
    b.body.wing = wing as any; const k = make(b, car); assert.equal(k.kit.parts.find((q) => q.id === id).name, name); const w = extent(k, new RegExp(`^${id}$`)); assert.ok(w.lo[0] < -2.3 && w.lo[1] > 1.1 && w.lo[1] < 1.35 && w.hi[1] < 1.75, `${name} stands on the deck: ${w.lo} ${w.hi}`)
  }
  const plate = extent(c, /^plate-r$/); assert.ok(plate.lo[0] > e.lo[0] + 0.04, 'the rear plate sits in its recess')
  const wheel = extent(c, /^steering-wheel$/); assert.ok(wheel.lo[2] + wheel.hi[2] > 0.6, 'right-hand drive')
})
test('the Urus has the size and power on its data sheet, its own cabin and an open diffuser', () => {
  const car = files.find((c) => c.name.startsWith('Lamborghini Urus')), b = buildFor(car), c = make(b, car, 1), e = extent(c)
  near(e.long, 5.112, 0.05, 'length'); near(e.wide, 2.016, 0.05, 'width'); near(e.tall, 1.638, 0.03, 'height')
  assert.deepEqual(check(b.tune, autoTune(b.tune)), [], 'its engine is safe as delivered')
  const p = peak(b.tune), s = sprint(b.tune, autoTune(b.tune)); assert.ok(p > 625 && p < 660, `power ${p}`); assert.ok(s.to100 > 3.1 && s.to100 < 4.1, `0-100 ${s.to100}`)
  for (const [wing, id, name] of [['lip', 'wing', 'Rear spoiler'], ['duck', 'wing', 'Ducktail'], ['gt', 'wing-top', 'GT wing']]) {
    b.body.wing = wing as any; const k = make(b, car); assert.equal(k.kit.parts.find((q) => q.id === id).name, name); const w = extent(k, new RegExp(`^${id}$`)); assert.ok(w.lo[0] < -2.2 && w.lo[1] > 1.05 && w.lo[1] < 1.35 && w.hi[1] < 1.75, `${name} stands on the deck: ${w.lo} ${w.hi}`)
  }
  b.body.wing = 'none' as any; assert.ok(!make(b, car).kit.parts.some((q) => q.id.startsWith('wing')), 'a shaved tail is its plain boot lid')
  const mid = (id: string, k = c) => { const q = extent(k, new RegExp(`^${id}$`)); return (q.lo[2] + q.hi[2]) / 2 }
  assert.ok(mid('steering-wheel') > 0.3 && mid('gauges') > 0.3, 'right-hand drive')
  b.chassis.drive = 'left'; const l = make(b, car); assert.ok(mid('steering-wheel', l) < -0.3 && mid('gauges', l) < -0.3 && mid('pedals', l) < -0.3, 'and it can be switched to the left')
})
test('the Crown and the RAV4 have their listed size, their own wheels and their own cabin', () => {
  for (const [name, long, wide, tall, tyre] of [['Toyota Crown', 4.981, 1.839, 1.539, 0.368], ['Toyota RAV4', 4.6, 1.855, 1.685, 0.368]] as const) {
    const car = files.find((c) => c.name.startsWith(name)), b = buildFor(car), c = make(b, car, 1), e = extent(c)
    near(e.long, long, 0.06, name + ' length'); near(e.wide, wide, 0.05, name + ' width'); near(e.tall, tall, 0.04, name + ' height')
    assert.deepEqual(check(b.tune, autoTune(b.tune)), [], name + ': its engine is safe as delivered')
    const p = peak(b.tune), s = sprint(b.tune, autoTune(b.tune)); assert.ok(p > 174 && p < 190, `${name} power of its petrol engine ${p}`); assert.ok(s.to100 > 7 && s.to100 < 8.5, `${name} 0-100 ${s.to100}`)
    const w = (q: string, k = c) => { const x = extent(k, new RegExp(`^${q}$`)); return { ...x, mid: (x.lo[2] + x.hi[2]) / 2 } }, r = w('wheel-fr')
    near((r.hi[1] - r.lo[1]) / 2, tyre, 0.008, name + ' tyre'); assert.equal(b.chassis.style, 'own', name + ' rolls on its own wheels')
    b.chassis.style = 'star'; const star = make(b, car); assert.notEqual(star.kit.parts.find((q) => q.id === 'wheel-fr').meshes.length, 0); near((w('wheel-fr', star).hi[1] - w('wheel-fr', star).lo[1]) / 2, tyre, 0.008, name + ' tyre with other rims'); b.chassis.style = 'own'
    const ids = new Set(c.kit.parts.map((q) => q.id)); for (const id of ['dash', 'screens', 'gauges', 'console', 'steering-wheel', 'pedals', 'seat-r', 'seat-l', 'seat-rear', 'extra-carpet', 'extra-boot-trim', 'extra-roof-lining', 'extra-pillar-trim']) assert.ok(ids.has(id), `${name}: ${id}`)
    assert.ok(w('extra-fuel-flap').mid < -0.7, name + ': the fuel door is on the left'); assert.ok(w('steering-wheel').mid > 0.3 && w('gauges').mid > 0.3, name + ': right-hand drive')
    const body = extent(c, /^(roof|door-r|door-l)$/), cabin = extent(c, /^(dash|seat-.|seat-rear|extra-(carpet|boot-trim|roof-lining|pillar-trim|overhead-console))$/); for (const i of [1, 2]) assert.ok(cabin.lo[i] > body.lo[i] - 0.01 && cabin.hi[i] < body.hi[i] + 0.01, `${name}: the cabin stays inside the body: ${cabin.lo} ${cabin.hi} in ${body.lo} ${body.hi}`)
    b.chassis.drive = 'left'; const l = make(b, car); assert.ok(w('steering-wheel', l).mid < -0.3 && w('gauges', l).mid < -0.3 && w('pedals', l).mid < -0.1, name + ' can be switched to the left')
  }
})
test('the Land Cruiser 300 has its listed length and width, seven seats and a boot floor nothing pokes through', () => {
  const car = files.find((c) => c.name.startsWith('Toyota Land Cruiser 300')), b = buildFor(car), c = make(b, car, 1), e = extent(c), at = (id: string, k = c) => { const x = extent(k, new RegExp(`^(${id})$`)); return { ...x, mid: (x.lo[2] + x.hi[2]) / 2 } }
  near(e.long, 4.985, 0.05, 'length'); near(e.wide, 1.98, 0.05, 'width'); near(e.tall, 1.875, 0.045, 'height') // as it stands in the photos; Toyota lists 1.925 m
  assert.equal(car.seats, 7); assert.equal(b.chassis.style, 'own'); near((at('wheel-fr').hi[1] - at('wheel-fr').lo[1]) / 2, 0.392, 0.008, 'tyre')
  assert.deepEqual(check(b.tune, autoTune(b.tune)), [], 'its engine is safe as delivered')
  const p = peak(b.tune), s = sprint(b.tune, autoTune(b.tune)); assert.ok(p > 395 && p < 430, `power ${p}`); assert.ok(s.to100 > 4.8 && s.to100 < 6.9, `0-100 ${s.to100}`)
  const ids = new Set(c.kit.parts.map((q) => q.id)); for (const id of ['dash', 'screens', 'gauges', 'console', 'steering-wheel', 'pedals', 'seat-r', 'seat-l', 'seat-rear', 'extra-third-row-seats', 'extra-carpet', 'extra-boot-trim', 'extra-roof-lining', 'extra-pillar-trim', 'extra-spare-wheel']) assert.ok(ids.has(id), id)
  const used = new Set(c.kit.parts.flatMap((q) => q.meshes.map((m) => m.userData.mat))); for (const m of ['wood', 'sand', 'perf']) assert.ok(used.has(m), `${m} is read`)
  const body = at('roof|door-r|door-l'), cabin = at('dash|seat-.|seat-rear|extra-(third-row-seats|carpet|boot-trim|roof-lining|pillar-trim|overhead-console)'); for (const i of [1, 2]) assert.ok(cabin.lo[i] > body.lo[i] - 0.01 && cabin.hi[i] < body.hi[i] + 0.01, `the cabin stays inside the body: ${cabin.lo} ${cabin.hi} in ${body.lo} ${body.hi}`)
  const top = (k: any) => Math.max(...k.kit.parts.filter((q: any) => /^(chassis|harness|coilover-r.)$/.test(q.id)).flatMap((q: any) => { q.group.updateWorldMatrix(true, true); return q.meshes.flatMap((m: any) => { const a = m.geometry.attributes.position, v = m.position.clone(), o: number[] = [0]; for (let i = 0; i < a.count; i++) { v.fromBufferAttribute(a, i).applyMatrix4(m.matrixWorld); if (v.x < -1) o.push(v.y) } return [o.reduce((x, y) => Math.max(x, y), 0)] }) }))
  assert.ok(top(c) < car.deck, `springs, wires and floor pan stay under the boot floor: ${top(c)}`); assert.ok(top(make(b, { ...car, deck: 0 })) > car.deck + 0.03, 'and would not without its height in the file')
  const keys = (k: any, id: string) => k.kit.parts.find((q: any) => q.id === id).meshes.find((q: any) => q.userData.mat === 'blue').geometry.attributes.position.count
  const [mine, yours] = [keys(c, 'door-r'), keys(c, 'door-l')]; assert.ok(mine > 2 * yours && yours > 0, `the driver has all window keys, the passenger one: ${mine} ${yours}`)
  assert.ok(at('steering-wheel').mid > 0.3, 'right-hand drive'); b.chassis.drive = 'left'; const l = make(b, car); assert.deepEqual([keys(l, 'door-l'), keys(l, 'door-r')], [mine, yours], 'the window keys move with the steering wheel'); assert.ok(at('steering-wheel', l).mid < -0.3 && at('gauges', l).mid < -0.3 && at('pedals', l).mid < -0.1, 'and it can be switched to the left')
})
test('the Lexus brings its own cabin, and its screens stay readable with the wheel on the left', () => {
  const car = files.find((c) => c.name.startsWith('Lexus')), b = buildFor(car), c = make(b, car, 1), ids = new Set(c.kit.parts.map((q) => q.id))
  for (const id of ['dash', 'screens', 'gauges', 'console', 'steering-wheel', 'pedals', 'seat-r', 'seat-l', 'seat-rear', 'extra-carpet', 'extra-boot-trim', 'extra-roof-lining', 'extra-pillar-trim']) assert.ok(ids.has(id), id)
  assert.ok(!ids.has('carpet') && !ids.has('deck'), 'the plain cabin and the shelf of the simple body make room')
  const body = extent(c, /^(roof|door-r|door-l)$/), cabin = extent(c, /^(dash|seat-.|seat-rear|extra-.*)$/); for (const i of [0, 1, 2]) assert.ok(cabin.lo[i] > (i ? body.lo[i] : -2.6) - 0.01 && cabin.hi[i] < (i ? body.hi[i] : 1.2) + 0.01, `the cabin stays inside the body: ${cabin.lo} ${cabin.hi} in ${body.lo} ${body.hi}`)
  const points = (k: any, id: string, m: string) => { const a = k.kit.parts.find((q: any) => q.id === id).meshes.find((q: any) => q.userData.mat === m).geometry.attributes.position.array, o: number[][] = []; for (let i = 0; i < a.length; i += 3) o.push([a[i], a[i + 1], a[i + 2]]); return o }
  b.chassis.drive = 'left'; const l = make(b, car, 1), line = (p: number[][], f: (z: number) => number) => p.map(([x, y, z]) => [x, y, f(z)].map((v) => v.toFixed(3)).join()).sort().join()
  assert.ok(points(c, 'gauges', 'lens').every((p) => p[2] > 0.1) && points(l, 'gauges', 'lens').every((p) => p[2] < -0.1), 'the instruments change sides')
  assert.equal(line(points(l, 'gauges', 'lens'), (z) => z + 0.81), line(points(c, 'gauges', 'lens'), (z) => z), 'their figures move across')
  assert.notEqual(line(points(l, 'gauges', 'lens'), (z) => -z), line(points(c, 'gauges', 'lens'), (z) => z), 'and are not turned into mirror writing')
})
test('pictures have the asked size and shape, and big HEIF files are cut into pieces phones can open', () => {
  assert.deepEqual(measure(3840, 16 / 9), [3840, 2160]); assert.deepEqual(measure(3840, 9 / 16), [2160, 3840]); assert.deepEqual(measure(1920, 1), [1920, 1920])
  for (const long of [1920, 3840, 7680]) for (const a of [16 / 9, 1, 4 / 5, 9 / 16, 1.593, 0.47]) for (const side of measure(long, a)) {
    const n = pieces(side); assert.equal(side % 8, 0); assert.ok(side / n <= 4096 && side % (n * 2) === 0, `${side} in ${n} even pieces`)
  }
})
test('backdrop rooms are lit, leave room for the car, and things in them cast shadows', () => {
  for (const name of ['studio', 'garage', 'design'] as const) {
    const r = room(name), floor = r.light([3, 0, 0], [0, 1, 0]), parts = r.bake()
    assert.ok(floor.every((v) => v > 0.3 && v < 3), `${name} floor light ${floor}`)
    assert.ok(parts.length > 5 && parts.length < 60, `${name} is drawn in ${parts.length} pieces`)
    for (const p of parts) {
      const a = p.g.attributes.position.array, c = p.g.attributes.color.array
      for (let i = 0; i < a.length; i += 3) {
        assert.ok([a[i], a[i + 1], a[i + 2], c[i], c[i + 1], c[i + 2]].every((v) => Number.isFinite(v)) && c[i] >= 0, `${name} ${p.group}`)
        assert.ok(!(Math.abs(a[i]) < 2.9 && Math.abs(a[i + 2]) < 1.3 && a[i + 1] < 2.3), `${name}: ${p.group} stands where the car goes`)
      }
    }
  }
  // a box on the floor keeps lamp light from the floor behind it
  const r = new Room([-5, 0, -5], [5, 4, 5], [0, 0, 0]); r.lamp('lamp', [-4, 1, 0], [0, 0.5, 0], [0, 0, 0.5], 0xffffff, 5, [1, 1])
  const spot = () => r.light([2, 0, 0], [0, 1, 0])[0], open = spot(); r.put('box', 0xffffff, new THREE.BoxGeometry(0.4, 2, 2).translate(0, 1, 0))
  assert.ok(open > 0, 'the lamp reaches the floor'); assert.equal(spot(), 0, 'and not through a box')
})
test('ready-made meshes are read, stretched and refused when damaged', () => {
  const pack = (a: ArrayBufferView) => Buffer.from(a.buffer, a.byteOffset, a.byteLength).toString('base64'), b = [pack(new Int16Array([0, 9000, 3000, 1000, 9000, 3000, 0, 9000, 4000])), pack(new Int8Array([0, 127, 0, 0, 127, 0, 0, 127, 0])), pack(new Uint16Array([0, 2, 1]))]
  const plain = files.find((c) => c.name.startsWith('Lexus')), cabin = (b: any, more = {}) => parseShape({ ...JSON.parse(JSON.stringify(plain)), cabin: { panels: [{ p: 'Tray', k: 'loft', m: 'trim', r: [[[0.05, 0.9, 0.35], [0.05, 0.9, 0.35]]], b }] }, ...more })
  const tray = (c: CarShape) => extent(make(buildFor(c), c), /^extra-tray$/), car = cabin(b), a = tray(car)
  near(a.lo[2], -0.4, 1e-3, 'left copy'); near(a.hi[2], 0.4, 1e-3, 'right copy'); near(a.hi[0], 0.1, 1e-3, 'its length')
  const wide = structuredClone(car); wide.width *= 1.05; assert.ok(tray(parseShape(wide)).hi[2] > 0.41, 'a cabin without a measured body stretches with its car too')
  for (const bad of [['', '', ''], ['%%', b[1], b[2]], [b[0], b[1], pack(new Uint16Array([0, 1, 7]))], [b[0], b[1]], 'no']) assert.equal(cabin(bad).cabin, undefined)
})
const same = (a: unknown, b: unknown, what: string) => assert.ok(JSON.stringify(a) === JSON.stringify(b), what) // the cars are far too long to print
/** A stand-in for the browser's small storage, with a limit like the real one. */
const pocket = (limit: number) => {
  const held = new Map<string, string>(), room = { n: limit }
  const box: any = new Proxy({ getItem: (k: string) => held.get(k) ?? null, removeItem: (k: string) => void held.delete(k), setItem: (k: string, v: string) => { let n = k.length + v.length; for (const [q, w] of held) if (q !== k) n += q.length + w.length; if (n > room.n) throw new Error('full'); held.set(k, v) } }, { ownKeys: () => [...held.keys()], getOwnPropertyDescriptor: (_, k) => ({ value: held.get(k as string), enumerable: true, configurable: true }) })
  ;(globalThis as any).localStorage = box; return { held, room }
}
test('big cars are stored once, and come back whole', async () => {
  const { held } = pocket(5.2e6), db = new Map<string, string>(), meshed = () => [...held.keys()].filter((k) => k.includes('mesh')).length; let full = false, puts = 0
  const shelf = async () => ({ all: async () => [...db].map(([k, v]) => [k, JSON.parse(v)] as [string, object]), put: async (l: [string, object][]) => { await new Promise((r) => setTimeout(r, 5)); if (full) return false; for (const [k, v] of l) { puts++; db.set(k, JSON.stringify(v)) } return true }, drop: (l: string[]) => { for (const k of l) db.delete(k) } })
  const big = files.filter((c) => c.skin || c.cabin), n = big.length
  await store.open(shelf()); assert.ok(await store.setCars(files), 'every car of the folder fits'); same(store.cars(), files, 'the car list comes back whole'); assert.equal(db.size, n); assert.equal(puts, n, 'each mesh is written once'); assert.equal(meshed(), 0)
  assert.ok([...held.values()].join().length < 2e5, 'the small storage only names them')
  const b = buildFor(big[0]); store.save(b); same(store.load(), b, 'a build is there at once'); same(whole(slim(b)), b, 'an undo step comes back whole'); assert.ok(slim(b).length < 12000, `and is short: ${slim(b).length}`)
  assert.ok(await store.setGarage([{ when: 1, build: b }])); same(store.garage()[0].build, b, 'and the garage')
  await store.open(shelf()); same(store.cars(), files, 'all of it is there after a restart'); assert.equal(puts, n)
  assert.ok(await store.setCars([])); store.save(fresh()); assert.equal(db.size, 1, 'the garage still needs one mesh'); assert.ok(await store.setGarage([])); assert.equal(db.size, 0, 'the others are dropped')
  // two cars in a row, without waiting for the first
  const one = store.setCars([big[0]]); assert.equal(store.cars().length, 1, 'a car is in the list while it is being stored'); const two = store.setCars([...store.cars(), big[1]]); assert.ok((await one) && (await two)); same(store.cars(), big.slice(0, 2), 'the later list wins'); assert.equal(db.size, 2)
  full = true; assert.equal(await store.setCars(big.slice(0, 4)), false, 'no room is reported'); same(store.cars(), big.slice(0, 2), 'and the old list stays'); full = false
  // what version 1.6 saved moves over, and so does what came before it
  held.clear(); db.clear(); await store.open(Promise.resolve(null)); assert.ok(await store.setCars(big.slice(0, 2))); assert.equal(meshed(), 2)
  await store.open(shelf()); assert.equal(meshed(), 0); assert.equal(db.size, 2); same(store.cars(), big.slice(0, 2), 'saves of 1.6 come along')
  held.clear(); db.clear(); held.set('boostline.cars', JSON.stringify([big[0]])); await store.open(shelf()); assert.ok(held.get('boostline.cars').length < 12000, 'an old list is rewritten'); assert.equal(db.size, 1); same(store.cars(), [big[0]], 'and is whole')
  await store.open(Promise.resolve(null)); delete (globalThis as any).localStorage
})
test('without a database the small storage is used as well as it can be', async () => {
  const { held, room } = pocket(5.2e6), some = files.filter((c) => c.skin).sort((a, b) => JSON.stringify(a).length - JSON.stringify(b).length).slice(0, 4); await store.open(Promise.resolve(null))
  for (const s of ['', 'a', 'ab', 'caf\u00e9 \ud83d\ude97 "x"', 'y'.repeat(40001)]) assert.equal(JSON.parse(expand(squeeze(JSON.stringify(s)))), s)
  assert.ok(await store.setCars(some)); same(store.cars(), some, 'the cars come back whole')
  const b = buildFor(some[0]); store.save(b); same(store.load(), b, 'and the build'); assert.ok(await store.setCars([some[0]])); assert.equal([...held.keys()].filter((k) => k.includes('mesh')).length, 1, 'meshes nothing needs are dropped')
  room.n = [...held].reduce((n, [k, v]) => n + k.length + v.length, 0) + 5e4; assert.equal(await store.setCars(some), false, 'no room is reported'); assert.equal(store.cars().length, 1, 'and the old list stays')
  delete (globalThis as any).localStorage
})
test('the mesh of a measured body follows its folds on both halves of the car', () => {
  for (const car of files.filter((c) => c.skin)) {
    const b = shell(car.skin), has = (lines: [number, number][][], want: [number, number][]) => lines.some((l) => l.length === want.length && want.every(([x, y]) => l.some((q) => Math.abs(q[0] - x) < 1e-9 && Math.abs(q[1] - y) < 1e-9)))
    for (const [name, lines] of Object.entries(b.creases)) if (car.skin.nets[name].axis !== 'z') for (const l of lines) {
      const wall = car.skin.nets[name].axis === 'w', middles = wall ? [0, b.U] : [0], x = l.map((q) => q[0]) // the wall is measured round the car, from the nose to the tail
      if (Math.min(...x) >= 0 && (!wall || Math.max(...x) <= b.U)) for (const m of middles) assert.ok(has(lines, l.map(([x, y]) => [2 * m - x, y])), `${car.name} ${name}: a fold is missing on the other side`)
    }
  }
})
test('a measured body stretches with its outline', () => {
  const car = files.find((c) => c.name.startsWith('Range')), size = (edit: (c: CarShape) => void) => { const s = structuredClone(car); edit(s); const v = parseShape(JSON.parse(JSON.stringify(s))); return extent(make(buildFor(v), v)) }
  const a = size(() => {})
  near(size((s) => { s.front += 0.15 }).hi[0], a.hi[0] + 0.15, 0.01, 'longer nose'); near(size((s) => { s.width *= 1.05 }).wide, a.wide * 1.05, 0.02, 'wider')
  near(size((s) => { s.roof = s.roof.map(([x, y]) => [x, y * 0.7]) }).tall, a.tall - 0.158, 0.03, 'chopped roof')
  assert.deepEqual(size(() => {}), a, 'and is left alone otherwise')
})
test('a car file survives being saved and loaded, and bad ones cannot break the app', () => {
  const b = buildFor(files[0]); b.colors.paint = '#123456'; b.edits = { 'door-r': { d: [{ c: [0, 0.8, 0.9], n: [0, 0, 1], r: 0.3, v: [0.05, 0, 0, 0] }] } }
  const again = buildFor(parseShape(JSON.parse(JSON.stringify(carFile(b, b.car)))))
  assert.deepEqual(again.car.roof, b.car.roof); assert.equal(again.colors.paint, '#123456'); assert.deepEqual(again.edits, b.edits); assert.deepEqual(again.body, b.body)
  assert.deepEqual(parse(JSON.stringify(b)).car, b.car)
  assert.throws(() => parseShape({ type: 'something' })); assert.throws(() => parseShape(null))
  const bad = parseShape({ type: 'boostline-car', v: 1, front: 1e9, rear: 'x', width: -4, tyre: 9, axleF: 0, doorF: 99, doorR: 99, shoulder: [[0, null]], roof: 'no', trims: [{ at: 'moon' }, null, { at: 'front', kind: 'panel', mat: 'paint', pts: [[0, 0]] }], setup: { tune: { bore: 9999, layout: 'W99' }, body: { wing: 'zzz' }, edits: { x: { p: ['a'], d: [{}] }, y: null } } })
  make(buildFor(bad), bad)
})
test('builds saved by version 1.0 still open', () => {
  const f = fresh() as any, b = parse(JSON.stringify({ v: 1, name: 'Old', tune: f.tune, body: { flare: 10, wing: 'gt', kit: 'race', hood: 'scoop', stripes: false }, chassis: { rim: 18, spokes: 5, dish: 25, ride: 25, brake: 'race', cage: true }, colors: f.colors, edits: {}, shapes: [], copies: [] }))
  assert.equal(b.body.splitter, 'race'); assert.equal(b.body.canards, true); assert.equal(b.body.graphics, 'none'); assert.equal(b.body.wing, 'gt'); assert.equal(b.car, null)
})
