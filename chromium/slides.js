// PowerPoint and Keynote files for a Slides layer (StageWall Production): turned into a PDF by the presentation program
// on this computer, which the page then draws page by page. Windows: PowerPoint, or LibreOffice. Mac: PowerPoint, Keynote
// or LibreOffice. Keynote files need Keynote. Production on Windows (or a Mac without it) sends them to a display computer that
// has it (net.js, POST /slides), or uses LibreOffice, which reads them only roughly. The presentation itself is only read:
// the program works on a copy.
const fs = require('fs'), path = require('path'), { execFile } = require('child_process');
const EXT = /\.(pptx?|ppsx?|odp|key)$/i;

const make = (app) => {
  const WIN = process.platform === 'win32', MAC = process.platform === 'darwin';
  const exec = (cmd, args, opts) => new Promise((resolve) => execFile(cmd, args, Object.assign({ timeout: 300000, windowsHide: true, maxBuffer: 4e6 }, opts), (err, out, errOut) => resolve({ ok: !err, killed: !!(err && err.killed), out: String(out || ''), err: String(errOut || (err && err.message) || '') })));
  const there = (f) => { try { return fs.statSync(f).size > 0; } catch (e) { return false; } };

  // the paths go in as environment variables, never as part of the script
  const PS = `$ErrorActionPreference='Stop'
$p=New-Object -ComObject PowerPoint.Application
$had=$p.Presentations.Count
try { $d=$p.Presentations.Open($env:SW_IN,-1,0,0); try { $d.SaveAs($env:SW_OUT,32) } finally { $d.Close() } }
finally { if($had -eq 0 -and $p.Presentations.Count -eq 0){ $p.Quit() } }`;
  const PPT_MAC = `on run a
set i to POSIX file (item 1 of a)
set o to POSIX file (item 2 of a)
tell application "Microsoft PowerPoint"
open i
set d to active presentation
save d in o as save as PDF
close d saving no
end tell
end run`;
  const KEY_MAC = `on run a
set i to POSIX file (item 1 of a)
set o to POSIX file (item 2 of a)
tell application "Keynote"
set d to open i
export d to o as PDF
close d saving no
end tell
end run`;
  const KEY_PPT = KEY_MAC.replace('as PDF', 'as Microsoft PowerPoint'); // p.to 'pptx': a Keynote file becomes a PowerPoint file
  function office() {
    if (process.env.STAGEWALL_SOFFICE) return process.env.STAGEWALL_SOFFICE;
    const L = WIN ? [process.env.ProgramFiles, process.env['ProgramFiles(x86)']].filter(Boolean).map((d) => path.join(d, 'LibreOffice', 'program', 'soffice.exe'))
      : MAC ? ['/Applications/LibreOffice.app/Contents/MacOS/soffice'] : ['/usr/bin/soffice', '/usr/local/bin/soffice'];
    return L.find((f) => fs.existsSync(f));
  }
  const hasApp = (n) => ['/Applications', path.join(app.getPath('home'), 'Applications')].some((d) => fs.existsSync(path.join(d, n + '.app')));

  // Keynote is here (STAGEWALL_TEST_KEYNOTE: a test computer that plays the part of such a Mac)
  const TEST = !!process.env.STAGEWALL_TEST_KEYNOTE, can = () => ({ key: TEST || MAC && hasApp('Keynote') });
  let busy = Promise.resolve();
  async function convert(p) {
    const name = path.basename(String(p.name || p.path || '')), ext = (EXT.exec(name) || [])[0];
    if (!ext) return { error: 'this isn\'t a PowerPoint or Keynote file' };
    const KEY = ext.toLowerCase() === '.key', X = KEY && p.to === 'pptx' ? 'pptx' : 'pdf';
    // PowerPoint on a Mac may only open and save without asking in its own folder
    const box = path.join(app.getPath('home'), 'Library', 'Group Containers', 'UBF8T346G9.Office');
    const base = MAC && !KEY && hasApp('Microsoft PowerPoint') && fs.existsSync(box) ? box : app.getPath('temp'), dir = fs.mkdtempSync(path.join(base, 'stagewall-slides-')); let dir2 = null;
    try {
      const src = path.join(dir, 'slides' + ext.toLowerCase()), out = path.join(dir, 'slides.' + X), tried = [];
      if (p.data) fs.writeFileSync(src, Buffer.from(p.data));
      else { if (!there(p.path)) return { error: 'the file isn\'t on this computer any more' }; fs.cpSync(p.path, src, { recursive: true }); try { if (!fs.statSync(src).isDirectory()) fs.chmodSync(src, 0o644); } catch (e) {} } // (a Keynote file can be a folder)
      if (KEY && !fs.statSync(src).isDirectory()) { const h = Buffer.alloc(2), fd = fs.openSync(src, 'r'); fs.readSync(fd, h, 0, 2, 0); fs.closeSync(fd); if (h.toString('latin1') !== 'PK') return { error: 'this isn\'t a Keynote file, or it\'s damaged' }; }
      const got = async (n, r, f) => { const x = await r; if (f && there(f)) fs.copyFileSync(f, out); if (there(out)) return true; tried.push(n + ': ' + (x.killed ? 'it took longer than 5 minutes' : x.err.trim().split('\n')[0].slice(0, 200) || 'no file came out')); return false; };
      let done = false;
      if (WIN && !KEY) done = await got('PowerPoint', exec('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', Buffer.from(PS, 'utf16le').toString('base64')], { env: Object.assign({}, process.env, { SW_IN: src, SW_OUT: out }) }));
      if (MAC) { if (!KEY && hasApp('Microsoft PowerPoint')) done = await got('PowerPoint', exec('/usr/bin/osascript', ['-e', PPT_MAC, src, out]));
        if (!done && hasApp('Keynote')) { // not in PowerPoint's folder
          dir2 = fs.mkdtempSync(path.join(app.getPath('temp'), 'stagewall-slides-')); const s2 = path.join(dir2, path.basename(src)), o2 = path.join(dir2, 'slides.' + X);
          fs.cpSync(src, s2, { recursive: true }); await exec('/usr/bin/open', ['-gj', '-a', 'Keynote'], { timeout: 60000 }); // out of the way: hidden, behind the outputs
          done = await got('Keynote', exec('/usr/bin/osascript', ['-e', X === 'pptx' ? KEY_PPT : KEY_MAC, s2, o2]), o2); } }
      const so = !done && office();
      if (so) done = await got('LibreOffice', exec(so, ['-env:UserInstallation=' + require('url').pathToFileURL(path.join(dir, 'profile')).href, '--headless', '--convert-to', X, '--outdir', dir, src]));
      const own = !done && require('./player.js').can(); if (own) done = await got('StageWall', require('./player.js').convert(src, out, X));
      if (done) return { ok: true, pdf: fs.readFileSync(out), rough: KEY && (!!so || !!own) && !TEST };
      console.error('slides:', tried.join(' | '));
      if (KEY) return { error: MAC ? (hasApp('Keynote') ? 'Keynote couldn\'t convert it. In Keynote, choose File ▸ Export To ▸ PowerPoint and add that' : 'Keynote isn\'t installed on this Mac. Install it, or add a Mac that has it in Display computers') : 'Windows has no Keynote. Add a Mac that has it: install StageWall Display on it and add it in Display computers. Or export the presentation from Keynote as PowerPoint (File ▸ Export To ▸ PowerPoint; also on iCloud.com) and add that', detail: tried.join(' | ') };
      const none = !tried.length || (WIN && !so && /80040154|class not registered|New-Object|Cannot create|Retrieving the COM/i.test(tried.join()));
      return { error: none ? 'PowerPoint isn\'t installed on this computer. Save the presentation as a PDF and add that' : 'PowerPoint couldn\'t convert it. Save the presentation as a PDF and add that', detail: tried.join(' | ') };
    } catch (e) { return { error: String(e.message) }; } finally { for (const d of [dir, dir2]) if (d) fs.rm(d, { recursive: true, force: true, maxRetries: 3 }, () => {}); }
  }
  return { can, run: (p) => (busy = busy.then(() => convert(p || {}), () => convert(p || {}))) };
};
let one = null;
module.exports = { of: (app) => one || (one = make(app)), setup: ({ app, ipcMain }) => {
  const S = module.exports.of(app);
  ipcMain.handle('slides-can', () => S.can()); ipcMain.handle('slides-pdf', (_e, p) => S.run(p));
} };
