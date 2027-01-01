import * as THREE from 'three'
import { buildCar } from './car'
import { EngineBuild } from './engine'
import { G, at, box, cyl, gear, plate, poly, spring, turned, PI } from './geo'
import { Imported, exportModel, importModel, save } from './io'
import { Kit, Part, SYSTEMS, Sys } from './kit'
import { FILES, Format, encode, measure } from './picture'
import { Backdrop } from './stage'
import { LAYOUTS, strokeName } from './layouts'
import { MapView } from './mapview'
import { FUELS, LOAD, Point, RPM, Warning, at as sample, boostAt, boosted, check, displacement, dyno, knockLimit, sprint } from './sim'
import { Sound } from './sound'
import { BUILTIN, COUPE, CarShape, parseShape, roofTop } from './shape'
import { Build, Shape, buildFor, carFile, fresh, mapsOf, parse, slim, store, whole } from './state'
import { Trace } from './trace'
import { Bend, Seat, Shade, View } from './view'

type Attrs = Record<string, any>
function h(tag: string, attrs: Attrs = {}, ...kids: any[]): any {
  const e = document.createElement(tag)
  for (const [k, v] of Object.entries(attrs)) {
    if (v === undefined || v === false) continue
    if (k.startsWith('on')) e.addEventListener(k.slice(2), v)
    else if (k === 'style') e.style.cssText = v
    else e.setAttribute(k, v === true ? '' : String(v))
  }
  e.append(...kids.flat(9).filter((x) => x !== null && x !== undefined && x !== false))
  return e
}
const MODES = [['car', 'Car'], ['engine', 'Engine'], ['tune', 'Tune'], ['map', 'Map'], ['dyno', 'Dyno'], ['files', 'Files']] as const
type Mode = (typeof MODES)[number][0]

let build = store.load()
let mode: Mode = 'car'
let car: { kit: Kit; engine: EngineBuild; at: number[]; update(d: number, t: number, w: number): void }
let imported: Imported | null = null
let run: Point[] = [], lastRun: Point[] = [], warnings: Warning[] = [], times = sprint(build.tune, mapsOf(build))
let open = new Set<string>(), search = '', editTool: 'p' | 'r' | 's' | 'd' = 'p', bothSides = true, tuneTab = 'power', garageOpen = false
let detail = Number(safe('boostline.detail')) || (matchMedia('(pointer: coarse)').matches ? 0.7 : 1)
let table: 'fuel' | 'ign' = 'fuel', scope: 'cell' | 'rpm' | 'load' = 'cell', cell: [number, number] = [7, 4]
let stlScale = 24
const undo: string[] = [], redo: string[] = []
const sound = new Sound()
function safe(k: string) { try { return localStorage.getItem(k) } catch { return null } }

// ---- fixed frame
const canvas = h('canvas', { 'aria-label': '3D view. Drag to turn or look around, pinch to zoom, tap a part to select it.', role: 'img' }) as HTMLCanvasElement
const plot = h('canvas', { class: 'plot', hidden: true, role: 'img', 'aria-label': 'Power and torque curves' }) as HTMLCanvasElement
const tools = h('div', { class: 'tools' }), panel = h('div', { class: 'panel' }), read = h('div', { class: 'read' }), title = h('h1')
const callout = h('div', { class: 'callout', hidden: true }), busy = h('div', { class: 'busy', hidden: true }, 'Building 3D model')
const tachOut = h('output'), tachBar = h('i'), rev = h('button', { class: 'btn rev' }, 'Hold to rev')
const tach = h('div', { class: 'tach', hidden: true }, tachOut, h('div', { class: 'leds' }, tachBar), rev)
const sketch = h('canvas', { class: 'plot', hidden: true, role: 'img', 'aria-label': 'Side outline of the car. Drag the dots to change its shape.' }) as HTMLCanvasElement
const frame = h('div', { class: 'frame', hidden: true })
const stage = h('div', { class: 'stage' }, canvas, plot, sketch, frame, tools, callout, tach, busy)
const led = h('span', { class: 'led' })
const keys = MODES.map(([id, label], i) => h('button', { onclick: () => go(id), 'data-mode': id }, h('em', {}, i + 1), label))
const startKey = h('button', { class: 'start', 'aria-pressed': 'false', onclick: () => toggleEngine() }, 'Start')
const picker = h('input', { type: 'file', class: 'file', tabindex: -1, 'aria-label': 'Open a file', onchange: () => { const f = picker.files[0]; picker.value = ''; if (f) openFile(f) } })
const photoPicker = h('input', { type: 'file', accept: 'image/*', class: 'file', tabindex: -1, 'aria-label': 'Open a photo', onchange: async () => { const f = photoPicker.files[0]; photoPicker.value = ''; if (!f) return; try { trace.photo = await createImageBitmap(f); trace.draw(); draw() } catch { toast('This picture could not be read. Try a .jpg or .png.') } } })
document.getElementById('app').append(h('div', { class: 'unit' },
  h('header', { class: 'brand' }, h('b', {}, 'BOOSTLINE'), 'Mobile tuning station', led),
  h('main', { class: 'screen' }, h('div', { class: 'bar' }, title, read), stage, panel),
  h('nav', { class: 'keys', 'aria-label': 'Screens' }, keys, startKey)), picker, photoPicker)

const view = new View(canvas), maps = new MapView(canvas), trace = new Trace(sketch)
const richPref = safe('boostline.rich')
view.rich = richPref !== '0'
const shapeNow = () => build.car ?? COUPE
trace.done = (s) => { const v = parseShape(s); trace.shape = structuredClone(v); trace.draw(); change(() => { build.car = v }, 'shape') }

function toast(t: string, ms = 4200) {
  document.querySelector('.toast')?.remove()
  const e = h('div', { class: 'toast', role: 'status' }, t)
  document.body.append(e); setTimeout(() => e.remove(), ms)
}

// ---- changing the build
let pending = 0
/** Runs a change, remembers how to undo it, and rebuilds only what it touched. */
function change(f: () => void, what: 'shape' | 'color' | 'sim' | 'edit' = 'sim') {
  const before = slim(build)
  f()
  if (slim(build) === before) return draw()
  undo.push(before); if (undo.length > 60) undo.shift()
  redo.length = 0
  apply(what)
}
function apply(what: 'shape' | 'color' | 'sim' | 'edit') {
  store.save(build)
  if (what === 'shape') rebuild()
  else if (what === 'color' || what === 'edit') { syncView(); view.refresh(true) }
  simulate(); draw()
}
function step(from: string[], to: string[]) {
  if (!from.length || photo) return
  to.push(slim(build)); build = whole(from.pop()); apply('shape')
}
function simulate() {
  const m = mapsOf(build)
  run = dyno(build.tune, m); warnings = check(build.tune, m, run); times = sprint(build.tune, m)
}
function syncView() {
  view.options = { ...build.look }; view.size(shapeNow())
  view.colors = build.colors
  view.edits = imported ? { ...Object.fromEntries(Object.entries(imported.colors).map(([k, color]) => [k, { color }])), ...Object.fromEntries(Object.entries(build.edits).filter(([k]) => k.startsWith('import-')).map(([k, e]) => [k, { color: imported.colors[k], ...e }])) } : build.edits
}
const SHAPES: Record<string, string> = { box: 'Block', cylinder: 'Cylinder', pipe: 'Pipe', cone: 'Cone', ball: 'Ball', gear: 'Gear', spring: 'Spring', plate: 'Bracket', wedge: 'Wedge' }
function shapeGeo(s: Shape): G {
  const { w, h: hh, d } = s, r = Math.min(w, d) / 2
  switch (s.kind) {
    case 'cylinder': return cyl(0.5, hh, 'y', 40).scale(w, 1, d)
    case 'pipe': return turned([[0.4, -hh / 2], [0.5, -hh / 2], [0.5, hh / 2], [0.4, hh / 2], [0.4, -hh / 2]], 'y', 40).scale(w, 1, d)
    case 'cone': return cyl(0.5, hh, 'y', 40, 0.001).scale(w, 1, d)
    case 'ball': return new THREE.SphereGeometry(0.5, 32, 20).scale(w, hh, d)
    case 'gear': return gear(r, hh, 24, r * 0.25).rotateX(PI / 2)
    case 'spring': return at(spring(r, hh, Math.min(r, hh) * 0.12, 6, 16), 0, -hh / 2, 0)
    case 'plate': { const p = poly([[-w / 2, -d / 2], [w / 2, -d / 2], [w / 2, d / 2], [-w / 2, d / 2]]); for (const q of [-1, 1]) p.holes.push(new THREE.Path().absarc((q * w) / 3.2, 0, Math.min(w, d) * 0.12, 0, PI * 2, true)); return plate(p, hh, 0.001).rotateX(-PI / 2) }
    case 'wedge': return plate(poly([[-w / 2, -hh / 2], [w / 2, -hh / 2], [-w / 2, hh / 2]]), d)
    default: return box(w, hh, d, 0.004)
  }
}
function rebuild() {
  const token = ++pending
  busy.hidden = false
  // let the browser paint the notice before the heavy work
  requestAnimationFrame(() => setTimeout(() => {
    if (token !== pending) return
    const t = build.tune
    try {
      car = buildCar({
        body: build.body, detail, car: { ...shapeNow(), badge: build.look.badge },
        chassis: { ...(build.chassis as any), exhaust: t.exhaust, nitrous: t.nitrous, awd: t.awd },
        engine: { layout: t.layout, bore: t.bore, stroke: t.stroke, induction: t.induction, turboSize: t.turboSize, nitrous: t.nitrous, cover: build.colors.cover },
      })
      car.update(crankDeg, 0, 0)
      for (const s of build.shapes) {
        const p = car.kit.add(s.id, SHAPES[s.kind] ?? 'Shape', 'custom', 'A shape you added. Size it, move it and colour it below.', [0, 0.3, 0], [shapeGeo(s), 'custom'])
        p.group.userData.pivot = new THREE.Vector3()
      }
      for (const c of build.copies) {
        const src = car.kit.parts.find((p) => p.id === c.of)
        if (!src) continue
        const p = new Part(c.id, src.name + ' copy', 'custom', src.info, src.explode.clone())
        p.home.copy(src.home); p.inner.position.copy(src.inner.position); p.inner.rotation.copy(src.inner.rotation)
        for (const m of src.meshes) { const q = m.clone(); q.geometry = m.geometry.clone(); p.inner.add(q) }
        p.group.name = p.name; car.kit.parts.push(p)
      }
      if (!imported) { syncView(); view.setParts(car.kit) }
      view.refresh(true)
    } catch (e) { console.error(e); toast('This combination could not be built. Undo the last change.') }
    busy.hidden = true
    if (seat) sit(seat, true, false) // the seat may have moved, or belong to another car now
    scopeView(); if (photo) { view.dress(backdrop(), photo.what === 'all'); if (!seat) angle(photo.side, true) } draw()
  }, 0))
}

