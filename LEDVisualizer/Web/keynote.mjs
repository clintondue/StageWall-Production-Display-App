// StageWall's own reader of Keynote files (Keynote 2013 and later). Copyright (C) 2026 Clinton Due.
// A .key file is a zip. Its Index/*.iwa parts hold the objects of the presentation: pieces packed with Snappy, in them a head for
// each object (its number, its type) and its fields in the protobuf wire format. Nothing in the file says what the fields are called, so
// S lists the ones StageWall uses, by the number Apple gave them. The page (keynoteToPptx in index.html) turns the objects into slides.
// Everything else in a file is skipped, so newer versions with more in them open too.

// A message: its fields as name:number:kind. Kinds: (none) whole number, i signed, f float, d double, b yes/no, s text, y bytes, or another
// message, u whole number of four bytes. * a list, = the value that Keynote means when the field isn't there
const S = {};
const def = (name, fields) => { S[name] = fields; };
const REF = 'Ref';
def(REF, 'identifier:1');
def('Point', 'x:1:f y:2:f'); def('Size', 'width:1:f height:2:f');
def('Color', 'model:1 r:3:f g:4:f b:5:f a:6:f=1 c:7:f m:8:f y:9:f k:10:f w:11:f rgbspace:12');
def('Path', 'elements:1:PathElement*'); def('PathElement', 'type:1 points:2:Point*');
def('PackageMetadata', 'datas:4:DataInfo*'); def('DataInfo', 'identifier:1 preferred_file_name:3:s file_name:4:s');
// drawings
def('Geometry', 'position:1:Point size:2:Size angle:4:f');
def('Drawable', 'geometry:1:Geometry');
def('PathSource', 'horizontalFlip:1:b verticalFlip:2:b point_path_source:3:PointPath scalar_path_source:4:ScalarPath bezier_path_source:5:BezierPath callout_path_source:6:CalloutPath connection_line_path_source:7:ConnectionPath editable_bezier_path_source:8:EditablePath');
def('PointPath', 'type:1 point:2:Point naturalSize:3:Size'); def('ScalarPath', 'type:1 scalar:2:f naturalSize:3:Size');
def('BezierPath', 'naturalSize:2:Size path:3:Path'); def('ConnectionPath', 'super:1:BezierPath type:2');
def('CalloutPath', 'natural_size:1:Size tail_position:2:Point corner_radius:4:f');
def('EditablePath', 'subpaths:1:Subpath* naturalSize:2:Size'); def('Subpath', 'nodes:1:PathNode* closed:2:b');
def('PathNode', 'inControlPoint:1:Point nodePoint:2:Point outControlPoint:3:Point');
def('Fill', 'color:1:Color gradient:2:Gradient image:3:ImageFill motion:200:MotionFill');
def('Gradient', 'type:1 stops:2:GradientStop* opacity:3:f anglegradient:5:AngleGradient transformgradient:6:LineGradient');
def('GradientStop', 'color:1:Color fraction:2:f'); def('AngleGradient', 'gradientangle:2:f'); def('LineGradient', 'start:1:Point end:2:Point');
def('ImageFill', 'technique:2 fillsize:4:Size imagedata:6:Ref originalimagedata:7:Ref referencecolor:9:Color');
def('MotionFill', 'motion_background_style:1:Ref');
def('Stroke', 'color:1:Color width:2:f cap:3 join:4 pattern:6:StrokePattern'); def('StrokePattern', 'type:1 count:3 pattern:4:f*');
def('LineEnd', 'identifier:5:s');
def('Shadow', 'color:1:Color angle:2:f=315 offset:3:f=5 radius:4:i=1 opacity:5:f=1 is_enabled:6:b=true');
def('Shape', 'super:1:Drawable style:2:Ref pathsource:3:PathSource head_line_end:4:LineEnd tail_line_end:5:LineEnd');
def('ConnectionLine', 'super:1:Shape'); def('Group', 'super:1:Drawable children:2:Ref*'); def('Mask', 'super:1:Drawable pathsource:2:PathSource');
def('Image', 'super:1:Drawable style:3:Ref mask:5:Ref data:11:Ref thumbnailData:12:Ref originalData:13:Ref adjustedImageData:15:Ref enhancedImageData:17:Ref naturalSize:9:Size instantAlphaPath:10:Path');
def('Movie', 'super:1:Drawable startTime:3:f endTime:4:f loopOptionAsInteger:6 volume:7:f autoPlay:8:b audioOnly:9:b movieData:14:Ref posterImageData:15:Ref audioOnlyImageData:16:Ref loop_option:24 playsAcrossSlides:28:b');
// styles
def('Style', 'parent:3:Ref');
def('ShapeStyle', 'super:1:Style shape_properties:11:ShapeLook');
def('ShapeLook', 'fill:1:Fill stroke:2:Stroke opacity:3:f shadow:4:Shadow head_line_end:6:LineEnd tail_line_end:7:LineEnd');
def('MediaStyle', 'super:1:Style media_properties:11:MediaLook'); def('MediaLook', 'stroke:1:Stroke opacity:2:f shadow:3:Shadow');
def('TextShapeStyle', 'super:1:ShapeStyle shape_properties:11:TextShapeLook');
def('TextShapeLook', 'shrink_to_fit:1:b vertical_alignment:2 padding_null:5:b padding:6:Padding'); def('Padding', 'left:1:f top:2:f right:3:f bottom:4:f');
def('CharacterStyle', 'super:1:Style char_properties:11:CharacterLook');
def('ParagraphStyle', 'super:1:Style char_properties:11:CharacterLook para_properties:12:ParagraphLook');
def('CharacterLook', 'bold:1:b italic:2:b font_size:3:f font_name_null:4:b font_name:5:s font_color_null:6:b font_color:7:Color superscript:10 underline:11 strikethru:12 capitalization:13 baseline_shift:14:f shadow_null:20:b shadow:21:Shadow background_color_null:25:b background_color:26:Color tracking:27:f');
def('ParagraphLook', 'alignment:1 first_line_indent:7:f left_indent:11:f line_spacing_null:12:b line_spacing:13:LineSpacing space_after:20:f space_before:21:f writing_direction:38:i');
def('LineSpacing', 'mode:1 amount:2:f');
def('ListStyle', 'super:1:Style label_types:11:* text_indents:12:f* indents:13:f* geometries:14:LabelGeometry* number_types:15:* strings:16:s* font_color:21:Color');
def('LabelGeometry', 'scale:1:f=1');
// text
def('ShapeInfo', 'super:1:Shape deprecated_storage:2:Ref owned_storage:4:Ref');
def('Storage', 'text:3:s* table_para_style:5:ObjectTable table_para_data:6:NumberTable table_list_style:7:ObjectTable table_char_style:8:ObjectTable table_attachment:9:ObjectTable');
def('ObjectTable', 'entries:1:ObjectEntry*'); def('ObjectEntry', 'character_index:1 object:2:Ref');
def('NumberTable', 'entries:1:NumberEntry*'); def('NumberEntry', 'character_index:1 first:2 second:3');
// the presentation
def('Document', 'show:2:Ref');
def('Show', 'slideTree:3:SlideTree size:4:Size mode:9 autoplay_transition_delay:10:d=5 autoplay_build_delay:11:d=2');
def('SlideTree', 'rootSlideNode:1:Ref slides:2:Ref*'); def('SlideNode', 'children:1:Ref* slide:2:Ref isSkipped:4:b');
def('Slide', 'style:1:Ref buildChunkArchives:3:BuildChunk* transition:4:Transition titlePlaceholder:5:Ref bodyPlaceholder:6:Ref owned_drawables:7:Ref* template_slide:17:Ref slideNumberPlaceholder:20:Ref note:27:Ref sage_tag_to_info_map:28:Tag* objectPlaceholder:30:Ref drawables_z_order:42:Ref* buildChunks:43:Ref*');
def('Tag', 'tag:1:s info:2:Ref'); def('Placeholder', 'super:1:ShapeInfo kind:2'); def('Note', 'containedStorage:1:Ref');
def('SlideStyle', 'super:1:Style slide_properties:11:SlideLook'); def('SlideLook', 'fill:1:Fill');
def('MotionStyle', 'super:1:Style slide_properties:11:MotionLook');
def('MotionLook', 'color_gradient:3:Fill background_color:23:Color foreground_color:24:Color line_color:25:Color point_color:26:Color');
// transitions and builds
def('Effect', 'animation_type:1:s effect:2:s duration:3:d direction:4 delay:5:d is_automatic:6:b');
def('Transition', 'attributes:2:TransitionLook');
def('TransitionLook', 'database_effect:2:s database_duration:3:d database_direction:4 database_delay:5:f database_is_automatic:6:b animationAttributes:8:Effect');
def('BuildChunk', 'build:1:Ref delay:3:d duration:4:d automatic:5:b referent:6:b');
def('Build', 'drawable:1:Ref delivery:2:s duration:3:d attributes:4:BuildLook');
def('BuildLook', 'database_animationType:1:s database_effect:2:s database_direction:3 eventTrigger:4 delayAutomaticAfter:6:d delayAutomaticWith:7:d database_duration:8:d action_rotationAngle:9:d action_rotationDirection:10 action_scaleSize:11:d action_colorAlpha:12:d animationAttributes:18:Effect custom_textDelivery:20 custom_deliveryOption:21 action_motionPathSource:22:PathSource custom_action_repeatCount:24 custom_travel_distance:35:d');
// tables
def('TableInfo', 'super:1:Drawable tableModel:2:Ref');
def('TableModel', 'table_style:3:Ref base_data_store:4:DataStore number_of_rows:6 number_of_columns:7 number_of_header_rows:9 number_of_header_columns:10 number_of_footer_rows:11 default_row_height:16:d default_column_width:17:d body_cell_style:18:Ref header_row_style:19:Ref header_column_style:20:Ref footer_row_style:21:Ref body_text_style:24:Ref header_row_text_style:25:Ref header_column_text_style:26:Ref footer_row_text_style:27:Ref merge_owner:47:MergeOwner stroke_sidecar:49:Ref');
def('MergeOwner', 'formula_store:2:FormulaStore'); def('FormulaStore', 'formulas:3:StoredFormula*'); def('StoredFormula', 'formula:2:Formula'); def('Formula', 'nodes:1:FormulaNodes host_column:2 host_row:3'); def('FormulaNodes', 'node:1:FormulaNode*'); def('FormulaNode', 'column:26:Place row:27:Place tract:40:Tract'); def('Place', 'at:1 absolute:2:b');
def('Tract', 'relative_column:1:RelativeSpan* relative_row:2:RelativeSpan* absolute_column:3:Span* absolute_row:4:Span*'); def('RelativeSpan', 'begin:1:i end:2:i'); def('Span', 'begin:1 end:2');
def('MergeMap', 'cell_range:1:CellRange*'); def('CellRange', 'origin:1:Packed size:2:Packed'); def('Packed', 'packed:1:u');
def('StrokeSidecar', 'left:4:Ref* right:5:Ref* top:6:Ref* bottom:7:Ref*'); def('StrokeLayer', 'index:1 runs:2:StrokeRun*'); def('StrokeRun', 'origin:1:i length:2 stroke:3:Stroke order:4');
def('TableStyle', 'super:1:Style table_properties:11:TableLook'); def('TableLook', 'banded_rows:1:b banded_fill:2:Fill presets:32:StrokePresets v_strokes_visible:33:b h_strokes_visible:34:b table_border_visible:38:b'); def('StrokePresets', 'preset:3:StrokePreset*'); def('StrokePreset', 'horizontal:1:Stroke vertical:2:Stroke exterior:3:Stroke');
def('DataStore', 'rowHeaders:1:HeaderStorage columnHeaders:2:Ref tiles:3:TileStorage stringTable:4:Ref styleTable:5:Ref merge_region_map:13:Ref rich_text_table:17:Ref format_table:22:Ref');
def('HeaderStorage', 'buckets:2:Ref*'); def('HeaderBucket', 'headers:2:Header*'); def('Header', 'index:1 size:2:f');
def('TileStorage', 'tiles:1:TileEntry* tile_size:2'); def('TileEntry', 'tileid:1 tile:2:Ref');
def('Tile', 'rowInfos:5:TileRow* should_use_wide_rows:8:b');
def('TileRow', 'tile_row_index:1 old_cells:3:y old_offsets:4:y cells:6:y offsets:7:y has_wide_offsets:8:b');
def('DataList', 'entries:3:ListEntry* segments:4:Ref*'); def('DataListSegment', 'entries:3:ListEntry*');
def('ListEntry', 'key:1 string:3:s reference:4:Ref format:6:Format rich_text_payload:9:Ref');
def('Format', 'format_type:1 decimal_places:2 currency_code:3:s negative_style:4 thousands:5:b accounting:6:b duration_style:7 base:8 base_places:9 minus:10:b fraction_accuracy:11 date_time_format:14:s largest:15 smallest:16 custom_format_string:18:s scale_factor:19:d automatic_units:40:b custom_format:42:CustomFormat'); def('CustomFormat', 'default_format:3:Format'); def('RichText', 'storage:1:Ref');
def('CellStyle', 'super:1:Style cell_properties:11:CellLook');
def('CellLook', 'cell_fill:1:Fill vertical_alignment:8:i padding:9:Padding top_stroke:10:Stroke right_stroke:11:Stroke bottom_stroke:12:Stroke left_stroke:13:Stroke');
// charts
def('ChartInfo', 'super:1:Drawable chart:10000:Chart');
def('Chart', 'chart_type:1 series_direction:5 grid:7:Grid chart_non_style:10:Ref series_theme_styles:17:Ref* series_private_styles:18:SparseRefs');
def('Grid', 'row_name:1:s* column_name:2:s* grid_row:3:GridRow*'); def('GridRow', 'value:1:GridValue*');
def('GridValue', 'numeric_value:1:d date_value_1_0:2:d duration_value:3:d date_value:4:d');
def('SparseRefs', 'entries:2:SparseRef*'); def('SparseRef', 'index:1 reference:2:Ref');
def('ChartLook', 'super:1:Style current:10000:ChartLookNow'); def('ChartLookNow', 'showlegend:20:b');
def('SeriesStyle', 'super:1:Style current:10000:SeriesLook');
def('SeriesLook', '3dareafill:6:Fill 3dbarfill:7:Fill 3dcolumnfill:8:Fill 3dlinefill:9:Fill 3dpiefill:10:Fill areafill:11:Fill barfill:12:Fill columnfill:13:Fill piefill:17:Fill linestroke:48:Stroke scatterstroke:53:Stroke bubblesymbolfill:55:Fill linesymbolfill:56:Fill scattersymbolfill:59:Fill radarareafill:165:Fill radarareastroke:172:Stroke');

