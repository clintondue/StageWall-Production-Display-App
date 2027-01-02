// Runs StageWall's tests one after another (several use the same network ports).
//   node tests/run.js          the quick tests (about a minute)
//   node tests/run.js --app    and the real-app tests (need Linux, Xvfb, openbox, xdotool and ELECTRON)
const { spawnSync } = require('child_process'), fs = require('fs'), path = require('path');
const files = fs.readdirSync(__dirname).filter((f) => f.endsWith('.test.js')).sort().map((f) => path.join(__dirname, f));
if (process.argv.includes('--app')) for (const n of ['app', 'shows', 'backup', 'update', 'safety', 'media', 'clips', 'own', 'swwave', 'slices', 'videosound', 'cable', 'wave', 'deck', 'slides', 'oldslides', 'effects', 'pptmore', 'pptshow', 'alpha', 'stage', 'panels', 'mapping', 'scenarios', 'old', 'pictures', 'pdf', 'ash', 'timeline', 'prefs']) files.push(path.join(__dirname, 'app', n + '.test.js'));
let bad = [];
for (const f of files) {
  console.log('\n== ' + path.relative(path.join(__dirname, '..'), f));
  const r = spawnSync(process.execPath, [f], { stdio: 'inherit', env: process.env });
  if (r.status !== 0) bad.push(path.basename(f));
}
console.log(bad.length ? `\n${bad.length} test file(s) failed: ${bad.join(', ')}` : `\nAll ${files.length} test files passed`);
process.exit(bad.length ? 1 : 0);