// ---- screens
function scopeView() {
  const inEngine = mode === 'engine' && !imported
  const engineSet = car ? new Set(car.engine.parts) : new Set()
  view.isolate = photo ? (photo.what === 'part' ? (p) => p.id === photo.part : photo.what === 'engine' ? (p) => engineSet.has(p) : null) : solo ? (p) => p.id === solo : inEngine ? (p) => engineSet.has(p) : null
  view.refresh()
}
let solo: string | null = null, wantCut = true
function go(m: Mode, first = false) {
  const was = mode
  mode = m; solo = null; endTrace(); endPhoto()
  if (was !== m) { view.selected = null; view.spot = null; view.explode = 0 }
  view.cutaway = m === 'engine' && wantCut
  const is2d = m === 'dyno'
  rev.hidden = is2d
  plot.hidden = !is2d; canvas.hidden = is2d
  view.controls.enabled = m !== 'map' && !is2d; maps.controls.enabled = m === 'map'
  scopeView()
  if (m === 'map') { maps.frameUp(stage.clientWidth / Math.max(1, stage.clientHeight)); showMap() }
  else if (m === 'engine') { if (was !== 'engine') { seat = null; home() } }
  else if (!is2d && (was === 'engine' || was === 'map' || was === 'dyno' || first)) home(first)
  panel.scrollTop = 0
  draw()
}
/** Flies up to a part, leaving the car first when the view is from a seat. */
function zoomTo(p: Part) { const was = seat; seat = null; view.focus(p); if (was) draw() }
const SEATS: [Seat, string][] = [['driver', 'Driver'], ['passenger', 'Passenger'], ['rear', 'Rear']]
let seat: Seat | null = null
/** Looks out from one of the seats, or back at the car from outside. Without `reset` the eyes keep looking the same way. */
function sit(s: Seat | null, now = false, reset = true) {
  const all = imported ? {} : view.seats()
  seat = s ? (all[s] ? s : all.driver ? 'driver' : null) : null
  if (!seat) { if (view.seated) { view.stand(); home(now) } return }
  if (reset) view.explode = 0
  const { eye, gaze } = all[seat]
  view.sit(eye, reset ? gaze : null, now)
  if (reset) scopeView()
}
function home(now = false) {
  if (photo && !seat) return angle(photo.side, now)
  if (seat && mode !== 'engine' && !imported) return sit(seat, now)
  seat = null; view.stand()
  if (mode === 'engine' && !imported) { const [x, y] = car?.at ?? [0, 0]; view.look([3.0 + x, 1.25 + y, 1.55], [1.42 + x, 0.49 + y, 0], now) }
  else {
    const s = shapeNow(), tall = roofTop(s), k = imported ? 1 : Math.max((s.front + s.rear) / 4.49, (tall / 1.25) * 0.86)
    view.look([3.95 * k, 1.45 * Math.sqrt(k) + (k - 1) * 0.5, 3.15 * k], [0.05, imported ? 0.52 : tall * 0.43, 0], now)
  }
}
const seg = (opts: [string, string][], val: any, pick: (v: string) => void, cls = '') => h('div', { class: 'seg ' + cls, role: 'group' }, opts.map(([v, l]) => h('button', { 'aria-pressed': String(String(val) === v), onclick: () => pick(v) }, l)))
function choice(label: string, opts: [string, string][], val: any, pick: (v: string) => void, cls = 'wide') {
  return h('div', { class: 'row' }, h('span', { class: 'lab' }, label), seg(opts, val, pick, cls))
}
let sid = 0
function slider(label: string, val: number, min: number, max: number, stepBy: number, fmt: (v: number) => string, done: (v: number) => void, live?: (v: number) => void) {
  const id = 's' + ++sid, out = h('output', { for: id }, fmt(val))
  const pos = (v: number) => ((v - min) / (max - min)) * 100 + '%'
  const inp = h('input', { type: 'range', id, min, max, step: stepBy, 'data-key': label, style: `--at:${pos(val)}`,
    oninput: () => { out.textContent = fmt(+inp.value); inp.style.setProperty('--at', pos(+inp.value)); live?.(+inp.value) }, onchange: () => done(+inp.value) })
  inp.value = val
  return h('div', { class: 'row' }, h('label', { for: id }, label), out, inp)
}
const btn = (label: string, f: () => void, cls = '', dis = false) => h('button', { class: 'btn ' + cls, onclick: f, disabled: dis }, label)
const PAINTS = ['#e8671b', '#c8102e', '#f2c21a', '#1fa64a', '#1f8fd6', '#1c2f8a', '#6b2fb5', '#e85fa3', '#f2f3f5', '#8d949b', '#2b2e33', '#0c0d10']
function swatches(label: string, val: string, pick: (c: string) => void, live?: (c: string) => void) {
  const c = new THREE.Color(val), hsl = { h: 0, s: 0, l: 0 }; c.getHSL(hsl, THREE.SRGBColorSpace)
  const mk = (hue: number, l: number) => '#' + new THREE.Color().setHSL(hue, hsl.s < 0.15 ? 0.75 : hsl.s, l, THREE.SRGBColorSpace).getHexString()
  return h('div', {}, h('div', { class: 'row' }, h('span', { class: 'lab' }, label),
    h('div', { class: 'sw' }, PAINTS.map((p) => h('button', { style: `background:${p}`, 'aria-label': `${label} ${p}`, 'aria-pressed': String(p === val), onclick: () => pick(p) })))),
    slider(label + ' hue', Math.round(hsl.h * 360), 0, 360, 2, (v) => v + '°', (v) => pick(mk(v / 360, hsl.l < 0.12 || hsl.l > 0.9 ? 0.5 : hsl.l))),
    slider(label + ' brightness', Math.round(hsl.l * 100), 4, 96, 2, (v) => v + '%', (v) => pick('#' + new THREE.Color().setHSL(hsl.h, hsl.s, v / 100, THREE.SRGBColorSpace).getHexString())))
}

function draw() {
  const active = (document.activeElement as HTMLElement)?.dataset?.key, top = panel.scrollTop
  title.textContent = imported ? imported.name : build.name
  keys.forEach((k) => (k.dataset.mode === mode ? k.setAttribute('aria-current', 'page') : k.removeAttribute('aria-current')))
  const peak = run.length ? run.reduce((a, b) => (b.power > a.power ? b : a)) : null, tq = Math.max(...run.map((p) => p.torque))
  const bad = warnings[0]
  read.replaceChildren(
    h('button', { onclick: () => step(undo, redo), disabled: !undo.length || !!photo }, 'Undo'), h('button', { onclick: () => step(redo, undo), disabled: !redo.length || !!photo }, 'Redo'),
    h('span', {}, h('strong', {}, Math.round(peak?.power ?? 0)), 'hp'), h('span', {}, h('strong', {}, Math.round(tq)), 'Nm'),
    h('button', { class: 'lamp ' + (bad?.level ?? ''), onclick: () => go('dyno') }, bad ? bad.title : 'Engine safe'))
  const is3d = tracing ? false : mode === 'car' || mode === 'engine' || mode === 'tune' || mode === 'files'
  tools.classList.toggle('inside', !!seat)
  tools.replaceChildren(...(is3d ? [
    seg([['paint', 'Paint'], ['mesh', 'Mesh'], ['wire', 'Wire'], ['xray', 'X-ray']], view.shade, (v) => { view.shade = v as Shade; view.refresh(); draw() }),
    seat ? seg([...SEATS.filter(([id]) => view.seats()[id]), ['out', 'Outside']], seat, (v) => { sit(v === 'out' ? null : (v as Seat)); draw() })
      : photo ? null : seg([['home', 'Reset view'], ...(mode !== 'engine' && !imported && view.seats().driver ? [['in', 'Sit inside'] as [string, string]] : [])], '', (v) => { if (v === 'in') { sit('driver'); draw() } else home() }),
    photo ? null : seg([['shot', 'Screenshot'], ['studio', 'Photo studio']], '', (v) => (v === 'shot' ? takePicture(true) : startPhoto()), 'shots')].filter(Boolean)
    : mode === 'map' ? [seg([['fuel', 'Fuel'], ['ign', 'Spark']], table, (v) => { table = v as any; showMap(); draw() }), seg([['shot', 'Screenshot']], '', () => takePicture(true), 'shots')] : []))
  sid = 0
  const P = photo ? photoPanel : { car: carPanel, engine: enginePanel, tune: tunePanel, map: mapPanel, dyno: dynoPanel, files: filesPanel }[mode]
  panel.replaceChildren(...P().flat(9).filter(Boolean))
  panel.scrollTop = top
  if (active) (panel.querySelector(`[data-key="${CSS.escape(active)}"]`) as HTMLElement)?.focus({ preventScroll: true })
  if (mode === 'dyno') drawDyno()
  if (mode === 'map') drawMapCurve()
}

