# /// script
# requires-python = ">=3.11"
# dependencies = ["numpy", "scipy", "imageio-ffmpeg", "pyloudnorm"]
# ///
"""Relay Six • original score for Saintgits FPS. Render with `uv run tools/score.py`.

All instruments, amps and rooms are synthesized here. The game plays the two
renders on one clock. Pass --mix FILE.mp3 to also print the listening version.
"""

import argparse
import subprocess
from functools import lru_cache
from pathlib import Path

import imageio_ffmpeg
import numpy as np
import pyloudnorm as pyln
from scipy import signal

SR = 44100
STEP = 60 / 120 / 4  # sixteenths
BAR = 16 * STEP
LENGTH = 48 * BAR
N = int(LENGTH * SR)
TAU = 2 * np.pi
rng = np.random.default_rng(601)
uniform = rng.uniform
sin, exp = np.sin, np.exp


def time(seconds):
    return np.arange(round(SR * seconds)) / SR


def noise(t):
    return rng.standard_normal(len(t))


def pitch(note):
    return TAU * 440 * 2 ** ((note - 69) / 12)


def filt(x, lo=0, hi=0, order=2):
    cutoff = [lo, hi] if lo and hi else lo or hi
    kind = 'bandpass' if lo and hi else 'highpass' if lo else 'lowpass'
    return signal.sosfilt(signal.butter(order, cutoff, kind, fs=SR, output='sos'), x, axis=0)


def env(t, attack, release):
    return np.minimum(1, t / attack) * np.minimum(1, (t[-1] - t) / release)


def stereo():
    return np.zeros((N, 2), np.float32)


def put(track, at, sound, gain=1, pan=0):
    # Fold ambience and note tails into the start on the same musical grid.
    i = round(SR * at) % N
    lr = gain * np.sqrt([1 - pan, 1 + pan])
    buf = sound[:, None] * lr if sound.ndim == 1 else sound * lr
    part = min(len(sound), N - i)
    track[i:i+part] += buf[:part]
    if part < len(sound):
        track[:len(sound)-part] += buf[part:]


def space(track, decay, lo, hi, predelay):
    # Diffuse tail behind a few hard reflections. Separate IRs for each side.
    t = time(decay)
    out = stereo()
    for ch in range(2):
        ir = noise(t) * exp(-6.9 * t / decay) * env(t, .024, .05)
        ir /= np.linalg.norm(ir)
        for ms, amp in [(17, .43), (28, -.28), (39, .24), (72, -.19)]:
            ir[round(SR * .001 * (ms + uniform(-4, 4)))] += amp
        ir = filt(ir, lo, hi)
        wet = signal.oaconvolve(track[:, ch] + .27 * track[:, 1-ch], ir.astype('f'))
        wet[:len(ir)-1] += wet[N:]
        out[:, ch] = np.roll(wet[:N], round(predelay * SR))
    return out


# Root movement and upper voicings. Keep D and A ringing across the changes;
# the Eb above the D pedal returns as the low guitar answer in the last line.
D, F, G, A, Bb, C, Eb = 26, 29, 31, 33, 34, 24, 27
ROOTS = [
    D, D, D, D, Bb, Bb, G, Eb,
    D, D, F, C, Bb, Bb, Eb, D,
    G, Bb, D, D, F, C, G, A,
    D, D, D, D, Bb, C, Eb, A,
    D, D, Bb, Bb, F, G, Eb, A,
    D, D, D, Bb, G, Eb, D, D,
]
CHORDS = {
    D: (50, 57, 60, 65), Eb: (51, 58, 62, 69), F: (53, 60, 64, 69),
    G: (50, 58, 62, 69), A: (52, 57, 61, 67), Bb: (53, 57, 62, 72),
    C: (48, 55, 62, 64),
}

