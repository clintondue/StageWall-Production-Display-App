// The page's own scripts are the only ones that may run in it: the Content-Security-Policy in LEDVisualizer/Web/index.html lists their
// fingerprints. After changing the page, run  node tests/csp.js  (the build scripts do it too); page.test.js checks it.
const fs = require('fs'), path = require('path'), crypto = require('crypto'), PAGE = path.join(__dirname, '..', 'LEDVisualizer', 'Web', 'index.html');
const META = /(<meta http-equiv="Content-Security-Policy" content=")[^"]*(">)/;
function policy(html) {
  const own = [...html.matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/g)].map((m) => `'sha256-${crypto.createHash('sha256').update(m[1]).digest('base64')}'`);
  return `default-src 'none'; script-src 'self' blob: 'wasm-unsafe-eval' ${own.join(' ')}; worker-src 'self' blob:; style-src 'self' 'unsafe-inline'; font-src 'self' data: blob:; img-src * data: blob: file:; media-src * data: blob: file: mediastream:; connect-src * data: blob: file:; base-uri 'self' file:; form-action 'self'`;
}
const apply = (html) => html.replace(META, (_m, a, b) => a + policy(html) + b);
module.exports = { policy, apply, META };
if (require.main === module) { const a = fs.readFileSync(PAGE, 'utf8'), b = apply(a); if (!META.test(a)) throw new Error('the page has no Content-Security-Policy'); if (a !== b) fs.writeFileSync(PAGE, b); console.log(a === b ? 'The page\'s security policy is up to date' : 'Updated the page\'s security policy'); }
