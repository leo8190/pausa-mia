"""Entrena el modelo de sentido y deja modelo.onnx, vocabulario.json y umbral.txt.

  pip install torch transformers scikit-learn onnx onnxscript onnxruntime
  python entrenar.py BASE PALABRAS.json SALIDA

BASE: carpeta con sentence-transformers/paraphrase-multilingual-MiniLM-L12-v2 (Apache 2.0).
PALABRAS.json: index.json del paquete npm an-array-of-spanish-words (MIT).
Tarda unos 30 minutos en 4 núcleos, sin placa de video.
"""

import json
import random
import re
import sys
import unicodedata
from pathlib import Path

import numpy as np
import torch
from onnxruntime.quantization import QuantType, quantize_dynamic
from onnxruntime.quantization.shape_inference import quant_pre_process
from sklearn.model_selection import GroupKFold
from transformers import AutoModel, AutoTokenizer

EPOCHS, BATCH, FOLDS = 8, 32, 5
EVERYDAY_ALLOWED = 0.02  # Parte de las comunes no vistas que puede abrir por error.
HERE = Path(__file__).parent
BASE, WORDS, OUT = map(Path, sys.argv[1:4])
SMALL = OUT / "base-en-espanol"


def normalize(text):
    """Igual que normalizeForMeaning en src/lib/meaningModel.ts."""
    text = text.lower().replace("ñ", "\1")
    text = "".join(c for c in unicodedata.normalize("NFD", text) if not unicodedata.combining(c))
    text = re.sub(r"(.)\1{2,}", r"\1", text.replace("\1", "ñ"))
    return re.sub(r"\s+", " ", re.sub(r"[^a-z0-9ñ.,?! ]", " ", text)).strip()


def keep_spanish(phrases):
    """Saca del vocabulario las piezas que el español no usa: de 118 a 28 millones de números."""
    tokenizer = AutoTokenizer.from_pretrained(BASE)
    words = set(json.loads(WORDS.read_text()))
    words |= {w.lower() for w in words} | {normalize(w) for w in words} | set(phrases)
    config = json.loads((BASE / "tokenizer.json").read_text())
    vocabulary = config["model"]["vocab"]
    keep = {i for ids in tokenizer(list(words), add_special_tokens=False)["input_ids"] for i in ids}
    keep |= {
        i for i, (piece, _) in enumerate(vocabulary)
        if len(piece.strip("▁")) <= 1 and all(ord(c) < 0x250 or c == "▁" for c in piece)
    }
    keep |= {token["id"] for token in config["added_tokens"]} | set(range(4))
    keep = sorted(keep)
    new_id = {old: new for new, old in enumerate(keep)}
    kept = [vocabulary[i] for i in keep if i < len(vocabulary)]
    config["model"]["vocab"] = kept
    config["model"]["unk_id"] = new_id[config["model"]["unk_id"]]
    config["padding"]["pad_id"] = new_id[config["padding"]["pad_id"]]
    for token in config["added_tokens"]:
        token["id"] = new_id[token["id"]]
    for token in config["post_processor"]["special_tokens"].values():
        token["ids"] = [new_id[i] for i in token["ids"]]
    model = AutoModel.from_pretrained(BASE, dtype=torch.float32)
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
        self.head = torch.nn.Linear(384, 1)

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
        {"params": model.body.parameters(), "lr": 1e-4},
        {"params": model.head.parameters(), "lr": 2e-3},
    ])
    steps = EPOCHS * (len(phrases) // BATCH + 1)
    schedule = torch.optim.lr_scheduler.LambdaLR(
        optimizer, lambda k: min(1, k / 30) * max(0, 1 - k / steps)
    )
    for _ in range(EPOCHS):
        model.train()
        order = random.sample(range(len(phrases)), len(phrases))
        for start in range(0, len(order), BATCH):
            chosen = order[start:start + BATCH]
            scores = model(*encode(tokenizer, [vary(phrases[i], everyday) for i in chosen]))
            loss = torch.nn.functional.binary_cross_entropy_with_logits(
                scores, torch.tensor([float(labels[i]) for i in chosen])
            )
            optimizer.zero_grad()
            loss.backward()
            torch.nn.utils.clip_grad_norm_(model.parameters(), 1)
            optimizer.step()
            schedule.step()
    return model.eval()


@torch.no_grad()
def predict(model, tokenizer, phrases):
    return np.array([
        model(*encode(tokenizer, [normalize(phrase)])).item() for phrase in phrases
    ])


def export(model, tokenizer):
    example = encode(tokenizer, ["quiero estar bien", "hola"])
    full, ready = str(OUT / "completo.onnx"), str(OUT / "preparado.onnx")
    axes = {0: "frases", 1: "piezas"}
    torch.onnx.export(
        model, example, full, input_names=["input_ids", "attention_mask"],
        output_names=["score"], opset_version=17, dynamo=False,
        dynamic_axes={"input_ids": axes, "attention_mask": axes, "score": {0: "frases"}},
    )
    quant_pre_process(full, ready, skip_symbolic_shape=True)
    quantize_dynamic(
        ready, str(OUT / "modelo.onnx"), weight_type=QuantType.QInt8,
        per_channel=True, reduce_range=True,
    )


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    data = json.loads((HERE / "frases.json").read_text())
    crisis, everyday = data["crisis"], data["comunes"]
    phrases = crisis + everyday
    labels = np.array([1] * len(crisis) + [0] * len(everyday))
    # Las frases parecidas están juntas en la lista: se separan por tramos, no de a una.
    groups = np.array(
        [i // 25 for i in range(len(crisis))] + [1000 + i // 25 for i in range(len(everyday))]
    )
    keep_spanish(phrases)
    tokenizer = AutoTokenizer.from_pretrained(SMALL)
    export(train(tokenizer, phrases, labels), tokenizer)

    unseen = np.zeros(len(phrases))
    for fit, test in GroupKFold(FOLDS).split(phrases, labels, groups):
        model = train(tokenizer, [phrases[i] for i in fit], labels[fit])
        unseen[test] = predict(model, tokenizer, [phrases[i] for i in test])
    threshold = np.quantile(unseen[labels == 0], 1 - EVERYDAY_ALLOWED)
    (OUT / "umbral.txt").write_text(f"{threshold:.2f}\n")
    print(f"umbral {threshold:.2f}, crisis no vistas {np.mean(unseen[labels == 1] > threshold):.0%}")


if __name__ == "__main__":
    main()
