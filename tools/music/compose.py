"""
(Until D-210 this was the music of the Old Kingdom; now layers.py is, which plays the same tune in 7/4. The files it writes are not
in the repository any more. It stays because the Clockwork Court's bands are made from its bars.)

"Tavern of Tricks": the game's music, two original 90-second loops made from the same tune (D-066).

  music-loop.mp3   the menu: a laid-back, slightly woozy card-table groove (swung beat, walking bass,
                   electric-piano stabs, a warbling synth lead, a lute-like pluck)
  music-game.mp3   at the table: the same bars and chords with room to think (soft pads, harp arpeggio,
                   tick-tock, a deep bass and a music box that remembers bits of the tune)

Everything is synthesised here with numpy; no samples. 96 BPM, 36 bars of 4/4 = exactly 90 s. Both tracks are
in step bar for bar, so the game can cross-fade from one to the other on the beat.

    python tools/music/compose.py             # writes both MP3s to apps/web/public/sounds (needs ffmpeg)
    python tools/music/compose.py --wav DIR   # also the plain loops as WAV

Each MP3 has 0.5 s of the loop's end before it and 0.5 s of its start after it, so the player can loop
between 0.5 s and 90.5 s without a gap whatever the MP3 decoder's start delay is.
"""
import argparse
import os
import subprocess
import tempfile
import wave

import numpy as np
from scipy.signal import butter, fftconvolve, sosfilt

SR = 44100
BPM = 96
BEAT = 60 / BPM
BAR = 4 * BEAT
BARS = 36
LOOP = BARS * BAR  # 90.0 s
N = int(round(LOOP * SR))
SWING = 0.58  # off-beat 8ths land at 0.58 of the beat instead of 0.5
PAD = 0.5  # seconds of wrap-around padding on each side of the exported file

rng = np.random.default_rng(7)


def midi_hz(m):
    return 440.0 * 2 ** ((np.asarray(m, dtype=float) - 69) / 12)


def t_of(bar, beat):
    """Seconds of a beat; off-beat 8ths swing, and 16ths (x.25, x.75) lean the same way."""
    whole = np.floor(beat)
    frac = beat - whole
    frac = np.interp(frac, [0, 0.5, 1], [0, SWING, 1])
    return (bar * 4 + whole + frac) * BEAT


def filt(x, kind, hz, order=2):
    return sosfilt(butter(order, hz, kind, fs=SR, output='sos'), x)


def loop_filt(x, kind, hz, order=2):
    """Filters a whole looping track: two copies in, the second out, so the start already "knows" the end."""
    return filt(np.concatenate([x, x]), kind, hz, order)[len(x):]


class Track:
    """A stereo loop to place notes in; what runs over the end wraps round to the start."""

    def __init__(self):
        self.l = np.zeros(N)
        self.r = np.zeros(N)

    def add(self, start_s, sig, pan=0.5, gain=1.0):
        i = int(round(start_s * SR)) % N
        idx = (i + np.arange(len(sig))) % N
        a = pan * np.pi / 2
        np.add.at(self.l, idx, sig * gain * np.cos(a) * 1.2)
        np.add.at(self.r, idx, sig * gain * np.sin(a) * 1.2)

    def filter(self, *a):
        self.l, self.r = loop_filt(self.l, *a), loop_filt(self.r, *a)
        return self

    def echo(self, beats, gain, times=2, hz=2200):
        """A soft echo that hops from side to side and gets darker."""
        l, r = self.l, self.r
        out_l, out_r = l.copy(), r.copy()
        for k in range(1, times + 1):
            l, r = loop_filt(r, 'low', hz), loop_filt(l, 'low', hz)
            n = int(round(beats * BEAT * SR))
            l, r = np.roll(l, n) * gain, np.roll(r, n) * gain
            out_l += l
            out_r += r
        self.l, self.r = out_l, out_r
        return self

    def chorus(self, ms=9, depth=2.2, hz=0.7, mix=0.5):
        t = np.arange(N)
        for ch, ph in (('l', 0), ('r', np.pi / 2)):
            x = getattr(self, ch)
            rate = round(hz * LOOP) / LOOP  # whole turns per loop: no click at the seam
            d = (ms + depth * np.sin(2 * np.pi * rate * t / SR + ph)) * SR / 1000
            setattr(self, ch, x + mix * np.interp((t - d) % N, np.arange(N + 1), np.append(x, x[0])))
        return self


