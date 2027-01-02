import { G, curve, lerp, smooth } from './geo'
import type { Mat } from './kit'
import * as THREE from 'three'
import { Cabin, Skin, parseCabin, parseSkin } from './skin'

type Pts = [number, number][]
/** Everything that makes one car look different from another. This is what a car file holds. Metres; x forward from mid-wheelbase, y up from the road. */
export interface CarShape {
  type: 'boostline-car'; v: 1; name: string
  front: number; rear: number; width: number          // nose, tail (both as distance from the middle) and full width
  axleF: number; axleR: number; tyre: number; arch: number; track: number // wheels; track is half the distance between them
  shoulder: Pts; crown: Pts; roof: Pts                // side window line, how much the middle rises above it, roof height above that
  roofW: number; lean: number                         // cabin width against the body, how far the side glass leans in
  doors: 2 | 4; cowl: number; doorF: number; doorM: number; doorR: number; pillarC: number // panel splits, front to back
  roofF: number; roofR: number                        // where the windshield ends and the rear window starts
  noseSquare: number; tailSquare: number              // 2 is an oval seen from above, 6 is a box
  noseRake: number; tailRake: number; crease: number; sill: number
  head: Pts; headRings: [number, number, number][]    // lamp outline and round lamps: angle around the car, height, radius
  tail: Pts; tailRings: [number, number, number][]
  mouth: Pts; duct: Pts; signal: Pts
  sillF: number; sillR: number                        // height of the bumpers' lower edges
  deck: number                                        // height of the lowest floor behind the rear seats; 0 when the file does not say
  taper: number; boxy: number                         // how much the cabin narrows to the back; 2 is a round cabin, 5 a square one
  split: number; tailgate: boolean                    // where the rear bumper ends; true for a car that opens at the back
  mirror: number; slats: number; plateF: number       // mirror size; solid grille bars (0 for a plain grille); front plate height
  lampSkew: number                                    // 1 keeps lamp bowls round, 0 leaves them out for slim LED lamps
  seats: number; rhd: boolean; screens: boolean; badge: string
  glassTop: number; glassEdge: number                 // where side windows end and the windshield starts, as angles up the cabin
  line: number; edge: number; archLip: number         // height of the body-side crease, radius of the shoulder edge, how far the wheel arch lips stand out
  kickAt: number                                      // height of that edge's rearmost point, as a fraction of the window
  kick: [number, number]                              // how far the last side window's rear edge leans forward, at the bottom and at the top
  lampSharp: number; tailLit: Pts                     // 0 gives lamps with hard corners, 0.5 soft ones; the lit area of the tail lamp, empty to fill it
  loops: number                                       // how many pairs of grille bars are joined at their ends, counted from the bottom
  handle: Mat; privacy: boolean                       // door handle finish; dark glass behind the front doors
  plan: Pts                                           // the corners seen from above as [x, z] points, front ones with x > 0 and rear ones with x < 0; empty for plain rounded corners
  noseProfile: Pts                                    // [height, how far the nose stands out there]; replaces noseRake
  tailProfile: Pts                                    // the same for the tail; replaces tailRake
  hoodEdge: Pts                                       // [distance from the middle, x] of the hood's front edge; empty for a straight one
  layered: boolean                                    // true when `sheets` draw the front: the bumper then becomes a dark recess behind them
  sheets: Sheet[]                                     // body panels described line by line
  wrap: number                                        // how far up the sides the rear bumper reaches, when layered
  plateR: number                                      // height of the rear plate up the tail, 0 for the usual place
  plateIn: number                                     // how deep the rear plate sits in a recess, m
  plate: [number, number]                             // number plate size
  trims: Trim[]                                       // any number of extra strips and panels, so a car file can describe its own details
  mirrorAt: [number, number, number]                  // middle of the right mirror; zeros for the usual place
  skin?: Skin                                         // a body measured from photographs; it takes the place of the panels described above
  cabin?: Cabin                                       // dash, seats and trims drawn piece by piece, for a car without a measured body; a skin brings its own
  setup?: any                                         // colours, engine and parts the car starts with
}
/** A panel described by its feature lines. 'sheet': rows of points, each [around, height, lift in metres], joined row to row with a hard edge on every row unless soft.
 *  'ring': one closed outline drawn as a bar of width w, as in a grille. Points starting at 0 are mirrored into one piece, others are made twice. Panels with the same name are one part. */
