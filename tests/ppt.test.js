// Old PowerPoint files (LEDVisualizer/Web/ppt.mjs): damaged ones give a reason a person understands. How they look: tests/app/oldslides.test.js
const fs = require('fs'), path = require('path'), { pathToFileURL } = require('url'), { ROOT, ok, done } = require('./lib');
(async () => {
  const { openPpt } = await import(pathToFileURL(path.join(ROOT, 'LEDVisualizer', 'Web', 'ppt.mjs')).href), B = require('zlib').gunzipSync(fs.readFileSync(path.join(__dirname, 'app', 'media', 'old.ppt.gz'))), tryIt = (b) => openPpt(new Uint8Array(b)).then(() => '', (e) => e.message);
  ok('a good one opens', await tryIt(B) === '');
  let seed = 11; const rnd = (n) => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) % n, said = new Map(), t0 = Date.now();
  for (let i = 0; i < 1500; i++) { const b = Buffer.from(i % 4 ? B : B.subarray(0, rnd(B.length))); for (let k = 0; k < 20 && b.length; k++) b[rnd(i % 2 ? b.length : Math.min(b.length, 20000))] = rnd(4) ? rnd(256) : [0, 255, 127, 128][rnd(4)]; const m = await tryIt(b); said.set(m, (said.get(m) || 0) + 1); }
  const odd = [...said.keys()].filter((m) => m && !/^(damaged|there is no presentation in it|there are no slides in it|it isn't an old PowerPoint file|it's protected with a password\. Save a copy without one|it was saved by a PowerPoint before 97)$/.test(m));
  ok('1500 damaged ones: a reason in plain words, and none hangs', !odd.length && said.get('damaged') > 20 && Date.now() - t0 < 60000, [odd, [...said], Date.now() - t0]); done('old PowerPoint');
})();
