"""The pictures of the Clockwork Court's story (places_kit.py). What happens there: apps/web/src/themes/clockwork/tale.ts.

The way leads once through the city and once through a day and a night: every place has one light and one palette of its own.
Air and haze are materials like any other (kit.ramp: five tones from deep to bright), so what is far away is painted as a volume too,
only in the colours of the fog. Skies are flat bands with a thin dithered seam: that looks calm and keeps the file small."""
import numpy as np
import kit
from kit import LET, TONE, ramp, ring
from clockwork_scenes import *
from places_kit import gallery
PLACE, place = gallery()
W, H = 136, 96
nd = kit.nd
CHECK = np.indices((H, W)).sum(0) % 2 == 0
sin, cos, rad = np.sin, np.cos, np.radians

# ---- the colours of the journey: five tones each, from deep to bright
ramp('night', '#0c1024', '#161f3f', '#26365f', '#40578a', '#7490b4')
ramp('eve', '#1d2c4a', '#3a4c68', '#74778a', '#c79a80', '#f8cd8c')      # a foggy evening sky
ramp('town', '#1a1f38', '#2b3553', '#46526e', '#6d7485', '#a59a94')     # houses in it
ramp('parl', '#231422', '#4a2830', '#7d4638', '#b87a4a', '#eab978')     # a room where it is always about five
ramp('murk', '#141b24', '#26343c', '#46585c', '#74887f', '#b3bfa6')    # fog between houses, after dark
ramp('dusk', '#1b1a3c', '#3d3363', '#7d5480', '#d77f74', '#fbbf80')      # the last light over the roofs
ramp('slate', '#15162b', '#272a48', '#3f4568', '#666d8e', '#9da3b8')
ramp('clay', '#3a1d20', '#6d3a2b', '#a5673b', '#d29a56', '#f0cd8b')      # the ground under the city
ramp('soil', '#160f18', '#2a1b24', '#45292b', '#694136', '#926046')
ramp('leaf', '#173b35', '#2c6646', '#5a9a4e', '#a5cd62', '#e6f2a0')      # a garden in the morning
ramp('mist', '#6f9ba0', '#93bdb4', '#b9d9c4', '#dcecd0', '#fbfae0')
ramp('pane', '#2f6d78', '#5aa3a4', '#93cfc4', '#cdeedd', '#ffffff')
ramp('cream', '#8a5a62', '#c48c80', '#e8bf9f', '#f8e2bf', '#fff8e4')     # five o'clock
ramp('rose', '#5c2440', '#a0425a', '#d8727a', '#f2a8a0', '#ffdccb')
ramp('mint', '#24524e', '#4b8a7c', '#84bea2', '#bfe2c4', '#ecfae2')
ramp('acid', '#0f2b2a', '#1c5043', '#3d8a4c', '#8fcf4a', '#e9ff9a')     # a green light nobody has explained yet
ramp('lab', '#101a26', '#1a2c38', '#2c4852', '#527374', '#93b3a0')
ramp('storm', '#151b26', '#2a3743', '#4b5e6a', '#7b8e93', '#b4c0ba')    # rain on iron
ramp('oil', '#0b0b16', '#171b2d', '#272d49', '#474d75', '#8c88b0')      # water that is mostly something else
ramp('sulf', '#17241f', '#2c4238', '#5a6f4e', '#a19d5e', '#e6d38a')     # fog over a harbour
ramp('deep', '#06202f', '#0e3a4e', '#1a6070', '#3b9793', '#a0dcbc')     # daylight that has come a long way down
ramp('coral', '#4a1a3a', '#8f2f56', '#d6566a', '#f58f7e', '#ffd0b0')
ramp('rust', '#1c0c1b', '#3d1631', '#6d2742', '#ac4a4c', '#efa274')     # warm, damp, and somewhere it hisses
ramp('verd', '#0f2a30', '#1f4f50', '#3c8072', '#79b594', '#c4e6bc')     # copper that has been wet for a hundred years
ramp('dusty', '#17132c', '#2a2147', '#453667', '#6f5a8c', '#a994b4')   # the inside of a tower that nobody airs
ramp('dial', '#8a5428', '#c98a3c', '#f0c060', '#fbe39a', '#fff8d8')
ramp('coal', '#120a10', '#26141b', '#432029', '#6e3232', '#a85a40')     # bricks that are never cold
ramp('velvet', '#0c2621', '#13403a', '#1d5c4e', '#3c8566', '#8cc48e')   # the best restaurant in the city
ramp('ember', '#2a1630', '#5e2a48', '#a84a4e', '#e8854e', '#ffcf82')    # sundown over iron
ramp('plush', '#1d0c22', '#3c1534', '#6e2246', '#a63a52', '#e07a6e')     # curtains that have not moved for years
ramp('gloom', '#120e22', '#221a38', '#3a2e54', '#5f5078', '#a294ae')
ramp('fair', '#0b1826', '#12283a', '#1f4256', '#3a6876', '#7fa8a4')     # a fair long after closing time
ramp('attic', '#191226', '#2f2140', '#4e3556', '#7e5866', '#b98f7c')    # wood under a roof, at night
ramp('lampl', '#5c3a34', '#96603f', '#cf9a55', '#f3cf83', '#fff3c4')    # the same wood in the light of her lamp
ramp('lilac', '#191a2c', '#31354f', '#575d7c', '#8a8fa6', '#c8c8d0')   # fog with nobody in it
ramp('dawn', '#2c2752', '#6a4684', '#c26a8c', '#f7a586', '#ffe2ac')    # the morning after

# ---- light and air
def bands(s, m, y0, y1, *tones):
    """A sky or a wall in flat bands from y0 down to y1; two rows of dithering hide each seam. tones: (material, tone)."""
    n = len(tones); yy, xx = np.mgrid[0:H, 0:W]; v = np.clip((yy+.5-y0)/(y1-y0)*n, 0, n-.001); i = v.astype(int); left = (i+1-v)*(y1-y0)/n
    i = i+((i < n-1) & (((left <= 1) & ((xx+yy) % 2 == 0)) | ((left > 1) & (left <= 2) & (xx % 4 == 1))))
    for k, q in enumerate(tones): s.g[m & (i == k)] = LET[q]
def ALL(): return np.ones((H, W), bool)
def soft(m, e):
    """The outer `e` pixels of a shape as a chequered seam."""
    inner = nd.binary_erosion(m, iterations=e, border_value=1); return inner | (m & CHECK)
def shift(s, m, by):
    """Everything there gets lighter (by > 0) or darker by some tones of its own material."""
    old = s.g.copy()
    for c in np.unique(old[m]):
        q = TONE.get(c)
        if q: s.g[m & (old == c)] = LET[q[0], min(4, max(0, q[1]+by))]
def shine(s, x, y, *radii, sx=1., sy=1., clip=None, by=1, e=1):
    """Rings of light around a lamp: each radius makes what is inside it one tone lighter."""
    for r in radii:
        m = soft(el(x, y, r*sx, r*sy), e); shift(s, m if clip is None else m & clip, by)
def swap(s, m, **to):
    """Other materials in there, tone for tone: a cold wall gets warm where the lamp reaches it."""
    old = s.g.copy()
    for c in np.unique(old[m]):
        q = TONE.get(c)
        if q and q[0] in to: s.g[m & (old == c)] = LET[to[q[0]], q[1]]
def disc(s, x, y, *rt):
    """Flat circles, one in the other, with a chequered seam: (radius, material, tone) from outside to inside."""
    for r, mat, t in rt: s.f(soft(el(x, y, r), 1), mat, t)
def puff(s, x, y, r, mat, t, n=5, seed=0, sx=1.5, clip=None):
    """A ball of steam or cloud, lit from the top left, in the tones t-1 .. t+1."""
    q = np.random.default_rng(seed*77+int(x)*13+int(y)); m = el(x, y, r*sx*.8, r*.75)
    for i in range(n): a = i/n*6.283+q.random(); m |= el(x+cos(a)*r*sx*.62, y+sin(a)*r*.42, r*(.42+q.random()*.22))
    if clip is not None: m &= clip
    s.f(m, mat, t); s.f(m & ~moved(m, 1, 2), mat, min(4, t+1)); s.f(m & ~moved(m, -1, -2), mat, max(0, t-1)); return m
def plume(s, x, y, dx, dy, n, r0, r1, mat, t, seed=0, bend=0):
    """Smoke that rises from (x, y) and spreads."""
    for i in range(n-1, -1, -1): u = i/max(1, n-1); puff(s, x+dx*u+bend*sin(u*3), y+dy*u, r0+(r1-r0)*u, mat, t, seed=seed+i)
def fog(s, y, mat, t, seed=0, n=9, h=3, x0=0, x1=W, long=26, clip=None):
    """A bank of fog: long flat lenses around the height y."""
    q = np.random.default_rng(seed+5); m = np.zeros((H, W), bool)
    for _ in range(n): m |= el(q.uniform(x0, x1), y+q.uniform(-h, h), q.uniform(.5, 1)*long, q.uniform(.7, 1)*h*.62)
    if clip is not None: m &= clip
    s.f(m, mat, t); return m
def beam(s, m, by=1): shift(s, m & CHECK, by)

# ---- things
def ov(x, y, rx, ry, a=0):
    """An ellipse, turned by a degrees."""
    q = [2*np.pi*i/40 for i in range(40)]; c, d = cos(rad(a)), sin(rad(a)); return po(*[(x+rx*cos(t)*c-ry*sin(t)*d, y+rx*cos(t)*d+ry*sin(t)*c) for t in q])
def moved(m, dx, dy): return nd.shift(m.astype(int), (dy, dx), order=0, cval=0) > 0
def ob(s, m, mat, ink=('ink', 0), **k):
    """A thing with a drawn outline, like the figures: what the eye should find first."""
    s.f(ring(m), *ink); s.p(m, mat, **k); return m
def ink(f, mat='ink', t=0):
    """An outline around everything that stands in front."""
    m = f.g != '.'; r = ring(m); f.g[r] = LET[mat, t]
