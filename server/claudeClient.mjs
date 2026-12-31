/**
 * Llamada mínima a la API de Claude, con tope diario de gasto.
 * Usa fetch porque la imagen del servidor no instala dependencias.
 */

import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';

const API_URL = 'https://api.anthropic.com/v1/messages';
const API_VERSION = '2026-10-21';

/** US$ por millón de tokens. Fuente: platform.claude.com, precios, 25/12/2026. */
export const PRICES = {
  'claude-sonnet-5-6': { input: 2, output: 10 },
  'claude-haiku-5-5': { input: 0.1, output: 0.5 },
};

export function costUsd(model, inputTokens, outputTokens) {
  const price = PRICES[model];
  if (!price) throw new Error('MODEL_PRICE_UNKNOWN');
  return (inputTokens * price.input + outputTokens * price.output) / 1e6;
}

const utcDay = (nowMs) => new Date(nowMs).toISOString().slice(0, 10);

/**
 * Reserva el peor costo antes de llamar y lo corrige con el real. Con archivo
 * sobrevive reinicios; si el archivo está roto, no deja gastar.
 */
export class DailySpendCap {
  constructor(maxUsd, filePath, nowMs = Date.now) {
    this.maxUsd = maxUsd;
    this.filePath = filePath;
    this.nowMs = nowMs;
    this.state = { day: utcDay(nowMs()), usd: 0 };
    this.broken = !(maxUsd > 0);
    if (!filePath) return;
    try {
      const saved = JSON.parse(readFileSync(filePath, 'utf8'));
      if (typeof saved?.day !== 'string' || !(saved.usd >= 0)) this.broken = true;
      else this.state = { day: saved.day, usd: saved.usd };
    } catch (error) {
      if (error.code !== 'ENOENT') this.broken = true;
    }
  }

  add(usd) {
    const day = utcDay(this.nowMs());
    const spent = this.state.day === day ? this.state.usd : 0;
    this.state = { day, usd: Math.max(0, spent + usd) };
    if (!this.filePath) return;
    try {
      mkdirSync(dirname(this.filePath), { recursive: true });
      writeFileSync(`${this.filePath}.tmp`, JSON.stringify(this.state), {
        mode: 0o600,
      });
      renameSync(`${this.filePath}.tmp`, this.filePath);
    } catch {
      this.broken = true;
    }
  }

  /** Lo que queda por gastar hoy. */
  left() {
    const spent = this.state.day === utcDay(this.nowMs()) ? this.state.usd : 0;
    return this.broken ? 0 : Math.max(0, this.maxUsd - spent);
  }

  reserve(usd) {
    const spent = this.state.day === utcDay(this.nowMs()) ? this.state.usd : 0;
    if (this.broken || spent + usd > this.maxUsd) return false;
    this.add(usd);
    return !this.broken;
  }
}

/**
 * Gasto de los regalos: cuenta en el tope general y además en uno propio más chico, para
 * que nunca se lleven lo que necesita quien pagó.
 */
export class GiftSpendCap {
  constructor(total, gifts) {
    Object.assign(this, { total, gifts });
  }

  add(usd) {
    this.gifts.add(usd);
    this.total.add(usd);
  }

  reserve(usd) {
    if (!this.gifts.reserve(usd)) return false;
    if (this.total.reserve(usd)) return true;
    this.gifts.add(-usd);
    return false;
  }

  left() {
    return Math.min(this.gifts.left(), this.total.left());
  }
}

/** Tope por conexión, sólo en memoria: la IP nunca se guarda ni se registra. */
export class ClientLimiter {
  constructor({ perMinute = 3, perDay = 10, nowMs = Date.now } = {}) {
    Object.assign(this, { perMinute, perDay, nowMs, hits: new Map() });
  }

  allow(client) {
    const now = this.nowMs();
    for (const [key, times] of this.hits) {
      const recent = times.filter((time) => now - time < 86400000);
      if (recent.length) this.hits.set(key, recent);
      else this.hits.delete(key);
    }
    const times = this.hits.get(client) ?? [];
    const lastMinute = times.filter((time) => now - time < 60000).length;
    if (lastMinute >= this.perMinute || times.length >= this.perDay) return false;
    this.hits.set(client, [...times, now]);
    return true;
  }
}

