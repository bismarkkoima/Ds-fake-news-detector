// A running MIDlet: the VM plus device state (input, RMS, audio, snapshots). Runs in a worker or in Node.
import { VM, JObj, JArr, JThread, Frame } from './vm.js';
import { natives } from './natives.js';
import { decodeText, parseManifest } from './jar.js';

const KEY_BIT = { '-1': 2, 50: 2, '-2': 64, 56: 64, '-3': 4, 52: 4, '-4': 32, 54: 32, '-5': 256, 53: 256, 49: 512, 51: 1024, 55: 2048, 57: 4096 };
const EV = { down: 0, up: 1, repeat: 2, ptrDown: 3, ptrUp: 4, ptrDrag: 5, paint: 6, pause: 8, resume: 9, mediaEnd: 10 };
const STATE_VERSION = 1;

export class Machine extends VM {
  /** @param o { runtime: Jar, jar: Jar, host, width, height, fps, rms: Map, props } */
  constructor(o) {
    super({ ...o, natives });
    this.width = o.width; this.height = o.height; this.fps = o.fps ?? 30;
    this.rms = o.rms ?? new Map(); this.players = new Map(); this.held = new Set();
    const mf = o.jar.get('META-INF/MANIFEST.MF');
    this.props = { ...(mf ? parseManifest(decodeText(mf)) : {}), ...o.props };
  }
  /** Starts MIDlet-<n>. */
  start(n = 1) {
    const cls = (this.props[`MIDlet-${n}`] ?? '').split(',').pop().trim();
    if (!cls) throw new Error(`This JAR has no MIDlet-${n} entry, so there is nothing to run.`);
    const host = this.load('javax/microedition/lcdui/Host');
    const thread = (name) => { const t = this.alloc(this.load('java/lang/Thread')); this.set(t, 'name', this.newStr(name)); this.set(t, 'priority', 5); return t; };
    const main = this.spawn(thread('main'), host.table.get('main(Ljava/lang/String;)V'));
    main.frames[0].l[0] = this.newStr(cls);
    this.spawn(thread('events'), host.table.get('loop()V'));
  }
  quit() { this.halted = true; this.host.exit(); }

  // ---- input ----
  post(type, a, b) {
    if (type === EV.ptrDrag) { const last = this.events.at(-1); if (last?.[0] === EV.ptrDrag) { last[1] = a; last[2] = b; return; } }
    if (type === EV.repeat && this.events.length > 4) return; // the game is behind: do not flood it
    const w = this.eventWaiter;
    if (w) {
      const t = this.threads.find((x) => x.id === w[0]);
      this.eventWaiter = null;
      if (t) { w[1].a[0] = a ?? 0; w[1].a[1] = b ?? 0; this.resolve(t, type); return; }
    }
    this.events.push([type, a, b]);
  }
  key(code, down) {
    if (down === this.held.has(code)) return;
    if (down) { this.held.add(code); this.keyLatch |= KEY_BIT[code] ?? 0; } else this.held.delete(code);
    this.keyBits = 0;
    for (const k of this.held) this.keyBits |= KEY_BIT[k] ?? 0;
    this.post(down ? EV.down : EV.up, code);
  }
  repeat() { for (const k of this.held) this.post(EV.repeat, k); }
  pointer(kind, x, y) { this.post(EV[kind], x | 0, y | 0); }
  mediaEnd(id) { const p = this.players.get(id); if (p) { p.playing = false; p.at = 0; } this.post(EV.mediaEnd, id); }
  lifecycle(resume) { this.post(resume ? EV.resume : EV.pause); }

