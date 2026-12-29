// A chart inside an OpenDocument file (.odp) as the chart part of a .pptx, which SlideWall already draws.
import { esc, solid } from './slidepack.mjs';

// LibreOffice's own colors for a series that names none
const SERIES = ['004586', 'FF420E', 'FFD320', '579D1C', '7E0021', '83CAFF', '314004', 'AECF00', '4B1F6F', 'FF950E', 'C5000B', '0084D1'];
const letters = (s) => [...s].reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0) - 1;

// "local-table.$B$2:.$B$5" → [[row, column], …]
const cells = (ref) => (ref || '').split(/ (?=[^ ]*\$?[A-Z]+\$?\d)/).flatMap((r) => {
  const m = [...r.matchAll(/\$?([A-Z]+)\$?(\d+)(?![^:]*\.)/g)]; if (!m.length) return [];
  const [a, b = a] = m.map((q) => [q[2] - 1, letters(q[1])]), out = [];
  for (let y = a[0]; y <= b[0] && out.length < 1e5; y++) for (let x = a[1]; x <= b[1]; x++) out.push([y, x]);
  return out;
});

export function chart(root, c, { at, kids, kid, len, col, pct }) {
  const styles = new Map(root.all((q) => q.name === 'style:style').map((s) => [at(s, 'style:name'), s]));
  const get = (e, part) => { const s = e && styles.get(at(e, 'chart:style-name')), p = s && s.children.find((q) => q.localName === part + '-properties'); return (k) => (p ? at(p, k) : null); };
  const plot = kid(c, 'chart:plot-area'), table = root.all((q) => q.name === 'table:table')[0]; if (!plot || !table) return null;

  const T = [];
  for (const r of table.all((q) => q.name === 'table:table-row')) {
    const row = [];
    for (const q of r.children) if (/table-cell$/.test(q.name)) for (let n = Math.min(1000, +at(q, 'table:number-columns-repeated') || 1); n--;) row.push({ v: at(q, 'office:value'), t: q.all((e) => e.name === 'text:p').map((e) => e.textContent).join('\n') });
    T.push(row);
  }
  const cell = ([y, x]) => T[y]?.[x], num = (q) => (q && q.v != null && isFinite(q.v) ? +q.v : null);

  const text = (e, tag = 'c:txPr', words) => {
    const f = get(e, 'text'), z = parseFloat(f('fo:font-size')) || 10, rot = +get(e, 'chart')('style:rotation-angle') || 0;
    const rp = (n) => `<a:${n} sz="${Math.round(z * 100)}"${f('fo:font-weight') === 'bold' ? ' b="1"' : ' b="0"'}${f('fo:font-style') === 'italic' ? ' i="1"' : ''}>${solid(col(f('fo:color')) || '000000')}${f('fo:font-family') ? `<a:latin typeface="${esc(f('fo:font-family').replace(/'/g, ''))}"/>` : ''}</a:${n}>`;
    return `<${tag}><a:bodyPr${rot ? ` rot="${Math.round(-((rot + 180) % 360 - 180) * 60000)}"` : ''}/><a:p>${words == null ? `<a:pPr>${rp('defRPr')}</a:pPr><a:endParaRPr lang="en-US"/>` : `<a:pPr>${rp('defRPr')}</a:pPr><a:r>${rp('rPr')}<a:t>${esc(words)}</a:t></a:r>`}</a:p></${tag}>`;
  };
  const line = (f, dflt, bare = 'solid') => ((f('draw:stroke') || bare) === 'none' ? '<a:ln><a:noFill/></a:ln>' : `<a:ln w="${Math.max(9525, Math.round(len(f('svg:stroke-width')) || 0))}">${solid(col(f('svg:stroke-color')) || dflt, pct(f('svg:stroke-opacity'), 1))}</a:ln>`);
  // shortcut: a gradient, hatch or picture inside a bar is its plain color, make it a real fill when a show has one
  const area = (e, dflt, bare = 'solid', ln = 'none') => { const f = get(e, 'graphic'); return `<c:spPr>${(f('draw:fill') || bare) === 'none' ? '<a:noFill/>' : solid(col(f('draw:fill-color')) || dflt, pct(f('draw:opacity'), 1))}${line(f, 'B3B3B3', ln)}</c:spPr>`; };
  const title = (e) => { const w = e && e.all((q) => q.name === 'text:p').map((q) => q.textContent).join('\n'); return w ? `<c:title><c:tx>${text(e, 'c:rich', w)}</c:tx><c:overlay val="0"/></c:title>` : ''; };

  const P = get(plot, 'chart'), main = (at(c, 'chart:class') || 'chart:bar').split(':').pop(), S = kids(plot, 'chart:series'), axes = kids(plot, 'chart:axis');
  const flag = (k) => P(k) === 'true', across = flag('chart:vertical'), stack = flag('chart:percentage') ? 'percentStacked' : flag('chart:stacked') ? 'stacked' : null, deep = flag('chart:three-dimensional') && /bar|line|area|circle/.test(main);
  const X = axes.find((a) => at(a, 'chart:dimension') === 'x'), Y = axes.filter((a) => at(a, 'chart:dimension') === 'y');
  const cats = X && kid(X, 'chart:categories') ? cells(at(kid(X, 'chart:categories'), 'table:cell-range-address')).map((q) => cell(q)?.t ?? '') : null;

  const list = (a) => a.map((v, i) => (v == null ? '' : `<c:pt idx="${i}"><c:v>${esc(String(v))}</c:v></c:pt>`)).join('');
  const nums = (tag, a) => `<c:${tag}><c:numRef><c:f/><c:numCache><c:formatCode>General</c:formatCode><c:ptCount val="${a.length}"/>${list(a)}</c:numCache></c:numRef></c:${tag}>`;
  const strs = (tag, a) => `<c:${tag}><c:strRef><c:f/><c:strCache><c:ptCount val="${a.length}"/>${list(a)}</c:strCache></c:strRef></c:${tag}>`;

  // the series in groups of one kind on one axis
  const groups = new Map();
  S.forEach((s, i) => { const own = (at(s, 'chart:class') || main).split(':').pop(), k = (main === 'ring' && own === 'circle' ? 'ring' : own) + '|' + (at(s, 'chart:attached-axis') === 'secondary-y' ? 2 : 1); if (!groups.has(k)) groups.set(k, []); groups.get(k).push([s, i]); });
  if (!groups.size) return null;

  const labels = (e) => { const f = get(e, 'chart'), n = f('chart:data-label-number'), v = n === 'value' || n === 'value-and-percentage', p = n === 'percentage' || n === 'value-and-percentage', t = f('chart:data-label-text') === 'true'; const pos = { top: 't', bottom: 'b', left: 'l', right: 'r', center: 'ctr', inside: 'inEnd', outside: 'outEnd', 'near-origin': 'inBase' }[f('chart:label-position')]; return v || p || t ? `${text(e)}${pos ? `<c:dLblPos val="${pos}"/>` : ''}<c:showLegendKey val="0"/><c:showVal val="${+v}"/><c:showCatName val="${+t}"/><c:showSerName val="0"/><c:showPercent val="${+p}"/><c:showBubbleSize val="0"/>` : null; };
  const series = (kind, s, i) => {
    const name = cells(at(s, 'chart:label-cell-address')).map((q) => cell(q)?.t).filter(Boolean).join(' '), vals = cells(at(s, 'chart:values-cell-range-address')).map((q) => num(cell(q))), dom = kids(s, 'chart:domain').map((d) => cells(at(d, 'table:cell-range-address')).map((q) => num(cell(q))));
    const g = get(s, 'graphic'), own = SERIES[i % 12], lined = /line|scatter|radar$/.test(kind) && kind !== 'filled-radar', round = /circle|ring/.test(kind);
    const sym = get(s, 'chart')('chart:symbol-type') || P('chart:symbol-type'), shape = { square: 'square', diamond: 'diamond', circle: 'circle', plus: 'plus', x: 'x', star: 'star', 'arrow-up': 'triangle', 'arrow-down': 'triangle' }[get(s, 'chart')('chart:symbol-name')] || ['square', 'diamond', 'triangle', 'circle'][i % 4];
    let out = `<c:ser><c:idx val="${i}"/><c:order val="${i}"/>${name ? strs('tx', [name]) : ''}`;
    out += lined ? `<c:spPr>${line(g, own)}</c:spPr>` : area(s, own);
    if (lined) out += !sym || sym === 'none' ? '<c:marker><c:symbol val="none"/></c:marker>' : `<c:marker><c:symbol val="${shape}"/><c:size val="7"/><c:spPr>${solid(col(g('svg:stroke-color')) || own)}</c:spPr></c:marker>`;
    let n = 0, dots = '', marks = '';
    for (const d of kids(s, 'chart:data-point')) {
      const k = Math.min(1e4, +at(d, 'chart:repeated') || 1), styled = at(d, 'chart:style-name');
      if (styled || round) for (let q = 0; q < k; q++) {
        const off = +get(d, 'chart')('chart:pie-offset') || 0, l = styled && labels(d);
        if (!lined) dots += `<c:dPt><c:idx val="${n + q}"/>${off ? `<c:explosion val="${off}"/>` : ''}${area(d, round ? SERIES[(n + q) % 12] : col(g('draw:fill-color')) || own)}</c:dPt>`;
        if (l) marks += `<c:dLbl><c:idx val="${n + q}"/>${l}</c:dLbl>`;
      }
      n += k;
    }
    const l = labels(s); out += dots; if (l || marks) out += `<c:dLbls>${marks}${l || '<c:showLegendKey val="0"/><c:showVal val="0"/><c:showCatName val="0"/><c:showSerName val="0"/><c:showPercent val="0"/><c:showBubbleSize val="0"/>'}</c:dLbls>`;
    if (kind === 'scatter' || kind === 'bubble') { const xs = dom[kind === 'bubble' ? 1 : 0] || S.map((q) => kids(q, 'chart:domain')[0]).filter(Boolean).slice(0, 1).flatMap((d) => cells(at(d, 'table:cell-range-address')).map((q) => num(cell(q)))); out += nums('xVal', xs.length ? xs : vals.map((_, j) => j + 1)); out += nums('yVal', kind === 'bubble' ? dom[0] || vals : vals); if (kind === 'bubble') out += nums('bubbleSize', vals); }
    else out += strs('cat', cats || vals.map((_, j) => String(j + 1))) + nums('val', vals);
    if (/line|scatter/.test(kind)) out += `<c:smooth val="${+/spline/.test(P('chart:interpolation') || '')}"/>`;
    return out + '</c:ser>';
  };

  const back = get(Y[0], 'chart')('chart:reverse-direction') === 'true' ? '' : ' back="1"'; /* round pies run against the clock here; .pptx has no word for it */
  let body = '', two = false;
  for (const [k, L] of groups) {
    const [kind, ax] = k.split('|'); two ||= ax === '2'; const ids = `<c:axId val="${ax}1"/><c:axId val="${ax}2"/>`, inner = L.map(([s, i]) => series(kind, s, i)).join(''), b = get(axes.find((a) => at(a, 'chart:name') === (ax === '2' ? 'secondary-y' : 'primary-y')), 'chart');
    if (kind === 'line' || kind === 'area') body += `<c:${kind}Chart><c:grouping val="${stack || 'standard'}"/>${inner}${ids}</c:${kind}Chart>`;
    else if (kind === 'circle') body += `<c:pieChart><c:varyColors val="1"/>${inner}<c:firstSliceAng${back} val="${Math.round(((450 - (+(P('chart:angle-offset') ?? 90))) % 360))}"/></c:pieChart>`;
    else if (kind === 'ring') body += `<c:doughnutChart><c:varyColors val="1"/>${inner}<c:firstSliceAng${back} val="0"/><c:holeSize val="50"/></c:doughnutChart>`;
    else if (kind === 'scatter') body += `<c:scatterChart><c:scatterStyle val="lineMarker"/>${inner}${ids}</c:scatterChart>`;
    else if (kind === 'bubble') body += `<c:bubbleChart>${inner}${ids}</c:bubbleChart>`;
    else if (/radar/.test(kind)) body += `<c:radarChart><c:radarStyle val="${kind === 'radar' ? 'marker' : 'filled'}"/>${inner}${ids}</c:radarChart>`;
    else if (kind === 'stock') body += `<c:stockChart>${inner}<c:hiLowLines/>${ids}</c:stockChart>`;
    else body += `<c:barChart><c:barDir val="${across ? 'bar' : 'col'}"/><c:grouping val="${stack || 'clustered'}"/><c:varyColors val="0"/>${inner}<c:gapWidth val="${+(b('chart:gap-width') ?? 100)}"/><c:overlap val="${stack ? 100 : +(b('chart:overlap') ?? 0)}"/>${ids}</c:barChart>`;
  }

  if (!/circle|ring/.test(main)) {
    const xy = /scatter|bubble/.test(main), axis = (a, id, cross, pos, tag) => {
      const f = get(a, 'chart'), g = a && kids(a, 'chart:grid').find((q) => at(q, 'chart:class') !== 'minor'), n = (k, t) => (f(k) != null && isFinite(f(k)) ? `<c:${t} val="${f(k)}"/>` : ''), shown = a && f('chart:display-label') !== 'false', seen = a && f('chart:visible') !== 'false';
      return `<c:${tag}><c:axId val="${id}"/><c:scaling>${f('chart:logarithmic') === 'true' ? '<c:logBase val="10"/>' : ''}<c:orientation val="${f('chart:reverse-direction') === 'true' ? 'maxMin' : 'minMax'}"/>${n('chart:maximum', 'max')}${n('chart:minimum', 'min')}</c:scaling><c:delete val="${+!seen}"/><c:axPos val="${pos}"/>${g ? `<c:majorGridlines><c:spPr>${line(get(g, 'graphic'), 'B3B3B3')}</c:spPr></c:majorGridlines>` : ''}${a ? title(kid(a, 'chart:title')) : ''}<c:numFmt formatCode="${stack === 'percentStacked' && tag === 'valAx' ? '0%' : 'General'}" sourceLinked="0"/><c:majorTickMark val="${f('chart:tick-marks-major-outer') === 'false' ? 'none' : 'out'}"/><c:minorTickMark val="none"/><c:tickLblPos val="${shown ? { 'outside-start': 'low', 'outside-end': 'high' }[f('chart:axis-label-position')] || 'nextTo' : 'none'}"/><c:spPr>${line(get(a, 'graphic'), 'B3B3B3')}</c:spPr>${a ? text(a) : ''}<c:crossAx val="${cross}"/><c:crosses val="${id === '22' ? 'max' : 'autoZero'}"/>${n('chart:interval-major', 'majorUnit')}</c:${tag}>`;
    };
    body += axis(X, '11', '12', across ? 'l' : 'b', xy ? 'valAx' : 'catAx') + axis(Y.find((a) => at(a, 'chart:name') !== 'secondary-y'), '12', '11', across ? 'b' : 'l', 'valAx');
    if (two) body += axis(null, '21', '22', across ? 'l' : 'b', xy ? 'valAx' : 'catAx') + axis(Y.find((a) => at(a, 'chart:name') === 'secondary-y'), '22', '21', across ? 't' : 'r', 'valAx');
  }
  const W = len(at(c, 'svg:width')), H = len(at(c, 'svg:height')), spot = (e, target) => { const q = ['x', 'y', 'width', 'height'].map((k) => len(at(e, 'svg:' + k)) / (/x|w/.test(k[0]) ? W : H)); return e && W > 0 && H > 0 && q.every((v) => v >= 0) && q[2] > 0 ? `<c:layout><c:manualLayout>${target}<c:xMode val="edge"/><c:yMode val="edge"/><c:x val="${q[0]}"/><c:y val="${q[1]}"/><c:w val="${q[2]}"/><c:h val="${q[3]}"/></c:manualLayout></c:layout>` : '<c:layout/>'; };
  const region = kid(plot, 'chart:coordinate-region'), wall = kid(plot, 'chart:wall'), leg = kid(c, 'chart:legend');
  const view = deep ? `<c:view3D><c:rotX val="15"/><c:rotY val="20"/><c:rAngAx val="${+flag('chart:right-angled-axes')}"/></c:view3D>` : '';
  if (deep) body = body.replace(/(<\/?c:)(bar|line|area|pie)Chart>/g, '$1$23DChart>');
  return `<?xml version="1.0" encoding="UTF-8"?><c:chartSpace xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><c:roundedCorners val="0"/><c:chart>${title(kid(c, 'chart:title'))}<c:autoTitleDeleted val="${+!kid(c, 'chart:title')}"/>${view}<c:plotArea>${region ? spot(region, '<c:layoutTarget val="inner"/>') : spot(plot, '')}${body}${wall && !/circle|ring|radar/.test(main) ? area(wall, 'FFFFFF', 'none') : ''}</c:plotArea>${leg ? `<c:legend><c:legendPos val="${{ start: 'l', top: 't', bottom: 'b' }[at(leg, 'chart:legend-position')] || 'r'}"/><c:overlay val="0"/>${text(leg)}</c:legend>` : ''}<c:plotVisOnly val="1"/><c:dispBlanksAs val="gap"/></c:chart>${area(c, 'FFFFFF')}</c:chartSpace>`;
}
