import { readFileSync } from 'node:fs';
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
// @ts-expect-error: módulo de Node sin tipos
import { LINES, PAUSES, buildFiles, loadLanguages } from '../../idiomas/idiomas.mjs';
import { LanguageInvite, OtherLanguages } from '../components/OtherLanguages';
import { LANGUAGES, languageToOffer } from '../lib/languages';

interface Texts {
  path: string;
  lang: string;
  dir: string;
  countries: Record<string, string>;
  ui: Record<string, string>;
  phrases: string[];
}
const texts = loadLanguages() as Texts[];
const files = buildFiles() as Record<string, string>;
const english = texts.find(({ path }) => path === 'en')!;
const html = (path: string) => readFileSync(`public/${path}/index.html`, 'utf8');
const load = (path: string) => new DOMParser().parseFromString(html(path), 'text/html');

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('páginas en otros idiomas', () => {
  it('lo publicado sale de los textos (si falla: npm run idiomas)', () => {
    for (const [path, content] of Object.entries(files))
      expect(readFileSync(path, 'utf8') === content, path).toBe(true);
  });

  it('están los 24 idiomas de los países de las métricas', () => {
    expect(texts).toHaveLength(24);
    expect(LANGUAGES.map(({ path }) => path)).toEqual(texts.map(({ path }) => path));
  });

  it.each(texts)('$path está completo', ({ ui, phrases, countries }) => {
    expect(Object.keys(ui)).toEqual(Object.keys(english.ui));
    expect(phrases).toHaveLength(english.phrases.length);
    for (const text of [...Object.values(ui), ...phrases, ...Object.values(countries)])
      expect(text.trim()).not.toBe('');
    expect(new Set(phrases).size).toBe(phrases.length);
    expect(ui.minutes).toContain('{n}');
    expect(ui.adult).toMatch(/18|१८|១៨|၁၈/);
    for (const country of Object.keys(countries)) expect(LINES).toHaveProperty(country);
  });

  // La detección de crisis sólo se midió en español: sin texto libre no hace falta.
  it.each(texts)('$path no deja escribir y muestra la ayuda', ({ path, countries }) => {
    const page = load(path);
    expect(
      page.querySelector('input, textarea, select, form, [contenteditable]'),
    ).toBeNull();
    const help = page.querySelector('.help')!;
    expect(help.closest('[hidden], details')).toBeNull();
    expect(help.querySelectorAll('a[href^="tel:"]')).toHaveLength(
      Object.keys(countries).length,
    );
    expect(help.querySelector('a[href="https://findahelpline.com/"]')).not.toBeNull();
  });

  it.each(texts)('$path tiene idioma, dirección y nada externo', (language) => {
    const page = load(language.path);
    const url = `https://leo8190.github.io/pausa-mia/${language.path}/`;
    expect(page.documentElement.lang).toBe(language.lang);
    expect(page.documentElement.dir).toBe(language.dir);
    expect(page.querySelector('link[rel=canonical]')?.getAttribute('href')).toBe(url);
    expect(page.querySelectorAll('link[rel=alternate]')).toHaveLength(26);
    expect(readFileSync('public/sitemap.xml', 'utf8')).toContain(`<loc>${url}</loc>`);
    expect(
      page.querySelectorAll('[src^="http"], link[rel=stylesheet][href^="http"]'),
    ).toHaveLength(0);
  });
});

describe('portada', () => {
  it.each([
    ['en-US', 'en'],
    ['pt-BR', 'pt'],
    ['zh-CN', 'zh'],
    ['no', 'nb'],
    ['iw-IL', 'he'],
    ['es-AR', undefined],
    ['fr-FR', undefined],
    ['', undefined],
  ])('con el navegador en «%s» ofrece %s', (code, path) => {
    expect(languageToOffer(code)?.path).toBe(path);
  });

  it('en español no aparece la invitación; en inglés, sí, sin redirigir', () => {
    const languages = vi.spyOn(navigator, 'languages', 'get');
    languages.mockReturnValue(['es-AR', 'en']);
    const { container, unmount } = render(<LanguageInvite />);
    expect(container).toBeEmptyDOMElement();
    unmount();
    languages.mockReturnValue(['en-US', 'es']);
    render(<LanguageInvite />);
    expect(
      screen.getByRole('link', { name: 'Guided meditation in English' }),
    ).toHaveAttribute('href', expect.stringMatching(/\/en\/$/));
  });

  it('enlaza a todos los idiomas', () => {
    const { container } = render(<OtherLanguages />);
    expect(container.querySelectorAll('a')).toHaveLength(24);
  });
});

