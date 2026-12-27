// Live presentations: PowerPoint and Keynote files played by the real program, with their transitions, animations, video
// and sound. This file starts the show, sends it Next / Previous / a slide number, says where it is, and finds its window;
// the page captures that window and shows it as a layer, or sends it on to computers that can't run it.
//   Windows: PowerPoint, through its automation interface (one PowerShell helper that takes a command per line)
//   Mac:     PowerPoint and Keynote, through AppleScript
//   Tests:   LibreOffice, through tests' own helper (STAGEWALL_TEST_DECK = a program that speaks the same lines)
// The show runs behind StageWall's own windows; the file itself is never changed (a copy is opened, read-only).
const fs = require('fs'), path = require('path'), { spawn, execFile, execFileSync } = require('child_process');
const WIN = process.platform === 'win32', MAC = process.platform === 'darwin', TEST = process.env.STAGEWALL_TEST_DECK || '';

const PS = `
[Console]::InputEncoding=[Text.Encoding]::UTF8;[Console]::OutputEncoding=[Text.Encoding]::UTF8
Add-Type @"
using System;using System.Runtime.InteropServices;
public static class SWD{
 [DllImport("user32.dll")] public static extern bool SetProcessDpiAwarenessContext(IntPtr v);
 [DllImport("user32.dll")] public static extern bool SetWindowPos(IntPtr h,IntPtr after,int x,int y,int w,int hh,uint f);
}
"@
try{[SWD]::SetProcessDpiAwarenessContext([IntPtr](-4))|Out-Null}catch{}
$ppt=$null;$docs=@{};$shows=@{};$had=0
function Say($t){[Console]::Out.WriteLine($t);[Console]::Out.Flush()}
while(($line=[Console]::In.ReadLine()) -ne $null){
 $a=$line.Split([char]9);$id=$a[1]
 try{ switch($a[0]){
  'OPEN'{
    if($ppt -eq $null){$ppt=New-Object -ComObject PowerPoint.Application;$had=$ppt.Presentations.Count}
    $doc=$ppt.Presentations.Open($a[2],-1,0,0);$docs[$id]=$doc;$count=$doc.Slides.Count
    $set=$doc.SlideShowSettings;$set.ShowType=1;$set.LoopUntilStopped=0;try{$set.ShowPresenterView=0}catch{}
    $set.RangeType=2;$set.StartingSlide=1;$set.EndingSlide=$count
    $show=$set.Run();$shows[$id]=$show
    $fw=[double]$a[5];$fh=[double]$a[6];$ratio=$doc.PageSetup.SlideWidth/$doc.PageSetup.SlideHeight
    if($fw/$fh -gt $ratio){$fw=$fh*$ratio}else{$fh=$fw/$ratio}
    [SWD]::SetWindowPos([IntPtr]$show.HWND,[IntPtr]1,[int]$a[3],[int]$a[4],[int]$fw,[int]$fh,0x0010)|Out-Null
    $at=[int]$a[7];if($at -gt 1 -and $at -le $count){$show.View.GotoSlide($at)}
    try{$show.View.PointerType=3}catch{}
    Say("OK\`t$id\`t$($show.HWND)\`t$count") }
  'NEXT'{ $view=$shows[$id].View;$end=$false
    if($view.CurrentShowPosition -ge $docs[$id].Slides.Count){try{$end=($view.GetClickIndex() -ge $view.GetClickCount())}catch{$end=$true}}
    if(-not $end){$view.Next()} }
  'PREV'{ $shows[$id].View.Previous() }
  'GOTO'{ $shows[$id].View.GotoSlide([int]$a[2]) }
  'STAT'{ if($shows.ContainsKey($id)){ $pos=0;try{$pos=$shows[$id].View.CurrentShowPosition}catch{};Say("ST\`t$id\`t$pos\`t$($docs[$id].Slides.Count)") } }
  'CLOSE'{ if($docs.ContainsKey($id)){ try{$shows[$id].View.Exit()}catch{};$docs[$id].Saved=-1;$docs[$id].Close();$docs.Remove($id);$shows.Remove($id) } }
 } }catch{ Say("ERR\`t$id\`t$($a[0])\`t$($_.Exception.Message -replace '\\s+',' ')") }
}
foreach($doc in @($docs.Values)){try{$doc.Saved=-1;$doc.Close()}catch{}}
if($ppt -ne $null -and $had -eq 0 -and $ppt.Presentations.Count -eq 0){$ppt.Quit()}`;