# The rhythm guitarist and bass player share stops. Each entry is an onset,
# length, and optional fret offset. The two takes don't share pick attacks.
RIFF = {
    'a': [(0, 2), (3, .8), (5, .7), (6, 3), (10, 1), (13, 2, 1)],
    'b': [(0, 1), (2, .7), (3, 2), (7, 1), (10, 3, 7), (14, 1, 3)],
    'c': [(0, 5), (6, 1), (9, .8), (11, 3), (15, .7)],
    'd': [(0, 3), (5, .8), (6, 2), (10, .75), (11, .75), (12, 2)],
    'e': [(0, 6), (7, .8), (10, 4)],
    'f': [(0, 2), (3, 1), (6, 1), (8, 2), (11, .8), (13, .8), (14, 1)],
    'g': [(0, 1), (1, .65), (3, 1), (6, 2), (9, 1), (10, .7), (12, 3)],
    'h': [(0, 7), (10, 1), (12, 1), (14, 1)],
    'i': [(0, 11), (14, 1)],
    'j': [(0, 3), (6, 4), (12, 2)],
    'k': [(0, 1.8), (3, .75), (6, 2), (9, .8), (10, .8, 1), (13, 1, 1), (14, .7)],
    'l': [(0, 2), (4, 1), (6, .8), (8, 1), (9.333, 1), (10.667, 1), (12, 1.5)],
    'm': [(0, 4), (6, .8), (7, .7), (9, .7), (11, 2, 3), (14, 1, 1)],
    'n': [(0, 1), (3, .75), (5, .7), (6, 4)],
}
PART = 'abak' 'eceh' 'gkfd' 'cglb' 'eeij' 'cfel' 'ijjj' 'cdhl' 'akcf' 'fgeh' 'gbaf' 'dlmn'


def bass(note, duration, bite):
    t = time(duration + .049)
    p = pitch(note) * (t + .0018 * (1 - exp(-t / .016)))
    snap = exp(-t / .048)
    # The upper oscillators growl while the centre fundamental stays clean.
    mod = (1.35 * bite * snap + .38) * sin(p * 2.003)
    reed = sin(p * 2 + mod) + .48 * sin(p * 3.005 + .5 * sin(p * 4.02))
    grit = filt(np.tanh(2.7 * reed + .35 * sin(p)), 85, 1800)
    sub = sin(p) + .33 * sin(p * 2)
    return (sub + (.47 + bite * snap) * grit) * env(t, .004, .051) * (.78 + .22 * snap)


@lru_cache(maxsize=144)
def string(note, steps, take, variant):
    """Steel string with pickup and picking-position combs, then palm damping."""
    t = time(steps * STEP + .034)
    damped = steps <= 2
    omega = pitch(note + [-.041, .035][take] + uniform(-.023, .023))
    p = omega * (t + uniform(.00055, .0013) * (1 - exp(-t / .031)))
    attack = uniform(.074, .165)
    pickup = [.18, .123][take]
    x = np.zeros_like(t)
    for h in range(1, min(52, int(12000 * TAU / omega))):
        level = sin(np.pi * h * attack) * sin(np.pi * h * pickup) / h ** 1.25
        rate = (8.5 if damped else .95) + (.205 if damped else .047) * h ** 1.45
        x += level * sin(h * p * (1 + .000019 * h * h)) * exp(-t * rate)
    scrape = filt(noise(t), 1000, 7300) * exp(-t / .0055)
    return (x + .1 * scrape) * env(t, .0008, .038)


def cabinet(x):
    # Staggered drive stages into a closed-back speaker and off-axis mic.
    x = np.tanh(9 * filt(x, 85, 6800) + .13) - np.tanh(.13)
    x = np.tanh(2.6 * filt(x, 130, 4800))
    eq = signal.firwin2(1025, [0, 50, 105, 160, 380, 630, 960, 1600, 2250, 3100,
                               3750, 4400, 5350, 7000, SR/2],
                        [0, .07, 1.15, .95, .48, .34, .53, .57, .32, .42,
                         .23, .28, .061, .003, 0], fs=SR)
    return signal.oaconvolve(x, eq[:, None], mode='same', axes=0)


