import { Kit } from './kit'
import { BodySpec, buildBody } from './body'
import { ChassisSpec, buildChassis } from './chassis'
import { EngineBuild, EngineSpec, buildEngine } from './engine'

export interface CarSpec { body: BodySpec; chassis: ChassisSpec; engine: EngineSpec; detail: number }
export function buildCar(s: CarSpec) {
  const kit = new Kit()
  const engine: EngineBuild = buildEngine(kit, s.engine, s.detail)
  const chassis = buildChassis(kit, s.chassis, { rear: engine.rear, exhaustOut: engine.exhaustOut, engineW: 0.4 }, s.detail)
  buildBody(kit, s.body, s.detail)
  // lowering: everything carried by the springs moves down, wheels and hubs stay on the road
  const low = -s.chassis.ride / 1000
  const road = /^(wheel|disc|caliper|hub|arm-low|arm-up|coilover)-/
  for (const p of kit.parts) if (!road.test(p.id) && p.id !== 'axles') p.home.y = low
  const update = (deg: number, turbo: number, wheel: number) => {
    engine.update(deg, turbo)
    for (const p of chassis.spin) p.inner.rotation.z = -wheel
  }
  return { kit, engine, update, low }
}
