// Drives the built app like a person would. Needs Playwright: node tests/browser.cjs [layout|parts|tuning|files|cars|inside|picture|all] [screenshot folder]
// The seven sections do not depend on each other and can run at the same time.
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
    await p.goto(url); await p.waitForFunction(() => window.boostline?.view.parts.length > 100 && document.querySelector('.busy').hidden)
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
      await p.locator('.file').first().setInputFiles(path.join(dir, 'x.' + ext)); await p.waitForFunction((e) => document.querySelector('h1').textContent === 'x.' + e, ext); await p.ready()
      const n = await p.evaluate(() => boostline.view.stats()); assert.ok(n.tri > 1e5, ext + ' reopens'); if (ext === 'glb') await p.shot('import')
      await p.button('Close this model and go back to my car').click(); await p.ready()
    }
    await p.key('Files'); await p.button('Start a new build').click(); await p.ready(); assert.equal(await p.evaluate(() => boostline.build.tune.layout), 'I6')
    await p.locator('.file').first().setInputFiles(path.join(dir, 'x.json')); await p.waitForFunction(() => boostline.build.tune.layout === 'V8'); await p.ready()
    fs.writeFileSync(path.join(dir, 'bad.obj'), 'hello'); await p.locator('.file').first().setInputFiles(path.join(dir, 'bad.obj')); await p.locator('.toast', { hasText: 'No 3D shapes' }).waitFor()
    await p.reload(); await p.waitForFunction(() => window.boostline?.view.parts.length > 100); assert.equal(await p.evaluate(() => boostline.build.tune.layout), 'V8', 'the build survives a restart')
    await p.context().close()
  }
  if (want('cars')) {
    const p = await open('cars', 1366, 768, false), lx = path.resolve(__dirname, '../../car-models/Lexus-LX-2025.json'), g = () => p.evaluate(() => boostline.build)
    const settle = async () => { await p.waitForTimeout(150); await p.ready() }
    await p.locator('.file').first().setInputFiles(lx); await p.waitForFunction(() => document.querySelector('h1').textContent.startsWith('Lexus')); await settle(); await p.shot('lexus')
    assert.equal(await p.evaluate(() => boostline.view.parts.some((q) => q.id === 'door-rear-r')), true)
    // aftermarket parts go on it
    await p.key('Tune'); await p.button('Off-road').click(); await p.button('Winch').click(); await settle(); await p.slide('Lift kit', 100); await settle(); await p.shot('offroad')
    assert.equal(await p.evaluate(() => boostline.view.parts.some((q) => q.id === 'winch-bar')), true); assert.equal((await g()).chassis.ride, -100)
    for (const t of ['Wheels', 'Body', 'Cabin', 'Colour', 'Power']) { await p.button(t).click(); await p.fits(t); await p.shot('tab-' + t.toLowerCase()) }
    // pull the metal of a door outwards, on both sides
    await p.key('Car'); await p.evaluate(() => boostline.view.look([0, 1, 5], [0, 0.95, 0], true)); await p.waitForTimeout(400)
    const box = await p.locator('.stage canvas').first().boundingBox(), x = box.x + box.width * 0.56, y = box.y + box.height * 0.53
    await p.mouse.click(x, y); await p.button('Reshape').click(); await p.mouse.click(x, y)
    const id = await p.evaluate(() => boostline.view.selected.id); assert.match(id, /^door/)
    const wide = () => p.evaluate((id) => { const q = boostline.view.parts.find((x) => x.id === id).meshes[0].geometry.attributes.position; let m = 0; for (let i = 0; i < q.count; i++) m = Math.max(m, Math.abs(q.getZ(i))); return m }, id)
    const w0 = await wide(); await p.slide('Pull out or push in', 120); await p.waitForTimeout(200); await p.shot('reshape')
    assert.ok((await wide()) > w0 + 0.08, 'the door bulges'); assert.ok((await g()).edits[id.replace(/-r$/, '-l')].d.length === 1, 'and so does the other one')
    // save the finished car as a file, start over, load it back
    await p.key('Files'); const [d] = await Promise.all([p.waitForEvent('download'), p.button('Save this car as a file').click()])
    const f = path.join(fs.mkdtempSync(path.join(require('os').tmpdir(), 'boostline-')), 'mine.json'); await d.saveAs(f)
    await p.button('Start a new build').click(); await settle(); assert.equal((await g()).car, null)
    await p.locator('.file').first().setInputFiles(f); await p.waitForFunction(() => !!boostline.build.car); await settle()
    assert.equal((await g()).body.bar, 'winch'); assert.ok((await g()).edits[id].d.length); assert.ok((await wide()) > w0 + 0.08)
    // trace a shape over a photo
    await p.key('Car'); await p.button('Edit body shape').click(); await p.locator('input[accept="image/*"]').setInputFiles(path.resolve(__dirname, '../desktop/icon.png')); await p.locator('[data-key="Photo size"]').waitFor(); await p.fits('trace'); await p.shot('trace')
    const roof = await p.evaluate(() => { const t = boostline.trace, c = t.canvas.getBoundingClientRect(), v = t.view(), q = t.grips()[t.shape.shoulder.length + 6]; return [c.left + v.ox + q.x * v.k, c.top + v.oy - q.y * v.k] }), h0 = await p.evaluate(() => Math.max(...boostline.build.car.roof.map((q) => q[1])))
    await p.mouse.move(...roof); await p.mouse.down(); await p.mouse.move(roof[0], roof[1] - 30, { steps: 4 }); await p.mouse.up(); await settle()
    assert.ok((await p.evaluate(() => Math.max(...boostline.build.car.roof.map((q) => q[1])))) > h0 + 0.05, 'dragging a dot raises the roof')
    await p.button('Show the car in 3D').click(); await p.shot('traced')
    // a car with a measured body and its own cabin
    const rr = path.resolve(__dirname, '../../car-models/Range-Rover-Sport-2026.json'), has = (id) => p.evaluate((id) => boostline.view.parts.some((q) => q.id === id), id)
    await p.locator('.file').first().setInputFiles(rr); await p.waitForFunction(() => document.querySelector('h1').textContent.startsWith('Range')); await settle(); await p.shot('range-rover')
    assert.equal(await has('extra-carpet'), true); assert.equal(await p.evaluate(() => boostline.view.parts.filter((q) => q.id === 'dash').length), 1)
    await p.key('Tune'); await p.button('Body').click(); await p.button('Mesh').first().click(); await settle(); await p.shot('range-rover-mesh')
    const high = () => p.evaluate(() => { let m = 0; for (const q of boostline.view.parts.find((x) => x.id === 'roof').meshes) { const a = q.geometry.attributes.position; for (let i = 0; i < a.count; i++) m = Math.max(m, a.getY(i)) } return m }), top0 = await high()
    await p.key('Car'); await p.button('Edit body shape').click(); await p.fits('trace-measured'); await p.shot('trace-measured')
    const peak = await p.evaluate(() => { const t = boostline.trace, c = t.canvas.getBoundingClientRect(), v = t.view(), q = t.grips()[t.shape.shoulder.length + 4]; return [c.left + v.ox + q.x * v.k, c.top + v.oy - q.y * v.k] })
    await p.mouse.move(...peak); await p.mouse.down(); await p.mouse.move(peak[0], peak[1] - 30, { steps: 4 }); await p.mouse.up(); await settle()
    assert.ok((await high()) > top0 + 0.05, 'the measured roof follows the dragged dot'); await p.button('Show the car in 3D').click(); await p.shot('range-rover-tall')
    await p.locator('.file').first().setInputFiles(path.resolve(__dirname, '../../car-models/VW-Arteon-R-Line-2018.json')); await p.waitForFunction(() => document.querySelector('h1').textContent.startsWith('VW Arteon')); await settle(); await p.shot('arteon')
    assert.equal((await g()).chassis.style, 'turbine'); assert.equal(await has('extra-carpet'), true)
    await p.locator('.file').first().setInputFiles(path.resolve(__dirname, '../../car-models/BMW-X6-xDrive35d-2026.json')); await p.waitForFunction(() => document.querySelector('h1').textContent.startsWith('BMW X6')); await settle(); await p.shot('x6')
    assert.equal((await g()).chassis.style, 'double'); assert.equal(await has('extra-carpet'), true)
    for (const [f, n] of [['Toyota-Crown-2026.json', 'Toyota Crown'], ['Toyota-RAV4-2026.json', 'Toyota RAV4'], ['Toyota-Land-Cruiser-300.json', 'Toyota Land Cruiser 300']]) {
      await p.locator('.file').first().setInputFiles(path.resolve(__dirname, '../../car-models/' + f)); await p.waitForFunction((n) => document.querySelector('h1').textContent.startsWith(n), n); await settle(); await p.shot(n.slice(7).toLowerCase())
      assert.equal((await g()).chassis.style, 'own'); assert.equal(await has('extra-carpet'), true); assert.equal(await has('extra-fuel-flap'), true)
    }
    await p.locator('.file').first().setInputFiles(path.resolve(__dirname, '../../car-models/Lamborghini-Urus-2021.json')); await p.waitForFunction(() => document.querySelector('h1').textContent.startsWith('Lamborghini')); await settle(); await p.shot('urus')
    assert.equal(await has('extra-carpet'), true); assert.equal(await p.evaluate(() => boostline.view.parts.filter((q) => q.id === 'steering-wheel').length), 1)
    // every loaded car is still there after a restart, and so is the one on the stand
    await p.reload(); await p.waitForFunction(() => window.boostline?.view.parts.length > 100); await p.ready(); assert.match((await g()).car.name, /^Lamborghini/); assert.equal(await has('extra-carpet'), true)
    const kept = await p.evaluate(() => ({ names: JSON.parse(localStorage.getItem('boostline.cars')).map((c) => c.name), size: Object.entries(localStorage).reduce((n, [k, v]) => n + k.length + v.length, 0) })); for (const n of ['Lexus', 'Range', 'VW', 'BMW', 'Toyota Crown', 'Toyota RAV4', 'Toyota Land Cruiser 300', 'Lamborghini']) assert.ok(kept.names.some((q) => q.startsWith(n)), n + ' is kept'); assert.ok(kept.size < 2e5, `the meshes are in the database, not here: ${kept.size}`)
    // switching cars, and a file that is not a car
    await p.button('Choose another car').click(); await p.button('Hot hatch').click(); await settle(); assert.equal((await g()).car.name, 'Hot hatch'); await p.shot('hatch')
    await p.button('Four-door sedan').click(); await settle(); await p.shot('sedan')
    fs.writeFileSync(f, '{"hello":1}'); await p.locator('.file').first().setInputFiles(f); await p.locator('.toast', { hasText: 'not a Boostline' }).waitFor()
    await p.context().close()
  }
  if (want('inside')) await Promise.all([['inside-pc', 1000, 600, false], ['inside-phone', 390, 844, true]].map(async ([name, w, h, touch]) => {
    const p = await open(name, w, h, touch), g = () => p.evaluate(() => { const v = boostline.view, c = v.camera.position, t = v.controls.target, d = t.clone().sub(c).normalize(); return { seated: !!v.seated, eye: [c.x, c.y, c.z], to: [d.x, d.y, d.z], fov: v.camera.fov, far: c.distanceTo(t) } })
    const still = () => p.waitForFunction(() => { const v = boostline.view; if (v.fly) v.land(); const k = v.camera.position.toArray().join() + v.camera.fov.toFixed(2), same = window.was === k; window.was = k; return same && !v.fly && !v.dirty }, null, { polling: 250 })
    const load = async (f, n) => { await p.locator('.file').first().setInputFiles(path.resolve(__dirname, '../../car-models/' + f)); await p.waitForFunction((n) => document.querySelector('h1').textContent.startsWith(n), n); await p.ready(); await still() }
    const box = await p.locator('.stage').boundingBox(), cx = box.x + box.width / 2, cy = box.y + box.height * 0.7
    const drag = async (dx, dy) => { await p.mouse.move(cx, cy); await p.mouse.down(); await p.mouse.move(cx + dx, cy + dy, { steps: 6 }); await p.mouse.up(); await still() }
    await load('BMW-X6-xDrive35d-2026.json', 'BMW X6'); const out0 = await g()
    await p.button('Sit inside').click(); await still(); const a = await g(); await p.fits('inside'); await p.shot('driver')
    assert.ok(a.seated && a.eye[2] > 0.2 && a.eye[1] > 1.2 && a.eye[1] < 1.5 && Math.abs(a.eye[0]) < 0.6 && a.to[0] > 0.9, `in the driver's seat, on the right, looking ahead: ${JSON.stringify(a)}`)
    await drag(90, 0); const turned = await g(); assert.ok(turned.to[2] < a.to[2] - 0.15, 'dragging to the right looks to the left'); assert.ok(Math.hypot(...turned.eye.map((v, i) => v - a.eye[i])) < 0.03, 'and the eyes stay in the seat')
    if (!touch) { await p.mouse.move(cx, cy); await p.mouse.wheel(0, -400); await still(); const z = await g(); assert.ok(z.fov < turned.fov * 0.75 && z.far < 0.05, 'the wheel zooms in without leaving the seat') }
    await p.button('Passenger').click(); await still(); const b2 = await g(); assert.ok(b2.eye[2] < -0.2 && Math.abs(b2.fov - a.fov) < 0.5, 'the other seat, with a fresh view')
    await p.button('Rear').click(); await still(); assert.ok((await g()).eye[0] < -1, 'the back seat'); await p.shot('rear')
    await load('Lamborghini-Urus-2021.json', 'Lamborghini'); await p.button('Sit inside').click(); await still(); const u = await g(); assert.ok(u.seated && u.eye[2] > 0.2 && u.eye[1] > 1.15 && u.eye[1] < 1.45); await p.shot('urus')
    for (const [f, n, tag, low = 1.1, high = 1.5] of [['Toyota-Crown-2026.json', 'Toyota Crown', 'crown'], ['Toyota-RAV4-2026.json', 'Toyota RAV4', 'rav4'], ['Toyota-Land-Cruiser-300.json', 'Toyota Land Cruiser 300', 'land-cruiser-300', 1.45, 1.6]]) { await load(f, n); await p.button('Sit inside').click(); await still(); const t = await g(); assert.ok(t.seated && t.eye[2] > 0.2 && t.eye[1] > low && t.eye[1] < high, `${n}: ${t.eye}`); await p.shot(tag) }
    // another car, and the steering wheel on its other side
    await load('Lexus-LX-2025.json', 'Lexus')
    assert.equal((await g()).seated, false, 'a new car is shown from outside'); await p.button('Sit inside').click(); await still(); assert.ok((await g()).eye[2] > 0.2); await p.shot('lexus')
    await p.key('Tune'); await p.button('Cabin').click(); await p.locator('.row', { hasText: 'Steering wheel' }).getByRole('button', { name: 'Left' }).click(); await p.ready(); await still(); assert.ok((await g()).eye[2] < -0.2, 'the driver moves with the steering wheel')
    await p.key('Dyno'); await p.key('Car'); await still(); assert.ok((await g()).seated, 'still in the seat after a look at the dyno')
    await p.key('Engine'); await still(); assert.equal((await g()).seated, false, 'the engine is looked at from outside'); await p.key('Car'); await still()
    await p.button('Sit inside').click(); await still(); await p.button('Outside').click(); await still(); const o = await g(); assert.ok(!o.seated && o.far > 2 && Math.abs(o.fov - out0.fov) < 0.1, 'and back out')
    await p.context().close()
  }))
  if (want('picture')) await Promise.all([['picture-pc', 940, 580, false], ['picture-phone', 390, 844, true]].map(async ([name, w, h, touch]) => {
    const p = await open(name, w, h, touch), view = (f) => p.evaluate(f)
    await view(() => { boostline.view.sharp = 1; boostline.view.stage.fine = 1; boostline.view.piece = 900; boostline.view.rich = false }) // quicker, and drawn in several pieces
    const take = async (label) => { const d = p.waitForEvent('download'); await p.button(label).click(); const f = await d, b = fs.readFileSync(await f.path()); await p.ready(); if (out) fs.writeFileSync(path.join(out, `${name}-${f.suggestedFilename()}`), b); return [f.suggestedFilename(), b] }
    /** Opens a picture and reads its size, the share of see-through points, and how much its colours vary. */
    const look = (b, type) => p.evaluate(async ([s, type]) => { const u = Uint8Array.from(atob(s), (c) => c.charCodeAt(0)), i = await createImageBitmap(new Blob([u], { type })), c = new OffscreenCanvas(200, Math.round((200 * i.height) / i.width)), g = c.getContext('2d'); g.drawImage(i, 0, 0, c.width, c.height); const d = g.getImageData(0, 0, c.width, c.height).data; let clear = 0, set = new Set(); for (let k = 0; k < d.length; k += 4) { if (!d[k + 3]) clear++; set.add((d[k] >> 4) * 256 + (d[k + 1] >> 4) * 16 + (d[k + 2] >> 4)) } return { w: i.width, h: i.height, clear: clear / (d.length / 4), colours: set.size, corner: [...d.slice(0, 4)] } }, [b.toString('base64'), type])
    const before = await view(() => boostline.view.camera.position.toArray())
    // the picture screen: a backdrop, a shape, a size and a file type
    await p.button('Photo studio').click(); await p.ready(); await p.fits('photo'); await p.button('Full HD').click(); await p.shot('studio')
    assert.equal(await view(() => boostline.view.stage.now), 'studio')
    await p.button(touch ? '9:16' : '16:9').click(); await p.button('JPEG').click()
    const [jn, jb] = await take('Save picture'), j = await look(jb, 'image/jpeg'); assert.match(jn, /\.jpg$/); assert.deepEqual([j.w, j.h], touch ? [1080, 1920] : [1920, 1080]); assert.ok(j.colours > 40, `a drawn picture: ${j.colours} colours`)
    await view(() => { boostline.pref.size = 640 }) // smaller from here on, only to save time
    // cut out: the model alone, on nothing
    await p.button('Cut out').click(); await p.ready(); assert.equal(await p.button('PNG').getAttribute('aria-pressed'), 'true', 'only PNG can be see-through')
    const [pn, pb] = await take('Save picture'), c = await look(pb, 'image/png'); assert.match(pn, /\.png$/); assert.ok(c.clear > 0.3 && c.clear < 0.95 && c.corner[3] === 0, `see-through around the model: ${c.clear}`)
    // HEIF: choosing it puts a background back; the file says it is one and has the right size
    await p.button('HEIF').click(); await p.ready(); assert.equal(await view(() => boostline.view.stage.now), 'white')
    const [hn, hb] = await take('Save picture'); assert.match(hn, /\.heic$/); assert.equal(hb.toString('latin1', 4, 12), 'ftypheic'); const at = hb.indexOf('ispe'); assert.deepEqual([hb.readUInt32BE(at + 8), hb.readUInt32BE(at + 12)], touch ? [360, 640] : [640, 360])
    if (!touch) { await p.button('Garage').click(); await p.ready(); await p.shot('garage'); await p.button('Design studio').click(); await p.ready(); await p.shot('design') }
    // changing the backdrop while the camera is still on its way into the seat keeps it looking ahead, at the dashboard
    await p.button("Driver's seat").click(); await p.button('Black').click(); await p.ready(); await view(() => boostline.view.arrive())
    assert.ok(await view(() => boostline.view.controls.target.x - boostline.view.camera.position.x > 0.005), 'the driver looks forward')
    await p.button('Corner').click()
    // only the engine, and back to the app as it was
    await p.button('Engine').first().click(); await p.ready(); assert.ok(await view(() => boostline.view.parts.filter((q) => q.group.visible).every((q) => q.sys !== 'body'))); await p.shot('engine')
    await p.button('Done').click(); assert.deepEqual(await view(() => [boostline.view.stage.now, boostline.view.parts.some((q) => q.group.visible && q.sys === 'body'), boostline.view.floor.visible]), [null, true, true])
    assert.ok((await view(() => boostline.view.camera.position.toArray())).every((v, i) => Math.abs(v - before[i]) < 0.05), `the camera goes back to ${before}`)
    // screenshots: what is on show, without buttons, on every screen that shows something
    await p.button('PNG').count().then((n) => assert.equal(n, 0)); const [sn, sb] = await take('Screenshot'); assert.match(sn, /\.heic$/, 'the last file type is kept'); assert.ok(sb.length > 5000)
    await p.key('Map'); assert.match((await take('Screenshot'))[0], /fuel-map\.heic$/); await p.key('Dyno'); assert.match((await take('Screenshot of the graph'))[0], /dyno\.heic$/)
    await p.context().close()
  }))
  assert.deepEqual(errors, [])
  console.log(part + ': browser checks passed'); await b.close()
})().catch((e) => { console.error(e); process.exit(1) })
