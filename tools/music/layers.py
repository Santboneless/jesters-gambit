"""
"Tavern of Tricks", remixed in layers (D-210): the music of the Old Kingdom.

The old menu theme (compose.py: two of its 4/4 bars, a held note one beat shorter, are one bar of 7/4 here) and a new tune that
answers it. Nine layers with the same 24 bars, to the sample, so the game can fade each of them in and out while the music goes on:
which ones play where stands in apps/web/src/fx/score.ts.

  keys   electric piano        pad    soft synth, hiss, crackle    bass   round synth bass
  drums  the steady drive      tune   the lead                     tick   a clock and a harp: the table
  story  music box and flute   boss   war drums, growl, horns      rage   arpeggio and strings: somebody is nearly beaten

Everything is synthesised with numpy/scipy; no samples. 24 bars of 4.45 s = 106.8 s, a whole number of samples at 44 100, 32 000 and 16 000.

    python tools/music/layers.py                 # writes music-<layer>.mp3 to apps/web/public/sounds (needs ffmpeg)
    python tools/music/layers.py keys bass       # only these
    python tools/music/layers.py --loud          # how loud every mix of score.ts is (reads the MP3s)

Each MP3 has 0.5 s of the loop's end before it and 0.5 s of its start after it, like the other bands'.
"""
import json, os, re, subprocess, sys, tempfile
import numpy as np
from scipy.signal import butter, sosfilt, sosfiltfilt
from scipy.io import wavfile
SR=44100; BAR=196245; BEAT=BAR/7; BARS=24; N=BAR*BARS; LOOP=N/SR      # 94.4 beats a minute
rng=np.random.default_rng(7)
NAMES={'C':0,'D':2,'E':4,'F':5,'G':7,'A':9,'B':11}
def m(s):
    o=int(s[-1]); a=s[1:-1]; return NAMES[s[0]]+12*(o+1)+(a.count('#')-a.count('b'))
hz=lambda n:440*2**((n-69)/12)
def at(bar,beat):                                            # lazy sixteenths: the off ones come a little late
    s=beat*4; late=.14 if abs(s-round(s))<1e-6 and round(s)%2 else 0
    return int(round(bar*BAR+(beat+late/4)*BEAT))
def new(): return np.zeros((2,N))
def put(b,i,x,g=1.,pan=0.):
    l,r=g*np.cos((pan+1)*np.pi/4)*2**.5,g*np.sin((pan+1)*np.pi/4)*2**.5
    idx=(i+np.arange(len(x)))%N; np.add.at(b[0],idx,x*l); np.add.at(b[1],idx,x*r)
def filt(x,f,kind='low',o=2): return sosfilt(butter(o,f,kind,fs=SR,output='sos'),x)
def ring(b,f,kind='low',o=2):                                # a filter that knows the loop has no beginning
    return np.stack([sosfilt(butter(o,f,kind,fs=SR,output='sos'),np.r_[c[-SR:],c])[SR:] for c in b])
def env(n,a,r): 
    e=np.ones(n); a=int(a*SR); r=min(int(r*SR),n); 
    if a: e[:a]=np.linspace(0,1,a)**.7
    e[n-r:]*=np.cos(np.linspace(0,np.pi/2,r))**2; return e
def room(b,sec,wet,dark=3500):
    n=int(sec*SR*1.4); t=np.arange(n)/SR; ir=rng.standard_normal((2,n))*np.exp(-6.9*t/sec); ir=np.stack([filt(filt(c,dark),180,'high') for c in ir]); ir[:,:int(.012*SR)]=0; ir/=np.sqrt((ir**2).sum(1,keepdims=True))
    return b+wet*np.fft.irfft(np.fft.rfft(b,axis=1)*np.fft.rfft(ir,N,axis=1),N,axis=1)
# ---- instruments
def epiano(n,d,v):
    k=int((d+.5)*SR); t=np.arange(k)/SR; out=0
    for c in (-4,4):
        f=hz(n+c/100); w=2*np.pi*f*t; I=(.5+1.5*v)*np.exp(-t*2.2)+.25
        out=out+np.sin(w+I*np.sin(w+.3))+.13*v*np.sin(14*w*(1 if f<300 else .5))*np.exp(-t*22)
    return out/2*np.exp(-t*(.7+f/700))*env(k,.004,.45)*v
