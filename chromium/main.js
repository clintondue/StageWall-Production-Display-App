// StageWall Production on Chromium (Electron). Same page as the native app (web/index.html),
// drawn with Chromium's own graphics path, for Macs where WebKit's WebGL doesn't start.
const { app, BrowserWindow, Menu, shell, nativeTheme, screen, ipcMain, powerSaveBlocker, Tray, nativeImage } = require('electron');
const path = require('path');

// An update installed by StageWall Production (StageWall Display only) lives in the user's data folder and
// runs instead of the installed code, as long as it was made on top of exactly this installed build.
// Installing a new version by hand replaces the installed build, and the old update is dropped.
{
  const fsx = require('fs'), OVR = path.join(app.getPath('userData'), 'app-update');
  if (__dirname !== OVR && !process.env.STAGEWALL_NO_UPDATE) {
    try {
      const meta = JSON.parse(fsx.readFileSync(path.join(OVR, 'update.json'), 'utf8'));
      if (meta.base === require('./build.js').of(__dirname).build && fsx.existsSync(path.join(OVR, 'main.js'))) {
        global.STAGEWALL_INSTALLED = __dirname; require(path.join(OVR, 'main.js')); return;
      }
      fsx.rmSync(OVR, { recursive: true, force: true });
    } catch (e) {}
  }
}

// StageWall Display is the same app, packaged with "stagewallRole": "display": always a display computer
const PKG = require('./package.json');
const NAME = PKG.productName || 'StageWall Production';
// this build: version, a build code made from the app's own code (the same code always has the same
// code, wherever it was built) and when it was built; global.STAGEWALL_INSTALLED is set when an update runs
const BUILD = Object.assign(require('./build.js').of(__dirname), { version: PKG.version, updated: !!global.STAGEWALL_INSTALLED });
ipcMain.on('build-info', (e) => { e.returnValue = BUILD; });
// Updates: StageWall Production looks at the repository's latest release (quietly a minute after it starts,
// or from Help ▸ Check for Updates) and says when a newer version is there to download
const RELEASES = 'https://github.com/clintondue/StageWall-Production-Display-App/releases/latest';
const newer = (a, b) => { const x = String(a).replace(/^v/, '').split('.').map(Number), y = String(b).replace(/^v/, '').split('.').map(Number); for (let i = 0; i < 3; i++) { if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0); } return false; };
function latestRelease() {
  return new Promise((resolve) => {
    try {
      const { net } = require('electron');
      const r = net.request({ url: 'https://api.github.com/repos/clintondue/StageWall-Production-Display-App/releases/latest', headers: { 'User-Agent': 'StageWall', Accept: 'application/vnd.github+json' } });
      const b = []; r.on('response', (res) => { res.on('data', (d) => b.push(d)); res.on('end', () => { try { const j = JSON.parse(Buffer.concat(b).toString('utf8')); resolve(j && j.tag_name ? { tag: j.tag_name, url: j.html_url || RELEASES } : null); } catch (e) { resolve(null); } }); });
      r.on('error', () => resolve(null)); setTimeout(() => resolve(null), 10000); r.end();
    } catch (e) { resolve(null); }
  });
}
async function checkUpdates(loud) {
  const { dialog } = require('electron');
  const r = await latestRelease();
  if (!r) { if (loud) dialog.showMessageBox(win || undefined, { type: 'info', message: 'Couldn\'t check for updates', detail: 'GitHub didn\'t answer. Check the internet connection, or look at ' + RELEASES, buttons: ['OK'] }); return; }
  if (newer(r.tag, PKG.version)) {
    const ok = await dialog.showMessageBox(win || undefined, { type: 'info', message: `${NAME} ${r.tag.replace(/^v/, '')} is available`, detail: `You have ${String(PKG.version).replace(/\.0$/, '')}. Download the installer for your computer from the release page, then update the display computers from Display computers.`, buttons: ['Open the Release Page', 'Later'], defaultId: 0, cancelId: 1 });
    if (ok.response === 0) shell.openExternal(r.url);
  } else if (loud) dialog.showMessageBox(win || undefined, { type: 'info', message: `${NAME} is up to date`, detail: `Version ${String(PKG.version).replace(/\.0$/, '')} · build ${BUILD.build}`, buttons: ['OK'] });
}
function showAbout() {
  const { dialog } = require('electron');
  dialog.showMessageBox(win || undefined, { type: 'info', title: 'About ' + NAME, message: NAME,
    detail: `Version ${String(PKG.version).replace(/\.0$/, '')}\nBuild ${BUILD.build}${BUILD.updated ? ' (updated from StageWall Production)' : ''}\nBuilt ${BUILD.date}`, buttons: ['OK'] });
}
if (process.platform === 'darwin') app.setAboutPanelOptions({ applicationName: NAME, applicationVersion: String(PKG.version).replace(/\.0$/, ''), version: 'Build ' + BUILD.build + ' · ' + BUILD.date });
const LOCKED = PKG.stagewallRole === 'display';
const WEB_VERSION = 'https://clintondue.github.io/3D-LED-Visualizer-web/';
app.setName(NAME);
// keep the settings, last show and output devices from before the rename (StageWall Previz)
{ const fs = require('fs'), oldDir = path.join(app.getPath('appData'), 'StageWall Previz'), newDir = path.join(app.getPath('appData'), NAME);
  if (!LOCKED && fs.existsSync(oldDir) && !fs.existsSync(newDir)) app.setPath('userData', oldDir); }
