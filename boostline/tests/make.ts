import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { buildCar } from '../src/car'
import { CarShape, parseShape } from '../src/shape'
import { fresh } from '../src/state'

/** The car files that come with the app's source. */
export const files = readdirSync('../car-models').filter((f) => f.endsWith('.json')).map((f) => parseShape(JSON.parse(readFileSync('../car-models/' + f, 'utf8'))))
export const make = (b: ReturnType<typeof fresh>, car: CarShape, detail = 0.4) => {
  const t = b.tune, c = buildCar({ body: b.body, chassis: { ...(b.chassis as any), exhaust: t.exhaust, nitrous: t.nitrous, awd: t.awd }, engine: { layout: t.layout, bore: t.bore, stroke: t.stroke, induction: t.induction, turboSize: t.turboSize, nitrous: t.nitrous, cover: '' }, detail, car })
  assert.equal(new Set(c.kit.parts.map((p) => p.id)).size, c.kit.parts.length, 'part ids are unique')
  for (const p of c.kit.parts) for (const m of p.meshes) for (const k of ['position', 'normal']) assert.ok(m.geometry.attributes[k].array.length && m.geometry.attributes[k].array.every(Number.isFinite), `${car.name}: ${k} of ${p.id}`)
  return c
}
