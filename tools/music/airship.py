"""
"Tavern of Tricks" as the band in an airship's saloon plays it (D-125): the Clockwork Court's second music, beside the machine
of clockwork.py. The bars, chords and tempo of compose.py again, so the game can fade from any version into any other at the
same spot. The machine is noise that marches; this is a small band that swings.

  music-loop-airship.mp3   the menus: a barrel organ has the tune, in thirds; a guitar chops on two and four, a double bass is
                           plucked on one and three, a trombone sings underneath, muted cornets answer and take the tune
                           when it comes back, a music box has the light part. The drummer is the saloon's clock
  music-game-airship.mp3   at the table, long after dinner: the guitar goes through the chords, the music box remembers bits of
                           the tune, soft organ pipes hold the harmony, the bass and the clock keep time

The tune is the old one, led by half steps where it had whole ones (C sharp to D, G sharp to A) and in close harmony. That is
on purpose: plucked strings and pipes on five bare notes were the machine's thrown-away first version (D-123).

Everything is synthesised here with numpy; no samples.

    python tools/music/airship.py             # writes both MP3s to apps/web/public/sounds (needs ffmpeg)
    python tools/music/airship.py --wav DIR   # also the plain loops as WAV
    python tools/music/airship.py --only menu # one of the two (menu, table)
"""
import argparse
import os

import numpy as np

import compose as old
from clockwork import at_loudness, loudness
from compose import BARS, BEAT, FIFTH, MELODY, PROG, SR, Track, decay, filt, midi_hz, t_of

rng = np.random.default_rng(1874)
TAU = 2 * np.pi
LIGHT = range(16, 24)  # the light part: the music box's
BACK = range(24, 32)  # the tune comes back, everybody plays


def seconds(n):
    return np.arange(n) / SR


def hiss(n):
    return rng.uniform(-1, 1, n)


def human(vel, by=0.07):
    return vel * rng.uniform(1 - by, 1 + by)


# ---- the notes ------------------------------------------------------------------------------------------
ROOT = {name: root for name, (root, _) in old.CHORDS.items()}
# What the guitar and the organ hold, from the bottom up.
VOICES = {
    'Dm9': (57, 62, 65, 69), 'Bbmaj7': (58, 62, 65, 69), 'Gm7': (58, 62, 65, 67), 'A7sus': (57, 62, 64, 67), 'A7b9': (57, 61, 64, 67),
    'Fmaj7': (57, 60, 65, 69), 'C/E': (55, 60, 64, 67), 'Am7': (57, 60, 64, 67), 'C7': (58, 60, 64, 67), 'Em7b5': (58, 62, 64, 67),
}
assert set(VOICES) == set(old.CHORDS)
LINE = [  # the first four bars of the tune, by way of C sharp and G sharp
    (0, 0, 1.5, 69), (0, 1.5, 0.5, 73), (0, 2, 1, 74), (0, 3, 0.5, 73), (0, 3.5, 0.5, 69),
    (1, 0, 1, 65), (1, 1, 0.5, 67), (1, 1.5, 0.5, 68), (1, 2, 2, 69),
    (2, 0, 1, 74), (2, 1, 0.5, 73), (2, 1.5, 0.5, 74), (2, 2, 1, 69), (2, 3, 1, 77),
    (3, 0, 1.5, 76), (3, 1.5, 0.5, 77), (3, 2, 1, 74), (3, 3, 0.5, 70), (3, 3.5, 0.5, 73),
]
TUNE = [n for n in MELODY if not (8 <= n[0] < 12 or 24 <= n[0] < 28)]
TUNE += [(start + b, bt, d, m) for start in (8, 24) for b, bt, d, m in LINE]
TUNE.sort()


def tones(bar):
    return {x % 12 for x in VOICES[PROG[bar]]} | {ROOT[PROG[bar]] % 12}


def in_thirds():
    """A second voice under the tune: the next note of the chord, and along with the tune where that only passes through."""
    out = []
    gap = 4
    for bar, beat, d, m in reversed(TUNE):
        if m % 12 in tones(bar) or d > 1:
            gap = next(k for k in (3, 4, 8, 9, 5, 7) if (m - k) % 12 in tones(bar))  # never a tritone
        out.append((bar, beat, d, m - gap))
    return out[::-1]