def rhythm():
    low, guitars = stereo(), stereo()
    for bar, (root, pattern) in enumerate(zip(ROOTS, PART, strict=True)):
        thin = 24 <= bar < 28
        for index, (step, length, *offset) in enumerate(RIFF[pattern]):
            at = bar * BAR + step * STEP
            note = root + (offset[0] if offset else 0)
            accent = 1 if index == 0 else .91 if length >= 2 else uniform(.56, .8)
            put(low, at, bass(note, length * STEP, .25 if thin else .8), accent)
            if thin and index != 0:
                continue
            fret = note + (24 if note < D else 12)
            for take, pan in enumerate([-1, 1]):
                delay = uniform(.001, .006) + take * .006
                for interval, amp, lag in [(0, 1, 0), (7, .76, .003), (12, .54, .0065)]:
                    if interval and length < 1:
                        continue
                    pick = string(fret + interval, length, take, (bar + index) % 3)
                    put(guitars, at + delay + lag, pick, accent * amp, pan)
    amp = cabinet(guitars)
    amp = .86 * amp + .14 * amp[:, ::-1]
    amp += .16 * space(amp, .69, 280, 4100, .009)
    return low, amp


# Six-note radio call: a rising fifth, the tritone back to Eb, then a retreat
# down through D and C. The second pass breaks off before the last two notes.
CALL = [(2, 62, 4), (7, 69, 5), (14, 63, 2), (16, 62, 7), (26, 60, 3), (30, 57, 7)]
LEAD = [
    (0, CALL),
    (4, [(0, 65, 8), (11, 64, 3), (14, 62, 10), (29, 57, 3), (32, 58, 10), (48, 55, 7)]),
    (8, CALL[:4]),
    (10, [(3, 65, 3), (7, 69, 6), (16, 67, 9), (28, 64, 3)]),
    (12, [(0, 62, 10), (11, 60, 2), (14, 57, 5), (25, 53, 4), (32, 55, 8), (44, 51, 3), (48, 50, 9)]),
    (16, [(6, 57, 3), (10, 58, 12), (25, 65, 4), (30, 64, 2), (32, 62, 14), (54, 57, 4)]),
    (20, [(0, 60, 6), (7, 65, 7), (16, 64, 6), (26, 67, 4), (32, 69, 10), (45, 67, 2), (48, 61, 7)]),
    (26, [(2, 50, 4), (7, 57, 5), (14, 51, 2), (16, 50, 13)]),
    (28, [(3, 53, 5), (10, 57, 3), (16, 55, 10), (30, 60, 2), (32, 58, 10), (48, 57, 5)]),
    (32, CALL[:4] + [(24, 65, 3), (28, 69, 3), (32, 72, 9), (44, 69, 4), (49, 65, 9)]),
    (36, [(0, 69, 6), (9, 72, 5), (16, 74, 11), (28, 69, 3), (32, 70, 7), (44, 67, 3), (48, 64, 5), (55, 61, 4)]),
    (40, [(2, 62, 4), (7, 69, 5), (14, 63, 2), (16, 62, 8), (29, 60, 2), (32, 57, 10), (48, 53, 8)]),
    (44, [(0, 55, 9), (13, 57, 2), (16, 58, 7), (26, 51, 4), (32, 50, 10)]),
]


def voice(note, steps, bend):
    t = time(steps * STEP + .16)
    # Slight pitch catch on the longer held notes. A darker octave shadows
    # the narrow unison; vibrato only sets in after the pick has died away.
    wobble = .0029 * sin(TAU * 4.65 * t) * (1 - exp(-t * 3))
    p = pitch(note) * np.cumsum(1 + wobble + bend * exp(-t / .042)) / SR
    bloom = 1 - exp(-t / .06)
    x = sum(sin(p * d + (.2 + .38 * bloom) * sin(p * d * 2)) for d in (.996, 1, 1.005))
    x = np.tanh(.64 * x + .7 * sin(.5 * p) + .55 * sin(1.5 * p))
    x += .21 * sin(p * 2.01 + .16 * sin(p * 3)) * exp(-t / .22)
    return filt(x, 125, 2450) * env(t, .026, .184) * (.7 + .3 * exp(-t / .36))