export interface Sheet { name: string; at: 'front' | 'rear'; kind: 'sheet' | 'ring'; mat: Mat; rows: number[][][]; w: number; lift: number; thick: number; curve: number; soft: boolean }
/** A strip (bead of given width) or a flat panel laid on the body. Points: front and rear use [angle from the middle, height 0..1], side uses [x, height], cabin uses [x, angle up from the window sill]. */
export interface Trim { name: string; at: 'front' | 'rear' | 'side' | 'cabin'; kind: 'strip' | 'panel'; mat: Mat; w?: number; lift?: number; sharp?: number; pts: Pts }

export const COUPE: CarShape = {
  type: 'boostline-car', v: 1, name: 'Street coupe',
  front: 2.22, rear: 2.27, width: 1.77, axleF: 1.28, axleR: -1.27, tyre: 0.325, arch: 0.372, track: 0.765,
  shoulder: [[2.25, 0.585], [2.0, 0.665], [1.65, 0.745], [1.28, 0.795], [0.8, 0.825], [0.2, 0.845], [-0.5, 0.865], [-1.0, 0.905], [-1.35, 0.93], [-1.8, 0.925], [-2.3, 0.885]],
  crown: [[2.0, 0], [1.85, 0.022], [1.6, 0.05], [1.28, 0.074], [0.8, 0.095], [0, 0.09], [-1.4, 0.06], [-1.95, 0.036], [-2.17, 0]],
  roof: [[0.98, 0], [0.8, 0.075], [0.5, 0.185], [0.2, 0.282], [0, 0.322], [-0.3, 0.338], [-0.7, 0.312], [-1.1, 0.225], [-1.45, 0.118], [-1.72, 0.035], [-1.86, 0]],
  roofW: 0.94, lean: 0.27, doors: 2, cowl: 0.93, doorF: 0.6, doorM: 0, doorR: -0.62, pillarC: -1.18, roofF: 0.13, roofR: -0.72,
  noseSquare: 3.1, tailSquare: 5, noseRake: 0.17, tailRake: 0.13, crease: 0.012, sill: 0.175,
  head: [[0.36, 0.8], [0.5, 0.75], [0.66, 0.78], [0.765, 0.92], [0.7, 1.08], [0.52, 1.1], [0.38, 1.0]], headRings: [[0.63, 0.92, 0.12], [0.5, 0.92, 0.105]],
  tail: [[0.33, 0.68], [0.74, 0.68], [0.78, 0.83], [0.73, 0.98], [0.33, 0.98], [0.29, 0.83]], tailRings: [[0.42, 0.83, 0.095], [0.535, 0.83, 0.095], [0.65, 0.83, 0.095]],
  plateIn: 0, sillF: 0.2, sillR: 0.2, deck: 0, taper: 0.2, boxy: 2.9, split: 0.58, tailgate: false, mirror: 1, slats: 0, plateF: 0.66, lampSkew: 1, seats: 2, rhd: false, screens: false, badge: '', glassTop: 0.6, glassEdge: 0.76, line: 0.87, edge: 0.034, archLip: 0.014, kick: [0, 0], lampSharp: 0.5, tailLit: [], loops: 0, handle: 'trim', privacy: false, plan: [], noseProfile: [], tailProfile: [], kickAt: 0.36, plateR: 0, wrap: 0.76, hoodEdge: [], layered: false, sheets: [], plate: [0, 0], trims: [], mirrorAt: [0, 0, 0],
  mouth: [[-0.37, 0.09], [0.37, 0.09], [0.4, 0.3], [0.35, 0.5], [-0.35, 0.5], [-0.4, 0.3]], duct: [[0.47, 0.12], [0.7, 0.14], [0.74, 0.3], [0.66, 0.42], [0.47, 0.42]], signal: [[0.55, 0.56], [0.78, 0.56], [0.8, 0.63], [0.56, 0.64]],
}
export const SEDAN: CarShape = {
  ...COUPE, name: 'Four-door sedan', line: 0.82, edge: 0.026, seats: 5,
  front: 2.24, rear: 2.32, width: 1.79, axleF: 1.36, axleR: -1.33, tyre: 0.325, arch: 0.37, track: 0.77,
  shoulder: [[2.3, 0.66], [2.05, 0.74], [1.7, 0.8], [1.36, 0.84], [0.9, 0.87], [0.2, 0.9], [-0.6, 0.925], [-1.33, 0.95], [-1.9, 0.955], [-2.4, 0.935]],
  crown: [[2.02, 0], [1.85, 0.024], [1.6, 0.045], [1.3, 0.06], [0.9, 0.078], [0, 0.075], [-1.4, 0.06], [-2.0, 0.035], [-2.2, 0]],
  roof: [[1.02, 0], [0.85, 0.09], [0.55, 0.225], [0.25, 0.345], [0, 0.4], [-0.35, 0.428], [-0.8, 0.41], [-1.15, 0.315], [-1.45, 0.155], [-1.62, 0.05], [-1.7, 0]],
  roofW: 0.93, lean: 0.24, doors: 4, cowl: 0.97, doorF: 0.68, doorM: -0.16, doorR: -0.93, pillarC: -1.22, roofF: 0.16, roofR: -0.9,
  noseSquare: 4.2, tailSquare: 5.6, noseRake: 0.1, tailRake: 0.09, crease: 0.016, sill: 0.19,
  head: [[0.33, 0.84], [0.62, 0.82], [0.79, 0.9], [0.8, 1.02], [0.62, 1.08], [0.35, 1.06]], headRings: [[0.63, 0.95, 0.09], [0.46, 0.95, 0.085]],
  tail: [[0.38, 0.74], [0.76, 0.74], [0.83, 0.86], [0.78, 1.0], [0.4, 0.98]], tailRings: [[0.48, 0.86, 0.075], [0.59, 0.86, 0.075], [0.7, 0.86, 0.07]],
  mouth: [[-0.34, 0.1], [0.34, 0.1], [0.36, 0.26], [0.33, 0.42], [-0.33, 0.42], [-0.36, 0.26]],
}
export const HATCH: CarShape = {
  ...COUPE, name: 'Hot hatch', line: 0.79, edge: 0.026, archLip: 0.018, seats: 4, tailgate: true, split: 0.5, taper: 0.12,
  front: 2.02, rear: 1.93, width: 1.74, axleF: 1.27, axleR: -1.28, tyre: 0.315, arch: 0.36, track: 0.755,
  shoulder: [[2.05, 0.68], [1.85, 0.76], [1.55, 0.83], [1.27, 0.87], [0.8, 0.905], [0.1, 0.935], [-0.6, 0.955], [-1.28, 0.985], [-1.7, 0.99], [-2.0, 0.975]],
  crown: [[1.8, 0], [1.68, 0.028], [1.5, 0.05], [1.2, 0.07], [0.8, 0.085], [0, 0.08], [-1.3, 0.05], [-1.83, 0]],
  roof: [[1.0, 0], [0.84, 0.095], [0.55, 0.245], [0.25, 0.37], [0, 0.418], [-0.5, 0.44], [-1.0, 0.422], [-1.35, 0.37], [-1.58, 0.225], [-1.74, 0.07], [-1.8, 0]],
  roofW: 0.935, lean: 0.22, doors: 2, cowl: 0.95, doorF: 0.62, doorM: 0, doorR: -0.6, pillarC: -1.28, roofF: 0.14, roofR: -1.31,
  noseSquare: 3.5, tailSquare: 5, noseRake: 0.1, tailRake: 0.06, crease: 0.018, sill: 0.18,
  head: [[0.42, 0.8], [0.62, 0.78], [0.78, 0.92], [0.76, 1.08], [0.58, 1.1], [0.43, 1.0]], headRings: [[0.6, 0.94, 0.115]],
  tail: [[0.52, 0.7], [0.75, 0.68], [0.83, 0.85], [0.78, 1.05], [0.56, 1.02]], tailRings: [[0.62, 0.86, 0.085], [0.73, 0.86, 0.06]],
}
export const BUILTIN = [COUPE, SEDAN, HATCH]

