"""The Clockwork Court's table and frame (D-084). Writes apps/web/src/themes/clockwork/skin.ts (chimney, cogs) and
textures.css (riveted brass edge, leather, pipes, card back, evening smog)."""
import json, math, os, random, urllib.parse
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'apps', 'web', 'src', 'themes', 'clockwork')
def svg(g, pal):
    h, w = len(g), len(g[0]); parts = []
    for c, col in pal.items():
        d = ''
        for y, r in enumerate(g):
            x = 0
            while x < w:
                if r[x] != c: x += 1; continue
                n = 1
                while x+n < w and r[x+n] == c: n += 1
                d += f'M{x} {y}h{n}v1h-{n}z'; x += n
        if d: parts.append(f"<path fill='{col}' d='{d}'/>")
    s = f"<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 {w} {h}' width='{w}' height='{h}' shape-rendering='crispEdges'>{''.join(parts)}</svg>"
    return 'url("data:image/svg+xml,'+urllib.parse.quote(s, safe="/:=' ")+'")'
blank = lambda w, h, c='.': [[c]*w for _ in range(h)]
rnd = random.Random(11)

def cog(n, size, r, hole, spokes=0, light='Y', mid='g', dark='y'):
    """A cogwheel as a grid: lit from the top left, with an ink outline."""
    g = blank(size, size); c = (size-1)/2
    def inside(x, y):
        dx, dy = x-c, y-c; d = math.hypot(dx, dy); a = (math.atan2(dy, dx)*n/(2*math.pi)) % 1
        rr = r if min(a, 1-a) < .25 else r-size*.085
        if d > rr or d < hole: return False
        if spokes and hole*1.9 < d < r*.62: return any(abs(dx*math.sin(k*math.pi/spokes)-dy*math.cos(k*math.pi/spokes)) < size*.045 for k in range(spokes))
        return True
    for y in range(size):
        for x in range(size):
            if inside(x, y):
                lit = (not inside(x-1, y-1))-(not inside(x+1, y+1)); g[y][x] = light if lit > 0 else dark if lit < 0 else mid
    for y in range(size):
        for x in range(size):
            if g[y][x] == '.' and any(0 <= x+i < size and 0 <= y+j < size and g[y+j][x+i] not in '.K' for i, j in ((1,0),(-1,0),(0,1),(0,-1))): g[y][x] = 'K'
    return [''.join(q) for q in g]

