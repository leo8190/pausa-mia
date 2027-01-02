import type { Duration } from '../types';
import type { SessionApi } from '../hooks/useSession';
import {
  describePlan,
  mentionsMedicalAlarm,
  planFromPhrase,
} from '../lib/momentPhrase';
import { getPracticeConflicts } from '../lib/practiceCoherence';
import { GenerationFeedback } from './GenerationFeedback';
import { HelpLine } from './HelpLine';
import { PackCard } from './PackCard';
import { DeleteSessionButton, StepLayout } from './StepLayout';
import { SummaryList } from './SummaryList';

const DURATIONS: Duration[] = [1, 3, 5, 10];

/** Qué se entendió de la frase. Se confirma con un toque o se cambia. */
export function PhraseSummary({ sessionApi }: { sessionApi: SessionApi }) {
  const { checkIn, summaryExcluded } = sessionApi.session;
  const { understood } = planFromPhrase(checkIn.recentSituation);
  const conflicts = getPracticeConflicts(checkIn, summaryExcluded);

  return (
    <StepLayout
      title="Tu pausa está lista"
      lead={
        understood
          ? 'Esto elegimos con tu frase. Si no es así, cambialo.'
          : 'No reconocimos nada puntual en tu frase, así que va una pausa general. Podés cambiarla.'
      }
      actions={
        <>
          <button
            type="button"
            className="btn btn-primary"
            disabled={conflicts.length > 0}
            aria-describedby="phrase-start-hint"
            onClick={() => sessionApi.startNow(true)}
          >
            Empezar · {checkIn.duration} min
          </button>
          <GenerationFeedback sessionApi={sessionApi} />
          <p id="phrase-start-hint" className="field-hint">
            {checkIn.voiceVariant === 'leonardo'
              ? 'Al tocarlo, pedimos el audio a nuestro servicio de voz, que usa HeyGen. Son frases de la app: la tuya no se envía.'
              : 'Tu frase no se envía. El guion se arma en tu dispositivo con frases de la app.'}
          </p>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => sessionApi.setStep('checkin')}
          >
            Cambiar algo
          </button>
          <button
            type="button"
            className="btn btn-ghost"
            onClick={() => sessionApi.setStep('welcome')}
          >
            Escribir otra frase
          </button>
          <DeleteSessionButton sessionApi={sessionApi} />
        </>
      }
      afterActions={
        <>
          <HelpLine />
          {!sessionApi.hasSafetyQuestion && (
            <PackCard sessionApi={sessionApi} place="phrase" />
          )}
        </>
      }
    >
      {mentionsMedicalAlarm(checkIn.recentSituation) && (
        <p className="fallback-notice" role="note">
          Si te falta el aire, te duele el pecho o te desmayaste, llamá ahora al{' '}
          <a href="tel:911">911</a> o al <a href="tel:107">107</a>. Una pausa no
          reemplaza a un médico.
        </p>
      )}
      <ul className="phrase-plan" aria-label="Lo que elegimos">
        {describePlan(checkIn, summaryExcluded).map((part) => (
          <li key={part}>{part}</li>
        ))}
      </ul>
      {conflicts.map((conflict) => (
        <p key={conflict} role="alert">
          {conflict}
        </p>
      ))}
      <fieldset className="field">
        <legend>¿Cuánto tiempo tenés?</legend>
        <div className="phrase-durations">
          {DURATIONS.map((value) => (
            <label key={value} htmlFor={`phrase-duration-${value}`}>
              <input
                type="radio"
                id={`phrase-duration-${value}`}
                name="phrase-duration"
                checked={checkIn.duration === value}
                onChange={() => sessionApi.updateCheckIn({ duration: value })}
              />
              <span>{value} min</span>
            </label>
          ))}
        </div>
      </fieldset>
      <details className="collapsible-details">
        <summary>Ver o quitar lo que usamos</summary>
        <SummaryList sessionApi={sessionApi} />
      </details>
    </StepLayout>
  );
}