def harmony():
    lead, haze, pulse = stereo(), stereo(), stereo()
    for bar, phrase in LEAD:
        for i, (step, note, length) in enumerate(phrase):
            bend = -.105 if length > 4 and i % 2 else .019
            level = .73 if bar in (12, 26, 28, 44) else 1
            put(lead, bar * BAR + step * STEP + .009, voice(note, length, bend),
                level * (.78 if length <= 3 else 1), .095 * (-1)**i)
    # Crossed, progressively darker tape repeats.
    echo = filt(lead, 385, 1750).astype('f')
    for beats, gain in [(3, .27), (6, .15), (9, .08)]:
        lead += gain * np.roll(echo, round(beats * STEP * SR), axis=0)
        echo = echo[:, ::-1]
    lead += .39 * space(lead, 3.9, 340, 3300, .045)
    for bar, root in enumerate(ROOTS):
        chord = CHORDS[root]
        t = time(BAR + 1.1)
        for j, note in enumerate(chord):
            for pan in (-.75, .75):
                p = pitch(note + uniform(-.095, .095)) * t + uniform(0, TAU)
                p += .73 * sin(t * uniform(3, 6))
                tone = sin(p) + .36 * sin(2 * p) + .20 * sin(3 * p) + .13 * sin(4 * p)
                gain = .26 if j < 3 else .13
                put(haze, bar * BAR - .32, tone * env(t, .86, 1.09), gain, pan)
        # Short muted, pulsing overtones. Isolate them for four bars in the break.
        for k, ix in enumerate(['03012031', '02103213', '20312010', '03120132'][bar % 4]):
            if bar < 8 and k in (0, 2, 3, 6) or bar == 47 and k > 4:
                continue
            t = time(.34)
            p = pitch(chord[int(ix)] + (12 if 24 <= bar < 28 else 0)) * t
            x = sin(p + 1.4 * exp(-t / .036) * sin(p * 2.01)) + .32 * sin(p * 1.998)
            x *= exp(-t / (.104 if k % 3 == 0 else .053)) * env(t, .002, .035)
            gain = .87 if 23 <= bar < 28 else .46 if bar % 8 >= 4 else .31
            put(pulse, bar * BAR + k * 2 * STEP, x, gain, .45 * sin(k * 2.3))
    pulse += .29 * np.roll(pulse[:, ::-1], round(3 * STEP * SR), axis=0)
    pulse += .21 * space(pulse, 1.5, 430, 3400, .021)
    return lead, haze, pulse


def kick():
    t = time(.49)
    p = TAU * (48 * t + 2.5 * (1 - exp(-t / .028)) + .51 * (1 - exp(-t / .002)))
    body = sin(p) + .15 * sin(2 * p - .5)
    tap = filt(noise(t), 900, 4600) * exp(-t / .004)
    return np.tanh(2.8 * body * exp(-t / .09) + 1.1 * tap) * env(t, .0003, .07)


def snare():
    t = time(.46)
    f = uniform(176, 183)
    shell = sin(TAU * (t * f + .69 * (1 - exp(-t / .012)))) * exp(-t / .074)
    head = .48 * sin(TAU * t * f * 1.54) * exp(-t / .041)
    wire = filt(noise(t), 970, 9900) * exp(-t / .087)
    for d in [.009, .016, .024]:
        wire += filt(noise(t), 600, 5300) * exp(-abs(t - d) / .008)
    return np.tanh(2 * (shell + head) + .85 * wire) * env(t, .0005, .066)


def air(open_hat):
    t = time(.52 if open_hat else .14)
    metal = sum(np.sign(sin(t * TAU * f)) for f in (411, 577, 761, 803, 1083, 1465))
    x = filt(.24 * metal + noise(t), 5700, 13500, 3)
    return x * exp(-t / (.108 if open_hat else uniform(.015, .034))) * env(t, .001, .025)


def piston():
    t = time(.29)
    x = sum(sin(t * TAU * f) * exp(-t / d) for f, d in [
        (374, .046), (821, .026), (1351, .065), (2471, .049), (3193, .021)])
    return np.tanh(.53 * x + noise(t) * exp(-t / .016)) * env(t, .0006, .045)


