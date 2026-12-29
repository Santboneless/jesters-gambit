"""The place behind every character (D-061): full-card backgrounds, 48x70 pixels, drawn in pixel coordinates.

The character stands in front, from row 16 down, and a ribbon with its name covers the last rows, so what
matters here is the top third and the edges. The 'air' tones (sky, mist, far hills) take the suit's colour."""
import numpy as np
from PIL import Image, ImageDraw
import kit
from kit import Art, LET, spline

W, H, Z = 48, 70, 6
def _im(): im = Image.new('L', (W*Z, H*Z)); return im, ImageDraw.Draw(im)
def _m(im): return np.asarray(im.resize((W, H), Image.BOX)) > 127
def po(*p): im, d = _im(); d.polygon([(x*Z, y*Z) for x, y in p], fill=255); return _m(im)
def el(x, y, rx, ry=None): ry = ry or rx; im, d = _im(); d.ellipse([(x-rx)*Z, (y-ry)*Z, (x+rx)*Z-1, (y+ry)*Z-1], fill=255); return _m(im)
def re(x0, y0, x1, y1): m = np.zeros((H, W), bool); m[max(0, y0):max(0, y1), max(0, x0):max(0, x1)] = True; return m
def cv(w, *p, w2=None):
    im, d = _im(); q = spline(p) if len(p) > 2 else [np.array(p[0])+(np.array(p[1])-np.array(p[0]))*t for t in np.linspace(0, 1, 90)]; w2 = w if w2 is None else w2
    for i, (x, y) in enumerate(q):
        r = (w+(w2-w)*i/(len(q)-1))/2; d.ellipse([(x-r)*Z, (y-r)*Z, (x+r)*Z-1, (y+r)*Z-1], fill=255)
    return _m(im)
def bl(*p): q = spline([p[-1]]+list(p)+list(p[:2]))[40:-40]; return po(*q)
def flip(m): return m[:, ::-1]
BAYER = np.array([[0, 8, 2, 10], [12, 4, 14, 6], [3, 11, 1, 9], [15, 7, 13, 5]])/16

