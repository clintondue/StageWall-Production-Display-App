// Crash logs (chromium/crashlog.js): the log, what's left out of it, and the .zip a customer sends.
const fs = require('fs'), path = require('path'), os = require('os'), zlib = require('zlib'), { execFileSync } = require('child_process');
const { ROOT, ok, done } = require('./lib'), C = require(path.join(ROOT, 'chromium', 'crashlog.js'));
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'stagewall-crash-')); process.on('exit', () => fs.rmSync(TMP, { recursive: true, force: true }));
ok('the home folder is written as ~ (Mac)', C.scrub('at file:///Users/jane%20doe/Documents/x.js and /Users/jane doe/a', '/Users/jane doe') === 'at file://~/Documents/x.js and ~/a', C.scrub('at file:///Users/jane%20doe/Documents/x.js and /Users/jane doe/a', '/Users/jane doe'));
ok('and on Windows, in every way it is written', C.scrub('C:\\Users\\jane\\a C:/Users/jane/b "C:\\\\Users\\\\jane\\\\c"', 'C:\\Users\\jane') === '~\\a ~/b "~\\\\c"');
const L = C.logger(path.join(TMP, 'logs')); for (let i = 0; i < 500; i++) L.note('page error', 'the same'); L.note('app', 'next');
let t = fs.readFileSync(L.files()[0], 'utf8'); ok('a repeated error is one line and a count', (t.match(/the same/g) || []).length === 1 && /499 more times/.test(t), t);
for (let i = 0; i < 5000; i++) L.note('page error', 'flood ' + i); ok('a flood of errors stays small', fs.statSync(L.files().pop()).size < 20000);
fs.appendFileSync(L.files().pop(), 'x'.repeat(1.1e6)); const L2 = C.logger(path.join(TMP, 'logs')); L2.note('app', 'after'); ok('a big log makes way for a new one, and is kept', L2.files().length === 2 && fs.statSync(L2.files()[1]).size < 200);
const data = Buffer.from('StageWall '.repeat(1000)); ok('the checksum is right without zlib.crc32 too', !zlib.crc32 || C.crc32(data) === zlib.crc32(data));
const z = path.join(TMP, 'r.zip'); fs.writeFileSync(z, C.zip([{ name: 'report.txt', data }, { name: 'crash-files/é.dmp', data: Buffer.from([0, 1, 2]) }, { name: 'empty.log', data: Buffer.alloc(0) }]));
let out = ''; try { out = execFileSync('python3', ['-c', 'import sys,zipfile;z=zipfile.ZipFile(sys.argv[1]);print(z.testzip(),[(i.filename,i.file_size) for i in z.infolist()])', z]).toString().trim(); } catch (e) { out = String(e); }
ok('the .zip opens in other programs', out === "None [('report.txt', 10000), ('crash-files/é.dmp', 3), ('empty.log', 0)]", out);
for (const f of ['build.sh', 'build-windows.sh']) { const s = fs.readFileSync(path.join(ROOT, f), 'utf8'), miss = fs.readdirSync(path.join(ROOT, 'chromium')).filter((n) => /\.js$/.test(n) && !s.includes('cp chromium/*.js ') && !s.includes('chromium/' + n)); ok(f + ' packs every part of the app', !miss.length, miss); }
{ const v = ['build.sh', 'build-windows.sh'].map((f) => (/(?:ELECTRON_VERSION|\bEV)="([\d.]+)"/.exec(fs.readFileSync(path.join(ROOT, f), 'utf8')) || [])[1]); ok('Mac and Windows use the same Electron (' + v[0] + ')', v[0] && v[0] === v[1], v); }
done('crash log');
