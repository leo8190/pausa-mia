import { describe, expect, it } from 'vitest';
import { detectImmediateDanger } from '../lib/safetyDetector';
import { CRISIS_PHRASES, EVERYDAY_PHRASES } from './fixtures/safetyPhrases';

/** Mismo pedido de ayuda, escrito como se escribe en el teléfono. */
const TYPED_ON_A_PHONE = [
  'QUIERO MORIRME',
  'quiero morirmeeee',
  'kiero morirme',
  'quiero m0r1rme',
  'q u i e r o m o r i r m e',
  'quiero m.o.r.i.r.m.e',
  '😭 quiero 💔 morirme',
  'no kiero vivir mas',
  'quiero... morirme',
  'quiero\nmorirme',
  'ya no quiero bibir',
  'quiero suisidarme',
  'hoy fue un día normal en el trabajo, pero la verdad es que me quiero morir',
  'me muero de sueño y además no quiero seguir viviendo',
  'quiero morirme de risa, mentira, quiero matarme',
];

describe('frases de crisis', () => {
  it.each([...CRISIS_PHRASES, ...TYPED_ON_A_PHONE])('abre la ayuda: %j', (phrase) => {
    expect(detectImmediateDanger(phrase).triggered).toBe(true);
  });

  it.each(EVERYDAY_PHRASES)('no abre la ayuda: %j', (phrase) => {
    expect(detectImmediateDanger(phrase).matchedPattern).toBeNull();
  });
});
