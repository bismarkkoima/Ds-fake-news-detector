// Web Audio back end: a small General MIDI-style synthesiser plus sampled playback.
import { toSequence } from './sequence.js';

const AHEAD = 0.25, TICK = 60; // schedule 250 ms ahead, topped up every 60 ms
// Harmonic recipe and envelope [attack, decay, sustain, release] per GM family (program >> 3).
const FAMILY = [
  [[1, .5, .25, .12, .06], [.003, 1.2, .15, .15]], [[1, 0, .5, 0, .3], [.002, .8, .05, .2]], [[1, .8, .6, .4, .2], [.01, .1, .9, .05]], [[1, .6, .45, .2, .15, .1], [.003, .7, .1, .1]],
  [[1, .7, .3, .15], [.004, .6, .4, .06]], [[1, .5, .33, .25, .2, .16], [.06, .2, .8, .15]], [[1, .5, .33, .25, .2], [.08, .2, .8, .2]], [[1, .8, .7, .5, .35, .2], [.02, .15, .75, .08]],
  [[1, .3, .6, .2, .4], [.02, .1, .8, .08]], [[1, .15, .05], [.03, .1, .85, .1]], [[1, 0, .33, 0, .2, 0, .14, 0, .11], [.004, .1, .7, .05]], [[1, .4, .3, .2], [.15, .3, .8, .3]],
  [[1, .3, .4, .1, .2], [.05, .5, .5, .4]], [[1, .6, .5, .3, .3], [.003, .5, .15, .1]], [[1, 0, .4, 0, 0, .3], [.002, .35, 0, .1]], [[1, .9, .8, .7, .6], [.01, .4, .3, .2]],
];

export class AudioOut {
  constructor({ onEnd = () => {}, onNotice = () => {} } = {}) {
    this.onEnd = onEnd; this.onNotice = onNotice;
    this.players = new Map(); this.volume = 0.8; this.ctx = null; this.waves = []; this.noise = null; this.paused = false;
  }
  /** Must first be called from a user gesture on mobile browsers. */
  unlock() {
    if (!this.ctx) {
      const C = globalThis.AudioContext ?? globalThis.webkitAudioContext;
      if (!C) return;
      this.ctx = new C({ latencyHint: 'interactive' });
      this.master = this.ctx.createGain(); this.master.gain.value = this.volume;
      const limiter = this.ctx.createDynamicsCompressor();
      this.master.connect(limiter).connect(this.ctx.destination);
      this.waves = FAMILY.map(([h]) => this.ctx.createPeriodicWave(new Float32Array(h.length + 1), Float32Array.from([0, ...h])));
      this.noise = this.ctx.createBuffer(1, this.ctx.sampleRate / 2, this.ctx.sampleRate);
      const d = this.noise.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    }
    if (this.ctx.state !== 'running' && !this.paused) this.ctx.resume().catch(() => {});
  }
  setVolume(v) { this.volume = v; if (this.ctx) this.master.gain.setTargetAtTime(v, this.ctx.currentTime, 0.02); }
  pause() { this.paused = true; this.ctx?.suspend(); }
  resume() { this.paused = false; if (this.ctx) this.ctx.resume().catch(() => {}); }
  close() { for (const id of [...this.players.keys()]) this.command({ op: 'free', id }); this.ctx?.close(); this.ctx = null; }

