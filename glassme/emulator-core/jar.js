import { inflateRaw } from './inflate.js';

const utf8 = new TextDecoder();

/** Read-only view of a .jar (zip) file. Entries are inflated on demand. */
export class Jar {
  constructor(buffer) {
    this.data = new Uint8Array(buffer);
    this.entries = new Map();
    const d = this.data, v = new DataView(d.buffer, d.byteOffset, d.byteLength);
    let e = d.length - 22;
    const min = Math.max(0, d.length - 65558);
    while (e >= min && v.getUint32(e, true) !== 0x06054b50) e--;
    if (e < min) throw new Error('This file is not a valid JAR.');
    let p = v.getUint32(e + 16, true);
    for (let i = v.getUint16(e + 10, true); i > 0 && p + 46 <= d.length; i--) {
      if (v.getUint32(p, true) !== 0x02014b50) break;
      const nl = v.getUint16(p + 28, true);
      const name = utf8.decode(d.subarray(p + 46, p + 46 + nl));
      const at = v.getUint32(p + 42, true);
      this.entries.set(name.replace(/^\/+/, ''), {
        method: v.getUint16(p + 10, true), csize: v.getUint32(p + 20, true), size: v.getUint32(p + 24, true), at,
      });
      p += 46 + nl + v.getUint16(p + 30, true) + v.getUint16(p + 32, true);
    }
    this.view = v;
  }

  /** @returns {Uint8Array|null} */
  get(name) {
    const e = this.entries.get(name);
    if (!e) return null;
    const start = e.at + 30 + this.view.getUint16(e.at + 26, true) + this.view.getUint16(e.at + 28, true);
    const raw = this.data.subarray(start, start + e.csize);
    if (e.method === 0) return raw.slice();
    if (e.method !== 8) throw new Error(`Unsupported JAR compression in ${name}`);
    return inflateRaw(raw, e.size);
  }
}

/** Parses MANIFEST.MF or .jad text ("Key: value", continuation lines start with a space). */
export function parseManifest(text) {
  const out = {};
  for (const line of text.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').replace(/\n /g, '').split('\n')) {
    const i = line.indexOf(':');
    if (i > 0) out[line.slice(0, i).trim()] = line.slice(i + 1).trim();
  }
  return out;
}

export const decodeText = (bytes) => utf8.decode(bytes);
