"""Drawing kit for the card illustrations.

Shapes (masks) are painted as volumes: every part gets five tones of its material from a light at the
top left, a contour in the material's own darkest tone where it overlaps something, and the finished
figure gets one ink outline.

Coordinates are units: 0..32 is the width of a card. A unit is 1.5 pixels (a card is 48 pixels wide), and the
canvas goes on for M units past the card's left, top and right edge: what is drawn there is hidden in the
card and shows when the character leaps out of it."""
import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage as nd

Z, S, M = 6, 1.5, 14           # supersampling, pixels per unit, margin in units
W, H = int((32+2*M)*S), int((34+M)*S)
def px(v): return int(np.floor((v+M)*S+1e-6))
def mix(a, b, t):
    p = [int(a[i:i+2], 16) for i in (1, 3, 5)]; q = [int(b[i:i+2], 16) for i in (1, 3, 5)]
    return '#%02x%02x%02x' % tuple(round(x+(y-x)*t) for x, y in zip(p, q))
SUIT_LETTERS = 'αβγδεζηθικλμν'
def suit_tones(main, dark, light, tint):
    """The suit's letters: 0-4 figure tones (deep .. highlight), 5-6 pale glow, 7-12 the 'air' of the scenes
    (night .. haze). Same maths as suitTones() in apps/web/src/art/cardart.ts."""
    return dict(zip(SUIT_LETTERS, (
        mix(dark, '#140c22', .5), dark, main, mix(main, light, .55), mix(light, '#ffffff', .25), mix(tint, main, .22), mix(tint, main, .42),
        mix(dark, '#0c0818', .72), mix(dark, '#120c20', .42), mix(dark, main, .3), mix(main, tint, .28), mix(main, tint, .58), mix(main, tint, .84))))
RAMPS = {  # deep, shade, main, light, highlight: hues drift from cool shadows to warm lights
 'skin':   ('#6b3436', '#b26a4c', '#e09e72', '#f5c99c', '#ffe9cc'),
 'bone':   ('#4b4254', '#8b8077', '#c8bb9b', '#eadec0', '#fffaea'),
 'steel':  ('#2a3042', '#55617a', '#8d9ab0', '#c3cedc', '#f7fbff'),
 'gold':   ('#5e3014', '#a3621b', '#dc9b2a', '#f8d050', '#fff2b0'),
 'brown':  ('#2d1a1e', '#553126', '#825034', '#b07946', '#dbac72'),
 'white':  ('#4d4a68', '#8d8cab', '#c4c4d8', '#eaeaf3', '#ffffff'),
 'green':  ('#1b3826', '#38692d', '#64a035', '#9dcd4b', '#d8f18c'),
 'troll':  ('#253233', '#42574c', '#6a8063', '#96a97c', '#c7d1a1'),
 'purple': ('#241540', '#442b74', '#6c47a9', '#9b73d5', '#cfb3f3'),
 'dark':   ('#120e1c', '#241e34', '#3b3252', '#594e77', '#867ba6'),
 'stone':  ('#2d2c38', '#53515e', '#7e7b84', '#aaa7a5', '#d8d4c8'),
 'teal':   ('#0f3340', '#1b5e66', '#2f918b', '#60c4ac', '#b7eed1'),
 'fur':    ('#4a291d', '#87512a', '#bc7e40', '#e4b066', '#fadd9e'),
 'fire':   ('#7a1522', '#c5301f', '#f1701f', '#fcb935', '#fff3a6'),
 'red':    ('#480f1f', '#8a1c27', '#c83930', '#ec6f4f', '#ffb28d'),
 'water':  ('#17304f', '#245a85', '#3c8cb4', '#7ec5d6', '#dbf4f3'),
 'copper': ('#46191a', '#88382a', '#c2623c', '#e9995f', '#ffd6a6'),
 'iron':   ('#15161d', '#2b2e3a', '#474c5c', '#70778a', '#aab2c2'),
 'glow':   ('#1d5a56', '#2f9c86', '#6fe0b0', '#c4ffd8', '#ffffff'),
 'arc':    ('#2a3a86', '#3f7be0', '#62c0f5', '#b0efff', '#ffffff'),
}
INK = 'K'; INK_HEX = '#1d1622'
POOL = iter(chr(c) for c in range(0xC0, 0x2B0) if chr(c).isalpha())
LET, PAL = {('ink', t): INK for t in range(5)}, {INK: INK_HEX}
for r, cols in RAMPS.items():
    for t, h in enumerate(cols):
        ch = next(POOL); LET[r, t] = ch; PAL[ch] = h
