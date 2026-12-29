// StageWall's own presentation player: PowerPoint files without PowerPoint. The slides are drawn by LibreOffice's engine
// (player/bin/dsoffice, from @deepseek-ai/libreoffice-kit, MPL 2.0) in a process of its own that has no window; it sends finished pictures, and the page
// shows them as a layer. The page has already turned every click animation into a step of its own, so a step is a "part" here.
const fs = require('fs'), path = require('path'), os = require('os'), { spawn, execFileSync } = require('child_process');
const WIN = process.platform === 'win32', EXE = WIN ? 'dsoffice.exe' : 'dsoffice';
// the engine's own files, where its prebuilds.json says: on a Mac they are inside a bundle
const PROG = process.platform === 'darwin' ? path.join('program', 'LibreOfficeDev.app', 'Contents', 'Resources') : path.join('program', 'program');

let where; // the folder with bin/ and program/
function home() {
  if (where !== undefined) return where;
  const L = [process.env.STAGEWALL_PLAYER, process.resourcesPath && path.join(process.resourcesPath, 'player')];
  if (WIN) { // StageWall Production uses the copy that its setup installs with StageWall Display
    const dir = path.dirname(process.execPath); L.push(path.join(dir, '..', 'StageWall Display', 'resources', 'player'));
    if (process.env.ProgramFiles) L.push(path.join(process.env.ProgramFiles, 'StageWall Display', 'resources', 'player'));
    try { const m = /InstallDir\s+REG_SZ\s+(.+)/.exec(String(execFileSync('reg', ['query', 'HKLM\\Software\\StageWall Display', '/v', 'InstallDir', '/reg:32'], { windowsHide: true, timeout: 4000, stdio: ['ignore', 'pipe', 'ignore'] }))); if (m) L.push(path.join(m[1].trim(), 'resources', 'player')); } catch (e) {}
  }
  return where = L.find((d) => d && fs.existsSync(path.join(d, 'bin', EXE)) && fs.existsSync(path.join(d, PROG))) || null;
}
const testFonts = () => { if (WIN || process.platform === 'darwin') return []; const R = [], go = (d, n) => { try { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const f = path.join(d, e.name); if (e.isDirectory() && n) go(f, n - 1); else if (/(Carlito|LiberationSans|DejaVuSans)-?(Regular|Bold)?\.ttf$/i.test(e.name)) R.push(f); } } catch (e) {} }; go('/usr/share/fonts', 5); return R.slice(0, 12); };

