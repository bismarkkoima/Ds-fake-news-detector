// Turns a drawn picture into a file: PNG, JPEG or HEIF. Everything happens on the device.
import heifCode from 'heif:code'

export type Format = 'png' | 'jpeg' | 'heif'
export const FILES: Record<Format, { ending: string; mime: string }> = { png: { ending: 'png', mime: 'image/png' }, jpeg: { ending: 'jpg', mime: 'image/jpeg' }, heif: { ending: 'heic', mime: 'image/heic' } }
/** Largest piece of a HEIF picture. Bigger pictures are stored as a grid, because many phones cannot open larger pieces. */
const PIECE = 4096

/** Width and height in pixels for a picture whose long side is `long`. Both divide by 8, which every format likes. */
export function measure(long: number, aspect: number): [number, number] {
  const even = (v: number) => Math.max(64, Math.round(v / 8) * 8)
  return aspect >= 1 ? [even(long), even(long / aspect)] : [even(long * aspect), even(long)]
}
/** How many equal pieces a HEIF side is cut into. */
export const pieces = (side: number) => { let n = Math.ceil(side / PIECE); while (n > 1 && side % (n * 2)) n++; return n }

const worker = `${'self.window=self;'}${heifCode}
onmessage=async(e)=>{ try{ const {rgb,w,h,q,c,r}=e.data, m=await Heif(), a=m._malloc(rgb.length); m.HEAPU8.set(rgb,a); const n=m._encode(a,w,h,q,c,r); if(!n) throw new Error(m.UTF8ToString(m._reason())); const p=m._result(), out=m.HEAPU8.slice(p,p+n); postMessage({out},[out.buffer]) }catch(x){ postMessage({bad:String(x&&x.message||x)}) } }`
/** HEIF is not built into browsers, so the app brings its own encoder and runs it beside the page. */
function heif(c: HTMLCanvasElement): Promise<Blob> {
  const w = c.width, h = c.height, g = c.getContext('2d'), rgb = new Uint8Array(w * h * 3)
  for (let y = 0, o = 0; y < h; y += 256) { const d = g.getImageData(0, y, w, Math.min(256, h - y)).data; for (let i = 0; i < d.length; i += 4) { rgb[o++] = d[i]; rgb[o++] = d[i + 1]; rgb[o++] = d[i + 2] } }
  const url = URL.createObjectURL(new Blob([worker], { type: 'text/javascript' })), run = new Worker(url)
  return new Promise<Blob>((done, fail) => {
    run.onmessage = (e) => (e.data.out ? done(new Blob([e.data.out], { type: 'image/heic' })) : fail(new Error('This device could not make a HEIF file. Choose PNG or JPEG, or a smaller size.')))
    run.onerror = () => fail(new Error('This device could not make a HEIF file. Choose PNG or JPEG.'))
    run.postMessage({ rgb, w, h, q: 88, c: pieces(w), r: pieces(h) }, [rgb.buffer])
  }).finally(() => { run.terminate(); URL.revokeObjectURL(url) })
}
export async function encode(c: HTMLCanvasElement, f: Format): Promise<Blob> {
  if (f === 'heif') return heif(c)
  const b = await new Promise<Blob | null>((done) => c.toBlob(done, FILES[f].mime, 0.95))
  if (!b) throw new Error('This picture is too big for this device. Choose a smaller size.')
  return b
}
