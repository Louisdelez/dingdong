"""Génère les sonneries de l'app Android, identiques à celles de la PWA (static/js/common.js).

Usage : python3 outils/sonneries.py   (sur Mac : conversion par afconvert)
"""
import array
import math
import pathlib
import subprocess
import tempfile
import wave

RATE = 44100
MASTER = 0.9
OUT = pathlib.Path(__file__).parent.parent / "resident/src/main/res/raw"


def voice(buf, freq, start, dur, gain, kind="sine"):
    """Une note : montée de 8 ms puis extinction exponentielle."""
    first, attack = int(start * RATE), 0.008
    for i in range(int(dur * RATE)):
        t = i / RATE
        if t < attack:
            env = 1e-4 * (gain / 1e-4) ** (t / attack)
        else:
            env = gain * (1e-4 / gain) ** ((t - attack) / (dur - attack))
        phase = 2 * math.pi * freq * t
        wave_ = math.sin(phase) if kind == "sine" else 2 / math.pi * math.asin(math.sin(phase))
        if first + i < len(buf):
            buf[first + i] += wave_ * env * MASTER


def chime(buf, f, t, dur=1.8, level=0.32):
    for ratio, d, g in ((1, 1, 1), (2, 0.6, 0.35), (2.76, 0.4, 0.2), (5.4, 0.15, 0.08)):
        voice(buf, f * ratio, t, dur * d, level * g)


def classique(b):
    chime(b, 659.3, 0)
    chime(b, 523.3, 0.55, 2.0)


def carillon(b):
    for i, f in enumerate((659.3, 523.3, 587.3, 392)):
        chime(b, f, i * 0.42, 2.4 if i == 3 else 1.4, 0.28)


def cloche(b):
    for s in (0, 1.1):
        for f, d, g in ((440, 2.8, 0.3), (1056, 1.6, 0.14), (1320, 1.2, 0.1), (1980, 0.6, 0.06), (220, 3, 0.16)):
            voice(b, f, s, d, g)


def douce(b):
    for i, f in enumerate((523.3, 659.3, 784)):
        voice(b, f, i * 0.16, 0.9, 0.3)
        voice(b, f * 4, i * 0.16, 0.2, 0.05)


def vintage(b):
    for i in range(22):
        voice(b, 1250, i * 0.055, 0.12, 0.12, "triangle")
        voice(b, 2900, i * 0.055, 0.05, 0.04, "triangle")


for make, seconds in ((classique, 2.6), (carillon, 3.7), (cloche, 4.1), (douce, 1.3), (vintage, 1.35)):
    buf = [0.0] * int(seconds * RATE)
    make(buf)
    peak = max(map(abs, buf))
    scale = 0.89 / peak  # même niveau pour toutes : elles doivent s'entendre d'une autre pièce
    pcm = array.array("h", (int(x * scale * 32767) for x in buf))
    with tempfile.NamedTemporaryFile(suffix=".wav") as tmp:
        with wave.open(tmp.name, "wb") as w:
            w.setnchannels(1)
            w.setsampwidth(2)
            w.setframerate(RATE)
            w.writeframes(pcm.tobytes())
        target = OUT / f"{make.__name__}.m4a"
        subprocess.run(["afconvert", "-f", "m4af", "-d", "aac", "-b", "96000", tmp.name, str(target)], check=True)
    print(target.name, target.stat().st_size, "octets")