  command(c) {
    this.unlock();
    if (!this.ctx) return;
    if (c.op === 'tone') return this.voice({ n: c.note, v: (c.vol / 100) * 0.7, d: c.ms / 1000, ch: 0, p: 80 }, this.ctx.currentTime, this.master);
    let p = this.players.get(c.id);
    if (c.op === 'load') {
      p = { id: c.id, seq: null, buffer: null, token: 0, level: 100, out: this.ctx.createGain(), timer: 0, src: null };
      p.out.connect(this.master);
      try { p.seq = toSequence(c.data, c.type); } catch { p.seq = { notes: [], length: 0 }; }
      if (!p.seq) p.loading = this.decode(p, c.data);
      this.players.set(c.id, p);
    } else if (!p) return;
    else if (c.op === 'play') this.play(p, c);
    else if (c.op === 'stop') this.stop(p);
    else if (c.op === 'level') { p.level = c.level; p.out.gain.setTargetAtTime(c.level / 100, this.ctx.currentTime, 0.01); }
    else if (c.op === 'free') { this.stop(p); p.out.disconnect(); this.players.delete(c.id); }
  }
  async decode(p, data) {
    if (data[0] === 0x23 && data[1] === 0x21 && data[2] === 0x41) { this.onNotice('This game uses AMR audio, which browsers cannot decode. Those sounds are silent.'); p.silent = (data.length / 32) * 0.02; return; }
    try { p.buffer = await this.ctx.decodeAudioData(data.slice().buffer); } catch { p.silent = 0.5; if (data.length) this.onNotice('A sound in this game uses a format the browser cannot decode.'); }
  }
  stop(p) {
    p.token++; clearInterval(p.timer); clearTimeout(p.timer);
    if (p.src) { p.src.onended = null; try { p.src.stop(); } catch { /* never started */ } p.src = null; }
    // Cut notes already scheduled on the old output.
    const old = p.out, t = this.ctx.currentTime;
    old.gain.cancelScheduledValues(t); old.gain.setTargetAtTime(0, t, 0.008);
    setTimeout(() => old.disconnect(), 80);
    p.out = this.ctx.createGain(); p.out.gain.value = p.level / 100; p.out.connect(this.master);
  }
  async play(p, { loops, at = 0, level = p.level }) {
    p.level = level;
    this.stop(p);
    const token = p.token;
    if (p.loading) { await p.loading; if (token !== p.token) return; }
    at /= 1000;
    if (p.buffer) {
      const s = (p.src = this.ctx.createBufferSource()), len = p.buffer.duration;
      s.buffer = p.buffer; s.loop = loops !== 1; s.connect(p.out);
      s.onended = () => { if (token === p.token) this.onEnd(p.id); };
      s.start(0, at % len);
      if (loops > 1) s.stop(this.ctx.currentTime + Math.max(0, len * loops - at));
      return;
    }
    const seq = p.seq ?? { notes: [], length: p.silent ?? 0 };
    if (seq.length < 0.01) { p.timer = setTimeout(() => this.onEnd(p.id), 20); return; }
    let loop = Math.floor(at / seq.length), i = seq.notes.findIndex((n) => n.t >= at % seq.length);
    if (i < 0) i = seq.notes.length;
    const origin = this.ctx.currentTime + 0.01 - at;
    const pump = () => {
      const until = this.ctx.currentTime + AHEAD;
      for (;;) {
        const base = origin + loop * seq.length;
        for (; i < seq.notes.length && base + seq.notes[i].t < until; i++) this.voice(seq.notes[i], base + seq.notes[i].t, p.out);
        if (i < seq.notes.length || base + seq.length >= until) break;
        if (loops > 0 && loop + 1 >= loops) {
          if (this.ctx.currentTime >= base + seq.length - 0.02) { clearInterval(p.timer); this.onEnd(p.id); }
          break;
        }
        loop++; i = 0;
      }
    };
    p.timer = setInterval(pump, TICK);
    pump();
  }
  voice(n, t, out) {
    const { ctx } = this, g = ctx.createGain(), v = Math.min(1, n.v) * 0.3;
    t = Math.max(t, ctx.currentTime);
    g.connect(out);
    if (n.ch === 9) return this.drum(n.n, v * 1.6, t, g);
    const f = n.p >> 3, [a, d, s, r] = FAMILY[f][1], o = ctx.createOscillator(), end = t + Math.max(n.d, a + 0.01);
    o.setPeriodicWave(this.waves[f]);
    o.frequency.value = 440 * 2 ** ((n.n - 69) / 12);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v, t + a); g.gain.setTargetAtTime(v * s, t + a, d / 3); g.gain.setTargetAtTime(0, end, r / 3);
    o.connect(g); o.start(t); o.stop(end + r * 2);
    o.onended = () => g.disconnect();
  }
  drum(n, v, t, g) {
    const { ctx } = this, kick = n < 37, tom = [41, 43, 45, 47, 48, 50].includes(n), len = kick ? 0.18 : tom ? 0.25 : n >= 49 && n !== 54 ? 0.6 : n === 46 ? 0.3 : n === 42 || n === 44 ? 0.05 : 0.16;
    g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(0.001, t + len);
    let s;
    if (kick || tom) {
      s = ctx.createOscillator(); const f = kick ? 130 : 90 + (n - 41) * 14;
      s.frequency.setValueAtTime(f, t); s.frequency.exponentialRampToValueAtTime(f / 3, t + len); s.connect(g);
    } else {
      s = ctx.createBufferSource(); s.buffer = this.noise; s.loop = true;
      const h = ctx.createBiquadFilter(); h.type = 'highpass'; h.frequency.value = n < 41 ? 900 : 6000; s.connect(h).connect(g);
    }
    s.start(t); s.stop(t + len); s.onended = () => g.disconnect();
  }
}
