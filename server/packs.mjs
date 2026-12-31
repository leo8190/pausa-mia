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
import { clientNetwork } from './clientNetwork.mjs';

export const PACK_CREDITS = 5;
/** Reintentos sin descontar otra pausa, por si el guion no llegó o no sirvió. */
export const MAX_DELIVERIES_PER_USE = 3;
/** Guiones que la app puede descartar sin costo. Acota a quien mienta para no pagar. */
export const MAX_REJECTIONS_PER_PACK = { trial: 3, paid: 10 };
const DAY_MS = 86_400_000;
/** Un regalo cuesta hasta unos US$ 0,07 (5 min): 10 son US$ 0,72 por día. Ver docs/PAQUETE.md. */
const TRIALS_PER_DAY = 10;
/** Por conexión: que una sola persona o un script no dejen a todos sin regalo. */
const TRIALS_PER_CLIENT = 2;
const CHECKOUTS_PER_MINUTE = 60;
const CHECKOUTS_PER_CLIENT_HOUR = 10;
const PENDING_DAYS = 30;
/** Lo dice la política de privacidad: si cambia acá, cambia allá. */
const TRIAL_DAYS = 90;
/** El enlace de pago vence mucho antes de que se borre una orden sin pagar. */
const CHECKOUT_EXPIRES_DAYS = 3;
const PRUNE_BATCH = 5;
const PAYMENT_CHECK_MS = 3_000;
const PAYMENT_RETRY_MS = 60_000;
const SAVE_RETRY_MS = 30_000;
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
  // Frena ventas y regalos nuevos; lo ya pagado se sigue entregando.
  const salesPaused = env.PACK_SALES_PAUSED === 'true';
  return { accessToken, ledgerPath, priceArs, returnUrls, salesPaused };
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

/** Mercado Pago pide la fecha con diferencia horaria; se usa la de Argentina. */
const argentinaDate = (ms) =>
  new Date(ms - 3 * 3_600_000).toISOString().replace('Z', '-03:00');

/**
 * ok: completo y vigente. void: devuelto o desconocido por el banco. none: no se
 * cobró. open: todo lo demás (en proceso, en disputa); no da ni quita pausas.
 */
