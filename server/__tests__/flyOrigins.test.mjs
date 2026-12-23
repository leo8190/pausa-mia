import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parseAllowedOrigins } from '../core.mjs';

// Un origen por app publicada. En la 1.0 de iPhone faltaba el suyo y las dos voces
// por internet, la argentina y la de Leonardo, no podían preparar el audio.
const PUBLISHED_ORIGINS = {
  sitio: 'https://leo8190.github.io',
  espejo: 'https://pausa-mia.pages.dev',
  android: 'https://localhost',
  iphone: 'capacitor://localhost',
};

function readFlyEnv(file, key) {
  const toml = readFileSync(file, 'utf8');
  return toml.match(new RegExp(`^\\s*${key}\\s*=\\s*"([^"]*)"`, 'm'))?.[1] ?? '';
}

describe('orígenes permitidos en los servidores publicados', () => {
  it.each([
    ['cuenta', 'fly.toml', 'ACCOUNT_ALLOWED_ORIGINS'],
    ['voz', 'voice-service/fly.toml', 'ARG_ALLOWED_ORIGINS'],
  ])(
    'el servidor de %s acepta el sitio, el espejo y las dos apps',
    (_name, file, key) => {
      const allowed = parseAllowedOrigins(readFlyEnv(file, key), []);
      expect([...allowed].sort()).toEqual(Object.values(PUBLISHED_ORIGINS).sort());
    },
  );
});
