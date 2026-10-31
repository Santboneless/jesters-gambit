"""
"Tavern of Tricks": the game's background music, an original 90-second seamless loop.

Mood: a laid-back, slightly woozy card-table groove (swung beat, walking bass, electric-piano
stabs, a warbling synth lead), with a lute-like pluck for a medieval touch.
Everything is synthesised here with numpy; no samples. 96 BPM, 36 bars of 4/4 = exactly 90 s.

    python tools/music/compose.py            # writes apps/web/public/sounds/music-loop.mp3 (needs ffmpeg)
    python tools/music/compose.py --wav out.wav

The MP3 contains 0.5 s of the loop's end before it and 0.5 s of its start after it, so the player
can loop between 0.5 s and 90.5 s without a gap whatever the MP3 decoder's start delay is.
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


def swing(beat):
    """Moves off-beat 8ths later (b.5 -> b.58)."""
    whole = np.floor(beat)
    frac = beat - whole
    return whole + np.where(np.isclose(frac, 0.5), SWING, frac)


def t_of(bar, beat):
    return (bar * 4 + swing(beat)) * BEAT


def lowpass(x, hz, order=2):
    return sosfilt(butter(order, hz, 'low', fs=SR, output='sos'), x)


def highpass(x, hz, order=2):
    return sosfilt(butter(order, hz, 'high', fs=SR, output='sos'), x)


def bandpass(x, lo, hi, order=2):
    return sosfilt(butter(order, [lo, hi], 'band', fs=SR, output='sos'), x)


def loop_lowpass(x, hz, order=2):
    """Low-pass for a whole looping track: filter two copies and keep the second, so the
    filter has already "heard" the end of the loop when the start comes round again."""
    return lowpass(np.concatenate([x, x]), hz, order)[len(x):]


def place(track, start_s, sig):
    """Adds `sig` into a looping track at `start_s` (wraps around the loop end)."""
    i = int(round(start_s * SR)) % N
    n = len(sig)
    end = min(N, i + n)
    track[i:end] += sig[: end - i]
    if i + n > N:
        track[: i + n - N] += sig[end - i:]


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
    """Monophonic warbling synth: two detuned pulse waves, glide between notes, delayed vibrato
    and a slow 'tape wow'. Returns (left, right)."""
    freq = np.zeros(N)
    amp = np.zeros(N)
    notes = sorted((t_of(b, bt), d * BEAT, m) for b, bt, d, m in MELODY)
    glide = int(0.045 * SR)
    t = np.arange(N) / SR
    prev_hz = midi_hz(notes[-1][2])
    for start, dur, m in notes:
        i = int(start * SR)
        n = int(dur * SR)
        hz = midi_hz(m)
        seg = np.full(n, hz)
        g = min(glide, n)
        seg[:g] = np.geomspace(prev_hz, hz, g)
        # vibrato that fades in after 0.25 s
        tt = np.arange(n) / SR
        depth = np.clip((tt - 0.25) / 0.35, 0, 1) * 0.012
        seg *= 1 + depth * np.sin(2 * np.pi * 5.2 * tt)
        idx = (i + np.arange(n)) % N
        freq[idx] = seg
        amp[idx] = adsr(n, a=0.02, d=0.25, s=0.75, r=0.06, length=dur * 0.92)
        prev_hz = hz
    # keep the last pitch through rests (no clicks in phase), and add the wow
    mask = freq == 0
    freq[mask] = np.interp(np.flatnonzero(mask), np.flatnonzero(~mask), freq[~mask])
    freq *= 1 + 0.004 * np.sin(2 * np.pi * 0.45 * t) + 0.002 * np.sin(2 * np.pi * 0.13 * t + 1)
    out = []
    for cents, width in ((-6, 0.32), (6, 0.42)):
        f = freq * 2 ** (cents / 1200)
        ph = np.cumsum(f / SR) % 1
        pulse = np.where(ph < width, 1.0, -1.0) - (2 * width - 1)
        tri = 2 * np.abs(2 * ph - 1) - 1
        sig = 0.55 * pulse + 0.45 * tri
        out.append(loop_lowpass(sig, 2400) * amp)
    return out[0], out[1]


def bass_track():
    tr = np.zeros(N)
    for bar, name in enumerate(PROG):
        root = CHORDS[name][0]
        nxt = CHORDS[PROG[(bar + 1) % BARS]][0]
        approach = nxt - 1 if (nxt - root) % 12 not in (1,) else nxt + 2
        pattern = [(0, 0.8, root), (1.5, 0.35, root + 12), (2, 0.8, root + 7), (3, 0.4, root + 12), (3.5, 0.4, approach)]
        if bar % 4 == 3:  # little fill
            pattern = [(0, 0.8, root), (1, 0.4, root + 3), (1.5, 0.4, root + 5), (2, 0.8, root + 7), (3, 0.4, root + 10), (3.5, 0.4, approach)]
        for bt, d, m in pattern:
            dur = d * BEAT
            n = int((dur + 0.08) * SR)
            tt = np.arange(n) / SR
            hz = midi_hz(m)
            ph = (hz * tt) % 1
            sig = 0.6 * (2 * np.abs(2 * ph - 1) - 1) + 0.4 * np.sign(np.sin(2 * np.pi * ph)) * 0.5
            sig += 0.5 * np.sin(2 * np.pi * hz * tt)
            env = adsr(n, a=0.004, d=0.18, s=0.55, r=0.06, length=dur)
            place(tr, t_of(bar, bt), sig * env)
    return loop_lowpass(tr, 900, 4)


def ep_note(m, dur, vel):
    """Electric-piano-ish tone: a few sine partials with a bell-like attack and tremolo."""
    n = int((dur + 0.6) * SR)
    t = np.arange(n) / SR
    hz = midi_hz(m)
    sig = (np.sin(2 * np.pi * hz * t) + 0.35 * np.sin(2 * np.pi * 2 * hz * t) * np.exp(-t * 6)
           + 0.12 * np.sin(2 * np.pi * 7.1 * hz * t) * np.exp(-t * 25))
    env = adsr(n, a=0.003, d=0.6, s=0.35, r=0.35, length=dur)
    return sig * env * vel * (1 + 0.12 * np.sin(2 * np.pi * 4.6 * t))


def ep_track():
    left = np.zeros(N)
    right = np.zeros(N)
    for bar, name in enumerate(PROG):
        voicing = CHORDS[name][1]
        stabs = [(0, 1.3, 0.9), (1.5, 0.35, 0.55), (2.5, 1.2, 0.75)]
        if bar % 2 == 1:
            stabs = [(0.5, 1.0, 0.7), (2, 0.35, 0.5), (2.5, 1.3, 0.8)]
        for bt, d, vel in stabs:
            for j, m in enumerate(voicing):
                s = ep_note(m, d * BEAT, vel * 0.25)
                start = t_of(bar, bt) + j * 0.006  # a hint of strum
                pan = 0.35 + 0.1 * j
                place(left, start, s * (1 - pan))
                place(right, start, s * pan)
    return loop_lowpass(left, 3500), loop_lowpass(right, 3500)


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
    sig *= np.minimum(1, t / 0.002)
    return sig * vel


def lute_track():
    left = np.zeros(N)
    right = np.zeros(N)
    for bar, name in enumerate(PROG):
        if not (bar < 8 or 16 <= bar < 24):
            continue
        root, v = CHORDS[name]
        tones = [root + 12, v[0], v[1], v[2], v[3], v[2], v[1], v[0]]
        for k in range(8):  # swung 8ths
            bt = k * 0.5
            vel = 0.22 if k % 2 == 0 else 0.15
            s = pluck(tones[k], vel)
            pan = 0.3 if k % 2 else 0.7
            place(left, t_of(bar, bt), s * (1 - pan))
            place(right, t_of(bar, bt), s * pan)
    return left, right


def drums_track():
    tr = np.zeros(N)
    nk = int(0.35 * SR)
    t = np.arange(nk) / SR
    kick = np.sin(2 * np.pi * np.cumsum(45 + 90 * np.exp(-t * 30)) / SR) * np.exp(-t * 9)
    ns = int(0.25 * SR)
    t2 = np.arange(ns) / SR
    snare = bandpass(rng.uniform(-1, 1, ns), 900, 6000) * np.exp(-t2 * 18) * 0.7
    snare += np.sin(2 * np.pi * 185 * t2) * np.exp(-t2 * 25) * 0.4
    rim = bandpass(rng.uniform(-1, 1, int(0.05 * SR)), 1500, 5000) * np.exp(-np.arange(int(0.05 * SR)) / SR * 80)
    nh = int(0.06 * SR)
    hat = highpass(rng.uniform(-1, 1, nh), 7000) * np.exp(-np.arange(nh) / SR * 70)
    no = int(0.3 * SR)
    ohat = highpass(rng.uniform(-1, 1, no), 6500) * np.exp(-np.arange(no) / SR * 12)
    for bar in range(BARS):
        breakdown = 16 <= bar < 20
        if not breakdown:
            for bt in (0, 2, 2.5):
                place(tr, t_of(bar, bt), kick * (0.9 if bt != 2.5 else 0.55))
            for bt in (1, 3):
                place(tr, t_of(bar, bt), snare * 0.55)
        else:
            for bt in (1, 3):
                place(tr, t_of(bar, bt), rim * 0.4)
        for k in range(8):
            bt = k * 0.5
            if bar % 2 == 1 and bt == 3.5:
                place(tr, t_of(bar, bt), ohat * 0.18)
            else:
                place(tr, t_of(bar, bt), hat * (0.22 if k % 2 else 0.13))
    return tr


def reverb(x, seconds=1.6, mix=0.18):
    n = int(seconds * SR)
    t = np.arange(n) / SR
    ir = rng.uniform(-1, 1, n) * np.exp(-t * 4.2)
    ir = lowpass(ir, 4000)
    ir /= np.sqrt(np.sum(ir ** 2))
    # The track is a loop: reverb it as one, so the tail of the end flows into the start.
    wet = fftconvolve(np.concatenate([x, x]), ir)[N: 2 * N]
    return x + mix * wet


def render():
    lead_l, lead_r = lead_track()
    ep_l, ep_r = ep_track()
    lute_l, lute_r = lute_track()
    bass = bass_track()
    drums = drums_track()
    left = 0.30 * lead_l + 1.1 * ep_l + 2.2 * lute_l + 0.28 * bass + 0.7 * drums
    right = 0.30 * lead_r + 1.1 * ep_r + 2.2 * lute_r + 0.28 * bass + 0.7 * drums
    left, right = reverb(left), reverb(right)
    # gentle warmth + soft clip, then normalise
    left, right = loop_lowpass(left, 9000), loop_lowpass(right, 9000)
    st = np.stack([left, right], axis=1)
    st = np.tanh(st * 1.2)
    st *= 0.89 / np.max(np.abs(st))
    return st


def write_wav(path, st):
    data = (np.clip(st, -1, 1) * 32767).astype('<i2')
    with wave.open(path, 'wb') as w:
        w.setnchannels(2)
        w.setsampwidth(2)
        w.setframerate(SR)
        w.writeframes(data.tobytes())


def main():
    ap = argparse.ArgumentParser()
    root = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
    ap.add_argument('--out', default=os.path.join(root, 'apps', 'web', 'public', 'sounds', 'music-loop.mp3'))
    ap.add_argument('--wav', help='also write the plain loop as WAV here')
    a = ap.parse_args()
    st = render()
    p = int(PAD * SR)
    padded = np.concatenate([st[-p:], st, st[:p]])
    if a.wav:
        write_wav(a.wav, st)
    with tempfile.TemporaryDirectory() as d:
        tmp = os.path.join(d, 'loop.wav')
        write_wav(tmp, padded)
        subprocess.run(['ffmpeg', '-hide_banner', '-loglevel', 'error', '-y', '-i', tmp, '-c:a', 'libmp3lame', '-b:a', '96k', a.out], check=True)
    print(f'wrote {a.out} ({os.path.getsize(a.out) // 1024} KB, loop {LOOP:.1f} s + {PAD} s padding each side)')


if __name__ == '__main__':
    main()
