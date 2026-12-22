"""Everything around the figures at the same pixel density (D-057): suit icons 18x18, score shield 40x44
with 6x10 digits, card-back emblem 32x32, d20, bot and dealer badges, castle tower 64x300."""
import random
from kit32 import *

def draw(w, h, fn):
    canvas(w, h)
    a = Art(); fn(a)
    canvas()
    return a.rows()

# ---- suit icons (S/s/L = the suit's colours) --------------------------------------------------
def _sword(a):
    a.p(po((16.8,1.2),(16.4,5),(8.5,12.8),(5.2,9.5),(13,1.6)), 'metal', dark=1); a.f(ln(.8,(15,3),(7.5,10.5)), 'm')
    a.p(ln(2.2,(2.6,15.4),(6,12)), 'brown', dark=1, light=0)
    a.p(ln(2.6,(3,8.5),(9.5,15)), 'suit', dark=1); a.p(el(2.6,15.4,1.7,1.7), 'suit', dark=1)
def _shield(a):
    m = a.p(po((2,2),(9,1),(16,2),(16,9.5),(13.5,14),(9,17),(4.5,14),(2,9.5)), 'suit', dark=2)
    a.f(re(8,1,10,17), 'W', on='SsL'); a.f(re(2,7,16,9), 'W', on='SsL'); a.f(re(9,1,10,17), 'w', on='W'); a.f(re(2,8,16,9), 'w', on='W'); a.f(re(8,7,10,9), 'Y')
def _leaf(a):
    a.p(ln(1.3,(1.5,16.5),(6,12)), 'brown', dark=0, light=0)
    a.p(po((16.8,1.2),(16.5,7),(14,12),(9.5,14.5),(4.5,13.5),(3.5,8.5),(6,4),(11,1.6)), 'suit', dark=3)
    a.f(ln(.9,(4,14),(14.5,3.5)), 's'); 
    for x, y in ((6.5,11.5),(9,9),(11.5,6.5)): a.f(ln(.7,(x,y),(x+.2,y-3.6)), 's', on='SL'); a.f(ln(.7,(x,y),(x+3.6,y-.2)), 'S', on='s')
def _crown(a):
    a.p(po((2,14),(1.2,4.5),(5.3,8),(9,1.8),(12.7,8),(16.8,4.5),(16,14)), 'suit', dark=1); a.p(re(2,14,16,16), 'suit', dark=1)
    for x in (4,8,13): a.t(x, 10, 'RO' if x == 8 else 'W', 'rR' if x == 8 else '')
    a.f(el(1.5,4,1,1),'L'); a.f(el(16.5,4,1,1),'L')
def _pearl(a):
    a.p(el(9,9,7.1,7.1), 'suit', dark=3, light=0); a.f(el(7.6,7.4,4.6,4.6), 'L'); a.f(el(6.6,6,1.7,1.5), 'W'); a.f(el(12,12.5,1.6,1.2), 'S')
def _tower(a):
    a.p(po((4.5,6),(13.5,6),(13,14),(5,14)), 'suit', dark=2); a.p(re(2,1,16,7), 'suit', dark=1); a.f(re(5,0,7,4), '.'); a.f(re(11,0,13,4), '.')
    for x in (5,11): a.f(re(x-1,0,x,4), 'K'); a.f(re(x+2,0,x+3,4), 'K'); a.f(re(x-1,3,x+3,4), 'K')
    a.p(re(3,14,15,17), 'suit', dark=1); a.t(8, 9, 'OF', 'OO', 'OO')
ICONS = {k: (n, draw(18, 18, f)) for k, n, f in (
    ('crimson', 'Sword', _sword), ('azure', 'Shield', _shield), ('verdant', 'Leaf', _leaf),
    ('gold', 'Crown', _crown), ('pearl', 'Pearl', _pearl), ('onyx', 'Tower', _tower))}