function paymentState(payment, priceArs) {
  if (
    ['refunded', 'charged_back'].includes(payment.status) ||
    Number(payment.transaction_amount_refunded) > 0
  )
    return 'void';
  if (['rejected', 'cancelled'].includes(payment.status)) return 'none';
  return payment.status === 'approved' &&
    payment.currency_id === 'ARS' &&
    Number(payment.transaction_amount) >= priceArs
    ? 'ok'
    : 'open';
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
          expires: true,
          expiration_date_to: argentinaDate(
            Date.now() + CHECKOUT_EXPIRES_DAYS * DAY_MS,
          ),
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
    /** Pagos de la orden, con su estado. La búsqueda sólo llega a los últimos 12 meses. */
    async findPayments({ orderId, priceArs }) {
      const query = new URLSearchParams({
        external_reference: orderId,
        sort: 'date_created',
        criteria: 'desc',
        range: 'date_created',
        // Sin fechas, Mercado Pago busca sólo en los últimos 3 meses.
        begin_date: 'NOW-364DAYS',
        end_date: 'NOW',
      });
      const { results } = await call(`/v1/payments/search?${query}`);
      if (!Array.isArray(results)) throw new Error('MERCADOPAGO_RESPONSE_INVALID');
      return results
        .filter((payment) => payment.external_reference === orderId && payment.id)
        .map((payment) => ({
          id: String(payment.id),
          state: paymentState(payment, priceArs),
        }));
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
  salesPaused = false,
  canSell = () => true,
  canGift = () => true,
  canWrite = async () => true,
  now = Date.now,
  logger = console,
}) {
  const ledger = openLedger(ledgerPath);
  /** Entregas en curso, por paquete. Si el proceso se cae, no queda nada descontado. */
  const inFlight = new Map();
  const nextCheck = new Map();
  const checksRunning = new Map();
  const pruneChecked = new Map();
  let pruning = false;
  let saveRetry = null;
  // Conexiones: sólo en memoria, nunca en el registro.
  let recentCheckouts = [];
  let recentTrials = [];

  const activeUses = (codeHash) => inFlight.get(codeHash) ?? new Map();

  /** Entregas que sirvieron. Una pausa con todas descartadas no se cobra. */
  const accepted = (use) => (use ? use.count - (use.rejected ?? 0) : 0);

  function remaining(codeHash, pack) {
    const spent = Object.values(pack.uses).filter((use) => accepted(use) > 0);
    const started = [...activeUses(codeHash).keys()].filter(
      (useId) => accepted(pack.uses[useId]) === 0,
    );
    return Math.max(0, pack.credits - spent.length - started.length);
  }

  function find(code) {
    const normalized = normalizePackCode(code);
    const codeHash = normalized && hash(normalized);
    const pack =
      codeHash && Object.hasOwn(ledger.packs, codeHash) && ledger.packs[codeHash];
    if (!pack) throw new PackError('PACK_NOT_FOUND', 404);
    return { codeHash, pack };
  }

  /** Si el disco falla, lo que ya pasó sigue en memoria y se vuelve a intentar. */
  function persist() {
    try {
      ledger.save();
    } catch {
      logger.error('[packs] no se pudo guardar el registro: se reintenta');
      saveRetry ??= setTimeout(() => {
        saveRetry = null;
        persist();
      }, SAVE_RETRY_MS).unref();
    }
  }

  /** Un código que no quedó guardado no se entrega: nadie paga por algo que se pierde. */
  function add(pack) {
    const code = newCode();
    ledger.packs[hash(code)] = { createdAt: now(), uses: {}, credits: 0, ...pack };
    try {
      ledger.save();
    } catch (error) {
      delete ledger.packs[hash(code)];
      throw error;
    }
    return code;
  }

  const hadPayment = (pack) => Object.keys(pack.payments).length > 0;

  async function checkPayment(codeHash, pack) {
    let found;
    try {
      found = await payments.findPayments(pack);
    } catch (error) {
      if (pack.credits > 0) nextCheck.set(codeHash, now() + PAYMENT_RETRY_MS);
      throw error;
    }
    // Un pago que ya no aparece no es una devolución: conserva sus pausas.
    let changed = false;
    for (const { id, state } of found) {
      if (state !== 'ok' && !(state === 'void' && pack.payments[id])) continue;
      if (pack.payments[id] === state) continue;
      pack.payments[id] = state;
      changed = true;
    }
    if (changed) {
      const valid = Object.values(pack.payments).filter((state) => state === 'ok');
      pack.credits = valid.length * PACK_CREDITS;
      persist();
    }
    nextCheck.set(codeHash, now() + (pack.credits > 0 ? DAY_MS : PAYMENT_CHECK_MS));
    return found;
  }

  /** Una sola consulta a la vez por paquete: dos respuestas no se pueden cruzar. */
  async function refreshPayment(codeHash, pack, force = false) {
    if (pack.kind !== 'paid') return;
    if (!checksRunning.has(codeHash)) {
      if (!force && now() < (nextCheck.get(codeHash) ?? -Infinity)) return;
      const check = checkPayment(codeHash, pack).finally(() =>
        checksRunning.delete(codeHash),
      );
      checksRunning.set(codeHash, check);
    }
    return checksRunning.get(codeHash);
  }

  /** Con pausas a favor, una falla de Mercado Pago no frena a quien ya pagó. */
  async function refreshOrKeep(codeHash, pack) {
    try {
      await refreshPayment(codeHash, pack);
    } catch {
      if (pack.credits === 0) throw new PackError('PAYMENT_CHECK_FAILED', 502);
    }
  }

  const isAbandoned = (pack) =>
    pack.kind === 'paid' &&
    !hadPayment(pack) &&
    now() - pack.checkoutAt > PENDING_DAYS * DAY_MS;

  /** Borra órdenes viejas sólo si Mercado Pago confirma que nadie las pagó. */
  async function pruneAbandoned() {
    if (pruning) return;
    pruning = true;
    const old = Object.entries(ledger.packs)
      .filter(
        ([codeHash, pack]) =>
          isAbandoned(pack) && now() - (pruneChecked.get(codeHash) ?? 0) > DAY_MS,
      )
      .slice(0, PRUNE_BATCH);
    for (const [codeHash, pack] of old) {
      pruneChecked.set(codeHash, now());
      const found = await refreshPayment(codeHash, pack, true).catch(() => null);
      if (!found?.every(({ state }) => state === 'none') || !isAbandoned(pack))
        continue;
      delete ledger.packs[codeHash];
      nextCheck.delete(codeHash);
      pruneChecked.delete(codeHash);
      persist();
    }
    pruning = false;
  }

  /** No se cobra algo que hoy no se podría escribir. */
  const selling = () => !salesPaused && canSell();

  function returnUrlFor(origin) {
    return returnUrls.find((url) => new URL(url).origin === origin);
  }

  return {
    priceArs,
    /** Las apps de iPhone y Android quedan afuera: sus tiendas exigen su propio cobro. */
    sellsTo: (origin) => Boolean(returnUrlFor(origin)),
    selling,

    /** Un regalo se borra a los 90 días, se haya usado o no. Un paquete pago, nunca. */
    removeOldTrials() {
      const old = Object.entries(ledger.packs).filter(
        ([codeHash, pack]) =>
          pack.kind === 'trial' &&
          !inFlight.has(codeHash) &&
          now() - pack.createdAt > TRIAL_DAYS * DAY_MS,
      );
      for (const [codeHash] of old) delete ledger.packs[codeHash];
      if (old.length > 0) persist();
    },

    startTrial(clientIp) {
      if (!selling() || !canGift()) throw new PackError('TRIALS_EXHAUSTED', 429);
      const client = clientNetwork(clientIp);
      recentTrials = recentTrials.filter(({ at }) => now() - at < DAY_MS);
      const today = Object.values(ledger.packs).filter(
        (pack) => pack.kind === 'trial' && now() - pack.createdAt < DAY_MS,
      );
      const own = recentTrials.filter((trial) => trial.client === client);
      if (today.length >= TRIALS_PER_DAY || own.length >= TRIALS_PER_CLIENT)
        throw new PackError('TRIALS_EXHAUSTED', 429);
      const code = add({ kind: 'trial', credits: 1 });
      recentTrials.push({ client, at: now() });
      return code;
    },

    async startCheckout(origin, existingCode, clientIp) {
      const returnUrl = returnUrlFor(origin);
      if (!returnUrl) throw new PackError('PACK_NOT_AVAILABLE', 403);
      const client = clientNetwork(clientIp);
      recentCheckouts = recentCheckouts.filter(({ at }) => now() - at < 3_600_000);
      const lastMinute = recentCheckouts.filter(({ at }) => now() - at < 60_000);
      const own = recentCheckouts.filter((checkout) => checkout.client === client);
      if (
        lastMinute.length >= CHECKOUTS_PER_MINUTE ||
        own.length >= CHECKOUTS_PER_CLIENT_HOUR
      )
        throw new PackError('PACK_RATE_LIMIT', 429);
      recentCheckouts.push({ client, at: now() });

      let code = normalizePackCode(existingCode);
      let pack = code && ledger.packs[hash(code)];
      if (pack?.kind === 'paid') {
        // También evita que la limpieza la borre mientras tanto.
        pack.checkoutAt = now();
        // Si el pago anterior ya entró, no se le cobra de nuevo. Ante la duda, tampoco.
        try {
          await refreshPayment(hash(code), pack, true);
        } catch {
          throw new PackError('PAYMENT_CHECK_FAILED', 502);
        }
        if (remaining(hash(code), pack) > 0) return { code, checkoutUrl: null };
      }
      // Recién acá: quien ya había pagado recibe sus pausas aunque no se venda más.
      if (!selling() || !(await canWrite())) throw new PackError('SALES_PAUSED', 409);
      void pruneAbandoned();

      // Volver a intentar el mismo pago conserva el código que la persona ya tiene.
      // Un paquete que ya tuvo un pago, gastado o devuelto, no se mezcla con otro.
      if (pack?.kind === 'paid' && !hadPayment(pack)) {
        // Un enlace anterior, con otro precio, sigue valiendo.
        pack.priceArs = Math.min(pack.priceArs, priceArs);
        ledger.save();
      } else {
        code = add({
          kind: 'paid',
          orderId: randomUUID(),
          priceArs,
          payments: {},
          checkoutAt: now(),
        });
        pack = ledger.packs[hash(code)];
      }
      const { orderId } = pack;
      const checkoutUrl = await payments.createCheckout({
        orderId,
        priceArs,
        returnUrl,
      });
      return { code, checkoutUrl };
    },

    async status(code) {
      const { codeHash, pack } = find(code);
      await refreshOrKeep(codeHash, pack);
      return {
        kind: pack.kind,
        // Un paquete devuelto ya tuvo su pago: no hay nada que esperar.
        paid: pack.kind === 'trial' || hadPayment(pack),
        credits: pack.credits,
        remaining: remaining(codeHash, pack),
      };
    },

    /** Aparta una pausa. Se descuenta recién con deliver(); si no, release(). */
    async reserve(code, useId) {
      const { codeHash, pack } = find(code);
      if (typeof useId !== 'string' || !USE_PATTERN.test(useId))
        throw new PackError('PACK_USE_INVALID', 400);
      await refreshOrKeep(codeHash, pack);
      const uses = activeUses(codeHash);
      if (uses.has(useId)) throw new PackError('PACK_USE_IN_PROGRESS', 409);
      const delivered = accepted(pack.uses[useId]);
      if (delivered >= MAX_DELIVERIES_PER_USE)
        throw new PackError('PACK_USE_SPENT', 409);
      if (pack.credits === 0 || (delivered === 0 && remaining(codeHash, pack) === 0))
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
        kind: pack.kind,
        release,
        deliver() {
          if (!release()) return;
          const use = pack.uses[useId];
          pack.uses[useId] = { ...use, count: (use?.count ?? 0) + 1, at: now() };
          persist();
        },
      };
    },

    /** La app descartó por calidad o seguridad un guion que llegó entero. */
    reject(code, useId) {
      const { pack } = find(code);
      const use =
        typeof useId === 'string' && Object.hasOwn(pack.uses, useId)
          ? pack.uses[useId]
          : null;
      if (accepted(use) === 0) throw new PackError('PACK_USE_INVALID', 400);
      const total = Object.values(pack.uses).reduce(
        (sum, { rejected = 0 }) => sum + rejected,
        0,
      );
      if (total >= MAX_REJECTIONS_PER_PACK[pack.kind])
        throw new PackError('PACK_REJECTIONS_SPENT', 409);
      use.rejected = (use.rejected ?? 0) + 1;
      persist();
    },

    /**
     * Un regalo va con otro prefijo: no puede usar la voz apartada para quien pagó.
     * Identificador para la voz: sólo con una pausa entregada en las últimas 24 horas.
     */
    voiceSubject(code) {
      const { codeHash, pack } = find(code);
      const recent = Object.values(pack.uses).some(
        (use) => accepted(use) > 0 && now() - use.at < DAY_MS,
      );
      if (!recent || pack.credits === 0) return null;
      return `${pack.kind === 'paid' ? 'pack' : 'gift'}_${codeHash.slice(0, 32)}`;
    },
  };
}

/** Un error acá deja el paquete apagado; cuentas y voz siguen funcionando. */
export function buildPackService(
  env = process.env,
  logger = console,
  { canSell, canGift, canWrite } = {},
) {
  const options = resolvePackOptions(env);
  if (!options) return null;
  try {
    const service = createPackService({
      ...options,
      payments: createMercadoPago(options.accessToken),
      canSell,
      canGift,
      canWrite,
      logger,
    });
    service.removeOldTrials();
    setInterval(service.removeOldTrials, DAY_MS).unref();
    return service;
  } catch {
    logger.error('[packs] registro ilegible: paquete apagado');
    return null;
  }
}