for t in range(7): LET['suit', t] = SUIT_LETTERS[t]
for t in range(6): LET['air', t] = SUIT_LETTERS[7+t]
TONE = {v: k for k, v in LET.items() if k[0] != 'ink'}
# letters for stamping small details: (material, tone)
ST = {'K': ('ink', 0), 'W': ('white', 4), 'w': ('white', 2), 'V': ('white', 3), 'v': ('white', 1), 'S': ('suit', 2), 's': ('suit', 1), 'L': ('suit', 4), 'l': ('suit', 3), 'z': ('suit', 0),
      'Y': ('gold', 3), 'y': ('gold', 1), 'g': ('gold', 2), 'G': ('gold', 4), 'F': ('fire', 4), 'O': ('fire', 2), 'o': ('fire', 3), 'R': ('red', 2), 'r': ('red', 1), 'q': ('red', 0), 'p': ('red', 3),
      'h': ('skin', 1), 'k': ('skin', 2), 'j': ('skin', 3), 'a': ('skin', 4), 'H': ('skin', 0), 'E': ('bone', 4), 'e': ('bone', 2), 'x': ('bone', 1), 'M': ('steel', 4), 'm': ('steel', 2), 'n': ('steel', 1),
      'B': ('brown', 2), 'b': ('brown', 1), 'c': ('brown', 0), 'D': ('dark', 2), 'd': ('dark', 1), 'f': ('dark', 3), 'T': ('green', 4), 't': ('green', 2), 'U': ('green', 1), 'A': ('arc', 3), 'i': ('arc', 2), 'I': ('arc', 1), 'u': ('teal', 3), 'P': ('purple', 3)}

def ramp(name, *tones):
    """Another material, of five colours from deep to highlight (figures.py, places.py)."""
    RAMPS[name] = tones
    for t, h in enumerate(tones): ch = next(POOL); LET[name, t] = ch; PAL[ch] = h; TONE[ch] = (name, t)

def _img(): im = Image.new('L', (W*Z, H*Z)); return im, ImageDraw.Draw(im)
def _m(im): return np.asarray(im.resize((W, H), Image.BOX)) > 127
def _q(x, y): return (x+M)*S*Z, (y+M)*S*Z
def el(cx, cy, rx, ry, a=0):
    y, x = (np.mgrid[0:H*4, 0:W*4]/4+.125)/S-M; t = np.radians(a); u = (x-cx)*np.cos(t)+(y-cy)*np.sin(t); v = -(x-cx)*np.sin(t)+(y-cy)*np.cos(t)
    return ((u/rx)**2+(v/ry)**2 <= 1).reshape(H, 4, W, 4).mean((1, 3)) > .5
def po(*p): im, d = _img(); d.polygon([_q(x, y) for x, y in p], fill=255); return _m(im)
def re(x0, y0, x1, y1):
    """Rectangle; an edge on the card's border (0 or 32) goes on to the end of the canvas."""
    m = np.zeros((H, W), bool); m[0 if y0 <= 0 else px(y0):H if y1 >= 32 else px(y1), 0 if x0 <= 0 else px(x0):W if x1 >= 32 else px(x1)] = True; return m
def _path(P, w, w2):
    im, d = _img(); n = len(P)
    for i, q in enumerate(P):
        r = (w+(w2-w)*i/max(1, n-1))/2*S*Z; x, y = _q(*q); d.ellipse([x-r, y-r, x+r-1, y+r-1], fill=255)
    return _m(im)
def ln(w, *p, w2=None):
    P = [np.array(a)+(np.array(b)-np.array(a))*t for a, b in zip(p, p[1:]) for t in np.linspace(0, 1, 60)]
    return _path(P, w, w if w2 is None else w2)
def spline(p, n=40):
    P = [np.array(q, float) for q in p]; P = [2*P[0]-P[1]]+P+[2*P[-1]-P[-2]]; out = []
    for s in range(len(P)-3):
        a, b, c, e = P[s:s+4]
        out += [.5*(2*b+(c-a)*t+(2*a-5*b+4*c-e)*t*t+(3*b-a-3*c+e)*t**3) for t in np.linspace(0, 1, n)]
    return out
def cv(w, *p, w2=None): return _path(spline(p), w, w if w2 is None else w2)
def bl(*p):
    """A smooth closed blob through the points."""
    P = list(p); q = spline([P[-1]]+P+P[:2])[40:-40]; im, d = _img(); d.polygon([_q(x, y) for x, y in q], fill=255); return _m(im)
def sh(m, dx, dy): return nd.shift(m.astype(int), (round(dy*S), round(dx*S)), order=0, cval=0) > 0
def ring(m): return nd.binary_dilation(m) & ~m
def mir(m, ax=16): return m | flip(m, ax)
def flip(m, ax=16):
    o = np.zeros_like(m); c = round(2*(ax+M)*S)-1
    for x in range(W):
        if 0 <= c-x < W: o[:, x] = m[:, c-x]
    return o

def wave(y, f, p=0, amp=1.1):
    """Everything below a wavy line at height y."""
    m = np.zeros((H, W), bool)
    for i in range(W): m[px(y+amp*np.sin((i/S-M)*f+p)):, i] = True
    return m