# ---- card back: crossed swords behind a shield with the jester's cap --------------------------
def _emblem(a):
    for flip in (0, 1):
        q = lambda *p: [((32-x if flip else x), y) for x, y in p]
        a.p(ln(3, *q((4,3),(26,26))), 'metal', dark=1); a.p(po(*q((1,.8),(5,1.8),(2,5))), 'metal', dark=0)
        a.p(ln(2.2, *q((26,26),(29.5,29.5))), 'brown', dark=1); a.p(ln(2.6, *q((22.5,28.5),(28.5,22.5))), 'gold', dark=1); a.p(el(*q((29.8,29.8))[0],1.6,1.6), 'gold', dark=1)
    a.p(po((6,6),(16,4),(26,6),(26,16),(22.5,22.5),(16,27),(9.5,22.5),(6,16)), 'gold', dark=2)
    a.p(po((8.6,8.2),(16,6.6),(23.4,8.2),(23.4,15.6),(20.8,21),(16,24.2),(11.2,21),(8.6,15.6)), 'purple', light=0, dark=2)
    a.p(po((12.5,16),(9.7,11.3),(12.5,10.5),(14.6,13),(16,8.4),(17.4,13),(19.5,10.5),(22.3,11.3),(19.5,16)), 'gold', dark=1)
    a.p(re(12,16,20,18), 'red', dark=0); a.t(9,12,'F'); a.t(22,12,'F'); a.t(15,8,'FF')
    a.t(14,20,'YY.YY'[0:2]+'..'); a.t(17,20,'Y'); a.f(re(14,20,18,21),'Y')
EMBLEM = draw(32, 32, _emblem)

# ---- score shield (letters of SHIELD_PALETTE in Pixel.tsx: V rim light, Y rim, y rim dark, N field, n field dark)
def _score(a):
    m = po((1,1),(39,1),(39,25),(35,32),(28,38.5),(20,43),(12,38.5),(5,32),(1,25)); i = po((5,5),(35,5),(35,24),(31.5,30),(26,35),(20,38.4),(14,35),(8.5,30),(5,24))
    a.f(ring(m), 'K'); a.f(m, 'Y'); a.f(m & ~sh(m,1,1), 'V'); a.f(m & ~sh(m,-1,-1), 'y')
    a.f(ring(i), 'K'); a.f(i, 'N'); a.f(i & ~sh(i,2,2), 'n'); a.f(i & el(20,40,17,12), 'n')
    for x in (3, 36): 
        for y in (3, 23): a.t(x-1, y-1, 'V.', '.y')
SHIELD = draw(40, 44, _score)
DIGITS = {k: v.split(',') for k, v in {
 '0': '.1111.,111111,11..11,11..11,11..11,11..11,11..11,11..11,111111,.1111.',
 '1': '..11..,.111..,1111..,..11..,..11..,..11..,..11..,..11..,111111,111111',
 '2': '.1111.,111111,11..11,....11,...111,..111.,.111..,111...,111111,111111',
 '3': '.1111.,111111,11..11,....11,..111.,..1111,....11,11..11,111111,.1111.',
 '4': '...111,..1111,.11.11,11..11,11..11,111111,111111,....11,....11,....11',
 '5': '111111,111111,11....,11111.,111111,....11,....11,11..11,111111,.1111.',
 '6': '.1111.,111111,11....,11....,11111.,111111,11..11,11..11,111111,.1111.',
 '7': '111111,111111,....11,...111,...11.,..111.,..11..,..11..,..11..,..11..',
 '8': '.1111.,111111,11..11,11..11,.1111.,111111,11..11,11..11,111111,.1111.',
 '9': '.1111.,111111,11..11,11..11,111111,.11111,....11,....11,111111,.1111.',
 '-': '....,....,....,....,1111,1111,....,....,....,....'}.items()}

# ---- d20: gold faces around a big front triangle (the number is text on top) -------------------
def _d20(a):
    o = [(27,1),(52,15),(52,45),(27,59),(2,45),(2,15)]; t = [(27,13),(43,40),(11,40)]
    a.f(ring(po(*o)), 'K'); a.f(po(*o), 'Y')
    for ch, f in (('F', (o[0],t[0],o[5])), ('Y', (o[0],o[1],t[0])), ('Y', (o[5],t[0],t[2])), ('F', (o[5],t[2],o[4])), ('y', (o[1],t[1],t[0])), ('u', (o[1],o[2],t[1])), ('u', (o[2],o[3],t[1])), ('y', (t[1],o[3],t[2])), ('Y', (o[4],t[2],o[3]))): a.f(po(*f), ch)
    a.f(po(*t), 'V')
    for p, q in ((o[0],t[0]),(o[1],t[0]),(o[5],t[0]),(o[1],t[1]),(o[2],t[1]),(o[3],t[1]),(o[3],t[2]),(o[4],t[2]),(o[5],t[2]),(t[0],t[1]),(t[1],t[2]),(t[2],t[0])): a.f(ln(1.2,p,q), 'K')
