import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import {
  KEY,
  SITE_URL,
  buildNotice,
  checkPublished,
  sendNotice,
} from '../avisarBuscadores.mjs';

const sitemap = readFileSync('public/sitemap.xml', 'utf8');
const site = (overrides = {}) =>
  vi.fn(async (url) => {
    const path = url.replace(SITE_URL, '');
    if (path in overrides) return overrides[path];
    if (path === 'sitemap.xml') return new Response(sitemap);
    return new Response(path === `${KEY}.txt` ? KEY : 'página');
  });

describe('aviso a los buscadores', () => {
  it('la clave está en el sitio y cada dirección del sitemap existe', () => {
    expect(readFileSync(`public/${KEY}.txt`, 'utf8')).toBe(KEY);
    const { urlList, keyLocation } = buildNotice(sitemap);
    expect(keyLocation).toBe(`${SITE_URL}${KEY}.txt`);
    for (const url of urlList) {
      const path = url.replace(SITE_URL, '');
      expect(existsSync(path ? `public/${path}index.html` : 'index.html')).toBe(true);
    }
  });

  it('no acepta un sitemap vacío ni direcciones de otro sitio', () => {
    expect(() => buildNotice('<urlset/>')).toThrow('no tiene direcciones');
    expect(() => buildNotice('<loc>https://leo8190.github.io/otro/</loc>')).toThrow(
      'Fuera del sitio',
    );
  });

  it('comprueba leyendo el sitio, sin avisarle a nadie', async () => {
    const fetchImpl = site();
    await checkPublished(fetchImpl);
    for (const [url, options] of fetchImpl.mock.calls) {
      expect(url.startsWith(SITE_URL)).toBe(true);
      expect(options.method).toBeUndefined();
    }
  });

  it('frena si falta la clave o una página no abre', async () => {
    const missing = () => new Response('', { status: 404 });
    await expect(checkPublished(site({ [`${KEY}.txt`]: missing() }))).rejects.toThrow(
      'La clave no está publicada',
    );
    await expect(checkPublished(site({ 'soporte/': missing() }))).rejects.toThrow(
      'soporte/',
    );
  });

  it('un rechazo no pasa por éxito', async () => {
    const answer = (status) => vi.fn(async () => new Response(null, { status }));
    const notice = buildNotice(sitemap);
    expect(await sendNotice(notice, answer(200))).toBe('Recibido.');
    expect(await sendNotice(notice, answer(202))).toContain('falta que validen');
    await expect(sendNotice(notice, answer(403))).rejects.toThrow('403');
  });
});
