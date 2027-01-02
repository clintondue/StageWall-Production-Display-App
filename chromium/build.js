// The build code: a short fingerprint of the app's own code (not its package file, which differs between
// StageWall Production and StageWall Display), so both apps built from the same code show the same build.
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const CODE = ['main.js', 'preload.js', 'net.js', 'pair.js', 'transfer.js', 'remote.js', 'project.js', 'hz.js', 'build.js', 'control.js', 'gpu.js', 'convert.js', 'deck.js', 'player.js', 'deckvideo.js', 'ndi.js', 'inputs.js', 'streams.js', 'phone.js', 'crashlog.js', 'update.js', 'licences.js', 'own.js', 'dxv.js', 'oldsounds.js', 'readers.js', 'aac.js', 'aacnum.js', 'mpeg.js', 'mp2.js', 'ac3.js', 'ac3vq.js', 'alac.js', 'dts.js', 'dtsvq.js', 'mlp.js', 'wma.js', 'wmavq.js', 'conv.wasm', 'web/index.html', 'web/keynote.mjs', 'web/slidewall.mjs', 'web/slideshapes.mjs', 'web/slidecharts.mjs', 'web/slidemeta.mjs', 'web/slidetiff.mjs', 'web/pictures.mjs', 'web/jpeg2000.mjs', 'web/jbig2.mjs', 'web/pdf.mjs', 'web/pdffonts.mjs', 'web/ash.js', 'web/slidesmart.mjs', 'web/slidexml.mjs', 'web/slidepack.mjs', 'web/ppt.mjs', 'web/pptmove.mjs', 'web/odp.mjs', 'web/odpmove.mjs', 'web/odpchart.mjs', 'web/slidepict.mjs'];
exports.CODE = CODE;
// the list in 1.3.9 to 1.4.0: a StageWall Display of that time works out an update's build code with it
exports.OLD = ['main.js', 'preload.js', 'net.js', 'remote.js', 'project.js', 'hz.js', 'build.js', 'control.js', 'gpu.js', 'convert.js', 'slides.js', 'deck.js', 'player.js', 'ndi.js', 'phone.js', 'crashlog.js', 'web/index.html'];
exports.of = (dir, list) => {
  const h = crypto.createHash('sha256'); let t = 0;
  for (const f of list || CODE) {
    try { const b = fs.readFileSync(path.join(dir, f)); h.update(f + '\0' + b.length + '\0'); h.update(b); } catch (e) { h.update(f + '\0missing\0'); }
    try { t = Math.max(t, fs.statSync(path.join(dir, f)).mtimeMs); } catch (e) {}
  }
  const d = new Date(t || Date.now()), p = (n) => String(n).padStart(2, '0');
  return { build: h.digest('hex').slice(0, 7), date: `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}` };
};
