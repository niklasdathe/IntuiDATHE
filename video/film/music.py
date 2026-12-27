"""The film's music, made from nothing but numpy, in time with the scenes of story.json.

    python3 music.py <story.json> <out.wav>

One four-bar turn of chords (Dm9, Bbmaj7, Fmaj7, C6) runs through the film. Which instruments play
follows the scenes: quiet while the part is an idea, everything when the lathe cuts, held chords
at the end. Seeded, so the same story always gives the same file.
"""
import json
import sys
import wave

import numpy as np

SR = 44100
story = json.loads(open(sys.argv[1], encoding="utf-8").read())
BEAT = 60 / story["bpm"]
beats = sum(s["beats"] for s in story["scenes"])
N = int((beats * BEAT) * SR)
rng = np.random.default_rng(7)

CHORDS = [(38, (53, 57, 60, 64)), (34, (53, 57, 58, 62)), (41, (52, 57, 60, 65)), (36, (52, 55, 57, 64))]
# what plays in a scene: pad, bass, pluck, kick, clap, hat, and how open the sound is (0 to 1)
QUIET, LIGHT = dict(pad=1, pluck=.5, bright=.25), dict(pad=.9, bass=.7, pluck=.9, hat=.4, bright=.45)
DRIVE = dict(pad=.7, bass=1, pluck=.9, kick=.9, hat=.7, clap=.6, bright=.6)
FULL = dict(pad=.9, bass=1, pluck=1, kick=1, hat=1, clap=1, bright=1)
PLAY = {"sketch": QUIET, "revolve": LIGHT, "app": DRIVE, "lathe": FULL, "cards": FULL, "pawn": dict(pad=1, bass=.6, pluck=.8, bright=.7), "parts": dict(pad=1, bass=.8, pluck=.9, hat=.5, bright=.8), "end": dict(pad=1, pluck=.4, bright=.4)}
BREAK = {"scan": dict(pad=1, bass=.6, pluck=.8, hat=.5, bright=.5)}   # scenes with their own mood, by id

freq = lambda note: 440 * 2 ** ((note - 69) / 12)


def lowpass(x, cut):
    """Second-order low-pass drawn in the frequency domain; `cut` in Hz."""
    f = np.fft.rfftfreq(len(x), 1 / SR)
    return np.fft.irfft(np.fft.rfft(x) / (1 + (f / cut) ** 2), len(x))


def saw(f, n, detune=0.0):
    t = np.arange(n) / SR
    return 2 * ((f * (1 + detune) * t + rng.random()) % 1) - 1


def env(n, attack, decay=None, release=0.02):
    t = np.arange(n) / SR
    e = np.minimum(1, t / attack)
    if decay:
        e = e * np.exp(-t / decay)
    return e * np.minimum(1, (n / SR - t) / release)


def add(track, at, sound, pan=0.0):
    i = int(at * SR)
    k = min(len(sound), N - i)
    if k > 0:
        track[0, i:i + k] += sound[:k] * (1 - pan)
        track[1, i:i + k] += sound[:k] * (1 + pan)


# every instrument on its own track, then switched by scene
tracks = {k: np.zeros((2, N)) for k in ("pad", "bass", "pluck", "kick", "clap", "hat")}
BAR = 4 * BEAT
n_bar = int((BAR + 0.5) * SR)
pads = [[sum(saw(freq(m), n_bar, d) for m in notes for d in ds) * env(n_bar, 0.35, release=0.5) * 0.035 for ds in ((-.004, .002), (-.002, .004))] for _, notes in CHORDS]
pads = [[lowpass(s, 2400) for s in p] for p in pads]


def pluck(note, length=0.45):
    n = int(length * SR)
    t = np.arange(n) / SR
    x = sum(np.sin(2 * np.pi * freq(note) * h * t) * np.exp(-t * (6 + 5 * h)) / h for h in (1, 2, 3, 4))
    return x * env(n, 0.003) * 0.16


def bass(note, length):
    n = int(length * SR)
    x = lowpass(saw(freq(note), n), 320) + 0.7 * np.sin(2 * np.pi * freq(note) * np.arange(n) / SR)
    return x * env(n, 0.006, 0.35) * 0.30


