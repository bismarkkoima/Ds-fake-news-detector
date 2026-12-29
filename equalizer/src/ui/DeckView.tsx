import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react'
import { PerspectiveCamera, Vector3 } from 'three'
import { BANDS, MAX_DB, bandLabel } from '../audio/presets'
import { readMeter } from '../audio/meter'
import { Deck } from '../scene/deck'
import { KNOB_START, KNOB_SWEEP, LANDSCAPE, PORTRAIT, aim, type Layout } from '../scene/layout'
import { SKINS, setBand, settings, useSettings } from '../store'

export const db = (v: number) => `${v > 0 ? '+' : v < 0 ? '−' : ''}${Math.abs(v)}`
const KNOBS = [
  { key: 'bass', label: 'Bass Boost' },
  { key: 'virtualizer', label: 'Virtualizer' },
] as const

export function DeckView({ head }: { head: ReactNode }) {
  const s = useSettings()
  const wrap = useRef<HTMLDivElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const [layout, setLayout] = useState<Layout>(PORTRAIT)
  const [flat, setFlat] = useState(false)
  const deck = useRef<Deck | null>(null)
  const layoutRef = useRef(layout)
  layoutRef.current = layout

  useEffect(() => {
    try {
      deck.current = new Deck(canvas.current!)
    } catch {
      setFlat(true)
    }
    const ro = new ResizeObserver(([e]) => setLayout(e.contentRect.width >= 620 ? LANDSCAPE : PORTRAIT))
    ro.observe(wrap.current!.parentElement!)
    return () => {
      ro.disconnect()
      deck.current?.dispose()
      deck.current = null
    }
  }, [])

  useEffect(() => deck.current?.setAccent(SKINS[s.skin].accent, SKINS[s.skin].deep), [s.skin])

  useEffect(() => {
    const el = wrap.current!
    const cam = new PerspectiveCamera()
    const place = (c: PerspectiveCamera) => {
      const { clientWidth: w, clientHeight: h } = el
      const at = (x: number, y: number, z = 0) => {
        const v = new Vector3(x, y, z).project(c)
        return [((v.x + 1) / 2) * w, ((1 - v.y) / 2) * h]
      }
      const l = layoutRef.current
      const put = (sel: string, x: number, y: number, bw?: number, bh?: number) => {
        const n = el.querySelector<HTMLElement>(sel)
        if (!n) return
        n.style.transform = `translate(${x}px, ${y}px) translate(-50%, -50%)`
        if (bw) n.style.width = `${bw}px`
        if (bh) n.style.height = `${bh}px`
      }
      l.knobs.forEach((k, i) => {
        const [x, y] = at(k.x, k.y, 0.15)
        const [x1] = at(k.x + l.r + 0.42, k.y, 0.15)
        put(`[data-knob="${i}"]`, x, y, (x1 - x) * 2, (x1 - x) * 2)
      })
      l.faders.forEach((fx, i) => {
        const [xt, top] = at(fx, l.top, 0.3)
        const [xb, bottom] = at(fx, l.bottom, 0.3)
        const [xr] = at(fx + l.pitch / 2, 0, 0.3)
        const [xm] = at(fx, 0, 0.3)
        put(`[data-fader="${i}"]`, (xt + xb) / 2, (top + bottom) / 2, (xr - xm) * 2, bottom - top)
        const [dx, dy] = at(fx, l.dbY)
        put(`[data-db="${i}"]`, dx, dy)
        const [hx, hy] = at(fx, l.hzY)
        put(`[data-hz="${i}"]`, hx, hy)
      })
      const [a, hy] = at(l.head.x0, l.head.y)
      const [b] = at(l.head.x1, l.head.y)
      put('[data-head]', (a + b) / 2, hy, b - a)
    }
    deck.current?.build(layout)
    const fit = () => {
      deck.current?.resize(el.clientWidth, el.clientHeight)
      aim(cam, layout)
      place(cam)
    }
    const ro = new ResizeObserver(fit)
    ro.observe(el)
    fit()

    const still = matchMedia('(prefers-reduced-motion: reduce)')
    const lean = (e: globalThis.PointerEvent) => {
      if (e.pointerType === 'touch' || still.matches) return
      const r = el.getBoundingClientRect()
      const c = (v: number) => Math.max(-1, Math.min(1, v))
      deck.current?.lean(c((e.clientX - r.x - r.width / 2) / r.width), c(-(e.clientY - r.y - r.height / 2) / r.height))
    }
    // On a phone, tilting the device moves the reflections instead.
    let zero: [number, number] | null = null
    const gyro = (e: DeviceOrientationEvent) => {
      if (e.gamma == null || e.beta == null || still.matches || matchMedia('(pointer: fine)').matches) return
      zero ??= [e.gamma, e.beta]
      const c = (v: number) => Math.max(-1, Math.min(1, v / 25))
      const step = (v: number) => Math.round(v * 40) / 40
      deck.current?.lean(step(c(e.gamma - zero[0])), step(c(zero[1] - e.beta)))
    }
    addEventListener('pointermove', lean)
    addEventListener('deviceorientation', gyro)

    let raf = 0
    let prev = performance.now()
    const loop = (now: number) => {
      raf = requestAnimationFrame(loop)
      const dt = (now - prev) / 1000
      prev = now
      if (!el.offsetParent) return
      const v = settings.get()
      const d = deck.current
      if (d?.frame({ gains: v.gains, knobs: [v.bass / 100, v.virtualizer / 100], on: v.on }, readMeter(now), dt)) place(d.camera)
    }
    raf = requestAnimationFrame(loop)
    return () => {
      ro.disconnect()
      cancelAnimationFrame(raf)
      removeEventListener('pointermove', lean)
      removeEventListener('deviceorientation', gyro)
    }
  }, [layout])

  return (
    <div className={`deck ${flat ? 'flat' : ''} ${s.on ? '' : 'off'}`} style={{ aspectRatio: layout.aspect }} ref={wrap}>
      <canvas ref={canvas} aria-hidden="true" />
      <div data-head className="deck-head">{head}</div>
      {KNOBS.map((k, i) => (
        <Knob key={k.key} index={i} label={k.label} value={s[k.key]} onChange={(v) => settings.set({ [k.key]: v })} />
      ))}
      {BANDS.map((hz, i) => (
        <Fader key={hz} index={i} hz={hz} value={s.gains[i]} />
      ))}
    </div>
  )
}

