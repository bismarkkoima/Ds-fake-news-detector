// Puts the model into a backdrop for a picture: the room around it, its reflections, its light, and a soft shadow under the model.
import * as THREE from 'three'
import { Reflector } from 'three/examples/jsm/objects/Reflector.js'
import { FLOOR, LOOK, Room, SetName, dome, room } from './sets'
import { Part } from './kit'

export type Backdrop = SetName | 'white' | 'black' | 'clear'
interface Built { room: Room; group: THREE.Group; props: { o: THREE.Mesh; name: string; c: THREE.Vector3; r: number }[]; env: THREE.Texture; light: THREE.DataTexture; art: THREE.Mesh[] }
const noise = (i: number) => { const s = Math.sin(i * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s) }

export class Stage {
  group = new THREE.Group()
  now: Backdrop | null = null
  /** Shared with the car's own surfaces, so the sun through the roof lights falls on both alike. */
  sun = { uSun: { value: new THREE.Vector4(0, 1, 0, 0) }, uOff: { value: new THREE.Vector4(0, 0, 0, 1) }, uThick: { value: 1 } }
  private built = new Map<SetName, Built>()
  private floor: Reflector
  private reflect: Reflector['onBeforeRender']
  private u: Record<string, THREE.IUniform>
  private shade: THREE.WebGLRenderTarget
  private none = new THREE.DataTexture(new Uint8Array(4), 1, 1)
  private planes = [new THREE.Plane(new THREE.Vector3(-1, 0, 0), 99), new THREE.Plane(new THREE.Vector3(1, 0, 0), 99), new THREE.Plane(new THREE.Vector3(0, 0, -1), 99), new THREE.Plane(new THREE.Vector3(0, 0, 1), 99)]
  private drawn: THREE.WebGLRenderTarget[] = []
  private clay: THREE.Mesh | null = null
  box = new THREE.Box3()

  constructor(private r: THREE.WebGLRenderer) {
    r.localClippingEnabled = true
    this.none.needsUpdate = true
    this.floor = new Reflector(new THREE.PlaneGeometry(1, 1), { textureWidth: 1024, textureHeight: 768, multisample: 4, clipBias: 0.001, shader: FLOOR })
    const t = this.floor.getRenderTarget().texture; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter
    this.floor.rotation.x = -Math.PI / 2; this.floor.renderOrder = -3
    this.reflect = this.floor.onBeforeRender
    this.u = (this.floor.material as THREE.ShaderMaterial).uniforms
    Object.assign(this.u, this.sun)
    this.shade = new THREE.WebGLRenderTarget(1024, 1024, { type: THREE.HalfFloatType, generateMipmaps: false })
    this.group.add(this.floor); this.group.visible = false
  }
  /** How many times smoother the shadow in a finished picture is than on screen. */
  fine = 3
  private mirror(on: boolean) { this.floor.onBeforeRender = on ? this.reflect : () => {}; this.u.uMirror.value = on ? 1 : 0 }

