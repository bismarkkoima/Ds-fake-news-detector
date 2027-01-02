import * as THREE from 'three'
import { G, P3, merge } from './geo'

export const SYSTEMS = {
  body: ['Body', 0xd8d4ee], glass: ['Glass and lights', 0x9fd8ff], interior: ['Interior', 0xb9a78c],
  engine: ['Engine', 0xffb238], induction: ['Intake and boost', 0x54c8ff], exhaust: ['Exhaust', 0xff7a45],
  cooling: ['Cooling', 0x3f8cff], fuel: ['Fuel and nitrous', 0xff4f6d], drivetrain: ['Gearbox and drive', 0xc58bff],
  suspension: ['Suspension', 0xf2e14c], steering: ['Steering', 0x8ef0c8], brakes: ['Brakes', 0xff3b30],
  wheels: ['Wheels', 0xb8c4d0], electrics: ['Electrics', 0x5dff7a], custom: ['My shapes', 0xffffff],
} as const
export type Sys = keyof typeof SYSTEMS
export type Mat =
  | 'paint' | 'paint2' | 'trim' | 'glass' | 'lens' | 'redlens' | 'amber' | 'chrome' | 'steel' | 'alu' | 'iron' | 'rubber' | 'black'
  | 'copper' | 'gold' | 'red' | 'blue' | 'yellow' | 'cloth' | 'rim' | 'hot' | 'white' | 'shell' | 'spark' | 'custom' | 'carbon' | 'clear' | 'caliper' | 'accent' | 'plate' | 'leather' | 'badge' | 'privacy' | 'gloss' | 'dark' | 'graphite' | 'wine' | 'seam' | 'bronze' | 'green' | 'silver' | 'linen' | 'wood' | 'sand' | 'perf'

export class Part {
  /** Explode and edits move `group`; engine motion moves `inner`. */
  group = new THREE.Group()
  inner = new THREE.Group()
  home = new THREE.Vector3()
  shell = false
  constructor(public id: string, public name: string, public sys: Sys, public info: string, public explode: THREE.Vector3) {
    this.group.add(this.inner)
    this.group.userData.part = this
  }
  get meshes() { return this.inner.children as THREE.Mesh[] }
}

export class Kit {
  parts: Part[] = []
  /** Adds one named car part. `list` is geometry and material pairs. */
  add(id: string, name: string, sys: Sys, info: string, explode: P3, ...list: [G | G[], Mat][]): Part {
    const p = new Part(id, name, sys, info, new THREE.Vector3(...explode))
    this.fill(p, ...list)
    p.group.name = name
    this.parts.push(p)
    return p
  }
  /** Adds more pieces to a part that is already there, such as the trim on the inside of a door. */
  fill(p: Part, ...list: [G | G[], Mat][]) {
    for (const [g, mat] of list) {
      if (Array.isArray(g) && !g.length) continue
      const mesh = new THREE.Mesh(merge(Array.isArray(g) ? g : [g]))
      mesh.userData.mat = mat
      mesh.name = `${p.name} (${mat})`
      mesh.castShadow = mesh.receiveShadow = true
      p.inner.add(mesh)
    }
  }
}
