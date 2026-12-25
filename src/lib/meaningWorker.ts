/// <reference lib="webworker" />
/** Baja el modelo de sentido y lo corre fuera de la pantalla, para no trabarla. */
import {
  createScorer,
  MEANING_FILES,
  MEANING_THRESHOLD,
  type MeaningScorer,
  type Vocabulary,
} from './meaningModel';
import { fetchWithProgress, loadOnnxRuntime } from './piperEngine';

export interface MeaningRequest {
  id: number;
  baseUrl: string;
  /** Vacío: sólo dejar el modelo listo. */
  texts: string[];
}

export interface MeaningResponse {
  id: number;
  /** Primer texto que suena a crisis, `null` si no hay. */
  found?: string | null;
  failed?: boolean;
}

const CACHE_NAME = 'pausa-mia-modelo-de-sentido';

async function hash(data: ArrayBuffer): Promise<string> {
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', data));
  return Array.from(digest, (byte) => byte.toString(16).padStart(2, '0')).join('');
}

/** Sólo se usa y se guarda un archivo con la huella esperada. */
async function fetchVerified(
  baseUrl: string,
  name: keyof typeof MEANING_FILES,
): Promise<ArrayBuffer> {
  const expected = MEANING_FILES[name];
  const url = new URL(
    `${baseUrl}/${name}?v=${expected.slice(0, 12)}`,
    self.location.href,
  ).href;
  const cache = await globalThis.caches?.open(CACHE_NAME).catch(() => undefined);
  const stored = await (await cache?.match(url))?.arrayBuffer();
  if (stored && (await hash(stored)) === expected) return stored;

  const data = await fetchWithProgress(url);
  if ((await hash(data)) !== expected) throw new Error('MEANING_FILE_MISMATCH');
  // Las versiones viejas del mismo archivo sólo ocupan lugar.
  for (const request of (await cache?.keys()) ?? []) {
    if (request.url.includes(`/${name}?`)) await cache?.delete(request);
  }
  await cache?.put(url, new Response(data)).catch(() => undefined);
  return data;
}

function gunzip(data: ArrayBuffer): Promise<ArrayBuffer> {
  const stream = new Blob([data]).stream().pipeThrough(new DecompressionStream('gzip'));
  return new Response(stream).arrayBuffer();
}

async function load(baseUrl: string): Promise<MeaningScorer> {
  if (typeof DecompressionStream === 'undefined') throw new Error('NO_DECOMPRESSION');
  const [ort, model, vocabulary] = await Promise.all([
    loadOnnxRuntime(),
    fetchVerified(baseUrl, 'modelo.onnx.gz').then(gunzip),
    fetchVerified(baseUrl, 'vocabulario.json'),
  ]);
  const session = await ort.InferenceSession.create(model, {
    executionProviders: ['wasm'],
  });
  return createScorer(
    ort,
    session,
    JSON.parse(new TextDecoder().decode(vocabulary)) as Vocabulary,
  );
}

let scorer: Promise<MeaningScorer> | null = null;

self.onmessage = async ({ data }: MessageEvent<MeaningRequest>) => {
  let response: MeaningResponse = { id: data.id, found: null };
  try {
    scorer ??= load(data.baseUrl);
    const score = await scorer;
    for (const text of data.texts) {
      if ((await score(text)) > MEANING_THRESHOLD) {
        response = { id: data.id, found: text };
        break;
      }
    }
  } catch {
    response = { id: data.id, failed: true };
  }
  self.postMessage(response);
};
