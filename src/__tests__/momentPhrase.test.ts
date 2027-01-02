import { describe, expect, it } from 'vitest';
import { generateScript } from '../lib/scriptEngine';
import {
  checkInFromPhrase,
  describePlan,
  mentionsMedicalAlarm,
  planFromPhrase,
} from '../lib/momentPhrase';
import { charsToGenerate } from '../lib/recordedPhrases';
import { createBlankCheckIn } from '../lib/session';
import { detectImmediateDanger } from '../lib/safetyDetector';
import type { Duration } from '../types';
import { MINUTES_PHRASES, MOMENT_PHRASES } from './fixtures/momentPhrases';

const base = (recentSituation: string) => ({
  ...createBlankCheckIn(),
  voiceVariant: 'leonardo' as const,
  recentSituation,
});

describe('contar el momento en una frase', () => {
  it.each(MOMENT_PHRASES)('«%s»', (phrase, moment, perceivedState, intention) => {
    expect(planFromPhrase(phrase)).toMatchObject({
      moment,
      perceivedState,
      intention,
      understood: true,
    });
    expect(detectImmediateDanger(phrase).triggered).toBe(false);
  });

  it.each(MINUTES_PHRASES)('tiempo en «%s»: %s', (phrase, minutes) => {
    expect(planFromPhrase(phrase).duration).toBe(minutes);
  });

  it('si no reconoce nada lo dice, en vez de adivinar', () => {
    for (const phrase of ['asdf', '🙂', 'la mesa es azul', '12345']) {
      expect(planFromPhrase(phrase)).toMatchObject({
        understood: false,
        perceivedState: '',
      });
    }
  });

  it('no propone atender la respiración a quien le cuesta respirar, y avisa', () => {
    for (const phrase of ['siento que me ahogo', 'estoy con un ataque de pánico']) {
      expect(planFromPhrase(phrase).style).not.toBe('respiracion-natural');
    }
    expect(mentionsMedicalAlarm('me duele el pecho')).toBe(true);
    expect(mentionsMedicalAlarm('no puedo respirar')).toBe(true);
    expect(mentionsMedicalAlarm('quiero respirar un rato')).toBe(false);
  });

  it('cada pausa sale completa, ya grabada y sin nada de la frase', () => {
    const plans = new Set<string>();
    for (const [phrase] of MOMENT_PHRASES) {
      const { moment, perceivedState, intention, style } = planFromPhrase(phrase);
      const key = [moment, perceivedState, intention, style].join();
      if (plans.has(key)) continue;
      plans.add(key);
      for (const duration of [1, 3, 5, 10] as Duration[]) {
        for (const variation of [0, 1, 2]) {
          const checkIn = { ...checkInFromPhrase(base(phrase), false), duration };
          const script = generateScript(checkIn, new Set(), {
            sessionProcessing: true,
            variation,
          });
          expect(
            charsToGenerate(script.segments.map((part) => part.text)),
            `${phrase} · ${duration} · ${variation}`,
          ).toBe(0);
          expect(script.fullText).not.toContain(phrase);
        }
      }
    }
    expect(plans.size).toBeGreaterThan(10);
  });

  it('muestra lo que entendió, sin lo que la persona quitó', () => {
    const checkIn = checkInFromPhrase(base('salí del trabajo agotada'), false);
    expect(describePlan(checkIn, new Set())).toContain('Llegás: cansado');
    expect(describePlan(checkIn, new Set(['perceivedState']))).not.toContain(
      'Llegás: cansado',
    );
  });
});
