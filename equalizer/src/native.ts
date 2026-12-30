import { bassDb, clarityDb } from './audio/engine'
import { headroomDb, responseDb } from './audio/response'
import { audio } from './audio/useAudioEngine'
import { allPresets, settings, type Settings } from './store'

/** Provided by the Android app (see android/). Absent in a browser. */
interface Bridge {
  apply(json: string): void
  playing(playing: boolean, title: string, artist: string): void
  /** Dips other apps' sound three times using one of four methods, and keeps that method. */
  test(method: number): void
  method(): number
  confirm(heard: boolean): void
  confirmed(): boolean
  status(): string
  isOn(): boolean
}
export const METHODS = 4
declare global {
  interface Window {
    NativeEq?: Bridge
    nativeCommand?: (c: string) => void
  }
}
export const native = typeof window === 'undefined' ? undefined : window.NativeEq

const FINE = 31
const ratio = (20000 / 20) ** (1 / FINE)
/** Upper edge of each band the Android effect uses. */
export const EDGES = Array.from({ length: FINE }, (_, i) => Math.round(20 * ratio ** (i + 1)))

/** Folds bands, bass and clarity into one 31-band curve for Android's system-wide effect. */
export function nativeSound(s: Settings) {
  const bass = bassDb(s.bass)
  const clar = clarityDb(s.clarity)
  const input = s.preamp + (s.loudness / 100) * 10 + (s.headroom ? headroomDb(s.gains, bass, clar) : 0)
  const bal = s.balance / 100
  const side = (cut: number) => (cut >= 1 ? -60 : 20 * Math.log10(1 - cut))
  return {
    on: s.on,
    edges: EDGES,
    gains: EDGES.map((e) => +responseDb(e / Math.sqrt(ratio), s.gains, bass, clar).toFixed(2)),
    left: +(input + side(Math.max(0, bal))).toFixed(2),
    right: +(input + side(Math.max(0, -bal))).toFixed(2),
    // For phones that only support Android's classic effects, which have bass on its own.
    tone: EDGES.map((e) => +responseDb(e / Math.sqrt(ratio), s.gains, 0, clar).toFixed(2)),
    bass: Math.round(s.bass * 10),
    loudness: Math.round(s.loudness * 10),
    virtualizer: Math.round(s.virtualizer * 10),
    label: allPresets(s).find((p) => p.id === s.presetId)?.name ?? 'Custom',
  }
}

export function connectNative() {
  if (!native) return
  if (!native.isOn()) settings.set({ on: false })
  let last = ''
  const push = () => {
    const json = JSON.stringify(nativeSound(settings.get()))
    if (json !== last) native.apply((last = json))
  }
  settings.subscribe(push)
  push()
  let seen = ''
  audio.subscribe(() => {
    const { playing, queue, index } = audio.get()
    const t = queue[index]
    const key = `${playing}|${t.id}`
    if (key !== seen) native.playing(playing, t.title, t.artist)
    seen = key
  })
  window.nativeCommand = (c) => {
    if (c === 'toggle') audio.toggle()
    else if (c === 'pause' && audio.get().playing) audio.toggle()
    else if (c === 'next') audio.go(1)
    else if (c === 'previous') audio.go(-1)
    else if (c === 'on' || c === 'off') settings.set({ on: c === 'on' })
  }
}