  private face: THREE.Texture | null = null
  /** Lamps are far brighter than a picture can show. For the camera they are turned down, so cloth and sky keep some shape; the reflections keep the full light. */
  private faces(name: SetName, group: THREE.Group) {
    if (!this.face) {
      const c = document.createElement('canvas'), g = c.getContext('2d'); c.width = c.height = 128
      const f = g.createRadialGradient(64, 60, 6, 64, 64, 88); f.addColorStop(0, '#fff'); f.addColorStop(0.45, '#e9e9e9'); f.addColorStop(1, '#8a8a8a'); g.fillStyle = f; g.fillRect(0, 0, 128, 128); g.strokeStyle = '#333'; g.lineWidth = 3; g.strokeRect(0, 0, 128, 128)
      this.face = new THREE.CanvasTexture(c); this.face.colorSpace = THREE.SRGBColorSpace
    }
    for (const o of group.children as THREE.Mesh[]) if (o.userData.glow) { const m = o.material as THREE.MeshBasicMaterial, soft = name === 'studio'; m.color.setScalar(soft ? 0.34 : o.userData.name === 'roof' ? 0.6 : 0.5); if (soft) { m.map = this.face; m.needsUpdate = true } }
  }
  private brick: THREE.Texture | null = null
  /** Painted brickwork, 2.4 m across, in shades of grey so the wall colour shows through. */
  private bricks() {
    if (this.brick) return this.brick
    const S = 1024, c = document.createElement('canvas'), g = c.getContext('2d'); c.width = c.height = S
    g.fillStyle = '#8f8f8f'; g.fillRect(0, 0, S, S)
    const rows = 32, cols = 10, h = S / rows, w = S / cols
    for (let j = 0; j < rows; j++) for (let i = -1; i < cols; i++) {
      const id = ((i + cols) % cols) + j * 31, v = Math.round(206 + 44 * noise(id) - (noise(id + 999) > 0.93 ? 60 : 0)), x = (i + (j % 2) / 2) * w
      for (const q of [x, x + S]) { g.fillStyle = `rgb(${v},${v},${v})`; g.fillRect(q + 2, j * h + 2, w - 4, h - 4); g.fillStyle = 'rgba(255,255,255,.28)'; g.fillRect(q + 2, j * h + 2, w - 4, 2); g.fillStyle = 'rgba(0,0,0,.25)'; g.fillRect(q + 2, j * h + h - 4, w - 4, 2) }
    }
    for (let i = 0; i < 26; i++) { const x = noise(i + 50) * S, y = noise(i + 90) * S, r = 30 + noise(i + 7) * 130, d = g.createRadialGradient(x, y, 1, x, y, r); d.addColorStop(0, 'rgba(70,64,56,.09)'); d.addColorStop(1, 'rgba(70,64,56,0)'); g.fillStyle = d; g.fillRect(0, 0, S, S) }
    const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8
    return (this.brick = t)
  }
  private build(name: SetName): Built {
    const old = this.built.get(name); if (old) return old
    const q = room(name), group = new THREE.Group(), props: Built['props'] = [], art: THREE.Mesh[] = []
    for (const b of q.bake()) {
      const m = new THREE.Mesh(b.g, new THREE.MeshBasicMaterial({ vertexColors: true, clippingPlanes: this.planes }))
      if (b.skin === 'brick') (m.material as THREE.MeshBasicMaterial).map = this.bricks()
      if (b.skin.startsWith('art-')) { m.userData.art = b.skin.slice(4); art.push(m) }
      const s = b.g.boundingSphere; m.userData.glow = b.skin === 'glow'; m.userData.name = b.group; group.add(m); props.push({ o: m, name: b.group, c: s.center, r: s.radius })
    }
    const W = 60, D = 46, half = new Uint16Array(W * D * 4); q.floor(W, D).forEach((v, i) => (half[i] = THREE.DataUtils.toHalfFloat(v)))
    const light = new THREE.DataTexture(half, W, D, THREE.RGBAFormat, THREE.HalfFloatType); light.magFilter = light.minFilter = THREE.LinearFilter; light.needsUpdate = true
    const out: Built = { room: q, group, props, env: null, light, art }
    // the reflections on the model are the room itself, seen from where the model stands
    const s = new THREE.Scene(), g = new THREE.PMREMGenerator(this.r), home = this.floor.parent, was = [this.u.uShade.value, this.sun.uSun.value.w]
    s.add(group, this.floor); this.dress(name, out); this.u.uShade.value = this.none; this.sun.uOff.value.set(0, 0, 0, 1); this.mirror(false); for (const p of props) p.o.visible = true; for (const p of this.planes) p.constant = 99
    out.env = g.fromScene(s, 0, 0.05, 60, { size: 512, position: new THREE.Vector3(0, 0.75, 0) }).texture
    g.dispose(); this.faces(name, group); home.add(this.floor); this.mirror(true); this.u.uShade.value = was[0]
    this.built.set(name, out)
    return out
  }
  /** Floor pattern and size for a room. */
  private dress(name: SetName, b: Built) {
    const k = LOOK[name], [x0, , z0] = b.room.lo, [x1, , z1] = b.room.hi, d = new THREE.Vector3(...k.key).normalize()
    this.floor.scale.set(x1 - x0, z1 - z0, 1); this.u.uKind.value = k.kind; this.u.uLight.value = b.light; this.u.uRoom.value.set(x1, z1)
    this.sun.uSun.value.set(d.x, d.y, d.z, k.sun); this.u.uSunColor.value.set(k.color).multiplyScalar(k.sun ? k.power / Math.PI * d.y : 0)
  }

