import * as THREE from 'three'
import { Reflector } from 'three/examples/jsm/objects/Reflector.js'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { Kit, Mat, Part, SYSTEMS, Sys } from './kit'

export type Shade = 'paint' | 'mesh' | 'wire' | 'xray'
interface Def { color: number; metal: number; rough: number; coat?: number; alpha?: number; glow?: number }
/** Surface effects drawn in the shader. */
const KIND = { none: 0, carbon: 1, metallic: 2, pearl: 3, tyre: 4 }
const FINISH: Record<string, { metal: number; rough: number; coat: number; kind: number }> = {
  gloss: { metal: 0.0, rough: 0.42, coat: 1, kind: 0 }, metallic: { metal: 0.45, rough: 0.36, coat: 1, kind: 2 }, pearl: { metal: 0.06, rough: 0.34, coat: 1, kind: 3 },
  satin: { metal: 0.35, rough: 0.42, coat: 0, kind: 0 }, matte: { metal: 0.05, rough: 0.78, coat: 0, kind: 0 }, chrome: { metal: 1, rough: 0.07, coat: 0, kind: 0 },
}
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
  wine: { color: 0x4c0a12, metal: 0, rough: 0.2, coat: 0.6 }, dark: { color: 0x030405, metal: 0, rough: 0.95 }, graphite: { color: 0x7e838a, metal: 0.8, rough: 0.38 },
  gloss: { color: 0x0b0c0e, metal: 0.3, rough: 0.25, coat: 0.8 }, privacy: { color: 0x07090b, metal: 0, rough: 0.04, alpha: 0.9 },
  carbon: { color: 0x17181a, metal: 0.25, rough: 0.4, coat: 1 }, clear: { color: 0xffffff, metal: 0, rough: 0.03, alpha: 0.13 }, caliper: { color: 0xc41a20, metal: 0.2, rough: 0.38, coat: 0.7 },
  leather: { color: 0x202227, metal: 0, rough: 0.55 }, seam: { color: 0x202227, metal: 0, rough: 0.7 }, badge: { color: 0xffffff, metal: 0.9, rough: 0.25, alpha: 1 },
  accent: { color: 0xc41a20, metal: 0, rough: 0.9 }, plate: { color: 0xffffff, metal: 0, rough: 0.45 },
}
export interface Edit { p?: number[]; r?: number[]; s?: number; color?: string; hidden?: boolean; d?: Bend[] }
/** One push or pull on a part's surface: centre, outward direction, reach, and metres moved outward, forward, up and right. */
export interface Bend { c: number[]; n: number[]; r: number; v: number[] }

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
  colors = { paint: '#e8671b', paint2: '#1b2230', rim: '#d6dadf', cover: '#c41a20', glow: '#39ff6a', caliper: '#c41a20', accent: '#c41a20', leather: '#202227' }
  options = { finish: 'metallic', tint: 1, smoke: false, plate: 'BOOST 01', badge: '' }
  private mirror: Reflector
  /** Wet-floor reflection and sharp shadows; off on slower phones. */
  rich = true
  lineColor = 0x6dff8d
  dirty = true
  parts: Part[] = []
  private cache = new Map<string, THREE.Material>()
  private floor: THREE.Mesh
  private glow: THREE.Mesh
  private fly: { t: number; from: THREE.Vector3[]; to: THREE.Vector3[] } | null = null

  constructor(public canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance', preserveDrawingBuffer: false })
    this.renderer.shadowMap.enabled = true
    this.renderer.shadowMap.type = THREE.PCFShadowMap
    this.renderer.shadowMap.autoUpdate = false // redrawn only when something moves
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping
    this.renderer.toneMappingExposure = 1.12
    this.scene.background = new THREE.Color(0x000000)
    this.scene.environment = this.studio()
    const key = new THREE.DirectionalLight(0xfff4e6, 2.1)
    key.position.set(2.2, 6, 3.4)
    key.castShadow = true
    key.shadow.mapSize.set(2048, 2048)
    Object.assign(key.shadow.camera, { left: -3.2, right: 3.2, top: 3.2, bottom: -3.2, near: 1, far: 12 })
    key.shadow.bias = -0.0006; key.shadow.normalBias = 0.012; key.shadow.radius = 3
    this.scene.add(key, this.root)
    this.floor = new THREE.Mesh(new THREE.PlaneGeometry(40, 40).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({
      transparent: true, depthWrite: false,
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
    this.mirror = new Reflector(new THREE.PlaneGeometry(16, 16), { textureWidth: 1024, textureHeight: 640, multisample: 0, clipBias: 0.002, shader: {
      name: 'wet', uniforms: { color: { value: null }, tDiffuse: { value: null }, textureMatrix: { value: null } },
      vertexShader: 'uniform mat4 textureMatrix; varying vec4 vUv; varying vec3 w; void main(){ vUv=textureMatrix*vec4(position,1.); w=(modelMatrix*vec4(position,1.)).xyz; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
      fragmentShader: `uniform vec3 color; uniform sampler2D tDiffuse; varying vec4 vUv; varying vec3 w;
        void main(){ vec2 u=vUv.xy/vUv.w; vec3 c=vec3(0.); float k=0.;
          for(int i=-2;i<=2;i++) for(int j=-1;j<=1;j++){ float g=exp(-float(i*i+j*j)*.35); c+=g*texture2D(tDiffuse,u+vec2(float(i)*.0022,float(j)*.004)).rgb; k+=g; }
          vec3 v=normalize(cameraPosition-w); float f=.07+.4*pow(1.-max(v.y,0.),3.); float d=length(w.xz);
          gl_FragColor=vec4((c/k*f+color*.012)*(1.-smoothstep(2.6,7.5,d)),1.);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }` } })
    this.mirror.rotation.x = -Math.PI / 2; this.mirror.position.y = -0.003; this.mirror.renderOrder = -3
    this.scene.add(this.mirror, this.floor, this.glow)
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
    s.add(new THREE.Mesh(new THREE.BoxGeometry(14, 7, 14), new THREE.MeshBasicMaterial({ color: 0x2a2e35, side: THREE.BackSide })))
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
    const fin = key === 'paint' ? FINISH[this.options.finish] ?? FINISH.metallic : null, coat = fin ? fin.coat : d.coat
    const kind = fin ? fin.kind : key === 'carbon' ? KIND.carbon : key === 'rubber' ? KIND.tyre : 0
    const col = new THREE.Color(e?.color ?? (key === 'paint' ? c.paint : key === 'paint2' ? c.paint2 : key === 'rim' ? c.rim : key === 'custom' ? c.cover : key === 'caliper' ? c.caliper : key === 'accent' ? c.accent : key === 'leather' || key === 'seam' ? c.leather : d.color))
    if (key === 'seam') col.multiplyScalar(0.45) // stitching: the seats' own colour, in shade
    if (this.options.smoke && (key === 'redlens' || key === 'amber')) col.multiplyScalar(0.35)
    m = coat ? new THREE.MeshPhysicalMaterial({ clearcoat: coat, clearcoatRoughness: 0.03 }) : (new THREE.MeshStandardMaterial() as THREE.MeshPhysicalMaterial)
    m.color = col; m.metalness = fin ? fin.metal : d.metal; m.roughness = fin ? fin.rough : d.rough; m.side = THREE.DoubleSide
    if (d.glow) { m.emissive = col.clone(); m.emissiveIntensity = d.glow }
    if (d.alpha) { m.transparent = true; m.opacity = key === 'glass' ? [0.22, 0.45, 0.72, 0.93][this.options.tint] ?? 0.45 : d.alpha;
      if (key === 'clear') m.envMapIntensity = 1.6
      m.depthWrite = false }
    if (key === 'plate' && this.shade === 'paint') m.map = this.plateMap()
    if (key === 'badge') m.alphaMap = this.badgeMap()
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
      Object.assign(s.uniforms, { uLine: { value: new THREE.Color(line) }, uAmt: { value: amt }, uFill: { value: new THREE.Color(fill) }, uFillAmt: { value: fillAmt }, uAlpha: { value: alpha }, uGhost: { value: ghost ? 1 : 0 }, uKind: { value: kind } })
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vBary,vObj,vWld,vONrm;').replace('#include <begin_vertex>', '#include <begin_vertex>\nint k3=gl_VertexID%3; vBary=vec3(float(k3==0),float(k3==1),float(k3==2)); vObj=position; vONrm=normal; vWld=(modelMatrix*vec4(position,1.)).xyz;')
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vBary,vObj,vWld,vONrm; uniform vec3 uLine,uFill; uniform float uAmt,uFillAmt,uAlpha,uGhost,uKind;\nfloat hash3(vec3 p){ return fract(sin(dot(p,vec3(12.9898,78.233,37.719)))*43758.5453); }')
        .replace('#include <color_fragment>', `#include <color_fragment>
if(uFillAmt>.5&&uFillAmt<1.5) diffuseColor.rgb=uFill;
          else if(uKind>.5&&uKind<1.5){ vec3 n=abs(vONrm); vec2 q=(n.y>.6?vObj.xz:n.x>.6?vObj.zy:vObj.xy)/.0055; vec2 c=floor(q); float t=mod(c.x+c.y,4.); float a=t<2.?1.:0.; vec2 f=fract(q); float r=a>.5?f.y:f.x; float w=(a>.5?.085:.02)*(.55+.9*sin(r*3.1416)); float far=smoothstep(.35,1.1,max(fwidth(q.x),fwidth(q.y))); diffuseColor.rgb=vec3(mix(w,.05,far)); }
          else if(uKind>1.5&&uKind<2.5){ vec3 g=vObj*700.; float far=smoothstep(.5,2.,length(fwidth(g))); diffuseColor.rgb*=mix(.78+.5*hash3(floor(g)),1.,far); }
          else if(uKind>2.5&&uKind<3.5){ float k=1.-abs(dot(normalize(vNormal),normalize(vViewPosition))); diffuseColor.rgb=mix(diffuseColor.rgb,diffuseColor.brg*.55+diffuseColor.rgb*.45,smoothstep(.25,.95,k)); }
          else if(uKind>3.5){ float r=length(vObj.xy); if(r>.27&&abs(vObj.z)<.1){ float a=atan(vObj.y,vObj.x)*36./3.14159; float b=fract(a+abs(vObj.z)*9.); float far=smoothstep(.3,1.,fwidth(a)); diffuseColor.rgb*=mix(b<.13?.25:1.,.9,far); } }`)
        .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nif(uFillAmt>.5&&uFillAmt<1.5){ metalnessFactor=0.; roughnessFactor=.75; }')
        .replace('#include <aomap_fragment>', '#include <aomap_fragment>\nif(uGhost<.5){ float ao=mix(.3,1.,smoothstep(.04,.6,vWld.y)); float dn=mix(1.,.45,clamp(-vONrm.y,0.,1.)); reflectedLight.indirectDiffuse*=ao*dn; reflectedLight.indirectSpecular*=mix(.45,1.,ao)*mix(1.,.6,clamp(-vONrm.y,0.,1.)); }')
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

  /** Pushes and pulls the surface. The untouched shape is kept, so every change can be undone. */
  private bend(p: Part, list: Bend[] | undefined) {
    const key = list?.length ? JSON.stringify(list) : ''
    if ((p.group.userData.bent ?? '') === key) return
    p.group.userData.bent = key
    for (const m of p.meshes) {
      const P = m.geometry.attributes.position as THREE.BufferAttribute, N = m.geometry.attributes.normal as THREE.BufferAttribute
      const base = (m.userData.base ??= { p: P.array.slice(), n: N.array.slice() })
      P.array.set(base.p); N.array.set(base.n)
      for (const b of list ?? []) {
        const v = [b.n[0] * b.v[0] + b.v[1], b.n[1] * b.v[0] + b.v[2], b.n[2] * b.v[0] + b.v[3]]
        for (let i = 0; i < P.count; i++) {
          const x = P.getX(i) - b.c[0], y = P.getY(i) - b.c[1], z = P.getZ(i) - b.c[2], q = (x * x + y * y + z * z) / (b.r * b.r)
          if (q >= 1) continue
          const w = (1 - q) ** 2, k = (-4 * (1 - q)) / (b.r * b.r), nx = N.getX(i), ny = N.getY(i), nz = N.getZ(i)
          // normals follow the bend exactly, so light still rolls smoothly over it
          let den = 1 + k * (v[0] * x + v[1] * y + v[2] * z); if (Math.abs(den) < 0.08) den = 0.08 * (Math.sign(den) || 1)
          const s = (k * (v[0] * nx + v[1] * ny + v[2] * nz)) / den, ax = nx - x * s, ay = ny - y * s, az = nz - z * s, L = Math.hypot(ax, ay, az) || 1
          P.setXYZ(i, P.getX(i) + v[0] * w, P.getY(i) + v[1] * w, P.getZ(i) + v[2] * w); N.setXYZ(i, ax / L, ay / L, az / L)
        }
      }
      P.needsUpdate = N.needsUpdate = true; m.geometry.computeBoundingSphere()
    }
  }
  /** Yellow ball that marks the spot being reshaped. */
  mark(p: Part | null, c?: number[]) {
    this.ball.removeFromParent()
    if (p && c) { this.ball.position.set(c[0], c[1], c[2]); p.group.add(this.ball); this.ball.applyMatrix4(p.inner.matrix) }
    this.dirty = true
  }
  private ball = new THREE.Mesh(new THREE.SphereGeometry(0.014, 16, 12), new THREE.MeshBasicMaterial({ color: 0xffe600, depthTest: false }))
  /** Where the last picked ray landed, in the part's own space. */
  hit: { part: Part; c: number[]; n: number[] } | null = null

  /** Applies shading, visibility, edits and explode to every part. */
  refresh(colorsChanged = false) {
    if (colorsChanged) { this.cache.forEach((m) => m.dispose()); this.cache.clear() }
    for (const p of this.parts) {
      const e = this.edits[p.id]
      this.bend(p, e?.d)
      p.group.visible = !e?.hidden && !this.off.has(p.sys) && (!this.isolate || this.isolate(p))
      if (p.group.userData.flash) p.group.visible &&= this.cutaway || this.shade === 'xray'
      p.group.position.copy(p.explode).multiplyScalar(this.explode).add(p.home)
      if (e?.p) p.group.position.add(new THREE.Vector3(...(e.p as [number, number, number])))
      const c = this.pivot(p)
      p.group.rotation.set(...((e?.r ?? [0, 0, 0]).map((a) => (a * Math.PI) / 180) as [number, number, number]))
      p.group.scale.setScalar(e?.s ?? 1)
      // turn and scale about the part's own middle
      p.group.position.add(c).sub(c.clone().multiplyScalar(e?.s ?? 1).applyEuler(p.group.rotation))
      for (const m of p.meshes) { m.material = this.material(m.userData.mat, p); const see = (m.material as any).transparent; m.renderOrder = see ? 2 : 0; m.castShadow = !see && this.shade === 'paint'; m.receiveShadow = m.castShadow; m.visible = m.userData.mat !== 'clear' || this.shade === 'paint' }
    }
    const lines = this.shade !== 'paint'
    ;(this.floor.material as any).uniforms.uAmt.value = lines ? 0.28 : 0.45
    this.glow.visible = !this.isolate && this.explode < 0.02 && this.shade === 'paint' && !this.spot && !this.spot
    ;(this.glow.material as any).uniforms.uColor.value.set(this.colors.glow)
    this.mirror.visible = this.rich && this.shade === 'paint' && !this.spot
    this.renderer.shadowMap.needsUpdate = true
    this.dirty = true
  }
  private badgeTex: { text: string; map: THREE.Texture } | null = null
  /** Letters for the tailgate: white shape on black, used as a cut-out. */
  private badgeMap() {
    const text = this.options.badge || ' '
    if (this.badgeTex?.text === text) return this.badgeTex.map
    const c = document.createElement('canvas'); c.width = 1024; c.height = 128
    const g = c.getContext('2d')
    g.fillStyle = '#000'; g.fillRect(0, 0, 1024, 128); g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle'
    ;(g as any).letterSpacing = '36px'; g.font = '400 82px Michroma, sans-serif'; g.fillText(text, 530, 66, 960)
    const map = new THREE.CanvasTexture(c); map.anisotropy = 8
    this.badgeTex?.map.dispose(); this.badgeTex = { text, map }
    return map
  }
  private plateTex: { text: string; map: THREE.Texture } | null = null
  private plateMap() {
    const text = this.options.plate || ' '
    if (this.plateTex?.text === text) return this.plateTex.map
    const c = document.createElement('canvas'); c.width = 1024; c.height = 220
    const g = c.getContext('2d')
    g.fillStyle = '#e9eaec'; g.fillRect(0, 0, 1024, 220); g.strokeStyle = '#15171a'; g.lineWidth = 10; g.strokeRect(14, 14, 996, 192)
    g.fillStyle = '#101214'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = '600 168px "Barlow Semi Condensed", sans-serif'; g.fillText(text, 512, 118, 920)
    const map = new THREE.CanvasTexture(c); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 8
    this.plateTex?.map.dispose(); this.plateTex = { text, map }
    return map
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

  /** Fits the light on the floor to the car above it. */
  size(s: { front: number; rear: number; width: number }) { this.glow.scale.set((s.front + s.rear) / 4.49, 1, s.width / 1.77); this.glow.position.x = (s.front - s.rear) / 2 }

  look(pos: number[], target: number[], now = false) {
    const to = [new THREE.Vector3(...(pos as [number, number, number])), new THREE.Vector3(...(target as [number, number, number]))]
    // step back on tall screens so the whole car still fits
    const back = Math.max(1, 1.52 / this.camera.aspect)
    to[0].sub(to[1]).multiplyScalar(back).add(to[1])
    if (now) { this.fly = null; this.camera.position.copy(to[0]); this.controls.target.copy(to[1]); this.controls.update() }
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
      const n = h.face.normal.clone().multiplyScalar(h.face.normal.clone().transformDirection(h.object.matrixWorld).dot(ray.ray.direction) > 0 ? -1 : 1)
      this.hit = { part: p, c: h.object.worldToLocal(h.point.clone()).toArray(), n: n.toArray() }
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
