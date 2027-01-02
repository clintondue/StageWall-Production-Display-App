// StageWall Display: the frames of its videos straight from the disk. A small process of its own reads them and hands them to the page's video
// workers, without the local web server (chromium/net.js) in between; that one still serves everything else, and the frames too when this can't.
//   page -> worker port {id, h: the file's fingerprint, a: from, n: how many bytes} -> {id, b: the bytes, or null}
const fs = require('fs');
if (process.parentPort) { // the process that reads
  const main = process.parentPort, F = new Map(), ask = new Map(); let n = 0; // F: fingerprint -> {fd, at, use}, or the promise of it
  const KEEP = 5000; // looked up again after this: the file may have been replaced or thrown away
  const shut = (o) => { if (o && o.old && !o.use) { o.old = false; fs.close(o.fd, () => {}); } };
  const open = (h) => { let p = F.get(h); if (p) return p;
    p = new Promise((res) => { const id = ++n; ask.set(id, res); main.postMessage({ id, h }); }).then((f) => f && new Promise((res) => fs.open(f, 'r', (e, fd) => res(e ? null : { fd, use: 0 }))));
    F.set(h, p); p.then((o) => { if (!o) { F.delete(h); return; } setTimeout(() => { F.delete(h); o.old = true; shut(o); }, KEEP); }); return p; };
  const read = (fd, b, a) => new Promise((res) => { const go = (at) => fs.read(fd, b, at, b.length - at, a + at, (e, k) => (e || !k ? res(false) : at + k < b.length ? go(at + k) : res(true))); go(0); });
  const serve = (port) => { port.on('message', async ({ data: m }) => { let b = null, o = null;
    try { if (/^[0-9a-f]{64}$/.test(m.h) && m.a >= 0 && m.n > 0 && m.n < 2 ** 30 && (o = await open(m.h))) { o.use++; try { b = new Uint8Array(new ArrayBuffer(m.n)); if (!await read(o.fd, b, m.a)) b = null; } finally { o.use--; shut(o); } } } catch (e) { b = null; }
    port.postMessage({ id: m.id, b }); }); port.start(); };
  main.on('message', (e) => { if (e.ports.length) { e.ports.forEach(serve); return; } const f = ask.get(e.data.id); ask.delete(e.data.id); if (f) f(e.data.f); });
} else module.exports = ({ ipcMain, getWin, fileOf }) => { // in the app: only files that fileOf() knows are opened
  const { utilityProcess, MessageChannelMain } = require('electron'); let kid = null, want = 0, fails = 0;
  const give = () => { const w = getWin(); if (!kid || !want || !w || w.isDestroyed()) return; const A = [], B = []; for (let i = 0; i < want; i++) { const c = new MessageChannelMain(); A.push(c.port1); B.push(c.port2); } kid.postMessage(0, A); w.webContents.postMessage('frames', 0, B); };
  const start = () => { const k = kid = utilityProcess.fork(__filename, [], { serviceName: 'StageWall video frames' });
    k.on('message', (m) => { let f = null; try { f = fileOf(m.h); } catch (e) {} k.postMessage({ id: m.id, f }); }); k.once('spawn', give);
    k.once('exit', () => { if (kid !== k) return; kid = null; if (++fails < 5) setTimeout(() => { if (!kid && want) start(); }, 1000); }); };
  ipcMain.on('frames-open', (e, n) => { const w = getWin(); if (!w || e.sender !== w.webContents) return; want = Math.max(1, Math.min(16, n | 0)); if (kid) give(); else start(); });
};
