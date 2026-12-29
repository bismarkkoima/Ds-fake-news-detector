// Class-file parser and bytecode pre-decoder.

function readUtf(d, o, len) {
  let s = '';
  for (const end = o + len; o < end;) {
    const a = d[o++];
    if (a < 0x80) s += String.fromCharCode(a);
    else if ((a & 0xe0) === 0xc0) s += String.fromCharCode(((a & 0x1f) << 6) | (d[o++] & 0x3f));
    else { s += String.fromCharCode(((a & 0x0f) << 12) | ((d[o] & 0x3f) << 6) | (d[o + 1] & 0x3f)); o += 2; }
  }
  return s;
}

/** Number of stack slots used by a descriptor's arguments. */
export function argSlots(desc) {
  let n = 0, i = 1;
  while (desc[i] !== ')') {
    const c = desc[i];
    if (c === 'J' || c === 'D') n++;
    while (desc[i] === '[') i++;
    if (desc[i] === 'L') i = desc.indexOf(';', i);
    i++; n++;
  }
  return n;
}

export function parseClass(d) {
  const v = new DataView(d.buffer, d.byteOffset, d.byteLength);
  if (v.getUint32(0) !== 0xcafebabe) throw new Error('Not a class file');
  let p = 8;
  const u1 = () => d[p++], u2 = () => (p += 2, v.getUint16(p - 2)), u4 = () => (p += 4, v.getUint32(p - 4));
  const n = u2(), cp = new Array(n);
  for (let i = 1; i < n; i++) {
    const t = u1();
    switch (t) {
      case 1: { const len = u2(); cp[i] = readUtf(d, p, len); p += len; break; }
      case 3: cp[i] = { t, v: u4() | 0 }; break;
      case 4: cp[i] = { t, v: v.getFloat32(p) }; p += 4; break;
      case 5: cp[i++] = { t, v: v.getBigInt64(p) }; p += 8; break;
      case 6: cp[i++] = { t, v: v.getFloat64(p) }; p += 8; break;
      case 7: case 8: case 16: case 19: case 20: cp[i] = { t, a: u2() }; break;
      case 9: case 10: case 11: case 12: case 17: case 18: cp[i] = { t, a: u2(), b: u2() }; break;
      case 15: cp[i] = { t, a: u1(), b: u2() }; break;
      default: throw new Error(`Bad constant pool tag ${t}`);
    }
  }
  const cls = (i) => (i ? cp[cp[i].a] : null);
  const out = { cp, flags: u2(), name: cls(u2()), superName: cls(u2()), interfaces: [], fields: [], methods: [] };
  for (let i = u2(); i > 0; i--) out.interfaces.push(cls(u2()));
  for (const list of [out.fields, out.methods]) {
    for (let i = u2(); i > 0; i--) {
      const m = { flags: u2(), name: cp[u2()], desc: cp[u2()] };
      for (let a = u2(); a > 0; a--) {
        const name = cp[u2()], len = u4(), end = p + len;
        if (name === 'ConstantValue') m.constant = cp[u2()];
        else if (name === 'Code') {
          m.maxStack = u2(); m.maxLocals = u2();
          const cl = u4();
          m.bytes = d.subarray(p, p + cl); p += cl;
          m.handlers = [];
          for (let k = u2(); k > 0; k--) m.handlers.push({ start: u2(), end: u2(), pc: u2(), type: cls(u2()) });
        }
        p = end;
      }
      list.push(m);
    }
  }
  return out;
}

// Pseudo-opcodes used after decoding / resolution.
export const Q = {
  CONST: 210, CONST2: 211, LDC: 212, GETFIELD: 213, GETFIELD2: 214, PUTFIELD: 215, PUTFIELD2: 216,
  GETSTATIC: 217, GETSTATIC2: 218, PUTSTATIC: 219, PUTSTATIC2: 220, INVSTATIC: 221, INVSPECIAL: 222, INVVIRTUAL: 223,
  NEW: 224, ANEWARRAY: 225, CHECKCAST: 226, INSTANCEOF: 227, MULTI: 228,
};

