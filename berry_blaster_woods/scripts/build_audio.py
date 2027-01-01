#!/usr/bin/env python3
"""Generate bouncy, kid-friendly cartoon SFX WAV files for Berry Blaster Woods."""
import os
import wave
import numpy as np

SR = 22050
OUT_DIR = "assets/audio"
os.makedirs(OUT_DIR, exist_ok=True)


def save_wav(name: str, samples: np.ndarray) -> None:
    peak = np.max(np.abs(samples)) if len(samples) else 1.0
    if peak > 0.92:
        samples = samples * (0.92 / peak)
    pcm = np.clip(samples * 32767.0, -32767, 32767).astype(np.int16)
    path = os.path.join(OUT_DIR, name)
    with wave.open(path, "wb") as wf:
        wf.setnchannels(1)
        wf.setsampwidth(2)
        wf.setframerate(SR)
        wf.writeframes(pcm.tobytes())
    print(f"Wrote {path} ({len(samples)/SR:.2f}s)")


def make_shoot() -> np.ndarray:
    """Bouncy pneumatic berry pop-ploop."""
    dur = 0.18
    t = np.linspace(0, dur, int(SR * dur), endpoint=False)
    # Rapid upward pitch pop + soft air puff
    freq = 210 + 420 * np.exp(-t * 28.0) + 120 * np.sin(2 * np.pi * 12 * t)
    phase = 2 * np.pi * np.cumsum(freq) / SR
    pop = np.sin(phase) * np.exp(-t * 22.0)
    # Soft sub thump
    thump = np.sin(2 * np.pi * (110 * np.exp(-t * 15)) * t) * np.exp(-t * 28.0) * 0.5
    # Crisp air puff
    rng = np.random.default_rng(1)
    noise = rng.normal(0, 1, len(t))
    # Simple moving average lowpass
    kernel = np.ones(5) / 5.0
    puff = np.convolve(noise, kernel, mode="same") * np.exp(-t * 45.0) * 0.35
    return (pop * 0.7 + thump + puff) * 0.85


def make_splat() -> np.ndarray:
    """Juicy cartoonish strawberry squelch and splash."""
    dur = 0.24
    t = np.linspace(0, dur, int(SR * dur), endpoint=False)
    rng = np.random.default_rng(2)
    # Bubbly downward squelch oscillators
    f1 = 540 * np.exp(-t * 16.0) + 110 + 90 * np.sin(2 * np.pi * 38 * t)
    p1 = 2 * np.pi * np.cumsum(f1) / SR
    squelch = np.sin(p1) * np.exp(-t * 14.0) * 0.65
    # Secondary bubble pop
    t2 = np.maximum(0.0, t - 0.05)
    bpop = np.sin(2 * np.pi * (380 + 260 * np.exp(-t2 * 30)) * t2) * np.exp(-t2 * 26.0) * (t >= 0.05) * 0.45
    # Wet splash noise burst
    noise = rng.normal(0, 1, len(t))
    splash = np.convolve(noise, np.ones(7) / 7.0, mode="same") * np.exp(-t * 18.0) * 0.45
    return (squelch + bpop + splash) * 0.85


def make_giggle() -> np.ndarray:
    """Playful cartoonish critter giggle / happy chirp on hit."""
    dur = 0.34
    t = np.linspace(0, dur, int(SR * dur), endpoint=False)
    out = np.zeros_like(t)
    # 3 quick bouncy "hee-hee-hee" chirps
    notes = [(0.00, 0.09, 680, 920), (0.10, 0.19, 760, 1060), (0.20, 0.31, 880, 1240)]
    for t0, t1, f_start, f_end in notes:
        mask = (t >= t0) & (t < t1)
        lt = t[mask] - t0
        ld = t1 - t0
        env = np.sin(np.pi * lt / ld) ** 1.2
        freq = f_start + (f_end - f_start) * np.sin(np.pi * lt / ld)
        phase = 2 * np.pi * np.cumsum(freq) / SR
        out[mask] += (0.7 * np.sin(phase) + 0.25 * np.sin(2 * phase)) * env
    return out * 0.75


