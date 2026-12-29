import { useSyncExternalStore } from 'react'
import { ROOMS, type Sound } from './audio/engine'
import { BANDS, MAX_DB, PRESETS, type Preset } from './audio/presets'

export const SKINS = {
  indigo: { name: 'Indigo', accent: '#818CF8', deep: '#6366F1' },
  emerald: { name: 'Emerald', accent: '#1BE58C', deep: '#00B86B' },
  cyan: { name: 'Cyan', accent: '#3ADCF5', deep: '#0EA5C6' },
  ember: { name: 'Ember', accent: '#FF8A5C', deep: '#EF5A2A' },
} as const
export type Skin = keyof typeof SKINS

export interface Settings extends Sound {
  presetId: string | null
  custom: Preset[]
  skin: Skin
  volume: number
  muted: boolean
  loop: boolean
}

export const DEFAULTS: Settings = {
  gains: [...PRESETS[1].gains], presetId: 'bass-boost', custom: [],
  bass: 40, virtualizer: 60, clarity: 0, loudness: 20, reverb: 0, room: 'Room',
  preamp: 0, balance: 0, headroom: true, on: true,
  skin: 'indigo', volume: 0.85, muted: false, loop: true,
}

const KEY = 'liquid-glass-eq'
const clamp = (v: unknown, lo: number, hi: number, d: number) =>
  typeof v === 'number' && isFinite(v) ? Math.min(hi, Math.max(lo, v)) : d
const isGains = (g: unknown): g is number[] =>
  Array.isArray(g) && g.length === BANDS.length && g.every((v) => typeof v === 'number' && Math.abs(v) <= MAX_DB)

/** Saved data can be old or damaged: keep each field only if it is usable. */
export function restore(raw: string | null): Settings {
  let s: Partial<Settings> = {}
  try {
    s = JSON.parse(raw ?? '{}') ?? {}
  } catch {}
  const D = DEFAULTS
  const pct = (k: 'bass' | 'virtualizer' | 'clarity' | 'loudness' | 'reverb') => clamp(s[k], 0, 100, D[k])
  const flag = (k: 'headroom' | 'on' | 'muted' | 'loop') => (typeof s[k] === 'boolean' ? (s[k] as boolean) : D[k])
  const gains = isGains(s.gains)
  return {
    gains: gains ? s.gains! : [...D.gains],
    presetId: gains ? (typeof s.presetId === 'string' ? s.presetId : null) : D.presetId,
    custom: Array.isArray(s.custom)
      ? s.custom.filter((c) => c && typeof c.id === 'string' && typeof c.name === 'string' && isGains(c.gains))
          .map((c) => ({ id: c.id, name: c.name, gains: c.gains, icon: 'star' as const }))
      : [],
    bass: pct('bass'), virtualizer: pct('virtualizer'), clarity: pct('clarity'),
    loudness: pct('loudness'), reverb: pct('reverb'),
    room: ROOMS.includes(s.room!) ? s.room! : D.room,
    preamp: clamp(s.preamp, -12, 12, 0), balance: clamp(s.balance, -100, 100, 0),
    headroom: flag('headroom'), on: flag('on'), muted: flag('muted'), loop: flag('loop'),
    skin: s.skin && s.skin in SKINS ? s.skin : D.skin,
    volume: clamp(s.volume, 0, 1, D.volume),
  }
}

const read = () => {
  try {
    return localStorage.getItem(KEY)
  } catch {
    return null
  }
}

let state = restore(read())
const subs = new Set<() => void>()
let timer = 0

export const settings = {
  get: () => state,
  set(patch: Partial<Settings>) {
    state = { ...state, ...patch }
    subs.forEach((f) => f())
    clearTimeout(timer)
    timer = window.setTimeout(settings.flush, 200)
  },
  flush() {
    try {
      localStorage.setItem(KEY, JSON.stringify(state))
    } catch {}
  },
  subscribe(f: () => void) {
    subs.add(f)
    return () => void subs.delete(f)
  },
}
if (typeof window !== 'undefined') window.addEventListener('pagehide', settings.flush)

export const useSettings = () => useSyncExternalStore(settings.subscribe, settings.get)
export const allPresets = (s: Settings) => [...PRESETS, ...s.custom]
export const setBand = (i: number, db: number) =>
  settings.set({
    gains: state.gains.map((g, j) => (j === i ? Math.round(Math.min(MAX_DB, Math.max(-MAX_DB, db)) * 2) / 2 : g)),
    presetId: null,
  })
export const applyPreset = (p: Preset) => settings.set({ gains: [...p.gains], presetId: p.id, on: true })
export function stepPreset(dir: number) {
  const all = allPresets(state)
  const i = all.findIndex((p) => p.id === state.presetId)
  applyPreset(all[(i < 0 ? 0 : i + dir + all.length) % all.length])
}
