// Updates (chromium/update.js): which installer belongs to which computer, and which versions are newer. The windows are in app/update.test.js
const path = require('path'), { ROOT, ok, done } = require('./lib'), Module = require('module'), load = Module._load;
Module._load = function (r) { return r === 'electron' ? {} : load.apply(this, arguments); };
const U = require(path.join(ROOT, 'chromium', 'update.js')), D = 'https://github.com/clintondue/StageWall-Downloads/releases/download/';
const asset = (v, n, x) => Object.assign({ name: n, size: 10, digest: 'sha256:' + 'a'.repeat(64), browser_download_url: D + 'v' + v + '/' + n }, x);
const rel = (v, x) => Object.assign({ tag_name: 'v' + v, html_url: 'https://github.com/x', published_at: '2026-12-25T00:00:00Z', body: 'Build 1234567', assets: ['AppleSilicon', 'Intel'].flatMap((c) => ['pkg', 'dmg'].flatMap((e) => ['Production', 'Display'].map((p) => asset(v, `StageWall-${p}-${v}-${c}.${e}`)))).concat(asset(v, 'StageWall.Production.Setup.exe'), asset(v, 'StageWall.Display.Setup.exe')) }, x);
const L = [rel('1.4.0'), rel('1.10.0'), rel('1.4.1'), rel('2.0.0', { prerelease: true }), rel('3.0.0', { draft: true })];
const w = U.readReleases(L, 'Intel', 'win32'), m = U.readReleases(L, 'AppleSilicon', 'darwin');
ok('newest first, 1.10 after 1.4.1, no drafts or trial versions', w.map((r) => r.tag).join() === 'v1.10.0,v1.4.1,v1.4.0', w.map((r) => r.tag));
ok('Windows gets Production\'s Setup.exe', w[0].file.name === 'StageWall.Production.Setup.exe' && w[0].old.name === w[0].file.name);
ok('a Mac gets its own chip\'s .pkg', m[0].file.name === 'StageWall-Production-1.10.0-AppleSilicon.pkg');
ok('going back on a Mac: the .pkg from 1.4.1 on, the .dmg before (its .pkg leaves a newer app in place)', /\.pkg$/.test(m[1].old.name) && /1\.4\.0-AppleSilicon\.dmg$/.test(m[2].old.name), m.map((r) => r.old.name));
ok('a file from anywhere else is refused', U.installerOf([asset('1', 'StageWall.Production.Setup.exe', { browser_download_url: 'https://example.com/StageWall.Production.Setup.exe' })], 'Intel', 'win32') === null);
ok('1.4.10 is newer than 1.4.1', U.newer('v1.4.10', '1.4.1') && !U.newer('1.4.1', '1.4.1'));
const b = require('fs').readFileSync(path.join(ROOT, 'build.sh'), 'utf8'); ok('Mac installers also install over a newer version', /BundleIsVersionChecked -bool NO/.test(b));
done('update');