function select(p: Part | null, spot = false) {
  view.mark(null)
  view.selected = p; view.spot = spot && !imported ? p : null; solo = null; scopeView(); draw(); panel.scrollTop = 0
}
/** Starts a new push or pull where the finger landed. */
function startBend() {
  const p = view.selected, { c, n } = view.hit
  change(() => { const e = editOf(p.id); e.d = [...(e.d ?? []).filter((b) => b.v.some(Boolean)), { c, n, r: 0.25, v: [0, 0, 0, 0] }] }, 'edit')
  view.mark(p, c)
}
function bendCard(p: Part, e: any) {
  const list: Bend[] = e.d ?? [], b = list[list.length - 1], other = p.id.replace(/-(r|l)$/, (_, s) => (s === 'r' ? '-l' : '-r')), twin = other !== p.id && view.parts.some((q) => q.id === other)
  if (!b) return [h('p', {}, 'Tap a spot on the yellow part. Then pull it out, push it in or drag it any way you like.')]
  const flip = (x: Bend): Bend => ({ c: [x.c[0], x.c[1], -x.c[2]], n: [x.n[0], x.n[1], -x.n[2]], r: x.r, v: [x.v[0], x.v[1], x.v[2], -x.v[3]] })
  const put = (edits: any, f: (x: Bend) => void) => {
    const mine = (edits[p.id] = structuredClone(edits[p.id] ?? {})), d: Bend[] = (mine.d ??= []), was = JSON.stringify(flip(d[d.length - 1]))
    f(d[d.length - 1])
    if (!bothSides || !twin) return
    const o = (edits[other] = structuredClone(edits[other] ?? {})), od: Bend[] = (o.d ??= []), i = od.findIndex((x) => JSON.stringify(x) === was)
    i < 0 ? od.push(flip(d[d.length - 1])) : (od[i] = flip(d[d.length - 1]))
  }
  const s = (label: string, val: number, lo: number, hi: number, st: number, f: (x: Bend, v: number) => void) => slider(label, Math.round(val * 1000), lo, hi, st, (v) => v + ' mm', (v) => change(() => put(build.edits, (x) => f(x, v / 1000)), 'edit'), (v) => { const c = { ...build.edits }; put(c, (x) => f(x, v / 1000)); view.edits = c; view.refresh() })
  return [
    s('Pull out or push in', b.v[0], -200, 200, 2, (x, v) => (x.v[0] = v)), s('Reach', b.r, 30, 900, 10, (x, v) => (x.r = v)),
    s('Drag forward', b.v[1], -300, 300, 5, (x, v) => (x.v[1] = v)), s('Drag up', b.v[2], -300, 300, 5, (x, v) => (x.v[2] = v)), s('Drag right', b.v[3], -300, 300, 5, (x, v) => (x.v[3] = v)),
    twin && choice('Same on the other side', [['1', 'Yes'], ['0', 'No']], bothSides ? 1 : 0, (v) => { bothSides = v === '1'; draw() }),
    h('p', {}, 'Tap another spot to add the next change.'), btn('Remove all reshaping from this part', () => { view.mark(null); change(() => { delete build.edits[p.id].d }, 'edit') }, 'full'),
  ]
}
const editOf = (id: string) => (build.edits[id] ??= {})
function partCard(p: Part) {
  const e = build.edits[p.id] ?? {}, shape = build.shapes.find((s) => s.id === p.id), copy = build.copies.find((c) => c.id === p.id)
  const set = (f: (e: any) => void) => change(() => f(editOf(p.id)), 'edit')
  const AX = ['Forward', 'Up', 'Right']
  const live = (f: (e: any) => void) => (v: number) => { const old = view.edits[p.id]; const c = structuredClone(old ?? {}); f(Object.assign(c, { _: v })); view.edits = { ...view.edits, [p.id]: c }; view.refresh() }
  const slot = (key: 'p' | 'r', i: number, v: number) => (x: any) => { x[key] = [...(x[key] ?? [0, 0, 0])]; x[key][i] = v; delete x._ }
  return [
    h('h2', {}, p.name), h('p', {}, p.info),
    h('div', { class: 'btns' },
      btn('Zoom to part', () => zoomTo(p)), btn(solo === p.id ? 'Show everything' : 'Show only this', () => { solo = solo === p.id ? null : p.id; scopeView(); if (solo) zoomTo(p); draw() }),
      btn('Hide', () => { view.selected = null; view.spot = null; set((x) => (x.hidden = true)) }), btn('Duplicate', () => {
        const id = 'copy-' + Date.now().toString(36)
        change(() => {
          if (shape) build.shapes.push({ ...shape, id }); else build.copies.push({ id, of: copy ? copy.of : p.id })
          const { hidden, ...rest } = structuredClone(e); build.edits[id] = { ...rest, p: (e.p ?? [0, 0, 0]).map((v, i) => v + (i === 1 ? 0.25 : 0)) }
        }, 'shape'); toast('Copy placed just above the original.')
      }),
      (shape || copy) && btn('Delete', () => { view.selected = null; change(() => { build.shapes = build.shapes.filter((s) => s.id !== p.id); build.copies = build.copies.filter((c) => c.id !== p.id); delete build.edits[p.id] }, 'shape') }, 'full'),
      btn('Done', () => select(null), 'go full')),
    h('h2', {}, 'Change this part'),
    shape && (['w', 'h', 'd'] as const).map((k, i) => slider(['Length', 'Height', 'Width'][i], Math.round(shape[k] * 1000), 5, 2000, 5, (v) => v + ' mm', (v) => change(() => (build.shapes.find((s) => s.id === p.id)[k] = v / 1000), 'shape'))),
    seg([['p', 'Move'], ['r', 'Turn'], ['s', 'Scale'], ['d', 'Reshape']], editTool, (v) => { editTool = v as any; view.mark(null); draw() }, 'wide'),
    editTool === 'd' ? bendCard(p, e) : editTool === 's' ? slider('Size', Math.round((e.s ?? 1) * 100), 20, 300, 1, (v) => v + '%', (v) => set((x) => (x.s = v / 100)), live((x) => { x.s = x._ / 100; delete x._ }))
      : AX.map((a, i) => editTool === 'p' ? slider(a, Math.round((e.p?.[i] ?? 0) * 1000), -1500, 1500, 5, (v) => v + ' mm', (v) => set(slot('p', i, v / 1000)), (v) => live(slot('p', i, v / 1000))(v))
        : slider('Around ' + a.toLowerCase(), e.r?.[i] ?? 0, -180, 180, 1, (v) => v + '°', (v) => set(slot('r', i, v)), (v) => live(slot('r', i, v))(v))),
    swatches('Colour', e.color ?? '#8d949b', (c) => set((x) => (x.color = c))),
    btn('Put this part back to normal', () => change(() => delete build.edits[p.id], 'edit'), 'full'),
  ]
}
function systemList(parts: Part[]) {
  const q = search.trim().toLowerCase()
  return h('ul', { class: 'list' }, (Object.keys(SYSTEMS) as Sys[]).map((s) => {
    const all = parts.filter((p) => p.sys === s && !p.group.userData.flash), mine = q ? all.filter((p) => p.name.toLowerCase().includes(q)) : all
    if (!mine.length) return null
    const on = !view.off.has(s), show = q || open.has(s)
    return h('li', {}, h('div', { class: 'sys' },
      h('button', { 'aria-expanded': String(!!show), 'data-key': 'sys-' + s, onclick: () => { open.has(s) ? open.delete(s) : open.add(s); draw() } }, h('i', { style: `background:#${SYSTEMS[s][1].toString(16).padStart(6, '0')}` }), SYSTEMS[s][0], h('small', {}, mine.length)),
      h('button', { class: 'eye', 'aria-pressed': String(on), 'aria-label': `${SYSTEMS[s][0]} visible`, 'data-key': 'eye-' + s, onclick: () => { on ? view.off.add(s) : view.off.delete(s); view.refresh(); draw() } }, on ? 'Shown' : 'Hidden')),
      show && h('ul', { class: 'kids' }, mine.map((p) => h('button', { class: build.edits[p.id]?.hidden ? 'hid' : '', onclick: () => {
        if (build.edits[p.id]?.hidden) change(() => delete build.edits[p.id].hidden, 'edit')
        view.off.delete(s); select(p, !['body', 'glass', 'wheels', 'custom'].includes(s)); zoomTo(p)
      } }, p.name)).map((b) => h('li', {}, b))))
  }))
}
// ---- choosing and shaping a car
let tracing = false
function pickCar(s: CarShape | null) {
  imported = null; view.selected = null; seat = null
  change(() => { build = s ? buildFor(s) : fresh() }, 'shape'); go('car'); home()
  toast(`${s?.name ?? COUPE.name} is on the stand. Undo brings back the last car.`)
}
let dropCar = ''
function carList() {
  const mine = store.cars(), now = shapeNow().name
  const row = (s: CarShape | null, name: string, own: boolean) => h('li', { class: 'sys' }, h('button', { 'aria-current': String(name === now), onclick: () => pickCar(s) }, name),
    own ? h('button', { class: 'eye', onclick: () => { if (dropCar === name) { store.setCars(mine.filter((c) => c.name !== name)); dropCar = '' } else dropCar = name; draw() } }, dropCar === name ? 'Tap to remove' : 'Remove') : null)
  return [
    h('h2', {}, 'Car'), h('div', { class: 'stat' }, h('span', {}, 'On the stand'), h('b', {}, now)),
    btn(garageOpen ? 'Close the car list' : 'Choose another car', () => { garageOpen = !garageOpen; draw() }, 'full'),
    garageOpen && h('ul', { class: 'list' }, BUILTIN.map((s) => row(s === COUPE ? null : s, s.name, false)), mine.map((s) => row(s, s.name, true))),
    h('div', { class: 'btns' }, btn('Load a car file', () => picker.click(), 'go'), btn('Edit body shape', startTrace)),
  ]
}
function startTrace() {
  tracing = true; view.selected = null; trace.shape = structuredClone(shapeNow()); canvas.hidden = true; sketch.hidden = false; tools.replaceChildren(); draw(); trace.draw(); panel.scrollTop = 0
}
function endTrace() { if (!tracing) return; tracing = false; sketch.hidden = true; canvas.hidden = mode === 'dyno'; view.dirty = true }
function tracePanel() {
  const s = trace.shape, p = trace.place
  const num = (label: string, k: string, lo: number, hi: number, fmt = (v: number) => v + ' mm', q = 1000) => slider(label, Math.round(s[k] * q), lo, hi, 1, fmt, (v) => { s[k] = v / q; trace.done(s) }, (v) => { s[k] = v / q; trace.draw() })
  const pic = (label: string, k: 'size' | 'x' | 'y' | 'fade', lo: number, hi: number, fmt: (v: number) => string) => slider(label, Math.round(p[k] * 100), lo, hi, 1, fmt, (v) => { p[k] = v / 100; trace.draw() }, (v) => { p[k] = v / 100; trace.draw() })
  return [
    btn('Show the car in 3D', () => { endTrace(); draw(); home() }, 'go full'),
    h('p', {}, 'Put a photo taken straight from the side behind the lines, then drag the dots until they match. The nose points right.'),
    btn(trace.photo ? 'Use another photo' : 'Add a side photo', () => photoPicker.click(), 'full'),
    trace.photo && [pic('Photo size', 'size', 30, 300, (v) => v + '%'), pic('Photo left or right', 'x', -300, 300, (v) => v + ' cm'), pic('Photo up or down', 'y', -200, 200, (v) => v + ' cm'), pic('Photo strength', 'fade', 10, 100, (v) => v + '%'),
      btn('Mirror the photo', () => { p.flip = !p.flip; trace.draw() }, 'full')],
    h('h2', {}, 'Not visible from the side'),
    num('Full width', 'width', 1400, 2200), num('Cabin width', 'roofW', 75, 100, (v) => v + '%', 100),
    ...(s.skin ? [h('p', {}, 'The body of this car was measured from photos. It stretches to follow the lines and keeps its details. To push or pull the metal itself, pick a panel on the Car screen and use Reshape.')] : [num('Glass lean', 'lean', 0, 45, (v) => v + '%', 100), num('Cabin narrows to the back', 'taper', 0, 35, (v) => v + '%', 100),
    num('Cabin squareness', 'boxy', 22, 60, (v) => (v / 10).toFixed(1), 10), num('Nose squareness', 'noseSquare', 20, 80, (v) => (v / 10).toFixed(1), 10), num('Tail squareness', 'tailSquare', 20, 80, (v) => (v / 10).toFixed(1), 10),
    num('Nose leans back', 'noseRake', 0, 400), num('Tail tucks in', 'tailRake', 0, 400), num('Mirror size', 'mirror', 60, 200, (v) => v + '%', 100),
    choice('Doors', [['2', 'Two'], ['4', 'Four']], s.doors, (v) => { s.doors = +v as 2 | 4; trace.done(s) }),
    choice('Rear opening', [['0', 'Trunk'], ['1', 'Tailgate']], s.tailgate ? 1 : 0, (v) => { s.tailgate = v === '1'; trace.done(s) }),
    choice('Grille', [['0', 'Thin bars'], ['5', '5 solid'], ['8', '8 solid'], ['11', '11 solid']], s.slats, (v) => { s.slats = +v; trace.done(s) })]),
    btn('Save this car as a file', saveCar, 'full'),
  ]
}
async function saveCar() {
  const c = carFile(build, shapeNow())
  try { toast(`Saved to ${await save(c.name.replace(/[^\w-]+/g, '-') + '-car.json', 'application/json', JSON.stringify(c))}. Anyone with Boostline can load it.`) } catch (e) { toast((e as Error).message) }
}
function carPanel() {
  if (view.selected) return partCard(view.selected)
  const st = view.stats(), hid = Object.values(build.edits).filter((e) => e.hidden).length
  const find = h('input', { type: 'search', placeholder: 'Find a part, e.g. piston', 'aria-label': 'Find a part', 'data-key': 'find', oninput: () => { search = find.value; list.replaceWith((list = systemList(view.parts))) } })
  find.value = search
  let list = systemList(view.parts)
  if (tracing) return tracePanel()
  return [
    !imported && carList(),
    slider('Pull apart', Math.round(view.explode * 100), 0, 100, 1, (v) => v + '%', (v) => { view.explode = v / 100; view.refresh() }, (v) => { view.explode = v / 100; view.refresh() }),
    h('p', {}, 'Tap any part to see what it does and change it.'),
    hid > 0 && btn(`Show ${hid} hidden part${hid > 1 ? 's' : ''}`, () => change(() => { for (const e of Object.values(build.edits)) delete e.hidden }, 'edit'), 'full'),
    imported && btn('Close this model and go back to my car', () => { imported = null; syncView(); rebuild() }, 'full go'),
    imported && btn('Tip it upright', () => { for (const p of imported.kit.parts) for (const m of p.meshes) m.geometry.rotateX(-PI / 2); settle(imported.kit); view.refresh(true) }, 'full'),
    h('h2', {}, 'Parts'), find, list,
    h('h2', {}, 'Mesh data'),
    [['Triangles', st.tri], ['Vertices', st.verts], ['Parts shown', st.parts], ['Materials', st.mats]].map(([a, b]) => h('div', { class: 'stat' }, h('span', {}, a), h('b', {}, b.toLocaleString('en')))),
    choice('Model detail', [['0.45', 'Low'], ['0.7', 'Medium'], ['1', 'High']], detail, (v) => { detail = +v; try { localStorage.setItem('boostline.detail', v) } catch { /* not saved */ } rebuild() }),
    choice('Floor reflections', [['1', 'On'], ['0', 'Off']], view.rich ? 1 : 0, (v) => { view.rich = v === '1'; try { localStorage.setItem('boostline.rich', v) } catch { /* not saved */ } view.refresh(); draw() }),
  ]
}
function settle(kit: Kit) { // rest a turned model on the ground again
  const b = new THREE.Box3()
  for (const p of kit.parts) for (const m of p.meshes) { m.geometry.computeBoundingBox(); b.union(m.geometry.boundingBox) }
  const c = b.getCenter(new THREE.Vector3())
  for (const p of kit.parts) { for (const m of p.meshes) { m.geometry.translate(-c.x, -b.min.y, -c.z); m.geometry.computeBoundingSphere() } delete p.group.userData.pivot }
}
const pc = (v: number) => v.toFixed(1)
function enginePanel() {
  if (view.selected && !imported) return partCard(view.selected)
  const t = build.tune, set = (k: string, v: any) => change(() => { t[k] = v }, 'shape')
  return [
    imported && h('p', {}, 'Your opened model is on screen. Close it on the Car screen to see this engine.'),
    choice('Layout', Object.entries(LAYOUTS).map(([k]) => [k, k] as [string, string]), t.layout, (v) => set('layout', v), 'grid'),
    h('div', { class: 'stat' }, h('span', {}, LAYOUTS[t.layout].label), h('b', {}, displacement(t).toFixed(2) + ' litres')),
    h('div', { class: 'stat' }, h('span', {}, 'Firing order'), h('b', {}, LAYOUTS[t.layout].order.join('-'))),
    slider('Bore (piston width)', t.bore, 65, 110, 0.5, (v) => pc(v) + ' mm', (v) => set('bore', v)),
    slider('Stroke (piston travel)', t.stroke, 60, 110, 0.5, (v) => pc(v) + ' mm', (v) => set('stroke', v)),
    slider('Compression', t.cr, 7, 14, 0.1, (v) => pc(v) + ' : 1', (v) => change(() => { t.cr = v })),
    slider('Redline', t.redline, 5000, 10000, 100, (v) => v + ' rpm', (v) => change(() => { t.redline = v })),
    h('h2', {}, 'Look inside'),
    seg([['1', 'Cutaway'], ['0', 'Closed']], wantCut ? 1 : 0, (v) => { wantCut = v === '1'; view.cutaway = wantCut; view.refresh(); draw() }, 'wide'),
    slider('Pull apart', Math.round(view.explode * 100), 0, 100, 1, (v) => v + '%', (v) => { view.explode = v / 100; view.refresh() }, (v) => { view.explode = v / 100; view.refresh() }),
    slider('Turn by hand', Math.round(((crankDeg % 720) + 720) % 720), 0, 720, 2, (v) => `${v}°`, () => {}, (v) => { if (!engineOn) { crankDeg = v; car.update(v, spin, 0); view.dirty = true; strokes.replaceChildren(...strokeRows()) } }),
    (strokes = h('div', {}, strokeRows())),
    h('p', {}, 'Press the green Start key to run it. Motion is slowed 40 times so you can follow the pistons.'),
  ]
}
let strokes: HTMLElement
const strokeRows = () => (car ? car.engine.cyls.map((c) => h('div', { class: 'stat' }, h('span', {}, `Cylinder ${c.no}`), h('b', {}, strokeName(crankDeg - c.fire)))) : [])
function tunePanel() {
  if (view.selected) return partCard(view.selected)
  const t = build.tune, b = build.body, c = build.chassis
  const T = (k: string, geo = false) => (v: any) => change(() => { t[k] = typeof t[k] === 'number' ? +v : v }, geo ? 'shape' : 'sim')
  const B = (k: string) => (v: any) => change(() => { b[k] = typeof b[k] === 'number' ? +v : typeof b[k] === 'boolean' ? v === '1' : v }, 'shape')
  const C = (k: string) => (v: any) => change(() => { c[k] = typeof c[k] === 'number' ? +v : typeof c[k] === 'boolean' ? v === '1' : v }, 'shape')
  const col = (k: string) => (v: string) => change(() => { build.colors[k] = v }, 'color')
  const LK = (k: string) => (v: any, geo = false) => change(() => { build.look[k] = v }, geo ? 'shape' : 'color')
  const YN: [string, string][] = [['1', 'Fitted'], ['0', 'None']], PC: [string, string][] = [['0', 'Painted'], ['1', 'Carbon']], LV: [string, string][] = [['none', 'None'], ['street', 'Street'], ['race', 'Race']], on = (x: boolean) => (x ? 1 : 0)
  return [
    h('div', { class: 'seg grid tabs' }, ([['power', 'Power'], ['wheels', 'Wheels'], ['body', 'Body'], ['trail', 'Off-road'], ['cabin', 'Cabin'], ['colour', 'Colour']]).map(([k, l]) => h('button', { 'aria-pressed': String(tuneTab === k), onclick: () => { tuneTab = k; draw(); panel.scrollTop = 0 } }, l))),
    ...{ power, wheels, body, trail, cabin, colour }[tuneTab](),
  ]
  function power() { return [
    h('h2', {}, 'Boost'),
    choice('Air supply', [['na', 'None'], ['turbo', 'Turbo'], ['twin', 'Twin'], ['super', 'Blower']], t.induction, (v) => change(() => { t.induction = v as any; if (v !== 'na' && t.boost < 0.3) t.boost = 0.6 }, 'shape')),
    boosted(t) && slider('Boost', t.boost, 0.2, 3, 0.05, (v) => `${v.toFixed(2)} bar`, T('boost')),
    (t.induction === 'turbo' || t.induction === 'twin') && slider('Turbo size', t.turboSize, 0, 1, 0.05, (v) => (v < 0.34 ? 'Small' : v < 0.67 ? 'Medium' : 'Large'), T('turboSize', true)),
    boosted(t) && choice('Intercooler', [['0', 'Small'], ['1', 'Large'], ['2', 'Race']], t.intercooler, T('intercooler')),
    slider('Nitrous shot', t.nitrous, 0, 300, 25, (v) => (v ? v + ' hp' : 'Off'), T('nitrous', true)),
    h('h2', {}, 'Engine'),
    choice('Camshafts', [['0', 'Stock'], ['1', 'Street'], ['2', 'Sport'], ['3', 'Race']], t.cam, T('cam')),
    choice('Cylinder head', [['0', 'Stock'], ['1', 'Ported'], ['2', 'Race']], t.headwork, T('headwork')),
    choice('Pistons and rods', [['0', 'Stock'], ['1', 'Forged'], ['2', 'Billet']], t.internals, T('internals')),
    choice('Exhaust', [['stock', 'Stock'], ['sport', 'Sport'], ['race', 'Race']], t.exhaust, T('exhaust', true)),
    choice('Exhaust tips', [['hidden', 'Hidden'], ['single', 'Single'], ['dual', 'Dual'], ['quad', 'Quad'], ['centre', 'Centre'], ['side', 'Side']], c.tip, C('tip'), 'grid three'),
    h('h2', {}, 'Fuel'),
    choice('Fuel', [['p95', '95'], ['p98', '98'], ['e85', 'E85'], ['race', 'Race']], t.fuel, T('fuel')),
    slider('Injectors', t.injector, 200, 2500, 50, (v) => v + ' cc/min', T('injector')),
    h('h2', {}, 'Drive'),
    choice('Driven wheels', [['0', 'Rear'], ['1', 'All four']], t.awd ? 1 : 0, (v) => change(() => { t.awd = v === '1' }, 'shape')),
    slider('Weight with driver', t.mass, 900, 3500, 10, (v) => v + ' kg', T('mass')),
  ] }
  function wheels() { const hasOwn = !!shapeNow().skin?.wheel; return [
    h('h2', {}, 'Rims'),
    choice('Rim style', [...(hasOwn ? [['own', 'Original'] as [string, string]] : []), ['star', 'Star'], ['split', 'Split'], ['twin', 'Twin'], ['flare', 'Flare'], ['mesh', 'Mesh'], ['turbofan', 'Fan'], ['turbine', 'Turbine'], ['double', 'Double'], ['steel', 'Steel']], c.style, C('style')),
    choice('Rim colour', [['0', 'One colour'], ['1', 'Black behind']], on(c.twoTone), C('twoTone')),
    slider('Rim size', c.rim, 15, 24, 1, (v) => v + ' inch', C('rim')), ...(hasOwn && c.style === 'own' ? [] : [slider('Spokes', c.spokes, 3, 16, 1, String, C('spokes')), slider('Dish', c.dish, 0, 70, 5, (v) => v + ' mm', C('dish'))]),
    h('h2', {}, 'Tyres and brakes'),
    choice('Tyres', [['street', 'Street'], ['semi', 'Semi-slick'], ['slick', 'Slick']], t.tyre, T('tyre')), slider('Bigger tyres', c.bigger, 0, 80, 5, (v) => (v ? `+${v} mm radius` : 'Standard'), C('bigger')),
    choice('Brakes', [['stock', 'Stock'], ['sport', 'Sport'], ['race', 'Race']], c.brake, C('brake')),
    h('h2', {}, 'Stance'),
    slider('Ride height', -c.ride, -80, 150, 5, (v) => (v ? `${v > 0 ? 'Raised' : 'Lowered'} ${Math.abs(v)} mm` : 'Standard'), (v) => C('ride')(-v)),
    slider('Wheel spacers', c.spacer, 0, 40, 5, (v) => v + ' mm', C('spacer')), slider('Camber', c.camber, 0, 10, 0.5, (v) => `-${v}°`, C('camber')),
  ] }
  function body() { return [
    h('h2', {}, 'Front'),
    choice('Front opening', [['stock', 'Stock'], ['open', 'Open'], ['mesh', 'Mesh']], b.bumper, B('bumper')), choice('Splitter', LV, b.splitter, B('splitter')), choice('Canards', YN, on(b.canards), B('canards')),
    choice('Hood', [['smooth', 'Smooth'], ['vented', 'Vented'], ['scoop', 'Scoop'], ['cowl', 'Cowl']], b.hood, B('hood')), choice('Hood material', PC, on(b.hoodCarbon), B('hoodCarbon')), choice('Hood pins', YN, on(b.pins), B('pins')),
    h('h2', {}, 'Sides'),
    choice('Side skirts', LV, b.skirts, B('skirts')), slider('Wide arches', b.flare, 0, 80, 2, (v) => '+' + v + ' mm', B('flare')), choice('Bolt-on overfenders', YN, on(b.bolt), B('bolt')), choice('Fender vents', YN, on(b.fenderVents), B('fenderVents')),
    choice('Mirrors', [['stock', 'Stock'], ['race', 'Race']], b.mirrors, B('mirrors')), choice('Graphics', [['none', 'None'], ['blades', 'Blades'], ['racing', 'Stripes']], b.graphics, B('graphics')),
    h('h2', {}, 'Rear and roof'),
    choice('Wing', [['none', 'None'], ['lip', 'Lip'], ['duck', 'Ducktail'], ['street', 'Street'], ['gt', 'GT'], ['swan', 'Swan']], b.wing, B('wing'), 'grid three'), choice('Wing material', PC, on(b.wingCarbon), B('wingCarbon')), choice('Diffuser', LV, b.diffuser, B('diffuser')),
    choice('On the roof', [['none', 'None'], ['scoop', 'Scoop'], ['fins', 'Fins'], ['rails', 'Rails'], ['rack', 'Rack']], b.roof, B('roof')), choice('Roof material', PC, on(b.roofCarbon), B('roofCarbon')), choice('Rear window louvers', YN, on(b.louvers), B('louvers')),
    h('h2', {}, 'Lights'),
    choice('Headlamps', [['twin', 'Twin'], ['led', 'LED'], ['round', 'Round']], b.heads, B('heads')), choice('Tail lamps', [['round', 'Round'], ['bar', 'Light bar']], b.tails, B('tails')), choice('Fog lamps', YN, on(b.fogs), B('fogs')), choice('Smoked lamps', YN, on(build.look.smoke), (v) => LK('smoke')(v === '1')),
  ] }
  function trail() { return [
    h('h2', {}, 'Off-road'),
    slider('Lift kit', Math.max(0, -c.ride), 0, 150, 5, (v) => (v ? `+${v} mm` : 'Standard'), (v) => C('ride')(-v)), slider('Bigger tyres', c.bigger, 0, 80, 5, (v) => (v ? `+${v} mm radius` : 'Standard'), C('bigger')),
    choice('Front bar', [['none', 'None'], ['bull', 'Bull bar'], ['winch', 'Winch']], b.bar, B('bar')), choice('Side steps', [['none', 'None'], ['board', 'Board'], ['slider', 'Rock slider']], b.steps, B('steps')),
    choice('Snorkel', YN, on(b.snorkel), B('snorkel')), choice('Roof light bar', YN, on(b.lightbar), B('lightbar')), choice('On the roof', [['none', 'None'], ['rails', 'Rails'], ['rack', 'Rack']], b.roof, B('roof')),
    choice('Mud flaps', YN, on(b.flaps), B('flaps')), choice('Tow hook', YN, on(b.hook), B('hook')), choice('Driven wheels', [['0', 'Rear'], ['1', 'All four']], t.awd ? 1 : 0, (v) => change(() => { t.awd = v === '1' }, 'shape')),
  ] }
  function cabin() { const right = c.drive === 'file' ? shapeNow().rhd : c.drive === 'right'; return [
    h('h2', {}, 'Cabin'),
    choice('Steering wheel side', [['left', 'Left'], ['right', 'Right']], right ? 'right' : 'left', C('drive')),
    shapeNow().seats > 2 && choice('Rear seats', YN, on(c.rearSeats), C('rearSeats')), choice('Harness belts', YN, on(c.harness), C('harness')), choice('Roll cage', YN, on(c.cage), C('cage')),
    swatches('Seats', build.colors.leather, col('leather')), swatches('Seat sides', build.colors.accent, col('accent')),
  ] }
  function colour() { const text = (k: 'plate' | 'badge', max: number, label: string) => { const i = h('input', { type: 'text', maxlength: max, 'aria-label': label, 'data-key': k, onchange: () => LK(k)(i.value.trim(), k === 'badge') }); i.value = build.look[k]; return [h('div', { class: 'row' }, h('span', { class: 'lab' }, label)), i] }; return [
    h('h2', {}, 'Paint'),
    choice('Finish', [['gloss', 'Gloss'], ['metallic', 'Metallic'], ['pearl', 'Pearl'], ['satin', 'Satin'], ['matte', 'Matte'], ['chrome', 'Chrome']], build.look.finish, LK('finish'), 'grid three'),
    swatches('Paint', build.colors.paint, col('paint')), swatches('Graphics', build.colors.paint2, col('paint2')), swatches('Rims', build.colors.rim, col('rim')), swatches('Brake calipers', build.colors.caliper, col('caliper')),
    choice('Window tint', [['0', 'Clear'], ['1', 'Light'], ['2', 'Dark'], ['3', 'Limo']], build.look.tint, (v) => LK('tint')(+v)),
    swatches('Engine cover', build.colors.cover, col('cover')), swatches('Underglow', build.colors.glow, col('glow')),
    h('h2', {}, 'Plate and lettering'), text('plate', 10, 'Number plate'), text('badge', 14, 'Rear lettering'),
  ] }
}

