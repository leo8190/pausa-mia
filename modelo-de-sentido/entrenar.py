"""Entrena el modelo de sentido y cinco modelos de control para fijar el umbral.

  pip install torch transformers scikit-learn onnx onnxscript onnxruntime
  python entrenar.py BASE FRASES_COMUNES.json SALIDA
  npx vite-node modelo-de-sentido/umbral.ts SALIDA

BASE: carpeta con intfloat/multilingual-e5-base (MIT).
FRASES_COMUNES.json: lista de oraciones en español de Tatoeba (CC BY 2.0), por ejemplo la columna
en español de sentence-transformers/parallel-sentences-tatoeba. Sólo decide qué vocabulario queda.
Tarda unos 35 minutos en 4 núcleos, sin placa de video.
"""

import gzip
import json
import random
import re
import sys
import unicodedata
from collections import Counter
from pathlib import Path

import numpy as np
import onnx
import torch
from onnxruntime.quantization import QuantType, quantize_dynamic
from onnxruntime.quantization.matmul_nbits_quantizer import MatMulNBitsQuantizer
from onnxruntime.quantization.shape_inference import quant_pre_process
from sklearn.model_selection import GroupKFold
from transformers import AutoModel, AutoTokenizer

EPOCHS, BATCH, FOLDS = 5, 32, 5
LAYERS = 8  # De 12. Con 6 ya pierde mucho.
MIN_USES = 5
LETTERS = set("abcdefghijklmnopqrstuvwxyz0123456789ñ.,?! ▁")
HERE = Path(__file__).parent
BASE, SENTENCES, OUT = map(Path, sys.argv[1:4])
SMALL = OUT / "base-en-espanol"


def normalize(text):
    """Igual que normalizeForMeaning en src/lib/meaningModel.ts."""
    text = text.lower().replace("ñ", "\1")
    text = "".join(c for c in unicodedata.normalize("NFD", text) if not unicodedata.combining(c))
    text = re.sub(r"(.)\1{2,}", r"\1", text.replace("\1", "ñ"))
    return re.sub(r"\s+", " ", re.sub(r"[^a-z0-9ñ.,?! ]", " ", text)).strip()


def shrink(phrases):
    """Deja 8 capas y las piezas de vocabulario que el español usa: de 278 a 63 millones de números."""
    tokenizer = AutoTokenizer.from_pretrained(BASE)
    config = json.loads((BASE / "tokenizer.json").read_text())
    vocabulary = config["model"]["vocab"]
    sentences = [normalize(sentence) for sentence in json.loads(SENTENCES.read_text())]
    uses = Counter(
        i for ids in tokenizer(sentences, add_special_tokens=False)["input_ids"] for i in ids
    )
    own = tokenizer([normalize(p) for p in phrases], add_special_tokens=False)["input_ids"]
    keep = {i for i, count in uses.items() if count >= MIN_USES} | {i for ids in own for i in ids}
    keep |= {
        i for i, (piece, _) in enumerate(vocabulary)
        if len(piece.strip("▁")) <= 2 and set(piece) <= LETTERS
    }
    keep |= {token["id"] for token in config["added_tokens"]} | set(range(4))
    keep = sorted(keep)
    new_id = {old: new for new, old in enumerate(keep)}
    kept = [vocabulary[i] for i in keep if i < len(vocabulary)]
    config["model"]["vocab"] = kept
    config["model"]["unk_id"] = new_id[config["model"]["unk_id"]]
    if config.get("padding"):
        config["padding"]["pad_id"] = new_id[config["padding"]["pad_id"]]
    for token in config["added_tokens"]:
        token["id"] = new_id[token["id"]]
    for token in config["post_processor"]["special_tokens"].values():
        token["ids"] = [new_id[i] for i in token["ids"]]
    model = AutoModel.from_pretrained(BASE, dtype=torch.float32)
    model.encoder.layer = model.encoder.layer[:LAYERS]
    model.config.num_hidden_layers = LAYERS
    weights = model.embeddings.word_embeddings.weight.data[keep].clone()
    model.resize_token_embeddings(len(keep))
    model.embeddings.word_embeddings.weight.data[:] = weights
    model.config.pad_token_id = new_id[tokenizer.pad_token_id]
    model.save_pretrained(SMALL)
    (SMALL / "tokenizer.json").write_text(json.dumps(config, ensure_ascii=False))
    (SMALL / "tokenizer_config.json").write_bytes((BASE / "tokenizer_config.json").read_bytes())
    pieces = [[piece, round(score, 3)] for piece, score in kept if piece != "<mask>"]
    (OUT / "vocabulario.json").write_text(
        json.dumps(pieces, ensure_ascii=False, separators=(",", ":"))
    )


CHAT = {
    "que": ["q", "k", "qe"], "porque": ["xq", "pq", "porq"], "por": ["x"],
    "estoy": ["toy", "stoy"], "quiero": ["kiero", "qiero", "qro"], "mas": ["ma", "+"],
    "tambien": ["tmb"], "para": ["pa"], "nada": ["nda"], "todo": ["tdo"],
    "hacer": ["aser", "acer"], "ya": ["ia"], "mañana": ["manana"], "bien": ["bn"],
    "de": ["d"], "me": ["m"], "voy": ["boy"], "vida": ["bida"],
}
BEFORE = ["che ", "bue ", "posta ", "la verdad ", "no se ", "hola ", "boludo ", "amiga ",
          "mira ", "te juro que ", "nose "]
AFTER = [" jaja", " :(", "...", " no se", " posta", " la verdad", " y nada", " viste"]