export function createClaudeCaller({ apiKey, cap, fetchImpl = fetch, log = () => {} }) {
  return async function callModel(request) {
    const { model, effort, maxTokens, system, user, schema, signal } = request;
    // Un token nunca es más corto que un carácter en estos textos: es un techo.
    const worst = costUsd(model, system.length + user.length + 1000, maxTokens);
    if (!cap.reserve(worst)) throw new Error('SPEND_CAP_REACHED');

    const res = await fetchImpl(API_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': apiKey,
        'anthropic-version': API_VERSION,
      },
      body: JSON.stringify({
        model,
        max_tokens: maxTokens,
        system,
        messages: [{ role: 'user', content: user }],
        output_config: { effort, format: { type: 'json_schema', schema } },
      }),
      signal,
    });
    if (!res.ok) {
      // Un error de la API no se cobra. Un corte o una demora sí puede: ahí la reserva queda.
      cap.add(-worst);
      const body = await res.json().catch(() => null);
      throw Object.assign(new Error('PROVIDER_ERROR'), {
        status: res.status,
        code: body?.error?.details?.error_code,
      });
    }

    const data = await res.json();
    const { input_tokens: input = 0, output_tokens: output = 0 } = data.usage ?? {};
    if (data.usage) {
      const real = costUsd(model, input, output);
      cap.add(real - worst);
      log({ model, input, output, usd: real, stop: data.stop_reason });
    }
    if (data.stop_reason !== 'end_turn') throw new Error('PROVIDER_INCOMPLETE');
    const text = data.content?.find((block) => block.type === 'text')?.text;
    if (!text) throw new Error('PROVIDER_EMPTY');
    return JSON.parse(text);
  };
}

const WRITE_CHECK_MS = 10 * 60_000;

/**
 * Un pedido mínimo antes de cobrar, de menos de US$ 0,001. Da false si la API nos
 * rechaza: clave vencida, cuenta sin saldo o tope de gasto. Un corte, una demora o el
 * límite por minuto se pasan solos y las pausas no vencen: ahí se vende igual.
 * Códigos: platform.claude.com/docs/en/api/errors
 */
export function createWriteCheck(callModel, model, nowMs = Date.now) {
  let okUntil = 0;
  return async function canWrite() {
    if (nowMs() < okUntil) return true;
    try {
      await callModel({
        model,
        effort: 'low',
        maxTokens: 500,
        system: 'Contestá que sí.',
        user: '¿Estás?',
        schema: {
          type: 'object',
          properties: { si: { type: 'boolean' } },
          required: ['si'],
          additionalProperties: false,
        },
        signal: AbortSignal.timeout(4000),
      });
      okUntil = nowMs() + WRITE_CHECK_MS;
      return true;
    } catch ({ status, code }) {
      if (status === 429) return code !== 'enforced_spend_limit_reached';
      return !(status >= 400 && status < 500);
    }
  };
}

/**
 * Apagado salvo que se pida el motor y exista la clave. En producción exige además
 * dónde guardar el gasto: Fly apaga la máquina sola y en memoria el tope volvería a cero.
 */
export function resolveClaudeOptions(env = process.env) {
  if (env.AI_SCRIPT_ENGINE !== 'claude' || !env.ANTHROPIC_API_KEY) return null;
  const production = Boolean(env.FLY_APP_NAME) || env.NODE_ENV === 'production';
  if (production && !env.AI_SCRIPT_SPEND_PATH) return null;
  const maxUsd = Number(env.AI_SCRIPT_MAX_USD_PER_DAY ?? 1);
  const maxGiftUsd = Number(env.AI_SCRIPT_GIFT_MAX_USD_PER_DAY ?? 0.35);
  return {
    apiKey: env.ANTHROPIC_API_KEY,
    scriptModel: env.AI_SCRIPT_MODEL || undefined,
    maxUsd: Number.isFinite(maxUsd) ? maxUsd : 0,
    maxGiftUsd: Number.isFinite(maxGiftUsd) ? maxGiftUsd : 0,
    spendPath: env.AI_SCRIPT_SPEND_PATH || undefined,
    trustFlyProxy: Boolean(env.FLY_APP_NAME),
  };
}