# ---- harmony ------------------------------------------------------------------------------
# name: (bass root midi, electric-piano voicing)
CHORDS = {
    'Dm9': (38, [65, 69, 72, 76]),
    'Bbmaj7': (34, [62, 65, 69, 72]),
    'Gm7': (43, [62, 65, 70, 74]),
    'A7sus': (45, [62, 64, 67, 69]),
    'A7b9': (45, [61, 64, 67, 70]),
    'Fmaj7': (41, [64, 69, 72, 76]),
    'C/E': (40, [64, 67, 72, 74]),
    'Am7': (45, [64, 67, 72, 76]),
    'C7': (36, [64, 67, 70, 72]),
    'Em7b5': (40, [62, 67, 70, 74]),
}
PROG = (
    ['Dm9', 'Dm9', 'Bbmaj7', 'Bbmaj7', 'Gm7', 'Gm7', 'A7sus', 'A7b9']  # A: groove, lute only
    + ['Dm9', 'Dm9', 'Bbmaj7', 'Bbmaj7', 'Gm7', 'Gm7', 'A7sus', 'A7b9']  # B: the tune
    + ['Fmaj7', 'Fmaj7', 'C/E', 'Am7', 'Bbmaj7', 'Bbmaj7', 'Gm7', 'A7b9']  # C: lighter, drums drop out
    + ['Dm9', 'Dm9', 'Bbmaj7', 'Bbmaj7', 'Gm7', 'C7', 'Fmaj7', 'A7b9']  # A': tune again, new ending
    + ['Bbmaj7', 'Gm7', 'Em7b5', 'A7b9']  # turnaround back to the top
)
assert len(PROG) == BARS
FIFTH = {'Em7b5': 6, 'C/E': 8}  # how far the bass's second note is above its first (a fifth: 7)

# ---- melody (bar, beat, length in beats, midi note) ---------------------------------------
PHRASE_B = [
    (0, 0, 1.5, 69), (0, 1.5, 0.5, 72), (0, 2, 1, 74), (0, 3, 0.5, 72), (0, 3.5, 0.5, 69),
    (1, 0, 1, 65), (1, 1, 0.5, 67), (1, 1.5, 2.5, 69),
    (2, 0, 1.5, 74), (2, 1.5, 0.5, 72), (2, 2, 1, 69), (2, 3, 1, 77),
    (3, 0, 3, 76), (3, 3, 0.5, 74), (3, 3.5, 0.5, 72),
]
MELODY = []
MELODY += [(8 + b, bt, d, m) for b, bt, d, m in PHRASE_B]
MELODY += [
    (12, 0, 1.5, 74), (12, 1.5, 0.5, 70), (12, 2, 1, 67), (12, 3, 1, 70),
    (13, 0, 1, 74), (13, 1, 1, 77), (13, 2, 2, 76),
    (14, 0, 1, 74), (14, 1, 0.5, 76), (14, 1.5, 1.5, 69), (14, 3, 1, 67),
    (15, 0, 1, 73), (15, 1, 1, 76), (15, 2, 1.5, 79), (15, 3.5, 0.5, 76),
    # C: higher and sparser
    (16, 0, 2, 81), (16, 2, 1, 79), (16, 3, 1, 77),
    (17, 0, 1.5, 76), (17, 1.5, 0.5, 77), (17, 2, 2, 72),
    (18, 0, 1, 76), (18, 1, 1, 79), (18, 2, 2, 79),
    (19, 0, 1.5, 81), (19, 1.5, 0.5, 79), (19, 2, 2, 76),
    (20, 0, 1, 77), (20, 1, 1, 74), (20, 2, 1, 77), (20, 3, 1, 81),
    (21, 0, 3, 81), (21, 3, 1, 79),
    (22, 0, 1, 77), (22, 1, 1, 74), (22, 2, 1, 70), (22, 3, 1, 74),
    (23, 0, 2, 76), (23, 2, 1, 73), (23, 3, 1, 69),
]
MELODY += [(24 + b, bt, d, m) for b, bt, d, m in PHRASE_B]
MELODY += [
    (28, 0, 1.5, 74), (28, 1.5, 0.5, 70), (28, 2, 2, 67),
    (29, 0, 1, 70), (29, 1, 1, 72), (29, 2, 2, 76),
    (30, 0, 1.5, 77), (30, 1.5, 0.5, 76), (30, 2, 2, 72),
    (31, 0, 1, 73), (31, 1, 1, 76), (31, 2, 2, 69),
    (32, 0, 2, 74), (32, 2, 2, 72),
    (33, 0, 2, 70), (33, 2, 2, 74),
    (34, 0, 2, 70), (34, 2, 2, 67),
    (35, 0, 3, 73), (35, 3, 1, 64),
]