/** Voz de mentira: cada frase tarda `speechMs`; con `silent`, nunca empieza. */
function openPause({
  voices = ['en-US'],
  speechMs = 3000,
  silent = false,
  path = 'en',
}: {
  voices?: string[];
  speechMs?: number;
  silent?: boolean;
  path?: string;
} = {}) {
  const spoken: { text: string; lang: string }[] = [];
  let timer: ReturnType<typeof setTimeout>;
  // Grabable, no redefinible: así lo deja src/test/setup.ts.
  const synthesis = {
    getVoices: () => voices.map((lang) => ({ lang, name: lang, localService: true })),
    cancel: () => clearTimeout(timer),
    resume: () => undefined,
    speak: (item: {
      text: string;
      lang: string;
      onstart: () => void;
      onend: () => void;
    }) => {
      if (silent) return;
      spoken.push({ text: item.text, lang: item.lang });
      item.onstart();
      timer = setTimeout(() => item.onend(), speechMs);
    },
  };
  Object.assign(window, { speechSynthesis: synthesis });
  document.body.innerHTML = load(path).body.innerHTML;
  // Mismo archivo que se publica, sin módulos ni compilación.
  new Function(readFileSync('public/idiomas/pausa.js', 'utf8'))();
  const get = (id: string) => document.getElementById(id)!;
  return {
    spoken,
    get,
    start: (id: string) =>
      document.querySelector<HTMLElement>(`[data-pause="${id}"]`)!.click(),
  };
}

describe('reproductor', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => {
    vi.useRealTimers();
    document.body.innerHTML = '';
  });

  it.each(
    (PAUSES as { id: string; minutes: number; phrases: number[] }[]).flatMap((pause) =>
      [1500, 6000].map((speechMs) => ({ ...pause, speechMs })),
    ),
  )('$id dura $minutes min con frases de $speechMs ms', async (pause) => {
    const { start, get, spoken } = openPause({ speechMs: pause.speechMs });
    start(pause.id);
    await vi.advanceTimersByTimeAsync(pause.minutes * 60_000 - 4000);
    expect(get('player').hidden).toBe(false);
    await vi.advanceTimersByTimeAsync(8000);
    expect(get('finished').hidden).toBe(false);
    expect(get('choose').hidden).toBe(false);
    expect(spoken.map(({ text }) => text)).toEqual(
      pause.phrases.map((index) => english.phrases[index]),
    );
  });

  it('sin voz del idioma no usa una ajena: se lee, y dura lo mismo', async () => {
    const { start, get, spoken } = openPause({
      voices: ['es-AR', 'en-US'],
      path: 'km',
    });
    start('one');
    expect(get('no-voice').hidden).toBe(false);
    expect(get('phrase').textContent).not.toBe('');
    await vi.advanceTimersByTimeAsync(56_000);
    expect(get('player').hidden).toBe(false);
    await vi.advanceTimersByTimeAsync(5000);
    expect(get('finished').hidden).toBe(false);
    expect(spoken).toHaveLength(0);
  });

  it('si la voz nunca arranca, sigue leyendo', async () => {
    const { start, get } = openPause({ silent: true });
    start('one');
    await vi.advanceTimersByTimeAsync(5100);
    expect(get('no-voice').hidden).toBe(false);
    await vi.advanceTimersByTimeAsync(58_000);
    expect(get('finished').hidden).toBe(false);
  });

  it('pausar detiene el reloj y la voz; seguir repite la frase cortada', async () => {
    const { start, get, spoken } = openPause();
    start('one');
    await vi.advanceTimersByTimeAsync(1000);
    get('toggle').click();
    expect(get('toggle').textContent).toBe('Resume');
    await vi.advanceTimersByTimeAsync(600_000);
    expect(spoken).toHaveLength(1);
    expect(get('player').hidden).toBe(false);
    get('toggle').click();
    expect(spoken.map(({ text }) => text)).toEqual([
      english.phrases[6],
      english.phrases[6],
    ]);
    await vi.advanceTimersByTimeAsync(62_000);
    expect(get('finished').hidden).toBe(false);
  });

  it('terminar y empezar otra no deja la anterior sonando', async () => {
    const { start, get, spoken } = openPause();
    start('body');
    get('end').click();
    expect(get('player').hidden).toBe(true);
    start('sleep');
    await vi.advanceTimersByTimeAsync(20_000);
    expect(spoken[1].text).toBe(english.phrases[16]);
    expect(spoken.filter(({ text }) => text === english.phrases[0])).toHaveLength(1);
  });
});
