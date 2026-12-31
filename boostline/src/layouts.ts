export type LayoutId = 'I3' | 'I4' | 'I5' | 'I6' | 'V6' | 'V8' | 'V10' | 'V12' | 'F4' | 'F6'
export interface Layout { n: number; banks: number[]; order: number[]; alt: boolean; label: string }
/** Bank tilts in degrees. `alt`: cylinders are numbered alternately between banks, otherwise bank by bank. */
export const LAYOUTS: Record<LayoutId, Layout> = {
  I3: { n: 3, banks: [0], order: [1, 3, 2], alt: false, label: 'Inline 3' },
  I4: { n: 4, banks: [0], order: [1, 3, 4, 2], alt: false, label: 'Inline 4' },
  I5: { n: 5, banks: [0], order: [1, 2, 4, 5, 3], alt: false, label: 'Inline 5' },
  I6: { n: 6, banks: [0], order: [1, 5, 3, 6, 2, 4], alt: false, label: 'Inline 6' },
  V6: { n: 6, banks: [30, -30], order: [1, 2, 3, 4, 5, 6], alt: true, label: 'V6' },
  V8: { n: 8, banks: [45, -45], order: [1, 8, 4, 3, 6, 5, 7, 2], alt: true, label: 'V8' },
  V10: { n: 10, banks: [36, -36], order: [1, 10, 9, 4, 3, 6, 5, 8, 7, 2], alt: true, label: 'V10' },
  V12: { n: 12, banks: [-30, 30], order: [1, 7, 5, 11, 3, 9, 6, 12, 2, 8, 4, 10], alt: false, label: 'V12' },
  F4: { n: 4, banks: [90, -90], order: [1, 3, 2, 4], alt: true, label: 'Flat 4' },
  F6: { n: 6, banks: [-90, 90], order: [1, 6, 2, 4, 3, 5], alt: false, label: 'Flat 6' },
}
export interface Cyl { no: number; bank: number; index: number; tilt: number; fire: number; pin: number }

/** Where every cylinder sits, when it fires (degrees of a 720 degree cycle) and where its crank pin points. */
export function cylinders(id: LayoutId): Cyl[] {
  const L = LAYOUTS[id], per = L.n / L.banks.length
  return Array.from({ length: L.n }, (_, i) => {
    const bank = L.alt ? i % L.banks.length : Math.floor(i / per)
    const index = L.alt ? Math.floor(i / L.banks.length) : i % per
    const fire = (L.order.indexOf(i + 1) * 720) / L.n
    const tilt = L.banks[bank]
    return { no: i + 1, bank, index, tilt, fire, pin: (((tilt - fire) % 360) + 360) % 360 }
  })
}
const rad = Math.PI / 180
/** Height of the piston pin above the crank centre. `deg` is measured from top dead centre. */
export const pinHeight = (deg: number, r: number, l: number) => r * Math.cos(deg * rad) + Math.sqrt(l * l - (r * Math.sin(deg * rad)) ** 2)
const bump = (d: number, open: number, close: number) => {
  const x = ((((d - open) % 720) + 720) % 720) / (close - open)
  return x < 1 ? Math.sin(x * Math.PI) ** 2 : 0
}
/** Valve opening 0 to 1 at `deg` after this cylinder fired. */
export const exhaustLift = (deg: number) => bump(deg, 128, 372)
export const intakeLift = (deg: number) => bump(deg, 348, 592)
export const strokeName = (deg: number) => ['Power', 'Exhaust', 'Intake', 'Compression'][Math.floor((((deg % 720) + 720) % 720) / 180)]
