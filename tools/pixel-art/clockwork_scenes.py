"""The places of the Clockwork Court (clockwork.py): 48x70 backgrounds, like those in scenes.py."""
import numpy as np
from scenes import *
import scenes as _base
SCENE = {}
def scene(k):
    def w(fn): s = Scene(700+k if isinstance(k, int) else len(k)*91); fn(s); SCENE[k] = s.out(); return fn
    return w
def cog(x, y, r, n=10, a=0, tooth=2, hole=0):
    q = []
    for i in range(n):
        for d, rr in ((-.27, r-tooth), (-.2, r), (.2, r), (.27, r-tooth)):
            t = np.radians(a)+(i+d)*2*np.pi/n; q.append((x+rr*np.cos(t), y+rr*np.sin(t)))
    m = po(*q); return m & ~el(x, y, hole) if hole else m
def wheel(s, x, y, r, mat, t, hi=None, spokes=4, **q):
    """A flat cogwheel in the background, with spokes."""
    m = cog(x, y, r, **q); inner = el(x, y, r*.66); s.f(m & ~inner, mat, t)
    for i in range(spokes): g = np.radians(i*180/spokes+q.get('a', 0)); s.f(cv(max(1, r*.16), (x-r*.7*np.cos(g), y-r*.7*np.sin(g)), (x+r*.7*np.cos(g), y+r*.7*np.sin(g))), mat, t)
    s.f(el(x, y, r*.24), mat, t)
    if hi is not None: s.f((m & ~inner) & ~kit.nd.shift((m & ~inner).astype(int), (1, 1), order=0).astype(bool), mat, hi)
def pipe(a, *p, w=4, mat='copper', b=-.8): a.p(cv(w, *p), mat, d=2, b=b)
def flange(a, x0, y0, x1, y1, b=-.4): a.p(re(x0, y0, x1, y1), 'gold', d=1, b=b)

@scene(1)
def _(a):  # a workbench at night, tools on the wall
    a.f(re(0,0,48,70),'brown',0); a.bricks(re(0,0,48,54),'brown',1,9,60); a.f(re(27,3,46,25),'brown',2); a.sky(0,1,2,y0=4,y1=24,mask=re(29,5,44,23)); a.disc(39,10,3.4,halo=2); a.stars(6,y1=4); a.f(re(36,5,37,23),'brown',2); a.f(re(29,13,44,14),'brown',2)
    wheel(a,9,10,8,'gold',1,2,n=12,a=8); wheel(a,20,4,5,'copper',1,2,n=9); wheel(a,2,24,6,'copper',1,2,n=9,a=12)
    a.f(cv(1.4,(17,14),(17,25)),'steel',2); a.f(cv(1.4,(15.6,14),(18.4,14)),'steel',3); a.f(cv(1.2,(22,13),(22,20)),'steel',2); a.f(cv(2.4,(22,20),(22,26)),'red',1)
    a.p(re(0,52,48,57),'brown',d=2,b=.1); a.f(re(0,57,48,70),'brown',1); a.dots(a.rand(20,0,58,48,70),'brown',0); a.f(cog(41,48,4,8,0,1.3,1.4),'gold',2); a.f(re(3,46,9,52),'teal',2); a.f(re(4,44,8,46),'teal',3)