UNDER = in_thirds()


def guide():
    """The trombone's line: one note of every chord, never the root, each as near to the last as it can be."""
    out = []
    last = 57
    for bar, name in enumerate(PROG):
        choice = [m for m in range(50, 64) if m % 12 in tones(bar) and m % 12 != ROOT[name] % 12]
        last = min(choice, key=lambda m: (abs(m - last) + (3 if m == last else 0), m))
        out.append(last)
    return out


GUIDE = guide()


# ---- the instruments ----------------------------------------------------------------------------------------
def held(n, dur, attack, release):
    t = seconds(n)
    return np.minimum(1, t / attack) * np.clip(1 - (t - dur) / release, 0, 1)


def pipes(m, dur, vel, ranks=((0, 1.0), (12, 0.34)), dark=1.0):
    """A barrel organ's note: a wide pipe and a small one an octave up, a puff of air first, and the bellows are never quite steady."""
    n = int((dur + 0.1) * SR)
    t = seconds(n)
    shake = np.sin(TAU * 5.7 * t + rng.uniform(0, TAU))
    sig = np.zeros(n)
    for up, g in ranks:
        for cents in (-4, 5):
            hz = midi_hz(m + up) * 2 ** (cents / 1200)
            ph = TAU * hz * t + 0.0035 * hz / 5.7 * shake + rng.uniform(0, TAU)
            for h, a in ((1, 1.0), (2, 0.42), (3, 0.34), (4, 0.12), (5, 0.1), (7, 0.03)):
                if h * hz < 7000:
                    sig += 0.5 * g * a * dark ** (h - 1) * np.sin(h * ph)
    puff = int(0.05 * SR)
    sig[:puff] += 0.5 * decay(filt(hiss(puff), 'band', [500, 2600]), 70)[:n]
    return sig * held(n, dur, 0.016, 0.06) * (1 + 0.09 * shake) * vel


def string(m, vel, ring, bright=0.72, at_part=0.21):
    """A plucked string: the overtones that the finger's place leaves out are missing, the high ones die first."""
    n = int((ring * 2.2 + 0.05) * SR)
    t = seconds(n)
    hz = midi_hz(m)
    sig = np.zeros(n)
    for h in range(1, 13):
        f = h * hz * np.sqrt(1 + 0.00012 * h * h)
        if f > 6500:
            break
        sig += bright ** (h - 1) * np.sin(np.pi * h * at_part) * np.sin(TAU * f * t + rng.uniform(0, TAU)) * np.exp(-t / ring * (1 + 0.35 * h))
    nail = int(0.006 * SR)
    sig[:nail] += 0.22 * hiss(nail) * np.linspace(1, 0, nail)
    return sig * np.minimum(1, t / 0.0015) * np.clip((n / SR - t) / 0.03, 0, 1) * vel


def pizz(m, vel, ring=0.34):
    """A double bass, plucked: the string sinks to its note, the wood answers."""
    n = int(1.1 * SR)
    t = seconds(n)
    ph = TAU * np.cumsum(midi_hz(m) * (1 + 0.025 * np.exp(-t * 45))) / SR
    sig = sum(g * np.sin(h * ph) * np.exp(-t / ring * (0.7 + 0.45 * h)) for h, g in ((1, 1.0), (2, 0.62), (3, 0.34), (4, 0.16), (5, 0.09)))
    wood = int(0.05 * SR)
    sig[:wood] += 0.5 * decay(filt(hiss(wood), 'band', [110, 700]), 75)
    return sig * np.minimum(1, t / 0.004) * np.clip((1.1 - t) / 0.1, 0, 1) * vel


