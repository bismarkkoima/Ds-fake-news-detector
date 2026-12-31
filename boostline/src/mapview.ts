import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { LOAD, RPM } from './sim'

/** The fuel and spark tables as a block chart standing in a wire box, like an old tuning laptop. */
export class MapView {
  scene = new THREE.Scene()
  camera = new THREE.PerspectiveCamera(32, 1, 0.1, 100)
  controls: OrbitControls
  bars: THREE.Mesh[][] = []
  dirty = true
  private outline: THREE.LineSegments
  constructor(private canvas: HTMLCanvasElement) {
    this.scene.background = new THREE.Color(0xe9edf0)
    this.scene.add(new THREE.HemisphereLight(0xffffff, 0xaab4c0, 2.4))
    const sun = new THREE.DirectionalLight(0xffffff, 1.8); sun.position.set(-4, 9, 6); this.scene.add(sun)
    const pts: number[] = []
    const X = 5, Z = 4, H = 4
    const line = (...p: number[]) => pts.push(...p)
    for (let i = 0; i <= 20; i++) { const x = -X + (i * 2 * X) / 20; line(x, 0, -Z, x, 0, Z); line(x, 0, -Z, x, H, -Z) }
    for (let i = 0; i <= 16; i++) { const z = -Z + (i * 2 * Z) / 16; line(-X, 0, z, X, 0, z); line(-X, 0, z, -X, H, z) }
    for (let i = 1; i <= 12; i++) { const y = (i * H) / 12; line(-X, y, -Z, X, y, -Z); line(-X, y, -Z, -X, y, Z) }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3))
    this.scene.add(new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: 0x27323c, transparent: true, opacity: 0.55 })))
    const box = new THREE.BoxGeometry(0.94, 1, 0.94).translate(0, 0.5, 0)
    LOAD.forEach((_, j) => this.bars.push(RPM.map((_, i) => {
      const m = new THREE.Mesh(box, new THREE.MeshLambertMaterial())
      m.position.set(-X + 0.5 + i, 0, Z - 0.5 - j); m.userData.cell = [j, i]
      this.scene.add(m); return m
    })))
    this.outline = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(0.98, 1, 0.98).translate(0, 0.5, 0)), new THREE.LineBasicMaterial({ color: 0x000000, depthTest: false }))
    this.outline.renderOrder = 5
    this.scene.add(this.outline)
    const label = (t: string, x: number, z: number, big = false) => {
      const c = document.createElement('canvas'); c.width = 256; c.height = 64
      const q = c.getContext('2d'); q.font = `${big ? 600 : 500} ${big ? 40 : 36}px "Barlow Semi Condensed", sans-serif`; q.fillStyle = '#1a242d'; q.textAlign = 'center'; q.textBaseline = 'middle'; q.fillText(t, 128, 32)
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), depthTest: false })); s.scale.set(2.2, 0.55, 1); s.position.set(x, 0, z); this.scene.add(s)
    }
    document.fonts.ready.then(() => {
      RPM.forEach((r, i) => i % 2 && label(r / 1000 + 'k', -X + 0.5 + i, Z + 0.55)); label('rpm', 0, Z + 1.25, true)
      LOAD.forEach((l, j) => j % 2 && label(l + '%', X + 0.7, Z - 0.5 - j)); label('throttle', X + 1.7, 0, true)
      this.dirty = true
    })
    this.controls = new OrbitControls(this.camera, canvas)
    this.controls.enableDamping = true; this.controls.enablePan = false; this.controls.enabled = false
    this.controls.minDistance = 8; this.controls.maxDistance = 40; this.controls.maxPolarAngle = 1.5
    this.controls.addEventListener('change', () => (this.dirty = true))
    this.controls.target.set(0.4, 1.1, 0.3)
  }
  frameUp(aspect: number) {
    this.camera.aspect = aspect; this.camera.updateProjectionMatrix()
    this.camera.position.set(8.5, 9.5, 14).multiplyScalar(Math.max(1.02, 1.45 / aspect))
    this.controls.update(); this.dirty = true
  }
  show(table: number[][], lo: number, hi: number, cells: [number, number][]) {
    const stops = [[0.0, 0x2f6fd0], [0.3, 0x35a3c9], [0.52, 0x5fae3c], [0.76, 0xd9c832], [1, 0xb5452c]] as [number, number][]
    table.forEach((row, j) => row.forEach((v, i) => {
      const t = Math.min(1, Math.max(0, (v - lo) / (hi - lo))), m = this.bars[j][i]
      m.scale.y = 0.06 + t * 3.6
      let k = 0; while (k < stops.length - 2 && t > stops[k + 1][0]) k++
      const mat = m.material as THREE.MeshLambertMaterial
      mat.color.set(stops[k][1]).lerp(new THREE.Color(stops[k + 1][1]), (t - stops[k][0]) / (stops[k + 1][0] - stops[k][0]))
      const on = cells.some(([a, b]) => a === j && b === i)
      mat.emissive.set(on ? 0x553300 : 0)
    }))
    const [j, i] = cells[0], b = this.bars[j][i]
    this.outline.position.copy(b.position); this.outline.scale.y = b.scale.y + 0.02
    this.dirty = true
  }
  pick(x: number, y: number): [number, number] | null {
    const r = this.canvas.getBoundingClientRect(), ray = new THREE.Raycaster()
    ray.setFromCamera(new THREE.Vector2(((x - r.left) / r.width) * 2 - 1, 1 - ((y - r.top) / r.height) * 2), this.camera)
    return (ray.intersectObjects(this.bars.flat(), false)[0]?.object.userData.cell as [number, number]) ?? null
  }
}
