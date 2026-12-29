// GlassME JVM: a CLDC 1.1 bytecode interpreter with green threads. It has no DOM dependency; everything
// platform-specific (screen, audio, storage, glyphs) goes through the `host` object.
import { parseClass, decode, argSlots, Q } from './classfile.js';

export class JObj { constructor(c, f) { this.c = c; this.f = f; this.n = null; this.m = null; } }
export class JArr { constructor(c, a) { this.c = c; this.a = a; this.m = null; } }
export class Frame {
  constructor(m) { this.m = m; this.l = new Array(m.maxLocals); this.s = new Array(m.maxStack); this.sp = 0; this.pc = 0; this.sync = null; this.init = null; }
}
export class JThread {
  constructor(id, obj) { this.id = id; this.obj = obj; this.frames = []; this.state = 0; this.until = 0; this.on = null; this.count = 0; this.pending = null; this.result = undefined; this.interrupted = false; }
}
/** Thread states. BLOCKED waits for monitor `on`; WAITING is Object.wait/sleep/native wait. */
export const RUN = 0, BLOCKED = 1, WAITING = 2, DEAD = 3;
/** Returned by a native that parked the current thread. */
export const PARK = Symbol('park');
class JavaThrow { constructor(obj) { this.obj = obj; } }

const PRIM = { Z: Int8Array, B: Int8Array, C: Uint16Array, S: Int16Array, I: Int32Array, J: BigInt64Array, F: Float32Array, D: Float64Array };
const NEWARRAY = { 4: '[Z', 5: '[C', 6: '[F', 7: '[D', 8: '[B', 9: '[S', 10: '[I', 11: '[J' };
const zero = (desc) => (desc === 'J' ? 0n : desc[0] === 'L' || desc[0] === '[' ? null : 0);
const d2i = (x) => (x !== x ? 0 : x >= 2147483647 ? 2147483647 : x <= -2147483648 ? -2147483648 : x | 0);
const d2l = (x) => (x !== x ? 0n : x >= 9223372036854775807 ? 9223372036854775807n : x <= -9223372036854775808 ? -9223372036854775808n : BigInt(Math.trunc(x)));
const L = (x) => BigInt.asIntN(64, x);
const SLICE = 4000; // calls + backward jumps per thread turn

export class VM {
  constructor({ runtime, jar, host, natives }) {
    this.jars = [runtime, jar]; this.jar = jar; this.host = host; this.natives = natives;
    this.classes = new Map(); this.interned = new Map(); this.classObjs = new Map();
    this.threads = []; this.nextThread = 1; this.cur = null;
    this.events = []; this.keyBits = 0; this.keyLatch = 0;
    this.offset = 0; this.pausedAt = null; this.halted = false;
  }

  // ---- time: stops while the emulator is paused so games do not jump ahead ----
  now() { return (this.pausedAt ?? this.host.now()) - this.offset; }
  setPaused(on) {
    if (on && this.pausedAt === null) this.pausedAt = this.host.now();
    else if (!on && this.pausedAt !== null) { this.offset += this.host.now() - this.pausedAt; this.pausedAt = null; }
  }

