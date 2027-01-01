// Live inputs of this program itself: a web page (in a window of its own that nobody sees), and a live video stream (streams.js).
//   input-open 'web', { url, w, h } → { id, source }: the page takes the picture of that window by `source`
//   input-open 'stream', address    → { id }; then 'input' messages { id, codec, head } | { id, key, ts, data } | { id, end }
// A web page here is a visitor like in any browser: no access to StageWall or to files, nothing it asks for is allowed, no sound.
const streams = require('./streams.js');
module.exports = ({ app, ipcMain, getWin, BrowserWindow, local }) => {
  const on = new Map(); let n = 0;
  const send = (m) => { const w = getWin(); if (w && !w.isDestroyed()) w.webContents.send('input', m); };
  const shut = (id) => { const x = on.get(id); if (x) { on.delete(id); x.close(); } if (![...on.values()].some((y) => y.inn)) streams.stop(); };
  let set = false;
  async function web({ url, w, h }) {
    let u; try { u = new URL(String(url)); } catch (e) { return { error: 'this address isn\'t written correctly' }; } if (!/^https?:$/.test(u.protocol)) return { error: 'only http and https addresses can be shown' };
    const size = (v, d) => Math.max(16, Math.min(8192, Math.round(+v) || d)), main = getWin(); if (!main) return { error: 'closed' }; const part = 'persist:web-input';
    const p = new BrowserWindow({ show: false, frame: false, width: size(w, 1920), height: size(h, 1080), useContentSize: true, enableLargerThanScreen: true, skipTaskbar: true, backgroundColor: '#000000', webPreferences: { partition: part, sandbox: true, contextIsolation: true, nodeIntegration: false, backgroundThrottling: false, devTools: false } }), c = p.webContents, id = 'w' + (++n);
    if (!set) { set = true; c.session.setPermissionRequestHandler((_w, what, cb, d) => cb(what === 'display-capture' && /^file:/.test(d.securityOrigin || ''))); /* (StageWall itself takes its picture) */ c.session.setPermissionCheckHandler(() => false); c.session.on('will-download', (e) => e.preventDefault()); }
    c.setAudioMuted(true); c.setWindowOpenHandler(() => ({ action: 'deny' })); for (const ev of ['will-navigate', 'will-redirect', 'will-frame-navigate']) c.on(ev, (e) => { if (!/^(https?:|about:|blob:|data:)/.test(e.url || '')) e.preventDefault(); }); c.on('login', (e) => e.preventDefault());
    let gone = false, t = 0, bad = null; /* (what went wrong before StageWall's page knows the id) */ const load = () => { if (!gone) c.loadURL(u.href).catch(() => {}); }, again = (why, ms = 5000) => { if (gone) return; bad = why; send({ id, err: why, blank: true }); clearTimeout(t); t = setTimeout(load, ms); };
    c.on('did-fail-load', (_e, code, text, _u, top) => { if (top && code !== -3) again(text === 'ERR_INTERNET_DISCONNECTED' ? 'no internet' : String(text).replace(/^ERR_/, '').replace(/_/g, ' ').toLowerCase()); }); c.on('did-navigate', (_e, _u, code) => { if (code >= 500) again('the server answers ' + code, 15000); else if (code > 0) send({ id, err: code >= 400 ? 'the server answers ' + code : null }); }); c.on('render-process-gone', () => again('the page stopped', 1000)); c.on('unresponsive', () => { try { c.forcefullyCrashRenderer(); } catch (e) {} });
    p.setContentSize(size(w, 1920), size(h, 1080)); const there = new Promise((y) => { c.once('did-navigate', y); c.once('did-fail-load', y); setTimeout(y, 8000); }); load(); on.set(id, { close: () => { gone = true; clearTimeout(t); if (!p.isDestroyed()) p.destroy(); } }); main.once('closed', () => shut(id));
    await there; if (gone || main.isDestroyed()) return { error: 'closed' }; await new Promise((y) => setTimeout(y, 50)); // (the address below is that of the page which is there now)
    return { id, err: bad, source: c.getMediaSourceId(main.webContents) }; }
  async function stream(a) {
    a = String(a || '').trim().slice(0, 900); const inn = a.startsWith('in:'); if (inn) { const r = await streams.serve(local); if (!r.ok) return { error: r.error }; }
    const id = 's' + (++n), early = []; let told = false; const x = streams.open(a, (m) => { m.id = id; if (!told) early.push(m); else send(m); if (m.end) on.delete(id); }); on.set(id, { close: x.close, inn }); setTimeout(() => { told = true; for (const m of early) send(m); }, 0); return { id }; } // (the page has to know the id first)
  ipcMain.handle('input-open', async (_e, kind, v) => { try { return await (kind === 'web' ? web(v || {}) : stream(v)); } catch (e) { return { error: e.message }; } });
  ipcMain.on('input-close', (_e, id) => shut(id));
  const all = () => { for (const id of [...on.keys()]) shut(id); }; ipcMain.on('input-reset', all); app.on('will-quit', all);
};