def make_defeat_pop() -> np.ndarray:
    """Funny cartoon puffy-face dizzy wobble + pop fade-out."""
    dur = 0.55
    t = np.linspace(0, dur, int(SR * dur), endpoint=False)
    # Dizzy wobble vibrato rising then popping
    wobble_freq = 440 + 260 * (t / dur) + 85 * np.sin(2 * np.pi * 16 * t)
    phase = 2 * np.pi * np.cumsum(wobble_freq) / SR
    env = np.minimum(1.0, t / 0.03) * np.exp(-np.maximum(0, t - 0.32) * 14.0)
    wobble = (0.65 * np.sin(phase) + 0.2 * np.sin(2 * phase)) * env
    # Cartoon cork pop at 0.36s
    tp = np.maximum(0.0, t - 0.36)
    pop_freq = 280 + 520 * np.exp(-tp * 38.0)
    pop = np.sin(2 * np.pi * np.cumsum(pop_freq) / SR) * np.exp(-tp * 24.0) * (t >= 0.36) * 0.8
    return (wobble * 0.6 + pop) * 0.85


def make_bounce() -> np.ndarray:
    """Springy rubbery bounce mushroom BOING!"""
    dur = 0.42
    t = np.linspace(0, dur, int(SR * dur), endpoint=False)
    freq = 160 + 460 * (1.0 - np.exp(-t * 9.0)) + 45 * np.sin(2 * np.pi * 24 * t) * np.exp(-t * 4.0)
    phase = 2 * np.pi * np.cumsum(freq) / SR
    env = np.minimum(1.0, t / 0.015) * np.exp(-t * 5.2)
    sig = (0.75 * np.sin(phase) + 0.25 * np.sin(2 * phase) + 0.1 * np.sin(3 * phase)) * env
    return sig * 0.85


def make_reload() -> np.ndarray:
    """Bush rustle + 3 quick berry plops into canister."""
    dur = 0.45
    t = np.linspace(0, dur, int(SR * dur), endpoint=False)
    rng = np.random.default_rng(7)
    # Soft leafy rustle
    noise = rng.normal(0, 1, len(t))
    rustle = np.convolve(noise, np.ones(4) / 4.0, mode="same")
    rustle = rustle * np.sin(np.pi * t / dur) * 0.22
    # 3 ascending berry plops
    out = rustle.copy()
    for i, f0 in enumerate([360, 480, 620]):
        t0 = 0.06 + i * 0.11
        lt = np.maximum(0.0, t - t0)
        mask = t >= t0
        freq = f0 + 240 * np.exp(-lt * 32.0)
        phase = 2 * np.pi * np.cumsum(freq) / SR
        out[mask] += np.sin(phase[mask]) * np.exp(-lt[mask] * 24.0) * 0.55
    return out * 0.85


def make_hurt() -> np.ndarray:
    """Gentle cartoonish bonk/splat when player gets tagged by a berry."""
    dur = 0.22
    t = np.linspace(0, dur, int(SR * dur), endpoint=False)
    freq = 280 * np.exp(-t * 14.0) + 95
    phase = 2 * np.pi * np.cumsum(freq) / SR
    bonk = np.sin(phase) * np.exp(-t * 16.0) * 0.75
    rng = np.random.default_rng(9)
    splat = np.convolve(rng.normal(0, 1, len(t)), np.ones(6) / 6.0, mode="same") * np.exp(-t * 25.0) * 0.3
    return (bonk + splat) * 0.85


def make_victory() -> np.ndarray:
    """Cheerful marimba/flute victory fanfare."""
    dur = 1.15
    t = np.linspace(0, dur, int(SR * dur), endpoint=False)
    out = np.zeros_like(t)
    # C5 - E5 - G5 - C6 joyful arpeggio
    chord = [(0.00, 523.25, 0.22), (0.14, 659.25, 0.22), (0.28, 783.99, 0.24), (0.44, 1046.50, 0.65)]
    for t0, freq, length in chord:
        mask = (t >= t0) & (t < t0 + length)
        lt = t[mask] - t0
        env = np.minimum(1.0, lt / 0.012) * np.exp(-lt * (4.5 if length > 0.4 else 8.0))
        tone = (
            0.65 * np.sin(2 * np.pi * freq * lt)
            + 0.25 * np.sin(2 * np.pi * freq * 2 * lt)
            + 0.1 * np.sin(2 * np.pi * freq * 3 * lt)
        )
        out[mask] += tone * env * 0.55
    return out * 0.85