  // ---- classes ----
  tryLoad(name) {
    let c = this.classes.get(name);
    if (c) return c;
    if (name[0] === '[') return this.arrayClass(name);
    let bytes = null;
    for (const j of this.jars) if ((bytes = j.get(name + '.class'))) break;
    if (!bytes) return null;
    c = parseClass(bytes);
    c.state = 0; c.initBy = 0; c.super = c.superName ? this.load(c.superName) : null;
    c.supers = new Set(c.super ? c.super.supers : []); c.supers.add(name);
    c.vt = new Map(c.super ? c.super.vt : []);
    c.ifs = c.interfaces.map((i) => this.load(i));
    for (const i of c.ifs) {
      for (const s of i.supers) c.supers.add(s);
      for (const [k, m] of i.vt) if (!c.vt.has(k)) c.vt.set(k, m);
    }
    c.zero = c.super ? c.super.zero.slice() : [];
    c.layout = new Map(c.super ? c.super.layout : []); c.own = new Map(); c.st = [];
    for (const f of c.fields) {
      const wide = f.desc === 'J' || f.desc === 'D', key = f.name + ' ' + f.desc;
      if (f.flags & 8) {
        const k = f.constant;
        const ref = { c, slot: c.st.length, wide, isStatic: true };
        c.st.push(k ? (k.t === 8 ? this.str(c.cp[k.a]) : k.v) : zero(f.desc));
        c.own.set(key, ref);
      } else {
        const ref = { c, slot: c.zero.length, wide, isStatic: false };
        c.zero.push(zero(f.desc)); c.own.set(key, ref); c.layout.set(f.name, ref.slot);
      }
    }
    c.table = new Map();
    for (const m of c.methods) {
      m.c = c; m.key = m.name + m.desc; m.isStatic = !!(m.flags & 8); m.isSync = !!(m.flags & 32);
      m.na = argSlots(m.desc) + (m.isStatic ? 0 : 1);
      m.ret = m.desc[m.desc.indexOf(')') + 1];
      if (m.flags & 256) m.fn = this.natives[`${name}.${m.key}`] ?? this.natives[`${name}.${m.name}`] ?? null;
      c.table.set(m.key, m);
      if (!m.isStatic && m.name !== '<init>') c.vt.set(m.key, m);
    }
    this.classes.set(name, c);
    if (!c.table.has('<clinit>()V') && (!c.super || c.super.state === 2)) c.state = 2;
    return c;
  }
  load(name) { return this.tryLoad(name) ?? this.fail('java/lang/NoClassDefFoundError', name.replace(/\//g, '.')); }
  arrayClass(name) {
    const obj = this.load('java/lang/Object'), e = name.slice(1);
    const c = { name, state: 2, super: obj, supers: new Set(obj.supers), vt: obj.vt, prim: PRIM[e] ?? null, elem: null };
    c.supers.add(name);
    if (!c.prim) {
      const en = e[0] === 'L' ? e.slice(1, -1) : e;
      c.elem = this.load(en);
      for (const s of c.elem.supers) c.supers.add(s[0] === '[' ? '[' + s : `[L${s};`);
    }
    this.classes.set(name, c);
    return c;
  }
  arrayOf(c) { return this.load(c.name[0] === '[' ? '[' + c.name : `[L${c.name};`); }
  classObj(name) {
    let o = this.classObjs.get(name);
    if (!o) { o = this.alloc(this.load('java/lang/Class')); o.n = name; this.classObjs.set(name, o); }
    return o;
  }

  // ---- objects ----
  alloc(c) { return new JObj(c, c.zero.slice()); }
  array(cname, x) {
    const c = this.load(cname);
    if (typeof x !== 'number') return new JArr(c, x);
    if (x < 0) this.fail('java/lang/NegativeArraySizeException', String(x));
    if (x > 1 << 26) this.fail('java/lang/OutOfMemoryError');
    return new JArr(c, c.prim ? new c.prim(x) : new Array(x).fill(null));
  }
  str(s) {
    let o = this.interned.get(s);
    if (!o) this.interned.set(s, (o = this.newStr(s)));
    return o;
  }
  newStr(s) { const o = new JObj(this.strClass ??= this.load('java/lang/String'), []); o.n = s; return o; }
  bytes(u8) { return this.array('[B', new Int8Array(u8.buffer, u8.byteOffset, u8.byteLength).slice()); }
  get(o, name) { return o.f[o.c.layout.get(name)]; }
  set(o, name, v) { o.f[o.c.layout.get(name)] = v; }
  getStatic(cname, name) { const c = this.load(cname); for (const [k, r] of c.own) if (k.startsWith(name + ' ')) return c.st[r.slot]; }

  throwable(cname, msg) {
    const o = this.alloc(this.load(cname));
    if (msg !== undefined) this.set(o, 'message', this.newStr(msg));
    o.n = this.trace(this.cur);
    return o;
  }
  /** Raises a Java exception from native or interpreter code. */
  fail(cname, msg) { throw new JavaThrow(this.throwable(cname, msg)); }
  npe() { this.fail('java/lang/NullPointerException'); }
  trace(t) {
    return t ? t.frames.slice(-12).reverse().map((f) => `  at ${f.m.c.name.replace(/\//g, '.')}.${f.m.name}`).join('\n') : '';
  }

  // ---- threads and monitors ----
  spawn(obj, method) {
    const t = new JThread(this.nextThread++, obj);
    const f = new Frame(method);
    if (!method.isStatic) f.l[0] = obj;
    t.frames.push(f); this.threads.push(t);
    return t;
  }
  threadOf(obj) { return this.threads.find((t) => t.obj === obj && t.state !== DEAD); }
  tryLock(o, t) {
    if (o.m === null) o.m = { o: t, n: 1 };
    else if (o.m.o === t) o.m.n++;
    else if (o.m.o === null) { o.m.o = t; o.m.n = 1; }
    else { t.state = BLOCKED; t.on = o; t.count = 0; return false; }
    return true;
  }
  unlock(o, t) {
    if (!o.m || o.m.o !== t) this.fail('java/lang/IllegalMonitorStateException');
    if (--o.m.n === 0) o.m.o = null;
  }
  /** Parks the current thread. `on` is set for Object.wait only. */
  park(ms = Infinity, on = null) {
    const t = this.cur;
    t.state = WAITING; t.until = this.now() + ms; t.on = on;
    return PARK;
  }
  wait(o, ms) {
    const t = this.cur;
    if (!o.m || o.m.o !== t) this.fail('java/lang/IllegalMonitorStateException');
    t.count = o.m.n; o.m.o = null; o.m.n = 0;
    return this.park(ms > 0 ? ms : Infinity, o);
  }
  wake(t) {
    if (t.on) { t.state = BLOCKED; } else t.state = RUN;
  }
  notify(o, all) {
    if (!o.m || o.m.o !== this.cur) this.fail('java/lang/IllegalMonitorStateException');
    for (const t of this.threads) if (t.state === WAITING && t.on === o) { this.wake(t); if (!all) break; }
  }
  interrupt(t) {
    if (!t || t.state === DEAD) return;
    if (t.state === WAITING && t.interruptible !== false) { this.wake(t); t.pending = this.throwable('java/lang/InterruptedException'); } else t.interrupted = true;
  }
  /** Completes a native that returned park(), delivering its return value. */
  resolve(t, value) { if (t.state === WAITING) { t.state = RUN; if (value !== undefined) { const f = t.frames.at(-1); f.s[f.sp++] = value; } } }

  /** Runs ready threads for up to `ms`. Returns ms until the next wake-up (0 = more work, Infinity = idle). */
  run(ms) {
    const end = this.host.perf() + ms;
    for (;;) {
      if (this.halted) return Infinity;
      const now = this.now();
      let ready = false, next = Infinity;
      for (let i = 0; i < this.threads.length; i++) {
        const t = this.threads[i];
        if (t.state === WAITING) {
          if (t.until <= now) this.wake(t); else { if (t.until < next) next = t.until; continue; }
        }
        if (t.state === BLOCKED) {
          const m = t.on.m;
          if (m && m.o !== null) continue;
          if (t.count) { t.on.m.o = t; t.on.m.n = t.count; t.count = 0; }
          t.on = null; t.state = RUN;
        }
        if (t.state === RUN) { this.exec(t); ready = true; if (this.host.perf() >= end) { this.threads.push(...this.threads.splice(0, i + 1)); break; } }
      }
      if (this.threads.some((t) => t.state === DEAD)) this.threads = this.threads.filter((t) => t.state !== DEAD);
      if (!ready) return next === Infinity ? Infinity : Math.max(0, next - this.now());
      if (this.host.perf() >= end) return 0;
    }
  }

  // ---- resolution ----
  /** Returns true when `c` is ready; otherwise pushes its initialiser so the instruction is retried. */
  ready(c, t) {
    if (c.state === 2 || (c.state === 1 && c.initBy === t.id)) return true;
    if (c.state === 1) return false;
    c.state = 1; c.initBy = t.id;
    const m = c.table.get('<clinit>()V');
    if (m) { const f = new Frame(m); f.init = c; t.frames.push(f); }
    if (c.super && c.super.state !== 2) this.ready(c.super, t);
    if (!m) c.state = 2;
    return false;
  }
  ref(cp, r) { const nt = cp[r.b]; return { cname: cp[cp[r.a].a], name: cp[nt.a], desc: cp[nt.b] }; }
  findField(cp, r) {
    const { cname, name, desc } = this.ref(cp, r), key = name + ' ' + desc;
    const look = (c) => { if (!c || !c.own) return null; const f = c.own.get(key); if (f) return f; for (const i of c.ifs) { const g = look(i); if (g) return g; } return look(c.super); };
    return look(this.load(cname)) ?? this.fail('java/lang/NoSuchFieldError', `${cname}.${name}`);
  }
  findMethod(c, key) { for (let k = c; k; k = k.super) { const m = k.table?.get(key); if (m) return m; } return c.vt.get(key) ?? null; }
  isA(o, c) { return o.c === c || o.c.supers.has(c.name); }
  multi(name, dims, k) {
    const arr = this.array(name, dims[k]);
    if (k + 1 < dims.length) for (let i = 0; i < arr.a.length; i++) arr.a[i] = this.multi(name.slice(1), dims, k + 1);
    return arr;
  }

  /** Unwinds to a handler. Returns false when the thread died. */
  unwind(t, obj) {
    while (t.frames.length) {
      const f = t.frames.at(-1), pc = f.pc;
      for (const h of f.m.ex ?? []) {
        if (pc >= h.start && pc < h.end && (!h.type || obj.c.supers.has(h.type))) {
          f.s[0] = obj; f.sp = 1; f.pc = h.pc;
          return true;
        }
      }
      if (f.sync && f.sync.m?.o === t && --f.sync.m.n === 0) f.sync.m.o = null;
      if (f.init) f.init.state = 2;
      t.frames.pop();
      // Callers saved the pc of the *next* instruction; step back so range checks see the call itself.
      if (t.frames.length) { const c = t.frames.at(-1); if (!f.init) c.pc--; }
    }
    this.finish(t);
    const msg = obj.f[obj.c.layout.get('message')];
    this.host.error(`${obj.c.name.replace(/\//g, '.')}${msg ? ': ' + msg.n : ''}`, typeof obj.n === 'string' ? obj.n : '');
    return false;
  }
  finish(t) {
    t.state = DEAD;
    if (t.obj) for (const w of this.threads) if (w.state === WAITING && w.on === t.obj) this.wake(w); // Thread.join
  }

  exec(t) {
    this.cur = t;
    if (t.pending) { const p = t.pending; t.pending = null; t.frames.at(-1).pc--; if (!this.unwind(t, p)) return; }
    this.budget = SLICE;
    for (;;) {
      try { this.interpret(t); return; } catch (e) {
        let obj;
        if (e instanceof JavaThrow) obj = e.obj;
        else if (e instanceof RangeError && /call stack|array length|allocation/i.test(e.message)) obj = this.throwable('java/lang/OutOfMemoryError', e.message);
        else { const f = t.frames.at(-1); e.message += ` (in ${f?.m.c.name}.${f?.m.name} @${f?.pc})`; throw e; }
        if (!this.unwind(t, obj)) return;
      }
    }
  }

  interpret(t) {
    let f = t.frames.at(-1), { op, a, b, o } = f.m, s = f.s, l = f.l, sp = f.sp, pc = f.pc, budget = this.budget;
    if (!op) { decode(f.m, f.m.c.cp); ({ op, a, b, o } = f.m); }
    let x, y, r, m;
    for (;;) {
      const i = pc++;
      switch (op[i]) {
        case 0: break;
        case 1: s[sp++] = null; break;
        case 210: /*CONST*/ s[sp++] = o[i]; break;
        case 211: /*CONST2*/ s[sp] = o[i]; sp += 2; break;
        case 212: /*LDC*/ {
          f.pc = i; const cp = f.m.c.cp, c = o[i];
          o[i] = s[sp++] = c.t === 8 ? this.str(cp[c.a]) : (this.load(cp[c.a]), this.classObj(cp[c.a]));
          op[i] = Q.CONST; break;
        }
        case 21: case 23: case 25: s[sp++] = l[a[i]]; break;
        case 22: case 24: s[sp] = l[a[i]]; sp += 2; break;
        case 46: case 48: case 50: case 51: case 52: case 53: // *aload
          y = s[--sp]; x = s[sp - 1];
          if (x === null) { f.pc = i; this.npe(); }
          if (y < 0 || y >= x.a.length) { f.pc = i; this.fail('java/lang/ArrayIndexOutOfBoundsException', String(y)); }
          s[sp - 1] = x.a[y]; break;
        case 47: case 49:
          y = s[sp - 1]; x = s[sp - 2];
          if (x === null) { f.pc = i; this.npe(); }
          if (y < 0 || y >= x.a.length) { f.pc = i; this.fail('java/lang/ArrayIndexOutOfBoundsException', String(y)); }
          s[sp - 2] = x.a[y]; break;
        case 54: case 56: case 58: l[a[i]] = s[--sp]; break;
        case 55: case 57: sp -= 2; l[a[i]] = s[sp]; break;
        case 79: case 81: case 83: case 84: case 85: case 86: // *astore
          r = s[--sp]; y = s[--sp]; x = s[--sp];
          if (x === null) { f.pc = i; this.npe(); }
          if (y < 0 || y >= x.a.length) { f.pc = i; this.fail('java/lang/ArrayIndexOutOfBoundsException', String(y)); }
          if (op[i] === 83 && r !== null && x.c.elem && !this.isA(r, x.c.elem)) { f.pc = i; this.fail('java/lang/ArrayStoreException', r.c.name); }
          x.a[y] = r; break;
        case 80: case 82:
          sp -= 2; r = s[sp]; y = s[--sp]; x = s[--sp];
          if (x === null) { f.pc = i; this.npe(); }
          if (y < 0 || y >= x.a.length) { f.pc = i; this.fail('java/lang/ArrayIndexOutOfBoundsException', String(y)); }
          x.a[y] = r; break;
        case 87: sp--; break;
        case 88: sp -= 2; break;
        case 89: s[sp] = s[sp - 1]; sp++; break;
        case 90: x = s[sp - 1]; s[sp] = x; s[sp - 1] = s[sp - 2]; s[sp - 2] = x; sp++; break;
        case 91: x = s[sp - 1]; s[sp] = x; s[sp - 1] = s[sp - 2]; s[sp - 2] = s[sp - 3]; s[sp - 3] = x; sp++; break;
        case 92: s[sp] = s[sp - 2]; s[sp + 1] = s[sp - 1]; sp += 2; break;
        case 93: x = s[sp - 2]; y = s[sp - 1]; s[sp + 1] = y; s[sp] = x; s[sp - 1] = s[sp - 3]; s[sp - 2] = y; s[sp - 3] = x; sp += 2; break;
        case 94: x = s[sp - 2]; y = s[sp - 1]; s[sp + 1] = y; s[sp] = x; s[sp - 1] = s[sp - 3]; s[sp - 2] = s[sp - 4]; s[sp - 3] = y; s[sp - 4] = x; sp += 2; break;
        case 95: x = s[sp - 1]; s[sp - 1] = s[sp - 2]; s[sp - 2] = x; break;

        case 96: sp--; s[sp - 1] = (s[sp - 1] + s[sp]) | 0; break;
        case 100: sp--; s[sp - 1] = (s[sp - 1] - s[sp]) | 0; break;
        case 104: sp--; s[sp - 1] = Math.imul(s[sp - 1], s[sp]); break;
        case 108: sp--; if (s[sp] === 0) { f.pc = i; this.fail('java/lang/ArithmeticException', '/ by zero'); } s[sp - 1] = (s[sp - 1] / s[sp]) | 0; break;
        case 112: sp--; if (s[sp] === 0) { f.pc = i; this.fail('java/lang/ArithmeticException', '/ by zero'); } s[sp - 1] = (s[sp - 1] % s[sp]) | 0; break;
        case 116: s[sp - 1] = -s[sp - 1] | 0; break;
        case 97: sp -= 2; s[sp - 2] = L(s[sp - 2] + s[sp]); break;
        case 101: sp -= 2; s[sp - 2] = L(s[sp - 2] - s[sp]); break;
        case 105: sp -= 2; s[sp - 2] = L(s[sp - 2] * s[sp]); break;
        case 109: sp -= 2; if (s[sp] === 0n) { f.pc = i; this.fail('java/lang/ArithmeticException', '/ by zero'); } s[sp - 2] = L(s[sp - 2] / s[sp]); break;
        case 113: sp -= 2; if (s[sp] === 0n) { f.pc = i; this.fail('java/lang/ArithmeticException', '/ by zero'); } s[sp - 2] = s[sp - 2] % s[sp]; break;
        case 117: s[sp - 2] = L(-s[sp - 2]); break;
        case 98: sp--; s[sp - 1] = Math.fround(s[sp - 1] + s[sp]); break;
        case 102: sp--; s[sp - 1] = Math.fround(s[sp - 1] - s[sp]); break;
        case 106: sp--; s[sp - 1] = Math.fround(s[sp - 1] * s[sp]); break;
        case 110: sp--; s[sp - 1] = Math.fround(s[sp - 1] / s[sp]); break;
        case 114: sp--; s[sp - 1] = Math.fround(s[sp - 1] % s[sp]); break;
        case 118: s[sp - 1] = -s[sp - 1]; break;
        case 99: sp -= 2; s[sp - 2] += s[sp]; break;
        case 103: sp -= 2; s[sp - 2] -= s[sp]; break;
        case 107: sp -= 2; s[sp - 2] *= s[sp]; break;
        case 111: sp -= 2; s[sp - 2] /= s[sp]; break;
        case 115: sp -= 2; s[sp - 2] %= s[sp]; break;
        case 119: s[sp - 2] = -s[sp - 2]; break;
        case 120: sp--; s[sp - 1] <<= s[sp]; break;
        case 122: sp--; s[sp - 1] >>= s[sp]; break;
        case 124: sp--; s[sp - 1] = (s[sp - 1] >>> s[sp]) | 0; break;
        case 121: sp--; s[sp - 2] = L(s[sp - 2] << BigInt(s[sp] & 63)); break;
        case 123: sp--; s[sp - 2] >>= BigInt(s[sp] & 63); break;
        case 125: sp--; s[sp - 2] = L(BigInt.asUintN(64, s[sp - 2]) >> BigInt(s[sp] & 63)); break;
        case 126: sp--; s[sp - 1] &= s[sp]; break;
        case 128: sp--; s[sp - 1] |= s[sp]; break;
        case 130: sp--; s[sp - 1] ^= s[sp]; break;
        case 127: sp -= 2; s[sp - 2] &= s[sp]; break;
        case 129: sp -= 2; s[sp - 2] |= s[sp]; break;
        case 131: sp -= 2; s[sp - 2] ^= s[sp]; break;
        case 132: l[a[i]] = (l[a[i]] + b[i]) | 0; break;

        case 133: s[sp - 1] = BigInt(s[sp - 1]); sp++; break; // i2l
        case 134: s[sp - 1] = Math.fround(s[sp - 1]); break;
        case 135: sp++; break; // i2d
        case 136: sp--; s[sp - 1] = Number(BigInt.asIntN(32, s[sp - 1])); break;
        case 137: sp--; s[sp - 1] = Math.fround(Number(s[sp - 1])); break;
        case 138: s[sp - 2] = Number(s[sp - 2]); break;
        case 139: s[sp - 1] = d2i(s[sp - 1]); break;
        case 140: s[sp - 1] = d2l(s[sp - 1]); sp++; break;
        case 141: sp++; break; // f2d
        case 142: sp--; s[sp - 1] = d2i(s[sp - 1]); break;
        case 143: s[sp - 2] = d2l(s[sp - 2]); break;
        case 144: sp--; s[sp - 1] = Math.fround(s[sp - 1]); break;
        case 145: s[sp - 1] = (s[sp - 1] << 24) >> 24; break;
        case 146: s[sp - 1] &= 0xffff; break;
        case 147: s[sp - 1] = (s[sp - 1] << 16) >> 16; break;
        case 148: sp -= 3; x = s[sp - 1]; y = s[sp + 1]; s[sp - 1] = x < y ? -1 : x > y ? 1 : 0; break;
        case 149: case 150: sp--; x = s[sp - 1]; y = s[sp]; s[sp - 1] = x < y ? -1 : x > y ? 1 : x === y ? 0 : op[i] === 149 ? -1 : 1; break;
        case 151: case 152: sp -= 3; x = s[sp - 1]; y = s[sp + 1]; s[sp - 1] = x < y ? -1 : x > y ? 1 : x === y ? 0 : op[i] === 151 ? -1 : 1; break;

        case 153: if (s[--sp] === 0) pc = a[i]; if (pc <= i) budget--; break;
        case 154: if (s[--sp] !== 0) pc = a[i]; if (pc <= i) budget--; break;
        case 155: if (s[--sp] < 0) pc = a[i]; if (pc <= i) budget--; break;
        case 156: if (s[--sp] >= 0) pc = a[i]; if (pc <= i) budget--; break;
        case 157: if (s[--sp] > 0) pc = a[i]; if (pc <= i) budget--; break;
        case 158: if (s[--sp] <= 0) pc = a[i]; if (pc <= i) budget--; break;
        case 159: case 165: sp -= 2; if (s[sp] === s[sp + 1]) pc = a[i]; if (pc <= i) budget--; break;
        case 160: case 166: sp -= 2; if (s[sp] !== s[sp + 1]) pc = a[i]; if (pc <= i) budget--; break;
        case 161: sp -= 2; if (s[sp] < s[sp + 1]) pc = a[i]; if (pc <= i) budget--; break;
        case 162: sp -= 2; if (s[sp] >= s[sp + 1]) pc = a[i]; if (pc <= i) budget--; break;
        case 163: sp -= 2; if (s[sp] > s[sp + 1]) pc = a[i]; if (pc <= i) budget--; break;
        case 164: sp -= 2; if (s[sp] <= s[sp + 1]) pc = a[i]; if (pc <= i) budget--; break;
        case 198: if (s[--sp] === null) pc = a[i]; if (pc <= i) budget--; break;
        case 199: if (s[--sp] !== null) pc = a[i]; if (pc <= i) budget--; break;
        case 167: pc = a[i]; if (pc <= i) budget--; break;
        case 168: s[sp++] = pc; pc = a[i]; budget--; break;
        case 169: pc = l[a[i]]; break;
        case 170: x = s[--sp] - b[i]; pc = x >= 0 && x < o[i].length ? o[i][x] : a[i]; if (pc <= i) budget--; break;
        case 171: pc = o[i].get(s[--sp]) ?? a[i]; if (pc <= i) budget--; break;

        case 172: case 173: case 174: case 175: case 176: case 177: { // *return
          const c = op[i];
          if (f.sync) { f.pc = i; x = f.sync; f.sync = null; this.unlock(x, t); }
          if (f.init) f.init.state = 2;
          const wide = c === 173 || c === 175, v = c === 177 ? undefined : s[wide ? sp - 2 : sp - 1];
          t.frames.pop();
          if (!t.frames.length) { this.finish(t); return; }
          f = t.frames.at(-1);
          if (!f.m.op) decode(f.m, f.m.c.cp); // an initialiser that was queued beneath this one
          ({ op, a, b, o } = f.m); s = f.s; l = f.l; sp = f.sp; pc = f.pc;
          if (c !== 177) { s[sp++] = v; if (wide) sp++; }
          break;
        }

        // ---- first execution of a constant-pool instruction: resolve, rewrite, retry ----
        case 178: case 179: case 180: case 181: {
          f.pc = i; f.sp = sp;
          const c = op[i], r2 = this.findField(f.m.c.cp, o[i]);
          if (c < 180) {
            if (!this.ready(r2.c, t)) { if (t.frames.at(-1) === f) { this.budget = 0; return; } pc = -1; break; }
            o[i] = r2.c.st; op[i] = (c === 178 ? Q.GETSTATIC : Q.PUTSTATIC) + (r2.wide ? 1 : 0);
          } else op[i] = (c === 180 ? Q.GETFIELD : Q.PUTFIELD) + (r2.wide ? 1 : 0);
          a[i] = r2.slot; pc = i; break;
        }
        case 182: case 183: case 184: case 185: {
          f.pc = i; f.sp = sp;
          const c = op[i], { cname, name, desc } = this.ref(f.m.c.cp, o[i]), k = this.load(cname);
          m = this.findMethod(k, name + desc);
          if (!m) this.fail('java/lang/NoSuchMethodError', `${cname.replace(/\//g, '.')}.${name}${desc}`);
          if (c === 184 && !this.ready(m.c, t)) { if (t.frames.at(-1) === f) { this.budget = 0; return; } pc = -1; break; }
          if (c === 183 && name !== '<init>' && k !== f.m.c && !(m.flags & 2) && f.m.c.supers.has(k.name)) m = this.findMethod(f.m.c.super, name + desc);
          o[i] = m; op[i] = c === 184 ? Q.INVSTATIC : c === 183 || m.flags & 2 || (m.flags & 16 && m.c.name !== 'java/lang/Object') ? Q.INVSPECIAL : Q.INVVIRTUAL;
          pc = i; break;
        }
        case 187: {
          f.pc = i; f.sp = sp;
          const c = this.load(f.m.c.cp[o[i].a]);
          if (c.flags & 0x600) this.fail('java/lang/InstantiationError', c.name);
          if (!this.ready(c, t)) { if (t.frames.at(-1) === f) { this.budget = 0; return; } pc = -1; break; }
          o[i] = c; op[i] = Q.NEW; pc = i; break;
        }
        case 189: f.pc = i; o[i] = this.arrayOf(this.load(f.m.c.cp[o[i].a])).name; op[i] = Q.ANEWARRAY; pc = i; break;
        case 192: case 193: f.pc = i; x = op[i]; o[i] = this.load(f.m.c.cp[o[i].a]); op[i] = x === 192 ? Q.CHECKCAST : Q.INSTANCEOF; pc = i; break;
        case 197: o[i] = f.m.c.cp[o[i].a]; op[i] = Q.MULTI; pc = i; break;

        case 217: /*GETSTATIC*/ s[sp++] = o[i][a[i]]; break;
        case 218: /*GETSTATIC2*/ s[sp] = o[i][a[i]]; sp += 2; break;
        case 219: /*PUTSTATIC*/ o[i][a[i]] = s[--sp]; break;
        case 220: /*PUTSTATIC2*/ sp -= 2; o[i][a[i]] = s[sp]; break;
        case 213: /*GETFIELD*/ x = s[sp - 1]; if (x === null) { f.pc = i; this.npe(); } s[sp - 1] = x.f[a[i]]; break;
        case 214: /*GETFIELD2*/ x = s[sp - 1]; if (x === null) { f.pc = i; this.npe(); } s[sp - 1] = x.f[a[i]]; sp++; break;
        case 215: /*PUTFIELD*/ sp -= 2; x = s[sp]; if (x === null) { f.pc = i; this.npe(); } x.f[a[i]] = s[sp + 1]; break;
        case 216: /*PUTFIELD2*/ sp -= 3; x = s[sp]; if (x === null) { f.pc = i; this.npe(); } x.f[a[i]] = s[sp + 1]; break;
        case 224: /*NEW*/ s[sp++] = new JObj(o[i], o[i].zero.slice()); break;
        case 188: f.pc = i; s[sp - 1] = this.array(NEWARRAY[a[i]], s[sp - 1]); break;
        case 225: /*ANEWARRAY*/ f.pc = i; s[sp - 1] = this.array(o[i], s[sp - 1]); break;
        case 228: /*MULTI*/ {
          f.pc = i; sp -= a[i]; const dims = s.slice(sp, sp + a[i]);
          for (const d of dims) if (d < 0) this.fail('java/lang/NegativeArraySizeException');
          s[sp++] = this.multi(o[i], dims, 0); break;
        }
        case 190: x = s[sp - 1]; if (x === null) { f.pc = i; this.npe(); } s[sp - 1] = x.a.length; break;
        case 191: f.pc = i; x = s[--sp]; if (x === null) this.npe(); throw new JavaThrow(x);
        case 226: /*CHECKCAST*/
          x = s[sp - 1];
          if (x !== null && x.c !== o[i] && !x.c.supers.has(o[i].name)) { f.pc = i; this.fail('java/lang/ClassCastException', x.c.name.replace(/\//g, '.')); }
          break;
        case 227: /*INSTANCEOF*/ x = s[sp - 1]; s[sp - 1] = x !== null && (x.c === o[i] || x.c.supers.has(o[i].name)) ? 1 : 0; break;
        case 194:
          x = s[sp - 1]; f.pc = i;
          if (x === null) this.npe();
          if (!this.tryLock(x, t)) { f.sp = sp; return; }
          sp--; break;
        case 195: f.pc = i; x = s[--sp]; if (x === null) this.npe(); this.unlock(x, t); break;

        case 223: /*INVVIRTUAL*/ case 222: /*INVSPECIAL*/ case 221: /*INVSTATIC*/ {
          m = o[i];
          const base = sp - m.na;
          if (op[i] !== Q.INVSTATIC) {
            x = s[base];
            if (x === null) { f.pc = i; this.npe(); }
            if (op[i] === Q.INVVIRTUAL) m = x.c.vt.get(m.key) ?? m;
          }
          f.pc = i;
          if (m.fn) {
            const v = m.fn.apply(this, s.slice(base, sp));
            sp = base;
            if (v === PARK) { f.sp = sp; f.pc = pc; return; }
            if (m.ret !== 'V') { s[sp++] = typeof v === 'boolean' ? +v : v; if (m.ret === 'J' || m.ret === 'D') sp++; }
            if (this.halted) { f.sp = sp; f.pc = pc; return; }
            if (t.frames.at(-1) !== f) { f.sp = sp; f.pc = pc; pc = -1; } // the native pushed a call
            budget--; break;
          }
          if (!m.bytes) this.fail(m.flags & 256 ? 'java/lang/UnsatisfiedLinkError' : 'java/lang/AbstractMethodError', `${m.c.name}.${m.key}`);
          let lock = null;
          if (m.isSync) { lock = m.isStatic ? this.classObj(m.c.name) : s[base]; if (!this.tryLock(lock, t)) { f.sp = sp; return; } }
          if (t.frames.length > 900) { if (lock) this.unlock(lock, t); this.fail('java/lang/StackOverflowError'); }
          const nf = new Frame(m);
          for (let k = 0; k < m.na; k++) nf.l[k] = s[base + k];
          nf.sync = lock; f.sp = base; f.pc = pc;
          t.frames.push(nf); f = nf;
          if (!m.op) decode(m, m.c.cp);
          ({ op, a, b, o } = m); s = f.s; l = f.l; sp = 0; pc = 0;
          budget--; break;
        }
        default: throw new Error(`Unknown opcode ${op[i]}`);
      }
      if (pc === -1) { // a class initialiser was pushed: switch to it
        f = t.frames.at(-1);
        if (!f.m.op) decode(f.m, f.m.c.cp);
        ({ op, a, b, o } = f.m); s = f.s; l = f.l; sp = f.sp; pc = f.pc;
      }
      if (budget < 0) { f.sp = sp; f.pc = pc; return; }
    }
  }
}
