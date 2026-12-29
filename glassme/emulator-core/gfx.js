// Software rasteriser on ARGB Int32 surfaces: { w, h, p, alpha }. `g` is the field array of a
// javax.microedition.lcdui.Graphics object; its slot order is fixed by Graphics.java.
export const G = { IMG: 0, COLOR: 1, TX: 2, TY: 3, CX: 4, CY: 5, CW: 6, CH: 7, STROKE: 8, FONT: 9 };
export const surface = (w, h, fill = 0) => ({ w, h, p: new Int32Array(w * h).fill(fill), alpha: false });

function blend(dst, src) {
  const a = src >>> 24;
  if (a === 255) return src;
  if (a === 0) return dst;
  const da = dst >>> 24, ia = 255 - a;
  if (da === 255) {
    const rb = ((src & 0xff00ff) * a + (dst & 0xff00ff) * ia + 0x800080) >>> 8;
    const gg = ((src >>> 8 & 0xff) * a + (dst >>> 8 & 0xff) * ia + 128) & 0xff00;
    return -16777216 | (rb & 0xff00ff) | gg;
  }
  const oa = a + (da * ia) / 255, mix = (sh) => Math.round(((src >>> sh & 255) * a + ((dst >>> sh & 255) * da * ia) / 255) / oa);
  return (Math.round(oa) << 24) | (mix(16) << 16) | (mix(8) << 8) | mix(0);
}

function clip(g) {
  const s = g[G.IMG].n;
  return { s, x0: Math.max(0, g[G.CX]), y0: Math.max(0, g[G.CY]), x1: Math.min(s.w, g[G.CX] + g[G.CW]), y1: Math.min(s.h, g[G.CY] + g[G.CH]) };
}

/** Fills in absolute coordinates. */
function span(c, color, x, y, w, h) {
  const x0 = Math.max(c.x0, x), x1 = Math.min(c.x1, x + w), y0 = Math.max(c.y0, y), y1 = Math.min(c.y1, y + h);
  if (x0 >= x1) return;
  const { p, w: sw } = c.s, solid = color >>> 24 === 255;
  for (let v = y0; v < y1; v++) {
    const o = v * sw;
    if (solid) p.fill(color, o + x0, o + x1);
    else for (let i = o + x0; i < o + x1; i++) p[i] = blend(p[i], color);
  }
}
export const fillRect = (g, x, y, w, h) => { if (w > 0 && h > 0) span(clip(g), g[G.COLOR], x + g[G.TX], y + g[G.TY], w, h); };

function line(c, color, x0, y0, x1, y1, dotted) {
  if (!dotted && y0 === y1) return span(c, color, Math.min(x0, x1), y0, Math.abs(x1 - x0) + 1, 1);
  if (!dotted && x0 === x1) return span(c, color, x0, Math.min(y0, y1), 1, Math.abs(y1 - y0) + 1);
  const dx = Math.abs(x1 - x0), dy = -Math.abs(y1 - y0), sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1;
  if (dx - dy > 20000) return;
  for (let e = dx + dy, n = 0; ; n++) {
    if (x0 >= c.x0 && x0 < c.x1 && y0 >= c.y0 && y0 < c.y1 && !(dotted && n & 2)) { const i = y0 * c.s.w + x0; c.s.p[i] = blend(c.s.p[i], color); }
    if (x0 === x1 && y0 === y1) break;
    const e2 = 2 * e;
    if (e2 >= dy) { e += dy; x0 += sx; }
    if (e2 <= dx) { e += dx; y0 += sy; }
  }
}
export function drawLine(g, x0, y0, x1, y1) {
  const tx = g[G.TX], ty = g[G.TY];
  line(clip(g), g[G.COLOR], x0 + tx, y0 + ty, x1 + tx, y1 + ty, g[G.STROKE] === 1);
}
export function drawRect(g, x, y, w, h) {
  if (w < 0 || h < 0) return;
  if (w === 0 || h === 0) return drawLine(g, x, y, x + w, y + h);
  drawLine(g, x, y, x + w - 1, y); drawLine(g, x + w, y, x + w, y + h - 1);
  drawLine(g, x + w, y + h, x + 1, y + h); drawLine(g, x, y + h, x, y + 1);
}

