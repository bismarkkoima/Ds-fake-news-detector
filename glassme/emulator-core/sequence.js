// Converts MIDI, MIDP tone sequences and Nokia ringtones to { notes: [{t, d, n, v, ch, p}], length } (seconds).

export function parseMidi(d) {
  const v = new DataView(d.buffer, d.byteOffset, d.byteLength), div = v.getUint16(12), ev = [];
  let p = 8 + v.getUint32(4), order = 0;
  while (p + 8 <= d.length) {
    const tag = v.getUint32(p), end = Math.min(d.length, p + 8 + v.getUint32(p + 4));
    p += 8;
    if (tag !== 0x4d54726b) { p = end; continue; }
    let t = 0, run = 0;
    const vlq = () => { let n = 0, b; do { b = d[p++]; n = (n << 7) | (b & 127); } while (b & 128 && p < end); return n; };
    while (p < end) {
      t += vlq();
      let s = d[p];
      if (s & 128) p++; else s = run;
      if (s === 0xff) { const type = d[p++], n = vlq(); if (type === 0x51) ev.push({ t, o: order++, tempo: (d[p] << 16) | (d[p + 1] << 8) | d[p + 2] }); if (type === 0x2f) ev.push({ t, o: order++ }); p += n; }
      else if (s >= 0xf0) p += vlq();
      else if (s >= 0x80) { run = s; const a = d[p++], b = (s & 0xe0) === 0xc0 ? 0 : d[p++]; ev.push({ t, o: order++, s: s >> 4, ch: s & 15, a, b }); }
      else break;
    }
    p = end;
  }
  ev.sort((x, y) => x.t - y.t || x.o - y.o);
  const notes = [], on = new Map(), prog = new Uint8Array(16), vol = new Float32Array(16).fill(0.8), exp = new Float32Array(16).fill(1);
  let time = 0, last = 0, spt = div & 0x8000 ? 1 / ((256 - (div >> 8)) * (div & 255)) : 0.5 / div;
  for (const e of ev) {
    time += (e.t - last) * spt; last = e.t;
    if (e.tempo && !(div & 0x8000)) spt = e.tempo / 1e6 / div;
    if (!e.s) continue;
    const key = e.ch * 128 + e.a;
    if (e.s === 9 && e.b > 0 || e.s === 8 || e.s === 9) { const n = on.get(key); if (n) { n.d = Math.max(0.02, time - n.t); on.delete(key); } }
    if (e.s === 9 && e.b > 0) { const n = { t: time, d: 0.1, n: e.a, v: (e.b / 127) * vol[e.ch] * exp[e.ch], ch: e.ch, p: prog[e.ch] }; notes.push(n); on.set(key, n); }
    else if (e.s === 12) prog[e.ch] = e.a;
    else if (e.s === 11 && e.a === 7) vol[e.ch] = e.b / 127;
    else if (e.s === 11 && e.a === 11) exp[e.ch] = e.b / 127;
  }
  for (const n of on.values()) n.d = Math.max(0.02, time - n.t);
  return { notes, length: time };
}

/** javax.microedition.media.control.ToneControl sequences. */
export function parseTones(d) {
  const b = new Int8Array(d.buffer, d.byteOffset, d.length), notes = [], blocks = new Map();
  let t = 0, bpm = 120, res = 64, vol = 1, budget = 20000;
  const play = (i, end) => {
    while (i < end && budget-- > 0) {
      const c = b[i], x = b[i + 1];
      if (c === -2) i += 2;
      else if (c === -3) { bpm = (x & 127) * 4 || 120; i += 2; }
      else if (c === -4) { res = x || 64; i += 2; }
      else if (c === -5) { let e = i + 2; while (e < b.length && !(b[e] === -6 && b[e + 1] === x)) e += 2; blocks.set(x, [i + 2, e]); i = e + 2; }
      else if (c === -6) i += 2;
      else if (c === -7) { const k = blocks.get(x); if (k) play(...k); i += 2; }
      else if (c === -8) { vol = x / 100; i += 2; }
      else {
        let times = 1;
        if (c === -9) { times = x; i += 2; }
        const n = b[i], len = ((b[i + 1] & 127) * 240) / (res * bpm);
        while (times-- > 0) { if (n >= 0) notes.push({ t, d: len * 0.95, n, v: vol * 0.7, ch: 0, p: 80 }); t += len; }
        i += 2;
      }
    }
  };
  play(0, b.length);
  return { notes, length: t };
}

const BPM = [25,28,31,35,40,45,50,56,63,70,80,90,100,112,125,140,160,180,200,225,250,285,320,355,400,450,500,565,635,715,800,900];
/** Nokia Smart Messaging ringtone (com.nokia.mid.sound FORMAT_TONE). */
export function parseOtt(d) {
  let pos = 8;
  const bits = (n) => { let v = 0; while (n--) { v = (v << 1) | ((d[pos >> 3] >> (7 - (pos & 7))) & 1); pos++; } return v; };
  const notes = [], patterns = new Map();
  let t = 0, bpm = 63, octave = 1, vol = 0.7, style = 0;
  if (bits(7) !== 0x25) return { notes, length: 0 };
  bits(1);
  if (bits(7) !== 0x1d) return { notes, length: 0 };
  if (bits(3) === 1) { const title = bits(4); pos += title * 8; }
  for (let count = bits(8); count > 0 && pos >> 3 < d.length; count--) {
    bits(3);
    const id = bits(2), loop = Math.min(bits(4), 14), len = bits(8), start = pos;
    if (len) patterns.set(id, [pos, len]);
    const [from, n] = patterns.get(id) ?? [pos, 0];
    let after = start;
    for (let k = 0; k <= loop; k++) {
      pos = from;
      for (let i = 0; i < n && pos >> 3 < d.length; i++) {
        const c = bits(3);
        if (c === 1) {
          const note = bits(4), dur = bits(3), spec = bits(2);
          const s = (240 / bpm / (1 << dur)) * [1, 1.5, 1.75, 2 / 3][spec];
          if (note) notes.push({ t, d: s * [0.92, 1, 0.5][style] || s, n: 59 + note + octave * 12, v: vol, ch: 0, p: 80 });
          t += s;
        } else if (c === 2) octave = bits(2);
        else if (c === 3) style = bits(2) % 3;
        else if (c === 4) bpm = BPM[bits(5)];
        else if (c === 5) vol = bits(4) / 15;
        else return { notes, length: t };
      }
      if (len) after = pos;
    }
    pos = after;
  }
  return { notes, length: t };
}

/** Picks a parser from the data itself; games often pass a wrong content type. Returns null for sampled audio. */
export function toSequence(d, type) {
  if (type === 'audio/x-nokia-beep') {
    const freq = (d[0] << 8) | d[1], len = ((d[2] << 24) | (d[3] << 16) | (d[4] << 8) | d[5]) / 1000;
    return { notes: [{ t: 0, d: len, n: 69 + 12 * Math.log2(freq / 440), v: 0.6, ch: 0, p: 80 }], length: len };
  }
  if (type === 'audio/x-nokia-ott') return parseOtt(d);
  if (type === 'audio/x-tone-seq') return parseTones(d);
  if (d.length > 14 && d[0] === 0x4d && d[1] === 0x54 && d[2] === 0x68 && d[3] === 0x64) return parseMidi(d);
  return null;
}
