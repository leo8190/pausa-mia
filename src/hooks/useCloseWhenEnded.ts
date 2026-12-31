import { useEffect, useRef } from 'react';
import type { GeneratedScript } from '../types';
import type { SessionApi } from './useSession';

/** Un silencio después de la última frase, antes de cambiar de pantalla. */
export const CLOSING_DELAY_MS = 3000;

/** La persona está leyendo o confirmando algo: no se le cambia la pantalla. */
const isBusy = () =>
  document.querySelector('.delete-confirm, .step-body details[open]') !== null;

/**
 * Si la pausa sonó hasta el final, el cierre aparece solo: quien deja el teléfono con los
 * ojos cerrados no tiene que buscar «Terminar mi pausa». Detenerla no alcanza, y volver a
 * reproducir antes de que cambie la pantalla lo cancela. Mientras lee el guion o confirma un
 * borrado, se espera. Con un guion de IA no salta: al salir se pierde el audio ya creado, y
 * escucharlo otra vez gastaría cupo.
 */
export function useCloseWhenEnded(
  status: string,
  segmentIndex: number,
  script: GeneratedScript | null,
  setStep: SessionApi['setStep'],
) {
  const setStepRef = useRef(setStep);
  setStepRef.current = setStep;
  const segmentCount = script && script.engine !== 'ai' ? script.segments.length : 0;
  const ended =
    status === 'stopped' && segmentCount > 0 && segmentIndex >= segmentCount;
  useEffect(() => {
    if (!ended) return;
    const timer = setInterval(() => {
      if (isBusy()) return;
      clearInterval(timer);
      setStepRef.current('feedback');
    }, CLOSING_DELAY_MS);
    return () => clearInterval(timer);
  }, [ended]);
}
