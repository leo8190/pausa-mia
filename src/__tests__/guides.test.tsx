import { readFileSync, readdirSync } from 'node:fs';
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from '../App';
import { getCounterSource } from '../lib/anonymousCounter';
import { giftFromSearch } from '../lib/giftPause';
import { clearGuestProgress } from '../lib/guestProgressStorage';

const SITE_URL = 'https://leo8190.github.io/pausa-mia/';
const guides = readdirSync('public').filter((name) => name.startsWith('meditacion-'));
const load = (name: string) =>
  new DOMParser().parseFromString(
    readFileSync(`public/${name}/index.html`, 'utf8'),
    'text/html',
  );

beforeEach(() => {
  clearGuestProgress();
  vi.stubGlobal(
    'fetch',
    vi.fn().mockResolvedValue({ ok: true, json: async () => ({ aiEnabled: false }) }),
  );
});
afterEach(() => {
  cleanup();
  window.history.replaceState(null, '', '/');
  vi.unstubAllGlobals();
});

describe('guías escritas', () => {
  it('hay nueve, y la portada enlaza a todas', () => {
    expect(guides).toHaveLength(9);
    render(<App />);
    const links = screen.getAllByRole('link').map((link) => link.getAttribute('href'));
    for (const name of guides)
      expect(links.some((href) => href?.endsWith(`/${name}/`))).toBe(true);
  });

  it('sin JavaScript, la portada dice qué es, enlaza a todas y muestra la ayuda', () => {
    const page = new DOMParser().parseFromString(
      readFileSync('index.html', 'utf8'),
      'text/html',
    );
    const plain = page.querySelector('#root noscript')!;
    expect(plain.textContent).toMatch(/meditación guiada en español/i);
    for (const name of guides)
      expect(plain.querySelector(`a[href="./${name}/"]`)).not.toBeNull();
    expect(plain.querySelector('a[href="tel:08009990091"]')).not.toBeNull();
  });

  it.each(guides)('%s enlaza a las demás', (name) => {
    const page = load(name);
    for (const other of guides.filter((guide) => guide !== name))
      expect(page.querySelector(`ul a[href="../${other}/"]`)).not.toBeNull();
  });

  it.each(guides)('%s abre su pausa, con los minutos que promete', (name) => {
    const page = load(name);
    const start = page.querySelector('a.start')!;
    const { search } = new URL(start.getAttribute('href')!, `${SITE_URL}${name}/`);
    const preset = giftFromSearch(search);
    expect(preset).not.toBeNull();
    expect(start.textContent).toContain(`${preset!.duration} min`);
    expect(getCounterSource(search)).toBe('buscador');

    window.history.replaceState(null, '', `/${search}`);
    render(<App />);
    expect(screen.getByRole('heading', { name: preset!.title })).toBeVisible();
    expect(
      screen.getByRole('button', { name: `Escuchar ahora · ${preset!.duration} min` }),
    ).toBeVisible();
    expect(screen.queryByText(/regal/i)).toBeNull();
  });

  it.each(guides)('%s tiene dirección propia, ayuda visible y nada externo', (name) => {
    const page = load(name);
    const url = `${SITE_URL}${name}/`;
    expect(page.querySelector('link[rel=canonical]')?.getAttribute('href')).toBe(url);
    expect(readFileSync('public/sitemap.xml', 'utf8')).toContain(`<loc>${url}</loc>`);
    expect(page.querySelectorAll('h1')).toHaveLength(1);
    expect(page.querySelector('a[href="tel:08009990091"]')).not.toBeNull();
    expect(page.querySelector('script:not([type="application/ld+json"])')).toBeNull();
    expect(page.querySelector('[src]')).toBeNull();
    expect(page.body.textContent).not.toMatch(/cura|elimina|reduce|trata tu/i);
  });

  it.each(['tiktok', 'youtube', 'instagram'])(
    'quien llega desde %s ve la pausa del video, no un regalo',
    (source) => {
      window.history.replaceState(null, '', `/?pausa=un-minuto&pm_source=${source}`);
      render(<App />);
      expect(
        screen.getByRole('button', { name: 'Escuchar ahora · 1 min' }),
      ).toBeVisible();
      expect(screen.queryByText(/regal/i)).toBeNull();
    },
  );

  it.each(['&pm_source=shared', '&pm_source=whatsapp', ''])(
    'un regalo sigue diciendo que es un regalo (%s)',
    (source) => {
      window.history.replaceState(null, '', `/?pausa=dormir${source}`);
      render(<App />);
      expect(
        screen.getByRole('heading', { name: 'Te regalaron una pausa' }),
      ).toBeVisible();
    },
  );
});
