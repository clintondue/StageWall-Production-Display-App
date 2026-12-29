// Saving (chromium/project.js) without the app's window: media with the same name and size, copies that fail, and the .zip export.
const fs = require('fs'), path = require('path'), os = require('os'), { execFileSync } = require('child_process'), Module = require('module'), { ROOT, ok, done } = require('./lib');
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'stagewall-prj-')); process.on('exit', () => fs.rmSync(TMP, { recursive: true, force: true }));
const load = Module._load; Module._load = function (r) { return r === 'electron' ? { dialog: {}, BrowserWindow: { fromWebContents: () => null }, shell: {} } : load.apply(this, arguments); };
const H = {}, PRJ = require(path.join(ROOT, 'chromium', 'project.js'))({ app: { getPath: (n) => path.join(TMP, n), getVersion: () => '1.4.1' }, ipcMain: { handle: (c, f) => { H[c] = f; } } });
const call = (c, ...a) => H[c]({ sender: { send() {} } }, ...a); fs.mkdirSync(path.join(TMP, 'userData'), { recursive: true });
(async () => {
  const p = await call('prj-new', 'Gala'), src = path.join(TMP, 'in'); fs.mkdirSync(src);
  const wav = (n, c) => { const f = path.join(src, n); fs.writeFileSync(f, Buffer.alloc(5000, c)); return f; }, read = (rel) => fs.readFileSync(path.join(p.dir, rel))[0];
  const save = (media) => call('prj-save', { file: p.file, json: JSON.stringify({ screens: [], project: { files: media.map((m) => ({ path: m.rel })) } }), media }), now = () => JSON.parse(fs.readFileSync(p.file, 'utf8'));
  let r = await save([{ rel: 'audio/mix.wav', src: wav('mix.wav', 1), size: 5000 }]); ok('media is copied into the project', r.ok && read('audio/mix.wav') === 1);
  r = await save([{ rel: 'audio/mix.wav', src: wav('mix.wav', 2), size: 5000 }]); ok('exported again, same name and size: the new one is used', r.rels[0] === 'audio/mix 2.wav' && read(r.rels[0]) === 2 && now().project.files[0].path === 'audio/mix 2.wav', r); ok('and the old one is still there', read('audio/mix.wav') === 1);
  r = await save([{ rel: 'audio/mix.wav', src: wav('mix.wav', 1), size: 5000 }]); ok('really the same file: not copied again', r.rels[0] === 'audio/mix.wav' && fs.readdirSync(path.join(p.dir, 'audio')).length === 2, r);
  r = await save([{ rel: 'audio/mix.wav', buf: Buffer.alloc(5000, 3), size: 5000 }]); ok('the same for media without a file of its own', read(r.rels[0]) === 3, r);
  r = await save([{ rel: 'video/gone.mov', src: path.join(src, 'gone.mov'), size: 5 }, { rel: 'audio/mix.wav', keep: true }]); ok('media that can\'t be copied is named, the rest is saved', r.ok && r.failed.length === 1 && r.failed[0].name === 'gone.mov' && r.rels[1] === 'audio/mix.wav', r);
  fs.rmSync(p.file); fs.mkdirSync(p.file); let err = null; try { await save([]); } catch (e) { err = e; } ok('a show file that can\'t be written is an error, not a success', !!err); fs.rmdirSync(p.file);
  fs.writeFileSync(path.join(p.dir, 'audio', 'empty.wav'), ''); r = await fetch(PRJ.base() + 'audio/empty.wav', { signal: AbortSignal.timeout(3000) }).then(async (q) => q.status + ':' + (await q.arrayBuffer()).byteLength, (e) => e.message); ok('an empty media file gets an answer too', r === '200:0', r);
  // a Go is saved, but it is no new version of the show
  const snap = (x) => ({ screens: [{ x }], tin: 0 }), show = (active, x, name) => ({ screens: [{ x: active === 'c1' ? 1 : x }], tin: 0, name, scenarios: [{ id: 'c1', snap: snap(1) }, { id: 'c2', snap: snap(x) }], active, saved: Math.random() });
  const put = async (s) => { await call('prj-save', { file: p.file, json: JSON.stringify(s), media: [] }); return fs.existsSync(path.join(p.dir, 'history')) ? fs.readdirSync(path.join(p.dir, 'history')).length : 0; };
  const earlier = () => { const d = path.join(p.dir, 'history'); for (const n of fs.readdirSync(d)) { const f = path.join(d, n), t = fs.statSync(f).mtimeMs / 1000 - 600; fs.utimesSync(f, t, t); fs.renameSync(f, path.join(d, `old${++k}.json`)); } }; let k = 0;
  let n = await put(show('c1', 2, 'a')); n = await put(show('c1', 3, 'a')); ok('an edit keeps the version before', n === 1, n); earlier();
  ok('a Go doesn\'t', await put(show('c2', 3, 'a')) === 1 && now().active === 'c2'); { const s = show('c2', 3, 'a'); for (const q of [s, s.scenarios[1].snap]) q.screens[0].layers = [{ id: 'L1', pg: 1 }]; await put(s); const n0 = fs.readdirSync(path.join(p.dir, 'history')).length; earlier(); for (const q of [s, s.scenarios[1].snap]) q.screens[0].layers[0].pg = 7; ok('nor does another slide', await put(s) === n0 && now().screens[0].layers[0].pg === 7); fs.rmSync(path.join(p.dir, 'history'), { recursive: true }); await put(show('c2', 3, 'b')); await put(show('c2', 3, 'a')); fs.readdirSync(path.join(p.dir, 'history')).slice(1).forEach((x) => fs.rmSync(path.join(p.dir, 'history', x))); earlier(); }
  ok('an edit in a scenario does', await put(show('c2', 4, 'a')) === 2); earlier(); ok('and one of the whole show, with a Go', await put(show('c1', 4, 'b')) === 3);
  fs.rmSync(path.join(p.dir, 'history'), { recursive: true });
  // a power cut in the middle of the show file
  await save([]); await call('prj-keep', p.file, 'good'); fs.writeFileSync(p.file, '{"screens":['); r = await call('prj-read', p.file); ok('a damaged show says so, and that there is a good version', r.error === 'damaged' && r.good > 0, r);
  const rec = await call('prj-recover', p.file); r = await call('prj-read', p.file); ok('that version comes back, and the damaged file is kept', rec.ok && !r.error && fs.readdirSync(p.dir).some((n) => n.startsWith('Gala.json.damaged-')), [rec, r.error]);
  ok('a show that can be read is never replaced', !!(await call('prj-recover', p.file)).error);
  process.env.STAGEWALL_TEST_SAVE = path.join(TMP, 'out.zip'); r = await call('prj-export', { name: 'Gala', json: '{"a":1}', files: [{ path: path.join(src, 'mix.wav'), zip: 'media/0_mix.wav', name: 'mix.wav' }] });
  ok('the exported .zip is right', r.ok && execFileSync('python3', ['-c', 'import sys,zipfile;z=zipfile.ZipFile(sys.argv[1]);print(z.testzip(),z.namelist())', r.file]).toString().trim() === "None ['show.json', 'media/0_mix.wav']", r);
  if (process.platform === 'linux') { // a video that is jumped around in: requests stop half way
    const d = path.join(src, 'Jumps'), f = path.join(d, 'video', 'long.mov'); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, ''); fs.truncateSync(f, 1e8); fs.writeFileSync(path.join(d, 'Jumps.json'), JSON.stringify({ screens: [], project: { files: [{ path: 'video/long.mov' }] } })); const { base } = await call('prj-read', path.join(d, 'Jumps.json'));
    for (let i = 0; i < 20; i++) await new Promise((go) => { const q = require('http').get(base + 'video/long.mov', { headers: i & 1 ? { Range: 'bytes=5-' } : {} }, (a) => a.once('data', () => { q.destroy(); go(); })); q.on('error', () => {}); });
    const open = () => fs.readdirSync('/proc/self/fd').filter((n) => { try { return fs.readlinkSync('/proc/self/fd/' + n) === fs.realpathSync(f); } catch (e) { return false; } }).length; for (let i = 0; i < 30 && open(); i++) await new Promise((go) => setTimeout(go, 100)); ok('the file is closed when the page stops reading', open() === 0, open()); }
  done('project'); // (the media server keeps running: done() ends it)
})().catch((e) => { console.log('  FAIL ' + e.stack); process.exit(1); });
