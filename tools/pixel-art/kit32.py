"""Tiny drawing kit: shapes -> letter grid, with automatic ink lines and shading. 32x32 by default;
`canvas(w, h)` changes the size (icons, shields). Coordinates are in pixels, continuous
(pixel x covers x..x+1)."""
import numpy as np
from PIL import Image, ImageDraw
Z = 8
SIZE = [32, 32]  # width, height

def canvas(w=32, h=32): SIZE[:] = [w, h]
RAMP = {  # material: (light, main, dark)
 'suit': 'LSs', 'skin': 'akh', 'white': 'WWw', 'gold': 'FYy', 'brown': 'xBb', 'metal': 'VMm', 'green': 'iGg',
 'troll': 'jTt', 'purple': 'lPp', 'dark': 'fDd', 'stone': 'INn', 'teal': 'uQq', 'bone': 'HEe', 'fur': 'zCc',
 'fire': 'FOR', 'red': 'ORr', 'ink': 'KKK', 'flame': 'FFO', 'hair': 'Bbb', 'sdark': 'Sss', 'slight': 'WLS', 'straw': 'FYy'}
EXTRA = {'a': '#ffe2c4', 'x': '#b27c46', 'V': '#f4f8fc', 'i': '#b8de6c', 'j': '#b4c08e', 'l': '#a685d8', 'f': '#5e5476',
         'I': '#cdc8ba', 'u': '#7bd3ca', 'H': '#fbf5df', 'z': '#e9c08a', 'r': '#9c2417'}

def _img(): 
    im = Image.new('L', (SIZE[0]*Z, SIZE[1]*Z)); return im, ImageDraw.Draw(im)
def _mask(im): return np.asarray(im.resize(tuple(SIZE), Image.BOX)) > 127
def el(cx, cy, rx, ry):
    im, d = _img(); d.ellipse([(cx-rx)*Z, (cy-ry)*Z, (cx+rx)*Z-1, (cy+ry)*Z-1], fill=255); return _mask(im)
def po(*p):
    im, d = _img(); d.polygon([(x*Z, y*Z) for x, y in p], fill=255); return _mask(im)
def re(x0, y0, x1, y1):
    m = np.zeros((SIZE[1], SIZE[0]), bool); m[y0:y1, x0:x1] = True; return m
def ln(w, *p):
    im, d = _img(); q = [(x*Z, y*Z) for x, y in p]; d.line(q, fill=255, width=int(w*Z))
    for x, y in q: d.ellipse([x-w*Z/2, y-w*Z/2, x+w*Z/2-1, y+w*Z/2-1], fill=255)
    return _mask(im)
def cv(w, *p, w2=None, n=28):
    """Smooth curve through points (Catmull-Rom), width w tapering to w2."""
    w2 = w if w2 is None else w2; P = [np.array(q, float) for q in p]; P = [2*P[0]-P[1]]+P+[2*P[-1]-P[-2]]
    im, d = _img(); S = len(P)-3
    for s in range(S):
        a, b, c, e = P[s:s+4]
        for k in range(n+1):
            t = k/n; q = .5*(2*b+(c-a)*t+(2*a-5*b+4*c-e)*t*t+(3*b-a-3*c+e)*t**3); r = (w+(w2-w)*(s+t)/S)/2
            d.ellipse([(q[0]-r)*Z, (q[1]-r)*Z, (q[0]+r)*Z-1, (q[1]+r)*Z-1], fill=255)
    return _mask(im)
def mir(m): return m | m[:, ::-1]
def sh(m, dx, dy):
    o = np.zeros_like(m); H, W = m.shape
    o[max(0,dy):H+min(0,dy), max(0,dx):W+min(0,dx)] = m[max(0,-dy):H+min(0,-dy), max(0,-dx):W+min(0,-dx)]; return o
def ring(m): return (sh(m,1,0)|sh(m,-1,0)|sh(m,0,1)|sh(m,0,-1)) & ~m

class Art:
    def __init__(s): s.g = np.full((SIZE[1], SIZE[0]), '.', dtype='<U1')
    def p(s, m, mat, ink=True, light=1, dark=2, clip=None):
        """Paint a part: ink line around it, lit from the top left, shaded bottom right."""
        if clip is not None: m = m & clip
        if ink: s.g[ring(m)] = 'K'
        L, M, D = RAMP[mat] if mat in RAMP else (mat,)*3
        s.g[m] = M
        if dark: s.g[m & ~(sh(m, -1, -dark) & sh(m, -dark, 0))] = D
        if light: s.g[m & ~sh(m, light, light) & sh(m, -1, -1)] = L
        return m
    def f(s, m, ch, on=None):
        """Flat colour, no ink; only over letters in `on` when given."""
        if on: m = m & np.isin(s.g, list(on))
        s.g[m] = ch
    def t(s, x, y, *rows):
        """Stamp letters ('.' = leave)."""
        for j, r in enumerate(rows):
            for i, c in enumerate(r):
                if c != '.' and 0 <= x+i < SIZE[0] and 0 <= y+j < SIZE[1]: s.g[y+j, x+i] = c
    def eyes(s, x1, x2, y, ch='K', glint='W'):
        for x in (x1, x2): s.t(x, y, glint+ch, ch+ch)
    def rows(s): return [''.join(r) for r in s.g]