  /** Opens a backdrop around the given parts. Returns what the camera and the main light should do. */
  open(b: Backdrop, parts: Part[], rich: boolean) {
    const base: SetName = b === 'white' || b === 'black' || b === 'clear' ? 'studio' : b, set = this.build(base), k = LOOK[base]
    for (const o of this.built.values()) o.group.removeFromParent()
    this.now = b; this.group.visible = b !== 'clear'
    this.box.makeEmpty()
    for (const p of parts) if (p.group.visible && p.inner.visible && !p.group.userData.flash) { p.group.updateWorldMatrix(true, true); for (const m of p.meshes) if (m.visible) { m.geometry.computeBoundingBox(); this.box.union(m.geometry.boundingBox.clone().applyMatrix4(m.matrixWorld)) } }
    if (this.box.isEmpty()) this.box.set(new THREE.Vector3(-1, 0, -1), new THREE.Vector3(1, 1, 1))
    const size = this.box.getSize(new THREE.Vector3()), c = this.box.getCenter(new THREE.Vector3()), s = k.fits || b !== base ? Math.min(1.15, Math.max(0.07, Math.max(size.x, size.z * 1.6, size.y * 1.8) / 4.9)) : 1
    this.group.position.set(c.x, this.box.min.y - 0.0005, c.z); this.group.scale.setScalar(s)
    this.sun.uOff.value.set(c.x, this.group.position.y, c.z, s)
    this.dress(base, set)
    if (b === base) this.group.add(set.group); else { this.floor.scale.set(60, 60, 1); this.u.uKind.value = b === 'white' ? 3 : 4 }
    this.u.uCar.value.set(-size.x / 2 / s, size.x / 2 / s, size.z / 2 / s, 1.4)
    const wheels = parts.filter((p) => /^(wheel|tyre)-?(fr|fl|rr|rl)$/.test(p.id)).map((p) => new THREE.Box3().setFromObject(p.group).getCenter(new THREE.Vector3()).x - c.x)
    if (wheels.length) this.u.uCar.value.w = (Math.max(...wheels) - Math.min(...wheels)) / 2 / s
    this.mirror(rich && b !== 'white' && b !== 'clear')
    this.again = (fine) => this.cast(parts, set, base, fine); this.again(1)
    return { env: set.env, expose: k.expose, back: b === 'clear' ? null : new THREE.Color(b === 'white' ? 0xffffff : 0x000000), key: k.key, power: k.power, color: k.color, scale: s }
  }
  /** Draws the shadow again, `fine` times smoother. */
  again: (fine: number) => void = () => {}
  close() { this.now = null; this.again = () => {}; this.group.visible = false; this.sun.uSun.value.w = 0; this.clay?.geometry.dispose(); this.clay?.removeFromParent(); this.clay = null }

