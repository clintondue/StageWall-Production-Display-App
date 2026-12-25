// The build code: a short fingerprint of the app's own code (not its package file, which differs between
// StageWall Production and StageWall Display), so both apps built from the same code show the same build.
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const CODE = ['main.js', 'preload.js', 'net.js', 'remote.js', 'project.js', 'hz.js', 'build.js', 'control.js', 'gpu.js', 'convert.js', 'slides.js', 'deck.js', 'player.js', 'ndi.js', 'phone.js', 'crashlog.js', 'update.js', 'web/index.html'];
exports.CODE = CODE;
exports.of = (dir) => {
  const h = crypto.createHash('sha256'); let t = 0;
  for (const f of CODE) {
    try { const b = fs.readFileSync(path.join(dir, f)); h.update(f + '\0' + b.length + '\0'); h.update(b); } catch (e) { h.update(f + '\0missing\0'); }
    try { t = Math.max(t, fs.statSync(path.join(dir, f)).mtimeMs); } catch (e) {}
  }
  const d = new Date(t || Date.now()), p = (n) => String(n).padStart(2, '0');
  return { build: h.digest('hex').slice(0, 7), date: `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}` };
};
