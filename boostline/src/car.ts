import { PI } from './geo'
import { Kit, Part } from './kit'
import { BodySpec, buildBody, surfaces } from './body'
import { ChassisSpec, buildChassis } from './chassis'
import { EngineBuild, EngineSpec, buildEngine } from './engine'
import { COUPE, CarShape, fitter } from './shape'
import { CABIN, morphOf, shiftOf } from './skin'
import * as THREE from 'three'

export interface CarSpec { body: BodySpec; chassis: Omit<ChassisSpec, 'tyre' | 'seats' | 'screens' | 'rhd'> & { drive: 'file' | 'left' | 'right'; rearSeats: boolean; bigger: number; spacer: number; camber: number }; engine: EngineSpec; detail: number; car?: CarShape }

/** A flat plate that keeps texture coordinates, so text can be printed on it. */
function printed(kit: Kit, shape: CarShape, spec: BodySpec) {
  const { side } = surfaces(spec, shape)
  const f = side(0, shape.plateF), own = shape.plate[0] > 0.05 && shape.plate[1] > 0.02, fg = new THREE.PlaneGeometry(own ? shape.plate[0] : 0.44, own ? shape.plate[1] : 0.1, 6, 2).toNonIndexed()
  fg.rotateY(PI / 2); fg.translate(f[0] + (shape.layered ? 0.028 : shape.slats ? 0.05 : 0.016), f[1], 0)
  const front = new Part('plate-f', 'Front number plate', 'body', 'Prints whatever you type on the Tune screen.', new THREE.Vector3(1.1, 0, 0)), fm = new THREE.Mesh(fg)
  fm.userData.mat = 'plate'; fm.name = 'Front number plate'; front.inner.add(fm); kit.parts.push(front)
  const p = side(PI, shape.plateR > 0 ? shape.plateR : shape.tailgate ? shape.split + (1 - shape.split) * 0.26 : 0.71), w = own ? shape.plate[0] : 0.52, h = own ? shape.plate[1] : 0.112
  const g = new THREE.PlaneGeometry(w, h, 6, 2).toNonIndexed()
  g.rotateY(-PI / 2); g.translate(p[0] - (shape.layered ? 0.022 : 0.012) + shape.plateIn, p[1], 0)
  const part = new Part('plate-r', 'Number plate', 'body', 'Prints whatever you type on the Tune screen.', new THREE.Vector3(-0.95, 0, 0))
  const m = new THREE.Mesh(g); m.userData.mat = 'plate'; m.name = 'Number plate'; part.inner.add(m)
  kit.parts.push(part)
}
export function buildCar(s: CarSpec) {
  const kit = new Kit(), shape = s.car ?? COUPE, fit = fitter(shape)
  const engine: EngineBuild = buildEngine(kit, s.engine, s.detail)
  const rhd = s.chassis.drive === 'file' ? shape.rhd : s.chassis.drive === 'right'
  // a car file can bring its own dash, screens and steering wheel
  const inside = shape.skin ?? shape.cabin
  const own = new Set(inside?.panels.map((t) => t.p).filter((p) => CABIN.includes(p) && !(p === 'seat' && s.chassis.harness) && !(p === 'seat-rear' && !s.chassis.rearSeats)))
  const chassis = buildChassis(kit, { ...s.chassis, tyre: shape.tyre + s.chassis.bigger / 1000, seats: s.chassis.rearSeats ? shape.seats : 2, screens: shape.screens, rhd, ownCabin: own.has('pedals'), own: shape.skin?.wheel }, { rear: engine.rear, exhaustOut: engine.exhaustOut, engineW: 0.4 }, s.detail)
  kit.parts = kit.parts.filter((p) => !own.has(p.id.replace(/^seat-[rl]$/, 'seat')))
  // the steering column stays with a wheel that came with the car, also after the body has been stretched
  const was = inside && own.has('steering-wheel') ? inside.from : null, moved = was && morphOf(was, shape), column = was && moved ? { warp: fitter({ ...shape, ...was }).warp, by: shiftOf(moved, 'steering-wheel') } : null
  const up = s.chassis.bigger / 1000, low = up - s.chassis.ride / 1000, body = low + fit.lift, camber = (s.chassis.camber * PI) / 180
  // wheels and arms keep their size and move with the axles; engine parts move as one block; the rest is stretched to fit
  const corner = /^(wheel|disc|caliper|hub|arm-low|arm-up|coilover)-(f|r)(r|l)$/, block = new Set(engine.parts.filter((p) => p.inner.position.lengthSq() > 0))
  const deck = fit.deck - low // the springs stay under the boot floor
  for (const p of kit.parts) {
    const c = corner.exec(p.id)
    if (c) {
      const side = c[3] === 'r' ? 1 : -1
      p.home.set(c[2] === 'f' ? fit.d : fit.dR, fit.dY + up, side * (fit.dT + (c[1] === 'wheel' ? s.chassis.spacer / 1000 : 0)))
      const top = c[1] === 'coilover' ? Math.max(...p.meshes.map((m) => { m.geometry.computeBoundingBox(); return m.geometry.boundingBox!.max.y })) : 0
      if (c[1] === 'coilover') for (const m of p.meshes) { // reaches from the arm up to the body, however tall the car is
        const a = m.geometry.attributes.position as THREE.BufferAttribute, more = Math.min(body - fit.dY - up, c[2] === 'r' ? Math.max(-0.25, deck - fit.dY - up + low - top) : Infinity)
        for (let i = 0; i < a.count; i++) a.setY(i, a.getY(i) + more * Math.min(1, Math.max(0, (a.getY(i) - 0.3) / 0.38)))
      }
      if (c[1] === 'wheel' || c[1] === 'disc') p.inner.rotation.x = -side * camber
    } else if (p.id === 'axles' || p.id === 'diff') p.home.set(fit.dR, fit.dY + up, 0)
    else if (p.id === 'front-diff') p.home.set(fit.d, fit.dY + up, 0)
    else if (p.id === 'driveshaft') {
      const len = new THREE.Box3().setFromBufferAttribute(p.meshes[0].geometry.attributes.position as THREE.BufferAttribute).max.x, x = p.inner.position.x
      const a = fit.X(x - len), b = fit.X(x + len)
      p.inner.scale.x = (b - a) / (2 * len); p.inner.position.x = (a + b) / 2; p.home.y = (body + fit.dY + up) / 2
    } else if (block.has(p)) p.home.set(fit.d, body, 0)
    else {
      if (column && p.id === 'column') for (const m of p.meshes) { column.warp(m.geometry, 'cabin'); m.geometry.translate(...column.by) }
      else for (const m of p.meshes) fit.warp(m.geometry, p.id === 'cage' ? 'cage' : p.sys === 'exhaust' ? 'pipe' : p.sys === 'interior' || p.id === 'steering-wheel' || p.id === 'column' ? 'cabin' : 'floor')
      if (p.id === 'harness') for (const m of p.meshes) fit.under(m.geometry)
      if (p.id === 'muffler' && inside?.panels.some((t) => t.p === 'Diffuser fins' || t.p === 'Exhaust tips')) p.home.x += 0.26 // an open diffuser with fins, or tips of its own: the muffler sits further forward, out of sight
      p.home.y = low - (p.id === 'ecu' && own.has('pedals') ? 0.2 : p.id === 'shifter' && own.has('console') ? 0.17 : 0) // a car with its own cabin hides the computer below the carpet and the gear linkage below its console
    }
  }
  const skin = kit.parts.length
  buildBody(kit, s.body, s.detail, shape, own, rhd !== shape.rhd)
  printed(kit, shape, s.body)
  // the column ends inside the hub of a wheel that came with the car
  const mine = own.has('steering-wheel') && kit.parts.find((p) => p.id === 'steering-wheel'), rod = kit.parts.find((p) => p.id === 'column')
  if (mine && rod) {
    const box = new THREE.Box3()
    for (const m of mine.meshes) box.union(new THREE.Box3().setFromBufferAttribute(m.geometry.attributes.position as THREE.BufferAttribute))
    const c = box.getCenter(new THREE.Vector3()), a = rod.meshes[0].geometry.attributes.position as THREE.BufferAttribute, r = new THREE.Box3().setFromBufferAttribute(a)
    let y = 0, n = 0
    for (let i = 0; i < a.count; i++) if (a.getX(i) < r.min.x + 0.02) { y += a.getY(i); n++ }
    for (let i = 0; i < a.count; i++) {
      const x = a.getX(i), t = Math.min(1, Math.max(0, (r.min.x + 0.42 - x) / 0.36))
      a.setXY(i, Math.max(x, c.x), a.getY(i) + t * t * (3 - 2 * t) * (c.y - y / n))
    }
  }
  for (const p of kit.parts.slice(skin)) p.home.y = low
  const update = (deg: number, turbo: number, wheel: number) => {
    engine.update(deg, turbo)
    for (const p of chassis.spin) p.inner.rotation.z = -wheel
  }
  return { kit, engine, update, low, at: [fit.d, body] }
}