D20 = draw(54, 60, _d20)

# ---- small badges -----------------------------------------------------------------------------
def _bot(a):
    a.p(re(8,2,10,5), 'metal', dark=0, light=0); a.p(el(9,2,1.6,1.4), 'red', dark=0); a.p(re(1,8,3,13), 'metal', dark=1); a.p(re(15,8,17,13), 'metal', dark=1)
    a.p(po((3,6),(4,5),(14,5),(15,6),(15,16),(14,17),(4,17),(3,16)), 'metal', dark=1); a.p(re(5,8,13,11), 'ink'); a.t(6,8,'OR','RR'); a.t(10,8,'OR','RR'); a.t(5,13,'KKKKKKKK','.K.K.K.K')
BOT = draw(18, 18, _bot)
def _coin(a):
    a.p(el(9,9,7.1,7.1), 'gold', dark=1); a.f(el(9,9,5.8,5.8)&~el(9,9,4.9,4.9), 'y')
    a.t(6,5,'KKKKK.','KK..KK','KK..KK','KK..KK','KK..KK','KK..KK','KKKKK.')
COIN = draw(18, 18, _coin)
def _unknown(a):
    a.p(po((3,31),(4,24),(10,20),(22,20),(28,24),(29,31)), 'stone', dark=3); a.p(el(16,11,8,9), 'stone', dark=3); a.t(13,6,'.KKKK.','KK..KK','....KK','...KK.','..KK..','..KK..','......','..KK..','..KK..')
UNKNOWN = draw(32, 32, _unknown)

# ---- castle tower -----------------------------------------------------------------------------
STONE = {'1': '#aaa7b7', '2': '#8b889b', '3': '#726f83', '4': '#5c596d', 'm': '#3a3848', 'K': '#1d1622', 'd': '#2b2235',
         'g': '#f4c542', 'G': '#ffe27a', 'o': '#f39a2b', 'r': '#b8862b', 'w': '#6b4526', 'W': '#8b5a2b', 'v': '#4a7a3a', 'V': '#6fa552', 'i': '#8592a0'}
