import { Engine } from '../emulator-core/engine.js';
import { Keypad } from '../keypad-input/keypad.js';
import { Cursor } from '../keypad-input/cursor.js';
import { importFiles, readGame, gameId, RESOLUTIONS } from '../library-storage/importer.js';
import * as db from '../library-storage/db.js';

const $ = (id) => document.getElementById(id), root = document.documentElement, dark = matchMedia('(prefers-color-scheme: dark)');
const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };
const DEFAULTS = { fps: 30, scale: 'fit', volume: 80, sound: true, opacity: 100, haptics: true, theme: 'auto' };
let settings = { ...DEFAULTS }, run = null; // run = { game, engine, keypad, cursor }

// ---- feedback ----
let toastTimer;
function toast(text, ms = 2600) { $('toast').textContent = text; $('toast').hidden = false; clearTimeout(toastTimer); toastTimer = setTimeout(() => { $('toast').hidden = true; }, ms); }
const haptic = () => { if (settings.haptics) navigator.vibrate?.(12); };

/** In-page replacement for confirm()/prompt(). Resolves to the text, true, or null when cancelled. */
function ask({ title, text = '', input = null, ok = 'OK', danger = false, max = 0, mode = 'text' }) {
  const d = $('prompt'), i = $('prompt-input');
  $('prompt-title').textContent = title; $('prompt-text').textContent = text; $('prompt-text').hidden = !text;
  i.hidden = input === null; i.value = input ?? ''; i.inputMode = mode; i.maxLength = max || 5000;
  $('prompt-ok').textContent = ok; $('prompt-ok').className = `btn ${danger ? 'danger' : 'primary'}`;
  d.returnValue = 'cancel'; d.showModal();
  if (input !== null) i.focus();
  return new Promise((resolve) => d.addEventListener('close', () => resolve(d.returnValue === 'ok' ? (input === null ? true : i.value) : null), { once: true }));
}
// Enter inside the form would trigger its first button, which is Cancel.
$('prompt-input').addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); $('prompt').close('ok'); } });

// ---- settings ----
function applySettings() {
  const t = settings.theme === 'auto' ? root.dataset.theme || (dark.matches ? 'dark' : 'light') : settings.theme;
  root.dataset.look = t;
  document.querySelector('meta[name=theme-color]').content = t === 'dark' ? '#0b1220' : '#cfdbea';
  root.style.setProperty('--deck', settings.opacity / 100);
  $('stage').classList.toggle('sharp', settings.scale !== 'smooth');
  run?.engine.setFps(settings.fps);
  run?.engine.setVolume(settings.sound ? settings.volume / 100 : 0);
  layout();
}
function change(key, value) { settings[key] = value; applySettings(); db.put('settings', 'app', settings).catch(() => {}); }
dark.addEventListener('change', applySettings);
new MutationObserver(applySettings).observe(root, { attributes: true, attributeFilter: ['data-theme'] });

