// Media conversion (StageWall Production): video becomes HAP (.mov), audio becomes WAV and pictures become PNG,
// by StageWall's own converter (own.js). What that can't do yet goes to the ffmpeg this app still carries (bin/ffmpeg), and is written down (ffmpeg-needed.txt).
// One file at a time, below normal priority. The HAP encoder is StageWall's own faster one (converter/): it takes the usual YUV pictures as they are. While a show plays on this same computer ("easy") it uses a single thread for
// each step and only the time nothing else wants, and the page can hold it for a few seconds when frames are dropped. Files are written next to their final
// place as .part files and renamed once complete.
const fs = require('fs'), os = require('os'), path = require('path');
const own = require('./own.js'), { spawn } = require('child_process'), { seeThrough } = require('./deckvideo.js');

module.exports = ({ app, ipcMain, prj }) => {
  const WIN = process.platform === 'win32';
  const BIN = process.env.STAGEWALL_FFMPEG || path.join(__dirname, 'bin', WIN ? 'ffmpeg.exe' : 'ffmpeg');
  const SHARED = path.join(app.getPath('userData'), 'converted'), TMP = path.join(app.getPath('userData'), 'convert-in');
  // with no show playing here it may use every core (below normal priority, so the window stays quick); with one, a single
  // thread for each step. (Without -filter_threads the colour step alone would always take every core.)
  let easy = false; const each = () => (easy ? 1 : Math.max(1, Math.min(16, os.cpus().length)));
  const P = os.constants.priority, all = new Set(), held = new Set();
  const rank = (p) => { try { os.setPriority(p.pid, easy ? P.PRIORITY_LOW : P.PRIORITY_BELOW_NORMAL); } catch (e) {} };
  // stop and go on: a signal on a Mac; on Windows a small helper, which ends a waiting converter should StageWall go away
  let helper = null, noHold = false;
  function holder() {
    if (helper || noHold) return helper;
    const ps = `$ErrorActionPreference='SilentlyContinue'
Add-Type -TypeDefinition @"
using System;using System.Runtime.InteropServices;
public static class SWH{
 [DllImport("ntdll.dll")] public static extern int NtSuspendProcess(IntPtr h);
 [DllImport("ntdll.dll")] public static extern int NtResumeProcess(IntPtr h);
}
"@
$P=@{}
while(($l=[Console]::In.ReadLine()) -ne $null){ $a=$l.Split(' '); $i=[int]$a[1]
 if($a[0] -eq 'S' -and -not $P[$i]){ $q=[Diagnostics.Process]::GetProcessById($i); if($q -and $q.ProcessName -like 'ffmpeg*'){ $P[$i]=$q; [void][SWH]::NtSuspendProcess($q.Handle) } }
 if($a[0] -eq 'R' -and $P[$i]){ [void][SWH]::NtResumeProcess($P[$i].Handle); $P.Remove($i) } }
foreach($q in $P.Values){ $q.Kill() }`;
    try {
      helper = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', Buffer.from(ps, 'utf16le').toString('base64')], { windowsHide: true, stdio: ['pipe', 'ignore', 'ignore'] });
      helper.on('error', () => { helper = null; noHold = true; }); helper.on('exit', () => { helper = null; noHold = true; held.clear(); }); helper.stdin.on('error', () => {});
      try { os.setPriority(helper.pid, P.PRIORITY_BELOW_NORMAL); } catch (e) {}
    } catch (e) { helper = null; noHold = true; }
    return helper;
  }
  // should StageWall crash while the converter waits, nothing would ever wake it: this small script ends it then
  function watchdog(p) {
    if (p.dog) return; try { p.dog = spawn('/bin/sh', ['-c', 'while kill -0 $1 2>/dev/null && kill -0 $2 2>/dev/null; do sleep 3; done; kill -9 $2 2>/dev/null', 'sh', String(process.pid), String(p.pid)], { stdio: 'ignore', detached: true }); p.dog.on('error', () => {}); p.dog.unref(); } catch (e) {}
  }
  function hold(on) {
    for (const p of on ? all : [...held]) {
      if (on === held.has(p) || p.exitCode !== null) continue;
      try { if (WIN) { const h = holder(); if (!h) return; h.stdin.write((on ? 'S ' : 'R ') + p.pid + '\n'); } else { if (on) watchdog(p); p.kill(on ? 'SIGSTOP' : 'SIGCONT'); } if (on) held.add(p); else held.delete(p); } catch (e) {}
    }
  }
  ipcMain.on('conv-easy', (_e, v) => { v = !!v; if (v === easy) return; easy = v; if (v) for (const k of cards) k.gentle(); for (const p of all) rank(p); if (!v) { hold(false); own.hold(false); } else if (WIN && all.size) holder(); });
  ipcMain.on('conv-hold', (_e, v) => { hold(!!v && easy); own.hold(!!v && easy); });
  const kids = new Map(), cancelled = new Set(), cards = new Set(); let jobs = 0; // a video's sound is read alongside a conversion
  try { fs.rmSync(TMP, { recursive: true, force: true }); } catch (e) {}
  const cleanParts = (d) => { try { for (const n of fs.readdirSync(d)) if (/\.converting\.(mov|wav|png)$/.test(n)) fs.rmSync(path.join(d, n), { force: true }); } catch (e) {} };
  cleanParts(SHARED);

  function run(args, onLine, id) {
    return new Promise((resolve) => {
      let err = '', out = '', p;
      try { p = spawn(BIN, ['-hide_banner', '-nostdin', ...args], { windowsHide: true }); } catch (e) { resolve({ code: -1, err: String(e.message) }); return; }
      if (id != null) kids.set(id, p);
      if (p.pid) { all.add(p); rank(p); }
      p.stdout.on('data', (d) => { out += d; let k; while ((k = out.indexOf('\n')) >= 0) { if (onLine) onLine(out.slice(0, k)); out = out.slice(k + 1); } });
      p.stderr.on('data', (d) => { err = (err + d).slice(-60000); });
      p.on('error', (e) => { kids.delete(id); all.delete(p); resolve({ code: -1, err: String(e.message) }); });
      p.on('close', (code) => { kids.delete(id); all.delete(p); held.delete(p); resolve({ code, err }); });
    });
  }
  // what is in a file, from ffmpeg's own description of it
  async function probe(src) {
    const { err, code } = await run(['-i', src]); if (code === -1 && !/Input #0/.test(err)) return { error: 'The converter couldn\'t start: ' + err };
    if (!/Input #0/.test(err)) return { error: 'not a media file this computer can read' };
    const D = /Duration: (\d+):(\d+):([\d.]+)/.exec(err), dur = D ? +D[1] * 3600 + +D[2] * 60 + +D[3] : 0;
    const vl = err.split('\n').find((l) => /Stream #0.*Video:/.test(l) && !/attached pic/.test(l)), al = err.split('\n').find((l) => /Stream #0.*Audio:/.test(l));
    let video = null, audio = null;
    if (vl) {
      const s = / (\d{2,6})x(\d{2,6})[ ,\n]/.exec(vl), pf = /Video: [^,]+(?:\([^)]*\))?, ([a-z0-9]+)/.exec(vl), f = /([\d.]+)(k?) fps/.exec(vl) || /([\d.]+)(k?) tbr/.exec(vl);
      const rot = /rotation of (-?[\d.]+) degrees/.exec(err), turn = rot && Math.abs(Math.round(+rot[1] / 90)) % 2 === 1;
      let fps = f ? +f[1] * (f[2] ? 1000 : 1) : 25; if (!(fps > 0)) fps = 25; if (fps > 120) { const t = /([\d.]+) tbr/.exec(vl); fps = t && +t[1] <= 120 ? +t[1] : 60; }
      const w = s ? +s[1] : 0, h = s ? +s[2] : 0, pix = pf ? pf[1] : '';
      video = { w: turn ? h : w, h: turn ? w : h, pix, fps, codec: (/Video: (\w+)/.exec(vl) || [])[1] || '',
        alpha: /^(yuva|gbrap|rgba|bgra|argb|abgr|ya8|ya16|pal8)/.test(pix) || (/alpha_mode\s*:\s*1/.test(err)), vpxAlpha: /alpha_mode\s*:\s*1/.test(err),
        matrix: /bt709|bt470bg|smpte170m|bt2020|fcc|smpte240m|gbr/.test(vl), space: (/ [a-z0-9]+\((?:(?:tv|pc)(?:, |\)))?([a-z0-9]+)/.exec(vl.slice(vl.indexOf('Video:') + 6).replace(/^ \w+(?: \([^)]*\))*/, '')) || [])[1] || '', full: /\(pc[,)]/.test(vl), rgb: /^(rgb|bgr|gbr|argb|abgr|pal8|gray|ya)/.test(pix) };
    }
    if (al) audio = { bits: /s32|s24|\(24 bit\)|flt[^p]|dbl/.test(al) && /pcm|flac|alac|wavpack|tta/.test(al) ? 24 : 16, codec: (/Audio: (\w+)/.exec(al) || [])[1] || '' };
    return { dur, video, audio };
  }
  const rate = (f) => { for (const n of [24, 30, 48, 60, 120]) if (Math.abs(f - n / 1.001) < 0.012) return `${n * 1000}/1001`; return String(Math.round(f * 1000) / 1000); };
  // HAP textures come in blocks of 4 pixels: a picture of another size is stored with its last pixels repeated,
  // and the file says its real size, so nothing is scaled or cut
  function setSize(file, w, h) {
    const fd = fs.openSync(file, 'r+');
    try {
      const size = fs.fstatSync(fd).size, hd = Buffer.alloc(16); let o = 0;
      while (o + 8 <= size) {
        fs.readSync(fd, hd, 0, 16, o); let n = hd.readUInt32BE(0); const t = hd.toString('latin1', 4, 8); if (n === 1) n = Number(hd.readBigUInt64BE(8)); if (n === 0) n = size - o; if (n < 8) break;
        if (t === 'moov') { const m = Buffer.alloc(n); fs.readSync(fd, m, 0, n, o); const k = m.indexOf('stsd'); if (k < 0) return; const e = k + 4 + 8; if (m.toString('latin1', e + 4, e + 7) !== 'Hap') return;
          const b = Buffer.alloc(4); b.writeUInt16BE(w, 0); b.writeUInt16BE(h, 2); fs.writeSync(fd, b, 0, 4, o + e + 32); return; }
        o += n;
      }
    } finally { fs.closeSync(fd); }
  }
  // our own converter. → what it says about its work, null: ffmpeg has to do it, or {cancelled}. When a show starts meanwhile it begins again, gently
  async function mine(p, out, tell, more) {
    if (process.env.STAGEWALL_NO_OWN) return null; const id = p.id;
    for (;;) { const ac = new AbortController(); let again = false; const k = { kill: () => ac.abort(), gentle: () => { again = true; ac.abort(); } }, was = easy; kids.set(id, k); if (!was) cards.add(k);
      try { const g = await own.run({ src: p.src, out, kind: p.kind === 'audio' ? 'audio' : 'video', easy: was, test: !!process.env.STAGEWALL_GPU_TEST, ...more }, { progress: tell, signal: ac.signal }); console.log(`converted by StageWall: ${path.basename(String(p.name || p.src))}, ${g.frames ? `${g.w}×${g.h} ${g.format}, ${g.frames} pictures` : `${g.dur.toFixed(1)} s of sound`} in ${g.seconds.toFixed(1)} s (${g.how})`); return g; }
      catch (x) { if (cancelled.has(id)) return { cancelled: true }; if (again) { tell(0); continue; } own.needed(app, p.name || p.src, x.message); tell(0); return null; } finally { kids.delete(id); cards.delete(k); } }
  }
  const free = (d) => { try { const s = fs.statfsSync(d); return s.bavail * s.bsize; } catch (e) { return Infinity; } };
  const gb = (n) => (n / 1e9).toFixed(n >= 1e10 ? 0 : 1) + ' GB';
  const stemOf = (n) => (path.basename(String(n || 'file')).replace(/\.[^.]+$/, '').replace(/[\\/:*?"<>|#%]+/g, '_').replace(/^\.+/, '_').trim() || 'file').slice(0, 120);
  // the next free name in a folder: Clip.mov, Clip 2.mov, …
  const place = (dir, stem, ext, used) => { let n = stem + ext, k = 2; while (fs.existsSync(path.join(dir, n)) || used.has(n.toLowerCase())) n = `${stem} ${k++}${ext}`; return n; };
  const where = (sub) => { const c = prj && prj.current(); const dir = c ? path.join(c, sub) : /^(pdf|ppt|keynote)(\/|$)/.test(sub) ? path.join(SHARED, sub) : SHARED; fs.mkdirSync(dir, { recursive: true }); if (jobs < 2) cleanParts(dir); return { dir, sub, rel: c ? sub + '/' : null, prj: c || null }; };
  const done = (W, name, extra) => { const f = path.join(W.dir, name), s = fs.statSync(f); return Object.assign({ ok: true, name, path: f, rel: W.rel ? W.rel + name : null, prj: W.prj, size: s.size, mtime: s.mtimeMs, base: prj.base(!W.prj), at: W.prj || W.dir !== SHARED ? W.sub + '/' + name : name }, extra); };

  // a file without a place on disk (from a .zip) arrives in pieces
  ipcMain.handle('conv-put', (_e, id, buf, first) => { fs.mkdirSync(TMP, { recursive: true }); const f = path.join(TMP, (/^\w+(\.\w{1,5})?$/.exec(String(id)) || [String(id).replace(/\W/g, '')])[0]); if (first) fs.rmSync(f, { force: true }); fs.appendFileSync(f, Buffer.from(buf)); return f; });
  // a presentation: the file itself goes into pdf/, ppt/ or keynote/, and its pages into a folder of the same name beside it
  ipcMain.handle('conv-deck', (_e, kind, p) => {
    if (!['pdf', 'ppt', 'keynote'].includes(kind)) return { error: 'bad request' };
    try {
      if (kind !== 'pdf' && !(p.path && fs.statSync(p.path).isDirectory())) { // both are zip files inside; the old .ppt is an OLE file
        let h = Buffer.alloc(4); if (p.path) { const fd = fs.openSync(p.path, 'r'); fs.readSync(fd, h, 0, 4, 0); fs.closeSync(fd); } else h = Buffer.from(p.data.slice(0, 4));
        if (h.toString('latin1', 0, 2) !== 'PK' && h.toString('hex') !== 'd0cf11e0') return { error: `this isn't a ${kind === 'keynote' ? 'Keynote' : 'PowerPoint'} file, or it's damaged` }; }
      const W = where(kind), ext = path.extname(path.basename(String(p.name || ''))).toLowerCase(), stem = stemOf(p.name); let n = stem, k = 2;
      const own = p.path && path.dirname(path.resolve(p.path)) === path.resolve(W.dir) && !fs.existsSync(path.join(W.dir, n)); // already the project's own file
      while (!own && fs.existsSync(path.join(W.dir, n)) || fs.existsSync(path.join(W.dir, n + ext)) && !own) n = `${stem} ${k++}`;
      const to = path.join(W.dir, n + ext); if (own) ; else if (p.path) fs.cpSync(p.path, to, { recursive: true }); else fs.writeFileSync(to, Buffer.from(p.data));
      const st = fs.statSync(to); return { ok: true, sub: kind + '/' + n, rel: kind + '/' + n + ext, at: kind + '/' + n + ext, name: n + ext, path: to, prj: W.prj, size: st.size, mtime: st.mtimeMs, base: prj.base(!W.prj), folder: st.isDirectory() };
    } catch (e) { return { error: e.code === 'ENOSPC' ? 'the drive is full' : e.message }; }
  });
  // a picture turned into PNG by the page
  const DECK = /^(pdf|ppt|keynote)\/[^\\/]+$/;
  ipcMain.handle('conv-png', (_e, name, buf, sub) => { const W = where(DECK.test(sub || '') && !/\/\.+$/.test(sub) ? sub : 'video'), n = place(W.dir, stemOf(name), '.png', new Set()); try { fs.writeFileSync(path.join(W.dir, n), Buffer.from(buf)); return done(W, n, { type: 'image/png' }); } catch (e) { return { error: e.code === 'ENOSPC' ? 'the drive is full' : e.message }; } });
  ipcMain.handle('conv-cancel', (_e, id) => { cancelled.add(id); if (kids.has(id)) kids.get(id).kill('SIGKILL'); return true; });
  ipcMain.handle('conv-run', async (e, p) => {
    const id = p.id, tmpIn = String(p.src || '').startsWith(TMP); let part = null;
    const fin = (r) => { if (part) fs.rm(part, { force: true }, () => {}); if (tmpIn) fs.rm(p.src, { force: true }, () => {}); cancelled.delete(id); jobs--; return r; };
    jobs++;
    try {
      if (!p.src || !fs.existsSync(p.src)) return fin({ error: 'the file isn\'t on this computer any more' });
      const said = (f) => { try { e.sender.send('conv-progress', { id, p: Math.max(0, Math.min(1, f)) }); } catch (x) {} };
      if (p.kind !== 'picture') { let L = null; const ac = new AbortController(); kids.set(id, { kill: () => ac.abort() }); try { L = await own.look(p.src, ac.signal); } catch (x) { if (!cancelled.has(id)) own.needed(app, p.name || p.src, x.message); } finally { kids.delete(id); } if (cancelled.has(id)) return fin({ cancelled: true });
        if (L && p.kind === 'audio' && !L.audio) return fin({ error: 'it has no sound in it', silent: true });
        if (L && (p.kind === 'audio' ? L.audio : L.video)) { const snd = p.kind === 'audio', W = where(snd ? 'audio' : 'video'), v = L.video, ext = snd ? '.wav' : '.mov';
          if (!snd) { const est = v.w * v.h * v.fps * v.dur * (v.depth === 32 || v.alpha || /^(ap4h|ap4x|png )$/.test(v.four) ? .6 : .35); if (est > free(W.dir) - 1e9) return fin({ error: `it needs about ${gb(est)} and the drive has ${gb(free(W.dir))} free` }); }
          part = path.join(W.dir, id + '.converting' + ext); const g = await mine(p, part, said); if (g && g.cancelled) return fin({ cancelled: true });
          if (g) { const n = place(W.dir, stemOf(p.name), ext, new Set()); fs.renameSync(part, path.join(W.dir, n)); part = null; return fin(done(W, n, snd ? { type: 'audio/wav' } : { type: 'video/quicktime', how: g.how, card: g.card ? g.frames / g.seconds : undefined })); } } }
      if (p.kind === 'picture') own.needed(app, p.name || p.src, p.why || 'a picture');
      if (!fs.existsSync(BIN)) return fin({ error: 'its format isn\'t supported' });
      const I = await probe(p.src); if (I.error) return fin(I); if (cancelled.has(id)) return fin({ cancelled: true });
      const tell = (f) => { try { e.sender.send('conv-progress', { id, p: Math.max(0, Math.min(1, f)) }); } catch (x) {} };
      const prog = (l) => { const m = /^out_time_(?:us|ms)=(\d+)/.exec(l); if (m && I.dur > 0) tell(+m[1] / 1e6 / I.dur); };
      if (p.kind === 'audio') {
        if (!I.audio) return fin({ error: 'it has no sound in it', silent: true });
        const W = where('audio'); part = path.join(W.dir, id + '.converting.wav');
        const r = await run(['-y', '-i', p.src, '-map', '0:a:0', '-vn', '-c:a', I.audio.bits === 24 ? 'pcm_s24le' : 'pcm_s16le', '-progress', 'pipe:1', '-f', 'wav', part], prog, id);
        if (cancelled.has(id)) return fin({ cancelled: true }); if (r.code !== 0) return fin({ error: why(r.err) });
        const n = place(W.dir, stemOf(p.name), '.wav', new Set()); fs.renameSync(part, path.join(W.dir, n)); part = null; return fin(done(W, n, { type: 'audio/wav' }));
      }
      const v = I.video; if (!v || !v.w || !v.h) return fin({ error: 'it has no picture in it' });
      if (p.kind === 'picture') {
        const W = where('video'); part = path.join(W.dir, id + '.converting.png');
        const r = await run(['-y', '-i', p.src, '-map', '0:v:0', '-frames:v', '1', '-f', 'image2', '-update', '1', '-c:v', 'png', part], null, id);
        if (r.code !== 0) return fin({ error: why(r.err) });
        const n = place(W.dir, stemOf(p.name), '.png', new Set()); fs.renameSync(part, path.join(W.dir, n)); part = null; return fin(done(W, n, { type: 'image/png' }));
      }
      const hevc = await seeThrough(run, p.src, 'Video: ' + v.codec); if (hevc) v.alpha = true;
      if (v.w > 16384 || v.h > 16384) return fin({ error: `it is ${v.w}×${v.h}; the largest is 16384 px on a side` });
      const W = where('video'), pw = Math.ceil(v.w / 4) * 4, ph = Math.ceil(v.h / 4) * 4, est = pw * ph * v.fps * I.dur * (v.alpha ? 0.6 : 0.35);
      if (est > free(W.dir) - 1e9) return fin({ error: `it needs about ${gb(est)} and the drive has ${gb(free(W.dir))} free` });
      // the encoder does the colours of ordinary video itself, together with the packing: twice as fast. Everything else (transparency,
      // RGB, sizes that have to be padded) is turned into RGBA first
      const direct = !v.alpha && pw === v.w && ph === v.h && /^yuvj?4(20|22|44)p(10le|12le)?$/.test(v.pix), hd = v.h >= 720 || v.w >= 1280;
      const vf = [];
      // video that doesn't say its colour standard: HD and larger is BT.709, smaller is BT.601, as players take it
      if (!v.rgb && !direct) vf.push(`scale=${v.matrix ? '' : 'in_color_matrix=' + (hd ? 'bt709' : 'bt601') + ':'}flags=accurate_rnd+full_chroma_int+full_chroma_inp+bicubic`);
      if (hevc && hevc.vf) vf.push(hevc.vf.slice(0, -1)); if (!direct) vf.push('format=rgba');
      if (pw !== v.w || ph !== v.h) vf.push(`pad=${pw}:${ph}`, `fillborders=right=${pw - v.w}:bottom=${ph - v.h}:mode=smear`);
      part = path.join(W.dir, id + '.converting.mov');
      const mp = pw * ph / 1e6, chunks = mp > 16 ? 16 : mp > 4 ? 8 : 4;
      const th = String(each()), r = await run(['-y', '-threads', th, '-i', p.src, '-map', '0:v:0', '-an', '-sn', '-dn', '-filter_threads', th, ...(direct ? ['-yuvmatrix', v.matrix ? '2' : hd ? '1' : '6'] : ['-vf', vf.join(',')]), '-fps_mode', 'cfr', '-r', rate(v.fps),
        '-c:v', 'hap', '-format', v.alpha ? 'hap_alpha' : 'hap', '-chunks', String(chunks), '-threads', th, '-map_metadata', '-1', '-progress', 'pipe:1', '-f', 'mov', part], prog, id);
      if (cancelled.has(id)) return fin({ cancelled: true }); if (r.code !== 0) return fin({ error: why(r.err) });
      if (pw !== v.w || ph !== v.h) setSize(part, v.w, v.h);
      const n = place(W.dir, stemOf(p.name), '.mov', new Set()); fs.renameSync(part, path.join(W.dir, n)); part = null;
      return fin(done(W, n, { type: 'video/quicktime', alphaLost: v.vpxAlpha }));
    } catch (x) { return fin({ error: x.code === 'ENOSPC' ? 'the drive is full' : String(x.message || x) }); }
  });
  function why(err) {
    if (/No space left/i.test(err)) return 'the drive is full';
    if (/Decoder .* not found|Unknown decoder|unsupported codec|could not find codec/i.test(err)) return 'its format isn\'t supported';
    const l = err.trim().split('\n').reverse().find((x) => /error|invalid|fail/i.test(x)); return l ? l.replace(/^\[[^\]]*\]\s*/, '').slice(0, 140) : 'the converter stopped';
  }
  app.on('will-quit', () => { for (const c of all) try { c.kill('SIGKILL'); } catch (e) {} });
};
