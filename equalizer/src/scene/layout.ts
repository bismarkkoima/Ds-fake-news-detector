import { PerspectiveCamera, Vector3 } from 'three'
import { BANDS } from '../audio/presets'

/** World-space plan of the deck. Knobs and faders sit on the plane z = 0. */
export interface Layout {
  w: number
  h: number
  aspect: number
  knobs: { x: number; y: number }[]
  r: number
  faders: number[]
  pitch: number
  top: number
  bottom: number
  dbY: number
  hzY: number
  head: { x0: number; x1: number; y: number }
}

const row = (from: number, pitch: number) => BANDS.map((_, i) => from + i * pitch)

export const PORTRAIT: Layout = {
  w: 10, h: 15, aspect: 10.3 / 15,
  knobs: [{ x: -2.4, y: 5.05 }, { x: 2.4, y: 5.05 }], r: 1.72,
  faders: row(-4.23, 0.94), pitch: 0.94, top: 0.45, bottom: -5.75, dbY: 1.2, hzY: -6.55,
  head: { x0: -4.55, x1: 4.55, y: 2.25 },
}
export const LANDSCAPE: Layout = {
  w: 21, h: 10, aspect: 21.4 / 10,
  knobs: [{ x: -7.75, y: 2.35 }, { x: -7.75, y: -2.35 }], r: 1.62,
  faders: row(-3.9, 1.46), pitch: 1.46, top: 1.75, bottom: -3.35, dbY: 2.5, hzY: -4.1,
  head: { x0: -4.5, x1: 9.8, y: 3.85 },
}

export const KNOB_START = 1.25 * Math.PI // 7:30 on a clock face
export const KNOB_SWEEP = 1.5 * Math.PI

/** Looks up at the deck from slightly below, as if it lay on a stand in front of you. */
export function aim(cam: PerspectiveCamera, l: Layout, px = 0, py = 0) {
  cam.fov = 19
  cam.aspect = l.aspect
  cam.updateProjectionMatrix()
  const dir = new Vector3(px * 0.2, -0.24 + py * 0.12, 1).normalize()
  const at = new Vector3(0, 0, 0)
  const pts = [-1, 1].flatMap((x) => [-1, 1].map((y) => new Vector3((x * l.w) / 2, (y * l.h) / 2, 0)))
  let lo = 5
  let hi = 160
  for (let i = 0; i < 18; i++) {
    const d = (lo + hi) / 2
    cam.position.copy(dir).multiplyScalar(d)
    cam.lookAt(at)
    cam.updateMatrixWorld()
    const fits = pts.every((p) => {
      const q = p.clone().project(cam)
      return Math.abs(q.x) < 0.965 && Math.abs(q.y) < 0.965
    })
    if (fits) hi = d
    else lo = d
  }
}