def brass(m, dur, vel, mute=False):
    """Light brass: it opens as it is blown, the player leans on long notes. Muted, it speaks through the nose."""
    n = int((dur + 0.12) * SR)
    t = seconds(n)
    env = np.minimum(1, t / 0.035) * (0.74 + 0.26 * np.exp(-t / 0.16)) * np.clip(1 - (t - dur) / 0.09, 0, 1)
    lean = np.clip((t - 0.3) / 0.4, 0, 1) * np.sin(TAU * 5.1 * t)
    ph = TAU * np.cumsum(midi_hz(m) * (1 - 0.012 * np.exp(-t / 0.03)) * (1 + 0.005 * lean)) / SR
    sig = np.sin(ph + (1.5 if mute else 1.9) * env * np.sin(ph)) + 0.3 * np.sin(2 * ph + 1.2 * env * np.sin(ph))
    if mute:
        sig = 0.45 * sig + 0.9 * filt(sig, 'band', [650, 1500])
    return sig * env * vel


def comb(m, vel, ring=0.62):
    """A music box: a steel tooth, its own overtone far above it, and the pin that lets it go."""
    n = int(ring * 3.2 * SR)
    t = seconds(n)
    hz = midi_hz(m)
    sig = np.sin(TAU * hz * t) * np.exp(-t / ring) + 0.3 * np.sin(TAU * 2 * hz * t + 1) * np.exp(-t / ring * 2.2)
    if 6.27 * hz < 9000:
        sig += 0.13 * np.sin(TAU * 6.27 * hz * t) * np.exp(-t * 26)
    pin = int(0.004 * SR)
    sig[:pin] += 0.1 * hiss(pin) * np.linspace(1, 0, pin)
    return sig * np.minimum(1, t / 0.0015) * np.clip((n / SR - t) / 0.2, 0, 1) * vel


def tick(hz, damp=110):
    """A tooth of the escapement falls on its pallet, and the case of the clock hears it."""
    t = seconds(int(0.09 * SR))
    f = hz * rng.uniform(0.99, 1.01)
    sig = np.sin(TAU * f * t) * np.exp(-t * damp) + 0.45 * np.sin(TAU * 1.61 * f * t) * np.exp(-t * damp * 1.5)
    sig += 0.5 * np.sin(TAU * 0.31 * f * t) * np.exp(-t * 60)
    return sig * np.minimum(1, t / 0.0006)


def chime(m, vel):
    """The clock strikes: a wound gong, soft and low."""
    t = seconds(int(2.6 * SR))
    hz = midi_hz(m)
    sig = sum(g * np.sin(TAU * r * hz * t + r) * np.exp(-t * d) for r, g, d in ((1, 1.0, 1.4), (2, 0.4, 2.4), (3.01, 0.16, 5), (5.4, 0.05, 12)))
    return sig * np.minimum(1, t / 0.003) * np.clip((2.6 - t) / 0.4, 0, 1) * vel


# ---- the menus --------------------------------------------------------------------------------------------------
def organ_track():
    """Vamps on the off-beats until the tune comes, then has it in thirds; under the cornets it keeps the lower voice."""
    out = Track()
    for bar, name in enumerate(PROG):
        if bar < 8 or bar >= 32:
            for bt, d, v in ((1.5, 0.3, 0.55), (2.5, 0.3, 0.4), (3.5, 0.35, 0.6)) if bar % 2 else ((0.5, 0.3, 0.4), (1.5, 0.3, 0.55)):
                for m in VOICES[name][1:]:
                    out.add(t_of(bar, bt), pipes(m, d * BEAT, human(v)), 0.4)
        elif bar in LIGHT:
            for j, m in enumerate(VOICES[name][:3]):
                out.add(t_of(bar, 0), pipes(m, 3.8 * BEAT, 0.3, ((0, 1.0),), 0.6), 0.3 + 0.2 * j)
    for (bar, bt, d, m), (_, _, _, low) in zip(TUNE, UNDER):
        if bar in LIGHT:
            continue
        dur = d * BEAT * (0.9 if d >= 1 else 0.78)
        if bar not in BACK:
            if d >= 1.5 and bar < 32:  # a turn on the long notes, as the pins of a barrel organ like it
                s = t_of(bar, bt)
                for k, step in enumerate((0, 1)):
                    out.add(s + k * 0.065, pipes(m + step, 0.05, 0.8), 0.42)
                out.add(s + 0.13, pipes(m, dur - 0.13, 1.0), 0.42)
            else:
                out.add(t_of(bar, bt), pipes(m, dur, human(1.0, 0.04)), 0.42)
        out.add(t_of(bar, bt), pipes(low, dur, human(0.66, 0.04), ((0, 1.0),)), 0.55)
    return out.filter('low', 2300)


