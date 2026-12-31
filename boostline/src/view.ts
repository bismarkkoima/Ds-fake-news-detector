import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { Kit, Mat, Part, SYSTEMS, Sys } from './kit'

export type Shade = 'paint' | 'mesh' | 'wire' | 'xray'
interface Def { color: number; metal: number; rough: number; coat?: number; alpha?: number; glow?: number }
const DEF: Record<Mat, Def> = {
  paint: { color: 0xe8671b, metal: 0.35, rough: 0.34, coat: 1 }, paint2: { color: 0x1b2230, metal: 0.3, rough: 0.35, coat: 1 },
  trim: { color: 0x14161a, metal: 0.2, rough: 0.45 }, glass: { color: 0x0d1418, metal: 0, rough: 0.04, alpha: 0.42 },
  lens: { color: 0xf4faff, metal: 0, rough: 0.12, glow: 0.55 }, redlens: { color: 0xd01018, metal: 0, rough: 0.15, glow: 0.45 }, amber: { color: 0xff8a10, metal: 0, rough: 0.2, glow: 0.35 },
  chrome: { color: 0xeef2f5, metal: 1, rough: 0.1 }, steel: { color: 0xa9b0b6, metal: 0.9, rough: 0.34 }, alu: { color: 0xc9ced2, metal: 0.85, rough: 0.42 },
  iron: { color: 0x565b60, metal: 0.65, rough: 0.6 }, rubber: { color: 0x15161a, metal: 0, rough: 0.85 }, black: { color: 0x1a1c20, metal: 0.1, rough: 0.6 },
  copper: { color: 0xc9764a, metal: 0.95, rough: 0.32 }, gold: { color: 0xd8a545, metal: 0.95, rough: 0.3 }, red: { color: 0xc41a20, metal: 0.25, rough: 0.4 },
  blue: { color: 0x1c58c8, metal: 0.4, rough: 0.35 }, yellow: { color: 0xf0bf1c, metal: 0.2, rough: 0.4 }, cloth: { color: 0x202227, metal: 0, rough: 0.95 },
  rim: { color: 0xd6dadf, metal: 0.8, rough: 0.28, coat: 0.6 }, hot: { color: 0xa58a72, metal: 0.92, rough: 0.33 }, white: { color: 0xeceff0, metal: 0, rough: 0.5 },
  shell: { color: 0x8f979d, metal: 0.6, rough: 0.5 }, spark: { color: 0xffb040, metal: 0, rough: 0.5, glow: 1.6 }, custom: { color: 0xc41a20, metal: 0.3, rough: 0.55 },
}
export interface Edit { p?: number[]; r?: number[]; s?: number; color?: string; hidden?: boolean }

export class View {
  renderer: THREE.WebGLRenderer
  scene = new THREE.Scene()
  camera = new THREE.PerspectiveCamera(34, 1, 0.02, 60)
  controls: OrbitControls
  root = new THREE.Group()
  shade: Shade = 'paint'
  cutaway = false
  explode = 0
  selected: Part | null = null
  /** Part picked by name: everything around it turns to glass so it cannot be hidden from view. */
  spot: Part | null = null
  off = new Set<Sys>()
  isolate: ((p: Part) => boolean) | null = null
  edits: Record<string, Edit> = {}
  colors = { paint: '#e8671b', paint2: '#1b2230', rim: '#d6dadf', cover: '#c41a20', glow: '#39ff6a' }
  lineColor = 0x6dff8d
  dirty = true
  parts: Part[] = []
  private cache = new Map<string, THREE.Material>()
  private floor: THREE.Mesh
  private glow: THREE.Mesh
  private fly: { t: number; from: THREE.Vector3[]; to: THREE.Vector3[] } | null = null

