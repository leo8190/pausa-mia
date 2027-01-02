import { Fragment, useEffect, useState } from 'react';
import type { SessionApi } from '../hooks/useSession';
import { useAddToHome } from '../hooks/useAddToHome';
import { isReminderLink } from '../lib/reminder';
import { packsEnabled } from '../lib/pack';
import { PackCard } from './PackCard';
import { ReminderCard } from './ReminderCard';
import {
  COLLECTIONS,
  RAPIDA_1_MIN,
  collectionCheckInFields,
  type CollectionCheckInFields,
} from '../lib/collections';
import { giftFromSearch, giftMinutes, isPersonalGift } from '../lib/giftPause';
import { wakeLeonardoVoice } from '../lib/leonardoVoice';
import { isCheckInComplete } from '../lib/session';
import { loadGuestProgress } from '../lib/guestProgressStorage';
import { AccountPanel } from './AccountPanel';
import { BetaComments } from './BetaComments';
import { LanguageInvite, OtherLanguages } from './OtherLanguages';
import { WhoMakesThis } from './WhoMakesThis';
import { MomentPhrase } from './MomentPhrase';
import { DeleteSessionButton, StepLayout } from './StepLayout';

/** Primera pausa de quien llega sin haber elegido nada: corta y para principiantes. */
const FIRST_PAUSE = COLLECTIONS.find((preset) => preset.id === 'principiantes')!;

/** Guías escritas de public/: también son la puerta de entrada desde los buscadores. */
const GUIDES = [
  ['meditacion-de-un-minuto', 'un minuto'],
  ['meditacion-para-principiantes', 'primera vez'],
  ['meditacion-para-dormir', 'antes de dormir'],
  ['meditacion-en-el-trabajo', 'en el trabajo'],
  ['meditacion-con-la-respiracion', 'la respiración'],
  ['meditacion-escaneo-corporal', 'el cuerpo'],
] as const;

const formatMinutes = (minutes: number) => `${minutes} min`;