const LIMIT: Record<string, [number, number]> = {
  front: [1.5, 3], rear: [1.4, 3.2], width: [1.4, 2.2], axleF: [0.9, 1.9], axleR: [-1.9, -0.9], tyre: [0.26, 0.5], arch: [0.3, 0.6], track: [0.62, 0.98], roofW: [0.75, 1], lean: [0, 0.45],
  cowl: [0.3, 1.6], doorF: [0.1, 1.3], doorM: [-0.8, 0.8], doorR: [-1.5, 0], pillarC: [-2.4, -0.4], roofF: [-0.5, 1.1], roofR: [-2.4, 0], noseSquare: [2, 8], tailSquare: [2, 8], noseRake: [0, 0.4], tailRake: [0, 0.4], crease: [0, 0.04], sill: [0.1, 0.7],
  sillF: [0.08, 0.8], sillR: [0.08, 0.8], taper: [-0.2, 0.35], kickAt: [0.1, 0.95], plateR: [0, 0.95], plateIn: [0, 0.25], wrap: [0.2, 0.98], boxy: [2.2, 6], split: [0.2, 0.8], mirror: [0.6, 2], slats: [0, 14], plateF: [0.1, 0.9], lampSkew: [0, 1], seats: [2, 9], deck: [0, 1.1], glassTop: [0.5, 0.74], line: [0.5, 0.92], edge: [0.012, 0.07], archLip: [0, 0.05], lampSharp: [0, 0.5], loops: [0, 8], glassEdge: [0.62, 0.85],
}
const MATS: Mat[] = ['paint', 'paint2', 'trim', 'black', 'chrome', 'alu', 'steel', 'carbon', 'lens', 'redlens', 'amber', 'glass', 'rubber', 'white', 'red', 'yellow', 'gloss', 'dark', 'graphite', 'iron', 'wine', 'clear', 'privacy', 'leather', 'accent', 'seam', 'cloth', 'blue', 'spark', 'bronze', 'green', 'silver', 'linen', 'wood', 'sand', 'perf']
/** Reads a car file. Missing values come from the coupe; numbers are held to sizes the builder can handle. */
export function parseShape(j: any): CarShape {
  if (!j || j.type !== 'boostline-car' || j.v !== 1) throw new Error('This is not a Boostline car file.')
  const s = structuredClone(COUPE) as any
  s.name = String(j.name ?? 'My car').slice(0, 40)
  for (const [k, [a, b]] of Object.entries(LIMIT)) if (Number.isFinite(j[k])) s[k] = Math.min(b, Math.max(a, j[k]))
  s.doors = j.doors === 4 ? 4 : 2
  for (const k of ['tailgate', 'rhd', 'screens', 'privacy', 'layered']) s[k] = j[k] === true
  if (Array.isArray(j.kick) && j.kick.length === 2) s.kick = [clampN(j.kick[0], 0, 0.6, 0), clampN(j.kick[1], 0, 0.8, 0)]
  if (MATS.includes(j.handle)) s.handle = j.handle
  s.glassEdge = Math.max(s.glassEdge, s.glassTop + 0.04)
  s.badge = String(j.badge ?? '').slice(0, 14); s.slats = Math.round(s.slats)
  s.trims = (Array.isArray(j.trims) ? j.trims : []).slice(0, 60).filter((t: any) => t && ['front', 'rear', 'side', 'cabin'].includes(t.at) && ['strip', 'panel'].includes(t.kind) && MATS.includes(t.mat)
    && Array.isArray(t.pts) && t.pts.length >= (t.kind === 'strip' ? 2 : 3) && t.pts.length <= 40 && t.pts.every((p: any) => Array.isArray(p) && p.length === 2 && p.every(Number.isFinite)))
    .map((t: any) => ({ name: String(t.name ?? 'Trim').slice(0, 40), at: t.at, kind: t.kind, mat: t.mat, pts: t.pts, w: clampN(t.w, 0.004, 0.3, 0.02), lift: clampN(t.lift, 0.001, 0.12, 0.006), sharp: clampN(t.sharp, 0, 0.5, 0.35) }))
  if (Array.isArray(j.plate) && j.plate.length === 2) s.plate = [clampN(j.plate[0], 0, 0.7, 0), clampN(j.plate[1], 0, 0.4, 0)]
  s.sheets = (Array.isArray(j.sheets) ? j.sheets : []).slice(0, 80).filter((t: any) => t && ['front', 'rear'].includes(t.at) && ['sheet', 'ring'].includes(t.kind) && MATS.includes(t.mat) && Array.isArray(t.rows)
    && t.rows.length >= (t.kind === 'ring' ? 1 : 2) && t.rows.length <= 14 && t.rows.every((r: any) => Array.isArray(r) && r.length === t.rows[0].length && r.length >= 2 && r.length <= 40 && r.every((p: any) => Array.isArray(p) && p.length >= 2 && p.length <= 3 && p.every(Number.isFinite) && Math.abs(p[0]) <= 1.6 && Math.abs(p[1]) <= 1.3 && Math.abs(p[2] ?? 0) <= 0.3)))
    .map((t: any) => ({ name: String(t.name ?? 'Panel').slice(0, 40), at: t.at, kind: t.kind, mat: t.mat, rows: t.rows, w: clampN(t.w, 0.004, 0.2, 0.02), lift: clampN(t.lift, 0, 0.2, 0), thick: clampN(t.thick, 0, 0.1, 0.02), curve: clampN(t.curve, 0, 0.5, 0), soft: t.soft === true }))
  if (Array.isArray(j.mirrorAt) && j.mirrorAt.length === 3 && j.mirrorAt.some((v: any) => v !== 0)) s.mirrorAt = [clampN(j.mirrorAt[0], -0.5, 1.6, 0), clampN(j.mirrorAt[1], 0.6, 1.8, 0), clampN(j.mirrorAt[2], 0.7, 1.3, 0)]
  if (j.setup && typeof j.setup === 'object') s.setup = j.setup
  for (const k of ['shoulder', 'crown', 'roof', 'head', 'headRings', 'tail', 'tailRings', 'mouth', 'duct', 'signal', 'tailLit', 'plan', 'noseProfile', 'tailProfile', 'hoodEdge']) {
    const n = k.endsWith('Rings') ? 3 : 2, min = k.endsWith('Rings') ? 1 : 3
    if (Array.isArray(j[k]) && j[k].length >= min && j[k].length <= 40 && j[k].every((p: any) => Array.isArray(p) && p.length === n && p.every(Number.isFinite))) s[k] = j[k]
  }
  for (const k of ['shoulder', 'crown', 'roof']) { s[k] = [...s[k]].sort((a, b) => b[0] - a[0]).filter((p, i, l) => !i || l[i - 1][0] - p[0] > 0.01) }
  // the splits must run front to back or panels would fold over each other
  s.axleF = Math.min(s.axleF, s.front - s.arch - 0.12); s.axleR = Math.max(s.axleR, -s.rear + s.arch + 0.12)
  s.doorF = Math.min(s.doorF, s.axleF - s.arch - 0.02)
  if (s.doors === 4) { s.doorR = Math.max(s.doorR, s.axleR + s.arch + 0.02); s.doorM = Math.min(s.doorF - 0.4, Math.max(s.doorR + 0.4, s.doorM)) }
  else s.doorR = Math.min(s.doorF - 0.5, s.doorR)
  s.pillarC = Math.min(s.doorR - 0.12, s.pillarC)
  s.skin = parseSkin(j.skin, MATS, s)
  s.cabin = s.skin ? undefined : parseCabin(j.cabin, MATS, s)
  return s
}
const clampN = (x: any, a: number, b: number, d: number) => (Number.isFinite(x) ? Math.min(b, Math.max(a, x)) : d)
export const roofTop = (s: CarShape) => { const r = curve(s.roof), a = curve(s.shoulder), c = curve(s.crown); return Math.max(...s.roof.map(([x]) => r(x) + a(x) + c(x))) }

