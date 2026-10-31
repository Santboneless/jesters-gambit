"""
"Counting Tricks": the in-game "thinking" music, an original 90-second seamless loop.

Mood: calm and a little mysterious, for deciding a bid or which card to play. Slow (80 BPM, straight
time), soft pads, a harp arpeggio, a quiet clock-like tick-tock, a deep bass and a few music-box
phrases. It stays mostly out of the 1–5 kHz range where the card sounds live, so the game's sound
effects sit clearly on top. 30 bars of 4/4 = exactly 90 s. Everything is synthesised; no samples.

    python tools/music/compose_thinking.py            # writes apps/web/public/sounds/music-game.mp3
    python tools/music/compose_thinking.py --wav x.wav

Like compose.py, the MP3 has 0.5 s of wrap-around padding on each side for gapless looping.
"""
import argparse
import os
import subprocess
import tempfile
import wave

import numpy as np
from scipy.signal import butter, fftconvolve, sosfilt

SR = 44100
BPM = 80
BEAT = 60 / BPM
BAR = 4 * BEAT
BARS = 30
LOOP = BARS * BAR  # 90.0 s
N = int(round(LOOP * SR))
PAD = 0.5

rng = np.random.default_rng(11)


def midi_hz(m):
    return 440.0 * 2 ** ((np.asarray(m, dtype=float) - 69) / 12)


def t_of(bar, beat):
    return (bar * 4 + beat) * BEAT


def lowpass(x, hz, order=2):
    return sosfilt(butter(order, hz, 'low', fs=SR, output='sos'), x)


def highpass(x, hz, order=2):
    return sosfilt(butter(order, hz, 'high', fs=SR, output='sos'), x)


def bandpass(x, lo, hi, order=2):
    return sosfilt(butter(order, [lo, hi], 'band', fs=SR, output='sos'), x)


def loop_filter(fn, x, *args):
    """Filter a whole looping track so its start already 'knows' its end."""
    return fn(np.concatenate([x, x]), *args)[len(x):]


def place(track, start_s, sig):
    i = int(round(start_s * SR)) % N
    n = len(sig)
    end = min(N, i + n)
    track[i:end] += sig[: end - i]
    if i + n > N:
        track[: i + n - N] += sig[end - i:]


def env_ar(n, attack, release_start, release):
    t = np.arange(n) / SR
    up = np.clip(t / attack, 0, 1)
    down = np.clip(1 - (t - release_start) / release, 0, 1)
    return up * np.where(t > release_start, down, 1)


# ---- harmony: (bass root, pad voicing) ----------------------------------------------------
CHORDS = {
    'Dm9': (38, [57, 60, 64, 65, 69]),
    'Em7': (40, [55, 59, 62, 67]),
    'Fmaj7#11': (41, [57, 60, 64, 71]),
    'A7sus': (45, [55, 62, 64, 69]),
    'Bbmaj7': (46, [57, 62, 65, 69]),
    'Am7': (45, [55, 60, 64, 67]),
    'Gm9': (43, [57, 58, 62, 65]),
    'A7': (45, [55, 61, 64, 67]),
    'G6': (43, [59, 62, 64, 67]),
    'C6': (48, [57, 60, 64, 67]),
}
PROG = (
    ['Dm9', 'Dm9', 'Em7', 'Em7', 'Fmaj7#11', 'Fmaj7#11', 'Em7', 'A7sus']  # A
    + ['Bbmaj7', 'Bbmaj7', 'Am7', 'Am7', 'Gm9', 'Gm9', 'A7sus', 'A7']  # B
    + ['Dm9', 'Dm9', 'Em7', 'Em7', 'Fmaj7#11', 'G6', 'Em7', 'A7sus']  # A2
    + ['Bbmaj7', 'C6', 'Am7', 'Dm9', 'Gm9', 'A7sus']  # C, back to the top
)
assert len(PROG) == BARS

