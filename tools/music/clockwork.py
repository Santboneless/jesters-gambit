"""
"Tavern of Tricks" as the Clockwork Court plays it (NEW-7, D-123): the same tune, chords and bars as compose.py, so the game can
fade from one version into any other at the same spot, with other instruments.

  music-loop-clockwork.mp3   the menus: a steam organ has the tune, brass answers, an accordion pumps on the off-beats, a
                             hammered dulcimer runs underneath, a tuba walks, and the drummer is a machine: a piston, a
                             ratchet, clanking metal, a sigh of steam before each new part
  music-game-clockwork.mp3   at the table: the workshop at night. Bellows that breathe, a steel comb plucked by pins, a
                             vibraphone that remembers bits of the tune, an escapement ticking, a flywheel far below

Everything is synthesised here with numpy; no samples. How loud each instrument is comes from the version it stands in for.

    python tools/music/clockwork.py             # writes both MP3s to apps/web/public/sounds (needs ffmpeg)
    python tools/music/clockwork.py --wav DIR   # also the plain loops as WAV
    python tools/music/clockwork.py --parts     # how loud every instrument is (LUFS), and stops
"""
import argparse
import os

import numpy as np
from scipy.signal import lfilter

import compose as old
from compose import BAR, BARS, BEAT, CHORDS, FIFTH, MELODY, PROG, SR, Track, adsr, decay, filt, midi_hz, t_of

rng = np.random.default_rng(1887)
TAU = 2 * np.pi
LIGHT = range(16, 20)  # the lighter part: the machine nearly stops


def seconds(n):
    return np.arange(n) / SR


def hiss(sec):
    return rng.uniform(-1, 1, int(sec * SR))


