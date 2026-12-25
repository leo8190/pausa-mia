import { getLeonardoTtsEndpoint } from '../lib/leonardoVoice';
import type { SessionApi } from '../hooks/useSession';
import type {
  Duration,
  Experience,
  Intention,
  MeditationStyle,
  Moment,
  PerceivedState,
  VoiceVariant,
} from '../types';
import { DeleteSessionButton, StepLayout } from './StepLayout';
import { HelpLine } from './HelpLine';
import { GenerationFeedback } from './GenerationFeedback';
import { getPracticeConflicts, getPracticeSummary } from '../lib/practiceCoherence';

export function CheckInStep({ sessionApi }: { sessionApi: SessionApi }) {
  const { checkIn, useAiEngine } = sessionApi.session;
  const conflicts = checkIn.style ? getPracticeConflicts(checkIn) : [];
  const practiceSummary = getPracticeSummary(checkIn);

  return (
    <StepLayout
      title="Tu pausa de hoy"
      lead="Elegí cómo querés que te acompañemos. Los detalles personales son opcionales."
      actions={
        <>
          {/* El atajo usa el motor local: con una pausa del paquete la daría por otra. */}
          {!useAiEngine && (
            <form
              className="start-now-form"
              onSubmit={(event) => {
                event.preventDefault();
                if (!conflicts.length) sessionApi.startNow();
              }}
            >
              <button
                type="submit"
                className="btn btn-primary"
                disabled={!sessionApi.isCheckInComplete || conflicts.length > 0}
                aria-describedby={
                  conflicts.length
                    ? 'practice-conflicts'
                    : !sessionApi.isCheckInComplete
                      ? 'checkin-incomplete-hint'
                      : undefined
                }
              >
                Empezar ahora
              </button>
            </form>
          )}
          <GenerationFeedback sessionApi={sessionApi} />
          {!sessionApi.isCheckInComplete && (
            <p id="checkin-incomplete-hint" className="field-hint">
              Completá momento, intención, experiencia y estilo para seguir.
            </p>
          )}
          <button
            type="button"
            className={`btn ${useAiEngine ? 'btn-primary' : 'btn-secondary'}`}
            disabled={!sessionApi.isCheckInComplete || conflicts.length > 0}
            aria-describedby={conflicts.length ? 'practice-conflicts' : undefined}
            onClick={() => sessionApi.setStep('context')}
          >
            Personalizar un poco más
          </button>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => sessionApi.setStep('consent')}
          >
            Volver
          </button>
          <DeleteSessionButton sessionApi={sessionApi} />
        </>
      }
    >
      <div className="field">
        <label htmlFor="name">Nombre o apodo (opcional)</label>
        <input
          id="name"
          type="text"
          autoComplete="nickname"
          value={checkIn.name}
          onChange={(e) => sessionApi.updateCheckIn({ name: e.target.value })}
          maxLength={50}
          placeholder="Cómo querés que te nombremos en el guion"
        />
      </div>

      <fieldset className="field">
        <legend>Momento del día</legend>
        <div className="radio-group">
          {(
            [
              ['ahora', 'Ahora, en este momento'],
              ['antes-de-dormir', 'Antes de dormir'],
              ['al-despertar', 'Al despertar'],
              ['pausa-laboral', 'Pausa laboral'],
            ] as [Moment, string][]
          ).map(([value, label]) => (
            <label className="radio-option" htmlFor={`moment-${value}`} key={value}>
              <input
                type="radio"
                id={`moment-${value}`}
                name="moment"
                value={value}
                checked={checkIn.moment === value}
                onChange={() => sessionApi.updateCheckIn({ moment: value })}
              />
              <span>{label}</span>
            </label>
          ))}
        </div>
      </fieldset>

      <div className="field">
        <label htmlFor="recentSituation">Situación reciente (opcional)</label>
        <textarea
          id="recentSituation"
          value={checkIn.recentSituation}
          onChange={(e) =>
            sessionApi.updateCheckIn({ recentSituation: e.target.value })
          }
          maxLength={600}
          placeholder="Algo que pasó hoy o esta semana, sin necesidad de detalles íntimos"
        />
        <HelpLine />
      </div>

      <fieldset className="field">
        <legend>¿Cómo te sentís? (opcional)</legend>
        <div className="radio-group">
          {(
            [
              ['', 'Prefiero no responder'],
              ['tranquilo', 'Tranquilo'],
              ['acelerado', 'Acelerado'],
              ['disperso', 'Disperso'],
              ['cansado', 'Cansado'],
              ['sensible', 'Sensible'],
              ['otro', 'Otro'],
            ] as [PerceivedState | '', string][]
          ).map(([value, label]) => (
            <label
              className="radio-option"
              htmlFor={`state-${value || 'omitido'}`}
              key={value}
            >
              <input
                type="radio"
                id={`state-${value || 'omitido'}`}
                name="perceivedState"
                value={value}
                checked={checkIn.perceivedState === value}
                onChange={() => sessionApi.updateCheckIn({ perceivedState: value })}
              />
              <span>{label}</span>
            </label>
          ))}
        </div>
        {checkIn.perceivedState === 'otro' && (
          <div className="field field--tight">
            <label className="sr-only" htmlFor="perceived-state-other">
              Descripción del estado percibido
            </label>
            <input
              id="perceived-state-other"
              type="text"
              value={checkIn.perceivedStateOther}
              onChange={(e) =>
                sessionApi.updateCheckIn({ perceivedStateOther: e.target.value })
              }
              placeholder="Describí brevemente"
              maxLength={100}
            />
          </div>
        )}
      </fieldset>

      <fieldset className="field">
        <legend>Intención de esta pausa</legend>
        <p className="field-hint">Qué necesitás en este momento.</p>
        <div className="radio-group">
          {(
            [
              ['calmar-ritmo', 'Calmar el ritmo'],
              ['concentrarse', 'Concentrarse'],
              ['descansar', 'Descansar'],
              ['aceptar-emocion', 'Aceptar una emoción'],
              ['volver-al-cuerpo', 'Volver al cuerpo'],
              ['con-el-futuro', 'Cuando el futuro te da vueltas'],
            ] as [Intention, string][]
          ).map(([value, label]) => (
            <label className="radio-option" htmlFor={`intention-${value}`} key={value}>
              <input
                type="radio"
                id={`intention-${value}`}
                name="intention"
                value={value}
                checked={checkIn.intention === value}
                onChange={() => sessionApi.updateCheckIn({ intention: value })}
              />
              <span>{label}</span>
            </label>
          ))}
        </div>
      </fieldset>

      <fieldset className="field">
        <legend>Experiencia con meditación</legend>
        <div className="radio-group">
          {(
            [
              ['primera-vez', 'Primera vez'],
              ['basica', 'Experiencia básica'],
              ['habitual', 'Práctica habitual'],
            ] as [Experience, string][]
          ).map(([value, label]) => (
            <label className="radio-option" htmlFor={`experience-${value}`} key={value}>
              <input
                type="radio"
                id={`experience-${value}`}
                name="experience"
                value={value}
                checked={checkIn.experience === value}
                onChange={() => sessionApi.updateCheckIn({ experience: value })}
              />
              <span>{label}</span>
            </label>
          ))}
        </div>
      </fieldset>

      <fieldset className="field">
        <legend>Estilo de práctica</legend>
        <p className="field-hint">
          Cómo preferís meditar para acompañar esa intención.
        </p>
        <div className="radio-group">
          {(
            [
              ['respiracion-natural', 'Respiración natural'],
              ['recorrido-corporal', 'Recorrido corporal'],
              ['atencion-abierta', 'Atención abierta'],
              ['autocompasion', 'Autocompasión'],
            ] as [MeditationStyle, string][]
          ).map(([value, label]) => (
            <label className="radio-option" htmlFor={`style-${value}`} key={value}>
              <input
                type="radio"
                id={`style-${value}`}
                name="style"
                value={value}
                checked={checkIn.style === value}
                onChange={() => sessionApi.updateCheckIn({ style: value })}
              />
              <span>{label}</span>
            </label>
          ))}
        </div>
      </fieldset>

      {practiceSummary && (
        <p className="info-box" aria-live="polite">
          Tu pausa: {practiceSummary}
        </p>
      )}

      <div className="field">
        <label htmlFor="avoidTopics">Temas o palabras a evitar (opcional)</label>
        <input
          id="avoidTopics"
          type="text"
          value={checkIn.avoidTopics}
          onChange={(e) => sessionApi.updateCheckIn({ avoidTopics: e.target.value })}
          maxLength={200}
          placeholder="Palabras separadas por comas"
        />
        {conflicts.length > 0 && (
          <div id="practice-conflicts" role="alert">
            {conflicts.map((conflict) => (
              <p key={conflict}>{conflict}</p>
            ))}
          </div>
        )}
      </div>

      <fieldset className="field">
        <legend>Duración</legend>
        <div className="radio-group">
          {([1, 3, 5, 10] as Duration[]).map((value) => (
            <label className="radio-option" htmlFor={`duration-${value}`} key={value}>
              <input
                type="radio"
                id={`duration-${value}`}
                name="duration"
                value={value}
                checked={checkIn.duration === value}
                onChange={() => sessionApi.updateCheckIn({ duration: value })}
              />
              <span>{value === 1 ? '1 minuto' : `${value} minutos`}</span>
            </label>
          ))}
        </div>
      </fieldset>

      <fieldset className="field">
        <legend>Tu voz preferida</legend>
        <div className="radio-group">
          {(
            [
              ['leonardo', 'Voz de Leonardo'],
              ['es-AR', 'Español argentino'],
              ['es-neutro', 'Español neutro'],
            ] as [VoiceVariant, string][]
          ).map(([value, label]) => (
            <label className="radio-option" htmlFor={`voice-${value}`} key={value}>
              <input
                type="radio"
                id={`voice-${value}`}
                name="voiceVariant"
                disabled={value === 'leonardo' && !getLeonardoTtsEndpoint()}
                value={value}
                checked={checkIn.voiceVariant === value}
                onChange={() => sessionApi.updateCheckIn({ voiceVariant: value })}
              />
              <span>{label}</span>
            </label>
          ))}
        </div>
        <p className="field-hint">
          Te guiaremos despacio, con pausas para acompañarte. Podés usar la voz de
          Leonardo sin cuenta. Lo que se crea en el momento, como la frase con tu
          nombre, tiene un límite diario compartido por conexión.
          {!getLeonardoTtsEndpoint() &&
            ' La voz de Leonardo todavía necesita conectar su servicio.'}
        </p>
        <details className="collapsible-details">
          <summary>Escuchar una muestra de la voz de Leonardo</summary>
          <p>Texto de muestra, con su voz generada por IA. No envía tus respuestas.</p>
          <audio
            controls
            preload="none"
            src={`${import.meta.env.BASE_URL}leonardo-preview.mp3`}
            aria-label="Muestra de la voz de Leonardo"
          />
        </details>
      </fieldset>
    </StepLayout>
  );
}
