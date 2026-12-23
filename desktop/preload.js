const { contextBridge, ipcRenderer: r } = require('electron');
contextBridge.exposeInMainWorld('yeobaekDesktop', {
  login: ask => r.invoke('login', ask),
  theme: mode => r.invoke('theme', mode),
  logout: () => r.invoke('logout'),
  request: o => r.invoke('request', o),
  checkUpdate: () => r.invoke('checkUpdate'),
  installUpdate: () => r.invoke('installUpdate'),
  onUpdateReady: f => { r.on('update-ready', (_, v) => f(v)); },
  onClosing: f => { r.on('closing', async () => { try { await f(); } catch (e) { console.error('closing', e); } finally { r.invoke('flushed'); } }); }
});
