/// <reference lib="webworker" />
/** Baja el modelo de sentido y lo corre fuera de la pantalla, para no trabarla. */
import { isListedButCalm } from './meaningCalm';
import {
  createScorer,
  MEANING_DOUBT_THRESHOLD,
  MEANING_FILES,
  MEANING_THRESHOLD,
  type MeaningScorer,
  type Vocabulary,
} from './meaningModel';
import { fetchWithProgress, loadOnnxRuntime } from './piperEngine';

export interface MeaningRequest {
  id: number;
  baseUrl: string;
  /** No bajar nada: usar el modelo sólo si ya está guardado. */
  onlySaved: boolean;
  /** Vacío: sólo dejar el modelo listo. */
  texts: string[];
}

export interface MeaningResponse {
  id: number;
  /** Primer texto que suena a crisis, `null` si no hay. */
  found?: string | null;
  /** Textos que no alcanzan para abrir la ayuda, pero sí para preguntar. */
  doubtful?: string[];
  /** Textos que la lista reconoce y el modelo está seguro de que no son una crisis. */
  calm?: string[];
  failed?: boolean;
  /** Por qué falló, sin nada de lo escrito. */
  reason?: string;
  /** El navegador no pudo guardar el modelo: cerrar el worker obligaría a bajarlo otra vez. */
  unsaved?: boolean;
}

const CACHE_NAME = 'pausa-mia-modelo-de-sentido';
/** Un mega por vez. */
const UNPACK_CHUNK = 1 << 20;
let unsaved = false;

async function hash(data: ArrayBuffer): Promise<string> {
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', data));
  return Array.from(digest, (byte) => byte.toString(16).padStart(2, '0')).join('');
}

/** Hay servidores que mandan el `.gz` ya descomprimido por el navegador. */
async function unpack(data: ArrayBuffer): Promise<ArrayBuffer> {
  const [first, second] = new Uint8Array(data, 0, Math.min(2, data.byteLength));
  if (first !== 0x1f || second !== 0x8b) return data;
  // De a pedazos y sin pasar por un Blob: en Safari ese camino a veces se queda trabado.
  const { readable, writable } = new DecompressionStream('gzip');
  const feed = async () => {
    const writer = writable.getWriter();
    for (let from = 0; from < data.byteLength; from += UNPACK_CHUNK) {
      const size = Math.min(UNPACK_CHUNK, data.byteLength - from);
      await writer.write(new Uint8Array(data, from, size));
    }
    await writer.close();
  };
  const [content] = await Promise.all([new Response(readable).arrayBuffer(), feed()]);
  return content;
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
  onlySaved: boolean,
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
  if (onlySaved) throw new Error('MEANING_FILE_NOT_SAVED');

  const data = await fetchWithProgress(url);
  const content = await verify(data, expected);
  if (!content) throw new Error('MEANING_FILE_MISMATCH');
  // Las versiones viejas del mismo archivo sólo ocupan lugar.
  for (const request of (await cache?.keys()) ?? []) {
    if (request.url.includes(`/${name}?`)) await cache?.delete(request);
  }
  try {
    if (!cache) throw new Error('NO_CACHE');
    await cache.put(url, new Response(data));
  } catch {
    unsaved = true;
  }
  return content;
}

async function load({ baseUrl, onlySaved }: MeaningRequest): Promise<MeaningScorer> {
  if (typeof DecompressionStream === 'undefined') throw new Error('NO_DECOMPRESSION');
  const files = Promise.all([
    fetchVerified(baseUrl, 'modelo.onnx.gz', onlySaved),
    fetchVerified(baseUrl, 'vocabulario.json', onlySaved),
  ]);
  // Con ahorro de datos, el motor se pide sólo si el modelo está guardado.
  if (onlySaved) await files;
  const engine = loadOnnxRuntime();
  // Si el motor falla, primero se termina de guardar el modelo: así no se baja otra vez.
  await Promise.allSettled([engine, files]);
  const [ort, [model, vocabulary]] = await Promise.all([engine, files]);
  // Los 30 segundos de la voz no le alcanzan a un teléfono lento.
  if (ort.env?.wasm) ort.env.wasm.initTimeout = 120_000;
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
/** Puntajes de la última revisión: cada pantalla vuelve a pedir los mismos textos. */
let known = new Map<string, number>();
let knownCalm = new Map<string, boolean>();

async function review(data: MeaningRequest): Promise<void> {
  let response: MeaningResponse = { id: data.id, found: null };
  try {
    scorer ??= load(data);
    const score = await scorer;
    const doubtful: string[] = [];
    const calm: string[] = [];
    known = new Map([...known].filter(([text]) => data.texts.includes(text)));
    knownCalm = new Map([...knownCalm].filter(([text]) => data.texts.includes(text)));
    for (const text of data.texts) {
      const value = known.get(text) ?? (await score(text));
      known.set(text, value);
      if (value > MEANING_THRESHOLD) {
        response = { id: data.id, found: text };
        break;
      }
      if (value > MEANING_DOUBT_THRESHOLD) doubtful.push(text);
      const isCalm = knownCalm.get(text) ?? (await isListedButCalm(text, value, score));
      knownCalm.set(text, isCalm);
      if (isCalm) calm.push(text);
    }
    if (!response.found) response = { ...response, doubtful, calm };
  } catch (error) {
    response = { id: data.id, failed: true, reason: String(error) };
  }
  self.postMessage({ ...response, unsaved });
}

/**
 * De a una: mientras el modelo baja se juntan varias revisiones, y si después corren a la vez el
 * motor se rompe y el navegador cierra la página.
 */
let queue = Promise.resolve();
self.onmessage = ({ data }: MessageEvent<MeaningRequest>) => {
  queue = queue.then(() => review(data));
};
