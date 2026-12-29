// NDI sources as a Live input, and pictures of other programs on this computer (Spout on Windows, Syphon on a Mac:
// native/swshare.c and .m work in the same way as swndi; `share` true means them). The bundled swndi helper (native/swndi.c) finds and receives them with the NDI
// runtime installed on this computer, and serves the pictures to this computer's own page only (127.0.0.1, with
// a key that changes every time). One helper lists the sources while someone looks; one runs for each source shown.
const { spawn } = require('child_process');
const fs = require('fs'), path = require('path'), net = require('net');

module.exports = ({ app, ipcMain, send }) => {
  const exe = (share) => {
    const n = (share ? 'swshare' : 'swndi') + (process.platform === 'win32' ? '.exe' : '');
    return [path.join(__dirname, 'bin', n), global.STAGEWALL_INSTALLED && path.join(global.STAGEWALL_INSTALLED, 'bin', n)].find((p) => p && fs.existsSync(p)) || null;
  };
  const lines = (p, cb) => { let b = ''; p.stdout.setEncoding('utf8'); p.stdout.on('data', (d) => { b += d; let i; while ((i = b.indexOf('\n')) >= 0) { const l = b.slice(0, i); b = b.slice(i + 1); try { cb(JSON.parse(l)); } catch (e) {} } }); };
  const start = (arg, share) => { const e = exe(share); if (!e) return null; const p = spawn(e, [arg], { stdio: ['pipe', 'pipe', 'ignore'], windowsHide: true }); p.on('error', () => {}); p.stdin.on('error', () => {}); return p; };
  const stop = (p) => { try { p.stdin.end(); } catch (e) {} setTimeout(() => { try { if (p.exitCode === null) p.kill(); } catch (e) {} }, 1500).unref(); };

  // the sources on the network: asked for again and again while a list is open; the helper stops a minute after the last time
  const look = [false, true].map((share) => {
  let list = null, state = { sources: [], error: null, known: false }, off = 0, retry = 0;
  return { end: () => { if (list) stop(list); list = null; }, ask: async () => {
    clearTimeout(off); off = setTimeout(() => { if (list) { stop(list); list = null; } }, 60000);
    if (!list && Date.now() > retry) {
      const p = list = start('list', share);
      if (!p) { state = { sources: [], error: 'helper', known: true }; retry = Date.now() + 60000; } else {
        lines(p, (m) => { if (list !== p) return; state = { sources: m.sources || [], error: m.error || null, known: true }; send('ndi', { t: 'list', state, share }); });
        p.on('close', () => { if (list === p) { list = null; retry = Date.now() + 5000; } });
        for (let k = 0; k < 30 && !state.known; k++) await new Promise((r) => setTimeout(r, 100));
      }
    }
    return state;
  } };
  });
  ipcMain.handle('ndi-sources', (_e, share) => look[share ? 1 : 0].ask());

  // receive one source; the page gets the address to read its pictures from
  const on = new Map(); let n = 0;
  ipcMain.handle('ndi-open', (_e, name, share) => new Promise((res) => {
    name = String(name || '').replace(/[\r\n]/g, ' ').slice(0, 900); const p = start('recv', share); if (!p) return res({ error: 'helper' });
    const id = 'n' + (++n); on.set(id, p); let told = false; const tell = (r) => { if (!told) { told = true; res(r); } };
    lines(p, (m) => {
      if (m.port) tell({ id, url: `http://127.0.0.1:${m.port}/${m.key}` });
      else if (m.error && m.error !== 'format') { tell({ error: m.error }); }
      else send('ndi', Object.assign({ t: 'state', id }, m));
    });
    p.on('close', () => { on.delete(id); tell({ error: 'stopped' }); send('ndi', { t: 'end', id }); });
    p.stdin.write(name + '\n'); setTimeout(() => tell({ error: 'no answer' }), 15000);
  }));
  ipcMain.on('ndi-close', (_e, id) => { const p = on.get(id); if (p) { on.delete(id); stop(p); } });
  // send pictures of the page under a name of their own: one at a time, answered when it has gone out
  const out = new Map();
  ipcMain.handle('ndi-frame', (_e, id, pic) => new Promise((res) => {
    const o = out.get(id); if (!o || o.wait || !(pic instanceof Uint8Array)) return res(false); o.wait = res;
    o.s.write(`POST /${o.key} HTTP/1.1\r\nContent-Length: ${pic.byteLength}\r\n\r\n`); o.s.write(Buffer.from(pic.buffer, pic.byteOffset, pic.byteLength));
  }));
  ipcMain.handle('ndi-send', (_e, name, share) => new Promise((res) => {
    name = String(name || 'StageWall').replace(/[\r\n]/g, ' ').slice(0, 200); const p = start('send', share); if (!p) return res({ error: 'helper' });
    const id = 'o' + (++n); on.set(id, p); let told = false; const tell = (r) => { if (!told) { told = true; res(r); } };
    lines(p, (m) => { if (m.port) { const s = net.connect(m.port, '127.0.0.1', () => tell({ id })); s.setNoDelay(true); s.on('error', () => {}); out.set(id, { s, key: m.key, wait: null });
      s.on('data', () => { const o = out.get(id); if (o && o.wait) { const w = o.wait; o.wait = null; w(true); } }); s.on('close', () => { const o = out.get(id); out.delete(id); if (o && o.wait) o.wait(false); }); }
    else if (m.error) tell({ error: m.error }); else send('ndi', Object.assign({ t: 'sent', id }, m)); });
    p.on('close', () => { on.delete(id); const o = out.get(id); if (o) o.s.destroy(); tell({ error: 'stopped' }); send('ndi', { t: 'send-end', id }); });
    p.stdin.write(name + '\n'); setTimeout(() => tell({ error: 'no answer' }), 15000);
  }));
  const all = () => { for (const l of look) l.end(); for (const p of on.values()) stop(p); on.clear(); };
  // a page that reloads starts with nothing open
  ipcMain.on('ndi-reset', all); app.on('will-quit', all);
};
