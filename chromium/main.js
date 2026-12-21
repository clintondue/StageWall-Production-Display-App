// StageWall Production on Chromium (Electron). Same page as the native app (web/index.html),
// drawn with Chromium's own graphics path, for Macs where WebKit's WebGL doesn't start.
const { app, BrowserWindow, Menu, shell, nativeTheme, screen, ipcMain, powerSaveBlocker } = require('electron');
const path = require('path');

// StageWall Display is the same app, packaged with "stagewallRole": "display": always a display computer
const PKG = require('./package.json');
const NAME = PKG.productName || 'StageWall Production';
const LOCKED = PKG.stagewallRole === 'display';
const WEB_VERSION = 'https://clintondue.github.io/3D-LED-Visualizer-web/';
app.setName(NAME);
// keep the settings, last show and output devices from before the rename (StageWall Previz)
{ const fs = require('fs'), oldDir = path.join(app.getPath('appData'), 'StageWall Previz'), newDir = path.join(app.getPath('appData'), NAME);
  if (!LOCKED && fs.existsSync(oldDir) && !fs.existsSync(newDir)) app.setPath('userData', oldDir); }
nativeTheme.themeSource = 'dark';

let win = null;
// Director (editing) or display computer (shows its outputs for a Director on the network); see net.js
const NET = require('./net.js')({ app, ipcMain, getWin: () => win, BrowserWindow, locked: LOCKED });
const DISPLAY = NET.mode === 'display';
// project folders in Documents/StageWall (Production only)
const PRJ = LOCKED ? null : require('./project.js')({ app, ipcMain });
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

function createWindow() {
  win = new BrowserWindow({
    width: 1440, height: 900, minWidth: 960, minHeight: 620,
    title: DISPLAY && !LOCKED ? NAME + ' · Display computer' : NAME, backgroundColor: '#151820', show: false,
    webPreferences: { contextIsolation: true, sandbox: true, spellcheck: false, backgroundThrottling: false,
      preload: path.join(__dirname, 'preload.js') }
  });
  win.once('ready-to-show', () => { win.show(); if (LOCKED) win.setFullScreen(true); });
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
      const base = { title: 'Output', backgroundColor: '#000000', autoHideMenuBar: true,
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
        ...(PRJ ? [{ label: 'Show Project Folder', click: () => { const d = PRJ.current() || PRJ.root(); try { require('fs').mkdirSync(d, { recursive: true }); } catch (e) {} shell.openPath(d); } }] : []),
        { type: 'separator' }]),
      ...(LOCKED ? [] : [{ label: 'Director Mode (edit the show)', type: 'radio', checked: !DISPLAY, click: () => { if (DISPLAY) setMode('director'); } },
      { label: 'Display Computer Mode (show outputs for a Director)', type: 'radio', checked: DISPLAY, click: () => { if (!DISPLAY) setMode('display'); } }]),
      { type: 'separator' }, process.platform === 'darwin' ? { role: 'close' } : { role: 'quit', label: 'Exit' } ] },
    { role: 'editMenu' },
    { label: 'View', submenu: [
      { role: 'reload' }, { type: 'separator' },
      { role: 'resetZoom' }, { role: 'zoomIn' }, { role: 'zoomOut' }, { type: 'separator' },
      { role: 'togglefullscreen' }, { type: 'separator' }, { role: 'toggleDevTools' } ] },
    { role: 'windowMenu' },
    { role: 'help', submenu: [{ label: 'Open the Web Version', click: () => shell.openExternal(WEB_VERSION) },
      { label: 'Graphics Info', click: () => { const w = new BrowserWindow({ width: 980, height: 820, title: 'Graphics Info', backgroundColor: '#ffffff' }); w.setMenuBarVisibility(false); w.loadURL('chrome://gpu'); } }] }
  ]);
}

app.whenReady().then(() => {
  HZ = require('./hz.js')({ screen });
  Menu.setApplicationMenu(menu()); createWindow();
  const changed = () => { HZ.refresh().then(() => { if (win) win.webContents.send('displays-changed'); }); };
  screen.on('display-added', changed); screen.on('display-removed', changed); screen.on('display-metrics-changed', changed);
});
app.on('window-all-closed', () => app.quit());
app.on('activate', () => { if (!win) createWindow(); });