# ---- instruments ---------------------------------------------------------------------------
def adsr(n, a=0.005, d=0.1, s=0.6, r=0.08, length=None):
    """Envelope of n samples; the note is held for `length` seconds, then released."""
    t = np.arange(n) / SR
    held = length if length is not None else n / SR - r
    env = np.where(t < a, t / a, s + (1 - s) * np.exp(-(t - a) / max(d, 1e-4)))
    rel = np.clip(1 - (t - held) / r, 0, 1)
    return env * np.where(t > held, rel, 1)


def lead_track():
    """Monophonic warbling synth: three detuned pulse/triangle voices, glide between notes, vibrato that
    comes in late, a slow tape wow, and a filter that opens with each note."""
    freq = np.zeros(N)
    amp = np.zeros(N)
    bright = np.zeros(N)
    notes = sorted((t_of(b, bt), d * BEAT, m) for b, bt, d, m in MELODY)
    t = np.arange(N) / SR
    prev_hz = midi_hz(notes[-1][2])
    for start, dur, m in notes:
        n = int(dur * SR)
        hz = midi_hz(m)
        seg = np.full(n, hz)
        g = min(int(0.045 * SR), n)
        seg[:g] = np.geomspace(prev_hz, hz, g)
        tt = np.arange(n) / SR
        seg *= 1 + np.clip((tt - 0.25) / 0.35, 0, 1) * 0.012 * np.sin(2 * np.pi * 5.2 * tt)
        idx = (int(start * SR) + np.arange(n)) % N
        freq[idx] = seg
        amp[idx] = adsr(n, a=0.02, d=0.25, s=0.75, r=0.06, length=dur * 0.92)
        bright[idx] = np.exp(-tt / 0.22)
        prev_hz = hz
    mask = freq == 0
    freq[mask] = np.interp(np.flatnonzero(mask), np.flatnonzero(~mask), freq[~mask])
    freq *= 1 + 0.004 * np.sin(2 * np.pi * 40 / LOOP * t) + 0.002 * np.sin(2 * np.pi * 12 / LOOP * t + 1)
    out = Track()
    for cents, width, pan in ((-6, 0.32, 0.28), (6, 0.42, 0.72), (0, 0.5, 0.5)):
        ph = np.cumsum(freq * 2 ** (cents / 1200) / SR) % 1
        pulse = np.where(ph < width, 1.0, -1.0) - (2 * width - 1)
        sig = 0.5 * pulse + 0.5 * (2 * np.abs(2 * ph - 1) - 1)
        sig = loop_filt(sig, 'low', 1700) + 0.55 * bright * (loop_filt(sig, 'low', 4200) - loop_filt(sig, 'low', 1700))
        out.add(0, sig * amp, pan, 0.62)
    return out.echo(1.5, 0.2)


def answer_track():
    """When the tune comes back (bars 24-31) a soft second voice sings a third or so below it."""
    out = Track()
    for b, bt, d, m in MELODY:
        if not 24 <= b < 34 or d < 1:
            continue
        chord = {x % 12 for x in CHORDS[PROG[b]][1]}
        low = next(x for x in range(m - 3, m - 13, -1) if x % 12 in chord)
        n = int((d * BEAT + 0.3) * SR)
        t = np.arange(n) / SR
        hz = midi_hz(low)
        sig = np.sin(2 * np.pi * hz * t + 0.5 * np.sin(2 * np.pi * 5 * t)) + 0.25 * np.sin(4 * np.pi * hz * t)
        out.add(t_of(b, bt), sig * adsr(n, a=0.09, d=0.4, s=0.8, r=0.25, length=d * BEAT), 0.32, 0.5)
    return out