// the types of objects, by the number they have in the file
const TYPES = { 1: 'Document', 2: 'Show', 4: 'SlideNode', 5: 'Slide', 6: 'Slide', 7: 'Placeholder', 8: 'Build', 9: 'SlideStyle', 12: 'Placeholder', 15: 'Note', 26: 'MotionStyle', 153: 'BuildChunk',
  2001: 'Storage', 2005: 'Storage', 2011: 'ShapeInfo', 2014: 'Comment', 2021: 'CharacterStyle', 2022: 'ParagraphStyle', 2023: 'ListStyle', 2025: 'TextShapeStyle',
  3004: 'Shape', 3005: 'Image', 3006: 'Mask', 3007: 'Movie', 3008: 'Group', 3009: 'ConnectionLine', 3015: 'ShapeStyle', 3016: 'MediaStyle', 5021: 'ChartInfo', 5023: 'ChartLook', 5028: 'SeriesStyle',
  6000: 'TableInfo', 6001: 'TableModel', 6002: 'Tile', 6003: 'TableStyle', 6004: 'CellStyle', 6005: 'DataList', 6006: 'HeaderBucket', 6011: 'DataListSegment', 6144: 'MergeMap', 6201: 'DataList', 6218: 'RichText', 6305: 'StrokeSidecar', 6306: 'StrokeLayer', 11006: 'PackageMetadata' };
