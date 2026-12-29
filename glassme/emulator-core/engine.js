// Public engine API for the page. The UI only talks to this class.
import { AudioOut } from './audio.js';

let runtime;
const loadRuntime = () => (runtime ??= fetch(new URL('./runtime.jar', import.meta.url)).then((r) => {
  if (!r.ok) throw new Error('Could not load the Java runtime.');
  return r.arrayBuffer();
}).catch((e) => { runtime = null; throw e; }));

/**
 * One running MIDlet. Callbacks in `on`: ready, frame, stats(fps), rms(map), vibrate(ms), edit(request) -> Promise<string|null>,
 * log(text), notice(text), error(message, trace), crash(message, trace), exit.
 */
export class Engine {
  constructor(canvas, on = {}) {
    this.canvas = canvas; this.on = on; this.saves = new Map(); this.nextSave = 1; this.audioOn = true;
    this.audio = new AudioOut({ onEnd: (id) => this.post('mediaEnd', { id }), onNotice: (t) => on.notice?.(t) });
  }
  async start({ jar, width, height, fps = 30, rms, props, state = null }) {
    const rt = await loadRuntime();
    if (this.stopped) return;
    this.width = this.canvas.width = width; this.height = this.canvas.height = height;
    this.ctx = this.canvas.getContext('2d', { alpha: false });
    this.worker = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
    this.worker.onmessage = ({ data }) => this.receive(data);
    this.worker.onerror = (e) => { e.preventDefault(); this.on.crash?.(e.message || 'The emulator could not start.', ''); };
    this.post('init', { runtime: rt, jar, width, height, fps, rms, props, state });
  }
  post(type, data = {}) { this.worker?.postMessage({ type, ...data }); }
  receive(d) {
    const { on } = this;
    switch (d.type) {
      case 'frame':
        this.ctx.putImageData(new ImageData(new Uint8ClampedArray(d.buffer), d.w, d.h), 0, 0);
        requestAnimationFrame(() => this.post('shown'));
        on.frame?.(); break;
      case 'audio': this.audio.command(d.command); break;
      case 'edit': Promise.resolve(on.edit?.(d.request) ?? null).then((text) => this.post('edited', { id: d.id, text })); break;
      case 'saved': { const s = this.saves.get(d.id); this.saves.delete(d.id); if (d.error) s?.reject(new Error(d.error)); else s?.resolve(d.state); break; }
      case 'stats': on.stats?.(d.fps); break;
      case 'rms': on.rms?.(d.rms); break;
      case 'vibrate': on.vibrate?.(d.ms); break;
      case 'error': case 'crash': on[d.type]?.(d.message, d.trace); break;
      case 'log': on.log?.(d.text); break;
      default: on[d.type]?.();
    }
  }
  key(code, down) { this.audio.unlock(); this.post('key', { code, down }); }
  pointer(kind, x, y) { this.post('pointer', { kind, x, y }); }
  setFps(fps) { this.post('fps', { fps }); }
  setVolume(v) { this.audio.setVolume(v); }
  pause() { if (this.paused) return; this.paused = true; this.audio.pause(); this.post('pause'); }
  resume() { if (!this.paused) return; this.paused = false; this.audio.resume(); this.post('resume'); }
  /** Resolves with a structured-cloneable snapshot of the running game. */
  save() { return new Promise((resolve, reject) => { const id = this.nextSave++; this.saves.set(id, { resolve, reject }); this.post('save', { id }); }); }
  stop() { this.stopped = true; this.worker?.terminate(); this.worker = null; this.audio.close(); }
}
