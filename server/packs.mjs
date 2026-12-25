/**
 * Paquete de 5 pausas escritas de cero. Apagado salvo que estén todas las
 * variables de resolvePackOptions y haya un motor de IA: no se vende algo que no
 * se puede entregar.
 *
 * El registro guarda sólo cantidades, fechas y el número de pago. Nunca nombre,
 * correo, respuestas ni guiones; del código guarda un hash.
 */

import { createHash, randomInt, randomUUID } from 'node:crypto';
import {
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  writeFileSync,
} from 'node:fs';
import { dirname } from 'node:path';

export const PACK_CREDITS = 5;
/** Reintentos sin descontar otra pausa, por si el guion no llegó o no sirvió. */
export const MAX_DELIVERIES_PER_USE = 3;
const DAY_MS = 86_400_000;
/** Un regalo cuesta hasta unos US$ 0,07 (5 min): 10 son US$ 0,72 por día. Ver docs/PAQUETE.md. */
const TRIALS_PER_DAY = 10;
const CHECKOUTS_PER_MINUTE = 20;
const PENDING_DAYS = 30;
const PAYMENT_CHECK_MS = 3_000;
const MP_API = 'https://api.mercadopago.com';
const MP_TIMEOUT_MS = 8_000;
/** Sin letras ni números que se confundan al copiar el código a mano. */
const ALPHABET = '23456789ABCDEFGHJKMNPQRSTVWXYZ';
const CODE_PATTERN = new RegExp(`^PAUSA(-[${ALPHABET}]{4}){3}$`);
const USE_PATTERN = /^[0-9a-f-]{36}$/;

export class PackError extends Error {
  constructor(code, status) {
    super(code);
    this.status = status;
  }
}

/** Devuelve null mientras falte algo. El precio no tiene valor de fábrica: lo elige Leo. */
export function resolvePackOptions(env = process.env) {
  const accessToken = env.MERCADOPAGO_ACCESS_TOKEN?.trim();
  const ledgerPath = env.PACK_LEDGER_PATH?.trim();
  const priceArs = Number(env.PACK_PRICE_ARS);
  const returnUrls = (env.PACK_RETURN_URLS ?? '')
    .split(',')
    .map((url) => url.trim())
    .filter((url) => url.startsWith('https://') && URL.canParse(url));
  if (!accessToken || !ledgerPath || returnUrls.length === 0) return null;
  if (!Number.isInteger(priceArs) || priceArs < 100 || priceArs > 100_000) return null;
  return { accessToken, ledgerPath, priceArs, returnUrls };
}

export function normalizePackCode(value) {
  const code = typeof value === 'string' ? value.trim().toUpperCase() : '';
  return CODE_PATTERN.test(code) ? code : null;
}

function newCode() {
  const block = () =>
    Array.from({ length: 4 }, () => ALPHABET[randomInt(ALPHABET.length)]).join('');
  return `PAUSA-${block()}-${block()}-${block()}`;
}

const hash = (value) => createHash('sha256').update(value).digest('hex');

export function createMercadoPago(accessToken, fetchImpl = fetch) {
  async function call(path, init = {}) {
    const res = await fetchImpl(`${MP_API}${path}`, {
      ...init,
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
        ...init.headers,
      },
      signal: AbortSignal.timeout(MP_TIMEOUT_MS),
    });
    if (!res.ok) throw new Error(`MERCADOPAGO_${res.status}`);
    return res.json();
  }
  return {
    async createCheckout({ orderId, priceArs, returnUrl }) {
      const back = new URL(returnUrl);
      back.searchParams.set('paquete', 'pago');
      const preference = await call('/checkout/preferences', {
        method: 'POST',
        headers: { 'X-Idempotency-Key': randomUUID() },
        body: JSON.stringify({
          items: [
            {
              id: 'paquete-5',
              title: `Pausa Mía: ${PACK_CREDITS} pausas escritas para vos`,
              quantity: 1,
              currency_id: 'ARS',
              unit_price: priceArs,
            },
          ],
          external_reference: orderId,
          back_urls: {
            success: back.href,
            pending: back.href,
            failure: back.href,
          },
          auto_return: 'approved',
          // Efectivo y cajero tardan días en acreditarse.
          payment_methods: {
            excluded_payment_types: [{ id: 'ticket' }, { id: 'atm' }],
            installments: 1,
          },
        }),
      });
      const url = new URL(preference.init_point);
      if (
        url.protocol !== 'https:' ||
        !/(^|\.)mercadopago\.com(\.ar)?$/.test(url.hostname)
      )
        throw new Error('MERCADOPAGO_URL_INVALID');
      return url.href;
    },
    /** Cuántos pagos completos y no devueltos tiene la orden. */
    async countPaid({ orderId, priceArs }) {
      const query = new URLSearchParams({
        external_reference: orderId,
        sort: 'date_created',
        criteria: 'desc',
      });
      const { results } = await call(`/v1/payments/search?${query}`);
      if (!Array.isArray(results)) throw new Error('MERCADOPAGO_RESPONSE_INVALID');
      return results.filter(
        (payment) =>
          payment.external_reference === orderId &&
          payment.status === 'approved' &&
          payment.currency_id === 'ARS' &&
          Number(payment.transaction_amount) >= priceArs &&
          !(Number(payment.transaction_amount_refunded) > 0),
      ).length;
    },
  };
}

