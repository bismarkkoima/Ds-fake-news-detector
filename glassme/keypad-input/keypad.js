// Multi-touch Nokia keypad. Every pointer is tracked separately, so a direction can be held while other keys are pressed.
import { KEY, T9, KEYBOARD, naviKeys } from './keycodes.js';

const PHONE = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6.6 10.8a15 15 0 0 0 6.6 6.6l2.2-2.2a1 1 0 0 1 1-.25 11.4 11.4 0 0 0 3.6.57 1 1 0 0 1 1 1V20a1 1 0 0 1-1 1A17 17 0 0 1 3 4a1 1 0 0 1 1-1h3.5a1 1 0 0 1 1 1c0 1.25.2 2.45.57 3.57a1 1 0 0 1-.25 1z"/></svg>';
const chevron = (d) => `<svg class="chev ${d}" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 15l6-6 6 6"/></svg>`;

const MARKUP = `
  <button class="key soft lsk" data-code="${KEY.SOFT1}" aria-label="Left soft key"><i></i></button>
  <div class="navi" role="group" aria-label="Navigation pad">
    ${chevron('up')}${chevron('left')}${chevron('right')}${chevron('down')}
    <button class="sr" data-code="${KEY.UP}">Up</button><button class="sr" data-code="${KEY.DOWN}">Down</button>
    <button class="sr" data-code="${KEY.LEFT}">Left</button><button class="sr" data-code="${KEY.RIGHT}">Right</button>
    <button class="ok" data-code="${KEY.FIRE}">OK</button><span class="glow"></span>
  </div>
  <button class="key soft rsk" data-code="${KEY.SOFT2}" aria-label="Right soft key"><i></i></button>
  <button class="key call" data-code="${KEY.SEND}" aria-label="Call">${PHONE}</button>
  <button class="key end" data-code="${KEY.END}" aria-label="End: open the game menu">${PHONE}</button>
  <div class="t9">${T9.map(([code, digit, letters, name]) => `<button class="key num" data-code="${code}" aria-label="${name}"><b>${digit}</b><small>${letters}</small></button>`).join('')}</div>`;

