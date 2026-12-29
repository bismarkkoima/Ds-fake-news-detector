import { describe, expect, it } from 'vitest'
import { PRESETS } from '../src/audio/presets'
import { biquadDb, headroomDb, responseDb } from '../src/audio/response'
import { EDGES, nativeSound } from '../src/native'
import { DEFAULTS, restore } from '../src/store'

describe('presets', () => {
  it('has exactly 24, each with its own id and icon and ten gains in range', () => {
    expect(PRESETS).toHaveLength(24)
    expect(new Set(PRESETS.map((p) => p.id)).size).toBe(24)
    expect(new Set(PRESETS.map((p) => p.icon)).size).toBe(24)
    for (const p of PRESETS) {
      expect(p.gains).toHaveLength(10)
      expect(p.gains.every((g) => Math.abs(g) <= 12)).toBe(true)
    }
  })
})

describe('response', () => {
  it('peaks at the set gain and shelves settle at it', () => {
    expect(biquadDb('peaking', 1000, 6, 1.41, 1000)).toBeCloseTo(6, 5)
    expect(biquadDb('lowshelf', 200, 6, 1, 10)).toBeCloseTo(6, 1)
    expect(biquadDb('highshelf', 2000, -6, 1, 23000)).toBeCloseTo(-6, 1)
    expect(biquadDb('lowshelf', 200, 6, 1, 15000)).toBeCloseTo(0, 1)
  })
  it('is flat when flat, and backs off only for boosts', () => {
    const flat = Array(10).fill(0)
    expect(responseDb(440, flat)).toBe(0)
    expect(headroomDb(flat, 0, 0)).toBeCloseTo(0)
    expect(headroomDb(flat.map(() => -6), 0, 0)).toBeCloseTo(0)
    expect(headroomDb(PRESETS[1].gains, 15, 0)).toBeLessThan(-10)
  })
})

describe('saved settings', () => {
  it('survives missing or damaged data', () => {
    expect(restore(null)).toEqual(DEFAULTS)
    expect(restore('{oops')).toEqual(DEFAULTS)
    expect(restore('null')).toEqual(DEFAULTS)
    const s = restore(JSON.stringify({ gains: [1, 2], bass: 900, room: 'Cave', skin: 'x', custom: [null, { id: 'a' }], on: 'yes' }))
    expect(s.gains).toEqual(DEFAULTS.gains)
    expect(s.bass).toBe(100)
    expect(s.room).toBe('Room')
    expect(s.custom).toEqual([])
    expect(s.on).toBe(true)
  })
  it('round-trips', () => {
    const s = { ...DEFAULTS, bass: 12, presetId: null, gains: [1, 0, 0, 0, 0, 0, 0, 0, 0, -3.5] }
    expect(restore(JSON.stringify(s))).toEqual(s)
  })
})

describe('Android sound', () => {
  it('sends rising band edges and finite numbers', () => {
    expect(EDGES.every((e, i) => !i || e > EDGES[i - 1])).toBe(true)
    const n = nativeSound({ ...DEFAULTS, balance: 100 })
    expect(n.gains).toHaveLength(n.edges.length)
    expect(n.left).toBeLessThan(-50)
    expect(JSON.stringify(n)).not.toContain('null')
    expect(nativeSound({ ...DEFAULTS, balance: -100 }).right).toBeLessThan(-50)
  })
  it('names the preset', () => expect(nativeSound(DEFAULTS).label).toBe('Bass Boost'))
})