  /** All solid surfaces of the model in one piece, standing where they stand now. */
  private solid(parts: Part[], keep: (p: Part, mat: string) => boolean, normals = false) {
    const list: { m: THREE.Mesh; n: number }[] = []; let n = 0
    for (const p of parts) if (p.group.visible && p.inner.visible && !p.group.userData.flash) for (const m of p.meshes) if (m.visible && keep(p, m.userData.mat)) { const c = m.geometry.index?.count ?? m.geometry.attributes.position.count; list.push({ m, n: c }); n += c }
    const P = new Float32Array(n * 3), N = normals ? new Float32Array(n * 3) : null; let o = 0
    for (const { m, n } of list) {
      const a = m.geometry.attributes.position, b = m.geometry.attributes.normal, i = m.geometry.index, e = m.matrixWorld.elements
      for (let k = 0; k < n; k++, o += 3) {
        const q = i ? i.getX(k) : k, x = a.getX(q), y = a.getY(q), z = a.getZ(q)
        P[o] = e[0] * x + e[4] * y + e[8] * z + e[12]; P[o + 1] = e[1] * x + e[5] * y + e[9] * z + e[13]; P[o + 2] = e[2] * x + e[6] * y + e[10] * z + e[14]
        if (N) { const u = b.getX(q), v = b.getY(q), w = b.getZ(q); N[o] = e[0] * u + e[4] * v + e[8] * w; N[o + 1] = e[1] * u + e[5] * v + e[9] * w; N[o + 2] = e[2] * u + e[6] * v + e[10] * w }
      }
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(P, 3)); if (N) g.setAttribute('normal', new THREE.BufferAttribute(N, 3))
    return g
  }
  /** Draws the model's shadow on the floor: one flat outline per light direction, added up. Red holds the room's light, green the sun. */
  private cast(parts: Part[], set: Built, base: SetName, fine: number) {
    const r = this.r, y0 = this.group.position.y, s = this.group.scale.x, c = this.box.getCenter(new THREE.Vector3()), size = this.box.getSize(new THREE.Vector3())
    const half = [size.x / 2 + size.y * 0.9 + 0.12 * s, size.z / 2 + size.y * 0.9 + 0.12 * s], dirs: [number[], number, number][] = []
    this.u.uRect.value.set(c.x, c.z, half[0], half[1]); this.u.uShade.value = this.shade.texture
    // every lamp from several points, then the light that comes from all round
    for (const l of set.room.lamps) { const big = l.area > 1.2, [a, b] = big ? [Math.round(7 * Math.sqrt(fine)), Math.round(4 * Math.sqrt(fine))] : [l.grid[0], l.grid[1]]; for (let i = 0; i < a * b; i++) {
      const u = (((i % a) + noise(i * 3 + 1)) / a) * 2 - 1, v = ((Math.floor(i / a) + noise(i * 5 + 2)) / b) * 2 - 1, d = [0, 1, 2].map((k) => l.c[k] + l.u[k] * u + l.v[k] * v), q = d[0] ** 2 + d[1] ** 2 + d[2] ** 2, m = Math.sqrt(q)
      const w = ((d[1] / m) * Math.max(0, -(l.n[0] * d[0] + l.n[1] * d[1] + l.n[2] * d[2]) / m) * l.area * (l.le[0] + l.le[1] + l.le[2])) / 3 / Math.PI / q / (a * b)
      if (d[1] / m > 0.12 && w > 0) dirs.push([d.map((k) => k / m), w, 0])
    } }
    const sky = dome(48 * fine), f = (set.room.fill[0] + set.room.fill[1] + set.room.fill[2]) / 3; for (const d of sky) dirs.push([[d[0], Math.max(0.14, d[1]), d[2]], f / sky.length, 0])
    const sum = dirs.reduce((a, d) => a + d[1], 0); for (const d of dirs) d[1] /= sum
    const min = 0.0006 / fine; for (let i = dirs.length - 1; i >= 0; i--) if (dirs[i][1] < min) dirs.splice(i, 1)
    if (LOOK[base].sun) { const k = new THREE.Vector3(...LOOK[base].key).normalize(); const n = 14 * fine; for (let i = 0; i < n; i++) { const a = i * 2.4, q = Math.sqrt((i + 0.5) / n) * 0.012; dirs.push([[k.x + Math.cos(a) * q, k.y, k.z + Math.sin(a) * q], 0, 1 / n]) } }
    // under a whole car only its outside counts; the hundreds of parts inside would only slow this down
    const closed = parts.filter((p) => p.sys === 'body' && p.group.visible).length > 8, outer = /^(body|wheels|glass|exhaust|suspension|custom)$/
    const g = this.solid(parts, (p, m) => (closed ? outer.test(p.sys) : m !== 'glass' && m !== 'clear')), m = new THREE.ShaderMaterial({
      side: THREE.DoubleSide, transparent: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, depthFunc: THREE.LessDepth,
      uniforms: { d: { value: new THREE.Vector4() }, c: { value: new THREE.Vector4(c.x, c.z, half[0], half[1]) }, y: { value: y0 }, w: { value: new THREE.Vector2() } },
      vertexShader: 'uniform vec4 d,c; uniform float y; void main(){ vec3 p=(modelMatrix*vec4(position,1.)).xyz; vec2 q=p.xz-d.xy*max(p.y-y,0.); q=(q-c.xy)/c.zw; gl_Position=vec4(q.x,-q.y,d.z,1.); }',
      fragmentShader: 'uniform vec2 w; void main(){ gl_FragColor=vec4(w,0.,1.); }',
    })
    const s0 = new THREE.Scene(), cam = new THREE.Camera(), mesh = new THREE.Mesh(g, m), auto = r.autoClear, target = r.getRenderTarget(), a0 = r.getClearAlpha(), c0 = r.getClearColor(new THREE.Color())
    mesh.frustumCulled = false; s0.add(mesh)
    r.setRenderTarget(this.shade); r.setClearColor(0, 0); r.autoClear = true; r.clear(); r.autoClear = false
    dirs.forEach(([d, a, b], i) => { m.uniforms.d.value.set(d[0] / d[1], d[2] / d[1], 0.9 - (1.8 * (i + 1)) / (dirs.length + 1), 0); m.uniforms.w.value.set(a, b); m.uniformsNeedUpdate = true; r.render(s0, cam) })
    r.autoClear = auto; r.setRenderTarget(target); r.setClearColor(c0, a0); g.dispose(); m.dispose()
  }

