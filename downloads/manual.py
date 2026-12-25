#!/usr/bin/env python3
"""Writes the customer manual from the README: everything a user needs, without the parts about tests and building.
Usage: downloads/manual.py <file to write>"""
import os, re, sys
root = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
s = open(os.path.join(root, 'README.md'), encoding='utf8').read()
def one(a, b):
    global s
    assert s.count(a) == 1, 'the README changed, look at downloads/manual.py: ' + a.strip()[:60]
    s = s.replace(a, b)
one('\n## Tests\n', '\n\0'); s = s.split('\0')[0].rstrip().removesuffix('---').rstrip() + '\n'
one('# StageWall Production\n', '# StageWall manual\n')
s, n = re.subn(r'^- \*\*Newest build:\*\*.*\n', '', s, flags=re.M); assert n == 1, 'Newest build line'
# contents, with the same anchors GitHub makes
def anchor(t): return re.sub(r'[^\w\- ]', '', t.lower()).replace(' ', '-')
heads = re.findall(r'^(##|###) (.+)$', s, flags=re.M)
toc = '\n'.join(('' if h == '##' else '  ') + f'- [{t}](#{anchor(t)})' for h, t in heads)
i = s.index('\n---\n'); s = s[:i] + '\n## Contents\n\n' + toc + '\n' + s[i:]
for bad in ('SIGNING.md', 'TESTING.md', 'DOWNLOADS_TOKEN', 'StageWall-Production-Display-App', '.github/'):
    assert bad not in s, 'not for customers: ' + bad
for a in re.findall(r'\]\(#([^)]+)\)', s): assert a in [anchor(t) for _, t in heads], 'link to nowhere: ' + a
open(sys.argv[1], 'w', encoding='utf8').write(s)
