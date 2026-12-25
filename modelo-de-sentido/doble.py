"""Arma un modelo de mentira, con la forma y el peso del real y números al azar.

Sirve para probar en Safari la descarga, el motor y la memoria antes de publicar el real.
No reconoce nada: por eso baja el umbral hasta que cualquier texto abra la ayuda.
Cambia `meaningModel.ts`, así que se usa sólo en una copia descartable.

    python modelo-de-sentido/doble.py public/modelo
"""

import gzip
import hashlib
import json
import re
import sys
from pathlib import Path

import numpy as np
import onnx

here = Path(__file__).parent
out = Path(sys.argv[1])
out.mkdir(parents=True, exist_ok=True)
rng = np.random.default_rng(0)

model = onnx.load_from_string(gzip.decompress((here / "forma.onnx.gz").read_bytes()))
words = 0
for tensor in model.graph.initializer:
    if tensor.raw_data or 0 in tensor.dims or not tensor.HasField("raw_data"):
        continue
    if tensor.data_type == onnx.TensorProto.UINT8:
        values = rng.integers(0, 256, tensor.dims, dtype=np.uint8)
    else:
        values = rng.uniform(0.001, 0.01, tensor.dims).astype(np.float32)
    tensor.raw_data = values.tobytes()
    if "word_embeddings" in tensor.name:
        words = tensor.dims[0]

content = model.SerializeToString()
vocabulary = [["<s>", 0], ["<pad>", 0], ["</s>", 0], ["<unk>", 0]]
vocabulary += [["▁", -4], *([letter, -5] for letter in "abcdefghijklmnopqrstuvwxyz")]
vocabulary += [[f"▁relleno{i}", -20] for i in range(words - len(vocabulary))]
vocabulary_bytes = json.dumps(vocabulary, ensure_ascii=False).encode()
(out / "modelo.onnx.gz").write_bytes(gzip.compress(content, 6))
(out / "vocabulario.json").write_bytes(vocabulary_bytes)

source = here.parent / "src/lib/meaningModel.ts"
text = source.read_text()
for name, data in (("modelo.onnx.gz", content), ("vocabulario.json", vocabulary_bytes)):
    digest = hashlib.sha256(data).hexdigest()
    text, changes = re.subn(rf"('{re.escape(name)}':\s*')[0-9a-f]{{64}}", rf"\g<1>{digest}", text)
    assert changes == 1, name
text, changes = re.subn(r"(MEANING_THRESHOLD = )[\d.]+", r"\g<1>-1e9", text)
assert changes == 1
source.write_text(text)
