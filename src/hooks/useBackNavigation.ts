import { useEffect, useRef } from 'react';
import type { AppStep } from '../types';
import { cancelActiveSpeech } from '../lib/speechController';

type Access = { hasConsent: boolean; hasScript: boolean };

/** A qué paso se puede volver con lo que la sesión tiene ahora en memoria. */
export function resolveBackStep(saved: unknown, access: Access): AppStep {
  switch (saved) {
    case 'consent':
      return 'consent';
    case 'checkin':
    case 'context':
    case 'summary':
      return access.hasConsent ? saved : 'welcome';
    case 'ai-consent':
      return access.hasConsent ? 'summary' : 'welcome';
    case 'safety':
      return access.hasConsent ? 'checkin' : 'welcome';
    case 'review':
    case 'playback':
      if (!access.hasConsent) return 'welcome';
      return access.hasScript ? saved : 'checkin';
    default:
      return 'welcome';
  }
}

/**
 * El botón o gesto «atrás» del celular vuelve al paso anterior en vez de salir de
 * la app y perder lo escrito. En el historial sólo se guarda el nombre del paso.
 */
export function useBackNavigation(
  step: AppStep,
  setStep: (step: AppStep) => void,
  access: Access,
) {
  const latest = useRef({ step, access });
  latest.current = { step, access };
  const started = useRef(false);
  const arrivingAt = useRef<AppStep | null>(null);

  useEffect(() => {
    const replace = !started.current || arrivingAt.current === step;
    started.current = true;
    arrivingAt.current = null;
    const state = window.history.state as { step?: unknown } | null;
    if (state?.step === step) return;
    if (replace) window.history.replaceState({ step }, '');
    else window.history.pushState({ step }, '');
  }, [step]);

  useEffect(() => {
    const onPopState = (event: PopStateEvent) => {
      const state = event.state as { step?: unknown } | null;
      // Un salto a un ancla de la página no es un cambio de paso.
      if (!state?.step) return;
      const target = resolveBackStep(state.step, latest.current.access);
      if (target === latest.current.step) {
        window.history.replaceState({ step: target }, '');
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