// Mac: one short script a command. Item 1 is always the name of StageWall's own copy, which no other file has (see start): "d" is that
// document, found by its name each time. When it isn't open any more nothing happens; what else is open is never touched.
const KN = `on swDoc(n)
tell application "Keynote"
repeat with x in documents
if (name of x) is n or ((name of x) & ".key") is n then return contents of x
end repeat
end tell
return missing value
end swDoc
`, PP = `on swDoc(n)
tell application "Microsoft PowerPoint"
repeat with x in presentations
if (name of x) is n then return contents of x
end repeat
end tell
return missing value
end swDoc
`;
const kn = (body, none = '') => `${KN}on run a\nset d to my swDoc(item 1 of a)\nif d is missing value then return "${none}"\ntell application "Keynote"\n${body}\nend tell\nend run`;
const pp = (body, none = '') => `${PP}on run a\nset d to my swDoc(item 1 of a)\nif d is missing value then return "${none}"\ntell application "Microsoft PowerPoint"\n${body}\nend tell\nend run`;
const VIEW = 'set v to slide show view of slide show window of d\n';
const AS = {
  keynote: {
    app: 'Keynote',
    open: `on run a
tell application "Keynote"
set d to open (POSIX file (item 2 of a))
set n to count of slides of d
set k to (item 3 of a) as integer
if k > n then set k to 1
end tell
try
tell application "System Events" to tell process "Keynote" to click menu item "In Window" of menu 1 of menu bar item "Play" of menu bar 1
end try
tell application "Keynote" to start d from slide k of d
return n
end run`,
    next: kn('show next'), prev: kn('show previous'),
    goto: kn('show slide ((item 2 of a) as integer) of d'),
    stat: kn('return ((slide number of current slide of d) as text) & " " & ((count of slides of d) as text)', '0 0'),
    close: kn('try\nstop d\nend try\nclose d saving no'),
  },
  ppt: {
    app: 'Microsoft PowerPoint',
    open: `${PP}on run a
tell application "Microsoft PowerPoint" to open (POSIX file (item 2 of a))
repeat 40 times
set d to my swDoc(item 1 of a)
if d is not missing value then exit repeat
delay 0.25
end repeat
if d is missing value then error "PowerPoint didn't open the file"
tell application "Microsoft PowerPoint"
set n to count of slides of d
set s to slide show settings of d
try
set show type of s to slide show type window
end try
run slide show s
set k to (item 3 of a) as integer
if k > 1 and k <= n then
${VIEW}repeat (k - 1) times
go to next slide v
end repeat
end if
return n
end tell
end run`,
    next: pp(VIEW + 'go to next slide v'), prev: pp(VIEW + 'go to previous slide v'),
    goto: pp(VIEW + 'go to first slide v\nrepeat (((item 2 of a) as integer) - 1) times\ngo to next slide v\nend repeat'),
    stat: pp('try\n' + VIEW + 'return ((slide index of slide of v) as text) & " " & ((count of slides of d) as text)\non error\nreturn "0 0"\nend try', '0 0'),
    close: pp('try\n' + VIEW + 'exit slide show v\nend try\nclose d saving no'),
  },
};
const osa = (script, args = [], ms = 60000) => new Promise((res) => execFile('/usr/bin/osascript', ['-e', script, ...args.map(String)], { timeout: ms }, (e, out, err) => res({ ok: !e, out: String(out || '').trim(), err: String(err || (e && e.message) || '').trim() })));