nativeTheme.themeSource = 'dark';

let win = null;
// Director (editing) or display computer (shows its outputs for a Director on the network); see net.js
// remote control: StageWall Display's screen gets out of the way (still painting) and comes back only if it was showing
let awayShown = false, remoteAway = false;
// show control (OSC / HTTP) on StageWall Production
if (!LOCKED) { try { require('./control.js')({ ipcMain, getWin: () => win }); } catch (e) { console.error('show control', e); } }
// graphics-card temperature and load, every 5 seconds
try { require('./gpu.js')({ ipcMain, send: (ch, v) => { if (win && !win.isDestroyed()) win.webContents.send(ch, v); } }); } catch (e) { console.error('gpu readings', e); }
const NET = require('./net.js')({ app, ipcMain, getWin: () => win, BrowserWindow, locked: LOCKED,
  screenAway: LOCKED ? () => { if (!ghost) awayShown = true; remoteAway = true; toGhost(false); } : null,
  screenBack: LOCKED ? () => { remoteAway = false; if (awayShown) showScreen(); awayShown = false; } : null });
const DISPLAY = NET.mode === 'display';
// project folders in Documents/StageWall (Production only)
const PRJ = LOCKED ? null : require('./project.js')({ app, ipcMain });
// other video, audio and pictures become HAP, WAV and PNG
if (!LOCKED) { try { require('./convert.js')({ app, ipcMain, prj: PRJ }); } catch (e) { console.error('convert', e); } }
// laptops with two graphics chips (ASUS ROG and other gaming laptops, older MacBook Pros): ask for the
// fast one, not the built-in chip; and use the graphics card even where Chromium is unsure of its driver
app.commandLine.appendSwitch('force_high_performance_gpu');
app.commandLine.appendSwitch('ignore-gpu-blocklist');
// keep drawing and playing when a window is covered (a display computer's own window sits behind its
// full-screen outputs): no occlusion detection, no backgrounding of covered windows or their timers
app.commandLine.appendSwitch('disable-features', 'CalculateNativeWinOcclusion');
app.commandLine.appendSwitch('disable-renderer-backgrounding');
app.commandLine.appendSwitch('disable-backgrounding-occluded-windows');
app.commandLine.appendSwitch('disable-background-timer-throttling');
// a display computer plays the show's sound without anyone clicking first
if (DISPLAY) app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');

// Windows blocks dragging files from Explorer into a program that runs as administrator: say so, and offer to start
// again as the normal user. Asked once; not again when that didn't help (an account that is always administrator).
function checkAdmin() {
  if (process.platform !== 'win32' || LOCKED || !app.isPackaged) return;
  const fs = require('fs'), { execFile, spawn } = require('child_process'), mark = path.join(app.getPath('userData'), 'admin-asked');
  execFile('whoami', ['/groups'], { windowsHide: true }, async (err, out) => {
    if (err || !/S-1-16-(12288|16384)/.test(out)) { try { fs.unlinkSync(mark); } catch (e) {} return; }
    if (fs.existsSync(mark) || !win || win.isDestroyed()) return;
    const r = await dialog.showMessageBox(win, { type: 'info', buttons: ['Restart Normally', 'Keep Running'], defaultId: 0, cancelId: 1, noLink: true,
      message: NAME + ' is running as administrator', detail: 'Windows then blocks dragging files from Explorer onto the LED screens. Restart it normally to drag files in. (Double-clicking a screen to load media works either way.)' });
    try { fs.writeFileSync(mark, '1'); } catch (e) {}
    if (r.response !== 0) return;
    const exe = process.execPath;
    app.once('quit', () => spawn(path.join(process.env.WINDIR || 'C:\\Windows', 'explorer.exe'), [exe], { detached: true, stdio: 'ignore' }).unref());
    app.quit();
  });
}

