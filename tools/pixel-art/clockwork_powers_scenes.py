"""The places of the high cards in clockwork_powers.py (loaded by clockwork_scenes.py)."""
from clockwork_scenes import *
from clockwork_scenes import SCENE, scene
from scenes import *
from clockwork_scenes import cog, wheel, pipe, flange, scene, SCENE

@scene(23)
def _(a):  # the fair after closing time: striped canvas, strings of lamps, the big wheel still turning
    a.sky(0,1,2,3,y1=50); a.stars(14,y1=26); wheel(a,38,27,15,'dark',2,3,n=16,tooth=1,spokes=8)
    for i in range(8): t=np.radians(i*45+10); a.f(el(38+15*np.cos(t),27+15*np.sin(t),2),('red','gold','teal')[i%3],2)
    for i in range(7): x=i*8-4; a.f(po((x,-1),(x+8,-1),(x+4+(x-20)*.12,7),(x+(x-20)*.12,7)),'red' if i%2 else 'bone',1 if i%2 else 2); a.f(el(x+4+(x-20)*.1,7.4,4,2.4),'red' if i%2 else 'bone',1 if i%2 else 2)
    for x,y in ((2,14),(9,17),(16,18.4),(23,18),(30,16),(37,14),(44,11)): a.f(cv(1,(x-7,y-1),(x,y)),'ink',0); a.f(el(x,y+1.4,1.6),'fire',3); a.dots(((int(x),int(y+1)),),'fire',4)
    a.f(po((-6,56),(4,36),(15,56)),'suit',1); a.f(po((0,56),(4,36),(8,56)),'bone',2); a.f(cv(1,(4,36),(4,31)),'gold',2); a.f(po((4,30),(9,32),(4,34)),'suit',3)
    a.f(re(0,56,48,70),'brown',0); a.dots(a.rand(30,0,57,48,70),'brown',1); a.dots(a.rand(8,0,57,48,70),'gold',2)

@scene(24)
def _(a):  # a mountain top above the weather, under far too many stars
    a.sky(0,0,1,2,3,y1=58); a.f(bl((-4,30),(14,14),(34,2),(54,-8),(54,4),(36,14),(16,26),(-4,42)),'air',2); a.f(bl((-4,34),(16,18),(36,5),(54,-4),(54,1),(36,11),(16,23),(-4,38)),'air',3); a.stars(60,y1=46)
    a.f(cv(3.4,(6,30),(20,24),w2=.6),'arc',2); a.f(el(6,30,2.4),'arc',4)
    for x,y in ((12,6),(40,30),(27,9)): a.dots(((x,y),(x-1,y),(x+1,y),(x,y-1),(x,y+1)),'white',4)
    a.peaks(((2,40,18),(46,36,20)),'air',1,2,snow=('white',3)); a.hills(58,'stone',0,2,.2); a.hills(62,'stone',1,2,.17,1); a.dots(a.rand(16,0,62,48,70),'white',2)

@scene(26)
def _(a):  # the scrapyard at sundown, and none of it is safe
    a.sky(1,2,3,('fire',2),('fire',3),y1=50); a.disc(35,30,8,'fire',(3,4)); a.cloud(10,10,18,mat='dark',t=3,lo=2); a.cloud(40,8,16,mat='dark',t=2,lo=1)
    a.f(cv(2,(40,60),(43,6)),'iron',1); a.f(cv(2,(43,6),(14,3)),'iron',1); [a.f(cv(1,(43-i*5,6-i*.5),(39-i*5,2)),'iron',1) for i in range(5)]; a.f(cv(1,(17,3),(17,14)),'iron',2)
    for x,y,r,m in ((2,44,9,'copper'),(12,50,8,'iron'),(46,46,9,'iron'),(37,52,7,'copper'),(26,56,6,'dark')): wheel(a,x,y,r,m,1,2,n=11,a=x*5)
    for q in (((4,50),(-3,32)),((44,50),(50,34)),((10,56),(16,42)),((36,58),(31,45))): a.f(cv(2,*q),'steel',1)
    a.f(re(14,40,34,60),'dark',0); a.f(re(0,58,48,70),'brown',0); a.dots(a.rand(26,0,57,48,70),'copper',2); a.dots(a.rand(20,0,57,48,70),'steel',2)

