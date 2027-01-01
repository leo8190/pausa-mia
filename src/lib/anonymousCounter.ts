/**
 * Contador anónimo de totales, sólo con permiso.
 *
 * Con una casilla opcional y desmarcada, suma 1 a un total por hito de la
 * práctica (inicio, creada, escuchada, completa), por regreso en la semana (volvio)
 * y por fuente de enlace de una lista cerrada. No usa cookies ni crea
 * identificadores: el regreso se calcula acá, con fechas del dispositivo, y
 * nunca envía respuestas, diario, guion, audio, cuenta, URL ni referrer: la única
 * información es el nombre del total que se incrementa. Respeta DNT/GPC, excluye
 * `?pm_qa=1` y el permiso se retira en cualquier momento (deja de sumar; lo ya
 * sumado no se puede restar porque no está asociado a nadie). El permiso se recuerda
 * en el dispositivo hasta que se retira: sin eso, un regreso no se podría contar.
 */
import type { FunnelEvent } from './productFunnel';
import { noteListening, takeReturn } from './returnVisits';
import { isUsageTrackingExcluded } from './usagePrivacy';

export const COUNTER_MILESTONES: Partial<Record<FunnelEvent, CounterMilestone>> = {
  questionnaire_started: 'inicio',
  script_generated: 'creada',
  audio_started: 'escuchada',
  audio_finished: 'completa',
};
export type CounterMilestone =
  'inicio' | 'creada' | 'escuchada' | 'completa' | 'volvio';

const COUNTER_SOURCES = new Set([
  'meta',
  'facebook',
  'instagram',
  'threads',
  'tiktok',
  'youtube',
  'x',
  'whatsapp',
  'okara',
  'newsletter',
  'shared',
  'recordatorio',
  'icono',
  'buscador',
  'iprofesional',
  'wwwhatsnew',
  'mindfulness',
  'sysarmy',
  'appstore',
  'producthunt',
  'alternativeto',
  'shipitsoon',
]);

/** Sólo existe mientras el permiso está dado; no guarda fecha ni código. */
export const COUNTER_CONSENT_KEY = 'mam-counter-consent';

function readSavedConsent(): boolean {
  try {
    return localStorage.getItem(COUNTER_CONSENT_KEY) === '1';
  } catch {
    return false;
  }
}

function saveConsent(value: boolean): void {
  try {
    if (value) localStorage.setItem(COUNTER_CONSENT_KEY, '1');
    else localStorage.removeItem(COUNTER_CONSENT_KEY);
  } catch {
    // Almacenamiento bloqueado: el permiso vale sólo para esta visita.
  }
}

const NAMESPACE_PATTERN = /^[A-Za-z0-9_.-]{3,64}$/;

/** Sólo fuentes de la lista cerrada; el resto queda como "directo". */
export function getCounterSource(search: string): string {
  const value = new URLSearchParams(search).get('pm_source');
  return value && COUNTER_SOURCES.has(value) ? value : 'directo';
}

/** Origen https sin credenciales ni ruta; cualquier otro valor desactiva el contador. */
export function normalizeCounterBaseUrl(value: unknown): string | null {
  if (typeof value !== 'string' || !value.trim()) return null;
  try {
    const parsed = new URL(value.trim());
    if (parsed.protocol !== 'https:') return null;
    if (parsed.username || parsed.password) return null;
    return parsed.origin;
  } catch {
    return null;
  }
}

export function normalizeCounterNamespace(value: unknown): string | null {
  return typeof value === 'string' && NAMESPACE_PATTERN.test(value) ? value : null;
}

export function buildCounterKey(milestone: CounterMilestone, source: string): string {
  return `v1-${milestone}-${source}`;
}

type CounterOptions = {
  env?: Record<string, unknown>;
  fetchImpl?: typeof fetch;
  search?: () => string;
  excluded?: () => boolean;
};

