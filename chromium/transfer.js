// Files that arrive whole. Over HTTP (get), to disk and checked. A connection that is cut, goes quiet, or a drive that is full always ends it with an error,
// and it is tried again: a short break on the network leaves nothing missing. A file with a known checksum comes in pieces over several connections at once; they
// are written in their order, so what is there (.part) is always its beginning, and a download that was cut goes on from there, also after a restart.
const http = require('http'), fs = require('fs'), crypto = require('crypto'), { pipeline } = require('stream/promises'), { Transform } = require('stream');
const PIECE = 8 << 20, LINES = 4, agent = new http.Agent({ keepAlive: true, maxSockets: 6 });
const full = (e) => e && (e.code === 'ENOSPC' || e.code === 'EDQUOT'), cut = () => new Error('the connection was cut'), answered = (c) => Object.assign(new Error('it answered ' + c), { code: c }), damaged = () => Object.assign(new Error('it arrived damaged'), { code: 'DAMAGED' });
const ask = (url, quiet, o, got) => new Promise((resolve, reject) => { const r = http.get(url, Object.assign({ timeout: quiet }, o), resolve); r.on('timeout', () => r.destroy(new Error('the connection stopped'))); r.on('error', reject); if (got) got(r); });
// the whole file, one after the other
async function whole(res, to, { hash, read }) {
  const part = to + '.part', h = crypto.createHash('sha256');
  try {
    if (res.statusCode !== 200) { res.resume(); throw answered(res.statusCode); }
    const want = +res.headers['content-length']; let got = 0;
    await pipeline(res, new Transform({ transform(d, _e, next) { got += d.length; h.update(d); read(d.length); next(null, d); } }), fs.createWriteStream(part));
    if (want >= 0 && got !== want) throw cut();
    const sum = h.digest('hex'); if (hash && sum !== hash) throw damaged();
    fs.renameSync(part, to); return sum;
  } catch (e) { fs.rmSync(part, { force: true }); throw e; }
}
async function pieces(url, to, { hash, read, quiet }) {
  const part = to + '.part', h = crypto.createHash('sha256'), open = new Set(), f = await fs.promises.open(part, 'a+'); let keep = true; /* (also where the other side doesn't know the file just now: it may be starting again) */
  try {
    // what came before the break
    let at = Math.max(0, Math.floor(((await f.stat()).size - 1) / PIECE) * PIECE); await f.truncate(at);
    for (let p = 0; p < at;) { const { bytesRead, buffer } = await f.read(Buffer.allocUnsafe(1 << 20), 0, Math.min(1 << 20, at - p), p); if (!bytesRead) throw damaged(); h.update(buffer.subarray(0, bytesRead)); p += bytesRead; } read(at);
    let total = Infinity, turn = Promise.resolve(), plain = null;
    const piece = async (a) => {
      let r; const res = await ask(url, quiet, { agent, headers: { Range: `bytes=${a}-${a + PIECE - 1}` } }, (x) => { r = x; open.add(r); });
      if (res.statusCode === 200 && total === Infinity) { open.delete(r); plain = res; return null; } // a StageWall without pieces
      const n = +res.headers['content-length'], all = +(/\/(\d+)$/.exec(res.headers['content-range'] || '') || [])[1]; if (res.statusCode !== 206) { res.resume(); throw answered(res.statusCode); } if (!(all > a) || n !== Math.min(PIECE, all - a)) { r.destroy(); throw damaged(); }
      total = all; const b = Buffer.allocUnsafe(n); let k = 0;
      await new Promise((ok, bad) => { res.on('data', (d) => { if (k + d.length > n) return r.destroy(); d.copy(b, k); k += d.length; read(d.length); }); res.on('end', () => (k === n ? ok() : bad(cut()))); res.on('error', () => bad(cut())); res.on('close', () => bad(cut())); });
      open.delete(r); return b; };
    const put = async (b) => { for (let p = 0; p < b.length; p += 1 << 20) { const d = b.subarray(p, p + (1 << 20)); h.update(d); for (let k = 0; k < d.length;) k += (await f.write(d, k, d.length - k)).bytesWritten; } };
    let next = at; const b0 = await piece(next); if (plain) { read(-at); await f.close(); return await whole(plain, to, { hash, read }); } await put(b0); next += PIECE;
    const line = async () => { while (next < total) { const a = next, before = turn; let mine; next += PIECE; turn = new Promise((ok) => { mine = ok; }); const b = await piece(a); await before; await put(b); mine(); } };
    await Promise.all(Array.from({ length: LINES }, line));
    if (h.digest('hex') !== hash) throw damaged(); await f.close(); fs.renameSync(part, to); return hash;
  } catch (e) { keep = !full(e) && e.code !== 'DAMAGED' && !!(await f.stat().catch(() => ({}))).size; for (const r of open) r.destroy(); throw e; } finally { await f.close().catch(() => {}); if (!keep) fs.rmSync(part, { force: true }); }
}
const going = new Map(); // place → what is on its way there: who asks for it again waits for the same one
function get(url, to, o = {}) {
  let G = going.get(to); if (G) { G.who.push(o); if (o.read && G.n) o.read(G.n); return G.p; }
  G = { n: 0, who: [o] }; const read = (d) => { G.n += d; for (const w of G.who) if (w.read && d) w.read(d); }, quiet = o.quiet || 30000, size = () => { try { return fs.statSync(to + '.part').size; } catch (e) { return 0; } };
  G.p = (async () => { let best = 0;
    for (let k = 1; ; k++) {
      try { return o.hash ? await pieces(url, to, { hash: o.hash, read, quiet }) : await whole(await ask(url, quiet), to, { read }); }
      catch (e) { read(-G.n); const s = size(); if (s > best) { best = s; k = 1; } if (k >= (o.tries || 4) || full(e) || e.code === 404 || G.who.every((w) => w.stop && w.stop())) throw full(e) ? Object.assign(new Error('the drive is full'), { code: e.code }) : e; await new Promise((r) => setTimeout(r, (o.wait || 1000) * k)); } }
  })().finally(() => going.delete(to));
  going.set(to, G); return G.p;
}
// a file that has to survive a power cut: written beside its place, forced onto the disk, then put there
function save(file, data, mode) {
  const tmp = file + '.tmp', fd = fs.openSync(tmp, 'w', mode);
  try { fs.writeFileSync(fd, data); fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
  fs.renameSync(tmp, file);
}
// ?part=start-end&as=type: a piece of a file, served as if it were a file of its own (a video inside a presentation)
function partOf(u, size, type) {
  const m = /^(\d+)-(\d+)$/.exec(u.searchParams.get('part') || ''); if (!m) return { a: 0, size, type };
  const a = Math.min(+m[1], size), b = Math.min(+m[2], size); return { a, size: Math.max(0, b - a), type: String(u.searchParams.get('as') || type).replace(/[^\w/.+-]/g, '') };
}
module.exports = { get, going, save, partOf };
