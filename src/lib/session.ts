import { getLeonardoTtsEndpoint } from './leonardoVoice';
import type { CheckInData, ConsentState, SessionState, VoiceVariant } from '../types';
import { createManualDiarySources } from './contextSources';
import { giftFromSearch } from './giftPause';
import { loadPreferences } from './preferencesStorage';
import { loadGuestProgress, sanitizeGuestStep } from './guestProgressStorage';

/** Check-in en blanco, sin releer preferencias guardadas. */
export function createBlankCheckIn(): CheckInData {
  return {
    name: '',
    moment: '',
    recentSituation: '',
    perceivedState: '',
    perceivedStateOther: '',
    intention: '',
    experience: '',
    style: '',
    avoidTopics: '',
    duration: 5,
    voiceVariant: getLeonardoTtsEndpoint() ? 'leonardo' : 'es-neutro',
  };
}

/** La voz guardada, salvo que sea la de Leonardo y acá no haya servicio para usarla. */
function availableVoice(voice: VoiceVariant): VoiceVariant {
  return voice === 'leonardo' && !getLeonardoTtsEndpoint() ? 'es-neutro' : voice;
}

export function createEmptyCheckIn(): CheckInData {
  const prefs = loadPreferences();
  const blank = createBlankCheckIn();
  if (!prefs) return blank;
  return {
    ...blank,
    style: prefs.style ?? '',
    duration: prefs.duration ?? 5,
    voiceVariant: availableVoice(prefs.voiceVariant ?? 'es-neutro'),
  };
}

/**
 * Completa sólo elecciones de práctica vacías del atajo. Nunca inventa un
 * estado personal ni cambia la duración o la voz elegidas.
 */
export function applyStartNowDefaults(checkIn: CheckInData): CheckInData {
  return {
    ...checkIn,
    moment: checkIn.moment || 'ahora',
    intention: checkIn.intention || 'calmar-ritmo',
    experience: checkIn.experience || 'primera-vez',
    style: checkIn.style || 'respiracion-natural',
  };
}

export function createEmptyConsent(): ConsentState {
  return {
    sessionProcessing: false,
    savePreferences: false,
    aiTransmission: false,
  };
}

/** Hasta cuándo se retoma una pausa a medio armar. */
/**
 * Si esta carga de la página continúa una visita anterior, no se puede saber si ahí se
 * abrió la pantalla de ayuda: eso no se guarda. Ante la duda, cuenta como continuación.
 */
export function continuesEarlierVisit(): boolean {
  const navigation = performance.getEntriesByType?.('navigation')?.[0];
  if ((navigation as PerformanceNavigationTiming | undefined)?.type === 'reload')
    return true;
  const guest = loadGuestProgress();
  return guest !== null && Date.now() - guest.updatedAt < RESUME_WINDOW_MS;
}

const RESUME_WINDOW_MS = 2 * 60 * 60 * 1000;

/**
 * Aplica progreso invitado seguro (localStorage) sobre una sesión base.
 * No restaura diario, situación libre, guion ni textos personales.
 */
export function applyGuestProgress(session: SessionState): SessionState {
  const guest = loadGuestProgress();
  if (!guest) return session;

  // Una pausa terminada, o dejada a medias hace horas, no se retoma: quien vuelve
  // tiene que encontrar la portada, no un formulario viejo.
  const resumable =
    guest.step !== 'feedback' && Date.now() - guest.updatedAt < RESUME_WINDOW_MS;
  const step = resumable ? sanitizeGuestStep(guest.step) : 'welcome';
  // Si retoma más allá del permiso, conserva el consentimiento de sesión
  // ya dado en este dispositivo (sin reabrir el muro de cuenta).
  const pastConsent = step === 'checkin' || step === 'context' || step === 'summary';

  return {
    ...session,
    step,
    consent: pastConsent
      ? { ...session.consent, sessionProcessing: true }
      : session.consent,
    checkIn: {
      ...session.checkIn,
      duration: guest.duration,
      voiceVariant: availableVoice(guest.voiceVariant),
      intention: guest.intention || session.checkIn.intention,
      style: guest.style || session.checkIn.style,
      moment: guest.moment || session.checkIn.moment,
      experience: guest.experience || session.checkIn.experience,
    },
  };
}