# ---- how loud something is (ITU-R BS.1770) --------------------------------------------------------
def loudness(l, r):
    def k(x):
        x = lfilter([1.5308412300503478, -2.6509799951547297, 1.169079079921587], [1.0, -1.6636551132560204, 0.7125954280732254], x)
        return lfilter([1.0, -2.0, 1.0], [1.0, -1.9891696736297957, 0.9891990357870394], x)

    n = int(0.4 * SR)
    total = np.concatenate([[0], np.cumsum(k(l) ** 2 + k(r) ** 2)])
    at = np.arange(0, len(l) - n, n // 4)
    power = (total[at + n] - total[at]) / n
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


# ---- the menu ---------------------------------------------------------------------------------------
def pipe(m, dur, vel=1.0, ranks=((1, 1.0), (2, 0.36), (3, 0.07), (4, 0.07))):
    """A steam organ's note: a few ranks of whistles that never quite agree, the puff when a valve opens, a slow start of
    the pitch (steam has to build up), and a tremble that comes in on long notes."""
    n = int((dur + 0.12) * SR)
    t = seconds(n)
    hz = midi_hz(m)
    late = np.clip((t - 0.22) / 0.3, 0, 1)
    bend = -0.35 * np.exp(-t / 0.018) + 0.07 * late * np.sin(TAU * 5.6 * t)
    turn = np.cumsum(hz * 2 ** (bend / 12)) / SR
    sig = np.zeros(n)
    for mult, loud in ranks:
        for cents in (-4, 5):
            ph = TAU * turn * mult * 2 ** (cents / 1200) + rng.uniform(0, TAU)
            sig += 0.5 * loud * (np.sin(ph) + 0.13 * np.sin(2 * ph) + 0.05 * np.sin(3 * ph))
    puff = filt(hiss(n / SR + 0.01)[:n], 'band', [hz * 1.6, min(hz * 5, 9000)])
    sig += puff * (0.45 * np.exp(-t / 0.022) + 0.025)
    sig *= 1 - 0.13 * late * (0.5 + 0.5 * np.sin(TAU * 5.6 * t + 1))
    return sig * adsr(n, a=0.018, d=0.12, s=0.86, r=0.075, length=dur * 0.93) * vel


def horn(m, dur, vel=1.0):
    """Muted brass: brighter the harder it is blown, so each note opens and closes."""
    n = int((dur + 0.25) * SR)
    t = seconds(n)
    hz = midi_hz(m)
    blown = np.minimum(1, t / 0.07) * (0.62 + 0.38 * np.exp(-t / 0.25)) * np.clip(1 - (t - dur) / 0.16, 0, 1)
    ph = TAU * np.cumsum(hz * (1 + 0.004 * np.clip((t - 0.3) / 0.4, 0, 1) * np.sin(TAU * 5 * t) - 0.012 * np.exp(-t / 0.03))) / SR
    sig = np.sin(ph + 2.1 * blown * np.sin(ph)) + 0.4 * np.sin(2 * ph + 1.2 * blown * np.sin(ph))
    return sig * blown * vel


def organ_track():
    out = Track()
    for b, bt, d, m in MELODY:
        out.add(t_of(b, bt), pipe(m, d * BEAT, 0.72 if b in LIGHT else 1.0), 0.46)
    out.filter('low', 4000)
    return out.echo(1.5, 0.17)


def brass_track():
    """Holds a line below the organ when the tune comes back, and blows the last bars before the start."""
    out = Track()
    for b, bt, d, m in MELODY:
        if 24 <= b < 34 and d >= 1:
            tones = {x % 12 for x in CHORDS[PROG[b]][1]}
            low = next(x for x in range(m - 3, m - 13, -1) if x % 12 in tones)
            out.add(t_of(b, bt), horn(low - 12 if low > 70 else low, d * BEAT), 0.3)
    # Two short calls in the first part, where nobody else has a tune.
    for b in (3, 7):
        v = CHORDS[PROG[b]][1]
        for bt, d, m in ((2, 0.4, v[0]), (2.5, 0.4, v[1]), (3, 0.85, v[2])):
            for low in (0, -12):
                out.add(t_of(b, bt), horn(m + low, d * BEAT, 0.7 if low else 1.0), 0.34)
    return out.filter('low', 2600)


def reed(m, dur, vel):
    """An accordion's: two reeds a little apart, squeezed."""
    n = int((dur + 0.08) * SR)
    t = seconds(n)
    sig = np.zeros(n)
    for cents in (-7, 7):
        ph = (midi_hz(m) * 2 ** (cents / 1200) * t + rng.uniform()) % 1
        sig += np.where(ph < 0.3, 1.0, -0.43) * 0.5 + 0.35 * (2 * ph - 1)
    return sig * adsr(n, a=0.016, d=0.12, s=0.7, r=0.06, length=dur) * vel


def accordion_track():
    """Pumps on two and four, with a push into the next bar now and then; long chords in the lighter part."""
    out = Track()
    for bar, name in enumerate(PROG):
        hits = [(1, 0.42, 0.9), (1.5, 0.2, 0.45), (3, 0.42, 0.9)] + ([(3.5, 0.28, 0.55)] if bar % 2 else [(2.5, 0.2, 0.4)])
        if bar in LIGHT:
            hits = [(0, 3.5, 0.6)]
        for bt, d, vel in hits:
            for j, m in enumerate(CHORDS[name][1]):
                out.add(t_of(bar, bt), reed(m, d * BEAT, vel * rng.uniform(0.92, 1.05)), 0.22 + 0.09 * j)
    out.filter('low', 1700)
    out.filter('high', 240)
    return out.chorus(ms=11, depth=1.6, hz=0.5, mix=0.35)


def hammer(m, vel, length=1.0):
    """A dulcimer's string pair under a little hammer: stiff strings (the upper tones are sharp), and the knock."""
    n = int(length * SR)
    t = seconds(n)
    hz = midi_hz(m)
    sig = np.zeros(n)
    for h in range(1, 10):
        f = hz * h * np.sqrt(1 + 0.0006 * h * h)
        if f > 9000:
            break
        for cents in (-2.5, 2.5):
            sig += 0.5 * h ** -0.95 * np.sin(TAU * f * 2 ** (cents / 1200) * t + rng.uniform(0, 6)) * np.exp(-t * (2.6 + 1.5 * h))
    knock = decay(filt(hiss(0.03), 'band', [700, 3200]), 160)
    sig[:len(knock)] += 0.5 * knock
    return sig * np.minimum(1, t / 0.0015) * np.minimum(1, (n - np.arange(n)) / 400) * vel


def dulcimer_track():
    out = Track()
    for bar, name in enumerate(PROG):
        root, v = CHORDS[name]
        tones = [root + 12, v[1], v[0], v[2], v[3], v[1], v[2], v[0]]
        if bar < 8 or 16 <= bar < 24 or bar >= 32:
            for k in range(8):
                out.add(t_of(bar, k * 0.5), hammer(tones[k], (0.22 if k % 2 == 0 else 0.15) * rng.uniform(0.9, 1.1)), 0.72 if k % 2 else 0.6)
            if bar % 4 == 3:  # both hammers on one string, faster than anybody can count
                for k in range(6):
                    out.add(t_of(bar, 3) + k * BEAT / 6, hammer(v[3] if k < 3 else v[2] + 12, 0.07 + 0.014 * k, 0.6), 0.7)
        elif bar % 2 == 1:
            for bt, m in ((2.5, v[2] + 12), (3, v[3] + 12), (3.5, v[1] + 12)):
                out.add(t_of(bar, bt), hammer(m, 0.12), 0.74)
    return out


def tuba_track():
    """The old bass line on a tuba: the same steps, rounder and shorter."""
    out = Track()
    for bar, name in enumerate(PROG):
        root, fifth = CHORDS[name][0], FIFTH.get(name, 7)
        nxt = CHORDS[PROG[(bar + 1) % BARS]][0]
        approach = nxt - 1 if (nxt - root) % 12 != 1 else nxt + 2
        line = [(0, 0.75, root), (2, 0.75, root + fifth), (3.5, 0.4, approach)]
        if bar % 4 == 1:
            line = [(0, 0.75, root), (1.5, 0.35, root + fifth), (2, 0.6, root + 12), (3, 0.4, root + fifth), (3.5, 0.4, approach)]
        if bar % 4 == 3:
            line = [(0, 0.75, root), (1, 0.4, root + (4 if 'maj' in name or name == 'A7b9' else 3)), (1.5, 0.4, root + 5), (2, 0.75, root + fifth), (3, 0.4, root + (9 if 'maj' in name else 10)), (3.5, 0.4, approach)]
        if bar in LIGHT:
            line = [(0, 2.4, root), (3, 0.8, root + fifth)]
        for bt, d, m in line:
            dur = d * BEAT
            n = int((dur + 0.1) * SR)
            t = seconds(n)
            hz = midi_hz(m) * (1 - 0.02 * np.exp(-t / 0.02))
            ph = TAU * np.cumsum(hz) / SR
            blown = np.minimum(1, t / 0.022) * (0.6 + 0.4 * np.exp(-t / 0.16)) * np.clip(1 - (t - dur) / 0.09, 0, 1)
            sig = np.sin(ph + 1.5 * blown * np.sin(ph)) + 0.35 * np.sin(2 * ph) * blown + 0.5 * np.sin(ph)
            lip = filt(hiss(n / SR + 0.01)[:n], 'low', 500) * np.exp(-t / 0.02)
            out.add(t_of(bar, bt), (sig + 0.5 * lip) * blown, 0.5)
    return out.filter('low', 900)


def ring(partials, length, damp):
    """Struck metal: tones that don't belong together, the high ones gone first."""
    t = seconds(int(length * SR))
    return sum(g * np.sin(TAU * hz * t + rng.uniform(0, 6)) * np.exp(-t * damp * (0.6 + hz / 1800)) for hz, g in partials) * np.minimum(1, t / 0.0008)


def machine_track():
    """Where the drummer sat: a piston, metal on two and four, a ratchet, and steam before every new part."""
    out = Track()
    t = seconds(int(0.34 * SR))
    piston = np.sin(TAU * np.cumsum(43 + 74 * np.exp(-t * 34)) / SR) * np.exp(-t * 9.5)
    puff = filt(hiss(0.34), 'band', [260, 1500]) * np.minimum(1, t / 0.03) * np.exp(-t * 15)
    piston = piston + 0.5 * puff[:len(piston)]
    clank = ring([(392, 1), (921, 0.8), (1477, 0.55), (2283, 0.35), (3390, 0.2)], 0.4, 11)
    anvil = ring([(1174.7, 1), (2790, 0.45), (4410, 0.22), (587.3, 0.5)], 1.6, 2.2)
    for bar in range(BARS):
        light = bar in LIGHT
        if not light:
            for bt, g in ((0, 0.9), (2, 0.9), (2.5, 0.5)) + (((3.75, 0.32),) if bar % 4 == 1 else ()):
                out.add(t_of(bar, bt), piston, 0.5, g)
            for bt in (1, 3):
                valve = decay(filt(hiss(0.22), 'band', [800, 4000]), 21) * np.minimum(1, seconds(int(0.22 * SR)) / 0.004)
                out.add(t_of(bar, bt), valve, 0.46, 0.46 * rng.uniform(0.9, 1.1))
                out.add(t_of(bar, bt), clank, 0.4, 0.16 * rng.uniform(0.85, 1.1))
            if bar % 8 == 7:  # the gears run ahead into the next part
                for k in range(9):
                    out.add(t_of(bar, 3) + BEAT * (1 - (1 - k / 9) ** 1.5), tooth(k % 2, 1.12), 0.35 + 0.035 * k, 0.17 + 0.026 * k)
        else:
            for bt in (1, 3):
                out.add(t_of(bar, bt), clank, 0.6, 0.11)
        for k in range(8):
            out.add(t_of(bar, k * 0.5), tooth(k % 2), 0.62 if k % 2 else 0.68, (0.17 if k % 2 else 0.24) * (0.7 if light else 1) * rng.uniform(0.85, 1.1))
        if bar % 8 == 7 or bar == 35:
            n = int(1.1 * BEAT * SR)
            tt = seconds(n) / (n / SR)
            sigh = filt(hiss(n / SR + 0.01)[:n], 'band', [900, 4200]) * np.sin(np.pi * tt ** 1.7) ** 2
            out.add(t_of(bar, 2.9), sigh, 0.7, 0.2)
        if bar % 8 == 0:
            out.add(t_of(bar, 0), anvil, 0.66, 0.13)
    return out


def tooth(odd, pitch=1.0):
    """One tooth of a ratchet: a click, and what it clicks against."""
    t = seconds(int(0.05 * SR))
    f = (1720 if odd else 2150) * pitch * rng.uniform(0.985, 1.015)
    sig = (np.sin(TAU * f * t) + 0.5 * np.sin(TAU * f * 1.83 * t)) * np.exp(-t * 130)
    sig[:120] += 0.8 * filt(hiss(0.02), 'band', [2500, 6500])[:120]
    return sig


# ---- at the table -------------------------------------------------------------------------------------
def bellows_track():
    """Low reeds on a bellows: in with one chord, out with the next. They swell with the breath instead of holding still."""
    out = Track()
    bar = 0
    while bar < BARS:
        span = 2 if bar + 1 < BARS and PROG[bar + 1] == PROG[bar] else 1
        dur = span * BAR
        n = int((dur + 1.1) * SR)
        t = seconds(n)
        breath = np.clip(t / 1.0, 0, 1) * np.clip((dur + 1.1 - t) / 1.1, 0, 1) * (0.72 + 0.28 * np.sin(np.pi * np.clip(t / dur, 0, 1)))
        for j, m in enumerate(CHORDS[PROG[bar]][1]):
            for pan, cents in ((0.14, -5), (0.86, 5)):
                ph = midi_hz(m) * 2 ** (cents / 1200) * t + rng.uniform()
                sig = 0.62 * np.sin(TAU * ph) + 0.3 * np.sin(2 * TAU * ph) + 0.2 * np.sin(3 * TAU * ph) + 0.1 * np.sin(4 * TAU * ph)
                out.add(t_of(bar, 0), sig * breath, pan, 0.07)
        air = filt(hiss(n / SR + 0.01)[:n], 'band', [300, 900]) * breath
        out.add(t_of(bar, 0), air, 0.5, 0.012)
        bar += span
    return out.filter('low', 1200)


def comb(m, vel, length=1.5):
    """A steel comb plucked by a pin: a pure tone, a high one that is gone at once, and the pin itself."""
    n = int(length * SR)
    t = seconds(n)
    hz = midi_hz(m)
    sig = np.sin(TAU * hz * t) * np.exp(-t * 2.4) + 0.3 * np.sin(TAU * 2 * hz * t) * np.exp(-t * 4) + 0.16 * np.sin(TAU * 6.27 * hz * t) * np.exp(-t * 26)
    pin = decay(filt(hiss(0.012), 'band', [900, 2600]), 420)
    sig[:len(pin)] += 0.22 * pin
    return sig * np.minimum(1, t / 0.002) * np.minimum(1, (n - np.arange(n)) / 2000) * vel


def comb_track():
    """A pattern as a drum with pins plays it: always the same strokes, one of them early."""
    out = Track()
    for bar, name in enumerate(PROG):
        root, v = CHORDS[name]
        tones = [root + 12, v[0], v[2], v[1], v[3], v[2], v[1], v[2]]
        for k in range(8):
            if (bar % 4 == 3 and k >= 6) or (8 <= bar < 32 and bar % 4 < 2 and k in (1, 3, 5, 7)):
                continue
            m = tones[k] - (12 if v[0] > 63 and k else 0)
            out.add(t_of(bar, k * 0.5) - (0.012 if k == 4 else 0), comb(m, (0.16 if k == 0 else 0.1) * rng.uniform(0.92, 1.08)), 0.68 - 0.36 * k / 7)
    return out


def vibes_track():
    """The tune in glimpses, as in the old version, on bars of metal over tubes whose lids turn round and round."""
    out = Track()
    for b, bt, d, m in MELODY:
        if b % 4 < 2 and d >= 1 and b < 32 or b >= 34:
            dur = d * BEAT
            n = int((dur + 1.5) * SR)
            t = seconds(n)
            hz = midi_hz(m)
            lids = 1 - 0.3 * (0.5 + 0.5 * np.sin(TAU * 4.3 * t))
            sig = np.sin(TAU * hz * t) * np.exp(-t * 1.3) * lids + 0.2 * np.sin(TAU * 3.98 * hz * t) * np.exp(-t * 6)
            out.add(t_of(b, bt), sig * np.minimum(1, t / 0.004) * np.clip((dur + 1.5 - t) / 1.0, 0, 1), 0.4)
    return out.echo(1.5, 0.28)


def escapement_track():
    """Tick, tock, with the little double beat of a real one; a wheel that turns on at the end of a line; a flywheel below."""
    out = Track()
    tk = seconds(int(0.32 * SR))
    fly = np.sin(TAU * np.cumsum(41 + 40 * np.exp(-tk * 26)) / SR) * np.exp(-tk * 10)

    def beat(hz):
        t = seconds(int(0.06 * SR))
        one = (np.sin(TAU * hz * t) + 0.4 * np.sin(TAU * hz * 1.51 * t)) * np.exp(-t * 100)
        two = np.zeros(int(0.1 * SR))
        two[:len(one)] += one
        late = int(0.031 * SR)
        two[late:late + len(one)] += 0.45 * one
        return two

    tick, tock = beat(1180), beat(885)
    for bar in range(BARS):
        for b in range(4):
            out.add(t_of(bar, b), tock if b % 2 else tick, 0.62 if b % 2 else 0.38, 0.1 if bar < 32 else 0.07)
        if bar % 4 == 3:
            for k in range(6):
                out.add(t_of(bar, 3.5) + k * 0.052, tooth(k % 2, 0.55), 0.55, 0.022 + 0.004 * k)
        if bar % 8 == 7:  # somewhere a valve opens
            n = int(1.6 * SR)
            tt = seconds(n) / 1.6
            out.add(t_of(bar, 1.5), filt(hiss(1.61)[:n], 'band', [350, 1100]) * np.sin(np.pi * tt ** 0.7) ** 2, 0.7, 0.05)
        out.add(t_of(bar, 0), fly, 0.5, 0.3 if bar % 8 >= 4 or bar >= 24 else 0.14)
        if bar % 8 >= 4 or bar >= 24:
            out.add(t_of(bar, 2.5), fly, 0.5, 0.18)
    return out


def pedal_track():
    """The low notes of the old version on an organ's longest pipes: slower to speak, with air in them."""
    out = Track()
    for bar, name in enumerate(PROG):
        root, fifth = CHORDS[name][0], FIFTH.get(name, 7)
        for bt, d, m in [(0, 2.4, root)] + ([(3, 0.45, root + fifth), (3.5, 0.4, root + 12)] if bar % 2 else [(2.5, 1.2, root + fifth)]):
            dur = d * BEAT
            n = int((dur + 0.35) * SR)
            t = seconds(n)
            ph = TAU * midi_hz(m) * t
            sig = np.sin(ph) + 0.42 * np.sin(2 * ph + 0.4) + 0.2 * np.sin(3 * ph) + 0.06 * np.sin(5 * ph)
            out.add(t_of(bar, bt), sig * adsr(n, a=0.045, d=0.5, s=0.72, r=0.28, length=dur), 0.5)
    return out.filter('low', 480)


# ---- mixing ----------------------------------------------------------------------------------------------
# How loud each instrument is, in LUFS: about as loud as the one it stands in for in compose.py.
MENU = [
    ('steam organ', -15.8, organ_track), ('brass', -23.4, brass_track), ('accordion', -20.4, accordion_track),
    ('dulcimer', -19.9, dulcimer_track), ('pad', -26.5, lambda: old.pad_track(1.0, 1300)),
]
MENU_LOW = [('tuba', -18.6, tuba_track), ('machine', -19.4, machine_track)]
TABLE = [
    ('bellows', -15.6, bellows_track), ('comb', -19.8, comb_track), ('vibraphone', -16.8, vibes_track), ('pedal', -19.5, pedal_track),
    ('escapement', -24.0, escapement_track),
]


def mix(parts):
    ready = [at_loudness(make(), lufs) for _, lufs, make in parts]
    return np.stack([sum(tr.l for tr in ready), sum(tr.r for tr in ready)])


def menu():
    x = old.reverb(mix(MENU) * old.duck(0.24) + mix(MENU_LOW), 1.5, 0.16, 4.4, 3800)
    return old.master(x, 1.2, 0.89, 10000)


def table():
    x = old.reverb(mix(TABLE), 2.6, 0.3, 2.7, 2800)
    # Room for the sound effects, as in the old version: a dip where the cards' voices live.
    x = np.stack([ch - 0.4 * old.loop_filt(ch, 'band', [1500, 4500]) for ch in x])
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