def bass(n,d,v=1,bite=1.):
    k=int((d+.06)*SR); t=np.arange(k)/SR; f=hz(n); cut=240+900*bite*np.exp(-t*9); x=np.zeros(k)
    for h in range(1,14):
        if h*f<5000: x+=np.sin(2*np.pi*h*f*t)/h/(1+(h*f/cut)**2)
    return np.tanh(1.5*(x+.5*np.sin(2*np.pi*f*t)))*np.exp(-t*.9)*env(k,.006,.07)*v
def saws(n,d,cents,cut,a,r,tail,top=3500,vib=0):
    k=int((d+tail)*SR); t=np.arange(k)/SR; x=np.zeros(k)
    for c in cents:
        ph=2*np.pi*(hz(n+c/100)*t)+vib*np.sin(2*np.pi*4.8*t)*np.clip((t-.3)*3,0,1)*hz(n)/1000; p0=rng.uniform(0,6.28); f=hz(n)
        for h in range(1,24):
            if h*f>top: break
            x+=np.sin(h*ph+h*p0)/h/(1+(h*f/(cut(t) if callable(cut) else cut))**2)
    return x/len(cents)*env(k,a,r)
def lead(n,d,v,prev):
    k=int((d+.2)*SR); t=np.arange(k)/SR; g=(prev-n)*np.exp(-t*38) if prev else 0; vib=.16*np.sin(2*np.pi*5.1*t)*np.clip((t-.22)*3,0,1); out=0
    for c in (-7,6):
        ph=2*np.pi*np.cumsum(hz(n+g+vib+c/100))/SR; out=out+np.sin(ph)+.32*np.sin(2*ph+.4)*np.exp(-t*1.5)+.2*np.sin(3*ph)+.07*np.sin(5*ph)
    return np.tanh(out*.8)*env(k,.018,.19)*v*np.exp(-t*.35)
def box(n,d,v):
    k=int(2.4*SR); t=np.arange(k)/SR; f=hz(n); return (np.sin(2*np.pi*f*t)*np.exp(-t*2.6)+.3*np.sin(2*np.pi*3.01*f*t)*np.exp(-t*6)+.12*np.sin(2*np.pi*5.42*f*t)*np.exp(-t*14))*env(k,.002,.3)*v
def flute(n,d,v):
    k=int((d+.15)*SR); t=np.arange(k)/SR; f=hz(n); ph=2*np.pi*f*t+.9*np.sin(2*np.pi*4.6*t)*np.clip((t-.35)*2,0,1)*f/600; br=filt(filt(rng.standard_normal(k),f*3),f*.8,'high')
    return (np.sin(ph)+.18*np.sin(2*ph)+.05*np.sin(3*ph)+.07*br)*env(k,.07,.18)*v
def kick(v=1,f0=46,drop=95,dec=8):
    t=np.arange(int(.42*SR))/SR; return (np.sin(2*np.pi*(f0*t+drop/38*(1-np.exp(-38*t))))*np.exp(-t*dec)+.15*np.exp(-t*300))*v
def snare(v=1,d=15):
    t=np.arange(int(.35*SR))/SR; x=filt(filt(rng.standard_normal(len(t)),5200),700,'high'); return (.75*x*np.exp(-t*d)+.5*np.sin(2*np.pi*(178*t+2*(1-np.exp(-50*t))))*np.exp(-t*20))*v
def hat(v=1,d=55): t=np.arange(int(.22*SR))/SR; return filt(filt(rng.standard_normal(len(t)),9000),5200,'high')*np.exp(-t*d)*v
def rim(v=1,f=820): t=np.arange(int(.09*SR))/SR; return (np.sin(2*np.pi*f*t)+.5*np.sin(2*np.pi*f*1.52*t))*np.exp(-t*70)*v
def drum(v=1,f=62): 
    t=np.arange(int(.9*SR))/SR; x=filt(rng.standard_normal(len(t)),900); return np.tanh(1.6*(np.sin(2*np.pi*(f*t+1.1*(1-np.exp(-24*t))))*np.exp(-t*5.2)+.5*x*np.exp(-t*26)))*v
