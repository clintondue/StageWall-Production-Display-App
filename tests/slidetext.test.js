// SlideWall: text that goes both ways. Brackets, colons and numbers in Arabic and Hebrew stand where they belong (LEDVisualizer/Web/slidewall.mjs, levels)
const path = require('path'), { ROOT, ok, done } = require('./lib');
(async () => {
  globalThis.document = {}; // (else it takes itself for the thread of its own)
  const { levels } = await import('file://' + path.join(ROOT, 'LEDVisualizer', 'Web', 'slidewall.mjs'));
  // as it is seen, from left to right; a sign that goes from right to left is mirrored when it is drawn
  const seen = (t, rtl) => { const C = [...t], V = levels(C, rtl), I = C.map((_, i) => i); for (let l = 2; l > 0; l--) for (let i = 0; i < I.length; i++) if (V[I[i]] >= l) { let j = i; while (j < I.length && V[I[j]] >= l) j++; I.splice(i, j - i, ...I.slice(i, j).reverse()); i = j; } return I.map((i) => C[i]).join(''); };
  for (const [name, t, rtl, want] of [
    ['a bracket behind a number', 'StageWall (اب 1.4) جد', true, 'دج )1.4 با( StageWall'],
    ['a colon behind English words', 'Third point: اب inside', true, 'inside با :Third point'],
    ['a percent sign', 'اب 50% جد', true, 'دج %50 با'],
    ['a date', 'اب 29/12/2026', true, '29/12/2026 با'],
    ['English in brackets at the end', 'اب StageWall (Pro)', true, 'StageWall (Pro) با'],
    ['in Hebrew it stays behind the number', 'אב 50% גד', true, 'דג 50% בא'],
    ['Arabic in an English line', 'Hello (اب) you', false, 'Hello (با) you'],
  ]) ok(name, seen(t, rtl) === want, [seen(t, rtl), want]);
  done('text that goes both ways');
})();
