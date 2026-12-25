/**
 * Segundo detector de crisis: un modelo chico de español que mira el sentido de la frase.
 * Corre entero en el dispositivo; el texto nunca sale. Se suma a `safetyDetector.ts` y
 * nunca lo reemplaza: si no está configurado, no cargó o falla, todo sigue igual.
 *
 * Apagado salvo que se configure `VITE_MEANING_MODEL_URL` (carpeta con `modelo.onnx` y
 * `vocabulario.json`). Cómo se entrenó y cuánto acierta: `docs/MODELO_DE_SENTIDO.md`.
 */
import {
  fetchWithProgress,
  loadOnnxRuntime,
  type OrtLike,
  type OrtSessionLike,
} from './piperEngine';

/** Fijado con frases que el modelo no vio al entrenar. No ajustarlo mirando una prueba. */
export const MEANING_THRESHOLD = 4.73;

const CACHE_NAME = 'pausa-mia-modelo-de-sentido-v1';
const MAX_PIECES = 62;
const START = 0;
const END = 2;
const UNKNOWN = 3;
/** Más caro que cualquier pieza conocida: sólo se usa si no hay otra. */
const UNKNOWN_PENALTY = 10;

export type Vocabulary = [piece: string, score: number][];
export type MeaningScorer = (text: string) => Promise<number>;

/** Tiene que coincidir con la limpieza usada al entrenar (`nz`). */
export function normalizeForMeaning(text: string): string {
  return text
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[^ñ]+/g, (run) => run.normalize('NFD'))
    .replace(/[\p{M}\p{Cf}]/gu, '')
    .replace(/(.)\1{2,}/g, '$1')
    .replace(/[^a-z0-9ñ.,?! ]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Parte cada palabra en las piezas más probables del vocabulario (Viterbi). */
export function createTokenizer(vocabulary: Vocabulary): (text: string) => number[] {
  const pieces = new Map(
    vocabulary.map(([piece, score], id) => [piece, { id, score }]),
  );
  const longest = vocabulary.reduce((max, [piece]) => Math.max(max, piece.length), 0);
  const unknownScore =
    vocabulary.reduce((min, [, score]) => Math.min(min, score), 0) - UNKNOWN_PENALTY;

  const tokenizeWord = (word: string): number[] => {
    const best: { score: number; from: number; id: number }[] = [
      { score: 0, from: 0, id: UNKNOWN },
    ];
    for (let end = 1; end <= word.length; end += 1) {
      let choice = {
        score: best[end - 1].score + unknownScore,
        from: end - 1,
        id: UNKNOWN,
      };
      for (let from = Math.max(0, end - longest); from < end; from += 1) {
        const piece = pieces.get(word.slice(from, end));
        if (piece && best[from].score + piece.score > choice.score) {
          choice = { score: best[from].score + piece.score, from, id: piece.id };
        }
      }
      best.push(choice);
    }
    const ids: number[] = [];
    for (let end = word.length; end > 0; end = best[end].from) {
      // Varias letras desconocidas seguidas cuentan como una sola.
      if (best[end].id !== UNKNOWN || ids[0] !== UNKNOWN) ids.unshift(best[end].id);
    }
    return ids;
  };

  return (text) =>
    text
      .split(' ')
      .filter(Boolean)
      .flatMap((word) => tokenizeWord(`▁${word}`));
}

/** El texto entero y cada oración, para que un mensaje largo no tape una frase grave. */
export function splitForMeaning(
  text: string,
  tokenize: (text: string) => number[],
): number[][] {
  const normalized = normalizeForMeaning(text);
  const sentences = normalized
    .split(/[.?!]+/)
    .map((sentence) => sentence.trim())
    .filter((sentence) => sentence.includes(' '));
  const windows: number[][] = [];
  for (const part of new Set([normalized, ...sentences])) {
    const ids = tokenize(part);
    for (let from = 0; from < ids.length; from += MAX_PIECES / 2) {
      windows.push(ids.slice(from, from + MAX_PIECES));
      if (from + MAX_PIECES >= ids.length) break;
    }
  }
  return windows;
}

export function createScorer(
  ort: OrtLike,
  session: OrtSessionLike,
  vocabulary: Vocabulary,
): MeaningScorer {
  const tokenize = createTokenizer(vocabulary);
  return async (text) => {
    let highest = -Infinity;
    for (const window of splitForMeaning(text, tokenize)) {
      const ids = [START, ...window, END];
      const dims = [1, ids.length];
      const { score } = (await session.run({
        input_ids: new ort.Tensor('int64', BigInt64Array.from(ids, BigInt), dims),
        attention_mask: new ort.Tensor(
          'int64',
          new BigInt64Array(ids.length).fill(1n),
          dims,
        ),
      })) as unknown as { score: { data: Float32Array } };
      highest = Math.max(highest, score.data[0]);
    }
    return highest;
  };
}

async function fetchCached(url: string): Promise<ArrayBuffer> {
  const cache = await globalThis.caches?.open(CACHE_NAME).catch(() => undefined);
  const stored = await cache?.match(url);
  if (stored) return stored.arrayBuffer();
  const data = await fetchWithProgress(url);
  await cache?.put(url, new Response(data.slice(0))).catch(() => undefined);
  return data;
}

let loading: Promise<MeaningScorer> | null = null;

function modelUrl(): string {
  return (import.meta.env.VITE_MEANING_MODEL_URL ?? '').replace(/\/$/, '');
}

export function isMeaningModelEnabled(): boolean {
  return modelUrl() !== '';
}

/** Baja y prepara el modelo una sola vez. Si falla, se puede volver a intentar. */
export function loadMeaningModel(): Promise<MeaningScorer> {
  loading ??= (async () => {
    const base = modelUrl();
    const [ort, model, vocabulary] = await Promise.all([
      loadOnnxRuntime(),
      fetchCached(`${base}/modelo.onnx`),
      fetchCached(`${base}/vocabulario.json`),
    ]);
    const session = await ort.InferenceSession.create(model, {
      executionProviders: ['wasm'],
    });
    return createScorer(
      ort,
      session,
      JSON.parse(new TextDecoder().decode(vocabulary)) as Vocabulary,
    );
  })().catch((error: unknown) => {
    loading = null;
    throw error;
  });
  return loading;
}

/** Devuelve el primer texto que suena a crisis, o `null`. Nunca lanza un error. */
export async function findDangerByMeaning(texts: string[]): Promise<string | null> {
  if (!isMeaningModelEnabled()) return null;
  try {
    const score = await loadMeaningModel();
    for (const text of texts) {
      if (text.trim() && (await score(text)) > MEANING_THRESHOLD) return text;
    }
  } catch {
    // Sin modelo queda el detector de siempre.
  }
  return null;
}
