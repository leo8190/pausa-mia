import { readFileSync } from 'node:fs';
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
// @ts-expect-error: módulo de Node sin tipos
import { LINES, PAUSES, buildFiles, loadLanguages } from '../../idiomas/idiomas.mjs';
import { LanguageInvite, OtherLanguages } from '../components/OtherLanguages';
import { isInAppBrowser } from '../lib/inAppBrowser';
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
    const phones = Object.keys(countries).filter((country) => LINES[country].phone);
    expect(help.querySelectorAll('a[href^="tel:"]')).toHaveLength(phones.length);
    expect(help.querySelectorAll('ul li')).toHaveLength(Object.keys(countries).length);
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
  voices = [{ lang: 'en-US' }],
  speechMs = 3000,
  silent = false,
  skipped = false,
  failing = [],
  path = 'en',
  old = false,
}: {
  voices?: { lang: string; name?: string; localService?: boolean; default?: boolean }[];
  speechMs?: number;
  silent?: boolean;
  /** Da cada frase por terminada sin empezarla, como Chrome con la pestaña en silencio. */
  skipped?: boolean;
  /** Intentos de hablar que fallan, contando desde 1. */
  failing?: number[];
  path?: string;
  /** Página de antes de sumar volver y compartir. */
  old?: boolean;
} = {}) {
  const spoken: { text: string; voice: { name: string } }[] = [];
  let attempts = 0;
  let timer: ReturnType<typeof setTimeout>;
  // Grabable, no redefinible: así lo deja src/test/setup.ts.
  const synthesis = {
    getVoices: () =>
      voices.map((voice) => ({ name: voice.lang, localService: true, ...voice })),
    cancel: () => clearTimeout(timer),
    resume: () => undefined,
    speak: (item: {
      text: string;
      voice: { name: string };
      onstart: () => void;
      onend: () => void;
      onerror: () => void;
    }) => {
      attempts += 1;
      if (silent) return;
      if (skipped) {
        item.onend();
        return;
      }
      if (failing.includes(attempts)) {
        item.onerror();
        return;
      }
      spoken.push({ text: item.text, voice: item.voice });
      item.onstart();
      timer = setTimeout(() => item.onend(), speechMs);
    },
  };
  Object.assign(window, { speechSynthesis: synthesis });
  document.body.innerHTML = load(path).body.innerHTML;
  if (old)
    document
      .querySelectorAll('#tomorrow, #share, #share-status')
      .forEach((element) => element.remove());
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
      voices: [{ lang: 'es-AR' }, { lang: 'en-US' }],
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
    await vi.advanceTimersByTimeAsync(10_600);
    expect(get('no-voice').hidden).toBe(false);
    await vi.advanceTimersByTimeAsync(52_000);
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

  it('si el navegador saltea las frases sin decirlas, avisa y sigue leyendo', async () => {
    const { start, get } = openPause({ skipped: true });
    start('one');
    await vi.advanceTimersByTimeAsync(1000);
    expect(get('no-voice').hidden).toBe(false);
    await vi.advanceTimersByTimeAsync(61_000);
    expect(get('finished').hidden).toBe(false);
  });

  it('un error suelto se reintenta; dos seguidos pasan a lectura', async () => {
    const once = openPause({ failing: [2] });
    once.start('one');
    await vi.advanceTimersByTimeAsync(64_000);
    expect(once.spoken).toHaveLength(5);
    expect(once.get('no-voice').hidden).toBe(true);

    const twice = openPause({ failing: [2, 3] });
    twice.start('one');
    await vi.advanceTimersByTimeAsync(64_000);
    expect(twice.spoken).toHaveLength(1);
    expect(twice.get('no-voice').hidden).toBe(false);
  });

  it.each([
    [
      'la predeterminada antes que la primera',
      [
        { lang: 'en-US', name: 'Alex' },
        { lang: 'en-GB', name: 'Daniel', default: true },
      ],
      'Daniel',
    ],
    [
      'nunca una de broma',
      [
        { lang: 'en-US', name: 'Albert', default: true },
        { lang: 'en-US', name: 'Samantha' },
      ],
      'Samantha',
    ],
    [
      'nunca una de broma con el nombre traducido, si hay una natural',
      [
        { lang: 'en-US', name: 'Buenas noticias' },
        { lang: 'en-GB', name: 'Daniel' },
      ],
      'Daniel',
    ],
    [
      'una robótica sólo si no hay otra',
      [
        { lang: 'en-US', name: 'Eddy (English (US))' },
        { lang: 'en-AU', name: 'Karen' },
      ],
      'Karen',
    ],
    [
      'nunca una por internet: se lee',
      [{ lang: 'en-US', name: 'Google US English', localService: false }],
      undefined,
    ],
  ])('elige la voz: %s', (_, voices, expected) => {
    const { start, get, spoken } = openPause({ voices });
    start('one');
    expect(spoken[0]?.voice.name).toBe(expected);
    expect(get('no-voice').hidden).toBe(expected !== undefined);
  });

  it('si la página se oculta, pausa', async () => {
    const { start, get } = openPause();
    start('one');
    await vi.advanceTimersByTimeAsync(5000);
    vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
    document.dispatchEvent(new Event('visibilitychange'));
    expect(get('toggle').textContent).toBe('Resume');
  });

  it.each([2000, 6000])(
    'si el teléfono durmió 8 horas (a los %s ms), vuelve en pausa y completa lo que falta',
    async (ms) => {
      const { start, get, spoken } = openPause();
      start('sleep');
      await vi.advanceTimersByTimeAsync(ms);
      vi.setSystemTime(Date.now() + 8 * 3_600_000);
      await vi.advanceTimersByTimeAsync(5000);
      expect(get('toggle').textContent).toBe('Resume');
      expect(spoken).toHaveLength(1);
      get('toggle').click();
      await vi.advanceTimersByTimeAsync(395_000);
      expect(get('player').hidden).toBe(false);
      await vi.advanceTimersByTimeAsync(30_000);
      expect(get('finished').hidden).toBe(false);
    },
  );

  it('no deja la pantalla encendida al tocar rápido y terminar', async () => {
    let held = 0;
    Object.defineProperty(navigator, 'wakeLock', {
      configurable: true,
      value: {
        request: async () => {
          held += 1;
          return { release: async () => void (held -= 1) };
        },
      },
    });
    const { start, get } = openPause();
    start('one');
    get('toggle').click();
    get('toggle').click();
    await vi.advanceTimersByTimeAsync(100);
    expect(held).toBe(1);
    get('end').click();
    await vi.advanceTimersByTimeAsync(100);
    expect(held).toBe(0);
    Reflect.deleteProperty(navigator, 'wakeLock');
  });
});

