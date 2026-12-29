// Native methods of the Java class library. Each is called with `this` = VM and the raw argument
// slots, so long and double arguments are followed by one unused slot.
import * as gfx from './gfx.js';
import { decodePng, isPng } from './png.js';
import { Frame, PARK } from './vm.js';

const { G } = gfx;
const dv = new DataView(new ArrayBuffer(8));
const dot = (n) => n.replace(/\//g, '.');
const latin = (b) => { let s = ''; for (let i = 0; i < b.length; i++) s += String.fromCharCode(b[i] & 255); return s; };
const isWide = (e) => /^(UTF-?16|UCS-?2|UNICODE|ISO-10646)/i.test(e);

function javaDouble(d, single) {
  if (d !== d) return 'NaN';
  if (!Number.isFinite(d)) return d < 0 ? '-Infinity' : 'Infinity';
  if (d === 0) return Object.is(d, -0) ? '-0.0' : '0.0';
  let s = String(Math.abs(d));
  if (single) for (let p = 1; p <= 9; p++) { const c = Number(Math.abs(d).toPrecision(p)); if (Math.fround(c) === Math.abs(d)) { s = String(c); break; } }
  const a = Number(s);
  if (a >= 1e-3 && a < 1e7) s = s.includes('.') ? s : s + '.0';
  else { s = a.toExponential().replace('e+', 'E').replace('e', 'E'); if (!s.includes('.')) s = s.replace('E', '.0E'); }
  return d < 0 ? '-' + s : s;
}

const index = (vm, i, n) => { if (i < 0 || i >= n) vm.fail('java/lang/StringIndexOutOfBoundsException', String(i)); };
const range = (vm, a, b, n) => { if (a < 0 || b > n || a > b) vm.fail('java/lang/StringIndexOutOfBoundsException', `${a}, ${b}`); };
const span = (vm, off, len, n) => { if (off < 0 || len < 0 || off + len > n) vm.fail('java/lang/IndexOutOfBoundsException'); };
const S = 'java/lang/String.', M = 'java/lang/Math.', D = 'javax/microedition/';
const local = (l) => new Date(Number(l)); // read with getUTC*: the zone offset is already applied
const store = (vm, n) => vm.rms.get(n.n);
const id = (vm, o) => (o.h ??= (vm.nextHash = ((vm.nextHash ?? 0x1a2b3c) * 1103515245 + 12345) & 0x7fffffff));

export const natives = {
  'java/lang/Object.getClass'() { return this.classObj(arguments[0].c.name); },
  'java/lang/Object.hashCode'(o) { return id(this, o); },
  'java/lang/Object.clone'(o) {
    if (o.a) return this.array(o.c.name, o.a.slice());
    if (!o.c.supers.has('java/lang/Cloneable')) this.fail('java/lang/CloneNotSupportedException', dot(o.c.name));
    const c = this.alloc(o.c); c.f = o.f.slice(); c.n = o.n;
    return c;
  },
  'java/lang/Object.notify'(o) { this.notify(o, false); },
  'java/lang/Object.notifyAll'(o) { this.notify(o, true); },
  'java/lang/Object.wait'(o, ms) { return this.wait(o, Number(ms)); },

  'java/lang/Class.forName'(n) {
    if (!n) this.npe();
    const c = this.tryLoad(n.n.replace(/\./g, '/')) ?? this.fail('java/lang/ClassNotFoundException', n.n);
    if (c.state !== 2) this.ready(c, this.cur);
    return this.classObj(c.name);
  },
  'java/lang/Class.newInstance'(k) {
    const c = this.load(k.n), m = c.table?.get('<init>()V');
    if (!m || c.flags & 0x600) this.fail('java/lang/InstantiationException', dot(k.n));
    const o = this.alloc(c), f = new Frame(m);
    f.l[0] = o; this.cur.frames.push(f);
    if (c.state !== 2) this.ready(c, this.cur);
    return o;
  },
  'java/lang/Class.getName'(k) { return this.newStr(dot(k.n)); },
  'java/lang/Class.isInstance'(k, o) { return o !== null && o.c.supers.has(k.n); },
  'java/lang/Class.isAssignableFrom'(k, o) { return this.load(o.n).supers.has(k.n); },
  'java/lang/Class.isInterface'(k) { return !!(this.load(k.n).flags & 0x200); },
  'java/lang/Class.isArray'(k) { return k.n[0] === '['; },
  'java/lang/Class.resource'(k, name) {
    if (!name) this.npe();
    let p = name.n[0] === '/' ? name.n.slice(1) : k.n.slice(0, k.n.lastIndexOf('/') + 1) + name.n;
    p = p.replace(/^\/+/, '').replace(/\/{2,}/g, '/');
    const b = this.jar.get(p);
    return b ? this.bytes(b) : null;
  },

  [S + 'supported'](e) { return /^(UTF-?8|US-?ASCII|ASCII|ISO-?8859-?1|LATIN1|CP1252|WINDOWS-125\d|UTF-?16(BE|LE)?|UCS-?2|ISO-10646-UCS-2|UNICODE.*|GB2312|GBK|BIG5|SHIFT_JIS|SJIS|EUC-KR|KOI8-R)$/i.test(e.n); },
  [S + 'init(Ljava/lang/String;)V'](s, o) { if (!o) this.npe(); s.n = o.n; },
  [S + 'init([CII)V'](s, c, off, len) {
    if (!c) this.npe(); span(this, off, len, c.a.length);
    let r = ''; for (let i = off; i < off + len; i++) r += String.fromCharCode(c.a[i]);
    s.n = r;
  },
  [S + 'decode'](s, b, off, len, enc) {
    if (!b) this.npe(); span(this, off, len, b.a.length);
    const v = new Uint8Array(b.a.buffer, b.a.byteOffset + off, len).slice(), e = enc ? enc.n : '';
    if (!e || /^(US-?)?ASCII$|8859-?1$|LATIN1/i.test(e)) s.n = latin(v);
    else s.n = new TextDecoder(isWide(e) ? (/LE$/i.test(e) ? 'utf-16le' : 'utf-16be') : e.replace(/^UTF8$/i, 'utf-8').replace(/^CP/i, 'windows-')).decode(v);
  },
  [S + 'encode'](s, enc) {
    const e = enc ? enc.n : '';
    if (/^UTF-?8$/i.test(e)) return this.bytes(new TextEncoder().encode(s.n));
    if (isWide(e)) { const le = /LE$/i.test(e), b = new Uint8Array(s.n.length * 2); for (let i = 0; i < s.n.length; i++) { const c = s.n.charCodeAt(i); b[i * 2 + (le ? 1 : 0)] = c >> 8; b[i * 2 + (le ? 0 : 1)] = c; } return this.bytes(b); }
    return this.bytes(Uint8Array.from(s.n, (c) => (c.charCodeAt(0) > 255 ? 63 : c.charCodeAt(0))));
  },
  [S + 'length'](s) { return s.n.length; },
  [S + 'charAt'](s, i) { index(this, i, s.n.length); return s.n.charCodeAt(i); },
  [S + 'equals'](s, o) { return o !== null && o.c === s.c && o.n === s.n; },
  [S + 'hashCode'](s) { let h = 0; for (let i = 0; i < s.n.length; i++) h = (Math.imul(h, 31) + s.n.charCodeAt(i)) | 0; return h; },
  [S + 'equalsIgnoreCase'](s, o) { return o !== null && o.n.toLowerCase() === s.n.toLowerCase(); },
  [S + 'compareTo(Ljava/lang/String;)I'](s, o) {
    if (!o) this.npe();
    const n = Math.min(s.n.length, o.n.length);
    for (let i = 0; i < n; i++) { const d = s.n.charCodeAt(i) - o.n.charCodeAt(i); if (d) return d; }
    return s.n.length - o.n.length;
  },
  [S + 'regionMatches'](s, ic, t, o, k, len) {
    if (t < 0 || k < 0 || t + len > s.n.length || k + len > o.n.length) return 0;
    const a = s.n.substr(t, len), b = o.n.substr(k, len);
    return ic ? a.toLowerCase() === b.toLowerCase() : a === b;
  },
  [S + 'startsWith(Ljava/lang/String;I)Z'](s, o, i) { if (!o) this.npe(); return i >= 0 && s.n.startsWith(o.n, i); },
  [S + 'endsWith'](s, o) { if (!o) this.npe(); return s.n.endsWith(o.n); },
  [S + 'indexOf(II)I'](s, c, i) { return s.n.indexOf(String.fromCharCode(c), i); },
  [S + 'indexOf(Ljava/lang/String;I)I'](s, o, i) { if (!o) this.npe(); return s.n.indexOf(o.n, i); },
  [S + 'lastIndexOf(II)I'](s, c, i) { return i < 0 ? -1 : s.n.lastIndexOf(String.fromCharCode(c), i); },
  [S + 'substring(II)Ljava/lang/String;'](s, a, b) { range(this, a, b, s.n.length); return this.newStr(s.n.slice(a, b)); },
  [S + 'concat'](s, o) { if (!o) this.npe(); return this.newStr(s.n + o.n); },
  [S + 'replace'](s, a, b) { return this.newStr(s.n.split(String.fromCharCode(a)).join(String.fromCharCode(b))); },
  [S + 'toLowerCase'](s) { return this.newStr(s.n.toLowerCase()); },
  [S + 'toUpperCase'](s) { return this.newStr(s.n.toUpperCase()); },
  [S + 'trim'](s) { return this.newStr(s.n.replace(/^[\0- ]+|[\0- ]+$/g, '')); },
  [S + 'intern'](s) { return this.str(s.n); },
  [S + 'getChars'](s, a, b, d, at) {
    if (!d) this.npe(); range(this, a, b, s.n.length);
    if (at < 0 || at + b - a > d.a.length) this.fail('java/lang/ArrayIndexOutOfBoundsException');
    for (let i = a; i < b; i++) d.a[at + i - a] = s.n.charCodeAt(i);
  },
  [S + 'valueOf(C)Ljava/lang/String;'](c) { return this.newStr(String.fromCharCode(c)); },
  [S + 'valueOf(I)Ljava/lang/String;'](i) { return this.newStr(String(i)); },
  [S + 'valueOf(J)Ljava/lang/String;'](l) { return this.newStr(String(l)); },
  [S + 'valueOf(F)Ljava/lang/String;'](f) { return this.newStr(javaDouble(f, true)); },
  [S + 'valueOf(D)Ljava/lang/String;'](d) { return this.newStr(javaDouble(d, false)); },

  'java/lang/Thread.start0'(t) { this.spawn(t, this.findMethod(t.c, 'run()V')); },
  'java/lang/Thread.currentThread'() { return this.cur.obj; },
  'java/lang/Thread.sleep'(ms) { if (ms < 0n) this.fail('java/lang/IllegalArgumentException'); return this.park(Number(ms)); },
  'java/lang/Thread.yield'() { return this.park(0); },
  'java/lang/Thread.isAlive'(t) { return !!this.threadOf(t); },
  'java/lang/Thread.interrupt'(t) { this.interrupt(this.threadOf(t)); },
  'java/lang/Thread.join'(t) { if (this.threadOf(t)) return this.park(Infinity, t); },
  'java/lang/Thread.activeCount'() { return this.threads.length; },
  'java/lang/System.currentTimeMillis'() { return BigInt(Math.floor(this.now())); },
  'java/lang/System.identityHashCode'(o) { return o ? id(this, o) : 0; },
  'java/lang/System.getProperty'(k) {
    const v = { 'microedition.platform': 'Nokia6300/05.50', 'microedition.encoding': 'ISO8859_1', 'microedition.configuration': 'CLDC-1.1', 'microedition.profiles': 'MIDP-2.1', 'microedition.locale': 'en-US', 'microedition.media.version': '1.2', 'supports.mixing': 'true', 'supports.audio.capture': 'false', 'supports.video.capture': 'false', 'audio.encodings': '' }[k.n];
    return v === undefined ? null : this.newStr(v);
  },
  'java/lang/System.arraycopy'(a, i, b, j, n) {
    if (!a || !b) this.npe();
    if (!a.a || !b.a || a.c.prim !== b.c.prim) this.fail('java/lang/ArrayStoreException');
    if (i < 0 || j < 0 || n < 0 || i + n > a.a.length || j + n > b.a.length) this.fail('java/lang/ArrayIndexOutOfBoundsException', `arraycopy ${i}, ${j}, ${n}`);
    if (a.a === b.a) { a.a.copyWithin(j, i, i + n); return; }
    if (a.c.prim) { if (n < 24) for (let k = 0; k < n; k++) b.a[j + k] = a.a[i + k]; else b.a.set(a.a.subarray(i, i + n), j); return; }
    for (let k = 0; k < n; k++) { const v = a.a[i + k]; if (v !== null && !this.isA(v, b.c.elem)) this.fail('java/lang/ArrayStoreException'); b.a[j + k] = v; }
  },
  'java/lang/Runtime.exit'() { this.quit(); },
  [M + 'sin']: Math.sin, [M + 'cos']: Math.cos, [M + 'tan']: Math.tan, [M + 'sqrt']: Math.sqrt, [M + 'ceil']: Math.ceil, [M + 'floor']: Math.floor,
  'java/lang/Long.toString(JI)Ljava/lang/String;'(l, _, r) { return this.newStr(l.toString(r >= 2 && r <= 36 ? r : 10)); },
  'java/lang/Long.parseLong(Ljava/lang/String;I)J'(s, r) {
    const bad = () => this.fail('java/lang/NumberFormatException', s ? s.n : 'null');
    if (!s) bad();
    const m = /^(-?)([0-9a-z]+)$/i.exec(s.n);
    if (!m) bad();
    let v = 0n;
    for (const c of m[2]) { const d = parseInt(c, 36); if (d >= r) bad(); v = v * BigInt(r) + BigInt(d); }
    if (m[1]) v = -v;
    if (BigInt.asIntN(64, v) !== v) bad();
    return v;
  },
  'java/lang/Float.floatToIntBits'(f) { dv.setFloat32(0, f); return dv.getInt32(0); },
  'java/lang/Float.intBitsToFloat'(i) { dv.setInt32(0, i); return dv.getFloat32(0); },
  'java/lang/Double.doubleToLongBits'(d) { dv.setFloat64(0, d); return dv.getBigInt64(0); },
  'java/lang/Double.longBitsToDouble'(l) { dv.setBigInt64(0, l); return dv.getFloat64(0); },
  'java/lang/Double.parseDouble'(s) {
    if (!s) this.npe();
    const t = s.n.trim().replace(/[fd]$/i, '');
    if (!/^[-+]?(\d+\.?\d*|\.\d+)(e[-+]?\d+)?$/i.test(t)) this.fail('java/lang/NumberFormatException', s.n);
    return Number(t);
  },
  'java/lang/Throwable.fill'(t) { t.n = this.trace(this.cur).replace(/^( {2}at \S+\.<init>\n)+/, ''); },
  'java/lang/Throwable.trace'(t) { return this.newStr(t.n ?? ''); },
  'java/io/PrintStream.log'(s) { this.host.log(s.n); },

  'java/util/Random.next'(o, bits) {
    const slot = o.c.layout.get('seed'), s = (o.f[slot] * 0x5DEECE66Dn + 0xBn) & 0xffffffffffffn;
    o.f[slot] = s;
    return Number(BigInt.asIntN(32, s >> BigInt(48 - bits)));
  },
  'java/util/Date.format'(t) { return this.newStr(new Date(Number(t)).toString().replace(/ GMT.*/, '')); },
  'java/util/TimeZone.local'() { return -new Date().getTimezoneOffset() * 60000; },
  'java/util/Calendar.field'(l, _, f) {
    const d = local(l), h = d.getUTCHours();
    return { 1: d.getUTCFullYear(), 2: d.getUTCMonth(), 5: d.getUTCDate(), 7: d.getUTCDay() + 1, 9: h >= 12 ? 1 : 0, 10: h % 12, 11: h, 12: d.getUTCMinutes(), 13: d.getUTCSeconds(), 14: d.getUTCMilliseconds() }[f] ?? this.fail('java/lang/ArrayIndexOutOfBoundsException', String(f));
  },
  'java/util/Calendar.with'(l, _, f, v) {
    const d = local(l), h = d.getUTCHours();
    if (f === 1) d.setUTCFullYear(v); else if (f === 2) d.setUTCMonth(v); else if (f === 5) d.setUTCDate(v);
    else if (f === 7) d.setUTCDate(d.getUTCDate() + v - 1 - d.getUTCDay());
    else if (f === 9) d.setUTCHours((h % 12) + (v ? 12 : 0)); else if (f === 10) d.setUTCHours((h >= 12 ? 12 : 0) + v); else if (f === 11) d.setUTCHours(v);
    else if (f === 12) d.setUTCMinutes(v); else if (f === 13) d.setUTCSeconds(v); else if (f === 14) d.setUTCMilliseconds(v);
    return BigInt(d.getTime());
  },

  // ---- Host: events, screen, device ----
  [D + 'lcdui/Host.next'](ev) {
    const e = this.events.shift();
    if (!e) { this.eventWaiter = [this.cur.id, ev]; return this.park(); }
    ev.a[0] = e[1] ?? 0; ev.a[1] = e[2] ?? 0;
    return e[0];
  },
  [D + 'lcdui/Host.post'](type) { this.post(type); },
  [D + 'lcdui/Host.present'](img) {
    this.host.present(img.n);
    const now = this.now(), gap = 1000 / this.fps, due = Math.max(now, (this.lastFrame ?? 0) + gap);
    this.lastFrame = due - now > gap * 2 ? now : due;
    if (this.lastFrame - now > 1) return this.park(this.lastFrame - now);
  },
  [D + 'lcdui/Host.width']() { return this.width; },
  [D + 'lcdui/Host.height']() { return this.height; },
  [D + 'lcdui/Host.vibrate'](ms) { this.host.vibrate(ms); },
  [D + 'lcdui/Host.edit'](title, text, max, constraints) {
    const t = this.cur;
    this.hostCalls = (this.hostCalls ?? 0) + 1;
    this.host.edit({ title: title?.n ?? '', text: text.n, max, constraints }).then((s) => { this.hostCalls--; this.resolve(t, s === null ? null : this.newStr(s)); this.host.wake(); });
    return this.park();
  },
  [D + 'lcdui/Host.property'](k) { const v = this.props[k.n]; return v === undefined ? null : this.newStr(v); },
  [D + 'lcdui/Host.keyStates']() { const v = this.keyBits | this.keyLatch; this.keyLatch = 0; return v; },
  [D + 'lcdui/Host.exit']() { this.quit(); },

  // ---- graphics ----
  [D + 'lcdui/Graphics.drawLine'](g, a, b, c, d) { gfx.drawLine(g.f, a, b, c, d); },
  [D + 'lcdui/Graphics.fillRect'](g, x, y, w, h) { gfx.fillRect(g.f, x, y, w, h); },
  [D + 'lcdui/Graphics.drawRect'](g, x, y, w, h) { gfx.drawRect(g.f, x, y, w, h); },
  [D + 'lcdui/Graphics.drawRoundRect'](g, x, y, w, h, a, b) { gfx.drawRoundRect(g.f, x, y, w, h, a, b); },
  [D + 'lcdui/Graphics.fillRoundRect'](g, x, y, w, h, a, b) { gfx.fillRoundRect(g.f, x, y, w, h, a, b); },
  [D + 'lcdui/Graphics.drawArc'](g, x, y, w, h, a, s) { gfx.drawArc(g.f, x, y, w, h, a, s); },
  [D + 'lcdui/Graphics.fillArc'](g, x, y, w, h, a, s) { gfx.fillArc(g.f, x, y, w, h, a, s); },
  [D + 'lcdui/Graphics.fillTriangle'](g, a, b, c, d, e, f) { gfx.fillPolygon(g.f, [a, c, e], [b, d, f]); },
  [D + 'lcdui/Graphics.text'](g, s, x, y) {
    if (!s) this.npe();
    const [face, style, size] = g.f[G.FONT].f, m = this.host.font(face, style, size);
    gfx.drawText(g.f, s.n, x, y, m.glyph, style & 4 ? m.baseline + 1 : 0);
  },
  [D + 'lcdui/Graphics.region'](g, i, sx, sy, w, h, t, x, y) { gfx.drawRegion(g.f, i.n, sx, sy, w, h, t, x, y); },
  [D + 'lcdui/Graphics.rgb'](g, d, off, scan, x, y, w, h, alpha) { gfx.drawRGB(g.f, d.a, off, scan, x, y, w, h, alpha); },
  [D + 'lcdui/Font.getHeight'](f) { return this.host.font(...f.f).height; },
  [D + 'lcdui/Font.getBaselinePosition'](f) { return this.host.font(...f.f).baseline; },
  [D + 'lcdui/Font.stringWidth'](f, s) { if (!s) this.npe(); const m = this.host.font(...f.f); let w = 0; for (const c of s.n) w += m.glyph(c).w; return w; },
  [D + 'lcdui/Image.getWidth'](i) { return i.n.w; },
  [D + 'lcdui/Image.getHeight'](i) { return i.n.h; },
  [D + 'lcdui/Image.blank'](i, w, h, argb) { i.n = gfx.surface(w, h, argb); i.n.alpha = argb >>> 24 !== 255; },
  [D + 'lcdui/Image.decode'](i, d, off, len) {
    const b = new Uint8Array(d.a.buffer, d.a.byteOffset + off, len), t = this.cur;
    if (isPng(b)) { try { i.n = decodePng(b); return; } catch (e) { this.fail('java/io/IOException', e.message); } }
    if (len < 8) this.fail('java/io/IOException', 'Not an image');
    this.hostCalls = (this.hostCalls ?? 0) + 1;
    this.host.decodeImage(b.slice()).then((s) => { i.n = s; this.resolve(t); }, () => {
      t.pending = this.throwable('java/io/IOException', 'Unsupported image format'); this.resolve(t);
    }).then(() => { this.hostCalls--; this.host.wake(); });
    return this.park();
  },
  [D + 'lcdui/Image.copy'](i, s, x, y, w, h, t) {
    i.n = gfx.surface(t >= 4 ? h : w, t >= 4 ? w : h); i.n.alpha = s.n.alpha;
    gfx.drawRegion([i, 0, 0, 0, 0, 0, i.n.w, i.n.h], s.n, x, y, w, h, t, 0, 0);
  },
  [D + 'lcdui/Image.rgb'](i, d, w, h, alpha) { i.n = { w, h, p: d.a.slice(0, w * h), alpha: !!alpha }; if (!alpha) for (let k = 0; k < w * h; k++) i.n.p[k] |= -16777216; },
  [D + 'lcdui/Image.read'](i, d, off, scan, x, y, w, h) { for (let j = 0; j < h; j++) d.a.set(i.n.p.subarray((y + j) * i.n.w + x, (y + j) * i.n.w + x + w), off + j * scan); },
  'com/nokia/mid/ui/Direct.color(Ljavax/microedition/lcdui/Graphics;)I'(g) { return g.f[G.COLOR]; },
  'com/nokia/mid/ui/Direct.color(Ljavax/microedition/lcdui/Graphics;I)V'(g, c) { g.f[G.COLOR] = c; },
  'com/nokia/mid/ui/Direct.poly'(g, x, xo, y, yo, n) {
    span(this, xo, n, x.a.length); span(this, yo, n, y.a.length);
    gfx.fillPolygon(g.f, Array.from(x.a.subarray(xo, xo + n)), Array.from(y.a.subarray(yo, yo + n)));
  },
  'com/nokia/mid/ui/Direct.grab'(g, d, x, y, w, h) {
    const s = g.f[G.IMG].n;
    x += g.f[G.TX]; y += g.f[G.TY];
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) d.a[j * w + i] = x + i >= 0 && x + i < s.w && y + j >= 0 && y + j < s.h ? s.p[(y + j) * s.w + x + i] : 0;
  },

  // ---- audio: the VM tracks playback position; the host only makes sound ----
  [D + 'media/PlayerImpl.load'](d, type) {
    const p = { id: (this.nextPlayer = (this.nextPlayer ?? 0) + 1), type: type.n, data: new Uint8Array(d.a.buffer, d.a.byteOffset, d.a.length).slice(), level: 100, playing: false, loops: 1, at: 0, since: 0 };
    this.players.set(p.id, p);
    this.host.audio({ op: 'load', id: p.id, data: p.data, type: p.type });
    return p.id;
  },
  [D + 'media/PlayerImpl.play'](i, loops) {
    const p = this.players.get(i);
    if (!p) return;
    p.playing = true; p.loops = loops; p.since = this.now();
    this.host.audio({ op: 'play', id: i, loops, at: p.at, level: p.level });
  },
  [D + 'media/PlayerImpl.halt'](i) { const p = this.players.get(i); if (!p) return; if (p.playing) p.at += this.now() - p.since; p.playing = false; this.host.audio({ op: 'stop', id: i }); },
  [D + 'media/PlayerImpl.free'](i) { this.players.delete(i); this.host.audio({ op: 'free', id: i }); },
  [D + 'media/PlayerImpl.volume'](i, level) { const p = this.players.get(i); if (p) p.level = level; this.host.audio({ op: 'level', id: i, level }); },
  [D + 'media/PlayerImpl.time'](i) { const p = this.players.get(i); return p ? BigInt(Math.round(p.at + (p.playing ? this.now() - p.since : 0))) * 1000n : -1n; },
  [D + 'media/PlayerImpl.seek'](i, us) {
    const p = this.players.get(i);
    if (p) { p.at = Number(us) / 1000; p.since = this.now(); if (p.playing) this.host.audio({ op: 'play', id: i, loops: p.loops, at: p.at, level: p.level }); }
    return us;
  },
  [D + 'media/PlayerImpl.tone'](note, ms, vol) { this.host.audio({ op: 'tone', note, ms, vol }); },

  // ---- record stores ----
  [D + 'rms/RecordStore.exists'](n) { return this.rms.has(n.n); },
  [D + 'rms/RecordStore.create'](n) { this.rms.set(n.n, { next: 1, version: 0, time: this.now(), records: new Map() }); this.host.rms(this.rms); },
  [D + 'rms/RecordStore.drop'](n) { this.rms.delete(n.n); this.host.rms(this.rms); },
  [D + 'rms/RecordStore.names']() { return this.array('[Ljava/lang/String;', [...this.rms.keys()].map((k) => this.newStr(k))); },
  [D + 'rms/RecordStore.ids'](n) { return this.array('[I', Int32Array.from(store(this, n)?.records.keys() ?? [])); },
  [D + 'rms/RecordStore.read'](n, i) { const r = store(this, n)?.records.get(i); return r ? this.bytes(r) : null; },
  [D + 'rms/RecordStore.write'](n, i, d) {
    const s = store(this, n);
    s.records.set(i, new Uint8Array(d.a.buffer, d.a.byteOffset, d.a.length).slice());
    if (i >= s.next) s.next = i + 1;
    s.version++; s.time = this.now(); this.host.rms(this.rms);
  },
  [D + 'rms/RecordStore.remove'](n, i) { const s = store(this, n); s.records.delete(i); s.version++; s.time = this.now(); this.host.rms(this.rms); },
  [D + 'rms/RecordStore.info'](n, w) { const s = store(this, n); return w === 0 ? s.next : w === 1 ? s.version : [...s.records.values()].reduce((a, r) => a + r.length, 0); },
  [D + 'rms/RecordStore.modified'](n) { return BigInt(Math.floor(store(this, n).time)); },
};

