// Files that arrive whole. Over HTTP (get), to disk and checked. A connection that is cut, goes quiet, or a drive that is full always ends it with an error
// (stream.pipeline), and it is tried again: a short break on the network leaves nothing missing.
const http = require('http'), fs = require('fs'), crypto = require('crypto'), { pipeline } = require('stream/promises'), { Transform } = require('stream');
const full = (e) => e && (e.code === 'ENOSPC' || e.code === 'EDQUOT');
async function once(url, to, { hash, read, quiet = 30000 } = {}) {
  const part = to + '.part', h = crypto.createHash('sha256');
  try {
    const res = await new Promise((resolve, reject) => { const r = http.get(url, { timeout: quiet }, resolve); r.on('timeout', () => r.destroy(new Error('the connection stopped'))); r.on('error', reject); });
    if (res.statusCode !== 200) { res.resume(); throw Object.assign(new Error('it answered ' + res.statusCode), { code: res.statusCode }); }
    const want = +res.headers['content-length']; let got = 0;
    await pipeline(res, new Transform({ transform(d, _e, next) { got += d.length; h.update(d); if (read) read(d.length); next(null, d); } }), fs.createWriteStream(part));
    if (want >= 0 && got !== want) throw new Error('the connection was cut');
    const sum = h.digest('hex'); if (hash && sum !== hash) throw new Error('it arrived damaged');
    fs.renameSync(part, to); return sum;
  } catch (e) { fs.rmSync(part, { force: true }); throw e; }
}
async function get(url, to, o = {}) {
  const tries = o.tries || 4;
  for (let k = 1; ; k++) { let n = 0; const back = () => { if (o.read && n) o.read(-n); };
    try { return await once(url, to, Object.assign({}, o, { read: (d) => { n += d; if (o.read) o.read(d); } })); }
    catch (e) { back(); if (k >= tries || full(e) || e.code === 404 || o.stop && o.stop()) throw full(e) ? Object.assign(new Error('the drive is full'), { code: e.code }) : e; await new Promise((r) => setTimeout(r, (o.wait || 1000) * k)); } }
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
module.exports = { get, save, partOf };
