import test from 'node:test'
import { PARTS, buildFor } from '../src/state'
import { BUILTIN } from '../src/shape'
import { files, make } from './make'

const share = +(import.meta.url.match(/parts-(\d)/)?.[1] ?? NaN), cars = [...BUILTIN, ...files] // build.mjs makes four copies of this file
test('every car takes every part, share ' + share, () => {
  for (const [k, car] of cars.entries()) {
    const n = Math.max(...Object.values(PARTS).map((v) => v.length))
    for (let i = 0; i < n; i++) if (Number.isNaN(share) || (i + k) % 4 === share) { // each pass fits the next choice of every part, so all choices are seen
      const b = buildFor(car)
      for (const [k, v] of Object.entries(PARTS)) { const [g, key] = k.split('.'); (b as any)[g][key] = v[i % v.length] }
      for (const [k, v] of Object.entries(b.body)) if (typeof v === 'boolean') (b.body as any)[k] = i % 2 === 0
      Object.assign(b.chassis, { harness: i % 2 === 0, cage: i % 2 === 0, bigger: i * 13, ride: i % 2 ? 80 : -150, spacer: 40, camber: 10, rim: [15, 24][i % 2] })
      make(b, car)
    }
  }
})