const range2 = (vm, s, a, b) => { b = Math.min(b, s.length); range(vm, a, b, s.length); return b; };
for (const c of ['StringBuffer', 'StringBuilder']) {
  const B = `java/lang/${c}.`;
  Object.assign(natives, {
    [B + 'set'](b, s) { if (!s) this.npe(); b.n = s.n; },
    [B + 'length'](b) { return b.n.length; },
    [B + 'setLength'](b, n) { if (n < 0) this.fail('java/lang/StringIndexOutOfBoundsException'); b.n = b.n.slice(0, n).padEnd(n, '\0'); },
    [B + 'charAt'](b, i) { index(this, i, b.n.length); return b.n.charCodeAt(i); },
    [B + 'setCharAt'](b, i, ch) { index(this, i, b.n.length); b.n = b.n.slice(0, i) + String.fromCharCode(ch) + b.n.slice(i + 1); },
    [B + `append(Ljava/lang/String;)Ljava/lang/${c};`](b, s) { b.n += s === null ? 'null' : s.n; return b; },
    [B + 'delete'](b, x, y) { y = range2(this, b.n, x, y); b.n = b.n.slice(0, x) + b.n.slice(y); return b; },
    [B + `insert(ILjava/lang/String;)Ljava/lang/${c};`](b, i, s) { range(this, 0, i, b.n.length); b.n = b.n.slice(0, i) + (s === null ? 'null' : s.n) + b.n.slice(i); return b; },
    [B + 'reverse'](b) { b.n = b.n.split('').reverse().join(''); return b; },
    [B + 'toString'](b) { return this.newStr(b.n); },
  });
}