def drums():
    kicks, back, top = stereo(), stereo(), stereo()
    duck = np.ones(N, np.float32)
    t = time(.25)
    recovery = 1 - .77 * exp(-t / .087) * env(t, .001, .034)
    thump = kick()
    for bar, pattern in enumerate(PART):
        start = bar * BAR
        half = bar < 8 or 16 <= bar < 20 or 24 <= bar < 30 or bar >= 44
        broken = 24 <= bar < 27
        down = [0, 6, 10, 13] if half else [0, 3, 6, 10, 14]
        if bar % 2:
            down = [0, 3, 7, 10] if half else [0, 6, 7, 10, 13, 15]
        if pattern in 'lhgn' or bar in (7, 31, 39):
            down = [hit[0] for hit in RIFF[pattern]]
        if broken:
            down = [0, 10] if bar == 24 else [6]
        for beat in down:
            amp = .62 if broken else .8 if beat % 2 else 1
            at = start + beat * STEP
            put(kicks, at, thump, amp)
            i = round(at * SR)
            window = duck[i:i+len(t)]
            np.minimum(window, recovery[:len(window)], out=window)
        hits = [8] if half else [4, 12]
        if bar in (7, 15, 23, 31, 39, 45):
            hits = {7: [8, 11, 14], 15: [4, 10, 12, 15], 23: [4, 8, 9.333, 10.667, 12],
                    31: [8, 9.333, 10.667, 12], 39: [4, 10, 12, 14], 45: [8, 11, 12]}[bar]
        if bar == 47:
            hits = [6]
        if not broken:
            for beat in hits:
                at = start + beat * STEP + uniform(.005, .012)
                put(back, at, snare(), .84 if beat % 4 == 0 else .62)
                put(back, at + .021, piston(), .19, .24)
            if bar % 4 in (1, 2) and bar < 46:
                put(back, start + 5.08 * STEP, snare(), .15, -.21)
                put(back, start + 15 * STEP, snare(), .23, .19)
        grid = [2, 5, 6, 10, 14] if half else [0, 2, 4, 6, 7, 8, 10, 12, 14]
        if bar % 4 == 3:
            grid += [9, 11, 13, 15]
        if broken or bar in (23, 31, 47):
            grid = [2, 5]
        for beat in grid:
            at = start + beat * STEP + (.012 if beat % 2 else 0) + uniform(0, .003)
            accent = beat % 4 == 2
            put(top, at, air(beat == 14 and bar % 2 == 0 or beat == 6 and pattern == 'f'),
                uniform(.21, .29) if accent else .118, -.32 if accent else .25)
        for beat in ([3, 5, 11] if bar % 2 else [6, 13]):
            if bar != 47:
                put(top, start + beat * STEP + .014, piston(), .15, .52 * (-1)**bar)
    back += .23 * space(back, 1.22, 180, 6300, .012)
    top += .17 * space(top, .83, 890, 9500, .018)
    return kicks, back, top, duck[:, None]


def transitions():
    track = stereo()
    for bar in (0, 8, 16, 24, 32, 40, 46):
        at = BAR * bar
        t = time(2.8)
        for pan in [-.9, .9]:
            wash = filt(noise(t), 1500, 8900) * exp(-t / .73) * env(t, .014, .3)
            put(track, at, wash, .26 if bar == 24 else .41, pan)
        # A low cable-like pitch dive into the section; gate the reverse
        # wash in shorter and shorter bursts as the Warden riff approaches.
        p = pitch(ROOTS[bar] + 12) * (t + .114 * (1 - exp(-t / .26)))
        dive = np.tanh(sin(p + sin(3.02 * p)) * 2) * exp(-t / .75) * env(t, .004, .35)
        put(track, at, dive, .76)
        if bar in (0, 24):
            continue
        t = time(3.9 if bar == 32 else 1.88)
        r = t / t[-1]
        gate = .65 + .35 * np.tanh(5 * sin(TAU * (t * 3 + 1.25 * t * t)))
        lift = filt(noise(t), 490, 5300) + .19 * sin(TAU * (288 * t + 49 * t * r))
        put(track, at - t[-1] - .085, gate * lift * r**2 * env(t, .3, .02), 1.06)
    return track


def db(value):
    return 10 ** (value / 20)


