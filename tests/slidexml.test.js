// SlideWall's own XML reader (LEDVisualizer/Web/slidexml.mjs): what is in the parts of a presentation, and what isn't XML
const path = require('path'), { ROOT, ok, done } = require('./lib');
(async () => {
  const { parse } = await import('file://' + path.join(ROOT, 'LEDVisualizer', 'Web', 'slidexml.mjs')), s = '<?xml version="1.0"?><!DOCTYPE x><!-- a > b --><p:a xmlns:p="u" r:id="rId2" id=\'7\' t="1 &gt; 0 &amp; &#x20AC;"><b/>one<c q=">"><![CDATA[<two> & ]]>&lt;3&#33;</c><b n="2"></b></p:a>\n', r = parse(s);
  ok('names, attributes and what they mean', r.localName === 'a' && r.getAttribute('t') === '1 > 0 & €' && r.getAttribute('id') === '7' && r.other('id') === 'rId2' && r.getAttribute('no') === null);
  ok('what is in it, in order', r.children.map((e) => e.localName + (e.getAttribute('n') || '')).join() === 'b,c,b2' && r.firstElementChild.nextElementSibling.getAttribute('q') === '>' && r.textContent === 'one<two> & <3!', r.textContent);
  ok('written again and read again: the same', parse(r.toString()).textContent === r.textContent && parse(r.copy().toString()).toString() === r.toString());
  ok('what isn\'t XML', ['', 'text', '<a>', '<a></b>', '<a/><b/>', '<a b="1', '<a><!-- </a>', '</a>', '< a/>'].every((t) => parse(t) === null), ['', 'text', '<a>', '<a></b>', '<a/><b/>', '<a b="1', '<a><!-- </a>', '</a>', '< a/>'].filter((t) => parse(t)));
  let seed = 3; const rnd = (n) => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) % n, big = '<r>' + '<x a="1"><y>t</y></x>'.repeat(200) + '</r>', t0 = Date.now(); for (let i = 0; i < 3000; i++) { const c = [...big.slice(0, rnd(big.length))]; for (let k = 0; k < 5; k++) c[rnd(c.length || 1)] = '<>/"\'&;!-?['[rnd(11)]; parse(c.join('')); } parse('<a>'.repeat(1e5)); parse('<a b="' + '&'.repeat(1e5) + '"/>');
  ok('damaged text: it never hangs', Date.now() - t0 < 15000, Date.now() - t0); done('XML reader');
})();
