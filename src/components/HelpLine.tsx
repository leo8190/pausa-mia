import { ARGENTINA_CRISIS_LINE } from '../lib/safetyDetector';

/**
 * Renglón de ayuda siempre visible. Acompaña al detector, que no reconoce todo:
 * no interrumpe la pausa, no depende de lo escrito y no se mide.
 */
export function HelpLine() {
  return (
    <p className="help-line">
      ¿Estás en un momento muy difícil? Podés hablar con alguien ahora:{' '}
      <a href={`tel:${ARGENTINA_CRISIS_LINE.replace(/\D/g, '')}`}>
        {ARGENTINA_CRISIS_LINE}
      </a>
      . Argentina, gratis, las 24 horas.
    </p>
  );
}