  // ---- snapshots ----
  /** Captures the whole heap, every thread and all audio positions as a structured-cloneable object. */
  save() {
    if (this.hostCalls) throw new Error('Finish entering text first, then save.');
    const ids = new Map(), objs = [], queue = [];
    const ref = (v) => {
      if (v === null || typeof v !== 'object') return v;
      let i = ids.get(v);
      if (i === undefined) { i = objs.length; ids.set(v, i); objs.push(null); queue.push(v); }
      return { r: i };
    };
    const mon = (m) => (m && m.o ? { t: m.o.id, n: m.n } : null);
    const out = {
      version: STATE_VERSION, width: this.width, height: this.height, now: this.now(),
      classes: [...this.classes.values()].filter((c) => c.st).map((c) => ({ name: c.name, state: c.state, by: c.initBy, st: c.st.map(ref) })),
      interned: [...this.interned].map(([k, o]) => [k, ref(o).r]),
      classObjs: [...this.classObjs].map(([k, o]) => [k, ref(o).r]),
      threads: this.threads.filter((t) => t.state !== 3).map((t) => ({
        id: t.id, obj: ref(t.obj), state: t.state, wait: t.until - this.now(), on: ref(t.on), count: t.count, pending: ref(t.pending),
        frames: t.frames.map((f) => ({ c: f.m.c.name, m: f.m.key, pc: f.pc, l: f.l.map(ref), s: f.s.slice(0, f.sp).map(ref), sync: ref(f.sync), init: f.init?.name ?? null })),
      })),
      nextThread: this.nextThread, nextPlayer: this.nextPlayer ?? 0, nextHash: this.nextHash,
      events: this.events.filter((e) => e[0] >= EV.paint).map((e) => e.slice()),
      waiter: this.eventWaiter ? [this.eventWaiter[0], ref(this.eventWaiter[1])] : null,
      players: [...this.players.values()].map((p) => ({ ...p, at: p.at + (p.playing ? this.now() - p.since : 0) })),
    };
    while (queue.length) {
      const o = queue.pop(), i = ids.get(o), e = { c: o.c.name, m: mon(o.m) };
      if (o.h) e.h = o.h;
      if (o instanceof JArr) e.a = o.c.prim ? o.a.slice() : o.a.map(ref);
      else { e.f = o.f.map(ref); if (o.n !== null) e.n = o.n?.p ? { ...o.n, p: o.n.p.slice() } : o.n; }
      objs[i] = e;
    }
    out.objs = objs;
    return out;
  }
  /** Restores a snapshot into this freshly constructed machine. */
  restore(s) {
    if (s.version !== STATE_VERSION) throw new Error('This save state was made by an incompatible version.');
    for (const c of s.classes) this.load(c.name);
    this.interned.clear();
    const objs = s.objs.map((e) => {
      const c = this.load(e.c), o = e.a ? new JArr(c, c.prim ? e.a.slice() : null) : new JObj(c, null);
      if (e.h) o.h = e.h;
      if (e.n !== undefined) o.n = e.n?.p ? { ...e.n, p: e.n.p.slice() } : e.n;
      return o;
    });
    const un = (v) => (v !== null && typeof v === 'object' ? objs[v.r] : v);
    const threads = new Map();
    s.objs.forEach((e, i) => { if (e.f) objs[i].f = e.f.map(un); else if (!objs[i].a) objs[i].a = e.a.map(un); });
    for (const c of s.classes) { const k = this.classes.get(c.name); k.state = c.state; k.initBy = c.by; c.st.forEach((v, i) => { k.st[i] = un(v); }); }
    for (const [k, i] of s.interned) this.interned.set(k, objs[i]);
    this.classObjs = new Map(s.classObjs.map(([k, i]) => [k, objs[i]]));
    const now = this.host.now();
    this.offset = now - s.now;
    this.threads = s.threads.map((t) => {
      const n = new JThread(t.id, un(t.obj));
      n.state = t.state; n.until = t.wait === Infinity ? Infinity : this.now() + t.wait; n.on = un(t.on); n.count = t.count; n.pending = un(t.pending);
      n.frames = t.frames.map((f) => {
        const r = new Frame(this.classes.get(f.c).table.get(f.m));
        r.pc = f.pc; r.sp = f.s.length; r.sync = un(f.sync); r.init = f.init ? this.classes.get(f.init) : null;
        f.l.forEach((v, i) => { r.l[i] = un(v); }); f.s.forEach((v, i) => { r.s[i] = un(v); });
        return r;
      });
      threads.set(t.id, n);
      return n;
    });
    s.objs.forEach((e, i) => { if (e.m) objs[i].m = { o: threads.get(e.m.t) ?? null, n: e.m.n }; });
    Object.assign(this, { nextThread: s.nextThread, nextPlayer: s.nextPlayer, nextHash: s.nextHash, events: s.events.map((e) => e.slice()) });
    this.eventWaiter = s.waiter ? [s.waiter[0], un(s.waiter[1])] : null;
    for (const p of s.players) {
      const q = { ...p, since: this.now() };
      this.players.set(q.id, q);
      this.host.audio({ op: 'load', id: q.id, data: q.data, type: q.type });
      if (q.playing) this.host.audio({ op: 'play', id: q.id, loops: q.loops, at: q.at, level: q.level });
    }
    const screen = this.getStatic('javax/microedition/lcdui/Display', 'screen');
    if (screen) this.host.present(screen.n);
  }
}