// ---- map screen
const cells = (): [number, number][] => [cell, ...(scope === 'rpm' ? LOAD.map((_, j) => [j, cell[1]] as [number, number]) : scope === 'load' ? RPM.map((_, i) => [cell[0], i] as [number, number]) : [])]
function showMap() {
  const m = mapsOf(build)
  // tall blocks mean more fuel, so the lambda table is flipped for display
  table === 'fuel' ? maps.show(m.fuel.map((r) => r.map((v) => 1 / v)), 1 / 1.06, 1 / 0.76, cells()) : maps.show(m.ign, 0, 45, cells())
}
function nudge(d: number) {
  change(() => {
    const m = structuredClone(mapsOf(build)); build.maps = m
    const seen = new Set<string>()
    for (const [j, i] of cells()) {
      if (seen.has(j + ',' + i)) continue
      seen.add(j + ',' + i)
      if (table === 'fuel') m.fuel[j][i] = Math.round(Math.min(1.1, Math.max(0.7, m.fuel[j][i] - d * 0.01)) * 100) / 100
      else m.ign[j][i] = Math.min(45, Math.max(0, m.ign[j][i] + d))
    }
  })
  showMap()
}
let curve: HTMLCanvasElement
function mapPanel() {
  const m = mapsOf(build), [j, i] = cell, v = m[table][j][i]
  return [
    h('h2', {}, `${RPM[i]} rpm, ${LOAD[j]}% throttle`),
    h('div', { class: 'big' }, table === 'fuel' ? v.toFixed(2) : v + '°', ' ', h('small', {}, table === 'fuel' ? `lambda (${(v * 14.7).toFixed(1)} to 1 on petrol)` : 'before top dead centre')),
    h('p', {}, table === 'fuel' ? 'Lower lambda means more fuel. More fuel runs cooler and safer; 1.00 is a perfect burn.' : 'Earlier spark makes more power, until the fuel starts to knock.'),
    choice('Change', [['cell', 'One block'], ['rpm', 'This rpm'], ['load', 'This throttle']], scope, (s) => { scope = s as any; showMap(); draw() }),
    h('div', { class: 'btns' }, btn(table === 'fuel' ? 'Less fuel' : 'Later spark', () => nudge(-1)), btn(table === 'fuel' ? 'More fuel' : 'Earlier spark', () => nudge(1)),
      h('div', {}, btn('Previous rpm', () => { cell = [j, Math.max(0, i - 1)]; showMap(); draw() }, 'full')), h('div', {}, btn('Next rpm', () => { cell = [j, Math.min(9, i + 1)]; showMap(); draw() }, 'full')),
      h('div', {}, btn('Less throttle', () => { cell = [Math.max(0, j - 1), i]; showMap(); draw() }, 'full')), h('div', {}, btn('More throttle', () => { cell = [Math.min(7, j + 1), i]; showMap(); draw() }, 'full')),
      btn(build.maps ? 'Tune it for me' : 'Tuned automatically', () => { change(() => { build.maps = null }); showMap() }, 'full ' + (build.maps ? 'go' : ''), !build.maps)),
    h('h2', {}, table === 'fuel' ? 'Fuel at full throttle' : 'Spark and knock limit at full throttle'),
    (curve = h('canvas', { role: 'img', 'aria-label': 'Curve across the rev range' })),
    h('p', {}, table === 'fuel' ? 'Green is your mixture. Boosted engines should stay below the amber line.' : 'Green is your spark. Keep it under the amber knock limit.'),
    warnings.map(note),
  ]
}
const note = (w: Warning) => h('div', { class: 'note ' + w.level }, h('b', {}, w.title), h('span', {}, w.text))
function fit(c: HTMLCanvasElement) {
  const r = Math.min(devicePixelRatio, 2), W = c.clientWidth, H = c.clientHeight
  c.width = W * r; c.height = H * r
  const g = c.getContext('2d'); g.scale(r, r); return { g, W, H }
}
function drawMapCurve() {
  if (!curve?.isConnected || !curve.clientWidth) return
  const { g, W, H } = fit(curve), m = mapsOf(build), t = build.tune
  const [lo, hi] = table === 'fuel' ? [0.68, 1.12] : [0, 46]
  const X = (r: number) => 26 + ((r - 1000) / 9000) * (W - 34), Y = (v: number) => 8 + (1 - (v - lo) / (hi - lo)) * (H - 28)
  g.font = '500 13px "Barlow Semi Condensed"'; g.fillStyle = '#7fa3b0'; g.strokeStyle = '#123040'; g.lineWidth = 1
  for (const v of table === 'fuel' ? [0.7, 0.8, 0.9, 1, 1.1] : [0, 15, 30, 45]) { g.beginPath(); g.moveTo(26, Y(v)); g.lineTo(W - 8, Y(v)); g.stroke(); g.fillText(String(v), 0, Y(v) + 4) }
  for (const r of [2, 4, 6, 8, 10]) g.fillText(r + 'k', X(r * 1000) - 8, H - 2)
  const pts = dyno({ ...t, redline: 10000 }, m, 200)
  const path = (f: (p: Point) => number, c: string) => { g.beginPath(); g.strokeStyle = c; g.lineWidth = 2; pts.forEach((p, k) => (k ? g.lineTo(X(p.rpm), Y(f(p))) : g.moveTo(X(p.rpm), Y(f(p))))); g.stroke() }
  path(table === 'fuel' ? () => (boosted(t) ? 0.92 : 0.99) : (p) => Math.min(46, p.limit), '#ffb238')
  path(table === 'fuel' ? (p) => p.lambda : (p) => p.spark, '#6dff8d')
  g.strokeStyle = '#ffffff55'; g.beginPath(); g.moveTo(X(t.redline), 8); g.lineTo(X(t.redline), H - 20); g.stroke()
}

