import { useSyncExternalStore } from 'react';
import { anonymousCounter, type AnonymousCounter } from '../lib/anonymousCounter';
import { isUsageTrackingExcluded } from '../lib/usagePrivacy';

/** Permiso opcional y desmarcado para sumar la práctica al contador anónimo. */
export function CounterConsentOption({
  counter = anonymousCounter,
  idPrefix = 'consent',
  includeCurrent = false,
}: {
  counter?: AnonymousCounter;
  idPrefix?: string;
  /** Al final de una pausa, el permiso alcanza también a la que se acaba de hacer. */
  includeCurrent?: boolean;
}) {
  useSyncExternalStore(counter.subscribe, counter.revision, () => 0);
  if (!counter.isEnabled() || isUsageTrackingExcluded()) return null;
  const id = `${idPrefix}-anonymous-counter`;

  return (
    <label className="checkbox-option" htmlFor={id}>
      <input
        type="checkbox"
        id={id}
        checked={counter.isConsented()}
        onChange={(event) =>
          counter.setConsent(event.target.checked, { includeCurrent })
        }
        aria-describedby={`${id}-hint`}
      />
      <span>
        Sumar mis meditaciones al contador anónimo (opcional).{' '}
        <span id={`${id}-hint`} className="field-hint">
          Nos ayuda a saber cuánta gente usa Pausa Mía. Sumamos 1 a un total en un
          servicio externo (Abacus) cuando empezás, creás, escuchás o terminás una
          meditación, y como mucho una vez cada 7 días si volvés a escuchar otro día,
          dentro de los 7 siguientes. Anotamos el tipo de enlace por el que llegaste.
          {includeCurrent && ' Incluye la pausa que acabás de hacer.'} No enviamos tus
          respuestas, guion ni audio. Ese servicio recibe datos técnicos de conexión,
          como la IP. Recordamos este permiso en tu dispositivo para tus próximas
          visitas. Podés desmarcarlo cuando quieras.
        </span>
      </span>
    </label>
  );
}
