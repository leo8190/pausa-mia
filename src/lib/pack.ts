import { buildAccountApiUrl } from './accountApiUrl';

/** Único dato del paquete en el dispositivo. Va aparte: borrar la sesión no lo toca. */
export const PACK_KEY = 'mam-pack';
/** Dura lo que la pestaña. No dice por qué: sólo que en esta visita no se ofrece nada. */
const NO_OFFERS_KEY = 'mam-no-offers';
/** Igual que en server/packs.mjs. */
const MAX_DELIVERIES_PER_USE = 3;
const TIMEOUT_MS = 12_000;
const REJECT_TIMEOUT_MS = 3_000;
const CODE_PATTERN = /^PAUSA(-[2-9A-Z]{4}){3}$/;

export interface PackOffer {
  priceArs: number;
  credits: number;
  /** false: hoy no se vende ni se regala, pero lo ya pagado se puede usar. */
  sales: boolean;
}

export interface PackStatus {
  kind: 'trial' | 'paid';
  paid: boolean;
  credits: number;
  remaining: number;
}

export class PackRequestError extends Error {
  constructor(
    public readonly code: string,
    public readonly status: number,
  ) {
    super(code);
    this.name = 'PackRequestError';
  }
}

/** Sin esta variable la app no consulta al servidor ni muestra nada del paquete. */
export function packsEnabled(): boolean {
  return import.meta.env.VITE_PACKS_ENABLED === 'true';
}

interface StoredPack {
  code: string;
  /** Pausa sin escuchar todavía: repetirla no descuenta otra. */
  useId?: string;
  /** Veces que ya llegó el guion de esa pausa. */
  deliveries?: number;
}

// Copia en memoria, por si el navegador no deja guardar.
let memory: StoredPack | null = null;

function read(): StoredPack | null {
  try {
    const parsed = JSON.parse(
      localStorage.getItem(PACK_KEY) ?? 'null',
    ) as StoredPack | null;
    if (parsed && CODE_PATTERN.test(parsed.code)) return parsed;
  } catch {
    // Almacenamiento bloqueado o dato dañado.
  }
  return memory;
}

function write(pack: StoredPack | null): void {
  memory = pack;
  try {
    if (pack) localStorage.setItem(PACK_KEY, JSON.stringify(pack));
    else localStorage.removeItem(PACK_KEY);
  } catch {
    // Queda en memoria hasta cerrar la página.
  }
}

export function normalizePackCode(value: string): string | null {
  const code = value.trim().toUpperCase().replace(/\s+/g, '');
  return CODE_PATTERN.test(code) ? code : null;
}

export function getPackCode(): string | null {
  return read()?.code ?? null;
}

export function savePackCode(code: string): void {
  if (read()?.code !== code) write({ code });
}

export function removePackCode(): void {
  write(null);
  clearPackVoice();
}

export function packRequestHeaders(code: string): Record<string, string> {
  const stored = read();
  const current: StoredPack =
    stored?.code === code && stored.useId
      ? stored
      : { code, useId: crypto.randomUUID() };
  const useId = current.useId!;
  write(current);
  return { 'X-Pausa-Pack': code, 'X-Pausa-Use': useId };
}

/** El guion llegó. Si se pierde antes de escucharlo, se puede volver a crear. */
export function markPackDelivery(): void {
  const stored = read();
  if (stored) write({ ...stored, deliveries: (stored.deliveries ?? 0) + 1 });
}

export function hasUnheardPackPause(): boolean {
  const deliveries = read()?.deliveries ?? 0;
  return deliveries > 0 && deliveries < MAX_DELIVERIES_PER_USE;
}

/** Ya se escuchó, o no admite más intentos: el próximo pedido es otra pausa. */
export function finishPackUse(): void {
  const stored = read();
  if (stored) write({ code: stored.code });
}

let noOffers = false;

export function stopPackOffers(): void {
  try {
    sessionStorage.setItem(NO_OFFERS_KEY, '1');
  } catch {
    // Queda en memoria hasta cerrar la página.
    noOffers = true;
  }
}

export function packOffersStopped(): boolean {
  try {
    return noOffers || sessionStorage.getItem(NO_OFFERS_KEY) === '1';
  } catch {
    return noOffers;
  }
}

let voiceCode: string | null = null;

export function activatePackVoice(code: string): void {
  voiceCode = code;
}

export const packVoiceActive = (): boolean => voiceCode !== null;

export function clearPackVoice(): void {
  voiceCode = null;
}

/** Un texto nuevo no entra en el cupo de voz de invitados. */
export function packVoiceHeaders(): { headers?: Record<string, string> } {
  return voiceCode ? { headers: { 'X-Pausa-Pack': voiceCode } } : {};
}

/** El guion llegó pero la app no lo usó: avisa para que no se descuente. */
export async function reportPackRejection(code: string): Promise<void> {
  const stored = read();
  if (stored?.code !== code || !stored.useId) return;
  await fetch(buildAccountApiUrl('/api/pack/reject'), {
    method: 'POST',
    credentials: 'omit',
    keepalive: true,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ code, useId: stored.useId }),
    signal: AbortSignal.timeout(REJECT_TIMEOUT_MS),
  }).catch(() => undefined);
}

async function request<T>(path: string, body?: unknown): Promise<T> {
  const res = await fetch(buildAccountApiUrl(`/api/pack/${path}`), {
    method: body === undefined ? 'GET' : 'POST',
    credentials: 'omit',
    ...(body === undefined
      ? {}
      : {
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
        }),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  const data = (await res.json().catch(() => null)) as (T & { error?: string }) | null;
  if (!res.ok || !data)
    throw new PackRequestError(data?.error ?? 'PACK_UNAVAILABLE', res.status);
  return data;
}

export async function fetchPackOffer(): Promise<PackOffer | null> {
  const data = await request<{ enabled: boolean } & PackOffer>('offer');
  return data.enabled === true && Number.isInteger(data.priceArs) ? data : null;
}

export const fetchPackStatus = (code: string) =>
  request<PackStatus>('status', { code });

export async function startPackTrial(): Promise<void> {
  const { code } = await request<{ code: string }>('trial', {});
  savePackCode(code);
}

/** Devuelve la página de Mercado Pago, o null si ese pago ya estaba hecho. */
export async function startPackCheckout(): Promise<string | null> {
  const result = await request<{ code: string; checkoutUrl: string | null }>(
    'checkout',
    { code: getPackCode() },
  );
  // Primero se guarda el código: si la persona cierra la pestaña, no pierde el pago.
  savePackCode(result.code);
  if (result.checkoutUrl === null) return null;
  const { protocol, hostname } = new URL(result.checkoutUrl);
  if (protocol !== 'https:' || !/(^|\.)mercadopago\.com(\.ar)?$/.test(hostname))
    throw new PackRequestError('CHECKOUT_URL_INVALID', 502);
  return result.checkoutUrl;
}

export function formatArs(amount: number): string {
  return `$${amount.toString().replace(/\B(?=(\d{3})+$)/g, '.')}`;
}
