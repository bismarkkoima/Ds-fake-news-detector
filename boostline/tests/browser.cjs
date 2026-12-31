// Drives the built app like a person would. Needs Playwright: node tests/browser.cjs [layout|parts|tuning|files|all] [screenshot folder]
// The four sections do not depend on each other and can run at the same time.
const { chromium } = require('playwright')
const assert = require('node:assert/strict')
const fs = require('node:fs'), path = require('node:path')
const part = process.argv[2] ?? 'all', out = process.argv[3], want = (n) => part === 'all' || part === n
const url = 'file://' + path.resolve(__dirname, '../dist/index.html')
;(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required'] })
  const errors = []
  const open = async (name, w, h, touch) => {
    const c = await b.newContext({ viewport: { width: w, height: h }, hasTouch: touch, isMobile: touch, deviceScaleFactor: 1, acceptDownloads: true })
    const p = await c.newPage(); p.setDefaultTimeout(60000)
    p.on('pageerror', (e) => errors.push(e.stack)); p.on('console', (m) => m.type() === 'error' && errors.push(m.text()))
    await p.goto(url); await p.waitForFunction(() => document.querySelector('.busy').hidden && boostline.view.parts.length > 100)
    p.shot = async (n) => { if (out) { await p.waitForTimeout(1500); await p.screenshot({ path: path.join(out, `${name}-${n}.png`) }) } }
    p.key = (t) => p.locator('.keys button', { hasText: t }).click()
    p.ready = () => p.waitForFunction(() => document.querySelector('.busy').hidden)
    p.slide = (label, v) => p.locator(`[data-key="${label}"]`).evaluate((e, v) => { e.value = v; e.dispatchEvent(new Event('input')); e.dispatchEvent(new Event('change')) }, v)
    p.button = (t) => p.getByRole('button', { name: t, exact: true })
    p.hp = async () => +(await p.locator('.read strong').first().textContent())
    p.fits = async (n) => assert.ok(await p.evaluate(() => { const q = document.querySelector('.panel'); return document.documentElement.scrollWidth <= innerWidth && q.scrollWidth <= q.clientWidth + 1 }), `${name} ${n} overflows`)
    return p
  }
  if (want('layout')) for (const [name, w, h, touch] of [['pc', 1366, 768, false], ['phone-wide', 844, 390, true], ['phone-tall', 390, 844, true]]) {
    const p = await open(name, w, h, touch)
    await p.shot('car'); await p.fits('car')
    for (const k of ['Engine', 'Tune', 'Map', 'Dyno', 'Files']) { await p.key(k); await p.ready(); await p.fits(k); await p.shot(k.toLowerCase()) }
    await p.context().close()
  }
  if (want('parts')) {
    const p = await open('parts', 1366, 768, false)
    // shading modes and tapping a part
    for (const s of ['Mesh', 'Wire', 'X-ray', 'Paint']) await p.button(s).click()
    await p.mouse.click(430, 420)
    assert.equal(await p.locator('.callout span').waitFor().then(() => true), true, 'tapping the car selects a part'); await p.shot('selected')
    await p.slide('Up', 400)
    assert.equal(await p.evaluate(() => Object.values(boostline.build.edits)[0].p[1]), 0.4)
    await p.button('Undo').click(); await p.ready()
    assert.equal(await p.evaluate(() => Object.keys(boostline.build.edits).length), 0, 'undo removes the edit')
    await p.keyboard.press('Escape')
    // find, select and duplicate a part inside the engine
    await p.locator('[data-key=find]').fill('piston 3'); await p.getByRole('button', { name: 'Piston 3', exact: true }).click(); await p.waitForFunction(() => boostline.view.spot?.id === 'piston-3'); await p.shot('piston')
    await p.button('Duplicate').click(); await p.ready()
    assert.equal(await p.evaluate(() => boostline.view.parts.filter((q) => q.id.startsWith('copy-')).length), 1)
    await p.context().close()
  }
  if (want('tuning')) {
    const p = await open('tuning', 1366, 768, false)
    // engine layout and power follow the settings
    await p.key('Engine'); const before = await p.hp()
    await p.button('V8').click(); await p.ready()
    assert.ok((await p.hp()) > before, 'two more cylinders make more power'); await p.shot('v8')
    await p.key('Tune'); await p.slide('Boost', 2.8); await p.slide('Nitrous shot', 300); await p.ready(); await p.locator('.row', { hasText: 'Pistons and rods' }).getByRole('button', { name: 'Stock' }).click(); assert.ok(await p.locator('.lamp.stop').isVisible(), 'silly boost raises an alarm')
    await p.slide('Boost', 0.8); await p.slide('Nitrous shot', 0); await p.ready(); await p.locator('.row', { hasText: 'Pistons and rods' }).getByRole('button', { name: 'Forged' }).click()
    // map: tapping a block and pushing the spark too far
    await p.key('Map'); await p.button('Spark').click(); await p.button('This throttle').click()
    for (let i = 0; i < 16; i++) await p.button('Earlier spark').click()
    assert.ok((await p.locator('.panel').textContent()).includes('Knock')); await p.shot('knock')
    const c0 = await p.locator('.panel h2').first().textContent(); await p.mouse.click(520, 470); assert.notEqual(await p.locator('.panel h2').first().textContent(), c0, 'tapping a block selects it')
    await p.button('Tune it for me').click(); assert.ok(!(await p.locator('.panel').textContent()).includes('Knock'))
    // engine runs, dyno sweeps to the redline
    await p.key('Dyno'); await p.button('Run the dyno').click(); await p.waitForTimeout(2500); await p.shot('dyno-running')
    assert.ok(await p.evaluate(() => boostline.rpm) > 1500)
    await p.button('Run the dyno').waitFor({ timeout: 120000 }); await p.shot('dyno-done')
    await p.locator('.start').click()
    await p.context().close()
  }
  if (want('files')) {
    const p = await open('files', 1366, 768, false)
    await p.key('Engine'); await p.button('V8').click(); await p.ready()
    // files: shape, save, exports that open again
    await p.key('Files'); await p.button('Gear').click(); await p.waitForFunction(() => boostline.view.selected?.id.startsWith('shape-')); await p.slide('Length', 600); await p.ready(); await p.shot('shape')
    await p.key('Files'); await p.button('Save to garage').click(); await p.shot('garage')
    const dir = fs.mkdtempSync(path.join(require('os').tmpdir(), 'boostline-'))
    for (const [t, ext] of [['GLB, for Blender', 'glb'], ['OBJ', 'obj'], ['STL, for 3D printing', 'stl'], ['Share this build as a file', 'json']]) {
      const [d] = await Promise.all([p.waitForEvent('download'), p.button(t).click()])
      const f = path.join(dir, 'x.' + ext); await d.saveAs(f); assert.ok(d.suggestedFilename().endsWith(ext)); await p.ready()
      console.log(ext, (fs.statSync(f).size / 1e6).toFixed(1), 'MB')
    }
    for (const ext of ['glb', 'obj', 'stl']) {
      await p.locator('.file').setInputFiles(path.join(dir, 'x.' + ext)); await p.waitForFunction((e) => document.querySelector('h1').textContent === 'x.' + e, ext); await p.ready()
      const n = await p.evaluate(() => boostline.view.stats()); assert.ok(n.tri > 1e5, ext + ' reopens'); if (ext === 'glb') await p.shot('import')
      await p.button('Close this model and go back to my car').click(); await p.ready()
    }
    await p.key('Files'); await p.button('Start a new build').click(); await p.ready(); assert.equal(await p.evaluate(() => boostline.build.tune.layout), 'I6')
    await p.locator('.file').setInputFiles(path.join(dir, 'x.json')); await p.waitForFunction(() => boostline.build.tune.layout === 'V8'); await p.ready()
    fs.writeFileSync(path.join(dir, 'bad.obj'), 'hello'); await p.locator('.file').setInputFiles(path.join(dir, 'bad.obj')); await p.locator('.toast', { hasText: 'No 3D shapes' }).waitFor()
    await p.reload(); await p.waitForFunction(() => boostline?.view.parts.length > 100); assert.equal(await p.evaluate(() => boostline.build.tune.layout), 'V8', 'the build survives a restart')
    await p.context().close()
  }
  assert.deepEqual(errors, [])
  console.log(part + ': browser checks passed'); await b.close()
})().catch((e) => { console.error(e); process.exit(1) })