@scene(27)
def _(a):  # the roof of a laboratory in the middle of it
    a.sky(0,0,1,2,('purple',1),y1=56); 
    for x,y,w,t in ((8,6,30,1),(38,3,34,1),(20,14,26,2),(46,20,22,2),(0,24,20,2)): a.cloud(x,y,w,mat='dark',t=t+1,lo=t)
    a.f(po((41,8),(44,8),(42,20),(45,20),(39,38),(41,24),(38,24)),'arc',3); a.f(cv(1,(41,24),(35,32)),'arc',2)
    for x,h in ((5,28),(44,30)): a.f(cv(1,(x,60),(x,h)),'iron',2); a.f(el(x,h,2),'gold',2)
    for x,y in a.rand(26,0,18,48,56): a.dots(((x,y),(x-1,y+1),(x-1,y+2)),'air',4)
    a.f(re(0,54,48,70),'stone',0); a.bricks(re(0,54,48,70),'stone',1,5,9); a.f(re(0,54,48,55),'stone',2); [a.p(re(x,49,x+6,55),'stone',d=1,b=-1) for x in (-2,10,32,44)]

@scene(28)
def _(a):  # above the clouds, where the sun has just come up
    a.sky(2,3,4,5,('fire',4),('fire',3),y1=48); a.disc(24,34,11,'fire',(3,4)); a.cloud(8,24,18); a.cloud(42,20,20)
    for x,y,w in ((9,33,5),(40,12,4)): a.f(el(x,y,w,w*.45),'suit',1); a.f(re(int(x-1),int(y+w*.45),int(x+2),int(y+w*.45)+2),'brown',1)
    a.cloud(4,46,24); a.cloud(44,44,26); a.cloud(24,50,34); a.cloud(10,58,34,mat='white',t=3,lo=2); a.cloud(40,58,36,mat='white',t=3,lo=2); a.f(re(0,58,48,70),'white',2); a.cloud(24,64,40,mat='white',t=4,lo=3)

@scene(29)
def _(a):  # the casting hall, lit by what is in the pot
    a.sky(0,1,2,2,y1=56); a.bricks(re(0,0,48,56),'air',1,6,10,3); a.f(re(14,0,34,56),'red',0); a.sky(('red',0),('red',1),('fire',1),('fire',2),y0=6,y1=56,mask=re(16,6,32,56)); a.f(el(24,8,8),'red',0)
    for x in (3,11,36,44): a.p(re(x,-1,x+3,58),'iron',d=1,b=-.4); [a.dots(((x+1,y),),'iron',3) for y in range(3,56,6)]
    for y in (3,19): a.p(re(-1,y,49,y+3),'iron',d=1,b=-.1); a.dots([(x,y+1) for x in range(1,48,5)],'gold',2)
    for x in (8,40):
        for y in range(6,34,4): a.f(el(x,y,1.6,2.4)&~el(x,y,.6,1.2),'steel',1)
    a.f(cv(2,(8,33),(10,37),(7,40),(5,37)),'steel',2); a.f(re(0,56,48,70),'dark',1); a.f(re(0,60,48,64),'fire',2); a.f(re(0,61,48,62),'fire',4); a.dots(a.rand(20,0,20,48,56),'fire',3)

@scene(30)
def _(a):  # behind the sky: the works
    a.f(re(0,0,48,70),'purple',0); a.sky(0,1,('purple',0),0,1,y1=70); a.f(bl((-4,8),(16,16),(34,30),(54,34),(54,48),(30,44),(10,30),(-4,24)),'purple',1); a.f(bl((-4,13),(16,21),(34,35),(54,39),(54,43),(32,39),(12,26),(-4,19)),'air',2)
    wheel(a,3,6,13,'gold',0,1,n=16,tooth=1.6); wheel(a,45,52,15,'gold',0,1,n=18,tooth=1.6,a=6); wheel(a,46,14,8,'copper',0,1,n=11,tooth=1.4); wheel(a,4,52,9,'copper',0,1,n=12,tooth=1.4); a.stars(46,y1=68)
    for r in (22,30): a.f(el(24,27,r)&~el(24,27,r-.7),'air',3)
    for x,y in ((9,34),(39,33),(24,3)): a.dots(((x,y),(x-1,y),(x+1,y),(x,y-1),(x,y+1)),'white',4)
