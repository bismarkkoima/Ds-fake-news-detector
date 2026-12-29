// Runs MIDlets headlessly in Node with a fake host.
import { readFileSync } from 'node:fs';
import { Jar } from '../emulator-core/jar.js';
import { Machine } from '../emulator-core/machine.js';

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url));
export const runtime = new Jar(read('emulator-core/runtime.jar'));
const glyph = () => ({ w: 6, h: 12, a: new Uint8Array(72).fill(255) });

export function boot(jarPath, opts = {}) {
  const log = [], errors = [], audio = [];
  let frame = null, frames = 0, skew = 0;
  const host = {
    now: () => Date.now() + skew, perf: () => performance.now(), log: (s) => log.push(s), error: (m, t) => errors.push(`${m}\n${t}`), exit() {}, wake() {}, vibrate() {},
    present: (s) => { frame = s; frames++; }, font: () => ({ height: 12, baseline: 10, glyph }), rms() {}, audio: (a) => audio.push(a), edit: async () => 'typed', decodeImage: async () => { throw new Error('no decoder'); },
  };
  const m = new Machine({ runtime, jar: new Jar(read(jarPath)), host, width: 240, height: 320, fps: 1000, ...opts });
  return {
    m, log, errors, audio, frame: () => frame, frames: () => frames,
    async run(ms, until = () => false) {
      const end = Date.now() + ms;
      while (Date.now() < end && !until() && !m.halted) { const w = m.run(8); await new Promise((r) => setTimeout(r, Math.min(w, 5))); }
    },
  };
}
