import { describe, expect, it } from 'vitest';
import { charsToGenerate } from '../lib/recordedPhrases';
import { generateScript } from '../lib/scriptEngine';
import { applyStartNowDefaults, createBlankCheckIn } from '../lib/session';
import type { CheckInData } from '../types';

const styles = [
  'respiracion-natural',
  'recorrido-corporal',
  'atencion-abierta',
  'autocompasion',
];
const intentions = [
  'calmar-ritmo',
  'concentrarse',
  'descansar',
  'aceptar-emocion',
  'volver-al-cuerpo',
];

function texts(answers: Partial<CheckInData>): string[] {
  const checkIn: CheckInData = {
    ...applyStartNowDefaults(createBlankCheckIn()),
    voiceVariant: 'leonardo',
    ...answers,
  };
  return generateScript(checkIn, new Set(), { sessionProcessing: true }).segments.map(
    (segment) => segment.text,
  );
}

describe('frases ya grabadas con la voz de Leonardo', () => {
  it('cubren entero cualquier guion sin nombre: un invitado no gasta cupo', () => {
    for (const duration of [1, 3, 5, 10])
      for (const style of styles)
        for (const intention of intentions) {
          const script = texts({ duration, style, intention } as Partial<CheckInData>);
          expect(script.length).toBeGreaterThan(3);
          expect(script.filter((text) => charsToGenerate([text]) > 0)).toEqual([]);
        }
  });

  it('dejan para generar sólo la frase que lleva el nombre', () => {
    const script = texts({ duration: 5, name: 'Zoe' });
    const pending = script.filter((text) => charsToGenerate([text]) > 0);
    expect(pending).toHaveLength(1);
    expect(pending[0]).toContain('Zoe');
    expect(charsToGenerate(script)).toBe(pending[0].length);
  });

  it('no incluyen un texto apenas distinto', () => {
    expect(charsToGenerate(['Podés darte este momento, sin apuro.'])).toBe(0);
    expect(charsToGenerate(['Podés darte este momento con apuro.'])).toBe(35);
  });
});
