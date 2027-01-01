import type { Edit } from './view'
import type { BodySpec } from './body'
import { CarShape, parseShape } from './shape'
import { Maps, Tune, autoTune } from './sim'

export interface Shape { id: string; kind: string; w: number; h: number; d: number }
export interface Build {
  v: 1; name: string
  car: CarShape | null // null: the built-in street coupe
  tune: Tune
  body: BodySpec
  chassis: { rim: number; spokes: number; dish: number; ride: number; brake: string; cage: boolean; style: string; tip: string; harness: boolean; twoTone: boolean; spacer: number; camber: number; bigger: number; drive: string; rearSeats: boolean }
  colors: { paint: string; paint2: string; rim: string; cover: string; glow: string; caliper: string; accent: string; leather: string }
  look: { finish: string; tint: number; smoke: boolean; plate: string; badge: string }
  maps: Maps | null // null: the computer keeps the maps tuned by itself
  edits: Record<string, Edit>
  shapes: Shape[]
  copies: { id: string; of: string }[]
}
export const fresh = (): Build => ({
  v: 1, name: 'Night Run', car: null,
  tune: { layout: 'I6', bore: 86, stroke: 86, cr: 8.5, redline: 7200, cam: 1, headwork: 0, internals: 1, induction: 'turbo', boost: 1.0, turboSize: 0.45, intercooler: 1, injector: 750, fuel: 'p98', exhaust: 'sport', nitrous: 75, mass: 1480, tyre: 'semi', drag: 0.66, awd: false },
  body: {
    flare: 12, bolt: false, fenderVents: false, wing: 'street', wingCarbon: false, bumper: 'open', splitter: 'street', skirts: 'street', diffuser: 'street', canards: false,
    hood: 'vented', hoodCarbon: false, pins: false, roof: 'none', roofCarbon: false, louvers: false, heads: 'twin', tails: 'round', fogs: false, mirrors: 'stock', graphics: 'blades', hook: false,
    steps: 'none', bar: 'none', snorkel: false, lightbar: false, flaps: false,
  },
  chassis: { rim: 18, spokes: 6, dish: 25, ride: 25, brake: 'sport', cage: true, style: 'star', tip: 'dual', harness: false, twoTone: false, spacer: 0, camber: 1, bigger: 0, drive: 'file', rearSeats: false },
  colors: { paint: '#e8671b', paint2: '#1b2230', rim: '#d6dadf', cover: '#c41a20', glow: '#39ff6a', caliper: '#c41a20', accent: '#c41a20', leather: '#202227' },
  look: { finish: 'metallic', tint: 1, smoke: false, plate: 'BOOST 01', badge: '' },
  maps: null, edits: {}, shapes: [], copies: [],
})
/** Keeps only well-formed part edits, so a file from someone else cannot break the view. */
function cleanEdits(j: any): Record<string, Edit> {
  const out: Record<string, Edit> = {}, nums = (a: any, n: number, m: number) => Array.isArray(a) && a.length === n && a.every((x) => Number.isFinite(x) && Math.abs(x) <= m)
  if (!j || typeof j !== 'object') return out
  for (const [id, e] of Object.entries<any>(j).slice(0, 2000)) {
    if (!e || typeof e !== 'object') continue
    const q: Edit = {}
    if (nums(e.p, 3, 50)) q.p = e.p
    if (nums(e.r, 3, 720)) q.r = e.r
    if (Number.isFinite(e.s)) q.s = Math.min(10, Math.max(0.05, e.s))
    if (/^#[0-9a-f]{6}$/i.test(e.color)) q.color = e.color
    if (e.hidden === true) q.hidden = true
    if (Array.isArray(e.d)) { const d = e.d.slice(0, 200).filter((b: any) => b && nums(b.c, 3, 50) && nums(b.n, 3, 2) && nums(b.v, 4, 2) && b.r > 0.005 && b.r < 10); if (d.length) q.d = d.map(({ c, n, r, v }: any) => ({ c, n, r, v })) }
    out[id] = q
  }
  return out
}
/** Reads a saved build, filling anything missing and refusing files that are not ours. */
export function parse(from: string | object): Build {
  const j: any = typeof from === 'string' ? JSON.parse(from) : from
  if (!j || j.v !== 1 || !j.tune || !j.body) throw new Error('This is not a Boostline build file.')
  const f = fresh()
  const same = (a: any, b: any) => { for (const k in a) if (b && typeof b[k] === typeof a[k]) a[k] = b[k]; return a }
  const okMap = (m: any) => m && [m.fuel, m.ign].every((t) => Array.isArray(t) && t.length === 8 && t.every((r) => Array.isArray(r) && r.length === 10 && r.every(Number.isFinite)))
  // builds from version 1.0 had one kit setting and a stripes switch
  const oldKit = j.body.kit, body = oldKit ? { ...j.body, splitter: oldKit === 'stock' ? 'none' : oldKit, skirts: oldKit === 'stock' ? 'none' : oldKit, diffuser: oldKit === 'stock' ? 'none' : oldKit, canards: oldKit === 'race', bumper: oldKit === 'stock' ? 'stock' : 'open', graphics: j.body.stripes ? 'blades' : 'none' } : j.body
  const out: Build = {
    ...f, name: String(j.name ?? f.name).slice(0, 40), car: j.car ? parseShape(j.car) : null, look: same(f.look, j.look), tune: same(f.tune, j.tune), body: same(f.body, body), chassis: same(f.chassis, j.chassis), colors: same(f.colors, j.colors),
    maps: okMap(j.maps) ? { fuel: j.maps.fuel, ign: j.maps.ign } : null, edits: cleanEdits(j.edits), shapes: Array.isArray(j.shapes) ? j.shapes : [], copies: Array.isArray(j.copies) ? j.copies : [],
  }
  for (const k of Object.keys(out.colors)) if (!/^#[0-9a-f]{6}$/i.test(out.colors[k])) out.colors[k] = f.colors[k]
  const T: Record<string, string[]> = { layout: ['I3', 'I4', 'I5', 'I6', 'V6', 'V8', 'V10', 'V12', 'F4', 'F6'], induction: ['na', 'turbo', 'twin', 'super'], fuel: ['p95', 'p98', 'e85', 'race'], exhaust: ['stock', 'sport', 'race'], tyre: ['street', 'semi', 'slick'] }
  for (const k in T) if (!T[k].includes(out.tune[k])) out.tune[k] = fresh().tune[k]
  for (const k in PARTS) { const [g, key] = k.split('.'); if (!PARTS[k].includes(out[g][key])) out[g][key] = fresh()[g][key] }
  const N: Record<string, [number, number]> = { 'body.flare': [0, 80], 'chassis.rim': [15, 24], 'chassis.spokes': [3, 16], 'chassis.dish': [0, 70], 'chassis.ride': [-150, 80], 'chassis.spacer': [0, 40], 'chassis.camber': [0, 10], 'chassis.bigger': [0, 80], 'look.tint': [0, 3] }
  for (const k in N) { const [g, key] = k.split('.'); out[g][key] = Math.min(N[k][1], Math.max(N[k][0], out[g][key])) }
  out.look.plate = out.look.plate.slice(0, 10); out.look.badge = out.look.badge.slice(0, 14)
  const L: Record<string, [number, number]> = { drag: [0.4, 1.6], bore: [65, 110], stroke: [60, 110], cr: [7, 14], redline: [5000, 10000], boost: [0, 3], turboSize: [0, 1], injector: [200, 2500], nitrous: [0, 300], mass: [900, 3500], cam: [0, 3], headwork: [0, 2], internals: [0, 2], intercooler: [0, 2] }
  for (const k in L) out.tune[k] = Math.min(L[k][1], Math.max(L[k][0], out.tune[k]))
  return out
}
/** Every allowed value for the settings that pick a part. */
export const PARTS: Record<string, string[]> = {
  'body.wing': ['none', 'lip', 'duck', 'street', 'gt', 'swan'], 'body.bumper': ['stock', 'open', 'mesh'], 'body.splitter': ['none', 'street', 'race'], 'body.skirts': ['none', 'street', 'race'], 'body.diffuser': ['none', 'street', 'race'],
  'body.hood': ['smooth', 'vented', 'scoop', 'cowl'], 'body.roof': ['none', 'scoop', 'fins', 'rack', 'rails'], 'body.heads': ['twin', 'led', 'round'], 'body.tails': ['round', 'bar'], 'body.mirrors': ['stock', 'race'],
  'body.graphics': ['none', 'blades', 'racing'], 'body.steps': ['none', 'board', 'slider'], 'body.bar': ['none', 'bull', 'winch'], 'chassis.brake': ['stock', 'sport', 'race'],
  'chassis.style': ['star', 'split', 'twin', 'flare', 'mesh', 'turbofan', 'turbine', 'double', 'steel', 'own'], 'chassis.tip': ['hidden', 'single', 'dual', 'quad', 'centre', 'side'], 'chassis.drive': ['file', 'left', 'right'], 'look.finish': ['gloss', 'metallic', 'pearl', 'satin', 'matte', 'chrome'],
}
/** A build that starts from a car file: its shape plus the parts and colours stored with it. */
export function buildFor(car: CarShape): Build {
  const s = car.setup ?? {}, f = fresh()
  const plain = { ...f.body, flare: 0, wing: 'none', bumper: 'stock', splitter: 'none', skirts: 'none', diffuser: 'none', hood: 'smooth', graphics: 'none' }
  const b = parse(JSON.stringify({ ...f, name: car.name, car, tune: { ...f.tune, ...s.tune }, body: { ...plain, ...s.body }, chassis: { ...f.chassis, ride: 0, cage: false, rearSeats: car.seats > 2, ...s.chassis }, colors: { ...f.colors, ...s.colors }, look: { ...f.look, ...s.look, badge: car.badge } }))
  b.edits = cleanEdits(s.edits)
  return b
}
/** The reverse: the car on screen as one file other people can load. */
export const carFile = (b: Build, base: CarShape): CarShape => ({ ...base, name: b.name, badge: b.look.badge, setup: { tune: b.tune, body: b.body, chassis: b.chassis, colors: b.colors, look: b.look, edits: b.edits } })
export const mapsOf = (b: Build): Maps => b.maps ?? autoTune(b.tune)

// ---- storage. The measured meshes of a car are big, so each is kept once under its own key; builds, undo steps and the car list only name it.
const CARS = 'boostline.cars', KEY = 'boostline.current', GARAGE = 'boostline.garage', MESH = 'boostline.mesh.'
const ids = new WeakMap<object, string>(), meshes = new Map<string, object>()
function idOf(o: object): string {
  const had = ids.get(o); if (had) return had
  const t = JSON.stringify(o); let a = 0xdeadbeef, b = 0x41c6ce57
  for (let i = 0; i < t.length; i++) { const c = t.charCodeAt(i); a = Math.imul(a ^ c, 2654435761); b = Math.imul(b ^ c, 1597334677) }
  const id = [a, b, t.length].map((n) => (n >>> 0).toString(36)).join('-'); ids.set(o, id); if (!meshes.has(id)) meshes.set(id, o); return id
}
/** A build, or a list of cars, as short text: every measured mesh is replaced by its name. */
export const slim = (x: unknown): string => JSON.stringify(x, (k, v) => ((k === 'skin' || k === 'cabin') && Array.isArray(v?.panels) ? { mesh: idOf(v) } : v))
/** The reverse of `slim`. */
export const whole = (t: string): any => JSON.parse(t, (k, v) => ((k === 'skin' || k === 'cabin') && typeof v?.mesh === 'string' ? meshOf(v.mesh) : v))
function meshOf(id: string): object | undefined {
  if (!meshes.has(id)) { const t = read(MESH + id); if (t) try { const o = JSON.parse(t); ids.set(o, id); meshes.set(id, o) } catch { /* damaged: the car falls back to its outline */ } }
  return meshes.get(id)
}
/** Two letters in one character: browsers count characters, so twice as many cars fit. */
export const squeeze = (t: string): string => {
  t = t.replace(/[^\x00-\x7f]/g, (c) => '\\u' + c.charCodeAt(0).toString(16).padStart(4, '0')); const out = ['\x01' + (t.length & 1)]
  for (let i = 0; i < t.length; i += 16384) { const n = Math.min(16384, t.length - i), u = new Uint16Array((n + 1) >> 1); for (let j = 0; j < n; j += 2) u[j >> 1] = t.charCodeAt(i + j) | ((t.charCodeAt(i + j + 1) || 0) << 7); out.push(String.fromCharCode(...u)) }
  return out.join('')
}
export const expand = (t: string): string => {
  if (t[0] !== '\x01') return t
  const out: string[] = []; for (let i = 2; i < t.length; i += 8192) { const n = Math.min(8192, t.length - i), u = new Uint8Array(n * 2); for (let j = 0; j < n; j++) { const c = t.charCodeAt(i + j); u[2 * j] = c & 127; u[2 * j + 1] = c >> 7 } out.push(String.fromCharCode(...u)) }
  const s = out.join(''); return t[1] === '1' ? s.slice(0, -1) : s
}
const read = (k: string) => { try { const t = localStorage.getItem(k); return t && expand(t) } catch { return null } }
/** Drops meshes that nothing names any more. */
function sweep(also = '') {
  const used = [CARS, KEY, GARAGE].map((k) => read(k) ?? '').join() + also
  for (const k of Object.keys(localStorage)) if (k.startsWith(MESH) && !used.includes(k.slice(MESH.length))) localStorage.removeItem(k)
}
function write(k: string, x: unknown): boolean {
  const t = slim(x), names = [...new Set([...t.matchAll(/"mesh":"([^"]+)"/g)].map((m) => m[1]))]
  const go = () => { for (const id of names) if (localStorage.getItem(MESH + id) === null) localStorage.setItem(MESH + id, squeeze(JSON.stringify(meshes.get(id)))); localStorage.setItem(k, t) }
  try { go() } catch {
    try { sweep(t); go() } catch {
      try { const old = localStorage.getItem(k); localStorage.removeItem(k); try { go() } catch { sweep(old ?? ''); if (old !== null) localStorage.setItem(k, old); return false } } catch { return false }
    }
  }
  try { sweep() } catch { /* blocked */ }
  return true
}
/** Saves from before 1.6 held every mesh in full, again and again; they are rewritten once. */
function tidy() { for (const k of [CARS, KEY, GARAGE]) { const t = read(k); if (t && /"(skin|cabin)":\{"(ref|panels)"/.test(t)) try { write(k, JSON.parse(t)) } catch { /* damaged: left as it is */ } } }
let listed = '', list: CarShape[] = []
export const store = {
  load(): Build { tidy(); try { const t = read(KEY); return t ? parse(whole(t)) : fresh() } catch { return fresh() } },
  save(b: Build) { write(KEY, b) },
  cars(): CarShape[] { try { const t = read(CARS) ?? '[]'; if (t !== listed) { list = whole(t).map(parseShape); listed = t } return [...list] } catch { return [] } },
  setCars(c: CarShape[]) { return write(CARS, c) },
  garage(): { when: number; build: Build }[] { try { return whole(read(GARAGE) ?? '[]') } catch { return [] } },
  setGarage(g: { when: number; build: Build }[]) { return write(GARAGE, g) },
}
