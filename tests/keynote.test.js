// StageWall's reader of Keynote files (LEDVisualizer/Web/keynote.mjs) and what the page makes of them. The files are made up here, field by
// field with Apple's numbers. STAGEWALL_KEYS=<folder>: also opens every .key file in there and says what it found.
const fs = require('fs'), path = require('path'), { ok, done, html, cut, sandbox } = require('./lib'), src = html();
const W = path.join(__dirname, '..', 'LEDVisualizer', 'Web');
/* writing the format */
const vi = (n) => { const r = []; do { r.push(n % 128 + (n > 127 ? 128 : 0)); n = Math.floor(n / 128); } while (n); return Buffer.from(r); }, cat = (...a) => Buffer.concat(a.flat(9));
const len = (no, b) => cat(vi(no * 8 + 2), vi(b.length), b), int = (no, n) => cat(vi(no * 8), vi(n)), str = (no, s) => len(no, Buffer.from(s)), ref = (no, id) => len(no, int(1, id));
const f32 = (no, x) => { const b = Buffer.alloc(4); b.writeFloatLE(x); return cat(vi(no * 8 + 5), b); }, f64 = (no, x) => { const b = Buffer.alloc(8); b.writeDoubleLE(x); return cat(vi(no * 8 + 1), b); };
const u32 = (...n) => { const b = Buffer.alloc(4 * n.length); n.forEach((x, i) => b.writeUInt32LE(x, i * 4)); return b; }, dbl = (x) => { const b = Buffer.alloc(8); b.writeDoubleLE(x); return b; };
const geo = (x, y, w, h) => len(1, cat(len(1, cat(f32(1, x), f32(2, y))), len(2, cat(f32(1, w), f32(2, h))))), rgb = (no, r, g, b) => len(no, cat(int(1, 1), f32(3, r), f32(4, g), f32(5, b)));
const table = (no, L) => len(no, cat(L.map(([at, id]) => len(1, cat(int(1, at), id ? ref(2, id) : [])))));
function iwa(objects) { // in pieces of 64 KB, each packed on its own (here as they are, without copies)
  const all = cat(objects.map(([id, type, b]) => { const h = cat(int(1, id), len(2, cat(int(1, type), int(3, b.length)))); return [vi(h.length), h, b]; })), P = [];
  for (let p = 0; p < all.length; p += 65536) { const x = all.subarray(p, p + 65536), z = cat(vi(x.length), Buffer.from([61 << 2, (x.length - 1) & 255, (x.length - 1) >> 8]), x); P.push(Buffer.from([0, z.length & 255, z.length >> 8 & 255, z.length >> 16]), z); }
  return cat(P);
}
const offsets = (L) => { const b = Buffer.alloc(L.length * 2); L.forEach((x, i) => b.writeInt16LE(x, i * 2)); return b; };
function deck({ old = 0, merged = false } = {}) {
  const effect = (e, dir, auto) => len(4, len(2, len(8, cat(str(2, e), f64(3, 1.5), int(4, dir), f64(5, 2), int(6, auto)))));
  const text = 'Big red word\nSecond', cells = old ? [ // the cells of a row: as Keynote wrote them until 2018, and since
    cat(Buffer.from(old < 4 ? [old, 0, 3, 255] : [4, 3, 0, 0]), u32(0x14, 0, 1, 7)), cat(Buffer.from(old < 4 ? [old, 0, 2, 255] : [4, 2, 0, 0]), u32(0x24, 0, 2), dbl(12.5), u32(2))] : [
    cat(Buffer.from([5, 3, 0, 0]), u32(0, 8, 7)), cat(Buffer.from([5, 2, 0, 0]), u32(0, 1), Buffer.from([125, ...new Array(13).fill(0), 0x3e, 0x30]))];
  const row = cat(int(1, 0), int(2, 2), len(old ? 3 : 6, cat(cells)), len(old ? 4 : 7, offsets([0, cells[0].length])));
  const curve = len(3, cat([[1, 0, 0], [2, 50, 80], [2, 100, 100]].map(([t, x, y]) => len(1, cat(int(1, t), len(2, cat(f32(1, x), f32(2, y))))))));
  const chart = cat(int(1, 5), int(5, 1), len(7, cat(str(1, 'Tea'), str(1, 'Coffee'), str(2, 'Cups'), len(3, len(1, f64(1, 3))), len(3, len(1, f64(1, 9))))));
  return iwa([
    [1, 1, ref(2, 2)], [2, 2, cat(len(3, cat(ref(2, 10), ref(2, 11), ref(2, 12))), len(4, cat(f32(1, 1920), f32(2, 1080))))],
    [10, 4, cat(ref(2, 20), int(4, 0))], [11, 4, cat(ref(2, 21), int(4, 0))], [12, 4, cat(ref(2, 22), int(4, 1))],
    [20, 5, cat(ref(1, 30), effect('apple:push', 11, 0), ref(7, 40), ref(7, 44), ref(7, 45), ref(7, 46), ref(43, 60), ref(43, 62))], [21, 5, cat(ref(1, 30), effect('none', 0, 1), ref(7, 41), ref(7, 42), ref(7, 43))], [22, 5, cat(ref(1, 30), effect('none', 0, 0))],
    [30, 9, len(11, len(1, rgb(1, 0, 0, 1)))],
    [40, 2011, cat(len(1, cat(len(1, geo(100, 50, 800, 300)), ref(2, 31))), ref(4, 50))], [31, 2025, len(1, len(1, []))],
    [50, 2001, cat(str(3, text), table(5, [[0, 51], [13, 0]]), table(8, [[0, 0], [4, 52], [7, 0]]))],
    [51, 2022, cat(len(1, []), len(11, cat(f32(3, 60), str(5, 'HelveticaNeue'), rgb(7, 1, 1, 1))), len(12, int(1, 2)))], [52, 2021, cat(len(1, []), len(11, cat(int(1, 1), rgb(7, 1, 0, 0))))],
    [60, 153, cat(ref(1, 61), f64(4, 1), int(5, 0))], [61, 8, cat(ref(1, 40), str(2, 'x'), len(4, cat(len(18, cat(str(1, 'In'), str(2, 'apple:fade and move character'), f64(3, 1), int(4, 11))), f64(35, .4))))],
    // the same text out again, letter by letter from the back; a curved connector with an arrow at its end; a round speech bubble; a text without a width, in Helvetica Neue Medium
    [62, 153, cat(ref(1, 63), f64(4, 2), int(5, 0))], [63, 8, cat(ref(1, 40), str(2, 'x'), len(4, cat(len(18, cat(str(1, 'Out'), str(2, 'apple:dissolve'), f64(3, 2))), int(20, 3), int(21, 2))))],
    [33, 2025, len(1, len(11, len(2, cat(rgb(1, 1, 0, 0), f32(2, 4)))))],
    [44, 2011, len(1, cat(len(1, geo(0, 0, 100, 100)), ref(2, 33), len(3, len(7, cat(len(1, cat(len(2, cat(f32(1, 100), f32(2, 100))), curve)), int(2, 0)))), len(4, str(5, 'simple arrow'))))],
    [45, 2011, len(1, cat(len(1, geo(500, 500, 200, 100)), ref(2, 33), len(3, len(6, cat(len(1, cat(f32(1, 200), f32(2, 100))), len(2, cat(f32(1, 100), f32(2, 180))), f32(4, 50))))))],
    [46, 2011, cat(len(1, cat(len(1, geo(1800, 900, 0, 0)), ref(2, 31))), ref(4, 53))], [53, 2001, cat(str(3, 'A title that is long'), table(5, [[0, 54]]))], [54, 2022, cat(len(1, []), len(11, cat(int(1, 0), f32(3, 50), str(5, 'HelveticaNeue-Bold'))))],
    [41, 6000, cat(len(1, geo(0, 0, 400, 100)), ref(2, 70))], [70, 6001, cat(len(4, cat(len(1, []), len(3, len(1, cat(int(1, 0), ref(2, 71)))), ref(4, 72))), int(6, 1), int(7, 2), f64(16, 20), f64(17, 98), merged ? len(47, len(2, len(3, len(2, len(1, len(1, len(40, cat(len(3, cat(int(1, 0), int(2, 1))), len(4, int(1, 0))))))))))  : [])],
    [71, 6002, len(5, row)], [72, 6005, len(3, cat(int(1, 7), int(2, 1), str(3, 'Total')))],
    [42, 5021, cat(len(1, geo(0, 200, 400, 400)), len(10000, chart))], [43, 2014, []], [99, 4242, str(3, 'newer than this reader')]]);
}
(async () => {
  const mod = await import('file://' + path.join(W, 'keynote.mjs')), errors = [];
  const page = sandbox(cut(src, 'const PX={P:', '/* ---------- Live presentations: PowerPoint and Keynote as a layer').replace(/let knLib;const knLoad=.*?;\n/, 'const knLoad=async()=>KN;\n') + '\nthis.convert=keynoteToPptx;this.zip=(o)=>zipWrite(new Map(Object.entries(o).map(([k,b])=>[k,zipNew(new Uint8Array(b))])));',
    { OffscreenCanvas: class { getContext() { return { measureText: (t) => ({ width: t.length * 60 }) }; } }, KN: mod, console: { error: (...x) => errors.push(x.join(' ')) }, Blob, Response, DecompressionStream, TextDecoder, TextEncoder, URL, document: { baseURI: 'file:///' }, setTimeout, atob, window: {} });
  const open = async (o) => { const r = await page.convert(new Blob([page.zip(o)])), t = (n) => { const f = r.Z.get(n); return f ? Buffer.from(f.raw).toString() : ''; }; return { r, s1: t('ppt/slides/slide1.xml'), s2: t('ppt/slides/slide2.xml'), s3: t('ppt/slides/slide3.xml'), c: t('ppt/charts/chart1.xml') }; }, why = async (o) => { try { await open(o); return ''; } catch (e) { return e.message; } };
  const a = await open({ 'Index/Document.iwa': deck() }), run = (t) => (new RegExp('<a:rPr ([^>]*)>((?:(?!<a:r>).)*?)</a:rPr><a:t>' + t + '</a:t>').exec(a.s1) || []).slice(1).join(' ');
  ok('three slides, one of them skipped', a.r.slides === 3 && !/show="0"/.test(a.s1) && /show="0"/.test(a.s3), a.r.slides); ok('the background', /<p:bgPr><a:solidFill><a:srgbClr val="0000FF"/.test(a.s1));
  ok('a text box in its place', /<a:off x="1270000" y="635000"\/><a:ext cx="10160000" cy="3810000"\/>/.test(a.s1));
  ok('a word in another style', /b="1"/.test(run('red')) && /FF0000/.test(run('red')), run('red')); ok('after it, the paragraph\'s own again', /b="0"/.test(run(' word')) && /FFFFFF/.test(run(' word')), run(' word'));
  ok('the next paragraph keeps the paragraph style', /sz="6000"/.test(run('Second')), run('Second'));
  ok('a build', /presetClass="entr"/.test(a.s1)); ok('it moves as far as Keynote says: 40 % is a fifth of the slide', /#ppt_x-0?\.2\b/.test(a.s1), /#ppt_x-[\d.]*/.exec(a.s1)); ok('a build letter by letter, from the back', /presetClass="exit".*?<p:iterate type="lt" kn="=2000\/b\/0\.4"\/>/.test(a.s1), /<p:iterate[^>]*>/.exec(a.s1));
  ok('a curved connector, its arrow where it ends', /<a:quadBezTo><a:pt [^>]*\/><a:pt [^>]*\/><\/a:quadBezTo>/.test(a.s1) && /<a:tailEnd type="/.test(a.s1) && !/<a:headEnd/.test(a.s1), /<a:(head|tail)End[^>]*>/.exec(a.s1));
  ok('a round speech bubble is no rectangle', !/wedgeRoundRect/.test(a.s1) && (a.s1.match(/<a:lnTo>/g) || []).length > 60); ok('a text without a width says how much room it has', /wrap="none" room="22860000 1524000"/.test(a.s1), /room="[^"]*"/.exec(a.s1)); ok('the bold switch wins over the name of the font', /b="0"/.test(run('A title that is long')), run('A title that is long')); ok('a transition with its direction', /p14:dur="1500"[^>]* fxn="push" fxd="r"/.test(a.s2), /<p:transition[^>]*>/.exec(a.s2)); ok('a slide that goes on by itself', /advTm="2000"/.test(a.s2));
  ok('a table', /<a:t>Total<\/a:t>/.test(a.s2) && /<a:t>12.5<\/a:t>/.test(a.s2) && /<a:gridCol w="1244600"\/>/.test(a.s2)); ok('a pie has a slice for every series', /<c:v>Tea<\/c:v>.*<c:v>Coffee<\/c:v>.*<c:v>3<\/c:v>.*<c:v>9<\/c:v>/.test(a.c) && /<c:pieChart>/.test(a.c), a.c.slice(0, 300));
  ok('comments aren\'t shown and nothing is missing', !a.r.notes.length && !errors.length, [a.r.notes, errors]);
  for (const old of [3, 4]) { const b = await open({ 'Index/Document.iwa': deck({ old }) }); ok('a table from an older Keynote (' + old + ')', /<a:t>Total<\/a:t>/.test(b.s2) && /<a:t>12.5<\/a:t>/.test(b.s2)); }
  const mg = await open({ 'Index/Document.iwa': deck({ merged: true }) }); ok('cells that are one', /<a:tc gridSpan="2">/.test(mg.s2) && /<a:tc hMerge="1">/.test(mg.s2) && !/<a:t>12.5</.test(mg.s2));
  const F = mod.shown, d = new Date(Date.UTC(2026, 11, 28, 9, 5)), W1 = [[1234.5, { format_type: 256, decimal_places: 2, thousands: true }, '1,234.50'], [-3, { format_type: 256, decimal_places: 0, negative_style: 2 }, '(3)'], [.256, { format_type: 258, decimal_places: 1 }, '25.6%'], [99.9, { format_type: 257, decimal_places: 2, currency_code: 'EUR' }, '€99.90'], [2.75, { format_type: 262, fraction_accuracy: 4294967295 }, '2 3/4'], [1500, { format_type: 259, decimal_places: 1 }, '1.5E+03'], [255, { format_type: 269, base: 16 }, 'FF'], [d, { format_type: 261, date_time_format: "EEE d MMMM yyyy 'at' HH:mm" }, 'Mon 28 December 2026 at 09:05'], [{ seconds: 3725 }, { format_type: 268, duration_style: 0, largest: 4, smallest: 16 }, '1:02:05'], [3, { format_type: 267 }, '★★★'], [12.5, undefined, '12.5'], [7, { format_type: 999 }, '7']];
  ok('values as their cells show them', W1.every(([v, f, t]) => F(v, f) === t), W1.map(([v, f, t]) => [F(v, f), t]).filter(([p, q]) => p !== q));
  const c = await open({ 'talk.key/Index.zip': Buffer.from(page.zip({ 'Index/Document.iwa': deck() })) }); ok('a file that was a folder', c.r.slides === 3);
  ok('a password is named', /password/.test(await why({ '.iwph': Buffer.from('x'), 'Index/Document.iwa': Buffer.from('zz') }))); ok('no Keynote file from 2013 or later', /2013/.test(await why({ 'index.apxl': Buffer.from('<a/>') })));
  let seed = 5, odd = []; const rnd = (n) => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) % n, good = deck(), t0 = Date.now();
  for (let i = 0; i < 300; i++) { const x = Buffer.from(good.subarray(0, i % 3 ? good.length : rnd(good.length))); for (let k = rnd(4); k >= 0 && x.length; k--) x[rnd(x.length)] = rnd(256); try { await open({ 'Index/Document.iwa': x }); } catch (e) { if (!/damaged|2013|too large|DataView|Invalid array length|undefined|null/.test(e.message)) odd.push(e.message); } }
  ok('300 damaged files: none hangs', Date.now() - t0 < 60000 && !odd.length, [Date.now() - t0, [...new Set(odd)]]);
  if (process.env.STAGEWALL_KEYS) for (const f of fs.readdirSync(process.env.STAGEWALL_KEYS).filter((x) => /\.key$/i.test(x))) { errors.length = 0; let r = null, e = ''; try { r = await page.convert(new Blob([fs.readFileSync(path.join(process.env.STAGEWALL_KEYS, f))])); } catch (x) { e = x.message; } ok(`${f}: ${r ? r.slides + ' slides' + (r.notes.length ? '; ' + r.notes.join('; ') : '') : e}`, r && r.slides && !errors.length, errors); }
  done('Keynote');
})();
