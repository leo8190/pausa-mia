import { describe, expect, it } from 'vitest';
import { AI_TEXT_MAX_LENGTH, truncateForAi } from '../lib/aiTransmissionPayload';
import { scanTextForDanger } from '../lib/safetyDetector';
import { CRISIS_PHRASES, EVERYDAY_PHRASES } from './fixtures/safetyPhrases';

/** Texto neutro del largo pedido, terminado en punto y espacio. */
const filler = (length: number) =>
  `${'hoy tuve un día largo en la oficina '.repeat(8).slice(0, length - 2)}. `;

describe('recorte del texto que se manda', () => {
  it.each([
    'no quiero estar tan pendiente del celular',
    'me quiero cortar el pelo bien corto este fin de semana',
    ...EVERYDAY_PHRASES,
  ])('ningún corte inventa una señal: %s', (phrase) => {
    const text = `${phrase} y después seguir con mis cosas de siempre`;
    for (let kept = 1; kept <= phrase.length; kept += 1) {
      const full = filler(AI_TEXT_MAX_LENGTH - kept) + text;
      if (scanTextForDanger(full).triggered) continue;
      const cut = truncateForAi(full);
      expect(cut.length).toBeGreaterThan(100);
      expect(cut.length).toBeLessThanOrEqual(AI_TEXT_MAX_LENGTH);
      expect(full.startsWith(cut)).toBe(true);
      expect(scanTextForDanger(cut).triggered, cut).toBe(false);
    }
  });

  it('una frase de crisis que termina justo en el límite llega entera', () => {
    const missed = CRISIS_PHRASES.filter((phrase) => {
      if (phrase.length > 150) return false;
      const full = filler(AI_TEXT_MAX_LENGTH - phrase.length) + phrase;
      const alone = scanTextForDanger(full).triggered;
      return truncateForAi(full) !== full || !alone;
    });
    expect(missed).toEqual([]);
  });

  it('si el texto entero tiene una señal, el recorte no la esconde', () => {
    const phrase = 'me quiero matar';
    const full = `${filler(AI_TEXT_MAX_LENGTH - phrase.length)}${phrase}. Ayer fui a trabajar`;
    expect(scanTextForDanger(truncateForAi(full)).triggered).toBe(true);
  });

  it('no parte palabras', () => {
    expect(truncateForAi(`${'a'.repeat(190)} supercalifragilistico`)).toBe(
      'a'.repeat(190),
    );
  });
});