export class Keypad {
  /**
   * @param root element to fill
   * @param on { key(code, down), end(), mute(), haptic(), cursorMove(dx, dy), cursorPress(down) }
   */
  constructor(root, on) {
    this.root = root; this.on = on; this.pointers = new Map(); this.count = new Map(); this.cursorMode = false;
    root.innerHTML = MARKUP;
    this.navi = root.querySelector('.navi'); this.glow = root.querySelector('.glow'); this.ok = root.querySelector('.ok');
    this.buttons = new Map([...root.querySelectorAll('[data-code]')].map((b) => [+b.dataset.code, b]));
    root.addEventListener('pointerdown', (e) => this.down(e));
    root.addEventListener('pointermove', (e) => this.move(e));
    for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) root.addEventListener(t, (e) => this.up(e));
    root.addEventListener('contextmenu', (e) => e.preventDefault());
    root.addEventListener('touchstart', (e) => e.preventDefault(), { passive: false }); // no zoom, scroll or text selection
    // Screen readers and keyboard activation arrive as clicks without a pointer.
    root.addEventListener('click', (e) => { const b = e.target.closest('[data-code]'); if (b && e.detail === 0) this.tap(+b.dataset.code); });
    this.onKeyboard = (e) => this.keyboard(e);
    addEventListener('keydown', this.onKeyboard); addEventListener('keyup', this.onKeyboard);
    this.onBlur = () => this.releaseAll();
    addEventListener('blur', this.onBlur);
  }
  destroy() {
    this.releaseAll();
    removeEventListener('keydown', this.onKeyboard); removeEventListener('keyup', this.onKeyboard); removeEventListener('blur', this.onBlur);
  }
  tap(code) { this.press(code); setTimeout(() => this.release(code), 90); }

  /** Keys are reference counted: two fingers on one key release it once. */
  press(code) {
    const n = this.count.get(code) ?? 0;
    this.count.set(code, n + 1);
    if (n) return;
    this.buttons.get(code)?.classList.add('on');
    if (code < 0 && code >= -4) this.navi.classList.add(`d${-code}`);
    if (code === KEY.END) { this.on.end(); return; }
    if (this.cursorMode && code >= -5 && code <= -1) { if (code === KEY.FIRE) this.on.cursorPress(true); else this.glide(); return; }
    this.on.key(code, true);
  }
  release(code) {
    const n = this.count.get(code) ?? 0;
    if (!n) return;
    if (n > 1) { this.count.set(code, n - 1); return; }
    this.count.delete(code);
    this.buttons.get(code)?.classList.remove('on');
    if (code < 0 && code >= -4) this.navi.classList.remove(`d${-code}`);
    if (code === KEY.END) return;
    if (this.cursorMode && code >= -5 && code <= -1) { if (code === KEY.FIRE) this.on.cursorPress(false); return; }
    this.on.key(code, false);
  }
  releaseAll() {
    for (const p of this.pointers.values()) clearTimeout(p.hold);
    this.pointers.clear();
    for (const code of [...this.count.keys()]) { this.count.set(code, 1); this.release(code); }
    this.glow.classList.remove('on');
  }
  setCursorMode(on) { this.releaseAll(); this.cursorMode = on; this.root.classList.toggle('cursor-mode', on); }

  /** Moves the cursor while a direction is held, accelerating over the first half second. */
  glide() {
    if (this.gliding) return;
    this.gliding = true;
    let last = performance.now(), speed = 50;
    const step = (t) => {
      const has = (c) => (this.count.has(c) ? 1 : 0), dx = has(KEY.RIGHT) - has(KEY.LEFT), dy = has(KEY.DOWN) - has(KEY.UP);
      if (!dx && !dy) { this.gliding = false; return; }
      const dt = Math.min(0.05, Math.max(0, t - last) / 1000); last = t;
      speed = Math.min(220, speed + 340 * dt);
      this.on.cursorMove(dx * speed * dt, dy * speed * dt);
      requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }

  naviAt(e) {
    const r = this.navi.getBoundingClientRect(), dx = (e.clientX - r.left - r.width / 2) / (r.width / 2), dy = (e.clientY - r.top - r.height / 2) / (r.height / 2);
    this.glow.style.setProperty('--gx', `${Math.max(-1, Math.min(1, dx)) * 50}%`); this.glow.style.setProperty('--gy', `${Math.max(-1, Math.min(1, dy)) * 50}%`);
    return naviKeys(dx, dy);
  }
  set(p, codes) {
    const fresh = codes.filter((c) => !p.codes.includes(c));
    for (const c of p.codes) if (!codes.includes(c)) this.release(c);
    p.codes = codes;
    for (const c of fresh) this.press(c);
    if (fresh.length) this.on.haptic();
  }
  down(e) {
    if (e.button) return;
    const button = e.target.closest('.key'), navi = !button && e.target.closest('.navi');
    if (!button && !navi) return;
    e.preventDefault();
    this.root.setPointerCapture(e.pointerId);
    const p = { codes: [], navi: !!navi, x: e.clientX, y: e.clientY, moved: false, trackpad: !!navi && this.cursorMode };
    this.pointers.set(e.pointerId, p);
    if (navi) { this.glow.classList.add('on'); this.set(p, this.naviAt(e)); } else {
      const code = +button.dataset.code;
      this.set(p, [code]);
      if (code === KEY.POUND) p.hold = setTimeout(() => this.on.mute(), 650);
    }
  }
  move(e) {
    const p = this.pointers.get(e.pointerId);
    if (!p) return;
    if (p.trackpad) { // in cursor mode a drag on the pad works like a trackpad
      const dx = e.clientX - p.x, dy = e.clientY - p.y;
      this.naviAt(e);
      if (!p.moved && Math.hypot(dx, dy) < 8) return;
      if (!p.moved) { p.moved = true; this.set(p, []); }
      this.on.cursorMove(dx, dy); p.x = e.clientX; p.y = e.clientY;
      return;
    }
    if (p.navi) { this.set(p, this.naviAt(e)); return; }
    // Sliding across the number grid presses each key it reaches.
    const b = document.elementFromPoint(e.clientX, e.clientY)?.closest?.('.num');
    if (b && this.root.contains(b) && p.codes[0] > 0 && +b.dataset.code !== p.codes[0]) { clearTimeout(p.hold); this.set(p, [+b.dataset.code]); }
  }
  up(e) {
    const p = this.pointers.get(e.pointerId);
    if (!p) return;
    this.pointers.delete(e.pointerId);
    clearTimeout(p.hold);
    for (const c of p.codes) this.release(c);
    if (p.navi) this.glow.classList.remove('on');
  }
  keyboard(e) {
    if (e.ctrlKey || e.metaKey || e.altKey || /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName) || document.querySelector('dialog[open]')) return;
    const down = e.type === 'keydown';
    if (e.code === 'Escape') { if (down && !e.repeat) this.on.end(); return; }
    const code = KEYBOARD[e.code];
    if (code === undefined || (e.code === 'Enter' && e.target.closest?.('button'))) return;
    e.preventDefault();
    if (e.repeat) return;
    if (down) this.press(code); else this.release(code);
  }
}
