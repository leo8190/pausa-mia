import { useEffect, useRef } from 'react';
import type { SessionApi } from './useSession';

/** Un silencio después de la última frase, antes de cambiar de pantalla. */
export const CLOSING_DELAY_MS = 3000;

/**
 * Si la pausa sonó hasta el final, el cierre aparece solo: quien deja el teléfono con los
 * ojos cerrados no tiene que buscar «Terminar mi pausa». Detenerla no alcanza, y volver a
 * reproducir antes de que cambie la pantalla lo cancela.
 */
export function useCloseWhenEnded(
  status: string,
  segmentIndex: number,
  segmentCount: number,
  setStep: SessionApi['setStep'],
) {
  const setStepRef = useRef(setStep);
  setStepRef.current = setStep;
  const ended =
    status === 'stopped' && segmentCount > 0 && segmentIndex >= segmentCount;
  useEffect(() => {
    if (!ended) return;
    const timer = setTimeout(() => setStepRef.current('feedback'), CLOSING_DELAY_MS);
    return () => clearTimeout(timer);
  }, [ended]);
}