export function WelcomeStep({ sessionApi }: { sessionApi: SessionApi }) {
  const guestCount = loadGuestProgress()?.meditationCount ?? 0;
  const guestHabitLabel =
    guestCount === 1
      ? 'Llevás 1 pausa en este dispositivo. Cada una cambia un poco.'
      : guestCount > 1
        ? `Llevás ${guestCount} pausas en este dispositivo. Cada una cambia un poco.`
        : null;
  const { canPrompt, isInstalled, promptInstall, hint } = useAddToHome();

  const { checkIn } = sessionApi.session;
  const [gift] = useState(() => giftFromSearch(window.location.search));
  const [isPersonal] = useState(() => isPersonalGift(window.location.search));
  const canRepeat = !gift && isCheckInComplete(checkIn);
  const mainPause = gift ?? (canRepeat ? checkIn : FIRST_PAUSE);
  const mainLabel = gift
    ? isPersonal
      ? 'Escuchar mi regalo'
      : 'Escuchar ahora'
    : canRepeat
      ? 'Repetir mi pausa'
      : 'Empezar ahora';
  const [fromReminderLink] = useState(() => isReminderLink(window.location.search));
  const usesLeonardo = checkIn.voiceVariant === 'leonardo';
  useEffect(() => {
    if (usesLeonardo) wakeLeonardoVoice();
  }, [usesLeonardo]);

  const startPause = (fields: CollectionCheckInFields) => {
    sessionApi.startQuick(collectionCheckInFields(fields));
  };

  return (
    <StepLayout
      title={
        gift
          ? isPersonal
            ? 'Te regalaron una pausa'
            : gift.title
          : guestCount > 0
            ? 'Qué bueno que volviste'
            : 'Pará un minuto'
      }
      lead={
        gift
          ? `${isPersonal ? `«${gift.title}», una` : 'Una'} meditación guiada de ${giftMinutes(gift)}${usesLeonardo ? ', con la voz de Leonardo generada con IA' : ''}. Gratis y sin cuenta.`
          : usesLeonardo
            ? 'Una meditación guiada en español, con la voz de Leonardo generada con IA. Gratis y sin cuenta.'
            : 'Una meditación guiada en español. Gratis y sin cuenta.'
      }
      cardClassName="step-card--welcome"
      topActions={
        <>
          <button
            type="button"
            className="btn btn-primary"
            aria-describedby="quick-start-hint"
            onClick={() => startPause(mainPause as CollectionCheckInFields)}
          >
            {mainLabel} · {formatMinutes(mainPause.duration)}
          </button>
          {gift && (
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => sessionApi.setStep('consent')}
            >
              Armarla a mi medida
            </button>
          )}
          <p id="quick-start-hint" className="field-hint">
            {usesLeonardo
              ? 'Al tocar ese botón o una pausa de abajo, pedimos ese audio a nuestro servicio de voz, que usa HeyGen. No se envía nada escrito por vos.'
              : 'El audio se prepara en tu dispositivo. La primera vez descarga la voz y puede consumir datos.'}
          </p>
          {!gift && <MomentPhrase sessionApi={sessionApi} />}
          <p className="field-hint">
            Para mayores de 18 años. Es una práctica de bienestar; no reemplaza terapia
            ni atención médica.
          </p>
          {guestHabitLabel && (
            <p className="welcome-habit" role="status">
              {guestHabitLabel}
            </p>
          )}
        </>
      }
      actions={<DeleteSessionButton sessionApi={sessionApi} />}
      afterActions={
        <>
          {!isInstalled && (
            <div className="welcome-a2hs">
              {canPrompt ? (
                <button
                  type="button"
                  className="btn btn-ghost btn-small welcome-a2hs-btn"
                  onClick={() => {
                    void promptInstall();
                  }}
                >
                  Agregar a inicio
                </button>
              ) : (
                hint && <p className="welcome-a2hs-hint field-hint">{hint}</p>
              )}
            </div>
          )}
          <details className="collapsible-details welcome-plans">
            <summary>Cómo funciona (sin muro de pago)</summary>
            <div className="welcome-plans-body">
              <p>
                <strong>Núcleo gratis.</strong> Empezás gratis sin cuenta: como
                invitado, sin tarjeta ni suscripción obligatoria.
              </p>
              <p>
                La cuenta es opcional — cuando exista, te va a servir para guardar
                preferencias o retomar después, no como requisito para pausar.
              </p>
              <p>
                Como invitado, tu progreso seguro (duración, estilo, pausas completadas)
                se guarda en este dispositivo — nunca el diario ni textos personales —
                para retomar después o vincularlo cuando haya cuenta.
              </p>
              <p className="welcome-plans-support">
                {packsEnabled()
                  ? 'Las pausas de siempre son gratis y van a seguir así.'
                  : 'Más adelante, un apoyo opcional para quien quiera sostener el proyecto. Por ahora no hay planes de pago ni precios: el foco es el espacio libre.'}
              </p>
            </div>
          </details>
          <details className="collapsible-details welcome-comments">
            <summary>¿Ya probaste la demo? Dejanos un comentario</summary>
            <BetaComments />
          </details>
        </>
      }
    >
      <LanguageInvite />
      {fromReminderLink && <ReminderCard sessionApi={sessionApi} arriving />}
      {guestCount > 0 && !gift && !sessionApi.hasSafetyQuestion && (
        <PackCard sessionApi={sessionApi} place="return" />
      )}

      <section className="welcome-packs" aria-labelledby="welcome-packs-title">
        <h3 id="welcome-packs-title" className="welcome-packs-title">
          Otras pausas
        </h3>
        <p className="field-hint welcome-packs-lead">
          Tocá una y empieza. No prometemos quitar la ansiedad: ofrecemos un espacio
          para estar.
        </p>
        <div className="welcome-packs-grid">
          {[RAPIDA_1_MIN, ...COLLECTIONS].map((preset) => (
            <button
              key={preset.id}
              type="button"
              className="welcome-pack"
              onClick={() => startPause(preset)}
            >
              <span className="welcome-pack-title">{preset.title}</span>
              <span className="welcome-pack-hint">
                {preset.hint} {formatMinutes(preset.duration)}.
              </span>
            </button>
          ))}
        </div>
        <p className="field-hint welcome-guides">
          ¿Sin audio? Hacela leyendo:{' '}
          {GUIDES.map(([path, label], index) => (
            <Fragment key={path}>
              {index > 0 && ' · '}
              <a href={`${import.meta.env.BASE_URL}${path}/`}>{label}</a>
            </Fragment>
          ))}
        </p>
      </section>

      <OtherLanguages />

      <WhoMakesThis />

      <AccountPanel
        locale={
          sessionApi.session.checkIn.voiceVariant === 'leonardo'
            ? 'es-AR'
            : sessionApi.session.checkIn.voiceVariant
        }
      />
    </StepLayout>
  );
}
