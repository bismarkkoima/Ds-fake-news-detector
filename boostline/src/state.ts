import type { Edit } from './view'
import { Maps, Tune, autoTune } from './sim'

export interface Shape { id: string; kind: string; w: number; h: number; d: number }
export interface Build {
  v: 1; name: string
  tune: Tune
  body: { flare: number; wing: string; kit: string; hood: string; stripes: boolean }
  chassis: { rim: number; spokes: number; dish: number; ride: number; brake: string; cage: boolean }
  colors: { paint: string; paint2: string; rim: string; cover: string; glow: string }
  maps: Maps | null // null: the computer keeps the maps tuned by itself
  edits: Record<string, Edit>
  shapes: Shape[]
  copies: { id: string; of: string }[]
}
export const fresh = (): Build => ({
  v: 1, name: 'Night Run',
  tune: { layout: 'I6', bore: 86, stroke: 86, cr: 8.5, redline: 7200, cam: 1, headwork: 0, internals: 1, induction: 'turbo', boost: 1.0, turboSize: 0.45, intercooler: 1, injector: 750, fuel: 'p98', exhaust: 'sport', nitrous: 75, mass: 1480, tyre: 'semi' },
  body: { flare: 12, wing: 'street', kit: 'street', hood: 'vented', stripes: true },
  chassis: { rim: 18, spokes: 6, dish: 25, ride: 25, brake: 'sport', cage: true },
  colors: { paint: '#e8671b', paint2: '#1b2230', rim: '#d6dadf', cover: '#c41a20', glow: '#39ff6a' },
  maps: null, edits: {}, shapes: [], copies: [],
})
/** Reads a saved build, filling anything missing and refusing files that are not ours. */
export function parse(text: string): Build {
  const j = JSON.parse(text)
  if (!j || j.v !== 1 || !j.tune || !j.body) throw new Error('This is not a Boostline build file.')
  const f = fresh()
  const same = (a: any, b: any) => { for (const k in a) if (b && typeof b[k] === typeof a[k]) a[k] = b[k]; return a }
  const okMap = (m: any) => m && [m.fuel, m.ign].every((t) => Array.isArray(t) && t.length === 8 && t.every((r) => Array.isArray(r) && r.length === 10 && r.every(Number.isFinite)))
  const out: Build = {
    ...f, name: String(j.name ?? f.name).slice(0, 40), tune: same(f.tune, j.tune), body: same(f.body, j.body), chassis: same(f.chassis, j.chassis), colors: same(f.colors, j.colors),
    maps: okMap(j.maps) ? { fuel: j.maps.fuel, ign: j.maps.ign } : null, edits: j.edits && typeof j.edits === 'object' ? j.edits : {}, shapes: Array.isArray(j.shapes) ? j.shapes : [], copies: Array.isArray(j.copies) ? j.copies : [],
  }
  for (const k of Object.keys(out.colors)) if (!/^#[0-9a-f]{6}$/i.test(out.colors[k])) out.colors[k] = f.colors[k]
  const T: Record<string, string[]> = { layout: ['I3', 'I4', 'I5', 'I6', 'V6', 'V8', 'V10', 'V12', 'F4', 'F6'], induction: ['na', 'turbo', 'twin', 'super'], fuel: ['p95', 'p98', 'e85', 'race'], exhaust: ['stock', 'sport', 'race'], tyre: ['street', 'semi', 'slick'] }
  for (const k in T) if (!T[k].includes(out.tune[k])) out.tune[k] = fresh().tune[k]
  const L: Record<string, [number, number]> = { bore: [65, 110], stroke: [60, 110], cr: [7, 14], redline: [5000, 10000], boost: [0, 3], turboSize: [0, 1], injector: [200, 2500], nitrous: [0, 300], mass: [900, 2000], cam: [0, 3], headwork: [0, 2], internals: [0, 2], intercooler: [0, 2] }
  for (const k in L) out.tune[k] = Math.min(L[k][1], Math.max(L[k][0], out.tune[k]))
  return out
}
export const mapsOf = (b: Build): Maps => b.maps ?? autoTune(b.tune)

const KEY = 'boostline.current', GARAGE = 'boostline.garage'
const read = (k: string) => { try { return localStorage.getItem(k) } catch { return null } }
export const store = {
  load(): Build { try { const t = read(KEY); return t ? parse(t) : fresh() } catch { return fresh() } },
  save(b: Build) { try { localStorage.setItem(KEY, JSON.stringify(b)) } catch { /* storage full or blocked */ } },
  garage(): { when: number; build: Build }[] { try { return JSON.parse(read(GARAGE) ?? '[]') } catch { return [] } },
  setGarage(g: { when: number; build: Build }[]) { try { localStorage.setItem(GARAGE, JSON.stringify(g)); return true } catch { return false } },
}
