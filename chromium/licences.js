// Help ▸ Licences: the list of third-party software and trademarks (downloads/THIRD-PARTY.md, packed with the app) and every licence text
// that is installed with it, in one window that can be searched and read without internet.
const fs = require('fs'), path = require('path');
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const PUBLIC = 'https://github.com/clintondue/StageWall-Downloads/blob/main/';
const anchor = (s) => String(s).toLowerCase().replace(/[^a-z0-9]+/g, '-');

// the little Markdown the list is written in: headings, tables, lists, bold, code and links
function inline(s) { return esc(s).replace(/`([^`]+)`/g, '<code>$1</code>').replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>').replace(/\[((?:<code>)?[^\]]+)\]\(([^)\s]+)\)/g, (_m, t, u) => `<a href="${/^https:\/\//.test(u) ? u : PUBLIC + u}">${t}</a>`); }
function listHtml(md) {
  const out = []; let t = null, ul = false; const close = () => { if (t) { out.push('</table>'); t = null; } if (ul) { out.push('</ul>'); ul = false; } };
  for (const l of String(md).split(/\r?\n/)) {
    if (/^\|[-| ]+\|$/.test(l)) continue;
    if (l[0] === '|') { if (ul) close(); const c = l.slice(1, -1).split('|').map((x) => inline(x.trim())), h = !t; if (h) { out.push('<table>'); t = true; } out.push('<tr>' + c.map((x) => (h ? `<th>${x}</th>` : `<td>${x}</td>`)).join('') + '</tr>'); continue; }
    if (/^- /.test(l)) { if (t) close(); if (!ul) { out.push('<ul>'); ul = true; } out.push('<li>' + inline(l.slice(2)) + '</li>'); continue; }
    close(); const h = /^(#+) (.*)/.exec(l); if (h) out.push(`<h${h[1].length}>${inline(h[2])}</h${h[1].length}>`); else if (l.trim()) out.push('<p>' + inline(l) + '</p>');
  }
  close(); return out.join('\n');
}

// the licence texts that came with this app: [title, file]
function texts({ dir, res, exe }) {
  const L = [], v = path.join(dir, 'web', 'vendor'), bin = path.join(dir, 'bin'), first = (...f) => f.find((x) => fs.existsSync(x)), add = (t, f) => { if (f && fs.existsSync(f)) L.push([t, f]); };
  add('Electron', first(path.join(res, 'electron-LICENSE.txt'), path.join(exe, 'LICENSE.electron.txt'), path.join(exe, 'LICENSE')));
  add('three.js', path.join(v, 'three', 'LICENSE')); add('PDF.js', path.join(v, 'pdf', 'LICENSE')); add('PDF.js: character maps by Adobe', path.join(v, 'pdf', 'cmaps', 'LICENSE'));
  add('Foxit fonts', path.join(v, 'pdf', 'standard_fonts', 'LICENSE_FOXIT')); add('Liberation fonts', path.join(v, 'pdf', 'standard_fonts', 'LICENSE_LIBERATION'));
  add('Keynote reader and fflate', path.join(v, 'keynote', 'LICENSE')); add('Inter', path.join(v, 'fonts', 'LICENSE-Inter')); add('Space Grotesk', path.join(v, 'fonts', 'LICENSE-SpaceGrotesk'));
  add('FFmpeg, and the libraries in it', path.join(bin, 'ffmpeg-LICENSE.txt'));
  // the presentation player: on Windows, Production uses the one that StageWall Display installs
  const p = first(path.join(res, 'player'), path.join(exe, '..', 'StageWall Display', 'resources', 'player')); add('The presentation player', p && path.join(p, 'ABOUT.txt'));
  const walk = (d, r) => { for (const e of fs.readdirSync(d, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) { const f = path.join(d, e.name), n = r ? r + ' / ' + e.name : e.name; if (e.isDirectory()) walk(f, n); else if (!/\.html?$/i.test(e.name)) add('Presentation player: ' + n, f); } };
  if (p && fs.existsSync(path.join(p, 'licenses'))) walk(path.join(p, 'licenses'), '');
  // long collections, each already a page of its own
  const big = []; const C = first(path.join(res, 'LICENSES.chromium.html'), path.join(exe, 'LICENSES.chromium.html')); if (C) big.push(['Chromium and everything in it', C]);
  const O = p && path.join(p, 'licenses', 'LibreOffice-third-party.html'); if (O && fs.existsSync(O)) big.push(['LibreOffice and everything in it', O]);
  return { list: L, big };
}
function page(where) {
  let md = ''; for (const f of [path.join(where.dir, 'THIRD-PARTY.md')]) try { md = fs.readFileSync(f, 'utf8'); } catch (e) {}
  const { list, big } = texts(where), { pathToFileURL } = require('url');
  return `<!DOCTYPE html><html lang="en"><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'"><title>Licences</title><style>
  body{margin:0 auto;max-width:860px;padding:26px 30px 60px;background:#151820;color:#e8ebf2;font:14px/1.55 Inter,"Segoe UI",system-ui,sans-serif}h1{font-size:23px;margin:0 0 10px}h2{font-size:17px;margin:30px 0 8px}a{color:#8fb0ff}
  table{border-collapse:collapse;width:100%}th,td{text-align:left;vertical-align:top;padding:7px 10px 7px 0;border-bottom:1px solid #2a3040}th{color:#9aa4b8;font-weight:600}code{font:12.5px ui-monospace,Consolas,monospace}
  details{border-bottom:1px solid #2a3040}summary{padding:9px 0;cursor:pointer}pre{white-space:pre-wrap;overflow-wrap:anywhere;font:12px/1.5 ui-monospace,Consolas,monospace;color:#c3cad8;margin:0 0 16px}</style>
  ${listHtml(md) || '<h1>Third-party software</h1>'}<h2>Licence texts</h2>
  <ul>${big.map(([t, f]) => `<li><a href="${esc(pathToFileURL(f).href)}">${esc(t)}</a> (a long page)</li>`).join('')}</ul>
  ${list.map(([t, f]) => `<details id="${anchor(t)}"><summary>${esc(t)}</summary><pre>${esc(fs.readFileSync(f, 'utf8'))}</pre></details>`).join('\n')}</html>`;
}
module.exports = ({ app, getWin }) => {
  const { BrowserWindow, shell } = require('electron'); let w = null;
  return function open() {
    if (w && !w.isDestroyed()) { w.show(); w.focus(); return w; }
    const file = path.join(app.getPath('userData'), 'licences.html'); fs.writeFileSync(file, page({ dir: __dirname, res: process.resourcesPath, exe: path.dirname(process.execPath) }));
    const p = getWin(); w = new BrowserWindow({ width: 940, height: 760, minWidth: 480, minHeight: 360, title: 'Licences', backgroundColor: '#151820', autoHideMenuBar: true, webPreferences: { sandbox: true, javascript: false } });
    if (process.platform !== 'darwin') w.setMenuBarVisibility(false);
    const out = (u) => { if (/^https:\/\//.test(u)) shell.openExternal(u); };
    w.webContents.setWindowOpenHandler(({ url }) => { out(url); return { action: 'deny' }; });
    // a licence collection opens in a window of its own; everything on the web in the browser
    w.webContents.on('will-navigate', (e, u) => { e.preventDefault(); if (!u.startsWith('file:')) return out(u);
      const b = new BrowserWindow({ width: 940, height: 760, title: 'Licences', autoHideMenuBar: true, backgroundColor: '#ffffff', webPreferences: { sandbox: true, javascript: false } }); b.webContents.on('will-navigate', (x, y) => { if (!y.startsWith('file:')) { x.preventDefault(); out(y); } }); b.webContents.setWindowOpenHandler(({ url }) => { out(url); return { action: 'deny' }; }); b.loadURL(u); });
    w.loadFile(file); return w;
  };
};
Object.assign(module.exports, { listHtml, texts, page });
