import { useEffect, useState } from 'react';
import type { SessionApi } from '../hooks/useSession';
import { useCloseWhenEnded } from '../hooks/useCloseWhenEnded';
import { useKeepScreenOn } from '../hooks/useKeepScreenOn';
import { useLeonardoVoicePlayer } from '../hooks/useLeonardoVoicePlayer';
import { packVoiceActive } from '../lib/pack';
import { charsToGenerate } from '../lib/recordedPhrases';
import { HelpLine } from './HelpLine';
import { ReminderCard } from './ReminderCard';
import { DeleteSessionButton, StepLayout } from './StepLayout';

export function LeonardoPlayback({ sessionApi }: { sessionApi: SessionApi }) {
  const { state, nativeReady, native, play, pause, resume, stop, mountAudio } =
    useLeonardoVoicePlayer();
  const script = sessionApi.session.script;
  const endedHere = useCloseWhenEnded(
    state.status,
    state.currentSegmentIndex,
    script,
    sessionApi.setStep,
  );
  // La app de Android reproduce en un servicio propio, también con la pantalla apagada.
  useKeepScreenOn(!native && ['preparing', 'ready', 'playing'].includes(state.status));
  const { autoStartPlayback, quickStart } = sessionApi.session;
  const clearAutoStartPlayback = sessionApi.clearAutoStartPlayback;
  const pendingChars = script
    ? charsToGenerate(script.segments.map((part) => part.text))
    : 0;
  // El botón de la portada ya explicó y pidió el audio de estas frases fijas. Si algo
  // hubiera que generarlo, vuelve a hacer falta el permiso de siempre.
  const alreadyAllowed = quickStart && pendingChars === 0;
  const [consent, setConsent] = useState(alreadyAllowed);
  useEffect(() => {
    if (!autoStartPlayback) return;
    if (!alreadyAllowed || !script) {
      clearAutoStartPlayback();
      return;
    }
    if (!nativeReady) return;
    // En el próximo turno: un remontaje de React no deja dos preparaciones en marcha.
    const timer = setTimeout(() => {
      clearAutoStartPlayback();
      play(script.segments, true);
    }, 0);
    return () => clearTimeout(timer);
  }, [
    autoStartPlayback,
    alreadyAllowed,
    script,
    nativeReady,
    play,
    clearAutoStartPlayback,
  ]);
  if (!script) return null;
  const playing = state.status === 'playing',
    paused = state.status === 'paused',
    preparing = state.status === 'preparing';
  return (
    <StepLayout
      afterActions={<HelpLine />}
      title="Tu pausa con la voz de Leonardo"
      lead="Una voz generada con IA, a un ritmo tranquilo."
      actions={
        <>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => {
              stop();
              sessionApi.setStep('feedback');
            }}
          >
            Terminar mi pausa
          </button>
          <button
            type="button"
            className="btn btn-ghost"
            onClick={() => {
              stop();
              sessionApi.setStep('checkin');
            }}
          >
            Editar mi pausa
          </button>
          <DeleteSessionButton sessionApi={sessionApi} />
        </>
      }
    >
      {alreadyAllowed ? (
        <p className="field-hint">
          Esta pausa no lleva nada escrito por vos. Para que se note tu momento, tocá
          «Editar mi pausa».
        </p>
      ) : (
        <>
          <p className="field-hint">
            Podés escuchar sin cuenta.{' '}
            {pendingChars > 0 && packVoiceActive()
              ? 'La voz se crea en el momento, mientras escuchás. Tiene un límite diario por paquete y para toda la app; si se alcanza, podés elegir otra voz.'
              : pendingChars > 0
                ? `Una parte de tu guion (${pendingChars.toLocaleString('es-AR')} caracteres) se crea en el momento. Invitados: hasta 1.200 caracteres por día, compartidos entre quienes usan la misma conexión. También hay un límite diario para toda la app.`
                : 'Todas las frases de esta pausa ya están grabadas: no tienen límite diario.'}
          </p>
          <label className="consent-option">
            <input
              type="checkbox"
              checked={consent}
              onChange={(e) => {
                setConsent(e.target.checked);
                if (!e.target.checked) stop();
              }}
            />{' '}
            Permito enviar el guion de esta sesión a HeyGen para crear el audio con la
            voz de Leonardo. Puede incluir los detalles personales que elegí. Este
            permiso no se guarda. Podés retirarlo cuando quieras: se detienen el audio y
            las nuevas solicitudes. Lo que ya se envió no se puede retirar desde acá.
          </label>
        </>
      )}
      {state.error && (
        <p role="alert" className="fallback-notice">
          {state.error}{' '}
          <button
            type="button"
            className="btn btn-secondary btn-inline"
            onClick={() => sessionApi.updateCheckIn({ voiceVariant: 'es-AR' })}
          >
            Probar con la voz argentina
          </button>
        </p>
      )}
      <details className="collapsible-details">
        <summary>Leer la meditación</summary>
        {script.segments.map((part, i) => (
          <p
            key={i}
            className={
              state.currentSegmentIndex === i && playing
                ? 'script-segment active'
                : 'script-segment'
            }
          >
            {part.text}
          </p>
        ))}
      </details>
      <div className="player-controls">
        {!playing && !paused && !preparing && (
          <button
            type="button"
            className="btn btn-primary"
            disabled={!consent || !nativeReady}
            onClick={() =>
              state.status === 'needs-native-play'
                ? resume()
                : play(script.segments, consent)
            }
          >
            Reproducir
          </button>
        )}
        {playing && (
          <button type="button" className="btn btn-secondary" onClick={pause}>
            Pausar
          </button>
        )}
        {paused && (
          <button type="button" className="btn btn-primary" onClick={resume}>
            Continuar
          </button>
        )}
        {(preparing || playing || paused) && (
          <button type="button" className="btn btn-secondary" onClick={stop}>
            Detener
          </button>
        )}
      </div>
      <p role="status">
        {preparing
          ? `Preparando tu voz: ${state.completed} de ${script.segments.length} partes`
          : playing
            ? state.waiting
              ? 'Estamos preparando la frase que sigue'
              : 'Disfrutá tu pausa'
            : paused
              ? 'Pausado'
              : state.status === 'needs-native-play'
                ? 'Tu audio está listo. Tocá reproducir para empezar.'
                : state.status === 'stopped' &&
                    state.currentSegmentIndex >= script.segments.length
                  ? 'Tu pausa terminó'
                  : 'Podés leer el guion antes de escucharlo.'}
      </p>
      {endedHere && <ReminderCard sessionApi={sessionApi} />}
      {!native && <div ref={mountAudio} aria-label="Audio con la voz de Leonardo" />}
    </StepLayout>
  );
}