describe('volver y compartir al terminar', () => {
  it('con una página guardada de antes, la pausa anda igual', async () => {
    vi.useFakeTimers();
    const { start, get } = openPause({ old: true });
    start('one');
    await vi.advanceTimersByTimeAsync(65_000);
    expect(get('finished').hidden).toBe(false);
  });

  it.each(['tomorrow', 'share'])('sin el script nuevo, #%s no se ve', (id) => {
    expect(load('en').getElementById(id)!.hidden).toBe(true);
  });

  const finishPause = async (path = 'en') => {
    vi.useFakeTimers({ now: new Date(2026, 11, 31, 23, 59, 30) });
    const { start, get } = openPause({ path, voices: [] });
    expect(get('finished').hidden).toBe(true);
    start('one');
    await vi.advanceTimersByTimeAsync(65_000);
    expect(get('finished').hidden).toBe(false);
    return get;
  };
  afterEach(() => {
    vi.useRealTimers();
    Reflect.deleteProperty(navigator, 'share');
    Reflect.deleteProperty(navigator, 'clipboard');
    document.body.innerHTML = '';
  });
  const define = (name: string, value: unknown) =>
    Object.defineProperty(navigator, name, { configurable: true, value });

  it.each(texts)('$path baja un recordatorio válido para mañana', async (language) => {
    const get = await finishPause(language.path);
    // Terminó pasada la medianoche del 31: mañana es el 2 de enero.
    let blob: Blob | undefined;
    vi.stubGlobal('URL', {
      createObjectURL: (file: Blob) => {
        blob = file;
        return 'blob:x';
      },
      revokeObjectURL: () => undefined,
    });
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);
    get('remind').click();
    vi.unstubAllGlobals();
    vi.useRealTimers();
    const file = await new Promise<string>((resolve) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result as string);
      reader.readAsText(blob!);
    });
    const lines = file.split('\r\n');
    for (const line of lines)
      expect(new TextEncoder().encode(line).length).toBeLessThanOrEqual(75);
    const event = file.replace(/\r\n /g, '');
    expect(event).toContain('DTSTART:20270102T000000\r\nDTEND:20270102T001000');
    expect(event).toContain(
      `SUMMARY:${language.ui.title.replace(/([;,])/g, '\\$1')}\r\n`,
    );
    expect(event).toContain(
      `DESCRIPTION:https://leo8190.github.io/pausa-mia/${language.path}/\r\n`,
    );
    expect(event).not.toContain('RRULE');
  });

  it('comparte con el menú del teléfono; cerrarlo no copia nada', async () => {
    const share = vi.fn().mockRejectedValue(new DOMException('', 'AbortError'));
    const writeText = vi.fn();
    define('share', share);
    define('clipboard', { writeText });
    const get = await finishPause();
    get('share').click();
    await vi.advanceTimersByTimeAsync(0);
    expect(share).toHaveBeenCalledWith({
      title: english.ui.title,
      url: 'https://leo8190.github.io/pausa-mia/en/',
    });
    expect(writeText).not.toHaveBeenCalled();
    expect(get('share-status').textContent).toBe('');
  });

  it.each([
    ['copia el enlace', { writeText: () => Promise.resolve() }, english.ui.copied],
    [
      'si no puede copiar, lo muestra',
      { writeText: () => Promise.reject(new Error()) },
      'https://leo8190.github.io/pausa-mia/en/',
    ],
    [
      'sin portapapeles, lo muestra',
      undefined,
      'https://leo8190.github.io/pausa-mia/en/',
    ],
  ])('sin menú: %s', async (_, clipboard, expected) => {
    define('clipboard', clipboard);
    const get = await finishPause();
    get('share').click();
    await vi.advanceTimersByTimeAsync(0);
    expect(get('share-status').textContent).toBe(expected);
  });

  it.each([
    'Mozilla/5.0 (iPhone) AppleWebKit Instagram 300.0',
    'Mozilla/5.0 (Linux; Android 14; wv) Chrome/120',
    'Mozilla/5.0 (Linux; Android 14) Chrome/120 Mobile',
    'Mozilla/5.0 (iPhone) Version/17.0 Safari/604.1',
  ])('ofrece el calendario sólo donde el archivo baja: %s', (userAgent) => {
    vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue(userAgent);
    const { get } = openPause();
    expect(get('tomorrow').hidden).toBe(isInAppBrowser(userAgent));
    expect(get('share').hidden).toBe(false);
  });
});
