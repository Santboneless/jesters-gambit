"""The places of the high cards in clockwork_machines.py (loaded by clockwork_scenes.py)."""
from clockwork_scenes import *
from clockwork_scenes import SCENE, scene, wheel, pipe, flange, cog

@scene(14)
def _(a):  # above the clouds, the city's chimneys far below
    a.sky(1,2,3,4,5,('gold',4),y1=50); a.disc(38,16,7,mat='gold',tones=(3,4),halo=5)
    a.cloud(12,10,18,t=5,lo=4); a.cloud(38,30,22,t=5,lo=4); a.cloud(4,34,20,t=5,lo=4)
    a.p(el(9,24,5,2),'bone',d=1,b=-.2); a.f(re(8,26,11,28),'brown',1)
    for x,y in ((2,52),(12,56),(27,54),(42,51)): a.f(re(x,y,x+4,70),'air',1); a.f(re(x-1,y,x+5,y+2),'air',0); a.cloud(x+5,y-3,9,t=4,lo=3)
    a.cloud(6,62,26,mat='white',t=4,lo=3); a.cloud(30,60,28,mat='white',t=4,lo=3); a.cloud(46,64,24,mat='white',t=4,lo=3); a.f(re(0,64,48,70),'white',3)
@scene(15)
def _(a):  # the pit: they told it to stop at the water
    a.sky(3,4,5,('fur',4),y1=34); a.disc(12,12,6,halo=5)
    for i,(y,t) in enumerate(((22,3),(32,2),(42,1),(52,0))):
        a.f(po((-1,y),(10+i*2,y+2),(13+i*2,y+11),(-1,y+11)),'fur',t); a.f(po((49,y-3),(38-i*2,y),(35-i*2,y+11),(49,y+11)),'fur',t); a.f(po((-1,y),(10+i*2,y+2),(10+i*2,y+3),(-1,y+1)),'fur',4 if i<2 else 3); a.f(po((49,y-3),(38-i*2,y),(38-i*2,y+1),(49,y-2)),'fur',4 if i<2 else 3)
    a.f(cv(1,(42,19),(42,2)),'iron',1); a.f(cv(1,(42,3),(27,8)),'iron',1); a.f(cv(1,(28,8),(28,17)),'iron',0); a.f(re(26,17,31,20),'iron',2); a.f(cv(1,(46,18),(42,4)),'iron',1)
    a.f(re(0,60,48,70),'brown',0); a.dots(a.rand(34,0,46,48,70),'fur',3); a.p(el(5,63,4,3),'stone',d=1,b=-.3); a.p(el(43,64,5,4),'stone',d=1,b=-.3)
@scene(16)
def _(a):  # the arena, lamps lit, the front rows wisely empty
    a.sky(0,1,2,3,y1=26); a.f(re(0,14,48,40),'dark',0)
    for j,y in enumerate((14,20,26)):
        a.f(re(0,y,48,y+1),'brown',2-j//2)
        for i in range(-1,16): x=i*4+(j%2)*2; a.f(el(x,y-2,1.4),'dark',3-j%2); a.f(re(x-1,y-1,x+2,y),('red','teal','fur','purple')[(i*3+j)%4],1)
    for x in (5,24,43): a.f(re(x,4,x+1,20),'iron',2); a.f(el(x+.5,4,3.4),'fire',2); a.f(el(x+.5,4,2.2),'fire',4)
    a.p(re(-1,32,49,41),'red',d=1,b=-.5); a.f(re(0,32,48,34),'gold',2)
    for x in range(3,48,10): a.p(cog(x,37,3,8,10,1,1),'gold',d=1,b=-.3)
    a.sky(('fur',3),('fur',2),('fur',1),y0=41,mask=re(0,41,48,70)); a.dots(a.rand(40,0,42,48,68),'fur',4); a.f(cv(1,(4,50),(20,46),(46,52)),'fur',1)
@scene(19)
def _(a):  # off the harbour mouth, in a swell, one lighthouse awake
    a.sky(0,1,2,3,4,y1=44); a.stars(16,y1=26);
    m=po((39,13),(-2,1),(-2,15)); yy,xx=np.mgrid[0:70,0:48]; a.f(m&((xx+yy)%2==0),'gold',4)
    a.p(po((36,44),(37.6,16),(43.4,16),(45,44)),'white',d=1,b=-.2); a.f(re(37,22,44,26),'red',2); a.f(re(36,32,45,36),'red',2); a.f(re(37,10,44,16),'gold',4); a.f(po((36,10),(40.5,5),(45,10)),'red',1); a.f(re(36,16,45,17),'iron',1); a.f(re(39,11,42,15),'white',4)
    a.f(po((30,46),(34,40),(48,38),(48,48)),'stone',1); a.f(po((30,46),(34,40),(48,38),(48,40),(35,42)),'stone',2)
    for y,t in ((42,0),(47,1),(53,1)): a.hills(y,'water',t,1.4,.45,y,rim=2 if y<50 else 3)
@scene(20)
def _(a):  # a tree of stovepipes, long after bedtime
    a.sky(0,0,1,2,y1=60); a.stars(30,y1=44); a.disc(34,13,9,halo=1); a.f(el(31,10,1.6),'bone',2); a.f(el(37,16,1.1),'bone',2)
    for p,w in ((((6,72),(8,40),(3,14)),7),(((8,44),(18,30),(15,6)),4),(((5,30),(-2,20),(-4,8)),4),(((47,72),(45,46),(49,26)),6),(((45,50),(37,40),(40,30)),3)): pipe(a,*p,w=w,mat='iron',b=-.7)
    for x0,y0,x1,y1 in ((3,44,12,47),(1,24,8,27),(13,17,19,19),(41,54,50,57),(37,36,42,38)): a.p(re(x0,y0,x1,y1),'copper',d=1,b=-.5)
    for x,y in ((3,10),(15,3),(40,27)): a.cloud(x,y,9,mat='stone',t=2,lo=1)
    a.dots([(20,24),(23,40),(28,35),(12,34),(30,50),(43,43)],'fire',3); a.dots([(21,25),(44,42),(27,48)],'fire',2)
@scene(22)
def _(a):  # the village it left: everybody is awake now
    a.sky(1,2,3,4,('fire',3),y1=54); a.cloud(10,8,20,t=2,lo=1); a.cloud(38,18,24,t=2,lo=1); a.cloud(8,28,18,t=3,lo=2)
    a.hills(46,'air',1,3,.13,1.)
    for x,y,w,t in ((-2,52,8,'dark'),(8,55,7,'dark'),(16,53,6,'dark'),(25,56,7,'dark'),(33,53,7,'dark'),(41,55,8,'dark')):
        a.f(re(x,y,x+w,70),t,1); a.f(po((x-1,y),(x+w/2,y-5),(x+w+1,y)),t,0); a.f(re(x+2,y+3,x+4,y+5),'gold',3); 
        if x%2==0: a.f(re(x+w-3,y+3,x+w-2,y+5),'gold',4)
    a.f(re(0,63,48,70),'dark',0)
