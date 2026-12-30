// End-to-end check in real Chromium: node tests/browser.cjs (needs Playwright and a finished `npm run build`).
const { chromium } = require('playwright')
const { spawn } = require('child_process')
const path = require('path')
const root = path.join(__dirname, '..')
const PORT = 4187
let failed = 0
const ok = (name, pass, info = '') => {
  if (!pass) failed++
  console.log(`${pass ? 'ok  ' : 'FAIL'} ${name} ${info}`)
}

async function dsp(page) {
  await page.goto(`http://localhost:${PORT}/`)
  const r = await page.evaluate(async () => {
    const { AudioGraph } = await import('/src/audio/engine.ts')
    const { responseDb } = await import('/src/audio/response.ts')
    const { PRESETS } = await import('/src/audio/presets.ts')
    const base = { gains: Array(10).fill(0), bass: 0, virtualizer: 0, clarity: 0, loudness: 0, reverb: 0, room: 'Room', preamp: 0, balance: 0, headroom: false, on: true }
    const run = async (sound, freq, amp = 0.05, shape = 'both', change) => {
      const ctx = new OfflineAudioContext(2, 48000, 48000)
      const g = new AudioGraph(ctx)
      g.apply({ ...base, ...sound })
      const buf = ctx.createBuffer(2, 48000, 48000)
      for (let c = 0; c < 2; c++) buf.getChannelData(c).forEach((_, i, d) => (d[i] = Math.sin((2 * Math.PI * freq * i) / 48000) * amp * (shape === 'side' && c ? -1 : 1)))
      const s = new AudioBufferSourceNode(ctx, { buffer: buf })
      s.connect(g.input)
      g.output.connect(ctx.destination)
      s.start()
      if (change) void ctx.suspend(0.5).then(() => (g.apply({ ...base, ...change }), ctx.resume()))
      const out = await ctx.startRendering()
      const [l, r] = [out.getChannelData(0), out.getChannelData(1)]
      const rms = (f) => { let e = 0; for (let i = 24000; i < 48000; i++) e += f(i) ** 2; return Math.sqrt(e / 24000) }
      const db = (v) => 20 * Math.log10(v / (amp / Math.SQRT2) + 1e-9)
      let peak = 0, jump = 0
      for (let i = 1; i < 48000; i++) { peak = Math.max(peak, Math.abs(l[i]), Math.abs(r[i])); jump = Math.max(jump, Math.abs(l[i] - l[i - 1])) }
      return { l: db(rms((i) => l[i])), r: db(rms((i) => r[i])), side: rms((i) => (l[i] - r[i]) / 2) / amp, peak, jump }
    }
    const rock = PRESETS[5].gains
    const at = [62, 500, 8000]
    const eq = await Promise.all(at.map((f) => run({ gains: rock }, f)))
    const max = Array(10).fill(12)
    return {
      flat: await run({}, 1000),
      eq: eq.map((e, i) => [e.l, responseDb(at[i], rock)]),
      bypass: await run({ gains: max, bass: 100, virtualizer: 100, reverb: 100, loudness: 100, balance: 80, preamp: 12, on: false }, 80),
      loud: await run({ gains: max, bass: 100, loudness: 100, preamp: 12 }, 80, 0.9),
      wide: await run({ virtualizer: 100 }, 1000),
      mono: await run({}, 1000),
      left: await run({ balance: -100 }, 1000),
      steady: await run({ gains: max }, 100, 0.05),
      change: await run({}, 100, 0.05, 'both', { gains: max }),
    }
  })
  ok('flat chain is transparent', Math.abs(r.flat.l + 0.83) < 0.9, `${r.flat.l.toFixed(2)} dB`)
  const trim = r.flat.l
  r.eq.forEach(([got, want]) => ok('filters match the drawn curve', Math.abs(got - trim - want) < 0.25, `${(got - trim).toFixed(2)} vs ${want.toFixed(2)} dB`))
  ok('bypass is transparent', Math.abs(r.bypass.l - trim) < 0.05 && Math.abs(r.bypass.r - trim) < 0.05)
  ok('everything at maximum never clips', r.loud.peak < 1, `peak ${r.loud.peak.toFixed(3)}`)
  ok('virtualizer widens a mono source', r.wide.side > 0.05 && r.mono.side < 1e-4, r.wide.side.toFixed(3))
  ok('balance silences the far side', r.left.r < -60)
  ok('a preset change does not click', r.change.jump <= r.steady.jump * 1.05, `${r.change.jump.toFixed(4)} vs ${r.steady.jump.toFixed(4)}`)
}