function seg(id, label, options, value, on) {
  const box = el('div', { className: 'seg', role: 'radiogroup' });
  box.setAttribute('aria-label', label);
  for (const [v, text] of options) {
    const i = el('input', { type: 'radio', name: id, value: v, checked: v === value });
    i.onchange = () => on(v);
    box.append(el('label', {}, i, el('span', { textContent: text })));
  }
  return el('div', { className: 'set' }, el('span', { className: 'lbl', textContent: label }), box);
}
function range(id, label, min, value, on) {
  const i = el('input', { type: 'range', id, min, max: 100, step: 5, value });
  i.oninput = () => on(+i.value);
  return el('div', { className: 'set' }, el('label', { htmlFor: id, textContent: label }), i);
}
function toggle(id, label, value, on, hint) {
  const i = el('input', { type: 'checkbox', id, className: 'switch', checked: value });
  i.onchange = () => on(i.checked);
  const row = el('div', { className: 'set' }, el('label', { htmlFor: id, textContent: label }), i);
  if (hint) row.append(el('span', { className: 'hint', textContent: hint }));
  return row;
}
function renderSettings() {
  const box = $('settings');
  box.replaceChildren();
  if (run) {
    const g = run.game, sel = el('select', { id: 'resolution' });
    for (const r of new Set([g.resolution, ...RESOLUTIONS])) sel.append(el('option', { value: r, textContent: r.replace('x', ' × ') + (r === g.resolution ? ' (game default)' : '') }));
    sel.value = g.useResolution ?? g.resolution;
    sel.onchange = async () => {
      if (!(await ask({ title: 'Change resolution?', text: 'The game restarts at the new size. Progress since your last save is lost.', ok: 'Restart' }))) { sel.value = run.game.useResolution ?? run.game.resolution; return; }
      const game = { ...run.game, useResolution: sel.value };
      await db.put('games', game.id, game);
      $('drawer').close('handled');
      launch(game, { fresh: true });
    };
    box.append(el('div', { className: 'set' }, el('label', { htmlFor: 'resolution', textContent: 'Resolution' }), sel));
  }
  box.append(
    seg('scale', 'Scaling', [['fit', 'Fit'], ['integer', 'Integer'], ['smooth', 'Smooth']], settings.scale, (v) => change('scale', v)),
    seg('fps', 'Frame limit', [[15, '15'], [30, '30'], [60, '60']], settings.fps, (v) => change('fps', v)),
    toggle('sound', 'Sound', settings.sound, (v) => change('sound', v)),
    range('volume', 'Volume', 0, settings.volume, (v) => change('volume', v)),
    range('opacity', 'Keypad opacity', 30, settings.opacity, (v) => change('opacity', v)),
    toggle('haptics', 'Key vibration', settings.haptics, (v) => { change('haptics', v); haptic(); }, 'vibrate' in navigator ? '' : 'This browser does not let pages vibrate the phone.'),
    seg('theme', 'Theme', [['auto', 'Auto'], ['dark', 'Dark'], ['light', 'Light']], settings.theme, (v) => change('theme', v)),
  );
}

// ---- library ----
const urls = [];
const blobUrl = (bytes) => { const u = URL.createObjectURL(new Blob([bytes])); urls.push(u); return u; };
async function renderLibrary() {
  const games = (await db.all('games')).sort((a, b) => (b.played ?? b.added) - (a.played ?? a.added));
  const autos = new Map((await db.all('states')).filter((s) => s.slot === 'auto').map((s) => [s.id, s]));
  urls.splice(0).forEach((u) => URL.revokeObjectURL(u));
  $('games').replaceChildren(...games.map((g) => {
    const art = el('span', { className: 'art' }), auto = autos.get(g.id);
    if (auto?.thumb) art.append(el('img', { className: 'shot', src: auto.thumb, alt: '' }));
    else if (g.icon) { const u = blobUrl(g.icon); art.append(el('img', { className: 'fill', src: u, alt: '' }), el('img', { className: 'icon', src: u, alt: '' })); }
    else art.append(el('b', { textContent: g.title[0]?.toUpperCase() ?? '?' }));
    const play = el('button', { className: 'play' }, art, el('span', {}, el('strong', { textContent: g.title }), el('small', { textContent: g.vendor }), el('small', { textContent: auto ? 'Tap to resume' : (g.useResolution ?? g.resolution).replace('x', ' × ') })));
    play.onclick = () => launch(g);
    const more = el('button', { className: 'more', ariaLabel: `Remove ${g.title}` });
    more.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 7h14M10 7V5h4v2M7 7l1 12h8l1-12"/></svg>';
    more.onclick = async () => {
      if (!(await ask({ title: `Remove ${g.title}?`, text: 'This deletes the game, its saves, and its high scores from this device.', ok: 'Remove', danger: true }))) return;
      await db.deleteGame(g.id); renderLibrary();
    };
    return el('li', { className: 'card glass' }, play, more);
  }));
  const note = !games.length ? 'No games yet. Add a .jar file to start playing.' : db.volatile ? 'This browser is not letting GlassME store data, so games and saves are lost when you close the tab.' : '';
  $('lib-note').textContent = note; $('lib-note').hidden = !note;
}
async function addGame(g) {
  const id = gameId(g), old = await db.get('games', id);
  await db.put('games', id, { ...g, id, added: old?.added ?? Date.now(), played: old?.played, useResolution: old?.useResolution, gameMode: old?.gameMode });
}
async function add(files) {
  const { games, problems } = await importFiles(files);
  try { for (const g of games) await addGame(g); } catch (e) { problems.push(e.message); }
  await renderLibrary();
  if (problems.length) ask({ title: games.length ? 'Some files were not added' : 'Nothing was added', text: problems.join(' ') });
  else if (games.length) toast(games.length === 1 ? `Added ${games[0].title}` : `Added ${games.length} games`);
  navigator.storage?.persist?.().catch(() => {});
}
$('file').onchange = async (e) => { const f = [...e.target.files]; e.target.value = ''; if (f.length) await add(f); };
for (const t of ['dragover', 'dragleave', 'drop']) {
  addEventListener(t, (e) => {
    e.preventDefault();
    $('library').classList.toggle('dropping', t === 'dragover');
    if (t === 'drop' && !run && e.dataTransfer?.files.length) add(e.dataTransfer.files);
  });
}
$('open-settings').onclick = () => openDrawer();

