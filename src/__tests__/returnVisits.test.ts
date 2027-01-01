import { beforeEach, describe, expect, it, vi } from 'vitest';
import { RETURN_VISITS_KEY, noteListening, takeReturn } from '../lib/returnVisits';
import { createAnonymousCounter } from '../lib/anonymousCounter';

const day = (n: number, hour = 12) => new Date(2026, 11, n, hour);

describe('regreso en la semana, calculado en el dispositivo', () => {
  beforeEach(() => localStorage.clear());

  it('la primera pausa y repetir el mismo día no son un regreso', () => {
    noteListening(day(1, 8));
    expect(takeReturn(day(1, 8))).toBe(false);
    noteListening(day(1, 23));
    expect(takeReturn(day(1, 23))).toBe(false);
  });

  it('otro día dentro de los siete cuenta una sola vez', () => {
    noteListening(day(1, 23));
    noteListening(day(2, 1));
    expect(takeReturn(day(2, 1))).toBe(true);
    expect(takeReturn(day(2, 2))).toBe(false);
  });

  it('no vuelve a contar a la misma persona dentro de la semana', () => {
    noteListening(day(1));
    noteListening(day(2));
    expect(takeReturn(day(2))).toBe(true);
    noteListening(day(5));
    expect(takeReturn(day(5))).toBe(false);
    noteListening(day(9));
    expect(takeReturn(day(9))).toBe(true);
  });

  it('después de más de siete días empieza de nuevo', () => {
    noteListening(day(1));
    noteListening(day(9));
    expect(takeReturn(day(9))).toBe(false);
  });

  it('un reloj atrasado o datos dañados no rompen ni inventan un regreso', () => {
    noteListening(day(10));
    noteListening(day(3));
    expect(takeReturn(day(3))).toBe(false);
    for (const raw of [
      '{',
      'null',
      '[]',
      '{"lastDay":5}',
      '{"lastDay":"2026-99-99"}',
    ]) {
      localStorage.setItem(RETURN_VISITS_KEY, raw);
      expect(() => noteListening(day(4))).not.toThrow();
      expect(takeReturn(day(4))).toBe(false);
    }
  });
});

describe('el contador suma regresos sólo con permiso', () => {
  beforeEach(() => localStorage.clear());

  function setup(excluded = false) {
    const fetchImpl = vi.fn<typeof fetch>(() => Promise.resolve(new Response('{}')));
    const counter = createAnonymousCounter({
      env: {
        PROD: true,
        VITE_ANON_COUNTER_URL: 'https://abacus.example.org',
        VITE_ANON_COUNTER_NAMESPACE: 'pausa-mia-app',
      },
      fetchImpl,
      search: () => '',
      excluded: () => excluded,
    });
    const keys = () => fetchImpl.mock.calls.map((c) => String(c[0]).split('/').pop());
    return { counter, keys };
  }
  const listenedYesterday = () => {
    const yesterday = new Date();
    yesterday.setDate(yesterday.getDate() - 1);
    noteListening(yesterday);
  };

  it('sin permiso no envía nada; al darlo al final suma la pausa recién hecha', () => {
    listenedYesterday();
    const { counter, keys } = setup();
    counter.count('script_generated');
    counter.count('audio_started');
    counter.count('audio_finished');
    expect(keys()).toEqual([]);
    counter.setConsent(true, { includeCurrent: true });
    expect(keys()).toEqual([
      'v1-inicio-directo',
      'v1-creada-directo',
      'v1-escuchada-directo',
      'v1-completa-directo',
      'v1-volvio-directo',
    ]);
    counter.setConsent(false);
    counter.setConsent(true, { includeCurrent: true });
    expect(keys()).toHaveLength(5);
  });

  it('con el permiso ya dado suma el regreso cuando empieza el audio', () => {
    listenedYesterday();
    const { counter, keys } = setup();
    counter.setConsent(true);
    counter.count('script_generated');
    expect(keys()).toEqual(['v1-inicio-directo', 'v1-creada-directo']);
    counter.count('audio_started');
    expect(keys()).toEqual([
      'v1-inicio-directo',
      'v1-creada-directo',
      'v1-escuchada-directo',
      'v1-volvio-directo',
    ]);
  });

  it('quien dio permiso ayer cuenta como regreso hoy sin volver a marcarlo', () => {
    setup().counter.setConsent(true);
    listenedYesterday();
    const { counter, keys } = setup();
    counter.count('script_generated');
    counter.count('audio_started');
    expect(keys()).toContain('v1-volvio-directo');
  });

  it('con DNT/GPC no guarda fechas ni envía', () => {
    const { counter, keys } = setup(true);
    counter.setConsent(true);
    counter.count('script_generated');
    counter.count('audio_started');
    expect(keys()).toEqual([]);
    expect(localStorage.getItem(RETURN_VISITS_KEY)).toBeNull();
  });
});