/** Angle test for arcs: degrees, counter-clockwise from 3 o'clock, y pointing down. */
function inArc(start, sweep) {
  if (Math.abs(sweep) >= 360) return null;
  if (sweep < 0) { start += sweep; sweep = -sweep; }
  start = ((start % 360) + 360) % 360;
  return (dx, dy) => ((((Math.atan2(-dy, dx) * 180) / Math.PI - start) % 360) + 360) % 360 <= sweep;
}
export function fillArc(g, x, y, w, h, start, sweep) {
  if (w <= 0 || h <= 0 || !sweep) return;
  const c = clip(g), color = g[G.COLOR], rx = w / 2, ry = h / 2, ok = inArc(start, sweep);
  x += g[G.TX]; y += g[G.TY];
  for (let j = Math.max(0, c.y0 - y); j < h && y + j < c.y1; j++) {
    const dy = j + 0.5 - ry, half = rx * Math.sqrt(Math.max(0, 1 - (dy * dy) / (ry * ry)));
    const a = Math.round(rx - half), b = Math.round(rx + half);
    if (!ok) { span(c, color, x + a, y + j, b - a, 1); continue; }
    let from = -1;
    for (let i = a; i <= b; i++) {
      const hit = i < b && ok((i + 0.5 - rx) / rx, dy / ry);
      if (hit && from < 0) from = i;
      else if (!hit && from >= 0) { span(c, color, x + from, y + j, i - from, 1); from = -1; }
    }
  }
}
export function drawArc(g, x, y, w, h, start, sweep) {
  if (w < 0 || h < 0 || !sweep) return;
  sweep = Math.max(-360, Math.min(360, sweep));
  const c = clip(g), rx = w / 2, ry = h / 2, n = Math.max(8, Math.ceil(((rx + ry) * 4 * Math.abs(sweep)) / 360));
  let lx = NaN, ly = NaN;
  for (let i = 0; i <= n; i++) {
    const t = ((start + (sweep * i) / n) * Math.PI) / 180;
    const px = Math.round(x + g[G.TX] + rx + rx * Math.cos(t)), py = Math.round(y + g[G.TY] + ry - ry * Math.sin(t));
    if (px !== lx || py !== ly) span(c, g[G.COLOR], px, py, 1, 1);
    lx = px; ly = py;
  }
}
export function fillRoundRect(g, x, y, w, h, aw, ah) {
  if (w <= 0 || h <= 0) return;
  const rx = Math.min(Math.abs(aw), w) / 2, ry = Math.min(Math.abs(ah), h) / 2, c = clip(g);
  for (let j = 0; j < h; j++) {
    const d = j + 0.5 < ry ? ry - j - 0.5 : j + 0.5 > h - ry ? j + 0.5 - (h - ry) : 0;
    const inset = ry ? Math.round(rx - rx * Math.sqrt(Math.max(0, 1 - (d * d) / (ry * ry)))) : 0;
    span(c, g[G.COLOR], x + g[G.TX] + inset, y + g[G.TY] + j, w - 2 * inset, 1);
  }
}
export function drawRoundRect(g, x, y, w, h, aw, ah) {
  if (w < 0 || h < 0) return;
  aw = Math.min(Math.abs(aw), w); ah = Math.min(Math.abs(ah), h);
  const rx = aw >> 1, ry = ah >> 1;
  drawLine(g, x + rx, y, x + w - rx, y); drawLine(g, x + rx, y + h, x + w - rx, y + h);
  drawLine(g, x, y + ry, x, y + h - ry); drawLine(g, x + w, y + ry, x + w, y + h - ry);
  drawArc(g, x, y, aw, ah, 90, 90); drawArc(g, x + w - aw, y, aw, ah, 0, 90);
  drawArc(g, x, y + h - ah, aw, ah, 180, 90); drawArc(g, x + w - aw, y + h - ah, aw, ah, 270, 90);
}
export function fillPolygon(g, xs, ys) {
  const c = clip(g), n = xs.length;
  if (!n) return;
  const tx = g[G.TX], ty = g[G.TY], top = Math.max(c.y0, Math.min(...ys) + ty), bottom = Math.min(c.y1 - 1, Math.max(...ys) + ty);
  for (let y = top; y <= bottom; y++) {
    const hits = [], yy = y - ty;
    let lo = Infinity, hi = -Infinity;
    for (let i = 0, j = n - 1; i < n; j = i++) {
      const a = ys[i], b = ys[j];
      if (a === b) { if (a === yy) { lo = Math.min(lo, xs[i], xs[j]); hi = Math.max(hi, xs[i], xs[j]); } continue; }
      if (yy < Math.min(a, b) || yy > Math.max(a, b)) continue;
      const x = xs[i] + ((yy - a) * (xs[j] - xs[i])) / (b - a);
      if (yy < Math.max(a, b)) hits.push(x);
      lo = Math.min(lo, x); hi = Math.max(hi, x);
    }
    hits.sort((p, q) => p - q);
    if (hits.length < 4) { if (lo <= hi) { const l = Math.round(lo); span(c, g[G.COLOR], l + tx, y, Math.round(hi) - l + 1, 1); } }
    else for (let k = 0; k + 1 < hits.length; k += 2) { const l = Math.round(hits[k]); span(c, g[G.COLOR], l + tx, y, Math.round(hits[k + 1]) - l + 1, 1); }
  }
}