def cornet_track():
    """Muted, in pairs: calls while the tune is still to come, the tune itself when it comes back, and the last word."""
    out = Track()
    for bar in (3, 7, 35):
        low, mid, high = VOICES[PROG[bar]][1:]
        for bt, d, notes, v in ((1.5, 0.3, (low, mid), 0.7), (2, 0.35, (mid, high), 0.8), (3, 0.75, (low + 12, high), 0.9)):
            for m in notes:
                out.add(t_of(bar, bt), brass(m, d * BEAT, human(v), True), 0.66)
    for bar, bt, d, m in TUNE:
        if bar in BACK or 20 <= bar < 24 and d >= 1:
            back = bar in BACK
            out.add(t_of(bar, bt), brass(m if back else m - 12, d * BEAT * 0.9, 1.2 if back else 0.55, True), 0.6)
    return out.filter('low', 2300).echo(0.75, 0.12, 1)


def trombone_track():
    """One long note for every chord under the organ; it slides into the next line."""
    out = Track()
    for bar in range(BARS):
        if bar < 4 or 16 <= bar < 20:
            continue
        m = GUIDE[bar]
        after = GUIDE[(bar + 1) % BARS]
        out.add(t_of(bar, 0), brass(m, 2.7 * BEAT, 0.8 if bar in BACK else 0.62), 0.36)
        if after != m:  # by a half step into the next bar
            out.add(t_of(bar, 3), brass(after - 1 if after > m else after + 1, 0.85 * BEAT, 0.55), 0.36)
    return out.filter('low', 1700)


def guitar_track():
    """Chops on two and four, short and dry; a run into each new line; broken chords in the light part."""
    out = Track()
    for bar, name in enumerate(PROG):
        v = VOICES[name]
        if bar in LIGHT:
            for k, i in enumerate((0, 2, 1, 3, 2, 1, 3, 2)):
                out.add(t_of(bar, k / 2), string(v[i], human(0.5 if k % 4 == 0 else 0.36), 0.3), 0.68)
            continue
        for bt, g in ((1, 1.0), (3, 0.92)) + (((2.5, 0.42),) if bar % 2 else ((3.5, 0.36),)):
            down = bt in (1, 3)
            for j, m in enumerate(v if down else v[::-1]):
                out.add(t_of(bar, bt) + j * 0.009, string(m, human(0.5 * g), 0.085 if down else 0.06, 0.78), 0.7)
        if bar < 8 and bar % 4 < 3:  # what there is to hum before the tune begins
            for bt, i, up in ((0, 0, 0), (0.5, 1, 0), (1.5, 2, 0), (2, 3, 0), (3.5, 2, 0)) if bar % 2 == 0 else ((0, 3, 0), (0.5, 2, 0), (1.5, 1, 0), (2, 0, 0)):
                out.add(t_of(bar, bt), string(v[i] + up, human(0.62), 0.24), 0.62)
        if bar % 8 == 7:
            goal = VOICES[PROG[(bar + 1) % BARS]][3]
            for k in range(3):
                out.add(t_of(bar, 3.25 + k / 4), string(goal - 3 + k, 0.5, 0.12), 0.64)
    return out.filter('high', 110).filter('low', 4000)


