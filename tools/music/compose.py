"""
"The Jester's Gambit": one original theme in two arrangements, for the menus and for the table (D-063).

Both are 36 bars at 96 BPM with a triplet lilt = exactly 90 s, with the same chords at the same time, so the
game can fade from one to the other on the beat (apps/web/src/fx/audio.ts).

  menu   music-loop.mp3   a tavern band: plucked bass, hand drums, harp, clarinet and flute, strings
  game   music-game.mp3   the same tune at the card table: soft strings, harp, a quiet tick, a few notes of the
                          theme on glockenspiel and low clarinet. It keeps out of the way of the card sounds.

The instruments are recordings from the VSCO 2 Community Edition (Versilian Studios, CC0 / public domain),
downloaded on first use into tools/music/.samples (not in the repo). Needs numpy, scipy and ffmpeg.

    python3 tools/music/compose.py            # writes both MP3s into apps/web/public/sounds
    python3 tools/music/compose.py --wav DIR  # also keeps WAV files

Each MP3 has 0.5 s of the loop's end before it and 0.5 s of its start after it, so the player can loop
between 0.5 s and 90.5 s without a gap, whatever the decoder's start delay is.
"""
import argparse, os, re, subprocess, tempfile, urllib.parse, urllib.request, wave
import warnings
import numpy as np
from scipy.io import wavfile
from scipy.signal import butter, fftconvolve, resample_poly, sosfilt

SR, BPM, BARS, PAD = 44100, 96, 36, 0.5
BEAT = 60/BPM
N = int(round(BARS*4*BEAT*SR))
HERE = os.path.dirname(os.path.abspath(__file__))
CACHE = os.path.join(HERE, '.samples')
URL = 'https://raw.githubusercontent.com/sgossner/VSCO-2-CE/master/'
rng = np.random.default_rng(12)
warnings.filterwarnings('ignore', category=wavfile.WavFileWarning)

# ---- samples --------------------------------------------------------------------------------
# instrument: (folder, file pattern with {n}, notes as named in the files: an octave below where they sound, but for the harp)
INST = {
    'harp': ('Strings/Harp', 'KSHarp_{n}_mf.wav', 'A2 A4 A6 B3 B5 C3 C5 D2 D4 D6 E3 E5 F2 F4 F6 G3 G5'),
    'flute': ('Woodwinds/Flute/susvib', 'LDFlute_susvib_{n}_v1_1.wav', 'A3 A4 A5 C3 C4 C5 C6 E3 E4 E5'),
    'clar': ('Woodwinds/Clarinet/susLong', 'DCClar_susLong_{n}_v2_rr1_sum.wav', 'A#2 A#3 A#4 D2 D3 D4 D5 F2'),
    'bass': ('Strings/Solo Contrabass/Pizz', 'BKCtbss_Pizz_{n}_v1_rr1.wav', 'A#0 A1 B2 C#2 C1 D1 E0 E1 E2 F#0 F#1 G#1'),
    'violins': ('Strings/Violin Section/susVib', 'VlnEns_susVib_{n}_v1.wav', 'A2 A3 B2 B4 C4 D3 D5 E4 F#3 G2 G4'),
    'violas': ('Strings/Viola Section/susvib', 'ViolaEns_susvib_{n}_v1_1.wav', 'A3 B2 B4 C2 C4 D2 D3 E2 E4 F3 G2 G4'),
    'celli': ('Strings/Cello Section/susvib', 'susvib_{n}_v1_1.wav', 'A2 B1 B3 C1 C3 D2 D4 E1 E3 F2 F4 G1 G3'),
    'pizz': ('Strings/Viola Section/pizz', 'ViolaEns_pizz_{n}_v1_rr1.wav', 'A3 B2 B4 C2 C4 D3 E2 E4'),
    'glock': ('Percussion/Glock', 'glock_medium_{n}.wav', 'C5 C6 C7 G4 G5 G6'),
    'marimba': ('Percussion/Marimba', 'Marimba_hit_Outrigger_{n}_loud_01.wav', 'B2 B4 C2 C4 C6 F1 F3 F5 G2 G4'),
}
HITS = {
    'drum': 'VSCO 1 Percussion/drums/other/ethnic/giant/hand/EthnicLargeHand_hit_mp_1.wav', 'drum2': 'VSCO 1 Percussion/drums/other/ethnic/giant/hand/EthnicLargeHand_hit_mp_2.wav',
    'conga': 'Percussion/Conga-HitN_v2_rr1_Sum.wav', 'quinto': 'Percussion/Quinto-HitN_v1_rr1_Sum.wav', 'tap': 'Percussion/Quinto-Tap1_v1_rr1_Sum.wav',
    'tamb': 'Percussion/Tamb1-Hit_v1_rr1_Sum.wav', 'tamb2': 'Percussion/Tamb1-Shake_v1_rr1_Sum.wav', 'tick': 'Percussion/LogDrumHi_MedM_v1_rr1_Sum.wav', 'tock': 'Percussion/LogDrumLo_MedM_v1_rr1_Sum.wav',
    'shake': "VSCO 1 Percussion/varWood/Camo's Shaker/shake1.wav", 'shake2': "VSCO 1 Percussion/varWood/Camo's Shaker/shake3.wav", 'tri': 'Percussion/Triangle3-Hit_v1_rr1_Sum.wav', 'bells': 'Percussion/BellTree_Stroke1_v1_Sum.wav',
    'swell': 'Percussion/susCymb1-cresc-Median_v1.wav',
}
# The recordings are normalised by their peak; this evens out how loud they feel.
LOUD = {'drum': 2, 'drum2': 2.2, 'conga': 2.4, 'quinto': 2.4, 'tap': 3, 'shake': 5, 'shake2': 4, 'tamb': 3.4, 'tri': 4, 'tick': 1.8, 'tock': 1.8, 'swell': 2, 'bells': 2, 'glock': 2.4, 'violins': 2.6, 'marimba': 1.6}
SEMI = dict(zip(['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'], range(12)))
def named(n): m = re.match(r'([A-G]#?)(-?\d)', n); return SEMI[m[1]]+12*(int(m[2])+1)

