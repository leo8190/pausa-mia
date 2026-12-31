import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, afterEach, describe, expect, it, vi } from 'vitest';
import { DailySpendCap, GiftSpendCap, resolveClaudeOptions } from '../claudeClient.mjs';
import { buildClaudeAi } from '../index.mjs';
import { buildPackService, resolvePackOptions } from '../packs.mjs';

/** Variables de [env] de un fly.toml, tal como las va a recibir el servidor. */
function flyEnv(path) {
  const [, block] = readFileSync(path, 'utf8').split(/^\[env\]$/m);
  const lines = block.split(/^\[/m)[0].matchAll(/^ {2}(\w+) = "(.*)"$/gm);
  return Object.fromEntries([...lines].map(([, key, value]) => [key, value]));
}

const api = flyEnv('fly.toml');
const voice = flyEnv('voice-service/fly.toml');

describe('configuración para encender la venta', () => {
  it('sin la clave de Anthropic, la IA sigue apagada en producción', () => {
    expect(resolveClaudeOptions(api)).toBeNull();
    expect(resolveClaudeOptions({ ...api, ANTHROPIC_API_KEY: 'x' })).toMatchObject({
      maxUsd: 1,
      maxGiftUsd: 0.35,
      spendPath: '/data/ai-spend.json',
    });
  });

  // Encender y apagar se hace cambiando estos valores: las pruebas aceptan los dos
  // estados, porque la web no se publica si una falla.
  it.each(['false', 'true', api.PACK_SALES_PAUSED])(
    'vende al precio aprobado y sólo a la web publicada (en pausa: %s)',
    (paused) => {
      const env = { ...api, PACK_SALES_PAUSED: paused, MERCADOPAGO_ACCESS_TOKEN: 'x' };
      expect(['false', 'true']).toContain(paused);
      expect(resolvePackOptions(env)).toEqual({
        accessToken: 'x',
        ledgerPath: '/data/packs.json',
        priceArs: 4900,
        returnUrls: ['https://leo8190.github.io/pausa-mia/'],
        salesPaused: paused === 'true',
      });
      expect(api.ACCOUNT_ALLOWED_ORIGINS.split(',')).toContain(
        'https://leo8190.github.io',
      );
    },
  );

  const voiceBudget = (env) =>
    [
      'LEONARDO_DAILY_CHAR_BUDGET',
      'LEONARDO_PACK_RESERVED_CHARS',
      'LEONARDO_PACK_DAILY_CHAR_BUDGET',
      'LEONARDO_GIFT_DAILY_CHAR_BUDGET',
    ].map((name) => Number(env[name]));
  const VOICE_ON = [12000, 8500, 4250, 1800];
  const VOICE_OFF = [3000, 0, 0, 0];

  it('la voz tiene el cupo aprobado para vender o el de siempre', () => {
    // Las cuatro tienen que estar: si falta una que Fly ya tiene, no se despliega.
    expect([VOICE_ON, VOICE_OFF]).toContainEqual(voiceBudget(voice));
  });

  it.each([VOICE_ON, VOICE_OFF])(
    'con %i letras de voz hay lugar para dos compradores, un regalo y un invitado',
    (total, reserved, pack, gift) => {
      expect(reserved).toBe(2 * pack);
      expect(total - reserved).toBeGreaterThanOrEqual(
        gift + Number(voice.LEONARDO_GUEST_DAILY_CHAR_BUDGET),
      );
    },
  );

  it('la app de iPhone no puede mostrar la compra', () => {
    expect(readFileSync('.github/workflows/iphone.yml', 'utf8')).not.toContain(
      'VITE_PACKS_ENABLED',
    );
  });
});

describe('antes de cobrar, la IA tiene que contestar', () => {
  const dir = mkdtempSync(join(tmpdir(), 'pausa-cobro-'));
  afterAll(() => rmSync(dir, { recursive: true, force: true }));
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  const answers = () =>
    Response.json({
      stop_reason: 'end_turn',
      usage: { input_tokens: 200, output_tokens: 20 },
      content: [{ type: 'text', text: '{"si":true}' }],
    });

  /** Todo armado como en producción: sólo se simula lo que contesta la red. */
  function shop(anthropic) {
    const asked = [];
    vi.stubGlobal('fetch', async (url) => {
      const { hostname } = new URL(url);
      asked.push(hostname);
      return hostname === 'api.anthropic.com'
        ? anthropic()
        : Response.json({ init_point: 'https://www.mercadopago.com.ar/x' });
    });
    vi.spyOn(console, 'log').mockImplementation(() => {});
    const env = {
      ...api,
      ANTHROPIC_API_KEY: 'x',
      MERCADOPAGO_ACCESS_TOKEN: 'x',
      AI_SCRIPT_SPEND_PATH: join(dir, 'ai.json'),
      PACK_LEDGER_PATH: join(dir, 'packs.json'),
      PACK_SALES_PAUSED: 'false',
    };
    const packs = buildPackService(env, console, buildClaudeAi(env));
    const buy = () => packs.startCheckout('https://leo8190.github.io', null, '1.2.3.4');
    return { asked, buy };
  }

  const refuse = (status, error_code) => () =>
    Response.json({ type: 'error', error: { details: { error_code } } }, { status });

  it.each([
    ['la clave vencida', refuse(401)],
    ['la cuenta sin saldo', refuse(402)],
    ['la clave sin permiso', refuse(403)],
    ['el modelo retirado', refuse(404)],
    ['el tope de gasto que puso Leo', refuse(400)],
    ['el tope de gasto del mes', refuse(429, 'enforced_spend_limit_reached')],
  ])('con %s no se cobra', async (_, anthropic) => {
    const { asked, buy } = shop(anthropic);
    await expect(buy()).rejects.toThrow('SALES_PAUSED');
    expect(asked).toEqual(['api.anthropic.com']);
  });

  it.each([
    ['un error de Anthropic', refuse(529)],
    ['el límite por minuto', refuse(429)],
    ['un corte', () => Promise.reject(new TypeError('fetch failed'))],
  ])('%s se pasa solo: se vende igual', async (_, anthropic) => {
    const { buy } = shop(anthropic);
    expect(await buy()).toMatchObject({
      checkoutUrl: 'https://www.mercadopago.com.ar/x',
    });
  });

  it('si contesta vende, y no vuelve a preguntar en la compra siguiente', async () => {
    const { asked, buy } = shop(answers);
    for (let i = 0; i < 2; i += 1) expect((await buy()).code).toMatch(/^PAUSA-/);
    expect(asked).toEqual([
      'api.anthropic.com',
      'api.mercadopago.com',
      'api.mercadopago.com',
    ]);
  });
});

describe('gasto de IA de los regalos', () => {
  it('nunca se lleva la parte de quien pagó, y lo que no se usó vuelve', () => {
    const total = new DailySpendCap(1);
    const gifts = new GiftSpendCap(total, new DailySpendCap(0.35));
    let accepted = 0;
    while (gifts.reserve(0.08)) accepted += 1;
    expect(accepted).toBe(4);
    expect(total.left()).toBeCloseTo(0.68);
    expect(total.reserve(0.6)).toBe(true);
    gifts.add(-0.08);
    expect(gifts.left()).toBeCloseTo(0.11);
    // Sin lugar en el total, el regalo no queda anotado en su parte.
    expect(total.reserve(0.1)).toBe(true);
    expect(gifts.reserve(0.08)).toBe(false);
    expect(gifts.gifts.left()).toBeCloseTo(0.11);
  });

  describe('con el gasto guardado en disco', () => {
    const dir = mkdtempSync(join(tmpdir(), 'pausa-gasto-'));
    const path = join(dir, 'ai.json');
    afterAll(() => rmSync(dir, { recursive: true, force: true }));
    const build = (spent, giftsSpent) => {
      const day = new Date().toISOString().slice(0, 10);
      writeFileSync(path, JSON.stringify({ day, usd: spent }));
      writeFileSync(`${path}.regalos`, JSON.stringify({ day, usd: giftsSpent }));
      const ai = buildClaudeAi({
        ...api,
        ANTHROPIC_API_KEY: 'x',
        AI_SCRIPT_SPEND_PATH: path,
      });
      return [ai.canSell(), ai.canGift()];
    };
    it('deja de vender si hoy no alcanza para escribir las 5', () => {
      expect(build(0, 0)).toEqual([true, true]);
      expect(build(0.35, 0.35)).toEqual([true, false]);
      expect(build(0.8, 0)).toEqual([false, true]);
      expect(build(0.95, 0)).toEqual([false, false]);
    });
  });
});
