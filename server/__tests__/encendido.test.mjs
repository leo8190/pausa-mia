import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { DailySpendCap, GiftSpendCap, resolveClaudeOptions } from '../claudeClient.mjs';
import { buildClaudeAi } from '../index.mjs';
import { resolvePackOptions } from '../packs.mjs';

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

  it('vende al precio aprobado y sólo a la web publicada', () => {
    expect(resolvePackOptions({ ...api, MERCADOPAGO_ACCESS_TOKEN: 'x' })).toEqual({
      accessToken: 'x',
      ledgerPath: '/data/packs.json',
      priceArs: 4900,
      returnUrls: ['https://leo8190.github.io/pausa-mia/'],
      salesPaused: false,
    });
    expect(api.ACCOUNT_ALLOWED_ORIGINS.split(',')).toContain(
      'https://leo8190.github.io',
    );
  });

  it('la voz no supera el gasto aprobado y deja lugar a invitados y a dos compradores', () => {
    const total = Number(voice.LEONARDO_DAILY_CHAR_BUDGET);
    const reserved = Number(voice.LEONARDO_PACK_RESERVED_CHARS);
    expect(total).toBe(12000);
    expect(reserved).toBe(2 * Number(voice.LEONARDO_PACK_DAILY_CHAR_BUDGET));
    expect(total - reserved).toBeGreaterThanOrEqual(
      Number(voice.LEONARDO_GIFT_DAILY_CHAR_BUDGET) +
        Number(voice.LEONARDO_GUEST_DAILY_CHAR_BUDGET),
    );
  });

  it('la app de iPhone no puede mostrar la compra', () => {
    expect(readFileSync('.github/workflows/iphone.yml', 'utf8')).not.toContain(
      'VITE_PACKS_ENABLED',
    );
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
