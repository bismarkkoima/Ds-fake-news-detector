import { useSyncExternalStore } from 'react'
import { settings } from '../store'
import { DEMOS, renderDemo } from './demo'
import { AudioGraph } from './engine'

export interface Track {
  id: string
  title: string
  artist: string
  url?: string
  demo?: string
}

interface Player {
  queue: Track[]
  index: number
  playing: boolean
  loading: boolean
  mic: boolean
  time: number
  duration: number
  error: string
}

let st: Player = {
  queue: DEMOS.map((d) => ({ id: d.id, title: d.title, artist: d.artist, demo: d.id })),
  index: 0, playing: false, loading: false, mic: false, time: 0, duration: 0, error: '',
}
const subs = new Set<() => void>()
const set = (p: Partial<Player>) => {
  st = { ...st, ...p }
  subs.forEach((f) => f())
}

let ctx: AudioContext | undefined
let graph: AudioGraph | undefined
let el: HTMLAudioElement | undefined
let micStream: MediaStream | undefined
let micNode: MediaStreamAudioSourceNode | undefined
let micAnalyser: AnalyserNode | undefined
let wanted = 0
const demoUrls = new Map<string, Promise<string>>()
const demoUrl = (id: string) => {
  if (!demoUrls.has(id)) {
    const p = renderDemo(id).then(URL.createObjectURL)
    p.catch(() => demoUrls.delete(id))
    demoUrls.set(id, p)
  }
  return demoUrls.get(id)!
}

const syncVolume = () => {
  const { volume, muted } = settings.get()
  graph?.setVolume(muted ? 0 : volume ** 2)
}

/** Built on the first tap, because browsers only allow sound after one. */
function boot() {
  if (!ctx) {
    ctx = new AudioContext({ latencyHint: 'interactive' })
    graph = new AudioGraph(ctx)
    graph.apply(settings.get())
    graph.output.connect(ctx.destination)
    el = new Audio()
    ctx.createMediaElementSource(el).connect(graph.input)
    el.ontimeupdate = () => set({ time: el!.currentTime })
    el.ondurationchange = () => set({ duration: isFinite(el!.duration) ? el!.duration : 0 })
    el.onplay = () => set({ playing: true })
    el.onpause = () => set({ playing: false })
    el.onended = () => {
      const last = st.index === st.queue.length - 1
      if (!last || settings.get().loop) audio.go(1)
    }
    settings.subscribe(() => {
      graph!.apply(settings.get())
      syncVolume()
    })
    syncVolume()
  }
  if (ctx.state !== 'running') void ctx.resume()
}

async function load(index: number, play: boolean) {
  const track = st.queue[index]
  if (!track) return
  boot()
  audio.stopMic()
  const job = ++wanted
  el!.pause()
  set({ index, time: 0, duration: 0, error: '', loading: true })
  try {
    const url = track.url ?? (await demoUrl(track.demo!))
    if (job !== wanted) return
    el!.src = url
    if (play) await el!.play()
    if ('mediaSession' in navigator)
      navigator.mediaSession.metadata = new MediaMetadata({ title: track.title, artist: track.artist })
  } catch (e) {
    const name = (e as DOMException).name
    if (job === wanted && name !== 'AbortError')
      set({
        error: name === 'NotAllowedError'
          ? 'Tap play again to start the sound.'
          : `This browser can't play "${track.title}". Try an MP3 or WAV version.`,
      })
  } finally {
    if (job === wanted) set({ loading: false })
  }
}

/** Microphone needs a top-level page; embedded previews are never given one. */
export const micAvailable = (() => {
  try {
    return window.top === window.self && !!navigator.mediaDevices?.getUserMedia
  } catch {
    return false
  }
})()

export const audio = {
  get: () => st,
  subscribe(f: () => void) {
    subs.add(f)
    return () => void subs.delete(f)
  },
  prepare: () => void demoUrl(DEMOS[0].id).catch(() => {}),
  analyser: () => (st.mic ? micAnalyser : graph?.analyser),
  reduction: () => (st.playing && graph ? graph.limiter.reduction : 0),
  toggle() {
    if (st.loading) return
    boot()
    if (st.playing) el!.pause()
    else if (el!.src && !st.mic && !st.error) void el!.play().catch(() => set({ error: 'Tap play again to start the sound.' }))
    else void load(st.index, true)
  },
  go(dir: number) {
    if (!st.queue.length) return
    if (dir < 0 && el && el.currentTime > 3) return audio.seek(0)
    void load((st.index + dir + st.queue.length) % st.queue.length, true)
  },
  pick: (i: number) => (i === st.index && el?.src && !st.mic ? audio.toggle() : void load(i, true)),
  seek(t: number) {
    if (!el?.src) return
    el.currentTime = t
    set({ time: t })
  },
  add(files: Iterable<File>) {
    const list = [...files]
    const ok = list.filter((f) => f.type.startsWith('audio/') || /\.(mp3|wav|flac|ogg|oga|opus|m4a|aac)$/i.test(f.name))
    if (!ok.length) return set({ error: list.length ? 'Those files are not audio. Use MP3, WAV, FLAC or OGG.' : '' })
    const at = st.queue.length
    set({
      queue: [
        ...st.queue,
        ...ok.map((f) => ({
          id: crypto.randomUUID?.() ?? String(Math.random()),
          title: f.name.replace(/\.[^.]+$/, '').replace(/_/g, ' '),
          artist: `${(f.name.split('.').pop() ?? '').toUpperCase()}, ${(f.size / 1e6).toFixed(1)} MB`,
          url: URL.createObjectURL(f),
        })),
      ],
    })
    void load(at, true)
  },
  remove(i: number) {
    const gone = st.queue[i]
    const queue = st.queue.filter((_, j) => j !== i)
    if (!queue.length) return
    const wasCurrent = i === st.index
    const play = st.playing
    set({ queue, index: i < st.index ? st.index - 1 : Math.min(st.index, queue.length - 1) })
    if (wasCurrent && el?.src) void load(st.index, play)
    if (gone.url) URL.revokeObjectURL(gone.url)
  },
  async startMic() {
    boot()
    el!.pause()
    try {
      micStream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
      })
      micNode = ctx!.createMediaStreamSource(micStream)
      // Visualiser only: never sent to the speakers, so it cannot howl.
      micAnalyser = new AnalyserNode(ctx!, { fftSize: 2048, smoothingTimeConstant: 0.82 })
      micNode.connect(micAnalyser)
      set({ mic: true, error: '' })
    } catch {
      set({ error: 'The microphone was not allowed. Turn it on in the browser’s site settings.' })
    }
  },
  stopMic() {
    if (!st.mic) return
    micStream?.getTracks().forEach((t) => t.stop())
    micNode?.disconnect()
    set({ mic: false })
  },
}

if (typeof navigator !== 'undefined' && 'mediaSession' in navigator) {
  const on = (a: MediaSessionAction, f: () => void) => {
    try {
      navigator.mediaSession.setActionHandler(a, f)
    } catch {}
  }
  on('play', audio.toggle)
  on('pause', audio.toggle)
  on('nexttrack', () => audio.go(1))
  on('previoustrack', () => audio.go(-1))
}

export function useAudioEngine() {
  return { ...useSyncExternalStore(audio.subscribe, audio.get), ...audio }
}