function openLedger(path) {
  let packs = {};
  if (existsSync(path)) {
    // Un registro dañado frena la venta. Nunca se reemplaza por uno vacío.
    packs = JSON.parse(readFileSync(path, 'utf-8')).packs;
    if (!packs || typeof packs !== 'object') throw new Error('PACK_LEDGER_INVALID');
  } else {
    mkdirSync(dirname(path), { recursive: true });
  }
  return {
    packs,
    save() {
      writeFileSync(`${path}.tmp`, JSON.stringify({ packs }), { mode: 0o600 });
      renameSync(`${path}.tmp`, path);
    },
  };
}

export function createPackService({
  priceArs,
  returnUrls,
  ledgerPath,
  payments,
  now = Date.now,
}) {
  const ledger = openLedger(ledgerPath);
  /** Entregas en curso, por paquete. Si el proceso se cae, no queda nada descontado. */
  const inFlight = new Map();
  const lastCheck = new Map();
  let recentCheckouts = [];

  const activeUses = (codeHash) => inFlight.get(codeHash) ?? new Map();

  function remaining(codeHash, pack) {
    const started = [...activeUses(codeHash).keys()].filter((use) => !pack.uses[use]);
    return Math.max(0, pack.credits - Object.keys(pack.uses).length - started.length);
  }

  function find(code) {
    const normalized = normalizePackCode(code);
    const codeHash = normalized && hash(normalized);
    const pack =
      codeHash && Object.hasOwn(ledger.packs, codeHash) && ledger.packs[codeHash];
    if (!pack) throw new PackError('PACK_NOT_FOUND', 404);
    return { codeHash, pack };
  }

  function add(pack) {
    const code = newCode();
    ledger.packs[hash(code)] = { createdAt: now(), uses: {}, credits: 0, ...pack };
    ledger.save();
    return code;
  }

  async function refreshPayment(codeHash, pack) {
    if (pack.kind !== 'paid') return;
    const every = pack.credits > 0 ? DAY_MS : PAYMENT_CHECK_MS;
    if (now() - (lastCheck.get(codeHash) ?? -Infinity) < every) return;
    lastCheck.set(codeHash, now());
    const paid = await payments.countPaid(pack);
    const credits = paid * PACK_CREDITS;
    if (credits !== pack.credits) {
      pack.credits = credits;
      if (credits > 0) pack.hadCredits = true;
      ledger.save();
    }
  }

  function returnUrlFor(origin) {
    return returnUrls.find((url) => new URL(url).origin === origin);
  }

  return {
    priceArs,
    /** Las apps de iPhone y Android quedan afuera: sus tiendas exigen su propio cobro. */
    sellsTo: (origin) => Boolean(returnUrlFor(origin)),

    startTrial() {
      const today = Object.values(ledger.packs).filter(
        (pack) => pack.kind === 'trial' && now() - pack.createdAt < DAY_MS,
      );
      if (today.length >= TRIALS_PER_DAY) throw new PackError('TRIALS_EXHAUSTED', 429);
      return add({ kind: 'trial', credits: 1 });
    },

    async startCheckout(origin, existingCode) {
      const returnUrl = returnUrlFor(origin);
      if (!returnUrl) throw new PackError('PACK_NOT_AVAILABLE', 403);
      recentCheckouts = recentCheckouts.filter((at) => now() - at < 60_000);
      if (recentCheckouts.length >= CHECKOUTS_PER_MINUTE)
        throw new PackError('PACK_RATE_LIMIT', 429);
      recentCheckouts.push(now());

      for (const [codeHash, pack] of Object.entries(ledger.packs)) {
        const abandoned =
          pack.kind === 'paid' && pack.credits === 0 && !pack.hadCredits;
        if (abandoned && now() - pack.createdAt > PENDING_DAYS * DAY_MS)
          delete ledger.packs[codeHash];
      }

      // Volver a intentar el mismo pago conserva el código que la persona ya tiene.
      let code = null;
      let pack = null;
      const normalized = normalizePackCode(existingCode);
      const existing = normalized && ledger.packs[hash(normalized)];
      if (
        existing?.kind === 'paid' &&
        existing.credits === 0 &&
        existing.priceArs === priceArs
      ) {
        code = normalized;
        pack = existing;
        // Si ese pago ya entró, no se le cobra de nuevo.
        lastCheck.delete(hash(code));
        await refreshPayment(hash(code), pack);
        if (pack.credits > 0) return { code, checkoutUrl: null };
      } else {
        code = add({ kind: 'paid', orderId: randomUUID(), priceArs });
        pack = ledger.packs[hash(code)];
      }
      const checkoutUrl = await payments.createCheckout({ ...pack, returnUrl });
      return { code, checkoutUrl };
    },

    async status(code) {
      const { codeHash, pack } = find(code);
      try {
        await refreshPayment(codeHash, pack);
      } catch {
        // Con pausas a favor, una falla de Mercado Pago no frena a quien ya pagó.
        lastCheck.delete(codeHash);
        if (pack.credits === 0) throw new PackError('PAYMENT_CHECK_FAILED', 502);
      }
      return {
        kind: pack.kind,
        paid: pack.kind === 'trial' || pack.credits > 0,
        credits: pack.credits,
        remaining: remaining(codeHash, pack),
      };
    },

    /** Aparta una pausa. Se descuenta recién con deliver(); si no, release(). */
    reserve(code, useId) {
      const { codeHash, pack } = find(code);
      if (typeof useId !== 'string' || !USE_PATTERN.test(useId))
        throw new PackError('PACK_USE_INVALID', 400);
      const uses = activeUses(codeHash);
      if (uses.has(useId)) throw new PackError('PACK_USE_IN_PROGRESS', 409);
      const previous = pack.uses[useId];
      if (previous && previous.count >= MAX_DELIVERIES_PER_USE)
        throw new PackError('PACK_USE_SPENT', 409);
      if (pack.credits === 0 || (!previous && remaining(codeHash, pack) === 0))
        throw new PackError('PACK_EMPTY', 402);
      uses.set(useId, true);
      inFlight.set(codeHash, uses);
      let open = true;
      const release = () => {
        if (!open) return false;
        open = false;
        uses.delete(useId);
        if (uses.size === 0) inFlight.delete(codeHash);
        return true;
      };
      return {
        release,
        deliver() {
          if (!release()) return;
          pack.uses[useId] = { count: (previous?.count ?? 0) + 1, at: now() };
          ledger.save();
        },
      };
    },

    /**
     * Un regalo va con otro prefijo: no puede usar la voz apartada para quien pagó.
     * Identificador para la voz: sólo con una pausa entregada en las últimas 24 horas.
     */
    voiceSubject(code) {
      const { codeHash, pack } = find(code);
      const recent = Object.values(pack.uses).some((use) => now() - use.at < DAY_MS);
      if (!recent || pack.credits === 0) return null;
      return `${pack.kind === 'paid' ? 'pack' : 'gift'}_${codeHash.slice(0, 32)}`;
    },
  };
}

/** Un error acá deja el paquete apagado; cuentas y voz siguen funcionando. */
export function buildPackService(env = process.env, logger = console) {
  const options = resolvePackOptions(env);
  if (!options) return null;
  try {
    return createPackService({
      ...options,
      payments: createMercadoPago(options.accessToken),
    });
  } catch {
    logger.error('[packs] registro ilegible: paquete apagado');
    return null;
  }
}