t = np.arange(int(0.32 * SR)) / SR
KICK = np.sin(2 * np.pi * (48 * t + 34 / 9 * (1 - np.exp(-t * 34)))) * np.exp(-t * 11) * 0.62
t = np.arange(int(0.25 * SR)) / SR
noise = rng.standard_normal(len(t))
CLAP = (lowpass(noise, 5200) - lowpass(noise, 900)) * (np.exp(-t * 26) + 0.5 * np.exp(-np.abs(t - 0.012) * 300)) * 0.26
t = np.arange(int(0.07 * SR)) / SR
noise = rng.standard_normal(len(t))
HAT = (noise - lowpass(noise, 7000)) * np.exp(-t * 75) * 0.17

PATTERN = (0, 2, 1, 3, 2, 1, 3, 2)
for b in range(int(np.ceil(beats / 4))):
    root, notes = CHORDS[b % 4]
    at = b * BAR
    i = int(at * SR)
    for side in (0, 1):
        k = min(n_bar, N - i)
        tracks["pad"][side, i:i + k] += pads[b % 4][side][:k]
    for q in range(8):
        add(tracks["bass"], at + q * BEAT / 2, bass(root if q % 4 != 3 else root + 12, BEAT * 0.48))
        add(tracks["pluck"], at + q * BEAT / 2, pluck(notes[PATTERN[q]] + (12 if q in (3, 6) else 0)), pan=-0.35 if q % 2 else 0.35)
        add(tracks["hat"], at + (q + 0.5) * BEAT / 2, HAT * (1.0 if q % 2 else 0.6), pan=0.15)
    for q in range(4):
        add(tracks["kick"], at + q * BEAT, KICK)
    for q in (1, 3):
        add(tracks["clap"], at + q * BEAT, CLAP)

# an echo on the plucks, and room on pad and plucks
d = int(0.75 * BEAT * SR)
for g, n in ((0.38, 1), (0.15, 2)):
    tracks["pluck"][:, n * d:] += g * tracks["pluck"][::-1, :-n * d]
tail = rng.standard_normal((2, int(1.6 * SR))) * np.exp(-np.arange(int(1.6 * SR)) / SR * 3.6)
tail /= np.sqrt((tail ** 2).sum(1, keepdims=True))
size = 2 ** int(np.ceil(np.log2(N + tail.shape[1])))
for name, wet in (("pad", 0.25), ("pluck", 0.35), ("clap", 0.25)):
    for side in (0, 1):
        tracks[name][side] += wet * np.fft.irfft(np.fft.rfft(tracks[name][side], size) * np.fft.rfft(tail[side], size), size)[:N]

# the kick makes room for itself
phase = (np.arange(N) / SR % BEAT) / BEAT
duck = 1 - 0.45 * np.exp(-phase * 5)

# levels over the film, changing within a twelfth of a second at the cuts
level = {k: np.zeros(N) for k in (*tracks, "bright")}
at = 0
for s in story["scenes"]:
    a, b = int(at * BEAT * SR), int((at + s["beats"]) * BEAT * SR)
    for k in level:
        level[k][a:b] = BREAK.get(s["id"], PLAY[s["kind"]]).get(k, 0)
    at += s["beats"]
w = int(0.08 * SR)
for k in level:
    c = np.cumsum(np.concatenate([np.full(w, level[k][0]), level[k]]))
    level[k] = (c[w:] - c[:-w]) / w

mix = np.zeros((2, N))
for name, tr in tracks.items():
    for side in (0, 1):
        x = tr[side]
        if name in ("pad", "pluck"):
            x = lowpass(x, 700) * (1 - level["bright"]) + x * level["bright"]
        mix[side] += x * level[name] * (1 - level["kick"] * (1 - duck) if name in ("pad", "bass", "pluck") else 1)

fade = np.ones(N)
fade[: int(0.6 * SR)] = np.linspace(0, 1, int(0.6 * SR))
fade[-int(3 * SR):] = np.linspace(1, 0, int(3 * SR)) ** 1.5
mix = np.tanh(mix * fade * 1.5)
mix *= 0.72 / np.abs(mix).max()
with wave.open(sys.argv[2], "wb") as f:
    f.setnchannels(2)
    f.setsampwidth(2)
    f.setframerate(SR)
    f.writeframes((mix.T * 32767).astype("<i2").tobytes())
print(f"{N / SR:.1f} s of music")