// ---- dyno screen
let sweep: { rpm: number } | null = null
function startRun() {
  lastRun = drawn; drawn = []
  if (!engineOn) toggleEngine()
  sweep = { rpm: 1500 }; draw()
}
let drawn: Point[] = []
function dynoPanel() {
  const peak = run.reduce((a, b) => (b.power > a.power ? b : a)), tq = run.reduce((a, b) => (b.torque > a.torque ? b : a))
  return [
    btn(sweep ? 'Running' : 'Run the dyno', startRun, 'go full', !!sweep),
    btn('Screenshot of the graph', () => takePicture(true), 'full', !!sweep),
    h('div', { class: 'stat' }, h('span', {}, 'Peak power'), h('b', {}, `${Math.round(peak.power)} hp at ${peak.rpm}`)),
    h('div', { class: 'stat' }, h('span', {}, 'Peak torque'), h('b', {}, `${Math.round(tq.torque)} Nm at ${tq.rpm}`)),
    h('div', { class: 'stat' }, h('span', {}, 'At the wheels'), h('b', {}, `${Math.round(peak.power * 0.85)} hp`)),
    h('div', { class: 'stat' }, h('span', {}, 'Injector load'), h('b', {}, `${Math.round(Math.max(...run.map((p) => p.duty)))}%`)),
    boosted(build.tune) && h('div', { class: 'stat' }, h('span', {}, 'Peak boost'), h('b', {}, `${Math.max(...run.map((p) => p.boost)).toFixed(2)} bar`)),
    h('h2', {}, 'On the road'),
    h('div', { class: 'stat' }, h('span', {}, '0 to 100 km/h'), h('b', {}, times.to100 ? times.to100.toFixed(1) + ' s' : 'Never')),
    h('div', { class: 'stat' }, h('span', {}, 'Quarter mile'), h('b', {}, times.quarter ? `${times.quarter.toFixed(2)} s at ${Math.round(times.trap)} km/h` : 'Not reached')),
    h('div', { class: 'stat' }, h('span', {}, 'Top speed'), h('b', {}, Math.round(times.top) + ' km/h')),
    h('h2', {}, 'Engine safety'),
    warnings.length ? warnings.map(note) : h('div', { class: 'note ok' }, h('b', {}, 'Nothing to worry about'), h('span', {}, 'Mixture, spark, fuel supply and parts are all inside safe limits.')),
    h('p', {}, 'These are estimates for comparing builds. Have a real car tuned by a professional.'),
  ]
}
/** Draws the graph on screen, or into `out` at any size for a picture. */
function drawDyno(out?: HTMLCanvasElement) {
  if (!plot.clientWidth) return
  const { g, W, H } = out ? { g: out.getContext('2d'), W: plot.clientWidth, H: plot.clientHeight } : fit(plot), pts = sweep || drawn.length ? drawn : run, all = [...run, ...lastRun]
  const max = Math.ceil((Math.max(...all.map((p) => Math.max(p.power, p.torque))) * 1.08) / 100) * 100 || 100, red = Math.max(build.tune.redline, 1500)
  const L = 46, R = 16, T = 40, B = engineOn && !out ? 76 : 34
  if (out) { g.fillStyle = '#03080b'; g.fillRect(0, 0, out.width, out.height); g.scale(out.width / W, out.height / H) }
  const X = (r: number) => L + ((r - 1000) / (red + 300 - 1000)) * (W - L - R), Y = (v: number) => T + (1 - v / max) * (H - T - B)
  g.font = '500 14px "Barlow Semi Condensed"'; g.lineWidth = 1
  const stepV = max > 1200 ? 200 : max > 500 ? 100 : 50
  for (let v = 0; v <= max; v += stepV) { g.strokeStyle = v ? '#0f2c3a' : '#3d7f9c'; g.beginPath(); g.moveTo(L, Y(v)); g.lineTo(W - R, Y(v)); g.stroke(); g.fillStyle = '#7fa3b0'; g.textAlign = 'right'; g.fillText(String(v), L - 8, Y(v) + 5) }
  g.textAlign = 'center'
  for (let r = 1000; r <= red; r += 1000) { g.strokeStyle = '#0f2c3a'; g.beginPath(); g.moveTo(X(r), T); g.lineTo(X(r), H - B); g.stroke(); g.fillText(r / 1000 + 'k', X(r), H - B + 22) }
  const path = (list: Point[], k: 'power' | 'torque', c: string, w: number) => { g.strokeStyle = c; g.lineWidth = w; g.lineJoin = 'round'; g.beginPath(); list.forEach((p, i) => (i ? g.lineTo(X(p.rpm), Y(p[k])) : g.moveTo(X(p.rpm), Y(p[k])))); g.stroke() }
  path(lastRun, 'power', '#2c6a3e', 1.5); path(lastRun, 'torque', '#6b5220', 1.5)
  path(pts, 'torque', '#ffb238', 2.5); path(pts, 'power', '#6dff8d', 3)
  g.textAlign = 'left'; g.font = '600 16px "Barlow Semi Condensed"'
  g.fillStyle = '#6dff8d'; g.fillText('Power (hp)', L, 24); g.fillStyle = '#ffb238'; g.fillText('Torque (Nm)', L + 90, 24)
  if (lastRun.length) { g.fillStyle = '#7fa3b0'; g.fillText('Dim: last run', L + 192, 24) }
  if (!sweep && pts.length) for (const [k, c] of [['power', '#6dff8d'], ['torque', '#ffb238']] as const) {
    const p = pts.reduce((a, b) => (b[k] > a[k] ? b : a)); g.fillStyle = c; g.beginPath(); g.arc(X(p.rpm), Y(p[k]), 5, 0, 7); g.fill()
    g.textAlign = X(p.rpm) > W - 80 ? 'right' : 'center'; g.fillText(String(Math.round(p[k])), X(p.rpm), Y(p[k]) - 11)
  }
}

