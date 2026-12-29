import * as THREE from 'three'
import { MAX_DB } from '../audio/presets'
import type { Meter } from './types'
import { KNOB_START, KNOB_SWEEP, aim, type Layout } from './layout'

export interface DeckValues {
  gains: number[]
  knobs: [number, number] // 0–1
  on: boolean
}

const box = (w: number, h: number, r: number) => {
  const s = new THREE.Shape()
  const [x, y] = [-w / 2, -h / 2]
  s.moveTo(x + r, y)
  s.lineTo(x + w - r, y).absarc(x + w - r, y + r, r, -Math.PI / 2, 0, false)
  s.lineTo(x + w, y + h - r).absarc(x + w - r, y + h - r, r, 0, Math.PI / 2, false)
  s.lineTo(x + r, y + h).absarc(x + r, y + h - r, r, Math.PI / 2, Math.PI, false)
  s.lineTo(x, y + r).absarc(x + r, y + r, r, Math.PI, Math.PI * 1.5, false)
  return s
}

class Arc extends THREE.Curve<THREE.Vector3> {
  constructor(private r: number, private z: number) {
    super()
  }
  getPoint(t: number, out = new THREE.Vector3()) {
    const a = KNOB_START - t * KNOB_SWEEP
    return out.set(Math.cos(a) * this.r, Math.sin(a) * this.r, this.z)
  }
}

/** Studio light rig, baked once into the reflections every surface picks up. */
function studio(renderer: THREE.WebGLRenderer) {
  const s = new THREE.Scene()
  s.background = new THREE.Color(0x05060a)
  const panel = (w: number, h: number, x: number, y: number, z: number, c: number, k: number) => {
    const m = new THREE.Mesh(
      new THREE.PlaneGeometry(w, h),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(k), side: THREE.DoubleSide }),
    )
    m.position.set(x, y, z)
    m.lookAt(0, 0, 0)
    s.add(m)
  }
  panel(9, 2.2, 0, 8, 5, 0xffffff, 9)
  panel(1.4, 9, -8, 1, 5, 0xc9d4ff, 7)
  panel(1.2, 9, 8, 0, 4, 0xbff3ff, 5)
  panel(8, 0.8, 0, -8, 4, 0xb9a6ff, 3)
  panel(3, 3, 3, 3, 10, 0xffffff, 1.6)
  const gen = new THREE.PMREMGenerator(renderer)
  const tex = gen.fromScene(s, 0.02).texture
  gen.dispose()
  return tex
}

/** Light spilling onto the deck: a distance field drawn additively, standing in for costly bloom. */
const spill = (body: string, uniforms: Record<string, THREE.IUniform>) =>
  new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, uniforms,
    // Additive colour, untouched alpha: no dark box where the light runs past the edge of the slab.
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor,
    blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
    vertexShader: 'varying vec2 p; void main(){ p = position.xy; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    fragmentShader: `varying vec2 p; uniform vec3 color; uniform float power; ${body}`,
  })

export class Deck {
  readonly camera = new THREE.PerspectiveCamera()
  private scene = new THREE.Scene()
  private renderer: THREE.WebGLRenderer
  private group = new THREE.Group()
  private layout!: Layout
  private accent = new THREE.Color()
  private glow = new THREE.MeshBasicMaterial({ toneMapped: false })
  private lamp = new THREE.MeshBasicMaterial({ toneMapped: false })
  private key = new THREE.DirectionalLight(0xffffff, 2.1)
  private glass: THREE.MeshPhysicalMaterial
  private metal: THREE.MeshPhysicalMaterial
  private faders: {
    cap: THREE.Object3D; liquid: THREE.Mesh; mat: THREE.MeshBasicMaterial; spill: THREE.ShaderMaterial; at: number
  }[] = []
  private knobs: {
    arc: THREE.Mesh; puck: THREE.Object3D; cone: THREE.Object3D; spill: THREE.ShaderMaterial; at: number
  }[] = []
  private level = 1
  private tilt = { x: 0, y: 0, tx: 0, ty: 0 }
  private dirty = true
  private slow = 0
  private frames = 0
  private ratio: number
  private size = { w: 1, h: 1 }

