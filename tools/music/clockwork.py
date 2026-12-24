"""
"Tavern of Tricks" as the Clockwork Court plays it (NEW-7, D-123): the bars and chords of compose.py, so the game can fade from
one version into any other at the same spot, but played by a machine.

  music-loop-clockwork.mp3   the menus, the engine hall: a steam engine drives everything (piston, exhaust, flywheel), two gears
                             turn against each other, forge hammers fall on two and four, a spring is wound before each new
                             part. Low brass has the tune, reeds chug on the off-beats, tuned cogs run through the chords
  music-game-clockwork.mp3   at the table, the same hall at night: the engine idles, an escapement ticks, a dynamo hums, somebody
                             hammers far away, and a muted horn remembers bits of the tune

The machine keeps straight time, nothing swings. The tune is the old one with half steps where it had whole ones (C sharp to D,
G sharp to A), and the chords are plain triads: the first version was nearly pentatonic, on whistles and a hammered
dulcimer, and sounded like the Far East instead of a factory.

Everything is synthesised here with numpy; no samples.

    python tools/music/clockwork.py             # writes both MP3s to apps/web/public/sounds (needs ffmpeg)
    python tools/music/clockwork.py --wav DIR   # also the plain loops as WAV
    python tools/music/clockwork.py --parts     # how loud every instrument is (LUFS), and stops
"""
import argparse
import os

import numpy as np
from scipy.signal import lfilter

import compose as old
from compose import BAR, BARS, BEAT, FIFTH, LOOP, MELODY, N, PROG, SR, Track, adsr, decay, filt, loop_filt, midi_hz

rng = np.random.default_rng(1887)
TAU = 2 * np.pi
LIGHT = range(16, 20)  # the lighter part: the engine runs down
S = BEAT / 4  # a sixteenth


def at(bar, beat):
    return (bar * 4 + beat) * BEAT


def seconds(n):
    return np.arange(n) / SR


def hiss(sec):
    return rng.uniform(-1, 1, int(sec * SR))


# ---- the notes ------------------------------------------------------------------------------------------
# Triads instead of the old version's ninths. Root in the bass, then the chord from the bottom up.
ROOT = {name: root for name, (root, _) in old.CHORDS.items()}
TRIAD = {
    'Dm9': (62, 65, 69), 'Bbmaj7': (62, 65, 70), 'Gm7': (62, 67, 70), 'A7sus': (62, 64, 69), 'A7b9': (61, 64, 69),
    'Fmaj7': (60, 65, 69), 'C/E': (60, 64, 67), 'Am7': (60, 64, 69), 'C7': (60, 64, 70), 'Em7b5': (62, 64, 70),
}
LINE = [  # the first four bars of the tune, by way of C sharp and G sharp
    (0, 0, 1.5, 69), (0, 1.5, 0.5, 73), (0, 2, 1, 74), (0, 3, 0.5, 73), (0, 3.5, 0.5, 69),
    (1, 0, 1, 65), (1, 1, 0.5, 67), (1, 1.5, 0.5, 68), (1, 2, 2, 69),
    (2, 0, 1, 74), (2, 1, 0.5, 73), (2, 1.5, 0.5, 74), (2, 2, 1, 70), (2, 3, 1, 77),
    (3, 0, 1.5, 76), (3, 1.5, 0.5, 74), (3, 2, 1, 70), (3, 3, 0.5, 73), (3, 3.5, 0.5, 76),
]
TUNE = [(b, bt, d, m - 12) for b, bt, d, m in MELODY if not (8 <= b < 12 or 24 <= b < 28)]
TUNE += [(start + b, bt, d, m - 12) for start in (8, 24) for b, bt, d, m in LINE]
TUNE.sort()


def below(bar, m):
    """The next note of the chord under the tune: brass in close harmony."""
    tones = {x % 12 for x in TRIAD[PROG[bar]]}
    return next(x for x in range(m - 3, m - 13, -1) if x % 12 in tones)