def tower(seed=1, w=64, h=300):
    g = [['.']*w for _ in range(h)]
    def put(x, y, c):
        if 0 <= x < w and 0 <= y < h: g[y][x] = c
    cx = w//2
    def bricks(x0, x1, y0, y1, salt):
        """Stone blocks 11x5 with a lit top-left edge, a shaded bottom-right edge and the odd chip."""
        for y in range(y0, y1):
            row, yy = divmod(y-y0, 6)
            for x in range(x0, x1):
                col, xx = divmod(x-x0+(6 if row % 2 else 0), 12)
                r = random.Random(seed*7919+salt*104729+row*131+col); base = r.choice('2222334'); chip = (r.randrange(2,9), r.randrange(1,4), r.random() < .35)
                if yy == 5 or xx == 11: c = 'm'
                elif yy == 0 or xx == 0: c = {'2': '1', '3': '2', '4': '3'}[base]
                elif yy == 4 or xx == 10: c = {'2': '3', '3': '4', '4': '4'}[base]
                else: c = base
                if chip[2] and (xx, yy) in ((chip[0], chip[1]), (chip[0]+1, chip[1])): c = '4'
                put(x, y, c)
    # flag on a pole
    for y in range(3, 42): put(cx, y, 'w'); put(cx+1, y, 'K'); put(cx-1, y, 'K')
    for x, y, c in ((cx,0,'K'),(cx-1,1,'K'),(cx,1,'G'),(cx+1,1,'K'),(cx-1,2,'K'),(cx,2,'g'),(cx+1,2,'K')): put(x, y, c)
    import math
    for x in range(cx+2, cx+27):
        k = x-cx-2; wave = round(1.6*math.sin(k/4.2)); tail = max(0, k-19)
        for y in range(4+wave, 19+wave):
            j = y-4-wave
            if tail and 7-tail < j < 7+tail: continue
            edge = j in (0, 14) or k == 24 or (tail and j in (7-tail, 7+tail))
            put(x, y, 'K' if edge else 'f' if j > 11 or (k//5) % 2 and j > 8 else 'F')
        if 5 < k < 13:
            for y in range(9+wave, 14+wave):
                if abs(k-9)+abs(y-11-wave) <= 2: put(x, y, 'g')
    # crown: merlons, machicolations
    top, bot = 40, 68
    bricks(0, w, top+10, bot, 1); bricks(0, w, top, top+10, 2)
    for x in range(w):
        gap = (x//8) % 2 == 1
        for y in range(top, top+10):
            if gap: put(x, y, '.')
            elif x % 8 in (0, 7) or y == top: put(x, y, 'K')
            elif y == top+1: put(x, y, '1')
        if gap: put(x, top+9, 'K'); put(x, top+10, '1')
        put(x, bot, 'K')
    for y in range(top, bot+1): put(0, y, 'K'); put(w-1, y, 'K')
    for y in range(bot+1, bot+8):
        for x in range(4, w-4): put(x, y, 'd')
        for x in range(2, w-2):
            k = (x-2) % 10
            if k < 6 and y-bot-1 < 7-abs(2.5-k)*.8: put(x, y, 'K' if k in (0,5) or y-bot-1 >= 5-abs(2.5-k)*.8 else '3' if k > 2 else '2')
    # body
    l, r = 6, w-6
    bricks(l, r, bot+8, h, 3)
    for y in range(bot+4, h):
        for x in (l-1, r): put(x, y, 'K')
        if y > bot+7:
            for x in range(r-6, r):  # round shading: darker on the right, lit on the left
                if g[y][x] in '1234': put(x, y, {'1':'2','2':'3','3':'4','4':'4'}[g[y][x]])
    # arched windows with a warm glow and a light sill
    for wy in (94, 150, 206):
        for y in range(wy, wy+22):
            half = [2,3,4,4][min(3, y-wy)]
            for x in range(cx-half, cx+half): put(x, y, 'G' if y < wy+7 else 'g' if y < wy+14 else 'o')
            for x in (cx-half-1, cx+half): put(x, y, 'K')
            for x, c in ((cx-half-2, '1'), (cx+half+1, '4')): put(x, y, c)
            put(cx-1, y, 'K'); put(cx, y, 'K')
        for x in range(cx-2, cx+2): put(x, wy-1, 'K')
        for x in range(cx-4, cx+4): put(x, wy+10, 'K')
        for x in range(cx-7, cx+7): put(x, wy+22, 'K'); put(x, wy+23, '1'); put(x, wy+24, '3'); put(x, wy+25, 'K')
    # door with planks, iron bands and a ring
    dy = h-46
    for y in range(dy, h):
        half = [4,6,8,9,10,10][min(5, y-dy)]
        for x in range(cx-half, cx+half): put(x, y, 'K' if (x-cx) % 5 == 0 else 'W' if (x-cx) % 5 == 1 else 'w')
        for d, c in ((1,'K'),(2,'1'),(3,'2'),(4,'K')): put(cx-half-d, y, c); put(cx+half+d-1, y, {'1':'3','2':'4'}.get(c, c))
        if y-dy in (12, 13, 32, 33):
            for x in range(cx-half, cx+half): put(x, y, 'i' if (y-dy) % 2 == 0 else 'm')
    for x in range(cx-9, cx+9): put(x, dy-1, 'K')
    for x, y in ((5,20),(6,20),(4,21),(7,21),(4,22),(7,22),(5,23),(6,23)): put(cx+x-1, dy+y, 'g')
    # ivy climbing on the left
    rr = random.Random(seed+5); x = l+2.0
    for y in range(h-1, h-120, -1):
        x = min(l+9, max(l, x+rr.choice((-.7,0,.7)))); put(int(x), y, 'v')
        if rr.random() < .75*(1-(h-y)/150):
            s = rr.choice((-2,1,2)); 
            for a, b, c in ((0,0,'V'),(1,0,'v'),(0,1,'v'),(1,1,'v')): 
                if l <= int(x)+s+a < r: put(int(x)+s+a, y+b, c)
    return [''.join(q) for q in g]
TOWER = tower()