FIFTH=lambda c:{'Em7':6,'A7':8,'CE':8}.get(c,7)          # the chords that bend their fifth
SEV=lambda c:1 if c in('Bb7','F9','Eb7','Eb9') else 2   # how far under the octave the seventh is
# ---- harmony: bass note and a smooth hand on the electric piano
H=dict(Dm9=('D2','F3 A3 C4 E4'),Bb7=('Bb1','F3 A3 C4 D4'),Gm9=('G1','F3 A3 Bb3 D4'),A7=('A1','G3 C#4 F4 A4'),F9=('F1','E3 A3 C4 G4'),Eb7=('Eb2','G3 Bb3 D4 F4'),C13=('C2','E3 Bb3 D4 A4'),Em7=('E2','G3 Bb3 D4 E4'),A7b=('A1','G3 Bb3 C#4 E4'),D7=('D2','F#3 C4 Eb4 A4'),Am7=('A1','G3 C4 E4 G4'),Eb9=('Eb2','G3 Bb3 D4 F4'),A7s=('A1','G3 A3 D4 E4'),Dm7=('D2','F3 A3 C4 D4'),CE=('E2','G3 C4 D4 E4'))
# One bar here is two of the old ones (8 beats, a held note one beat shorter); "a/b" changes the chord on the fifth beat, as it did there.
CHORDS='Dm9/Dm7 Bb7 Gm9 A7s/A7b Dm9 F9 Eb7 A7 F9 CE/Am7 Bb7 Gm9/A7b Dm9/Dm7 Bb7 Gm9/C13 F9/A7b Bb7 Am7 Gm9 F9 Eb9 Dm9 Em7 A7'.split()
def chord(i,beat=0): c=CHORDS[i%BARS].split('/')[-1 if beat>=4 else 0]; return c,m(H[c][0]),[m(x) for x in H[c][1].split()]
OLD={*range(4),*range(8,16)}                                 # the bars that sing the old theme
T="""0 A4 1.5|1.5 C5 .5|2 D5 1|3 C5 .5|3.5 A4 .5|4 F4 1|5 G4 .5|5.5 A4 1.5
0 D5 1.5|1.5 C5 .5|2 A4 1|3 F5 1|4 E5 2|6 D5 .5|6.5 C5 .5
0 D5 1.5|1.5 Bb4 .5|2 G4 1|3 Bb4 1|4 D5 1|5 F5 1|6 E5 1
0 D5 1|1 E5 .5|1.5 A4 1.5|3 G4 1|4 C#5 1|5 E5 1|6 G5 .5|6.5 E5 .5
.5 A4 .5|1 D5 1|2 E5 .5|2.5 F5 1|3.5 G5 .5|4 A5 1.5|5.5 G5 .5|6 F5 1
0 E5 1.5|2 C5 .5|2.5 G5 2|5 F5 .5|5.5 E5 .5|6 C5 1
0 D5 1|1.5 Bb4 .5|2 G4 .5|2.5 D5 1.5|4.5 F5 .5|5 Eb5 1|6 D5 1
0 C#5 3|5 A4 .5|5.5 Bb4 .5|6 C#5 1
0 A5 2|2 G5 1|3 F5 1|4 E5 1.5|5.5 F5 .5|6 C5 1
0 E5 1|1 G5 1|2 G5 2|4 A5 1.5|5.5 G5 .5|6 E5 1
0 F5 1|1 D5 1|2 F5 1|3 A5 1|4 A5 2|6 G5 1
0 F5 1|1 D5 1|2 Bb4 1|3 D5 1|4 E5 1|5 C#5 1|6 A4 1
0 A4 1.5|1.5 C5 .5|2 D5 1|3 C5 .5|3.5 A4 .5|4 F4 1|5 G4 .5|5.5 A4 1.5
0 D5 1.5|1.5 C5 .5|2 A4 1|3 F5 1|4 E5 2|6 D5 .5|6.5 C5 .5
0 D5 1.5|1.5 Bb4 .5|2 G4 2|4 Bb4 1|5 C5 1|6 E5 1
0 F5 1.5|1.5 E5 .5|2 C5 2|4 C#5 1|5 E5 1|6 A4 1




0 G4 2|2.5 Bb4 .5|3 D5 .5|3.5 F5 3
0 E5 2|2.5 C5 .5|3 A4 .5|3.5 D5 3
.5 G4 .5|1 Bb4 .5|1.5 D5 .5|2 G5 2|4.5 F5 .5|5 E5 1|6 D5 1
0 C#5 1|1.5 E5 .5|2 F5 .5|2.5 E5 4""".split('\n')
TUNE=[[(float(a),m(b),float(c)) for a,b,c in (x.split() for x in l.split('|') if x.strip())] for l in T]; assert len(TUNE)==BARS
S=BEAT/SR
def keys():
    b=new()
    for i in range(BARS):
        pat=[(0,2.3,.8),(2.5,1.2,.5),(4,1.9,.68)]+([(6.5,.5,.5)] if i%2 else [(6,.45,.34)])
        for beat,d,v in pat:
            notes=chord(i+1)[2] if beat==6.5 else chord(i,beat)[2]
            for j,n in enumerate(notes): put(b,at(i,beat)+j*int(rng.uniform(150,420)),epiano(n,d*S,v*rng.uniform(.88,1.05)),.5,(j-1.5)*.16)
    t=np.arange(N)/SR; tr=.16*np.sin(2*np.pi*round(4.2*LOOP)/LOOP*t); b[0]*=1+tr; b[1]*=1-tr
    return room(b+.7*ring(b,1300,'high',1),1.1,.2)
