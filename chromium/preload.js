// Gives the page the computer's displays (Output Mapping "Device" menu) and the Director / display-computer link.
const { contextBridge, ipcRenderer, webUtils } = require('electron');
contextBridge.exposeInMainWorld('stagewall', {
  // show control: commands from OSC / HTTP, and what is playing for /status
  control: { on: (cb) => { ipcRenderer.on('control', (_e, m) => cb(m)); }, status: (s) => ipcRenderer.send('control-status', s), info: () => ipcRenderer.invoke('control-info'), artnet: (on) => ipcRenderer.invoke('control-artnet', !!on) },
  // this app's version and build code (see build.js)
  build: (() => { try { return ipcRenderer.sendSync('build-info'); } catch (e) { return null; } })(),
  displays: () => ipcRenderer.invoke('displays'),
  onDisplaysChanged: (cb) => { ipcRenderer.on('displays-changed', () => cb()); },
  // the file on disk behind a loaded media file, so the Director can serve it without copying
  gpu: { get: () => ipcRenderer.invoke('gpu-get'), on: (cb) => ipcRenderer.on('gpu', (_e, v) => cb(v)) },
  onWinState: (cb) => ipcRenderer.on('win-state', (_e, st) => cb(st)),
  filePath: (f) => { if (f && f.__path) return String(f.__path); try { return webUtils.getPathForFile(f) || ''; } catch (e) { return ''; } },
  hz: {
    refresh: () => ipcRenderer.invoke('hz-refresh'),
    set: (id, rate) => ipcRenderer.invoke('hz-set', id, rate),
    can: () => ipcRenderer.invoke('hz-can'),
  },
  convert: {
    run: (p) => ipcRenderer.invoke('conv-run', p),
    put: (id, buf, first) => ipcRenderer.invoke('conv-put', id, buf, first),
    png: (name, buf) => ipcRenderer.invoke('conv-png', name, buf),
    cancel: (id) => ipcRenderer.invoke('conv-cancel', id),
    onProgress: (cb) => { ipcRenderer.on('conv-progress', (_e, m) => cb(m)); },
  },
  prj: {
    has: (rel) => ipcRenderer.invoke('prj-has', rel),
    root: () => ipcRenderer.invoke('prj-root'),
    create: (name) => ipcRenderer.invoke('prj-new', name),
    importAs: (name) => ipcRenderer.invoke('prj-import', name),
    save: (p) => ipcRenderer.invoke('prj-save', p),
    read: (file) => ipcRenderer.invoke('prj-read', file),
    last: () => ipcRenderer.invoke('prj-last'),
    close: () => ipcRenderer.invoke('prj-close'),
    exportZip: (p) => ipcRenderer.invoke('prj-export', p),
    saveFiles: (p) => ipcRenderer.invoke('save-files', p),
    showFile: (f) => ipcRenderer.invoke('show-file', f),
    history: (file) => ipcRenderer.invoke('prj-history', file),
    historyRestore: (file, name) => ipcRenderer.invoke('prj-history-restore', file, name),
    onExportProgress: (cb) => { ipcRenderer.removeAllListeners('prj-export-progress'); ipcRenderer.on('prj-export-progress', (_e, f) => cb(f)); },
  },
  // Director and display computers (net.js)
  net: {
    info: () => ipcRenderer.invoke('net-info'),
    set: (o) => ipcRenderer.invoke('net-set', o),
    show: (p) => ipcRenderer.invoke('dir-show', p),
    send: (m) => ipcRenderer.send('dir-send', m),
    players: () => ipcRenderer.invoke('dir-players'),
    forget: (id) => ipcRenderer.send('dir-forget', id),
    onPlayers: (cb) => { ipcRenderer.on('dir-players', (_e, l) => cb(l)); },
    found: () => ipcRenderer.invoke('dir-found'),
    onFound: (cb) => { ipcRenderer.on('dir-found', (_e, l) => cb(l)); },
    adopt: (id, pass) => ipcRenderer.invoke('dir-adopt', id, pass),
    others: () => ipcRenderer.invoke('dir-others'),
    setPass: (p) => ipcRenderer.invoke('disp-set-pass', p),
    hasPass: () => ipcRenderer.invoke('disp-has-pass'),
    release: (id) => ipcRenderer.invoke('dir-release', id),
    power: (id, action) => ipcRenderer.invoke('dir-power', id, action),
    onPower: (cb) => { ipcRenderer.on('disp-power', (_e, a) => cb(a)); },
    update: (id) => ipcRenderer.invoke('dir-update', id),
    onUpdateProgress: (cb) => { ipcRenderer.on('disp-update-progress', (_e, p) => cb(p)); },
    onConnect: (cb) => { ipcRenderer.on('disp-connect', (_e, d) => cb(d)); },
    onRelease: (cb) => { ipcRenderer.on('disp-release', (_e, d) => cb(d)); },
    state: (st) => ipcRenderer.send('disp-state', st),
    fetch: (p) => ipcRenderer.invoke('disp-fetch', p),
    mediaUsage: (keep) => ipcRenderer.invoke('disp-media-usage', keep),
    clean: (keep) => ipcRenderer.invoke('disp-clean', keep),
    onProgress: (cb) => { ipcRenderer.on('disp-progress', (_e, d) => cb(d)); },
    limit: (mbit) => ipcRenderer.send('dir-limit', mbit),
    onError: (cb) => { ipcRenderer.on('dir-error', (_e, m) => cb(m)); ipcRenderer.on('disp-error', (_e, m) => cb(m)); },
    directors: () => ipcRenderer.invoke('disp-directors'),
    onDirectors: (cb) => { ipcRenderer.on('disp-directors', (_e, l) => cb(l)); }
  }
});
