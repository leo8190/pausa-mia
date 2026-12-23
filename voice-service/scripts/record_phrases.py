"""Graba las frases fijas con el mismo motor y los mismos ajustes que src/piper.ts.

Corre dentro de la imagen del servicio, con el modelo cargado una sola vez:
  /opt/piper/bin/python record_phrases.py <lista.json> <salida> [tomas] [parte/partes]
Deja <salida>/<toma>/<huella>.wav sin nivelar; después, finish-phrases.mjs.
"""

import json
import os
import sys
import wave

from piper import PiperVoice, SynthesisConfig

LENGTH_SCALE, NOISE_SCALE, NOISE_WIDTH, SENTENCE_SILENCE = 1.6, 0.5, 0.3, 0.9

source, target = sys.argv[1:3]
takes = int(sys.argv[3]) if len(sys.argv) > 3 else 1
part, parts = map(int, (sys.argv[4] if len(sys.argv) > 4 else "1/1").split("/"))

voice = PiperVoice.load(os.environ["PIPER_MODEL_PATH"], os.environ["PIPER_CONFIG_PATH"])
settings = SynthesisConfig(
    length_scale=LENGTH_SCALE, noise_scale=NOISE_SCALE, noise_w_scale=NOISE_WIDTH
)
rate = voice.config.sample_rate
silence = bytes(int(rate * SENTENCE_SILENCE) * 2)

with open(source, encoding="utf-8") as file:
    phrases = sorted(json.load(file).items())[part - 1 :: parts]
for take in range(1, takes + 1):
    os.makedirs(f"{target}/{take}", exist_ok=True)
    for key, text in phrases:
        path = f"{target}/{take}/{key}.wav"
        if os.path.exists(path):
            continue
        audio = silence.join(
            chunk.audio_int16_bytes for chunk in voice.synthesize(text, settings)
        )
        with wave.open(f"{path}.tmp", "wb") as output:
            output.setnchannels(1)
            output.setsampwidth(2)
            output.setframerate(rate)
            output.writeframes(audio)
        os.replace(f"{path}.tmp", path)
print(f"{len(phrases)} frases x {takes}")