const CHARTS = ['column', 'column', 'bar', 'line', 'area', 'pie', 'stacked column', 'stacked bar', 'stacked area', 'scatter', 'mixed', '2-axis', 'column 3d', 'bar 3d', 'line 3d', 'area 3d', 'pie 3d', 'stacked column 3d',
  'stacked bar 3d', 'stacked area 3d', 'column', 'bar', 'bubble', 'scatter', 'bubble', 'donut', 'donut 3d', 'radar'];

const bad = () => new Error('this Keynote file is damaged'), TEXT = new TextDecoder(), NONE = Object.freeze([]);
export const has = (m, k) => !!m && Object.prototype.hasOwnProperty.call(m, k);

/* fields */
const plans = new Map();
function plan(name) { // S, made ready to read with
  let p = plans.get(name); if (p) return p;
  if (S[name] === undefined) throw new Error('keynote: ' + name);
  p = { by: new Map(), empty: {} }; plans.set(name, p);
  for (const f of S[name].split(' ')) {
    const [, key, no, kind, list, d] = /^(\w+):(\d+):?(\w*)(\*?)(?:=(.+))?$/.exec(f);
    p.by.set(+no, { key, kind, list: !!list }); if (list) p.empty[key] = NONE; else if (d) p.empty[key] = d === 'true' ? true : +d;
  }
  return p;
}
class Bytes {
  constructor(b) { this.b = b; this.v = new DataView(b.buffer, b.byteOffset, b.length); this.p = 0; }
  // (whole numbers have up to 64 bits: past 53 they lose their last digits, which no number that is used here has)
  num() { let n = 0, m = 1; for (let i = 0; i < 10; i++) { if (this.p >= this.b.length) throw bad(); const c = this.b[this.p++]; n += (c & 127) * m; if (c < 128) return n; m *= 128; } throw bad(); }
  take(n) { if (n > this.b.length - this.p) throw bad(); return this.b.subarray(this.p, this.p += n); }
  skip(w) { if (w === 0) this.num(); else if (w === 1) this.take(8); else if (w === 2) this.take(this.num()); else if (w === 5) this.take(4); else throw bad(); }
}
const WIRE = { f: 5, d: 1, u: 5 }, long = (k) => k === 's' || k === 'y' || k.length > 1; // how a kind is written in the file
function one(r, kind) {
  if (kind === 'f') { r.take(4); return r.v.getFloat32(r.p - 4, true); } if (kind === 'u') { r.take(4); return r.v.getUint32(r.p - 4, true); } if (kind === 'd') { r.take(8); return r.v.getFloat64(r.p - 8, true); }
  if (kind === 's') return TEXT.decode(r.take(r.num())); if (kind === 'y') return r.take(r.num()); if (long(kind)) return message(r.take(r.num()), kind);
  const n = r.num(); return kind === 'b' ? n !== 0 : kind === 'i' ? (n >= 2 ** 63 ? n - 2 ** 64 : n) | 0 : n;
}
function message(bytes, name) {
  const p = plan(name), o = Object.create(p.empty), r = new Bytes(bytes);
  while (r.p < bytes.length) {
    const t = r.num(), w = t % 8, f = p.by.get((t - w) / 8), need = f && (long(f.kind) ? 2 : WIRE[f.kind] || 0);
    if (f && w === need) { const v = one(r, f.kind); if (!f.list) o[f.key] = v; else if (has(o, f.key)) o[f.key].push(v); else o[f.key] = [v]; }
    else if (f && f.list && w === 2) { const q = new Bytes(r.take(r.num())), L = has(o, f.key) ? o[f.key] : (o[f.key] = []); while (q.p < q.b.length) L.push(one(q, f.kind)); } // numbers, packed into one field
    else r.skip(w);
  }
  return o;
}