# ---- how loud something is (ITU-R BS.1770) ----------------------------------------------------------------
def loudness(l, r):
    def k(x):
        x = lfilter([1.5308412300503478, -2.6509799951547297, 1.169079079921587], [1.0, -1.6636551132560204, 0.7125954280732254], x)
        return lfilter([1.0, -2.0, 1.0], [1.0, -1.9891696736297957, 0.9891990357870394], x)

    n = int(0.4 * SR)
    total = np.concatenate([[0], np.cumsum(k(l) ** 2 + k(r) ** 2)])
    i = np.arange(0, len(l) - n, n // 4)
    power = (total[i + n] - total[i]) / n
    power = power[power > 10 ** (-6.93)]
    if not len(power):
        return -99.0
    power = power[power > power.mean() / 10]
    return -0.691 + 10 * np.log10(power.mean())


def at_loudness(track, lufs):
    g = 10 ** ((lufs - loudness(track.l, track.r)) / 20)
    track.l *= g
    track.r *= g
    return track


# ---- what the machine is made of ----------------------------------------------------------------------------
def struck(partials, length, damp):
    """Struck iron: tones that don't belong together, the high ones gone first."""
    t = seconds(int(length * SR))
    return sum(g * np.sin(TAU * hz * t + rng.uniform(0, 6)) * np.exp(-t * damp * (0.5 + hz / 900)) for hz, g in partials) * np.minimum(1, t / 0.0008)


def piston():
    """The stroke: the weight, the rod at its end, and what shakes with it."""
    t = seconds(int(0.42 * SR))
    weight = np.sin(TAU * np.cumsum(44 + 62 * np.exp(-t * 28)) / SR) * np.exp(-t * 8)
    rod = struck([(152, 1), (233, 0.7), (377, 0.5), (613, 0.3)], 0.42, 26)
    return weight + 0.42 * rod


def chuff(vel, dark=1900):
    """Steam leaves the cylinder: a cough, not a hiss."""
    n = int(0.3 * SR)
    t = seconds(n)
    breath = filt(hiss(0.31)[:n], 'band', [170, dark]) + 0.8 * filt(hiss(0.31)[:n], 'band', [260, 520])
    return breath * np.minimum(1, t / 0.009) * (np.exp(-t * 17) + 0.12 * np.exp(-t * 6)) * vel


def tooth(hz, damp=95):
    """One tooth of a gear: iron on iron, short and dry."""
    t = seconds(int(0.07 * SR))
    f = hz * rng.uniform(0.985, 1.015)
    sig = (np.sin(TAU * f * t) + 0.6 * np.sin(TAU * f * 1.47 * t + 1) + 0.35 * np.sin(TAU * f * 2.09 * t)) * np.exp(-t * damp)
    knock = decay(filt(hiss(0.012), 'band', [900, 4200]), 380)
    sig[:len(knock)] += 0.6 * knock
    return sig


def forge(heavy):
    """A forge hammer: the block it stands on, the iron, a very short ring."""
    ring = struck([(287, 0.8), (431, 0.9), (742, 0.7), (1181, 0.5), (1893, 0.3), (2710, 0.14)], 0.5, 9 if heavy else 14)
    t = seconds(len(ring))
    block = np.sin(TAU * np.cumsum(86 + 50 * np.exp(-t * 60)) / SR) * np.exp(-t * 20)
    crack = decay(filt(hiss(0.09), 'band', [500, 3600]), 46)
    ring = 0.55 * ring + (0.9 if heavy else 0.4) * block
    ring[:len(crack)] += 0.75 * crack
    return ring


def steam(sec, low, high, shape):
    n = int(sec * SR)
    return filt(hiss(sec + 0.01)[:n], 'band', [low, high]) * shape(seconds(n) / sec)


def wound(out, bar, beat, length, gain, pitch=1.0):
    """Somebody winds the spring: the ratchet runs faster and higher until it holds."""
    clicks = 14
    for k in range(clicks):
        when = length * (1 - (1 - k / clicks) ** 1.6)
        out.add(at(bar, beat) + when * BEAT, tooth((640 + 32 * k) * pitch), 0.3 + 0.03 * k, gain * (0.6 + 0.4 * k / clicks))


def flywheel(per_bar, low, high):
    """The wheel never stops: air and a rumble that swell once with every turn."""
    turns = 0.5 + 0.5 * np.sin(TAU * per_bar * BARS * np.arange(N) / N)
    air = loop_filt(rng.uniform(-1, 1, N), 'band', [low, high]) * (0.35 + 0.65 * turns ** 2)
    out = Track()
    out.l += air * (0.7 + 0.3 * turns)
    out.r += air * (1 - 0.3 * turns)
    return out


# ---- the menu --------------------------------------------------------------------------------------------------
def engine_track():
    """Piston on one and three, a cough of steam on every beat, the heaviest on one. In the light part it only coughs."""
    out = Track()
    for bar in range(BARS):
        light = bar in LIGHT
        if not light:
            for bt, g in ((0, 1.0), (2, 0.82)) + (((3.5, 0.5),) if bar % 4 == 3 else ((2.75, 0.4),) if bar % 2 else ()):
                out.add(at(bar, bt), piston(), 0.5, g)
        for bt, g in ((0, 0.62), (1, 0.36), (2, 0.5), (3, 0.36)) + (() if light else ((1.5, 0.16), (3.5, 0.2))):
            out.add(at(bar, bt) + 0.02, chuff(g * rng.uniform(0.92, 1.08) * (0.6 if light else 1)), 0.38 if bt < 2 else 0.6)
    return out


def hammers_track():
    """Two smiths: the big hammer on two and four, the small one answers. Quiet in the light part, both together at the end."""
    out = Track()
    for bar in range(BARS):
        if bar in LIGHT or bar < 2:
            if bar % 2:
                out.add(at(bar, 3), forge(False), 0.66, 0.35)
            continue
        for bt in (1, 3):
            out.add(at(bar, bt), forge(True), 0.42, 0.9 * rng.uniform(0.93, 1.05))
        for bt, g in ((1.75, 0.3), (3.75, 0.36)) if bar % 2 else ((2.5, 0.34),):
            out.add(at(bar, bt), forge(False), 0.7, g)
        if bar % 8 == 7:
            for k in range(4):
                out.add(at(bar, 3) + k * S, forge(k == 3), 0.4 + 0.1 * k, 0.3 + 0.12 * k)
    return out


def gears_track():
    """A small gear in sixteenths and a big one with a tooth on every third of them: they meet again after three bars."""
    out = Track()
    for i in range(BARS * 16):
        bar, k = divmod(i, 16)
        soft = 0.65 if bar in LIGHT else 1
        out.add(i * S, tooth(1330 if k % 2 == 0 else 1090), 0.68, (0.3 if k % 4 == 0 else 0.17 if k % 2 == 0 else 0.11) * soft * rng.uniform(0.88, 1.1))
        if i % 3 == 0:
            out.add(i * S, tooth(505 if i % 6 else 430, 60), 0.3, 0.34 * soft * rng.uniform(0.9, 1.08))
    for bar in (7, 15, 23, 31, 35):
        wound(out, bar, 2, 2, 0.4)
    # The light part belongs to a typewriter in the office above; its bell ends the line.
    for bar in LIGHT:
        for k in (0, 1, 2, 4, 5, 7, 8, 10, 11, 12, 14) if bar < 19 else (0, 1, 2, 4, 5, 6, 8):
            out.add(at(bar, k / 4) + rng.uniform(0, 0.012), tooth(1720 * rng.uniform(0.9, 1.1), 170), 0.75, 0.22 * rng.uniform(0.7, 1.1))
    out.add(at(19, 2.5), struck([(2093, 1), (4310, 0.3)], 0.9, 1.1), 0.78, 0.13)
    return out


def valves_track():
    """Steam at the seams: a valve opens as each new part begins, and a whistle calls the next shift."""
    out = Track()
    for bar in (0, 8, 16, 24, 32):
        out.add(at(bar, 0), steam(1.3, 500, 3600, lambda x: np.minimum(1, x / 0.03) * np.exp(-x * 4.5)), 0.66, 0.6)
        out.add(at(bar, 0) - 0.5, steam(0.5, 500, 3000, lambda x: x ** 3), 0.4, 0.3)
    for bt, d in ((1, 0.35), (1.5, 1.2)):
        for m in TRIAD[PROG[23]]:
            n = int((d * BEAT + 0.12) * SR)
            t = seconds(n)
            hz = midi_hz(m) * (1 - 0.03 * np.exp(-t / 0.03))
            tone = np.sin(TAU * np.cumsum(hz) / SR) + 0.3 * np.sin(2 * TAU * np.cumsum(hz * 1.004) / SR)
            air = filt(hiss(n / SR + 0.01)[:n], 'band', [500, 1800])
            out.add(at(23, bt), (0.2 * tone + 0.16 * air) * adsr(n, a=0.03, d=0.1, s=0.9, r=0.1, length=d * BEAT), 0.72)
    return out


def tuba_track():
    """Straight eighths, short, as a pump would play them: root, fifth, and a half step into the next bar."""
    out = Track()
    for bar, name in enumerate(PROG):
        root, fifth = ROOT[name], FIFTH.get(name, 7)
        following = ROOT[PROG[(bar + 1) % BARS]]
        push = following - 1 if (following - root) % 12 != 1 else following + 1
        line = [(0, 0.55, root), (1, 0.3, root + 12), (2, 0.55, root + fifth), (3, 0.3, root + 12), (3.5, 0.35, push)]
        if bar % 4 == 3:
            line = [(0, 0.55, root), (0.5, 0.3, root), (1, 0.3, root + fifth), (1.5, 0.3, root + fifth), (2, 0.35, root + 12), (2.5, 0.3, root + 11), (3, 0.35, root + 12), (3.5, 0.35, push)]
        if bar in LIGHT:
            line = [(0, 1.6, root), (2, 1.6, root + fifth)]
        for bt, d, m in line:
            dur = d * BEAT
            n = int((dur + 0.08) * SR)
            t = seconds(n)
            ph = TAU * midi_hz(m) * t
            blown = np.minimum(1, t / 0.012) * (0.5 + 0.5 * np.exp(-t / 0.09)) * np.clip(1 - (t - dur) / 0.06, 0, 1)
            sig = np.sin(ph + 2.2 * blown * np.sin(ph)) + 0.5 * np.sin(2 * ph) * blown + 0.45 * np.sin(ph)
            out.add(at(bar, bt), sig * blown, 0.5)
    return out.filter('low', 1100)


def reed(m, dur, vel):
    n = int((dur + 0.05) * SR)
    t = seconds(n)
    sig = np.zeros(n)
    for cents in (-6, 6):
        ph = (midi_hz(m) * 2 ** (cents / 1200) * t + rng.uniform()) % 1
        sig += (2 * ph - 1) * 0.6 + np.where(ph < 0.5, 0.35, -0.35)
    return sig * adsr(n, a=0.006, d=0.06, s=0.55, r=0.035, length=dur) * vel


def chug_track():
    """Low reeds on every off-beat, short and even, an octave under the old chords."""
    out = Track()
    for bar, name in enumerate(PROG):
        hits = [(0.5, 0.2, 0.8), (1.5, 0.2, 1.0), (2.5, 0.2, 0.8), (3.5, 0.2, 1.0)]
        if bar % 4 == 1:
            hits += [(3.75, 0.12, 0.6)]
        if bar in LIGHT:
            hits = [(0, 1.9, 0.5), (2, 1.9, 0.45)]
        for bt, d, vel in hits:
            for j, m in enumerate(TRIAD[name]):
                out.add(at(bar, bt), reed(m - 12, d * BEAT, vel), 0.25 + 0.2 * j)
                out.add(at(bar, bt), reed(m, d * BEAT, 0.45 * vel), 0.75 - 0.2 * j)
    return out.filter('low', 1500).filter('high', 130)


def horn(m, dur, vel=1.0, mute=1.0):
    """Low brass: brighter the harder it is blown, no vibrato, a hard start and a clean end."""
    n = int((dur + 0.12) * SR)
    t = seconds(n)
    blown = np.minimum(1, t / 0.024) * (0.66 + 0.34 * np.exp(-t / 0.14)) * np.clip(1 - (t - dur) / 0.085, 0, 1)
    sig = np.zeros(n)
    for cents in (-3, 4):
        ph = TAU * midi_hz(m) * 2 ** (cents / 1200) * t + rng.uniform(0, TAU)
        sig += 0.5 * np.sin(ph + 2.9 * mute * blown * np.sin(ph)) + 0.22 * np.sin(2 * ph + 1.8 * mute * blown * np.sin(ph))
    return sig * blown * vel


def brass_track():
    """The tune, marched: a trombone, another one in close harmony under it, and a tuba's octave when it comes back."""
    out = Track()
    for b, bt, d, m in TUNE:
        dur = d * BEAT * (0.86 if d >= 1 else 0.7)
        solo = b in LIGHT
        out.add(at(b, bt), horn(m, dur, 0.7 if solo else 1.0, 0.6 if solo else 1.0), 0.44)
        if not solo:
            out.add(at(b, bt), horn(below(b, m), dur, 0.62), 0.6)
        if 24 <= b < 32:
            out.add(at(b, bt), horn(m - 12, dur, 0.5), 0.5)
    for b in (3, 7):  # calls in the first part, where the tune is still to come
        low, mid, high = TRIAD[PROG[b]]
        for bt, d, notes in ((2, 0.3, (low, mid)), (2.5, 0.3, (low, mid)), (3, 0.8, (mid, high))):
            for m in notes:
                out.add(at(b, bt), horn(m - 12, d * BEAT, 0.8), 0.52)
    return out.filter('low', 2700)


def cog(m, vel):
    """A tuned cog: wood on iron, gone at once."""
    n = int(0.22 * SR)
    t = seconds(n)
    hz = midi_hz(m)
    sig = np.sin(TAU * hz * t) * np.exp(-t * 26) + 0.4 * np.sin(TAU * 3.9 * hz * t) * np.exp(-t * 75)
    knock = decay(filt(hiss(0.01), 'band', [700, 3000]), 420)
    sig[:len(knock)] += 0.45 * knock
    return sig * np.minimum(1, t / 0.001) * vel


def cogs_track():
    """Round and round through the chord, with the half step below its first note: never a scale, always a mechanism."""
    out = Track()
    for bar, name in enumerate(PROG):
        a, b, c = TRIAD[name]
        turn = [a, a - 1, a, b, c, b, a, a - 1, a, b, c, a + 12, c, b, a, a - 1]
        for k, m in enumerate(turn):
            if (8 <= bar < 16 or 24 <= bar < 32) and not (bar % 2 and k >= 8):
                continue
            out.add(at(bar, k / 4), cog(m, (0.3 if k % 4 == 0 else 0.19) * rng.uniform(0.92, 1.06)), 0.3 + 0.4 * (k % 8) / 7)
    return out


# ---- at the table ------------------------------------------------------------------------------------------------
def idle_track():
    """The engine at rest: a soft stroke on one, a breath on three, a big gear moving on by one tooth."""
    out = Track()
    stroke = filt(piston(), 'low', 220)
    for bar in range(BARS):
        out.add(at(bar, 0), stroke, 0.5, 0.75)
        out.add(at(bar, 0) + 0.03, chuff(0.3, 900), 0.4)
        out.add(at(bar, 2), chuff(0.2, 700), 0.6)
        if bar % 2:
            out.add(at(bar, 2.5), stroke, 0.5, 0.4)
        clunk = filt(tooth(236, 34), 'low', 900)
        for bt in (1.5, 1.75):
            out.add(at(bar, bt), clunk, 0.72, 0.3 if bt < 1.6 else 0.45)
    return out


def escapement_track():
    """Tick, tock, each with the little double beat of a real one, and a fine gear behind it."""
    out = Track()

    def beat(hz):
        one = tooth(hz, 85)
        two = np.zeros(int(0.12 * SR))
        two[:len(one)] += one
        late = int(0.034 * SR)
        two[late:late + len(one)] += 0.4 * one
        return filt(two, 'low', 3600)

    for bar in range(BARS):
        for b in range(4):
            out.add(at(bar, b), beat(760 if b % 2 else 1010), 0.62 if b % 2 else 0.38, 0.3)
        for k in range(16):
            if k % 4:
                out.add(at(bar, k / 4), filt(tooth(1240 if k % 2 else 1420, 150), 'low', 3000), 0.55, 0.05)
    for bar in (15, 31):
        wound(out, bar, 2.5, 1.5, 0.09, 0.62)
    return out


def far_track():
    """Somebody still works at the other end of the hall."""
    out = Track()
    blow = filt(forge(True), 'low', 1100)
    for bar in range(BARS):
        if bar % 4 == 1:
            for bt, g in ((1, 0.8), (3, 1.0)):
                out.add(at(bar, bt), blow, 0.8, g)
        if bar % 4 == 3:
            out.add(at(bar, 1), blow, 0.8, 0.8)
        if bar % 8 == 6:
            out.add(at(bar, 2), steam(2.2, 260, 1100, lambda x: np.sin(np.pi * x ** 0.6) ** 2), 0.25, 0.45)
    return out


def dynamo_track():
    """A hum with the chord in it. It is the motor's, so it is never quite steady."""
    out = Track()
    bar = 0
    while bar < BARS:
        span = 2 if bar + 1 < BARS and PROG[bar + 1] == PROG[bar] else 1
        dur = span * BAR
        n = int((dur + 0.9) * SR)
        t = seconds(n)
        env = np.clip(t / 0.8, 0, 1) * np.clip((dur + 0.9 - t) / 0.9, 0, 1)
        for j, m in enumerate(TRIAD[PROG[bar]]):
            for pan, cents, low in ((0.16, -6, 0), (0.84, 6, 0), (0.4, 3, 12)):
                ph = midi_hz(m - low) * 2 ** (cents / 1200) * t + rng.uniform()
                sig = (0.4 * (2 * (ph % 1) - 1) + 0.75 * np.sin(TAU * ph)) * (0.55 if low else 1)
                out.add(at(bar, 0), sig * env * (1 + 0.16 * np.sin(TAU * t / (BEAT / 2) + j)), pan, 0.1)
        bar += span
    return out.filter('low', 1300)


def pedal_track():
    out = Track()
    for bar, name in enumerate(PROG):
        root, fifth = ROOT[name], FIFTH.get(name, 7)
        for bt, d, m in [(0, 1.7, root), (2, 1.1, root + fifth)] + ([(3.5, 0.4, root + 12)] if bar % 2 else []):
            dur = d * BEAT
            n = int((dur + 0.25) * SR)
            ph = TAU * midi_hz(m) * seconds(n)
            sig = np.sin(ph) + 0.45 * np.sin(2 * ph + 0.4) + 0.2 * np.sin(3 * ph)
            out.add(at(bar, bt), sig * adsr(n, a=0.02, d=0.4, s=0.6, r=0.2, length=dur), 0.5)
    return out.filter('low', 520)


def night_horn_track():
    """The long notes of the tune, two bars out of four, muted."""
    out = Track()
    for b, bt, d, m in TUNE:
        if b % 4 < 2 and d >= 1 and b < 32 or b >= 34:
            out.add(at(b, bt), horn(m, d * BEAT * 0.95, 0.8, 0.42), 0.42)
    return out.filter('low', 1500).echo(1.5, 0.24)


def night_cogs_track():
    out = Track()
    for bar, name in enumerate(PROG):
        a, b, c = TRIAD[name]
        for k, m in enumerate((a, a - 1, a, b, c, b, a, a - 1)):
            if bar % 4 == 3 and k >= 6 or 8 <= bar < 32 and bar % 4 < 2 and k % 4 > 1:
                continue
            out.add(at(bar, k / 2), filt(cog(m, 0.3 if k == 0 else 0.2), 'low', 2400), 0.66 - 0.32 * k / 7)
    return out


# ---- mixing ----------------------------------------------------------------------------------------------------------
# How loud each part is, in LUFS. In the menu the machine leads and the band sits on top of it.
MENU = [('brass', -16.8, brass_track), ('reeds', -21.0, chug_track), ('cogs', -23.0, cogs_track)]
MENU_LOW = [
    ('engine', -16.6, engine_track), ('hammers', -18.6, hammers_track), ('gears', -23.0, gears_track), ('valves', -25.0, valves_track),
    ('flywheel', -28.0, lambda: flywheel(4, 140, 700)), ('tuba', -18.4, tuba_track),
]
TABLE = [
    ('dynamo', -17.8, dynamo_track), ('pedal', -19.4, pedal_track), ('horn', -18.2, night_horn_track), ('cogs', -21.8, night_cogs_track),
    ('idle engine', -19.6, idle_track), ('escapement', -24.0, escapement_track), ('far away', -25.0, far_track),
    ('flywheel', -29.0, lambda: flywheel(1, 120, 420)),
]


def mix(parts):
    ready = [at_loudness(make(), lufs) for _, lufs, make in parts]
    return np.stack([sum(tr.l for tr in ready), sum(tr.r for tr in ready)])


def menu():
    x = old.reverb(mix(MENU) + mix(MENU_LOW), 1.1, 0.13, 5.5, 3200)
    return old.master(x, 1.3, 0.89, 9000)


def table():
    x = old.reverb(mix(TABLE), 2.4, 0.26, 3.0, 2400)
    # Room for the sound effects, as in the old version: a dip where the cards' voices live.
    x = np.stack([ch - 0.4 * loop_filt(ch, 'band', [1500, 4500]) for ch in x])
    return old.master(x, 1.05, 0.85, 6500)


def as_loud_as(st, lufs):
    return np.clip(st * 10 ** ((lufs - loudness(st[:, 0], st[:, 1])) / 20), -0.98, 0.98)


def main():
    ap = argparse.ArgumentParser()
    root = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
    ap.add_argument('--out', default=os.path.join(root, 'apps', 'web', 'public', 'sounds'))
    ap.add_argument('--wav', help='also write the plain loops as WAV in this folder')
    ap.add_argument('--parts', action='store_true', help='print how loud every instrument is, and stop')
    a = ap.parse_args()
    if a.parts:
        for name, _, make in MENU + MENU_LOW + TABLE:
            tr = make()
            print(f'{name:12} {loudness(tr.l, tr.r):6.1f} LUFS as it is played')
        return
    # As loud as the old versions, so that another theme is not another volume.
    for name, make, lufs in (('music-loop-clockwork', menu, -11.0), ('music-game-clockwork', table, -12.8)):
        old.export(name, as_loud_as(make(), lufs), a.out, a.wav)


if __name__ == '__main__':
    main()
