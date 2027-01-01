"""The pictures of the Old Kingdom's story (places_kit.py). What happens there: packages/game-engine/src/tale.ts.

Every picture has a light, a mood and a palette of its own (its `ramp`s stand above it), so that turning the pages is a journey:
an evening in autumn, a pale morning in the quarry, wind and noon in the hills, roses, the green bog, dusk at the crossroads, fire,
the black lake, a cold dawn on the bridge, ... and one lamp in the last tower."""
import characters, kit
from kit import INK, LET, TONE, ramp, ring
from scenes import *
from scenes import BAYER
from places_kit import gallery
PLACE, place = gallery(); W, H = 136, 96

ramp('umber', '#1c1220', '#38202a', '#653a2e', '#a5683c', '#e8ae62')

# ---- tools ----
T = lambda mat, *t: [(mat, q) for q in t]
YY, XX = np.mgrid[0:H, 0:W]; DITHER = np.tile(BAYER, (H//4, W//4))
def under(m, dy=1): return kit.nd.shift(m.astype(int), (dy, 0), order=0).astype(bool)
def grade(s, tones, y0=0, y1=H, mask=None, soft=.45):
    """Bands of colour from y0 to y1, dithered only where two of them meet: calmer than `sky`, and shorter in the file."""
    v = np.clip((YY-y0)/(y1-y0), 0, .999)*(len(tones)-1); i = v.astype(int); f = np.clip((v-i-.5)/soft+.5, 0, 1); i = i+(f > DITHER*.94+.03)
    for k, q in enumerate(tones): m = i == k; s.f(m if mask is None else m & mask, *q)
def light(s, x, y, r, by=1, sq=1., on=None, mask=None):
    """Light that falls on what is there: some tones brighter, with a dithered edge."""
    d = np.hypot(XX+.5-x, (YY+.5-y)/sq)/r; m = d < .78+.22*DITHER
    s.dk(m if mask is None else m & mask, -by, on)
def dark(s, m, by=1, on=None): s.dk(m, by, on)
def corners(s, by=1, a=1.0, x=68, y=46, rx=78, ry=62):
    """The corners of a room or a night, a little darker."""
    d = np.hypot((XX+.5-x)/rx, (YY+.5-y)/ry); s.dk(d > a-.12+.24*DITHER, by)
def speck(s, m, n, mat, t, w=1):
    p = np.argwhere(m)
    for y, x in p[s.r.integers(0, len(p), n)]: s.f(re(x, y, x+w, y+1) & m, mat, t)
def edge(s, m=None):
    """The ink outline of what stands in front (or of a mask)."""
    if m is None: s.g[ring(s.g != '.') & (s.g == '.')] = INK
    else: s.g[ring(m)] = INK
def blades(s, x0, x1, y, h, mat, tones, step=2, lean=1.5):
    for x in range(x0, x1, step):
        k = h*(.55+.45*s.r.random()); s.f(cv(1.2, (x, y+1), (x+lean*(s.r.random()-.3)*2, y-k), w2=.8), mat, tones[int(s.r.integers(len(tones)))])
def leafage(s, x, y, rx, ry, mat, n=16, r=4.2, b=0.):
    """A crown of leaves: clumps from the dark ones below to the lit ones at the top left, and single leaves on them."""
    c = [(x+rx*.93*np.cos(a), y+ry*.93*np.sin(a)) for a in np.linspace(0, 2*np.pi, max(6, n//2), endpoint=False)+s.r.random()]
    for _ in range(n): a, q = s.r.random()*2*np.pi, .85*np.sqrt(s.r.random()); c.append((x+rx*q*np.cos(a), y+ry*q*np.sin(a)))
    u = np.zeros((H, W), bool)
    for q in c: u |= el(*q, r, r*.85)
    u = kit.nd.binary_fill_holes(u); s.f(ring(u), mat, 0); s.f(u, mat, max(0, min(4, round(1+b))))
    for cx, cy in sorted(c, key=lambda q: -(q[1]*1.3+q[0]*.5)):
        v = -((cy-y)/ry*.8+(cx-x)/rx*.5); t = int(np.clip(round(2+b+v*1.1), 0, 4))
        s.f(el(cx-.4, cy-.4, r*.86, r*.72) & u, mat, t); s.f(el(cx+.5, cy+.9, r*.86, r*.72) & u & ~el(cx-.4, cy-.5, r*.8, r*.66), mat, max(0, t-1))
        for _ in range(int(r)): i, j = int(cx-r*.7+s.r.random()*r), int(cy-r*.6+s.r.random()*r*.7); s.f(re(i, j, i+2, j+1) & u, mat, min(4, t+1))
def grass(s, x0, x1, y, h, mat, t):
    """Grass at the lower edge of a picture: a dark row, then a lit one before it, no ink."""
    for k, q in ((0, t-1), (1, t), (2, t+1)):
        for x in range(x0+k, x1, 3 if k < 2 else 5): v = h*(1-.24*k)*(.6+.4*s.r.random()); s.f(cv(1.5, (x, y+5), (x+(s.r.random()-.35)*3, y+2*k-v), w2=.8), mat, q)
    s.f(re(x0, y+1, x1, H), mat, t-1); s.f(re(x0, y+3, x1, H) & (s.r.random((H, W)) > .7), mat, t)
def tree(s, x, y, h, rx, ry, mat, bark='brown', b=0., w=4, n=16, r=4.2):
    s.p(cv(w, (x-1, y+1), (x, y-h*.4), (x+1, y-h*.8), w2=w*.5), bark, d=2, b=-.6); s.p(cv(1.6, (x, y-h*.4), (x-rx*.5, y-h*.75), w2=1), bark, d=1, b=-.6); s.p(cv(1.6, (x, y-h*.5), (x+rx*.5, y-h*.8), w2=1), bark, d=1, b=-.8)
    leafage(s, x, y-h, rx, ry, mat, n, r, b)
def card(s, x, y, a=0, w=6, h=8, back=None, pip='red'):
    """A playing card around (x, y), turned by a degrees; `back`: the material of its back."""
    t = np.radians(a); c, n = np.cos(t), np.sin(t); q = lambda k: po(*((x+u*k*w/2*c-v*k*h/2*n, y+u*k*w/2*n+v*k*h/2*c) for u, v in ((-1, -1), (1, -1), (1, 1), (-1, 1))))
    m = q(1); s.g[ring(m)] = INK; s.f(m, 'white', 4)
    if back: s.f(q(.62), back, 2); s.dots(((int(x), int(y)),), back, 4)
    else: s.f(el(x, y, max(.8, w*.18), max(.9, h*.17)), *((pip, 2) if isinstance(pip, str) else pip))
    return m
def candle(s, x, y, h=7, w=2, dish=True):
    s.f(re(x-w//2-1, y-h, x-w//2+w+1, y), 'umber', 0); s.f(re(x-w//2, y-h, x-w//2+w, y), 'bone', 3); s.f(re(x-w//2, y-h, x-w//2+1, y), 'bone', 4)
    if dish: s.f(re(x-w//2-2, y, x-w//2+w+2, y+1), 'gold', 2)
    wick(s, x-w//2+w/2, y-h, w*.5+.7, w*1.2+2.6)
def wick(s, x, y, w, h):
    """The quiet flame of a candle: x its middle, y its foot, w half its width."""
    m = lambda k, o=0: bl((x-w*.6*k, y-o), (x-w*k, y-h*.3*k-o), (x-w*.45*k, y-h*.66*k-o), (x+w*.1*k, y-h*k-o), (x+w*.6*k, y-h*.62*k-o), (x+w*k, y-h*.3*k-o), (x+w*.6*k, y-o))
    if w > 2: s.f(m(1), 'fire', 2)
    s.f(m(1 if w <= 2 else .8), 'fire', 3); s.f(m(.55), 'fire', 4)
    if w > 2: s.f(m(.3), 'white', 4)
def panes(s, x, y, w, h, frame=('brown', 0), t=(3, 4), mat='fire', cross=True):
    s.f(re(x-1, y-1, x+w+1, y+h+1), *frame); s.f(re(x, y, x+w, y+h), mat, t[0]); s.f(re(x, y, x+w, y+h) & (XX+YY < x+y+(w+h)*.55), mat, t[1])
    if cross: s.f(re(x+w//2, y, x+w//2+1, y+h) | re(x, y+h//2, x+w, y+h//2+1), *frame)
def house(s, x, y, w, h, wall, roof, lit=True, over=2, door=None, b=0., pitch=.75, chimney=True):
    """A cottage standing on y: a wall, a roof, two small windows."""
    if chimney: s.p(re(int(x+w*.68), int(y-h-w*pitch*.62), int(x+w*.68)+3, y-h), 'stone', d=1, b=b-.6)
    s.p(re(x, y-h, x+w, y), wall, d=2, b=b)
    m = po((x-over, y-h+1), (x+w*.5, y-h-w*pitch*.62), (x+w+over, y-h+1)); s.p(m, roof, d=2, b=b)
    for q in range(int(y-h-w*pitch*.62)+3, y-h, 3): s.f(m & re(0, q, W, q+1) & ((XX+q) % 4 < 3), roof, 1 if b > -.5 else 0)
    if lit:
        for q in (x+w//4, x+w*3//4): s.f(re(q-1, y-h+3, q+1, y-h+6), 'fire', 3); s.f(re(q-1, y-h+3, q, y-h+4), 'fire', 4)
    if door is not None: s.f(re(door, y-6, door+3, y), 'brown', 0)
def fellow(s, x, y, coat, h=12, hat=None, skin=('skin', 3), tone=2):
    """Somebody small, far away, standing on y."""
    k = h/12; s.f(re(int(x-1.6*k), int(y-3*k), int(x-.4*k)+1, y) | re(int(x+.6*k), int(y-3*k), int(x+1.6*k)+1, y), 'dark', 0); m = po((x-1.4*k, y-8*k), (x+1.6*k, y-8*k), (x+2.6*k, y-2*k), (x-2.2*k, y-2*k)); s.f(m, coat, tone); s.f(m & (XX < x-.3*k), coat, tone+1)
    s.f(el(x, y-9.8*k, 1.9*k), *skin)
    if hat: s.f(po((x-3*k, y-10.4*k), (x+3*k, y-10.4*k), (x+.8*k, y-13.6*k), (x-1.2*k, y-13.6*k)), *hat)
def carved(s, who, x, y, mat='slate', b=0, flipped=False):
    """A card's character in stone, its middle at x, cut off at y."""
    tone = {c: LET[mat, int(np.clip(round(q*4.6-.4+b), 0, 4))] for c, h in {**kit.PAL, **kit.suit_tones('#8a8a8a', '#555555', '#c8c8c8', '#dddddd')}.items() for q in [sum(int(h[i:i+2], 16)*k for i, k in ((1, .3), (3, .5), (5, .2)))/255]}
    for p in characters.FIG[who][1]:
        if p['alt']: continue
        for j, r in enumerate(p['rows']):
            for i, c in enumerate(r):
                X, Y = x-45+p['x0']+i, y-kit.H+p['y0']+j; X = 2*x-X-1 if flipped else X
                if c != '.' and 0 <= X < W and 0 <= Y < H: s.g[Y, X] = tone[c]
def ripples(s, m, n, mat, t, w=(3, 8)):
    p = np.argwhere(m)
    for y, x in p[s.r.integers(0, len(p), n)]: s.f(re(x, y, x+int(s.r.integers(*w)), y+1) & m, mat, t)
def planks(s, y0, y1, mat, x=68, step=15, line=0, mask=None):
    """A wooden floor that runs away to (x, y0-30)."""
    m = re(0, y0, W, y1) if mask is None else mask; vy = y0-34
    for i in range(-12, 13): s.f(cv(1, (x+i*step*(y0-vy)/(H-vy), y0), (x+i*step, H)) & m, mat, line)

# ---- the kingdom ----
ramp('dusk', '#2a1c4a', '#5b2e70', '#ad4a6c', '#f08a57', '#ffd884')
ramp('moor', '#1b1d36', '#2b3a47', '#47604c', '#878d50', '#dcbf6a')
ramp('crag', '#241a3c', '#3d2a54', '#5f3f66', '#96606f', '#e39a78')
@place('world0', stand=None, air='stars', lights=((40, 41, 7), (23, 71, 5), (112, 17, 8)))
def _(s, f):  # the kingdom at dusk: the castle before the sun, the dragon's mountain, the bog
    grade(s, T('dusk', 0, 1, 2, 3, 4), 4, 60); s.stars(16, y1=16)
    for x, y, w in ((22, 14, 30), (66, 22, 26), (90, 9, 20)): s.cloud(x, y, w, 'dusk', 3 if y > 12 else 2, 2 if y > 12 else 1)
    s.disc(56, 46, 13, 'fire', (4, 4)); s.f(el(56, 46, 17) & ~el(56, 46, 13) & (DITHER > .5), 'dusk', 4)
    s.hills(56, 'dusk', 2, 3, .09, 1); s.hills(61, 'crag', 2, 2, .13, 3)
    m = po((78, 80), (90, 52), (99, 34), (105, 20), (109, 17), (115, 17), (120, 26), (130, 48), (146, 84)); s.p(m, 'crag', d=5, b=-.7)
    s.f(m & po((78, 80), (90, 52), (99, 34), (105, 20), (109, 17), (107, 30), (111, 40), (103, 52), (107, 66), (98, 84)), 'crag', 3); s.f(m & po((90, 60), (99, 40), (104, 28), (101, 46), (96, 60), (92, 76)), 'crag', 4)
    for x, y, w in ((84, 58, 12), (126, 50, 13)): k = po((x-w, 84), (x-w*.4, y+9), (x, y), (x+w*.5, y+11), (x+w, 84)); s.p(k, 'crag', d=3, b=-.8); s.f(k & po((x-w, 84), (x-w*.4, y+9), (x, y), (x+1, y+10), (x-3, y+18), (x-2, 84)), 'crag', 2 if x > 100 else 3)
    for q in (((117, 24), (121, 36), (119, 46)), ((112, 42), (115, 54), (113, 64)), ((104, 30), (102, 42), (104, 54))): s.f(cv(1.2, *q), 'crag', 0 if q[0][0] > 105 else 2)
    s.f(el(112, 17.6, 4, 1.6), 'fire', 3)
    for q in (((111, 17), (109, 24), (112, 30)), ((114, 18), (117, 28), (115, 36))): s.f(cv(1.2, *q), 'fire', 2)
    for x, y, r in ((114, 12, 3.4), (118, 8, 4), (124, 5, 5), (132, 3, 6)): s.f(el(x, y, r, r*.7), 'dusk', 1); s.f(el(x-1, y+1, r*.6, r*.4), 'dusk', 2)
    s.f(po((92, 25), (87, 19), (80, 22), (84, 23), (86, 26), (90, 27)) | po((92, 25), (96, 18), (103, 19), (99, 21), (98, 25), (93, 27)) | cv(1.8, (84, 30), (90, 27), (94, 26), (99, 28), w2=.8) | el(83.5, 30, 1.8, 1.2), 'dusk', 0)
    s.hills(66, 'moor', 1, 2, .12, 2); m = bl((4, 86), (20, 62), (34, 53), (48, 53), (60, 62), (78, 86)); s.p(m, 'moor', d=7, b=-.1)
    for x, y, w, r in ((28, 40, 6, 1), (33, 45, 22, 0), (52, 38, 6, 1), (38, 32, 8, 1), (47, 42, 5, 0)):
        s.f(re(x, y, x+w, 57), 'crag', 1); s.f(re(x, y, x+max(1, w//4), 57), 'crag', 2); s.f(re(x-1, y, x+w+1, y+2), 'crag', 1)
        if r: k = po((x-2, y), (x+w/2, y-w*1.35), (x+w+2, y)); s.f(k, 'red', 0); s.f(k & (XX < x+w*.45), 'red', 1); s.f(re(x+w//2, int(y-w*1.35)-3, x+w//2+1, int(y-w*1.35)+1), 'crag', 0); s.f(re(x+w//2+1, int(y-w*1.35)-3, x+w//2+4, int(y-w*1.35)-1), 'red', 2)
        else: [s.f(re(i, y-2, i+1, y), 'crag', 1) for i in range(x-1, x+w+1, 2)]
    for x, y in ((41, 36), (41, 41), (30, 45), (54, 43), (36, 49), (49, 49)): s.f(re(x, y, x+2, y+3), 'fire', 3)
    s.f(re(41, 50, 46, 57) | el(43.5, 50, 2.5, 2), 'crag', 0); s.f(re(43, 51, 45, 57), 'fire', 2)
    road = po((42.6, 57), (45, 57), (51, 61), (47, 66), (52, 70), (70, 75), (84, 82), (86, 96), (64, 96), (66, 85), (54, 77), (42, 71), (42, 65), (46, 61)); s.f(road, 'crag', 3); s.f(road & ~kit.nd.shift(road.astype(int), (0, 2), order=0).astype(bool), 'dusk', 3); [s.pine(x, y, h, 'moor', 0, 1) for x, y, h in ((74, 70, 11), (80, 72, 14), (87, 70, 12), (93, 74, 15), (100, 72, 11), (62, 63, 7), (66, 66, 8))]
    for x, y, w, h, r in ((4, 80, 13, 7, 'red'), (20, 77, 11, 6, 'fur'), (34, 82, 14, 7, 'red')): house(s, x, y, w, h, 'crag', r, b=-.3)
    bog = bl((88, 100), (92, 86), (104, 79), (122, 78), (140, 80), (140, 100)); s.p(bog, 'teal', d=2, b=-1.6, lo=0, hi=1); ripples(s, bog, 12, 'dusk', 2); ripples(s, bog, 7, 'dusk', 3, (2, 5))
    s.f(cv(3, (124, 90), (122, 72), (126, 60), w2=1.4) | cv(1.6, (123, 74), (116, 66), (117, 60), w2=.8) | cv(1.4, (125, 66), (131, 60), (131, 55), w2=.8) | cv(1.2, (118, 67), (112, 65), w2=.7), 'dusk', 0)
    for x in (104, 109): s.f(el(x, 87, 1.9, 1.5), 'gold', 4); s.f(re(x, 86, x+1, 89), 'ink', 0)
    s.f(re(101, 89, 113, 90), 'teal', 0); blades(s, 88, 98, 95, 13, 'moor', (0, 1, 2)); blades(s, 114, 136, 96, 11, 'moor', (0, 1, 1, 2)); [s.f(el(x, y, 1.3, 2.6), 'brown', 1) for x, y in ((92, 82), (118, 85), (131, 84))]
    s.p(bl((-6, 100), (-4, 88), (12, 86), (34, 90), (58, 96), (60, 102)), 'moor', d=3, b=-.9); grass(s, 0, 62, 94, 6, 'moor', 1)

ramp('plaster', '#38222f', '#643b36', '#9c6044', '#d2925a', '#f6cb88')
@place('world1', stand=None, air='dust', lights=((68, 24, 14),), cast=((3, 26, 98), (9, 110, 98, True)))
def _(s, f):  # a quarrel is settled in an inn: the helmet has been a flower pot for three hundred years
    s.f(re(0, 0, W, H), 'plaster', 1); light(s, 68, 30, 58, 1, .9); light(s, 68, 26, 30, 1, .9)
    for x in (0, 40, 91, 131): s.p(re(x, 0, x+5, 72), 'brown', d=2, b=-.7); s.f(re(x+3, 4, x+4, 72), 'brown', 0)
    s.p(re(0, 0, W, 7), 'brown', d=2, b=-.8); s.p(re(0, 58, W, 80), 'brown', d=2, b=-1); [s.f(re(x, 60, x+1, 80), 'brown', 0) for x in range(4, W, 9)]
    for x, c in ((12, 'red'), (106, 'water')): m = po((x, 10), (x+19, 10), (x+19, 40), (x+9.5, 34), (x, 40)); s.p(m, c, d=2, b=-.2); s.f(re(x-2, 9, x+21, 11), 'gold', 2); s.f(m & re(x+3, 0, x+4, 40), 'gold', 2); s.f(m & re(x+15, 0, x+16, 40), 'gold', 2)
    s.p(re(47, 38, 90, 41), 'brown', d=1); s.p(bl((51, 38), (50, 30), (56, 25), (62, 30), (61, 38)), 'steel', d=3, b=-.3); s.f(re(52, 33, 60, 34), 'ink', 0); s.f(re(55, 34, 57, 38), 'ink', 0)
    for x, y, c in ((52, 22, 'red'), (56, 19, 'gold'), (60, 22, 'red')): s.f(cv(1, (56, 27), (x, y)), 'green', 1); s.f(el(x, y, 2), c, 3); s.dots(((x, y),), c, 1)
    for (x0, y0), (x1, y1) in (((74, 14), (87, 33)), ((87, 14), (74, 33))): s.f(cv(3, (x0, y0), (x1, y1)), 'ink', 0); s.f(cv(1.4, (x0, y0), (x1, y1)), 'steel', 3); s.f(cv(3, (x1+(x0-x1)*.2-2*(1 if x1 > x0 else -1), y1-3), (x1+(x0-x1)*.2+2*(1 if x1 > x0 else -1), y1-5)), 'gold', 1)
    for q in (((74, 14), (80, 17), (87, 14)), ((77, 18), (80, 20), (84, 18)), ((80, 12), (80.5, 24))): s.f(cv(.8, *q), 'white', 2)
    for x, y, c, h in ((52, 58, 'green', 0), (63, 55, 'red', 1), (74, 57, 'purple', 2), (85, 56, 'gold', 3)):
        s.p(po((x-6, 78), (x-5, y+6), (x+5, y+6), (x+6, 78)), c, d=2, b=-1.3); s.p(el(x, y, 4.4, 5), 'skin', d=2, b=-1); s.dots(((x-2, y), (x+2, y)), 'ink', 0); s.f(re(x-1, y+3, x+2, y+4), 'skin', 0)
        m = (po((x-5.4, y-2), (x+1, y-14), (x+5.4, y-2)), re(x-7, y-4, x+7, y-2) | re(x-4, y-8, x+4, y-3), el(x, y-2, 5.4, 4.4) & (YY < y), bl((x-5, y-1), (x-5, y-5), (x, y-7), (x+5, y-5), (x+5, y-1), (x, y-4)))[h]; s.p(m, ('red', 'brown', 'steel', 'fur')[h], d=2, b=-.9)
        if h in (1, 3): s.f(el(x, y+4.4, 3.6, 2.4) & (YY > y+2), ('white', 'fur')[h == 3], 1)
    s.f(re(67, 7, 69, 16), 'ink', 0); s.p(po((62, 18), (68, 14), (74, 18)), 'copper', d=1); s.f(re(62, 18, 74, 29), 'ink', 0); s.f(re(63, 18, 73, 28), 'fire', 3); s.f(re(65, 19, 71, 28), 'fire', 4); s.f(re(68, 18, 69, 28), 'copper', 1); s.p(re(61, 28, 75, 30), 'copper', d=1)
    t = po((10, 78), (126, 78), (142, 92), (-6, 92)); f.p(t, 'brown', d=2, b=.5); [f.f(cv(1, (10+i*23.2, 78), (-6+i*29.6, 92)) & t, 'brown', 1) for i in range(1, 5)]; f.f(re(0, 91, W, 96), 'brown', 0); f.f(re(0, 92, W, 95), 'brown', 1); f.f(el(68, 84, 22, 5) & t & (DITHER > .3), 'brown', 3)
    for x, y, a, p in ((62, 83, -20, 'red'), (68, 85, 8, ('dark', 1)), (75, 83, 30, 'red')): card(f, x, y, a, 7, 6, None, p)
    for x, b in ((34, 'red'), (98, 'water')): [card(f, x+i*4, 87-abs(i), i*14, 5, 7, b) for i in (-1, 0, 1)]
    for x in (50, 86): f.p(re(x-3, 76, x+3, 83), 'copper', d=2); f.f(re(x-3, 75, x+3, 77), 'white', 4)
    edge(f)

ramp('autumn', '#3a2146', '#7c3548', '#cf5f35', '#f6a43d', '#ffe08c')
ramp('slate', '#1c1c33', '#303452', '#4e5575', '#7d85a0', '#b9c0cd')
@place('begin0', stand=None, air='leaves', lights=((64, 42, 10), (20, 34, 6)))
def _(s, f):  # a letter under every door; whoever brought them is just going round the corner
    grade(s, T('autumn', 0, 1, 2, 3, 4), 0, 60); s.cloud(112, 16, 26, 'autumn', 2, 1); s.cloud(92, 27, 18, 'autumn', 3, 2)
    s.hills(52, 'autumn', 1, 2, .2, 1); s.f(re(76, 60, W, H), 'slate', 1)
    for x, y, w, h, r in ((90, 66, 13, 14, 'crag'), (104, 70, 17, 19, 'red')):
        house(s, x, y, w, h, 'slate', r, b=-.2, lit=False); panes(s, x+w-6, y-h+4, 3, 4); s.f(re(x+3, y-9, x+7, y), 'brown', 0); s.f(re(x+4, y-8, x+6, y), 'brown', 2); s.f(re(x+3, y-1, x+8, y+1), 'white', 4)
    s.p(re(124, 14, W, 80), 'slate', d=2, b=-.6); s.p(po((119, 16), (130, -6), (140, -6), (140, 16)), 'crag', d=2, b=-.3); s.f(re(128, 48, W, 78), 'brown', 0); s.f(re(130, 50, W, 78), 'brown', 1); s.f(po((126, 78), (W, 76), (W, 80), (127, 81)), 'white', 4)
    g = po((76, 67), (124, 71), (W, 80), (W, 96), (70, 96)); s.f(g, 'slate', 1)
    for y in range(68, 96, 4): [s.f(re(x, y, x+6, y+3) & g, 'slate', 2 if (x*7+y) % 5 else 3) for x in range(70+(y % 8)//4*4, W, 8)]
    s.f(re(77, 48, 90, 67), 'autumn', 3); s.f(re(77, 56, 90, 67), 'autumn', 4); s.f(re(77, 66, 90, 67), 'slate', 2)
    s.f(po((80, 63), (81, 55), (85, 54), (88, 58), (88, 64)), 'dusk', 0); s.f(cv(1.6, (81.5, 62), (79, 66), (79, 69)) | cv(1.6, (86, 62), (88, 66), (90, 68)) | cv(1.4, (85, 56), (90, 59)), 'dusk', 0); s.f(el(84.5, 51.4, 2.4), 'dusk', 0); s.f(cv(2, (84, 50), (81, 46.6), (78.6, 48.6), w2=1) | cv(2, (85, 50), (87, 45.6), (90.4, 47), w2=1), 'dusk', 0); s.dots(((78, 50), (91, 48)), 'dusk', 0)
    m = re(0, 0, 77, H); s.f(m, 'slate', 2); s.bricks(m, 'slate', 1, 7, 13); speck(s, m, 40, 'slate', 3, 3); s.f(re(76, 0, 78, 84), 'slate', 0)
    s.f(re(0, 0, 82, 7), 'ink', 0); s.p(re(0, -2, 81, 6), 'red', d=2, b=-.9); [s.f(re(x, 0, x+1, 6), 'red', 0) for x in range(5, 80, 7)]
    light(s, 64, 44, 24, 1); light(s, 20, 38, 20, 1); s.f(re(76, 0, 78, 84), 'slate', 0)
    s.f(re(56, 34, 74, 55), 'ink', 0); s.p(re(57, 35, 73, 54), 'brown', d=1); panes(s, 59, 37, 12, 15); s.f(el(64, 47, 2.4), 'brown', 1); s.f(re(61, 49, 68, 52), 'brown', 1); s.p(re(55, 54, 75, 57), 'brown', d=1, b=.3); [s.f(el(x, 53, 2.2, 1.8), 'autumn', 2) for x in (58, 63, 68, 72)]
    s.f(re(26, 22, 54, 82) | el(40, 23, 14, 9), 'ink', 0); s.p(re(27, 23, 53, 82) | el(40, 23, 13, 8), 'stone', d=2, b=.1); d = re(30, 25, 50, 82) | el(40, 25, 10, 6.5); s.f(d, 'ink', 0); s.p(kit.nd.binary_erosion(d), 'copper', d=2, b=-.6)
    for x in (35, 40, 45): s.f(re(x, 19, x+1, 81) & d, 'copper', 0)
    for y in (32, 68): s.f(re(31, y, 45, y+3), 'iron', 1); s.f(re(31, y, 45, y+1), 'iron', 3)
    s.f(el(46.5, 53, 2.3) & ~el(46.5, 53, 1.1), 'gold', 3); s.f(re(35, 36, 46, 43), 'iron', 0); s.f(re(36, 37, 45, 42), 'fire', 2)
    s.f(re(17, 28, 24, 30), 'iron', 1); s.f(re(17, 30, 23, 38), 'ink', 0); s.f(re(18, 31, 22, 37), 'fire', 3); s.f(re(19, 32, 21, 37), 'fire', 4); s.p(po((16, 31), (20, 27), (24, 31)), 'iron', d=1)
    s.f(re(0, 82, 80, H), 'slate', 1); s.f(re(20, 80, 60, 86), 'ink', 0); s.p(re(21, 81, 59, 85), 'stone', d=1, b=.4); s.f(re(21, 85, 59, 88), 'stone', 0)
    for y in (88, 92): [s.f(re(x, y, x+9, y+3), 'slate', 2) for x in range(-4+(y % 8), 80, 11)]
    l = po((32, 80.5), (47, 80.5), (53, 87.5), (35, 87.5)); s.g[ring(l)] = INK; s.f(l, 'white', 4); s.f(cv(1, (33, 81), (42, 85)) | cv(1, (47, 81), (42, 85)), 'white', 2); s.f(re(35, 86, 53, 88) & l, 'white', 3); s.f(el(42.5, 85, 2.2, 1.7), 'red', 2); s.dots(((42, 84),), 'red', 3)
    light(s, 42, 88, 16, 1, .4, on=('slate', 'stone'))
    for x, y in s.rand(26, 0, 82, W, 95): s.f(re(x, y, x+2, y+1), 'autumn', 2+int(s.r.integers(2)))
    s.f(cv(2, (5, 82), (4, 66), (9, 54), w2=1), 'brown', 0); leafage(s, 5, 60, 8, 12, 'autumn', 14, 3.4, -.6)

ramp('night', '#14102a', '#241c43', '#3a2f63', '#5d518c', '#988ec0')
@place('begin1', stand=None, air='dust', lights=((113, 35, 16),))
def _(s, f):  # an empty card by candle light; the mirror shows its back, and the name on it
    s.f(re(0, 0, W, H), 'umber', 0); d = np.hypot(XX-112, (YY-36)*1.05)
    for r, t in ((86, 1), (52, 2), (25, 3)): s.f(d < r-7+14*DITHER, 'umber', t)
    [s.f(re(x, 0, x+1, 66), 'umber', 0) for x in range(6, W, 17)]
    s.f(re(0, 66, W, H), 'umber', 1); dd = np.hypot(XX-108, (YY-72)*3); s.f(re(0, 66, W, H) & (dd < 105-8+16*DITHER), 'umber', 2); s.f(re(0, 66, W, H) & (dd < 48-6+12*DITHER), 'umber', 3); s.f(re(0, 66, W, 67), 'umber', 3); s.f(re(0, 65, W, 66), 'ink', 0)
    for q in (((0, 74), (60, 73), (136, 75)), ((0, 86), (70, 84), (136, 87))): s.f(cv(1, *q), 'umber', 1)
    # the mirror
    s.f(el(36, 68, 18, 4), 'umber', 0); s.p(cv(4, (36, 66), (36, 54)), 'gold', d=1); s.p(el(36, 67, 11, 3), 'gold', d=2, b=-.4); o = el(36, 34, 24, 29); s.g[ring(o)] = INK; s.p(o, 'gold', d=3, b=-.2); i = el(36, 34, 19.5, 24.5); s.f(i, 'night', 1); s.g[ring(i)] = LET['gold', 0]; s.f(i & (XX-YY*.6 < 8) & (XX-YY*.6 > 1), 'night', 2)
    for a in range(0, 360, 30): x, y = 36+21.7*np.cos(np.radians(a)), 34+26.7*np.sin(np.radians(a)); s.f(el(x, y, 1.6), 'gold', 4)
    m = po((26, 21), (45, 18), (49, 47), (30, 50)); s.g[ring(m)] = INK; s.f(m, 'bone', 3); m2 = po((28, 23), (43.6, 20.5), (47, 45), (31.4, 47.8)); s.f(m2, 'red', 1); s.f(m2 & ((XX+YY) % 4 == 0), 'red', 2); s.f(m2 & ((XX-YY) % 4 == 0), 'red', 2)
    lab = po((30, 31), (44.6, 28.8), (45.8, 38), (31.2, 40.2)); s.f(lab, 'bone', 4); s.g[ring(lab)] = LET['gold', 2]; s.f(cv(1, (32.5, 36.5), (33.5, 33), (35, 36.5), (36.5, 34), (38, 36), (39.5, 33.4), (41, 35.4), (43.5, 34)), 'ink', 0); s.f(cv(.8, (34, 38.4), (39, 38), (43, 36.8)), 'ink', 0)
    # the card
    s.f(po((60, 80), (96, 76), (104, 80), (70, 86)), 'umber', 1); m = po((64, 27), (92, 23), (97, 74), (69, 79)); s.g[ring(m)] = INK; s.f(m, 'bone', 4); s.f(m & ~kit.nd.shift(m.astype(int), (-2, 1), order=0).astype(bool), 'bone', 3); s.f(po((67, 30.4), (89.4, 27.2), (94, 71), (71.6, 75.4)), 'white', 4); q = po((67, 30.4), (89.4, 27.2), (94, 71), (71.6, 75.4)); s.f(q & ring(kit.nd.binary_erosion(q, iterations=2)), 'gold', 3); s.f(q & (XX+YY*.4 < 86), 'bone', 4); s.f(q & ring(kit.nd.binary_erosion(q, iterations=2)), 'gold', 2)
    # the candle
    s.f(el(114, 78, 15, 4), 'umber', 1); s.p(el(113, 75, 13, 4), 'copper', d=2); s.p(el(113, 74, 9, 2.4), 'copper', d=1, b=-1); s.p(re(109, 46, 117, 75), 'bone', d=3, b=.4); s.p(cv(2.4, (110, 47), (109, 56)) | cv(2, (116, 47), (117, 52)), 'bone', d=1, b=.8); s.f(re(112, 43, 113, 47), 'ink', 0); s.p(cv(2, (124, 74), (130, 71), (127, 77)), 'copper', d=1); s.f(el(113, 33, 11, 15) & (DITHER > .55), 'umber', 4); s.f(el(113, 34, 8, 12) & (DITHER > .5), 'fire', 3); wick(s, 113, 45, 4.6, 19)
    # the envelope, torn open, and the old pack
    e = po((4, 82), (34, 78), (42, 90), (10, 95)); s.g[ring(e)] = INK; s.f(e, 'bone', 3); s.f(po((4, 82), (34, 78), (24, 88)), 'bone', 2); s.f(cv(1, (4, 82), (23, 87.6)) | cv(1, (34, 78), (23, 87.6)), 'bone', 1); fl = po((4, 82), (13, 75), (17, 77), (21, 73), (26, 76), (34, 78)); s.g[ring(fl) & ~e] = INK; s.f(fl, 'bone', 4); s.p(el(23, 87, 3.4, 2.8), 'red', d=2, b=.3)
    for i in range(4): m = po((100, 93-i*2), (122, 90-i*2), (128, 94-i*2), (106, 98-i*2)); s.g[ring(m)] = INK; s.f(m, 'bone', 3)
    m = po((100, 86), (122, 83), (128, 87), (106, 91)); s.g[ring(m)] = INK; s.f(m, 'bone', 4); s.f(po((103, 86.4), (121, 84), (125, 86.8), (107, 89.6)), 'teal', 2)

ramp('dawn', '#4a4a78', '#8a6d94', '#d38f8f', '#f8c08d', '#fff0c2')
ramp('field', '#2b2a3f', '#53443f', '#8d6a3e', '#c89a48', '#f1cf74')
@place('begin2', stand=None, air='leaves', lights=((123, 46, 5),))
def _(s, f):  # leaving the village: the hills ahead, the windows close
    grade(s, T('dawn', 0, 1, 2, 3, 4), 0, 50); s.f(el(70, 42, 11), 'dawn', 4); s.f(el(70, 42, 7), 'white', 4); s.cloud(52, 16, 26, 'dawn', 3, 2); s.cloud(88, 24, 20, 'dawn', 4, 3); s.cloud(84, 9, 18, 'dawn', 2, 1)
    s.hills(43, 'dawn', 1, 4, .11, 2.4); s.hills(49, 'dawn', 0, 3, .15, .4); s.hills(55, 'field', 1, 2, .2, 1); s.f(re(0, 58, W, H), 'field', 2); s.hills(60, 'field', 2, 1, .2, 3)
    [s.pine(x, 57, h, 'field', 0) for x, h in ((48, 9), (53, 12), (88, 11), (93, 8))]
    road = po((66, 57), (69, 57), (67, 61), (71, 66), (88, 80), (104, 96), (32, 96), (52, 80), (62, 67), (63, 61)); s.f(road, 'field', 3); s.f(po((67, 58), (68, 61), (69, 66), (76, 80), (84, 96), (50, 96), (60, 80), (65, 66)), 'field', 4); [s.f(cv(1, *q), 'field', 2) for q in (((66, 68), (58, 82), (50, 96)), ((68, 68), (76, 82), (86, 96)))]
    for side in (0, 1):
        q = flip if side else (lambda m: m); c, r = (('plaster', 'red'), ('slate', 'copper'))[side]
        for (x0, x1, y0, y1, b) in ((30, 47, 40, 70, -.4), (-1, 32, 24, 92, -.2)):
            wall = po((x0, y0), (x1, y0+4), (x1, y1-(8 if x1 > 40 else 14)), (x0, y1)); s.p(q(wall), c, d=2, b=b-(.5 if side else 0)); roof = po((x0-2, y0+2), (x0-2, y0-22), (x1-10, y0-15), (x1+3, y0+6)); s.p(q(roof), r, d=3, b=b-.3)
            for k in range(4): s.f(q(cv(1, (x0-2, y0-16+k*5), (x1-7+k*3, y0-10+k*4.4))) & q(roof), r, 0)
        s.f(q(re(0, 25, 33, 28)), 'brown', 0); s.f(q(re(29, 27, 32, 80)), 'brown', 0)
    # shutters: one still open a crack
    def shutter(x, y, w, h, open=0):
        s.f(re(x-2, y-2, x+w+2, y+h+2), 'ink', 0); s.f(re(x-1, y-1, x+w+1, y+h+1), 'brown', 2)
        for a, b_ in ((x, x+w//2-open), (x+w//2+open, x+w)): s.p(re(a, y, b_, y+h), 'teal', d=1, b=-.2); [s.f(re(a+1, i, b_-1, i+1), 'teal', 0) for i in range(y+2, y+h-1, 3)]
        if open: s.f(re(x+w//2-open, y, x+w//2+open, y+h), 'fire', 1); s.f(re(x+w//2-open+1, y+3, x+w//2+open-1, y+h), 'fire', 3)
        else: s.f(re(x+w//2, y, x+w//2+1, y+h), 'ink', 0)
    shutter(4, 38, 14, 16); shutter(116, 38, 14, 16, 3); s.f(re(120, 44, 126, 49) & el(123, 47, 2.6), 'ink', 0); s.dots(((122, 46), (124, 46)), 'white', 4)
    shutter(35, 48, 7, 8); shutter(95, 48, 6, 8)
    s.f(re(0, 60, 20, 63) | re(1, 63, 3, 92) | re(116, 60, 136, 63) | re(133, 63, 135, 92), 'brown', 0); s.f(re(0, 61, 20, 62) | re(116, 61, 136, 62), 'brown', 1)
    s.f(re(20, 52, 29, 86), 'ink', 0); s.p(re(21, 53, 28, 85), 'brown', d=1, b=-.3); s.f(re(26, 68, 27, 70), 'gold', 3)
    light(s, 123, 46, 9, 1, 1, on=('slate',))
    # you, small, with a long shadow
    s.f(po((66.5, 78), (70.5, 78), (80, 96), (68, 96)), 'field', 2); s.f(re(66, 74, 68, 79) | re(69, 74, 71, 78), 'ink', 0); m = po((66, 62), (71, 62), (73, 75), (64, 75)); s.f(ring(m) | m, 'ink', 0); s.p(m, 'water', d=1, b=-.5, line=False); s.f(el(68.5, 59, 3.2), 'ink', 0); s.f(el(68.5, 59, 2.4), 'brown', 2); s.f(el(68.5, 57.6, 4.6, 1.2), 'ink', 0); s.f(re(67, 54, 71, 57), 'brown', 1); s.f(re(65, 57, 73, 58), 'brown', 2)
    s.f(el(72.5, 67, 3, 3.6), 'ink', 0); s.f(el(72.5, 67, 2.2, 2.8), 'fur', 2); s.f(cv(1, (70, 62), (66, 70)), 'fur', 1); s.f(cv(1, (62, 66), (61, 79)), 'ink', 0); s.f(cv(1.4, (66, 64), (62, 68)), 'water', 1)
    for x, y in s.rand(30, 30, 72, 110, 95): s.f(re(x, y, x+2, y+1), 'autumn', 2+int(s.r.integers(2)))
    leafage(s, 6, 95, 13, 7, 'autumn', 12, 3.8, -.9); leafage(s, 128, 96, 12, 7, 'autumn', 12, 3.8, -1.1)
    for x in (40, 95): s.p(re(x, 72, x+4, 82), 'stone', d=1, b=-.4)

# ---- the seventeen tables ----
@place('goblin', stand=(84, 97), air='leaves', lights=((14, 36, 8),), cast=((1, 28, 101),))
def _(s, f):  # the first milestone, a barrel, and coats that have changed their owner
    grade(s, T('autumn', 1, 2, 3, 4), 0, 56); s.disc(100, 38, 12, 'fire', (4, 4)); s.f(el(100, 38, 16) & ~el(100, 38, 12) & (DITHER > .5), 'autumn', 4)
    s.cloud(64, 10, 30, 'autumn', 3, 2); s.cloud(30, 22, 22, 'autumn', 3, 2); s.cloud(120, 18, 20, 'autumn', 3, 2)
    s.hills(47, 'autumn', 2, 3, .1, .5); s.hills(53, 'autumn', 1, 2, .15, 2); [s.pine(x, 56, h, 'autumn', 1) for x, h in ((44, 12), (49, 16), (124, 14), (130, 19))]
    s.f(re(0, 57, W, H), 'field', 1); s.hills(59, 'field', 2, 1.5, .1, 2)
    road = po((62, 57), (66, 57), (60, 62), (66, 68), (96, 78), (124, 96), (30, 96), (40, 78), (50, 68), (55, 62)); s.f(road, 'field', 3); s.f(road & under(~road, 1), 'field', 4); [s.f(cv(1, *q), 'field', 2) for q in (((58, 62), (56, 70), (52, 82), (46, 96)), ((60, 63), (68, 72), (86, 84), (98, 96)))]
    speck(s, re(0, 60, W, H) & ~road, 60, 'field', 1, 2)
    s.p(cv(9, (4, 98), (6, 60), (3, 30), (8, -4), w2=5), 'brown', d=3, b=-.8); s.f(cv(1, (5, 90), (7, 60), (5, 36)), 'brown', 0); s.p(cv(3.4, (5, 40), (18, 28), (34, 22), w2=1.2), 'brown', d=1, b=-.7); s.p(cv(2.4, (6, 24), (16, 14), (22, 4), w2=1), 'brown', d=1, b=-.7)
    leafage(s, 36, 0, 14, 7, 'autumn', 14, 4, .1); leafage(s, 12, 3, 17, 9, 'autumn', 26, 4.4, .5); leafage(s, 34, 19, 6, 4, 'autumn', 8, 3, .6)
    s.f(re(13, 24, 14, 30), 'ink', 0); s.f(re(10, 30, 18, 41), 'ink', 0); s.f(re(11, 32, 17, 40), 'fire', 3); s.f(re(12, 34, 16, 40), 'fire', 4); s.p(po((9, 33), (14, 28), (19, 33)), 'iron', d=1)
    s.p(cv(6, (131, 98), (132, 60), (136, 34), w2=5), 'brown', d=2, b=-1); leafage(s, 134, 24, 13, 12, 'autumn', 16, 4.6, -.6)
    m = re(106, 62, 121, 88) | el(113.5, 62, 7.5, 7); s.p(m, 'stone', d=3, b=.2); s.f(m & (YY > 84), 'green', 1); s.f(re(109, 60, 118, 61) | re(109, 72, 118, 73), 'stone', 1); s.f(re(113, 63, 114, 70), 'stone', 0); s.f(re(110, 76, 117, 77), 'stone', 1); s.f(el(109, 58, 2.4, 1.6), 'green', 2)
    b = re(41, 82, 75, H); f.p(b, 'brown', d=5, b=.1); [f.f(re(x, 86, x+1, H), 'brown', 0) for x in (47, 53, 58, 63, 69)]; f.p(re(41, 89, 75, 92), 'iron', d=1); f.p(el(58, 82, 17.5, 5.4), 'brown', d=2, b=.8); f.f(el(58, 82, 14.6, 3.8) & ~el(58, 82, 13.6, 3), 'brown', 1)
    for x, y, a, k in ((52, 81, -25, None), (58, 83, 5, None), (64, 80, 32, 'purple')): card(f, x, y, a, 6, 5.4, k)
    for i, y in enumerate((82, 80, 78)): f.p(el(70-i % 2, y, 2.6, 1.5), 'gold', d=1, b=.3)
    edge(f); grass(f, 0, 26, 93, 8, 'field', 2); grass(f, 102, 136, 93, 7, 'field', 2)

ramp('chalk', '#4f3548', '#93685c', '#cd9d72', '#efcd98', '#fff0cc')
ramp('lime', '#40455f', '#747d96', '#a8b0be', '#d3d7d9', '#f6f5ea')
ramp('morn', '#6f86a6', '#9db3c0', '#c9d3cc', '#eee3c6', '#fff5dd')
ramp('sprig', '#2a4438', '#4a7048', '#82a254', '#b9cd72', '#e9efae')
def bloom(s, x, y, c, k=1):
    """A flower: five petals and an eye."""
    s.f(el(x-k, y, k*.9) | el(x+k, y, k*.9) | el(x, y-k, k*.9) | el(x, y+k, k*.9), c, 3); s.f(re(int(x), int(y), int(x)+1, int(y)+1), 'gold', 4)
@place('golem', stand=(62, 98), air='dust', cast=((9, 117, 100, True),))
def _(s, f):  # a pale morning in the quarry, and flowers for whoever sits there
    grade(s, T('morn', 1, 2, 3, 4), 0, 50); s.cloud(70, 9, 26, 'morn', 4, 3); s.cloud(44, 18, 18, 'morn', 4, 3); s.f(el(88, 24, 6), 'white', 4)
    s.hills(36, 'morn', 0, 3, .12, 1)
    # steps cut into the rock, on both sides
    for x0, x1, y, b in ((-4, 62, 30, .3), (84, 140, 24, -.2), (-4, 50, 42, .5), (94, 140, 38, 0), (-4, 40, 55, .6), (104, 140, 53, .1)):
        m = re(max(0, x0), y, min(W, x1), 74); s.p(m, 'lime', d=2, b=b); s.f(m & (YY < y+2), 'lime', 4); [s.f(re(x, y+3, x+1, y+14) & m, 'lime', 1 if b < .4 else 2) for x in range(x0+9, x1, 11)]; speck(s, m & (YY > y+3), 14, 'lime', 2 if b > 0 else 1, 3)
    s.p(re(58, 40, 88, 74), 'lime', d=2, b=-1.1); s.bricks(re(60, 44, 86, 74), 'lime', 0, 8, 12)
    # a wooden crane
    s.f(cv(2.4, (24, 42), (36, 8)) | cv(2.4, (40, 42), (35, 8)) | cv(2, (28, 30), (39, 30)) | cv(2.4, (30, 12), (58, 5)), 'brown', 0); s.f(cv(1, (24, 42), (36, 8)) | cv(1, (30, 11.6), (58, 4.6)), 'brown', 2); s.f(re(56, 5, 57, 22), 'ink', 0); s.p(re(51, 22, 62, 30), 'lime', d=1, b=.3); s.f(cv(.8, (51, 22), (56.5, 18)) | cv(.8, (62, 22), (56.5, 18)), 'ink', 0)
    s.f(re(0, 72, W, H), 'sprig', 1); s.hills(73, 'sprig', 2, 1, .2, 1); s.f(po((40, 72), (92, 72), (110, 96), (16, 96)), 'lime', 2); s.f(po((48, 72), (84, 72), (92, 96), (30, 96)), 'lime', 3); speck(s, po((40, 72), (92, 72), (110, 96), (16, 96)), 20, 'lime', 1, 3)
    speck(s, re(0, 74, W, H), 40, 'sprig', 3, 2)
    for x, y, r in ((9, 74, 7), (22, 79, 5), (98, 74, 5)): s.p(bl((x-r, y+r*.6), (x-r*.7, y-r*.5), (x+r*.2, y-r*.8), (x+r, y), (x+r*.8, y+r*.7)), 'lime', d=3, b=-.1)
    # tools somebody left behind
    s.f(cv(2.4, (15, 76), (27, 58)), 'ink', 0); s.f(cv(1, (15, 76), (27, 58)), 'brown', 3); s.p(cv(2.6, (20, 56), (27, 57), (32, 64), w2=1.2), 'iron', d=1, b=.4)
    for x, y, c in ((6, 85, 'red'), (14, 82, 'purple'), (22, 86, 'gold'), (30, 90, 'red'), (98, 83, 'gold'), (106, 80, 'red')): s.f(re(x, y, x+1, y+5), 'sprig', 0); bloom(s, x, y, c, 1.4)
    for x, y, c in ((5, 86, 'gold'), (16, 89, 'red'), (27, 87, 'purple'), (38, 90, 'gold'), (47, 88, 'red'), (76, 88, 'purple'), (86, 87, 'red'), (95, 90, 'gold'), (106, 87, 'purple'), (118, 90, 'red'), (129, 87, 'gold')): f.f(re(x, y, x+1, y+6), 'sprig', 0); bloom(f, x, y, c, 1.8)
    edge(f); grass(f, 0, 136, 93, 6, 'sprig', 2)

ramp('azure', '#1f5d9c', '#3a8bc8', '#6cb8e2', '#aadcf0', '#e8f7fb')
ramp('mead', '#1c4a3a', '#2f7440', '#5ba23f', '#96cb4c', '#d6ee86')
@place('giant', stand=(92, 98))
def _(s, f):  # wind and noon in the hills; the pond has five toes, and Pip waves from under the table
    grade(s, T('azure', 0, 1, 2, 3, 4), 0, 58); s.cloud(30, 11, 34, 'white', 4, 3); s.cloud(62, 24, 22, 'white', 4, 3); s.cloud(126, 14, 30, 'white', 4, 3); s.cloud(12, 30, 18, 'azure', 4, 3)
    s.peaks(((20, 34, 22), (44, 40, 20), (118, 36, 24)), 'azure', 1, 2, snow=('white', 4)); s.hills(52, 'mead', 1, 4, .09, 2); s.hills(58, 'mead', 2, 4, .07, 5, rim=3)
    for x, y in ((8, 55), (30, 56), (36, 57), (122, 53)): s.pine(x, y+3, 10, 'mead', 0)
    for x, y in ((112, 58), (128, 61)): s.f(el(x, y, 2.6, 1.8), 'white', 4); s.f(re(x-3, y-1, x-2, y+1), 'ink', 0); s.f(re(x-1, y+1, x, y+3) | re(x+1, y+1, x+2, y+3), 'ink', 0)
    s.hills(69, 'mead', 3, 3, .06, 1); s.f(re(0, 76, W, H), 'mead', 2); speck(s, re(0, 70, W, H), 60, 'mead', 4, 2); speck(s, re(0, 76, W, H), 50, 'mead', 1, 2)
    # a table as big as a barn, and Pip under it
    s.f(re(0, 69, 66, 73), 'mead', 1)
    for x in (4, 50): s.p(re(x, 40, x+9, 72), 'fur', d=3, b=-.4); s.f(re(x+4, 48, x+5, 70), 'fur', 1)
    s.f(re(0, 40, 62, 45), 'fur', 0); s.p(po((-8, 33), (58, 33), (66, 41), (-8, 41)), 'fur', d=2, b=.5); s.p(re(-2, 40, 66, 44), 'fur', d=1, b=-.4); [s.f(cv(1, (x, 33), (x*1.1, 40)), 'fur', 1) for x in (14, 34)]
    for x, y, a, k in ((18, 25, -12, None), (30, 26, 6, None), (44, 27, 20, 'red')): card(s, x, y, a, 11, 14, k)
    s.f(cv(2.4, (31, 57), (36, 50), w2=1.8), 'ink', 0) ; fellow(s, 29, 69, 'red', 15, ('gold', 3)); s.f(cv(1.4, (30.6, 58), (35, 51), w2=1.2), 'red', 3); s.f(el(35.4, 50, 1.4), 'skin', 3)
    # the footprint
    foot = bl((8, 86), (12, 79), (24, 76), (38, 77), (48, 81), (46, 88), (34, 92), (18, 93)); toes = [el(x, y, a, b) for x, y, a, b in ((49, 75, 5.4, 3.2), (41, 71.4, 3.4, 2.2), (34, 70, 3, 2), (27, 70, 2.8, 1.8), (20.5, 71.4, 2.4, 1.7))]
    m = foot
    for q in toes: m = m | q
    s.f(kit.nd.binary_dilation(m, iterations=2), 'mead', 1); s.f(kit.nd.binary_dilation(m), 'fur', 1); s.f(m, 'azure', 1); s.f(m & under(m, 2) & (YY > 72), 'azure', 2); ripples(s, foot & under(foot, 3), 9, 'azure', 4, (3, 9)); s.f(el(20, 83, 3, 1.4), 'green', 2); bloom(s, 20, 82, 'red', .9)
    [bloom(f, x, y, c, 1.4) for x, y, c in ((8, 89, 'white'), (30, 91, 'gold'), (58, 90, 'white'), (120, 88, 'gold'), (131, 91, 'white'))]; edge(f); grass(f, 0, 136, 94, 6, 'mead', 2)

ramp('rose', '#5a1836', '#a02a4e', '#dd4f70', '#f68fa0', '#ffd3d3')
ramp('hedge', '#17332f', '#225040', '#37784a', '#66a350', '#a9cf6d')
ramp('noon', '#7fb7d4', '#a9d4dc', '#d2e8d8', '#f6eecb', '#fffbe8')
def roses(s, x0, y0, x1, y1, n, r=2.4):
    for x, y in s.rand(n, x0, y0, x1, y1): s.f(el(x, y, r+.9), 'hedge', 0); s.p(el(x, y, r), 'rose', d=1, b=.3, line=False); s.dots(((x, y),), 'rose', 0); s.dots(((x-1, y-1),), 'rose', 4)
@place('queen', stand=(50, 100), air='petals', cast=((12, 104, 101, True),))
def _(s, f):  # gold noon in the middle of the royal roses, with cake
    grade(s, T('noon', 0, 1, 2, 3), 0, 50); s.cloud(18, 12, 22, 'noon', 4, 3); s.cloud(78, 8, 20, 'noon', 4, 3)
    for x, y, w, r in ((8, 26, 9, 1), (118, 20, 10, 1), (100, 30, 8, 0), (17, 34, 100, 0), (62, 14, 14, 1), (28, 26, 8, 1)):
        s.f(re(x, y, x+w, 70), 'chalk', 3); s.f(re(x, y, x+max(2, w//4) if w < 50 else x+1, 70), 'chalk', 4); s.f(re(x+w-2, y, x+w, 70), 'chalk', 2); s.f(re(x-1, y, x+w+1, y+2), 'chalk', 4); s.f(re(x-1, y+2, x+w+1, y+3), 'chalk', 1)
        if r: k = po((x-3, y), (x+w/2, y-w*1.25), (x+w+3, y)); s.p(k, 'rose', d=2, b=-.1); s.f(re(x+w//2, int(y-w*1.25)-4, x+w//2+1, int(y-w*1.25)+1), 'chalk', 0); s.f(po((x+w//2+1, y-w*1.25-4), (x+w//2+7, y-w*1.25-2.4), (x+w//2+1, y-w*1.25-.6)), 'gold', 3); s.f(re(x+w//2-1, y+6, x+w//2+1, y+11), 'chalk', 0)
        else: [s.f(re(i, y-2, i+2, y), 'chalk', 3) for i in range(x-1, x+w, 4)]
    for x in (40, 82, 92): s.f(re(x, 40, x+3, 47) | el(x+1.5, 40, 1.5, 1.6), 'chalk', 0)
    leafage(s, 68, 62, 76, 12, 'hedge', 60, 5, -.2); roses(s, 4, 50, 132, 74, 34)
    # an arch of roses behind her
    m = el(50, 44, 34, 36) & ~el(50, 46, 27, 30) & (YY < 60) | re(17, 44, 24, 80) | re(77, 44, 84, 80); s.p(m, 'hedge', d=3, b=-.2); inner = (el(50, 46, 27, 30) | re(23, 44, 77, 80)); s.f(inner & (YY > 16), 'hedge', 0); [s.f(el(x, y, 2.4, 1.8) & inner, 'hedge', 1) for x, y in s.rand(46, 24, 18, 78, 78)]; speck(s, m, 60, 'hedge', 3, 2)
    for a in np.linspace(np.pi, 2*np.pi, 12): x, y = 50+30.5*np.cos(a), 44+33*np.sin(a); s.f(el(x, y, 3.4), 'hedge', 0); s.p(el(x, y, 2.6), 'rose', d=1, b=.4, line=False); s.dots(((int(x), int(y)),), 'rose', 0)
    for x, y in ((20, 52), (21, 62), (80, 53), (81, 63)): s.p(el(x, y, 2.6), 'rose', d=1, b=.3); s.dots(((x, y),), 'rose', 0)
    s.f(re(0, 78, W, H), 'hedge', 2)
    # the table and the cake
    m = re(0, 85, W, H); f.p(m, 'white', d=2, b=.4); [f.f(re(x, 88, x+2, H), 'white', 2) for x in range(3, W, 9)]; f.f(re(0, 85, W, 87), 'white', 4); [f.f(el(x, 95, 4.6, 3), 'rose', 2) for x in range(5, W, 12)]
    f.p(el(77, 85, 14, 3), 'gold', d=1, b=.2); f.p(re(66, 73, 88, 84) | el(77, 84, 11, 2.4), 'rose', d=3, b=.7); f.p(el(77, 73, 11, 3), 'white', d=1, b=.7); [f.f(el(x, 75.5+(x % 3), 2, 2.4), 'white', 4) for x in range(67, 89, 4)]; f.p(re(70, 64, 84, 72) | el(77, 72, 7, 1.8), 'rose', d=2, b=.8); f.p(el(77, 64, 7, 2.2), 'white', d=1, b=.7); f.p(el(77, 61, 2.4), 'red', d=1, b=.4); f.f(po((82, 63), (89, 71), (89, 84), (84, 85)), 'gold', 4); f.f(re(84, 74, 89, 76) | re(84, 80, 89, 81), 'red', 2)
    for x, a in ((18, -14), (23, 4), (28, 18)): card(f, x, 87, a, 7, 8, 'red')
    edge(f)

ramp('bog', '#0e2529', '#1c463c', '#3d7a4a', '#90b857', '#e6f2a6')
ramp('brew', '#1e5a34', '#3f9a3c', '#86d646', '#c9f46e', '#f6ffc4')
def bare(s, x, y, h, mat, t, w=5, side=1):
    """A dead tree that leans."""
    q = lambda a, b: (x+side*a*h/40, y-b*h/40)
    s.f(cv(w, q(0, -2), q(-1, 12), q(3, 24), q(2, 40), w2=w*.35), mat, t)
    for a in ((q(1, 16), q(8, 22), q(13, 21), q(17, 27)), (q(3, 24), q(-5, 30), q(-7, 37)), (q(3, 28), q(9, 33), q(10, 41)), (q(10, 22), q(13, 26), q(12, 31)), (q(-4, 30), q(-9, 31), q(-12, 35))): s.f(cv(w*.4, *a, w2=.7), mat, t)
def reeds(s, x0, x1, y, h, mat, t, n=6, head=('brown', 1)):
    for _ in range(n): x = x0+s.r.random()*(x1-x0); k = h*(.6+.4*s.r.random()); d = (s.r.random()-.5)*3; s.f(cv(1.3, (x, y), (x+d*.4, y-k*.5), (x+d, y-k)), mat, t); s.f(el(x+d, y-k, 1.4, 3), *head)
@place('witch', stand=(100, 97), air='bubbles', lights=((42, 92, 16), (113, 47, 4)), cast=((4, 13, 98),))
def _(s, f):  # the bog, and a pot as big as a cottage
    grade(s, T('bog', 0, 1, 2, 3), 0, 66); s.stars(9, 'bog', 24, (3, 4)); s.disc(92, 27, 20, 'bog', (4, 4)); s.f(el(92, 27, 25) & ~el(92, 27, 20) & (DITHER > .45), 'bog', 3); [s.f(el(x, y, a, b), 'bog', 3) for x, y, a, b in ((84, 20, 4, 3), (98, 34, 3, 2), (101, 18, 2, 2), (80, 32, 2, 1.5))]
    s.cloud(66, 34, 26, 'bog', 2, 1); s.cloud(120, 14, 26, 'bog', 2, 1); s.hills(58, 'bog', 1, 3, .12, 1); bare(s, 70, 64, 30, 'bog', 1, 3); bare(s, 30, 62, 26, 'bog', 1, 3, -1)
    # a hut on stilts
    for x in (107, 112, 119): s.f(re(x, 52, x+1, 68), 'bog', 0)
    s.f(re(106, 42, 121, 53), 'bog', 0); s.f(po((103, 43), (112, 30), (124, 44)), 'bog', 0); s.f(re(111, 45, 115, 50), 'fire', 3); s.f(re(113, 45, 114, 50), 'bog', 0)
    bare(s, 6, 84, 66, 'bog', 0, 9); bare(s, 134, 88, 66, 'bog', 0, 9, -1); [s.f(cv(1, (x, y), (x+1, y+h)), 'bog', 1) for x, y, h in ((18, 36, 9), (22, 30, 12), (28, 31, 7), (118, 34, 9), (112, 32, 5))]
    s.f(re(0, 66, W, H), 'bog', 1); w = re(0, 67, W, H); ripples(s, w, 26, 'bog', 2, (4, 12)); ripples(s, w, 10, 'bog', 3, (2, 6)); s.p(bl((-8, 100), (-4, 80), (30, 76), (76, 80), (140, 77), (144, 100)), 'mead', d=3, b=-1.5); speck(s, re(0, 80, W, H), 60, 'mead', 2, 2); light(s, 42, 86, 40, 1, .5, on=('mead',))
    for x, y in ((74, 74), (80, 72)): s.f(re(x, y, x+2, y+6), 'bone', 2); s.p(el(x+1, y, 4, 2.6), 'purple', d=1, b=.1); s.dots(((x, y-1), (x+3, y)), 'bone', 4)
    # the pot
    for x, h in ((26, 9), (34, 13), (44, 11), (53, 12), (59, 8)): f.flame(x, 96, 9, h)
    for q in (((12, 97), (66, 92)), ((20, 92), (70, 97))): f.p(cv(4, *q), 'brown', d=1, b=-.3)
    pot = bl((18, 66), (15, 78), (24, 90), (42, 93), (60, 90), (69, 78), (66, 66), (42, 63)); f.p(pot, 'iron', d=8, b=-.3, k=2); f.f(pot & (YY > 86) & (DITHER > .5), 'fire', 1); f.f(cv(1.4, (27, 90), (42, 92.4), (57, 90)), 'fire', 2); f.f(cv(1.6, (23, 73), (22, 80), (26, 85)), 'iron', 4)
    f.p(el(42, 63, 28, 6.4), 'iron', d=2, b=.5); f.f(el(42, 62.6, 24.4, 4.4), 'brew', 0); f.f(el(42, 63.4, 23.4, 3.6), 'brew', 2); f.f(el(38, 63, 14, 1.8), 'brew', 3)
    for x, y, r in ((26, 61, 3.4), (34, 63, 2.2), (45, 60, 4.2), (55, 62, 3), (39, 56, 1.8), (51, 52, 1.6)): f.p(el(x, y, r), 'brew', d=2, b=.5); f.dots(((int(x-r*.4), int(y-r*.5)),), 'white', 4)
    f.p(cv(2.6, (56, 62), (63, 46), (66, 36)), 'brown', d=1, b=.5)
    for x in (12, 72): f.p(el(x, 68, 3.4, 4.4) & ~el(x, 68, 1.7, 2.5), 'iron', d=1, b=.4)
    edge(f); [f.flame(x, 97, w, h) for x, w, h in ((14, 8, 13), (24, 7, 8), (60, 7, 9), (70, 8, 14))]; grass(f, 0, 12, 95, 6, 'mead', 1); grass(f, 74, 136, 94, 6, 'mead', 1)

ramp('mist', '#2b2547', '#564b7a', '#8f7fa6', '#ccb4c4', '#f7e2d4')
@place('hydra', stand=(92, 98), lights=((15, 31, 8),), air='fireflies')
def _(s, f):  # where the bog ends: a signpost, and it has three arms already
    grade(s, T('mist', 0, 1, 2, 3, 4), 0, 60); s.stars(10, y1=20); s.f(el(66, 15, 9) & ~el(70, 12.4, 8.4), 'mist', 4)
    s.peaks(((108, 24, 26), (132, 32, 20)), 'mist', 1, 2); s.f(el(108, 25, 2.4, 1.2), 'fire', 2); s.hills(50, 'mist', 1, 3, .1, 2); s.cloud(70, 51, 40, 'mist', 4, 3); s.cloud(24, 47, 34, 'mist', 3, 2); s.cloud(122, 52, 36, 'mist', 4, 3)
    s.hills(57, 'moor', 1, 2, .13, 1); [s.pine(x, 60, h, 'moor', 0) for x, h in ((44, 16), (50, 12), (122, 15), (130, 20), (4, 18))]; s.f(re(0, 60, W, H), 'moor', 2); speck(s, re(0, 61, W, H), 70, 'moor', 3, 2); speck(s, re(0, 61, W, H), 50, 'moor', 1, 3)
    # three roads
    road = po((30, 58), (34, 58), (40, 68), (66, 78), (100, 70), (124, 58), (130, 58), (110, 74), (88, 82), (100, 96), (24, 96), (44, 82), (32, 70)) | po((-2, 74), (30, 76), (56, 80), (50, 88), (22, 81), (-2, 79)); s.f(road, 'mist', 3); s.f(road & under(~road, 1), 'mist', 4); speck(s, road, 26, 'mist', 2, 3)
    for x, y, h in ((56, 66, 12), (66, 64, 8), (14, 66, 9)): s.p(bl((x-3, y), (x-2.4, y-h), (x+1, y-h-1), (x+3, y-h*.6), (x+3, y)), 'slate', d=2, b=.2)
    # the signpost
    s.f(el(27, 86, 10, 2.4), 'moor', 1); s.p(re(25, 22, 30, 86), 'brown', d=2, b=-.1); s.p(el(27.5, 21, 3.6, 2.2), 'brown', d=1, b=.4)
    for q, b in ((((30, 36), (52, 32), (58, 35.4), (53, 40), (30, 43)), .4), (((25, 48), (8, 45), (2, 49), (8, 53.6), (25, 55)), .1), (((30, 58), (47, 60), (52, 64.6), (46, 67.4), (30, 65)), .2)): m = po(*q); s.p(m, 'fur', d=1, b=b); s.f(m & (YY % 3 == 0) & (DITHER > .7), 'fur', 1)
    for x, y in ((34, 39), (20, 50), (34, 61)): s.dots(((x, y),), 'ink', 0)
    s.f(cv(1, (27, 24), (16, 22)), 'ink', 0); s.f(re(15, 22, 16, 26), 'ink', 0); s.f(re(12, 26, 19, 36), 'ink', 0); s.f(re(13, 27, 18, 35), 'fire', 3); s.f(re(14, 29, 17, 35), 'fire', 4); s.p(po((11, 28), (15.5, 23), (20, 28)), 'iron', d=1); s.f(cv(1.4, (29, 20), (33, 17), (37, 18), (34, 20)), 'ink', 0); s.f(el(33, 16, 3, 2.2) | el(36, 13.6, 1.9), 'ink', 0); s.f(re(38, 13, 40, 14), 'gold', 2); s.dots(((36, 13),), 'gold', 4)
    # in front: a flat stone with their cards
    m = bl((52, 100), (50, 90), (62, 86), (84, 85), (100, 88), (106, 100)); f.p(m, 'slate', d=3, b=.7); [card(f, x, y, a, 7, 5.4, k) for x, y, a, k in ((66, 90, -18, None), (75, 91, 4, 'teal'), (84, 89.6, 20, None))]; edge(f); grass(f, 0, 56, 94, 6, 'moor', 2); grass(f, 102, 136, 94, 7, 'moor', 2)

ramp('cinder', '#160d18', '#2d1b2b', '#4d3040', '#7a4a50', '#b57862')
ramp('blaze', '#4a1020', '#98241f', '#dd4e21', '#f99a35', '#ffdf83')
@place('dragon', stand=(86, 98), air='embers', lights=((108, 74, 14),), cast=((14, 17, 106),))
def _(s, f):  # the burnt mountain: nothing grows here, but it is nice and warm
    grade(s, T('blaze', 0, 1, 2, 3, 4), 0, 62)
    for x, y, w in ((14, 12, 40), (60, 7, 44), (112, 13, 46), (84, 20, 28), (38, 23, 22)): s.cloud(x, y, w, 'cinder', 3, 2)
    s.peaks(((40, 34, 22), (122, 28, 26)), 'blaze', 1, 2); s.peaks(((58, 46, 16),), 'cinder', 2, 3)
    s.f(cv(2, (120, 30), (116, 40), (120, 48), (112, 60), w2=5), 'fire', 2); s.f(cv(1, (120, 30), (116, 40), (120, 48), (112, 60), w2=3), 'fire', 3)
    for pts, b in ((((-4, 70), (-4, 40), (4, 34), (10, 44), (18, 48), (26, 60), (40, 66), (40, 72)), -.6), (((140, 74), (140, 44), (133, 40), (128, 52), (122, 58), (116, 68), (100, 74)), -.4)): s.p(po(*pts), 'cinder', d=4, b=b)
    s.f(re(0, 66, W, H), 'cinder', 1); lava = bl((44, 64), (70, 65), (118, 66), (124, 72), (96, 76), (108, 84), (140, 90), (140, 97), (90, 94), (72, 80), (48, 72)); s.f(kit.nd.binary_dilation(lava, iterations=2), 'cinder', 3); s.f(lava, 'fire', 2); s.f(kit.nd.binary_erosion(lava, iterations=1), 'fire', 3); s.f(kit.nd.binary_erosion(lava, iterations=3), 'fire', 4)
    for x, y, a, b in ((62, 70, 5, 1.6), (86, 72, 6, 1.8), (108, 69, 4, 1.2), (100, 86, 5, 1.6)): s.p(el(x, y, a, b), 'cinder', d=1, b=0)
    bare(s, 34, 80, 38, 'cinder', 0, 5); bare(s, 128, 84, 34, 'cinder', 0, 5, -1); [s.dots(((x, y),), 'fire', 3) for x, y in ((34, 60), (36, 52), (127, 66), (125, 60))]
    speck(s, re(0, 72, W, H) & ~lava, 40, 'cinder', 3, 3); speck(s, re(0, 72, W, H) & ~lava, 14, 'fire', 1, 2)
    # Greta's wet towel, and rocks for a table
    m = bl((4, 48), (10, 43.6), (20, 43), (29, 47), (30, 53), (17, 51), (5, 54)); f.p(m | po((4, 50), (8, 50), (8, 61), (3, 61)) | po((26, 50), (30, 50), (32, 60), (27, 61)), 'white', d=2, b=.3); f.f(m & ((XX+YY//2) % 7 < 2), 'water', 3); f.f(re(3, 58, 8, 60), 'water', 3); f.f(re(27, 57, 32, 59), 'water', 3); f.dots(((6, 64), (30, 66), (9, 69)), 'water', 4)
    t = po((30, 84), (78, 83), (84, 91), (26, 92)); f.p(re(36, 88, 74, H), 'cinder', d=3, b=-.4); f.p(t, 'cinder', d=2, b=.7); [card(f, x, y, a, 7, 5.6, k) for x, y, a, k in ((44, 87, -14, None), (54, 88, 6, 'red'), (64, 86.6, 22, None))]
    for x, r in ((4, 8), (92, 7), (106, 9), (122, 8), (134, 9)): f.p(bl((x-r, 99), (x-r*.7, 92-r*.2), (x+r*.1, 90-r*.4), (x+r*.8, 93), (x+r, 99)), 'cinder', d=3, b=-.1)
    edge(f)

ramp('inky', '#08080f', '#131730', '#2a3558', '#64809f', '#cfe3ea')
@place('kraken', stand=(80, 93), air='bubbles', lights=((14, 38, 8),))
def _(s, f):  # the black lake: it is ink; eight arms and no boat
    grade(s, T('inky', 0, 1, 2, 3, 3), 0, 62); s.stars(20, y1=26); s.disc(82, 36, 24, 'inky', (4, 4)); s.f(el(82, 36, 29) & ~el(82, 36, 24) & (DITHER > .5), 'inky', 3); [s.f(el(x, y, a, b), 'inky', 3) for x, y, a, b in ((70, 28, 5, 3.6), (94, 24, 3, 2.4), (90, 48, 4, 2.4), (66, 42, 2, 1.6))]
    s.cloud(46, 22, 34, 'inky', 2, 1); s.cloud(122, 28, 34, 'inky', 2, 1); s.cloud(108, 12, 22, 'inky', 2, 1)
    s.peaks(((8, 38, 24), (130, 42, 22)), 'inky', 1, 2); s.hills(58, 'inky', 1, 2, .2, 1); [s.pine(x, 61, h, 'inky', 0) for x, h in ((24, 12), (30, 9), (37, 13), (110, 10), (118, 14), (126, 11), (133, 16))]
    s.f(re(0, 60, W, H), 'inky', 0); w = re(0, 61, W, H); [s.f(re(int(82-k*.5+s.r.integers(-3, 4)), y, int(82+k*.5+s.r.integers(-3, 4)), y+1), 'inky', 4 if y % 3 else 3) for y, k in zip(range(61, 84, 2), range(44, 14, -2))]; ripples(s, w, 34, 'inky', 2, (4, 12)); ripples(s, w, 12, 'inky', 3, (2, 7))
    # the ferry's landing stage, with a bell and a lamp
    for x in (4, 20, 34): s.p(re(x, 62, x+4, 90), 'brown', d=1, b=-1); s.f(re(x-1, 84, x+5, 85), 'inky', 3)
    s.p(po((-2, 66), (38, 66), (42, 71), (-2, 72)), 'brown', d=1, b=-.1); s.f(re(0, 72, 42, 74), 'brown', 0); [s.f(re(x, 66, x+1, 72), 'brown', 0) for x in range(5, 40, 6)]
    s.p(re(17, 26, 20, 67), 'brown', d=1, b=-.6); s.f(cv(1.4, (18, 28), (13, 27)), 'brown', 0); s.f(re(10, 31, 18, 44), 'ink', 0); s.f(re(11, 33, 17, 43), 'fire', 3); s.f(re(12, 35, 16, 43), 'fire', 4); s.p(po((9, 34), (14, 28), (19, 34)), 'iron', d=1); light(s, 14, 66, 22, 1, .3, on=('brown',))
    s.f(cv(1.4, (19, 27), (29, 27)), 'brown', 0); s.f(re(28, 27, 29, 31), 'ink', 0); s.p(po((25, 38), (26.6, 31), (30.4, 31), (32, 38)), 'gold', d=1); s.dots(((28, 39),), 'gold', 4)
    # the waves in front, the table, and cards of a fifth colour
    t = np.sin((XX-3)*.36); f.f(YY > 82+1.8*t, 'inky', 3); f.f(YY > 83.2+1.8*t, 'inky', 1); f.f(YY > 90+1.2*np.sin(XX*.3+2), 'inky', 0); m = YY > 85+1.8*t; ripples(f, m, 26, 'inky', 2, (4, 11)); ripples(f, m, 9, 'inky', 4, (2, 5))
    m = po((14, 80), (50, 77), (58, 84), (18, 89)); f.g[ring(m)] = INK; f.p(m, 'brown', d=2, b=.5); f.p(po((18, 88), (58, 83), (58, 86), (18, 91)), 'brown', d=1, b=-.6); [card(f, x, y, a, 7, 5.6, k, p) for x, y, a, k, p in ((27, 83.6, -20, None, ('rose', 2)), (36, 82.6, 4, None, ('rose', 2)), (45, 81.6, 20, 'rose', 'red'))]
    card(f, 112, 87, 24, 7, 6, None, ('rose', 2)); f.f(re(106, 91, 120, 92), 'inky', 3)

ramp('frost', '#1b2943', '#38546f', '#7096a4', '#b3cfc6', '#f4f0d2')
ramp('brick', '#38203a', '#6b3f50', '#a5685f', '#d39c7a', '#f5d8aa')
@place('crusader', stand=(74, 99), cast=((5, 118, 104),))
def _(s, f):  # a cold dawn at the long bridge; the Queen's coach has to wait, too
    grade(s, T('frost', 1, 2, 3, 4), 0, 46); s.f(el(112, 38, 8), 'white', 4); s.f(el(112, 38, 12) & ~el(112, 38, 8) & (DITHER > .5), 'white', 4); s.cloud(26, 10, 34, 'frost', 3, 2); s.cloud(96, 14, 26, 'frost', 4, 3); s.cloud(62, 22, 18, 'frost', 4, 3)
    s.peaks(((16, 26, 20), (40, 32, 16), (92, 34, 18), (132, 26, 18)), 'frost', 1, 2, snow=('white', 4)); s.hills(46, 'frost', 2, 2, .1, 1); s.cloud(20, 49, 44, 'frost', 4, 3); s.cloud(66, 52, 40, 'frost', 4, 3)
    # the far part of the bridge, from the side
    m = re(46, 32, W, 88); s.f(m, 'brick', 2); s.bricks(m, 'brick', 1, 4, 7); a = np.zeros((H, W), bool)
    for x in (68, 91, 114, 137): a |= el(x, 50, 8.6, 11) | re(int(x-8), 50, int(x+9), 88)
    s.f(kit.nd.binary_dilation(a, iterations=2) & m, 'brick', 3); s.f(ring(a) & m, 'brick', 1); grade(s, T('frost', 2, 3, 4), 38, 66, a & m); s.p(re(44, 29, W, 33), 'brick', d=1, b=.7)
    for x, h in ((77, 16), (100, 17), (123, 14)): s.p(re(x, h, x+6, 32), 'brick', d=1, b=0); s.p(po((x-2, h), (x+3, h-8), (x+8, h)), 'slate', d=1); s.f(re(x+2, h+4, x+4, h+8), 'fire', 3)
    s.cloud(92, 66, 60, 'frost', 4, 3); s.cloud(130, 70, 50, 'frost', 4, 3); s.cloud(6, 56, 40, 'frost', 4, 3)
    # our end of it
    d = po((28, 36), (46, 34), (62, 52), (150, 80), (150, 100), (-14, 100), (-14, 78), (22, 52)); s.f(d, 'brick', 3)
    for i, y in enumerate((40, 45, 51, 57, 64, 72, 81)): s.f(re(0, y, W, y+1) & d, 'brick', 2); [s.f(cv(1, (x+(x-38)*(y-36)*.04, y), (x+(x-38)*(y-36)*.055, y+4+i)) & d, 'brick', 2) for x in range(20+(i % 2)*4, 60, 8)]
    s.p(po((61, 50), (150, 77), (150, 86), (60, 56)), 'brick', d=2, b=-.2); s.p(po((46, 32), (62, 48), (150, 74), (150, 78), (60, 52), (45, 36)), 'brick', d=1, b=.7)
    s.p(po((28, 36), (22, 52), (-6, 74), (-6, 62)), 'brick', d=2, b=-.5); s.p(po((28, 33), (28, 37), (-6, 64), (-6, 59)), 'brick', d=1, b=.6)
    # the coach
    s.f(el(27, 84, 25, 3.6), 'brick', 1)
    for x, r in ((13, 8), (41, 9)): s.g[el(x, 83-r, r+1, r+1)] = INK; s.f(el(x, 83-r, r) & ~el(x, 83-r, r-2), 'gold', 3); [s.f(cv(1, (x, 83-r), (x+(r-1)*np.cos(q), 83-r+(r-1)*np.sin(q))), 'gold', 2) for q in np.linspace(.4, 6.7, 7)[:-1]]; s.f(el(x, 83-r, 1.8), 'gold', 4)
    b = bl((6, 48), (10, 42), (28, 40), (44, 43), (48, 52), (44, 66), (28, 72), (10, 67)); s.g[ring(b)] = INK; s.p(b, 'rose', d=4, b=-.2); s.f(b & re(0, 58, W, 60), 'gold', 3); s.p(re(20, 43, 35, 70), 'rose', d=2, b=.3); s.f(re(20, 43, 21, 70) | re(35, 43, 36, 69), 'rose', 0); s.f(re(22, 46, 33, 56), 'night', 1); s.f(re(22, 46, 25, 56) | re(30, 46, 33, 56), 'white', 3); s.f(re(9, 48, 16, 55) | re(39, 48, 45, 55), 'night', 1); s.f(re(32, 60, 34, 62), 'gold', 4)
    s.p(bl((8, 43), (14, 38), (28, 36), (42, 39), (46, 44), (28, 41)), 'gold', d=2); s.p(po((23, 37), (22, 30), (25, 33), (28, 28), (31, 33), (34, 30), (33, 37)), 'gold', d=1, b=.3); s.dots(((28, 34),), 'red', 3)
    # a ledge in front, and the cards on it
    m = re(0, 90, W, H); f.p(m, 'brick', d=2, b=.4); [f.f(re(x, 92, x+1, H), 'brick', 1) for x in (18, 44, 71, 97, 124)]; [card(f, x, y, a, 7, 6, k) for x, y, a, k in ((44, 89, -20, None), (53, 90, 2, ('frost')), (101, 89, 16, None))]; edge(f)

ramp('lilac', '#2f2a44', '#5b5474', '#9288a4', '#c6bccb', '#efe6e4')
ramp('sage', '#1c3238', '#32564e', '#5a8264', '#94b383', '#d2dfb2')
@place('basilisk', stand=(54, 98), air='dust')
def _(s, f):  # a garden full of people who came home from a game like this
    grade(s, T('lilac', 2, 3, 4), 0, 60); s.cloud(20, 9, 34, 'lilac', 4, 3); s.cloud(72, 14, 28, 'lilac', 4, 3); s.cloud(124, 8, 26, 'lilac', 4, 3)
    s.hills(50, 'lilac', 2, 2, .1, 2); [s.p(bl((x, y-h), (x+w, y-h*.4), (x+w*.7, y), (x-w*.7, y), (x-w, y-h*.4)), 'sage', d=3, b=-.7) for x, y, h, w in ((8, 60, 40, 5), (22, 60, 30, 4), (78, 60, 34, 4.4), (90, 60, 26, 3.6), (131, 60, 46, 5.4))]
    s.p(re(0, 54, W, 72), 'sage', d=3, b=-.4); speck(s, re(0, 56, W, 70), 90, 'sage', 1, 2); speck(s, re(0, 55, W, 66), 60, 'sage', 3, 2)
    s.f(re(56, 48, 78, 72) | el(67, 48, 11, 11), 'sage', 0); s.f(re(59, 50, 75, 72) | el(67, 50, 8, 8.4), 'lilac', 4); s.f(re(59, 62, 75, 72), 'lilac', 3)
    s.f(re(0, 72, W, H), 'sage', 2); path = po((60, 70), (74, 70), (104, 96), (30, 96)); s.f(path, 'lilac', 3); speck(s, path, 26, 'lilac', 2, 3); s.f(path & under(~path, 1), 'lilac', 4); speck(s, re(0, 73, W, H) & ~path, 50, 'sage', 3, 2); speck(s, re(0, 73, W, H) & ~path, 40, 'sage', 1, 2)
    # small ones, farther away: each with its cards still in its hand
    def small(x, y, k, look):
        s.p(re(x-6, y-6, x+6, y), 'lilac', d=1, b=-.2); s.p(re(x-7, y-8, x+7, y-6), 'lilac', d=1, b=.3); y -= 8
        s.p(po((x-4, y), (x-3, y-10*k), (x+3, y-10*k), (x+4.6, y)), 'lilac', d=2, b=.1); s.p(el(x, y-13*k, 3, 3.4), 'lilac', d=2, b=.4); s.p(cv(2, (x+3*look, y-9*k), (x+6*look, y-6*k), (x+7*look, y-9*k)), 'lilac', d=1, b=.4)
        for i in (-1, 0, 1): card(s, x+7*look+i*3, y-12*k-(i == 0), i*18, 4, 6, None, ('red', 2))
    small(88, 78, 1.1, -1); s.p(po((83, 56), (88, 46), (93, 56)), 'lilac', d=1, b=-.4); small(12, 82, 1.3, 1); s.p(re(5, 56, 20, 58) | re(8, 51, 17, 57), 'lilac', d=1, b=-.3)
    # a big one, close by
    s.p(re(98, 86, W, H), 'lilac', d=2, b=.1); carved(s, 3, 119, 88, 'lilac', .3); [card(s, 101+i*5, 60-(i == 0)*1.4, i*16, 7, 10, None, ('red', 2)) for i in (-1, 0, 1)]; s.p(el(101, 67, 4, 3), 'lilac', d=1, b=.3); s.f(re(94, 85, W, 89), 'ink', 0); s.p(re(95, 86, W, 88), 'lilac', d=1, b=.7)
    for x, y in ((104, 45), (125, 66), (110, 78), (131, 80), (98, 70)): s.f(el(x, y, 2.6, 1.4) & (s.g != LET['lilac', 4]), 'sage', 2)
    s.f(cv(1.4, (134, 88), (130, 78), (133, 68), (128, 60)), 'sage', 1); [s.f(el(x, y, 1.8, 1.4), 'sage', 3) for x, y in ((131, 82), (131, 74), (133, 67), (128, 61))]
    m = bl((60, 100), (62, 90), (76, 86), (92, 88), (98, 100)); f.p(m, 'lilac', d=3, b=.5); [card(f, x, y, a, 7, 5.6, k) for x, y, a, k in ((71, 91, -16, None), (79, 90, 6, None), (88, 91.6, 22, 'green'))]; edge(f); grass(f, 0, 62, 94, 6, 'sage', 2); grass(f, 96, 136, 94, 5, 'sage', 2)

ramp('sun', '#0f6c86', '#2b9ca8', '#76cbc0', '#c9ead0', '#fdf6cf')
ramp('sand', '#6a3524', '#b0693a', '#e0a354', '#f6cf83', '#fff0ba')
@place('sphinx', stand=(84, 91), air='dust')
def _(s, f):  # nine days of sand; the King and Nell found the only shade
    grade(s, T('sun', 0, 1, 2, 3, 4), 0, 60); s.f(el(28, 18, 14) & (DITHER > .5), 'sun', 4); s.disc(28, 18, 9.5, 'white', (4, 4)); s.cloud(118, 12, 20, 'sun', 3, 2)
    for x, y, w in ((22, 38, 28), (124, 44, 22)): m = po((x-w, 66), (x, y), (x+w, 66)); s.f(m, 'sand', 1); s.f(m & po((x-w, 66), (x, y), (x+w*.35, 66)), 'sand', 2); [s.f(m & re(0, q, W, q+1) & ((XX+q) % 9 < 7), 'sand', 1) for q in range(y+5, 64, 5)]
    s.hills(56, 'sand', 2, 3, .07, 1, rim=4); s.hills(64, 'sand', 3, 4, .05, 4, rim=4); s.f(YY > 74+3*np.sin(XX*.05+1), 'sand', 2); s.f((YY > 74+3*np.sin(XX*.05+1)) & (YY < 76+3*np.sin(XX*.05+1)), 'sand', 4)
    ripples(s, re(0, 64, W, H), 34, 'sand', 3, (5, 14)); ripples(s, re(0, 78, W, H), 22, 'sand', 1, (4, 11))
    # what is left of a gate
    for x, y, w in ((4, 40, 9), (30, 52, 9)): s.p(re(x, y, x+w, 78), 'sand', d=3, b=-.3); [s.f(re(x, q, x+w, q+1), 'sand', 1) for q in range(y+8, 78, 9)]
    s.p(po((-4, 34), (22, 34), (24, 41), (-4, 41)), 'sand', d=2, b=.1); s.f(re(0, 36, 19, 37), 'sand', 1); s.p(bl((40, 80), (42, 73), (50, 71), (57, 75), (56, 81)), 'sand', d=2, b=-.2); s.f(po((13, 78), (30, 78), (44, 84), (22, 84)), 'sand', 1)
    # a palm
    s.p(cv(4, (124, 84), (121, 68), (125, 52), w2=2.4), 'brown', d=1, b=.2); [s.f(cv(1, (120, y), (127, y-1)) & el(123, y, 3, 2), 'brown', 0) for y in range(58, 84, 5)]
    for q in (((125, 52), (114, 46), (108, 54)), ((125, 52), (116, 41), (106, 43)), ((125, 52), (127, 41), (120, 36)), ((125, 52), (133, 42), (140, 46)), ((125, 52), (134, 49), (138, 58))): s.p(cv(4, *q, w2=1), 'mead', d=1, b=-.3)
    s.p(el(123, 54, 1.8) | el(127, 55, 1.8), 'brown', d=1)
    # in front: tiny ones beside her paws, and tiny cards
    f.p(YY > 87+2*np.sin(XX*.06+2.6), 'sand', d=2, b=.2); ripples(f, YY > 90, 14, 'sand', 1, (5, 12)); f.f(po((36, 88), (62, 86), (66, 92), (40, 93)), 'sand', 1)
    f.p(cv(1.2, (47, 91), (45, 68)), 'brown', d=1); m = bl((32, 72), (38, 65), (46, 63), (55, 66), (60, 73), (46, 70)); f.p(m, 'red', d=2, b=.2); [f.f(cv(1.6, (45.6, 64), (x, 72)) & m, 'white', 4) for x in (38, 45, 53)]
    fellow(f, 39, 92, 'red', 14, ('gold', 3)); f.f(re(37, 77, 42, 79), 'gold', 3); f.dots(((37, 76), (39, 75), (41, 76)), 'gold', 4); f.f(re(38, 80, 41, 84), 'white', 4)
    fellow(f, 57, 92, 'dark', 14); f.p(bl((53.6, 80), (57, 75), (60.6, 80), (59.6, 84), (54.6, 84)), 'dark', d=1); f.f(re(56, 78, 59, 82), 'bone', 3); f.dots(((56, 79), (58, 79)), 'ink', 0)
    f.f(el(48, 88, 5, 1.8), 'brown', 2); f.dots(((46, 87), (49, 88)), 'white', 4); edge(f)

ramp('ledger', '#0e2127', '#1a3a3c', '#2b5852', '#588a6c', '#a6c492')
@place('demon', stand=(82, 98), air='embers', lights=((41, 70, 9),), cast=((23, 20, 104),))
def _(s, f):  # a small office with a very warm floor
    s.f(re(0, 0, W, 66), 'ledger', 1); [s.f(re(x, 0, x+3, 66), 'ledger', 2) for x in range(2, W, 8)]; s.p(re(0, 58, W, 68), 'brown', d=2, b=-.8); [s.f(re(x, 60, x+1, 67), 'brown', 0) for x in range(6, W, 12)]; s.f(re(0, 0, W, 3), 'brown', 0)
    # files, as far as one can see
    for x0, x1 in ((94, 136), (0, 34)):
        s.f(re(x0-1, 0, x1+1, 66), 'ink', 0); s.f(re(x0, 0, x1, 66), 'brown', 0)
        for y in range(-4, 66, 14):
            x = x0+1
            while x < x1-1: w = int(s.r.integers(3, 6)); h = int(s.r.integers(8, 12)); c = ('red', 'umber', 'bone', 'copper', 'red', 'dark')[int(s.r.integers(6))]; k = 1+int(s.r.integers(2)); s.f(re(x, y+12-h, min(x1-1, x+w-1), y+12), c, k); s.f(re(x, y+12-h, x+1, y+12), c, k+1); s.f(re(x+1, y+15-h, min(x1-1, x+w-2), y+17-h), 'bone', 4); x += w
            s.f(re(x0, y+12, x1, y+14), 'brown', 2); s.f(re(x0, y+12, x1, y+13), 'brown', 3)
    # a certificate and a clock with flames for hands
    s.f(re(41, 7, 63, 25), 'ink', 0); s.p(re(42, 8, 62, 24), 'gold', d=1, b=-.1); s.f(re(44, 10, 60, 22), 'bone', 4); [s.f(re(46, y, x, y+1), 'bone', 1) for y, x in ((12, 57), (14, 55), (16, 58))]; s.f(el(56, 19, 2), 'red', 2)
    s.g[el(80, 15, 9.6)] = INK; s.p(el(80, 15, 8.6), 'gold', d=2, b=-.2); s.f(el(80, 15, 6.4), 'bone', 4); s.f(cv(1.4, (80, 15), (80, 10)) | cv(1.4, (80, 15), (83.6, 17)), 'red', 1); s.dots(((80, 9), (80, 20), (74, 15), (85, 15)), 'ink', 0)
    # the floor
    s.f(re(0, 68, W, H), 'cinder', 1); planks(s, 68, H, 'fire', 68, 17, 2); planks(s, 68, H, 'fire', 68, 34, 3); [s.f(re(0, y, W, y+1) & (s.r.random((H, W)) > .25), 'fire', t) for y, t in ((68, 3), (74, 2), (82, 2), (92, 3))]; s.f(re(0, 58, W, 68) & (YY > 63) & (DITHER > .72), 'fire', 1)
    # the desk
    m = re(26, 86, W, H); f.p(m, 'brown', d=2, b=-.5); f.p(re(22, 80, W, 87), 'brown', d=2, b=.5); [f.p(re(x, 89, x+20, 99), 'brown', d=1, b=.1) for x in (32, 110)]; [f.f(re(x, 91, x+4, 93), 'gold', 3) for x in (40, 118)]
    for i in range(6): f.f(re(106-(i*5) % 3, 80-i*2, 128-(i*7) % 4, 82-i*2), 'bone', 3+(i % 2)); f.f(re(106, 81-i*2, 128, 82-i*2), 'bone', 1)
    f.p(el(118, 67, 3, 2.4) | re(116, 62, 120, 67), 'copper', d=1, b=-.2); f.p(el(118, 61, 2.6), 'copper', d=1)
    p = po((54, 84), (74, 82), (80, 91), (57, 95)); f.g[ring(p)] = INK; f.f(p, 'bone', 4); [f.f(cv(1, (x0, y), (x1, y-1.4)), 'bone', 1) for x0, x1, y in ((58, 72, 85.4), (59, 74, 87.6), (60, 68, 90))]; f.f(cv(1, (69, 91), (71, 89.4), (72, 91.6), (75, 89)), 'red', 1)
    f.p(re(44, 75, 51, 82), 'iron', d=2); f.f(re(45, 74, 50, 76), 'ink', 0);
    candle(f, 40, 80, 8, 3); edge(f)

ramp('wine', '#2a0d20', '#561a30', '#8f2a3c', '#c95a4e', '#f2a878')
@place('king', stand=(68, 96), lights=((28, 22, 9), (108, 22, 9), (40, 74, 7), (98, 74, 7)), cast=((3, 19, 103), (14, 117, 104)))
def _(s, f):  # the perfect evening
    s.f(re(0, 0, W, H), 'wine', 1); s.bricks(re(0, 0, W, 74), 'wine', 0, 8, 14); light(s, 68, 26, 60, 1, .8)
    # windows to the night, a tapestry, columns
    for x in (22, 98): m = re(x, 14, x+16, 58) | el(x+8, 14, 8, 8); s.f(kit.nd.binary_dilation(m, iterations=2), 'stone', 2); s.f(kit.nd.binary_dilation(m), 'stone', 0); grade(s, T('night', 0, 1, 2), 6, 58, m); s.dots([q for q in s.rand(7, x+1, 8, x+15, 40)], 'white', 4); s.f(re(x+7, 6, x+9, 58) | re(x, 26, x+16, 27) | re(x, 42, x+16, 43), 'stone', 0)
    s.f(re(46, 5, 90, 7), 'gold', 2); m = po((48, 7), (88, 7), (88, 62), (48, 62)); s.p(m, 'wine', d=2, b=.4); s.f(m & ring(kit.nd.binary_erosion(m, iterations=3)), 'gold', 3); s.f(m & ((XX-68)**2+(YY-23)**2 < 130) & ~((XX-68)**2+(YY-23)**2 < 100), 'gold', 2); s.p(po((61, 28), (59, 18), (64, 22), (68, 15), (72, 22), (77, 18), (75, 28)), 'gold', d=1, b=.2); s.f(re(61, 29, 75, 31), 'gold', 2)
    for x in (0, 41, 88, 129): s.column(x, 7, 0, 74, 'stone', 0)
    for x0, x1 in ((7, 41), (95, 129)): s.f(cv(2, (x0, 3), ((x0+x1)/2, 10), (x1, 3)), 'green', 1); [s.f(el(x0+(x1-x0)*q, 3+7*(1-(2*q-1)**2)*1.0, 1.8), c, 3) for q, c in ((.2, 'red'), (.4, 'gold'), (.6, 'red'), (.8, 'gold'))]
    # chandeliers
    for x in (28, 108): s.f(re(x, 0, x+1, 22), 'ink', 0); s.f(re(x-10, 23, x+11, 26), 'ink', 0); s.f(re(x-9, 24, x+10, 25), 'gold', 3); [candle(s, x+k, 23, 4, 2, False) for k in (-8, 0, 8)]
    s.f(re(0, 74, W, H), 'wine', 0)
    # high chairs, one for everybody
    for x in (44, 92): m = re(x-7, 48, x+7, 90) | el(x, 48, 7, 7); s.p(m, 'brown', d=2, b=-.4); s.p(re(x-4, 50, x+4, 74) | el(x, 50, 4, 4), 'red', d=1, b=-.6); s.p(el(x, 41, 2.4), 'gold', d=1)
    # the table
    f.p(re(0, 82, W, H), 'white', d=2, b=.4); f.f(re(0, 82, W, 84), 'white', 4); [f.f(po((x, 88), (x+4, 88), (x+2, H+2)), 'white', 2) for x in range(2, W, 13)]; f.f(re(0, 94, W, 95), 'gold', 3)
    f.p(el(68, 85, 19, 4), 'gold', d=2, b=.1); f.p(bl((53, 83), (55, 75), (64, 72), (76, 73), (84, 79), (82, 85), (66, 86)), 'copper', d=4, b=.1); f.p(cv(3.6, (78, 81), (87, 76), w2=2.4), 'copper', d=1, b=.3); f.f(el(88.4, 75.4, 1.8), 'white', 4); f.dots(((60, 76), (61, 75), (65, 74)), 'copper', 4); [f.f(el(x, 85.4, 2.6, 2), c, 2+(c == 'green')) for x, c in ((52, 'green'), (57, 'red'), (80, 'green'), (85, 'red'))]
    m = po((104, 86), (118, 80), (124, 86)); f.p(m, 'gold', d=1, b=.6); f.dots(((112, 85), (117, 83), (119, 85)), 'gold', 1)
    for x in (40, 98): candle(f, x, 86, 9, 3)
    for x in (30, 108): f.p(po((x-3, 76), (x+3, 76), (x+1, 82), (x+1, 87), (x-1, 87), (x-1, 82)), 'gold', d=1); f.f(re(x-3, 88, x+4, 89), 'gold', 1)
    [card(f, x, 89, a, 6, 6, 'wine') for x, a in ((12, -14), (17, 2), (22, 16))]; edge(f)

ramp('peach', '#3b3f78', '#7d5f9c', '#cf7f9d', '#f8b49a', '#ffe8bf')
ramp('lagoon', '#15405a', '#1f6d80', '#38a39c', '#83d6b8', '#e0f8dc')
@place('siren', stand=(92, 93), air='stars')
def _(s, f):  # every note comes back from the cliffs; no ship sails
    grade(s, T('peach', 0, 1, 2, 3, 4), 0, 58); s.stars(9, y1=14); s.disc(66, 50, 9, 'white', (4, 4)); s.f(el(66, 50, 13) & ~el(66, 50, 9) & (DITHER > .5), 'peach', 4)
    s.cloud(46, 13, 30, 'peach', 3, 2); s.cloud(84, 24, 28, 'peach', 4, 3); s.cloud(60, 34, 24, 'peach', 4, 3)
    s.f(re(0, 56, W, H), 'lagoon', 1); w = re(0, 56, W, H); s.f(re(0, 56, W, 57), 'lagoon', 3); [s.f(re(int(66-k), y, int(66+k), y+1), 'peach', 4) for y, k in ((57, 9), (59, 6), (61, 10), (63, 5), (65, 7), (68, 4), (71, 5))]; ripples(s, w, 34, 'lagoon', 2, (4, 12)); ripples(s, w, 14, 'lagoon', 3, (2, 7))
    # the ship, its sails asleep
    s.f(el(46, 66.4, 13, 1.6), 'lagoon', 0); h = po((33, 58), (59, 58), (55, 66), (38, 66)); s.g[ring(h)] = INK; s.p(h, 'brown', d=2, b=.1); s.f(re(35, 60, 57, 61), 'gold', 3); s.f(re(45, 28, 47, 58), 'brown', 0); s.f(cv(1, (32, 57), (24, 51)), 'brown', 0)
    for q in (((36, 33), (56, 33), (54, 41), (52, 43), (46, 41), (40, 43), (38, 41)), ((34, 44), (58, 44), (55, 53), (52, 55), (46, 53), (40, 55), (37, 53))): m = po(*q); s.g[ring(m)] = INK; s.p(m, 'white', d=2, b=-.1); s.f(m & (XX % 6 < 2), 'red', 2)
    s.f(po((47, 27), (54, 29), (47, 31)), 'red', 2)
    # the cliffs, and her song between them
    for side, b in ((lambda m: m, 0), (flip, -.6)):
        for q, k in (((( -4, 100), (-4, -4), (14, -4), (18, 8), (13, 18), (20, 28), (15, 42), (21, 54), (18, 66), (26, 78), (22, 100)), -.2),):
            m = side(po(*q)); s.p(m, 'crag', d=6, b=b+.2)
            for y in (6, 17, 27, 41, 53, 66, 77): s.f(side(cv(1.2, (-2, y+4), (8, y+1), (20, y+3))) & m, 'crag', 1); s.f(side(cv(1, (-2, y+5), (8, y+2), (17, y+4))) & m, 'crag', 3 if b == 0 else 2)
            s.p(side(bl((-4, -6), (16, -5), (17, 1), (8, 3), (-4, 4))), 'mead', d=2, b=-.3)
    def note(x, y, q, two=False):
        s.f(el(x, y+6, 2, 1.6), *q); s.f(re(x+1, y-1, x+2, y+6), *q)
        if two: s.f(el(x+6, y+5, 2, 1.6), *q); s.f(re(x+7, y-2, x+8, y+5), *q); s.f(po((x+1, y-1), (x+8, y-2.6), (x+8, y), (x+1, y+1.6)), *q)
        else: s.f(po((x+1, y-1), (x+5, y+2), (x+4, y+3), (x+1, y+1.6)), *q)
    for x, y, two in ((102, 18, 1), (84, 8, 0), (60, 20, 0)): note(x-7, y+3, ('peach', 1), two); note(x, y, ('white', 4), two)
    # waves, a flat rock, and every card twice
    f.f(YY > 81.5+1.6*np.sin(XX*.38), 'lagoon', 4); f.f(YY > 83+1.6*np.sin(XX*.38), 'lagoon', 2); f.f(YY > 88+1.3*np.sin(XX*.3+2), 'lagoon', 1); ripples(f, YY > 86, 24, 'lagoon', 3, (4, 10))
    m = bl((10, 100), (10, 88), (22, 81), (44, 80), (58, 84), (64, 92), (62, 100)); f.p(m, 'crag', d=4, b=.5); f.f(ring(kit.nd.binary_dilation(m)) & (YY > 90), 'lagoon', 4); [card(f, x+o, y-o*.6, a, 7, 6.4, None, c) for x, y, a, c in ((20, 88, -10, 'red'), (34, 86, 0, ('teal', 1)), (48, 88, 10, 'red')) for o in (3, 0)]; edge(f)

ramp('grave', '#0a1220', '#142b38', '#275059', '#568787', '#abd4bd')
@place('lich', stand=(86, 98), air='stars', lights=((52, 67, 13),), cast=((10, 19, 104),))
def _(s, f):  # one crypt, one table, one candle
    grade(s, T('grave', 0, 1, 2, 3), 0, 62); s.stars(26, y1=34); s.f(re(0, 56, W, H), 'grave', 1); ripples(s, re(0, 56, W, 70), 22, 'grave', 3, (4, 11)); s.f(re(0, 56, W, 57), 'grave', 4); s.disc(30, 18, 8, 'grave', (4, 4)); s.f(el(30, 18, 11) & ~el(30, 18, 8) & (DITHER > .5), 'grave', 3)
    s.cloud(20, 28, 30, 'grave', 2, 1); s.cloud(56, 12, 24, 'grave', 1, 0); [s.f(re(int(30-k), y, int(30+k), y+1), 'grave', 4) for y, k in ((58, 6), (60, 4), (62, 5), (65, 3))]
    s.p(bl((-10, 100), (-8, 78), (16, 70), (50, 66), (90, 64), (140, 64), (146, 100)), 'grave', d=4, b=-.3); speck(s, re(0, 70, W, H), 60, 'grave', 3, 2); speck(s, re(0, 70, W, H), 50, 'grave', 1, 3)
    # the crypt
    s.f(re(54, 24, 120, 84), 'ink', 0); m = re(55, 28, 119, 84); s.p(m, 'slate', d=2, b=.1); s.bricks(m, 'slate', 1, 7, 12); r = po((49, 29), (87, 6), (125, 29)); s.g[ring(r)] = INK; s.p(r, 'slate', d=3, b=.4); i = po((60, 26), (87, 10), (114, 26)); s.p(i, 'slate', d=2, b=-.8)
    s.p(el(87, 20, 4, 4) | re(85, 22, 90, 26), 'bone', d=2, b=.1); s.dots(((85, 20), (86, 20), (88, 20), (89, 20), (87, 23)), 'ink', 0); s.p(re(48, 28, 126, 32), 'slate', d=1, b=.7)
    d = re(68, 40, 106, 86) | el(87, 42, 19, 9); s.f(kit.nd.binary_dilation(d, iterations=2), 'slate', 3); s.f(kit.nd.binary_dilation(d), 'ink', 0); grade(s, T('grave', 0, 1, 2), 30, 90, d)
    for x in (56, 111): s.column(x, 7, 32, 84, 'slate', 0)
    s.f(cv(1.6, (124, 31), (121, 44), (125, 56)), 'sage', 1); [s.f(el(x, y, 2, 1.5), 'sage', 2) for x, y in ((122, 34), (120, 40), (123, 46), (123, 53), (117, 31), (126, 40))]
    [s.p(bl((x, y-h), (x+w, y-h*.4), (x+w*.7, y), (x-w*.7, y), (x-w, y-h*.4)), 'grave', d=2, b=-1) for x, y, h, w in ((44, 72, 44, 5), (131, 74, 54, 5.6), (4, 76, 40, 5))]
    for x, y in ((34, 74), (46, 80)): s.p(re(x-4, y-9, x+4, y) | el(x, y-9, 4, 4), 'slate', d=1, b=-.1); s.f(re(x-2, y-8, x+2, y-7) | re(x-2, y-5, x+2, y-4), 'slate', 0)
    # the table, the candle
    f.p(bl((34, 90), (40, 84), (62, 82), (100, 82), (124, 85), (128, 91), (80, 95)), 'slate', d=2, b=.8); f.p(re(46, 92, 118, H), 'slate', d=3, b=-.7); light(f, 52, 86, 20, 1, .4)
    f.f(re(47, 73, 57, 85), 'ink', 0); f.p(re(48, 74, 56, 85) | el(52, 85, 5, 1.6), 'bone', d=2, b=.6); f.f(el(52, 67, 6, 9) & (DITHER > .5), 'fire', 3); wick(f, 52, 74, 3, 12); f.p(re(46, 74, 48, 80), 'bone', d=1, b=.6)
    [card(f, x, y, a, 7, 5.6, k) for x, y, a, k in ((66, 88, -14, None), (76, 87, 4, 'purple'), (106, 88, 14, None))]; edge(f); grass(f, 0, 44, 95, 6, 'grave', 2); grass(f, 120, 136, 95, 6, 'grave', 2)
    f.g[el(52, 67, 7.4, 10.4) & (f.g == INK) & (YY < 73)] = '.'

ramp('tent', '#1e1030', '#3c1f56', '#6b3a86', '#a86bb8', '#e2b5de')
@place('jester', stand=(72, 98), lights=((20, 64, 14), (112, 66, 14), (99, 34, 4)), cast=((27, 122, 103, True),))
def _(s, f):  # a thousand candles, one table, and the wheel
    c = (68, -14)
    for i in range(-1, 23): a, b = np.pi*i/22, np.pi*(i+1)/22; s.f(po(c, (68+190*np.cos(a), -14+190*np.sin(a)), (68+190*np.cos(b), -14+190*np.sin(b))), *(('tent', 1) if i % 2 else ('wine', 2)))
    s.f(s.g == '.', 'tent', 1); s.dk((np.hypot(XX-68, (YY-30)*1.2) > 58-8+16*DITHER), 1); s.p(re(66, 0, 71, 70), 'gold', d=1, b=-.9)
    for i in range(12): x = i*12+1; y = 15+int(5*np.sin((x+4)/21)); s.f(po((x-1, y-1), (x+8, y-1), (x+3.5, y+7)), ('red', 'gold', 'teal', 'bone')[i % 4], 3); s.f(re(x-3, y-2, x+10, y-1), 'ink', 0)
    # a hole in the cloth: the tower behind the tent, and its light
    m = po((90, 26), (104, 23), (107, 44), (99, 40), (92, 46)); s.f(kit.nd.binary_dilation(m), 'ink', 0); s.f(m, 'night', 3); s.f(re(97, 30, 102, 48) & m, 'night', 0); s.f(po((94, 31), (99.5, 24), (105, 31)) & m, 'night', 0); s.f(re(98, 32, 101, 36), 'fire', 4); s.dots(((93, 30), (105, 28)), 'white', 4)
    # the wheel
    s.f(re(24, 50, 28, 80), 'ink', 0); s.f(re(25, 50, 27, 80), 'brown', 2); s.g[el(26, 40, 20.4)] = INK; s.p(el(26, 40, 19.4), 'gold', d=2)
    for i in range(10): a, b = np.pi*i/5+.2, np.pi*(i+1)/5+.2; m = po((26, 40), (26+30*np.cos(a), 40+30*np.sin(a)), (26+30*np.cos(b), 40+30*np.sin(b))) & el(26, 40, 16); s.f(m, ('red', 'bone', 'teal', 'gold', 'purple')[i % 5], 2+(i % 5 in (1, 2)))
    for i in range(10): a = np.pi*i/5+.2; s.f(cv(1, (26, 40), (26+15.6*np.cos(a), 40+15.6*np.sin(a))), 'ink', 0); s.f(el(26+17.8*np.cos(a), 40+17.8*np.sin(a), 1.3), 'white', 4)
    s.g[el(26, 40, 4.6)] = INK; s.p(el(26, 40, 3.8), 'gold', d=2, b=.4); s.f(po((22, 17), (30, 17), (26, 25)), 'ink', 0); s.f(po((23.4, 18), (28.6, 18), (26, 23)), 'red', 3)
    # steps full of candles
    for y, b in ((66, -.9), (74, -.6), (83, -.3)): s.p(re(0, y, W, H), 'wine', d=1, b=b)
    for y, h0 in ((66, 5), (74, 6), (83, 7)):
        for x in range(2+(y % 3)*2, W, 7): candle(s, x+int(s.r.integers(-1, 2)), y, h0-int(s.r.integers(0, 3)), 2, False)
    # the table
    f.p(re(24, 87, 112, H), 'wine', d=2, b=-.1); f.f(re(24, 93, 112, 94), 'gold', 3); [f.f(po((x, 94), (x+6, 94), (x+3, 97)), 'gold', 2) for x in range(24, 112, 8)]; f.p(po((26, 83), (110, 83), (114, 89), (22, 89)), 'hedge', d=1, b=.4); f.f(re(22, 88, 114, 90), 'gold', 2)
    [card(f, x, y, a, 7, 5.4, k) for x, y, a, k in ((36, 86, -20, 'purple'), (43, 85.6, 0, 'purple'), (50, 86, 20, 'purple'), (98, 86, 8, None))]
    for x, y in ((106, 86), (106, 84), (30, 86)): f.p(el(x, y, 2.8, 1.5), 'gold', d=1, b=.4)
    edge(f)

ramp('deep', '#2b1846', '#5a2b5e', '#9a4867', '#dd7f6a', '#fbc98f')
@place('wizard', stand=(68, 88), air='dust', lights=((68, 78, 18),), cast=(('lich', 21, 104), ('jester', 115, 104)))
def _(s, f):  # the last tower room: the first table, and one lamp
    s.f(re(0, 0, W, H), 'umber', 0); s.bricks(re(0, 0, W, H), 'night', 0, 8, 13); light(s, 68, 70, 74, 1, .85); light(s, 68, 74, 46, 1, .85)
    # the round window, the sea of stars, the road one has come
    o = el(68, 36, 26, 27); s.f(kit.nd.binary_dilation(o, iterations=3), 'ink', 0); s.p(kit.nd.binary_dilation(o, iterations=2) & ~o, 'gold', d=1, b=-.4); grade(s, T('deep', 0, 1, 2, 3, 4), 2, 62, o); st = [q for q in s.rand(40, 42, 8, 94, 34) if o[q[1], q[0]]]; s.dots(st, 'white', 4); s.dots(st[::3], 'deep', 4)
    s.f(o & (YY > 51+2.6*np.sin(XX*.22)), 'deep', 1); s.f(o & (YY > 55+2*np.sin(XX*.3+2)), 'deep', 0); [s.dots(((x, y),), 'fire', 3) for x, y in ((52, 58), (60, 56), (80, 57), (86, 54))]
    for q in (((68, 8), (68, 64)), ((42, 36), (94, 36))): s.f(cv(1.8, *q) & o, 'ink', 0)
    # shelves: ink, letters, and a small box for everybody
    for x0, x1 in ((2, 34), (102, 134)):
        for y in (15, 31, 47): 
            s.f(re(x0, y, x1, y+3), 'ink', 0); s.p(re(x0, y, x1, y+2), 'brown', d=1, b=.3); x = x0+1
            while x < x1-5:
                k = int(s.r.integers(4)); w = (4, 5, 6, 5)[k]
                if k == 0: s.p(re(x, y-5, x+4, y) | re(x+1, y-7, x+3, y-5), ('purple', 'teal', 'red')[x % 3], d=1, b=.2); s.f(re(x+1, y-8, x+3, y-6), 'brown', 3)
                elif k == 1: [s.f(re(x, y-2-i*2, x+5, y-1-i*2), 'bone', 4-i % 2) for i in range(4)]; s.dots(((x+2, y-8),), 'red', 2)
                elif k == 2: s.p(re(x, y-6, x+6, y), 'fur', d=1, b=-.1); s.dots(((x+2, y-3), (x+3, y-3)), 'gold', 4)
                else: s.p(re(x, y-10, x+2, y), ('wine', 'teal')[x % 2], d=1); s.p(re(x+2, y-9, x+4, y), 'umber', d=1, b=.4)
                x += w+1
    s.f(re(0, 66, W, H), 'umber', 0)
    # the table: older than everything
    f.p(re(0, 90, W, H), 'brown', d=1, b=-1); f.p(bl((-10, 88), (20, 83), (68, 84), (116, 83), (146, 88), (120, 92), (68, 95), (16, 92)), 'brown', d=2, b=.4); light(f, 68, 84, 40, 1, .3); f.f(cv(1, (0, 88), (50, 85), (136, 88)), 'brown', 1); f.f(cv(1, (10, 91), (70, 90), (126, 91)), 'brown', 1)
    [card(f, x, y, a, 7, 5.6, k) for x, y, a, k in ((23, 87, -16, 'purple'), (32, 86.4, 2, 'purple'), (96, 86, -4, 'purple'), (105, 87, 14, None))]
    f.f(el(68, 91, 13, 4) & (DITHER > .5), 'fire', 4); m = po((62, 86.6), (74, 86.6), (76, 95), (60, 95)); f.g[ring(m)] = INK; f.f(m, 'white', 4); f.f(m & ring(kit.nd.binary_erosion(m)), 'gold', 3)
    f.p(cv(3, (46, 78), (42, 68), (35, 62), w2=1), 'white', d=1, b=.4); f.p(re(43, 80, 51, 88), 'night', d=2, b=.5); f.p(re(45, 77, 49, 80), 'night', d=1, b=.9); edge(f)

@place('by', stand=None, air='fireflies', lights=((103, 61, 9),))
def _(s, f):  # the long way round, at night, with your shoes in your hand
    grade(s, T('night', 0, 1, 2, 3), 0, 66); s.stars(40, y1=44); s.disc(34, 24, 13, 'bone', (4, 4)); s.f(el(34, 24, 17) & ~el(34, 24, 13) & (DITHER > .5), 'night', 4); [s.f(el(x, y, a, b), 'bone', 3) for x, y, a, b in ((29, 20, 3, 2.4), (40, 28, 2, 1.6), (35, 31, 2.4, 1.4))]
    s.cloud(58, 30, 30, 'night', 3, 2); s.cloud(118, 14, 30, 'night', 2, 1); s.hills(52, 'night', 1, 4, .08, 1); s.hills(60, 'moor', 0, 3, .11, 3)
    # the table one doesn't go to: a lamp in the valley, and somebody waiting
    s.f(el(103, 66, 24, 10), 'moor', 1); s.f(el(103, 66, 16, 6.4), 'moor', 2); s.f(el(103, 66, 10, 4), 'moor', 3)
    [s.pine(x, y, h, 'night', 0) for x, y, h in ((74, 66, 18), (80, 70, 14), (126, 66, 20), (133, 72, 24), (120, 60, 12))]
    s.f(re(97, 63, 110, 65), 'brown', 3); s.f(re(98, 65, 100, 70) | re(107, 65, 109, 70), 'brown', 0); s.f(re(102, 57, 106, 63), 'ink', 0); s.f(re(103, 58, 105, 63), 'fire', 4); fellow(s, 93, 70, 'purple', 13, ('red', 2)); fellow(s, 114, 70, 'teal', 11); s.dots(((99, 62), (108, 62)), 'white', 4)
    # the path along the ridge
    m = bl((-10, 110), (-8, 70), (16, 68), (40, 74), (70, 84), (110, 84), (146, 78), (150, 110)); s.p(m, 'moor', d=4, b=-.9); road = po((-4, 78), (18, 76), (40, 81), (70, 90), (104, 91), (136, 86), (136, 91), (104, 97), (66, 97), (36, 88), (16, 82), (-4, 85)); s.f(road & m, 'night', 3); s.f(road & under(~road, 1) & m, 'night', 4); speck(s, road & m, 14, 'night', 2, 3); speck(s, m & ~road, 50, 'moor', 2, 2)
    # you, on tiptoe
    x, y = 46, 83; s.f(po((x-8, y+2), (x+8, y+3), (x+26, y+9), (x+10, y+8)), 'night', 2)
    b = cv(3.4, (x-1, y-14), (x-5, y-7), (x-7, y-1), w2=2.4) | cv(3.4, (x+2, y-14), (x+7, y-10), (x+6, y-2), w2=2.4); s.f(ring(b), 'ink', 0); s.p(b, 'dark', d=1, b=.2, line=False); s.f(el(x-6, y, 2.4, 1.3) | el(x+7.4, y-1, 2.6, 1.3), 'skin', 3)
    c = po((x-3, y-28), (x+5, y-28), (x+7, y-11), (x-7, y-11)); s.f(ring(c), 'ink', 0); s.p(c, 'water', d=2, b=-.3, line=False); a = cv(3, (x+3, y-26), (x+10, y-22), (x+15, y-26), w2=2.4); s.f(ring(a), 'ink', 0); s.p(a, 'water', d=1, b=.2, line=False); s.f(el(x+15.6, y-27, 1.9), 'skin', 3)
    for i in (0, 4): q = po((x+13+i, y-24), (x+16+i, y-24), (x+16+i, y-20), (x+20+i, y-18), (x+20+i, y-16), (x+13+i, y-16)); s.f(ring(q), 'ink', 0); s.p(q, 'brown', d=1, b=.4, line=False)
    s.f(cv(1, (x+15.6, y-27), (x+15, y-23)) | cv(1, (x+16, y-27), (x+19, y-23)), 'bone', 3)
    a = cv(3, (x-2, y-26), (x-8, y-22), (x-11, y-26), w2=2.2); s.f(ring(a), 'ink', 0); s.p(a, 'water', d=1, b=-.5, line=False); s.f(el(x-11.4, y-27, 1.8), 'skin', 3)
    k = el(x-6, y-21, 4.6, 5.4); s.f(ring(k), 'ink', 0); s.p(k, 'fur', d=2, b=-.2, line=False)
    h = el(x+1.6, y-32.6, 4.4, 4.6); s.f(ring(h), 'ink', 0); s.p(h, 'skin', d=2, line=False); s.f(h & (XX < x) & (YY < y-31), 'brown', 1); s.dots(((x+4, y-33),), 'ink', 0); h = el(x+1, y-36, 8, 1.8) | re(x-3, y-41, x+5, y-36); s.f(ring(h), 'ink', 0); s.p(h, 'brown', d=1, b=.2, line=False); s.f(re(x-3, y-38, x+5, y-37), 'red', 2)
    bare(s, 8, 84, 72, 'night', 0, 8); grass(s, 0, 60, 94, 6, 'moor', 1); grass(s, 60, 136, 95, 5, 'moor', 1); blades(s, 108, 136, 95, 16, 'night', (0, 0))

ramp('hope', '#3c4c86', '#7f7fb4', '#d79fb6', '#fbcf9f', '#fff6d2')
@place('end0', stand=None, air='dust', lights=((68, 84, 20),), cast=(('giant', 68, 95), ('goblin', 22, 99), ('queen', 113, 99)))
def _(s, f):  # morning in the tower: the faces step out of the pack
    s.f(re(0, 0, W, H), 'umber', 1); s.bricks(re(0, 0, W, H), 'umber', 0, 8, 13); speck(s, re(0, 0, W, 60), 20, 'umber', 2, 4)
    o = el(68, 32, 30, 34); s.f(kit.nd.binary_dilation(o, iterations=3), 'ink', 0); s.p(kit.nd.binary_dilation(o, iterations=2) & ~o, 'gold', d=1); grade(s, T('hope', 0, 1, 2, 3, 4), 0, 56, o); s.f(o & el(68, 52, 14), 'hope', 4)
    for a in np.linspace(3.3, 6.12, 10): s.f(po((68, 54), (68+80*np.cos(a-.07), 54+80*np.sin(a-.07)), (68+80*np.cos(a+.07), 54+80*np.sin(a+.07))) & o & (DITHER > .5), 'hope', 4)
    s.f(re(0, 66, W, H), 'umber', 1)
    for a in (2.62, 2.9, .24, .52): s.dk(po((68, 34), (68+110*np.cos(a-.08), 34+110*np.sin(a-.08)), (68+110*np.cos(a+.08), 34+110*np.sin(a+.08))) & ~kit.nd.binary_dilation(o, iterations=3), -1, ('umber',))
    # their cards, empty again
    for x, y, a in ((22, 52, -7), (113, 52, 7)): card(s, x, y, a, 42, 62, None, ('bone', 4)); t0 = np.radians(a); u, v = (XX+.5-x)*np.cos(t0)+(YY+.5-y)*np.sin(t0), -(XX+.5-x)*np.sin(t0)+(YY+.5-y)*np.cos(t0); m = (abs(u) < 21) & (abs(v) < 31); s.f(m, 'white', 4); s.f((abs(u) < 18) & (abs(v) < 28), 'gold', 3); s.f((abs(u) < 17) & (abs(v) < 27), 'bone', 4); s.f((abs(u) < 17) & (abs(v) < 27) & (u+v*.6 > 14), 'bone', 3)
    # the pack
    f.p(re(0, 88, W, H), 'brown', d=2, b=.3); f.f(re(0, 90, W, 91), 'brown', 1)
    for i in range(5): m = po((52, 93-i*2), (82, 93-i*2), (86, 97-i*2), (48, 97-i*2)); f.g[ring(m)] = INK; f.f(m, 'bone', 3)
    m = po((54, 82), (80, 82), (87, 88), (47, 88)); f.g[ring(m)] = INK; f.f(m, 'fire', 4); f.f(m & ring(kit.nd.binary_erosion(m)), 'gold', 3)
    [card(f, x, y, a, 9, 7, k) for x, y, a, k in ((12, 92, -14, None), (28, 91, 10, 'purple'), (102, 92, -8, 'purple'), (122, 91, 16, None))]; edge(f)

@place('end1', stand=None, air='petals', lights=((30, 20, 6), (66, 24, 6), (104, 20, 6)), cast=((3, 19, 100), ('wizard', 66, 98), ('hydra', 114, 100)))
def _(s, f):  # nine games lost in a row, and never such an evening; there is cake
    grade(s, T('hope', 0, 1, 2, 3, 4), 0, 62); s.cloud(28, 10, 28, 'hope', 3, 2); s.cloud(104, 34, 26, 'hope', 4, 3); s.cloud(58, 40, 24, 'hope', 4, 3); s.hills(54, 'hope', 1, 3, .1, 1); s.hills(60, 'mead', 1, 3, .12, 3); s.hills(66, 'mead', 2, 2, .1, 1); s.f(re(0, 70, W, H), 'mead', 2); speck(s, re(0, 66, W, H), 50, 'mead', 3, 2)
    # the tent, its door open to the day; and the Jester, who writes
    t = po((74, 66), (80, 34), (103, 10), (126, 34), (134, 66)); s.g[ring(t)] = INK
    for i in range(9): m = po((103, 8), (68+i*8, 68), (76+i*8, 68)) & t; s.f(m, *(('tent', 2) if i % 2 else ('bone', 3)))
    s.f(t & (YY > 33) & (YY < 35), 'gold', 3); [s.f(po((x, 35), (x+6, 35), (x+3, 40)) & t, 'gold', 2) for x in range(76, 130, 7)]; s.f(po((95, 66), (103, 40), (112, 66)), 'tent', 0); s.f(re(103, 2, 104, 11), 'ink', 0); s.f(po((104, 2), (111, 4), (104, 7)), 'red', 2)
    # lanterns on a string
    s.f(cv(1.5, (-2, 12), (30, 17), (66, 20), (104, 16), (138, 8)), 'ink', 0)
    for x, y, c in ((14, 16, 'teal'), (30, 18, 'fire'), (48, 20, 'red'), (66, 21, 'fire'), (85, 20, 'teal'), (104, 17, 'fire'), (122, 13, 'red')): m = el(x, y+4, 3.6, 4); s.g[ring(m)] = INK; s.p(m, c, d=2, b=.6, lo=2)
    leafage(s, 2, 40, 12, 14, 'mead', 16, 4.4, 0) ; s.p(re(0, 50, 4, 72), 'brown', d=1, b=-.4)
    # the table, the cake, the letters
    f.p(re(0, 85, W, H), 'white', d=2, b=.4); f.f(re(0, 85, W, 87), 'white', 4); f.f(re(0, 92, W, 93) | re(0, 95, W, 96), 'rose', 2); [f.f(re(x, 87, x+1, H), 'white', 2) for x in range(6, W, 12)]
    f.p(el(42, 86, 15, 3.4), 'gold', d=1, b=.2); f.p(re(31, 74, 53, 85) | el(42, 85, 11, 2.6), 'umber', d=3, b=.6); f.f(re(31, 79, 53, 81), 'rose', 3); f.p(el(42, 74, 11, 3), 'white', d=1, b=.8); [f.f(el(x, 76.4+(x % 3), 1.8, 2.4), 'white', 4) for x in range(32, 54, 4)]
    for x in (35, 42, 49): f.f(re(x-1, 66, x+1, 74), ('rose', 'teal', 'gold')[(x-35)//7], 3); wick(f, x, 66, 1.5, 5)
    [card(f, x, y, a, 7, 6, k) for x, y, a, k in ((68, 90, -14, None), (76, 89.4, 6, None), (90, 90, 12, 'purple'), (12, 91, -8, 'purple'))]
    for x, y in ((106, 92), (110, 89), (107, 86)): m = re(x-8, y-4, x+8, y+4); f.g[ring(m)] = INK; f.f(m, 'white', 4); f.f((cv(1, (x-8, y-4), (x, y+1)) | cv(1, (x+7, y-4), (x, y+1))) & m, 'white', 2); f.f(el(x, y, 1.7), 'red', 2)
    edge(f)

ramp('hat', '#0d0c1e', '#1b1c3a', '#30335c', '#565e94', '#a3b0dc')
@place('end2', stand=None, air='dust', lights=((22, 66, 18), (74, 76, 7)))
def _(s, f):  # at home: the hat on its nail, the empty card, a knock, and one more chair
    s.f(re(0, 0, W, 70), 'plaster', 2); light(s, 26, 58, 44, 1, .9); s.dk((XX > 96+10*DITHER) & (YY < 70), 1); s.p(re(0, 0, W, 6), 'brown', d=2, b=-.7); [s.p(re(x, 0, x+5, 70), 'brown', d=1, b=-.6) for x in (44, 92)]; s.f(re(0, 70, W, H), 'umber', 2); planks(s, 70, H, 'umber', 68, 18, 1); light(s, 24, 76, 40, 1, .4, on=('umber',))
    # the fireplace
    s.f(re(0, 30, 41, 78), 'ink', 0); m = re(0, 34, 40, 77); s.p(m, 'stone', d=2, b=0); s.bricks(m, 'stone', 1, 6, 9); s.p(re(0, 29, 43, 34), 'brown', d=1, b=.3); d = re(7, 52, 33, 77) | el(20, 52, 13, 8); s.f(kit.nd.binary_dilation(d), 'stone', 0); s.f(d, 'ink', 0); [s.flame(x, 76, w, h) for x, w, h in ((13, 9, 14), (26, 9, 13), (20, 12, 22))]; s.p(re(9, 73, 31, 77), 'brown', d=1, b=-.4)
    s.p(re(0, 0, 38, 29), 'plaster', d=2, b=-.2); s.p(bl((6, 29), (5, 23), (9, 20), (14, 22), (15, 29)), 'copper', d=2, b=.1); s.p(cv(1.4, (14, 24), (19, 21)), 'copper', d=1); candle(s, 33, 29, 7, 3)
    # the hat on its nail, over a shelf with the old pack and the card
    s.f(re(68, 10, 70, 14), 'iron', 3); m = bl((50, 38), (57, 34.6), (69, 36), (81, 34.6), (89, 38), (69, 41)) | bl((58, 37), (61, 27), (64, 17), (68, 11), (73, 11), (76, 15), (74, 18), (77, 27), (81, 37), (69, 39)); s.g[ring(m)] = INK; s.p(m, 'hat', d=4, b=.3); s.p(bl((50, 38), (57, 35.6), (69, 37), (81, 35.6), (89, 38), (69, 41)), 'hat', d=2, b=.8)
    card(s, 64, 27, -14, 6, 9, None, ('bone', 3)); card(s, 68.4, 26.4, 4, 6, 9); s.p(cv(3.4, (58.6, 33.6), (69, 35.6), (80, 33.6)), 'gold', d=1, b=0); s.p(re(73, 20, 77, 24), 'fur', d=1)
    s.f(re(49, 58, 91, 62), 'ink', 0); s.p(re(50, 58, 90, 61), 'brown', d=1, b=.5); [s.f(re(x, 61, x+2, 65), 'brown', 0) for x in (54, 84)]
    for i in range(4): m = re(54, 55-i*2, 65, 57-i*2); s.g[ring(m)] = INK; s.f(m, 'bone', 3)
    s.f(re(54, 48, 65, 50), 'teal', 2); s.g[ring(re(54, 48, 65, 50)) & (YY < 49)] = INK
    card(s, 77, 50.4, 6, 11, 15, None, ('white', 4)); q = re(73, 45, 81, 56); s.f(q & ring(kit.nd.binary_erosion(q)), 'gold', 3)
    # the door, a crack open: evening, leaves, and a shadow that knocks
    s.f(re(100, 14, 134, 78), 'ink', 0); s.p(re(101, 15, 133, 78), 'brown', d=1, b=-.5); g = re(104, 19, 130, 78); grade(s, T('autumn', 1, 2, 3, 4), 19, 66, g); s.f(g & (YY > 64), 'field', 1)
    k = po((106, 78), (107, 57), (110, 53), (117, 53), (120, 57), (121, 78)) | el(113.6, 48, 3.8, 4.6) | po((106.5, 46), (121, 46), (116.4, 43), (116, 37), (111, 37), (110.4, 43)) | cv(2.6, (108, 57), (105, 62), (106, 54), w2=2); s.f(ring(k) & g, 'fire', 4); s.f(k & g, 'dusk', 0)
    dr = po((122, 16), (132, 19), (132, 78), (122, 85)); s.g[ring(dr)] = INK; s.p(dr, 'copper', d=1, b=-.4); s.f(cv(1, (127, 18), (127, 82)) & dr, 'copper', 0); s.f(re(122, 30, 132, 32) & dr | re(122, 66, 132, 68) & dr, 'iron', 1); s.f(el(124, 52, 1.3), 'gold', 4)
    s.f(po((104, 78), (117, 78), (104, 96), (82, 96)), 'umber', 4) ; [s.f(re(x, y, x+2, y+1), 'autumn', 2) for x, y in ((98, 86), (106, 82), (92, 92), (110, 80))]
    # the table, and one more chair
    for x, b in ((34, 0), (100, .5)):
        f.p(re(x, 60, x+3, H) | re(x+13, 60, x+16, H), 'fur', d=1, b=b-.2); f.p(re(x, 62, x+16, 66) | re(x, 70, x+16, 73), 'fur', d=1, b=b)
    f.p(bl((40, 88), (52, 82), (76, 81), (92, 83), (100, 88), (84, 93), (56, 93)), 'fur', d=2, b=.5); f.p(re(66, 92, 74, H), 'fur', d=1, b=-.6); [card(f, x, y, a, 7, 5.4, k) for x, y, a, k in ((52, 87, -14, None), (62, 86, 4, 'teal'), (84, 88, 16, None))]
    candle(f, 74, 87, 8, 3); edge(f)
