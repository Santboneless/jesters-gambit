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
# parchment edge 24x24 for border-image (slice 8)
N=24; g=[['.']*N for _ in range(N)]
for y in range(N):
    for x in range(N):
        d=min(x,y,N-1-x,N-1-y)
        if d==0: c='E' if rnd.random()<0.55 else '.'
        elif d==1: c='E' if rnd.random()<0.85 else 'e'
        elif d<=3: c='e' if rnd.random()<0.8 else 'P'
        else: c='P'
        g[y][x]=c
edge=svg([''.join(r) for r in g],{'E':'#5a3c22','e':'#c9a96e','P':'#ecdcb3'})
# speckles 48x48
g=[['.']*48 for _ in range(48)]
for _ in range(60):
    g[rnd.randrange(48)][rnd.randrange(48)]=rnd.choice('pq')
speck=svg([''.join(r) for r in g],{'p':'#e0cc9c','q':'#d6bf8a'})
# stars 64x64
g=[['.']*64 for _ in range(64)]
for _ in range(16):
    g[rnd.randrange(64)][rnd.randrange(64)]=rnd.choice('aab')
stars=svg([''.join(r) for r in g],{'a':'#5b6290','b':'#c9cff0'})
# battlements tile 16x12: merlon 8 wide + gap 8, bricks
bt=[
"KKKKKKKK........",
"K122223K........",
"K221232K........",
"KmmmmmmK........",
"K232122KKKKKKKKK",
"KKKKKKKK1222m123",
"122m2231mmmmmmmm",
"mmmmmmmm23m21222",
"2m212223mmmmmmmm",
"mmmmmmmm122m2312",
"KKKKKKKKKKKKKKKK",
"dddddddddddddddd",
]
batt=svg(bt,{'K':'#1d1622','1':'#9a97a8','2':'#7d7a8e','3':'#625f74','m':'#3a3848','d':'#2b2235'})
open(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'apps', 'web', 'src', 'art', 'textures.css'),'w').write(f""":root {{
  --tex-parchment-edge: {edge};
  --tex-speckle: {speck};
  --tex-stars: {stars};
  --tex-battlements: {batt};
}}
""")
print('textures.css written')