def bass_track():
    out = Track()
    for bar, name in enumerate(PROG):
        root = CHORDS[name][0]
        fifth = FIFTH.get(name, 7)
        nxt = CHORDS[PROG[(bar + 1) % BARS]][0]
        approach = nxt - 1 if (nxt - root) % 12 != 1 else nxt + 2
        pattern = [(0, 0.8, root), (1.5, 0.35, root + 12), (2, 0.8, root + fifth), (3, 0.4, root + 12), (3.5, 0.4, approach)]
        if bar % 4 == 1:
            pattern = [(0, 0.8, root), (1.5, 0.35, root + fifth), (2, 0.4, root + 12), (2.75, 0.2, root + 12), (3, 0.4, root + fifth), (3.5, 0.4, approach)]
        if bar % 4 == 3:  # little fill
            pattern = [(0, 0.8, root), (1, 0.4, root + (4 if 'maj' in name or name == 'A7b9' else 3)), (1.5, 0.4, root + 5), (2, 0.8, root + fifth), (3, 0.4, root + (9 if 'maj' in name else 10)), (3.5, 0.4, approach)]
        if 16 <= bar < 20:  # the light part: long notes
            pattern = [(0, 2.4, root), (3, 0.8, root + fifth)]
        for bt, d, m in pattern:
            dur = d * BEAT
            n = int((dur + 0.08) * SR)
            t = np.arange(n) / SR
            hz = midi_hz(m) * (1 - 0.03 * np.exp(-t * 60))  # fingers digging in
            ph = np.cumsum(hz / SR) % 1
            sig = 0.6 * (2 * np.abs(2 * ph - 1) - 1) + 0.2 * np.sign(np.sin(2 * np.pi * ph)) * np.exp(-t * 7) + 0.6 * np.sin(2 * np.pi * ph)
            out.add(t_of(bar, bt), np.tanh(1.5 * sig) * adsr(n, a=0.004, d=0.2, s=0.55, r=0.06, length=dur), 0.5)
    return out.filter('low', 1000, 4)


def ep_note(m, dur, vel):
    """Electric-piano-ish tone: a sine bent by another one that fades (a tine), warmer when played harder."""
    n = int((dur + 0.6) * SR)
    t = np.arange(n) / SR
    hz = midi_hz(m)
    sig = np.sin(2 * np.pi * hz * t + 1.3 * vel * np.sin(2 * np.pi * hz * t) * np.exp(-t * 3.5))
    sig += 0.3 * np.sin(4 * np.pi * hz * t) * np.exp(-t * 6) + 0.1 * np.sin(2 * np.pi * 7.1 * hz * t) * np.exp(-t * 25)
    return sig * adsr(n, a=0.003, d=0.6, s=0.35, r=0.35, length=dur) * vel


def ep_track():
    out = Track()
    for bar, name in enumerate(PROG):
        stabs = [(0, 1.3, 0.9), (1.5, 0.35, 0.55), (2.5, 1.2, 0.75)]
        if bar % 2 == 1:
            stabs = [(0.5, 1.0, 0.7), (2, 0.35, 0.5), (2.5, 1.3, 0.8)]
        if 16 <= bar < 20:
            stabs = [(0, 3.4, 0.8)]
        for bt, d, vel in stabs:
            for j, m in enumerate(CHORDS[name][1]):
                strum = 0.03 if 16 <= bar < 20 else 0.007
                out.add(t_of(bar, bt) + j * strum, ep_note(m, d * BEAT, vel * rng.uniform(0.92, 1.06)), 0.3 + 0.13 * j, 0.25)
    # The old trick: the sound wanders slowly between the two speakers.
    wob = 0.16 * np.sin(2 * np.pi * 414 / LOOP * np.arange(N) / SR)
    out.l *= 1 + wob
    out.r *= 1 - wob
    return out.filter('low', 3600).chorus()


def pluck(m, vel, length=0.9):
    """A lute-like pluck: bright harmonics that die away faster than the fundamental."""
    n = int(length * SR)
    t = np.arange(n) / SR
    hz = midi_hz(m)
    sig = np.zeros(n)
    for h in range(1, 9):
        if h * hz > SR / 2.2:
            break
        sig += (0.9 ** h) / h ** 0.6 * np.sin(2 * np.pi * h * hz * t + rng.uniform(0, 6)) * np.exp(-t * (3 + 2.2 * h))
    return sig * np.minimum(1, t / 0.002) * np.minimum(1, (n - np.arange(n)) / 400) * vel


