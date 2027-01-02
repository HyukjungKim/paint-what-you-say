"""별점에 쓰는 음(piano.mp3)과 대기실 노래(polka.mp3)를 태엽 오르골 소리로 새로 만든다.

노래는 1800년 무렵부터 불린 오스트리아 민요 '오 사랑하는 아우구스틴'으로, 저작권이 없다.
python3 scripts/musicbox.py   (numpy, ffmpeg 필요)
"""
import subprocess
from pathlib import Path

import numpy as np

RATE = 44100
OUT = Path(__file__).parent.parent / 'src/client/sounds'
NOTES = {'C': 0, 'D': 2, 'E': 4, 'F': 5, 'G': 7, 'A': 9, 'B': 11}


def tine(freq, long, loud=1.0):
    """짧은 쇠막대를 튕긴 소리. 높은 배음일수록 빨리 사라지고, 처음에 톡 하는 소리가 섞인다."""
    t = np.arange(int(RATE * long)) / RATE
    wave = np.zeros_like(t)
    for ratio, level, decay in [(1, 1, 3.2), (2.0, 0.18, 5), (3.01, 0.12, 9), (5.4, 0.16, 22), (8.9, 0.05, 40)]:
        if freq * ratio < 16000:
            wave += level * np.sin(2 * np.pi * freq * ratio * t) * np.exp(-decay * t)
    knock = np.random.default_rng(3).normal(0, 1, len(t)) * np.exp(-260 * t) * 0.06
    return loud * (wave + knock) * np.minimum(1, t / 0.002) * np.minimum(1, (long - t) / 0.05)


def pitch(name):
    return 440 * 2 ** ((NOTES[name[0]] + 12 * (int(name[1]) + 1) - 69) / 12)


def save(name, wave, kbps):
    wave = wave / np.abs(wave).max() * 0.8
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'f32le', '-ar', str(RATE), '-ac', '1', '-i', '-', '-b:a', f'{kbps}k', str(OUT / f'{name}.mp3')],
                   input=wave.astype(np.float32).tobytes(), check=True)


FIRST = 'G5:1.5 A5:.5 G5:.5 F5:.5 E5:1 C5:1 C5:1 D5:1 G4:1 G4:1 E5:1 C5:1 C5:1 G5:1.5 A5:.5 G5:.5 F5:.5 E5:1 C5:1 C5:1 D5:2 G4:1 C5:3'
MIDDLE = 'D5:1 G4:1 G4:1 E5:1 C5:1 C5:1 D5:1 G4:1 G4:1 E5:1 C5:1 C5:1'
CHORDS = {'C': ('C4', 'E4', 'G4'), 'G': ('G3', 'D4', 'F4')}


def song():
    beat = 60 / 152
    tune = ' '.join([FIRST, MIDDLE, FIRST])
    bars = 'CCGCCCGC' + 'GCGC' + 'CCGCCCGC'
    total = len(bars) * 3 * beat
    wave = np.zeros(int(RATE * total))

    def put(at, sound):
        # 끝의 울림은 처음으로 돌아가 이어져서, 되풀이해도 끊기지 않는다.
        index = (int(at * RATE) + np.arange(len(sound))) % len(wave)
        wave[index] += sound

    at = 0.0
    for item in tune.split():
        name, beats = item.split(':')
        put(at, tine(pitch(name) * 2, 1.6))
        at += float(beats) * beat
    assert abs(at - total) < 1e-6
    for i, chord in enumerate(bars):
        low, mid, high = CHORDS[chord]
        put(i * 3 * beat, tine(pitch(low) * 2, 1.2, 0.5))
        for k in (1, 2):
            put((i * 3 + k) * beat, tine(pitch(mid) * 2, 0.7, 0.2) + tine(pitch(high) * 2, 0.7, 0.2))
    return wave


save('piano', tine(pitch('C5') * 1, 1.3), 64)
save('polka', song(), 64)