  /** Floor reflections for a finished picture, also where the phone is too slow to show them live. */
  finish(on: boolean, rich: boolean) { if (this.now && this.now !== 'white' && this.now !== 'clear') this.mirror(on || rich); if (on) this.again(this.fine) }
  /** Hides what stands between the camera and the model, and the walls seen from behind. */
  aim(cam: THREE.PerspectiveCamera, target: THREE.Vector3, inside: boolean) {
    const b = this.now, set = b && this.built.get(b as SetName); if (!set || !set.group.parent) return
    const s = this.group.scale.x, e = cam.position.clone().sub(this.group.position).divideScalar(s), t = this.box.getCenter(new THREE.Vector3()).sub(this.group.position).divideScalar(s), dir = (inside ? target.clone().sub(this.group.position).divideScalar(s) : t).sub(e), far = inside ? 0.01 : dir.length(); dir.normalize()
    const wide = Math.tan((Math.hypot(1, cam.aspect) * cam.fov * Math.PI) / 360) * 1.1, near = this.box.getSize(new THREE.Vector3()).length() / 2 / s
    const [x0, , z0] = set.room.lo, [x1, , z1] = set.room.hi, off = this.group.position
    for (const p of set.props) {
      if (p.name === 'room' || p.name === 'frame') continue
      if (p.name === 'roof' || p.name === 'top') { p.o.visible = e.y < (p.name === 'top' ? 3.6 : 4.3); continue }
      const q = p.c.clone().sub(e), d = q.dot(dir), side = Math.sqrt(Math.max(0, q.lengthSq() - d * d))
      p.o.visible = !(d < far - near * 0.25 && d > -p.r && side < Math.max(0, d) * wide + p.r)
      if (p.name === 'pedestal' && this.clay) this.clay.visible = p.o.visible
    }
    const cut = (i: number, out: boolean, wall: number) => { this.planes[i].constant = out ? wall : 99 }
    cut(0, e.x > x1 - 0.5, off.x + (x1 - 0.7) * s); cut(1, e.x < x0 + 0.5, -(off.x + (x0 + 0.7) * s)); cut(2, e.z > z1 - 0.5, off.z + (z1 - 0.7) * s); cut(3, e.z < z0 + 0.5, -(off.z + (z0 + 0.7) * s))
  }
  /** Reflections as sharp as the picture: `part` is the share of the view one tile covers. */
  sharpen(w: number, h: number, part: number) { const t = this.floor.getRenderTarget(); if (t.width !== w || t.height !== h) t.setSize(w, h); this.u.uLod.value = Math.log2(h / 768 / part) }
  calm() { this.sharpen(1024, 768, 1) }