const STEPS: Record<string, number> = { ArrowUp: 1, ArrowRight: 1, ArrowDown: -1, ArrowLeft: -1, PageUp: 6, PageDown: -6 }

function Knob({ index, label, value, onChange }: { index: number; label: string; value: number; onChange: (v: number) => void }) {
  const drag = useRef<{ angle: number; v: number } | null>(null)
  const angle = (e: PointerEvent<HTMLElement>) => {
    const r = e.currentTarget.getBoundingClientRect()
    return Math.atan2(e.clientY - r.y - r.height / 2, e.clientX - r.x - r.width / 2)
  }
  const clamp = (v: number) => Math.min(100, Math.max(0, v))
  const a = KNOB_START - (value / 100) * KNOB_SWEEP
  return (
    <div
      data-knob={index} className="knob" role="slider" tabIndex={0} aria-label={label}
      aria-valuemin={0} aria-valuemax={100} aria-valuenow={value} aria-valuetext={`${value}%`}
      style={{ '--v': value / 100, '--px': Math.cos(a), '--py': -Math.sin(a) } as React.CSSProperties}
      onPointerDown={(e) => {
        e.currentTarget.setPointerCapture(e.pointerId)
        drag.current = { angle: angle(e), v: value }
      }}
      onPointerMove={(e) => {
        const d = drag.current
        if (!d) return
        const now = angle(e)
        let step = now - d.angle
        if (step > Math.PI) step -= 2 * Math.PI
        if (step < -Math.PI) step += 2 * Math.PI
        d.angle = now
        d.v = clamp(d.v + (step / KNOB_SWEEP) * 100)
        onChange(Math.round(d.v))
      }}
      onPointerUp={() => (drag.current = null)}
      onPointerCancel={() => (drag.current = null)}
      onDoubleClick={() => onChange(0)}
      onKeyDown={(e) => {
        const to = e.key === 'Home' ? 0 : e.key === 'End' ? 100 : STEPS[e.key] ? value + STEPS[e.key] * 2 : null
        if (to === null) return
        e.preventDefault()
        onChange(clamp(to))
      }}
    >
      <b className="num">{value}%</b>
      <span>{label}</span>
    </div>
  )
}

function Fader({ index, hz, value }: { index: number; hz: number; value: number }) {
  const drag = useRef<{ y: number; v: number } | null>(null)
  const key = (e: KeyboardEvent) => {
    const to = e.key === 'Home' ? -MAX_DB : e.key === 'End' ? MAX_DB : STEPS[e.key] ? value + STEPS[e.key] / 2 : null
    if (to === null) return
    e.preventDefault()
    setBand(index, to)
  }
  return (
    <>
      <output data-db={index} className={`db num ${value ? 'lit' : ''}`}>{db(value)}</output>
      <div
        data-fader={index} className="fader" role="slider" tabIndex={0} aria-orientation="vertical"
        aria-label={`${bandLabel(hz)} hertz`} aria-valuemin={-MAX_DB} aria-valuemax={MAX_DB} aria-valuenow={value}
        aria-valuetext={`${db(value)} decibels`} style={{ '--v': (value + MAX_DB) / (2 * MAX_DB) } as React.CSSProperties}
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId)
          const r = e.currentTarget.getBoundingClientRect()
          const at = MAX_DB - ((e.clientY - r.y) / r.height) * 2 * MAX_DB
          // Grab the cap where it is; a press elsewhere on the track brings it to the finger.
          const v = Math.abs(at - value) < 2.6 ? value : at
          if (v !== value) setBand(index, v)
          drag.current = { y: e.clientY, v }
        }}
        onPointerMove={(e) => {
          const d = drag.current
          if (!d) return
          setBand(index, d.v - ((e.clientY - d.y) / e.currentTarget.clientHeight) * 2 * MAX_DB)
        }}
        onPointerUp={() => (drag.current = null)}
        onPointerCancel={() => (drag.current = null)}
        onDoubleClick={() => setBand(index, 0)}
        onKeyDown={key}
      />
      <span data-hz={index} className="hz num" aria-hidden="true">{bandLabel(hz)}</span>
    </>
  )
}