export function createAnonymousCounter({
  env = import.meta.env,
  fetchImpl = (...args) => fetch(...args),
  search = () => (typeof window === 'undefined' ? '' : window.location.search),
  excluded = () => isUsageTrackingExcluded(),
}: CounterOptions = {}) {
  const baseUrl = normalizeCounterBaseUrl(env.VITE_ANON_COUNTER_URL);
  const namespace = normalizeCounterNamespace(env.VITE_ANON_COUNTER_NAMESPACE);
  const configured =
    baseUrl !== null &&
    namespace !== null &&
    env.VITE_DISABLE_ANALYTICS !== 'true' &&
    (env.PROD === true || env.VITE_ANON_COUNTER_IN_DEV === 'true');

  // Con DNT/GPC no se retoma: tampoco correspondería avisar que se está sumando.
  let consented = configured && !excluded() && readSavedConsent();
  let started = false;
  // Hitos de la meditación actual: los alcanzados y los ya sumados.
  let reached = new Set<CounterMilestone>();
  let counted = new Set<CounterMilestone>();
  let revision = 0;
  const listeners = new Set<() => void>();

  const isQa = () => new URLSearchParams(search()).get('pm_qa') === '1';
  const isAllowed = () => configured && !excluded() && !isQa();
  const isActive = () => consented && isAllowed();

  function hit(milestone: CounterMilestone) {
    const key = buildCounterKey(milestone, getCounterSource(search()));
    try {
      void Promise.resolve(
        fetchImpl(`${baseUrl}/hit/${namespace}/${key}`, {
          method: 'GET',
          mode: 'cors',
          credentials: 'omit',
          referrerPolicy: 'no-referrer',
          cache: 'no-store',
          keepalive: true,
        }),
      ).catch(() => undefined);
    } catch {
      // Un contador caído nunca interrumpe la meditación.
    }
  }

  /** Una vez por pestaña. Incluye las pausas de un toque, que no pasan por el cuestionario. */
  function countStart() {
    if (!isActive() || started) return;
    started = true;
    hit('inicio');
  }

  function countReturn() {
    if (isActive() && takeReturn()) hit('volvio');
  }

  /** Una vez por meditación creada, aunque el audio tenga varios segmentos o se reinicie. */
  function countInPractice(milestone: CounterMilestone) {
    if (!isActive() || counted.has(milestone)) return;
    counted.add(milestone);
    hit(milestone);
  }

  function count(event: FunnelEvent) {
    const milestone = COUNTER_MILESTONES[event];
    if (!milestone) return;
    if (milestone === 'inicio') {
      countStart();
      return;
    }
    if (milestone === 'creada') {
      reached = new Set();
      counted = new Set();
      countStart();
    } else if (!reached.has('creada')) {
      return;
    }
    reached.add(milestone);
    countInPractice(milestone);
    if (milestone === 'escuchada' && isAllowed()) {
      noteListening();
      countReturn();
    }
  }

  /** `includeCurrent` suma también la meditación recién hecha, si se pidió al final. */
  function setConsent(value: boolean, { includeCurrent = false } = {}) {
    const next = configured && value;
    // En una visita de prueba o con DNT/GPC no se guarda; retirarlo siempre lo borra.
    if (!next || isAllowed()) saveConsent(next);
    if (consented === next) return;
    consented = next;
    if (consented && includeCurrent) {
      if (reached.has('creada')) countStart();
      reached.forEach(countInPractice);
      countReturn();
    }
    revision += 1;
    listeners.forEach((listener) => listener());
  }

  // Retirarlo en una pestaña lo retira en las otras que estén abiertas.
  if (configured && typeof window !== 'undefined') {
    window.addEventListener('storage', (event) => {
      const cleared = event.key === null || event.key === COUNTER_CONSENT_KEY;
      if (cleared && !readSavedConsent()) setConsent(false);
    });
  }

  return {
    count,
    setConsent,
    isConsented: () => consented,
    isEnabled: () => configured,
    revision: () => revision,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}

export type AnonymousCounter = ReturnType<typeof createAnonymousCounter>;

export const anonymousCounter = createAnonymousCounter();