def gear(cx, cy, r, n=8, a=0, tooth=1.3, hole=0):
    """A cogwheel with n teeth, turned by a degrees."""
    q = []
    for i in range(n):
        for d, rr in ((-.27, r-tooth), (-.2, r), (.2, r), (.27, r-tooth)):
            t = np.radians(a)+(i+d)*2*np.pi/n; q.append((cx+rr*np.cos(t), cy+rr*np.sin(t)))
    m = po(*q); return m & ~el(cx, cy, hole, hole) if hole else m
def dots(*c, r=.75):
    m = np.zeros((H, W), bool)
    for x, y in c: m |= el(x, y, r, r)
    return m
class Art:
    """A character as a puppet: parts drawn one over the other, each with a joint it turns around."""
    def __init__(s): s.parts = {}
    def part(s, name, x=None, y=None, on='body', tip=None, alt=False):
        """What follows is drawn on this part. New: jointed at (x, y) to the part `on`; `tip`: the far end, for parts
        that bend (a neck, a tail, hair); `alt`: only shown when a move turns it on (an open mouth, a drawn fan).
        A known name goes on with that part."""
        if name not in s.parts: s.parts[name] = dict(name=name, x=x, y=y, on=on if name != "body" else "", tip=tip, alt=alt, g=np.full((H, W), '.', '<U1'), glow=np.zeros((H, W), bool), bg=np.zeros((H, W), bool))
        q = s.parts[name]; s.g, s.glow, s.bg = q['g'], q['glow'], q['bg']
    def p(s, m, mat, d=3, k=2.2, b=0, line=True, lo=0, hi=4, clip=None, L=(-.62, -.78)):
        """Paint a volume. d: how deep the edge rounds off (px); k: contrast; b: brighter (+) or darker (-); line: contour over what is behind."""
        if clip is not None: m = m & clip
        if not m.any(): return m
        pad = np.pad(m, 6); h = np.minimum(nd.distance_transform_edt(pad), d*1.35); h = nd.gaussian_filter(h, 1)
        gy, gx = np.gradient(h); nx, ny = -gx, -gy; ln_ = np.sqrt(nx**2+ny**2+.55); v = (nx*L[0]+ny*L[1])/ln_
        t = np.clip(np.round(2.15+b+k*v[6:-6, 6:-6]), max(1, lo), hi).astype(int)
        if line: s.g[ring(m) & (s.g != '.') & ~s.bg] = LET[mat, 0]
        for c in range(5): s.g[m & (t == c)] = LET[mat, c]
        s.glow &= ~m; s.bg &= ~m
        return m
    def f(s, m, mat, tone, on=None, glow=False):
        """Flat colour; `on`: only over these materials."""
        if on: m = m & np.vectorize(lambda c: TONE.get(c, ('',))[0] in on)(s.g)
        s.g[m] = LET[mat, tone]
        if glow: s.glow |= m
        else: s.glow &= ~m
        s.bg &= ~m
    def dk(s, m, by=1, on=None):
        """Darken (by > 0) or lighten what is there by some tones: folds, cast shadows, rim light."""
        for y, x in zip(*np.nonzero(m)):
            r = TONE.get(s.g[y, x])
            if r and r[1] < 5 and (not on or r[0] in on): s.g[y, x] = LET[r[0], min(4, max(0, r[1]-by))]
    def t(s, x, y, *rows, glow=False):
        for j, r in enumerate(rows):
            for i, c in enumerate(r):
                if c in '. ': continue
                q = np.s_[max(0, px(y+j)):px(y+j+1), max(0, px(x+i)):px(x+i+1)]; s.g[q] = LET[ST[c]]; s.glow[q] = glow; s.bg[q] = False
    def rows(s):
        """The current grid, with its ink outline."""
        solid = (s.g != '.') & ~s.glow & ~s.bg; free = (s.g == '.') | s.bg
        s.g[ring(solid) & free] = INK
        return [''.join(r) for r in s.g]
    def out(s):
        """The finished parts, cut to size: (x0, y0) is where a part's rows start on the canvas."""
        res = []
        for n, q in s.parts.items():
            s.part(n); g = np.array([list(r) for r in s.rows()]); ys, xs = np.nonzero(g != '.')
            if not len(ys): raise ValueError(f'empty part {n}')
            y0, y1, x0, x1 = ys.min(), ys.max()+1, xs.min(), xs.max()+1
            res.append(dict(name=n, x=q['x'], y=q['y'], on=q['on'], tip=q['tip'], alt=q['alt'], x0=int(x0), y0=int(y0), rows=[''.join(r) for r in g[y0:y1, x0:x1]]))
        return res
FIG, FN = {}, {}  # FN: how a character is drawn, for figures that begin with it (figures.py)
def fig(k, name):
    """Registers a character: FIG[k] = (name, parts), back to front."""
    def w(fn): a = Art(); fn(a); FIG[k] = (name, a.out()); FN[k] = fn; return fn
    return w
