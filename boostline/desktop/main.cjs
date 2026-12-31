// Windows app: one window around the same offline page the phone uses.
const { app, BrowserWindow, Menu } = require('electron')
const path = require('node:path')

if (!app.requestSingleInstanceLock()) app.quit()
// nothing in this app needs the internet, so stop the browser engine from fetching its own extras
for (const f of ['disable-component-update', 'disable-background-networking', 'disable-domain-reliability', 'no-pings']) app.commandLine.appendSwitch(f)
app.whenReady().then(() => {
  Menu.setApplicationMenu(null)
  const w = new BrowserWindow({
    width: 1366, height: 820, minWidth: 900, minHeight: 560, backgroundColor: '#000000', autoHideMenuBar: true, title: 'Boostline',
    webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true, spellcheck: false, autoplayPolicy: 'no-user-gesture-required' },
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
