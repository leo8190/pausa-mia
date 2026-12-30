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
/**
 * Queda guardada mientras el modelo trabaja, sin nada de lo escrito. Si al abrir la app sigue
 * ahí, es que el teléfono cerró la página, seguramente por memoria: por unos días no se usa.
 */
export const WORKING_KEY = 'mam-meaning-working';
const PAUSE_AFTER_CRASH_MS = 7 * 24 * 60 * 60 * 1000;

let worker: Worker | null = null;
let nextId = 0;
let failures = 0;
let retryAt = 0;
let idleTimer: ReturnType<typeof setTimeout> | undefined;
let closeWhenDone = false;
const waiting = new Map<number, (response: MeaningResponse) => void>();

function setWorking(working: boolean): void {
  try {
    if (working) localStorage.setItem(WORKING_KEY, String(Date.now()));
    else localStorage.removeItem(WORKING_KEY);
  } catch {
    // Sin almacenamiento no hay freno, pero la app sigue.
  }
}

function crashedRecently(): boolean {
  try {
    const since = Date.now() - Number(localStorage.getItem(WORKING_KEY) ?? 0);
    return since < PAUSE_AFTER_CRASH_MS;
  } catch {
    return false;
  }
}

/** Se mira una sola vez, al abrir la app. */
const isPaused = crashedRecently();
if (!isPaused) {
  // Salir o recargar a mano no es un cierre del teléfono.
  window.addEventListener('pagehide', () => {
    if (waiting.size > 0) setWorking(false);
  });
}

function modelUrl(): string {
  const folder = (import.meta.env.VITE_MEANING_MODEL_URL ?? '').replace(/\/$/, '');
  if (!folder) return '';
  // «modelo» es una carpeta del propio sitio; también acepta una dirección completa.
  return new URL(folder, new URL(import.meta.env.BASE_URL, window.location.href)).href;
}

/** Con «ahorro de datos» se usa el modelo ya guardado, pero no se baja. */
function savesData(): boolean {
  const { connection } = navigator as Navigator & {
    connection?: { saveData?: boolean };
  };
  return connection?.saveData === true;
}

/** Safari no informa la memoria. */
function hasLittleMemory(): boolean {
  const { deviceMemory } = navigator as Navigator & { deviceMemory?: number };
  return deviceMemory !== undefined && deviceMemory <= 1;
}

export function isMeaningModelEnabled(): boolean {
  return (
    !isPaused &&
    modelUrl() !== '' &&
    typeof Worker !== 'undefined' &&
    !hasLittleMemory()
  );
}

function close(): void {
  clearTimeout(idleTimer);
  worker?.terminate();
  worker = null;
  closeWhenDone = false;
  if (waiting.size > 0) setWorking(false);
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
      console.warn('No se pudo usar el modelo de la ayuda:', data.reason);
      fail();
      return;
    }
    failures = 0;
    const resolve = waiting.get(data.id);
    waiting.delete(data.id);
    if (waiting.size === 0) {
      setWorking(false);
      if (closeWhenDone) close();
      else if (!data.unsaved) idleTimer = setTimeout(close, IDLE_MS);
    }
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
    setWorking(true);
    try {
      worker ??= open();
      const request: MeaningRequest = {
        id,
        baseUrl: modelUrl(),
        onlySaved: savesData(),
        texts,
      };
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

/** Al empezar la pausa: devuelve la memoria, que ahora necesita la voz. */
export function releaseMeaningModel(): void {
  if (!worker) return;
  if (waiting.size === 0) close();
  else closeWhenDone = true;
}

export interface MeaningAnswer {
  /** Primer texto que suena a crisis, o `null`. */
  danger: string | null;
  /** Textos dudosos: conviene preguntarle a la persona. */
  doubtful: string[];
  /** Textos que la lista reconoce y el modelo está seguro de que no son una crisis. */
  calm: string[];
}

/**
 * Revisa los textos. `null` si no pudo revisarlos: no quiere decir que no haya peligro.
 * Nunca lanza un error. Si el modelo no se pudo
 * bajar, vuelve a intentar solo, así que la respuesta puede tardar más de un minuto.
 */
export async function findDangerByMeaning(
  texts: string[],
): Promise<MeaningAnswer | null> {
  const written = texts.filter((text) => text.trim());
  if (!isMeaningModelEnabled() || written.length === 0) {
    return null;
  }
  let response = await ask(written);
  while (response.failed && failures < MAX_FAILURES) {
    const wait = Math.max(0, retryAt - Date.now());
    await new Promise((resolve) => setTimeout(resolve, wait));
    response = await ask(written);
  }
  if (response.failed) return null;
  return {
    danger: response.found ?? null,
    doubtful: response.doubtful ?? [],
    calm: response.calm ?? [],
  };
}
