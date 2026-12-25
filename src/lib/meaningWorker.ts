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

/** Hay servidores que mandan el `.gz` ya descomprimido por el navegador. */
async function unpack(data: ArrayBuffer): Promise<ArrayBuffer> {
  const [first, second] = new Uint8Array(data, 0, Math.min(2, data.byteLength));
  if (first !== 0x1f || second !== 0x8b) return data;
  const stream = new Blob([data]).stream().pipeThrough(new DecompressionStream('gzip'));
  return new Response(stream).arrayBuffer();
}

/** Devuelve el contenido sólo si tiene la huella esperada; si no, `null`. */
async function verify(
  data: ArrayBuffer,
  expected: string,
): Promise<ArrayBuffer | null> {
  const content = await unpack(data);
  return (await hash(content)) === expected ? content : null;
}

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
  const saved = stored && (await verify(stored, expected).catch(() => null));
  if (saved) return saved;

  const data = await fetchWithProgress(url);
  const content = await verify(data, expected);
  if (!content) throw new Error('MEANING_FILE_MISMATCH');
  // Las versiones viejas del mismo archivo sólo ocupan lugar.
  for (const request of (await cache?.keys()) ?? []) {
    if (request.url.includes(`/${name}?`)) await cache?.delete(request);
  }
  await cache?.put(url, new Response(data)).catch(() => undefined);
  return content;
}

async function load(baseUrl: string): Promise<MeaningScorer> {
  if (typeof DecompressionStream === 'undefined') throw new Error('NO_DECOMPRESSION');
  const [ort, model, vocabulary] = await Promise.all([
    loadOnnxRuntime(),
    fetchVerified(baseUrl, 'modelo.onnx.gz'),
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