// MIDP Sprite transforms as [xx, xy, yx, yy]: source offset (from centre) = M * destination offset.
const T = [[1,0,0,1],[1,0,0,-1],[-1,0,0,1],[-1,0,0,-1],[0,1,1,0],[0,1,-1,0],[0,-1,1,0],[0,-1,-1,0]];

/** Draws a source region at untranslated (x, y). Handles all eight MIDP transforms. */
export function drawRegion(g, src, sx, sy, w, h, transform, x, y) {
  const c = clip(g), [xx, xy, yx, yy] = T[transform & 7], dw = xx ? w : h, dh = xx ? h : w;
  x += g[G.TX]; y += g[G.TY];
  const x0 = Math.max(c.x0, x), x1 = Math.min(c.x1, x + dw), y0 = Math.max(c.y0, y), y1 = Math.min(c.y1, y + dh);
  if (x0 >= x1 || y0 >= y1) return;
  const ox = xx + xy < 0 ? w - 1 : 0, oy = yx + yy < 0 ? h - 1 : 0, sp = src.p === c.s.p ? src.p.slice() : src.p, dp = c.s.p;
  const step = xx + yx * src.w;
  for (let v = y0; v < y1; v++) {
    const i = x0 - x, j = v - y;
    let q = (sy + oy + yx * i + yy * j) * src.w + sx + ox + xx * i + xy * j, d = v * c.s.w + x0;
    if (!src.alpha && step === 1) { dp.set(sp.subarray(q, q + x1 - x0), d); continue; }
    for (let k = x0; k < x1; k++, d++, q += step) {
      const s = sp[q], a = s >>> 24;
      if (a === 255) dp[d] = s; else if (a) dp[d] = blend(dp[d], s);
    }
  }
}
export function drawRGB(g, rgb, off, scan, x, y, w, h, alpha) {
  const c = clip(g);
  x += g[G.TX]; y += g[G.TY];
  for (let j = Math.max(0, c.y0 - y); j < h && y + j < c.y1; j++) {
    for (let i = Math.max(0, c.x0 - x); i < w && x + i < c.x1; i++) {
      const s = rgb[off + j * scan + i], d = (y + j) * c.s.w + x + i;
      c.s.p[d] = alpha ? blend(c.s.p[d], s) : s | -16777216;
    }
  }
}

/** Draws text with its top-left corner at (x, y). `glyph(ch)` returns { w, h, a: alpha bytes }. */
export function drawText(g, text, x, y, glyph, underlineAt) {
  const c = clip(g), color = g[G.COLOR], base = color & 0xffffff, ca = color >>> 24, startX = x + g[G.TX];
  let px = startX;
  const py = y + g[G.TY];
  for (const ch of text) {
    const k = glyph(ch);
    if (px < c.x1 && px + k.w > c.x0) {
      for (let j = Math.max(0, c.y0 - py); j < k.h && py + j < c.y1; j++) {
        for (let i = Math.max(0, c.x0 - px); i < k.w && px + i < c.x1; i++) {
          const a = k.a[j * k.w + i];
          if (a) { const d = (py + j) * c.s.w + px + i; c.s.p[d] = blend(c.s.p[d], ((((a * ca) / 255) | 0) << 24) | base); }
        }
      }
    }
    px += k.w;
  }
  if (underlineAt) span(c, color, startX, py + underlineAt, px - startX, 1);
}
