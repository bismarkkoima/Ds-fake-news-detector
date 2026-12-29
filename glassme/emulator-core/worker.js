// Hosts a Machine off the main thread, so a busy game never blocks the keypad or the UI.
import { Jar } from './jar.js';
import { Machine } from './machine.js';

let m = null, frozen = false, timer = 0, repeat = 0, rmsTimer = 0, inFlight = 0, waiting = null, frames = 0, edits = new Map(), nextEdit = 1;
const fonts = new Map(), chan = new MessageChannel();
const send = (type, data, transfer) => postMessage({ type, ...data }, transfer);

function font(face, style, size) {
  const key = `${face},${style & 3},${size}`;
  let f = fonts.get(key);
  if (f) return f;
  const min = Math.min(m.width, m.height), px = Math.max(9, Math.round(min * 0.054)) + (size === 0 ? 2 : size === 16 ? 5 : 0), height = Math.round(px * 1.22), baseline = Math.round(px * 0.98);
  const cv = new OffscreenCanvas(px * 3, height), c = cv.getContext('2d', { willReadFrequently: true });
  const css = `${style & 2 ? 'italic ' : ''}${style & 1 ? '700 ' : '500 '}${px}px ${face === 32 ? 'ui-monospace, Menlo, monospace' : 'Arial, Roboto, "Noto Sans", sans-serif'}`;
  const cache = new Map();
  f = { height, baseline, glyph(ch) {
    let g = cache.get(ch);
    if (g) return g;
    c.font = css;
    const w = ch < ' ' ? 0 : Math.max(1, Math.round(c.measureText(ch).width));
    const a = new Uint8Array(w * height);
    if (w && ch !== ' ') {
      c.clearRect(0, 0, cv.width, height); c.textBaseline = 'alphabetic'; c.fillStyle = '#fff'; c.fillText(ch, 0, baseline);
      const d = c.getImageData(0, 0, w, height).data;
      for (let i = 0; i < a.length; i++) a[i] = Math.min(255, d[i * 4 + 3] * 1.25); // small sizes read better slightly heavier
    }
    cache.set(ch, (g = { w, h: height, a }));
    return g;
  } };
  fonts.set(key, f);
  return f;
}

function push(s) {
  const out = new Uint32Array(s.w * s.h), p = s.p;
  for (let i = 0; i < out.length; i++) { const c = p[i]; out[i] = 0xff000000 | ((c & 255) << 16) | (c & 0xff00) | ((c >> 16) & 255); }
  inFlight++;
  send('frame', { w: s.w, h: s.h, buffer: out.buffer }, [out.buffer]);
}
const flushRms = () => { clearTimeout(rmsTimer); rmsTimer = 0; send('rms', { rms: m.rms }); };

const host = {
  now: () => Date.now(), perf: () => performance.now(), font,
  log: (text) => send('log', { text }),
  error: (message, trace) => send('error', { message, trace }),
  exit() { if (rmsTimer) flushRms(); send('exit'); },
  wake: () => schedule(0),
  vibrate: (ms) => send('vibrate', { ms }),
  audio: (command) => send('audio', { command }),
  rms() { rmsTimer ||= setTimeout(flushRms, 150); },
  // At most two frames are queued to the page; newer frames replace older unsent ones.
  present(s) { frames++; if (inFlight < 2) push(s); else waiting = s; },
  edit: (request) => new Promise((resolve) => { edits.set(nextEdit, resolve); send('edit', { id: nextEdit++, request }); }),
  async decodeImage(bytes) {
    const b = await createImageBitmap(new Blob([bytes])), c = new OffscreenCanvas(b.width, b.height).getContext('2d');
    c.drawImage(b, 0, 0);
    const d = c.getImageData(0, 0, b.width, b.height).data, p = new Int32Array(b.width * b.height);
    for (let i = 0; i < p.length; i++) p[i] = (d[i * 4 + 3] << 24) | (d[i * 4] << 16) | (d[i * 4 + 1] << 8) | d[i * 4 + 2];
    return { w: b.width, h: b.height, p, alpha: true };
  },
};

function schedule(ms) {
  clearTimeout(timer);
  if (ms < 1) chan.port2.postMessage(0); else if (ms !== Infinity) timer = setTimeout(tick, ms);
}
let queued = false;
function tick() {
  queued = false;
  if (!m || frozen || m.halted) return;
  try { schedule(m.run(10)); } catch (e) { m.halted = true; send('crash', { message: e.message, trace: e.stack }); }
}
chan.port1.onmessage = () => { if (!queued) { queued = true; tick(); } };

setInterval(() => { if (m && !frozen) send('stats', { fps: frames }); frames = 0; }, 1000);

const handlers = {
  init(d) {
    m = new Machine({ runtime: new Jar(d.runtime), jar: new Jar(d.jar), host, width: d.width, height: d.height, fps: d.fps, rms: d.rms, props: d.props });
    if (d.state) { m.restore(d.state); m.lifecycle(true); } // snapshots are taken while paused
    else m.start(d.midlet ?? 1);
    send('ready');
    schedule(0);
  },
  key({ code, down }) {
    m.key(code, down); clearTimeout(repeat);
    if (m.held.size) { const again = () => { if (!frozen) { m.repeat(); schedule(0); } repeat = setTimeout(again, 90); }; repeat = setTimeout(again, 420); }
    schedule(0);
  },
  pointer({ kind, x, y }) { m.pointer(kind, x, y); schedule(0); },
  shown() { inFlight--; if (waiting) { const s = waiting; waiting = null; push(s); } },
  fps({ fps }) { m.fps = fps; },
  mediaEnd({ id }) { m.mediaEnd(id); schedule(0); },
  edited({ id, text }) { edits.get(id)?.(text); edits.delete(id); },
  pause() {
    if (frozen) return;
    for (const k of [...m.held]) m.key(k, false);
    clearTimeout(repeat);
    m.lifecycle(false);
    schedule(0);
    // Give the game a moment to react to hideNotify before time stops.
    setTimeout(() => { frozen = true; m.setPaused(true); if (rmsTimer) flushRms(); send('paused'); }, 60);
  },
  resume() { frozen = false; m.setPaused(false); m.lifecycle(true); schedule(0); },
  save({ id }) {
    if (rmsTimer) flushRms();
    try { send('saved', { id, state: m.save() }); } catch (e) { send('saved', { id, error: e.message }); }
  },
};
onmessage = ({ data }) => {
  if (!m && data.type !== 'init') return;
  try { handlers[data.type]?.(data); } catch (e) { send('crash', { message: e.message, trace: e.stack }); }
};
