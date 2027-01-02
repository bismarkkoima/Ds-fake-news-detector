// Windows app: one window around the same offline page the phone uses.
const { app, BrowserWindow, Menu, ipcMain } = require('electron')
const fs = require('node:fs')
const path = require('node:path')

/** A free file name in the folder, adding (2), (3)... instead of writing over an older file. */
function free(dir, name) {
  fs.mkdirSync(dir, { recursive: true })
  const { name: n, ext } = path.parse(name)
  for (let i = 1; ; i++) { const f = path.join(dir, i === 1 ? name : `${n} (${i})${ext}`); if (!fs.existsSync(f)) return f }
}

if (!app.requestSingleInstanceLock()) app.quit()
// nothing in this app needs the internet, so stop the browser engine from fetching its own extras
for (const f of ['disable-component-update', 'disable-background-networking', 'disable-domain-reliability', 'no-pings']) app.commandLine.appendSwitch(f)
app.whenReady().then(() => {
  Menu.setApplicationMenu(null)
  const w = new BrowserWindow({
    width: 1366, height: 820, minWidth: 900, minHeight: 560, backgroundColor: '#000000', autoHideMenuBar: true, title: 'Boostline',
    webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true, spellcheck: false, autoplayPolicy: 'no-user-gesture-required', preload: path.join(__dirname, 'bridge.cjs') },
  })
  // files go straight to a Boostline folder, without a question each time: pictures to Pictures, the rest to Downloads
  const waiting = []
  ipcMain.handle('saved', () => new Promise((done) => waiting.push(done)))
  w.webContents.session.on('will-download', (_, item) => {
    const answer = waiting.shift() ?? (() => {}), name = path.basename(item.getFilename()), where = /\.(png|jpe?g|heic)$/i.test(name) ? 'pictures' : 'downloads'
    try { item.setSavePath(free(path.join(app.getPath(where), 'Boostline'), name)) } catch { item.cancel(); return answer('') }
    item.once('done', (_, state) => answer(state === 'completed' ? `${where === 'pictures' ? 'Pictures' : 'Downloads'}/Boostline/${path.basename(item.getSavePath())}` : ''))
  })
  w.loadFile(app.isPackaged ? path.join(__dirname, 'web/index.html') : path.join(__dirname, '../dist/index.html'))
  // the app is offline: never open other pages inside it
  w.webContents.on('will-navigate', (e) => e.preventDefault())
  w.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  w.webContents.on('before-input-event', (e, k) => {
    if (k.type === 'keyDown' && k.key === 'F11') { w.setFullScreen(!w.isFullScreen()); e.preventDefault() }
  })
  app.on('second-instance', () => { if (w.isMinimized()) w.restore(); w.focus() })
})
app.on('window-all-closed', () => app.quit())