BRASS = {'K': '#1d1622', 'Y': '#ffe27a', 'g': '#dc9b2a', 'y': '#a3621b', 'b': '#5e3014'}
CHIMNEY = {**BRASS, '1': '#c9775a', '2': '#a4553f', '3': '#84402f', '4': '#642c25', 'm': '#3a1c1e', 'd': '#241418', 'o': '#f39a2b', 'G': '#ffe9a0', 's': '#8d9ab0', 'S': '#c3cedc', 't': '#55617a', 'v': '#2a3042', 'c': '#c2623c', 'C': '#e9995f', 'x': '#88382a'}
def chimney(w=64, h=300, seed=3):
    """A brick factory chimney with a clock, a pipe up its side, lit windows and brass bands. F/f: the lamp's colour."""
    g = blank(w, h)
    def put(x, y, c):
        if 0 <= x < w and 0 <= y < h: g[int(y)][int(x)] = c
    def edge(y): return 9-max(0, (y-70))*3/230   # it widens towards the ground
    def bricks(x0, x1, y0, y1, salt):
        for y in range(y0, y1):
            row, yy = divmod(y-y0, 5)
            for x in range(x0, x1):
                col, xx = divmod(x-x0+(5 if row % 2 else 0), 10); r = random.Random(seed*7919+salt*104729+row*131+col); b = r.choice('2222333'); u = (x-x0)/(x1-x0)
                c = 'm' if yy == 4 or xx == 9 else ('1' if b == '2' else '2') if yy == 0 or xx == 0 else b
                if u > .8 and c in '123': c = {'1': '2', '2': '3', '3': '4'}[c]
                put(x, y, c)
    def band(y, x0, x1, t=5):
        for x in range(x0, x1):
            u = (x-x0)/(x1-x0); put(x, y-1, 'K'); put(x, y+t, 'K')
            for j in range(t): put(x, y+j, 'Y' if j == 0 or u < .12 else 'y' if j == t-1 or u > .82 else 'g')
            if (x-x0) % 7 == 3: put(x, y+t//2, 'G'); put(x, y+t//2+1, 'b')
        for y2 in range(y-1, y+t+1): put(x0-1, y2, 'K'); put(x1, y2, 'K')
    for y in range(44, h):
        l = int(edge(y)); 
        for x in (l-1, w-l): put(x, y, 'K')
    for y0 in range(44, h, 5):
        l = int(edge(y0+4)); bricks(l, w-l, y0, min(h, y0+5), y0)
    bricks(5, w-5, 24, 44, 1)
    for y in range(24, 44): put(4, y, 'K'); put(w-5, y, 'K')
    band(18, 3, w-3, 6); band(41, 4, w-4, 5); band(120, 8, w-8, 5); band(214, 7, w-7, 5)
    # the mouth: hot inside
    for x in range(5, w-5):
        k = abs(x-w/2)/(w/2-5); top = 17-int(3*(1-k*k)**.5)
        for y in range(top, 18): put(x, y, 'o' if y > top and k < .6 else 'd')
        put(x, top-1, 'K')
    # a lamp in the side's colour on a bracket
    for x in range(26, 38): put(x, 30, 'K')
    for y in range(26, 38):
        for x in range(27, 37):
            d = math.hypot(x-31.5, y-31.5)
            if d < 5.6: put(x, y, 'K' if d > 4.7 else 'G' if math.hypot(x-30, y-30) < 1.7 else 'F' if d < 3.6 else 'f')
    # the clock
    cy = 88
    for y in range(cy-20, cy+21):
        for x in range(w):
            dx, dy = x-31.5, y-cy; d = math.hypot(dx, dy)
            if d > 19.4: continue
            c = 'K' if d > 18.4 else ('Y' if dx+dy < -6 else 'y' if dx+dy > 8 else 'g') if d > 14.6 else 'K' if d > 13.8 else 'G'
            a = (math.degrees(math.atan2(dy, dx))+360) % 30
            if 11 < d < 13 and min(a, 30-a) < 6: c = 'b'
            put(x, y, c)
    for i in range(10): put(31-i*.55, cy-i, 'K'); put(32-i*.55, cy-i, 'K')
    for i in range(7): put(32+i, cy+i*.5, 'K'); put(32+i, cy+1+i*.5, 'K')
    # windows, some lit
    for wy, lit in ((140, 1), (166, 0), (190, 1), (232, 1)):
        for cx in ((23, 41) if wy != 232 else (22, 42)):
            on = lit if cx < 32 else not lit or wy == 232
            for y in range(wy, wy+15):
                half = 2 if y == wy else 3 if y == wy+1 else 4
                for x in range(cx-half-1, cx+half+1): put(x, y, 'K' if x in (cx-half-1, cx+half) or y == wy else ('G' if y < wy+6 else 'g' if y < wy+11 else 'o') if on else 'v' if y > wy+7 else 't')
                put(cx-1, y, 'K')
            for x in range(cx-6, cx+6): put(x, wy+15, 'K'); put(x, wy+16, 'S'); put(x, wy+17, 't'); put(x, wy+18, 'K')
            for x in range(cx-5, cx+4): put(x, wy+7, 'K')
    # a copper pipe with flanges, a valve and a leak
    for y in range(112, h):
        for i, c in enumerate(('K', 'x', 'C', 'c', 'c', 'x', 'K')): put(w-19+i+(0 if y > 122 else 0), y, c) if y not in range(120, 126) else None
    for y in (150, 206, 262):
        for j in range(5):
            for i in range(-2, 9): put(w-19+i, y+j, 'K' if j in (0, 4) or i in (-2, 8) else 'Y' if j == 1 or i == -1 else 'y' if i > 5 else 'g')
    for y in range(174, 189):
        for x in range(w-24, w-8):
            d = math.hypot(x-(w-15.5), y-181)
            if d < 7.4: put(x, y, 'K' if d > 6.4 or 3.4 < d < 4 else 'F' if d >= 4 else 'g' if d > 1.4 else 'K')
    # the door, iron, riveted
    for y in range(h-40, h):
        half = 9 if y > h-37 else 9-(h-37-y)*2
        for x in range(27-half, 27+half): put(x, y, 'K' if x in (27-half, 26+half) or y == h-40 else 'S' if x == 28-half else 't' if (x+y) % 13 else 's')
        if y-h+40 in (10, 28):
            for x in range(27-half+1, 26+half): put(x, y, 'v'); put(x, y+1, 's') if x % 4 else put(x, y+1, 'S')
    for y in range(h-22, h-18): put(33, y, 'g')
    return [''.join(q) for q in g]

# ---- textures ----------------------------------------------------------------------------------
# the page's edge, 36x36 (slice 12): a brass strip with rivets, a bolted plate at each corner
N = 36; e = blank(N, N, 'P')
for y in range(N):
    for x in range(N):
        d = min(x, y, N-1-x, N-1-y); tl = min(x, y) <= min(N-1-x, N-1-y)
        e[y][x] = 'K' if d in (0, 8) else ('L' if tl else 'g') if d == 1 else ('D' if tl else 'L') if d == 7 else 'g' if d < 5 else 'm' if d < 8 else 's' if d == 9 else 'P'
def rivet(cx, cy):
    for j, r in enumerate(('.LL.', 'LYYm', 'LYgD', '.mD.')):
        for i, c in enumerate(r):
            if c != '.': e[cy+j][cx+i] = c
for cx, cy in ((3, 3), (N-7, 3), (3, N-7), (N-7, N-7), (16, 3), (16, N-7), (3, 16), (N-7, 16)): rivet(cx, cy)
EDGE = svg([''.join(r) for r in e], {'K': '#1d1622', 'L': '#f8d050', 'Y': '#fff2b0', 'g': '#c98a2b', 'm': '#a3621b', 'D': '#5e3014', 's': '#b99d6c', 'P': '#ecdcb3'})
# leather, 32x32: tufted in diamonds with a brass stud where the seams cross
f = blank(32, 32)
for y in range(32):
    for x in range(32):
        a, b = (x+y) % 32, (x-y) % 32
        f[y][x] = 'd' if a == 0 or b == 0 else 'l' if a in (1, 2) or b in (30, 31) else 'k' if a == 31 or b == 1 else '.'
for cx, cy in ((0, 0), (16, 16)):
    for dx, dy, c in ((0, 0, 'Y'), (1, 0, 'g'), (0, 1, 'g'), (1, 1, 'y'), (-1, 0, 'K'), (0, -1, 'K'), (2, 0, 'K'), (2, 1, 'K'), (0, 2, 'K'), (1, 2, 'K'), (-1, 1, 'K'), (1, -1, 'K')): f[(cy+dy) % 32][(cx+dx) % 32] = c
LEATHER = svg([''.join(r) for r in f], {'d': '#16322f', 'k': '#1d3f3a', 'l': '#2f5a51', 'Y': '#f8d050', 'g': '#c98a2b', 'y': '#8a5a1e', 'K': '#132a28'})
# pipes over the page on phones, 24x18
p = blank(24, 18)
for y in range(18):
    for x in range(24):
        r = 'KxCCcccxxK'[y-4] if 4 <= y < 14 else '.'
        if x < 6 and 2 <= y < 16: r = 'K' if y in (2, 15) or x in (0, 5) else 'Y' if y == 3 or x == 1 else 'y' if y > 11 else 'g'
        p[y][x] = r
PIPES = svg([''.join(r) for r in p], {'K': '#1d1622', 'x': '#88382a', 'C': '#e9995f', 'c': '#c2623c', 'Y': '#ffe27a', 'g': '#dc9b2a', 'y': '#a3621b'})
# card back, 32x32: cogs that grip each other
k = blank(32, 32); big = cog(8, 17, 8, 2.2, 2, 'l', 'm', 'd'); small = cog(8, 13, 6, 1.8, 0, 'l', 'm', 'd')
for gr, ox, oy in ((big, 0, 0), (small, 17, 16), (small, 17, 2), (small, 2, 18)):
    for y, r in enumerate(gr):
        for x, c in enumerate(r):
            if c not in '.K': k[(y+oy) % 32][(x+ox) % 32] = c
BACK = svg([''.join(r) for r in k], {'l': '#7a4030', 'm': '#653327', 'd': '#3b1c1c'})
# evening smog, 128x64: long flat banks, a few sparks from the chimneys
s = blank(128, 64)
for _ in range(16):
    x, y, n = rnd.randrange(128), rnd.randrange(64), rnd.randrange(14, 40)
    for i in range(n):
        for j in range(1 if i in (0, 1, n-1, n-2) else rnd.choice((1, 2, 2))): s[(y+j) % 64][(x+i) % 128] = 'a'
for _ in range(9): s[rnd.randrange(64)][rnd.randrange(128)] = rnd.choice('oos')
SMOG = svg([''.join(r) for r in s], {'a': '#4a3140', 'o': '#d9762e', 's': '#ffd98a'})
CLOTH = cog(12, 25, 12, 3.2, 3)

if __name__ == '__main__':
    J = lambda v: json.dumps(v)
    open(os.path.join(OUT, 'textures.css'), 'w').write("/* GENERATED by tools/pixel-art/clockwork_skin.py */\n:root[data-look='clockwork'] {\n"+''.join(f'  --tex-{n}: {v};\n' for n, v in (('parchment-edge', EDGE), ('felt', LEATHER), ('battlements', PIPES), ('cardback', BACK), ('stars', SMOG)))+'}\n')
    open(os.path.join(OUT, 'skin.ts'), 'w').write('// GENERATED by tools/pixel-art/clockwork_skin.py\n/* eslint-disable */\n/** Factory chimney, 64x300; "F"/"f": the colour of its lamp. */\nexport const TOWER: readonly string[] = '+J(chimney())+';\nexport const TOWER_PALETTE: Record<string, string> = '+J(CHIMNEY)+';\nexport const COG: readonly string[] = '+J(cog(12, 49, 24, 6, 3))+';\nexport const EMBLEM: readonly string[] = '+J(cog(10, 33, 16, 4, 3))+';\nexport const BRASS: Record<string, string> = '+J(BRASS)+';\n')
    print('skin.ts, textures.css')