# music-box phrases: (bar, beat, beats, midi)
MELODY = [
    # B: a question...
    (8, 0, 1.5, 81), (8, 1.5, 0.5, 79), (8, 2, 2, 77),
    (9, 1, 1, 76), (9, 2, 2, 74),
    (10, 0, 1.5, 76), (10, 1.5, 0.5, 79), (10, 2, 2, 84),
    (11, 2, 2, 83),
    (12, 0, 1, 82), (12, 1, 1, 81), (12, 2, 2, 77),
    (13, 2, 1, 74), (13, 3, 1, 77),
    (14, 0, 3, 76),
    (15, 0, 1, 73), (15, 1, 1, 76), (15, 2, 2, 79),
    # A2: ...and an answer
    (16, 0, 2, 77), (16, 2, 1, 76), (16, 3, 1, 74),
    (17, 0, 3, 69),
    (18, 0, 1, 71), (18, 1, 1, 74), (18, 2, 2, 79),
    (19, 2, 2, 76),
    (20, 0, 1.5, 76), (20, 1.5, 0.5, 77), (20, 2, 2, 83),
    (21, 0, 2, 81), (21, 2, 2, 79),
    (22, 0, 2, 79), (22, 2, 2, 74),
    (23, 0, 4, 76),
    # C: a few last notes
    (25, 0, 2, 79), (25, 2, 2, 76),
    (27, 0, 4, 77),
    (29, 0, 2, 76), (29, 2, 2, 73),
]


def pad_track():
    """Warm pad: detuned sine/triangle pairs with slow swells, low-passed."""
    left = np.zeros(N)
    right = np.zeros(N)
    bar = 0
    while bar < BARS:
        name = PROG[bar]
        span = 1
        while bar + span < BARS and PROG[bar + span] == name:
            span += 1
        dur = span * BAR
        n = int((dur + 1.5) * SR)
        t = np.arange(n) / SR
        env = env_ar(n, 1.2, dur, 1.5)
        for j, m in enumerate(CHORDS[name][1]):
            hz = midi_hz(m)
            for side, cents in ((left, -5), (right, 5)):
                f = hz * 2 ** (cents / 1200)
                ph = f * t + rng.uniform()
                tri = 2 * np.abs(2 * (ph % 1) - 1) - 1
                sig = 0.6 * np.sin(2 * np.pi * ph) + 0.4 * tri
                sig *= 1 + 0.08 * np.sin(2 * np.pi * (0.2 + 0.05 * j) * t)  # slow shimmer
                place(side, t_of(bar, 0), sig * env * 0.07)
        bar += span
    return loop_filter(lowpass, left, 1100), loop_filter(lowpass, right, 1100)


def harp(m, vel, length=1.6):
    n = int(length * SR)
    t = np.arange(n) / SR
    hz = midi_hz(m)
    sig = np.zeros(n)
    for h in range(1, 7):
        if h * hz > 6000:
            break
        sig += (0.7 ** h) * np.sin(2 * np.pi * h * hz * t + rng.uniform(0, 6)) * np.exp(-t * (1.6 + 1.5 * h))
    return sig * np.minimum(1, t / 0.003) * vel


def harp_track():
    """Gentle rising-and-falling arpeggio in 8ths, thinning out in places."""
    left = np.zeros(N)
    right = np.zeros(N)
    for bar, name in enumerate(PROG):
        root, v = CHORDS[name]
        tones = [root + 12, v[0], v[1], v[2], v[-1] + 0, v[2], v[1], v[0]]
        sparse = bar in (8, 9, 16, 17, 24, 25)  # leave room when the melody starts
        for k in range(8):
            if sparse and k % 2:
                continue
            if bar % 4 == 3 and k >= 6:
                continue  # breathe at the end of each 4-bar phrase
            vel = 0.16 if k == 0 else 0.1
            s = harp(tones[k], vel)
            pan = 0.35 + 0.3 * (k / 7)
            place(left, t_of(bar, k * 0.5), s * (1 - pan))
            place(right, t_of(bar, k * 0.5), s * pan)
    return left, right


