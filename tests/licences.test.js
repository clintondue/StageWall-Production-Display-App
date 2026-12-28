// Help ▸ Licences (chromium/licences.js) and the public list: every program and library in the app is on it, with its licence text.
const fs = require('fs'), path = require('path'), os = require('os'), { ROOT, ok, done } = require('./lib'), M = require('module'), l = M._load;
M._load = function (r) { return r === 'electron' ? {} : l.apply(this, arguments); }; const L = require(path.join(ROOT, 'chromium', 'licences.js'));
const read = (...f) => fs.readFileSync(path.join(ROOT, ...f), 'utf8'), md = read('downloads', 'THIRD-PARTY.md'), T = fs.mkdtempSync(path.join(os.tmpdir(), 'stagewall-lic-')); process.on('exit', () => fs.rmSync(T, { recursive: true, force: true }));
const w = (f, t) => { fs.mkdirSync(path.dirname(path.join(T, f)), { recursive: true }); fs.writeFileSync(path.join(T, f), t); };
fs.mkdirSync(path.join(T, 'app')); fs.symlinkSync(path.join(ROOT, 'LEDVisualizer', 'Web'), path.join(T, 'app', 'web')); fs.copyFileSync(path.join(ROOT, 'downloads', 'THIRD-PARTY.md'), path.join(T, 'app', 'THIRD-PARTY.md'));
w('app/bin/ffmpeg-LICENSE.txt', 'LGPL <text>'); w('LICENSE', 'electron'); w('LICENSES.chromium.html', '<p>'); w('player/ABOUT.txt', 'about'); w('player/licenses/webgpu/dawn/LICENSE', 'dawn'); w('player/licenses/LibreOffice-third-party.html', '<p>');
const at = { dir: path.join(T, 'app'), res: T, exe: T }, html = L.page(at), t = L.texts(at);
ok('every licence text that comes with the app is shown', ['Electron', 'three.js', 'PDF.js', 'Foxit fonts', 'Liberation fonts', 'Inter', 'Space Grotesk', 'FFmpeg, and the libraries in it', 'The presentation player', 'Presentation player: webgpu / dawn / LICENSE'].every((n) => t.list.some((x) => x[0] === n)) && t.big.length === 2, t);
ok('the list, the trademarks and the links are there', /<table>/.test(html) && /NDI® is a registered trademark of Vizrt NDI AB/.test(html) && /href="https:\/\/ndi\.video\/"/.test(html) && /href="https:\/\/github\.com\/clintondue\/StageWall-Downloads\/blob\/main\/third-party-source"/.test(html));
ok('it is written as a page, not as Markdown, and texts can\'t become code', !/\*\*|\]\(/.test(html.split('Licence texts')[0]) && /LGPL &lt;text&gt;/.test(html));
const vendor = fs.readdirSync(path.join(ROOT, 'LEDVisualizer', 'Web', 'vendor')); ok('no library without its licence in the page\'s vendor folder', vendor.join() === 'fonts,pdf,three' && vendor.every((v) => fs.readdirSync(path.join(ROOT, 'LEDVisualizer', 'Web', 'vendor', v)).some((f) => /^LICENSE/.test(f))), vendor);
const one = (re, ...f) => (re.exec(read(...f)) || [])[1], has = (n, v) => ok(`the list names ${n} ${v}`, !!v && md.includes(v));
has('Electron', one(/ELECTRON_VERSION="([\d.]+)"/, 'build.sh')); has('FFmpeg', one(/FFV=([\d.]+)/, 'build-ffmpeg.sh')); has('dav1d', one(/DAV=([\d.]+)/, 'build-ffmpeg.sh')); has('libreoffice-kit', one(/; V=([\d.]+)/, 'build-player.sh')); has('the Microsoft runtime', one(/VC_redist\.x64-([\d.]+)\.exe/, 'build-player.sh'));
ok('Microsoft\'s files come from Microsoft', /https:\/\/download\.visualstudio\.microsoft\.com\//.test(read('build-player.sh')) && !/pythonhosted/.test(read('build-player.sh')));
done('licence');
