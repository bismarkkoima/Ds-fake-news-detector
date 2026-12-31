import test from 'node:test'
import assert from 'node:assert/strict'
import { LAYOUTS, LayoutId, cylinders, exhaustLift, intakeLift, pinHeight, strokeName } from '../src/layouts'
import { Tune, at, autoTune, boostAt, check, displacement, dyno, sprint } from '../src/sim'
import { buildCar } from '../src/car'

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
    const c = buildCar({ body: { flare: 0, wing: 'gt', kit: 'race', hood: 'scoop', stripes: true }, chassis: { rim: 18, spokes: 5, dish: 20, ride: 20, brake: 'race', exhaust: 'race', nitrous: 150, cage: true }, engine: { layout, bore: 95, stroke: 90, induction, turboSize: 0.5, nitrous: 150, cover: '' }, detail: 0.4 })
    c.update(123, 0, 0)
    assert.equal(new Set(c.kit.parts.map((p) => p.id)).size, c.kit.parts.length, `duplicate id in ${layout}`)
    for (const p of c.kit.parts) for (const m of p.meshes) {
      const a = m.geometry.attributes.position.array
      assert.ok(a.length && a.every(Number.isFinite), `${layout} ${induction} ${p.id}`)
      assert.ok(m.geometry.attributes.normal.array.every(Number.isFinite), `normals ${p.id}`)
    }
  }
})