def rim(s, m, mat, t, dx=1, dy=1): s.f(m & ~moved(m, dx, dy), mat, t)
def win(s, x, y, w, h, mat='gold', t=3, bar=None, sill=None):
    """A lit window, w x h, with a cross of bars."""
    s.f(re(x, y, x+w, y+h), mat, t); s.f(re(x, y, x+w, y+1), mat, max(0, t-1))
    if bar:
        if w > 2: s.f(re(x+w//2, y, x+w//2+1, y+h), *bar)
        if h > 3: s.f(re(x, y+h//2, x+w, y+h//2+1), *bar)
    if sill: s.f(re(x-1, y+h, x+w+1, y+h+1), *sill)
def clock(s, x, y, r, h, m, rimmat='gold', face='bone', hands=('ink', 0), b=0, ticks=True, ft=4):
    """A clock that shows h hours and m minutes."""
    ob(s, el(x, y, r), rimmat, d=1.6, b=b); s.f(el(x, y, r-1.6), face, ft-1); s.f(el(x-.5, y-.5, r-2.2), face, ft)
    if ticks:
        for i in range(12):
            t = i*np.pi/6
            if r > 7 or i % 3 == 0: s.dots(((int(x+(r-2.7)*sin(t)), int(y-(r-2.7)*cos(t))),), 'brown', 1)
    for a, l in ((h/12+m/720, .5), (m/60, .82)): a *= 2*np.pi; s.f(cv(1, (x, y), (x+(r-2)*l*sin(a), y-(r-2)*l*cos(a))), *hands)
def lamp(s, x, y, r=2, post=None, mat='iron'):
    """A round gas lamp; post: down to there."""
    if post: s.f(re(int(x), int(y), int(x)+1, post), mat, 1)
    s.f(el(x+.5, y, r+.8), 'fire', 3); s.f(el(x+.5, y, r), 'fire', 4)
def cup(s, x, y, w, mat='white', b=.3, tea=True):
    """A cup on its saucer; (x, y): the middle of the saucer."""
    s.p(el(x, y, w*.95, max(1.2, w*.2)), mat, d=1, b=b-.3); s.p(po((x-w*.55, y-w*.75), (x+w*.55, y-w*.75), (x+w*.34, y-.5), (x-w*.34, y-.5)), mat, d=1.4, b=b); s.f(el(x+w*.66, y-w*.45, w*.24)&~el(x+w*.64, y-w*.45, w*.1), mat, 2)
    if tea: s.f(re(int(x-w*.45), int(y-w*.75), int(x+w*.45), int(y-w*.75)+1), 'copper', 1)
def fan(s, x, y, n=4, spread=54, l=9, w=6, back=('red', 2), a0=None, face=None):
    """A hand of cards, seen from behind (or its faces)."""
    a0 = -spread/2 if a0 is None else a0
    for i in range(n):
        t = rad(a0+spread*i/max(1, n-1)); u = np.array((sin(t), -cos(t))); v = np.array((cos(t), sin(t))); P = np.array((x, y))
        q = [P+u*1-v*w/2, P+u*1+v*w/2, P+u*(1+l)+v*w/2, P+u*(1+l)-v*w/2]; m = po(*q); s.f(ring(m), 'ink', 0); s.f(m, 'bone', 4); s.f(nd.binary_erosion(m), *(face or back))
def key(s, x, y, a, l, mat='gold', b=0, w=None, d=1.4):
    """A key: the ring at (x, y), the bit `l` away in the direction a (degrees, 0 = right)."""
    c, q = cos(rad(a)), sin(rad(a)); w = w or max(1, l*.13); R = l*.27; P = lambda u, v: (x+c*u-q*v, y+q*u+c*v)
    m = el(x, y, R) & ~el(x, y, R*.48) | cv(w, P(R*.9, 0), P(l, 0)) | cv(w, P(l-w*.4, 0), P(l-w*.4, R*.85)) | cv(w, P(l-w*2.3, 0), P(l-w*2.3, R*.65))
    ob(s, m, mat, d=d, b=b); return m
def gears(s, *q):
    """Flat cogwheels: (x, y, r, material, tone, light, teeth, turn)."""
    for x, y, r, mat, t, hi, n, a in q: wheel(s, x, y, r, mat, t, hi, n=n, a=a, spokes=2 if r < 7 else 3 if r < 16 else 4, tooth=max(1.2, r*.14))
def boards(s, m, mat, line, x0=0, step=7):
    """The seams of planks that stand upright."""
    for x in range(x0, W, step): s.f(re(x, 0, x+1, H) & m, mat, line)
def floor(s, y, mat, t, line, vx, step=16, rows=(0, 3, 7, 13, 21)):
    """A floor of boards that run towards a point (vx) on the horizon."""
    m = re(0, y, W, H); s.f(m, mat, t)
    for x in range(-6*W, 7*W, step*4): s.f(cv(1, (vx+(x-vx)*.16, y), (x, H+20)) & m, mat, line)

# ---- the world
@place('world0', stand=None, air='steam', lights=((96, 27, 15), (45, 57, 9), (122, 43, 8)))
def _(s, f):  # the whole city: chimneys, a steam tram on its viaduct, a house that goes for a walk, an airship, the clock tower
    bands(s, ALL(), 0, 66, ('eve', 0), ('eve', 1), ('eve', 1), ('eve', 2), ('eve', 3), ('eve', 4)); disc(s, 72, 46, (17, 'eve', 4), (10, 'fire', 4))
    for x, y, w, t in ((12, 8, 30, 1), (74, 6, 26, 1), (128, 14, 30, 2), (58, 24, 30, 2), (4, 33, 34, 3)): s.cloud(x, y, w, 'eve', t+1, t)
    # far away: only shapes
    for x, y, w in ((-2, 47, 9), (8, 41, 6), (15, 50, 9), (25, 44, 7), (33, 51, 8), (42, 46, 5), (48, 52, 9), (59, 55, 8), (70, 50, 7), (78, 45, 6), (107, 46, 6), (114, 51, 8), (123, 45, 6), (130, 50, 8)):
        s.f(re(x, y, x+w, 90), 'eve', 2); s.f(po((x-1, y), (x+w/2, y-6), (x+w+1, y)), 'eve', 2); s.f(re(x, y, x+1, 90), 'town', 3)
        for i in range(x+2, x+w-1, 3): s.f(re(i, y+3+i%4, i+1, y+5+i%4), 'eve', 4)
    for x, y in ((6, 32), (22, 36), (75, 36), (111, 34)): s.f(re(x, y, x+2, 60), 'eve', 2); s.f(re(x-1, y, x+3, y+1), 'eve', 2); plume(s, x+3, y-2, 11, -6, 4, 1.2, 3, 'eve', 3, seed=x)
    # the clock tower
    m = re(87, 14, 106, 90); s.p(m, 'town', d=5, b=.2)
    for y in (16, 40, 44, 62): s.f(re(86, y, 107, y+2), 'town', 3); s.f(re(86, y+2, 107, y+3), 'town', 0)
    for x in (90, 96, 102): s.f(re(x, 47, x+2, 58), 'town', 0); s.f(re(x, 47, x+2, 48), 'town', 1)
    win(s, 95, 66, 4, 7, 'fire', 3, ('town', 0)); s.p(po((85, 15), (89, 9), (96.5, 2), (104, 9), (108, 15)), 'copper', d=4, b=-.3); s.f(re(96, -1, 97, 4), 'gold', 3)
    for x in (87, 104): s.p(re(x, 8, x+2, 15), 'gold', d=1, b=-.4)
    clock(s, 96.5, 28, 9.4, 4, 57, b=.1)
    # the airship
    s.f(po((14, 19), (5, 12), (9, 20), (5, 29), (14, 23)), 'red', 1); s.p(el(31, 20, 20, 7.6), 'copper', d=6, b=-.1, L=(-.3, .8))
    for d in (-12, -4, 5, 13): s.f(cv(1, (31+d*.9, 20-7.4*np.sqrt(1-(d/20)**2)), (31+d*1.08, 20), (31+d*.9, 20+7.4*np.sqrt(1-(d/20)**2))) & el(31, 20, 20, 7.6), 'copper', 1)
    s.f(re(12, 20, 51, 21) & el(31, 20, 19.4, 7), 'gold', 3); s.f(cv(1, (24, 26), (26, 31)), 'town', 0); s.f(cv(1, (38, 26), (37, 31)), 'town', 0); ob(s, re(24, 30, 40, 34), 'brown', d=1, b=.2, ink=('town', 0))
    for x in (26, 30, 34): s.f(re(x, 31, x+2, 32), 'fire', 4)
    s.f(cv(1, (22, 29), (22, 35)), 'gold', 3)
    # the viaduct and the tram
    v = re(0, 66, 88, 96); s.p(re(0, 64, 88, 68), 'town', d=1, b=.3); s.f(re(0, 68, 88, 96), 'town', 1)
    for x in range(-4, 88, 15): s.f((el(x+7.5, 80, 6, 7) | re(x+2, 80, x+13, 96)) & re(0, 0, 88, 96), 'eve', 3); s.f((el(x+7.5, 80, 6, 7) | re(x+2, 80, x+13, 96)) & re(0, 80, 88, 96), 'eve', 2)
    s.bricks(re(0, 68, 88, 96) & (s.g == LET['town', 1]), 'town', 0, 4, 7)
    ob(s, re(35, 52, 60, 64), 'red', d=2, b=-.1, ink=('town', 0)); ob(s, re(33, 49, 62, 52), 'gold', d=1, b=-.2, ink=('town', 0)); [win(s, x, 54, 5, 5, 'fire', 4, None) for x in (37, 44, 51)]; s.f(re(35, 60, 60, 61), 'gold', 3)
    ob(s, re(62, 55, 72, 63), 'iron', d=3, b=.3, ink=('town', 0)); ob(s, re(67, 48, 70, 55), 'iron', d=1, b=.2, ink=('town', 0)); s.f(re(66, 48, 71, 49), 'gold', 2); s.f(el(73, 59, 1.6), 'fire', 4)
    for x in (39, 55, 64, 69): ob(s, el(x, 64, 2.2), 'iron', d=1, b=.4, ink=('town', 0))
    plume(s, 66, 44, -34, -4, 7, 1.8, 4, 'white', 3, seed=3)
    # the house that walks
    fog(s, 90, 'eve', 3, 7, 6, 3, 104, 136, 12)
    for q, d in ((((118, 54), (121, 66), (117, 79)), 1), (((127, 54), (124, 66), (128, 79)), 1), (((113, 54), (105, 68), (109, 87)), 0), (((132, 54), (136, 69), (131, 87)), 0)):
        s.f(cv(4.2, *q), 'ink', 0); s.p(cv(2.4, *q), 'gold', d=1, b=-.4-d, line=False); s.f(el(*q[1], 2.6), 'ink', 0); s.f(el(*q[1], 1.6), 'gold', 3-d); x, y = q[2]; ob(s, re(x-3, y, x+4, y+3), 'iron', d=1, b=.4-d*.5)
    ob(s, re(111, 38, 134, 54), 'fur', d=2, b=.1); ob(s, po((108, 39), (114, 27), (131, 27), (137, 39)), 'red', d=3, b=-.2); ob(s, re(126, 22, 130, 30), 'copper', d=1); plume(s, 127, 18, -12, -8, 4, 1.6, 4, 'eve', 3, seed=8)
    s.f(re(111, 46, 134, 47), 'brown', 1); win(s, 114, 41, 5, 4, 'fire', 4, ('brown', 1)); win(s, 126, 41, 5, 4, 'fire', 4, ('brown', 1)); s.f(re(120, 48, 125, 54), 'brown', 1); s.f(re(121, 49, 124, 54), 'teal', 2); s.f(re(110, 54, 135, 55), 'gold', 1)
    # roofs right in front of us
    s.f(re(70, 90, 122, H), 'town', 0)
    for x0, xm, x1, y in ((-20, 14, 48, 78), (36, 70, 104, 84), (84, 122, 156, 90)):
        m = po((x0, 100), (xm-6, y), (xm+6, y), (x1, 100)); s.f(ring(m), 'ink', 0); s.f(m, 'town', 0)
        for r in range(y+2, 97, 4):
            for x in range(x0-(r//4 % 2)*3, x1, 6): s.f(cv(1, (x, r), (x+3, r+1.6), (x+6, r)) & m, 'town', 1)
        s.f(re(xm-6, y, xm+7, y+1), 'town', 3)
    for x, y in ((20, 70), (79, 77)): ob(s, re(x, y, x+8, 96), 'copper', d=2, b=-.7); s.bricks(re(x, y+3, x+8, 96), 'copper', 0, 4, 5); ob(s, re(x-1, y-1, x+9, y+2), 'copper', d=1, b=-.2); ob(s, re(x+2, y-5, x+6, y-1), 'copper', d=1, b=-.1)

@place('world1', stand=None, air='steam', lights=((68, 17, 13), (68, 78, 8)), cast=((9, 25, 105), (12, 112, 105, True)))
def _(s, f):  # everything ticks, and two who quarrelled say how many tricks they will win
    s.f(ALL(), 'parl', 2)
    for x in range(0, W, 8): s.f(re(x, 0, x+4, 70), 'parl', 1)
    # the window: fog, chimneys, tea time
    m = re(47, 12, 90, 58) | el(68.5, 13, 21.5, 12); ob(s, nd.binary_dilation(m, iterations=3), 'brown', d=2, b=.1); bands(s, m, 2, 58, ('eve', 1), ('eve', 2), ('eve', 3), ('eve', 4))
    for x, y, w in ((48, 40, 8), (57, 34, 6), (64, 42, 9), (74, 36, 6), (81, 41, 9)): s.f(re(x, y, x+w, 58), 'eve', 1); s.f(po((x-1, y), (x+w/2, y-5), (x+w+1, y)) & m, 'eve', 1); s.f(re(x+2, y+3, x+3, y+5) | re(x+w-3, y+6, x+w-2, y+8), 'fire', 3)
    [plume(s, x, y, 7, -7, 4, 1, 2.6, 'eve', 4, x) for x, y in ((60, 26), (78, 28))]; s.f(re(68, 1, 69, 58), 'brown', 2); s.f(re(47, 30, 90, 31), 'brown', 2)
    # clocks, and no two agree
    for x, y, r, h, mi, c in ((14, 15, 10, 4, 57, 'gold'), (34, 8, 6, 5, 5, 'copper'), (33, 25, 5, 4, 40, 'steel'), (103, 12, 7, 5, 0, 'copper'), (122, 14, 10, 5, 2, 'gold'), (104, 29, 5, 4, 55, 'gold'), (128, 34, 6, 5, 10, 'steel'), (6, 34, 6, 5, 20, 'copper')): clock(s, x, y, r, h, mi, c)
    s.p(re(-2, 62, 138, 66), 'brown', d=1, b=.2); s.f(re(0, 66, W, H), 'parl', 0)
    # a lamp over the table
    shine(s, 68, 20, 30, 20, clip=np.isin(s.g, [LET['parl', k] for k in range(5)])); s.f(cv(1, (68, -1), (68, 8)), 'ink', 0); ob(s, po((56, 18), (62, 9), (75, 9), (81, 18)), 'red', d=2, b=.1); s.f(re(56, 17, 81, 18), 'gold', 3); s.f(el(68.5, 18.4, 7, 3) & re(0, 18, W, 30), 'fire', 4)
    # in front: green cloth, tea, two hands of cards, a trick that somebody just won
    m = el(68, 97, 74, 19); f.p(m, 'brown', d=2, b=.2); c = el(68, 99, 68, 18); f.f(c, 'verd', 1); f.f(c & el(68, 96, 46, 12), 'verd', 2)
    fan(f, 27, 90, 5, 74, 11, 8, ('red', 2)); fan(f, 109, 90, 5, 74, 11, 8, ('water', 1))
    for x, y, a, c in ((60, 88, -14, 'red'), (70, 87, 9, 'verd'), (78, 91, 24, 'water')): u = rad(a); q = po(*[(x+dx*cos(u)-dy*.7*sin(u), y+dx*sin(u)+dy*.7*cos(u)) for dx, dy in ((-4.4, -6), (4.4, -6), (4.4, 6), (-4.4, 6))]); f.f(ring(q), 'ink', 0); f.f(q, 'bone', 4); f.p(el(x, y, 1.8, 1.8), c, d=1)
    f.p(el(68, 72.5, 9, 7.4), 'steel', d=3, b=.3); f.p(cv(3, (61, 75), (55, 72), (53, 67), w2=2), 'steel', d=1, b=.3); f.p(cv(1.8, (76, 68), (82, 70), (76, 77)), 'steel', d=1); f.p(el(68, 65, 4.6, 1.8), 'gold', d=1, b=.2); f.p(el(68, 62, 1.7), 'gold', d=1); f.p(cog(68, 73, 3.6, 8, 0, 1, 1), 'gold', d=1, b=.1); f.f(re(56, 79, 80, 81), 'gold', 1)
    cup(f, 48, 87, 7); cup(f, 90, 85, 7)
    f.p(el(123, 90, 8, 2), 'white', d=1, b=.2); f.p(re(119, 85, 128, 89), 'brown', d=1); f.flame(123, 86, 7, 11)      # whatever happens to be on fire
    ink(f)

# ---- the letter
@place('begin0', stand=None, air='dust', lights=((112, 45, 15), (54, 44, 3)))
def _(s, f):  # a room at night, and the telegraph rattles
    s.f(ALL(), 'night', 1)
    for x in range(0, W, 10): s.f(re(x, 0, x+5, 74), 'night', 2); s.dots([(x+7, y) for y in range(5, 72, 11)], 'night', 3)
    # the window: fog outside, and a light in every house, for it rattles there, too
    m = re(12, 8, 60, 62); ob(s, nd.binary_dilation(m, iterations=3), 'brown', d=2, b=-.6); bands(s, m, 6, 62, ('eve', 0), ('eve', 0), ('eve', 1), ('eve', 1), ('eve', 2)); s.f(el(24, 18, 6) & m, 'bone', 3); s.f(el(23, 17.4, 5) & m, 'bone', 4)
    for x, y, w, t in ((10, 38, 9, 1), (20, 32, 8, 1), (30, 40, 10, 1), (41, 34, 8, 1), (50, 39, 12, 1)):
        q = (re(x, y, x+w, 62) | po((x-1, y), (x+w/2, y-6), (x+w+1, y))) & m; s.f(q, 'town', t); s.f(q & ~moved(q, 1, 0), 'town', t+1); [win(s, i, j, 2, 3, 'fire', 3) for i in range(x+2, x+w-2, 4) for j in (y+3, y+10)]
    s.f(fog(s, 55, 'eve', 2, 4, 9, 3) & ~m, 'night', 2); fog(s, 60, 'eve', 2, 8, 9, 3, 14, 58, 12, m)
    s.f(re(35, 8, 37, 62), 'brown', 1); s.f(re(12, 33, 60, 35), 'brown', 1); s.f(re(35, 8, 36, 62) | re(12, 33, 60, 34), 'brown', 2); ob(s, re(5, 63, 67, 67), 'brown', d=1, b=0)
    # curtains, a coat on its hook, a picture
    for x, d in ((2, 1), (70, -1)): q = po((x, 2), (x+d*15, 2), (x+d*11, 30), (x+d*5, 46), (x+d*8, 72), (x, 72)); ob(s, q, 'plush', d=3, b=-.5); [s.f(cv(1, (x+d*k, 2), (x+d*k*.8, 28), (x+d*k*.4, 46), (x+d*k*.6, 72)) & q, 'plush', 0) for k in (5, 10)]
    ob(s, re(-2, 0, 76, 4), 'gold', d=1, b=-.7); ob(s, re(80, 14, 90, 17), 'brown', d=1); [ob(s, po((85+d*5, 21), (85+d*10, 25), (85+d*13, 54), (85+d*8, 55)), 'fur', d=2, b=-1) for d in (-1, 1)]; ob(s, po((79, 20), (91, 20), (94, 74), (76, 74)), 'fur', d=3, b=-.6); s.f(cv(1, (85, 30), (85, 74)), 'brown', 0); s.f(po((80, 20), (90, 20), (85, 32)), 'brown', 1); s.f(cv(1, (80, 20), (85, 32), (90, 20)), 'fur', 3); [s.dots(((87, y),), 'gold', 3) for y in (36, 43, 50)]; ob(s, el(85, 14, 9, 2) | re(80, 6, 90, 14), 'dark', d=2, b=-.1); s.f(re(80, 11, 90, 13), 'red', 1)
    s.f(re(0, 74, W, H), 'night', 0)
    # the lamp, and everything warm around it
    q = np.isin(s.g, [LET['night', k] for k in range(5)]); swap(s, soft(el(112, 46, 34, 40), 2) & q, night='attic'); shine(s, 112, 44, 34, 24, 15, clip=q); shine(s, 112, 44, 30, clip=re(76, 0, 98, 74) & ~q)
    ob(s, re(110, 50, 115, 78), 'gold', d=1.4); ob(s, po((98, 46), (105, 32), (119, 32), (126, 46)), 'verd', d=3, b=.3); s.f(re(98, 45, 126, 47), 'gold', 3); s.f(el(112, 48, 8, 2.6) & re(0, 47, W, 60), 'fire', 4)
    # in front: the desk and on it the machine, its paper strip runs down to the floor
    f.p(re(-2, 78, 138, 84), 'brown', d=2, b=.2); f.f(re(0, 84, W, H), 'brown', 0); f.f(re(6, 87, 58, 95) | re(66, 87, 128, 95), 'brown', 1); f.p(el(32, 91, 2), 'gold', d=1); f.p(el(97, 91, 2), 'gold', d=1)
    f.p(el(112, 78, 9, 2.4), 'gold', d=1, b=.1); f.p(re(110, 66, 115, 78), 'gold', d=1.4)
    f.p(re(38, 72, 88, 79), 'brown', d=2, b=.5); f.p(re(36, 78, 90, 81), 'brown', d=1, b=.2); f.f(re(40, 75, 86, 76), 'gold', 2)
    for x in (52, 62):
        f.p(re(x-4, 56, x+5, 72), 'copper', d=2, b=.1); [f.f(re(x-4, y, x+5, y+1), 'copper', 0) for y in range(58, 72, 2)]; f.p(re(x-5, 54, x+6, 57), 'gold', d=1, b=.2); f.p(re(x-5, 70, x+6, 73), 'gold', d=1)
    f.p(cv(3, (47, 49), (74, 51)), 'steel', d=1, b=.4); f.p(re(70, 46, 74, 72), 'gold', d=1.4, b=.1); f.p(el(47, 48, 2.8), 'steel', d=1.4, b=.4); f.p(el(57, 41, 6, 5) & re(0, 0, W, 43), 'gold', d=2, b=.4); f.f(re(56, 43, 58, 50), 'gold', 1)
    f.p(el(80, 58, 11), 'bone', d=2, b=.1); [f.f(el(80, 58, r) & ~el(80, 58, r-1), 'bone', 2) for r in (8.6, 6)]; f.p(el(80, 58, 3), 'gold', d=1, b=.1)
    strip = [(70, 64), (58, 67), (42, 68), (30, 66), (22, 71), (26, 78), (20, 83), (10, 81), (4, 87), (12, 92), (20, 97)]; m = cv(5, *strip); f.f(m, 'bone', 4); f.f(m & moved(~m, 0, -1), 'bone', 2); P = kit.spline(strip); [f.f(re(int(P[k][0]), int(P[k][1]), int(P[k][0])+(3 if k % 3 else 1), int(P[k][1])+1), 'ink', 0) for k in range(20, len(P)-8, 13)]
    for q in (((66, 36), (69, 33)), ((68, 41), (72, 40)), ((48, 36), (45, 33)), ((46, 41), (42, 40)), ((57, 34), (57, 30))): f.f(cv(1, *q), 'fire', 3)
    ink(f)

@place('begin1', stand=None, air='dust', lights=((20, 26, 14), (66, 72, 5)))
def _(s, f):  # the Automaton at the old fair has opened its own back and changes the wires
    s.f(ALL(), 'plush', 1)
    for x in range(-60, 200, 18): s.f(po((68+(x-68)*.3, -20), (68+(x+9-68)*.3, -20), (x+9, 98), (x, 98)), 'plush', 0)
    # thirty years of lost evenings, scratched into the boards
    b = re(84, 8, 136, 66); ob(s, b, 'attic', d=1, b=-.2); [s.f(re(84, y, 136, y+1), 'attic', 0) for y in range(17, 66, 10)]
    for j, y in enumerate(range(11, 64, 10)):
        for x in range(87, 134, 13): [s.f(re(x+k*2, y, x+k*2+1, y+5), 'attic', 3) for k in range(4)]; s.f(cv(1, (x-2, y+4), (x+9, y+1)), 'attic', 4)
    # the lantern
    q = np.isin(s.g, [LET[m, k] for m in ('plush', 'attic') for k in range(5)]); shine(s, 20, 28, 58, 40, 24, clip=q); s.f(cv(1, (20, -1), (20, 17)), 'ink', 0); ob(s, re(14, 17, 27, 38), 'iron', d=1); s.f(re(16, 20, 25, 36), 'fire', 4); s.f(re(16, 33, 25, 36), 'fire', 3); s.f(re(20, 20, 21, 36), 'iron', 1); ob(s, po((13, 18), (17, 13), (24, 13), (28, 18)), 'iron', d=1, b=.4)
    # the mirror: its face, and for the first time it isn't smiling for anybody
    ob(s, el(109, 37, 21, 24), 'gold', d=3, b=0); s.f(el(109, 37, 17, 20), 'ink', 0); m = el(109, 37, 16, 19); s.f(m, 'gloom', 2); s.f(po((92, 30), (108, 10), (116, 10), (92, 42)) & m, 'gloom', 3)
    [s.p(cv(6, (109+d*4, 32), (109+d*11, 25), (109+d*16, 33), w2=3) & m, c, d=2) for d, c in ((-1, 'teal'), (1, 'bone'))]; h = el(109, 43, 11, 12) & m; s.f(ring(h) & m, 'ink', 0); s.p(h, 'teal', d=3, b=-.4); s.p(h & re(109, 0, W, H), 'bone', d=3, b=0)
    s.f(cv(2.4, (98, 36), (109, 32), (120, 36)) & m, 'red', 2); ob(s, el(104, 42, 2.6), 'ink', d=1); s.f(re(104, 41, 105, 43), 'gold', 3); s.f(el(114, 42, 2.6), 'gold', 3); s.f(re(114, 40, 115, 45), 'ink', 0); s.p(el(109, 47, 2), 'red', d=1, b=.3); s.f(re(105, 52, 114, 53), 'ink', 0)
    # its back: cap, head, barrel of a body
    for d, c in ((-1, 'teal'), (1, 'bone')): ob(s, cv(13, (54+d*6, 26), (54+d*18, 14), (54+d*28, 26), (54+d*29, 34), w2=5), c, d=4, b=-.1); ob(s, cog(54+d*29, 37, 4.4, 8, 0, 1.4, 1.2), 'gold', d=1, b=.1)
    ob(s, el(54, 34, 15, 15), 'bone', d=5, b=-.3); s.p(el(54, 34, 15, 15) & re(0, 0, 54, H), 'teal', d=5, b=-.5); ob(s, cv(4, (39, 31), (54, 26), (69, 31)), 'red', d=1.4, b=.2); [s.dots(((x, y),), 'gold', 3) for x, y in ((44, 28), (51, 26), (58, 26), (65, 28))]; s.p(po((70, 17), (78, 17), (82, 25), (74, 27)), 'red', d=1.4, b=.1); ob(s, re(49, 46, 60, 54), 'steel', d=1.4, b=-.2)
    ob(s, bl((28, 98), (25, 70), (36, 53), (54, 50), (72, 53), (83, 70), (80, 98)), 'teal', d=7, b=-.2); [ob(s, el(54+k*7, 53+abs(k)*1.2, 4, 3.4), ('bone', 'teal', 'red')[k % 3], d=1.4, b=.1) for k in (-3, 3, -2, 2, -1, 1, 0)]
    # the little door, and what is behind it
    ob(s, po((39, 61), (25, 58), (23, 92), (39, 90)), 'teal', d=1.4, b=.4); s.f(po((37, 64), (27, 62), (26, 88), (37, 87)), 'teal', 1); s.dots(((26, 75),), 'gold', 4)
    q = re(39, 60, 71, 92); s.f(nd.binary_dilation(q), 'gold', 1); s.f(q, 'ink', 0); s.f(re(40, 61, 70, 91), 'soil', 1); gears(s, (47, 69, 7, 'gold', 2, 3, 10, 0), (58, 66, 5, 'copper', 2, 3, 9, 8), (49, 83, 6, 'copper', 2, 3, 9, 4), (62, 85, 7, 'gold', 1, 2, 10, 5))
    for c, *p in (('red', (40, 78), (50, 76), (56, 80), (66, 74)), ('teal', (44, 91), (50, 86), (56, 74), (57, 61)), ('fire', (70, 66), (62, 72), (54, 72), (52, 62)), ('arc', (64, 91), (60, 82), (64, 78), (70, 80))): s.f(cv(2.4, *p), 'ink', 0); s.f(cv(1.2, *p), c, 3 if c != 'red' else 2)
    # an arm that can do what no other arm can: elbow out, hand in its own back
    for w, *p in ((9, (79, 62), (95, 70)), (8, (95, 71), (76, 76))): ob(s, cv(w, *p), 'teal', d=3, b=.1)
    ob(s, el(95, 70, 5.4), 'gold', d=2); ob(s, re(76, 71, 81, 81), 'bone', d=1); ob(s, el(71, 75, 5.6, 5), 'white', d=2, b=.2); ob(s, cv(3, (68, 73), (64, 72), (62, 74)), 'white', d=1, b=.3); ob(s, cv(3, (69, 78), (65, 78), (63, 76)), 'white', d=1)
    for x, y in ((59, 70), (56, 75), (60, 79), (64, 69)): s.dots(((x, y),), 'fire', 4)
    # in front: the old wires, pennies, a screwdriver
    f.p(re(-2, 89, 138, 98), 'brown', d=2, b=.1); f.f(re(0, 94, W, H), 'brown', 0)
    for x, y, c in ((12, 87, 'red'), (19, 88, 'teal')): f.p(el(x, y, 8, 4) & ~el(x, y-.5, 5, 2), c, d=1, b=.2)
    f.p(cv(1.6, (24, 90), (30, 86), (34, 92)), 'red', d=1); f.p(cv(3.4, (88, 91), (99, 88)), 'red', d=1, b=.2); f.p(cv(1.6, (99, 88), (108, 86)), 'steel', d=1, b=.4)
    for x, n in ((118, 5), (125, 3), (131, 6)): [f.p(el(x, 90-i*2, 4, 1.6), 'copper', d=1, b=.5) for i in range(n)]
    ink(f)

def shutter(s, x, y, w, h, down, lit=True):
    """A window whose shutter comes down: `down` of 1 is shut."""
    s.f(re(x-1, y-2, x+w+1, y+h+2), 'ink', 0); s.f(re(x, y, x+w, y+h), 'fire', 3); s.f(re(x, y+h-2, x+w, y+h), 'fire', 4); d = int(h*down); s.f(re(x, y, x+w, y+d), 'verd', 1); [s.f(re(x, j, x+w, j+1), 'verd', 2) for j in range(y, y+d, 2)]; s.f(re(x-1, y-2, x+w+1, y), 'verd', 0); s.f(re(x-1, y+h, x+w+1, y+h+1), 'murk', 3)
@place('begin2', stand=None, air='steam', lights=((41, 24, 11), (70, 34, 7), (13, 48, 6)))
def _(s, f):  # a small brass key, fog in the street, and the shutters come down
    bands(s, ALL(), 0, 66, ('murk', 1), ('murk', 1), ('murk', 2), ('murk', 2), ('murk', 3), ('murk', 3)); s.f(re(0, 60, W, H), 'murk', 2)
    # the street loses itself in the fog, and behind it all stands the big wheel
    s.f(el(74, 34, 15) & ~el(74, 34, 14), 'murk', 4) ; [s.f(cv(1, (74, 34), (74+14*cos(rad(i*30)), 34+14*sin(rad(i*30)))), 'murk', 4) for i in range(12)]; fog(s, 46, 'murk', 3, 3, 8, 5, 50, 96, 18)
    for x, y, w, t in ((46, 26, 10, 2), (92, 28, 10, 2), (54, 34, 7, 3), (86, 36, 7, 3)): s.f(re(x, y, x+w, 66), 'murk', t); s.f(po((x-1, y), (x+w/2, y-7), (x+w+1, y)), 'murk', t); [s.f(re(i, j, i+2, j+3), 'fire', 3) for i in range(x+2, x+w-2, 4) for j in range(y+5, 56, 9) if s.r.random() < .5]
    fog(s, 62, 'murk', 3, 4, 10, 3, 40, 104, 16)
    # houses left and right
    for q, t in ((((102, 8), (120, -4), (140, -8), (140, 98), (102, 74)), 1), (((-2, -4), (18, -4), (36, 6), (36, 74), (-2, 98)), 1)):
        m = po(*q); s.f(m, 'murk', t); s.bricks(m, 'murk', 0, 5, 9); s.f(ring(m), 'ink', 0)
    s.f(re(34, 6, 37, 73), 'murk', 2); s.f(re(101, 8, 104, 73), 'murk', 2); s.p(po((-2, -2), (20, -6), (40, 5), (40, 9), (18, -1), (-2, 3)), 'copper', d=1, b=-.6); s.p(po((98, 8), (118, -4), (140, -8), (140, -3), (120, 1), (98, 12)), 'copper', d=1, b=-.6)
    shutter(s, 5, 12, 10, 16, .8); shutter(s, 22, 16, 8, 14, 1); shutter(s, 4, 40, 12, 18, .55); shutter(s, 23, 41, 8, 15, .75); shutter(s, 108, 15, 8, 14, .7); shutter(s, 123, 11, 10, 17, .4); shutter(s, 109, 40, 8, 15, 1)
    s.dots(((8, 53), (12, 53)), 'ink', 0); s.f(re(6, 51, 15, 58) & el(10, 58, 4, 6), 'fire', 2); s.dots(((8, 55), (12, 55)), 'ink', 0)
    # lamps
    for x, y, r, y1 in ((41, 24, 13, 78), (70, 36, 7, 64)): disc(s, x+.5, y, (r, 'murk', 3), (r*.62, 'murk', 4), (r*.36, 'fire', 4)); s.f(re(x, y+int(r*.36), x+(2 if r > 9 else 1), y1), 'ink', 0); s.f(po((x-r*.36, y-r*.3), (x+.5, y-r*.72), (x+r*.36+1, y-r*.3)), 'ink', 0)
    s.f(re(38, 76, 46, 78), 'ink', 0)
    # wet stones
    g = po((36, 73), (102, 73), (140, 98), (-4, 98)); s.f(g, 'murk', 1)
    for j, y in enumerate((75, 79, 84, 90, 96)):
        w = 5+j*2
        for x in range(-w*(j % 2)//2, W, w): s.f(el(x+w/2, y, w*.42, 1+j*.35) & g, 'murk', 2); s.f(el(x+w/2-1, y-.6, w*.22, .7) & g, 'murk', 3)
    for y in (77, 82, 88, 94): s.f(re(38, y, 46, y+1) & g, 'fire', 3)
    fog(s, 72, 'murk', 3, 11, 9, 2, 30, 110, 16)
    # in front: your hand, and the key
    k = key(f, 90, 63, -141, 45, 'gold', b=.15, w=6, d=2); f.f(cv(1, (84, 57), (62, 39)), 'gold', 4)
    f.p(cv(1.4, (95, 66), (88, 76), (84, 82)), 'bone', d=1); f.p(po((77, 80), (87, 77), (93, 89), (83, 93)), 'bone', d=1.2, b=.3); f.f(cv(1, (82, 84), (87, 82)) | cv(1, (84, 88), (88, 86)), 'brown', 1); f.f(el(82.6, 80.6, 1), 'brown', 0)
    f.p(po((112, 78), (128, 70), (142, 78), (142, 100), (112, 100)), 'fur', d=4, b=-.6); f.p(po((108, 77), (120, 68), (126, 76), (113, 88)), 'fur', d=2, b=.2)
    f.p(bl((99, 66), (108, 62), (118, 68), (118, 80), (108, 86), (99, 80)), 'brown', d=4, b=.2); [f.p(cv(5.4, (108, 64+i*5.4), (98, 63+i*5.4), (94+i, 66+i*5), w2=4.4), 'brown', d=1.6, b=.3-.12*i) for i in (3, 2, 1)]; f.p(cv(6, (112, 66), (103, 58), (94, 58), w2=4.6), 'brown', d=2, b=.5)
    ink(f)

# ---- the way
def tiles(s, m, mat, line, h=4, w=7, light=None):
    """Roof tiles: rows of small bows."""
    for y in range(0, H, h):
        for x in range(-w-(y//h % 2)*(w//2), W, w):
            q = cv(1, (x, y), (x+w/2, y+h*.45), (x+w, y)) & m; s.f(q, mat, line)
            if light is not None: s.f(moved(q, 0, 1) & m, mat, light)
def stack(s, x, y, w, y1, pots=2, mat='copper', b=-.4, h=4):
    """A chimney of bricks with its pots."""
    ob(s, re(x, y, x+w, y1), mat, d=2.4, b=b); s.bricks(re(x, y+4, x+w, y1), mat, 0, h, 6); ob(s, re(x-2, y, x+w+2, y+4), mat, d=1, b=b+.5)
    for i in range(pots): c = x+w*(i+.5)/pots; ob(s, po((c-2.6, y), (c-2, y-6), (c+2, y-6), (c+2.6, y)), 'copper', d=1, b=.2); s.f(re(int(c-2), y-6, int(c+2), y-5), 'copper', 0)
@place('goblin', stand=(105, 100), air='steam', lights=((56, 68, 9),), cast=((3, 45, 105), (1, 14, 111, True)))
def _(s, f):  # Chimney Row: on the roofs, above the fog; two are playing behind a chimney, one has all the buttons
    bands(s, ALL(), 0, 48, ('dusk', 0), ('dusk', 0), ('dusk', 1), ('dusk', 1), ('dusk', 2), ('dusk', 3), ('dusk', 4)); s.stars(16, y1=15, tones=(3, 4, 2)); s.f(el(118, 13, 8), 'bone', 3); s.f(el(116.8, 12, 6.8), 'bone', 4); s.f(el(120, 16, 1.6), 'bone', 3); s.f(el(115, 10, 1.2), 'bone', 3)
    for x, y, w, t in ((20, 14, 30, 1), (66, 9, 24, 1), (100, 22, 34, 2), (40, 28, 30, 2)): s.cloud(x, y, w, 'dusk', t+1, t)
    # the fog has filled the streets; roofs stand in it like islands
    for x, y, w in ((1, 40, 9), (13, 36, 7), (31, 41, 7), (41, 34, 9), (58, 39, 8), (72, 36, 6), (108, 39, 8), (127, 35, 8)):
        s.f(re(x, y, x+w, 60), 'dusk', 2); s.f(po((x-2, y), (x+w/2, y-7), (x+w+2, y)), 'dusk', 2); s.f(re(x+w-3, y-9, x+w-1, y), 'dusk', 2); s.f(re(x+2, y+3, x+3, y+5), 'dusk', 4); s.f(re(x+w-2, y+4, x+w-1, y+6), 'dusk', 4)
    for x, y in ((49, 23), (76, 25), (17, 25)): plume(s, x, y, 10, -7, 5, 1.2, 3, 'dusk', 2, seed=x)
    fog(s, 52, 'dusk', 4, 3, 14, 3); s.f(re(0, 53, W, H), 'dusk', 4); fog(s, 58, 'dusk', 3, 4, 9, 2)
    for x, y, w in ((-6, 55, 26), (34, 50, 22), (70, 57, 18), (112, 52, 30)):
        m = po((x-5, y+18), (x+w*.3, y), (x+w*.7, y), (x+w+5, y+18)); s.f(m, 'dusk', 1); s.f(m & po((x-5, y+18), (x+w*.3, y), (x+w*.36, y), (x+5, y+18)), 'dusk', 2); s.f(m & ~moved(m, 0, 1), 'dusk', 3)
        s.f(re(x+5, y-6, x+9, y+5), 'dusk', 1); s.f(re(x+5, y-6, x+6, y+5), 'dusk', 2); s.f(re(x+4, y-7, x+10, y-5), 'dusk', 2); s.f(re(x+w-9, y+6, x+w-6, y+10), 'fire', 3)
    fog(s, 70, 'dusk', 3, 9, 14, 3); s.f(re(0, 71, W, H), 'dusk', 3); fog(s, 75, 'dusk', 2, 11, 12, 3)
    # the roof they stand on
    m = po((-10, 80), (146, 72), (146, 100), (-10, 100)); s.f(ring(m), 'ink', 0); s.f(m, 'slate', 1); tiles(s, m, 'slate', 0, light=2); s.f(m & ~moved(m, 0, 2), 'slate', 3)
    stack(s, 82, 50, 10, 96, 1, b=-.9)
    # in front: a chimney pot full of buttons, the ridge
    m = po((-6, 90), (142, 90), (142, 100), (-6, 100)); f.f(m, 'slate', 0); tiles(f, m, 'slate', 1); f.p(re(0, 87, W, 91), 'slate', d=1, b=.4); [f.f(re(x, 87, x+1, 91), 'slate', 0) for x in range(6, W, 13)]
    stack(f, 54, 77, 16, 96, 0, b=0); [f.f(m, 'bone', 4) or f.f(ring(m) & re(0, 60, W, 78), 'ink', 0) for m in (po((58, 77), (60, 68), (65, 69), (64, 77)), po((63, 77), (67, 69), (71, 72), (67, 78)))]; f.f(el(61, 73, 1.2), 'red', 2); f.p(re(54, 71, 56, 78), 'bone', d=1); f.f(el(55, 69, 1.4, 2), 'fire', 4)
    stack(f, 129, 74, 12, 96, 0)
    for x, y, c in ((26, 86, 'gold'), (30, 87, 'teal'), (22, 87, 'red'), (34, 86, 'bone')): f.f(el(x, y, 2), c, 3); f.f(re(x, y, x+1, y+1), c, 0)
    ink(f)

@place('golem', stand=(90, 97), air='dust', lights=((17, 46, 12), (105, 5, 6)), cast=((9, 9, 113), (1, 47, 107)))
def _(s, f):  # the Big Hole: a slice through everything that lies under a street
    bands(s, ALL(), 0, 16, ('eve', 0), ('eve', 1), ('eve', 2))
    for x, y, w in ((4, 4, 14), (24, 7, 10), (40, 2, 12), (66, 6, 10), (84, 3, 14), (112, 6, 12), (128, 2, 12)):
        s.f(re(x, y, x+w, 16), 'town', 1); s.f(po((x-2, y), (x+w/2, y-6), (x+w+2, y)), 'town', 0); [win(s, i, y+3, 2, 3, 'fire', 3) for i in range(x+2, x+w-2, 5)]
    # the far wall of the pit, in layers
    s.f(re(0, 15, W, H), 'stone', 1); s.f(re(0, 15, W, 17), 'stone', 3)
    for x in range(-2, W, 6): s.f(el(x+3, 19, 2.6, 1.8), 'stone', 2); s.dots(((x+2, 18),), 'stone', 4)
    s.hills(22, 'clay', 2, 1.4, .13, 1, rim=1); s.dots(s.rand(60, 0, 25, W, 38), 'clay', 1); s.dots(s.rand(24, 0, 25, W, 38), 'clay', 3)
    s.hills(40, 'clay', 1, 2.6, .09, 2, rim=3); s.hills(43, 'clay', 1, 2.6, .09, 2, rim=0); s.dots(s.rand(50, 0, 47, W, 60), 'clay', 0)
    s.hills(62, 'soil', 2, 2.4, .11, 0, rim=4); s.hills(76, 'soil', 1, 2, .1, 2, rim=3)
    for x, y, r in ((30, 31, 3), (57, 33, 2.4), (72, 29, 3), (122, 33, 3.4), (46, 55, 3), (108, 58, 2.6), (62, 70, 3)): s.p(el(x, y, r*1.4, r), 'stone', d=2, b=-.3)
    # what the city forgot down there: pipes, a fossil that is a cogwheel, a cellar full of keys
    for x, y in ((126, 27), (0, 33)): s.p(re(x, y, x+12, y+6), 'copper', d=2, b=-.3); s.p(re(x if x else 9, y-1, (x or 9)+3, y+7), 'gold', d=1, b=-.4)
    s.f(re(12, 39, 13, 45), 'water', 3); s.f(re(126, 34, 127, 38), 'water', 3)
    m = cog(48, 46, 8.6, 12, 8, 2.2); s.f(ring(m), 'clay', 0); s.p(m, 'bone', d=1.4, b=-.5); s.f(el(48, 46, 5)&~el(48, 46, 4), 'bone', 1); s.f(el(48, 46, 1.6), 'clay', 0); s.f(cv(1, (48, 42), (51, 45), (48, 49), (45, 47)), 'bone', 1)
    m = re(113, 45, 131, 60) | el(122, 46, 9, 6); s.f(nd.binary_dilation(m, iterations=2), 'stone', 1); s.f(nd.binary_dilation(m, iterations=1), 'stone', 2); s.f(m, 'soil', 0); s.f(el(122, 50, 6, 7), 'gold', 0)
    for x, y in ((116, 45), (120, 43), (124, 44), (128, 46), (118, 53), (122, 52), (126, 53)): s.f(re(x, y-3, x+1, y), 'soil', 3); s.f(el(x+.5, y+1, 1.5), 'gold', 3); s.f(re(x, y+1, x+1, y+6), 'gold', 3); s.dots(((x+1, y+5),), 'gold', 2); s.dots(((x, y+1),), 'gold', 0)
    # the way down
    for x in (68, 76): s.f(cv(2.4, (x, 12), (x-3, 98)), 'soil', 0); s.f(cv(1.2, (x, 12), (x-3, 98)), 'fur', 3)
    for y in range(17, 96, 6): u = (y-12)/86*3; s.f(re(int(68-u), y, int(77-u), y+2), 'soil', 0); s.f(re(int(68-u), y, int(77-u), y+1), 'fur', 3)
    # the street lamp up there and a lantern down here
    s.f(re(105, 6, 106, 16), 'ink', 0); s.f(re(103, 15, 109, 17), 'ink', 0); lamp(s, 105, 5, 1.6)
    s.f(re(16, 38, 18, 42), 'iron', 2); s.f(cv(1, (17, 38), (22, 36)), 'iron', 1); shine(s, 17, 46, 27, 18, 10, clip=re(0, 24, W, H)); ob(s, re(14, 42, 21, 51), 'iron', d=1); s.f(re(15, 44, 20, 50), 'fire', 4); s.f(re(15, 49, 20, 50), 'fire', 3)
    # in front: heaps, a bucket (Mouse No. 9 sits on it), a spanner that did not help
    f.p(bl((-8, 100), (2, 88), (18, 86), (34, 93), (40, 102)), 'clay', d=4, b=-.5); f.p(bl((70, 104), (84, 90), (104, 87), (124, 86), (144, 92), (144, 104)), 'clay', d=4, b=-.4)
    m = po((35, 84), (60, 84), (57, 100), (38, 100)); f.p(m, 'steel', d=4, b=-.2); f.p(el(47.5, 84.5, 13, 2.4), 'steel', d=1, b=.5); f.f(re(37, 91, 58, 92), 'steel', 1)
    f.p(cv(3, (17, 96), (25, 80)), 'steel', d=1, b=.3); f.p(el(26, 77, 4.6) & ~po((24, 77), (24, 68), (32, 68), (28, 77)), 'steel', d=1.4, b=.4)
    for x, y, r in ((12, 90, 2), (26, 93, 2), (96, 92, 2.4), (108, 95, 2), (130, 93, 3)): f.p(el(x, y, r*1.3, r), 'stone', d=1)
    f.dots(f.rand(26, 72, 91, W, H), 'clay', 1); ink(f)

def foot(s, x, y, r, water=None):
    """A footprint in the lawn: a sole and three toes, pressed deep; the far edge is in shadow, the near one catches the light."""
    q = el(x, y, r, r*.42)
    for d in (-1, 0, 1): q |= el(x+d*r*.78, y-r*(.62 if d else .82), r*.3, r*.22)
    s.f(moved(q, 0, 1) | moved(q, 0, 2), 'leaf', 4); s.f(q, 'soil', 3); s.f(q & ~moved(q, 0, 2 if r > 7 else 1), 'soil', 1)
    if water: m = el(x, y+r*.1, r*.72, r*.24); s.f(m, *water); s.f(m & el(x-r*.2, y+r*.02, r*.4, r*.08), water[0], 4)
@place('giant', stand=(104, 98), air='petals', cast=((2, 24, 73),))
def _(s, f):  # the Glass Gardens: yesterday greenhouses, today footprints
    bands(s, ALL(), 0, 50, ('mist', 1), ('mist', 2), ('mist', 3), ('mist', 4)); s.f(el(122, 13, 9), 'white', 4); s.cloud(88, 9, 26, 'mist', 4, 3); s.cloud(48, 16, 24, 'mist', 4, 3)
    s.hills(48, 'mist', 1, 2.4, .1, 1); [s.pine(x, 52, h, 'mist', 0) for x, h in ((44, 11), (50, 9), (129, 15), (135, 12))]
    # a palm house: half of it still stands
    dome = (el(98, 54, 34, 36) | re(64, 54, 132, 68)) & re(0, 0, W, 68); s.f(dome, 'pane', 2); s.f(dome & el(88, 40, 24, 22), 'pane', 3)
    for x, y, h in ((82, 66, 18), (100, 66, 26), (118, 66, 16)):
        s.f(cv(2, (x, y), (x+1, y-h)), 'pane', 1); [s.f(cv(2.6, (x+1, y-h), (x+1+a*.6, y-h-3+b*.3), (x+1+a, y-h+b), w2=1), 'pane', 1) for a, b in ((9, 4), (-9, 4), (7, -4), (-7, -4), (10, 9), (-10, 9))]
    hole = po((98, 10), (104, 24), (99, 31), (110, 36), (106, 45), (119, 46), (136, 30), (128, 8)); s.f(dome & hole & ~nd.binary_erosion(hole), 'white', 4)
    for y in (36, 54): s.f(re(64, y, 132, y+1) & dome, 'white', 4)
    for x in range(64, 134, 8): s.f(cv(1, (98+(x-98)*.1, 18), (98+(x-98)*.8, 34), (x, 54)) & dome, 'white', 4); s.f(re(x, 54, x+1, 68), 'white', 4)
    s.f((dome & ~nd.binary_erosion(dome, iterations=1)), 'white', 3); gap = dome & hole; b = np.zeros((H, W), bool); yy, xx = np.mgrid[0:H, 0:W]
    for y in range(H): s.g[y, gap[y]] = LET['mist', 3 if y < 38 else 4]
    s.f(cv(1, (112, 22), (117, 30)), 'white', 3); s.f(cv(1, (104, 24), (109, 20)), 'white', 3); s.f(re(63, 66, 134, 70), 'mist', 0); s.f(re(63, 66, 134, 67), 'white', 3)
    # the lawn, and what he did to it
    s.hills(68, 'leaf', 3, 1, .07); s.hills(74, 'leaf', 2, 1.5, .05, 1); fog(s, 70, 'leaf', 4, 2, 7, 1, 60, W, 14)
    for x, y, r in ((44, 70, 3), (56, 73, 4.4), (42, 78, 6), (66, 82, 8.4), (36, 92, 12)): foot(s, x, y, r, ('pane', 2) if r > 5 else None)
    for x, y, a in ((82, 78, .4), (72, 74, -.3), (124, 73, .8), (100, 76, -.5), (54, 88, .2)): s.f(po((x, y), (x+5, y-3+a*3), (x+7, y+1), (x+2, y+3)), 'pane', 3); s.f(cv(1, (x, y), (x+5, y-3+a*3)), 'white', 4)
    for x, y in s.rand(40, 0, 76, W, 96): s.f(re(x, y, x+1, y+2), 'leaf', 1)
    for x, y, c in ((52, 82, 'red'), (92, 80, 'white'), (76, 90, 'gold'), (28, 78, 'white'), (118, 86, 'red')): s.f(re(x, y, x+2, y+2), c, 3); s.f(re(x, y+2, x+1, y+5), 'leaf', 1)
    # the last tree
    for x, y, r in ((2, 14, 15), (22, 8, 14), (42, 12, 11), (8, 30, 14), (60, 20, 8)): s.p(el(x, y, r, r*.8), 'leaf', d=5, b=-.6)
    for x, y in s.rand(70, 0, 0, 68, 38): s.f(re(x, y, x+2, y+1) & np.isin(s.g, [LET['leaf', i] for i in (1, 2, 3)]), 'leaf', 1)
    # in front: its branch with seats, leaves, a bent iron rib with the last panes
    f.p(cv(9, (4, 100), (3, 76), (6, 60), w2=7), 'brown', d=4, b=-.2); f.p(cv(6, (4, 66), (24, 65), (54, 60), (82, 55), w2=2.4), 'brown', d=2, b=.1); f.p(cv(2.4, (44, 62), (56, 68), (64, 67), w2=1.4), 'brown', d=1, b=-.2)
    for x, y, r in ((0, 62, 7), (12, 69, 6), (34, 66, 5), (46, 63, 4.4), (66, 68, 5), (80, 55, 5), (74, 59, 4)): f.p(el(x, y, r*1.2, r*.8), 'leaf', d=2.4, b=.1); f.dots([(int(x-r*.3), int(y)), (int(x+r*.4), int(y-1)), (int(x), int(y+2))], 'leaf', 1)
    # Dragonfly Dee has the best seat
    for d, w in ((-1, 12), (1, 12)): f.p(ov(66+d*9, 45, w*.75, 2.8, d*-28), 'pane', d=1, b=.7); f.p(ov(66+d*8, 51, w*.62, 2.4, d*10), 'pane', d=1, b=.4)
    f.p(cv(3.4, (66, 48), (67, 55), (71, 62), w2=2), 'copper', d=1, b=.1); f.p(el(66, 44, 4, 3.6), 'copper', d=2, b=.3)
    for x in (63, 69): f.f(el(x, 43, 2.2), 'glow', 2); f.f(re(x-1, 42, x, 43), 'white', 4)
    for x, h in ((112, 12), (118, 17), (124, 10), (130, 15), (135, 20)): f.p(cv(2.6, (x, 98), (x+2, 98-h*.6), (x+5, 98-h), w2=1), 'leaf', d=1, b=-.3)
    ink(f, 'leaf', 0)

def cake(f, x, y, w, h, mat, top, cherry='red'):
    """A cake: sponge with a layer of cream, icing that runs down, a cherry."""
    f.p(re(x-w, y-h, x+w, y), mat, d=2, b=.1); f.f(re(x-w, y-h//2, x+w, y-h//2+1), 'cream', 4); f.p(el(x, y-h, w+1, 2.4) | re(x-w-1, y-h, x+w+1, y-h+2), top, d=1.4, b=.3)
    for i in range(int(-w), int(w), 4): f.f(re(int(x+i), y-h+2, int(x+i)+2, y-h+3+(i % 3)), top, 3)
    if cherry: f.p(el(x, y-h-3, 2), cherry, d=1, b=.3)
def rail(s, y, h, mat='cream', x0=0, x1=W, step=9, b=0):
    """A balustrade: a hand rail on turned posts."""
    for x in range(x0+step//2, x1, step): s.p(el(x, y+h*.62, 2.4, h*.3) | re(x-1, y+2, x+1, y+h), mat, d=1.4, b=b-.5)
    s.p(re(x0, y, x1, y+3), mat, d=1, b=b+.2); s.p(re(x0, y+h, x1, y+h+3), mat, d=1, b=b-.1)
@place('queen', stand=(89, 99), air='steam', lights=((18, 38, 12),), cast=((12, 24, 103),))
def _(s, f):  # the terrace of the Tea Room: cream and roses, and far away somebody very tall
    bands(s, ALL(), 0, 58, ('mint', 2), ('mint', 3), ('mint', 4), ('cream', 4), ('cream', 3)); s.cloud(84, 24, 26, 'white', 4, 3); s.cloud(122, 32, 26, 'white', 4, 3)
    for x, y, w in ((44, 48, 8), (53, 44, 5), (60, 50, 9), (71, 46, 6), (80, 51, 8), (90, 47, 6), (98, 52, 9), (122, 49, 7), (130, 45, 6)):
        s.f(re(x, y, x+w, 80), 'cream', 2); s.f(po((x-1, y), (x+w/2, y-5), (x+w+1, y)), 'rose', 3); s.f(re(x, y, x+1, 80), 'cream', 3); [s.f(re(i, y+4, i+1, y+6), 'cream', 1) for i in range(x+2, x+w-1, 3)]
    # Lofty walks home over the houses
    for a, k, b in (((55, 40), (52, 52), (55, 68)), ((61, 40), (67, 50), (64, 68))): s.f(cv(1.6, a, k, b), 'mint', 1)
    s.f(re(53, 31, 64, 41), 'mint', 1); s.f(re(53, 31, 55, 41), 'mint', 2); s.f(re(50, 29, 67, 31), 'mint', 1); s.f(re(54, 25, 63, 30), 'mint', 1); s.dots(((57, 35), (61, 35)), 'cream', 4)
    s.hills(62, 'mint', 1, 1.4, .2, 0); s.hills(65, 'mint', 1, 1.4, .3, 2, rim=2); s.f(re(0, 66, W, 80), 'mint', 1)
    # the house: a tall window with lace, a lamp inside
    s.f(re(0, 0, 41, 90), 'rose', 2); boards(s, re(0, 0, 41, 90), 'rose', 1, 5, 6); s.p(re(38, 0, 43, 90), 'cream', d=1.4, b=-.1)
    m = re(6, 24, 31, 80) | el(18.5, 25, 12.5, 11); s.f(nd.binary_dilation(m, iterations=2), 'cream', 4); s.f(nd.binary_dilation(m, iterations=1), 'cream', 2); bands(s, m, 12, 80, ('copper', 1), ('copper', 2), ('copper', 2)); shine(s, 18, 38, 17, 10, clip=m)
    s.f(re(18, 13, 19, 34) & m, 'cream', 4); s.f(re(6, 42, 31, 43), 'cream', 4); s.f(el(18.5, 37, 4, 3), 'fire', 4); s.f(re(16, 33, 21, 35), 'rose', 1)
    for a, b in ((6, 1), (31, -1)): s.f(po((a, 14), (a+b*10, 14), (a+b*7, 30), (a, 46)) & m, 'cream', 4); s.f(po((a, 14), (a+b*5, 14), (a+b*3, 30), (a, 46)) & m, 'cream', 3)
    # the awning
    for i in range(-1, 14):
        x = i*11; m = po((x, -1), (x+11, -1), (x+12, 9), (x+1, 9)) | el(x+6.5, 9, 5.6, 4); s.f(m, *(('rose', 2) if i % 2 else ('cream', 4))); s.f(m & re(0, 8, W, 20), *(('rose', 1) if i % 2 else ('cream', 2)))
    s.f(re(0, 7, W, 8), 'rose', 0)
    # roses that climb a post, the terrace
    s.p(re(128, 8, 132, 90), 'cream', d=1, b=0); s.p(cv(2, (133, 90), (127, 66), (134, 46), (126, 28), (131, 12)), 'leaf', d=1, b=-.3)
    for x, y in ((127, 74), (134, 64), (127, 55), (133, 44), (126, 34), (132, 22)): s.p(el(x-2, y+2, 3, 2), 'leaf', d=1); s.p(el(x, y, 3), 'rose', d=1.6, b=.1); s.dots(((x, y),), 'rose', 1)
    rail(s, 68, 13, x0=42); s.f(re(0, 84, W, H), 'cream', 2)
    # the table: tea, cakes, and one small cake that has met a boot
    f.p(re(0, 88, W, H), 'white', d=2, b=.3)
    for x in range(0, W, 8): f.f(el(x+4, 91, 3), 'white', 2); f.f(el(x+4, 91, 1), 'white', 4)
    f.f(re(0, 87, W, 89), 'white', 4); f.p(re(121, 67, 123, 90), 'gold', d=1); f.p(re(107, 87, 136, 89), 'gold', d=1, b=.2)
    for y, w in ((86, 14), (72, 9)): f.p(el(122, y, w, 1.8), 'white', d=1, b=.2)
    for x, y, c, t in ((112, 85, 'fur', 'rose'), (122, 85, 'brown', 'mint'), (132, 85, 'fur', 'cream'), (117, 71, 'fur', 'mint'), (127, 71, 'fur', 'rose')): cake(f, x, y, 4 if y > 80 else 3, 6, c, t)
    x, y = 55, 90; f.p(el(x, y-7, 9, 8), 'mint', d=4, b=.2); f.p(cv(3, (x-7, y-4), (x-13, y-8), (x-14, y-13), w2=2), 'mint', d=1, b=.4); f.p(cv(2, (x+7, y-12), (x+14, y-9), (x+8, y-2)), 'mint', d=1); f.p(el(x, y-14, 5, 1.8), 'gold', d=1, b=.2); f.p(el(x, y-17, 1.8), 'gold', d=1); f.f(el(x-1, y-5, 2.4), 'rose', 2); f.dots(((x-2, y-6),), 'rose', 3)
    cup(f, 27, 92, 9); cup(f, 101, 94, 7, 'rose'); f.p(el(78, 92, 9, 2), 'white', d=1, b=.2); f.p(el(78, 90, 6, 2.6), 'fur', d=1, b=.1); f.p(el(77, 88.6, 5, 1.4), 'rose', d=1, b=.2); f.p(el(83, 88, 1.8), 'red', d=1, b=.3)
    ink(f)

def flask(s, x, y, r, mat, t, h=.6, neck=5):
    """A round flask on the table, filled to h."""
    m = el(x, y-r, r) | re(int(x-r*.3), int(y-2*r-neck), int(x+r*.3)+1, int(y-r)); s.f(m, 'pane', 2); q = m & re(0, int(y-2*r*h), W, H); s.f(q, mat, t); s.f(q & ~moved(q, 0, 1), mat, min(4, t+1)); s.f(q & ~moved(q, 1, 0) & el(x, y-r, r), mat, min(4, t+1))
    s.f(el(x-r*.45, y-r*1.3, max(.8, r*.22)), 'white', 4); s.f(re(int(x-r*.3)-1, int(y-2*r-neck), int(x+r*.3)+2, int(y-2*r-neck)+1), 'pane', 4); return m
def tube(s, x, y, w, h, mat, t, full=.6): s.f(re(x, y-h, x+w, y), 'pane', 1); q = int(h*full); s.f(re(x, y-q, x+w, y), mat, t); s.f(re(x, y-q, x+w, y-q+1), mat, min(4, t+1)); s.f(re(x, y-h, x+1, y), 'pane', 3); s.f(re(x-1, y-h, x+w+1, y-h+1), 'pane', 4)
@place('witch', stand=(65, 99), air='bubbles', lights=((22, 60, 14), (62, 14, 8)), cast=((9, 121, 109),))
def _(s, f):  # the Laboratory: the half that is left. The other half's door still stands, and nobody mentions it
    bands(s, ALL(), 0, 74, ('night', 0), ('night', 1), ('night', 2), ('night', 3)); s.stars(46, y1=50, tones=(4, 3, 2)); s.f(el(110, 14, 7.4), 'bone', 4); s.f(el(113.4, 12.4, 6.4), 'night', 0)
    for x, y, w in ((84, 62, 9), (95, 57, 6), (103, 63, 10), (115, 58, 7), (124, 62, 12)): s.f(re(x, y, x+w, 90), 'night', 1); s.f(po((x-1, y), (x+w/2, y-5), (x+w+1, y)), 'night', 1); s.f(re(x+2, y+3, x+3, y+5), 'gold', 3); s.f(re(x+w-3, y+6, x+w-2, y+8), 'gold', 2)
    # the wall, and where it ends
    edge = [(-2, -2), (92, -2), (86, 6), (92, 12), (84, 17), (88, 26), (79, 31), (84, 40), (90, 46), (82, 53), (88, 62), (84, 70), (94, 78), (90, 98), (-2, 98)]; m = po(*edge); s.f(m, 'lab', 1); s.bricks(m, 'lab', 0, 5, 9)
    cut = m & ~nd.binary_erosion(m, iterations=3, border_value=1); s.f(cut, 'copper', 1); s.f(cut & moved(~m, -1, 0), 'copper', 3); s.bricks(cut, 'copper', 0, 5, 4)
    for x, y in ((98, 22), (102, 36), (95, 50), (106, 48), (99, 9)): s.f(ring(re(x, y, x+4, y+3)), 'ink', 0); s.f(re(x, y, x+4, y+3), 'copper', 2); s.f(re(x, y, x+4, y+1), 'copper', 3)
    # the green light, and what makes it: a great coil of glass
    for y in (17, 36): s.p(re(-1, y, 80 if y < 20 else 50, y+3), 'brown', d=1, b=-.6)
    for x, w, h, c, t in ((2, 5, 9, 'purple', 2), (9, 4, 6, 'fire', 2), (15, 6, 10, 'teal', 2), (24, 3, 8, 'red', 2), (72, 5, 8, 'gold', 2)): tube(s, x, 17, w, h, c, t, .8)
    s.p(el(37, 12, 5.4), 'bone', d=2, b=-.6); s.f(el(35.4, 12, 1.5), 'ink', 0); s.f(el(39.6, 12, 1.5), 'ink', 0); s.f(re(36, 15, 40, 16), 'bone', 1); s.p(re(47, 9, 50, 17), 'purple', d=1); s.p(re(50, 7, 54, 17), 'teal', d=1, b=-.4); s.p(re(54, 10, 57, 17), 'red', d=1, b=-.3)
    for x, w, h, c, t in ((3, 4, 8, 'gold', 2), (36, 5, 9, 'teal', 1), (43, 4, 7, 'purple', 3)): tube(s, x, 36, w, h, c, t, .7)
    swap(s, soft(el(22, 58, 36, 34), 1) & m & np.isin(s.g, [LET['lab', i] for i in range(5)]), lab='acid'); shine(s, 22, 58, 26, 17, clip=m)
    s.p(el(22, 62, 12), 'pane', d=4, b=-.6); s.f(el(22, 62, 10.6) & re(0, 58, W, H), 'acid', 2); s.f(el(22, 62, 10.6) & re(0, 58, W, 60), 'acid', 4); s.f(el(20, 66, 6), 'acid', 3); s.dots(((16, 64), (25, 66), (20, 70), (28, 62)), 'acid', 4); s.f(el(17, 55, 2), 'white', 4)
    s.p(re(18, 42, 26, 51), 'pane', d=1.4, b=-.5); s.p(cv(3, (22, 42), (24, 37), (32, 36), (34, 44), (46, 44), (48, 52)), 'pane', d=1, b=-.2); [s.p(el(48, y, 6, 2) & ~el(48, y-.3, 3.6, .7), 'pane', d=1, b=-.1) for y in range(53, 78, 4)]; s.p(re(6, 72, 38, 75), 'gold', d=1, b=-.4); [s.f(re(x, 75, x+2, 96), 'iron', 1) for x in (9, 33)]; s.flame(22, 86, 9, 12)
    # a lamp that hangs from what is left of the ceiling
    s.f(cv(1, (62, -1), (62, 9)), 'ink', 0); shine(s, 62, 15, 17, 10, clip=m, sy=.8); ob(s, po((56, 13), (60, 8), (65, 8), (69, 13)), 'copper', d=1, b=.2); s.f(re(59, 13, 66, 15), 'fire', 4)
    # the floor
    s.f(re(0, 84, 94, H), 'brown', 1); s.f(re(0, 84, 94, 85), 'brown', 3); boards(s, re(0, 85, 94, H), 'brown', 0, 4, 12); s.f(re(94, 82, W, H), 'night', 0)
    # in front: a door without a wall, the bench
    for x in (93, 133): f.p(re(x, 34, x+4, 98), 'brown', d=1.4, b=.1)
    f.p(re(91, 30, 136, 35), 'brown', d=1.4, b=.3); f.p(po((97, 35), (108, 39), (108, 98), (97, 96)), 'teal', d=2, b=-.3); f.f(po((99, 60), (106, 60), (106, 62), (99, 62)), 'teal', 0); f.p(el(102.5, 49, 3), 'gold', d=1); f.f(el(102.5, 49, 1.7), 'pane', 3); f.p(el(106, 70, 1.6), 'gold', d=1, b=.4)
    f.p(re(-2, 87, 91, 92), 'fur', d=2, b=-.2); f.f(re(0, 92, 88, H), 'brown', 0); f.f(re(0, 94, 88, 95), 'brown', 2); f.f(bl((36, 88), (44, 87), (52, 88), (51, 91), (48, 91), (47, 95), (45, 95), (44, 91), (38, 90)), 'acid', 3)
    flask(f, 42, 88, 5, 'acid', 3, .7); flask(f, 9, 88, 6.4, 'purple', 2, .6); tube(f, 19, 88, 4, 11, 'fire', 2); tube(f, 26, 88, 3, 8, 'teal', 3); f.p(re(81, 79, 87, 88), 'steel', d=1.4); f.f(re(82, 81, 86, 85), 'red', 2)
    ink(f)

@place('hydra', stand=(74, 99), air='rain', lights=((118, 40, 7), (9, 66, 10)))
def _(s, f):  # the Old Fort in the rain; the rails end here since somebody shot them away
    bands(s, ALL(), 0, 60, ('storm', 1), ('storm', 2), ('storm', 2), ('storm', 3), ('storm', 4))
    for x, y, w, t in ((20, 5, 44, 0), (70, 9, 50, 0), (118, 4, 46, 0), (44, 17, 36, 1), (100, 21, 40, 1), (4, 24, 34, 1)): s.cloud(x, y, w, 'storm', t+1, t)
    s.hills(50, 'storm', 2, 2, .08, 2); s.hills(56, 'storm', 1, 3, .06, 0)
    # walls, one behind the other, and three towers that have been hit before
    def wall(x0, x1, y, t, step=8):
        s.f(re(x0, y, x1, 90), 'storm', t)
        for x in range(x0, x1, step): s.f(re(x, y-4, min(x+step-3, x1), y), 'storm', t); s.f(re(x, y-4, min(x+step-3, x1), y-3), 'storm', t+1)
    wall(20, 136, 52, 1, 7); s.bricks(re(20, 53, W, 90), 'storm', 0, 5, 10)
    for x, y, w, bite in ((28, 26, 20, 38), (104, 22, 26, 126), (84, 38, 12, 88)):
        m = re(x, y, x+w, 90) | re(x-2, y-5, x+w+2, y+3); m &= ~(el(bite, y-5, 6, 7) | el(bite+4, y-1, 3)); s.p(m, 'storm', d=7, b=-.6); s.bricks(m & re(0, y+4, W, 90), 'storm', 0, 5, 9); s.f(m & re(0, y+3, W, y+4), 'storm', 0)
        for i in range(x-2, x+w+2, 6): s.f(re(i, y-5, i+2, y-2) & m, 'storm', 0)
    for x, y in ((38, 38), (90, 48)): s.f(re(x, y, x+2, y+7), 'ink', 0)
    s.f(re(114, 35, 121, 45) | el(117.5, 35, 3.5), 'ink', 0); s.f(re(115, 36, 120, 45) | el(117.5, 36, 2.5), 'fire', 3); s.f(re(117, 34, 118, 45), 'ink', 0); s.f(re(115, 40, 120, 41), 'ink', 0)
    s.f(cv(1, (112, 18), (112, 1)), 'ink', 0); s.f(po((112, 1), (128, 4), (123, 7), (129, 10), (121, 11), (112, 10)), 'red', 1); s.f(po((112, 1), (128, 4), (120, 5), (112, 4)), 'red', 2)
    m = re(52, 62, 78, 90) | el(65, 63, 13, 10); s.f(nd.binary_dilation(m, iterations=2), 'storm', 2); s.f(m, 'ink', 0); [s.f(re(x, 52, x+1, 90) & m, 'iron', 2) for x in range(55, 78, 5)]; [s.f(re(52, y, 78, y+1) & m, 'iron', 2) for y in (62, 70)]
    # mud, puddles, balls that missed
    s.hills(80, 'soil', 2, 1.6, .1); s.hills(85, 'soil', 1, 1.4, .13, 2)
    for x, y, r in ((36, 84, 8), (112, 86, 10), (92, 82, 5)): s.f(el(x, y, r, r*.26), 'storm', 3); s.f(el(x-1, y, r*.6, r*.12), 'storm', 4)
    for x, y in ((122, 80), (128, 80), (125, 75.5), (46, 82)): ob(s, el(x, y, 3), 'iron', d=1.6, b=.3)
    # in front: the tram that stopped, the rails that didn't
    for x in list(range(-4, 46, 11))+list(range(106, 140, 11)): f.p(po((x, 90), (x+6, 90), (x+4, 97), (x-3, 97)), 'brown', d=1, b=-.6)
    for y, e in ((89, 46), (94, 38)): f.p(cv(2, (-4, y), (e-14, y), (e-4, y-2), (e, y-12), w2=1.6), 'steel', d=1, b=.2); f.p(cv(2, (140, y), (e+76, y), (e+70, y-3), (e+69, y-9), w2=1.6), 'steel', d=1, b=0)
    f.p(re(-4, 50, 19, 88), 'red', d=3, b=-.4); f.p(re(-4, 46, 23, 51), 'gold', d=1.4, b=-.3); f.f(re(-4, 73, 19, 75), 'gold', 2); f.p(re(19, 76, 24, 86), 'iron', d=1.4, b=.2); f.f(re(2, 55, 15, 69), 'ink', 0); f.f(re(3, 56, 14, 68), 'fire', 3); f.f(re(3, 56, 14, 58), 'fire', 2); f.f(re(4, 60, 7, 66), 'fire', 4); f.p(el(16, 81, 2.8), 'gold', d=1); f.f(el(16, 81, 1.7), 'fire', 4); f.p(el(6, 89, 5), 'iron', d=2, b=.2)
    ink(f)

@place('dragon', stand=(54, 97), air='embers', lights=((100, 48, 10), (22, 32, 12)))
def _(s, f):  # the Night Express on its way to the harbour, or the sea; first class is a little on fire
    bands(s, ALL(), 0, 54, ('night', 0), ('night', 0), ('night', 1), ('night', 2), ('night', 3)); s.stars(46, y1=36, tones=(4, 3, 2)); s.f(el(22, 32, 12), 'night', 3); s.f(el(22, 32, 9), 'gold', 4); s.f(el(20.6, 31, 7.4), 'white', 4)
    # the sea with the moon in it, a lighthouse, the lamps of the harbour
    s.f(re(0, 54, W, H), 'night', 1); s.f(re(0, 54, W, 55), 'night', 4)
    for y, w in ((56, 8), (58, 11), (60, 7), (63, 13), (66, 9), (70, 15), (74, 10)): s.f(re(22-w, y, 22+w//2, y+1), 'gold', 4); s.f(re(22+w//2+2, y+1, 22+w, y+2), 'gold', 3)
    for y in (57, 62, 68, 76): s.f(re(38+y % 7, y, 50+y % 5, y+1), 'night', 2); s.f(re(0, y+1, 6, y+2), 'night', 2)
    for x, h in ((66, 5), (71, 8), (77, 4), (82, 7), (90, 6), (98, 9), (107, 5), (115, 8), (124, 6)): s.f(re(x, 54-h, x+6, 54), 'night', 0); s.f(re(x+2, 56-h, x+3, 57-h), 'fire', 3)
    # the bank it runs along
    m = po((136, 60), (136, 98), (0, 98), (0, 86), (40, 82), (90, 66)); s.f(m, 'soil', 1); s.f(m & ~moved(m, 0, 1), 'soil', 4)
    # smoke with fire under it
    for i, (x, y, r) in enumerate(((130, 6, 13), (114, 9, 12), (99, 12, 11), (85, 15, 9.6), (73, 19, 8), (63, 23, 6), (57, 27, 4))): puff(s, x, y, r, 'town', 3, 7, seed=i); shift(s, el(x-2, y+r*.7, r*.7, r*.24) & np.isin(s.g, [LET['town', j] for j in range(5)]), -1)
    # the coaches: they get smaller towards the horizon
    top, bot = (lambda x: 33+(x-78)*.27), (lambda x: 91-(x-78)*.46)
    for x0, x1, c in ((78, 110, 'red'), (113, 126, 'red'), (128, 138, 'red')):
        m = po((x0, top(x0)), (x1, top(x1)), (x1, bot(x1)), (x0, bot(x0))); s.f(ring(m), 'ink', 0); s.p(m, c, d=2, b=-.9); h = lambda x, u: top(x)+(bot(x)-top(x))*u
        s.f(po(*[(x, h(x, u)) for x, u in ((x0-1, -.05), (x1, -.05), (x1, .1), (x0-1, .1))]), 'iron', 1); s.f(po(*[(x, h(x, u)) for x, u in ((x0-1, -.05), (x1, -.05), (x1, 0), (x0-1, 0))]), 'iron', 3)
        s.f(cv(1, (x0, h(x0, .62)), (x1-1, h(x1, .62))), 'gold', 3); s.f(po(*[(x, h(x, u)) for x, u in ((x0, .86), (x1, .86), (x1, 1), (x0, 1))]), 'ink', 0)
        n = 3 if x0 == 78 else 2
        for i in range(n):
            a = x0+(x1-x0)*(i+.16)/n; b = x0+(x1-x0)*(i+.8)/n; q = po(*[(x, h(x, u)) for x, u in ((a, .2), (b, .2), (b, .52), (a, .52))]); s.f(nd.binary_dilation(q), 'gold', 1); s.f(q, 'fire', 4 if x0 > 78 or i != 1 else 3)
        for i in range(2): x = x0+(x1-x0)*(.24+.52*i); s.p(el(x, h(x, .95), (bot(x)-top(x))*.09), 'iron', d=1, b=.5)
    s.f(re(82, 50, 86, 58) | el(84, 49, 2.6), 'ink', 0); s.f(re(81, 45, 87, 47) | re(82, 41, 86, 46), 'ink', 0)      # Tycoon Theo, unmoved
    s.flame(95, 50, 9, 24); s.flame(104, 44, 6, 13); s.flame(98, 37, 6, 10)
    # in front: the signal says stop
    for x in range(-6, 140, 12): f.p(po((x, 91), (x+7, 91), (x+5, 98), (x-4, 98)), 'brown', d=1, b=-.8)
    f.p(re(-2, 90, 138, 93), 'steel', d=1, b=-.1)
    f.p(re(8, 36, 11, 98), 'iron', d=1, b=.3); m = po((7, 40), (26, 33), (28, 38), (9, 46)); f.p(m, 'red', d=1, b=.2); f.f(m & cv(3, (20, 30), (24, 44)), 'white', 4); f.p(el(9.5, 53, 3.6), 'iron', d=1); f.f(el(9.5, 53, 2.3), 'red', 3); f.dots(((8, 52), (9, 52)), 'white', 4); f.p(el(9.5, 35, 2), 'gold', d=1)
    ink(f)

def crane(s, x, y, h, d, mat, t):
    """A harbour crane that looks to the side d."""
    s.f(po((x-7, y), (x-2, y-h), (x+2, y-h), (x+7, y)) & ~po((x-4, y), (x, y-h*.75), (x+4, y)), mat, t); s.f(re(x-5, y-h//2, x+6, y-h//2+1), mat, t); s.f(re(x-4, y-h-7, x+4, y-h+1), mat, t); s.f(re(x-6 if d > 0 else x+4, y-h-5, x-4 if d > 0 else x+7, y-h), mat, t)
    s.f(cv(2, (x+d*3, y-h-2), (x+d*24, y-h-15)), mat, t); s.f(cv(1, (x, y-h-14), (x+d*24, y-h-15)), mat, t); s.f(re(x-1, y-h-14, x+1, y-h), mat, t); k = int(x+d*23); s.f(re(k, y-h-15, k+1, y-h+3), mat, t); s.f(re(k-2, y-h+3, k+4, y-h+8), mat, t); s.f(re(x-2, y-h-5, x+2, y-h-3), 'fire', 3)
@place('kraken', stand=(92, 97), air='bubbles', lights=((53, 39, 9), (121, 42, 6)), cast=((3, 25, 99),))
def _(s, f):  # the harbour: cranes in yellow fog, and black water in five colours
    bands(s, ALL(), 0, 58, ('sulf', 0), ('sulf', 1), ('sulf', 2), ('sulf', 3), ('sulf', 4)); s.cloud(24, 7, 40, 'sulf', 1, 0); s.cloud(100, 5, 44, 'sulf', 1, 0)
    for x, y, w in ((30, 49, 14), (48, 52, 18), (68, 48, 12), (84, 52, 16)): s.f(re(x, y, x+w, 62), 'sulf', 3); [s.f(po((i, y), (i, y-4), (i+5, y)), 'sulf', 3) for i in range(x, x+w-3, 5)]; s.f(re(x+w-3, y-9, x+w-1, y), 'sulf', 3)
    crane(s, 62, 62, 26, 1, 'sulf', 1); crane(s, 112, 62, 22, -1, 'sulf', 2)
    # a steamer at the quay
    m = po((101, 49), (140, 45), (140, 66), (108, 66)); ob(s, m, 'iron', d=2, b=-.4); s.f(m & re(0, 60, W, 70), 'red', 1); s.f(cv(1, (103, 52), (140, 48)), 'sulf', 4); ob(s, re(112, 38, 138, 47), 'bone', d=1, b=-.7); [s.f(re(x, 41, x+2, 43), 'fire', 4) for x in (115, 120, 125, 130)]; ob(s, re(120, 25, 127, 38), 'red', d=2, b=-.5); s.f(re(120, 29, 127, 31), 'bone', 3); s.f(re(119, 24, 128, 26), 'iron', 1); [puff(s, x, y, r, 'sulf', 1, 4, i) for i, (x, y, r) in enumerate(((84, 6, 8), (99, 10, 6.4), (111, 14, 5), (119, 19, 3.4)))]
    # the water: nearly black, and on it five colours that do not wash out
    s.f(re(0, 63, W, H), 'oil', 1); s.f(re(0, 63, W, 64), 'oil', 3)
    for y in (66, 69, 73): [s.f(re(x, y, x+9, y+1), 'oil', 2) for x in range((y*7) % 17, W, 23)]
    for x0, x1, y0, p in ((38, 80, 73, .4), (98, 140, 69, 2), (20, 60, 66, 1)):
        for i, (c, t) in enumerate((('red', 1), ('fur', 2), ('green', 1), ('teal', 1), ('purple', 2))):
            q = [(x, y0+i*1.7+2.6*sin(x*.14+p)+1.2*sin(x*.31+p*2)) for x in np.linspace(x0+abs(i-2)*3+i, x1-abs(i-1)*4, 9)]; s.f(cv(.8, *q, w2=.8) | cv(1.8, *q[2:7]), c, t)
    s.f(re(56, 63, 60, 78) & CHECK, 'sulf', 2)
    # a street lamp of the quay, its light on the water
    s.f(re(53, 40, 54, 66), 'ink', 0); disc(s, 53.5, 38, (7, 'sulf', 4), (3.4, 'fire', 4)); s.f(re(51, 33, 56, 35), 'ink', 0)
    # in front: the quay with a bollard, waves of oil, the Captain's hat
    for y, t, p in ((86, 2, 0), (90, 1, 2), (94, 0, 4)):
        x = np.arange(W); h = y+1.5*np.sin(x*.32+p)+.6*np.sin(x*.8); m = (np.arange(H)[:, None] > h[None, :]) & re(36, 0, W, H); f.f(m, 'oil', t); f.f(m & ~moved(m, 0, 1), 'oil', 3 if y < 94 else 2)
    for x0, x1, y0, p in ((102, 140, 88, 1), (58, 84, 91, 3)):
        for i, (c, t) in enumerate((('red', 2), ('fur', 2), ('green', 2), ('teal', 2), ('purple', 2))): f.f(cv(1.2, *[(x, y0+i*1.4+1.4*sin(x*.2+p)) for x in np.linspace(x0+abs(i-2)*4, x1-abs(i-1)*3, 7)]) & (f.g != '.'), c, t)
    f.p(el(55, 86.5, 11, 2.6), 'iron', d=1, b=.2); f.p(re(48, 77, 62, 85) | el(55, 77, 7.6, 3), 'dark', d=3, b=.4); f.f(re(48, 82, 62, 84), 'gold', 2); f.f(el(55, 82.5, 1.6), 'gold', 4)
    f.p(po((-2, 82), (40, 82), (37, 98), (-2, 98)), 'stone', d=2, b=-.6); f.bricks(po((-2, 86), (40, 86), (37, 98), (-2, 98)), 'stone', 0, 5, 11); f.p(re(-2, 81, 42, 85), 'stone', d=1, b=0); f.p(re(0, 71, 7, 82), 'iron', d=2, b=.2); f.p(el(3.5, 71, 5.4, 2.4), 'iron', d=1, b=.5); f.p(cv(2, (-1, 78), (8, 78)), 'fur', d=1); f.p(cv(2, (8, 78), (13, 86), (24, 90), (38, 87), (48, 97)), 'fur', d=1, b=-.2)
    ink(f)

def weed(s, x, y, h, p, mat='leaf', b=0, w=3.4):
    """A ribbon of seaweed."""
    q = [(x+3*sin(p+i*1.1)*(i/5), y-h*i/5) for i in range(6)]; s.p(cv(w, *q, w2=1), mat, d=1, b=b); s.f(cv(.8, *q), mat, 3 if b >= 0 else 1)
def fish(s, x, y, r, d, mat, t):
    """A small fish that swims to the side d; its tail is half a cogwheel."""
    s.f(el(x, y, r, r*.55) | po((x-d*r*.7, y), (x-d*r*1.7, y-r*.6), (x-d*r*1.4, y), (x-d*r*1.7, y+r*.6)), mat, t); s.f(el(x, y-r*.2, r*.7, r*.25), mat, min(4, t+1)); s.f(re(int(x+d*r*.5), int(y-1), int(x+d*r*.5)+1, int(y)), 'ink', 0)
@place('crusader', stand=(92, 99), air='bubbles', lights=((66, 33, 6), (118, 33, 6)), cast=((4, 22, 107),))
def _(s, f):  # the Sea Bed: the tunnel stands behind the Captain like a frame
    bands(s, ALL(), 0, 80, ('deep', 4), ('deep', 3), ('deep', 3), ('deep', 2), ('deep', 2), ('deep', 1))
    for x, w in ((8, 9), (34, 5), (50, 10), (122, 7)): m = po((x+16, -1), (x+16+w, -1), (x-14+w, 74), (x-22, 74)); shift(s, m & re(0, 0, W, 40), 1); shift(s, m & re(0, 40, W, 60) & CHECK, 1)
    for x, y, r in ((18, 3, 9), (60, 1, 14), (112, 2, 12)): s.f(el(x, y, r, 1.4), 'white', 4)
    # somebody's tram has been down here for longer than we have
    s.hills(60, 'deep', 2, 3, .07, 2); m = po((2, 47), (32, 38), (37, 54), (7, 64)); s.f(m, 'deep', 1); s.f(po((0, 46), (32, 36), (33, 39), (1, 49)), 'deep', 1); [s.f(po((x, 50-(x-6)*.31), (x+6, 48-(x-6)*.31), (x+7.4, 53-(x-6)*.31), (x+1.4, 55-(x-6)*.31)), 'deep', 3) for x in (7, 16, 25)]; s.f(cv(1, (3, 46), (32, 37)), 'deep', 3); s.hills(62, 'deep', 1, 2, .09, 0, rim=3)
    for x, y, r, d in ((40, 26, 3, 1), (47, 21, 2.4, 1), (34, 20, 2.4, 1), (48, 30, 2, 1)): fish(s, x, y, r, d, 'coral', 2)
    # the tunnel: a hill of rock, a ring of brass and rivets, a dark way in
    s.p(bl((46, 100), (52, 62), (62, 32), (84, 14), (106, 16), (124, 34), (134, 62), (142, 100)), 'deep', d=7, b=-1)
    for x, y in ((60, 48), (56, 66), (126, 50), (131, 70), (78, 21), (110, 24)): s.f(cv(1, (x, y), (x+4, y+3), (x+3, y+7)), 'deep', 0)
    r1 = (el(92, 58, 33) | re(59, 58, 125, 100)); r2 = (el(92, 58, 26) | re(66, 58, 118, 100)); s.f(ring(r1), 'ink', 0); s.p(r1 & ~r2, 'copper', d=3, b=-.3); s.f(ring(r2) & r1, 'ink', 0); bands(s, r2, 32, 96, ('deep', 0), ('deep', 0), ('ink', 0))
    for i in range(3): s.f((el(92, 60, 21-i*6) | re(71+i*6, 60, 113-i*6, 100)) & ~(el(92, 60, 20-i*6) | re(72+i*6, 60, 112-i*6, 100)), 'deep', 1)
    for a in range(180, 361, 20): s.p(el(92+29.5*cos(rad(a)), 58+29.5*sin(rad(a)), 1.8), 'gold', d=1, b=.4)
    for x in (62.5, 121.5):
        for y in (68, 78, 88): s.p(el(x, y, 1.8), 'gold', d=1, b=.4)
    for x in (66, 118): shine(s, x, 33, 10, 6); s.p(re(x-2, 28, x+3, 31), 'gold', d=1); s.f(el(x+.5, 34, 3.4), 'fire', 3); s.f(el(x+.5, 34, 2.2), 'fire', 4)
    s.p(cog(92, 25, 6, 9, 5, 1.5), 'gold', d=1.4, b=.1); s.f(el(92, 25, 2.4), 'gold', 0)
    # sand, and what grows on it
    s.hills(82, 'fur', 1, 1.6, .1, 1, rim=2)
    # Maud has borrowed the glass of somebody's clock
    m = el(26, 63, 25, 24); r = m & ~nd.binary_erosion(m, iterations=1); f.f(r, 'pane', 3); f.f(cv(2, (8, 54), (12, 47), (18, 43)), 'white', 4); f.f(cv(1, (42, 78), (46, 72)), 'white', 4); f.p(re(8, 85, 46, 90), 'gold', d=1.4, b=.1)
    # in front: sand, coral, weed, a tea pot somebody misses
    x = np.arange(W); h = 90+1.6*np.sin(x*.12)+.8*np.sin(x*.3); m = np.arange(H)[:, None] > h[None, :]; f.f(m, 'fur', 2); f.f(m & ~moved(m, 0, 1), 'fur', 4); f.dots([(a, b) for a, b in f.rand(60, 0, 92, W, H)], 'fur', 1); f.dots(f.rand(20, 0, 93, W, H), 'fur', 3)
    for x, h, p in ((2, 34, 0), (7, 22, 1), (128, 30, 2), (133, 42, 0), (123, 16, 3)): weed(f, x, 96, h, p, b=-.2)
    for q in (((58, 96), (57, 88), (53, 82)), ((58, 92), (62, 87), (62, 80)), ((57, 90), (57, 84), (58, 78)), ((62, 87), (66, 84))): f.p(cv(3, *q), 'coral', d=1, b=.1)
    f.p(el(112, 91, 6, 5), 'steel', d=2, b=.1); f.p(cv(2, (107, 90), (103, 88), (102, 84)), 'steel', d=1); f.p(cv(1.6, (117, 88), (121, 90), (117, 94)), 'steel', d=1); f.p(el(112, 86, 3, 1.4), 'steel', d=1, b=.4); f.p(ov(78, 94, 4, 2.4, 0), 'coral', d=1, b=.5)
    ink(f)

def tubes(s, *q):
    """Pipes with a dark contour: (width, brightness, material, points...)."""
    for w, b, mat, *p in q: m = cv(w, *p); s.f(ring(m), 'ink', 0); s.p(m, mat, d=w*.42, b=b, line=False)
def cuff(s, x, y, w, h, b=0, mat='gold'):
    """A flange around a pipe, with bolts."""
    ob(s, re(x, y, x+w, y+h), mat, d=1, b=b); [s.f(re(i, y+h//2, i+1, y+h//2+1) if w > h else re(x+w//2, i, x+w//2+1, i+1), mat, 0) for i in (range(x+1, x+w, 3) if w > h else range(y+1, y+h, 3))]
def gauge(s, x, y, r, a): ob(s, el(x, y, r), 'gold', d=1.4); s.f(el(x, y, r-1.4), 'bone', 4); s.f(el(x, y, r-1.4) & re(int(x), 0, W, int(y)), 'red', 3); s.f(cv(1, (x, y), (x+(r-2)*cos(rad(a)), y+(r-2)*sin(rad(a)))), 'ink', 0)
def valve(s, x, y, r, mat='red'): m = el(x, y, r) & ~el(x, y, r*.62) | cv(1.4, (x-r+1, y), (x+r-1, y)) | cv(1.4, (x, y-r+1), (x, y+r-1)); ob(s, m, mat, d=1, b=.2); s.p(el(x, y, 1.6), 'gold', d=1)
@place('basilisk', stand=(78, 78), air='steam', lights=((20, 31, 9),), cast=((7, 22, 112),))
def _(s, f):  # the Steam Pipes: warm, damp, no way out, and something above your head
    bands(s, ALL(), 0, 96, ('rust', 1), ('rust', 1), ('rust', 1), ('rust', 0)); s.bricks(ALL(), 'rust', 0, 6, 11)
    s.f(soft(el(20, 34, 30, 28), 2), 'rust', 2); s.bricks(el(20, 34, 30, 28), 'rust', 1, 6, 11)
    # far pipes are only shadows
    for q in (((30, -4), (30, 30), (44, 40), (44, 100)), ((112, -4), (110, 20), (96, 30), (60, 30), (56, 60), (60, 100)), ((-4, 52), (30, 54), (60, 50), (140, 56))): s.f(cv(5, *q), 'rust', 0)
    # the end of a very big pipe, and green daylight a long way behind it: she stands out against that
    m = el(78, 36, 35); s.f(ring(m), 'ink', 0); s.p(m, 'iron', d=3, b=0); s.f(el(78, 36, 29.4), 'ink', 0); m = el(78, 36, 28.4); s.f(m, 'verd', 1)
    for i, r in enumerate((24, 18.5, 12.5)): s.f(soft(el(78+i, 36-i, r), 1), 'verd', 2+i)
    s.f(re(0, 56, W, 62) & m, 'verd', 0); s.f(re(0, 56, W, 57) & m, 'verd', 3)
    for i in range(16): t = rad(i*22.5+8); s.p(el(78+32.4*cos(t), 36+32.4*sin(t), 1.7), 'gold', d=1, b=.2)
    tubes(s, (9, -.5, 'verd', (-6, 14), (20, 14), (30, 14), (34, 10), (34, -6)), (9, -.4, 'copper', (142, 8), (130, 8), (124, 12), (124, 24), (130, 30), (142, 30)), (7, -.6, 'copper', (12, -6), (12, 30), (16, 40), (30, 42), (34, 48), (34, 100)), (10, -.6, 'verd', (128, 100), (128, 40), (129, 30)), (6, -.4, 'iron', (-6, 62), (14, 62), (20, 68), (20, 100)))
    cuff(s, 24, 8, 4, 13); cuff(s, 7, 23, 11, 4); cuff(s, 119, 16, 11, 4, -.2); cuff(s, 29, 56, 11, 4); cuff(s, 122, 64, 13, 4)
    gauge(s, 118, 52, 7, 200); valve(s, 12, 14, 6.4); valve(s, 20, 62, 5, 'gold'); 
    for x, y, d in ((40, 9, 1), (117, 30, -1)): [puff(s, x+d*i*5, y-i*2, 1.6+i*.9, 'white', 3, 4, i) for i in range(3)]
    # a lamp somebody left on in spring
    s.f(cv(1, (20, 21), (20, 27)), 'ink', 0); shine(s, 20, 31, 13, 7); ob(s, re(17, 26, 24, 29), 'iron', d=1); s.f(re(18, 29, 23, 34), 'fire', 4); s.f(re(18, 33, 23, 34), 'fire', 3)
    s.f(re(0, 88, W, H), 'soil', 1)
    # in front: the pipes she lies on
    tubes(f, (13, -.1, 'copper', (40, 104), (42, 88), (50, 82), (64, 81), (100, 81), (144, 80)), (8, -.3, 'verd', (62, 100), (74, 95), (90, 94), (144, 95)))
    cuff(f, 70, 73, 5, 16); cuff(f, 111, 72, 5, 16); cuff(f, 96, 89, 4, 12); [puff(f, 126+i*4, 68-i*6, 2+i*1.2, 'white', 3, 4, i+3) for i in range(3)]; valve(f, 54, 82, 6)

@place('sphinx', stand=(98, 98), air='dust', lights=((50, 34, 30),), cast=((5, 21, 113), (11, 58, 121)))
def _(s, f):  # the Clock Tower from inside: it is four minutes to eight, and the evening shines through the glass
    s.f(ALL(), 'dusty', 1); s.bricks(ALL(), 'dusty', 0, 6, 12); s.f(soft(el(50, 34, 52, 50), 2), 'dusty', 2); s.bricks(el(50, 34, 52, 50), 'dusty', 1, 6, 12)
    gears(s, (114, 24, 21, 'dusty', 0, None, 18, 5), (126, 62, 17, 'dusty', 0, None, 15, 0), (6, 72, 15, 'dusty', 0, None, 14, 3))
    # the great dial
    ob(s, el(50, 34, 33), 'copper', d=2, b=-.4); s.f(el(50, 34, 30), 'dial', 1); s.f(el(50, 34, 29), 'dial', 3); s.f(soft(el(46, 40, 21), 1) & el(50, 34, 29), 'dial', 4)
    for i in range(12): t = rad(i*30); s.f(cv(2.4 if i % 3 == 0 else 1.4, (50+(20 if i % 3 == 0 else 22)*sin(t), 34-(20 if i % 3 == 0 else 22)*cos(t)), (50+26*sin(t), 34-26*cos(t))), 'soil', 1)
    s.f(el(50, 34, 28.6) & ~el(50, 34, 27.6), 'dial', 1); s.f(el(50, 34, 10) & ~el(50, 34, 9), 'dial', 2)
    for a, l, w in ((238, 15, 3), (336, 23, 2)): t = rad(a); s.f(cv(w, (50-5*sin(t), 34+5*cos(t)), (50+l*sin(t), 34-l*cos(t)), w2=1), 'ink', 0); s.f(ov(50+l*.68*sin(t), 34-l*.68*cos(t), 3 if w > 2 else 2.4, 1.6, a-90), 'ink', 0)
    s.p(el(50, 34, 3.4), 'gold', d=1.4)
    # its light falls into the room
    for q in (((26, 50), (56, 62), (30, 100), (-30, 100)), ((58, 62), (74, 50), (124, 100), (74, 100))): shift(s, po(*q) & CHECK & ~el(50, 34, 34), 1)
    # beams, a shaft and wheels that are awake
    ob(s, re(-2, 66, 138, 71), 'brown', d=1.4, b=-.5); ob(s, re(87, -2, 92, 98), 'brown', d=1.4, b=-.7); [s.dots(((x, 68),), 'iron', 3) for x in range(4, W, 12)]
    gears(s, (112, 14, 15, 'gold', 1, 3, 15, 5), (129, 34, 10, 'copper', 1, 3, 11, 8), (97, 33, 8, 'copper', 1, 2, 10, 0), (5, 9, 11, 'gold', 1, 3, 12, 0), (6, 60, 9, 'copper', 1, 2, 10, 12)); s.p(el(112, 14, 3), 'gold', d=1, b=.4)
    s.f(cv(1, (126, 40), (126, 76)), 'iron', 2); s.p(el(126, 80, 6), 'gold', d=2)
    # in front: a railing, his diary, an oil can
    f.f(re(0, 90, W, H), 'dusty', 0); f.p(re(-2, 88, 138, 92), 'gold', d=1, b=-.1); [f.p(re(x, 90, x+3, 98), 'gold', d=1, b=-.5) for x in range(6, W, 14)]
    f.p(po((31, 88), (31, 82), (34, 80), (34, 78), (39, 78), (39, 80), (42, 82), (42, 88)), 'verd', d=2, b=.1); f.p(cv(2, (40, 82), (45, 78), (47, 72), w2=1), 'verd', d=1, b=.3)
    ink(f)

def papers(f, x, y, n, w=11, seed=0):
    """A stack of forms that nobody has read."""
    q = np.random.default_rng(seed)
    for i in range(n): d = int(q.integers(-1, 2)); f.f(re(x+d, y-i*2-2, x+d+w, y-i*2), 'bone', 4 if i % 2 else 3); f.f(re(x+d, y-i*2-1, x+d+w, y-i*2), 'bone', 2)
def stamp(f, x, y, mat='red'): f.p(re(x-4, y-4, x+5, y), mat, d=1, b=.1); f.p(re(x-1, y-9, x+2, y-3), 'brown', d=1); f.p(el(x+.5, y-11, 3), 'brown', d=1.4, b=.5)
@place('demon', stand=(96, 98), air='embers', lights=((30, 48, 20), (68, 60, 6)), cast=((23, 28, 108),))
def _(s, f):  # the office of Cinder & Partners: an oven with a desk in it
    s.f(ALL(), 'coal', 1); s.bricks(ALL(), 'coal', 0, 6, 11)
    for r in (76, 60): m = el(68, 62, r, r*.86) & ~el(68, 62, r-6, r*.86-6); s.f(m, 'coal', 2); [s.f(cv(1, (68+(r-6)*cos(a), 62+(r*.86-6)*sin(a)), (68+r*cos(a), 62+r*.86*sin(a))), 'coal', 0) for a in np.arange(3.1, 6.4, .14)]; s.f(ring(m) & ~m, 'coal', 0)
    # the oven door is open, that is their heating
    m = el(30, 48, 27) | re(3, 48, 57, 98); ob(s, m, 'iron', d=3, b=-.2); i = el(30, 48, 21) | re(9, 48, 51, 98); s.f(i, 'fire', 0); s.f(el(30, 60, 19, 26) & i, 'fire', 1)
    for x, w, h in ((14, 12, 34), (46, 12, 36), (22, 14, 48), (39, 14, 46), (30, 16, 56)): s.flame(x, 92, w, h)
    for a in range(180, 361, 30): s.p(el(30+24*cos(rad(a)), 48+24*sin(rad(a)), 1.8), 'gold', d=1, b=.2)
    shine(s, 30, 52, 44, 34, clip=~m & np.isin(s.g, [LET['coal', k] for k in range(5)]))
    # drawers for everybody in the city, as far up as one can see; some are too hot to touch
    ob(s, re(72, 12, 134, 98), 'iron', d=2, b=-1.1)
    for j, y in enumerate(range(15, 90, 11)):
        for k, x in enumerate(range(75, 130, 14)):
            hot = (j*3+k*5) % 7 == 0; q = re(x, y, x+12, y+9); s.f(q, 'iron', 1); s.f(re(x, y, x+12, y+1), 'iron', 2); s.f(re(x, y+8, x+12, y+9), 'ink', 0)
            if hot: s.f(re(x, y+8, x+12, y+9), 'fire', 2); s.f(re(x+1, y+7, x+11, y+8), 'fire', 1)
            s.f(re(x+4, y+3, x+8, y+5), 'gold', 1); s.f(re(x+4, y+3, x+8, y+4), 'gold', 2)
    q = re(103, 26, 115, 38); s.f(q, 'ink', 0); s.p(re(101, 31, 117, 40), 'iron', d=1, b=.2); papers(s, 103, 32, 3, 10, 3); s.f(re(107, 35, 111, 37), 'gold', 3)
    # a pipe for the smoke, a lamp nobody needs
    ob(s, re(62, -2, 69, 40), 'copper', d=2, b=-.8); ob(s, re(60, 14, 71, 18), 'gold', d=1, b=-.5); ob(s, re(60, 36, 71, 40), 'gold', d=1, b=-.5)
    # in front: the desk, forms, stamps, a bell
    f.p(re(-2, 84, 138, 89), 'brown', d=2, b=.1); f.f(re(0, 89, W, H), 'brown', 0); [f.p(re(x, 91, x+26, 99), 'brown', d=1, b=-.9) for x in range(3, W, 33)]; [f.f(re(x+11, 93, x+15, 95), 'gold', 2) for x in range(3, W, 33)]
    papers(f, -4, 84, 4, 12, 1); papers(f, 121, 84, 11, 13, 2); stamp(f, 57, 84); stamp(f, 68, 84, 'teal'); f.p(el(24, 87, 5, 4) & re(0, 0, W, 88), 'gold', d=2, b=.2); f.f(re(23, 81, 25, 83), 'gold', 3); f.f(re(18, 87, 31, 88), 'iron', 1)
    f.f(po((38, 84), (50, 84), (51, 88), (37, 88)), 'bone', 4); f.f(el(44, 86, 2.6, 1), 'red', 2)
    ink(f)

def candle(s, x, y, h=7): s.p(re(x-1, y-h, x+2, y), 'bone', d=1, b=.2); s.f(el(x+.5, y-h-2.4, 2, 3), 'fire', 3); s.f(el(x+.5, y-h-2, 1, 1.8), 'fire', 4)
def chair(s, x, y, w=15, mat='red'):
    """The back of a chair that has cost more than a tram."""
    m = el(x, y, w/2, 8) | re(int(x-w/2), int(y), int(x+w/2), H); ob(s, m, 'gold', d=1.4, b=-.4); s.p(nd.binary_erosion(m, iterations=2), mat, d=2, b=-.5); s.p(el(x, y-8, 2.2), 'gold', d=1, b=.2)
@place('king', stand=(70, 98), air=None, lights=((26, 17, 13), (114, 17, 13), (35, 73, 5), (98, 73, 5)), cast=((3, 17, 109), (6, 121, 109, True)))
def _(s, f):  # the Golden Spoon: one table, seven chairs, and shares that fall
    s.f(ALL(), 'velvet', 1)
    for y in range(0, 66, 10):
        for x in range(4 + (y//10 % 2)*7, W, 14): s.f(el(x, y+3, 2, 3), 'velvet', 2); s.f(re(x, y+1, x+1, y+6), 'velvet', 1); s.dots(((x, y-1), (x-3, y+6), (x+3, y+6)), 'velvet', 2)
    s.p(re(-2, 62, 138, 66), 'gold', d=1, b=-.6); s.f(re(0, 66, W, H), 'brown', 1); boards(s, re(0, 66, W, H), 'brown', 0, 4, 12)
    # curtains and between them the sign of the house
    for x, d in ((0, 1), (136, -1)):
        m = po((x-d*2, -2), (x+d*18, -2), (x+d*14, 26), (x+d*6, 42), (x+d*10, 70), (x-d*2, 70)); ob(s, m, 'red', d=4, b=-.6); [s.f(cv(1, (x+d*k, -2), (x+d*k*.8, 24), (x+d*k*.4, 42), (x+d*k*.6, 70)) & m, 'red', 0) for k in (4, 9, 13)]; ob(s, ov(x+d*4, 42, 6, 2, d*-12), 'gold', d=1)
    ob(s, el(70, 22, 27, 18), 'gold', d=2, b=-.1); s.f(el(70, 22, 23.6, 14.6), 'velvet', 0); s.f(el(70, 22, 23.6, 14.6) & ~el(70, 23, 23, 14.4), 'ink', 0)
    ob(s, ov(59, 20, 8, 5.4, 12), 'gold', d=2, b=.4); s.p(ov(58.6, 20, 5.4, 3.4, 12), 'gold', d=2, b=-.7); ob(s, cv(2.4, (67, 21.6), (80, 24.6), (88, 26), w2=3.4), 'gold', d=1, b=.4)
    # chandeliers
    for x in (26, 114):
        s.f(cv(1, (x, -1), (x, 12)), 'gold', 1); shine(s, x, 17, 24, 16, clip=np.isin(s.g, [LET['velvet', k] for k in range(5)])); ob(s, el(x, 21, 11, 3) & ~el(x, 19, 9, 2.4), 'gold', d=1, b=.2); ob(s, el(x, 13, 2.4), 'gold', d=1, b=.2)
        for d in (-10, -4, 4, 10): candle(s, x+d, 20, 4)
        for d in (-7, 0, 7): s.f(re(x+d, 24, x+d+1, 26), 'pane', 4)
    # what his shares do, in a frame
    for x0 in (30, 88): ob(s, re(x0+1, 42, x0+18, 58), 'gold', d=1, b=-.2); s.f(re(x0+3, 44, x0+16, 56), 'bone', 4)
    s.f(cv(1, (33, 46), (36, 48), (38, 46), (41, 51), (43, 50), (45, 55)), 'red', 2); s.p(el(97.5, 50, 4), 'pane', d=1); s.f(re(96, 52, 99, 56), 'brown', 1)
    for x in (17, 45, 95, 121): chair(s, x, 60)
    # in front: the table with everything on it
    f.p(re(-2, 85, 138, 90), 'white', d=1.4, b=.4); f.p(re(-2, 89, 138, 98), 'white', d=1, b=-.5)
    for x in range(-4, W, 12): f.f(el(x+6, 89, 6, 4) & re(0, 89, W, H), 'white', 4); f.f(re(x, 93, x+1, H), 'white', 1)
    f.p(el(46, 85, 10, 1.8), 'steel', d=1, b=.2); f.p(el(46, 84, 8, 8) & re(0, 0, W, 84), 'steel', d=3, b=.3); f.p(el(46, 75, 1.6), 'gold', d=1)
    for x in (35, 98): f.p(re(x-3, 83, x+4, 86), 'gold', d=1); candle(f, x, 83, 8)
    for x, c in ((15, 'green'), (121, 'fur')): f.p(el(x, 87, 11, 2.2), 'white', d=1, b=.3); f.p(el(x, 86, 6, 1.8), c, d=1, b=.2); f.f(re(x-15, 86, x-13, 91), 'steel', 3)
    f.p(el(70, 88, 10, 2), 'white', d=1, b=.2); f.p(el(70, 84.6, 6, 3), 'rose', d=2, b=.4); f.p(el(70, 81.4, 1.8), 'red', d=1); cup(f, 88, 89, 5, 'pane', tea=False)
    ink(f)

def spoon(s, x, y, a, l=9, mat='steel', fork=False):
    """A spoon or a fork that flies in the direction a."""
    c, d = cos(rad(a)), sin(rad(a)); m = cv(1.2, (x, y), (x-c*l, y-d*l)); m |= ov(x+c*2, y+d*2, 2.8, 1.8, a) if not fork else cv(1, (x, y), (x+c*4-d*1.6, y+d*4+c*1.6)) | cv(1, (x, y), (x+c*4+d*1.6, y+d*4-c*1.6)); s.f(ring(m), 'ink', 0); s.p(m, mat, d=1, b=.6, line=False)
@place('siren', stand=(92, 99), air='dust', lights=((60, 26, 6),), cast=((10, 24, 111),))
def _(s, f):  # the Scrapyard at sundown: everything here comes closer
    bands(s, ALL(), 0, 62, ('ember', 0), ('ember', 1), ('ember', 1), ('ember', 2), ('ember', 3), ('ember', 4)); disc(s, 104, 50, (24, 'ember', 4), (16, 'fire', 4))
    for x, y, w, t in ((22, 8, 40, 0), (90, 12, 46, 1), (128, 26, 36, 2), (40, 28, 26, 2)): s.cloud(x, y, w, 'ember', t+1, t)
    # behind the last heap: an old theatre, and a workshop with a light under its roof
    s.f(re(50, 38, 70, 80), 'ember', 0); s.f(po((47, 39), (60, 14), (73, 39)), 'ember', 0); s.f(re(66, 14, 69, 32), 'ember', 0); s.f(el(60, 30, 4) | re(56, 30, 64, 34), 'fire', 3); s.f(el(60, 30, 2.6) | re(57, 30, 63, 33), 'fire', 4); s.f(re(60, 26, 61, 34) | re(56, 30, 64, 31), 'ember', 0); plume(s, 69, 11, 20, -9, 5, 2, 4, 'ember', 2, 3)
    s.f(re(74, 50, 104, 80) | el(89, 50, 13, 9), 'ember', 1); [s.f(re(x, 52, x+2, 66), 'ember', 0) for x in range(77, 104, 5)]; s.f(re(72, 48, 106, 51), 'ember', 1)
    # heaps
    for x, y, w, t in ((44, 58, 40, 1), (128, 52, 44, 1), (84, 64, 40, 0)): s.f(bl((x-w*.6, 84), (x-w*.35, y+8), (x-w*.1, y), (x+w*.14, y+3), (x+w*.4, y+12), (x+w*.6, 84), (x, 90)), 'ember', t)
    gears(s, (126, 60, 11, 'rust', 2, 3, 12, 5), (112, 70, 9, 'iron', 1, 2, 10, 0), (134, 76, 10, 'copper', 1, 2, 11, 9), (54, 68, 9, 'copper', 1, 2, 10, 4), (66, 76, 8, 'iron', 1, 2, 9, 0), (44, 78, 9, 'rust', 2, 3, 11, 0))
    for q in (((118, 62), (110, 46)), ((130, 52), (134, 38)), ((50, 64), (46, 50)), ((62, 70), (68, 58))): s.f(cv(2.4, *q), 'ink', 0); s.f(cv(1.4, *q), 'steel', 1)
    ob(s, re(118, 66, 134, 80), 'red', d=2, b=-.9); s.f(re(121, 69, 126, 75), 'ink', 0); s.f(re(128, 69, 133, 75), 'ink', 0)
    s.f(re(0, 82, W, H), 'soil', 1); s.hills(82, 'soil', 2, 1.4, .13); s.dots(s.rand(60, 0, 84, W, H), 'rust', 3)
    # an iron tree (it holds)
    for w, *q in ((7, (12, 100), (13, 70), (9, 44), (14, 20)), (4, (10, 48), (22, 34), (36, 26), (42, 14)), (4, (11, 40), (2, 28), (-4, 16)), (3, (24, 33), (34, 38), (42, 36)), (3, (13, 26), (22, 14), (24, 2))): m = cv(w, *q, w2=w*.5); s.f(ring(m), 'ink', 0); s.p(m, 'iron', d=2, b=-.1, line=False)
    for x, y, r in ((42, 12, 4), (24, 3, 4), (43, 35, 3.4), (14, 17, 4), (1, 14, 4), (34, 25, 3)): ob(s, cog(x, y, r, 7, x, 1.2, 1), 'copper', d=1, b=0)
    # and what is on its way to him
    for i, (x, y) in enumerate(((58, 48), (52, 62), (76, 36), (74, 20), (118, 30), (128, 44), (100, 17), (60, 80), (128, 88))): spoon(s, x, y, np.degrees(np.arctan2(66-y, 92-x)), 8, 'steel' if i % 3 else 'gold', i % 2 == 1)
    for x, y in ((70, 44), (112, 38), (88, 14)): ob(s, el(x, y, 2), 'iron', d=1, b=.5)
    # in front: more of it
    f.p(bl((-6, 100), (0, 92), (14, 89), (30, 93), (50, 92), (62, 100)), 'soil', d=3, b=.6); f.p(bl((92, 102), (106, 92), (124, 88), (142, 92), (142, 102)), 'soil', d=3, b=.6)
    for x, y, r, c in ((8, 92, 7, 'copper'), (122, 94, 9, 'copper'), (46, 96, 6, 'gold')): f.p(cog(x, y, r, 9, x, 1.8, r*.3), c, d=1.4, b=-.1)
    for i in range(5): f.p(el(24, 95-i*2.4, 5, 1.6) & ~el(24, 94.6-i*2.4, 3.2, .7), 'steel', d=1, b=.1)
    f.p(re(103, 88, 112, 98), 'teal', d=2, b=-.2); f.p(el(107.5, 88, 5, 1.6), 'teal', d=1, b=.5); ink(f)

@place('lich', stand=(72, 97), air='dust', lights=((22, 85, 5), (48, 85, 5), (88, 85, 5), (114, 85, 5)), cast=((7, 26, 101),))
def _(s, f):  # the Old Theatre: one beam of moonlight, a horn, three chairs, and nobody has bought a ticket
    s.f(ALL(), 'gloom', 0); m = re(18, 10, 118, 80); bands(s, m, 10, 80, ('gloom', 1), ('gloom', 1), ('gloom', 2), ('gloom', 2))
    # an old painted city as scenery
    for x, y, w in ((26, 44, 10), (38, 36, 8), (48, 46, 11), (88, 42, 10), (100, 34, 8), (106, 48, 10)): s.f(re(x, y, x+w, 80), 'gloom', 3); s.f(po((x-1, y), (x+w/2, y-7), (x+w+1, y)), 'gloom', 3); s.f(re(x+w-2, y, x+w, 80), 'gloom', 2); [s.f(re(i, j, i+2, j+3), 'gloom', 1) for i in range(x+2, x+w-2, 4) for j in range(y+4, 72, 8)]
    ob(s, el(38, 22, 6), 'gold', d=2, b=-.8); s.f(cv(1, (38, 10), (38, 16)), 'gloom', 4)
    # the beam
    b = po((62, -2), (78, -2), (112, 82), (38, 82)); shift(s, b, 1); shift(s, po((66, -2), (74, -2), (98, 82), (50, 82)) & CHECK, 1)
    # curtains
    for x, d in ((0, 1), (W, -1)):
        m = po((x-d*4, -4), (x+d*34, -4), (x+d*30, 30), (x+d*18, 50), (x+d*13, 56), (x+d*20, 84), (x-d*4, 84)); ob(s, m, 'plush', d=5, b=-.3); [s.f(cv(1, (x+d*k, 4), (x+d*k*.86, 30), (x+d*k*.4, 56), (x+d*k*.6, 84)) & m, 'plush', 0) for k in (5, 11, 18, 25, 30)]; [s.f(cv(1, (x+d*(k-2), 4), (x+d*(k-2)*.86, 30), (x+d*(k-2)*.4, 54)) & m, 'plush', 3) for k in (11, 18, 25)]
        ob(s, ov(x+d*7, 56, 9, 2.4, d*-10), 'gold', d=1, b=-.3); [s.f(cv(1, (x+d*q, 58), (x+d*q, 63)), 'gold', 1) for q in (4, 7, 10)]
    for i in range(7): x = i*20-2; m = el(x+10, 2, 12, 12); ob(s, m, 'plush', d=4, b=-.1); s.f(el(x+10, 2, 12, 12) & ~el(x+10, 1, 12, 11) & re(0, 8, W, 20), 'gold', 1); [s.dots(((x+10+k, 14),), 'gold', 2) for k in (-3, 0, 3)]
    ob(s, re(-2, -2, 138, 4), 'gold', d=1, b=-.6)
    # the stage
    s.f(re(0, 80, W, H), 'brown', 1); s.f(re(0, 80, W, 81), 'brown', 3); [s.f(cv(1, (74+(x-74)*.7, 81), (x, 96)), 'brown', 0) for x in range(-20, 160, 12)]; shift(s, el(74, 85, 40, 5), 1)
    # chairs that wait for the others
    for x in (112, 124): ob(s, re(x-5, 66, x+6, 76), 'plush', d=2, b=0); [ob(s, re(x+k, 76, x+k+2, 88), 'brown', d=1, b=-.2) for k in (-5, 4)]; ob(s, re(x-6, 76, x+7, 79), 'plush', d=1, b=.4)
    # in front: the lamps at the edge of the stage, and the first row
    f.p(re(-2, 88, 138, 92), 'brown', d=1, b=-.2)
    for x in (22, 48, 88, 114): f.p(el(x, 89, 5, 4.4) & re(0, 0, W, 90), 'gold', d=1.4, b=-.2); f.f(el(x, 85, 2.6, 1.4), 'fire', 4)
    f.f(re(0, 92, W, H), 'gloom', 0)
    for i in range(-1, 9): x = i*17+4; f.p(el(x+7, 94, 7, 4) | re(x, 94, x+14, 98), 'plush', d=2, b=-.5 if i % 2 else -.3); f.f(el(x+7, 94, 1), 'gold', 1)
    ink(f)

def bigwheel(s, x, y, r, mat, a=11, seats=None, t=2):
    """A Ferris wheel; seats: the colours of its cabins."""
    [s.f(cv(1, (x, y), (x+(r-1)*cos(rad(i*22.5+a)), y+(r-1)*sin(rad(i*22.5+a)))), mat, t+1 if i % 2 else t) for i in range(16)]; s.f(el(x, y, r) & ~el(x, y, r-1.4), mat, t+1); s.f(el(x, y, r*.76) & ~el(x, y, r*.76-1), mat, t); s.p(el(x, y, r*.12), mat, d=2, b=.8)
    for i in range(8): q = rad(i*45+a); c, d, k = x+r*cos(q), y+r*sin(q), r/34; m = seats[i % len(seats)] if seats else mat; s.p(po((c-4*k, d), (c+4*k, d), (c+3*k, d+6*k), (c-3*k, d+6*k)), m, d=1, b=.5 if not seats else 0); s.f(po((c-5*k, d), (c, d-4*k), (c+5*k, d)), m, 3)
    for q in (-1, 1): s.f(cv(2, (x, y), (x+q*r*.42, y+r*1.24)), mat, t+1)
def booth(s, f, x0, lit=False):
    """The box of the Automaton: a red curtain, a counter, a slot for one penny. 64 wide."""
    X = lambda x: x-50+x0
    ob(s, re(X(50), 14, X(114), 100), 'purple', d=2, b=-.6); i = re(X(56), 22, X(108), 92); bands(s, i, 22, 92, ('plush', 1), ('plush', 0))
    for r, k in ((24, 2), (17, 3), (10, 4))[:3 if lit else 2]: s.f(soft(el(X(82), 44, r, r*1.06), 2) & i, 'plush', k)
    for x, d in ((X(56), 1), (X(108), -1)): m = po((x, 20), (x+d*16, 20), (x+d*13, 40), (x+d*5, 58), (x+d*7, 92), (x, 92)); ob(s, m, 'red', d=3, b=-.1); [s.f(cv(1, (x+d*k, 20), (x+d*k*.8, 40), (x+d*k*.36, 58), (x+d*k*.45, 92)) & m, 'red', 0) for k in (5, 10)]; ob(s, ov(x+d*3, 57, 5, 1.8, d*-10), 'gold', d=1)
    for x in (X(50), X(108)): s.p(re(x, 14, x+6, 98), 'gold', d=1.4, b=-.3); [s.f(re(x, y, x+6, y+1), 'gold', 0) for y in range(20, 96, 8)]
    ob(s, po((X(46), 20), (X(50), 6), (X(82), 0), (X(114), 6), (X(118), 20)), 'purple', d=3, b=0)
    for i in range(9): x = X(46)+i*8; s.f(re(x, 18, x+8, 20) | el(x+4, 20, 4, 4) & re(max(0, x), 20, x+8, 30), 'red' if i % 2 else 'bone', 1 if i % 2 else 3); s.f(el(x+4, 21, 4, 4) & ~el(x+4, 20, 4, 4), 'ink', 0)
    for i, x in enumerate(range(X(52), X(114), 6)): s.dots(((x, 16),), 'gold', 3) if not lit else s.f(el(x+.5, 15.5, 1.5), 'fire', 4 if i % 2 else 3)
    x = X(82); s.f(cv(1, (x, -1), (x, 6)), 'ink', 0); disc(s, x, 11, (8, 'purple', 3), (5, 'fire', 3), (3.4, 'fire', 4)); s.p(po((x-5, 8), (x-2, 4), (x+3, 4), (x+6, 8)), 'gold', d=1)
    f.p(re(X(48), 80, X(116), 98), 'purple', d=2, b=-.3); f.p(re(X(46), 77, X(118), 82), 'gold', d=1, b=.1); [f.f(po((X(x), 90), (X(x)+4, 85), (X(x)+8, 90), (X(x)+4, 95)), 'gold', 1) for x in (51, 61, 95, 105)]
    f.p(re(X(75), 85, X(90), 95), 'gold', d=1, b=.2); f.f(re(X(78), 89, X(87), 91), 'ink', 0); f.p(el(X(98), 77, 3, 1), 'copper', d=1)
@place('jester', stand=(82, 92), air='dust', lights=((82, 11, 16), (30, 21, 4)), cast=((11, 24, 108),))
def _(s, f):  # the Old Fair: one lamp, one box with a red curtain, and no other visitors
    bands(s, ALL(), 0, 70, ('fair', 0), ('fair', 0), ('fair', 1), ('fair', 1), ('fair', 2)); s.stars(30, y1=34, tones=(2, 3, 2))
    bigwheel(s, 26, 42, 34, 'fair')      # it stands still
    # tents
    for x, y, w in ((-4, 58, 34), (112, 44, 40)):
        s.f(po((x, y+14), (x+w/2, y), (x+w, y+14), (x+w-2, 90), (x+2, 90)), 'fair', 2); [s.f(po((x+w/2, y), (x+w*(k/6), y+14), (x+w*(k/6)+w*.02, 90), (x+w*((k+1)/6), 90), (x+w*((k+1)/6), y+14)), 'fair', 1) for k in (1, 3, 5)]; s.f(cv(1, (x+w/2, y), (x+w/2, y-7)), 'fair', 3); s.f(po((x+w/2, y-7), (x+w/2+7, y-5), (x+w/2, y-3)), 'fair', 3); s.f(re(int(x), y+13, int(x+w), y+15), 'fair', 3)
    s.hills(80, 'fair', 0, 1, .1); s.dots(s.rand(30, 0, 82, W, H), 'fair', 2)
    # strings of lamps that are off
    for q in (((-2, 8), (24, 17), (58, 8)), ((108, 9), (124, 17), (140, 12))):
        s.f(cv(1, *q), 'ink', 0); P = kit.spline(q)
        for k in range(5, len(P), 13): x, y = P[k]; s.f(el(x, y+2, 1.5), 'fair', 4 if k % 2 else 3)
    booth(s, f, 50)
    # in front: benches
    fan(f, 62, 80, 4, 60, 8, 6, ('purple', 2))
    f.p(re(-4, 91, 44, 95), 'brown', d=1, b=0); f.p(re(4, 95, 7, 99), 'brown', d=1); f.p(re(34, 95, 37, 99), 'brown', d=1); f.p(re(122, 91, 140, 95), 'brown', d=1, b=-.3)
    ink(f)

def tag(s, x, y, h=7, mat='gold', t=3):
    """A small key on a nail."""
    s.f(re(x, y-2, x+1, y), 'ink', 0); s.f(re(x-1, y, x+2, y+3), mat, t); s.f(re(x, y+1, x+1, y+2), 'ink', 0); s.f(re(x, y+3, x+1, y+h), mat, t); s.f(re(x+1, y+h-3, x+2, y+h-2) | re(x+1, y+h-1, x+2, y+h), mat, t)
@place('wizard', stand=(69, 99), air='dust', lights=((69, 13, 26),), cast=(('jester', 18, 111), ('lich', 121, 113, True)))
def _(s, f):  # the Workshop: under the roof, one lamp, and thousands of keys
    s.f(ALL(), 'attic', 1); boards(s, ALL(), 'attic', 0, 3, 9)
    # keys: every nail has one, but one
    for j, y in enumerate((24, 35, 46, 57, 68)):
        s.f(re(0, y-3, W, y-2), 'attic', 0)
        for i, x in enumerate(range(3+(j % 2)*3, W, 6)):
            if (j, i) == (1, 7): s.f(re(x, y-2, x+1, y), 'ink', 0); continue
            tag(s, x, y, 6+(i*7+j*3) % 3, ('gold', 'copper', 'steel', 'gold')[(i*5+j*3) % 4], 2)
    # the light: a cone out of the lamp
    c = po((62, 12), (76, 12), (118, 84), (20, 84)); swap(s, soft(c, 1), attic='lampl'); shift(s, c, 1); shift(s, soft(el(69, 14, 26), 1) & c, 1)
    # rafters
    for q in (((-4, 38), (69, -14)), ((142, 38), (69, -14))): m = cv(7, *q); s.f(ring(m), 'ink', 0); s.p(m, 'attic', d=2, b=.2, line=False)
    for x0, d in ((0, 1), (W, -1)): s.f(po((x0, -1), (x0+d*52, -1), (x0, 34)), 'attic', 0)
    m = po((10, 4), (27, -8), (38, -8), (38, 0), (16, 16)); s.f(nd.binary_dilation(m, iterations=2), 'attic', 3); s.f(m, 'night', 1); s.dots(((20, 7), (28, 1), (33, 1), (17, 11), (25, 5)), 'white', 4); s.f(cv(1, (13, 9), (26, -2)), 'attic', 3)
    ob(s, re(-2, 17, 138, 21), 'attic', d=1, b=.5); [s.dots(((x, 19),), 'gold', 3) for x in range(6, W, 14)]
    # drawings: a cog, somebody with long legs, a key
    for x, y, w, h in ((90, 25, 19, 15), (112, 28, 20, 17), (24, 27, 17, 20)): ob(s, re(x, y, x+w, y+h), 'bone', d=1, b=.1); s.dots(((x+w//2, y),), 'red', 3)
    s.f(cog(99, 32, 5, 9, 0, 1.2, 2), 'water', 1); s.f(re(92, 38, 106, 39), 'water', 2)
    s.f(re(118, 31, 126, 32) | re(120, 29, 124, 31) | ring(re(119, 32, 125, 37)) & re(118, 32, 126, 38), 'water', 1); s.f(cv(1, (120, 37), (117, 40), (119, 43)) | cv(1, (124, 37), (128, 40), (126, 43)), 'water', 1)
    s.f(el(29, 33, 3) & ~el(29, 33, 1.6) | re(29, 35, 30, 44) | re(29, 40, 33, 41) | re(29, 43, 33, 44), 'water', 1); s.f(re(35, 31, 39, 32) | re(35, 34, 38, 35), 'water', 2)
    # the lamp
    s.f(cv(1, (69, -1), (69, 5)), 'ink', 0); ob(s, po((58, 13), (65, 4), (74, 4), (81, 13)), 'verd', d=2, b=.1); s.f(el(69.5, 13.4, 6, 3) & re(0, 13, W, 20), 'fire', 4); s.f(re(58, 12, 81, 13), 'gold', 3)
    # in front: her bench, tools down
    f.p(re(-2, 86, 138, 91), 'lampl', d=2, b=.2); f.f(re(0, 91, W, H), 'lampl', 0); f.f(re(0, 94, W, 95), 'lampl', 1); f.f(re(40, 86, 98, 87), 'lampl', 4)
    f.p(cog(38, 82, 6, 10, 0, 1.6, 2), 'gold', d=1.2, b=.2); f.p(cog(47, 85, 3.6, 8, 10, 1.2, 1), 'copper', d=1, b=.2); f.p(cv(2.4, (92, 88), (104, 84)), 'red', d=1); f.p(cv(1.6, (104, 84), (113, 81)), 'steel', d=1, b=.4)
    f.f(po((56, 88), (76, 88), (79, 93), (53, 93)), 'bone', 4); f.f(re(59, 89, 66, 90) | re(60, 91, 70, 92), 'water', 2); f.f(el(72, 90.5, 2, 1) & ~el(72, 90.5, 1, .4), 'water', 1)
    f.p(el(99, 90, 2.4, 1), 'steel', d=1)
    ink(f)

@place('by', stand=None, air='steam', lights=((103, 45, 6), (27, 20, 9)))
def _(s, f):  # the last tram goes back, one stop too late, and there is only fog
    bands(s, ALL(), 0, 64, ('lilac', 1), ('lilac', 1), ('lilac', 2), ('lilac', 2), ('lilac', 3), ('lilac', 3)); s.f(re(0, 58, W, H), 'lilac', 3)
    for x, y, w in ((40, 30, 9), (52, 36, 7), (62, 33, 6), (72, 38, 9)): s.f(re(x, y, x+w, 62), 'lilac', 2); s.f(po((x-1, y), (x+w/2, y-7), (x+w+1, y)), 'lilac', 2)
    for x, y in ((43, 36), (55, 43), (65, 40), (76, 45), (76, 52)): s.f(re(x, y, x+2, y+3), 'gold', 4)
    fog(s, 59, 'lilac', 3, 2, 12, 3, 20, W, 20)
    # the street and the rails: they lead to where the tram goes
    g = po((-2, 72), (60, 60), (136, 58), (136, 98), (-2, 98)); s.f(g, 'lilac', 2); s.f(po((-2, 84), (70, 64), (136, 62), (136, 98), (-2, 98)), 'lilac', 1)
    for j, y in enumerate((66, 70, 75, 81, 88, 95)):
        w = 6+j*2
        for x in range(-(j % 2)*w//2-w, W+w, w): s.f(el(x+w/2, y, w*.36, .7+j*.2) & (s.g == LET['lilac', 1]), 'lilac', 2)
    for a in (((112, 62), (92, 68), (58, 82), (28, 100)), ((99, 61), (76, 66), (36, 78), (-6, 94))): s.f(cv(2, *a, w2=3), 'lilac', 0); s.f(cv(1, *a, w2=1.6), 'lilac', 4)
    # the tram from behind, its red light
    s.f(soft(el(106, 40, 24, 26), 2), 'lilac', 3); ob(s, re(94, 26, 119, 59), 'lilac', ink=('lilac', 0), d=2, b=-.2); s.f(re(94, 26, 119, 59), 'coral', 0); s.p(re(94, 26, 119, 59), 'plush', d=3, b=.2); ob(s, po((91, 27), (95, 22), (118, 22), (122, 27)), 'gold', d=1, b=-.8, ink=('lilac', 0))
    for x in (97, 107): s.f(re(x-1, 29, x+9, 43), 'plush', 0); s.f(re(x, 30, x+8, 42), 'fire', 3); s.f(re(x, 36, x+8, 42), 'fire', 4)
    s.f(re(108, 33, 113, 42) | el(110.5, 33, 2), 'plush', 0); s.f(re(94, 46, 119, 47), 'gold', 2); s.f(re(96, 59, 118, 61), 'ink', 0); [s.p(el(x, 61, 2.6), 'iron', d=1) for x in (99, 114)]
    disc(s, 103, 51, (4.4, 'red', 1), (3, 'red', 2), (1.6, 'red', 4)); [s.f(re(103-w, y, 104+w, y+1), 'red', 2) for y, w in ((64, 1), (67, 2), (71, 1))]; [puff(s, x, y, r, 'lilac', 3, 4, i) for i, (x, y, r) in enumerate(((76, 7, 6), (88, 10, 5), (98, 14, 3.6), (105, 18, 2.4)))]
    fog(s, 62, 'lilac', 3, 14, 7, 2, 70, 136, 14)
    # the stop: a lamp, a bench, a sign with nothing on it
    disc(s, 27.5, 20, (17, 'lilac', 3), (10, 'lilac', 4), (4.6, 'fire', 4)); s.f(cv(1, (18, 24), (22, 11), (27, 9)), 'ink', 0); ob(s, re(15, 22, 18, 90), 'iron', d=1); ob(s, po((22, 16), (27.5, 11), (33, 16)), 'iron', d=1); ob(s, re(13, 86, 20, 90), 'iron', d=1, b=.2)
    ob(s, el(16.5, 40, 7), 'verd', d=1.4, b=.1); s.f(el(16.5, 40, 4.6), 'bone', 3)
    for x in (32, 55): ob(s, re(x, 80, x+2, 90), 'iron', d=1)
    ob(s, re(29, 77, 60, 80), 'brown', d=1, b=.1); ob(s, re(29, 67, 60, 70), 'brown', d=1, b=0); ob(s, re(29, 71, 60, 74), 'brown', d=1, b=-.2); [s.f(re(x, 66, x+1, 80), 'ink', 0) for x in (33, 56)]
    # in front: fog that comes closer, a puddle with the lamp in it
    s.f(el(82, 88, 17, 3.4), 'lilac', 3); s.f(el(82, 88.6, 12, 2), 'lilac', 4); s.f(el(80, 88, 4, 1), 'fire', 4)
    fog(f, 96, 'lilac', 3, 4, 7, 2, 0, W, 24)

# ---- the end
@place('end0', stand=None, air='dust', lights=((22, 20, 6), (118, 16, 6)), cast=(('hydra', 24, 102), ('dragon', 110, 99), (1, 67, 107)))
def _(s, f):  # it takes all night to hand out the keys, and then it is morning
    bands(s, ALL(), 0, 66, ('dawn', 0), ('dawn', 1), ('dawn', 1), ('dawn', 2), ('dawn', 3), ('dawn', 4)); s.stars(14, y1=16, tones=(3, 4)); disc(s, 66, 62, (26, 'dawn', 4), (17, 'fire', 4)); s.cloud(100, 10, 34, 'dawn', 2, 1); s.cloud(34, 26, 30, 'dawn', 3, 2); s.cloud(116, 32, 30, 'dawn', 4, 3)
    bigwheel(s, 66, 36, 24, 'dawn', 0, None, 0)
    for x, y, w in ((-2, 54, 16), (14, 60, 10), (88, 58, 12), (100, 52, 9), (109, 57, 12), (122, 50, 16)): s.f(re(x, y, x+w, 90), 'dawn', 1); s.f(po((x-1, y), (x+w/2, y-7), (x+w+1, y)), 'dawn', 1); s.f(re(x+3, y+4, x+5, y+7), 'fire', 3)
    for q in (((-4, 12), (24, 25), (66, 8)), ((66, 8), (110, 25), (140, 10))):
        s.f(cv(1, *q), 'ink', 0); P = kit.spline(q); [s.f(el(P[k][0], P[k][1]+2, 1.8), ('fire', 'red', 'glow', 'fire')[k // 9 % 4], 3) for k in range(6, len(P), 9)]
    s.f(re(0, 80, W, H), 'dawn', 0)
    # in front: a table full of keys, the ring, a big one for the train
    f.p(re(-2, 85, 138, 90), 'fur', d=1.6, b=0); f.f(re(0, 90, W, H), 'brown', 0); [f.f(re(x, 91, x+1, H), 'brown', 1) for x in range(5, W, 11)]
    for x, y, a, l, c in ((56, 88, 195, 14, 'copper'), (63, 91, 160, 14, 'gold'), (71, 91, 60, 11, 'steel'), (77, 88, 10, 14, 'copper')): key(f, x, y, a, l, c, d=1)
    for x, y, a in ((5, 87, 4), (18, 91, -6), (29, 87, 8)): key(f, x, y, a, 15, 'gold', d=1.2, b=.2)
    key(f, 124, 90, 180, 40, 'gold', w=5, d=2, b=.15)
    ink(f)
@place('end1', stand=None, air='fireflies', lights=((42, 11, 16), (96, 14, 5), (118, 11, 5)), cast=(('jester', 42, 92), ('wizard', 108, 104, True)))
def _(s, f):  # Thursday at the fair: all the lamps are on, she loses, takes notes and laughs
    bands(s, ALL(), 0, 74, ('eve', 0), ('eve', 0), ('eve', 1), ('eve', 1), ('eve', 2), ('eve', 3)); s.stars(24, y1=24, tones=(3, 4, 2))
    bigwheel(s, 112, 38, 30, 'gold', 6, ('red', 'teal', 'gold', 'purple'), 1)
    for x, y, w, c in ((76, 58, 26, 'red'), (118, 54, 30, 'teal')):
        s.f(po((x, y+12), (x+w/2, y), (x+w, y+12), (x+w-1, 90), (x+1, 90)), 'bone', 3); [s.f(po((x+w/2, y), (x+w*(k/6), y+12), (x+w*(k/6), 90), (x+w*((k+1)/6), 90), (x+w*((k+1)/6), y+12)), c, 2) for k in (0, 2, 4)]; s.f(po((x+w/2, y), (x+w/2, y-8), (x+w/2+7, y-5), (x+w/2, y-3)), c, 3); s.f(re(int(x), y+11, int(x+w), y+13), 'gold', 3)
    s.f(re(0, 84, W, H), 'soil', 2); s.dots(s.rand(30, 0, 85, W, H), 'fur', 2)
    for q in (((74, 4), (96, 12), (118, 9), (140, -2)),):
        s.f(cv(1, *q), 'ink', 0); P = kit.spline(q); [disc(s, P[k][0], P[k][1]+2.4, (2.6, ('fire', 'red', 'glow', 'fur')[k // 11 % 4], 2), (1.6, ('fire', 'red', 'glow', 'fire')[k // 11 % 4], 3)) for k in range(5, len(P), 11)]
    booth(s, f, 10, True)
    # in front: her notes, his penny
    fan(f, 24, 80, 4, 60, 8, 6, ('purple', 2)); fan(f, 86, 92, 4, 60, 9, 7, ('teal', 2))
    f.p(re(80, 88, 138, 93), 'brown', d=1, b=.3); f.f(re(82, 93, 138, H), 'brown', 0); f.f(po((100, 88), (116, 88), (120, 92), (98, 92)), 'bone', 4); f.f(re(102, 89, 110, 90) | re(104, 91, 114, 92), 'water', 2)
    ink(f)
@place('end2', stand=None, air='steam', lights=((22, 30, 14), (98, 12, 7)), cast=((9, 113, 87), (1, 80, 102)))
def _(s, f):  # at home: your key on its nail, a knock at the door, and one more chair
    s.f(ALL(), 'parl', 2); [s.f(re(x, 0, x+5, 78), 'parl', 1) for x in range(3, W, 10)]; q = np.isin(s.g, [LET['parl', k] for k in range(5)])
    shine(s, 22, 32, 42, 28, 17, clip=q); s.f(re(0, 66, W, 78), 'brown', 1); s.f(re(0, 66, W, 67), 'brown', 3); boards(s, re(0, 67, W, 78), 'brown', 0, 6, 12); s.f(re(0, 78, W, H), 'brown', 0); boards(s, re(0, 79, W, H), 'brown', 1, 0, 9)
    # the door stands open: night, a street lamp, fog, and a smell of biscuits
    m = re(76, 8, 122, 88); ob(s, nd.binary_dilation(m, iterations=4) & re(0, 0, W, 88), 'brown', d=2, b=.1); s.f(nd.binary_dilation(m), 'ink', 0); bands(s, m, 8, 84, ('night', 1), ('night', 1), ('night', 2), ('night', 3), ('night', 4)); s.dots(((80, 12), (88, 17), (112, 11), (119, 20), (84, 27)), 'white', 4)
    for x, y, w in ((74, 42, 9), (108, 38, 8), (116, 44, 9)): h = (re(x, y, x+w, 84) | po((x-1, y), (x+w/2, y-6), (x+w+1, y))) & m; s.f(h, 'night', 1); s.f(re(x+2, y+4, x+4, y+7) & m, 'fire', 3)
    fog(s, 72, 'night', 4, 3, 7, 5, 78, 120, 14, m)
    ob(s, po((126, 4), (140, 0), (140, 98), (126, 92)), 'verd', d=2, b=0); s.f(po((129, 12), (140, 10), (140, 42), (129, 41)), 'verd', 1); s.f(po((129, 50), (140, 51), (140, 86), (129, 83)), 'verd', 1); s.p(el(129, 47, 2), 'gold', d=1, b=.4)
    s.f(po((78, 88), (120, 88), (128, 98), (66, 98)), 'red', 1); s.f(po((80, 89), (118, 89), (124, 97), (72, 97)), 'red', 2)
    # the key on its nail, and where everything began
    s.f(re(56, 6, 58, 8), 'iron', 3); key(s, 57, 14, 90, 26, 'gold', b=.3, w=3.4, d=1.6); s.f(cv(1, (57, 7), (57, 10)), 'bone', 3); s.p(po((60, 20), (66, 22), (64, 31), (58, 29)), 'bone', d=1, b=.4); s.f(cv(1, (61, 24), (63, 25)), 'brown', 1)
    # a lamp and the telegraph: quiet
    ob(s, re(4, 58, 44, 62), 'brown', d=1, b=.5); [s.p(re(x, 62, x+3, 84), 'brown', d=1, b=.1) for x in (7, 38)]
    ob(s, po((10, 32), (16, 20), (28, 20), (34, 32)), 'red', d=3, b=.2); s.f(re(10, 31, 34, 33), 'gold', 3); s.f(el(22, 33.4, 7, 2.4) & re(0, 33, W, 40), 'fire', 4); ob(s, re(20, 36, 25, 56), 'gold', d=1.4); ob(s, el(22.5, 57, 7, 2), 'gold', d=1)
    ob(s, re(32, 53, 43, 58), 'brown', d=1, b=.3); s.p(re(34, 47, 37, 53), 'copper', d=1); s.p(re(39, 47, 42, 53), 'copper', d=1); s.p(el(38, 45, 3), 'gold', d=1, b=.3)
    # in front: the table, cups for everybody, and the chair you pull up
    f.p(re(-2, 83, 62, 88), 'fur', d=1.6, b=.2); f.f(re(0, 88, 60, H), 'brown', 0); f.f(re(2, 90, 58, 91), 'brown', 1)
    fan(f, 12, 85, 5, 70, 9, 7, ('red', 2)); cup(f, 30, 85, 7); f.p(el(49, 85, 10, 2), 'white', d=1, b=.3); [f.p(el(x, y, 3.4, 1.8), 'fur', d=1, b=.2) for x, y in ((44, 83), (51, 83.4), (47, 80.6), (53, 81))]
    for x in (113, 132): f.p(re(x, 58, x+4, 99), 'fur', d=1.4, b=.1); f.p(el(x+2, 57, 3), 'fur', d=1.4, b=.4)
    f.p(re(111, 62, 136, 67), 'fur', d=1.4, b=.2); [f.p(re(x, 67, x+2, 84), 'fur', d=1, b=0) for x in (118, 123, 128)]; f.p(re(109, 84, 138, 90), 'red', d=2, b=.1)
    ink(f)
