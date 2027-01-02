// Updates (StageWall Production). It looks at the releases in the public downloads repository: a minute after it starts and
// every few hours, unless that is switched off, or from Help ▸ Check for Updates. Nothing is downloaded or installed until
// you say so, and nothing about updates appears or installs while a show runs. Help ▸ Go Back to a Previous Version
// installs an earlier release the same way.
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const DOWNLOADS = 'clintondue/StageWall-Downloads';
const RELEASES = `https://github.com/${DOWNLOADS}/releases`;
const API = `https://api.github.com/repos/${DOWNLOADS}/releases?per_page=30`;
const verOf = (t) => { const m = /(\d+)\.(\d+)(?:\.(\d+))?/.exec(String(t)); return m ? [+m[1], +m[2], +(m[3] || 0)] : [0, 0, 0]; }; // also from names like StageWall-v1.3.0
const newer = (a, b) => { const x = verOf(a), y = verOf(b); for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] > y[i]; return false; };
const verText = (t) => verOf(t).join('.');
const sizeText = (n) => Math.round(n / 1e6) + ' MB';
const DOWNGRADE = '1.4.1'; // Mac installers (.pkg) made before this version leave a newer app in place: going back to those takes the .dmg

// the installer for this computer. GitHub writes the spaces in a file's name as dots
function installerOf(assets, chip, platform, dmg) {
  const want = platform === 'win32' ? /^StageWall.Production.Setup.*\.exe$/i : platform === 'darwin' ? new RegExp('^StageWall.Production.*-' + chip + (dmg ? '\\.dmg$' : '\\.pkg$'), 'i') : null;
  const a = want && (assets || []).find((x) => want.test(x.name)); if (!a || !String(a.browser_download_url || '').toLowerCase().startsWith(`${RELEASES}/download/`.toLowerCase())) return null;
  return { name: path.basename(a.name), url: a.browser_download_url, size: a.size, sha: (/^sha256:([0-9a-f]{64})$/.exec(a.digest || '') || [])[1] || '' };
}
// GitHub's list → what StageWall needs of it, newest version first
function readReleases(list, chip, platform) {
  return (Array.isArray(list) ? list : []).filter((j) => j && j.tag_name && !j.draft && !j.prerelease).map((j) => ({
    tag: j.tag_name, url: String(j.html_url || '').startsWith('https://github.com/') ? j.html_url : RELEASES, at: Date.parse(j.published_at) || 0,
    build: (/\bbuild:?\s*`?([0-9a-f]{7})\b/i.exec(j.body || '') || [])[1] || '',
    file: installerOf(j.assets, chip, platform, false), old: installerOf(j.assets, chip, platform, platform === 'darwin' && newer(DOWNGRADE, j.tag_name)) })).sort((a, b) => (newer(a.tag, b.tag) ? -1 : newer(b.tag, a.tag) ? 1 : 0));
}

module.exports = ({ app, name, version, build, getWin }) => {
  const { dialog, shell, BrowserWindow, net } = require('electron');
  const chip = process.arch === 'arm64' || app.runningUnderARM64Translation ? 'AppleSilicon' : 'Intel';
  const file = (n) => path.join(app.getPath('userData'), n), LATER = file('update-later.txt'), PREF = file('update-settings.json'), CACHE = file('releases.json');
  const win = () => { const w = getWin(); return w && !w.isDestroyed() ? w : null; };
  const ask = (o) => { const w = win(), p = Object.assign({ type: 'info', noLink: true }, o); return (w ? dialog.showMessageBox(w, p) : dialog.showMessageBox(p)).then((r) => r.response); };
  const page = (js, no) => { const w = win(); return w ? w.webContents.executeJavaScript(js).catch(() => no) : Promise.resolve(no); };
  // why now is not the moment ('' when it is): the page knows what is on the outputs
  const showOn = () => page("window.stagewallShowOn?window.stagewallShowOn():''", '');
  const auto = () => { try { return JSON.parse(fs.readFileSync(PREF, 'utf8')).auto !== false; } catch (e) { return true; } };
  const setAuto = (v) => { try { fs.writeFileSync(PREF, JSON.stringify({ auto: !!v })); } catch (e) {} };

  // the releases; without internet, the list from last time (an installer that is still in Downloads works without it)
  function releases() {
    const cached = () => { try { const l = readReleases(JSON.parse(fs.readFileSync(CACHE, 'utf8')), chip, process.platform); if (l.length) l.offline = true; return l.length ? l : null; } catch (e) { return null; } };
    return new Promise((resolve) => {
      try {
        const r = net.request({ url: process.env.STAGEWALL_TEST_RELEASES || API, headers: { 'User-Agent': 'StageWall', Accept: 'application/vnd.github+json' } });
        const b = []; r.on('response', (res) => { res.on('data', (d) => b.push(d)); res.on('end', () => { try { const t = Buffer.concat(b).toString('utf8'), j = JSON.parse(t); if (res.statusCode !== 200 || !Array.isArray(j)) return resolve(cached());
          try { fs.writeFileSync(CACHE, t); } catch (e) {} resolve(readReleases(j, chip, process.platform)); } catch (e) { resolve(cached()); } }); res.on('error', () => resolve(cached())); });
        r.on('error', () => resolve(cached())); setTimeout(() => resolve(cached()), 10000); r.end();
      } catch (e) { resolve(cached()); }
    });
  }

  // is this installer in Downloads already, whole?
  const target = (f) => path.join(app.getPath('downloads'), f.name.replace(/(\.\w+)$/, (x) => (/\d+\.\d+/.test(f.name) ? x : '-' + verText(f.ver) + x))); // (the Windows name has no version in it)
  const here = async (f) => { const p = target(f); try { if (!f.sha || fs.statSync(p).size !== f.size) return ''; const h = crypto.createHash('sha256'); for await (const d of fs.createReadStream(p)) h.update(d); return h.digest('hex') === f.sha ? p : ''; } catch (e) { return ''; } };
  // into Downloads, with a small progress window (closing it cancels); what arrived is checked against GitHub's own fingerprint
  function fetchInstaller(f) {
    const to = target(f), part = to + '.part';
    return new Promise((resolve, reject) => {
      const w = new BrowserWindow({ width: 440, height: 150, useContentSize: true, resizable: false, minimizable: true, maximizable: false, fullscreenable: false, title: 'Downloading StageWall', backgroundColor: '#151820', autoHideMenuBar: true, parent: win() || undefined, webPreferences: { sandbox: true } });
      w.setMenuBarVisibility(false);
      w.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent('<!DOCTYPE html><title>Downloading StageWall</title><style>body{margin:0;padding:22px 24px;background:#151820;color:#e8ebf2;font:14px Inter,"Segoe UI",system-ui,sans-serif;user-select:none}#b{height:8px;border-radius:4px;background:#262b37;overflow:hidden;margin:16px 0 12px}#i{height:100%;width:0;background:#4f7bff}small{color:#8a93a6}</style><div>Downloading StageWall Production…</div><div id="b"><div id="i"></div></div><small id="t">Connecting…</small>'));
      let got = 0, done = false, shown = 0, last = Date.now(); const h = crypto.createHash('sha256'), out = fs.createWriteStream(part);
      const bar = (p) => { const m = win(); if (m) m.setProgressBar(p); };
      const end = (err) => { if (done) return; done = true; clearInterval(stall); try { rq.abort(); } catch (e) {} bar(-1); if (!w.isDestroyed()) w.destroy();
        out.end(() => { if (!err && got !== f.size) err = new Error('the download is not complete'); if (!err && f.sha && h.digest('hex') !== f.sha) err = new Error('the file that arrived is damaged');
          if (err) { fs.rm(part, { force: true }, () => {}); return reject(err); } fs.rename(part, to, (e) => (e ? reject(e) : resolve(to))); }); };
      const stall = setInterval(() => { if (Date.now() - last > 60000) end(new Error('the connection stopped')); }, 5000);
      out.on('error', (e) => end(e)); w.on('close', () => end(Object.assign(new Error('cancelled'), { cancelled: true })));
      const rq = net.request({ url: f.url, headers: { 'User-Agent': 'StageWall' } });
      rq.on('error', (e) => end(e));
      rq.on('response', (res) => { if (res.statusCode !== 200) return end(new Error('GitHub answered ' + res.statusCode));
        res.on('data', (d) => { if (done) return; got += d.length; last = Date.now(); h.update(d); out.write(d); if (last - shown < 150) return; shown = last; const p = Math.min(1, got / f.size);
          bar(p); w.webContents.executeJavaScript(`document.getElementById('i').style.width='${(p * 100).toFixed(1)}%';document.getElementById('t').textContent='${sizeText(got)} of ${sizeText(f.size)}'`).catch(() => {}); });
        res.on('end', () => end()); res.on('error', (e) => end(e)); });
      rq.end();
    });
  }

  // when StageWall Production is closed: open the installer that waits for it
  let onQuit = null, busy = false;
  app.on('before-quit', (e) => { if (!onQuit) return; const f = onQuit; onQuit = null; e.preventDefault(); shell.openPath(f).catch(() => {}).then(() => setTimeout(() => app.quit(), 1500)); });

  const noShow = async (what) => { const why = await showOn(); if (!why) return false;
    await ask({ type: 'warning', message: 'Not during a show', detail: `${why} StageWall doesn't ${what} while a show runs. Pause it or close its outputs first, and unlock the show if it is locked.`, buttons: ['OK'] }); return true; };

  // download the installer of one release, and open it now or when StageWall is closed
  async function install(r, f, back) {
    f.ver = r.tag; const v = verText(r.tag); let to = await here(f);
    if (!to) try { to = await fetchInstaller(f); } catch (e) {
      if (!e.cancelled && await ask({ type: 'warning', message: `StageWall ${v} couldn't be downloaded`, detail: (/^net::/.test(e.message) ? 'The connection to GitHub was lost' : String(e.message || e).replace(/^./, (c) => c.toUpperCase())) + '.', buttons: ['OK', 'Open the Release Page'], defaultId: 0, cancelId: 0 }) === 1) shell.openExternal(r.url); return; }
    const busyShow = await showOn(); // (a show may have started during the download)
    const saved = await page(`window.stagewallSave?window.stagewallSave(${JSON.stringify('before ' + v)}):false`, false);
    const dmg = /\.dmg$/i.test(to), B = busyShow ? ['When I Close StageWall', 'Not Now'] : ['Install Now', 'When I Close StageWall', 'Not Now'];
    const c = B[await ask({ type: saved && !busyShow ? 'info' : 'warning', message: `StageWall ${v} is ready to install`, buttons: B, defaultId: saved || busyShow ? 0 : B.length - 1, cancelId: B.length - 1,
      detail: (busyShow ? busyShow + ' It can be installed when you close StageWall.\n\n' : '') + (saved ? 'Your project is saved, and a copy of it as it is now is in File ▸ Restore a Previous Version. ' : 'This show isn\'t saved in a project folder: choose Not Now and save it first if you want to keep it. ')
        + (dmg ? `A window opens: drag StageWall Production onto Applications and choose Replace. This installs only StageWall Production; for StageWall Display ${v}, use its own installer from the release page.` : 'Installing closes StageWall Production, and StageWall Display if it runs on this computer.')
        + (back ? '\n\nA show you changed in this newer version may use things the earlier one doesn\'t have.' : '') + '\n\nAfterwards, update the display computers in Screen Deck ▸ Update StageWall Display.' })];
    if (c === 'Not Now') { onQuit = null; shell.showItemInFolder(to); return; }
    if (c === 'When I Close StageWall') { onQuit = to; page(`window.stagewallSay&&window.stagewallSay(${JSON.stringify(`StageWall ${v} will be installed when you close StageWall Production`)})`); return; }
    if (await noShow('install anything')) return;
    const err = await shell.openPath(to); if (err) { await ask({ type: 'warning', message: 'The installer didn\'t open', detail: err + '\nOpen it yourself: ' + to, buttons: ['OK'] }); shell.showItemInFolder(to); return; }
    setTimeout(() => app.quit(), 1500);
  }

  async function check(loud) {
    if (busy) return 'busy'; if (!loud && await showOn()) return 'show';
    if (loud && await noShow('look for updates')) return 'show';
    busy = true;
    try {
      const L = await releases(), r = L && !L.offline && L[0];
      if (!r) { if (loud) await ask({ message: 'Couldn\'t check for updates', detail: 'GitHub didn\'t answer. Check the internet connection, or look at ' + RELEASES, buttons: ['OK'] }); return 'offline'; }
      const up = newer(r.tag, version), other = !up && !newer(version, r.tag) && r.build && r.build !== build.build && r.at > Date.parse(build.date.replace(' ', 'T'));
      if (!up && !(loud && other)) { if (loud) await ask({ message: `${name} is up to date`, detail: `Version ${verText(version)} · build ${build.build}`, buttons: ['OK'] }); return 'none'; }
      if (!loud) { try { if (fs.readFileSync(LATER, 'utf8') === r.tag) return 'later'; } catch (e) {} if (await showOn()) return 'show'; } // it was put off: only the menu asks again
      const B = r.file ? ['Download…', 'Open the Release Page', 'Later'] : ['Open the Release Page', 'Later'];
      const c = B[await ask({ message: `${name} ${verText(r.tag)} is available`, detail: `You have ${verText(version)}, build ${build.build}.${r.file ? ` The new installer is ${sizeText(r.file.size)} and goes into your Downloads folder. You choose when it is installed${L.some((x) => newer(r.tag, x.tag) && x.old) ? ', and Help ▸ Go Back to a Previous Version undoes it' : ''}.` : ' Download the installer for your computer from the release page.'}`, buttons: B, defaultId: 0, cancelId: B.length - 1 })];
      if (c === 'Later') { try { fs.writeFileSync(LATER, r.tag); } catch (e) {} return 'later'; }
      if (c === 'Download…') await install(r, r.file, false); else shell.openExternal(r.url);
      return 'asked';
    } finally { busy = false; }
  }

  async function back() {
    if (busy || await noShow('change its version')) return; busy = true;
    try {
      const L = await releases(), older = (L || []).filter((r) => newer(version, r.tag) && r.old); let list = older;
      if (L && L.offline) { list = []; for (const r of older) if (await here(Object.assign(r.old, { ver: r.tag }))) list.push(r); }
      if (!list.length) { const c = await ask({ message: L && !L.offline ? 'There is no earlier version to go back to' : 'Couldn\'t get the earlier versions', detail: L && !L.offline ? `${name} ${verText(version)} is the first one on the downloads page.` : 'GitHub didn\'t answer, and there is no earlier installer in your Downloads folder.', buttons: ['OK', 'Open the Downloads Page'], defaultId: 0, cancelId: 0 }); if (c === 1) shell.openExternal(RELEASES); return; }
      const P = list.slice(0, 4), B = [...P.map((r) => 'StageWall ' + verText(r.tag)), 'Cancel'];
      const c = await ask({ message: 'Go back to a previous version', detail: `You have ${verText(version)}. Choose the version to install instead. Your projects stay where they are.\n\n${P.map((r) => `${verText(r.tag)} · ${new Date(r.at).toLocaleDateString()} · ${sizeText(r.old.size)}`).join('\n')}`, buttons: B, defaultId: 0, cancelId: B.length - 1 });
      if (P[c]) { try { fs.writeFileSync(LATER, (L[0] || {}).tag || ''); } catch (e) {} await install(P[c], P[c].old, true); } // (and don't offer the version you leave again by itself)
    } finally { busy = false; }
  }

  // by itself: a minute after the start, then every 6 hours. During a show it waits, and looks again 10 minutes later
  function start() { let next = Date.now() + 60000; const tick = async () => { if (Date.now() < next || !auto() || onQuit) return; next = Date.now() + 6 * 3600e3; if (await check(false) === 'show') next = Date.now() + 10 * 60e3; }; setInterval(() => tick().catch(() => {}), 15000); }
  return { check, back, start, auto, setAuto };
};
Object.assign(module.exports, { newer, verText, installerOf, readReleases });
