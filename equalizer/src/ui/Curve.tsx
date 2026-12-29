import { useEffect, useRef } from 'react'
import { bassDb, clarityDb } from '../audio/engine'
import { readMeter } from '../audio/meter'
import { BANDS, bandLabel } from '../audio/presets'
import { responseDb } from '../audio/response'
import { SKINS, setBand, settings, useSettings } from '../store'

const LO = Math.log(20)
const HI = Math.log(20000)
const fx = (f: number) => (Math.log(f) - LO) / (HI - LO)
const RANGE = 15
const fy = (d: number) => 0.5 - d / (RANGE * 2)

export function Curve() {
  const s = useSettings()
  const ref = useRef<HTMLCanvasElement>(null)
  const drag = useRef<{ y: number; v: number } | null>(null)

  useEffect(() => {
    const c = ref.current!
    const g = c.getContext('2d')!
    let raf = 0
    let drawn: unknown = null
    let size = ''
    let wasLive = true
    const draw = (now: number) => {
      raf = requestAnimationFrame(draw)
      const w = c.clientWidth
      const h = c.clientHeight
      if (!w) return
      const v = settings.get()
      const m = readMeter(now)
      const key = `${w}x${h}`
      if (!m.live && !wasLive && drawn === v && size === key) return
      wasLive = m.live || m.bands.some((b) => b > 0.005)
      drawn = v
      const k = Math.min(devicePixelRatio || 1, 2)
      if (size !== key) {
        size = key
        c.width = w * k
        c.height = h * k
      }
      g.setTransform(k, 0, 0, k, 0, 0)
      g.clearRect(0, 0, w, h)
      const { accent, deep } = SKINS[v.skin]

      g.lineWidth = 1
      for (const d of [-12, -6, 0, 6, 12]) {
        g.strokeStyle = d ? 'rgba(255,255,255,.07)' : 'rgba(255,255,255,.22)'
        g.beginPath()
        g.moveTo(0, fy(d) * h)
        g.lineTo(w, fy(d) * h)
        g.stroke()
      }

      // Live spectrum, one glass bar per slice of the log-frequency axis.
      const n = Math.max(28, Math.min(88, Math.floor(w / 9)))
      const fill = g.createLinearGradient(0, h, 0, 0)
      fill.addColorStop(0, `${deep}30`)
      fill.addColorStop(1, `${accent}d0`)
      g.fillStyle = fill
      const hz = m.rate / 2048
      for (let i = 0; i < n; i++) {
        const lo = Math.exp(LO + ((HI - LO) * i) / n) / hz
        const hi = Math.exp(LO + ((HI - LO) * (i + 1)) / n) / hz
        let e = 0
        if (hi - lo < 1) {
          const j = Math.floor(lo)
          e = m.bins[j] + (m.bins[j + 1] - m.bins[j]) * (lo - j)
        } else for (let j = Math.floor(lo); j < hi && j < 1024; j++) e = Math.max(e, m.bins[j])
        const bh = wasLive ? (e / 255) * h * 0.9 : 0
        if (bh < 1) continue
        g.beginPath()
        g.roundRect((i * w) / n + 1, h - bh, w / n - 2, bh, [3, 3, 0, 0])
        g.fill()
      }

      const bypass = v.on ? 1 : 0
      const path = (pts: [number, number][]) => {
        g.beginPath()
        g.moveTo(...pts[0])
        for (let i = 1; i < pts.length; i++) {
          const mx = (pts[i - 1][0] + pts[i][0]) / 2
          g.bezierCurveTo(mx, pts[i - 1][1], mx, pts[i][1], ...pts[i])
        }
      }
      // What the filters really do, bass and clarity stages included.
      const real: [number, number][] = []
      for (let x = 0; x <= w; x += 4) {
        const f = Math.exp(LO + ((HI - LO) * x) / w)
        real.push([x, fy(bypass * responseDb(f, v.gains, bassDb(v.bass), clarityDb(v.clarity))) * h])
      }
      g.setLineDash([3, 4])
      g.strokeStyle = 'rgba(255,255,255,.55)'
      path(real)
      g.stroke()
      g.setLineDash([])

      const pts = BANDS.map((f, i): [number, number] => [fx(f) * w, fy(bypass * v.gains[i]) * h])
      const full: [number, number][] = [[0, pts[0][1]], ...pts, [w, pts[9][1]]]
      path(full)
      g.lineTo(w, fy(0) * h)
      g.lineTo(0, fy(0) * h)
      g.fillStyle = `${accent}22`
      g.fill()
      for (const [lw, col] of [[9, `${accent}30`], [2.5, accent]] as const) {
        path(full)
        g.lineWidth = lw
        g.strokeStyle = col
        g.stroke()
      }
    }
    raf = requestAnimationFrame(draw)
    return () => cancelAnimationFrame(raf)
  }, [])

  return (
    <section className="card curve" aria-label="Spectrum and EQ curve">
      <div className="legend">
        <span><i className="solid" />Your curve, drag the dots</span>
        <span><i className="dash" />Actual response</span>
      </div>
      <div className="plot">
        <canvas ref={ref} aria-hidden="true" />
        {BANDS.map((hz, i) => (
          <button
            key={hz} tabIndex={-1} aria-hidden="true" className="node"
            style={{ left: `${fx(hz) * 100}%`, top: `${fy(s.on ? s.gains[i] : 0) * 100}%` }}
            onPointerDown={(e) => {
              e.currentTarget.setPointerCapture(e.pointerId)
              drag.current = { y: e.clientY, v: s.gains[i] }
            }}
            onPointerMove={(e) => {
              const d = drag.current
              if (d) setBand(i, d.v - ((e.clientY - d.y) / e.currentTarget.parentElement!.clientHeight) * RANGE * 2)
            }}
            onPointerUp={() => (drag.current = null)}
            onPointerCancel={() => (drag.current = null)}
            onDoubleClick={() => setBand(i, 0)}
          />
        ))}
      </div>
      <div className="axis num" aria-hidden="true">
        {[31, 125, 500, 2000, 8000].map((hz) => (
          <span key={hz} style={{ left: `${fx(hz) * 100}%` }}>{bandLabel(hz)}</span>
        ))}
      </div>
    </section>
  )
}