def bass_track(quiet=False):
    """One and three, root and fifth, as in a dance hall; walks into every fourth bar's end."""
    out = Track()
    for bar, name in enumerate(PROG):
        root, fifth = ROOT[name], FIFTH.get(name, 7)
        root = root + 12 if root < 36 else root
        after = ROOT[PROG[(bar + 1) % BARS]]
        after = after + 12 if after < 36 else after
        lead = after - 1 if (after - root) % 12 != 1 else after + 2
        other = root + fifth - (12 if root + fifth > 48 else 0)
        line = [(0, 1.0, root), (2, 0.85, other)]
        if quiet:
            line += [(3.5, 0.5, lead)] if bar % 2 else []
        elif bar % 4 == 3:
            line = [(0, 1.0, root), (1, 0.75, root + (4 if name in ('A7b9', 'Bbmaj7', 'Fmaj7', 'C7') else 3)), (2, 0.85, root + fifth), (3, 0.8, lead)]
        elif bar not in LIGHT:
            line += [(3.5, 0.6, lead if bar % 2 else root)]
        for bt, g, m in line:
            out.add(t_of(bar, bt), pizz(m, human(g, 0.05), 0.42 if quiet or bar in LIGHT else 0.32), 0.5)
    return out.filter('low', 1500)


def box_track():
    """The music box has the tune in the light part, and sprinkles the chords over the band when it comes back."""
    out = Track()
    for bar, bt, d, m in TUNE:
        if bar in LIGHT:
            out.add(t_of(bar, bt), comb(m, human(1.0, 0.04)), 0.4)
            if d >= 2:  # it cannot hold a note, so it strikes it again
                out.add(t_of(bar, bt + 1), comb(m - 12, 0.4), 0.5)
    for (bar, bt, d, _), (_, _, _, low) in zip(TUNE, UNDER):
        if bar in LIGHT and d >= 1:
            out.add(t_of(bar, bt), comb(low, 0.5), 0.55)
    for bar in list(range(4, 8)) + list(BACK) + list(range(32, 36)):
        v = VOICES[PROG[bar]]
        for k, i in enumerate((3, 1, 2, 3)):
            out.add(t_of(bar, 2 + k / 2), comb(v[i] + 12, human(0.34)), 0.3 + 0.1 * k)
    return out.echo(1, 0.14, 1)


def clock_track(quiet=False):
    """Tick, tock, in the swing of the band. At each new part it strikes. For the dance a brush on two and four helps it."""
    out = Track()
    for bar in range(BARS):
        for b in range(4):
            out.add(t_of(bar, b), tick(830 if b % 2 else 1120), 0.6 if b % 2 else 0.4, human(0.9))
            if not quiet or b % 2:
                out.add(t_of(bar, b + 0.5), tick(1380, 190), 0.52, human(0.26))
            if not quiet and b % 2 and bar not in LIGHT:
                n = int(0.16 * SR)
                out.add(t_of(bar, b), decay(filt(hiss(n), 'band', [700, 3000]), 30) * np.minimum(1, seconds(n) / 0.008), 0.46, human(0.7))
    for bar, name in enumerate(PROG):
        if bar % 8 == 0:
            for k in range(1 if quiet else 2):
                out.add(t_of(bar, 2 * k), chime(VOICES[name][3 if k == 0 else 2], 0.6 if quiet else 0.45), 0.74)
    return out


# ---- at the table ------------------------------------------------------------------------------------------------
def night_guitar_track():
    """Broken chords, a note on every other eighth where the music box speaks."""
    out = Track()
    for bar, name in enumerate(PROG):
        v = VOICES[name]
        busy = 8 <= bar < 32 and bar % 4 < 2
        for k, i in enumerate((0, 1, 2, 3, 2, 3, 1, 2)):
            if busy and k % 2 or bar % 4 == 3 and k > 5:
                continue
            out.add(t_of(bar, k / 2), string(v[i], human(0.6 if k == 0 else 0.42), 0.42, 0.6), 0.64 + 0.02 * k)
    return out.filter('low', 2600)


def night_box_track():
    """The long notes of the tune, two bars out of four."""
    out = Track()
    for bar, bt, d, m in TUNE:
        if bar % 4 < 2 and d >= 1 and bar < 32 or bar >= 34:
            out.add(t_of(bar, bt), comb(m, human(1.0, 0.05), 0.8), 0.4)
    return out.filter('low', 3600).echo(1.5, 0.26)


