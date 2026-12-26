import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { resolveClaudeOptions } from '../claudeClient.mjs';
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
      spendPath: '/data/ai-spend.json',
    });
  });

  it('vende al precio aprobado y sólo a la web publicada', () => {
    expect(resolvePackOptions({ ...api, MERCADOPAGO_ACCESS_TOKEN: 'x' })).toEqual({
      accessToken: 'x',
      ledgerPath: '/data/packs.json',
      priceArs: 4900,
      returnUrls: ['https://leo8190.github.io/pausa-mia/'],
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
