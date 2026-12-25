import { useEffect, useRef } from 'react';
import type { AppStep } from '../types';
import { cancelActiveSpeech } from '../lib/speechController';

type Access = { hasConsent: boolean; hasScript: boolean };
type Entry = { step?: unknown; index?: unknown } | null;

/** Pasos desde los que el guion no pudo quedar viejo: ninguno edita respuestas. */
const SCRIPT_STEPS: readonly AppStep[] = ['review', 'playback', 'feedback'];

/**
 * A qué paso lleva una entrada del historial, según dónde está la persona y lo que
 * la sesión tiene en memoria. Al guion sólo se vuelve desde el guion o el cierre:
 * desde cualquier otro paso el texto pudo cambiar y hay que pasar otra vez por la
 * revisión de seguridad.
 */
export function resolveBackStep(
  saved: unknown,
  current: AppStep,
  access: Access,
): AppStep {
  switch (saved) {
    case 'consent':
      return current === 'deleted' ? 'welcome' : 'consent';
    case 'checkin':
      return access.hasConsent ? saved : 'welcome';
    case 'context':
    case 'summary':
      if (!access.hasConsent) return 'welcome';
      // Con el texto sin cambiar, esas pantallas abren otra vez la ayuda.
      return current === 'safety' ? 'checkin' : saved;
    case 'ai-consent':
      return access.hasConsent ? 'summary' : 'welcome';
    case 'safety':
      return access.hasConsent ? 'checkin' : 'welcome';
    case 'review':
    case 'playback':
    case 'feedback':
      if (!access.hasConsent) return 'welcome';
      return access.hasScript && SCRIPT_STEPS.includes(current) ? saved : 'checkin';
    default:
      return 'welcome';
  }
}

/**
 * El botón o gesto «atrás» del celular vuelve al paso anterior en vez de salir de
 * la app y perder lo escrito. En el historial sólo se guarda el nombre del paso y
 * su orden.
 */
export function useBackNavigation(
  step: AppStep,
  setStep: (step: AppStep) => void,
  access: Access,
) {
  const latest = useRef({ step, access });
  latest.current = { step, access };
  const position = useRef<number | null>(null);
  const arrivingAt = useRef<AppStep | null>(null);
  const bouncing = useRef(false);

  useEffect(() => {
    const entry = window.history.state as Entry;
    const isFirst = position.current === null;
    if (position.current === null) {
      position.current = typeof entry?.index === 'number' ? entry.index : 0;
    }
    const replace = isFirst || arrivingAt.current === step;
    arrivingAt.current = null;
    if (entry?.step === step && typeof entry.index === 'number') return;
    if (!replace) position.current += 1;
    const next = { step, index: position.current };
    if (replace) window.history.replaceState(next, '');
    else window.history.pushState(next, '');
  }, [step]);

  useEffect(() => {
    const onPopState = (event: PopStateEvent) => {
      const entry = event.state as Entry;
      // Un salto a un ancla de la página no es un cambio de paso.
      if (!entry?.step || typeof entry.index !== 'number') return;
      const goingBack = entry.index < (position.current ?? 0);
      position.current = entry.index;
      if (bouncing.current) {
        bouncing.current = false;
        return;
      }
      const { step: current, access: now } = latest.current;
      // Desde el inicio, «atrás» no reabre la pausa anterior.
      const target =
        goingBack && current === 'welcome'
          ? 'welcome'
          : resolveBackStep(entry.step, current, now);
      if (target === current) {
        // La entrada no cambia nada: seguir hasta una que sí, sin salir de la app.
        if (goingBack && entry.index > 0) window.history.back();
        else if (!goingBack) {
          bouncing.current = true;
          window.history.back();
        }
        return;
      }
      arrivingAt.current = target;
      cancelActiveSpeech();
      setStep(target);
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, [setStep]);
}
