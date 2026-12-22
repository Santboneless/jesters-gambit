"""Writes apps/web/src/art/textures.css: tiling textures and card-corner ornaments (32-px style, D-057)."""
import os, random, urllib.parse
def svg(grid, pal):
    h=len(grid); w=len(grid[0]); parts=[]
    for c,col in pal.items():
        d=''
        for y,r in enumerate(grid):
            x=0
            while x<w:
                if r[x]!=c: x+=1; continue
                run=1
                while x+run<w and r[x+run]==c: run+=1
                d+=f'M{x} {y}h{run}v1h-{run}z'; x+=run
        if d: parts.append(f"<path fill='{col}' d='{d}'/>")
    s=f"<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 {w} {h}' width='{w}' height='{h}' shape-rendering='crispEdges'>{''.join(parts)}</svg>"
    return 'url("data:image/svg+xml,' + urllib.parse.quote(s, safe="/:=' ") + '")'
rnd=random.Random(5)
def blank(w,h,c='.'): return [[c]*w for _ in range(h)]
def rows(g): return [''.join(r) for r in g]

# parchment edge 36x36 for border-image (slice 12, shown 24px wide: 2px per pixel): torn rim, burnt fade
N=36; g=blank(N,N)
for y in range(N):
    for x in range(N):
        d=min(x,y,N-1-x,N-1-y); r=rnd.random()
        g[y][x]=('E' if r<.5 else '.') if d==0 else ('E' if r<.8 else 'f') if d==1 else ('f' if r<.7 else 'e') if d==2 else ('e' if r<.8 else 'f') if d<5 else ('e' if r<.3 else 'p' if r<.6 else 'P') if d<7 else 'p' if r<.12 else 'P'
edge=svg(rows(g),{'E':'#5a3c22','f':'#a07f4c','e':'#c9a96e','p':'#e0cc9c','P':'#ecdcb3'})

# paper grain 96x96 (shown at 192px): short fibres and a few flecks
g=blank(96,96)
for _ in range(70):
    x,y,n,c=rnd.randrange(96),rnd.randrange(96),rnd.randrange(2,6),rnd.choice('ppq'); dy=rnd.choice((0,0,1,-1))
    for k in range(n): g[(y+(dy if k>=n//2 else 0))%96][(x+k)%96]=c
for _ in range(60): g[rnd.randrange(96)][rnd.randrange(96)]=rnd.choice('pqq')
speck=svg(rows(g),{'p':'#e5d4a8','q':'#dfcb9b'})

# felt 96x96: small tufts, lighter and darker than the cloth
g=blank(96,96)
for _ in range(210):
    x,y,c=rnd.randrange(96),rnd.randrange(96),rnd.choice('aab')
    for k in range(rnd.randrange(1,4)): g[(y+k)%96][(x+(k%2))%96]=c
felt=svg(rows(g),{'a':'#294236','b':'#385948'})

# night sky 128x128 (shown at 384px): faint stars and a few four-pointed ones
g=blank(128,128)
for _ in range(34): g[rnd.randrange(128)][rnd.randrange(128)]=rnd.choice('aab')
for _ in range(5):
    x,y=rnd.randrange(4,124),rnd.randrange(4,124); g[y][x]='c'
    for dx,dy in ((1,0),(-1,0),(0,1),(0,-1)): g[y+dy][x+dx]='b'; g[y+2*dy][x+2*dx]='a'
stars=svg(rows(g),{'a':'#5b6290','b':'#a9b1dd','c':'#f4f1ff'})

# battlements 24x18 (shown at 48x36): merlon + gap over a course of lit stone blocks
g=blank(24,18)
for y in range(18):
    for x in range(24):
        if y<8 and x>=12: continue
        if y>=16: c='K' if y==16 else 'd'
        elif y==0 or (x in(0,11) and y<8) or (y==8 and x>=12): c='K'
        else:
            row,yy=divmod(y-1,5); xx=(x+(4 if row%2 else 0))%8
            c='m' if yy==4 or xx==7 else '1' if yy==0 or xx==0 else '3' if yy==3 or xx==6 else '2'
        g[y][x]=c
batt=svg(rows(g),{'K':'#1d1622','1':'#aaa7b7','2':'#8b889b','3':'#6b687c','m':'#3a3848','d':'#2b2235'})

# card back 24x24 (shown at 48px): a diamond lattice with a small star in each diamond
g=blank(24,24)
for y in range(24):
    for x in range(24):
        a,b=(x+y)%24,(x-y)%24
        g[y][x]='l' if a==0 or b==0 else 'd' if a==1 or b==23 else '.'
for cx,cy in ((12,0),(0,12)):
    for dx,dy in ((0,0),(1,0),(-1,0),(0,1),(0,-1)): g[(cy+dy)%24][(cx+dx)%24]='s' if (dx,dy)!=(0,0) else 'c'
back=svg(rows(g),{'l':'#38496e','d':'#1b2539','s':'#4a5d88','c':'#d9b24a'})

# card-corner ornaments of the high cards, 24x24: a double rule ending in scrolls, a leaf and a gem
C=["LLLLLLLLLLLLLLLLLLLLLLL.","LMMMMMMMMMMMMMMMMMMMMD..","LMDDDDDDDDDDDDDDDDDDD...","LMD.........LMD.........","LMD..LLLL....LMD........",
   "LMD.LMMMMD....LMD.......","LMD.LMGgMMD...LMD.......","LMD.LMggMMMD..LMD.......","LMD..DMMMMMMD.LMD.......","LMD....DMMD.LLMD........",
   "LMD.....DD.LMDD.........","LMD........LD...........","LMDL.....LLD............","LMDML...LMD.............","LMD.ML.LMD..............",
   "LMD..MMMD...............","LMD...DD................","LMD.....................","LMD.....................","LMD.....................","LMD.....................","LMD.....................","LD......................","D......................."]
assert all(len(r)==24 for r in C) and len(C)==24
TIERS={'legendary':('#f4f8fc','#b9c4d0','#6a7684','#8fd8ff','#3a86c8'),'mythic':('#ffe9a0','#f0bd3c','#9a6a14','#ff8a70','#c8352a'),'divine':('#ffffff','#f1dcff','#a77fd0','#aefce0','#3fb2ff')}
tiers=''
for name,cols in TIERS.items():
    pal=dict(zip('LMDGg',cols)); fl=[r[::-1] for r in C]
    tiers+=f".pcard[data-tier='{name}'] {{\n"+''.join(f"  --tier-{k}: {svg(v,pal)};\n" for k,v in (('tl',C),('tr',fl),('bl',C[::-1]),('br',fl[::-1])))+"}\n"

open(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'apps', 'web', 'src', 'art', 'textures.css'),'w').write(f"""/* GENERATED by tools/pixel-art/textures.py */
:root {{
  --tex-parchment-edge: {edge};
  --tex-speckle: {speck};
  --tex-felt: {felt};
  --tex-stars: {stars};
  --tex-battlements: {batt};
  --tex-cardback: {back};
}}
/* Corner ornaments of the high cards (D-055), one set per tier. */
{tiers}""")
print('textures.css written')