def pad():
    b=new()
    for i in range(BARS):
      for x,d in ([(0,4),(4,3)] if '/' in CHORDS[i] else [(0,7)]):
        for j,n in enumerate(chord(i,x)[2]): put(b,at(i,x)-int(.12*SR),saws(n,d*S,(-9,1,8),620,.7,.9,.5,2400),.22,(j-1.5)*.45)
    dust=ring(rng.standard_normal((2,N)),2600)*.004; cr=new()
    for _ in range(int(LOOP*5)): put(cr,int(rng.integers(N)),rng.standard_normal(30)*np.hanning(30),.05*rng.random()**2,rng.uniform(-.7,.7))
    return ring(room(b,2.4,.5,2500),210,'high')+dust+ring(cr,5000)
def bassline():
    b=new()
    for i in range(BARS):
        c,r,_=chord(i); c2,r2,_=chord(i,4); nx=chord(i+1)[1]; f=r+FIFTH(c); f2=r2+FIFTH(c2); up=r2+12; third=4 if c2 in('Bb7','F9','Eb7','Eb9','C13','A7','A7b','D7') else 3
        line=[(0,1.1,r,1),(1.5,.4,r+12,.62),(2,.45,r,.8),(2.5,.9,f,.8),(4,.9,r2,.95),(5,.45,up-SEV(c2),.7),(5.5,.4,f2,.66),(6,.45,r2+third,.7),(6.5,.42,nx+(1 if nx<=r2 else -1),.74)]
        for beat,d,n,v in line: put(b,at(i,beat),bass(n,d*S,v))
    return b
def drums():
    b=new()
    for i in range(BARS):
        thin=16<=i<20
        for x,v in ((0,1),(2,.85),(2.75,.4),(4,.95),(5,.7),(5.5,.45 if i%2 else 0)):
            if v and not(thin and x in(2.75,5,5.5)): put(b,at(i,x),kick(v),.95)
        for x,v in ((1,.8),(3,.8),(6,.9),(6.75,.25 if i%4==3 else 0),(3.75,.16),(4.75,.14)):
            if v: put(b,at(i,x),snare(v*(.5 if thin else 1)),.5,.06)
        for e in range(14): put(b,at(i,e/2),hat((.5 if e%2==0 else .75)*rng.uniform(.85,1.1),22 if e in(5,11) else 60),.3,.28)
        for q in (1,7,13,19,25): put(b,at(i,q/4),hat(.25*rng.uniform(.7,1.1),80),.3,.28)
        if i%8==7:
            for k,x in enumerate((5,5.25,5.5,5.75,6.25,6.5)): put(b,at(i,x),snare(.25+.09*k),.5,-.2+.08*k)
    return room(ring(b,9000),.45,.1)
def tune():
    b=new(); p=None
    for i,l in enumerate(TUNE):
        for beat,n,d in l: put(b,at(i,beat)+int(rng.uniform(0,260)),lead(n,d*S*.96,.8,p),.4,-.12); p=n
        if not l: p=None
        if 12<=i<16:
            for beat,n,d in l:
                if d>=1:
                    own={x%12 for x in chord(i,beat)[2]}; low=next(x for x in range(n-3,n-13,-1) if x%12 in own); put(b,at(i,beat),flute(low,d*S,.5),.45,.35)
    e=sum(np.roll(b[::-1],int(BEAT*1.5*k),axis=1)*.24**k for k in (1,2)); return room(ring(b+e,3600),1.6,.25)
