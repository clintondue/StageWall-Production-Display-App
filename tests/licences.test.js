// Help ▸ Licences (chromium/licences.js) and the public list: every program and library in the app is on it, with its licence text.
const fs = require('fs'), path = require('path'), os = require('os'), { ROOT, ok, done } = require('./lib'), M = require('module'), l = M._load;
M._load = function (r) { return r === 'electron' ? {} : l.apply(this, arguments); }; const L = require(path.join(ROOT, 'chromium', 'licences.js'));
const read = (...f) => fs.readFileSync(path.join(ROOT, ...f), 'utf8'), md = read('downloads', 'THIRD-PARTY.md'), T = fs.mkdtempSync(path.join(os.tmpdir(), 'stagewall-lic-')); process.on('exit', () => fs.rmSync(T, { recursive: true, force: true }));
const w = (f, t) => { fs.mkdirSync(path.dirname(path.join(T, f)), { recursive: true }); fs.writeFileSync(path.join(T, f), t); };
fs.mkdirSync(path.join(T, 'app')); fs.symlinkSync(path.join(ROOT, 'LEDVisualizer', 'Web'), path.join(T, 'app', 'web')); fs.copyFileSync(path.join(ROOT, 'downloads', 'THIRD-PARTY.md'), path.join(T, 'app', 'THIRD-PARTY.md'));
fs.copyFileSync(path.join(ROOT, 'chromium', 'LICENSE-tables.txt'), path.join(T, 'app', 'LICENSE-tables.txt')); w('LICENSE', 'electron <text>'); w('LICENSES.chromium.html', '<p>');
const at = { dir: path.join(T, 'app'), res: T, exe: T }, html = L.page(at), t = L.texts(at);
ok('every licence text that comes with the app is shown', ['Electron', 'Inter', 'Space Grotesk', 'Number tables of film and sound formats'].every((n) => t.list.some((x) => x[0] === n)) && t.big.length === 1, t);
ok('the list, the trademarks and the links are there', /<table>/.test(html) && /NDI® is a registered trademark of Vizrt NDI AB/.test(html) && /href="https:\/\/ndi\.video\/"/.test(html) && /href="https:\/\/www\.electronjs\.org"/.test(html));
ok('it is written as a page, not as Markdown, and texts can\'t become code', !/\*\*|\]\(/.test(html.split('Licence texts')[0]) && /electron &lt;text&gt;/.test(html));
ok('whose number tables are in the decoders', ['Karpelès Lab', 'Kostya Shishkov', 'Amrit Rosell', 'Rainbaby', 'Apache License'].every((n) => read('chromium', 'LICENSE-tables.txt').includes(n))); const vendor = fs.readdirSync(path.join(ROOT, 'LEDVisualizer', 'Web', 'vendor')); ok('no library without its licence in the page\'s vendor folder', vendor.join() === 'fonts' && vendor.every((v) => fs.readdirSync(path.join(ROOT, 'LEDVisualizer', 'Web', 'vendor', v)).some((f) => /^LICENSE/.test(f))), vendor);
const one = (re, ...f) => (re.exec(read(...f)) || [])[1], has = (n, v) => ok(`the list names ${n} ${v}`, !!v && md.includes(v));
ok('both builds take FFmpeg out, for the Electron that the WAV reader was made for', [['build.sh', /ELECTRON_VERSION="([\d.]+)"/], ['build-windows.sh', /^EV="([\d.]+)"/m]].every(([f, v]) => /^ *\.\/own-library\.sh /m.test(read(f)) && read('chromium', 'native', 'swwave.c').includes('made for Electron ' + one(v, f))));
has('Electron', one(/ELECTRON_VERSION="([\d.]+)"/, 'build.sh'));
done('licence');