/** Decodes bytecode into parallel arrays indexed by instruction, with branch targets as instruction indexes. */
export function decode(m, cp) {
  const d = m.bytes, v = new DataView(d.buffer, d.byteOffset, d.byteLength), index = new Int32Array(d.length + 1).fill(-1);
  const op = [], a = [], b = [], o = [], jumps = [];
  let p = 0;
  const s2 = (at) => v.getInt16(at);
  const constant = (i, wide) => {
    const c = cp[i];
    return c.t === 8 || c.t === 7 ? [Q.LDC, 0, 0, c] : [wide ? Q.CONST2 : Q.CONST, 0, 0, c.v];
  };
  while (p < d.length) {
    const at = p, c = d[p++];
    index[at] = op.length;
    let i = [c, 0, 0, null];
    if (c >= 2 && c <= 8) i = [Q.CONST, 0, 0, c - 3];
    else if (c === 9 || c === 10) i = [Q.CONST2, 0, 0, BigInt(c - 9)];
    else if (c >= 11 && c <= 13) i = [Q.CONST, 0, 0, c - 11];
    else if (c === 14 || c === 15) i = [Q.CONST2, 0, 0, c - 14];
    else if (c === 16) i = [Q.CONST, 0, 0, v.getInt8(p++)];
    else if (c === 17) { i = [Q.CONST, 0, 0, s2(p)]; p += 2; }
    else if (c === 18) i = constant(d[p++], false);
    else if (c === 19 || c === 20) { i = constant(v.getUint16(p), c === 20); p += 2; }
    else if (c >= 21 && c <= 25) i[1] = d[p++];
    else if (c >= 26 && c <= 45) i = [21 + ((c - 26) >> 2), (c - 26) & 3, 0, null];
    else if (c >= 54 && c <= 58) i[1] = d[p++];
    else if (c >= 59 && c <= 78) i = [54 + ((c - 59) >> 2), (c - 59) & 3, 0, null];
    else if (c === 132) { i[1] = d[p++]; i[2] = v.getInt8(p++); }
    else if ((c >= 153 && c <= 168) || c === 198 || c === 199) { i[1] = at + s2(p); p += 2; jumps.push(op.length); }
    else if (c === 169) i[1] = d[p++];
    else if (c === 170 || c === 171) {
      p = (p + 3) & ~3;
      const def = at + v.getInt32(p); p += 4;
      if (c === 170) {
        const lo = v.getInt32(p), hi = v.getInt32(p + 4); p += 8;
        const t = [];
        for (let k = lo; k <= hi; k++, p += 4) t.push(at + v.getInt32(p));
        i = [c, def, lo, t];
      } else {
        const map = new Map();
        for (let k = v.getInt32(p), q = (p += 4); k > 0; k--, q += 8) { map.set(v.getInt32(q), at + v.getInt32(q + 4)); p = q + 8; }
        i = [c, def, 0, map];
      }
      jumps.push(op.length);
    } else if ((c >= 178 && c <= 184) || c === 187 || c === 189 || c === 192 || c === 193) { i[3] = cp[v.getUint16(p)]; p += 2; }
    else if (c === 185) { i[3] = cp[v.getUint16(p)]; p += 4; }
    else if (c === 188) i[1] = d[p++];
    else if (c === 196) {
      const w = d[p++];
      i = [w, v.getUint16(p), 0, null]; p += 2;
      if (w === 132) { i[2] = s2(p); p += 2; }
    } else if (c === 197) { i[3] = cp[v.getUint16(p)]; i[1] = d[p + 2]; p += 3; }
    else if (c === 200 || c === 201) { i = [c - 33, at + v.getInt32(p), 0, null]; p += 4; jumps.push(op.length); }
    else if (c === 186) throw new Error('invokedynamic is not part of CLDC');
    op.push(i[0]); a.push(i[1]); b.push(i[2]); o.push(i[3]);
  }
  index[d.length] = op.length;
  for (const j of jumps) {
    a[j] = index[a[j]];
    if (op[j] === 170) o[j] = o[j].map((t) => index[t]);
    else if (op[j] === 171) for (const [k, t] of o[j]) o[j].set(k, index[t]);
  }
  m.op = Uint8Array.from(op); m.a = Int32Array.from(a); m.b = Int32Array.from(b); m.o = o;
  m.ex = m.handlers.map((h) => ({ start: index[h.start], end: index[h.end], pc: index[h.pc], type: h.type }));
}
