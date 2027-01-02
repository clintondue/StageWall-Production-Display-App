// SlideWall: a date or time that PowerPoint keeps up to date, in each of its ways, as the language of the text writes it (LEDVisualizer/Web/slidewall.mjs, today)
const path = require('path'), { ROOT, ok, done } = require('./lib');
(async () => {
  globalThis.document = {}; // (else it takes itself for the thread of its own)
  const { today } = await import('file://' + path.join(ROOT, 'LEDVisualizer', 'Web', 'slidewall.mjs')), D = new Date(2027, 0, 2, 15, 5, 9), say = (n, l, d = D) => today('datetime' + n, l, d);
  const us = ['1/2/2027', 'Saturday, January 2, 2027', '2 January 2027', 'January 2, 2027', '2-Jan-27', 'January 27', 'Jan-27', '1/2/2027 3:05 PM', '1/2/2027 3:05:09 PM', '15:05', '15:05:09', '3:05 PM', '3:05:09 PM'], bad = us.map((w, i) => [i + 1, say(i + 1, 'en-US'), w]).filter((r) => r[1] !== r[2]); ok('all 13 ways, American', !bad.length, bad);
  ok('the one a new slide has', say('FigureOut', 'en-US') === '1/2/2027' && say('', null) === '1/2/2027', say('FigureOut', 'en-US'));
  const L = Object.entries({ 'en-GB': '02/01/2027', 'en-AE': '02/01/2027', 'de-DE': '02.01.2027', 'fr-FR': '02/01/2027', 'sv-SE': '2027-01-02' }).map(([l, w]) => [l, say('FigureOut', l), w]).filter((r) => r[1] !== r[2]); ok('the short date of other languages', !L.length, L);
  ok('British, with the time', say(8, 'en-GB') === '02/01/2027 15:05' && say(9, 'en-GB') === '02/01/2027 15:05:09', [say(8, 'en-GB'), say(9, 'en-GB')]); ok('German words', say(3, 'de-DE') === '2. Januar 2027' && say(2, 'de-DE') === 'Samstag, 2. Januar 2027', [say(3, 'de-DE'), say(2, 'de-DE')]);
  ok('midnight and noon', say(12, 'en-US', new Date(2027, 0, 2, 0, 5)) === '12:05 AM' && say(12, 'en-US', new Date(2027, 0, 2, 12, 5)) === '12:05 PM'); ok('a language that is none: American', say(1, 'x!') === '1/2/2027', say(1, 'x!')); ok('a way that isn\'t known: the words in the file stay', say('yyyy', 'en-US') === '' && say(14, 'en-US') === '');
  done('dates on slides');
})();