def lute_track():
    out = Track()
    for bar, name in enumerate(PROG):
        root, v = CHORDS[name]
        tones = [root + 12, v[0], v[1], v[2], v[3], v[2], v[1], v[0]]
        if bar < 8 or 16 <= bar < 24 or bar >= 32:
            for k in range(8):  # swung 8ths
                out.add(t_of(bar, k * 0.5), pluck(tones[k], (0.22 if k % 2 == 0 else 0.15) * rng.uniform(0.9, 1.1)), 0.3 if k % 2 else 0.7)
            if bar % 4 == 3:  # a little run into the next line
                for k, m in enumerate((v[2], v[3], v[1] + 12)):
                    out.add(t_of(bar, 3.25 + k * 0.25), pluck(m, 0.13), 0.6)
        elif bar % 2 == 1:  # under the tune: two answers per line
            for bt, m in ((2.5, v[2] + 12), (3, v[3] + 12), (3.5, v[1] + 12)):
                out.add(t_of(bar, bt), pluck(m, 0.11), 0.74)
    return out


def noise(sec):
    return rng.uniform(-1, 1, int(sec * SR))


def decay(x, rate):
    return x * np.exp(-np.arange(len(x)) / SR * rate)


def drums_track():
    out = Track()
    t = np.arange(int(0.35 * SR)) / SR
    kick = np.sin(2 * np.pi * np.cumsum(45 + 90 * np.exp(-t * 30)) / SR) * np.exp(-t * 9)
    kick[:300] += 0.25 * filt(noise(1), 'low', 3000)[:300] * np.linspace(1, 0, 300)
    t2 = np.arange(int(0.25 * SR)) / SR
    snare = decay(filt(noise(0.25), 'band', [900, 6000]), 18) * 0.7 + np.sin(2 * np.pi * 185 * t2) * np.exp(-t2 * 25) * 0.4
    brush = decay(filt(noise(0.2), 'band', [1500, 5200]), 26) * np.minimum(1, np.arange(int(0.2 * SR)) / 700)
    rim = decay(filt(noise(0.05), 'band', [1500, 5000]), 80)
    ohat = decay(filt(noise(0.3), 'high', 6500), 12)
    tamb = decay(filt(noise(0.12), 'high', 8000), 34)
    for bar in range(BARS):
        light = 16 <= bar < 20
        if not light:
            for bt, g in ((0, 0.9), (2, 0.9), (2.5, 0.55)) + (((3.75, 0.35),) if bar % 4 == 1 else ()):
                out.add(t_of(bar, bt), kick, 0.5, g)
            for bt in (1, 3):
                out.add(t_of(bar, bt), snare, 0.47, 0.52)
            for bt, g in ((1.75, 0.1), (2.25, 0.07), (3.75, 0.09)):  # ghosts
                out.add(t_of(bar, bt), brush, 0.44, g * rng.uniform(1.3, 2))
            if bar % 8 == 7:  # a fill into the next part
                for k, g in enumerate((0.16, 0.22, 0.3, 0.38)):
                    out.add(t_of(bar, 3 + k * 0.25), snare, 0.35 + k * 0.1, g)
        else:
            for bt in (1, 3):
                out.add(t_of(bar, bt), rim, 0.6, 0.45)
        for k in range(8):
            bt = k * 0.5
            if bar % 2 == 1 and bt == 3.5:
                out.add(t_of(bar, bt), ohat, 0.62, 0.17)
            else:  # a new burst of noise each time, or it sounds like a machine
                out.add(t_of(bar, bt), decay(filt(noise(0.06), 'high', 7000), 70), 0.62, (0.2 if k % 2 else 0.12) * rng.uniform(0.8, 1.15))
        if 8 <= bar < 16 or 24 <= bar < 32:
            for bt in (1, 3):
                out.add(t_of(bar, bt), tamb, 0.25, 0.2)
    return out


def pad_track(gain, hz, detune=6):
    """A warm string-machine pad with slow swells, tied over when the chord stays."""
    out = Track()
    bar = 0
    while bar < BARS:
        span = 2 if bar + 1 < BARS and PROG[bar + 1] == PROG[bar] else 1
        dur = span * BAR
        n = int((dur + 1.2) * SR)
        t = np.arange(n) / SR
        env = np.clip(t / 0.9, 0, 1) * np.clip((dur + 1.2 - t) / 1.2, 0, 1)
        for j, m in enumerate(CHORDS[PROG[bar]][1]):
            for pan, cents in ((0.12, -detune), (0.88, detune)):
                ph = midi_hz(m) * 2 ** (cents / 1200) * t + rng.uniform()
                sig = 0.6 * np.sin(2 * np.pi * ph) + 0.4 * (2 * np.abs(2 * (ph % 1) - 1) - 1)
                out.add(t_of(bar, 0), sig * env * (1 + 0.1 * np.sin(2 * np.pi * (0.2 + 0.05 * j) * t)), pan, 0.07 * gain)
        bar += span
    return out.filter('low', hz)


