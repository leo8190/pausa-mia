import { useEffect } from 'react';
import type { AppStep } from './types';
import { useSession } from './hooks/useSession';
import { WelcomeStep } from './components/WelcomeStep';
import { ConsentStep } from './components/ConsentStep';
import { CheckInStep } from './components/CheckInStep';
import { ContextStep } from './components/ContextStep';
import { SummaryStep } from './components/SummaryStep';
import { AiConsentStep } from './components/AiConsentStep';
import { SafetyQuestion } from './components/SafetyQuestion';
import { SafetyStep } from './components/SafetyStep';
import { ReviewStep } from './components/ReviewStep';
import { FeedbackStep } from './components/FeedbackStep';
import { PackCard } from './components/PackCard';
import { packsEnabled } from './lib/pack';
import { DeletedStep } from './components/DeletedStep';
import { ProductFunnelPreview } from './components/ProductFunnelPreview';
import { ProductFunnelConsent } from './components/ProductFunnelConsent';
import { AnonymousCounterNotice } from './components/AnonymousCounterNotice';
import { StepProgress } from './components/StepProgress';
import { removeGiftFromAddress } from './lib/giftPause';
import { removeReminderFromAddress } from './lib/reminder';
import { useBackNavigation } from './hooks/useBackNavigation';
import { useDocumentTitle } from './hooks/useDocumentTitle';
import { prefetchPlaybackStep } from './lib/playbackChunk';
import { PlaybackLoader } from './components/PlaybackLoader';

/** Recargar vuelve acá sin recordar que se usaba una pausa del paquete. El resumen trae la suya. */
const RESUMABLE_STEPS = new Set<AppStep>(['checkin', 'context']);

function App() {
  const sessionApi = useSession();
  const { step, quickStart, phraseBefore } = sessionApi.session;
  const { hasSafetyQuestion } = sessionApi;
  useDocumentTitle(step);
  useBackNavigation(step, sessionApi.setStep, {
    hasConsent: sessionApi.session.consent.sessionProcessing,
    hasScript: sessionApi.session.script !== null,
  });

  // Después de useBackNavigation: la entrada de la portada conserva el regalo, para «atrás».
  useEffect(() => {
    if (step === 'welcome') return;
    removeGiftFromAddress();
    removeReminderFromAddress();
  }, [step]);

  // Prefetch del chunk de voz antes de llegar a reproducción (no bloquea el UI).
  useEffect(() => {
    if (
      step === 'checkin' ||
      step === 'context' ||
      step === 'summary' ||
      step === 'review' ||
      step === 'ai-consent'
    ) {
      prefetchPlaybackStep();
    }
  }, [step]);

  return (
    <div className="app">
      <a className="skip-link" href="#main-content">
        Saltar al contenido principal
      </a>
      <header className="app-header">
        <div className="brand">
          <span className="brand-mark" aria-hidden="true">
            <span className="brand-mark-ring" />
            <span className="brand-mark-core" />
          </span>
          <div className="brand-text">
            <h1 className="brand-title">Pausa Mía</h1>
            <p className="brand-subtitle">Meditación a Medida</p>
          </div>
        </div>
        {/* En un toque o con una frase no hubo pasos: «paso 7 de 8» confundiría. */}
        {!quickStart && !phraseBefore && <StepProgress step={step} />}
      </header>
      {hasSafetyQuestion && <SafetyQuestion sessionApi={sessionApi} />}
      <main className="app-main" id="main-content">
        <ProductFunnelPreview />
        {step === 'welcome' && !hasSafetyQuestion && (
          <PackCard sessionApi={sessionApi} place="home" />
        )}
        {RESUMABLE_STEPS.has(step) && !sessionApi.session.useAiEngine && (
          <PackCard sessionApi={sessionApi} place="form" />
        )}
        {step === 'welcome' && <WelcomeStep sessionApi={sessionApi} />}
        {step === 'consent' && <ConsentStep sessionApi={sessionApi} />}
        {step === 'checkin' && <CheckInStep sessionApi={sessionApi} />}
        {step === 'context' && <ContextStep sessionApi={sessionApi} />}
        {step === 'summary' && <SummaryStep sessionApi={sessionApi} />}
        {step === 'ai-consent' && <AiConsentStep sessionApi={sessionApi} />}
        {step === 'safety' && <SafetyStep sessionApi={sessionApi} />}
        {step === 'review' && <ReviewStep sessionApi={sessionApi} />}
        {step === 'playback' && <PlaybackLoader sessionApi={sessionApi} />}
        {step === 'feedback' && <FeedbackStep sessionApi={sessionApi} />}
        {step === 'deleted' && <DeletedStep sessionApi={sessionApi} />}
      </main>
      {packsEnabled() && step !== 'safety' && (
        <footer className="pack-legal">
          <a href={`${import.meta.env.BASE_URL}paquete/#arrepentimiento`}>
            Botón de arrepentimiento
          </a>
          <a href={`${import.meta.env.BASE_URL}paquete/`}>Condiciones del paquete</a>
        </footer>
      )}
      <ProductFunnelConsent deleted={step === 'deleted'} />
      <AnonymousCounterNotice hidden={step === 'deleted'} />
    </div>
  );
}

export default App;