export function createInitialSession(): SessionState {
  const base: SessionState = {
    step: 'welcome',
    consent: createEmptyConsent(),
    checkIn: createEmptyCheckIn(),
    contextSources: createManualDiarySources(),
    summaryExcluded: new Set(),
    script: null,
    scriptFallbackUsed: false,
    scriptTextWithheld: false,
    autoStartPlayback: false,
    quickStart: false,
    useAiEngine: false,
    aiAvailable: false,
    safetyTriggered: false,
    safetyText: '',
    voiceFallback: null,
    rating: null,
    selectedPrice: null,
    wouldRepeat: null,
  };
  const session = applyGuestProgress(base);
  // Quien abre un regalo tiene que verlo, no un formulario que dejó a medias.
  return giftFromSearch(window.location.search)
    ? { ...session, step: 'welcome', consent: base.consent }
    : session;
}

export function isConsentValid(consent: ConsentState): boolean {
  return consent.sessionProcessing === true;
}

export function isCheckInComplete(checkIn: CheckInData): boolean {
  return (
    checkIn.moment !== '' &&
    checkIn.intention !== '' &&
    checkIn.experience !== '' &&
    checkIn.style !== ''
  );
}

export function getActiveCheckInFields(
  checkIn: CheckInData,
  excluded: Set<string>,
): Record<string, string> {
  const fields: Record<string, string> = {};

  if (!excluded.has('name') && checkIn.name.trim()) {
    fields.name = checkIn.name.trim();
  }
  if (!excluded.has('moment') && checkIn.moment) {
    fields.moment = checkIn.moment;
  }
  if (!excluded.has('recentSituation') && checkIn.recentSituation.trim()) {
    fields.recentSituation = checkIn.recentSituation.trim();
  }
  if (!excluded.has('perceivedState') && checkIn.perceivedState) {
    fields.perceivedState =
      checkIn.perceivedState === 'otro'
        ? checkIn.perceivedStateOther.trim() || 'otro'
        : checkIn.perceivedState;
  }
  if (!excluded.has('intention') && checkIn.intention) {
    fields.intention = checkIn.intention;
  }
  if (!excluded.has('experience') && checkIn.experience) {
    fields.experience = checkIn.experience;
  }
  if (!excluded.has('style') && checkIn.style) {
    fields.style = checkIn.style;
  }
  if (!excluded.has('avoidTopics') && checkIn.avoidTopics.trim()) {
    fields.avoidTopics = checkIn.avoidTopics.trim();
  }
  if (!excluded.has('duration')) {
    fields.duration = String(checkIn.duration);
  }
  if (!excluded.has('voiceVariant')) {
    fields.voiceVariant = checkIn.voiceVariant;
  }

  return fields;
}

/**
 * Estado de sesión totalmente vacío. No rehidrata preferencias locales:
 * el borrado debe dejar check-in, diario, guion y consentimientos en cero
 * aunque `clearPreferences` aún no haya corrido.
 */
export function clearSession(): SessionState {
  return {
    step: 'welcome',
    consent: createEmptyConsent(),
    checkIn: createBlankCheckIn(),
    contextSources: createManualDiarySources(),
    summaryExcluded: new Set(),
    script: null,
    scriptFallbackUsed: false,
    scriptTextWithheld: false,
    autoStartPlayback: false,
    quickStart: false,
    useAiEngine: false,
    aiAvailable: false,
    safetyTriggered: false,
    safetyText: '',
    voiceFallback: null,
    rating: null,
    selectedPrice: null,
    wouldRepeat: null,
  };
}

export function isSessionEmpty(session: SessionState): boolean {
  const checkIn = session.checkIn;
  const hasContextContent = session.contextSources.some((s) => s.content.trim());
  return (
    !session.consent.sessionProcessing &&
    !session.consent.savePreferences &&
    !session.consent.aiTransmission &&
    checkIn.name === '' &&
    checkIn.moment === '' &&
    checkIn.recentSituation === '' &&
    checkIn.perceivedState === '' &&
    checkIn.perceivedStateOther === '' &&
    checkIn.intention === '' &&
    checkIn.experience === '' &&
    checkIn.style === '' &&
    checkIn.avoidTopics === '' &&
    checkIn.duration === 5 &&
    checkIn.voiceVariant === createBlankCheckIn().voiceVariant &&
    !hasContextContent &&
    session.summaryExcluded.size === 0 &&
    session.script === null &&
    !session.autoStartPlayback &&
    !session.safetyTriggered &&
    session.safetyText === '' &&
    session.rating === null &&
    session.selectedPrice === null &&
    session.wouldRepeat === null
  );
}