  /** Throws when WebGL is missing; the caller then falls back to CSS controls. */
  constructor(canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: 'high-performance' })
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping
    this.renderer.toneMappingExposure = 1.05
    this.renderer.shadowMap.enabled = true
    this.renderer.shadowMap.type = THREE.PCFShadowMap
    this.ratio = Math.min(devicePixelRatio || 1, 2)
    this.scene.environment = studio(this.renderer)
    this.scene.add(this.group, this.key, this.key.target)
    this.key.castShadow = true
    this.key.shadow.mapSize.set(2048, 2048)
    this.key.shadow.radius = 5
    this.key.shadow.normalBias = 0.03
    this.glass = new THREE.MeshPhysicalMaterial({
      color: 0xffffff, roughness: 0.04, transmission: 1, thickness: 0.35, ior: 1.46, dispersion: 1.5,
      envMapIntensity: 1.5, specularIntensity: 1, transparent: true,
    })
    this.metal = new THREE.MeshPhysicalMaterial({
      color: 0xaab0be, metalness: 1, roughness: 0.27, clearcoat: 0.6, clearcoatRoughness: 0.12, envMapIntensity: 1.25,
    })
    canvas.addEventListener('webglcontextrestored', () => (this.dirty = true))
  }

  build(l: Layout) {
    if (this.layout === l) return
    this.layout = l
    this.group.traverse((o) => (o as THREE.Mesh).geometry?.dispose())
    this.group.clear()
    this.faders = []
    this.knobs = []
    this.slab(l)
    l.knobs.forEach((k) => this.knob(k.x, k.y, l.r))
    l.faders.forEach((x) => this.fader(x, l))
    this.key.position.set(-l.w * 0.35, l.h * 0.75, 13)
    const c = this.key.shadow.camera
    const e = Math.hypot(l.w, l.h) / 2 + 0.5
    Object.assign(c, { left: -e, right: e, top: e, bottom: -e, near: 1, far: 40 })
    c.updateProjectionMatrix()
    this.dirty = true
  }

  private add<T extends THREE.Object3D>(o: T, parent: THREE.Object3D = this.group, cast = true) {
    o.traverse((m) => {
      m.castShadow = cast
      m.receiveShadow = true
    })
    parent.add(o)
    return o
  }

  private slab(l: Layout) {
    const mat = new THREE.MeshPhysicalMaterial({
      color: 0x141826, metalness: 0.55, roughness: 0.42, clearcoat: 1, clearcoatRoughness: 0.18, envMapIntensity: 0.55,
    })
    const bevel = 0.16
    const geo = new THREE.ExtrudeGeometry(box(l.w - 0.32, l.h - 0.32, 0.75), {
      depth: 0.4, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 6, curveSegments: 20,
    })
    geo.translate(0, 0, -0.4 - bevel)
    this.add(new THREE.Mesh(geo, mat))
  }

  private knob(x: number, y: number, r: number) {
    const g = new THREE.Group()
    g.position.set(x, y, 0)
    this.group.add(g)
    const dark = new THREE.MeshPhysicalMaterial({ color: 0x0b0d14, metalness: 0.4, roughness: 0.5, clearcoat: 0.7, clearcoatRoughness: 0.3 })
    const lathe = (pts: [number, number][], mat: THREE.Material, parent: THREE.Object3D = g) => {
      // Lathe faces point outward only when the profile runs from the rim to the centre.
      const profile = pts[0][0] < pts[pts.length - 1][0] ? [...pts].reverse() : pts
      const m = new THREE.Mesh(new THREE.LatheGeometry(profile.map(([a, b]) => new THREE.Vector2(a, b)), 96), mat)
      m.rotation.x = Math.PI / 2
      return this.add(m, parent)
    }
    const uniforms = { color: { value: this.accent }, power: { value: 1 }, amount: { value: 0 }, r: { value: r } }
    const halo = new THREE.Mesh(
      new THREE.PlaneGeometry(r * 3.4, r * 3.4),
      spill(
        `uniform float amount, r;
        void main(){
          float a = mod(${KNOB_START.toFixed(5)} - atan(p.y, p.x), 6.28318530718);
          float end = amount * ${KNOB_SWEEP.toFixed(5)};
          float over = a > end ? min(a - end, 6.28318530718 - a) : 0.;
          float d = length(vec2(length(p) - r, over * r * .9));
          float edge = smoothstep(r * 1.68, r * 1.15, length(p));
          gl_FragColor = vec4(color * power * step(.002, amount) * edge * (.5*exp(-d*3.2) + .16*exp(-d*1.1)), 1.);
        }`,
        uniforms,
      ),
    )
    halo.position.z = 0.012
    g.add(halo)

    // Channel the ring sits in, with a turned metal lip either side.
    lathe([[r - 0.27, 0], [r - 0.25, 0.09], [r - 0.2, 0.1], [r - 0.17, 0.02], [r + 0.17, 0.02], [r + 0.2, 0.1], [r + 0.25, 0.09], [r + 0.27, 0]], dark)
    lathe([[r - 0.36, 0], [r - 0.35, 0.16], [r - 0.31, 0.2], [r - 0.27, 0.16], [r - 0.26, 0]], this.metal)

    const arc = new THREE.Mesh(new THREE.TubeGeometry(new Arc(r, 0.16), 160, 0.075, 12), this.glow)
    g.add(arc)
    const tube = new THREE.Mesh(new THREE.TubeGeometry(new Arc(r, 0.16), 160, 0.145, 20), this.glass)
    g.add(tube)
    for (const t of [0, 1]) {
      const end = new THREE.Mesh(new THREE.SphereGeometry(0.165, 24, 16), this.metal)
      new Arc(r, 0.16).getPoint(t, end.position)
      this.add(end, g)
    }

    // Speaker driver: surround, cone and dust cap. The cone pumps with the bass.
    const cone = new THREE.Group()
    g.add(cone)
    const c = r - 0.42
    const ribs: [number, number][] = []
    for (let i = 0; i <= 40; i++) {
      const t = i / 40
      ribs.push([c * (0.98 - 0.52 * t), 0.1 - 0.02 * t + (t < 0.24 ? Math.sin((t / 0.24) * Math.PI) * 0.13 : Math.sin(t * 60) * 0.008)])
    }
    lathe(ribs, dark, cone)
    const cap: [number, number][] = []
    for (let i = 0; i <= 24; i++) {
      const a = (i / 24) * (Math.PI / 2)
      cap.push([Math.cos(a) * c * 0.8, 0.09 + Math.sin(a) * 0.17])
    }
    lathe(cap, new THREE.MeshPhysicalMaterial({
      color: 0x0d1019, metalness: 0.2, roughness: 0.32, clearcoat: 1, clearcoatRoughness: 0.08, envMapIntensity: 0.55,
    }), cone)

    const puck = new THREE.Group()
    g.add(puck)
    lathe([[0, 0.5], [0.13, 0.5], [0.17, 0.52], [0.2, 0.6], [0.27, 0.64], [0.35, 0.6], [0.4, 0.5], [0.42, 0.2], [0.42, 0.02]], this.metal, puck)
    lathe([[0, 0.53], [0.16, 0.51]], dark, puck)
    const dot = new THREE.Mesh(new THREE.SphereGeometry(0.075, 20, 12), this.lamp)
    dot.position.z = 0.54
    puck.add(dot)
    this.knobs.push({ arc, puck, cone, spill: halo.material as THREE.ShaderMaterial, at: 0 })
  }

  private fader(x: number, l: Layout) {
    const g = new THREE.Group()
    g.position.x = x
    this.group.add(g)
    const len = l.top - l.bottom
    const mid = (l.top + l.bottom) / 2
    const wide = Math.min(1, l.pitch * 0.78)

    const uniforms = {
      color: { value: this.accent }, power: { value: 1 }, y0: { value: l.bottom }, y1: { value: 0 },
      half_: { value: l.pitch * 0.62 },
    }
    const pad = 0.6
    const geo = new THREE.PlaneGeometry(l.pitch * 1.24, len + pad * 2)
    geo.translate(0, mid, 0)
    const halo = new THREE.Mesh(
      geo,
      spill(
        `uniform float y0, y1, half_;
        void main(){
          float d = length(vec2(p.x, p.y - clamp(p.y, y0, y1)));
          float edge = smoothstep(half_, half_ * .3, abs(p.x));
          gl_FragColor = vec4(color * power * edge * (.55*exp(-d*5.) + .12*exp(-d*1.6)), 1.);
        }`,
        uniforms,
      ),
    )
    halo.position.z = 0.012
    g.add(halo)

    // Etched scale: 2 dB steps, longer at -12, 0 and +12.
    const tick = new THREE.MeshBasicMaterial({ color: 0x59607a })
    const zero = new THREE.MeshBasicMaterial({ color: 0xc8cee0 })
    for (let i = 0; i <= 12; i++) {
      const major = i % 6 === 0
      const w = major ? 0.17 : 0.1
      for (const side of [-1, 1]) {
        const t = new THREE.Mesh(new THREE.PlaneGeometry(w, major ? 0.035 : 0.025), i === 6 ? zero : tick)
        t.position.set(side * (0.2 + w / 2), l.bottom + (len * i) / 12, 0.015)
        g.add(t)
      }
    }

    const slot = new THREE.Mesh(
      new THREE.CapsuleGeometry(0.15, len, 8, 20),
      new THREE.MeshStandardMaterial({ color: 0x020308, roughness: 0.6, metalness: 0.3 }),
    )
    slot.scale.z = 0.35
    slot.position.y = mid
    this.add(slot, g, false)

    const mat = new THREE.MeshBasicMaterial({ toneMapped: false })
    const rod = new THREE.CylinderGeometry(0.07, 0.07, 1, 16)
    rod.translate(0, 0.5, 0)
    const liquid = new THREE.Mesh(rod, mat)
    liquid.position.set(0, l.bottom, 0.14)
    g.add(liquid)
    const foot = new THREE.Mesh(new THREE.SphereGeometry(0.07, 16, 12), mat)
    foot.position.copy(liquid.position)
    g.add(foot)

    const tube = new THREE.Mesh(new THREE.CapsuleGeometry(0.135, len, 10, 24), this.glass)
    tube.position.set(0, mid, 0.14)
    g.add(tube)

    const cap = new THREE.Group()
    cap.position.z = 0.3
    g.add(cap)
    // Side profile of the cap, scooped for a fingertip, extruded across its width.
    const s = new THREE.Shape()
    s.moveTo(-0.5, 0)
    s.lineTo(0.5, 0)
    s.lineTo(0.43, 0.4)
    s.quadraticCurveTo(0.4, 0.5, 0.31, 0.47)
    s.quadraticCurveTo(0, 0.2, -0.31, 0.47)
    s.quadraticCurveTo(-0.4, 0.5, -0.43, 0.4)
    const body = new THREE.ExtrudeGeometry(s, {
      depth: wide - 0.1, bevelSize: 0.045, bevelThickness: 0.05, bevelSegments: 5, curveSegments: 16,
    })
    body.translate(0, 0, -(wide - 0.1) / 2)
    body.rotateX(Math.PI / 2).rotateZ(Math.PI / 2)
    const m = this.add(new THREE.Mesh(body, this.metal), cap)
    m.geometry.computeBoundingBox()
    if (m.geometry.boundingBox!.min.z < -0.3) m.geometry.rotateY(Math.PI)
    const well = new THREE.Mesh(
      new THREE.BoxGeometry(wide * 0.66, 0.17, 0.06),
      new THREE.MeshStandardMaterial({ color: 0x05060a, roughness: 0.5 }),
    )
    well.position.z = 0.385
    this.add(well, cap, false)
    const line = new THREE.Mesh(new THREE.CapsuleGeometry(0.027, wide * 0.46, 4, 10), this.lamp)
    line.rotation.z = Math.PI / 2
    line.position.z = 0.42
    cap.add(line)
    this.faders.push({ cap, liquid, mat, spill: halo.material as THREE.ShaderMaterial, at: -MAX_DB })
  }

  setAccent(hex: string, deep: string) {
    this.accent.set(hex).lerp(new THREE.Color(deep), 0.55)
    this.dirty = true
  }

  resize(w: number, h: number) {
    if (!w || !h) return
    this.size = { w, h }
    this.renderer.setPixelRatio(this.ratio)
    this.renderer.setSize(w, h, false)
    this.dirty = true
  }

  /** -1…1 on both axes: the deck leans a little toward the pointer. */
  lean(x: number, y: number) {
    this.tilt.tx = x
    this.tilt.ty = y
  }

  /** Returns true when it drew a frame, so labels can follow the camera. */
  frame(v: DeckValues, meter: Meter, dt: number): boolean {
    const l = this.layout
    if (!l) return false
    let moving = this.dirty || meter.live || meter.bass > 0.004
    const ease = 1 - Math.exp(-dt * 14)
    const near = (from: number, to: number) => {
      if (Math.abs(to - from) < 0.001) return to
      moving = true
      return from + (to - from) * ease
    }
    this.tilt.x = near(this.tilt.x, this.tilt.tx)
    this.tilt.y = near(this.tilt.y, this.tilt.ty)
    this.level = near(this.level, v.on ? 1 : 0)
    this.faders.forEach((f, i) => (f.at = near(f.at, v.gains[i])))
    this.knobs.forEach((k, i) => (k.at = near(k.at, v.knobs[i])))
    if (!moving) return false

    const power = 0.1 + 0.9 * this.level
    this.glow.color.copy(this.accent).multiplyScalar(power * (1.15 + meter.bass * 0.7))
    this.lamp.color.copy(this.accent).lerp(new THREE.Color(1, 1, 1), 0.35).multiplyScalar(power * 1.35)

    this.faders.forEach((f, i) => {
      const y = l.bottom + ((f.at + MAX_DB) / (2 * MAX_DB)) * (l.top - l.bottom)
      const hot = meter.bands[i]
      f.cap.position.y = y
      f.liquid.scale.y = Math.max(0.001, y - l.bottom)
      f.mat.color.copy(this.accent).multiplyScalar(power * (0.8 + hot * 1.1))
      f.spill.uniforms.y1.value = y
      f.spill.uniforms.power.value = power * (0.45 + hot * 1.1)
    })
    this.knobs.forEach((k) => {
      const geo = k.arc.geometry
      const seg = Math.round(k.at * 160)
      geo.setDrawRange(0, seg * 12 * 6)
      const a = KNOB_START - k.at * KNOB_SWEEP
      k.puck.position.set(Math.cos(a) * l.r, Math.sin(a) * l.r, 0)
      k.cone.position.z = meter.bass * 0.16
      k.spill.uniforms.amount.value = k.at
      k.spill.uniforms.power.value = power * (0.75 + meter.bass * 1.2)
    })

    aim(this.camera, l, this.tilt.x, this.tilt.y)
    this.renderer.render(this.scene, this.camera)
    this.dirty = false
    this.adapt(dt)
    return true
  }

  /** Slow phone? Drop resolution first, then swap true refraction for plain clear glass. */
  private adapt(dt: number) {
    if (dt > 0.25) return
    this.frames++
    this.slow += dt > 0.03 ? 1 : 0
    if (this.frames < 50) return
    if (this.slow > 30) {
      if (this.ratio > 1.25) {
        this.ratio = Math.max(1.25, this.ratio - 0.4)
        this.resize(this.size.w, this.size.h)
      } else if (this.glass.transmission > 0) {
        this.glass.transmission = 0
        this.glass.dispersion = 0
        this.glass.opacity = 0.22
        this.glass.needsUpdate = true
      } else if (this.key.castShadow && this.ratio > 1) {
        this.ratio = 1
        this.resize(this.size.w, this.size.h)
      }
    }
    this.frames = this.slow = 0
  }

  dispose() {
    this.group.traverse((o) => (o as THREE.Mesh).geometry?.dispose())
    this.scene.environment?.dispose()
    this.renderer.dispose()
  }
}
