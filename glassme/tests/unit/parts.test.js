import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { deflateRawSync, deflateSync, crc32 } from 'node:zlib';
import { inflateRaw } from '../../emulator-core/inflate.js';
import { decodePng } from '../../emulator-core/png.js';
import { parseManifest } from '../../emulator-core/jar.js';
import { toSequence } from '../../emulator-core/sequence.js';
import { naviKeys, KEY, T9 } from '../../keypad-input/keycodes.js';
import { readGame, targetResolution, importFiles } from '../../library-storage/importer.js';

const demo = (n) => { const b = readFileSync(new URL(`../../demos/${n}.jar`, import.meta.url)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.length); };

test('inflate matches zlib for stored, fixed, and dynamic blocks', () => {
  const text = Buffer.from(Array.from({ length: 9000 }, (_, i) => `${(i * 7919) % 1009} `).join(''));
  for (const [data, opt] of [[text, {}], [text, { level: 0 }], [Buffer.from('hello hello hello'), { strategy: 4 }], [Buffer.alloc(0), {}]]) assert.deepEqual(Buffer.from(inflateRaw(deflateRawSync(data, opt))), data);
  assert.throws(() => inflateRaw(Uint8Array.of(5, 0)));
});

test('PNG: palette with transparency at 2 bits, and RGBA', () => {
  const chunk = (t, d) => { const b = Buffer.concat([Buffer.from(t), d]), l = Buffer.alloc(4), c = Buffer.alloc(4); l.writeUInt32BE(d.length); c.writeUInt32BE(crc32(b)); return Buffer.concat([l, b, c]); };
  const png = (w, h, depth, type, rows, extra = []) => { const i = Buffer.alloc(13); i.writeUInt32BE(w); i.writeUInt32BE(h, 4); i[8] = depth; i[9] = type; return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', i), ...extra, chunk('IDAT', deflateSync(Buffer.from(rows))), chunk('IEND', Buffer.alloc(0))]); };
  const a = decodePng(png(4, 1, 2, 3, [0, 0b00011011], [chunk('PLTE', Buffer.from([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12])), chunk('tRNS', Buffer.from([0, 128]))]));
  assert.deepEqual([...a.p].map((v) => (v >>> 0).toString(16)), ['10203', '80040506', 'ff070809', 'ff0a0b0c']);
  const b = decodePng(png(2, 1, 8, 6, [1, 10, 20, 30, 255, 5, 5, 5, 0]));
  assert.deepEqual([...b.p].map((v) => (v >>> 0).toString(16)), ['ff0a141e', 'ff0f1923']);
});

test('manifest continuation lines and resolution hints', () => {
  const m = parseManifest('MIDlet-Name: Long \r\n name\r\nMIDlet-1: A, /i.png, a.B\r\n');
  assert.equal(m['MIDlet-Name'], 'Long name');
  assert.equal(targetResolution({ 'Nokia-MIDlet-Original-Display-Size': '176,208' }), '176x208');
  assert.equal(targetResolution({}, 'Game_128x128_s40.jar'), '128x128');
  assert.equal(targetResolution({}, 'game.jar'), '240x320');
});

test('importer reads title, vendor, and icon; explains bad files', async () => {
  const g = readGame(demo('starhopper'), 'x.jar');
  assert.deepEqual([g.title, g.vendor, g.resolution], ['Star Hopper', 'GlassME', '240x320']);
  assert.equal(g.icon[1], 0x50);
  const file = (name, body) => ({ name, arrayBuffer: async () => body, text: async () => body });
  const r = await importFiles([file('a.jar', demo('keylab')), file('a.jad', 'MIDlet-Name: From JAD\n'), file('bad.jar', new ArrayBuffer(50)), file('lone.jad', 'x: y')]);
  assert.equal(r.games[0].title, 'From JAD');
  assert.equal(r.problems.length, 2);
});

test('navigation pad: centre, four directions, and diagonals', () => {
  assert.deepEqual(naviKeys(0.1, 0.1), [KEY.FIRE]);
  assert.deepEqual([naviKeys(0, -0.8), naviKeys(0, 0.8), naviKeys(-0.8, 0), naviKeys(0.8, 0)], [[KEY.UP], [KEY.DOWN], [KEY.LEFT], [KEY.RIGHT]]);
  assert.deepEqual(naviKeys(0.6, -0.6), [KEY.UP, KEY.RIGHT]);
  assert.deepEqual(T9.map((k) => k[0]), [49, 50, 51, 52, 53, 54, 55, 56, 57, 42, 48, 35]);
});

test('tone sequences and Nokia ringtones', () => {
  const s = toSequence(Uint8Array.from([-2, 1, -3, 30, -5, 0, 60, 8, -6, 0, -7, 0, -9, 2, 64, 16, -1, 8]), 'audio/x-tone-seq');
  assert.deepEqual(s.notes.map((n) => [n.n, +n.t.toFixed(3)]), [[60, 0], [64, 0.25], [64, 0.75]]);
  assert.equal(s.length, 1.5);
  // 0x02 0x4a 0x3a, basic song, no title, one pattern: tempo 125, scale 880, quarter A, quarter rest
  const bits = '00000010' + '01001010' + '0011101' + '001' + '0000' + '00000001' + '000' + '00' + '0000' + '00000100' + '10001110' + '01001' + '001' + '1010' + '010' + '00' + '001' + '0000' + '010' + '00';
  const d = Uint8Array.from(bits.padEnd(Math.ceil(bits.length / 8) * 8, '0').match(/.{8}/g), (b) => parseInt(b, 2));
  const o = toSequence(d, 'audio/x-nokia-ott');
  assert.equal(o.notes.length, 1);
  assert.equal(o.notes[0].n, 81);
  assert.ok(Math.abs(o.length - 0.96) < 0.01);
});
