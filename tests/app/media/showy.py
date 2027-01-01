# showy.py OUT: a bounce as PowerPoint wraps it, a font inside the file, and its special transitions, for tests/app/pptshow.test.js
import sys, os, zipfile, tempfile, re, struct
here = os.path.dirname(os.path.abspath(__file__)); src = open(os.path.join(here, 'effects.py')).read().split('\nS = {')[0]
argv, sys.argv = sys.argv, [sys.argv[0], tempfile.mktemp()]; exec(src, globals()); o.close(); os.remove(sys.argv[1])
MC = 'xmlns:mc="http://schemas.openxmlformats.org/markup-compatibility/2006"'; P15 = 'http://schemas.microsoft.com/office/powerpoint/2012/main'
def text(i, y, font): return sp(i, f'T{i}', .5, y, .45, .2, '', 'MMMM').replace('<a:rPr sz="2800"/>', f'<a:rPr sz="2800"><a:solidFill><a:srgbClr val="000000"/></a:solidFill><a:latin typeface="{font}"/></a:rPr>')
def move(b): return timing([(0, [(0, [eff('path', 35, 'clickEffect', f'<p:animMotion origin="layout" path="M 0 0 L 0.5 0 E" pathEditMode="relative" ptsTypes="AA"{b}>{beh(10, 1000, "ppt_x")}</p:animMotion>')])])])
t1 = f'<mc:AlternateContent {MC}><mc:Choice xmlns:p14="{p14}" Requires="p14">{move(chr(32) + "p14:bounceEnd=" + chr(34) + "50000" + chr(34))}</mc:Choice><mc:Fallback>{move("")}</mc:Fallback></mc:AlternateContent>'
pre = lambda x: tr(x, 2000, ns='p15').replace('<mc:Choice ', f'<mc:Choice xmlns:p15="{P15}" ')
S = {1: ('FFFFFF', sp(10, 'B', .05, .1, .1, .2, 'FF0000') + text(11, .1, 'Zz Inside') + text(12, .5, 'Zz Missing'), t1),
     2: ('0000FF', '', pre('<p15:prstTrans prst="curtains"/>')),
     3: ('00FF00', sp(30, 'B', .4, .4, .2, .2, 'FF0000'), tr('<p14:pan dir="l"/>', 2000)),
     4: ('0000FF', '', pre('<p15:prstTrans prst="airplane" invX="1"/>'))}
f0 = open(os.path.join(here, '../../../LEDVisualizer/Web/vendor/pdf/standard_fonts/LiberationSans-Bold.ttf'), 'rb').read()
font = struct.pack('<IIII', 82 + len(f0), len(f0), 0x20001, 0x10000000) + bytes(18) + struct.pack('<H', 0x504c) + bytes(46) + bytes(c ^ 0x50 for c in f0)
out = zipfile.ZipFile(argv[1], 'w', zipfile.ZIP_DEFLATED)
for f in z.namelist():
    b = z.read(f); m = re.match(r'ppt/slides/slide(\d)\.xml$', f); k = int(m.group(1)) if m else 0
    if k in S:
        s = re.sub(r'<p:sp>.*</p:sp>|<p:transition[^>]*/>|<p:transition.*?</p:transition>|<p:timing>.*?</p:timing>', '', b.decode(), flags=re.S).replace('</p:spTree>', S[k][1] + '</p:spTree>')
        b = re.sub(r'<p:bg>.*?</p:bg>', f'<p:bg><p:bgPr><a:solidFill><a:srgbClr val="{S[k][0]}"/></a:solidFill><a:effectLst/></p:bgPr></p:bg>', s, flags=re.S).replace('</p:sld>', S[k][2] + '</p:sld>').encode()
    if f == 'ppt/presentation.xml': b = re.sub(rb'(<p:notesSz[^>]*/>)', rb'\1<p:embeddedFontLst><p:embeddedFont><p:font typeface="Zz Inside"/><p:regular r:id="rF"/></p:embeddedFont></p:embeddedFontLst>', b)
    if f == 'ppt/_rels/presentation.xml.rels': b = b.replace(b'</Relationships>', b'<Relationship Id="rF" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/font" Target="fonts/font1.fntdata"/></Relationships>')
    if f == '[Content_Types].xml': b = b.replace(b'<Default ', b'<Default Extension="fntdata" ContentType="application/x-fontdata"/><Default ', 1)
    out.writestr(f, b)
out.writestr('ppt/fonts/font1.fntdata', font); out.close()
