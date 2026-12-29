import test from 'node:test';
import assert from 'node:assert/strict';
import { boot } from '../harness.js';

const tap = async (e, ...codes) => { for (const c of codes) { e.m.key(c, true); await e.run(15); e.m.key(c, false); await e.run(15); } };
const game = (e, ...names) => { const c = e.m.getStatic('javax/microedition/lcdui/Display', 'current'); return names.map((n) => e.m.get(c, n)); };

test('language, threads, library, RMS, and graphics checks written in Java', async () => {
  const e = boot('tests/fixtures/coretest.jar');
  e.m.start(1);
  await e.run(20000, () => e.log.includes('done') || e.errors.length);
  assert.deepEqual(e.errors, []);
  assert.deepEqual(e.log.filter((l) => l.startsWith('FAIL')), []);
  assert.ok(e.log.includes('done') && e.log.length > 50);
});

test('LCDUI: lists, commands menu, form focus, text entry, alert', async () => {
  const e = boot('tests/fixtures/coretest.jar');
  e.m.start(2);
  await e.run(200);
  await tap(e, -5); // open the form
  await tap(e, 52, 52); // multi-tap "h" into the focused text field
  await tap(e, -5); // the fake host types "typed"
  await tap(e, -6, -2, -5); // Options menu: second entry
  await tap(e, -7); // Back
  await tap(e, -2, -2, -5); // Alert
  await tap(e, -6);
  await tap(e, -7); // Exit
  assert.deepEqual(e.errors, []);
  assert.deepEqual(e.log, ['command select 0', 'state g', 'state h', 'state typed', 'command Help', 'command Back', 'command select 2', 'command Exit']);
  assert.ok(e.m.halted);
});

test('several keys can be held at once', async () => {
  const e = boot('demos/keylab.jar');
  e.m.start();
  await e.run(200);
  e.m.key(-4, true); e.m.key(53, true); await e.run(40);
  assert.equal(e.log.at(-1), 'LAB held=[-4, 53]');
  assert.equal(e.m.keyBits, 32 | 256);
  e.m.key(-4, false); await e.run(40);
  assert.equal(e.log.at(-1), 'LAB held=[53]');
});

test('audio: tone, MIDI, WAV, and Nokia Sound reach the host', async () => {
  const e = boot('demos/keylab.jar');
  e.m.start();
  await e.run(200);
  await tap(e, 49, 50, 51, 35);
  assert.deepEqual(e.audio.filter((a) => a.op === 'load').map((a) => a.type), ['audio/midi', 'audio/x-wav', 'audio/x-nokia-beep']);
  assert.equal(e.audio.filter((a) => a.op === 'play').length, 3);
  assert.equal(e.audio[0].op, 'tone');
});

test('save state restores the exact moment into a new machine and keeps running', async () => {
  const e = boot('demos/starhopper.jar'), f = ['state', 'tick', 'px', 'py', 'score', 'lives'];
  e.m.start();
  await e.run(250);
  await tap(e, -5);
  e.m.key(-1, true); e.m.key(-5, true);
  await e.run(600);
  const snap = structuredClone(e.m.save()), at = game(e, ...f), pixels = e.frame().p.slice();
  await e.run(300); // the original moves on
  assert.notDeepEqual(game(e, ...f), at);
  const r = boot('demos/starhopper.jar');
  r.m.restore(snap);
  assert.deepEqual(game(r, ...f), at);
  assert.deepEqual(r.frame().p, pixels);
  assert.ok(r.audio.some((a) => a.op === 'play' && a.at > 0), 'music resumes mid-song');
  await r.run(400);
  assert.deepEqual(r.errors, []);
  assert.ok(game(r, 'tick')[0] > at[1]);
});

test('RMS survives a new launch', async () => {
  const e = boot('demos/keylab.jar');
  e.m.start(); await e.run(150); await tap(e, 48, 48);
  const again = boot('demos/keylab.jar', { rms: structuredClone(e.m.rms) });
  again.m.start(); await again.run(150);
  assert.equal(again.log[0], 'LAB rms=2');
});

test('time stands still while paused', async () => {
  const e = boot('demos/keylab.jar');
  const a = e.m.now(); e.m.setPaused(true);
  await new Promise((r) => setTimeout(r, 60));
  assert.ok(e.m.now() - a < 10);
  e.m.setPaused(false);
  assert.ok(e.m.now() - a < 15);
});