  /** Fills the pictures on the design studio's walls with drawings of the model itself, and sets its clay model on the stand. */
  draw(scene: THREE.Scene, parts: Part[], shade: (mesh: boolean) => () => void, clay: boolean) {
    const set = this.built.get('design'); if (!set) return
    const r = this.r, c = this.box.getCenter(new THREE.Vector3()), size = this.box.getSize(new THREE.Vector3()), seen = scene.children.map((o) => o.visible), bg = scene.background
    for (const o of scene.children) if (!(o as any).isLight && !(o as any).isGroup) o.visible = false
    this.group.visible = false; scene.background = new THREE.Color(0xdedddb)
    set.art.forEach((m, i) => {
      const k = m.userData.art as string, t = (this.drawn[i] ??= new THREE.WebGLRenderTarget(1024, 512, { samples: 4, type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, anisotropy: 8 }))
      const back = shade(k === 'mesh'), dir = k === 'side' ? [0, 0.02, 1] : k === 'front' ? [1, 0.05, 0] : [0.75, 0.42, 0.8], aspect = k === 'mesh' ? 2.1 / 1.18 : 2, w = k === 'front' ? Math.max(size.z, size.y * aspect) * 1.25 : Math.max(size.x, size.y * aspect) * 1.14, cam = new THREE.OrthographicCamera(-w / 2, w / 2, w / aspect / 2, -w / aspect / 2, 0.01, 60)
      cam.position.copy(c).add(new THREE.Vector3(...(dir as [number, number, number])).normalize().multiplyScalar(size.length())); cam.lookAt(c)
      scene.background = new THREE.Color(k === 'mesh' ? 0x15181c : 0xdedddb); const target = r.getRenderTarget(); r.setRenderTarget(t); r.render(scene, cam); r.setRenderTarget(target); back()
      ;(m.material as THREE.MeshBasicMaterial).map = t.texture; (m.material as THREE.MeshBasicMaterial).needsUpdate = true
    })
    scene.children.forEach((o, i) => (o.visible = seen[i])); scene.background = bg; this.group.visible = true
    this.clay?.geometry.dispose(); this.clay?.removeFromParent(); this.clay = null
    if (!clay) return
    const s = this.group.scale.x, g = this.solid(parts, (p) => p.sys === 'body' || p.sys === 'glass' || p.sys === 'wheels', true); if (!g.attributes.position.count) { g.dispose(); return }
    const k = 1.75 / (size.x / s)
    g.translate(-c.x, -this.box.min.y, -c.z); g.scale(k / s, k / s, k / s)
    this.clay = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: 0x6b4022, roughness: 0.82, side: THREE.DoubleSide, envMapIntensity: 0.75, clippingPlanes: this.planes }))
    this.clay.position.set(-5.2, 0.87, -3.6); this.clay.rotation.y = 0.18; set.group.add(this.clay)
  }
}