// ---- pictures
type Shape2 = 'screen' | 'wide' | 'square' | 'tall' | 'phone'
const SHAPES2: Record<Shape2, [string, number]> = { screen: ['Screen', 0], wide: ['16:9', 16 / 9], square: ['1:1', 1], tall: ['4:5', 4 / 5], phone: ['9:16', 9 / 16] }
const SIDES: Record<string, [string, number[]]> = { corner: ['Corner', [0.72, 0.15, 0.58]], front: ['Front', [1, 0.07, 0]], side: ['Side', [0, 0.06, 1]], rear: ['Rear', [-0.72, 0.17, 0.58]], back: ['Back', [-1, 0.09, 0]], top: ['Top', [0, 1, 0.02]] }
const BACKS: [Backdrop | 'app', string][] = [['studio', 'Photo studio'], ['garage', 'Garage'], ['design', 'Design studio'], ['white', 'White'], ['black', 'Black'], ['clear', 'Cut out'], ['app', 'As in the app']]
/** What was chosen last time is kept. */
const pref = (() => { const p = { set: 'studio' as Backdrop | 'app', shape: 'screen' as Shape2, size: 3840, kind: 'png' as Format }; try { const o = JSON.parse(safe('boostline.photo') ?? '{}'); if (BACKS.some(([k]) => k === o.set)) p.set = o.set; if (o.shape in SHAPES2) p.shape = o.shape; if ([1920, 3840, 7680].includes(o.size)) p.size = o.size; if (o.kind in FILES) p.kind = o.kind } catch { /* start fresh */ } return p })()
const keep = () => { try { localStorage.setItem('boostline.photo', JSON.stringify(pref)) } catch { /* not saved */ } }
let photo: { what: 'all' | 'engine' | 'part'; part: string | null; name: string; side: string; from: { seat: Seat | null; pos: THREE.Vector3; target: THREE.Vector3 } } | null = null
const backdrop = () => (pref.set === 'app' ? null : pref.set)
/** Runs slow work behind a notice, after the notice has been painted. */
const behind = (text: string, f: () => void | Promise<void>) => new Promise<void>((done) => { busy.textContent = text; busy.hidden = false; requestAnimationFrame(() => setTimeout(async () => { try { await f() } catch (e) { console.error(e); toast('This could not be drawn on this device.') } busy.hidden = true; busy.textContent = 'Building 3D model'; done() }, 0)) })
function frameBox() {
  const W = stage.clientWidth, H = stage.clientHeight, a = (photo && SHAPES2[pref.shape][1]) || W / Math.max(1, H), w = Math.min(W, H * a), q = w / a
  return { x: (W - w) / 2, y: (H - q) / 2, w, h: q }
}
/** Shades what will not be in the picture. */
function placeFrame() { frame.hidden = !photo || pref.shape === 'screen'; const b = frameBox(); frame.style.cssText = `left:${b.x}px;top:${b.y}px;width:${b.w}px;height:${b.h}px` }
function angle(side: string, now = false) {
  photo.side = side; if (seat) { seat = null; view.stand(); now = true }
  const b = frameBox(); view.frameUp(SIDES[side][1], b.w / b.h, now)
}
function setUp(fly = true) {
  scopeView(); placeFrame()
  return behind(pref.set === 'garage' ? 'Opening the garage' : 'Setting up the picture', () => { if (!photo) return; view.dress(backdrop(), photo.what === 'all'); if (fly && !seat) angle(photo.side, true); if (seat) sit(seat, true, false) })
}
function startPhoto() {
  if (photo || imported === undefined || !busy.hidden) return
  const p = view.selected ?? view.parts.find((q) => q.id === solo) ?? null
  view.arrive()
  photo = { what: p ? 'part' : mode === 'engine' && !imported ? 'engine' : 'all', part: p?.id ?? null, name: p?.name ?? '', side: 'corner', from: { seat, pos: view.camera.position.clone(), target: view.controls.target.clone() } }
  view.selected = null; view.spot = null; view.mark(null); solo = null
  setUp().then(() => photo && draw()); draw(); panel.scrollTop = 0
}
function endPhoto() { if (!photo) return; photo = null; frame.hidden = true; view.dress(null); scopeView() }
function closePhoto() { const { from } = photo; endPhoto(); if (from.seat) sit(from.seat, true); else { seat = null; view.stand(); view.put(from.pos, from.target) } draw(); panel.scrollTop = 0 }
function photoPanel() {
  const set = (f: () => void, fly = false, redo = false) => { f(); keep(); placeFrame(); if (redo) setUp(fly).then(draw); else if (fly && !seat) angle(photo.side); draw() }
  const [W, H] = measure(pref.size, frameBox().w / frameBox().h), closed = pref.set === 'clear'
  return [
    btn('Save picture', () => takePicture(), 'go full'), h('p', {}, `Only the model and its backdrop, ${W} × ${H} pixels. Drag to turn it, pinch to zoom.`),
    choice('In the picture', [...(photo.part ? [['part', photo.name] as [string, string]] : []), ['all', imported ? 'Model' : 'Whole car'], ...(imported ? [] : [['engine', 'Engine'] as [string, string]])], photo.what, (v) => set(() => { photo.what = v as any; if (v !== 'all') { seat = null; view.stand() } }, true, true)),
    photo.what === 'engine' && choice('Engine casing', [['1', 'See-through'], ['0', 'Closed']], view.cutaway ? 1 : 0, (v) => { view.cutaway = v === '1'; view.refresh(); draw() }),
    h('div', { class: 'row' }, h('span', { class: 'lab' }, 'Backdrop'), seg(BACKS as [string, string][], pref.set, (v) => set(() => { pref.set = v as any; if (v === 'clear') pref.kind = 'png' }, false, true), 'grid three')),
    closed && h('p', {}, 'The model is cut out, ready to paste into other pictures. Only PNG can do this.'),
    h('div', { class: 'row' }, h('span', { class: 'lab' }, 'View from'), seg([...Object.entries(SIDES).map(([k, [l]]) => [k, l] as [string, string]), ...(photo.what === 'all' && !imported && view.seats().driver ? [['in', 'Driver\'s seat'] as [string, string]] : [])], seat ? 'in' : photo.side, (v) => { if (v === 'in') sit('driver'); else angle(v); draw() }, 'grid three')),
    choice('Shape', Object.entries(SHAPES2).map(([k, [l]]) => [k, l] as [string, string]), pref.shape, (v) => set(() => { pref.shape = v as any }, true)),
    choice('Size', [['1920', 'Full HD'], ['3840', '4K'], ['7680', '8K']], pref.size, (v) => set(() => { pref.size = +v })),
    choice('File type', [['png', 'PNG'], ['jpeg', 'JPEG'], ['heif', 'HEIF']], pref.kind, (v) => set(() => { pref.kind = v as any; if (closed && v !== 'png') pref.set = 'white' }, false, closed && v !== 'png')),
    h('p', {}, { png: 'PNG keeps every pixel exactly. The biggest files.', jpeg: 'JPEG opens everywhere and is much smaller.', heif: 'HEIF is what newer phones use. It takes a few seconds longer to save; on Windows it may need the HEIF extension from the Microsoft Store.' }[pref.kind]),
    btn('Done', closePhoto, 'full'),
  ]
}
/** Saves a picture of the model on this screen without any buttons. `quick` takes it exactly as it is shown now. */
async function takePicture(quick = false) {
  if (view.held || !busy.hidden) return
  const box = frameBox(), [W, H] = measure(pref.size, box.w / box.h), sel = view.selected, map = mode === 'map', cam = map ? maps.camera : view.camera, name = mode === 'dyno' ? 'dyno' : map ? (table === 'fuel' ? 'fuel map' : 'spark map') : photo?.what === 'part' ? photo.name : photo?.what === 'engine' || (!photo && mode === 'engine' && !imported) ? 'engine' : ''
  busy.textContent = 'Taking the picture'; busy.hidden = false; busy.classList.add('light')
  let still: HTMLCanvasElement | null = null
  const rest = () => new Promise<void>((r) => setTimeout(r, 0))
  try {
    await new Promise((r) => requestAnimationFrame(() => setTimeout(r, 0)))
    let c: HTMLCanvasElement
    if (mode === 'dyno') { c = document.createElement('canvas'); c.width = W; c.height = H; drawDyno(c) }
    else {
      if (!map) view.arrive()
      if (view.stage.now && !map) view.stage.aim(view.camera, view.controls.target, !!seat)
      // what was on screen stays there while the picture is drawn
      view.renderer.render(map ? maps.scene : view.scene, cam); still = h('canvas', { class: 'still' }); still.width = canvas.width; still.height = canvas.height; still.getContext('2d').drawImage(canvas, 0, 0); canvas.after(still)
      if (quick && sel) { view.selected = null; view.mark(null); view.refresh() }
      const clear = !map && view.stage.now === 'clear'
      c = await view.shoot(W, H, box, map ? maps.scene : view.scene, cam, async (k) => { busy.textContent = `Taking the picture, ${Math.round(k * 100)}%`; await rest() })
      if (!clear && pref.kind !== 'png') { const g = c.getContext('2d'); g.globalCompositeOperation = 'destination-over'; g.fillStyle = '#000'; g.fillRect(0, 0, W, H) }
    }
    busy.textContent = `Saving as ${pref.kind.toUpperCase()}`; await rest()
    const b = await encode(c, pref.kind); c.width = c.height = 1 // gives the memory back right away
    toast(`Saved to ${await save([build.name, name].filter(Boolean).join(' ').replace(/[^\w-]+/g, '-').replace(/^-+|-+$/g, '') + '.' + FILES[pref.kind].ending, FILES[pref.kind].mime, b)}. ${W} × ${H} pixels.`)
  } catch (e) { console.warn(e); toast(e instanceof Error && /[a-z]\.$/.test(e.message) ? e.message : 'This picture is too big for this device. Choose a smaller size.') }
  if (view.selected !== sel) { view.selected = sel; view.refresh() }
  still?.remove(); view.dirty = true; maps.dirty = true; busy.classList.remove('light'); busy.hidden = true; busy.textContent = 'Building 3D model'; draw()
}

