import * as THREE from 'three'
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js'
import { STLExporter } from 'three/examples/jsm/exporters/STLExporter.js'
import { OBJExporter } from 'three/examples/jsm/exporters/OBJExporter.js'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { OBJLoader } from 'three/examples/jsm/loaders/OBJLoader.js'
import { STLLoader } from 'three/examples/jsm/loaders/STLLoader.js'
import { Kit, Part } from './kit'
import { merge } from './geo'

/** The Android app provides this; browsers and the PC app save through a normal download, and the PC app says where it went. */
interface Host { begin(name: string, mime: string): string; write(id: string, base64: string): boolean; finish(id: string): string }
const host = () => (window as any).BoostHost as Host | undefined

const b64 = (u: Uint8Array) => { let s = ''; for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode(...u.subarray(i, i + 32768)); return btoa(s) }
/** Saves a file and says where it went. */
export async function save(name: string, mime: string, data: BlobPart): Promise<string> {
  const blob = data instanceof Blob ? data : new Blob([data], { type: mime }), h = host()
  if (h) {
    const id = h.begin(name, mime)
    if (!id) throw new Error('The phone would not let the app create the file.')
    const u = new Uint8Array(await blob.arrayBuffer()), step = 3 * 256 * 1024
    for (let i = 0; i < u.length; i += step) if (!h.write(id, b64(u.subarray(i, i + step)))) throw new Error('The file could not be written. Check free storage.')
    const where = h.finish(id)
    if (!where) throw new Error('The file could not be finished. Check free storage.')
    return where
  }
  const pc = (window as any).BoostPC as { saved(name: string): Promise<string> } | undefined, where = pc?.saved(name)
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob); a.download = name; a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 30000)
  if (!where) return 'Downloads'
  const path = await where
  if (!path) throw new Error('The file was not saved.')
  return path
}
/** Copies what is on screen into plain meshes any 3D program understands. */
function bake(parts: Part[], scale: number, zUp: boolean) {
  const root = new THREE.Group(), mats = new Map<string, THREE.MeshStandardMaterial>()
  const turn = new THREE.Matrix4().makeScale(scale, scale, scale)
  if (zUp) turn.premultiply(new THREE.Matrix4().makeRotationX(Math.PI / 2))
  for (const p of parts) {
    if (!p.group.visible || !p.inner.visible || p.group.userData.flash) continue
    p.group.updateWorldMatrix(true, true)
    for (const m of p.meshes) {
      const s = m.material as THREE.MeshStandardMaterial, k = [s.color.getHexString(), s.metalness, s.roughness, s.opacity].join()
      if (!mats.has(k)) mats.set(k, new THREE.MeshStandardMaterial({ name: `${m.userData.mat}_${s.color.getHexString()}`, color: s.color, metalness: s.metalness, roughness: s.roughness, transparent: s.opacity < 1, opacity: s.opacity, side: THREE.DoubleSide }))
      const g = mergeVertices(m.geometry.clone().applyMatrix4(m.matrixWorld).applyMatrix4(turn), 1e-5 * scale)
      const o = new THREE.Mesh(g, mats.get(k)); o.name = p.name.replace(/[^\w]+/g, '_'); root.add(o)
    }
  }
  root.updateMatrixWorld(true)
  return root
}
export async function exportModel(parts: Part[], kind: 'glb' | 'stl' | 'obj', name: string, shrink = 1) {
  const file = name.replace(/[^\w-]+/g, '-').replace(/^-+|-+$/g, '') || 'build'
  if (kind === 'glb') return save(file + '.glb', 'model/gltf-binary', (await new GLTFExporter().parseAsync(bake(parts, 1, false), { binary: true })) as ArrayBuffer)
  if (kind === 'stl') return save(file + '.stl', 'model/stl', new STLExporter().parse(bake(parts, 1000 / shrink, true), { binary: true }) as unknown as ArrayBuffer)
  return save(file + '.obj', 'model/obj', new OBJExporter().parse(bake(parts, 1, false)))
}
export interface Imported { name: string; kit: Kit; colors: Record<string, string> }
/** Opens a GLB, OBJ or STL file, sizes it like a car and sets it on the ground. */
export async function importModel(f: File): Promise<Imported> {
  const ext = f.name.split('.').pop().toLowerCase()
  let root: THREE.Object3D
  if (ext === 'obj') root = new OBJLoader().parse(await f.text())
  else if (ext === 'stl') { root = new THREE.Group(); root.add(new THREE.Mesh(new STLLoader().parse(await f.arrayBuffer()))); root.rotation.x = -Math.PI / 2 }
  else if (ext === 'glb' || ext === 'gltf') root = (await new GLTFLoader().parseAsync(await f.arrayBuffer(), '')).scene
  else throw new Error('Open a .glb, .obj or .stl file.')
  root.updateMatrixWorld(true)
  const box = new THREE.Box3().setFromObject(root)
  if (box.isEmpty()) throw new Error('No 3D shapes found in this file.')
  const size = box.getSize(new THREE.Vector3()), c = box.getCenter(new THREE.Vector3()), k = 4.4 / Math.max(size.x, size.y, size.z)
  // stand the long side along x so it faces the same way as the built-in car
  const fix = new THREE.Matrix4().makeRotationY(size.z > size.x ? Math.PI / 2 : 0).multiply(new THREE.Matrix4().makeScale(k, k, k)).multiply(new THREE.Matrix4().makeTranslation(-c.x, -box.min.y, -c.z))
  const kit = new Kit(), colors: Record<string, string> = {}
  root.traverse((o) => {
    const m = o as THREE.Mesh
    if (!m.isMesh || !m.geometry.attributes.position) return
    const g = m.geometry.clone()
    if (!g.attributes.normal) g.computeVertexNormals()
    // skinned or packed data is flattened to plain numbers first
    for (const a of ['position', 'normal']) { const s = g.attributes[a]; const d = new Float32Array(s.count * 3); for (let i = 0; i < s.count; i++) d.set([s.getX(i), s.getY(i), s.getZ(i)], i * 3); g.setAttribute(a, new THREE.BufferAttribute(d, 3)) }
    g.applyMatrix4(m.matrixWorld).applyMatrix4(fix)
    const id = 'import-' + kit.parts.length, b = new THREE.Box3().setFromBufferAttribute(g.attributes.position as THREE.BufferAttribute).getCenter(new THREE.Vector3())
    b.y -= 0.5
    const label = (m.name || o.parent?.name || `Piece ${kit.parts.length + 1}`).replace(/[_]+/g, ' ').slice(0, 40)
    kit.add(id, label, 'custom', `Piece of ${f.name}.`, b.multiplyScalar(0.5).toArray() as [number, number, number], [merge([g]), 'custom'])
    const mat = (Array.isArray(m.material) ? m.material[0] : m.material) as THREE.MeshStandardMaterial
    colors[id] = mat?.color ? '#' + mat.color.getHexString() : '#b9bec4'
  })
  if (!kit.parts.length) throw new Error('No 3D shapes found in this file.')
  return { name: f.name, kit, colors }
}
