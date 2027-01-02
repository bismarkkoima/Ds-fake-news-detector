import * as THREE from 'three'
import { Reflector } from 'three/examples/jsm/objects/Reflector.js'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { Kit, Mat, Part, SYSTEMS, Sys } from './kit'
import { SUN } from './sets'
import { Backdrop, Stage } from './stage'

export type Shade = 'paint' | 'mesh' | 'wire' | 'xray'
interface Def { color: number; metal: number; rough: number; coat?: number; alpha?: number; glow?: number }
/** Surface effects drawn in the shader. */
const KIND = { none: 0, carbon: 1, metallic: 2, pearl: 3, tyre: 4, wood: 5, perf: 6 }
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
  bronze: { color: 0xb08f6e, metal: 0.85, rough: 0.36 }, green: { color: 0x7fb069, metal: 0, rough: 0.5 }, silver: { color: 0xb4b8bb, metal: 0.3, rough: 0.42 }, linen: { color: 0xa9aaa6, metal: 0, rough: 0.95, glow: 0.16 },
  perf: { color: 0x202227, metal: 0, rough: 0.6 }, wood: { color: 0x3f2c22, metal: 0, rough: 0.38 }, sand: { color: 0xb39d76, metal: 0, rough: 0.95, glow: 0.16 },
  accent: { color: 0xc41a20, metal: 0, rough: 0.9 }, plate: { color: 0xffffff, metal: 0, rough: 0.45 },
}
export interface Edit { p?: number[]; r?: number[]; s?: number; color?: string; hidden?: boolean; d?: Bend[] }
/** One push or pull on a part's surface: centre, outward direction, reach, and metres moved outward, forward, up and right. */
export interface Bend { c: number[]; n: number[]; r: number; v: number[] }