/** Moves parts drawn for the original coupe to where they belong in another car. The engine zone keeps its size. */
export function fitter(s: CarShape) {
  const d = s.axleF - COUPE.axleF
  const map: Pts = [[-COUPE.rear, -s.rear], [COUPE.axleR, s.axleR], [-0.62, Math.max(s.axleR + 0.6, -0.62 + (s.axleR - COUPE.axleR) * 0.5)], [0.75, 0.75 + d], [1.7, 1.7 + Math.min(d, s.front - 0.45 - 1.7)], [COUPE.front, s.front]]
  const X = (x: number) => { let i = 0; while (i < map.length - 2 && x > map[i + 1][0]) i++; return lerp(map[i][1], map[i + 1][1], (x - map[i][0]) / (map[i + 1][0] - map[i][0])) }
  const wide = (s.width - COUPE.width) / 2, lift = s.sill - COUPE.sill, tall = roofTop(s) - roofTop(COUPE)
  // seats rise with the floor and part of the extra roof height; a cage follows the roof all the way
  const seat = (tall - lift) * 0.5, cageK = (roofTop(s) - 0.12 - 0.22 - lift) / (roofTop(COUPE) - 0.12 - 0.22)
  const warp = (g: G, how: 'floor' | 'cabin' | 'cage' | 'pipe' = 'floor') => {
    const a = g.attributes.position as THREE.BufferAttribute
    for (let i = 0; i < a.count; i++) {
      const x0 = a.getX(i), y = a.getY(i), z = a.getZ(i)
      a.setXYZ(i, X(x0), how === 'cage' ? 0.22 + lift + (y - 0.22) * cageK : y + lift * (how === 'pipe' ? 1 - 0.7 * smooth(0.6, 1.7, -x0) : 1) + (how === 'cabin' ? seat * smooth(0.24, 0.42, y) : 0), z + (Math.sign(z) * Math.max(0, Math.abs(z) - 0.35) / 0.535) * wide)
    }
  }
  // a car file can say how low its boot floor is: springs, wires and the floor pan then stay under it
  const deck = s.deck > 0 ? s.deck - 0.02 : Infinity
  const under = (g: G) => { const a = g.attributes.position as THREE.BufferAttribute; for (let i = 0; i < a.count; i++) if (a.getX(i) < s.axleR + 0.45 && a.getY(i) > deck) a.setY(i, deck + (a.getY(i) - deck) * 0.05) }
  return { X, warp, deck, under, d, dR: s.axleR - COUPE.axleR, dT: s.track - COUPE.track, dY: s.tyre - COUPE.tyre, lift }
}