def load(path):
    f = os.path.join(CACHE, path.replace('/', '__'))
    if not os.path.exists(f):
        os.makedirs(CACHE, exist_ok=True); urllib.request.urlretrieve(URL+urllib.parse.quote(path), f)
    sr, x = wavfile.read(f); x = x.astype(np.float64)
    if x.ndim == 1: x = np.stack([x, x], 1)
    x = x[:, :2]/np.max(np.abs(x))
    if sr != SR: g = np.gcd(sr, SR); x = resample_poly(x, SR//g, sr//g)
    on = np.argmax(np.max(np.abs(x), 1) > .02)  # cut the silence before the note
    return x[max(0, on-80):]

BANK = {}
def bank(inst):
    if inst not in BANK: d, pat, notes = INST[inst]; up = 0 if inst == 'harp' else 12; BANK[inst] = [(named(n)+up, load(f'{d}/{pat.format(n=n)}')) for n in notes.split()]
    return BANK[inst]

# ---- the mixer ------------------------------------------------------------------------------
class Mix:
    def __init__(s): s.dry = np.zeros((N, 2)); s.wet = np.zeros((N, 2))
    def put(s, at, x, gain, pan, send):
        i = int(round(at*SR)) % N; k = np.array([np.cos((pan+1)*np.pi/4), np.sin((pan+1)*np.pi/4)])*1.3; x = x*gain*k
        while len(x):
            n = min(N-i, len(x)); s.dry[i:i+n] += x[:n]; s.wet[i:i+n] += x[:n]*send; x = x[n:]; i = 0
    def note(s, inst, bar, beat, dur, midi, gain=1., pan=0., send=.3, attack=.004, release=.12, loose=.007, lp=None):
        p, x = min(bank(inst), key=lambda q: abs(q[0]-midi)+(1.5 if q[0] > midi+7 else 0)); r = 2**((midi-p)/12)
        n = int(min(len(x)/r-2, (dur*BEAT+release)*SR)); at = np.arange(n)*r; i = at.astype(int); f = (at-i)[:, None]; y = x[i]*(1-f)+x[np.minimum(i+1, len(x)-1)]*f
        t = np.arange(n)/SR; env = np.minimum(1, t/attack)*np.clip((n/SR-t)/release, 0, 1)**1.3
        y = y*env[:, None]
        if lp: y = sosfilt(butter(2, lp, 'low', fs=SR, output='sos'), y, axis=0)
        s.put((bar*4+beat)*BEAT+rng.normal(0, loose), y, gain*LOUD.get(inst, 1)*rng.uniform(.93, 1.05), pan, send)
    def hit(s, name, bar, beat, gain, pan=0., send=.2, rate=1., length=None, loose=.004):
        x = BANK.setdefault(name, load(HITS[name]) if name not in BANK else None); at = np.arange(int(len(x)/rate)-1)*rate; y = x[at.astype(int)]
        if length: n = min(len(y), int(length*SR)); y = y[:n]*np.clip((n-np.arange(n))/(.4*n), 0, 1)[:, None]
        s.put((bar*4+beat)*BEAT+rng.normal(0, loose), y, gain*LOUD.get(name, 1)*rng.uniform(.88, 1.08), pan, send)
    def out(s, level, lp=None, air=0):
        t = np.arange(int(2.6*SR))/SR; ir = np.stack([rng.normal(size=len(t)), rng.normal(size=len(t))], 1)*np.exp(-t*2.9)[:, None]
        ir = sosfilt(butter(2, [180, 4200], 'band', fs=SR, output='sos'), ir, axis=0); ir[:int(.018*SR)] = 0; ir /= np.sqrt((ir**2).sum(0))
        wet = np.stack([fftconvolve(np.concatenate([s.wet[:, c]]*2), ir[:, c])[N:2*N] for c in (0, 1)], 1)
        y = s.dry+wet; y = np.concatenate([y, y]); y = sosfilt(butter(2, 32, 'high', fs=SR, output='sos'), y, axis=0)
        if lp: y = sosfilt(butter(1, lp, 'low', fs=SR, output='sos'), y, axis=0)
        if air: y = y+air*sosfilt(butter(1, 2200, 'high', fs=SR, output='sos'), y, axis=0)
        # a gentle bus compressor, heard as a loop
        e = np.sqrt(sosfilt(butter(1, 4, 'low', fs=SR, output='sos'), (y**2).mean(1)).clip(1e-9)); th = np.percentile(e[N:], 70); y = y*np.minimum(1, (th/e)**.35)[:, None]; y = y[N:]
        y *= level/np.sqrt((y**2).mean()); return np.tanh(y*1.05)/1.05

# ---- the tune -------------------------------------------------------------------------------
# chord: (bass note, voicing around middle C, tones for the harp)
CH = {'Dm': (38, (57, 62, 65)), 'Bb': (34, (58, 62, 65)), 'F': (41, (57, 60, 65)), 'C': (36, (55, 60, 64)), 'Gm': (43, (58, 62, 67)), 'A7': (45, (57, 61, 67)), 'C/E': (40, (55, 60, 67)),
      'Am': (45, (57, 60, 64)), 'F/A': (45, (57, 60, 65)), 'Gm7': (43, (58, 62, 65)), 'Dm/C': (36, (57, 62, 65)), 'Bbmaj7': (34, (57, 62, 65)), 'Em7b5': (40, (58, 62, 67))}
A = ['Dm', 'Bb', 'F', 'C', 'Dm', 'Gm', 'A7', 'Dm']
PROG = A+A[:6]+['A7', 'Dm']+['F', 'C/E', 'Dm', 'Am', 'Bb', 'F/A', 'Gm7', 'A7']+['Bb', 'C', 'Dm', 'Dm/C', 'Bbmaj7', 'Gm', 'Em7b5', 'A7']+['Dm', 'Bb', 'Gm', 'A7']
T, U = 2/3, 1/3
HOOK = [(0, 0, T, 69), (0, T, U, 74), (0, 1, T, 77), (0, 1+T, U, 76), (0, 2, 1, 74), (0, 3, T, 69), (0, 3+T, U, 72)]
BB = [(1, 0, T, 74), (1, T, U, 72), (1, 1, 1, 70), (1, 2, T, 65), (1, 2+T, U, 67), (1, 3, 1, 70)]
TUNE_A = HOOK+BB+[(2, 0, T, 69), (2, T, U, 72), (2, 1, T, 77), (2, 1+T, U, 79), (2, 2, 1.6, 81), (2, 3+T, U, 79),
    (3, 0, T, 79), (3, T, U, 76), (3, 1, 1, 72), (3, 2, 1, 76), (3, 3, 1, 72)]+[(b+4, *q) for b, *q in HOOK]+[
    (5, 0, T, 82), (5, T, U, 81), (5, 1, 1, 79), (5, 2, T, 74), (5, 2+T, U, 76), (5, 3, 1, 77),
    (6, 0, T, 76), (6, T, U, 74), (6, 1, T, 73), (6, 1+T, U, 76), (6, 2, 1, 69), (6, 3, T, 73), (6, 3+T, U, 76), (7, 0, 2.6, 74)]
END_2 = [(6, 0, 1, 81), (6, 1, T, 79), (6, 1+T, U, 76), (6, 2, 1, 73), (6, 3, 1, 76), (7, 0, 1, 74), (7, 1, 1, 77), (7, 2, 1.6, 81)]
TUNE_B = [(0, 0, 2, 81), (0, 2, T, 79), (0, 2+T, U, 77), (0, 3, 1, 79), (1, 0, 2, 76), (1, 2, 1, 72), (1, 3, 1, 74), (2, 0, 1+T, 77), (2, 1+T, U, 76), (2, 2, 1, 74), (2, 3, 1, 69), (3, 0, 3, 72), (3, 3, 1, 76),
    (4, 0, 1, 77), (4, 1, 1, 79), (4, 2, 1+T, 82), (4, 3+T, U, 81), (5, 0, 2, 81), (5, 2, 1, 77), (5, 3, 1, 72), (6, 0, 1, 74), (6, 1, 1, 77), (6, 2, 1, 79), (6, 3, 1, 82), (7, 0, 1+T, 81), (7, 1+T, U, 79), (7, 2, 1, 76), (7, 3, 1, 73)]
CALL = [(0, 74, 77, 81), (1, 76, 79, 84), (2, 77, 81, 86), (3, 84, 81, 77)]
REPLY = [(0, 70, 72, 74), (1, 72, 74, 76), (2, 74, 76, 77), (3, 76, 74, 72)]
SONG_C = [(4, 0, 3, 69), (4, 3, 1, 70), (5, 0, 3, 70), (5, 3, 1, 74), (6, 0, 1+T, 79), (6, 1+T, U, 77), (6, 2, 1, 76), (6, 3, 1, 74), (7, 0, 3, 73), (7, 3, T, 76), (7, 3+T, U, 79)]
TURN = HOOK+BB+[(2, 0, 1, 79), (2, 1, 1, 77), (2, 2, 1, 74), (2, 3, 1, 70), (3, 0, 2, 69), (3, 2, 1, 73), (3, 3, T, 64), (3, 3+T, U, 67)]
S_A, S_A2, S_B, S_C, S_T = 0, 8, 16, 24, 32

def play(m, inst, tune, at, up=0, **k):
    for b, bt, d, n in tune: m.note(inst, at+b, bt, d*.96, n+up, **k)
def third(n, chord):
    """The next chord tone at least a third below."""
    pcs = {v % 12 for v in CH[chord][1]}; q = n-3
    while q % 12 not in pcs: q -= 1
    return q

def menu():
    m = Mix()
    for bar, c in enumerate(PROG):
        root, v = CH[c]; nxt = CH[PROG[(bar+1) % BARS]][0]; quiet = S_C <= bar < S_C+4; fill = bar % 8 == 7
        # plucked bass: a rolling walk
        walk = [(0, 1.1, root), (1+T, .5, root+12), (2, 1, root+7), (3, .6, root+12), (3+T, .4, nxt+(1 if nxt < root else -1))]
        if quiet: walk = [(0, 1.8, root), (2, 1.8, root+7)]
        for bt, d, n in walk: m.note('bass', bar, bt, d, n if n < 57 else n-12, gain=.62, pan=-.05, send=.1, release=.1)
        # harp: triplet arpeggio
        tones = [v[0]-12 if v[0] > 57 else v[0], v[1], v[2], v[0]+12, v[1]+12, v[2]+12]
        pat = [0, 2, 3, 1, 3, 4, 2, 4, 5, 3, 2, 1]
        for i, q in enumerate(pat): m.note('harp', bar, i/3, 1.4, tones[q], gain=(.2 if i % 3 else .28)*(1.25 if bar < 8 or quiet else .9), pan=-.45+.1*(q-2), send=.35, release=.5)
        # viola plucks on the off-beats, like a strummed lute
        if not quiet:
            for bt in (1, 3) if bar < 8 else (T, 1, 2+T, 3):
                for j, n in enumerate(v): m.note('pizz', bar, bt+j*.018, .5, n, gain=.2 if bt in (1, 3) else .12, pan=.4, send=.25)
        # hand drums, shaker and tambourine
        if not quiet:
            m.hit('drum', bar, 0, .5, 0, .16); m.hit('drum2', bar, 2, .36, 0, .16); m.hit('conga', bar, 1+T, .16, -.25); m.hit('quinto', bar, 3, .15, .25); m.hit('tap', bar, 3+T, .13, .3); m.hit('drum2', bar, 2+T, .18)
            for i in range(12): m.hit('shake' if i % 3 else 'shake2', bar, i/3, .05 if i % 3 == 1 else .1 if i % 3 else .13, .5, .1, length=.16)
            if bar >= 8: [m.hit('tamb', bar, bt, .13, -.5, .25, length=.4) for bt in (1, 3)]
            if fill: [m.hit(h, bar, 2+i/3, .14+.03*i, -.3+.12*i) for i, h in enumerate(('quinto', 'quinto', 'conga', 'conga', 'drum2', 'drum2'))]
        else:
            m.hit('tick', bar, 1, .1, .3, .4); m.hit('tock', bar, 3, .1, -.3, .4); m.hit('tri', bar, 0, .05, .5, .5)
        # strings carry the second verse, the middle part and the end
        if bar >= 8:
            g = .15 if bar < S_B else .2 if bar < S_C else .17
            m.note('celli', bar, 0, 4.05, root+12 if root < 41 else root, gain=g*1.2, pan=.25, send=.45, attack=.12, release=.35)
            for n, p in zip(v, (.1, -.15, -.35)): m.note('violas', bar, 0, 4.05, n, gain=g*.8, pan=p, send=.5, attack=.16, release=.4)
    play(m, 'clar', TUNE_A, S_A, gain=.4, pan=.12, send=.32, attack=.02)
    t2 = [q for q in TUNE_A if q[0] < 6]+END_2
    play(m, 'flute', t2, S_A2, 12, gain=.3, pan=-.12, send=.4, attack=.02)
    play(m, 'clar', [(b, bt, d, third(n, PROG[S_A2+b])) for b, bt, d, n in t2], S_A2, gain=.26, pan=.22, send=.32, attack=.02)
    play(m, 'flute', TUNE_B, S_B, gain=.38, pan=-.1, send=.42, attack=.03)
    play(m, 'violins', TUNE_B, S_B, 0, gain=.15, pan=-.3, send=.5, attack=.09, release=.25)
    for b, bt, d, n in [(0, 1, 3, 60), (1, 1, 3, 55), (2, 1, 3, 57), (3, 1, 3, 64), (4, 1, 3, 65), (5, 1, 3, 60), (6, 1, 3, 58), (7, 1, 3, 61)]: m.note('celli', S_B+b, bt, d, n, gain=.22, pan=.35, send=.45, attack=.1, release=.3)
    for b, *n in CALL:
        for q, (bt, d) in zip(n, ((0, T), (T, U), (1, 1.4))): m.note('glock', S_C+b, bt, d, q+12, gain=.15, pan=.35, send=.5, release=.6); m.note('harp', S_C+b, bt, d, q, gain=.34, pan=-.2, send=.45, release=.6)
    for b, *n in REPLY:
        for q, (bt, d) in zip(n, ((2, T), (2+T, U), (3, 1))): m.note('clar', S_C+b, bt, d*.95, q, gain=.36, pan=.15, send=.35, attack=.02)
    play(m, 'clar', SONG_C, S_C, gain=.36, pan=.12, send=.35, attack=.03); play(m, 'flute', [q for q in SONG_C if q[0] >= 6], S_C, 12, gain=.24, pan=-.15, send=.45, attack=.03)
    play(m, 'clar', TURN, S_T, gain=.38, pan=.12, send=.32, attack=.02); play(m, 'flute', TURN, S_T, 12, gain=.24, pan=-.15, send=.42, attack=.02)
    for bar in (S_A2, S_B, S_C, S_T): m.hit('tri', bar, 0, .09, .4, .5)
    m.hit('bells', S_B-1, 2, .1, .3, .5); m.hit('swell', S_A2-1, 1.4, .06, 0, .3); m.hit('swell', S_T-1, 1.4, .06, 0, .3)
    return m.out(.13, air=.9)

def game():
    m = Mix()
    for bar, c in enumerate(PROG):
        root, v = CH[c]; half = bar % 2
        m.note('bass', bar, 0, 2.2, root, gain=.42, send=.22, release=.3)
        if half: m.note('bass', bar, 2+T, 1, root+7 if root < 43 else root-5, gain=.24, send=.22, release=.25)
        # slow breathing strings
        m.note('celli', bar, 0, 4.2, root+12 if root < 41 else root, gain=.16, pan=.25, send=.6, attack=.35, release=.6, lp=1900)
        for n, p in zip(v, (.15, -.15, -.4)): m.note('violas', bar, 0, 4.2, n, gain=.115, pan=p, send=.7, attack=.45, release=.7, lp=2200)
        # harp: single notes, one line per bar, mostly downward so it asks nothing of you
        up = [v[0], v[1], v[2], v[0]+12, v[2], v[1]]; line = up if half == 0 else [v[2], v[0]+12, v[1]+12, v[0]+12, v[2], v[1]]
        for i, n in enumerate(line): m.note('harp', bar, i*T, 2, n, gain=.27 if i == 0 else .19, pan=-.35+.09*i, send=.5, release=.7, lp=3600)
        # the clock on the wall
        m.hit('tick', bar, 0, .055, .35, .5, rate=.8); m.hit('tock', bar, 2, .06, -.35, .5, rate=.85)
        if bar % 4 == 0: m.hit('drum', bar, 0, .13, 0, .4, rate=.8)
    # the tune, in glimpses
    G = dict(pan=.3, send=.65, release=.8, lp=5200)
    for b, bt, d, n in HOOK[:5]: m.note('glock', S_A, bt, 1.4, n+12, gain=.085, **G); m.note('glock', S_A+4, bt, 1.4, n+12, gain=.075, **G)
    C = dict(pan=.1, send=.55, attack=.06, release=.25, lp=2600)
    play(m, 'clar', [q for q in TUNE_A if q[0] in (2, 3, 6, 7)], S_A, -12, gain=.2, **C)
    play(m, 'clar', [q for q in TUNE_A if q[0] in (0, 1, 4, 5)], S_A2, -12, gain=.24, **C)
    for b, bt, d, n in [q for q in END_2 if q[0] == 7]: m.note('glock', S_A2+b, bt, 1.4, n+12, gain=.07, **G)
    play(m, 'celli', [(b, bt, d, n) for b, bt, d, n in TUNE_B], S_B, -24, gain=.27, pan=.2, send=.6, attack=.1, release=.35, lp=1800)
    play(m, 'flute', [q for q in TUNE_B if q[0] in (3, 7)], S_B, 0, gain=.12, pan=-.25, send=.7, attack=.08, release=.3, lp=2400)
    for b, *n in CALL:
        for q, (bt, d) in zip(n, ((0, T), (T, U), (1, 2))): m.note('glock', S_C+b, bt, d, q, gain=.075, **G); m.note('marimba', S_C+b, bt, d, q-12, gain=.12, pan=.2, send=.5, lp=2200)
    play(m, 'clar', SONG_C, S_C, -12, gain=.24, **C)
    play(m, 'clar', [q for q in TURN if q[0] >= 2], S_T, -12, gain=.2, **C)
    for b, bt, d, n in HOOK[:5]: m.note('glock', S_T, bt, 1.4, n+12, gain=.075, **G)
    return m.out(.1, lp=9000, air=.8)

def save(y, name, wav=None):
    p = int(PAD*SR); z = np.concatenate([y[-p:], y, y[:p]]); z = z/max(1, np.abs(z).max()/.97); data = (z*32767).astype('<i2')
    f = os.path.join(wav or tempfile.mkdtemp(), name+'.wav')
    with wave.open(f, 'wb') as w: w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR); w.writeframes(data.tobytes())
    out = os.path.join(HERE, '..', '..', 'apps', 'web', 'public', 'sounds', name+'.mp3'); subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-i', f, '-b:a', '112k', out], check=True); print(name, os.path.getsize(out)//1024, 'KB')

if __name__ == '__main__':
    ap = argparse.ArgumentParser(); ap.add_argument('--wav'); a = ap.parse_args()
    save(menu(), 'music-loop', a.wav); save(game(), 'music-game', a.wav)