export type Seat = 'driver' | 'passenger' | 'rear'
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
  /** Line width in pictures, so wireframes look the same at any size. */
  private thick = { value: 1 }
  private cache = new Map<string, THREE.Material>()
  private key = new THREE.DirectionalLight(0xfff4e6, 2.1)
  private home: THREE.Texture
  /** Rooms for pictures. `null` is the app's own dark floor. */
  stage: Stage
  private look2: ReturnType<Stage['open']> | null = null
  /** True while a picture is being drawn piece by piece. */
  held = false
  /** Pictures are drawn this many times larger and then shrunk, for smooth edges. */
  sharp = 2
  /** Largest piece drawn at once, in pixels. */
  piece = 2048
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
    this.scene.background = this.black
    this.scene.environment = this.home = this.studio()
    const key = this.key
    key.position.set(2.2, 6, 3.4)
    key.castShadow = true
    key.shadow.mapSize.set(2048, 2048)
    Object.assign(key.shadow.camera, { left: -3.2, right: 3.2, top: 3.2, bottom: -3.2, near: 1, far: 12 })
    key.shadow.bias = -0.0006; key.shadow.normalBias = 0.012; key.shadow.radius = 3
    this.stage = new Stage(this.renderer)
    this.scene.add(key, key.target, this.root, this.stage.group)
    this.floor = new THREE.Mesh(new THREE.PlaneGeometry(40, 40).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({
      transparent: true, depthWrite: false,
      uniforms: { uColor: { value: new THREE.Color(0x2f6f7a) }, uAmt: { value: 0.5 }, uThick: this.thick },
      vertexShader: 'varying vec3 w; void main(){ w=(modelMatrix*vec4(position,1.)).xyz; gl_Position=projectionMatrix*viewMatrix*vec4(w,1.); }',
      fragmentShader: `varying vec3 w; uniform vec3 uColor; uniform float uAmt,uThick;
        float g(float s){ vec2 c=w.xz/s; vec2 f=fwidth(c)*uThick; vec2 a=abs(fract(c-.5)-.5)/f; float l=1.-min(min(a.x,a.y),1.); return l*(1.-smoothstep(.2,.6,max(f.x,f.y))); }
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
    this.controls.addEventListener('start', () => { if (this.seated && this.fly) this.land(); this.fly = null })
    // from a seat, the wheel and two fingers change the lens instead of the distance
    const touch = new Map<number, [number, number]>(), gap = () => { const [a, b] = [...touch.values()]; return Math.hypot(a[0] - b[0], a[1] - b[1]) }
    canvas.addEventListener('wheel', (e) => { if (this.seated) { e.preventDefault(); this.zoomSeat(Math.exp(e.deltaY * 0.0012)) } }, { passive: false })
    canvas.addEventListener('pointerdown', (e) => touch.set(e.pointerId, [e.clientX, e.clientY]))
    canvas.addEventListener('pointermove', (e) => { if (!touch.has(e.pointerId)) return; const was = touch.size === 2 ? gap() : 0; touch.set(e.pointerId, [e.clientX, e.clientY]); if (was && this.seated) this.zoomSeat(was / Math.max(1, gap())) })
    for (const k of ['pointerup', 'pointercancel']) canvas.addEventListener(k, (e: PointerEvent) => touch.delete(e.pointerId))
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
    // painted panels have dark trim on the side that faces the cabin
    const lined = part.sys === 'body' && /^(paint2?|carbon)$/.test(key) ? (/^roof/.test(part.id) ? 1 : /^(door|quarter)/.test(part.id) ? 2 : /^(tail$|tailgate)/.test(part.id) ? 3 : 0) : 0
    const id = [key, this.shade, ghost, veil, sel, e?.color ?? '', ghost || this.shade === 'wire' ? part.sys : '', lined].join()
    let m = this.cache.get(id) as THREE.MeshPhysicalMaterial
    if (m) return m
    const d = DEF[key], c = this.colors
    const fin = key === 'paint' ? FINISH[this.options.finish] ?? FINISH.metallic : null, coat = fin ? fin.coat : d.coat
    const kind = fin ? fin.kind : key === 'carbon' ? KIND.carbon : key === 'rubber' ? KIND.tyre : key === 'wood' ? KIND.wood : key === 'perf' ? KIND.perf : 0
    const col = new THREE.Color(e?.color ?? (key === 'paint' ? c.paint : key === 'paint2' ? c.paint2 : key === 'rim' ? c.rim : key === 'custom' ? c.cover : key === 'caliper' ? c.caliper : key === 'accent' ? c.accent : key === 'leather' || key === 'seam' || key === 'perf' ? c.leather : d.color))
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
      Object.assign(s.uniforms, this.stage.sun, { uThick: this.thick }, { uLine: { value: new THREE.Color(line) }, uAmt: { value: amt }, uFill: { value: new THREE.Color(fill) }, uFillAmt: { value: fillAmt }, uAlpha: { value: alpha }, uGhost: { value: ghost ? 1 : 0 }, uKind: { value: kind }, uLined: { value: lined } })
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vBary,vObj,vWld,vONrm;').replace('#include <begin_vertex>', '#include <begin_vertex>\nint k3=gl_VertexID%3; vBary=vec3(float(k3==0),float(k3==1),float(k3==2)); vObj=position; vONrm=normal; vWld=(modelMatrix*vec4(position,1.)).xyz;')
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vBary,vObj,vWld,vONrm; uniform vec3 uLine,uFill; uniform float uAmt,uFillAmt,uAlpha,uGhost,uKind,uLined,uThick;\n' + SUN + '\nfloat hash3(vec3 p){ return fract(sin(dot(p,vec3(12.9898,78.233,37.719)))*43758.5453); }')
        .replace('#include <color_fragment>', `#include <color_fragment>
if(uFillAmt>.5&&uFillAmt<1.5) diffuseColor.rgb=uFill;
          else if(uKind>.5&&uKind<1.5){ vec3 n=abs(vONrm); vec2 q=(n.y>.6?vObj.xz:n.x>.6?vObj.zy:vObj.xy)/.0055; vec2 c=floor(q); float t=mod(c.x+c.y,4.); float a=t<2.?1.:0.; vec2 f=fract(q); float r=a>.5?f.y:f.x; float w=(a>.5?.085:.02)*(.55+.9*sin(r*3.1416)); float far=smoothstep(.35,1.1,max(fwidth(q.x),fwidth(q.y))); diffuseColor.rgb=vec3(mix(w,.05,far)); }
          else if(uKind>1.5&&uKind<2.5){ vec3 g=vObj*700.; float far=smoothstep(.5,2.,length(fwidth(g))); diffuseColor.rgb*=mix(.78+.5*hash3(floor(g)),1.,far); }
          else if(uKind>2.5&&uKind<3.5){ float k=1.-abs(dot(normalize(vNormal),normalize(vViewPosition))); diffuseColor.rgb=mix(diffuseColor.rgb,diffuseColor.brg*.55+diffuseColor.rgb*.45,smoothstep(.25,.95,k)); }
          else if(uKind>5.5){ vec2 p=abs(vONrm.y)>.72?vObj.xz:vObj.yz, c=vec2(.0068,.0078), q=p/c; float w=max(length(vec2(dFdx(p.x),dFdy(p.x))),length(vec2(dFdx(p.y),dFdy(p.y))))/.0014; q.y+=.5*mod(floor(q.x),2.); float r=length((fract(q)-.5)*c)/.0014, e=clamp(w*.7,.15,1.); diffuseColor.rgb*=1.-.8*mix(1.-smoothstep(1.-e,1.+e,r),.116,smoothstep(1.1,2.8,w)); }
          else if(uKind>4.5){ float a=vObj.z*.9+vObj.y*.45; vec2 q=vec2(a*380.+sin(vObj.x*12.+a*34.)*1.5,vObj.x*8.),i=floor(q),f=fract(q); f=f*f*(3.-2.*f); float n=mix(mix(hash3(vec3(i,1.)),hash3(vec3(i+vec2(1.,0.),1.)),f.x),mix(hash3(vec3(i+vec2(0.,1.),1.)),hash3(vec3(i+1.,1.)),f.x),f.y); float h=hash3(vec3(floor(a*1500.),floor(vObj.x*26.),2.)); float far=smoothstep(.35,1.3,fwidth(q.x)); diffuseColor.rgb*=mix((.30+1.15*n*n+.2*n)*mix(.86+.28*h,1.,smoothstep(.3,1.,fwidth(a*1500.))),.72,far); }
          else if(uKind>3.5){ float r=length(vObj.xy); if(r>.27&&abs(vObj.z)<.1){ float a=atan(vObj.y,vObj.x)*36./3.14159; float b=fract(a+abs(vObj.z)*9.); float far=smoothstep(.3,1.,fwidth(a)); diffuseColor.rgb*=mix(b<.13?.25:1.,.9,far); } }`)
        .replace('#include <metalnessmap_fragment>', `#include <metalnessmap_fragment>
          if(uFillAmt>.5&&uFillAmt<1.5){ metalnessFactor=0.; roughnessFactor=.75; }
          bool trim=false; if(uLined>.5&&uFillAmt<.5){ vec3 q=(gl_FrontFacing?1.:-1.)*vONrm; trim=uLined<1.5?q.y<-.25:uLined<2.5?q.z*sign(vObj.z)<-.2:q.x>.3; if(trim){ diffuseColor.rgb=vec3(.017,.018,.021); metalnessFactor=0.; roughnessFactor=.92; } }`)
        .replace('#include <lights_fragment_begin>', THREE.ShaderChunk.lights_fragment_begin.replace('getDirectionalLightInfo( directionalLight, directLight );', 'getDirectionalLightInfo( directionalLight, directLight ); directLight.color *= sunAt( vWld );'))
        .replace('#include <aomap_fragment>', '#include <aomap_fragment>\nif(uGhost<.5){ float ao=mix(.3,1.,smoothstep(.04,.6,vWld.y)); float dn=mix(1.,.45,clamp(-vONrm.y,0.,1.)); reflectedLight.indirectDiffuse*=ao*dn; reflectedLight.indirectSpecular*=mix(.45,1.,ao)*mix(1.,.6,clamp(-vONrm.y,0.,1.)); }')
        .replace('#include <dithering_fragment>', `#include <dithering_fragment>
          vec3 fw=max(fwidth(vBary),vec3(1e-5))*uThick; vec3 ed=smoothstep(fw*.35,fw*1.35,vBary); float ln=1.-min(min(ed.x,ed.y),ed.z);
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
    this.floor.visible = !this.stage.now
    this.glow.visible = !this.stage.now && !this.isolate && this.explode < 0.02 && this.shade === 'paint' && !this.spot && !this.spot
    ;(this.glow.material as any).uniforms.uColor.value.set(this.colors.glow)
    this.mirror.visible = !this.stage.now && this.rich && this.shade === 'paint' && !this.spot
    this.backdrop()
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

  /** Where the eyes are when the view is from a seat. */
  seated: THREE.Vector3 | null = null
  private zoom = 1
  /** Outer size of a part as built, in metres. */
  private extent(id: string) { const p = this.parts.find((q) => q.id === id); if (!p) return null; const b = new THREE.Box3(); for (const m of p.meshes) { m.geometry.computeBoundingBox(); b.union(m.geometry.boundingBox) } return b.translate(p.home) }
  /** Seats you can look from in this car. The steering wheel tells which one is the driver's. */
  seats(): Partial<Record<Seat, { eye: THREE.Vector3; gaze: THREE.Vector3 }>> {
    const wheel = this.extent('steering-wheel'), rear = this.extent('seat-rear'), right = wheel && wheel.min.z + wheel.max.z > 0, out: ReturnType<View['seats']> = {}
    for (const [who, id] of [['driver', right ? 'seat-r' : 'seat-l'], ['passenger', right ? 'seat-l' : 'seat-r']] as const) {
      const b = wheel && this.extent(id); if (!b) continue
      const z = (b.min.z + b.max.z) / 2
      out[who] = { eye: new THREE.Vector3(b.min.x + 0.25, b.max.y - 0.07, z), gaze: new THREE.Vector3(1, -0.24, -z * (who === 'driver' ? 0.45 : 0.8)) }
    }
    if (rear) out.rear = { eye: new THREE.Vector3(rear.min.x + 0.3, rear.max.y, 0), gaze: new THREE.Vector3(1, -0.2, 0) }
    return out
  }
  /** Moves the eyes to a seat: dragging then looks around instead of circling the car. Without `gaze` the eyes keep looking the same way. */
  sit(eye: THREE.Vector3, gaze: THREE.Vector3 | null, now = false) {
    // when the camera is still on its way into the seat, keep the way it will look, not the way it happens to look now
    const c = this.controls, [pos, aim] = this.fly?.to ?? [this.camera.position, c.target], dir = (gaze?.clone() ?? aim.clone().sub(pos)).normalize()
    if (gaze) this.zoom = 1
    this.seated = eye.clone(); this.fit(); c.enableZoom = c.enablePan = false; c.minDistance = 0.005; c.minPolarAngle = 0.45; c.maxPolarAngle = 2.5
    this.fly = { t: 0, from: [this.camera.position.clone(), c.target.clone()], to: [eye.clone().addScaledVector(dir, -0.01), eye.clone()] }
    if (now) this.land()
    this.backdrop(); this.dirty = true
  }
  /** Back out of the car. */
  stand() {
    if (!this.seated) return
    const c = this.controls
    this.seated = null; this.fly = null; this.fit(); c.enableZoom = c.enablePan = true; c.minDistance = 0.15; c.minPolarAngle = 0; c.maxPolarAngle = Math.PI; c.rotateSpeed = 1
    this.backdrop()
  }
  /** Puts the camera exactly where it was before. */
  put(pos: THREE.Vector3, target: THREE.Vector3) { this.fly = null; for (let i = 0; i < 2; i++) { this.controls.target.copy(target); this.camera.position.copy(pos); this.arrive() } this.dirty = true }
  /** Ends a camera move at once, so a picture never catches it half-way. */
  arrive() { if (this.fly) this.land(); if (this.camera.fov !== this.lens) { this.camera.fov = this.lens; this.camera.updateProjectionMatrix() } for (let i = 0; i < 90; i++) this.controls.update(0.05); this.camera.updateMatrixWorld() }
  private land() { const f = this.fly; if (f) { this.camera.position.copy(f.to[0]); this.controls.target.copy(f.to[1]); this.fly = null; this.camera.fov = this.lens; this.camera.updateProjectionMatrix(); this.controls.update() } this.dirty = true }
  private zoomSeat(k: number) { this.zoom = Math.min(1.25, Math.max(0.3, this.zoom * k)); this.fit(); this.dirty = true }
  private lens = 34
  /** Picks the lens: a wide one from a seat, so the dashboard fits on tall and wide screens alike. */
  private fit() {
    const wide = (2 * Math.atan(Math.tan(0.74) / this.camera.aspect) * 180) / Math.PI
    this.lens = this.seated ? Math.min(100, Math.min(84, Math.max(52, wide)) * this.zoom) : 34
    if (this.seated) this.controls.rotateSpeed = (-this.lens / 360) * 1.25
  }
  private hall: THREE.Texture | null = null
  /** The showroom outside the windows: lit walls, ceiling strips and a dark floor, painted once as an all-round picture. */
  private showroom() {
    if (this.hall) return this.hall
    const W = 2048, H = 1024, c = document.createElement('canvas'), g = c.getContext('2d'), deg = (v: number) => H / 2 - (v / 180) * H // height of a line of sight, in degrees
    c.width = W; c.height = H
    const fade = (y0: number, y1: number, stops: [number, string][]) => { const f = g.createLinearGradient(0, y0, 0, y1); for (const [t, k] of stops) f.addColorStop(t, k); g.fillStyle = f; g.fillRect(0, y0, W, y1 - y0) }
    fade(0, deg(24), [[0, '#0d0f12'], [1, '#171a1e']]); fade(deg(24), deg(-5), [[0, '#23272c'], [0.55, '#343940'], [1, '#22252a']]); fade(deg(-5), H, [[0, '#1b1d21'], [0.25, '#101114'], [1, '#08090a']])
    for (let i = 0; i < 16; i++) { // wall panels, each washed by a lamp from above
      const x = (i / 16) * W, w = W / 16, l = g.createRadialGradient(x + w / 2, deg(22), 4, x + w / 2, deg(16), w * 0.9)
      l.addColorStop(0, 'rgba(255,240,218,.55)'); l.addColorStop(0.35, 'rgba(255,236,210,.16)'); l.addColorStop(1, 'rgba(255,236,210,0)')
      g.save(); g.beginPath(); g.rect(x + 2, deg(24), w - 4, deg(-5) - deg(24)); g.clip(); g.fillStyle = l; g.fillRect(x, deg(24), w, deg(-5) - deg(24)); g.restore()
      g.fillStyle = '#14161a'; g.fillRect(x - 1.5, deg(24), 3, deg(-5) - deg(24))
    }
    g.fillStyle = '#0e1013'; g.fillRect(0, deg(-3.6), W, deg(-5) - deg(-3.6)); g.fillStyle = 'rgba(255,255,255,.05)'; g.fillRect(0, deg(-5), W, 3)
    // straight ceiling lights bend in an all-round picture, so they are drawn point by point
    g.lineCap = 'round'
    for (const z of [-5, -2.5, 0, 2.5, 5]) for (const [glow, wide, k] of [['rgba(255,250,240,.10)', 0.9, 1], ['#fff8ec', 0.16, 1]] as const) for (let x = -9; x < 9; x += 0.1) {
      if (Math.abs(x) > 8 || (Math.abs(x) % 4) > 3.4) continue
      const y = 3.1, r = Math.hypot(x, z), u = (Math.atan2(z, x) / (2 * Math.PI) + 0.5) * W, v = deg((Math.atan2(y, r) * 180) / Math.PI), size = (wide / Math.hypot(r, y)) * (H / Math.PI) * k
      g.fillStyle = glow; g.beginPath(); g.ellipse(u, v, size / Math.max(0.25, r / Math.hypot(r, y)), size * 0.5, 0, 0, Math.PI * 2); g.fill()
    }
    this.hall = new THREE.CanvasTexture(c); this.hall.colorSpace = THREE.SRGBColorSpace; this.hall.mapping = THREE.EquirectangularReflectionMapping
    return this.hall
  }
  private backdrop() {
    const s = this.look2, on = !s && !!this.seated && this.shade === 'paint', k = this.key
    this.scene.environment = s?.env ?? this.home
    k.color.set(s?.color ?? 0xfff4e6); k.intensity = s?.power ?? 2.1
    const c = s ? this.stage.box.getCenter(new THREE.Vector3()).setY(this.stage.group.position.y) : new THREE.Vector3()
    k.target.position.copy(c); k.position.set(...((s?.key ?? [2.2, 6, 3.4]) as [number, number, number])); if (s) k.position.normalize().multiplyScalar(7).add(c)
    k.target.updateMatrixWorld()
    if (s) { this.scene.background = s.back; this.scene.backgroundIntensity = 1; this.renderer.toneMappingExposure = s.expose * (this.seated ? 1.35 : 1); this.renderer.setClearAlpha(0); return }
    this.scene.background = on ? this.showroom() : this.black
    this.scene.backgroundIntensity = on ? 2.6 : 1
    this.renderer.toneMappingExposure = on ? 1.5 : 1.12
  }
  private black = new THREE.Color(0x000000)
  /** Puts a backdrop for pictures around what is on show, or takes it away again. Call it again after the model has changed. */
  dress(b: Backdrop | null, whole = true) {
    if (b) {
      this.look2 = this.stage.open(b, this.parts, this.rich)
      if (b === 'design') this.stage.draw(this.scene, this.parts, (mesh) => { const old = this.shade; this.shade = mesh ? 'mesh' : 'paint'; this.refresh(); return () => { this.shade = old; this.refresh() } }, whole)
    } else { this.look2 = null; this.stage.close() }
    this.refresh()
  }
  /** Moves the camera so everything on show fits inside a frame with this shape, seen from the given side. */
  frameUp(dir: number[] | null, aspect: number, now = false) {
    const b = this.stage.box, c = b.getCenter(new THREE.Vector3()), d = dir ? new THREE.Vector3(...(dir as [number, number, number])).normalize() : this.camera.position.clone().sub(this.controls.target).normalize()
    const right = new THREE.Vector3(0, 1, 0).cross(d).normalize(), up = d.clone().cross(right), t = Math.tan((34 * Math.PI) / 360), shown = Math.min(aspect, this.camera.aspect), ty = (t * shown) / aspect, tx = t * shown
    let far = 0.2, lo = [0, 0], hi = [0, 0]
    const P = [0, 1, 2, 3, 4, 5, 6, 7].map((i) => new THREE.Vector3(i & 1 ? b.max.x : b.min.x, i & 2 ? b.max.y : b.min.y, i & 4 ? b.max.z : b.min.z).sub(c))
    for (let k = 0; k < 3; k++) { // a few rounds: how far away, then what is the middle from there
      far = 0.2; for (const p of P) far = Math.max(far, p.dot(d) + Math.abs(p.dot(right)) / (tx * 0.84), p.dot(d) + Math.abs(p.dot(up)) / (ty * 0.8))
      lo = [9, 9]; hi = [-9, -9]; for (const p of P) { const z = far - p.dot(d); [p.dot(right) / z, p.dot(up) / z].forEach((v, i) => { lo[i] = Math.min(lo[i], v); hi[i] = Math.max(hi[i], v) }) }
      const move = right.clone().multiplyScalar(((lo[0] + hi[0]) / 2) * far).addScaledVector(up, ((lo[1] + hi[1]) / 2) * far); c.add(move); for (const p of P) p.sub(move)
    }
    const to = [c.clone().addScaledVector(d, far), c]
    if (now) { this.fly = null; this.camera.position.copy(to[0]); this.controls.target.copy(to[1]); this.controls.update() } else this.fly = { t: 0, from: [this.camera.position.clone(), this.controls.target.clone()], to }
    this.dirty = true
  }
  /** Draws a picture of any size from what the camera sees inside `frame` (in screen pixels), piece by piece so it also works on small graphics chips. */
  async shoot(W: number, H: number, frame: { x: number; y: number; w: number; h: number }, scene: THREE.Scene = this.scene, camera: THREE.PerspectiveCamera = this.camera, step: (done: number) => Promise<void> = async () => {}) {
    const r = this.renderer, out = document.createElement('canvas'), g = out.getContext('2d'), own = scene === this.scene
    out.width = W; out.height = H
    if (!g) throw new Error('This picture is too big for this device. Choose a smaller size.')
    const cw = this.canvas.parentElement.clientWidth, ch = this.canvas.parentElement.clientHeight, most = Math.min(this.piece, r.capabilities.maxTextureSize), fine = this.sharp, rim = 0.04
    const nx = Math.ceil((W * fine * (1 + 2 * rim)) / most), ny = Math.ceil((H * fine * (1 + 2 * rim)) / most), tw = Math.round((W * fine * (1 + 2 * rim)) / nx), th = Math.round((H * fine * (1 + 2 * rim)) / ny)
    this.held = true
    try {
      r.setPixelRatio(1); r.setSize(tw, th, false)
      this.thick.value = this.stage.sun.uThick.value = (H * fine) / (frame.h * Math.min(devicePixelRatio, 2))
      if (own) this.stage.finish(true, this.rich)
      if (own && this.stage.now) this.stage.sharpen(Math.min(1280, tw), Math.min(1280, th), (frame.h * (1 + 2 * rim)) / ny / ch)
      g.imageSmoothingQuality = 'high'
      for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
        // each piece is drawn a little larger than needed, so soft reflections match at the seams
        const w = frame.w / nx, h = frame.h / ny, a = (w * (1 + 2 * rim) - w) / 2, b = (h * (1 + 2 * rim) - h) / 2
        camera.setViewOffset(cw, ch, frame.x + i * w - a, frame.y + j * h - b, w + 2 * a, h + 2 * b)
        r.render(scene, camera)
        const x0 = Math.round((i * W) / nx), x1 = Math.round(((i + 1) * W) / nx), y0 = Math.round((j * H) / ny), y1 = Math.round(((j + 1) * H) / ny), fx = tw / (w + 2 * a), fy = th / (h + 2 * b)
        g.drawImage(this.canvas, a * fx + ((x0 * frame.w) / W - i * w) * fx, b * fy + ((y0 * frame.h) / H - j * h) * fy, (((x1 - x0) * frame.w) / W) * fx, (((y1 - y0) * frame.h) / H) * fy, x0, y0, x1 - x0, y1 - y0)
        await step((j * nx + i + 1) / (nx * ny))
      }
    } finally {
      if (own) this.stage.finish(false, this.rich)
      camera.clearViewOffset(); this.thick.value = this.stage.sun.uThick.value = 1; this.stage.calm(); this.held = false; this.resize()
    }
    return out
  }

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
    if (this.seated) { this.stand(); this.look([3.95, 1.45, 3.15], [0.05, 0.52, 0], true) }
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
    if (this.held) return
    const p = this.canvas.parentElement, w = Math.max(1, p.clientWidth), h = Math.max(1, p.clientHeight)
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2))
    this.renderer.setSize(w, h, false)
    this.camera.aspect = w / h
    this.fit()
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
    if (Math.abs(this.camera.fov - this.lens) > 0.01) { this.camera.fov += (this.lens - this.camera.fov) * (1 - Math.exp(-dt * 7)); this.camera.updateProjectionMatrix(); this.dirty = true }
    if (this.held) return
    this.controls.update(dt)
    if (!this.dirty) return
    this.dirty = false
    if (this.stage.now) this.stage.aim(this.camera, this.controls.target, !!this.seated)
    this.renderer.render(this.scene, this.camera)
  }
}