def tick():                                                   # the table: a clock that counts in seven, and a harp that thinks
    b=new(); harp=new()
    for i in range(BARS):
        for e in range(7): put(b,at(i,e),rim(.5 if e in(0,4) else .28,640 if e%2 else 760),.3,.35 if e%2 else -.35)
        for e in (1,3,6): put(b,at(i,e+.5),filt(hat(.5,30),6500),.28,.1)
        pat=[0,2,4,3,5,3] if i%2==0 else [5,4,2,3,1,2]
        hum=i in (0,1,10,12,13)                               # the harp remembers bits of the old theme
        if hum:
            for beat,n,d in TUNE[i]: put(harp,at(i,beat),box(n,1,.75 if d>=1 else .5),.4,.1)
        for k,x in enumerate((.5,1.5,2.5,4.5,5,6)): 
            h=chord(i,x)[2]; up=h+[h[1]+12,h[2]+12]
            if (i*5+k)%4!=3 and not hum: put(harp,at(i,x),box(up[pat[k]],1,.5),.34,-.4+.16*k)
    return room(b,.7,.2)+room(ring(harp,3000),1.9,.4)
def story():                                                  # the book: a music box with the tune, a flute that answers it
    b=new(); fl=new()
    for i,l in enumerate(TUNE):
        for beat,n,d in l:
            if i<8 or i>=20: put(b,at(i,beat),box(n+12,d,.75 if d>=1 else .45),.5,-.2)
            elif d>=.5: put(fl,at(i,beat),flute(n,d*S,.6),.42,.22)
        for k,x in enumerate((0,1,2,3,4,5,6)):
            h=chord(i,x)[2]; up=h+[h[0]+12]; put(b,at(i,x),box(up[[0,2,3,4,1,3,2][k]]+12,1,.3),.4,.3)
        if 16<=i<20: 
            for beat,n in ((.5,chord(i)[2][3]),(2.5,chord(i)[2][2]),(4,chord(i)[2][3])): put(fl,at(i,beat),flute(n,1.4*S,.5),.42,.22)
    return room(b,2.2,.4)+room(fl,1.8,.4)
def boss():                                                   # 3+3+2+3+3 eighths against the steady drums
    b=new(); low=new(); br=new(); ACC=(0,3,6,8,11)
    for i in range(BARS):
        for e in range(14):
            r=chord(i,e/2)[1]
            x=saws(r+(12 if e in ACC[1:3] else 0),.42*S,(-10,9),lambda t,a=e in ACC:420+(1700 if a else 500)*np.exp(-t*12),.004,.05,.03,5000); put(low,at(i,e/2),np.tanh(2.4*x)*(1 if e in ACC else .55),.42)
        for e in ACC: put(b,at(i,e/2),drum(.95 if e in(0,8) else .6,58 if e in(0,8) else 84),.62,0 if e in(0,8) else .3)
        if i%4==3:
            for k in range(6): put(b,at(i,5.5+k/4),drum(.35+.1*k,96-5*k),.55,-.4+.15*k)
        for beat,d,v in ((0,1.3,1),(4,.35,.75),(5.5,1.2,.85)) if i%2==0 else ((0,.35,.85),(1.5,.35,.7),(4,2.6,1)):
            c,r,h=chord(i,beat)
            if i in OLD: v*=.5                                # make room: the horns have the old theme here
            for j,n in enumerate([r+12,r+12+FIFTH(c)]+h[1:3]): put(br,at(i,beat),saws(n,d*S,(-8,7),lambda t:380+2300*(1-np.exp(-t*9))*np.exp(-t*.8),.035,.16,.14,6000,.8)*v,.25,(j-1.5)*.25)
    for i in OLD:
        for beat,n,d in TUNE[i]: put(br,at(i,beat),saws(n-12,d*S*.93,(-9,0,8),lambda t:500+2100*(1-np.exp(-t*14))*np.exp(-t*.7),.03,.14,.12,6500,1.2),.62,.1)
    return ring(low,45,'high')+room(b,1.3,.3,2500)+room(br,1.5,.28)