class Scene(Art):
    def __init__(s, seed): s.g = np.full((H, W), '.', '<U1'); s.glow = np.zeros((H, W), bool); s.bg = np.zeros((H, W), bool); s.r = np.random.default_rng(seed)
    def sky(s, *tones, y0=0, y1=H, mat='air', mask=None):
        """A dithered gradient from the first tone (at y0) to the last (at y1)."""
        for y in range(H):
            v = min(max((y-y0)/(y1-y0), 0), .999)*(len(tones)-1)
            for x in range(W):
                if mask is None or mask[y, x]:
                    q = tones[int(v)+(v % 1 > BAYER[y % 4, x % 4])]; s.g[y, x] = LET[q if isinstance(q, tuple) else (mat, q)]
    def stars(s, n, mat='white', y1=40, tones=(4, 2, 3)):
        for _ in range(n): s.g[s.r.integers(0, y1), s.r.integers(0, W)] = LET[mat, tones[s.r.integers(len(tones))]]
    def disc(s, x, y, r, mat='bone', tones=(3, 4), halo=None):
        if halo is not None: s.f(el(x, y, r*1.5), 'air', halo)
        s.f(el(x, y, r), mat, tones[0]); s.f(el(x, y, r) & el(x-r*.35, y-r*.3, r*.95), mat, tones[1])
    def hills(s, y, mat, t, amp=5, f=.16, p=0., rim=None):
        x = np.arange(W); h = y+amp*np.sin(x*f+p)+amp*.4*np.sin(x*f*2.3+p*2); m = np.arange(H)[:, None] > h[None, :]; s.f(m, mat, t)
        if rim is not None: s.f(m & ~kit.nd.shift(m.astype(int), (1, 0), order=0).astype(bool), mat, rim)
    def peaks(s, pts, mat, t, light, snow=None):
        """Mountains: (x, top, half width) each, lit from the left."""
        for x, y, w in pts:
            m = po((x-w, H), (x-w*.45, y+(H-y)*.24), (x, y), (x+w*.4, y+(H-y)*.2), (x+w, H)); s.f(m, mat, t); s.f(m & po((x-w, H), (x-w*.45, y+(H-y)*.24), (x, y), (x+1, y+9), (x-3, y+17), (x+1, y+27), (x-6, H)), mat, light)
            if snow: s.f(m & po((x-9, y+10), (x, y-1), (x+8, y+9), (x+4, y+7), (x+1, y+11), (x-2, y+7), (x-5, y+11)), *snow)
    def cloud(s, x, y, w, mat='air', t=5, lo=4):
        m = el(x, y, w*.5, w*.16)|el(x-w*.2, y-w*.1, w*.2, w*.16)|el(x+w*.12, y-w*.15, w*.25, w*.2); s.f(m, mat, lo); s.f(m & kit.nd.shift(m.astype(int), (-2, -1), order=0).astype(bool), mat, t)
    def pine(s, x, y, h, mat='air', t=1, hi=None):
        for i in range(4):
            a, b = y-h+i*h*.22, y-h+(i+1.6)*h*.25; w = h*(.12+.07*i); m = po((x, a), (x+w, b), (x-w, b)); s.f(m, mat, t)
            if hi is not None: s.f(m & po((x, a), (x, b), (x-w, b)), mat, hi)
        s.f(re(int(x), int(y-h*.1), int(x)+1, int(y)+1), mat, t)
    def tower(s, x, y, w, mat='air', t=1, hi=None, lit=None, roof=False):
        s.f(re(x, y, x+w, H), mat, t); s.f(re(x-1, y, x+w+1, y+2), mat, t)
        if hi is not None: s.f(re(x, y+2, x+max(1, w//3), H), mat, hi)
        if roof: s.f(po((x-2, y), (x+w/2, y-w*1.3), (x+w+2, y)), mat, t)
        else:
            for i in range(x-1, x+w+1, 2): s.f(re(i, y-1, i+1, y), mat, t)
        if lit: s.f(re(x+w//2, y+5, x+w//2+1, y+8), *lit)
    def bricks(s, m, mat, line, h=5, w=8, light=None):
        yy, xx = np.mgrid[0:H, 0:W]; row = yy//h; j = (yy % h == h-1)|((xx+(row % 2)*(w//2)) % w == 0); s.f(m & j, mat, line)
        if light is not None: s.f(m & ~j & (yy % h == 0), mat, light)
    def flame(s, x, y, w, h, core=True):
        m = lambda k: bl((x-w*.5*k, y), (x-w*.45*k, y-h*.35*k), (x-w*.1*k, y-h*.62*k), (x+w*.08*k, y-h*k), (x+w*.3*k, y-h*.5*k), (x+w*.5*k, y-h*.2*k), (x+w*.4*k, y))
        s.f(m(1), 'fire', 1); s.f(m(.78), 'fire', 2); s.f(m(.55), 'fire', 3)
        if core: s.f(m(.3), 'fire', 4)
    def column(s, x, w, y0, y1, mat='stone', b=0):
        s.f(re(x, y0, x+w, y1), mat, 2+b); s.f(re(x, y0, x+max(1, w//3), y1), mat, 3+b)
        for i in range(x+1, x+w, 2): s.f(re(i, y0+3, i+1, y1-2), mat, 1+b)
        s.f(re(x+w-1, y0, x+w, y1), mat, 1+b); s.f(re(x-1, y0, x+w+1, y0+2), mat, 3+b); s.f(re(x-1, y1-2, x+w+1, y1), mat, 3+b)
    def dots(s, pts, mat, t):
        for x, y in pts:
            if 0 <= x < W and 0 <= y < H: s.g[y, x] = LET[mat, t]
    def rand(s, n, x0, y0, x1, y1): return [(int(s.r.integers(x0, x1)), int(s.r.integers(y0, y1))) for _ in range(n)]
    def out(s): assert not (s.g == '.').any(); return [''.join(r) for r in s.g]
SCENE = {}
def scene(k):
    def w(fn): s = Scene(k if isinstance(k, int) else len(k)*37); fn(s); SCENE[k] = s.out(); return fn
    return w

@scene(1)
def _(a):  # a wood at night, a lit window in a hollow tree
    a.sky(0,1,2,3,y1=52); a.stars(16,y1=22); a.disc(33,10,6,halo=2)
    for x,h in ((14,26),(22,20),(29,24),(37,22)): a.pine(x,46,h,t=1)
    a.hills(46,'air',0,2,.2); a.p(bl((-4,70),(-2,20),(-6,-4),(5,-4),(5,20),(9,50),(12,70)),'brown',d=4,b=-1); a.p(cv(3,(3,16),(12,8),(20,-1)),'brown',b=-1,d=1)
    a.p(bl((44,72),(42,44),(44,26),(52,20),(54,70)),'brown',d=4,b=-1.2); a.f(el(46.5,36,2.2,3),'fire',3); a.f(re(46,33,47,40),'brown',0)
    a.f(re(0,56,48,70),'green',0); a.dots(a.rand(40,0,56,48,68),'green',1)
    for x,y in ((13,57),(40,58)): a.f(re(x-1,y,x+1,y+3),'bone',3); a.f(el(x,y,3.4,2),'red',2); a.dots(((x-2,y-1),(x+1,y-1)),'white',4)

@scene(2)
def _(a):  # a cave full of loot
    a.sky(1,0,0,1,y1=60); a.f(bl((8,40),(12,12),(26,5),(40,14),(44,42),(26,52)),'air',2); a.f(bl((14,40),(17,17),(27,11),(36,18),(39,42),(27,50)),'air',3)
    for x,h in ((3,16),(9,9),(16,13),(23,6),(30,10),(37,15),(44,20)): a.p(po((x-4,-1),(x+4,-1),(x+.6,h)),'stone',d=2,b=-1.2)
    a.p(bl((-3,72),(0,48),(10,42),(18,52),(20,72)),'gold',d=4,b=-.4); a.p(bl((28,72),(33,48),(42,40),(52,46),(52,72)),'gold',d=4,b=-.6)
    for x,y in a.rand(26,0,46,48,64):
        if a.g[y,x] in [LET['gold',t] for t in range(5)]: a.dots(((x,y),(x+1,y)),'gold',4)
    a.f(re(0,60,48,70),'gold',1); a.dots(a.rand(40,0,60,48,70),'gold',3); a.p(re(38,34,48,42),'brown',d=1); a.f(re(38,37,48,38),'gold',3); a.dots(((9,38),(41,31),(6,44)),'white',4); a.f(el(5,41,1.6),'red',3)

@scene(3)
def _(a):  # ripe wheat, a windmill, the sun coming up
    a.sky(3,4,5,('fire',4),y1=44); a.disc(14,34,8,'fire',(3,4)); a.cloud(20,7,20); a.cloud(42,14,16)
    a.hills(42,'air',3,3,.12,1); a.hills(46,'green',2,2,.15,2)
    a.p(po((36,46),(37.6,24),(43,24),(45,46)),'bone',d=2); a.p(po((36.6,25),(40.4,19),(44,25)),'red',d=1)
    for q in ((30,14),(50,13),(31,34),(50,35)): a.f(cv(1,(40.4,24),q),'brown',1); a.f(cv(2.4,(40.4+(q[0]-40.4)*.45,24+(q[1]-24)*.45),q),'white',3)
    a.f(re(0,50,48,70),'gold',2); 
    for x in range(0,48,3): h=46+int(a.r.integers(0,5)); a.f(cv(1,(x+.5,70),(x+1,h)),'gold',1); a.f(el(x+1,h,1.3,2.6),'gold',3); a.dots(((x,h-1),),'gold',4)

@scene(4)
def _(a):  # tall trunks and shafts of light
    a.sky(4,3,2,y1=60); 
    for x in (6,18,30,42): a.f(po((x+12,-1),(x+17,-1),(x+3,60),(x-6,60)),'air',5 if x in(18,) else 4)
    for x,w in ((12,3),(21,2),(28,3),(37,2)): a.f(re(x,0,x+w,56),'air',2)
    for x,w in ((-2,7),(41,9)): a.p(re(x,0,x+w,70),'brown',d=3,b=-.9); a.dk(re(x+3,6,x+4,60),1)
    for x,y,r in ((4,2,8),(16,-1,7),(27,1,6),(38,-1,8),(46,5,7)): a.p(el(x,y,r,r*.7),'green',d=3,b=-.7)
    a.f(re(0,54,48,70),'green',0); a.hills(54,'green',1,2,.3); a.dots(a.rand(50,0,54,48,70),'green',2); a.p(el(4,56,7,5),'green',d=3,b=-.6); a.p(el(45,57,7,6),'green',d=3,b=-.6)

@scene(5)
def _(a):  # a chapel: stained glass over the altar steps
    a.f(re(0,0,48,70),'stone',1); a.bricks(re(0,0,48,70),'stone',0,6,10); 
    m=re(12,16,38,58)|el(25,16,13,16); a.f(m,'stone',3); i=re(14,16,36,56)|el(25,16,11,14); a.sky(5,4,3,3,2,y1=54,mask=i)
    for x in (14,21,28,35): a.f(re(x,4,x+1,56)&i,'stone',0)
    for y in (18,30,42): a.f(re(14,y,36,y+1)&i,'stone',0)
    a.f(el(25,10,6),'stone',0); a.f(el(25,10,5),'fire',3); a.f(el(25,10,2.4),'fire',4); 
    for q in range(8): t=q*np.pi/4; a.f(cv(1,(25,10),(25+5*np.cos(t),10+5*np.sin(t))),'stone',0)
    for x,y,c in ((17,24,'red'),(24,24,'gold'),(31,24,'arc'),(17,36,'arc'),(31,36,'red'),(17,48,'gold'),(31,48,'gold')): a.f(el(x+1,y,2.6,4),c,3)
    for x in (0,41): a.column(x,7,0,60,b=0)
    for x in (4,44): a.f(re(x-1,34,x+1,42),'bone',4); a.f(el(x,32,1.5,2.6),'fire',3); a.dots(((x,33),(x-1,33)),'fire',4)
    a.f(re(0,60,48,70),'stone',0)

@scene(6)
def _(a):  # the swamp hut's yard: crooked trees, a huge moon, bats
    a.sky(0,1,2,3,y1=56); a.stars(10,y1=20); a.disc(24,17,12,halo=3); a.dots(((20,12),(21,12),(28,20),(17,20),(18,21),(27,21)),'bone',2)
    for m in ((lambda q:q),flip):
        a.f(m(cv(5,(-1,70),(2,46),(-1,26),(3,6),w2=2)),'air',0); a.f(m(cv(2,(1,28),(9,20),(12,8),w2=1)),'air',0); a.f(m(cv(1.6,(2,14),(8,8),(8,-1),w2=1)),'air',0); a.f(m(cv(1.4,(2,40),(8,34),(12,35),w2=1)),'air',0)
    for x,y in ((14,8),(33,13),(29,5)): a.dots(((x,y),(x-1,y-1),(x+1,y-1),(x-2,y-1),(x+2,y-1),(x-3,y),(x+3,y)),'ink',0)
    a.hills(54,'green',0,2,.25); a.dots(a.rand(30,0,56,48,70),'green',1); 
    for x in (5,40,44): a.f(re(x,50,x+1,58),'bone',2); a.f(el(x+.5,50,2.6,1.6),'suit',3)

@scene(7)
def _(a):  # the tournament field below the castle
    a.sky(3,4,5,y1=40); a.cloud(38,6,18); a.cloud(17,13,14)
    a.hills(34,'air',3,3,.14,2); a.tower(25,18,6,t=2,hi=3,roof=True); a.tower(36,20,5,t=2,hi=3,roof=True); a.tower(30,25,8,t=2,hi=3)
    a.hills(42,'green',1,2,.2,1)
    for x,c in ((1,'suit'),(38,'suit')): a.p(po((x-3,58),(x-1,44),(x+5,34),(x+11,44),(x+13,58)),c,d=2,b=.2); [a.f(po((x+5,34),(x+q,58),(x+q+2,58)),'white',3) for q in (0,8)]; a.f(re(x+5,28,x+6,35),'brown',1); a.f(po((x+6,28),(x+11,30),(x+6,32)),'gold',3)
    a.f(re(0,56,48,70),'green',1); a.dots(a.rand(60,0,56,48,70),'green',2); a.f(re(0,52,48,53),'brown',2); [a.f(re(x,50,x+1,58),'brown',1) for x in range(2,48,8)]

@scene(8)
def _(a):  # evening before the city walls
    a.sky(2,3,4,('fire',4),('fire',3),y1=46); a.disc(34,18,8,'fire',(4,4),halo=5); a.cloud(18,9,18,t=5,lo=3)
    for x,y,w in ((-2,30,9),(12,36,6),(36,32,10)): a.f(re(x,y,x+w,60),'fur',2); a.f(re(x,y,x+3,60),'fur',3); [a.f(re(i,y-2,i+2,y),'fur',2) for i in range(x,x+w,3)]
    a.f(re(0,42,48,60),'fur',2); a.bricks(re(0,42,48,60),'fur',1,4,7); [a.f(re(i,40,i+2,42),'fur',2) for i in range(0,48,4)]; a.f(re(22,34,29,42),'fur',3); a.f(el(25.5,34,4,4),'suit',2); a.f(re(25,28,26,31),'gold',3)
    a.f(re(0,56,48,70),'fur',3); a.hills(57,'fur',2,1,.4); a.dots(a.rand(30,0,58,48,70),'fur',1)

@scene(9)
def _(a):  # under his bridge
    a.sky(3,4,5,y1=50); a.hills(32,'air',3,4,.13); a.pine(20,44,18,t=2); a.pine(30,44,22,t=2); a.hills(44,'green',1,2,.2)
    m=re(0,0,48,60)&~(el(24,38,19,27)|re(5,38,43,60)); a.f(m,'stone',2); a.bricks(m,'stone',1,5,8,light=3); r=(el(24,38,21,29)|re(3,38,45,60))&m; a.f(r,'stone',3); 
    for t in np.linspace(3.2,6.2,13): a.f(cv(1,(24+18*np.cos(t),38+26*np.sin(t)),(24+22*np.cos(t),38+30*np.sin(t))),'stone',0)
    for x,h in ((6,14),(13,8),(34,9),(41,16)): a.f(cv(1.6,(x,0),(x+1,h*.6),(x,h)),'green',1); a.dots(((x,h),(x+1,h-3),(x-1,h-5)),'green',3)
    a.f(re(0,56,48,70),'water',1); [a.f(re(x,y,x+5,y+1),'water',3) for x,y in a.rand(12,0,57,46,69)]

@scene(10)
def _(a):  # the graveyard, midnight
    a.sky(0,0,1,2,y1=54); a.stars(14,y1=24); a.disc(37,11,7,halo=1); a.cloud(30,16,18,t=1,lo=1)
    a.f(cv(4,(44,60),(42,40),(45,26),w2=2),'ink',0); a.f(cv(1.6,(44,30),(36,24),(32,26),w2=1),'ink',0); a.f(cv(1.4,(44,28),(47,18),w2=1),'ink',0); a.f(cv(1.2,(40,26),(38,20),(34,18),w2=1),'ink',0)
    a.hills(46,'air',1,2,.2,1); a.tower(2,32,7,t=0,roof=True,lit=('fire',3))
    for x,y in ((13,42),(24,44),(35,46),(44,48)): a.f(re(x-3,y,x+3,60)|el(x,y,3,3),'stone',1); a.f(re(x-3,y,x-2,60),'stone',2); a.f(re(x-1,y,x+1,y+6),'stone',0); a.f(re(x-2,y+1,x+2,y+3),'stone',0)
    a.f(re(0,56,48,70),'green',0); a.dots(a.rand(30,0,56,48,70),'green',1); [a.cloud(x,y,18,t=3,lo=2) for x,y in ((8,57),(38,59))]

@scene(11)
def _(a):  # her rose garden at the balcony
    a.sky(4,5,5,y1=40); a.cloud(36,9,16); a.hills(34,'air',4,3,.13); a.tower(31,22,4,t=3,roof=True); a.tower(38,26,5,t=3,roof=True); a.hills(42,'green',2,2,.2)
    m=re(0,0,48,70)&~(re(10,14,44,70)|el(27,14,17,16)); a.f(m,'white',2); a.f(m&~kit.nd.binary_erosion(m,iterations=2),'white',3)
    a.p(cv(9,(1,-4),(5,20),(2,44),(4,70)),'suit',d=3,b=-.3); a.p(cv(8,(47,-4),(45,22),(47,46),(46,70)),'suit',d=3,b=-.6); a.f(cv(1.4,(-1,33),(5,35),(9,32)),'gold',3)
    a.f(cv(1.6,(9,16),(16,5),(27,2),(38,5),(45,16)),'green',1)
    for x,y in ((11,12),(16,6),(23,3),(31,3),(38,7),(43,13)): a.f(el(x,y,2.3),'red',2); a.dots(((x-1,y-1),(x,y)),'red',3); a.dots(((x+2,y+2),(x-3,y+1)),'green',2)
    a.f(re(0,54,48,70),'white',2); a.f(re(0,54,48,56),'white',4); [a.f(re(x,58,x+2,70),'white',1) for x in range(2,48,6)]

@scene(12)
def _(a):  # the throne hall
    a.f(re(0,0,48,70),'air',1); a.sky(1,2,1,y1=60)
    for x in (13,27): a.f(re(x,10,x+7,44)|el(x+3.5,10,3.5,6),'fire',3); a.f(re(x+1,10,x+6,43)|el(x+3.5,10,2.5,5),'fire',4); a.f(re(x+3,4,x+4,44),'stone',0); [a.f(re(x,y,x+7,y+1),'stone',0) for y in (14,22,30)]
    for x in (4,37): a.column(x,7,0,60)
    a.p(po((21,-1),(27,-1),(27,24),(24,28),(21,24)),'suit',d=1,b=.2); a.f(re(21,2,27,3),'gold',3); a.f(po((22,12),(22,8),(23.5,10),(24,7),(25,10),(26,8),(26,12)),'gold',3)
    for x in (2,45): a.f(re(x-1,26,x+2,28),'gold',2); a.flame(x+.5,27,5,8)
    a.f(re(0,56,48,70),'stone',1); a.f(po((12,56),(36,56),(42,70),(6,70)),'suit',1); a.f(cv(1,(12,56),(6,70)),'gold',2); a.f(cv(1,(36,56),(42,70)),'gold',2)

@scene(13)
def _(a):  # a town on fire below his wings
    a.sky(0,1,2,('fire',1),('fire',2),y1=60); a.stars(6,y1=14); [a.cloud(x,y,w,t=1,lo=0) for x,y,w in ((38,9,22),(16,15,20),(30,22,16))]
    for x,y,w in ((-1,34,6),(8,40,5),(36,38,6),(43,31,6)): a.tower(x,y,w,'ink',0,lit=('fire',3),roof=x in (8,43))
    for x,y,w,h in ((4,56,10,20),(13,57,8,15),(24,56,9,12),(34,57,9,17),(44,57,11,22)): a.flame(x,y,w,h)
    a.f(re(0,56,48,70),'dark',0); a.hills(57,'dark',1,1,.5); a.dots(a.rand(26,0,2,48,48),'fire',3); a.dots(a.rand(14,0,2,48,48),'fire',4)

@scene(14)
def _(a):  # the high peaks
    a.sky(2,3,4,5,y1=48); a.disc(38,9,5,'fire',(4,4),halo=4); a.peaks(((14,20,20),(34,14,22),(48,26,14)),'air',2,3,snow=('white',3)); a.cloud(8,30,22); a.cloud(42,36,24); a.cloud(24,44,26)
    a.peaks(((2,44,16),(46,46,18)),'stone',1,2,snow=('white',4)); a.f(re(0,62,48,70),'stone',0)
    for x,y in ((25,8),(30,12)): a.dots(((x,y),(x-1,y-1),(x+1,y-1),(x-2,y-1),(x+2,y-1)),'ink',0)

@scene(15)
def _(a):  # standing stones in the mist, the runes are awake
    a.sky(1,2,3,4,y1=54); a.disc(24,12,7,'suit',(3,4),halo=3); a.peaks(((8,24,18),(40,20,20)),'air',2,3)
    for x,y,w,h in ((1,26,8,34),(12,34,6,26),(31,33,6,26),(40,24,9,36)): a.p(po((x,y+h),(x+1,y+1),(x+w*.6,y-1),(x+w,y+3),(x+w,y+h)),'stone',d=2,b=-.8); a.f(cv(1,(x+w*.3,y+6),(x+w*.7,y+9),(x+w*.3,y+12)),'suit',3); a.f(cv(1,(x+w*.5,y+14),(x+w*.5,y+18)),'suit',3); a.f(re(x,y+1,x+3,y+2),'green',2)
    a.f(re(-1,20,20,25),'stone',1); a.f(re(0,20,20,22),'stone',2); a.dots(((3,19),(9,19),(14,19)),'green',2)
    a.cloud(8,54,26,t=4,lo=3); a.cloud(40,56,26,t=4,lo=3); a.f(re(0,60,48,70),'green',0); a.dots(a.rand(30,0,60,48,70),'green',1)

@scene(16)
def _(a):  # deep in the labyrinth
    a.f(re(0,0,48,70),'air',0); a.sky(0,1,2,y1=40,mask=re(17,10,31,48)); a.f(re(20,16,28,46),'air',3); a.f(re(22,20,26,46),'air',0)
    for m,b in ((po((-1,-1),(17,10),(17,48),(-1,72)),0),(po((49,-1),(31,10),(31,48),(49,72)),-1)):
        a.f(m,'fur',1); 
        for i in range(-2,9):
            y=i*8; s=lambda x: (y-28)*(1-(min(x,48-x))/17*.55)+28
            q=cv(1,(-1,s(0)),(17,s(17))) if b==0 else cv(1,(49,s(48)),(31,s(31))); a.f(q&m,'fur',0)
        for x in ((4,10,15) if b==0 else (44,38,33)): a.f(re(x,0,x+1,70)&m&(np.indices((H,W))[0]//6%2==x%2),'fur',0)
    a.f(po((17,48),(31,48),(49,72),(-1,72)),'fur',1); a.dots(a.rand(40,0,56,48,70),'fur',2); a.f(po((-1,-1),(49,-1),(31,10),(17,10)),'air',0)
    for x in (7,41): a.f(cv(1.6,(x,32),(x,24)),'brown',1); a.f(re(x-2,23,x+3,25),'steel',1); a.f(el(x+.5,18,6,7),'fur',2); a.flame(x+.5,24,6,11)

@scene(17)
def _(a):  # the marsh, drowned columns
    a.sky(1,2,3,4,y1=50); a.disc(24,9,6,'bone',(2,3),halo=3); a.hills(38,'air',2,3,.15)
    a.column(3,6,22,60,b=-1); a.column(39,7,14,60,b=-1); a.p(po((38,14),(47,14),(48,10),(43,12),(40,8)),'stone',d=1,b=-1); a.f(re(2,21,6,22),'green',2)
    for m in ((lambda q:q),flip): a.f(m(cv(1.6,(-1,6),(6,4),(12,-1))),'green',0); [a.f(m(cv(1.4,(x,4),(x+.6,h*.6),(x,h))),'green',1) for x,h in ((2,16),(5,11),(9,8))]
    a.f(re(0,50,48,70),'green',0); a.sky(1,0,y0=50,y1=66,mask=re(0,50,48,70)); [a.f(re(x,y,x+6,y+1),'air',3) for x,y in a.rand(12,0,52,44,69)]
    for x in (1,4,12,35,44,47): a.f(cv(1,(x,64),(x+.6,42+x%5)),'green',2); a.f(el(x+.6,42+x%5,1.2,2.8),'brown',2)
    a.dots(a.rand(8,2,20,46,48),'fire',4)

@scene(18)
def _(a):  # the jungle temple, and those who looked
    a.sky(3,4,3,y1=50); a.f(po((6,60),(14,34),(17,34),(20,22),(28,22),(31,34),(34,34),(42,60)),'fur',2); a.f(po((6,60),(14,34),(17,34),(20,22),(23,22),(16,60)),'fur',3); [a.f(re(0,y,48,y+1)&po((6,60),(14,34),(17,34),(20,22),(28,22),(31,34),(34,34),(42,60)),'fur',1) for y in (28,34,40,46,52)]; a.f(re(21,14,27,22),'fur',2); a.f(re(23,16,25,22),'ink',0); a.f(re(20,12,28,14),'fur',3)
    for x in (4,42): a.p(el(x+.5,34,3.4,4),'stone',d=2,b=.2); a.p(re(x-3,38,x+5,58),'stone',d=2,b=-.1); a.dots(((x-1,33),(x+1,33)),'stone',0); a.f(el(x+.5,36,1.2,1.4),'stone',0); a.f(cv(2,(x-3,42),(x-2,33)),'stone',3)
    for m in ((lambda q:q),flip):
        for q in (((-2,4),(8,2),(18,8)),((-2,2),(5,8),(12,17)),((-2,10),(3,16),(5,26))): a.p(m(cv(4,*q,w2=1)),'green',d=1,b=-.4)
    a.f(re(0,56,48,70),'green',0); a.dots(a.rand(60,0,56,48,70),'green',2)

@scene(19)
def _(a):  # the storm
    a.sky(0,1,2,3,y1=44); [a.cloud(x,y,w,t=2,lo=1) for x,y,w in ((10,3,26),(30,6,30),(46,2,22),(20,11,18))]
    for p in ((34,8),(31,17),(35,18),(30,29),(33,29),(29,40)),((44,6),(46,14),(43,15),(46,24)): 
        for q,s in zip(p,p[1:]): a.f(cv(1.3,q,s),'arc',4)
    for x,y in a.rand(26,0,8,48,44): a.f(cv(1,(x,y),(x-1.6,y+4)),'air',4)
    for y,t,am,f in ((40,1,3,.3),(46,2,2.4,.35),(54,1,2,.3),(60,2,2,.4)): a.hills(y,'water',t,am,f,y,rim=3 if t==1 else 4)

@scene(20)
def _(a):  # inside the volcano: everything burns
    a.sky(0,0,('fire',0),('fire',0),('fire',1),y1=70); a.f(el(24,30,20,24),'fire',0); m=el(24,32,15,19); a.sky(('fire',0),('fire',1),y0=12,y1=40,mask=m)
    for m in ((lambda q:q),flip): a.p(m(po((-1,-1),(9,-1),(5,8),(8,18),(3,28),(6,40),(1,52),(-1,60))),'dark',d=2,b=-.7); a.f(m(cv(1.4,(3,2),(2,14),(4,24),(1,38))),'fire',2)
    for x,y,w,h in ((2,70,10,34),(10,70,9,24),(38,70,9,25),(46,70,11,36)): a.flame(x,y,w,h)
    for x,y,w,h in ((18,70,9,16),(30,70,9,16),(24,70,9,12),(7,22,4,8),(41,20,4,9),(15,9,3,6),(33,8,4,8)): a.flame(x,y,w,h,False)
    a.dots(a.rand(22,8,0,40,50),'fire',3); a.dots(a.rand(34,8,0,40,34),'suit',3)

@scene(21)
def _(a):  # the crypt of dead kings
    a.f(re(0,0,48,70),'stone',0); a.bricks(re(0,0,48,70),'air',0,6,9); a.sky(3,2,1,y1=56,mask=re(12,12,36,60)|el(24,12,12,13)); m=(re(12,12,36,60)|el(24,12,12,13)); a.f(kit.nd.binary_dilation(m,iterations=2)&~m,'stone',2); a.f(cv(1,(24,0),(24,6)),'stone',1)
    a.f(el(24,18,10,12)&m,'suit',5); a.f(el(24,18,7,9)&m,'suit',4)
    for x in (1,40):
        for y in (12,26,40): a.f(re(x,y,x+7,y+9),'ink',0); a.p(el(x+3.5,y+4,2.8,2.6),'bone',d=2,b=-.6); a.f(re(x+2,y+6,x+5,y+8),'bone',1); a.dots(((x+2,y+4),(x+4,y+4)),'ink',0)
    for x in (13,34): a.f(re(x,42,x+2,54),'bone',3); a.f(el(x+1,40,1.4,2.8),'suit',4); a.dots(((x,41),),'white',4)
    a.f(re(0,56,48,70),'stone',1); a.bricks(re(0,56,48,70),'stone',0,4,10)

@scene(22)
def _(a):  # above the clouds, the valley far below
    a.sky(3,4,5,y1=40); a.disc(37,11,5,'fire',(4,4)); a.peaks(((12,26,18),(38,22,20)),'air',3,4,snow=('white',4)); a.cloud(6,24,20); a.cloud(44,30,22); a.hills(44,'green',2,3,.17); a.hills(50,'green',1,2,.2,2)
    for x,y in ((4,46),(12,49),(37,48),(44,45)): a.f(re(x-2,y,x+3,y+4),'white',3); a.f(po((x-3.4,y+.4),(x+.5,y-3.4),(x+4.4,y+.4)),'red',2); a.dots(((x,y+2),),'ink',0)
    a.f(cv(2.4,(24,50),(20,58),(26,70)),'water',3); [a.pine(x,58,8,'green',0) for x in (2,8,41,46)]

@scene(23)
def _(a):  # a glade with a waterfall
    a.sky(2,3,4,5,y1=48); a.stars(8,y1=18); a.p(bl((25,56),(26,14),(34,8),(50,6),(52,56)),'stone',d=4,b=-.7); a.f(re(33,12,41,56),'water',3); a.f(re(35,12,37,56),'water',4); a.f(re(39,14,40,56),'water',2); a.f(el(37,56,9,3),'white',4)
    for q,c in ((22,'red'),(20.6,'gold'),(19.2,'green'),(17.8,'arc')): m=el(18,42,q,q)&~el(18,42,q-1.4,q-1.4)&re(0,0,33,46); a.f(m,c,3)
    a.p(cv(5,(0,70),(3,40),(0,16)),'brown',b=-.9,d=2); [a.p(el(x,y,r,r*.75),'green',d=3,b=b) for x,y,r,b in ((1,8,9,-.6),(10,2,7,-.4),(2,20,6,-.7),(46,3,6,-.5))]
    a.hills(56,'green',1,2,.2); a.dots(a.rand(50,0,57,48,70),'green',3); [a.dots(((x,y),(x+1,y),(x,y+1)),c,3) for (x,y),c in zip(a.rand(10,0,57,46,66),['p' and 'red','gold','purple','white']*3)]; a.dots(a.rand(10,4,22,44,54),'fire',4)

@scene(24)
def _(a):  # his cave above the sea
    a.sky(4,5,('fire',4),y1=36); a.disc(30,20,6,'fire',(3,4)); a.hills(34,'water',2,.6,.6,rim=4); [a.f(re(x,y,x+5,y+1),'water',4) for x,y in a.rand(8,8,36,38,46)]; a.p(po((9,38),(12,30),(16,32),(18,40)),'stone',d=1,b=-.6)
    m=~(bl((8,52),(9,22),(18,9),(32,8),(41,22),(41,52))|re(8,50,41,56)); a.p(m,'stone',d=5,b=-1.1); [a.p(po((x-3,-1),(x+3,-1),(x,h)),'stone',d=1,b=-.9) for x,h in ((14,14),(22,11),(35,14))]
    a.f(re(0,54,48,70),'stone',0); 
    for x,y in ((4,54),(43,55)): a.p(el(x,y,4.6,3.4),'white',d=2,b=.1); a.f(el(x+3 if x<9 else x-3,y-2,1.7),'dark',1)

@scene(25)
def _(a):  # pyramids, noon
    a.sky(3,4,5,('fire',4),y1=46); a.disc(37,9,6,'fire',(4,4),halo=5); a.cloud(18,12,14)
    for x,y,w in ((38,24,17),(12,31,14)): a.f(po((x-w,56),(x,y),(x+w,56)),'fur',2); a.f(po((x-w,56),(x,y),(x+w*.3,56)),'fur',3); [a.f(re(0,q,48,q+1)&po((x-w,56),(x,y),(x+w,56)),'fur',1) for q in range(y+6,56,6)]; a.f(po((x-2.4,y+4),(x,y),(x+2.4,y+4)),'gold',4)
    a.hills(48,'fur',3,2,.14,1); a.hills(54,'fur',2,1.6,.2,3); a.f(cv(1.6,(3,54),(4,44),(2,36)),'brown',2); [a.f(cv(1.6,(2,36),q,w2=.9),'green',1) for q in ((-3,38),(8,37),(6,32),(0,31),(-3,33))]; a.dots(a.rand(30,0,56,48,70),'fur',4)

@scene(26)
def _(a):  # moonrise over the reef, a wreck
    a.sky(0,1,2,3,y1=40); a.stars(16,y1=26); a.disc(33,14,9,halo=2); a.dots(((30,11),(31,11),(36,17),(35,18)),'bone',2)
    a.hills(40,'water',1,.8,.5); [a.f(re(30-w//2+int(a.r.integers(-2,3)),y,36+w//2,y+1),'bone',3) for y,w in ((41,6),(43,3),(45,7),(48,4),(51,8))]
    a.p(po((-2,44),(8,40),(14,44),(12,50),(-2,50)),'brown',d=1,b=-1); a.f(cv(1.2,(5,42),(9,22)),'brown',0); a.f(cv(1,(6,28),(13,29)),'brown',0); a.f(po((9,24),(12,29),(8,34),(6,29)),'white',1)
    a.p(bl((40,60),(42,40),(46,34),(52,38),(52,62)),'stone',d=3,b=-1); a.p(bl((-4,62),(-2,52),(5,50),(10,60)),'stone',d=3,b=-1); a.f(re(0,58,48,70),'water',1); [a.f(re(x,y,x+4,y+1),'water',3) for x,y in a.rand(12,0,46,44,69)]

@scene(27)
def _(a):  # his study: books to the ceiling, stars in the dome
    a.f(re(0,0,48,70),'brown',0); a.sky(0,1,2,y1=30,mask=re(13,12,37,34)|el(25,12,12,12)); m=re(13,12,37,34)|el(25,12,12,12); a.f(kit.nd.binary_dilation(m,iterations=1)&~m,'gold',2)
    a.dots(((18,6),(24,3),(31,7),(28,12),(21,13),(34,14),(16,16),(26,18)),'white',4); [a.f(cv(.8,p,q),'arc',1) for p,q in (((18,6),(24,3)),((24,3),(31,7)),((31,7),(28,12)),((28,12),(21,13)),((21,13),(18,6)))]; a.dots(((18,6),(24,3),(31,7),(28,12),(21,13)),'white',4)
    cs=['suit','red','teal','gold','purple','suit','brown','green']
    for x0,x1 in ((0,11),(38,48)):
        for y in (0,11,22,33,44):
            a.f(re(x0,y+9,x1,y+11),'brown',2); x=x0
            while x<x1: w=int(a.r.integers(1,3)); h=int(a.r.integers(6,9)); c=cs[int(a.r.integers(8))]; a.f(re(x,y+9-h,min(x1,x+w),y+9),c,1+int(a.r.integers(0,2))); a.dots(((x,y+11-h),),'gold',3); x+=w
    for y in (36,47): a.f(re(11,y+7,38,y+9),'brown',2); [a.f(re(x,y+1+x%3,x+2,y+7),cs[x%8],1+x%2) for x in range(12,38,2)]
    a.f(re(0,56,48,70),'brown',1); a.f(re(0,56,48,57),'brown',3); a.f(re(22,34,27,37),'bone',3); a.f(el(24.5,32,1.6,3),'fire',3)

@scene(28)
def _(a):  # the gate above the clouds
    a.sky(3,4,5,('fire',4),y1=50)
    for t in np.linspace(.35,2.8,9): a.f(po((24,20),(24+70*np.cos(t-.06)*(1 if t<9 else 1),20-70*np.sin(t-.06)),(24+70*np.cos(t+.06),20-70*np.sin(t+.06))),'fire',4)
    a.disc(24,20,13,'fire',(4,4)); 
    for x in (1,40): a.column(x,7,10,60,'white',1 if x<9 else 0); a.p(el(x+3.5,8,4,2.4),'gold',d=1,b=.4)
    for x,y,w in ((6,48,24),(42,46,24),(24,54,30),(4,58,26),(44,58,26),(24,62,36)): a.cloud(x,y,w,'white',4,3)
    a.f(re(0,62,48,70),'white',4)

@scene(29)
def _(a):  # hell
    a.sky(0,('fire',0),('fire',0),('fire',1),y1=62); a.dots(a.rand(20,0,0,48,40),'fire',2)
    for m,o in (((lambda q:q),0),(flip,4)): a.p(m(po((-1,-1),(10,-1),(7,6),(11,12),(5,24+o),(8,34),(3,46),(6,60),(-1,70))),'dark',d=2,b=-.7); a.f(m(cv(2.4,(4,8),(3,24),(5,40),(2,60))),'fire',2); a.f(m(cv(1,(4,8),(3,24),(5,40),(2,60))),'fire',4)
    for x,h in ((16,12),(23,18),(31,10)): a.p(po((x-4,-1),(x+4,-1),(x,h)),'dark',d=1,b=-.5)
    for x,l in ((13,26),(36,30)): [a.f(el(x+.5,y,1.4,1.9)&~el(x+.5,y,.5,1),'steel',2) for y in range(0,l,3)]
    [a.flame(x,60,w,h) for x,w,h in ((6,9,17),(15,8,11),(33,8,12),(43,10,19),(24,8,9))]; a.f(re(0,58,48,70),'fire',2); a.f(re(0,58,48,60),'fire',4); a.dots(a.rand(24,0,60,48,70),'fire',4)

@scene(30)
def _(a):  # the mountain of the gods, thunder
    a.sky(0,1,2,3,4,y1=50); [a.cloud(x,y,w,t=2,lo=1) for x,y,w in ((14,5,30),(42,8,26))]
    for p in ((22,8),(19,15),(23,16),(17,27)),((40,10),(43,18),(39,19),(42,30)): [a.f(cv(1.5,q,s),'arc',4) for q,s in zip(p,p[1:])]
    a.f(po((8,30),(24,20),(40,30)),'white',2); a.f(po((11,29),(24,21.6),(37,29)),'white',3); a.f(re(8,30,40,32),'white',3); [a.column(x,4,32,52,'white',0) for x in (9,16,28,35)]; a.f(re(6,52,42,54),'white',3)
    for x,y,w in ((4,46,22),(44,48,22),(14,57,28),(36,58,30)): a.cloud(x,y,w,t=5,lo=4)
    a.f(re(0,62,48,70),'air',5)

@scene('wizard')
def _(a):  # the night his tower touches the stars
    P=lambda *t:[('purple',q) for q in t]; a.sky(('dark',0),*P(0,0,1,1),('arc',0),('arc',1),y1=62); a.stars(46,y1=56); a.stars(12,'arc',y1=50,tones=(2,3))
    for t in np.linspace(0,14,170): r=2+t*1.35; a.dots(((int(27+r*np.cos(t*.9)),int(16+r*.62*np.sin(t*.9))),),'purple' if t>7 else 'arc',3 if t<9 else 2)
    a.f(el(27,16,3.4,2.4),'arc',3); a.f(el(27,16,1.7,1.3),'white',4)
    a.disc(10,34,4,'gold',(2,3)); a.f(cv(1,(3,37),(10,34.5),(17,31)),'gold',4)
    for x,y in ((41,7),(8,46),(40,40)): a.dots(((x,y),(x-1,y),(x+1,y),(x,y-1),(x,y+1),(x,y-2),(x,y+2),(x-2,y),(x+2,y)),'fire',4)
    a.f(re(0,64,48,70),'purple',0)

@scene('crown')
def _(a):  # the treasury, and one beam of light that knows where to fall
    a.sky(0,1,0,0,y1=64); [a.f(re(0,y,48,y+1),'air',0) for y in range(6,60,9)]; [a.f(re(x,y,x+1,y+9),'air',0) for j,y in enumerate(range(6,60,9)) for x in range(4 if j%2 else 11,48,14)]
    a.f(po((18,-1),(30,-1),(45,62),(3,62)),'air',2); a.f(po((20,-1),(28,-1),(39,62),(9,62)),'air',4); a.f(po((22,-1),(26,-1),(32,62),(16,62)),'fire',4); a.dots(a.rand(26,8,4,40,56),'fire',4)
    for x in (0,41): a.column(x,7,0,58)
    a.p(bl((-4,72),(-2,54),(7,47),(15,56),(18,72)),'gold',d=4,b=-.5); a.p(bl((30,72),(34,55),(42,46),(51,53),(52,72)),'gold',d=4,b=-.5)
    for x,y in a.rand(20,0,48,48,66):
        if a.g[y,x] in [LET['gold',t] for t in range(5)]: a.dots(((x,y),(x+1,y)),'gold',4)
    a.f(re(0,64,48,70),'purple',0); a.dots(a.rand(24,0,62,48,70),'gold',3)

@scene('jester')
def _(a):  # the big top
    for i in range(-1,13): x=24; t0=np.pi*(i/12); t1=np.pi*((i+1)/12); a.f(po((24,-6),(24+90*np.cos(t0),-6+90*np.sin(t0)),(24+90*np.cos(t1),-6+90*np.sin(t1))),'purple' if i%2 else 'bone',1 if i%2 else 3)
    a.f(re(0,0,48,70)&(a.g=='.'),'purple',1); a.dk(re(0,0,48,3),1)
    for m in ((lambda q:q),flip): a.f(m(po((-1,10),(4,8),(25,62),(8,70),(-1,70))),'fire',4)
    for i,(x,y) in enumerate(((1,14),(8,18),(15,20.6),(22,21.6),(29,21),(36,19),(43,15.6))): a.f(po((x-1,y-1),(x+5,y-1),(x+2,y+5)),('red','gold','teal','purple')[i%4],3)
    a.f(cv(1,(0,13),(24,22),(48,13)),'brown',0); a.f(re(0,56,48,70),'red',1); a.f(re(0,56,48,58),'gold',3); [a.f(po((x,58),(x+4,58),(x+2,62)),'gold',2) for x in range(0,48,8)]
    [a.dots(((x,y),(x+1,y)),c,3) for (x,y),c in zip(a.rand(26,0,22,46,55),['red','teal','gold','arc']*7)]
