// Lets the page ask where a file it just saved ended up.
const { contextBridge, ipcRenderer } = require('electron')
contextBridge.exposeInMainWorld('BoostPC', { saved: (name) => ipcRenderer.invoke('saved', String(name)) })