def night_organ_track():
    """Only the wide pipes, the chord handed on without a gap."""
    out = Track()
    bar = 0
    while bar < BARS:
        span = 2 if bar + 1 < BARS and PROG[bar + 1] == PROG[bar] else 1
        dur = span * 4 * BEAT
        n = int((dur + 0.7) * SR)
        t = seconds(n)
        swell = np.clip(t / 0.7, 0, 1) * np.clip((dur + 0.7 - t) / 0.7, 0, 1)
        for j, m in enumerate(VOICES[PROG[bar]]):
            note = pipes(m, dur + 0.6, 1.0, ((0, 1.0),), 0.55)
            out.add(t_of(bar, 0), note[:n] * swell[:len(note)], 0.2 + 0.2 * j)
        bar += span
    return out.filter('low', 1400)


def night_brass_track():
    """The trombone, from the far end of the saloon, on every other line."""
    out = Track()
    for bar in range(BARS):
        if bar % 8 >= 4:
            out.add(t_of(bar, 0), brass(GUIDE[bar], 3.2 * BEAT, 0.7), 0.3)
    return out.filter('low', 900)


# ---- mixing ----------------------------------------------------------------------------------------------------------
# How loud each part is, in LUFS.
MENU = [
    ('organ', -17.6, organ_track), ('cornets', -18.4, cornet_track), ('trombone', -22.6, trombone_track), ('guitar', -20.6, guitar_track),
    ('bass', -18.8, bass_track), ('music box', -22.4, box_track), ('clock', -25.0, clock_track),
]
TABLE = [
    ('organ', -21.4, night_organ_track), ('guitar', -18.8, night_guitar_track), ('music box', -18.6, night_box_track),
    ('bass', -19.6, lambda: bass_track(True)), ('trombone', -24.6, night_brass_track), ('clock', -26.0, lambda: clock_track(True)),
]


def mix(parts):
    ready = [at_loudness(make(), lufs) for _, lufs, make in parts]
    return np.stack([sum(tr.l for tr in ready), sum(tr.r for tr in ready)])


def room(x, db):
    """Room for the sound effects: a dip around 2.5 kHz, where the cards' voices live. It is done to the loop as a whole, so it leaves no seam."""
    hz = np.fft.rfftfreq(x.shape[1], 1 / SR)
    far = np.log2(np.maximum(hz, 1) / 2500)  # in octaves
    return np.fft.irfft(np.fft.rfft(x) * 10 ** (-db / 20 * np.exp(-(far / 0.9) ** 4)), x.shape[1])


def menu():
    x = old.reverb(mix(MENU), 1.0, 0.15, 5.5, 3600)
    x = room(x, 5.5)
    return old.master(x, 1.2, 0.89, 9000)


def table():
    x = old.reverb(mix(TABLE), 1.9, 0.24, 3.4, 2800)
    x = room(x, 3.5)
    return old.master(x, 1.05, 0.85, 6500)


def as_loud_as(st, lufs):
    """Brings the loop to a loudness. What little stands out above the top is rounded off, not cut."""
    x = st * 10 ** ((lufs - loudness(st[:, 0], st[:, 1])) / 20)
    top = 0.8
    over = np.abs(x) > top
    x[over] = np.sign(x[over]) * (top + 0.13 * np.tanh((np.abs(x[over]) - top) / 0.13))
    return x


def main():
    global rng
    ap = argparse.ArgumentParser()
    root = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
    ap.add_argument('--out', default=os.path.join(root, 'apps', 'web', 'public', 'sounds'))
    ap.add_argument('--wav', help='also write the plain loops as WAV in this folder')
    ap.add_argument('--only', choices=('menu', 'table'), help='make one of the two')
    a = ap.parse_args()
    # As loud as the other versions, so that another band is not another volume.
    for scene, name, make, lufs in (('menu', 'music-loop-airship', menu, -11.0), ('table', 'music-game-airship', table, -12.8)):
        if a.only in (None, scene):
            rng, old.rng = np.random.default_rng(1874), np.random.default_rng(7)  # the same piece, whether made alone or after the other
            old.export(name, as_loud_as(make(), lufs), a.out, a.wav)


if __name__ == '__main__':
    main()
