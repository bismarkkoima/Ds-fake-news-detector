import { inflateRaw } from './inflate.js';

export const isPng = (d, o = 0) => d[o] === 0x89 && d[o + 1] === 0x50 && d[o + 2] === 0x4e && d[o + 3] === 0x47;

/** Decodes a PNG to { w, h, p: Int32Array of ARGB, alpha }. */
export function decodePng(d) {
  const u32 = (o) => ((d[o] << 24) | (d[o + 1] << 16) | (d[o + 2] << 8) | d[o + 3]) >>> 0;
  let pos = 8, w = 0, h = 0, depth = 8, type = 0, lace = 0, pal = null, trns = null;
  const idat = [];
  while (pos + 8 <= d.length) {
    const len = u32(pos), tag = String.fromCharCode(d[pos + 4], d[pos + 5], d[pos + 6], d[pos + 7]), b = pos + 8;
    if (tag === 'IHDR') { w = u32(b); h = u32(b + 4); depth = d[b + 8]; type = d[b + 9]; lace = d[b + 12]; }
    else if (tag === 'PLTE') pal = d.subarray(b, b + len);
    else if (tag === 'tRNS') trns = d.subarray(b, b + len);
    else if (tag === 'IDAT') idat.push(d.subarray(b, b + len));
    else if (tag === 'IEND') break;
    pos = b + len + 4;
  }
  if (!w || !h || w * h > 1 << 25 || !idat.length) throw new Error('Bad PNG');
  const z = new Uint8Array(idat.reduce((n, c) => n + c.length, 0));
  let n = 0;
  for (const c of idat) { z.set(c, n); n += c.length; }
  const raw = inflateRaw(z.subarray(2));
  const ch = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 }[type], bpp = Math.max(1, (ch * depth) >> 3);
  const p = new Int32Array(w * h), max = (1 << Math.min(depth, 8)) - 1;
  let q = 0, alpha = type >= 4 || !!trns;
  const pass = (x0, y0, dx, dy) => {
    const pw = Math.ceil((w - x0) / dx), ph = Math.ceil((h - y0) / dy);
    if (pw <= 0 || ph <= 0) return;
    const stride = (pw * ch * depth + 7) >> 3;
    let prev = new Uint8Array(stride);
    for (let y = 0; y < ph; y++) {
      const f = raw[q++], row = raw.subarray(q, q + stride);
      q += stride;
      for (let i = 0; i < stride; i++) {
        const a = i >= bpp ? row[i - bpp] : 0, b = prev[i], c = i >= bpp ? prev[i - bpp] : 0;
        if (f === 1) row[i] += a;
        else if (f === 2) row[i] += b;
        else if (f === 3) row[i] += (a + b) >> 1;
        else if (f === 4) {
          const e = a + b - c, pa = Math.abs(e - a), pb = Math.abs(e - b), pc = Math.abs(e - c);
          row[i] += pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
        }
      }
      prev = row;
      const step = depth >> 3; // 0 for packed samples
      for (let x = 0; x < pw; x++) {
        let r, g, b, a = 255;
        const s = (k) => (step ? row[(x * ch + k) * step] : (row[(x * depth) >> 3] >> (8 - depth - ((x * depth) & 7))) & max);
        const v = s(0);
        if (type === 3) {
          r = pal[v * 3]; g = pal[v * 3 + 1]; b = pal[v * 3 + 2];
          if (trns && v < trns.length) a = trns[v];
        } else if (type === 0 || type === 4) {
          r = g = b = step ? v : (v * 255) / max;
          if (type === 4) a = s(1);
          else if (trns && v === (depth === 16 ? trns[0] : trns[1])) a = 0;
        } else {
          r = v; g = s(1); b = s(2);
          if (type === 6) a = s(3);
          else if (trns) { const k = depth === 16 ? 0 : 1; if (r === trns[k] && g === trns[k + 2] && b === trns[k + 4]) a = 0; }
        }
        p[(y0 + y * dy) * w + x0 + x * dx] = (a << 24) | (r << 16) | (g << 8) | b;
      }
    }
  };
  if (lace) for (const a of [[0,0,8,8],[4,0,8,8],[0,4,4,8],[2,0,4,4],[0,2,2,4],[1,0,2,2],[0,1,1,2]]) pass(...a);
  else pass(0, 0, 1, 1);
  return { w, h, p, alpha };
}