# ---- at the table ---------------------------------------------------------------------------
def harp(m, vel, length=1.6):
    n = int(length * SR)
    t = np.arange(n) / SR
    hz = midi_hz(m)
    sig = np.zeros(n)
    for h in range(1, 7):
        if h * hz > 6000:
            break
        sig += (0.7 ** h) * np.sin(2 * np.pi * h * hz * t + rng.uniform(0, 6)) * np.exp(-t * (1.6 + 1.5 * h))
    return sig * np.minimum(1, t / 0.003) * np.minimum(1, (n - np.arange(n)) / 2000) * vel


def harp_track():
    """A rising and falling arpeggio in swung 8ths that thins out where the music box speaks."""
    out = Track()
    for bar, name in enumerate(PROG):
        root, v = CHORDS[name]
        tones = [root + 12, v[0], v[1], v[2], v[3], v[2], v[1], v[0]]
        for k in range(8):
            if (bar % 4 == 3 and k >= 6) or (8 <= bar < 32 and bar % 4 < 2 and k % 2):
                continue
            out.add(t_of(bar, k * 0.5), harp(tones[k] - (12 if v[0] > 63 and k else 0), (0.16 if k == 0 else 0.1) * rng.uniform(0.9, 1.1)), 0.3 + 0.4 * k / 7)
    return out


def deep_track():
    out = Track()
    for bar, name in enumerate(PROG):
        root = CHORDS[name][0]
        hits = [(0, 2.4, root)] + ([(3, 0.45, root + FIFTH.get(name, 7)), (3.5, 0.4, root + 12)] if bar % 2 else [(2.5, 1.2, root + FIFTH.get(name, 7))])
        for bt, d, m in hits:
            dur = d * BEAT
            n = int((dur + 0.3) * SR)
            t = np.arange(n) / SR
            ph = 2 * np.pi * midi_hz(m) * t
            sig = np.tanh(1.3 * (np.sin(ph) + 0.3 * np.sin(2 * ph) + 0.12 * np.sin(3 * ph)))
            out.add(t_of(bar, bt), sig * adsr(n, a=0.015, d=0.5, s=0.6, r=0.25, length=dur), 0.5)
    return out.filter('low', 520)


def clock_track():
    """Tick-tock on the beat, a brushed shuffle under it: the same swing as the menu, on tiptoe."""
    out = Track()
    t = np.arange(int(0.06 * SR)) / SR
    tick = np.sin(2 * np.pi * 1250 * t) * np.exp(-t * 90)
    tock = np.sin(2 * np.pi * 950 * t) * np.exp(-t * 90)
    tk = np.arange(int(0.3 * SR)) / SR
    heart = np.sin(2 * np.pi * np.cumsum(42 + 50 * np.exp(-tk * 30)) / SR) * np.exp(-tk * 11)
    for bar in range(BARS):
        for b in range(4):
            out.add(t_of(bar, b), tock if b % 2 else tick, 0.62 if b % 2 else 0.38, 0.1 if bar < 32 else 0.07)
        for k in range(8):
            out.add(t_of(bar, k * 0.5), decay(filt(noise(0.09), 'band', [5000, 9000]), 42), 0.56, 0.035 if k % 2 else 0.02)
        if bar % 8 >= 4 or bar >= 24:
            out.add(t_of(bar, 0), heart, 0.5, 0.32)
            out.add(t_of(bar, 2.5), heart, 0.5, 0.2)
    return out


def musicbox(m, dur, vel):
    n = int((dur + 1.4) * SR)
    t = np.arange(n) / SR
    hz = midi_hz(m)
    sig = (np.sin(2 * np.pi * hz * t) * np.exp(-t * 1.6) + 0.25 * np.sin(6 * np.pi * hz * t) * np.exp(-t * 5)
           + 0.08 * np.sin(2 * np.pi * 5.4 * hz * t) * np.exp(-t * 12))
    return sig * np.minimum(1, t / 0.002) * np.clip((dur + 1.4 - t) / 1.0, 0, 1) * vel