def rage():                                                   # when the boss is nearly beaten: it all runs
    b=new(); st=new()
    for i in range(BARS):
        for q in range(28): 
            up=[x+12 for x in chord(i,q/4)[2]]; n=up[[0,1,2,3,2,1,3][q%7]]; t=np.arange(int(.2*SR))/SR; ph=2*np.pi*hz(n)*t; x=(np.sin(ph)+np.sin(3*ph)/3+np.sin(5*ph)/5)*np.exp(-t*16)*env(len(t),.002,.04); put(b,at(i,q/4),x*(1 if q%7==0 else .6),.3,.5*np.sin(q*.9))
        # strings
        for x0,d in ([(0,4),(4,3)] if '/' in CHORDS[i] else [(0,7)]):
          for j,n in enumerate(y+12 for y in chord(i,x0)[2][2:]):
            x=saws(n,d*S,(-12,0,11),1500,.5,.3,.2,5000); t=np.arange(len(x))/SR; put(st,at(i,x0),x*(.7+.3*np.sin(2*np.pi*(4*7/(BAR/SR))*t)),.16,-.5+j)
        for q in range(28): put(st,at(i,q/4),hat(.5 if q%4==0 else .28,70),.25,-.3)
    return room(ring(b,5200),1.0,.25)+room(st,1.8,.3)
# ---- tape: everything runs over the same slightly worn machine, so the layers stay in tune with each other
def tape(b,cut=9500,drive=1.1):
    t=np.arange(N)/SR; c=lambda f:round(f*LOOP)/LOOP
    d=SR*(.00125*np.sin(2*np.pi*c(.55)*t)+.0006*np.sin(2*np.pi*c(.23)*t+1)+.00003*np.sin(2*np.pi*c(6.3)*t))
    pos=(np.arange(N)+d+N)%N; i=pos.astype(int); f=pos-i
    def at4(c): a,b_,c_,e=c[(i-1)%N],c[i],c[(i+1)%N],c[(i+2)%N]; return b_+.5*f*(c_-a+f*(2*a-5*b_+4*c_-e+f*(3*(b_-c_)+e-a)))
    b=np.stack([at4(x) for x in b]); return ring(np.tanh(b*drive)/drive,cut,o=1)
ALL=dict(keys=keys,pad=pad,bass=bassline,drums=drums,tune=tune,tick=tick,story=story,boss=boss,rage=rage)
OUT=os.path.join(os.path.dirname(__file__),'../../apps/web/public/sounds')
WIDE={'keys':96,'pad':80}                                    # in stereo; kbit/s
NARROW={'bass':48,'drums':72,'tune':64,'tick':72,'story':72,'boss':72,'rage':72}
def write(name,x):
    p=SR//2; x=np.concatenate([x[:,-p:],x,x[:,:p]],1); wide=name in WIDE
    if not wide: x=x.mean(0,keepdims=True)
    with tempfile.TemporaryDirectory() as d:
        wavfile.write(d+'/x.wav',SR,(x.T*.9*32767).clip(-32767,32767).astype('i2'))
        subprocess.run(['ffmpeg','-v','error','-y','-i',d+'/x.wav','-c:a','libmp3lame','-b:a',f'{(WIDE|NARROW)[name]}k',os.path.join(OUT,f'music-{name}.mp3')],check=True)
def loud():
    src=open(os.path.join(OUT,'../../src/fx/score.ts')).read(); body=src[src.index('LAYERED'):]; body=body[:body.index('\n};')]
    for mood,mix in re.findall(r"'?([\w-]+)'?: \{([^{}]*)\}",body):
        g={k:float(v) for k,v in re.findall(r'(\w+): ([\d.]+)',mix)}; a=[]
        for k in g: a+=['-i',os.path.join(OUT,f'music-{k}.mp3')]
        f=''.join(f'[{i}]aformat=channel_layouts=stereo,volume={v}[a{i}];' for i,v in enumerate(g.values()))+''.join(f'[a{i}]' for i in range(len(g)))+f'amix=inputs={len(g)}:normalize=0,ebur128=peak=true'
        r=subprocess.run(['ffmpeg',*a,'-filter_complex',f,'-f','null','-'],capture_output=True,text=True).stderr.split('Summary')[1]
        print(f"{mood:16}",r.split('I:')[1].split()[0],'LUFS, peak',r.split('Peak:')[1].split()[0])
if __name__=='__main__':
    if '--loud' in sys.argv: loud(); sys.exit()
    for n in sys.argv[1:] or ALL:
        x=ALL[n](); x*=.11/np.sqrt((x**2).mean()); x=tape(x); write(n,x); print(n,'peak %.2f'%abs(x).max(),'seam %.4f'%abs(x[:,0]-x[:,-1]).max(),flush=True)