def bass_track():
    tr = np.zeros(N)
    for bar, name in enumerate(PROG):
        root = CHORDS[name][0]
        hits = [(0, 2.6, root - 12 if root > 40 else root)]
        if bar % 2 == 1:
            hits.append((3, 0.9, root + 7 - (12 if root > 40 else 0)))
        for bt, d, m in hits:
            dur = d * BEAT
            n = int((dur + 0.4) * SR)
            t = np.arange(n) / SR
            hz = midi_hz(m + 12)
            sig = np.sin(2 * np.pi * hz * t) + 0.25 * np.sin(2 * np.pi * 2 * hz * t)
            place(tr, t_of(bar, bt), sig * env_ar(n, 0.03, dur, 0.4) * 0.5)
    return loop_filter(lowpass, tr, 400)


def clock_track():
    """A quiet tick-tock on every beat (higher on 1 and 3), plus a soft shaker on the 8ths."""
    tr = np.zeros(N)
    nb = int(0.06 * SR)
    t = np.arange(nb) / SR
    tick = np.sin(2 * np.pi * 1250 * t) * np.exp(-t * 90)
    tock = np.sin(2 * np.pi * 950 * t) * np.exp(-t * 90)
    ns = int(0.09 * SR)
    shaker = bandpass(rng.uniform(-1, 1, ns), 5000, 9000) * np.exp(-np.arange(ns) / SR * 40)
    for bar in range(BARS):
        quiet = bar >= 26  # fade the clock a little in the last section
        for b in range(4):
            place(tr, t_of(bar, b), (tick if b % 2 == 0 else tock) * (0.07 if quiet else 0.1))
        for k in range(8):
            place(tr, t_of(bar, k * 0.5), shaker * (0.03 if k % 2 else 0.018))
    return tr


def musicbox(m, dur, vel):
    n = int((dur + 1.2) * SR)
    t = np.arange(n) / SR
    hz = midi_hz(m)
    sig = (np.sin(2 * np.pi * hz * t) * np.exp(-t * 1.6)
           + 0.25 * np.sin(2 * np.pi * 3 * hz * t) * np.exp(-t * 5)
           + 0.08 * np.sin(2 * np.pi * 5.4 * hz * t) * np.exp(-t * 12))
    return sig * np.minimum(1, t / 0.002) * env_ar(n, 0.002, dur, 1.0) * vel


def melody_track():
    left = np.zeros(N)
    right = np.zeros(N)
    for bar, bt, d, m in MELODY:
        s = musicbox(m - 12, d * BEAT, 0.22)  # one octave down: soft, below the card sounds
        place(left, t_of(bar, bt), s * 0.55)
        place(right, t_of(bar, bt), s * 0.45)
        # a faint echo a dotted 8th later
        place(left, t_of(bar, bt) + 0.75 * BEAT, s * 0.12)
        place(right, t_of(bar, bt) + 0.75 * BEAT, s * 0.16)
    return left, right


def reverb(x, seconds=2.6, mix=0.32):
    n = int(seconds * SR)
    t = np.arange(n) / SR
    ir = rng.uniform(-1, 1, n) * np.exp(-t * 2.6)
    ir = lowpass(ir, 3000)
    ir /= np.sqrt(np.sum(ir ** 2))
    wet = fftconvolve(np.concatenate([x, x]), ir)[N: 2 * N]
    return x + mix * wet


def render():
    pad_l, pad_r = pad_track()
    harp_l, harp_r = harp_track()
    mel_l, mel_r = melody_track()
    bass = bass_track()
    clock = clock_track()
    left = 1.0 * pad_l + 2.2 * harp_l + 2.0 * mel_l + 0.22 * bass + 2.4 * clock
    right = 1.0 * pad_r + 2.2 * harp_r + 2.0 * mel_r + 0.22 * bass + 2.4 * clock
    left, right = reverb(left), reverb(right)
    # Make room for the sound effects: roll off the highs and dip the presence range.
    def carve(x):
        x = loop_filter(lowpass, x, 5000)
        presence = loop_filter(bandpass, x, 1500, 4500)
        return x - 0.45 * presence
    st = np.stack([carve(left), carve(right)], axis=1)
    st = np.tanh(st * 1.1)
    st *= 0.85 / np.max(np.abs(st))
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
    ap.add_argument('--out', default=os.path.join(root, 'apps', 'web', 'public', 'sounds', 'music-game.mp3'))
    ap.add_argument('--wav')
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