// ---- player ----
function status(text, button, action) {
  const s = $('status');
  s.replaceChildren(text); s.hidden = !text;
  if (button) { const b = el('button', { className: 'btn', textContent: button }); b.onclick = action; s.append(el('br'), b); }
}
function layout() {
  if (!run) return;
  const c = $('screen'), stage = $('stage'), aw = stage.clientWidth - 12, ah = stage.clientHeight - 12, dpr = devicePixelRatio || 1;
  let k = Math.min(aw / c.width, ah / c.height);
  if (settings.scale === 'integer') { const whole = Math.floor(k * dpr) / dpr; if (whole > 0) k = whole; } // whole device pixels per game pixel
  $('screen-box').style.cssText = `width:${c.width * k}px;height:${c.height * k}px`;
}
new ResizeObserver(layout).observe($('stage'));

const thumbnail = () => $('screen').toDataURL('image/png');
let lastGlow = 0;
function glow() { // the game's own light behind the glass
  const t = performance.now();
  if (t - lastGlow < 120) return;
  lastGlow = t;
  $('ambient').getContext('2d').drawImage($('screen'), 0, 0, 12, 20);
}

async function launch(game, { fresh = false, saved = null } = {}) {
  closeRun();
  $('library').hidden = true; $('player').hidden = false; document.body.classList.add('playing');
  $('now').textContent = game.title;
  status('Starting…');
  const state = saved ?? (fresh ? null : await db.loadState(game.id, 'auto'));
  const [width, height] = (state?.resolution ?? game.useResolution ?? game.resolution).split('x').map(Number);
  const engine = new Engine($('screen'), {
    frame() { if (!$('status').hidden && !$('status').dataset.sticky) status(''); glow(); },
    rms: (m) => db.put('rms', game.id, m).catch((e) => toast(e.message)),
    vibrate: (ms) => { if (settings.haptics) navigator.vibrate?.(Math.min(ms, 1000)); },
    notice: (t) => toast(t, 5000),
    log: (t) => console.info(`[${game.title}]`, t),
    error(m, trace) { console.warn(m, trace); fail(/NoClassDefFound|UnsatisfiedLink|NoSuchMethod/.test(m) ? `This game needs a phone feature GlassME does not have yet. (${m})` : `The game hit an error: ${m}`, true); },
    crash(m, trace) { console.error(m, trace); fail(`The emulator stopped: ${m}`, false); },
    exit() { db.deleteState(game.id, 'auto').finally(toLibrary); },
    edit: (r) => ask({ title: r.title || 'Enter text', input: r.text, max: r.max, mode: { 1: 'email', 2: 'numeric', 3: 'tel', 4: 'url', 5: 'decimal' }[r.constraints & 0xffff] ?? 'text' }),
  });
  const fail = (text, alive) => { $('status').dataset.sticky = 1; status(text, alive ? 'Continue' : 'Back to library', () => { delete $('status').dataset.sticky; status(''); if (!alive) { db.deleteState(game.id, 'auto').finally(toLibrary); } }); };
  delete $('status').dataset.sticky;
  const keypad = new Keypad($('keypad'), {
    key: (code, down) => engine.key(code, down), end: () => openDrawer(), haptic,
    mute() { change('sound', !settings.sound); toast(settings.sound ? 'Sound on' : 'Sound off'); haptic(); },
    cursorMove: (x, y) => { const k = $('screen').width / $('screen').clientWidth; cursor.move(x * k, y * k); }, cursorPress: (d) => cursor.press(d),
  });
  const cursor = new Cursor($('screen'), $('cursor'), (kind, x, y) => engine.pointer(kind, x, y));
  run = { game, engine, keypad, cursor };
  setCursor(false); setGameMode(game.gameMode ?? false);
  db.get('games', game.id).then((g) => g && db.put('games', game.id, { ...g, played: Date.now() })).catch(() => {});
  try {
    const rms = await db.get('rms', game.id);
    await engine.start({ jar: game.jar, width, height, fps: settings.fps, rms, props: game.jad ?? {}, state: state?.state ?? null });
    if (state && !saved) toast('Resumed where you left off');
  } catch (e) { fail(e.message, false); }
  applySettings();
}
function closeRun() { if (!run) return; run.keypad.destroy(); run.engine.stop(); run = null; }
function toLibrary() { if ($('drawer').open) $('drawer').close('handled'); closeRun(); document.body.classList.remove('playing'); $('player').hidden = true; $('library').hidden = false; renderLibrary(); }

