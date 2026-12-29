// Browser test: real touch input, save states, audio output, layout. Needs Playwright (any install Node can resolve).
const { chromium } = require('playwright');
const { spawn } = require('node:child_process');
const assert = require('node:assert/strict');
const { join } = require('node:path');

const PORT = 8137, URL_ = `http://localhost:${PORT}/`, shots = process.env.SHOTS;
(async () => {
  const server = spawn(process.execPath, [join(__dirname, '../serve.mjs'), PORT], { stdio: 'ignore' });
  const browser = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
  try {
    await new Promise((r) => setTimeout(r, 600));
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true, colorScheme: 'dark' });
    const page = await ctx.newPage(), log = [], errors = [];
    page.on('console', (m) => log.push(m.text())); page.on('pageerror', (e) => errors.push(e.stack));
    // Record what reaches the speakers.
    await page.addInitScript(() => { const c = AudioNode.prototype.connect; AudioNode.prototype.connect = function (d, ...a) { if (d === this.context.destination) { window.meter = new AnalyserNode(this.context); c.call(this, window.meter); } return c.call(this, d, ...a); }; navigator.vibrate = (ms) => { (window.buzz ??= []).push(ms); return true; }; });
    const cdp = await ctx.newCDPSession(page), touch = (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts });
    const mid = async (sel, dx = 0, dy = 0, id = 1) => { const b = await page.locator(sel).boundingBox(); return { x: b.x + b.width * (0.5 + dx), y: b.y + b.height * (0.5 + dy), id }; };
    const lab = () => log.filter((l) => l.includes('LAB held')).at(-1)?.split('held=')[1], wait = (ms) => page.waitForTimeout(ms);
    const level = () => page.evaluate(async () => { let m = 0; for (let i = 0; i < 12; i++) { const d = new Float32Array(2048); window.meter?.getFloatTimeDomainData(d); m = Math.max(m, ...d.map(Math.abs)); await new Promise((r) => setTimeout(r, 40)); } return m; });
    const shot = (n) => shots && page.screenshot({ path: join(shots, `${n}.png`) }), ok = (n) => console.log(`ok  ${n}`);

    await page.goto(URL_); await page.waitForSelector('.card'); await shot('library');
    await page.tap('.play:has-text("Key Lab")'); await wait(900);

    const right = await mid('.navi', 0.38, 0, 1), five = await mid('[data-code="53"]', 0, 0, 2);
    await touch('touchStart', [right]); await wait(80); await touch('touchStart', [right, five]); await wait(120);
    assert.equal(lab(), '[-4, 53]'); await shot('multitouch');
    const up = await mid('.navi', 0, -0.38, 1);
    await touch('touchMove', [up, five]); await wait(120); assert.equal(lab(), '[53, -1]');
    await touch('touchEnd', []); await wait(120); assert.equal(lab(), '[]');
    assert.ok((await page.evaluate(() => window.buzz)).every((v) => v >= 10 && v <= 15)); ok('multi-touch: hold direction + press 5, slide the pad, release, 10-15 ms haptics');

    await page.tap('[data-code="50"]'); await wait(300); const midi = await level(); assert.ok(midi > 0.01, `MIDI level ${midi}`);
    await page.tap('#menu'); await wait(300); assert.equal(await page.evaluate(async () => { const c = window.meter.context, t = c.currentTime; await new Promise((r) => setTimeout(r, 200)); return c.state + (c.currentTime - t); }), 'suspended0'); await shot('drawer'); ok(`audio: MIDI plays (peak ${midi.toFixed(2)}) and its clock stops while paused`);
    await page.tap('#drawer-close');

    await page.tap('[data-code="48"]'); await wait(400);
    await page.tap('#cursor-toggle'); await page.tap('.ok'); await wait(150);
    assert.ok(log.some((l) => l.includes('LAB ptr=120,160'))); const c0 = await mid('.navi', 0.2, 0.2);
    await touch('touchStart', [c0]); for (let i = 1; i < 9; i++) await touch('touchMove', [{ ...c0, x: c0.x + i * 5 }]); await touch('touchEnd', []); await shot('cursor');
    await page.tap('.ok'); await wait(150);
    const ptr = log.filter((l) => l.includes('LAB ptr')).at(-1).split('=')[1].split(',').map(Number); assert.ok(ptr[0] > 135, String(ptr)); ok(`cursor: trackpad drag moved it to ${ptr}`);
    await page.tap('#cursor-toggle');
    const s = await page.locator('#screen').boundingBox(); await page.touchscreen.tap(s.x + s.width / 4, s.y + s.height / 2); await wait(100);
    assert.match(log.filter((l) => l.includes('LAB ptr')).at(-1), /ptr=(59|60|61),1(59|60|61)/); ok('direct touch on the screen maps to game pixels');

    await page.tap('[data-code="-11"]'); await page.tap('#quit'); await page.waitForSelector('.play:has-text("Tap to resume")');
    await page.reload(); await page.waitForSelector('.card'); await page.tap('.play:has-text("Key Lab")'); await page.waitForSelector('text=Resumed where you left off'); ok('leaving a game and reloading resumes it');
    await page.tap('#menu'); await page.tap('#restart'); await page.tap('#prompt-ok'); await wait(900);
    assert.equal(log.filter((l) => l.includes('LAB rms')).at(-1).split('=')[1], '1'); ok('RMS data survives restart');
    await page.tap('#menu'); await page.tap('#quit'); await wait(300);

    await page.tap('.play:has-text("Star Hopper")'); await wait(900); await page.tap('.ok'); await wait(1800); await shot('game');
    await page.tap('#menu'); await page.tap('#save-new'); await page.waitForSelector('.slot'); await page.tap('#drawer-close'); await wait(800);
    await page.tap('#menu'); await page.tap('.slot'); await wait(700); assert.ok(await page.locator('#status').isHidden());
    const snap = () => page.evaluate(() => document.getElementById('screen').toDataURL()), f1 = await snap(); await wait(300); assert.notEqual(await snap(), f1, 'loaded game must be running'); ok('save slot stores and loads');
    await page.tap('#grid-toggle'); await wait(200); assert.ok(await page.locator('.t9').isHidden()); const big = await page.locator('#screen').boundingBox(); assert.ok(big.height > s.height); await shot('gamemode'); ok(`Game Mode enlarges the screen ${s.height} -> ${big.height}px`);
    await page.tap('#grid-toggle'); await page.setViewportSize({ width: 844, height: 390 }); await wait(400); await shot('landscape');
    for (const k of ['.lsk', '.rsk', '.call', '.end', '.navi', '.t9']) { const b = await page.locator(k).boundingBox(); assert.ok(b.x >= 0 && b.y >= 0 && b.x + b.width <= 844 && b.y + b.height <= 390, k); }
    const box = async (k) => page.locator(k).boundingBox(), hit = (a, b) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
    for (const [a, b] of [['.rsk', '.t9'], ['.end', '.t9'], ['.lsk', '.navi'], ['.call', '.navi']]) assert.ok(!hit(await box(a), await box(b)), `${a} overlaps ${b}`);
    ok('landscape: every key on screen, none overlapping');
    await page.setViewportSize({ width: 360, height: 640 }); await page.emulateMedia({ colorScheme: 'light' }); await wait(400); await shot('light');
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)); const kb = await box('#keypad'); assert.ok(kb.y + kb.height <= 640); ok('small phone, light theme fits');
    assert.deepEqual(errors, []);
    console.log('all browser checks passed');
  } finally { await browser.close(); server.kill(); }
})().catch((e) => { console.error(e); process.exit(1); });