/* Snappy, and the pieces it comes in: 0, the length in three bytes, the data */
function unsnap(src) {
  const r = new Bytes(src), len = r.num(); if (len > src.length * 64 + 64) throw bad(); // (it can't pack tighter than that)
  const out = new Uint8Array(len); let o = 0;
  while (r.p < src.length) {
    const tag = r.take(1)[0], kind = tag & 3; let n, back;
    if (!kind) { n = tag >> 2; if (n > 59) n = r.take(n - 59).reduceRight((a, x) => a * 256 + x, 0); const b = r.take(++n); if (o + n > len) throw bad(); out.set(b, o); o += n; continue; }
    if (kind === 1) { n = (tag >> 2 & 7) + 4; back = (tag >> 5) * 256 + r.take(1)[0]; } else { n = (tag >> 2) + 1; back = r.take(kind === 2 ? 2 : 4).reduceRight((a, x) => a * 256 + x, 0); }
    if (!back || back > o || o + n > len) throw bad();
    if (back >= n) out.copyWithin(o, o - back, o - back + n); else for (let i = 0; i < n; i++) out[o + i] = out[o + i - back];
    o += n;
  }
  if (o !== len) throw bad(); return out;
}
function unpack(b) {
  const L = []; let n = 0;
  for (let p = 0; p < b.length;) { if (b[p] !== 0 || p + 4 > b.length) throw bad(); const z = p + 4 + b[p + 1] + b[p + 2] * 256 + b[p + 3] * 65536; if (z > b.length) throw bad(); const x = unsnap(b.subarray(p + 4, z)); L.push(x); n += x.length; p = z; }
  const all = new Uint8Array(n); n = 0; for (const x of L) { all.set(x, n); n += x.length; } return all;
}
// the head of an object: its number, and what its messages are and how long
def('Head', 'identifier:1 message_infos:2:HeadInfo*'); def('HeadInfo', 'type:1 length:3');