module.exports = setupDeck; module.exports.AS = AS;
function setupDeck({ app, ipcMain, getWin, fileOf }) {
  const { desktopCapturer, screen, BrowserWindow } = require('electron');
  const tell = (m) => { const w = getWin(); if (w && !w.isDestroyed()) w.webContents.send('deck', m); };
  const player = require('./player.js'), raw = (m, px) => { const w = getWin(); if (w && !w.isDestroyed()) w.webContents.send('deck-frame', m, px); };
  const hasApp = (n) => ['/Applications', path.join(app.getPath('home'), 'Applications')].some((d) => fs.existsSync(path.join(d, n + '.app')));
  let canV = null;
  const can = () => {
    if (canV) return canV;
    if (TEST) canV = { ppt: !/^key$/.test(process.env.STAGEWALL_TEST_DECK_CAN || '') && process.env.STAGEWALL_TEST_DECK_CAN !== 'none', keynote: /key|both/.test(process.env.STAGEWALL_TEST_DECK_CAN || '') };
    else if (MAC) canV = { ppt: hasApp('Microsoft PowerPoint'), keynote: hasApp('Keynote') };
    else if (WIN) { let p = false; try { execFileSync('reg', ['query', 'HKCR\\PowerPoint.Application\\CLSID', '/ve'], { windowsHide: true, stdio: 'ignore', timeout: 5000 }); p = true; } catch (e) {} canV = { ppt: p, keynote: false }; }
    else canV = { ppt: false, keynote: false };
    canV.play = player.can(); canV.room = player.room(); // StageWall's own player
    return canV;
  };
  const runs = new Map(); // id → { kind, dir, hwnd, before, title, slide, slides }
  const DIR = path.join(app.getPath('temp'), 'stagewall-live');
  try { fs.rmSync(DIR, { recursive: true, force: true }); } catch (e) {}

  /* the helper that speaks lines (Windows, tests) */
  let kid = null, wait = new Map(), buf = '';
  function helper() {
    if (kid) return kid;
    kid = TEST ? spawn(TEST, [], { stdio: ['pipe', 'pipe', 'pipe'] })
      : spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-STA', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', Buffer.from(PS, 'utf16le').toString('base64')], { windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] });
    kid.stdin.on('error', () => {}); kid.stderr.on('data', (d) => { if (process.env.STAGEWALL_DEBUG) console.log('deck helper: ' + d); });
    kid.stdout.on('data', (d) => { buf += d; let i; while ((i = buf.indexOf('\n')) >= 0) { const a = buf.slice(0, i).replace(/\r$/, '').split('\t'); buf = buf.slice(i + 1); line(a); } });
    const gone = () => { kid = null; for (const f of wait.values()) f({ error: 'the presentation program couldn\'t be reached' }); wait.clear(); for (const id of runs.keys()) tell({ t: 'gone', id }); runs.clear(); };
    kid.on('exit', gone); kid.on('error', gone);
    return kid;
  }
  function line([k, id, x, y]) {
    const r = runs.get(id);
    if (k === 'OK' && r) { r.hwnd = x; r.slides = +y; const f = wait.get(id); wait.delete(id); if (f) f({ ok: true }); }
    else if (k === 'ST' && r) where(id, +x, +y);
    else if (k === 'ERR') { const f = wait.get(id); if (x === 'OPEN' && f) { wait.delete(id); f({ error: y }); } else if (process.env.STAGEWALL_DEBUG) console.log('deck: ' + x + ' ' + y); }
  }
  const put = (...a) => { try { helper().stdin.write(a.join('\t') + '\n'); } catch (e) {} };
  function where(id, slide, slides) { const r = runs.get(id); if (!r) return; if (slide !== r.slide || slides !== r.slides) { r.slide = slide; r.slides = slides; tell({ t: 'at', id, slide, slides }); } }

  // where the show's window goes: a monitor without StageWall outputs if there is one, else the main one, behind the outputs
  function spot(w, h) {
    const outs = BrowserWindow.getAllWindows().filter((x) => x !== getWin() && x.isVisible()).map((x) => screen.getDisplayMatching(x.getBounds()).id);
    const all = screen.getAllDisplays(), d = all.find((x) => !outs.includes(x.id)) || screen.getPrimaryDisplay();
    const b = WIN && screen.dipToScreenRect ? screen.dipToScreenRect(null, d.bounds) : d.bounds, W = Math.round(d.size.width * (WIN ? d.scaleFactor : 1)), H = Math.round(d.size.height * (WIN ? d.scaleFactor : 1)), k = Math.min(1, W / w, H / h);
    return { x: Math.round(b.x), y: Math.round(b.y), w: Math.round(w * k / 2) * 2, h: Math.round(h * k / 2) * 2 };
  }
  // StageWall's outputs stay in front while the program opens its show
  const front = (on) => { for (const x of BrowserWindow.getAllWindows()) if (x !== getWin() && x.isVisible()) try { x.setAlwaysOnTop(on, 'screen-saver'); if (!on) x.moveTop(); } catch (e) {} };
  const windows = async () => (await desktopCapturer.getSources({ types: ['window'], thumbnailSize: { width: 0, height: 0 } }).catch(() => [])).map((s) => ({ id: s.id, name: s.name }));

  let q = Promise.resolve(); const turn = (f) => (q = q.then(f, f));
  async function start(p) {
    const id = String(p.id), kind = p.kind === 'keynote' ? 'keynote' : 'ppt';
    if (runs.has(id)) return { ok: true, slides: runs.get(id).slides };
    if (!can()[kind]) return { error: 'not here' };
    const from = p.hash ? fileOf && fileOf(p.hash) : p.path; if (!from || !fs.existsSync(from)) return { error: 'the file isn\'t on this computer yet', later: true };
    const dir = path.join(DIR, id.replace(/\W+/g, '_') + '-' + Date.now().toString(36)), base = path.basename(String(p.name)).replace(/[<>:"|?*]/g, '_'), ext = path.extname(base),
      file = path.join(dir, `${base.slice(0, base.length - ext.length).slice(0, 80)} (StageWall ${require('crypto').randomBytes(4).toString('hex')})${ext}`); // a name no other open file has
    fs.mkdirSync(dir, { recursive: true }); fs.cpSync(from, file, { recursive: true });
    const r = { kind, dir, name: path.basename(file), slide: 0, slides: 0 }; runs.set(id, r);
    r.before = new Set((await windows()).map((w) => w.id));
    front(true); let res;
    try {
      if (MAC && !TEST) { const x = await osa(AS[kind].open, [r.name, file, p.at || 1], 120000); res = x.ok ? { ok: true } : { error: x.err || 'it didn\'t open' }; r.slides = parseInt(x.out) || 0; }
      else { const s = spot(p.w || 1920, p.h || 1080);
        res = await new Promise((done) => { wait.set(id, done); put('OPEN', id, file, s.x, s.y, s.w, s.h, p.at || 1); setTimeout(() => { if (wait.get(id) === done) { wait.delete(id); done({ error: 'it took too long to open' }); } }, 120000); }); }
    } finally { setTimeout(() => front(false), 1200); }
    if (!res.ok) { runs.delete(id); fs.rm(dir, { recursive: true, force: true }, () => {}); return res; }
    return { ok: true, slides: r.slides };
  }
  async function cmd(id, c) {
    const r = runs.get(String(id)); if (!r) return false;
    if (MAC && !TEST) { const S = AS[r.kind]; await osa(c === 'next' ? S.next : c === 'prev' ? S.prev : S.goto, c === 'next' || c === 'prev' ? [r.name] : [r.name, Math.max(1, Math.round(+c) || 1)]); }
    else if (c === 'next' || c === 'prev') put(c.toUpperCase(), id); else put('GOTO', id, Math.max(1, Math.round(+c) || 1));
    stat(String(id)); return true;
  }
  async function stat(id) { const r = runs.get(id); if (!r) return; if (MAC && !TEST) { const x = await osa(AS[r.kind].stat, [r.name], 10000), [a, b] = x.out.split(' ').map(Number); if (x.ok) where(id, a || 0, b || 0); } else put('STAT', id); }
  async function stop(id) {
    const r = runs.get(String(id)); if (!r) return; runs.delete(String(id));
    if (MAC && !TEST) await osa(AS[r.kind].close, [r.name]); else put('CLOSE', id);
    setTimeout(() => fs.rm(r.dir, { recursive: true, force: true }, () => {}), 4000);
  }
  setInterval(() => { for (const id of runs.keys()) stat(id); }, 700);
  // the show's window, for capturing: by its handle on Windows, else the window that wasn't there before
  async function source(id) {
    const r = runs.get(String(id)); if (!r) return null; const L = await windows();
    if (r.hwnd && +r.hwnd) { const s = L.find((w) => w.id.split(':')[1] === String(+r.hwnd)); if (s) return s.id; if (WIN) return `window:${+r.hwnd}:0`; }
    const stem = r.name.replace(/\.[^.]+$/, ''), nw = L.filter((w) => !r.before.has(w.id) && !/^StageWall/.test(w.name));
    const s = nw.find((w) => /slide ?show|presenting|bildschirmpr/i.test(w.name)) || nw.find((w) => w.name.includes(stem)) || nw[0]; return s ? s.id : null;
  }
  ipcMain.handle('deck-can', () => can());
  // a prepared presentation comes in pieces, before it starts
  const parts = new Map(), at = (p) => { const f = p && (p.hash ? fileOf && fileOf(p.hash) : p.path); return f && fs.existsSync(f) ? f : null; };
  ipcMain.handle('deck-part', (_e, id, b, first) => { if (first) parts.set(id, []); const L = parts.get(id); if (L) L.push(Buffer.from(b.buffer, b.byteOffset, b.byteLength)); return !!L; });
  ipcMain.handle('deck-here', (_e, p) => !!at(p));
  const given = (p) => { p.parts = parts.get(p.id) || []; parts.delete(p.id); p.file = p.from ? at(p.from) : null; return p; };
  ipcMain.handle('deck-start', (_e, p) => (p && p.kind === 'play' ? player.start(given(p), (m, px) => (px ? raw(m, px) : tell(m))) : turn(() => start(p || {}))));
  ipcMain.handle('deck-cmd', (_e, id, c) => (player.has(id) ? player.cmd(id, c) : typeof c === 'object' ? false : turn(() => cmd(id, c))));
  ipcMain.handle('deck-stop', (_e, id) => (parts.delete(id), player.has(id) ? player.stop(id) : turn(() => stop(id))));
  ipcMain.handle('deck-hold', (_e, id, on) => player.hold(id, on));
  const video = require('./deckvideo.js')({ app, fileAt: at, send: (m) => tell(m) }); ipcMain.handle('deck-video', (_e, p) => video(p));
  ipcMain.handle('deck-paint', (_e, id, part, w, h) => player.paint(id, part, w, h));
  ipcMain.on('deck-ack', (_e, id) => player.ack(id));
  // the file itself, for the page to prepare
  app.on('will-quit', () => player.all()); process.on('exit', () => player.all());
  ipcMain.handle('deck-source', (_e, id) => source(id));
  app.on('before-quit', () => { if (kid) { try { kid.stdin.end(); } catch (e) {} } if (MAC && !TEST) for (const r of runs.values()) execFile('/usr/bin/osascript', ['-e', AS[r.kind].close, r.name], () => {}); });
  return { can };
};
