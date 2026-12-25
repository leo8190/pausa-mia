/**
 * Lo que la app usa del modelo de sentido. Apagado salvo que se configure
 * `VITE_MEANING_MODEL_URL` (carpeta con `modelo.onnx.gz` y `vocabulario.json`).
 */
import type { MeaningRequest, MeaningResponse } from './meaningWorker';

/** Sin uso, el worker se cierra y devuelve la memoria. El modelo queda guardado. */
const IDLE_MS = 20_000;
/** Si no se pudo bajar, no insistir con cada letra. */
const RETRY_MS = 60_000;
const MAX_FAILURES = 3;

let worker: Worker | null = null;
let nextId = 0;
let failures = 0;
let retryAt = 0;
let idleTimer: ReturnType<typeof setTimeout> | undefined;
const waiting = new Map<number, (response: MeaningResponse) => void>();

function modelUrl(): string {
  return (import.meta.env.VITE_MEANING_MODEL_URL ?? '').replace(/\/$/, '');
}

/** Con «ahorro de datos» o muy poca memoria no se baja: queda el detector de siempre. */
function canDownload(): boolean {
  const { connection, deviceMemory } = navigator as Navigator & {
    connection?: { saveData?: boolean };
    deviceMemory?: number;
  };
  return !connection?.saveData && (deviceMemory ?? 4) > 1;
}

export function isMeaningModelEnabled(): boolean {
  return modelUrl() !== '' && typeof Worker !== 'undefined' && canDownload();
}

function close(): void {
  clearTimeout(idleTimer);
  worker?.terminate();
  worker = null;
  for (const [id, resolve] of waiting) resolve({ id, failed: true });
  waiting.clear();
}

function fail(): void {
  failures += 1;
  retryAt = Date.now() + RETRY_MS;
  close();
}

function open(): Worker {
  const created = new Worker(new URL('./meaningWorker.ts', import.meta.url), {
    type: 'module',
  });
  created.onmessage = ({ data }: MessageEvent<MeaningResponse>) => {
    if (data.failed) {
      fail();
      return;
    }
    failures = 0;
    const resolve = waiting.get(data.id);
    waiting.delete(data.id);
    if (waiting.size === 0) idleTimer = setTimeout(close, IDLE_MS);
    resolve?.(data);
  };
  created.onerror = fail;
  return created;
}

function ask(texts: string[]): Promise<MeaningResponse> {
  const id = (nextId += 1);
  if (!worker && (failures >= MAX_FAILURES || Date.now() < retryAt)) {
    return Promise.resolve({ id, failed: true });
  }
  return new Promise((resolve) => {
    clearTimeout(idleTimer);
    waiting.set(id, resolve);
    try {
      worker ??= open();
      const request: MeaningRequest = { id, baseUrl: modelUrl(), texts };
      worker.postMessage(request);
    } catch {
      fail();
    }
  });
}

/** Baja el modelo mientras la persona escribe, para tenerlo listo al avanzar. */
export function prepareMeaningModel(): void {
  if (isMeaningModelEnabled() && !worker) void ask([]);
}

/**
 * Primer texto que suena a crisis, o `null`. Nunca lanza un error. Si el modelo no se pudo
 * bajar, vuelve a intentar solo, así que la respuesta puede tardar más de un minuto.
 */
export async function findDangerByMeaning(texts: string[]): Promise<string | null> {
  const written = texts.filter((text) => text.trim());
  if (!isMeaningModelEnabled() || written.length === 0) return null;
  let response = await ask(written);
  while (response.failed && failures < MAX_FAILURES) {
    const wait = Math.max(0, retryAt - Date.now());
    await new Promise((resolve) => setTimeout(resolve, wait));
    response = await ask(written);
  }
  return response.found ?? null;
}