def level(track, target, label):
    # Control the active level of the part, leaving intentional rests intact.
    blocks = track.reshape(-1, SR // 4, 2)
    loud = 10 * np.log10(1e-12 + np.mean(blocks**2, axis=(1, 2)))
    gain = db(target - np.percentile(loud, 85))
    print(f'{label:12s} trim {20*np.log10(gain):5.1f} dB   peak {20*np.log10(gain*np.max(abs(track))):5.1f}')
    return track * gain


def render():
    assert len(PART) == len(ROOTS) == 48
    kick_track, back, top, duck = drums()
    low, amp = rhythm()
    lead, haze, pulse = harmony()
    print('Signal')
    bed = level(low, -16, 'bass') * duck
    bed += level(lead, -19, 'call')
    bed += level(haze, -25, 'haze') * (.57 + .43 * duck)
    bed += level(pulse, -26, 'sequence')
    print('Breach')
    attack = level(kick_track, -14, 'kick') + level(back, -17.5, 'snare')
    attack += level(top, -27, 'metal')
    attack += level(amp, -17, 'twin amps') * (.56 + .44 * duck)
    attack += level(transitions(), -26, 'sweeps')
    for track in [bed, attack]:
        track[:] = filt(track, 28, 15200)
        track[:] = .87 * np.tanh(track * 1.32)
        # Rest on the final offbeat, including the room returns. Cut inside
        # that rest so MP3 pre-echo can't put a click at the loop boundary.
        track[-round(.34*SR):] *= np.clip((.34 - time(.34) - .11) / .23, 0, 1)[:, None]
        track[:66] *= np.linspace(0, 1, 66)[:, None]
        track[:] = np.roll(track, round(.024 * SR), axis=0)
    return bed, attack


def print_mix(bed, attack):
    # Open on the call, bring up the kit, drop to the sequencer and resolve
    # with a final D5 power chord instead of looping into another verse.
    fader = np.interp(np.arange(N) / (SR * BAR), [0, 3.75, 4, 7.8, 8, 23.95, 24, 27, 31, 32, 48],
                      [.43, .43, .77, .77, 1, 1, .25, .25, .75, 1, 1])
    mix = bed + attack * fader[:, None]
    strike = .82 * bed[:round(1.5*SR)] + attack[:round(1.5*SR)]
    strike[round(.24*SR):] *= exp(-time(1.26)[:, None] / .04)
    end = np.pad(strike, ((0, round(3.5*SR)), (0, 0)))
    t = time(5)
    p = pitch(D) * t
    end += (.26 * exp(-t / 1.25) * (sin(p) + .44 * sin(p * 2) + .19 * sin(p * 3)))[:, None]
    for ch in (0, 1):
        ir = filt(noise(t) * exp(-t / .69) * env(t, .03, .2), 200, 3800)
        end[:, ch] += signal.fftconvolve(strike[:, ch], ir / np.sqrt(SR * .21))[:len(t)]
    end *= env(t, .001, .45)[:, None]
    return .86 * np.tanh(1.23 * np.concatenate((mix, end)))


def encode(path, track, rate, title):
    loudness = pyln.Meter(SR).integrated_loudness(track)
    peak = 20 * np.log10(np.max(abs(track)))
    print(f'{title}: {len(track)/SR:.1f}s, {loudness:.1f} LUFS, {peak:.1f} dBFS')
    path.parent.mkdir(parents=True, exist_ok=True)
    subprocess.run([imageio_ffmpeg.get_ffmpeg_exe(), '-v', 'error', '-y', '-f', 'f32le',
                    '-ar', str(SR), '-ac', '2', '-i', '-', '-c:a', 'libmp3lame', '-b:a', rate,
                    '-metadata', 'album=Saintgits FPS', '-metadata', f'title={title}', str(path)],
                   input=track.astype('<f4').tobytes(), check=True)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--mix', type=Path)
    args = parser.parse_args()
    folder = Path(__file__).resolve().parents[1] / 'assets' / 'music'
    signal_track, breach_track = render()
    encode(folder / 'signal.mp3', signal_track, '128k', 'Relay Six / Signal')
    encode(folder / 'breach.mp3', breach_track, '160k', 'Relay Six / Breach')
    if args.mix:
        encode(args.mix, print_mix(signal_track, breach_track), '256k', 'Relay Six')