// one file, opened: tell({t:'frame'|'at'|'gone', …})
class Show {
  constructor(p, tell) { Object.assign(this, { p, tell, w: p.w, h: p.h, n: 0, wait: new Map(), steps: p.steps || null, k: 0, seen: 0, fade: 0, alike: 0, last: null, hot: 0, dead: false, buf: [], len: 0 }); }
  // scene: the page draws the slides and moves what is on them. This only keeps the place; the engine starts when there is something the page can't draw (`paint`)
  async open() {
    if (!this.p.scene) return this.engine();
    const { parts } = this.p; if (!parts.reduce((n, b) => n + b.length, 0)) throw new Error('the file is empty');
    this.dir = fs.mkdtempSync(path.join(os.tmpdir(), 'stagewall-play-')); this.p.file = path.join(this.dir, 'in'); this.p.parts = null; for (const b of parts) await fs.promises.appendFile(this.p.file, b);
    if (this.dead) { this.clean(); throw new Error('it was closed'); } this.held = !!this.p.hold;
    this.k = Math.max(0, Math.min(this.steps.length - 1, this.first(this.p.at || 1))); this.up = true; this.tell(this.at()); return { slides: this.slides() };
  }
  async engine() {
    const d = home(); if (!d) throw new Error('the presentation player isn\'t installed on this computer');
    this.dir = this.dir || fs.mkdtempSync(path.join(os.tmpdir(), 'stagewall-play-')); for (const x of ['p', 's']) fs.mkdirSync(path.join(this.dir, x), { recursive: true });
    // the presentation: pieces from the page, or the file as it is
    const { parts, file } = this.p, size = file ? fs.statSync(file).size : parts.reduce((n, b) => n + b.length, 0); this.p.parts = null; if (!size) throw new Error('the file is empty');
    const args = ['--operation', 'edit', '--program-directory', path.join(d, PROG), '--input-bytes', String(size), '--input-format', this.p.format,
      '--scratch-directory', path.join(this.dir, 's'), '--profile-directory', path.join(this.dir, 'p'), '--max-output-bytes', '67108864', '--max-image-resolution', '300', '--render-backend', 'raster', '--writable', 'false'];
    for (const f of testFonts()) args.push('--font-file', f);
    const kid = this.kid = spawn(path.join(d, 'bin', EXE), args, { stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true, env: Object.assign({}, process.env, { SAL_DISABLE_PRINTERLIST: '1', SAL_DISABLE_DEFAULTPRINTER: '1' }) });
    let err = ''; const ready = new Promise((res, rej) => { this.ready = res; this.failed = rej; });
    if (this.p.scene ? this.held : this.p.hold) { this.held = true; this.prio(true); }
    kid.stdin.on('error', () => {}); kid.stderr.on('data', (x) => { err = (err + x).slice(-2000); });
    kid.stdout.on('data', (x) => this.data(x));
    // ('gone' only once it is open: before that the answer to start() says why, and 'gone' would reach the page first and hide it)
    const gone = (c, sig) => { const m = /"error":"([^"]*)"/.exec(err), why = this.why = `${m ? m[1] : 'the presentation player stopped'} (${c instanceof Error ? c.message : sig || 'code ' + c})`; this.failed(new Error(why)); for (const f of this.wait.values()) f(null); this.wait.clear(); if (this.p.scene && !this.dead) { this.area = null; this.buf = []; this.len = 0; return; } if (!this.dead) { this.dead = true; if (this.up) this.tell({ t: 'gone', why }); } this.clean(); };
    kid.on('exit', gone); kid.on('error', gone);
    const t = setTimeout(() => { this.failed(new Error('it took too long to open')); if (this.p.scene) kid.kill('SIGKILL'); else this.close(); }, 90000);
    if (file) fs.createReadStream(file, { highWaterMark: 1 << 20 }).on('error', (e) => { this.failed(e); this.close(); }).pipe(kid.stdin, { end: false }); else for (const b of parts) kid.stdin.write(b);
    const r = await ready; clearTimeout(t);
    this.count = r.parts.length; if (this.p.scene) { this.area = { width: r.width, height: r.height }; return; }
    this.k = Math.max(0, Math.min(this.count - 1, this.first(this.p.at || 1)));
    if (!(await this.pr('start', { pixelWidth: this.w, pixelHeight: this.h, part: this.k })).ok) throw new Error(this.why || 'its slide show didn\'t start');
    this.up = true; this.cmdAt = Date.now(); this.loop(); return { slides: this.slides() };
  }
  // frames: two lengths (big endian), a JSON text, then pixels
  data(x) {
    this.buf.push(x); this.len += x.length;
    while (this.len >= 8) {
      if (this.buf[0].length < 8) this.buf = [Buffer.concat(this.buf)];
      const a = this.buf[0].readUInt32BE(0), c = this.buf[0].readUInt32BE(4), all = 8 + a + c; if (this.len < all) return;
      const B = this.buf.length > 1 ? Buffer.concat(this.buf) : this.buf[0], rest = B.subarray(all); this.buf = rest.length ? [rest] : []; this.len = rest.length;
      let m; try { m = JSON.parse(B.toString('utf8', 8, 8 + a)); } catch (e) { continue; } if (c) m.px = B.subarray(8 + a, all);
      if (m.kind === 'reply') { const f = this.wait.get(+m.id); this.wait.delete(+m.id); if (f) f(m); } else if (m.kind === 'ready') this.ready(m);
    }
  }
  ask(o) { return new Promise((res) => { if (this.gone || !this.kid || this.kid.exitCode !== null) return res(null); const id = ++this.n, s = Buffer.from(JSON.stringify(Object.assign({ id }, o))), h = Buffer.alloc(8); h.writeUInt32BE(s.length); this.wait.set(id, res); this.kid.stdin.write(Buffer.concat([h, s])); }).then((r) => r || { ok: false }); }
  pr(action, x) { return this.ask(Object.assign({ op: 'presentation', action }, x)); }
  slides() { return this.steps ? this.p.slides : this.count; }
  first(n) { if (!this.steps) return n - 1; const i = this.steps.findIndex((s) => s.slide >= n); return i < 0 ? this.steps.length - 1 : i; }
  at() { const s = this.steps && this.steps[this.k]; return { t: 'at', slide: s ? s.slide : this.k + 1, slides: this.slides(), step: this.k, how: this.how }; }
  report() { const a = this.at(), j = a.slide + '/' + a.step; if (j !== this.said) { this.said = j; this.tell(a); } }
  async to(k, how) {
    if (this.p.scene) { this.k = Math.max(0, Math.min(this.steps.length - 1, k)); this.how = how || 'next'; this.tell(this.at()); return; }
    k = Math.max(0, Math.min(this.count - 1, k)); clearTimeout(this.auto); this.k = this.want = k; this.seen = 0; this.fade = this.steps && this.steps[k].dur || 0; this.cmdAt = Date.now(); this.still = false; this.said = ''; await this.sharp(false); await this.pr('goto', { part: k }); this.report(); this.wake(); }
  // the next step comes by itself ("after previous"), but never in the middle of a transition: that would start again from the slide before.
  // It is counted from the first picture of this step (`seen`), and the first one of a slide from the end of its transition
  plan() {
    clearTimeout(this.auto); if (this.held || !this.seen) return; const s = this.steps && this.steps[this.k + 1]; if (!s || s.auto == null || s.slide !== this.steps[this.k].slide) return;
    const due = this.seen + (s.first ? this.fade + s.auto : Math.max(this.fade, s.auto)), go = () => { if (this.dead) return; if (this.alike < 2 && Date.now() < due + 2000) this.auto = setTimeout(go, 30); else this.to(this.k + 1); };
    this.auto = setTimeout(go, Math.max(0, due - Date.now()));
  }
  async cmd(c) {
    if (this.steps) { if (c === 'next') { if (this.k < (this.p.scene ? this.steps.length : this.count) - 1) return this.to(this.k + 1); return; }
      if (c === 'prev') { let k = this.k - 1; while (k > 0 && this.steps[k + 1] && this.steps[k + 1].auto != null) k--; return this.k > 0 ? this.to(k, 'back') : undefined; }
      if (typeof c === 'object' && c) return this.to(c.step | 0, c.how || 'back'); return this.to(this.first(Math.max(1, Math.round(+c) || 1))); }
    this.cmdAt = Date.now(); if (typeof c === 'object' && c) c = (c.step | 0) + 1;
    if (c === 'next' && this.ended) return; await this.pr(c === 'next' ? 'next' : c === 'prev' ? 'previous' : 'goto', { part: Math.max(0, Math.min(this.count - 1, Math.round(+c) - 1 || 0)) }); this.wake();
  }
  // one slide as a picture, for the page. The first line of pixels all around is the edge of the page: it stays out
  async paint(part, w, h) {
    // (after a crash it starts once more)
    if (this.p.scene && !this.area && !this.dead) { if (!this.going && (this.starts = (this.starts || 0) + 1) < 3) this.going = this.engine().catch((e) => console.error('presentation player:', e.message)).finally(() => { this.going = null; }); await this.going; }
    if (this.dead || !this.area || !(w > 0 && h > 0 && w * h <= 16777216)) return null; const { width, height } = this.area, x = Math.ceil(width / w * 1.5), y = Math.ceil(height / h * 1.5);
    const f = await this.ask({ op: 'paint', x, y, width: width - 2 * x, height: height - 2 * y, part: part | 0, pixelWidth: w | 0, pixelHeight: h | 0 }); return f.ok && f.px && f.px.length ? { w: f.pixelWidth, h: f.pixelHeight, px: f.px } : null;
  }
  // a slide that stands still is drawn once more at the screen's full size
  async sharp(on) { if (!this.p.big || !!on === !!this.isBig) return; this.isBig = on; const [w, h] = on ? this.p.big : [this.p.w, this.p.h]; if ((await this.pr('resize', { pixelWidth: w, pixelHeight: h })).ok) { this.w = w; this.h = h; } }
  // held: open and waiting at its first step, drawn and then asleep, so Go shows it at once
  async hold(on) {
    if (this.dead || this.held === on) return; this.held = on; this.prio(on); clearTimeout(this.auto); if (this.p.scene) { this.k = 0; this.how = on ? 'back' : 'next'; this.tell(this.at()); return; }
    if (on ? this.k !== 0 : this.k !== 0 || this.steps && this.steps[0] && this.steps[0].adv) return this.steps ? this.to(0) : this.cmd(1);
    this.cmdAt = Date.now(); this.said = ''; this.still = false; this.seen = this.fade = 0; this.report(); this.wake();
  }
  prio(low) { try { os.setPriority(this.kid.pid, low ? os.constants.priority.PRIORITY_BELOW_NORMAL : os.constants.priority.PRIORITY_NORMAL); } catch (e) {} }
  wake() { const f = this.nap; this.nap = null; if (f) f(); }
  ack() { const f = this.onAck; this.onAck = null; if (f) f(); }
  async loop() {
    this.report(); let quiet = 0;
    while (!this.dead) {
      const t0 = Date.now(), k0 = this.k, f = await this.pr('frame'); if (this.dead) return; if (!f.ok || !f.px) { await new Promise((r) => setTimeout(r, 200)); continue; }
      this.ended = !!f.ended; if (f.part !== undefined && !f.ended && k0 === this.k && f.part !== this.k && Date.now() - this.cmdAt > 300) { this.k = f.part; this.seen = 0; this.fade = this.steps && this.steps[this.k] && this.steps[this.k].dur || 0; this.report(); } // it went on by itself (timed slides)
      if (!this.seen && k0 === this.k && (f.part === undefined || f.part === this.k)) { this.seen = Date.now(); this.plan(); }
      const same = this.last && this.last.length === f.px.length && this.last.equals(f.px);
      // (on a slow computer one picture can take longer than the wait below: only pictures that stay alike mean that nothing moves. Drawing at full size starts a transition again)
      this.alike = same && k0 === this.k ? this.alike + 1 : 0; if (!same) { this.last = f.px; this.still = false; await new Promise((r) => { const t = setTimeout(r, 1000); this.onAck = () => { clearTimeout(t); r(); }; this.tell({ t: 'frame', w: f.pixelWidth, h: f.pixelHeight, step: this.k }, f.px); }); quiet = Date.now(); }
      const calm = Date.now() - Math.max(quiet, this.cmdAt);
      if (this.alike > 3 && calm > (quiet > this.cmdAt ? 350 : 1100) && !this.still) { this.still = true; this.tell({ t: 'still', step: this.k }); if (this.p.big && !this.isBig) { await this.sharp(true); continue; } }
      if (this.held && this.still && (!this.p.big || this.isBig)) { await new Promise((r) => { this.nap = r; }); continue; }
      const pause = calm > 1200 ? 200 : Math.max(0, 15 - (Date.now() - t0));
      if (pause) await new Promise((r) => { const t = setTimeout(r, pause); this.nap = () => { clearTimeout(t); r(); }; });
    }
  }
  clean() { const d = this.dir; this.dir = null; if (d) setTimeout(() => fs.rm(d, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 }, () => {}), 500); }
  close() { clearTimeout(this.auto); if (this.dead) return; this.dead = true; const k = this.kid; this.wake(); this.ack(); if (!k || k.exitCode !== null || k.signalCode !== null) return this.clean(); try { k.stdin.end(); } catch (e) {} setTimeout(() => { if (k.exitCode === null) k.kill('SIGKILL'); }, 1500); }
}
const shows = new Map();
// what a crash left behind, a day later
try { for (const n of fs.readdirSync(os.tmpdir())) if (/^stagewall-(play|conv)-/.test(n)) { const d = path.join(os.tmpdir(), n); if (Date.now() - fs.statSync(d).mtimeMs > 864e5) fs.rm(d, { recursive: true, force: true }, () => {}); } } catch (e) {}
// one file to another (Keynote → PowerPoint, PowerPoint → PDF) with the same engine
function convert(src, out, format) {
  const d = home(); if (!d) return Promise.resolve({ ok: false, err: '' });
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'stagewall-conv-')), args = ['--operation', 'convert', '--program-directory', path.join(d, PROG), '--input-path', src, '--output-path', out, '--format', format, '--profile-directory', path.join(dir, 'p'), '--scratch-directory', dir, '--max-output-bytes', '2000000000', '--max-image-resolution', '300'];
  for (const f of testFonts()) args.push('--font-file', f);
  return new Promise((res) => require('child_process').execFile(path.join(d, 'bin', EXE), args, { timeout: 180000, windowsHide: true, env: Object.assign({}, process.env, { SAL_DISABLE_PRINTERLIST: '1', SAL_DISABLE_DEFAULTPRINTER: '1' }) }, (e, o, er) => { fs.rm(dir, { recursive: true, force: true }, () => {}); res({ ok: !e, killed: !!(e && e.killed), err: String(er || o || (e && e.message) || '') }); }));
}
module.exports = {
  convert,
  can: () => true, // (.pptx and .key always; an old .ppt or .odp says itself that it needs the engine)
  has: (id) => shows.has(id),
  async start(p, tell) { const old = shows.get(p.id); if (old) old.close(); const s = new Show(p, (m, px) => tell(Object.assign({ id: p.id }, m), px)); shows.set(p.id, s); try { const r = await s.open(); return Object.assign({ ok: true }, r); } catch (e) { s.close(); if (shows.get(p.id) === s) shows.delete(p.id); return { error: String(e.message || e) }; } },
  cmd: (id, c) => { const s = shows.get(id); return s ? s.cmd(c).then(() => true) : false; },
  hold: (id, on) => { const s = shows.get(id); if (s) return s.hold(!!on); },
  // how many files may be open at once on this computer (each takes about 300 MB)
  room: () => Math.max(2, Math.min(8, Math.floor(os.totalmem() / 1073741824 / 3))),
  paint: (id, part, w, h) => { const s = shows.get(id); return s ? s.paint(part, w, h) : null; },
  ack: (id) => { const s = shows.get(id); if (s) s.ack(); },
  stop: (id) => { const s = shows.get(id); if (s) { shows.delete(id); s.close(); } },
  all: () => { for (const s of shows.values()) { s.dead = true; try { s.kid.kill('SIGKILL'); } catch (e) {} if (s.dir) try { fs.rmSync(s.dir, { recursive: true, force: true }); } catch (e) {} } shows.clear(); },
};