  constructor(public canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance', preserveDrawingBuffer: false })
    this.renderer.shadowMap.enabled = false
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping
    this.renderer.toneMappingExposure = 1.05
    this.scene.background = new THREE.Color(0x000000)
    this.scene.environment = this.studio()
    const key = new THREE.DirectionalLight(0xffffff, 1.5)
    key.position.set(3, 6, 4)
    this.scene.add(key, this.root)
    this.floor = new THREE.Mesh(new THREE.PlaneGeometry(40, 40).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide,
      uniforms: { uColor: { value: new THREE.Color(0x2f6f7a) }, uAmt: { value: 0.5 } },
      vertexShader: 'varying vec3 w; void main(){ w=(modelMatrix*vec4(position,1.)).xyz; gl_Position=projectionMatrix*viewMatrix*vec4(w,1.); }',
      fragmentShader: `varying vec3 w; uniform vec3 uColor; uniform float uAmt;
        float g(float s){ vec2 c=w.xz/s; vec2 f=fwidth(c); vec2 a=abs(fract(c-.5)-.5)/f; float l=1.-min(min(a.x,a.y),1.); return l*(1.-smoothstep(.2,.6,max(f.x,f.y))); }
        void main(){ float d=length(w.xz); float k=max(g(1.)*.9,g(.25)*.28); gl_FragColor=vec4(uColor,k*uAmt*(1.-smoothstep(2.5,8.5,d))); }`,
    }))
    this.floor.renderOrder = -2
    this.glow = new THREE.Mesh(new THREE.PlaneGeometry(6.4, 3.4).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
      uniforms: { uColor: { value: new THREE.Color(this.colors.glow) }, uAmt: { value: 1 } },
      vertexShader: 'varying vec2 p; void main(){ p=position.xz; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
      fragmentShader: `varying vec2 p; uniform vec3 uColor; uniform float uAmt;
        void main(){ vec2 q=abs(p)-vec2(1.95,.62); float d=length(max(q,0.))+min(max(q.x,q.y),0.)-.16; float under=1.-smoothstep(-.35,.12,d);
        float ring=exp(-pow(max(d,-d*.35)/.26,1.3)); gl_FragColor=vec4(uColor*ring*.75*uAmt, under*.85); }`,
    }))
    this.glow.position.y = 0.002
    this.glow.renderOrder = -1
    this.scene.add(this.floor, this.glow)
    this.controls = new OrbitControls(this.camera, canvas)
    this.controls.enableDamping = true
    this.controls.dampingFactor = 0.09
    this.controls.minDistance = 0.15
    this.controls.maxDistance = 14
    this.controls.zoomSpeed = 1.3
    this.controls.addEventListener('change', () => (this.dirty = true))
    this.controls.addEventListener('start', () => (this.fly = null))
    this.look([3.95, 1.45, 3.15], [0.1, 0.52, 0], true)
  }

  /** Dark garage with strip lights, baked once for reflections. */
  private studio() {
    const s = new THREE.Scene()
    s.add(new THREE.Mesh(new THREE.BoxGeometry(14, 7, 14), new THREE.MeshBasicMaterial({ color: 0x0e1014, side: THREE.BackSide })))
    const strip = (w: number, h: number, d: number, x: number, y: number, z: number, c: number, k: number) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(k) }))
      m.position.set(x, y, z); s.add(m)
    }
    for (const z of [-3.2, 0, 3.2]) strip(9, 0.08, 0.7, 0, 3.4, z, 0xffffff, 9)
    strip(9, 1.1, 0.1, 0, 0.6, 6.6, 0xcfe4ff, 2.2); strip(9, 1.1, 0.1, 0, 0.6, -6.6, 0xcfe4ff, 1.6)
    strip(0.1, 1.6, 4, 6.6, 0.9, 0, 0xffffff, 2.6); strip(0.1, 1.0, 5, -6.6, 0.7, 0, 0xffd9b0, 1.8)
    strip(14, 0.05, 14, 0, -3.4, 0, 0x2a2f36, 1)
    const g = new THREE.PMREMGenerator(this.renderer)
    const t = g.fromScene(s, 0.025).texture
    g.dispose()
    return t
  }

  setParts(kit: Kit) {
    for (const p of this.parts) p.meshes.forEach((m) => m.geometry.dispose())
    this.root.clear()
    this.parts = kit.parts
    for (const p of this.parts) this.root.add(p.group)
    this.spot = null
    if (this.selected) this.selected = this.parts.find((p) => p.id === this.selected.id) ?? null
    this.refresh()
  }

  private material(key: Mat, part: Part): THREE.Material {
    const e = this.edits[part.id], sel = this.selected === part
    const outer = part.sys === 'body' || part.sys === 'glass'
    const veil = !!this.spot && this.spot !== part
    const ghost = veil || (this.shade === 'xray' ? outer || part.shell : this.cutaway && part.shell)
    const id = [key, this.shade, ghost, veil, sel, e?.color ?? '', ghost || this.shade === 'wire' ? part.sys : ''].join()
    let m = this.cache.get(id) as THREE.MeshPhysicalMaterial
    if (m) return m
    const d = DEF[key], c = this.colors
    const col = new THREE.Color(e?.color ?? (key === 'paint' ? c.paint : key === 'paint2' ? c.paint2 : key === 'rim' ? c.rim : key === 'custom' ? c.cover : d.color))
    m = d.coat ? new THREE.MeshPhysicalMaterial({ clearcoat: d.coat, clearcoatRoughness: 0.06 }) : (new THREE.MeshStandardMaterial() as THREE.MeshPhysicalMaterial)
    m.color = col; m.metalness = d.metal; m.roughness = d.rough; m.side = THREE.DoubleSide
    if (d.glow) { m.emissive = col.clone(); m.emissiveIntensity = d.glow }
    if (d.alpha) { m.transparent = true; m.opacity = d.alpha; m.depthWrite = false }
    // line, line strength, fill, fill strength, body alpha
    let line = 0x000000, amt = 0, fill = 0xffffff, fillAmt = 0, alpha = 1
    const sys = SYSTEMS[part.sys][1]
    if (this.shade === 'mesh') { line = 0x05060a; amt = 0.92; fill = 0xd9d4ea; fillAmt = 1; m.transparent = false; m.opacity = 1; m.depthWrite = true; m.emissiveIntensity = 0; if (e?.color) fill = col.getHex() }
    if (this.shade === 'wire') { line = outer ? this.lineColor : sys; amt = 1; fill = 0x000000; fillAmt = 2; m.transparent = false; m.opacity = 1; m.depthWrite = true }
    if (ghost) {
      m.transparent = true; m.opacity = 1; m.depthWrite = false; m.emissiveIntensity = 0
      line = outer ? this.lineColor : sys; amt = veil ? 0.05 : 0.3; fill = line; fillAmt = 2; alpha = veil ? 0.006 : 0.022
    }
    if (sel) { line = 0xffe600; amt = Math.max(amt, 0.85); if (this.shade !== 'mesh' && !ghost) { m.emissive = new THREE.Color(0xffd000); m.emissiveIntensity = 0.12 } if (this.shade === 'mesh') { fill = 0xffe600; line = 0x000000 } if (ghost) alpha = 0.16 }
    m.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, { uLine: { value: new THREE.Color(line) }, uAmt: { value: amt }, uFill: { value: new THREE.Color(fill) }, uFillAmt: { value: fillAmt }, uAlpha: { value: alpha }, uGhost: { value: ghost ? 1 : 0 } })
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vBary;').replace('#include <begin_vertex>', '#include <begin_vertex>\nint k3=gl_VertexID%3; vBary=vec3(float(k3==0),float(k3==1),float(k3==2));')
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vBary; uniform vec3 uLine,uFill; uniform float uAmt,uFillAmt,uAlpha,uGhost;')
        .replace('#include <color_fragment>', '#include <color_fragment>\nif(uFillAmt>.5&&uFillAmt<1.5) diffuseColor.rgb=uFill;')
        .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nif(uFillAmt>.5&&uFillAmt<1.5){ metalnessFactor=0.; roughnessFactor=.75; }')
        .replace('#include <dithering_fragment>', `#include <dithering_fragment>
          vec3 fw=max(fwidth(vBary),vec3(1e-5)); vec3 ed=smoothstep(fw*.35,fw*1.35,vBary); float ln=1.-min(min(ed.x,ed.y),ed.z);
          float dense=max(max(fw.x,fw.y),fw.z); ln*=1.-.8*smoothstep(.22,.8,dense);
          if(uFillAmt>1.5) gl_FragColor.rgb=uFill*mix(1.,uAlpha*0.+1.,uGhost);
          gl_FragColor.rgb=mix(gl_FragColor.rgb,uLine,ln*uAmt);
          if(uGhost>.5) gl_FragColor.a=max(uAlpha,ln*uAmt);`)
    }
    m.customProgramCacheKey = () => 'boostline'
    this.cache.set(id, m)
    return m
  }

  /** Applies shading, visibility, edits and explode to every part. */
  refresh(colorsChanged = false) {
    if (colorsChanged) { this.cache.forEach((m) => m.dispose()); this.cache.clear() }
    for (const p of this.parts) {
      const e = this.edits[p.id]
      p.group.visible = !e?.hidden && !this.off.has(p.sys) && (!this.isolate || this.isolate(p))
      if (p.group.userData.flash) p.group.visible &&= this.cutaway || this.shade === 'xray'
      p.group.position.copy(p.explode).multiplyScalar(this.explode).add(p.home)
      if (e?.p) p.group.position.add(new THREE.Vector3(...(e.p as [number, number, number])))
      const c = this.pivot(p)
      p.group.rotation.set(...((e?.r ?? [0, 0, 0]).map((a) => (a * Math.PI) / 180) as [number, number, number]))
      p.group.scale.setScalar(e?.s ?? 1)
      // turn and scale about the part's own middle
      p.group.position.add(c).sub(c.clone().multiplyScalar(e?.s ?? 1).applyEuler(p.group.rotation))
      for (const m of p.meshes) { m.material = this.material(m.userData.mat, p); m.renderOrder = (m.material as any).transparent ? 2 : 0 }
    }
    const lines = this.shade !== 'paint'
    ;(this.floor.material as any).uniforms.uAmt.value = lines ? 0.28 : 0.45
    this.glow.visible = !this.isolate && this.explode < 0.02 && this.shade === 'paint' && !this.spot && !this.spot
    ;(this.glow.material as any).uniforms.uColor.value.set(this.colors.glow)
    this.dirty = true
  }
  private pivot(p: Part) {
    if (!p.group.userData.pivot) {
      const b = new THREE.Box3()
      p.inner.updateMatrix()
      for (const m of p.meshes) { m.geometry.computeBoundingBox(); b.union(m.geometry.boundingBox.clone().applyMatrix4(p.inner.matrix)) }
      p.group.userData.pivot = b.getCenter(new THREE.Vector3())
    }
    return (p.group.userData.pivot as THREE.Vector3).clone()
  }

  look(pos: number[], target: number[], now = false) {
    const to = [new THREE.Vector3(...(pos as [number, number, number])), new THREE.Vector3(...(target as [number, number, number]))]
    // step back on tall screens so the whole car still fits
    const back = Math.max(1, 1.52 / this.camera.aspect)
    to[0].sub(to[1]).multiplyScalar(back).add(to[1])
    if (now) { this.camera.position.copy(to[0]); this.controls.target.copy(to[1]); this.controls.update() }
    else this.fly = { t: 0, from: [this.camera.position.clone(), this.controls.target.clone()], to }
    this.dirty = true
  }
  focus(part: Part) {
    const b = new THREE.Box3().setFromObject(part.group), c = b.getCenter(new THREE.Vector3())
    const d = Math.max(0.7, b.getSize(new THREE.Vector3()).length() * 1.9)
    const dir = this.camera.position.clone().sub(this.controls.target).normalize()
    this.fly = { t: 0, from: [this.camera.position.clone(), this.controls.target.clone()], to: [c.clone().addScaledVector(dir, d), c] }
  }
  pick(x: number, y: number): Part | null {
    const r = this.canvas.getBoundingClientRect(), ray = new THREE.Raycaster()
    ray.setFromCamera(new THREE.Vector2(((x - r.left) / r.width) * 2 - 1, 1 - ((y - r.top) / r.height) * 2), this.camera)
    const list = this.parts.filter((p) => p.group.visible && !p.group.userData.flash).flatMap((p) => p.meshes.filter(() => p.inner.visible))
    for (const h of ray.intersectObjects(list, false)) {
      const p = h.object.parent.parent.userData.part as Part
      const m = (h.object as THREE.Mesh).material as THREE.Material
      if (m.transparent && !m.depthWrite && p.sys !== 'glass') continue // look through ghosted shells
      if (this.shade === 'xray' && p.sys === 'glass') continue
      return p
    }
    return null
  }
  stats() {
    let tri = 0, parts = 0
    const mats = new Set<string>()
    for (const p of this.parts) if (p.group.visible) { parts++; for (const m of p.meshes) { tri += m.geometry.attributes.position.count / 3; mats.add(m.userData.mat) } }
    return { tri, verts: tri * 3, parts, mats: mats.size }
  }
  resize() {
    const p = this.canvas.parentElement, w = Math.max(1, p.clientWidth), h = Math.max(1, p.clientHeight)
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2))
    this.renderer.setSize(w, h, false)
    this.camera.aspect = w / h
    this.camera.updateProjectionMatrix()
    this.dirty = true
  }
  frame(dt: number) {
    if (this.fly) {
      const f = this.fly
      f.t = Math.min(1, f.t + dt / 0.7)
      const k = 1 - (1 - f.t) ** 3
      this.camera.position.lerpVectors(f.from[0], f.to[0], k)
      this.controls.target.lerpVectors(f.from[1], f.to[1], k)
      if (f.t >= 1) this.fly = null
      this.dirty = true
    }
    this.controls.update(dt)
    if (!this.dirty) return
    this.dirty = false
    this.renderer.render(this.scene, this.camera)
  }
}
