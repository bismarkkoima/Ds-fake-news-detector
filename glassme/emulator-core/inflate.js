// Synchronous raw-DEFLATE decoder. The VM needs it because Image.createImage() and
// getResourceAsStream() are synchronous, which DecompressionStream is not.
const LB = [3,4,5,6,7,8,9,10,11,13,15,17,19,23,27,31,35,43,51,59,67,83,99,115,131,163,195,227,258];
const LX = [0,0,0,0,0,0,0,0,1,1,1,1,2,2,2,2,3,3,3,3,4,4,4,4,5,5,5,5,0];
const DB = [1,2,3,4,5,7,9,13,17,25,33,49,65,97,129,193,257,385,513,769,1025,1537,2049,3073,4097,6145,8193,12289,16385,24577];
const DX = [0,0,0,0,1,1,2,2,3,3,4,4,5,5,6,6,7,7,8,8,9,9,10,10,11,11,12,12,13,13];
const ORDER = [16,17,18,0,8,7,9,6,10,5,11,4,12,3,13,2,14,1,15];

function huffman(lengths) {
  const count = new Uint16Array(16), offs = new Uint16Array(16), symbol = new Uint16Array(lengths.length);
  for (const l of lengths) count[l]++;
  count[0] = 0;
  for (let i = 1; i < 16; i++) offs[i] = offs[i - 1] + count[i - 1];
  lengths.forEach((l, i) => { if (l) symbol[offs[l]++] = i; });
  return { count, symbol };
}
let fixed;

export function inflateRaw(src, sizeHint = 0) {
  let out = new Uint8Array(sizeHint || src.length * 4 + 64), n = 0, pos = 0, bit = 0, nbits = 0;
  const need = (k) => {
    if (n + k <= out.length) return;
    const bigger = new Uint8Array(Math.max(out.length * 2, n + k));
    bigger.set(out); out = bigger;
  };
  const bits = (k) => {
    while (nbits < k) {
      if (pos >= src.length) throw new Error('Unexpected end of compressed data');
      bit |= src[pos++] << nbits; nbits += 8;
    }
    const v = bit & ((1 << k) - 1);
    bit >>>= k; nbits -= k;
    return v;
  };
  const decode = (h) => {
    let code = 0, first = 0, index = 0;
    for (let len = 1; len < 16; len++) {
      code |= bits(1);
      const c = h.count[len];
      if (code - c < first) return h.symbol[index + code - first];
      index += c; first = (first + c) << 1; code <<= 1;
    }
    throw new Error('Bad compressed data');
  };
  let last;
  do {
    last = bits(1);
    const type = bits(2);
    if (type === 0) {
      bit = nbits = 0;
      const len = src[pos] | src[pos + 1] << 8;
      pos += 4; need(len);
      out.set(src.subarray(pos, pos + len), n);
      pos += len; n += len;
      continue;
    }
    if (type === 3) throw new Error('Bad compressed block');
    let lit, dist;
    if (type === 1) {
      fixed ??= [
        huffman(Array.from({ length: 288 }, (_, i) => (i < 144 ? 8 : i < 256 ? 9 : i < 280 ? 7 : 8))),
        huffman(Array(30).fill(5)),
      ];
      [lit, dist] = fixed;
    } else {
      const nl = bits(5) + 257, nd = bits(5) + 1, nc = bits(4) + 4, cl = Array(19).fill(0), ls = [];
      for (let i = 0; i < nc; i++) cl[ORDER[i]] = bits(3);
      const ch = huffman(cl);
      while (ls.length < nl + nd) {
        const s = decode(ch);
        if (s < 16) ls.push(s);
        else {
          const v = s === 16 ? ls[ls.length - 1] : 0;
          let r = s === 16 ? 3 + bits(2) : s === 17 ? 3 + bits(3) : 11 + bits(7);
          while (r--) ls.push(v);
        }
      }
      lit = huffman(ls.slice(0, nl)); dist = huffman(ls.slice(nl, nl + nd));
    }
    for (;;) {
      const s = decode(lit);
      if (s < 256) { need(1); out[n++] = s; continue; }
      if (s === 256) break;
      const len = LB[s - 257] + bits(LX[s - 257]), d = decode(dist), back = DB[d] + bits(DX[d]);
      if (back > n) throw new Error('Bad compressed data');
      need(len);
      for (let i = 0; i < len; i++, n++) out[n] = out[n - back];
    }
  } while (!last);
  return out.length === n ? out : out.slice(0, n);
}