// ---- files screen
async function doExport(kind: 'glb' | 'stl' | 'obj') {
  busy.textContent = 'Exporting'; busy.hidden = false
  const old = view.shade, sel = view.selected
  await new Promise((r) => setTimeout(r, 60))
  try {
    view.shade = 'paint'; view.selected = null; view.refresh() // real colours, not wireframe ones
    toast(`Saved to ${await exportModel(view.parts, kind, build.name, stlScale)}.`)
  } catch (e) { toast((e as Error).message) }
  view.shade = old; view.selected = sel; view.refresh()
  busy.hidden = true; busy.textContent = 'Building 3D model'
}
async function openFile(f: File) {
  if (view.held) return
  endPhoto()
  if (/\.json$/i.test(f.name)) {
    try {
      const j = JSON.parse(await f.text())
      if (j?.type === 'boostline-car') {
        const s = parseShape(j), mine = store.cars().filter((c) => c.name !== s.name)
        const kept = await store.setCars([...mine, s]); pickCar(s)
        if (!kept) toast('The car is loaded, but there is no room to keep it in your list.')
        return
      }
      const b = parse(JSON.stringify(j)); change(() => { build = b }, 'shape'); imported = null; toast(`Opened ${b.name}.`) } catch (e) { toast(e instanceof SyntaxError ? 'This file is damaged and could not be read.' : (e as Error).message) }
    return
  }
  busy.textContent = 'Opening model'; busy.hidden = false
  await new Promise((r) => setTimeout(r, 60))
  try {
    imported = await importModel(f); for (const k of Object.keys(build.edits)) if (k.startsWith('import-')) delete build.edits[k]
    view.selected = null; syncView(); view.setParts(imported.kit); view.refresh(true); go('car'); home()
  } catch (e) { toast(e instanceof Error && /[a-z]\.$/.test(e.message) ? e.message : 'This model could not be read. Try saving it as .glb.') }
  busy.hidden = true; busy.textContent = 'Building 3D model'
}
let confirmDel = -1
function filesPanel() {
  const g = store.garage(), name = h('input', { type: 'text', maxlength: 40, 'aria-label': 'Build name', 'data-key': 'name', onchange: () => change(() => { build.name = name.value.trim() || 'My build' }) })
  name.value = build.name
  return [
    h('h2', {}, 'This build'), name,
    h('div', { class: 'btns' }, btn('Save to garage', async () => {
      const i = g.findIndex((x) => x.build.name === build.name), item = { when: Date.now(), build: whole(slim(build)) }
      i < 0 ? g.unshift(item) : (g[i] = item)
      toast((await store.setGarage(g)) ? `${build.name} is in your garage.` : 'There is no room left to save. Delete a build first.'); draw()
    }, 'go'), btn('Start a new build', () => change(() => { build = fresh() }, 'shape'))),
    h('h2', {}, 'Garage'),
    g.length ? h('ul', { class: 'list' }, g.map((x, i) => h('li', { class: 'sys' }, h('button', { onclick: () => { change(() => { build = parse(x.build) }, 'shape'); toast(`Loaded ${build.name}.`) } }, x.build.name, h('small', {}, new Date(x.when).toLocaleDateString())),
      h('button', { class: 'eye', onclick: () => { if (confirmDel === i) { g.splice(i, 1); store.setGarage(g); confirmDel = -1 } else confirmDel = i; draw() } }, confirmDel === i ? 'Tap to delete' : 'Delete')))) : h('p', {}, 'Saved builds appear here.'),
    h('h2', {}, 'Add a shape'),
    h('div', { class: 'seg grid', style: 'grid-template-columns:repeat(3,1fr)' }, Object.entries(SHAPES).map(([k, l]) => h('button', { onclick: () => {
      const id = 'shape-' + Date.now().toString(36)
      if (imported) return toast('Close the opened model first.')
      change(() => { build.shapes.push({ id, kind: k, w: 0.3, h: k === 'plate' || k === 'gear' ? 0.03 : 0.3, d: k === 'plate' ? 0.15 : 0.3 }); build.edits[id] = { p: [0, 1.6, 0], color: '#f2c21a' } }, 'shape')
      go('car'); wantSelect = id
    } }, l))),
    h('h2', {}, 'Open'),
    btn('Open a 3D model or build', () => { picker.click() }, 'full'), h('p', {}, 'Opens car files and builds (.json), and .glb, .obj and .stl models.'),
    h('h2', {}, 'Export what is on screen'),
    h('div', { class: 'btns' }, btn('GLB, for Blender', () => doExport('glb')), btn('OBJ', () => doExport('obj'))),
    choice('STL size', [['1', 'Full'], ['10', '1:10'], ['18', '1:18'], ['24', '1:24'], ['43', '1:43']], stlScale, (v) => { stlScale = +v; draw() }),
    btn('STL, for 3D printing', () => doExport('stl'), 'full'), h('p', {}, 'For printing, show only one part first. Solid parts print best; body panels are thin sheets that need thickening.'),
    btn('Save this car as a file', saveCar, 'full'), h('p', {}, 'A car file holds the body, engine, parts, colours and reshaping. Anyone with Boostline can load it.'),
    btn('Share this build as a file', async () => { try { toast(`Saved to ${await save(build.name.replace(/[^\w-]+/g, '-') + '.json', 'application/json', JSON.stringify(build))}.`) } catch (e) { toast((e as Error).message) } }, 'full'),
  ]
}
let wantSelect: string | null = null