def box_track():
    """The tune of the menu in glimpses: the first two bars of every four, its short notes left out."""
    out = Track()
    for b, bt, d, m in MELODY:
        if b % 4 < 2 and d >= 1 and b < 32 or b >= 34:
            out.add(t_of(b, bt), musicbox(m, d * BEAT, 0.2), 0.42)
    return out.echo(1.5, 0.3)


# ---- mixing -----------------------------------------------------------------------------------
def duck(depth, length=0.22):
    """The rest gives way a little when the bass drum hits."""
    g = np.ones(N)
    dip = 1 - depth * np.exp(-np.arange(int(length * 2 * SR)) / SR / (length / 2.2))
    for bar in range(BARS):
        if not 16 <= bar < 20:
            for bt in (0, 2, 2.5):
                idx = (int(t_of(bar, bt) * SR) + np.arange(len(dip))) % N
                g[idx] = np.minimum(g[idx], dip)
    return g


def mix(parts):
    return np.stack([sum(g * tr.l for g, tr in parts), sum(g * tr.r for g, tr in parts)])


def reverb(x, seconds, wet, fall, dark):
    """The loop is reverbed as a loop, so the tail of its end flows into its start."""
    n = int(seconds * SR)
    out = []
    for ch in x:
        ir = filt(rng.uniform(-1, 1, n) * np.exp(-np.arange(n) / SR * fall), 'low', dark)
        ir /= np.sqrt(np.sum(ir ** 2))
        send = loop_filt(ch, 'high', 220)  # no mud
        out.append(ch + wet * fftconvolve(np.concatenate([send, send]), ir)[N: 2 * N])
    return np.stack(out)


def master(x, drive, peak, low):
    x = np.stack([loop_filt(loop_filt(ch, 'low', low), 'high', 28) for ch in x])
    x /= np.sqrt(np.mean(x ** 2)) * 5
    x = np.tanh(x * drive)
    return (x * peak / np.max(np.abs(x))).T


def menu():
    give = duck(0.28)
    soft = mix([(0.30, lead_track()), (0.17, answer_track()), (0.6, ep_track()), (1.15, lute_track()), (0.5, pad_track(1.0, 1500))])
    low = mix([(0.26, bass_track()), (0.72, drums_track())])
    return master(reverb(soft * give + low, 1.6, 0.17, 4.2, 4200), 1.25, 0.89, 11000)


def table():
    x = mix([(1.7, pad_track(1.0, 1200)), (2.0, harp_track()), (1.7, box_track()), (0.22, deep_track()), (2.2, clock_track())])
    x = reverb(x, 2.4, 0.28, 2.8, 3000)
    # Make room for the sound effects: dip the range where the cards' voices live.
    x = np.stack([ch - 0.4 * loop_filt(ch, 'band', [1500, 4500]) for ch in x])
    return master(x, 1.05, 0.85, 6500)


def write_wav(path, st):
    data = (np.clip(st, -1, 1) * 32767).astype('<i2')
    with wave.open(path, 'wb') as w:
        w.setnchannels(2)
        w.setsampwidth(2)
        w.setframerate(SR)
        w.writeframes(data.tobytes())


def export(name, st, folder, wav=None):
    """Writes a loop as MP3, with a little of its end before it and of its start after it."""
    p = int(PAD * SR)
    if wav:
        write_wav(os.path.join(wav, f'{name}.wav'), st)
    out = os.path.join(folder, f'{name}.mp3')
    with tempfile.TemporaryDirectory() as d:
        tmp = os.path.join(d, 'loop.wav')
        write_wav(tmp, np.concatenate([st[-p:], st, st[:p]]))
        subprocess.run(['ffmpeg', '-hide_banner', '-loglevel', 'error', '-y', '-i', tmp, '-c:a', 'libmp3lame', '-b:a', '128k', out], check=True)
    print(f'wrote {out} ({os.path.getsize(out) // 1024} KB, loop {LOOP:.1f} s + {PAD} s padding each side)')


def main():
    ap = argparse.ArgumentParser()
    root = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
    ap.add_argument('--out', default=os.path.join(root, 'apps', 'web', 'public', 'sounds'))
    ap.add_argument('--wav', help='also write the plain loops as WAV in this folder')
    a = ap.parse_args()
    for name, make in (('music-loop', menu), ('music-game', table)):
        export(name, make(), a.out, a.wav)


if __name__ == '__main__':
    main()