function createWindow() {
  win = new BrowserWindow({
    width: 1440, height: 900, minWidth: 960, minHeight: 620,
    title: DISPLAY && !LOCKED ? NAME + ' · Display computer' : NAME, backgroundColor: '#151820', show: false,
    webPreferences: { contextIsolation: true, sandbox: true, spellcheck: false, backgroundThrottling: false,
      preload: path.join(__dirname, 'preload.js') }
  });
  // in the background (started by Production) its own black screen stays hidden; its outputs still open
  // Watchdog: if the page crashes, load it again (StageWall Display then rejoins the show by itself); if
  // StageWall Display stops responding for 8 seconds, restart its page
  win.webContents.on('render-process-gone', (_e, d) => {
    if (!d || d.reason === 'clean-exit') return;
    if (process.env.STAGEWALL_DEBUG) console.log('stagewall: page gone (' + d.reason + '), reloading');
    setTimeout(() => { if (win && !win.isDestroyed()) win.webContents.reload(); }, 1000);
  });
  let hangT = null;
  win.on('unresponsive', () => { if (!LOCKED) return; clearTimeout(hangT); hangT = setTimeout(() => { if (!win || win.isDestroyed()) return;
    if (process.env.STAGEWALL_DEBUG) console.log('stagewall: not responding, restarting the page');
    try { win.webContents.forcefullyCrashRenderer(); } catch (e) {} setTimeout(() => { if (win && !win.isDestroyed()) win.webContents.reload(); }, 600); }, 8000); });
  win.on('responsive', () => clearTimeout(hangT));
  win.once('ready-to-show', () => { setTimeout(checkAdmin, 2500); if (BG && !shownByUser) { if (LOCKED) toGhost(true); return; } win.show(); if (LOCKED) win.setFullScreen(true); });
  // StageWall Display: the videos play inside this window, so it must keep painting even when it looks minimized or hidden.
  // A really minimized or hidden window only gets a new video frame about 4 times a second, and every output lags.
  if (LOCKED) {
    win.on('minimize', () => { if (process.env.STAGEWALL_DEBUG) console.log('stagewall: minimize event, ghost=' + ghost); if (ghost) { win.setOpacity(0); win.restore(); showScreen(); } else { win.setOpacity(0); setTimeout(() => toGhost(false), 0); } });
    win.on('focus', () => { if (process.env.STAGEWALL_DEBUG) console.log('stagewall: focus, ghost=' + ghost); if (ghost && !remoteAway && Date.now() - ghostAt > 800) showScreen(); });
  }
  // Production minimized / restored: its page lets the display computers run free, then takes their frame
  if (!LOCKED) { win.on('minimize', () => win.webContents.send('win-state', { min: true })); win.on('restore', () => win.webContents.send('win-state', { min: false })); }
  // StageWall Display fills its main screen (black, logo, display number); Esc leaves full screen
  if (LOCKED) win.webContents.on('before-input-event', (e, input) => { if (input.type === 'keyDown' && input.key === 'Escape' && win.isFullScreen()) { e.preventDefault(); win.setFullScreen(false); } });
  win.loadFile(path.join(__dirname, 'web', 'index.html'), DISPLAY ? { query: { display: '1' } } : undefined);
  if (DISPLAY) powerSaveBlocker.start('prevent-display-sleep'); // a display computer must not dim or sleep

  const wc = win.webContents;
  // Mac touch: tooltips say ⌘ instead of Ctrl
  if (process.platform === 'darwin') wc.on('dom-ready', () => wc.executeJavaScript(
    "for(const el of document.querySelectorAll('[title]'))el.title=el.title.replace(/Ctrl\\+/g,'⌘')").catch(() => {}));
  // anything on the web opens in the default browser
  wc.setWindowOpenHandler(({ url, frameName, features }) => {
    // the Output Mapping editor opens in its own window
    if (frameName === 'stagewall-ao' && (url === 'about:blank' || url === '')) {
      return { action: 'allow', overrideBrowserWindowOptions: {
        width: 1180, height: 780, minWidth: 820, minHeight: 520, title: 'Output Mapping',
        backgroundColor: '#0b0d12', webPreferences: { backgroundThrottling: false, spellcheck: false } } };
    }
    // remote control of a display computer
    if (frameName.startsWith('stagewall-remote') && (url === 'about:blank' || url === '')) {
      return { action: 'allow', overrideBrowserWindowOptions: { width: 1280, height: 820, minWidth: 640, minHeight: 420, title: 'Remote control',
        backgroundColor: '#000000', autoHideMenuBar: true, webPreferences: { backgroundThrottling: false, spellcheck: false } } };
    }
    // video output: full screen on a chosen display, or a plain window
    if (frameName.startsWith('stagewall-out') && (url === 'about:blank' || url === '')) {
      const d = displayFromFeatures(features);
      const base = { title: 'Output', backgroundColor: '#000000', autoHideMenuBar: true, skipTaskbar: BG && !shownByUser,
        webPreferences: { backgroundThrottling: false, spellcheck: false } };
      if (d) return { action: 'allow', overrideBrowserWindowOptions: { ...base,
        x: d.bounds.x, y: d.bounds.y, width: d.bounds.width, height: d.bounds.height,
        frame: false, hasShadow: false, enableLargerThanScreen: true } };
      return { action: 'allow', overrideBrowserWindowOptions: { ...base, width: 960, height: 540 } };
    }
    if (/^(https?|mailto):/.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  wc.on('did-create-window', (child, { frameName, options }) => {
    if (!frameName.startsWith('stagewall-out') || options.frame !== false) return;
    // put it on its display and make it full screen there (its own Space on that display)
    child.setBounds({ x: options.x, y: options.y, width: options.width, height: options.height });
    child.once('ready-to-show', () => { child.setFullScreen(true); });
    setTimeout(() => { if (!child.isDestroyed() && !child.isFullScreen()) child.setFullScreen(true); }, 400);
    child.webContents.on('before-input-event', (e, input) => { if (input.key === 'Escape') e.preventDefault(); });
  });
  wc.on('will-navigate', (e, url) => { if (!url.startsWith('file:')) { e.preventDefault(); shell.openExternal(url); } });
  // if the page's renderer crashes (e.g. a huge video), come back instead of a blank window
  wc.on('render-process-gone', () => { if (win) win.reload(); });
  // closing the main window also closes the Output Mapping window
  win.on('closed', () => { win = null; BrowserWindow.getAllWindows().forEach((w) => w.close()); });
}

function displayList() {
  const primary = screen.getPrimaryDisplay().id;
  return screen.getAllDisplays().map((d, i) => ({
    id: d.id, label: d.label || (d.internal ? 'Built-in display' : 'Display ' + (i + 1)),
    primary: d.id === primary, internal: !!d.internal, bounds: d.bounds, scale: d.scaleFactor,
    width: Math.round(d.bounds.width * d.scaleFactor), height: Math.round(d.bounds.height * d.scaleFactor),
    hz: (HZ && HZ.info(d.id) && HZ.info(d.id).hz) || Math.round(d.displayFrequency || 0) || null,
    rates: (HZ && HZ.info(d.id) && HZ.info(d.id).rates) || null,   // rates offered at the current resolution
    bpc: d.depthPerComponent || null, depth: d.colorDepth || null   // colour depth: bits per channel, and per pixel
  }));
}
function displayFromFeatures(features) {
  const m = /(?:^|,)\s*display=(\d+)/.exec(features || '');
  return m ? screen.getAllDisplays().find((d) => String(d.id) === m[1]) : null;
}
ipcMain.handle('displays', () => displayList());
// refresh rates: read them again, and change one display's rate (System refresh rate)
let HZ = null;
ipcMain.handle('hz-refresh', async () => { if (HZ) await HZ.refresh(); return displayList(); });
ipcMain.handle('hz-set', async (_e, id, rate) => { if (!HZ) return { ok: false, error: 'not ready' }; const r = await HZ.set(id, rate); if (win) win.webContents.send('displays-changed'); return r; });
ipcMain.handle('hz-can', () => !!(HZ && HZ.canSet()));

// Save show / export / WAV / PNG: always ask where to save, starting in Downloads
app.on('session-created', (s) => s.on('will-download', (_e, item) => {
  item.setSaveDialogOptions({ defaultPath: path.join(app.getPath('downloads'), item.getFilename()) });
}));

function setMode(mode) {
  const { dialog } = require('electron');
  const r = dialog.showMessageBoxSync(win, { type: 'question', buttons: ['Restart', 'Cancel'], defaultId: 0, cancelId: 1,
    message: mode === 'display' ? 'Switch this computer to Display Computer Mode?' : 'Switch this computer to Director Mode?',
    detail: mode === 'display' ? 'StageWall restarts and waits for a Director on the network. It then shows the outputs the Director assigns to this computer\'s displays. Save your show first.' : 'StageWall restarts as the editing app (Director).' });
  if (r !== 0) { Menu.setApplicationMenu(menu()); return; }
  NET.mode = mode;
  require('fs').writeFileSync(require('path').join(app.getPath('userData'), 'stagewall-net.json'), JSON.stringify(Object.assign({}, NET, { mode }), null, 1));
  app.relaunch(); app.exit(0);
}

function menu() {
  const run = (js) => () => win && win.webContents.executeJavaScript(js).catch(() => {});
  return Menu.buildFromTemplate([
    ...(process.platform === 'darwin' ? [{ role: 'appMenu' }] : []),
    { label: 'File', submenu: [
      ...(DISPLAY ? [] : [{ label: 'Save Show…', click: run("document.getElementById('b-save')?.click()") },
        { label: 'Export for StageWall Previz…', accelerator: 'CmdOrCtrl+Shift+E', click: run("typeof prjExportPreviz==='function'&&prjExportPreviz()") },
        ...(LOCKED ? [] : [{ label: 'Start StageWall Display with Production', type: 'checkbox', checked: startLocalDisplay(),
          click: (mi) => { try { fs.writeFileSync(localPrefFile(), JSON.stringify({ start: mi.checked })); } catch (e) {} if (mi.checked) launchLocalDisplay(); } }]),
        { label: 'Restore a Previous Version…', click: run("typeof prjHistoryOpen==='function'&&prjHistoryOpen()") },
        { label: 'Show Control (OSC, HTTP, MIDI)…', click: run("typeof ctlOpen==='function'&&ctlOpen()") },
        { label: 'Media Library…', click: run("typeof mediaLibraryOpen==='function'&&mediaLibraryOpen()") },
        { label: 'Export Pixel Maps…', click: run("typeof pixelMapExport==='function'&&pixelMapExport()") },
        ...(PRJ ? [{ label: 'Show Project Folder', click: () => { const d = PRJ.current() || PRJ.root(); try { require('fs').mkdirSync(d, { recursive: true }); } catch (e) {} shell.openPath(d); } }] : []),
        { type: 'separator' }]),
      ...(LOCKED ? [] : [{ label: 'Director Mode (edit the show)', type: 'radio', checked: !DISPLAY, click: () => { if (DISPLAY) setMode('director'); } },
      { label: 'Display Computer Mode (show outputs for a Director)', type: 'radio', checked: DISPLAY, click: () => { if (!DISPLAY) setMode('display'); } }]),
      // StageWall Display: minimize its own screen (its output windows keep playing); it leaves full screen first
      ...(LOCKED ? [{ type: 'separator' }, { label: 'Show Network Password…', click: () => { showScreen(); run("typeof netPassDialog==='function'&&netPassDialog()")(); } },
        { label: 'Minimize', accelerator: 'CmdOrCtrl+M', click: minimizeScreen },
        { label: 'Start at Login', type: 'checkbox', checked: (() => { try { return app.getLoginItemSettings().openAtLogin; } catch (e) { return false; } })(),
          click: (mi) => { try { app.setLoginItemSettings({ openAtLogin: mi.checked }); } catch (e) {} } }] : []),
      { type: 'separator' }, process.platform === 'darwin' ? { role: 'close' } : { role: 'quit', label: 'Exit' } ] },
    { role: 'editMenu' },
    { label: 'View', submenu: [
      { role: 'reload' }, { type: 'separator' },
      { role: 'resetZoom' }, { role: 'zoomIn' }, { role: 'zoomOut' }, { type: 'separator' },
      { role: 'togglefullscreen' }, { type: 'separator' }, { role: 'toggleDevTools' } ] },
    // StageWall Display: its Minimize keeps the screen painting (see toGhost), so it replaces the standard one
    LOCKED ? { label: 'Window', submenu: [{ label: 'Minimize', click: minimizeScreen }, { label: 'Show Display Screen', click: showScreen }, { type: 'separator' }, { role: 'close' }] } : { role: 'windowMenu' },
    { role: 'help', submenu: [{ label: 'About ' + NAME, click: showAbout }, ...(LOCKED ? [] : [{ label: 'Check for Updates…', click: () => checkUpdates(true) }]), { type: 'separator' }, { label: 'Open the Web Version', click: () => shell.openExternal(WEB_VERSION) },
      { label: 'Graphics Info', click: () => { const w = new BrowserWindow({ width: 980, height: 820, title: 'Graphics Info', backgroundColor: '#ffffff' }); w.setMenuBarVisibility(false); w.loadURL('chrome://gpu'); } }] }
  ]);
}

// StageWall Display in the background: Production starts it on this computer when it opens (unless it is
// already running), so this computer's own outputs can run in Display and keep playing if Production closes
const fs = require('fs');
const BG = LOCKED && process.argv.includes('--background');
let shownByUser = false;
// one StageWall Display per computer: opening it again (e.g. by hand while it runs in the background) shows it
const ONLY = !LOCKED || app.requestSingleInstanceLock();
if (LOCKED) {
  if (!ONLY) app.quit();
  else app.on('second-instance', () => showScreen());
}
// StageWall Display in the system tray (Windows) / menu bar (Mac): show or hide its screen, or quit it
let tray = null;
// "ghost": the window stays open and painting, but fully see-through and click-through, so the videos keep every frame
let ghost = false, ghostAt = 0, ghostBounds = null;
// beyond every monitor: Windows doesn't always make a window see-through, so it also goes off-screen,
// where it keeps drawing (and its videos keep every frame) without being in the way
function offScreenBounds() {
  const ds = screen.getAllDisplays(), right = Math.max(...ds.map((d) => d.bounds.x + d.bounds.width)), top = Math.min(...ds.map((d) => d.bounds.y));
  const b = win.getBounds(); return { x: right + 400, y: top, width: b.width, height: b.height };
}
function keepOffScreen() { if (ghost && win && !win.isDestroyed()) { const o = offScreenBounds(), b = win.getBounds(); if (b.x !== o.x || b.y !== o.y) win.setBounds(o); } }
function toGhost(noTaskbar) {
  if (!win) return;
  if (process.env.STAGEWALL_DEBUG) console.log('stagewall: toGhost, fullscreen=' + win.isFullScreen());
  ghost = true; ghostAt = Date.now();
  const go = () => {
    if (!ghost || !win) return;
    win.setOpacity(0); if (win.isMinimized()) win.restore();
    if (!ghostBounds) ghostBounds = win.getNormalBounds();
    win.setBounds(offScreenBounds());
    win.setIgnoreMouseEvents(true); win.setSkipTaskbar(!!noTaskbar);
    if (!win.isVisible()) win.showInactive();
    keepOffScreen();
    ghostAt = Date.now(); win.blur(); trayMenu();
    if (process.env.STAGEWALL_DEBUG) console.log('stagewall: ghost on, visible=' + win.isVisible() + ' minimized=' + win.isMinimized() + ' bounds=' + JSON.stringify(win.getBounds()));
  };
  win.setOpacity(0);
  if (win.isFullScreen()) { win.once('leave-full-screen', () => setTimeout(go, 150)); win.setFullScreen(false); } else go();
}
function showScreen() {
  shownByUser = true; remoteAway = false; if (app.dock) app.dock.show();
  if (win) {
    ghost = false; win.setIgnoreMouseEvents(false); win.setSkipTaskbar(false);
    if (win.isMinimized()) win.restore();
    if (ghostBounds) { win.setBounds(ghostBounds); ghostBounds = null; } // back on its own monitor before going full screen
    win.show(); win.setFullScreen(true); win.setOpacity(1); win.focus();
  }
  trayMenu();
}
function minimizeScreen() { toGhost(false); }
function hideScreen() { toGhost(true); if (BG && app.dock) app.dock.hide(); setTimeout(trayMenu, 400); }
const screenShown = () => !!(win && win.isVisible() && !win.isMinimized() && !ghost);
function trayMenu() {
  if (!tray) return;
  const shown = screenShown();
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: 'StageWall Display · ' + require('os').hostname(), enabled: false },
    { label: BG && !shownByUser ? 'Running in the background with StageWall Production' : 'Running', enabled: false },
    { type: 'separator' },
    shown ? { label: 'Hide Display Screen', click: hideScreen } : { label: 'Show Display Screen', click: showScreen },
    { type: 'separator' },
    { label: 'Quit StageWall Display', click: () => app.quit() }
  ]));
}
function makeTray() {
  if (!LOCKED || tray) return;
  try {
    const mac = process.platform === 'darwin', img = nativeImage.createFromPath(path.join(__dirname, mac ? 'trayTemplate.png' : 'tray.png'));
    if (mac) img.setTemplateImage(true);
    tray = new Tray(img); tray.setToolTip('StageWall Display');
    tray.on('double-click', () => { if (screenShown()) hideScreen(); else showScreen(); });
    trayMenu();
    if (win) { win.on('show', trayMenu); win.on('hide', trayMenu); win.on('minimize', trayMenu); win.on('restore', trayMenu); }
    if (process.env.STAGEWALL_DEBUG) console.log('stagewall: tray ready');
  } catch (e) { if (process.env.STAGEWALL_DEBUG) console.log('stagewall: tray failed', e.message); }
}
const localPrefFile = () => path.join(app.getPath('userData'), 'local-display.json');
// off unless switched on in File → Start StageWall Display with Production
const startLocalDisplay = () => { try { return JSON.parse(fs.readFileSync(localPrefFile(), 'utf8')).start === true; } catch (e) { return false; } };
function launchLocalDisplay() {
  if (LOCKED || DISPLAY || !startLocalDisplay()) return;
  const http = require('http'), { execFile, spawn } = require('child_process');
  const go = () => {
    try {
      if (process.env.STAGEWALL_DISPLAY_CMD) { spawn(process.env.STAGEWALL_DISPLAY_CMD, ['--background'], { detached: true, stdio: 'ignore' }).unref(); return; }
      if (process.platform === 'darwin') {
        const a = ['/Applications/StageWall Display.app', path.join(app.getPath('home'), 'Applications', 'StageWall Display.app')].find((p) => fs.existsSync(p));
        if (a) execFile('open', ['-g', '-a', a, '--args', '--background'], () => {});
      } else if (process.platform === 'win32') {
        execFile('reg', ['query', 'HKLM\\Software\\StageWall Display', '/v', 'InstallDir'], { windowsHide: true }, (err, out) => {
          const m = !err && /InstallDir\s+REG_\w+\s+(.+)/.exec(String(out));
          const dirs = [m && m[1].trim(), path.join(process.env.ProgramFiles || 'C:\\Program Files', 'StageWall Display')].filter(Boolean);
          const exe = dirs.map((d) => path.join(d, 'StageWall Display.exe')).find((p) => fs.existsSync(p));
          if (exe) spawn(exe, ['--background'], { detached: true, stdio: 'ignore', windowsHide: true }).unref();
        });
      }
    } catch (e) {}
  };
  // already running? (its control port answers)
  const rq = http.get({ host: '127.0.0.1', port: 47812, path: '/displays', timeout: 1500 }, (res) => { res.resume(); });
  rq.on('error', go); rq.on('timeout', () => { rq.destroy(); });
}

app.whenReady().then(() => {
  if (!LOCKED && !process.env.STAGEWALL_NO_UPDATE_CHECK) setTimeout(() => checkUpdates(false), 60000);
  // a monitor added, removed or rearranged: Windows may move the hidden window back into view
  if (LOCKED) for (const ev of ['display-added', 'display-removed', 'display-metrics-changed']) screen.on(ev, () => setTimeout(keepOffScreen, 300));
  if (!ONLY) return;
  HZ = require('./hz.js')({ screen });
  launchLocalDisplay();
  if (BG && app.dock) app.dock.hide();
  if (LOCKED) setTimeout(makeTray, 300);
  Menu.setApplicationMenu(menu()); createWindow();
  const changed = () => { HZ.refresh().then(() => { if (win) win.webContents.send('displays-changed'); }); };
  screen.on('display-added', changed); screen.on('display-removed', changed); screen.on('display-metrics-changed', changed);
});
app.on('window-all-closed', () => app.quit());
app.on('activate', () => { if (!win) createWindow(); });
