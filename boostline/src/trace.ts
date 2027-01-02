import { curve, range } from './geo'
import { CarShape } from './shape'

interface Grip { x: number; y: number; hue: string; set(x: number, y: number): void }
/** Side view of the car as lines and dots, drawn over a photo, so a shape can be traced by hand. Nose points right. */
export class Trace {
  shape: CarShape | null = null
  photo: ImageBitmap | null = null
  place = { size: 1, x: 0, y: 0, flip: false, fade: 0.75 }
  done: (s: CarShape) => void = () => {}
  private held: number | null = null
  constructor(public canvas: HTMLCanvasElement) {
    const at = (e: PointerEvent) => { const r = canvas.getBoundingClientRect(), v = this.view(); return [(e.clientX - r.left - v.ox) / v.k, (v.oy - (e.clientY - r.top)) / v.k, v.k] }
    canvas.addEventListener('pointerdown', (e) => {
      if (!this.shape) return
      const [x, y, k] = at(e); let best = 26 / k
      this.grips().forEach((g, i) => { const d = Math.hypot(g.x - x, g.y - y); if (d < best) { best = d; this.held = i } })
      if (this.held !== null) canvas.setPointerCapture(e.pointerId)
    })
    canvas.addEventListener('pointermove', (e) => { if (this.held === null) return; const [x, y] = at(e); this.grips()[this.held].set(x, y); this.draw() })
    const end = () => { if (this.held === null) return; this.held = null; this.done(this.shape) }
    canvas.addEventListener('pointerup', end); canvas.addEventListener('pointercancel', end)
  }
  private view() {
    const W = this.canvas.clientWidth, H = this.canvas.clientHeight, s = this.shape
    const k = Math.min(W / ((s.front + s.rear) * 1.12), H / 2.9)
    return { W, H, k, ox: W / 2 - ((s.front - s.rear) / 2) * k, oy: H * 0.5 + k * 0.95 }
  }
  private lines() {
    const s = this.shape, sh = curve(s.shoulder), cr = curve(s.crown), rf = curve(s.roof)
    return { sh, hood: (x: number) => sh(x) + cr(x), top: (x: number) => sh(x) + cr(x) + rf(x), r0: Math.max(...s.roof.map((p) => p[0])), r1: Math.min(...s.roof.map((p) => p[0])) }
  }
  grips(): Grip[] {
    const s = this.shape, { hood, top } = this.lines(), out: Grip[] = []
    const lim = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v))
    const list = (pts: [number, number][], base: (x: number) => number, hue: string, lo: number) => pts.forEach((p, i) => {
      const edge = i === 0 || i === pts.length - 1
      out.push({ x: p[0], y: base(p[0]) + p[1], hue, set: (x, y) => {
        if (!(edge && lo > 0)) p[0] = lim(x, (pts[i + 1]?.[0] ?? -9) + 0.03, (pts[i - 1]?.[0] ?? 9) - 0.03)
        p[1] = edge && lo === 0 ? 0 : Math.max(lo, y - base(p[0]))
      } })
    })
    list(s.shoulder, () => 0, '#6dff8d', 0.4)
    list(s.roof, hood, '#54c8ff', 0)
    out.push({ x: s.front, y: 0.5, hue: '#ffe600', set: (x) => { s.front = lim(x, 1.5, 3) } }, { x: -s.rear, y: 0.5, hue: '#ffe600', set: (x) => { s.rear = lim(-x, 1.4, 3.2) } })
    out.push({ x: s.axleF, y: s.tyre, hue: '#ff8a10', set: (x) => { s.axleF = lim(x, 0.9, 1.9) } }, { x: s.axleR, y: s.tyre, hue: '#ff8a10', set: (x) => { s.axleR = lim(x, -1.9, -0.9) } })
    out.push({ x: s.axleF + s.arch * 0.707, y: s.tyre + s.arch * 0.707, hue: '#ff8a10', set: (x, y) => { s.arch = lim(Math.hypot(x - s.axleF, y - s.tyre), s.tyre + 0.02, 0.6) } })
    out.push({ x: s.axleF - s.tyre * 0.707, y: s.tyre * 0.293, hue: '#ff8a10', set: (x) => { s.tyre = lim((s.axleF - x) / 0.707, 0.26, 0.5); s.arch = Math.max(s.arch, s.tyre + 0.03) } })
    out.push({ x: 0, y: s.sill, hue: '#ffffff', set: (_, y) => { s.sill = lim(y, 0.1, 0.7) } }, { x: s.front - 0.12, y: s.sillF, hue: '#ffffff', set: (_, y) => { s.sillF = lim(y, 0.08, 0.8) } }, { x: -s.rear + 0.12, y: s.sillR, hue: '#ffffff', set: (_, y) => { s.sillR = lim(y, 0.08, 0.8) } })
    const fixed = !!s.skin // a measured body stretches with the main lines only
    for (const k of ['doorF', ...(s.doors === 4 ? ['doorM'] : []), ...(fixed ? [] : ['doorR', 'pillarC'])] as ('doorF' | 'doorM' | 'doorR' | 'pillarC')[]) out.push({ x: s[k], y: (s.sill + hood(s[k])) / 2, hue: '#ff6ad5', set: (x) => { s[k] = lim(x, -2.4, 1.3) } })
    if (!fixed) for (const k of ['roofF', 'roofR'] as const) out.push({ x: s[k], y: top(s[k]) - 0.1, hue: '#c58bff', set: (x) => { s[k] = lim(x, -2.4, 1.1) } })
    return out
  }
  draw() {
    const c = this.canvas, s = this.shape
    if (!s || !c.clientWidth) return
    const r = Math.min(devicePixelRatio, 2), { W, H, k, ox, oy } = this.view()
    c.width = W * r; c.height = H * r
    const g = c.getContext('2d'); g.scale(r, r); g.fillStyle = '#03080b'; g.fillRect(0, 0, W, H)
    if (this.photo) {
      const w = (s.front + s.rear) * 1.15 * k * this.place.size, h = (w * this.photo.height) / this.photo.width
      g.save(); g.globalAlpha = this.place.fade; g.translate(W / 2 + this.place.x * k, oy - h / 2 + h * 0.12 - this.place.y * k); if (this.place.flip) g.scale(-1, 1); g.drawImage(this.photo, -w / 2, -h / 2, w, h); g.restore()
    }
    const X = (x: number) => ox + x * k, Y = (y: number) => oy - y * k
    g.strokeStyle = '#3d7f9c'; g.lineWidth = 1; g.beginPath(); g.moveTo(0, oy); g.lineTo(W, oy); g.stroke()
    const line = (pts: [number, number][], col: string, w = 2) => { g.strokeStyle = col; g.lineWidth = w; g.beginPath(); pts.forEach(([x, y], i) => (i ? g.lineTo(X(x), Y(y)) : g.moveTo(X(x), Y(y)))); g.stroke() }
    const { sh, hood, top, r0, r1 } = this.lines()
    line(range(s.front, -s.rear, 90).map((x) => [x, sh(x)]), '#6dff8d'); line(range(s.front, -s.rear, 90).map((x) => [x, hood(x)]), '#6dff8d66', 1)
    line(range(r0, r1, 90).map((x) => [x, top(x)]), '#54c8ff')
    line([[s.front, sh(s.front)], [s.front, s.sillF], [s.axleF + s.arch, s.sillF]], '#ffe600'); line([[-s.rear, sh(-s.rear)], [-s.rear, s.sillR], [s.axleR - s.arch, s.sillR]], '#ffe600'); line([[s.axleF - s.arch, s.sill], [s.axleR + s.arch, s.sill]], '#ffffff')
    for (const x of [s.doorF, ...(s.doors === 4 ? [s.doorM] : []), s.doorR, s.pillarC]) line([[x, s.sill], [x, hood(x)]], '#ff6ad5', 1)
    for (const x of [s.roofF, s.roofR]) line([[x, hood(x)], [x, top(x)]], '#c58bff', 1)
    for (const ax of [s.axleF, s.axleR]) for (const q of [s.tyre, s.arch]) { g.strokeStyle = '#ff8a10'; g.lineWidth = 1.5; g.beginPath(); g.arc(X(ax), Y(s.tyre), q * k, 0, 7); g.stroke() }
    this.grips().forEach((p, i) => { g.fillStyle = i === this.held ? '#fff' : p.hue; g.strokeStyle = '#000'; g.lineWidth = 2; g.beginPath(); g.arc(X(p.x), Y(p.y), i === this.held ? 9 : 6, 0, 7); g.fill(); g.stroke() })
  }
}