const autosave = async (r = run) => { if (!r || r.dead) return; const state = await r.engine.save(); await db.saveState(r.game.id, 'auto', state, thumbnail(), `${r.engine.width}x${r.engine.height}`); };

function setGameMode(on) {
  $('player').classList.toggle('game-mode', on); $('grid-toggle').setAttribute('aria-pressed', on);
  if (run) { run.game.gameMode = on; db.get('games', run.game.id).then((g) => g && db.put('games', g.id, { ...g, gameMode: on })).catch(() => {}); }
}
function setCursor(on) { run.keypad.setCursorMode(on); run.cursor.show(on); $('cursor-toggle').setAttribute('aria-pressed', on); }
$('grid-toggle').onclick = () => setGameMode($('grid-toggle').getAttribute('aria-pressed') !== 'true');
$('cursor-toggle').onclick = () => { const on = $('cursor-toggle').getAttribute('aria-pressed') !== 'true'; setCursor(on); if (on) toast('Drag the pad to move the cursor. OK taps.'); };
$('menu').onclick = () => openDrawer();

// Direct touch on the game screen
{
  const c = $('screen');
  let active = null;
  const at = (e) => { const r = c.getBoundingClientRect(), f = (v, s, n) => Math.max(0, Math.min(n - 1, (v / s) * n)); return [f(e.clientX - r.left, r.width, c.width), f(e.clientY - r.top, r.height, c.height)]; };
  c.addEventListener('pointerdown', (e) => { if (!run || active !== null) return; e.preventDefault(); active = e.pointerId; c.setPointerCapture(active); run.engine.audio.unlock(); run.engine.pointer('ptrDown', ...at(e)); });
  c.addEventListener('pointermove', (e) => { if (e.pointerId === active) run?.engine.pointer('ptrDrag', ...at(e)); });
  for (const t of ['pointerup', 'pointercancel']) c.addEventListener(t, (e) => { if (e.pointerId !== active) return; active = null; run?.engine.pointer('ptrUp', ...at(e)); });
}