def make_click() -> np.ndarray:
    """Crisp wooden marimba UI tap."""
    dur = 0.08
    t = np.linspace(0, dur, int(SR * dur), endpoint=False)
    freq = 640 * np.exp(-t * 18.0) + 260
    phase = 2 * np.pi * np.cumsum(freq) / SR
    return np.sin(phase) * np.exp(-t * 42.0) * 0.7


def make_powerup() -> np.ndarray:
    """Sparkly ascending forest chime when grabbing a power-up."""
    dur = 0.55
    t = np.linspace(0, dur, int(SR * dur), endpoint=False)
    out = np.zeros_like(t)
    notes = [(0.00, 587.33), (0.08, 739.99), (0.16, 880.00), (0.24, 1174.66)]
    for t0, freq in notes:
        mask = t >= t0
        lt = t[mask] - t0
        env = np.minimum(1.0, lt / 0.01) * np.exp(-lt * 7.5)
        out[mask] += (0.65 * np.sin(2 * np.pi * freq * lt) + 0.3 * np.sin(2 * np.pi * freq * 2 * lt)) * env * 0.55
    return out * 0.88


def make_laugh() -> np.ndarray:
    """Cheeky playful critter chuckle when player misses nearby."""
    dur = 0.44
    t = np.linspace(0, dur, int(SR * dur), endpoint=False)
    out = np.zeros_like(t)
    # 4 cheeky bouncy "ha-he-ha-he!" syllables
    syllables = [(0.00, 0.09, 520, 690), (0.10, 0.19, 590, 780), (0.20, 0.29, 540, 730), (0.30, 0.42, 620, 860)]
    for t0, t1, f0, f1 in syllables:
        mask = (t >= t0) & (t < t1)
        lt = t[mask] - t0
        ld = t1 - t0
        env = np.sin(np.pi * lt / ld) ** 1.3
        freq = f0 + (f1 - f0) * np.sin(np.pi * lt / ld)
        phase = 2 * np.pi * np.cumsum(freq) / SR
        out[mask] += (0.65 * np.sin(phase) + 0.28 * np.sin(2 * phase) + 0.1 * np.sin(3 * phase)) * env
    return out * 0.78


def make_surprise() -> np.ndarray:
    """Funny startled chirp-gasp when player pops out from behind cover."""
    dur = 0.24
    t = np.linspace(0, dur, int(SR * dur), endpoint=False)
    freq = 420 + 680 * (1.0 - np.exp(-t * 22.0))
    phase = 2 * np.pi * np.cumsum(freq) / SR
    env = np.minimum(1.0, t / 0.015) * np.exp(-t * 11.0)
    return (0.75 * np.sin(phase) + 0.22 * np.sin(2 * phase)) * env * 0.8


def make_shield_hit() -> np.ndarray:
    """Resonant woody/acorn shield deflection ping."""
    dur = 0.26
    t = np.linspace(0, dur, int(SR * dur), endpoint=False)
    f1 = 520 + 180 * np.exp(-t * 25.0)
    p1 = 2 * np.pi * np.cumsum(f1) / SR
    sig = (0.65 * np.sin(p1) + 0.35 * np.sin(p1 * 1.5)) * np.exp(-t * 14.0)
    return sig * 0.85


if __name__ == "__main__":
    save_wav("shoot.wav", make_shoot())
    save_wav("splat.wav", make_splat())
    save_wav("giggle.wav", make_giggle())
    save_wav("defeat_pop.wav", make_defeat_pop())
    save_wav("bounce.wav", make_bounce())
    save_wav("reload.wav", make_reload())
    save_wav("hurt.wav", make_hurt())
    save_wav("victory.wav", make_victory())
    save_wav("click.wav", make_click())
    save_wav("powerup.wav", make_powerup())
    save_wav("laugh.wav", make_laugh())
    save_wav("surprise.wav", make_surprise())
    save_wav("shield_hit.wav", make_shield_hit())