async function ui(page) {
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.goto(`http://localhost:${PORT + 1}/`)
  await page.waitForTimeout(2500)
  const f = page.locator('[data-fader="5"]')
  const b = await f.boundingBox()
  const y = (v) => b.y + b.height * ((12 - v) / 24)
  await page.mouse.move(b.x + b.width / 2, y(0))
  await page.mouse.down()
  await page.mouse.move(b.x + b.width / 2, y(6), { steps: 3 })
  await page.mouse.up()
  ok('dragging a 3D fader sets the band', Math.abs(+(await f.getAttribute('aria-valuenow')) - 6) <= 0.5, await f.getAttribute('aria-valuenow'))
  ok('and leaves the preset', (await page.textContent('.picker .current')).includes('Custom'))
  const k = await page.locator('[data-knob="0"]').boundingBox()
  await page.mouse.move(k.x + k.width / 2, k.y + 14)
  await page.mouse.down()
  await page.mouse.move(k.x + k.width - 14, k.y + k.height / 2, { steps: 4 })
  await page.mouse.up()
  const bass = +(await page.getAttribute('[data-knob="0"]', 'aria-valuenow'))
  ok('turning a dial 90° adds a third', Math.abs(bass - 73) <= 2, `40 to ${bass}`)
  await page.focus('[data-fader="5"]')
  await page.keyboard.press('End')
  ok('faders take keys', (await f.getAttribute('aria-valuenow')) === '12')

  await page.click('nav >> text=Presets')
  await page.click('.presets .chip:has-text("Save")')
  await page.fill('#preset-name', 'Mine')
  await page.keyboard.press('Enter')
  ok('saved preset is selected', (await page.locator('.preset[aria-pressed=true]').textContent()) === 'Mine')
  await page.reload()
  await page.waitForTimeout(1500)
  ok('sound survives a reload', (await page.textContent('.picker .current')).includes('Mine') && (await f.getAttribute('aria-valuenow')) === '12')
  await page.keyboard.press('b')
  ok('B bypasses', !(await page.isChecked('#power')))
  await page.keyboard.press('b')

  await page.click('[aria-label=Play]')
  await page.waitForSelector('[aria-label=Pause]', { timeout: 20000 })
  await page.click('nav >> text=Queue')
  const wav = Buffer.alloc(44 + 88200)
  wav.write('RIFF', 0); wav.writeUInt32LE(36 + 88200, 4); wav.write('WAVEfmt ', 8); wav.writeUInt32LE(16, 16); wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22)
  wav.writeUInt32LE(44100, 24); wav.writeUInt32LE(88200, 28); wav.writeUInt16LE(2, 32); wav.writeUInt16LE(16, 34); wav.write('data', 36); wav.writeUInt32LE(88200, 40)
  await page.setInputFiles('#files', { name: 'my_song.wav', mimeType: 'audio/wav', buffer: wav })
  await page.waitForTimeout(500)
  ok('an added song plays', (await page.textContent('.title b')) === 'my song')
  // One second long, last in the queue: with repeat on, the queue must move on by itself.
  await page.waitForFunction(() => document.querySelector('.title b').textContent !== 'my song', null, { timeout: 10000 })
  ok('the queue advances by itself', true)
  await page.setInputFiles('#files', { name: 'bad.mp3', mimeType: 'audio/mpeg', buffer: Buffer.from('nope') })
  await page.waitForSelector('[role=alert]')
  ok('a broken file is explained', (await page.textContent('[role=alert]')).includes("can't play"))
  for (const w of [360, 412, 768, 1080]) {
    await page.setViewportSize({ width: w, height: 800 })
    ok(`fits ${w}px`, (await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)) <= 0)
  }
  ok('no script errors', !errors.length, errors.join('; '))
}

// The Android app injects NativeEq; this stands in for it.
async function bridge(page) {
  await page.addInitScript(() => {
    window.calls = []
    let heard = false
    const log = (n) => (...a) => void window.calls.push([n, ...a])
    window.NativeEq = { apply: log('apply'), playing: log('playing'), test: log('test'), method: () => 0, confirm: (v) => { heard = v; window.calls.push(['confirm', v]) }, confirmed: () => heard, status: () => '', isOn: () => false }
  })
  await page.goto(`http://localhost:${PORT + 1}/`)
  await page.waitForTimeout(1500)
  const last = (n) => page.evaluate((n) => window.calls.filter((c) => c[0] === n).pop(), n)
  ok('off in the notification stays off in the app', !(await page.isChecked('#power')) && !JSON.parse((await last('apply'))[1]).on)
  await page.evaluate(() => nativeCommand('on'))
  await page.click('[aria-label="Next preset"]')
  const sent = JSON.parse((await last('apply'))[1])
  ok('Android receives the sound', sent.on && sent.label === 'Deep Sub-Bass' && sent.gains.length === 31)
  await page.evaluate(() => nativeCommand('toggle'))
  await page.waitForFunction(() => window.calls.some((c) => c[0] === 'playing' && c[1]), null, { timeout: 20000 })
  ok('and hears about playback', (await last('playing'))[2] === 'Neon Drive')
  await page.evaluate(() => nativeCommand('pause'))
  await page.waitForFunction(() => window.calls.filter((c) => c[0] === 'playing').pop()[1] === false)
  ok('notification pause works', true)
  await page.click('button:visible:has-text("Start the test")')
  await page.waitForSelector('button:visible:has-text("No change")')
  ok('the test starts with method 1', (await last('test'))[1] === 0)
  if (process.env.SHOT) await page.locator('.scope.card').screenshot({ path: process.env.SHOT })
  await page.click('button:visible:has-text("No change")')
  await page.waitForSelector('button:visible:has-text("Yes, I heard it")')
  ok('no change moves on to method 2', (await last('test'))[1] === 1)
  await page.click('button:visible:has-text("Yes, I heard it")')
  ok('and hearing it is remembered', (await last('confirm'))[1] === true && (await page.isVisible('.scope.card:has-text("Working on your other apps")')))
}

;(async () => {
  const vite = path.join(root, 'node_modules/.bin/vite')
  const servers = [spawn(vite, ['--port', PORT, '--strictPort'], { cwd: root }), spawn(vite, ['preview', '--port', PORT + 1, '--strictPort'], { cwd: root })]
  await new Promise((r) => setTimeout(r, 2500))
  const browser = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] })
  try {
    const small = { viewport: { width: 412, height: 860 } }
    await Promise.all([dsp(await browser.newPage()), ui(await browser.newPage(small)), bridge(await browser.newPage(small))])
  } catch (e) {
    ok('run finished', false, e.message)
  } finally {
    await browser.close()
    servers.forEach((s) => s.kill())
  }
  process.exit(failed ? 1 : 0)
})()