/* cells of a table */
const DAY0 = Date.UTC(2001, 0, 1);
function decimal(v, p) { // 128 bits: sign, exponent of ten, digits
  let digits = v.getUint8(p + 14) & 1; for (let i = 13; i >= 0; i--) digits = digits * 256 + v.getUint8(p + i);
  const e = ((v.getUint8(p + 15) & 127) << 7 | v.getUint8(p + 14) >> 1) - 6176, x = +(e < 0 ? digits / 10 ** -e : digits * 10 ** e).toPrecision(15); return v.getUint8(p + 15) & 128 ? -x : x;
}
function lasts(s) { const R = []; for (const [n, u] of [[604800, 'w'], [86400, 'd'], [3600, 'h'], [60, 'm']]) { const q = Math.floor(s / n); if (q) R.push(q + u); s -= q * n; } if (s || !R.length) R.push(+s.toFixed(3) + 's'); return R.join(' '); }
const value = (type, num, when, string, rich) => type === 2 || type === 10 ? num : type === 3 ? string : type === 5 ? (when === null ? null : new Date(DAY0 + when * 1000)) : type === 6 ? !!num : type === 7 ? (num === null ? null : { seconds: num, toString: () => lasts(num) }) : type === 9 ? rich : null;
function oldCell(v, strings, riches) { // Keynote until 2018: numbers that aren't used here come before a cell's text or value
  const newer = v.getUint8(0) > 1, flags = v.getUint32(4, true), ids = (m) => { let n = 0; for (let x = flags & m; x; x &= x - 1) n += 4; return n; }; let p = (newer ? 12 : 8) + ids(newer ? 0xd8e : 0x18e), num = null, when = null, string = null, rich = null;
  if (flags & 0x200) { rich = riches.get(v.getUint32(p, true)) ?? null; p += 4; } p += ids(newer ? 0x3000 : 0x1000);
  if (flags & 0x10) { string = strings.get(v.getUint32(p, true)) ?? null; p += 4; } if (flags & 0x20) { num = v.getFloat64(p, true); p += 8; } if (flags & 0x40) when = v.getFloat64(p, true);
  return value(v.getUint8(v.getUint8(0) > 3 ? 1 : 2), num, when, string, rich);
}
// how a table shows a value: the format of its cell, or the usual way. What isn't known here is shown the usual way too
const DEFAULT = { format_type: 256, decimal_places: 253 }, MONEY = { USD: '$', EUR: '€', GBP: '£', JPY: '¥', CNY: 'CN¥', INR: '₹', AUD: 'A$', CAD: 'CA$', NZD: 'NZ$', HKD: 'HK$', KRW: '₩', ILS: '₪', BRL: 'R$', MXN: 'MX$', TWD: 'NT$', VND: '₫', PHP: '₱' };
const commas = (t) => t.replace(/^\d+/, (q) => q.replace(/\B(?=(\d{3})+$)/g, ','));
export function shown(v, f) {
  if (v === null || v === undefined) return ''; if (v === true) return 'TRUE'; if (v === false) return 'FALSE'; if (typeof v === 'string') return v;
  if (v && typeof v === 'object' && !(v instanceof Date)) return v.seconds !== undefined ? span(v.seconds, f) : String(v); if (v instanceof Date) return day(v, f && f.date_time_format || 'yyyy-MM-dd' + (v.getTime() % 864e5 ? ' HH:mm:ss' : ''));
  const g = f && f.custom_format && f.custom_format.default_format; if (g && g.custom_format_string) return custom(v * (g.scale_factor || 1), g.custom_format_string);
  if (f && f.format_type === 267) return '★'.repeat(Math.max(0, Math.min(5, Math.round(v)))); f = f && f.format_type >= 256 && f.format_type <= 269 ? f : DEFAULT; const t = f.format_type, neg = v < 0, n = Math.abs(t === 258 ? v * 100 : v), dp = f.decimal_places ?? 253, st = f.negative_style || 0;
  const plain = (x) => { if (dp < 100) return x.toFixed(dp); let s = String(+x.toPrecision(15)); if (/e/.test(s)) s = x.toFixed(x < 1 ? 20 : 0).replace(/0+$/, (q, i, w) => (w.includes('.') ? '' : q)); return s; }; let s;
  if (t === 262) s = fraction(n, f.fraction_accuracy || 0); else if (t === 259) { const [a, e] = n.toExponential(dp < 100 ? dp : undefined).split('e'); s = a + 'E' + (e[0] === '-' ? '-' : '+') + e.slice(1).padStart(2, '0'); }
  else if (t === 269) { const b = f.base || 10; s = Math.round(n); s = neg && !f.minus && /^(2|8|16)$/.test(b) ? (2n ** 32n - BigInt(s)).toString(b) : s.toString(b); s = s.toUpperCase().padStart(f.base_places || 0, '0'); return neg && (f.minus || !/^(2|8|16)$/.test(b)) ? '-' + s : s; }
  else { s = plain(n); if (f.thousands) s = commas(s); if (t === 258) s += '%'; } if (t === 257) { const m = MONEY[f.currency_code] || (f.currency_code || '') + '\u00a0'; if (f.accounting) return m + '\t' + (neg ? `(${s})` : v === 0 ? '-' : s); s = m + s; }
  return !neg || !/[1-9]/.test(s) ? s : st > 1 ? `(${s})` : st === 1 ? s : '-' + s;
}
function fraction(n, a) { // a: into so many parts, or up to one, two, three digits
  const w = Math.floor(n), r = n - w; let best = [0, 1]; const c = a > 4e9 ? 10 ** (4294967296 - a) - 1 : 0; if (c) { let e = Infinity; for (let d = 1; d <= c; d++) { const m = Math.round(r * d), x = Math.abs(r - m / d); if (x < e - 1e-12) { e = x; best = [m, d]; } } } else best = [Math.round(r * (a || 1)), a || 1];
  if (best[0] === best[1]) return String(w + 1); return !best[0] ? String(w) : (w ? w + ' ' : '') + best.join('/');
}
const UNITS = [[1, 604800, 'w', 'week'], [2, 86400, 'd', 'day'], [4, 3600, 'h', 'hour'], [8, 60, 'm', 'minute'], [16, 1, 's', 'second'], [32, .001, 'ms', 'millisecond']];
function span(sec, f) {
  if (!f || f.format_type !== 268) return lasts(sec); let U = UNITS.filter(([b]) => b >= (f.largest || 1) && b <= (f.smallest || 32)); const st = f.duration_style || 0; let r = Math.abs(Math.round(sec * 1000)) / 1000, P = [];
  if (f.automatic_units || !U.length) { let x = r; const Q = []; for (const u of UNITS) { const q = Math.floor(x / u[1] + 1e-9); x -= q * u[1]; Q.push(q); } let a = Q.findIndex((q) => q), z = Q.length - 1; if (a < 0) a = z = 4; else while (z > a && !Q[z]) z--; if (st === 0 && a > 1) { if (z < 4) z = Math.max(z, 3); a = Math.min(a, z === a ? Math.max(0, a - 1) : a); } U = UNITS.slice(a, z + 1); }
  U.forEach((u, i) => { const last = i === U.length - 1, q = last ? Math.round(r / u[1]) : Math.floor(r / u[1] + 1e-9); r -= q * u[1]; P.push(q); }); const m = sec < 0 ? '-' : '';
  if (st === 0) return m + P.map((q, i) => (i ? (U[i][0] === 32 ? '.' : ':') : '') + (i && U[i][0] >= 8 ? String(q).padStart(U[i][0] === 32 ? 3 : 2, '0') : q)).join(''); return m + P.map((q, i) => (st === 1 ? q + U[i][2] : `${q} ${U[i][3]}${q === 1 ? '' : 's'}`)).join(' ');
}
function day(d, f) { // dates are written with the letters of ICU
  const M = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'], D = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'], y = d.getUTCFullYear(), mo = d.getUTCMonth(), h = d.getUTCHours(), nth = Math.floor((Date.UTC(y, mo, d.getUTCDate()) - Date.UTC(y, 0, 1)) / 864e5), wd = d.getUTCDay();
  return f.replace(/'((?:[^']|'')*)'|([a-zA-Z])\2*/g, (t, q, c) => { if (q !== undefined) return q.replace(/''/g, "'") || "'"; const n = t.length, z = (v) => String(v).padStart(n, '0');
    switch (c) { case 'y': case 'Y': return n === 2 ? String(y % 100).padStart(2, '0') : z(y); case 'M': case 'L': return n > 4 ? M[mo][0] : n === 4 ? M[mo] : n === 3 ? M[mo].slice(0, 3) : z(mo + 1); case 'd': return z(d.getUTCDate()); case 'E': case 'c': case 'e': return n > 4 ? D[wd][0] : n === 4 ? D[wd] : D[wd].slice(0, 3); case 'H': return z(h); case 'k': return z(h || 24); case 'h': return z(h % 12 || 12); case 'K': return z(h % 12); case 'm': return z(d.getUTCMinutes()); case 's': return z(d.getUTCSeconds()); case 'S': return String(d.getUTCMilliseconds()).padStart(3, '0').slice(0, n).padEnd(n, '0'); case 'a': return h < 12 ? 'AM' : 'PM'; case 'G': return 'AD'; case 'Q': return z(Math.floor(mo / 3) + 1); case 'D': return z(nth + 1); case 'w': return z(Math.floor((nth + 7 - (wd + 6) % 7 + 6) / 7)); case 'W': return String(Math.ceil((d.getUTCDate() + new Date(Date.UTC(y, mo, 1)).getUTCDay()) / 7)); case 'F': return String(Math.floor((d.getUTCDate() - 1) / 7) + 1); default: return ''; } });
}
function custom(v, f) { const m = /[#0?][#0?,]*(?:\.[#0?]*)?/.exec(f.replace(/'[^']*'/g, (q) => '\u0001'.repeat(q.length))); if (!m) return f.replace(/'/g, ''); const [a, b = ''] = m[0].split('.'), n = Math.abs(/%/.test(f) ? v * 100 : v); let s = n.toFixed(b.length); const opt = /#*$/.exec(b)[0].length; if (opt) s = s.replace(new RegExp(`0{1,${opt}}$`), '').replace(/\.$/, ''); let [i, d] = s.split('.'); i = i.padStart((a.match(/0/g) || []).length, '0'); if (a.includes(',')) i = commas(i); return (v < 0 ? '-' : '') + f.slice(0, m.index).replace(/'/g, '') + i + (d ? '.' + d : '') + f.slice(m.index + m[0].length).replace(/'/g, ''); }
function cell(b, strings, riches, look) {
  if (b.length < 12) return null; const v = new DataView(b.buffer, b.byteOffset, b.length); if (b[0] < 5) return oldCell(v, strings, riches); if (b[0] > 5) return null;
  const flags = v.getUint32(8, true); let p = 12, num = null, when = null, string = null, rich = null;
  if (flags & 1) { num = decimal(v, p); p += 16; } if (flags & 2) { num = v.getFloat64(p, true); p += 8; } if (flags & 4) { when = v.getFloat64(p, true); p += 8; }
  if (flags & 8) { string = strings.get(v.getUint32(p, true)) ?? null; p += 4; } if (flags & 16) { rich = riches.get(v.getUint32(p, true)) ?? null; p += 4; }
  // what follows are numbers of its style, the style of its text and its format, one for each kind of value
  for (const [bit, key] of [[32, 'cell'], [64, 'text'], [128], [256], [512], [1024], [2048], [4096], [8192, 'n'], [16384, 'money'], [32768, 'date'], [65536, 'span'], [131072], [262144]]) if (flags & bit) { if (p + 4 > b.length) break; if (key) look[key] = v.getUint32(p, true); p += 4; }
  return value(b[1], num, when, string, rich);
}

// files: the parts of the .key file by name, bytes: gives the contents of one
export async function openKeynote(files, bytes) {
  if (files.has('.iwph') || files.has('.iwpv2')) throw new Error('this Keynote file has a password. Save a copy without one');
  const at = new Map(), made = new Map();
  for (const [name, f] of files) {
    if (!/^Index\/.*\.iwa$/.test(name)) continue; const r = new Bytes(unpack(await bytes(f)));
    while (r.p < r.b.length) { const h = message(r.take(r.num()), 'Head'); h.message_infos.forEach((m, i) => { const b = r.take(m.length || 0); if (!i) at.set(h.identifier, { type: m.type, b }); }); } // (what follows the first only repeats changes, for older versions)
  }
  if (!at.size) throw new Error('this isn\'t a Keynote file from Keynote 2013 or later');
  const typeOf = (id) => { const x = at.get(id); return x ? TYPES[x.type] || 'type ' + x.type : ''; };
  const get = (ref) => { const id = ref && ref.identifier; if (!at.has(id)) return null; if (!made.has(id)) { const t = typeOf(id); made.set(id, S[t] ? message(at.get(id).b, t) : null); } return made.get(id); };
  const only = (t) => { for (const id of at.keys()) if (typeOf(id) === t) return get({ identifier: id }); return null; };
  const doc = only('Document'), show = doc && get(doc.show); if (!show || !show.size) throw bad();
  // slides, in order. Older files have a tree of them
  const slides = [], seen = new Set(), tree = show.slideTree || {};
  const walk = (ref) => { const id = ref && ref.identifier, n = get(ref); if (!n || seen.has(id)) return; seen.add(id); const slide = get(n.slide); if (slide) slides.push({ slide, skipped: !!n.isSkipped, transition: transition(slide) }); for (const c of n.children || NONE) walk(c); };
  function transition(s) {
    const a = s.transition && s.transition.attributes, e = a && a.animationAttributes || {}, effect = (e.effect || a && a.database_effect || '').replace(/^none$/, ''); if (!a) return null; // (a slide without a transition can go on by itself too)
    return { effect, duration: e.duration ?? a.database_duration, direction: e.direction ?? a.database_direction, automatic: !!(e.is_automatic ?? a.database_is_automatic), delay: e.delay ?? a.database_delay ?? 0 };
  }
  for (const r of tree.slides || NONE) walk(r); if (!slides.length) walk(tree.rootSlideNode);

  function list(ref, f) { const l = get(ref), m = new Map(); if (l) for (const e of [...l.entries, ...(l.segments || NONE).flatMap((s) => { const q = get(s); return q ? q.entries : NONE; })]) m.set(e.key, f(e)); return m; }
  const sizes = (refs, n, normal) => { const R = new Array(n).fill(normal || 0); for (const ref of refs) { const b = get(ref); for (const h of b ? b.headers : NONE) if (h.index < n && h.size > 0) R[h.index] = h.size; } return R; };
  // a table: {model, rows: the values, rowHeights, columnWidths, …}
  function table(info) {
    const model = get(info.tableModel); if (!model) return null; const store = model.base_data_store || {}, R = model.number_of_rows || 0, C = model.number_of_columns || 0; if (R * C > 1e6) throw new Error('this table is too large');
    const rows = Array.from({ length: R }, () => new Array(C).fill(null)), strings = list(store.stringTable, (e) => e.string), riches = list(store.rich_text_table, (e) => { const p = get(e.rich_text_payload), t = p && get(p.storage); return t ? { storage: t, toString: () => t.text.join('') } : null; }), styles = list(store.styleTable, (e) => e.reference), formats = list(store.format_table, (e) => e.format), looks = rows.map(() => []);
    const T = store.tiles || {};
    for (const t of T.tiles || NONE) { const tile = get(t.tile); for (const w of tile ? tile.rowInfos : NONE) {
      const row = rows[(t.tileid || 0) * (T.tile_size || 256) + (w.tile_row_index || 0)], b = w.cells || w.old_cells, o = w.cells ? w.offsets : w.old_offsets; if (!row || !b || !o) continue;
      const v = new DataView(o.buffer, o.byteOffset, o.length), wide = w.cells && (w.has_wide_offsets || tile.should_use_wide_rows) ? 4 : 1;
      for (let c = 0; c < C && c * 2 + 1 < o.length; c++) { const p = v.getInt16(c * 2, true); if (p >= 0) { const k = {}, q = row[c] = cell(b.subarray(p * wide), strings, riches, k), id = q instanceof Date ? k.date : q && q.seconds !== undefined ? k.span : k.money ?? k.n; looks[(t.tileid || 0) * (T.tile_size || 256) + (w.tile_row_index || 0)][c] = { cell: styles.get(k.cell), text: styles.get(k.text), format: formats.get(id) }; } }
    } }
    // cells that are one: [row, column, rows, columns]. Kept as a formula for each, in older files as a list
    const merges = [], add = (r, c, n, m) => { if (r >= 0 && c >= 0 && r + n <= R && c + m <= C && n * m > 1) merges.push([r, c, n, m]); };
    for (const f of model.merge_owner && model.merge_owner.formula_store ? model.merge_owner.formula_store.formulas : NONE) { const L = f.formula && f.formula.nodes ? f.formula.nodes.node : NONE, [a, b] = L.filter((n) => n.column && n.row && n.column.absolute && n.row.absolute).map((n) => [(n.row.at || 0) / 2, (n.column.at || 0) / 2]); if (a && b) add(a[0], a[1], b[0] - a[0] + 1, b[1] - a[1] + 1); // (its corners; or a range)
      for (const n of L) { const t = n.tract; if (!t) continue; const side = (abs, rel, host) => (abs[0] ? [abs[0].begin || 0, abs[0].end ?? (abs[0].begin || 0)] : rel[0] ? [host + (rel[0].begin || 0), host + (rel[0].end ?? (rel[0].begin || 0))] : [host, host]), [r0, r1] = side(t.absolute_row, t.relative_row, f.formula.host_row || 0), [c0, c1] = side(t.absolute_column, t.relative_column, f.formula.host_column || 0); add(r0, c0, r1 - r0 + 1, c1 - c0 + 1); } }
    if (!merges.length) { const m = get(store.merge_region_map); for (const q of m ? m.cell_range : NONE) { const o = q.origin && q.origin.packed || 0, z = q.size && q.size.packed || 0; add(o & 0xffff, o >>> 16, z & 0xffff, z >>> 16); } }
    // lines that were drawn round single cells: edges[side][row][column]
    const edges = {}, sc = get(model.stroke_sidecar); if (sc) for (const side of ['left', 'right', 'top', 'bottom']) { const E = edges[side] = rows.map(() => []), up = /left|right/.test(side); for (const ref of sc[side]) { const l = get(ref); if (l) for (const q of [...l.runs].sort((a, b) => (a.order || 0) - (b.order || 0))) for (let i = Math.max(0, q.origin || 0); i < (q.origin || 0) + Math.min(q.length || 0, 1e6); i++) { const r = up ? i : l.index || 0, c = up ? l.index || 0 : i; if (r < R && c < C) E[r][c] = q.stroke; } } }
    return { model, rows, looks, merges, edges, rowHeights: sizes(store.rowHeaders ? store.rowHeaders.buckets : NONE, R, model.default_row_height), columnWidths: sizes([store.columnHeaders], C, model.default_column_width),
      headerRows: model.number_of_header_rows || 0, headerColumns: model.number_of_header_columns || 0, footerRows: model.number_of_footer_rows || 0 };
  }
  // a chart: {chart, type, legend, series:[{name, values}], categories}
  function chart(info) {
    const c = info.chart, g = c && c.grid; if (!g) return null; const byColumn = c.series_direction === 2, look = get(c.chart_non_style);
    const D = g.grid_row.map((r) => r.value.map((v) => v.numeric_value ?? v.duration_value ?? v.date_value ?? v.date_value_1_0 ?? null)), names = byColumn ? g.column_name : g.row_name;
    return { chart: c, type: CHARTS[c.chart_type] || 'column', legend: !(look && look.current && look.current.showlegend === false), categories: byColumn ? g.row_name : g.column_name, series: names.map((name, i) => ({ name, values: byColumn ? D.map((r) => r[i] ?? null) : D[i] || [] })) };
  }
  const meta = only('PackageMetadata');
  return { show, size: show.size, slides, datas: meta ? meta.datas : [], get, typeOf, table, chart };
}