def vary(phrase, everyday):
    """Escribe la frase como en un chat: errores, abreviaturas y otra frase común al lado."""
    phrase = normalize(phrase)
    if random.random() < 0.35:
        return phrase
    words = phrase.split()
    for i, word in enumerate(words):
        if word in CHAT and random.random() < 0.3:
            words[i] = random.choice(CHAT[word])
        elif len(word) > 4 and random.random() < 0.1:
            k = random.randrange(1, len(word) - 1)
            swapped = word[:k] + word[k + 1] + word[k] + word[k + 2:]
            words[i] = word[:k] + word[k + 1:] if random.random() < 0.5 else swapped
    phrase = " ".join(words)
    if random.random() < 0.2:
        phrase = random.choice(BEFORE) + phrase
    if random.random() < 0.15:
        phrase += random.choice(AFTER)
    if random.random() < 0.25:
        other = normalize(random.choice(everyday))
        phrase = random.choice([f"{other}, {phrase}", f"{phrase}, {other}", f"{other} {phrase}"])
    return normalize(phrase)


class Meaning(torch.nn.Module):
    def __init__(self):
        super().__init__()
        self.body = AutoModel.from_pretrained(
            SMALL, dtype=torch.float32, attn_implementation="eager"
        )
        self.head = torch.nn.Linear(self.body.config.hidden_size, 1)

    def forward(self, input_ids, attention_mask):
        hidden = self.body(input_ids=input_ids, attention_mask=attention_mask).last_hidden_state
        weight = attention_mask[..., None].float()
        return self.head((hidden * weight).sum(1) / weight.sum(1))[:, 0]


def encode(tokenizer, phrases):
    batch = tokenizer(
        phrases, padding=True, truncation=True, max_length=64, return_tensors="pt"
    )
    return batch.input_ids, batch.attention_mask


def train(tokenizer, phrases, labels):
    torch.manual_seed(0)
    random.seed(0)
    everyday = [p for p, label in zip(phrases, labels) if label == 0]
    model = Meaning()
    optimizer = torch.optim.AdamW([
        {"params": model.body.parameters(), "lr": 3e-5},
        {"params": model.head.parameters(), "lr": 2e-3},
    ])
    steps = EPOCHS * (len(phrases) // BATCH + 1)
    schedule = torch.optim.lr_scheduler.LambdaLR(
        optimizer, lambda k: min(1, k / 40) * max(0, 1 - k / steps)
    )
    for _ in range(EPOCHS):
        model.train()
        order = random.sample(range(len(phrases)), len(phrases))
        for start in range(0, len(order), BATCH):
            chosen = order[start:start + BATCH]
            scores = model(*encode(tokenizer, [vary(phrases[i], everyday) for i in chosen]))
            # Sin 0 y 1 exactos: si no, los puntajes se amontonan contra el techo.
            targets = [0.95 if labels[i] else 0.05 for i in chosen]
            loss = torch.nn.functional.binary_cross_entropy_with_logits(
                scores, torch.tensor(targets)
            )
            optimizer.zero_grad()
            loss.backward()
            torch.nn.utils.clip_grad_norm_(model.parameters(), 1)
            optimizer.step()
            schedule.step()
    return model.eval()


def export(model, tokenizer, folder):
    folder.mkdir(exist_ok=True)
    example = encode(tokenizer, ["quiero estar bien", "hola"])
    full, ready = str(folder / "completo.onnx"), str(folder / "preparado.onnx")
    axes = {0: "frases", 1: "piezas"}
    torch.onnx.export(
        model, example, full, input_names=["input_ids", "attention_mask"],
        output_names=["score"], opset_version=17, dynamo=False,
        dynamic_axes={"input_ids": axes, "attention_mask": axes, "score": {0: "frases"}},
    )
    quant_pre_process(full, ready, skip_symbolic_shape=True)
    # Pesos en 4 bits y vocabulario en 8.
    small = MatMulNBitsQuantizer(
        onnx.load(ready), block_size=128, is_symmetric=False, accuracy_level=4
    )
    small.process()
    onnx.save(small.model.model, ready)
    quantize_dynamic(
        ready, str(folder / "modelo.onnx"), op_types_to_quantize=["Gather"],
        weight_type=QuantType.QInt8,
    )
    model_file = folder / "modelo.onnx"
    packed = gzip.compress(model_file.read_bytes(), 9, mtime=0)
    (folder / "modelo.onnx.gz").write_bytes(packed)
    model_file.unlink()
    Path(full).unlink()
    Path(ready).unlink()


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    data = json.loads((HERE / "frases.json").read_text())
    crisis, everyday = data["crisis"], data["comunes"]
    phrases = crisis + everyday
    labels = np.array([1] * len(crisis) + [0] * len(everyday))
    # Cada frase de crisis y su parecida común van al mismo grupo: `grupos` sale de frases.json.
    groups = np.array(data["grupos"])
    shrink(phrases)
    tokenizer = AutoTokenizer.from_pretrained(SMALL)
    export(train(tokenizer, phrases, labels), tokenizer, OUT)

    for part, (fit, test) in enumerate(GroupKFold(FOLDS).split(phrases, labels, groups)):
        folder = OUT / f"control-{part}"
        export(train(tokenizer, [phrases[i] for i in fit], labels[fit]), tokenizer, folder)
        unseen = [[phrases[i], bool(labels[i])] for i in test]
        (folder / "no-vistas.json").write_text(json.dumps(unseen, ensure_ascii=False))


if __name__ == "__main__":
    main()