@scene(2)
def _(a):  # above the roofs, among the chimneys
    a.sky(0,1,2,3,4,y1=54); a.stars(18,y1=20); a.disc(35,11,6.5,halo=2); a.cloud(12,8,18,t=3,lo=2); a.cloud(40,24,14,t=4,lo=3)
    for x,y,w in ((3,30,5),(12,25,4),(21,31,5),(38,27,5)): a.tower(x,y,w,t=1,hi=2)
    for x,y in ((5,28),(14,22)): a.cloud(x+3,y-4,9,t=4,lo=3)
    a.f(po((-4,58),(10,40),(24,58)),'air',1); a.f(po((20,60),(38,36),(54,60)),'air',0); a.f(re(44,24,50,70),'copper',0); a.f(re(43,24,50,27),'copper',1); a.bricks(re(44,28,50,70),'copper',1,4,5)
    a.p(re(-2,20,8,70),'copper',d=2,b=-1); a.bricks(re(0,24,8,70),'copper',0,5,7); a.p(re(-2,17,10,21),'stone',d=1,b=-.8); a.p(re(0,11,4,17),'copper',d=1,b=-.6); a.p(re(5,13,9,17),'copper',d=1,b=-.8); a.f(re(0,60,48,70),'iron',0)
    for y in (60,64,68):
        for x in range(-2+(y//4%2)*3,48,6): a.f(cv(1,(x,y),(x+3,y+2),(x+6,y)),'iron',2)

@scene(3)
def _(a):  # the boiler room: the furnace is hungry
    a.f(re(0,0,48,70),'iron',0); a.bricks(re(0,0,48,56),'iron',1,6,10); a.f(el(24,28,25,26),'copper',0); a.f(el(24,28,21,22),'fire',0)
    a.p(el(24,22,19,20)&~el(24,22,15.4,16.4),'iron',d=3,b=.2)
    for i in range(12): t=np.radians(i*30); a.dots(((int(24+17.2*np.cos(t)),int(22+18.2*np.sin(t))),),'gold',3)
    a.f(el(24,22,15,16),'fire',1); a.f(el(24,24,12.6,13),'fire',2); a.flame(16,36,14,26); a.flame(31,36,14,28); a.flame(24,38,12,20)
    pipe(a,(4,-2),(4,30),(-2,40),w=5); pipe(a,(44,-2),(44,24),(50,34),w=5); flange(a,0,8,8,11); flange(a,40,14,48,17); a.p(el(43,7,4),'gold',d=1,b=.1); a.f(el(43,7,2.6),'bone',4); a.f(cv(1,(43,7),(45,6)),'red',2)
    a.f(re(0,56,48,70),'iron',1); a.f(re(0,56,48,57),'iron',3); a.dots(a.rand(30,0,58,48,70),'fire',1); a.dots(a.rand(12,0,58,48,70),'fire',3)

@scene(4)
def _(a):  # a high gallery, an airship in the evening
    a.sky(1,2,3,4,5,('fire',3),y1=50); a.cloud(10,22,20); a.cloud(40,30,18); a.stars(8,y1=8)
    a.p(el(34,10,12,5.4),'suit',d=4,b=-.1); a.f(cv(1,(22,10),(46,10)),'gold',2); a.f(cv(1,(26,6.6),(30,5),(38,5),(42,6.6)),'suit',3); a.p(re(30,17,39,20),'brown',d=1); a.f(cv(.9,(29,14),(31,17)),'brown',0); a.f(cv(.9,(40,14),(38,17)),'brown',0); a.f(po((21,10),(17,5),(19,10),(17,15)),'red',2); a.dots(((32,18),(35,18)),'fire',4)
    for x,h in ((2,18),(9,12),(16,20),(36,14),(43,20)): a.tower(x,46-h,5,t=2,hi=3,lit=('fire',3) if x in(2,36) else None)
    a.hills(50,'air',1,1,.2); a.f(re(0,54,48,56),'gold',1); a.f(re(0,54,48,55),'gold',3)
    for x in range(1,48,5): a.f(re(x,56,x+1,68),'gold',1)
    a.f(re(0,56,48,70)&~np.isin(a.g,[LET['gold',1]]),'air',0)

@scene(5)
def _(a):  # a wall of clocks, all telling another time
    a.f(re(0,0,48,70),'suit',0); 
    for x in range(0,48,6): a.f(re(x,0,x+1,70),'suit',1)
    for x,y,r,h1,h2 in ((9,10,8.4,40,160),(27,7,6,200,300),(41,12,7.4,95,-10),(3,30,5.4,0,240),(45,31,5.4,60,120),(20,21,4.4,130,20),(33,22,4,-60,45)):
        a.p(el(x,y,r),'gold' if r>5 else 'copper',d=1.6,b=-.3); a.f(el(x,y,r-1.8),'bone',3); a.f(el(x-.6,y-.6,r-2.6),'bone',4)
        for i in range(0,360,30 if r>6 else 90): t=np.radians(i); a.dots(((int(x+(r-2.6)*np.cos(t)),int(y+(r-2.6)*np.sin(t))),),'brown',1)
        for ang,l in ((h1,r-3.4),(h2,r-4.6)): t=np.radians(ang); a.f(cv(1,(x,y),(x+l*np.cos(t),y+l*np.sin(t))),'ink',0)
    a.p(re(0,54,48,59),'brown',d=2,b=-.2); a.f(re(0,59,48,70),'brown',0); a.f(re(0,60,48,61),'brown',1)

@scene(6)
def _(a):  # a laboratory where nobody dusts
    a.f(re(0,0,48,70),'teal',0); a.bricks(re(0,0,48,58),'dark',1,6,9); a.f(el(24,18,20,18),'teal',1); a.f(el(24,16,14,12),'teal',2)
    for y in (13,31): a.p(re(-1,y,14,y+3),'brown',d=1,b=-.4); a.p(re(35,y,49,y+3),'brown',d=1,b=-.6)
    def jar(x,y,w,h,mat,t): a.f(re(x,y-h,x+w,y),mat,t); a.f(re(x,y-h,x+1,y),'white',3); a.f(re(x+1,y-h-2,x+w-1,y-h),'bone',2)
    jar(1,13,5,7,'suit',2); jar(7,13,4,5,'fire',2); jar(12,13,2,8,'purple',2); jar(37,13,4,6,'green',3); jar(42,13,5,8,'suit',3); jar(1,31,4,9,'purple',3); jar(6,31,6,5,'green',2); jar(37,31,6,6,'fire',3); jar(44,31,3,9,'suit',2)
    pipe(a,(17,-2),(19,6),(28,5),(30,-2),w=2.4,b=.2); a.p(el(24,8,3.4),'glow',d=1,b=-.2); a.f(cv(1,(24,11),(24,15)),'glow',2); a.dots(((23,17),(25,20),(24,24)),'glow',3)
    a.p(re(0,55,48,59),'brown',d=2); a.f(re(0,59,48,70),'brown',0); a.f(el(5,55,5,2),'suit',2); a.f(el(43,55,4,1.6),'green',2)

@scene(7)
def _(a):  # a street of gas lamps, everybody look out
    a.sky(1,2,3,4,5,y1=46); a.cloud(30,8,20)
    for x,y,w in ((-3,14,11),(9,20,8),(31,18,8),(39,12,12)):
        a.f(re(x,y,x+w,60),'air',1); a.f(re(x,y,x+w,y+1),'air',2); a.f(po((x-1,y),(x+w/2,y-7),(x+w+1,y)),'air',0)
        for j in range(y+4,52,7):
            for i in range(x+2,x+w-2,4): a.f(re(i,j,i+2,j+4),'fire' if a.r.random()<.6 else 'air',3 if a.r.random()<.6 else 2)
    a.f(re(17,24,31,60),'air',3); a.f(el(24,24,7,5),'air',3)
    for x in (4,44): a.f(re(x,14,x+1,60),'iron',1); a.f(el(x+.5,12,5),'fire',3); a.f(el(x+.5,12,3),'fire',4); a.f(po((x-3,9),(x+.5,5),(x+4,9)),'iron',1); a.f(re(x-1,16,x+2,17),'gold',2)
    a.f(re(0,56,48,70),'stone',1); 
    for y in (57,61,65,69):
        for x in range(-3+(y//4%2)*3,48,6): a.f(el(x+3,y,2.6,1.5),'stone',2); a.dots(((x+2,y-1),),'stone',3)

@scene(8)
def _(a):  # the sea bed, and a round light coming closer
    a.sky(5,4,3,2,1,0,y1=60); 
    for x in (6,20,33): a.f(po((x,-1),(x+6,-1),(x-4,52),(x-12,52)),'air',4 if x==20 else 3)
    a.p(el(38,17,11,6.4),'copper',d=3,b=-.5); a.p(re(34,7,41,12),'copper',d=1,b=-.4); a.f(el(31,17,3.4),'gold',2); a.f(el(31,17,2.2),'fire',4); a.f(el(39,17,2),'gold',2); a.f(el(39,17,1.2),'fire',3); a.f(po((30,14),(30,20),(8,30),(4,20)),'air',5); a.f(re(36,2,37,8),'copper',2); a.f(re(36,2,41,3),'copper',2)
    for x,y,r in ((7,10,1.8),(11,5,1.2),(4,18,1.2),(22,8,1.4),(26,3,1)): a.f(el(x,y,r),'water',4); 
    a.hills(54,'air',1,2,.2); a.f(re(0,60,48,70),'gold',0); a.dots(a.rand(40,0,60,48,70),'gold',1)
    for x,h,p in ((3,26,0),(8,18,2),(44,24,1),(40,15,3)): a.f(cv(2.4,(x,64),(x+2,64-h*.35),(x-2,64-h*.7),(x+1,64-h),w2=1),'green',1); a.f(cv(1,(x,64),(x+2,64-h*.35),(x-2,64-h*.7),(x+1,64-h)),'green',2)

@scene(9)
def _(a):  # the machine hall
    a.sky(0,1,2,1,0,y1=70); wheel(a,10,14,15,'air',2,3,n=16,a=5,tooth=3); wheel(a,39,9,13,'air',3,4,n=14,a=3,tooth=3); wheel(a,28,30,9,'air',2,3,n=11,tooth=2)
    pipe(a,(-2,38),(8,36),(8,60),w=6); pipe(a,(50,30),(40,32),(41,60),w=6); flange(a,3,44,13,48); flange(a,36,40,46,44)
    for x in (0,46): a.f(re(x,0,x+2,70),'iron',1)
    for y in range(3,60,8): a.dots(((0,y),(47,y)),'gold',2)
    a.cloud(8,30,12,mat='white',t=2,lo=1); a.cloud(42,24,12,mat='white',t=2,lo=1); a.f(re(0,58,48,70),'iron',1); a.f(re(0,58,48,59),'gold',2)
    for x in range(-10,48,8): a.f(po((x,61),(x+4,61),(x+10,70),(x+5,70)),'gold',1)

@scene(10)
def _(a):  # the ward: one window, a lightning storm
    a.f(re(0,0,48,70),'stone',0); a.bricks(re(0,0,48,70),'dark',0,6,10); w=re(10,6,38,40)|el(24,7,14,10); a.f(w,'stone',2); w=re(12,7,36,38)|el(24,8,12,8.4); a.sky(1,2,3,4,y1=38,mask=w)
    a.f(cv(1.6,(30,-1),(27,8),(31,12),(24,22),(27,26),(21,38))&w,'arc',4); a.f(cv(1,(27,10),(20,16),(18,22))&w,'arc',3); a.f((re(23,0,25,40)|re(12,14,36,15)|re(12,26,36,27))&w,'stone',1)
    a.f(re(2,14,3,50),'steel',1); a.f(re(0,14,6,15),'steel',2); a.f(re(1,16,5,24),'suit',2); a.f(re(1,16,2,24),'suit',4); a.f(re(44,8,45,30),'steel',1); a.f(el(44.5,31,4,3),'steel',2); a.f(el(44.5,32,3,1.6),'fire',4)
    a.f(re(0,58,48,70),'stone',1)
    for x in range(0,48,8): a.f(re(x,58,x+1,70),'stone',0)
    a.f(re(0,64,48,65),'stone',0); a.f(re(0,58,48,59),'stone',3)

@scene(11)
def _(a):  # a palace of glass, and palms
    a.sky(5,5,4,3,y1=52)
    for r in (34,26,18): a.f(el(24,34,r)&~el(24,34,r-1.2),'white',3)
    for x in (4,14,24,34,44): a.f(cv(1,(x,60),(24+(x-24)*.5,2)),'white',3)
    a.f(re(0,14,48,15),'white',4); a.f(re(0,34,48,35),'white',4); a.p(re(20,-1,28,4),'gold',d=1,b=.2); a.f(cv(1,(24,4),(24,9)),'gold',2); a.p(el(24,12,4,2.4),'gold',d=1,b=.4); a.dots(((21,10),(24,9),(27,10)),'fire',4)
    for x,s in ((2,1),(46,-1)):
        a.f(cv(2,(x,62),(x+s*1,40),(x+s*2,26)),'brown',1)
        for dx,dy in ((10,-2),(9,6),(2,-9),(-6,-3),(6,-8)): a.f(cv(2.4,(x+s*2,26),(x+s*(2+dx*.6),25+dy*.8-2),(x+s*(2+dx),27+dy),w2=1),'green',1 if dy>0 else 2)
    a.f(re(0,56,48,70),'suit',1)
    for y in range(56,70,4):
        for x in range((y//4%2)*4,48,8): a.f(re(x,y,x+4,y+4),'white',2)

@scene(12)
def _(a):  # the great station: iron arches and a clock
    a.sky(5,5,4,4,y1=44); 
    for r in (30,23): m=el(24,34,r,r+4); a.f(m&~el(24,34,r-2.4,r+1.6),'iron',2); a.f(m&~el(24,33.2,r-.6,r+3.6),'iron',3)
    for i in range(-80,81,16): t=np.radians(i-90); a.f(cv(1.2,(24+21*np.cos(t),34+25*np.sin(t)),(24+30*np.cos(t),34+34*np.sin(t))),'iron',2)
    a.f(cv(1,(24,2),(24,9)),'iron',1); a.p(el(24,15,8),'gold',d=2,b=.3); a.f(el(24,15,6),'bone',4)
    for i in range(12): t=np.radians(i*30); a.dots(((int(24+4.8*np.cos(t)),int(15+4.8*np.sin(t))),),'brown',1)
    a.f(cv(1.2,(24,15),(24,11)),'ink',0); a.f(cv(1.2,(24,15),(27,16.6)),'ink',0)
    for x in (0,42): a.column(x,6,20,60,'iron'); a.p(re(x-1,18,x+7,22),'gold',d=1,b=-.2)
    a.cloud(10,42,16,mat='white',t=4,lo=3); a.cloud(37,46,18,mat='white',t=4,lo=3); a.f(re(0,56,48,70),'suit',0); a.f(re(0,56,48,58),'gold',2); a.f(re(0,56,48,57),'gold',4)

@scene(13)
def _(a):  # out of the tunnel, under a burning sky
    a.sky(0,1,2,('fire',0),('fire',1),y1=40); a.stars(10,y1=10); a.cloud(8,10,20,mat='dark',t=3,lo=2); a.cloud(38,6,24,mat='dark',t=3,lo=2); a.cloud(42,18,18,mat='dark',t=2,lo=1)
    m=re(0,16,48,70)&~el(24,46,21,26)&~re(3,46,45,70); a.f(m,'stone',1); a.bricks(m,'stone',0,6,9,2); ring_=el(24,46,24.4,29.4)&~el(24,46,21,26); a.p(ring_,'stone',d=2,b=.1)
    a.f((el(24,46,21,26)|re(3,46,45,70)),'ink',0); a.f((el(24,48,18,20)|re(6,48,42,70)),'fire',0); a.f(re(0,60,48,70),'stone',0)
    for y,w in ((60,1),(63,2),(67,2)): a.f(re(0,y,48,y+w),'brown',1)
    a.f(po((13,59),(15,59),(6,70),(1,70)),'steel',3); a.f(po((33,59),(35,59),(47,70),(42,70)),'steel',3); a.f(re(5,18,7,30),'iron',2); a.f(el(6,19,3),'red',3); a.f(el(6,19,1.6),'red',4)

@scene('wizard')
def _(a):  # the workshop at the top of the tower: stars, wheels, lightning
    a.sky(('purple',0),('dark',0),('purple',0),('purple',1),mat='purple',y1=56); a.stars(26,y1=36); wheel(a,24,16,21,'gold',0,1,n=20,a=4,tooth=2.4,spokes=3); wheel(a,24,16,12,'gold',1,2,n=14,tooth=2,spokes=2)
    for i in range(0,360,45): t=np.radians(i); a.dots(((int(24+16.6*np.cos(t)),int(16+16.6*np.sin(t))),),'gold',4)
    for x in (4,44):
        a.p(re(x-3,20,x+3,60),'copper',d=2,b=-.7)
        for y in range(22,58,3): a.f(re(x-3,y,x+3,y+1),'gold',1)
        a.p(el(x,16,5),'steel',d=3,b=.2)
    a.f(cv(1.4,(8,13),(14,8),(18,12),(24,5),(30,10),(35,7),(40,13)),'arc',2); a.f(cv(.8,(8,13),(14,8),(18,12),(24,5),(30,10),(35,7),(40,13)),'arc',4)
    a.f(re(0,58,48,70),'purple',0); a.f(re(0,58,48,59),'gold',2)

@scene('jester')
def _(a):  # the shelf of toys that didn't work
    a.f(re(0,0,48,70),'purple',0)
    for x in range(0,48,8): a.f(re(x,0,x+4,58),'purple',1)
    for y in (17,38): a.p(re(-1,y,49,y+3),'brown',d=1,b=-.3)
    a.p(el(7,11,5.4),'bone',d=2,b=-.3); a.f(el(5.4,10,1.2),'ink',0); a.f(cv(1,(7.6,9),(10,11)),'ink',0); a.f(cv(1,(7.6,11),(10,9)),'ink',0); a.f(cv(1,(4,14),(7,13),(10,14)),'red',1); a.f(cog(39,10,6.4,9,4,1.8,2),'copper',2); a.f(cog(30,13,3.6,8,0,1.2,1),'gold',2)
    for i in range(5): a.f(el(19,15-i*2.4,3.4,1.2)&~el(19,14.6-i*2.4,2.2,.6),'steel',3)
    a.f(el(19,2.6,3),'red',2); a.dots(((18,2),),'white',4); a.f(re(1,28,7,38),'teal',2); a.f(re(2,24,6,28),'teal',3); a.f(re(3,25,4,26),'ink',0); a.f(re(42,26,48,38),'red',1); a.f(el(45,24,3),'gold',2)
    for i in range(6): x=i*9-2; a.f(po((x,-1),(x+9,-1),(x+4.5,5)),('red','teal','gold')[i%3],2)
    a.f(re(0,60,48,70),'brown',0); a.dots(a.rand(24,0,60,48,70),'gold',2)
@scene(17)
def _(a):  # on the wall of a fort, in the smoke of the evening gun
    a.sky(0,1,2,3,('fire',2),('fire',3),y1=52); a.cloud(8,9,20,mat='dark',t=3,lo=2); a.cloud(40,15,20,mat='dark',t=3,lo=2); a.cloud(22,4,16,mat='dark',t=2,lo=1)
    for x,h in ((4,14),(42,18)): a.tower(x,40-h,7,t=1,hi=2,lit=('fire',3))
    a.f(cv(1,(24,2),(24,30)),'brown',1); a.f(po((24,2),(37,5),(33,8),(38,12),(24,11)),'suit',2); a.f(po((24,2),(37,5),(35,6),(24,4)),'suit',3)
    for x in (-3,9,21,33,45): a.p(re(x,37,x+8,48),'stone',d=1,b=-.5)
    a.f(re(0,44,48,70),'stone',1); a.bricks(re(0,44,48,70),'stone',0,6,10,2); a.f(re(0,44,48,45),'stone',3)
    for x,y in ((3,57),(8,57),(5.5,53),(43,57),(39,57)): a.p(el(x,y,3),'iron',d=1.5,b=.4)

@scene(18)
def _(a):  # down among the pipes, where something hisses
    a.f(re(0,0,48,70),'teal',0); a.bricks(re(0,0,48,70),'dark',1,6,10); a.f(el(24,24,17),'dark',0); a.p(el(24,24,19)&~el(24,24,16),'iron',d=2,b=-.2); a.f(el(24,25,13),'teal',0)
    pipe(a,(-2,8),(12,8),(13,-2),w=5); pipe(a,(50,14),(38,13),(37,-2),w=5); pipe(a,(-2,44),(6,43),(6,72),w=6); pipe(a,(50,40),(42,41),(42,72),w=6); pipe(a,(-2,54),(50,57),w=5,b=-1)
    flange(a,1,5,4,12); flange(a,34,3,41,6); flange(a,2,50,10,53); flange(a,38,47,46,50); a.p(el(4,30,4),'red',d=1,b=-.3); a.f(el(4,30,1.6),'teal',0); a.p(el(44,28,4),'gold',d=1); a.f(el(44,28,2.6),'bone',4); a.f(cv(1,(44,28),(42,26)),'red',2)
    a.cloud(9,20,14,mat='white',t=2,lo=1); a.cloud(40,34,12,mat='white',t=2,lo=1); a.f(re(0,62,48,70),'green',0); a.dots(a.rand(24,0,62,48,70),'green',1); a.f(re(0,62,48,63),'green',2)

@scene(21)
def _(a):  # a parlour nobody has aired since the last waltz
    a.f(re(0,0,48,70),'purple',0)
    for x in range(2,48,8): a.f(re(x,0,x+3,60),'purple',1)
    for x in range(3,48,8):
        for y in range(4,58,9): a.dots(((x,y),(x-1,y+1),(x+1,y+1),(x,y+2)),'purple',2)
    for x,s in ((0,1),(48,-1)):
        a.p(po((x-s*2,-1),(x+s*9,-1),(x+s*6,24),(x+s*9,58),(x-s*2,58)),'red',d=3,b=-.6)
        for d in (2,5): a.f(cv(1,(x+s*d,0),(x+s*(d-1),24),(x+s*d,58)),'red',0)
        a.p(re(min(x-s*2,x+s*8),23,max(x-s*2,x+s*8),26),'gold',d=1,b=-.2)
    for x,y in ((9,46),(39,42)): a.p(el(x,y,4),'dark',d=1,b=.2); a.f(el(x,y,1.5),'suit',2)
    a.f(re(0,58,48,70),'brown',0); a.f(re(0,58,48,60),'brown',2); a.dots(a.rand(20,4,4,44,56),'glow',1); a.dots(a.rand(9,4,4,44,56),'glow',2)

@scene(25)
def _(a):  # the desert where the hours end up
    a.sky(1,2,3,4,('gold',3),y1=48); a.disc(24,18,17,halo=3); wheel(a,24,18,15,'gold',3,4,n=18,tooth=2,spokes=6)
    a.f(po((-8,54),(7,24),(22,54)),'fur',2); a.f(po((7,24),(22,54),(12,54)),'fur',1); a.f(po((30,54),(42,30),(56,54)),'fur',2); a.f(po((42,30),(56,54),(46,54)),'fur',1)
    a.p(po((38,52),(39,14),(41.5,10),(44,14),(45,52)),'stone',d=1,b=-.1)
    for y in range(17,48,6): a.f(cog(41.5,y,1.8,6,0,.7),'gold',1)
    a.hills(50,'fur',3,2,.18); a.hills(56,'fur',2,2,.14); a.dots(a.rand(30,0,56,48,70),'fur',3); a.f(cog(6,57,6,9,8,1.6,2),'copper',1); a.f(re(0,60,13,64),'fur',2)

assert set(SCENE) == set(range(1,14))|{17,18,21,25,'wizard','jester'}

import clockwork_machines_scenes, clockwork_powers_scenes