// ---- drawer ----
async function renderSaves() {
  const list = (await db.listStates(run.game.id)).filter((s) => s.slot !== 'auto').sort((a, b) => b.time - a.time);
  const when = (t) => new Date(t).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
  $('saves').replaceChildren(...(list.length ? list.map((s) => {
    const load = el('button', { className: 'slot', ariaLabel: `Load save from ${when(s.time)}` }, el('img', { src: s.thumb, alt: '' }), el('span', { textContent: when(s.time) }));
    load.onclick = () => { const { game } = run; $('drawer').close('handled'); launch(game, { saved: s }); };
    const del = el('button', { className: 'del', textContent: 'Delete' });
    del.onclick = async () => { await db.deleteState(s.id, s.slot); renderSaves(); };
    return el('li', {}, load, del);
  }) : [el('li', { className: 'none', textContent: 'No saves yet. A save keeps the exact moment you are at.' })]));
}
function openDrawer() {
  if ($('drawer').open) return;
  $('game-actions').hidden = !run; $('drawer-title').textContent = run ? run.game.title : 'Settings';
  if (run) { run.engine.pause(); renderSaves(); }
  renderSettings(); $('drawer').returnValue = ''; $('drawer').showModal(); $('drawer').scrollTop = 0;
}
$('drawer').addEventListener('close', () => { if ($('drawer').returnValue !== 'handled') run?.engine.resume(); });
$('drawer').addEventListener('click', (e) => { if (e.target === $('drawer')) { const r = $('drawer').getBoundingClientRect(); if (e.clientY < r.top || e.clientX < r.left || e.clientX > r.right) $('drawer').close(); } });
$('drawer-close').onclick = $('resume').onclick = () => $('drawer').close();
$('save-new').onclick = async () => {
  $('save-new').disabled = true;
  try { const { game, engine } = run; await db.saveState(game.id, Date.now().toString(36), await engine.save(), thumbnail(), `${engine.width}x${engine.height}`); await renderSaves(); toast('Saved'); } catch (e) { toast(e.message, 4000); }
  $('save-new').disabled = false;
};
$('restart').onclick = async () => {
  if (!(await ask({ title: 'Restart the game?', text: 'Progress since your last save is lost. High scores and saves stay.', ok: 'Restart' }))) return;
  const { game } = run; $('drawer').close('handled'); launch(game, { fresh: true });
};
$('quit').onclick = async () => { try { await autosave(); } catch (e) { toast(e.message, 4000); } toLibrary(); };

// ---- lifecycle: pause in the background and keep a resume point ----
document.addEventListener('visibilitychange', () => {
  if (!run) return;
  if (document.hidden) { run.keypad.releaseAll(); run.engine.pause(); autosave().catch(() => {}); } else if (!$('drawer').open) run.engine.resume();
});

// ---- start ----
async function init() {
  settings = { ...DEFAULTS, ...(await db.get('settings', 'app').catch(() => null)) };
  applySettings();
  if (!(await db.get('settings', 'demos'))) {
    const now = Date.now();
    await Promise.all(['keylab', 'starhopper'].map(async (n, i) => {
      const r = await fetch(new URL(`../demos/${n}.jar`, import.meta.url));
      if (r.ok) { const g = readGame(await r.arrayBuffer(), `${n}.jar`), id = gameId(g); await db.put('games', id, { ...g, id, added: now + i }); }
    })).then(() => db.put('settings', 'demos', true), () => {});
  }
  await renderLibrary();
  if ('serviceWorker' in navigator && location.protocol.startsWith('http')) navigator.serviceWorker.register(new URL('../sw.js', import.meta.url)).catch(() => {});
}
init().catch((e) => { $('lib-note').hidden = false; $('lib-note').textContent = `GlassME could not start: ${e.message}`; });