// ---- running engine
let engineOn = false, rpm = 0, throttle = 0, crankDeg = 40, spin = 0, wheel = 0, load = 0, boostNow = 0
function toggleEngine() {
  engineOn = !engineOn
  if (engineOn) sound.start(build.tune.layout)
  else { sweep = null; throttle = 0 }
  startKey.textContent = engineOn ? 'Stop' : 'Start'; startKey.setAttribute('aria-pressed', String(engineOn)); led.classList.toggle('on', engineOn); tach.hidden = !engineOn
  rev.hidden = mode === 'dyno'
  if (mode === 'dyno') draw()
}
const press = (v: number) => { if (throttle && !v && boostNow > 0.35) sound.blowOff(); throttle = v }
rev.addEventListener('pointerdown', (e) => { rev.setPointerCapture(e.pointerId); press(1) })
for (const e of ['pointerup', 'pointercancel']) rev.addEventListener(e, () => press(0))
rev.addEventListener('contextmenu', (e) => e.preventDefault())
const typing = () => /INPUT|SELECT/.test(document.activeElement?.tagName ?? '')
addEventListener('keydown', (e) => {
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); return e.shiftKey ? step(redo, undo) : step(undo, redo) }
  if (typing() || e.ctrlKey || e.metaKey || e.altKey || view.held) return
  if (/^[1-6]$/.test(e.key)) go(MODES[+e.key - 1][0])
  if (e.key === 's' && !e.repeat) toggleEngine()
  if (e.key === 'r' && !e.repeat && engineOn) press(1)
  if (e.key === 'p' && !tracing && !photo && mode !== 'map' && mode !== 'dyno') startPhoto()
  if (e.key === 'Escape') { if (photo) closePhoto(); else if (tracing) { endTrace(); draw() } else if (view.selected) select(null); else if (seat) { sit(null); draw() } }
  if (e.key === 'i' && !tracing && !photo && (mode === 'car' || mode === 'tune' || mode === 'files')) { sit(seat ? null : 'driver'); draw() }
})
addEventListener('keyup', (e) => e.key === 'r' && press(0))
document.addEventListener('visibilitychange', () => { if (document.hidden && engineOn) toggleEngine(), sound.set(0, 0, 0) })
/** Android back button: step out one level, and tell the app when there is nothing left to close. */
;(window as any).boostBack = () => { if (view.held) return true; if (photo) { closePhoto(); return true } if (tracing) { endTrace(); draw(); return true } if (view.selected) { select(null); return true } if (seat) { sit(null); draw(); return true } if (mode !== 'car') { go('car'); return true } return false }

// a tap selects, a drag turns
let down: [number, number, number] | null = null
canvas.addEventListener('pointerdown', (e) => { down = e.isPrimary ? [e.clientX, e.clientY, e.timeStamp] : null })
canvas.addEventListener('pointerup', (e) => {
  if (!down || photo || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 8) return
  if (mode === 'map') { const c = maps.pick(e.clientX, e.clientY); if (c) { cell = c; showMap(); draw() } return }
  if (mode === 'files') go('car')
  const was = view.selected, p = view.pick(e.clientX, e.clientY)
  if (p && p === was && editTool === 'd') return startBend()
  select(p)
})
stage.addEventListener('dragover', (e) => e.preventDefault())
stage.addEventListener('drop', (e) => { e.preventDefault(); const f = e.dataTransfer.files[0]; if (f) openFile(f) })

const resize = () => { if (view.held) return; view.resize(); placeFrame(); if (tracing) trace.draw(); if (mode === 'map') maps.frameUp(stage.clientWidth / Math.max(1, stage.clientHeight)); if (mode === 'dyno') drawDyno() }
new ResizeObserver(resize).observe(stage)

let last = performance.now(), calloutKey = '', slow = 0
function loop(now: number) {
  if (view.held) { last = now; requestAnimationFrame(loop); return } // nothing may move while a picture is being drawn
  const raw = (now - last) / 1000, dt = Math.min(0.05, raw); last = now
  // a phone that cannot keep up loses the floor reflection first
  if (view.rich && richPref === null && busy.hidden && !canvas.hidden) { slow = view.dirty && raw > 0.055 && raw < 1 ? slow + 1 : Math.max(0, slow - 0.5); if (slow > 25) { view.rich = false; view.refresh(); view.stage.finish(false, false); if (mode === 'car') draw() } }
  if (wantSelect && busy.hidden) { const p = view.parts.find((x) => x.id === wantSelect); wantSelect = null; if (p) { select(p); zoomTo(p) } }
  const t = build.tune
  if (sweep) {
    sweep.rpm = Math.min(t.redline, sweep.rpm + (dt * (t.redline - 1500)) / 5)
    rpm = sweep.rpm; load = 1
    const m = mapsOf(build)
    while ((drawn.length ? drawn[drawn.length - 1].rpm + 50 : 1500) <= sweep.rpm) drawn.push(sample(t, m, drawn.length ? drawn[drawn.length - 1].rpm + 50 : 1500))
    if (sweep.rpm >= t.redline) { sweep = null; if (boosted(t)) sound.blowOff(); if (mode === 'dyno') draw() }
    if (mode === 'dyno') drawDyno()
  } else {
    const goal = !engineOn ? 0 : throttle ? t.redline * 1.02 : 850
    rpm += (goal - rpm) * (1 - Math.exp(-dt * (goal > rpm ? 1.5 : 2.4)))
    if (rpm > t.redline) rpm = t.redline - 250 // rev limiter
    if (!engineOn && rpm < 60) rpm = 0
    load += (throttle - load) * Math.min(1, dt * 8)
  }
  boostNow += ((engineOn ? boostAt(t, rpm, load) : 0) - boostNow) * Math.min(1, dt * 5)
  if (rpm > 0 || boostNow > 0.01) {
    sound.set(rpm, load, boostNow)
    if (car && !canvas.hidden && mode !== 'map') {
      crankDeg = (crankDeg + (rpm * 6 * dt) / 40) % 720; spin += dt * (90 + 500 * boostNow)
      car.update(crankDeg, spin, wheel); view.dirty = true
      if (mode === 'engine' && strokes?.isConnected && !view.selected) { const r = strokes.children, c = car.engine.cyls; for (let i = 0; i < r.length && i < c.length; i++) { const s = strokeName(crankDeg - c[i].fire), b = r[i].lastElementChild; if (b.textContent !== s) b.textContent = s } }
    }
    tachOut.textContent = `${Math.round(rpm / 10) * 10} rpm`; tachBar.style.width = `${100 - (rpm / t.redline) * 100}%`
  } else sound.set(0, 0, 0)

  if (mode === 'map') { maps.controls.update(dt); if (maps.dirty) { maps.dirty = false; view.renderer.render(maps.scene, maps.camera); view.dirty = true } }
  else if (!canvas.hidden) { view.frame(dt); label() }
  requestAnimationFrame(loop)
}
/** Pins the selected part's name to it with a leader line. */
function label() {
  const p = view.selected
  callout.hidden = !p || !p.group.visible
  if (callout.hidden) return
  if (calloutKey !== p.name) { calloutKey = p.name; callout.innerHTML = '<svg width="1" height="1"><path d="M0 0L34 -42" stroke="#ffe600" stroke-width="1.5"/><circle r="3.5" fill="#ffe600"/></svg>'; callout.append(h('span', {}, p.name)) }
  const w = new THREE.Box3().setFromObject(p.group).getCenter(new THREE.Vector3()).project(view.camera)
  const text = callout.lastElementChild as HTMLElement, W = stage.clientWidth
  const x = Math.min(Math.max(4, ((w.x + 1) / 2) * W), Math.max(4, W - text.offsetWidth - 42)), y = Math.min(stage.clientHeight - 8, Math.max(66, ((1 - w.y) / 2) * stage.clientHeight))
  callout.style.transform = `translate(${x}px,${y}px)`
}
void sprint; void knockLimit; void FUELS
view.resize(); simulate(); rebuild(); go('car', true)
requestAnimationFrame(loop)
;(window as any).boostline = { view, maps, pref, get build() { return build }, get rpm() { return rpm }, openFile, trace, reload: () => apply("shape") }
