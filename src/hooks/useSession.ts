import { useCallback, useEffect, useRef, useState } from 'react';
import type {
  AppStep,
  CheckInData,
  ConsentState,
  ContextSource,
  SessionState,
} from '../types';
import {
  applyStartNowDefaults,
  continuesEarlierVisit,
  createBlankCheckIn,
  clearSession,
  createInitialSession,
  isCheckInComplete,
  isConsentValid,
  isSessionEmpty,
} from '../lib/session';
import type { CollectionCheckInFields } from '../lib/collections';
import { createManualDiarySources } from '../lib/contextSources';
import { clearReturnVisits } from '../lib/returnVisits';
import {
  findDangerByMeaning,
  isMeaningModelEnabled,
  prepareMeaningModel,
  releaseMeaningModel,
} from '../lib/meaningClient';
import { scanSessionForDanger, violenceComesFirst } from '../lib/safetyDetector';
import { generateScript, validateScriptQuality } from '../lib/scriptEngine';
import { collectSensitiveSourceTexts } from '../lib/sensitiveOverlap';
import {
  createAiProvider,
  createLocalProvider,
  ScriptSafetyPauseError,
  type ScriptProvider,
} from '../lib/scriptProvider';
import {
  finishPackUse,
  packOffersStopped,
  packsEnabled,
  stopPackOffers,
} from '../lib/pack';
import { savePreferences, clearPreferences } from '../lib/preferencesStorage';
import {
  clearGuestProgress,
  loadGuestProgress,
  saveGuestProgress,
} from '../lib/guestProgressStorage';
import { cancelActiveSpeech } from '../lib/speechController';
import { productFunnel, takeAudioHeard } from '../lib/productFunnel';
import { anonymousCounter } from '../lib/anonymousCounter';
import { measureScriptGeneration } from '../lib/funnelMeasurement';
import type { MeditationStyle } from '../types';

const STEPS_AFTER_WRITING = new Set<AppStep>(['context', 'summary']);

/** Pantallas que ya usan lo escrito: al entrar, el modelo de sentido lo revisa. */
const STEPS_USING_TEXT = new Set<AppStep>([
  ...STEPS_AFTER_WRITING,
  'ai-consent',
  'review',
  'playback',
]);

/** Además, si la respuesta llega después de terminar la pausa, la ayuda se abre igual. */
const STEPS_OPENING_LATE = new Set<AppStep>([
  ...STEPS_USING_TEXT,
  'feedback',
  'welcome',
]);

/**
 * Pantallas donde se ve la pregunta por un texto dudoso. No en «Contexto adicional»: ahí
 * todavía se escribe, y la pregunta aparece al avanzar.
 */
const STEPS_ASKING = new Set<AppStep>(
  [...STEPS_OPENING_LATE].filter((step) => step !== 'context'),
);

/**
 * Lo escrito va a la IA sólo si el modelo lo revisó. Se espera esto; si no contestó, falló o no
 * corre en este dispositivo, la pausa se pide sin ese texto.
 */
const MEANING_WAIT_MS = 15_000;

const PERSONAL_FIELDS = [
  'recentSituation',
  'perceivedState',
  'perceivedStateOther',
  'avoidTopics',
  'name',
] as const satisfies readonly (keyof CheckInData)[];

function personalTexts(session: SessionState): string[] {
  const { recentSituation, perceivedStateOther, avoidTopics, name } = session.checkIn;
  const notes = session.contextSources
    .filter((s) => s.selected || s.type === 'manual-diary' || s.type === 'other')
    .map((s) => s.content);
  return [recentSituation, perceivedStateOther, avoidTopics, name, ...notes].filter(
    (text) => text.trim(),
  );
}

const GENERATION_ERROR =
  'No pudimos preparar tu meditación. Tus respuestas siguen acá. Podés volver a intentarlo.';

function persistGuestProgressFromSession(
  session: ReturnType<typeof createInitialSession>,
): void {
  const prev = loadGuestProgress();
  let meditationCount = prev?.meditationCount ?? 0;
  let meditationCompleted = prev?.meditationCompleted ?? false;
  if (session.step === 'feedback' && prev?.step !== 'feedback' && takeAudioHeard()) {
    meditationCompleted = true;
    meditationCount += 1;
  }
  saveGuestProgress({
    duration: session.checkIn.duration,
    voiceVariant: session.checkIn.voiceVariant,
    intention: session.checkIn.intention,
    style: session.checkIn.style,
    moment: session.checkIn.moment,
    experience: session.checkIn.experience,
    // Si se cierra una pausa de un toque, se vuelve a la portada para repetirla, no a un
    // formulario que la persona nunca vio.
    step: session.quickStart && session.step === 'playback' ? 'welcome' : session.step,
    meditationCompleted,
    meditationCount,
  });
}

/** Cambia el guion de una pausa a la siguiente. No se guarda ningún dato nuevo. */
const finishedPauses = () => loadGuestProgress()?.meditationCount ?? 0;

/** Pantallas donde la persona escribe o revisa respuestas propias. */
const PERSONAL_STEPS = new Set<AppStep>(['checkin', 'context', 'summary']);

export function useSession() {
  const [session, setSession] = useState(createInitialSession);
  // Se mira una sola vez, antes de que esta visita guarde su propio progreso.
  const [freshVisit] = useState(() => !continuesEarlierVisit());
  const [isGenerating, setIsGenerating] = useState(false);
  const [generationError, setGenerationError] = useState('');
  const generationRef = useRef<AbortController | null>(null);
  const meaningReviewRef = useRef(0);
  const lateDangerRef = useRef<{ review: number; text: string } | null>(null);
  /** Textos dudosos por los que falta preguntar. No se guardan ni se envían. */
  const [doubtfulTexts, setDoubtfulTexts] = useState<string[]>([]);
  /** Texto por el que la persona contestó «Alguien me está lastimando». No se guarda. */
  const [violenceText, setViolenceText] = useState<string | null>(null);
  const doubtfulRef = useRef(doubtfulTexts);
  doubtfulRef.current = doubtfulTexts;
  const answeredNoRef = useRef(new Set<string>());
  const sessionRef = useRef(session);
  sessionRef.current = session;
  // Después de la pantalla de ayuda no se ofrece nada pago en toda la visita.
  // Sobrevive a una recarga; con el paquete apagado no guarda nada.
  const safetySeen = useRef(packsEnabled() && packOffersStopped());
  if (session.step === 'safety') safetySeen.current = true;
  useEffect(() => {
    if (!packsEnabled()) return;
    if (session.step === 'safety') stopPackOffers();
    // Recién escuchada deja de poder repetirse sin gastar otra.
    if (session.step === 'feedback' && session.script?.engine === 'ai') finishPackUse();
  }, [session.step, session.script]);

  const cancelGeneration = useCallback(() => {
    generationRef.current?.abort();
    generationRef.current = null;
    setIsGenerating(false);
    setGenerationError('');
  }, []);

  useEffect(() => {
    let active = true;
    const checkAi = async () => {
      const provider = createAiProvider();
      const available = await provider.isAvailable();
      if (active) setSession((prev) => ({ ...prev, aiAvailable: available }));
    };
    void checkAi();
    return () => {
      active = false;
      generationRef.current?.abort();
      generationRef.current = null;
    };
  }, []);

  const openSafety = useCallback(
    (safetyText: string) => {
      cancelGeneration();
      cancelActiveSpeech();
      setDoubtfulTexts([]);
      const next: SessionState = {
        ...sessionRef.current,
        safetyTriggered: true,
        safetyText,
        autoStartPlayback: false,
        quickStart: false,
        step: 'safety',
      };
      sessionRef.current = next;
      persistGuestProgressFromSession(next);
      setSession(next);
    },
    [cancelGeneration],
  );

  /** Deja pendiente la pregunta, salvo por lo que la persona ya contestó que no. */
  const askAbout = useCallback((doubtful: string[]) => {
    const unanswered = doubtful.filter((text) => !answeredNoRef.current.has(text));
    setDoubtfulTexts(unanswered);
    return unanswered.length > 0;
  }, []);

  const answerSafetyQuestion = useCallback(
    (answer: 'help' | 'violence' | 'no') => {
      if (answer !== 'no') {
        const text = doubtfulTexts[0] ?? '';
        setViolenceText(answer === 'violence' ? text : null);
        openSafety(text);
        return;
      }
      doubtfulTexts.forEach((text) => answeredNoRef.current.add(text));
      setDoubtfulTexts([]);
    },
    [doubtfulTexts, openSafety],
  );

  const reviewByMeaning = useCallback(
    async (texts: string[]) => {
      const review = ++meaningReviewRef.current;
      lateDangerRef.current = null;
      const answer = await findDangerByMeaning(texts);
      // Si la persona cambió o borró lo escrito, esta revisión ya no cuenta.
      // Si el modelo falló, la pregunta que estuviera pendiente sigue en pie.
      if (answer === null || review !== meaningReviewRef.current) return;
      const { danger, doubtful } = answer;
      if (danger === null) askAbout(doubtful);
      else if (STEPS_OPENING_LATE.has(sessionRef.current.step)) openSafety(danger);
      else lateDangerRef.current = { review, text: danger };
    },
    [askAbout, openSafety],
  );

  const { step } = session;
  const writtenTexts = JSON.stringify(personalTexts(session));
  const reviewedStepRef = useRef<AppStep | null>(null);
  useEffect(() => {
    const entered = reviewedStepRef.current !== step;
    reviewedStepRef.current = step;
    if (!isMeaningModelEnabled()) return;

    // La respuesta llegó mientras la persona escribía: se abre al salir de ahí.
    const late = lateDangerRef.current;
    if (entered && late && STEPS_OPENING_LATE.has(step)) {
      lateDangerRef.current = null;
      if (late.review === meaningReviewRef.current) {
        openSafety(late.text);
        return;
      }
    }

    const texts = JSON.parse(writtenTexts) as string[];
    if (texts.length === 0) return;
    // En «Contexto adicional» también se escribe: se revisa al entrar y al avanzar, porque
    // la ayuda no interrumpe a mitad de frase.
    if (STEPS_USING_TEXT.has(step) && (entered || step !== 'context')) {
      void reviewByMeaning(texts);
    } else {
      prepareMeaningModel();
    }
    if (step === 'playback') releaseMeaningModel();
  }, [writtenTexts, step, reviewByMeaning, openSafety]);

  const setStep = useCallback(
    (requested: AppStep) => {
      cancelGeneration();
      if (requested === 'checkin' && !sessionRef.current.quickStart) {
        productFunnel.record('questionnaire_started');
      }
      setSession((prev) => {
        // Una pausa de un toque no pidió permiso para usar respuestas: antes de ofrecer
        // un lugar donde escribirlas, se pasa por «Tu privacidad».
        const needsConsent =
          PERSONAL_STEPS.has(requested) && !prev.consent.sessionProcessing;
        const step = needsConsent ? 'consent' : requested;
        // Al avanzar, la ayuda aparece enseguida: no espera a que se pida el guion.
        const safety = STEPS_AFTER_WRITING.has(step)
          ? scanSessionForDanger(prev)
          : null;
        const next: SessionState = safety?.triggered
          ? {
              ...prev,
              safetyTriggered: true,
              safetyText: safety.sourceText,
              step: 'safety',
            }
          : { ...prev, step, quickStart: prev.quickStart && step === 'playback' };
        sessionRef.current = next;
        persistGuestProgressFromSession(next);
        return next;
      });
    },
    [cancelGeneration],
  );

  const updateConsent = useCallback(
    (consent: Partial<ConsentState>) => {
      cancelGeneration();
      setSession((prev) => {
        const nextConsent = { ...prev.consent, ...consent };
        if (consent.savePreferences === true && prev.checkIn.style) {
          savePreferences({
            duration: prev.checkIn.duration,
            voiceVariant: prev.checkIn.voiceVariant,
            style: prev.checkIn.style as MeditationStyle,
          });
        }
        if (consent.savePreferences === false) {
          clearPreferences();
        }
        return { ...prev, consent: nextConsent };
      });
    },
    [cancelGeneration],
  );

  const updateCheckIn = useCallback(
    (checkIn: Partial<CheckInData>) => {
      cancelGeneration();
      if (PERSONAL_FIELDS.some((field) => field in checkIn)) {
        meaningReviewRef.current += 1;
        setDoubtfulTexts([]);
      }
      setSession((prev) => {
        const nextCheckIn = { ...prev.checkIn, ...checkIn };
        // Al omitir el estado o dejar «Otro», no conservar texto personal oculto.
        if (nextCheckIn.perceivedState !== 'otro') {
          nextCheckIn.perceivedStateOther = '';
        }
        const changesPreference =
          checkIn.duration !== undefined ||
          checkIn.voiceVariant !== undefined ||
          checkIn.style !== undefined;
        if (prev.consent.savePreferences && changesPreference) {
          savePreferences({
            duration: nextCheckIn.duration,
            voiceVariant: nextCheckIn.voiceVariant,
            style: nextCheckIn.style as MeditationStyle,
          });
        }
        const next = { ...prev, checkIn: nextCheckIn };
        sessionRef.current = next;
        persistGuestProgressFromSession(next);
        return next;
      });
    },
    [cancelGeneration],
  );

  const updateContextSources = useCallback(
    (sources: ContextSource[]) => {
      cancelGeneration();
      meaningReviewRef.current += 1;
      setDoubtfulTexts([]);
      setSession((prev) => ({ ...prev, contextSources: sources }));
    },
    [cancelGeneration],
  );

  const toggleExcluded = useCallback(
    (field: string) => {
      cancelGeneration();
      setSession((prev) => {
        const next = new Set(prev.summaryExcluded);
        if (next.has(field)) {
          next.delete(field);
        } else {
          next.add(field);
        }
        return { ...prev, summaryExcluded: next };
      });
    },
    [cancelGeneration],
  );

  const setUseAiEngine = useCallback(
    (useAi: boolean) => {
      cancelGeneration();
      setSession((prev) => ({ ...prev, useAiEngine: useAi }));
    },
    [cancelGeneration],
  );

  const generateWithProvider = useCallback(
    async (provider: ScriptProvider, afterGenerate: AppStep = 'review') => {
      if (generationRef.current) return false;
      const observe = productFunnel.capture();
      const prev = sessionRef.current;
      setGenerationError('');
      const safety = scanSessionForDanger(prev);

      if (safety.triggered) {
        setSession((s) => ({
          ...s,
          safetyTriggered: true,
          safetyText: safety.sourceText,
          step: 'safety',
        }));
        return false;
      }

      // Mientras no conteste la pregunta, lo escrito no sale del dispositivo, aunque el modelo
      // ahora tarde o falle. Se le vuelve a mostrar.
      if (prev.useAiEngine && doubtfulRef.current.length > 0) {
        setDoubtfulTexts([...doubtfulRef.current]);
        return false;
      }

      const request = new AbortController();
      generationRef.current = request;
      setIsGenerating(true);
      const generationStarted = performance.now();
      const written = prev.useAiEngine ? personalTexts(prev) : [];
      let withholdText = false;
      if (written.length > 0) {
        let timer: ReturnType<typeof setTimeout> | undefined;
        const answer = await Promise.race([
          findDangerByMeaning(written),
          new Promise<null>((resolve) => {
            timer = setTimeout(resolve, MEANING_WAIT_MS, null);
          }),
        ]);
        clearTimeout(timer);
        if (generationRef.current !== request || request.signal.aborted) return false;
        if (answer !== null && answer.danger !== null) {
          openSafety(answer.danger);
          return false;
        }
        if (answer !== null && askAbout(answer.doubtful)) {
          cancelGeneration();
          return false;
        }
        withholdText = answer === null;
      }
      try {
        const result = await provider.generate({
          checkIn: prev.checkIn,
          excluded: prev.summaryExcluded,
          sessionProcessing: prev.consent.sessionProcessing,
          aiTransmission: prev.consent.aiTransmission,
          contextSources: prev.contextSources,
          variation: finishedPauses(),
          withholdText,
          signal: request.signal,
        });
        // Ni una respuesta ni un error viejos pueden restaurar una sesión borrada
        // o reemplazar una preparación nueva, incluso si el proveedor ignora abort.
        if (generationRef.current !== request || request.signal.aborted) return false;

        const freeTextSources = collectSensitiveSourceTexts(
          prev.checkIn,
          prev.summaryExcluded,
          prev.contextSources,
        );
        const quality = validateScriptQuality(result.script, {
          freeTextSources,
          checkIn: prev.checkIn,
          excluded: prev.summaryExcluded,
        });
        if (!quality.valid) {
          throw new Error('SCRIPT_QUALITY_FAILED');
        }

        observe('script_generated', measureScriptGeneration(generationStarted));
        setSession((s) => {
          const next = {
            ...s,
            script: result.script,
            scriptFallbackUsed: result.fallbackUsed ?? false,
            scriptTextWithheld: result.textWithheld ?? false,
            safetyTriggered: false,
            quickStart: false,
            step: afterGenerate,
          };
          sessionRef.current = next;
          persistGuestProgressFromSession(next);
          return next;
        });
        return true;
      } catch (error) {
        if (generationRef.current !== request || request.signal.aborted) return false;
        if (error instanceof ScriptSafetyPauseError) {
          setSession((s) => ({
            ...s,
            safetyTriggered: true,
            safetyText: '',
            step: 'safety',
          }));
          return false;
        }
        observe('script_error', measureScriptGeneration(generationStarted));
        setGenerationError(GENERATION_ERROR);
        return false;
      } finally {
        if (generationRef.current === request) {
          generationRef.current = null;
          setIsGenerating(false);
        }
      }
    },
    [askAbout, cancelGeneration, openSafety],
  );

  const tryGenerate = useCallback(() => {
    if (generationRef.current) return false;
    const prev = sessionRef.current;
    if (!prev.consent.sessionProcessing) return false;

    // Sólo se puede elegir cuando la app lo ofreció (motor propio o paquete).
    if (prev.useAiEngine) {
      setSession((s) => ({ ...s, step: 'ai-consent' }));
      return true;
    }

    const provider = createLocalProvider();
    void generateWithProvider(provider);
    return true;
  }, [generateWithProvider]);

  /**
   * Atajo de primera visita: omite contexto vacío, resumen, consentimiento IA
   * y la pantalla de revisión (el guion se lee en reproducción). Conserva
   * consentimiento de sesión y la pausa de seguridad.
   *
   * Generación local síncrona en un solo setSession → playback (o safety).
   * Evita el hueco async donde un fallo silencioso + recarga/Volver dejaba
   * la sesión en welcome vía createInitialSession / setStep('welcome').
   */
  const startNow = useCallback(
    (quickStart = false) => {
      cancelGeneration();
      const observe = productFunnel.capture();
      const prev = sessionRef.current;
      // El toque de la portada autoriza sólo esa pausa, sin respuestas personales.
      const sessionProcessing = quickStart || prev.consent.sessionProcessing;
      if (!sessionProcessing) return false;
      if (!isCheckInComplete(prev.checkIn)) return false;

      const nextCheckIn = applyStartNowDefaults(prev.checkIn);
      const safety = scanSessionForDanger({ ...prev, checkIn: nextCheckIn });
      if (safety.triggered) {
        const safetySession = {
          ...prev,
          useAiEngine: false,
          checkIn: nextCheckIn,
          safetyTriggered: true,
          safetyText: safety.sourceText || '',
          autoStartPlayback: false,
          step: 'safety' as const,
        };
        sessionRef.current = safetySession;
        persistGuestProgressFromSession(safetySession);
        setSession(safetySession);
        return false;
      }

      const generationStarted = performance.now();
      try {
        const script = generateScript(nextCheckIn, prev.summaryExcluded, {
          sessionProcessing,
          contextSources: prev.contextSources,
          variation: finishedPauses(),
          engine: 'local',
        });
        const freeTextSources = collectSensitiveSourceTexts(
          nextCheckIn,
          prev.summaryExcluded,
          prev.contextSources,
        );
        const quality = validateScriptQuality(script, {
          freeTextSources,
          checkIn: nextCheckIn,
          excluded: prev.summaryExcluded,
        });
        if (!quality.valid) {
          observe('script_error', measureScriptGeneration(generationStarted));
          setGenerationError(GENERATION_ERROR);
          return false;
        }

        observe('script_generated', measureScriptGeneration(generationStarted));
        // El clic de Empezar ahora es el gesto: reproducción intenta play una vez.
        const playbackSession = {
          ...prev,
          useAiEngine: false,
          checkIn: nextCheckIn,
          script,
          scriptFallbackUsed: false,
          scriptTextWithheld: false,
          safetyTriggered: false,
          safetyText: '',
          autoStartPlayback: true,
          quickStart,
          step: 'playback' as const,
        };
        sessionRef.current = playbackSession;
        persistGuestProgressFromSession(playbackSession);
        setSession(playbackSession);
        return true;
      } catch {
        observe('script_error', measureScriptGeneration(generationStarted));
        setGenerationError(GENERATION_ERROR);
        return false;
      }
    },
    [cancelGeneration],
  );

  /**
   * Empezar en un toque, sólo con opciones cerradas. Descarta cualquier texto personal
   * de una sesión anterior: así el botón puede prometer que no se envía nada tuyo.
   */
  const startQuick = useCallback(
    (fields: CollectionCheckInFields) => {
      const prev = sessionRef.current;
      // Lo escrito se revisa antes de descartarlo: borrarlo no borra el pedido de ayuda.
      const safety = scanSessionForDanger(prev);
      if (safety.triggered) {
        cancelGeneration();
        const safetySession: SessionState = {
          ...prev,
          safetyTriggered: true,
          safetyText: safety.sourceText,
          autoStartPlayback: false,
          quickStart: false,
          step: 'safety',
        };
        sessionRef.current = safetySession;
        persistGuestProgressFromSession(safetySession);
        setSession(safetySession);
        return false;
      }
      sessionRef.current = {
        ...prev,
        checkIn: {
          ...createBlankCheckIn(),
          ...fields,
          voiceVariant: prev.checkIn.voiceVariant,
        },
        contextSources: createManualDiarySources(),
        summaryExcluded: new Set(),
      };
      setSession(sessionRef.current);
      const started = startNow(true);
      const texts = personalTexts(prev);
      if (texts.length > 0) void reviewByMeaning(texts);
      return started;
    },
    [startNow, cancelGeneration, reviewByMeaning],
  );

  const clearAutoStartPlayback = useCallback(() => {
    setSession((prev) => {
      if (!prev.autoStartPlayback) return prev;
      const next = { ...prev, autoStartPlayback: false };
      sessionRef.current = next;
      return next;
    });
  }, []);

  const confirmAiGenerate = useCallback(() => {
    if (generationRef.current) return false;
    const prev = sessionRef.current;
    if (!prev.consent.sessionProcessing || !prev.consent.aiTransmission) {
      return false;
    }
    const provider = createAiProvider();
    void generateWithProvider(provider);
    return true;
  }, [generateWithProvider]);

  const deleteSession = useCallback(() => {
    cancelGeneration();
    productFunnel.setConsent(false);
    anonymousCounter.setConsent(false);
    cancelActiveSpeech();
    clearPreferences();
    clearGuestProgress();
    clearReturnVisits();
    meaningReviewRef.current += 1;
    setDoubtfulTexts([]);
    setViolenceText(null);
    answeredNoRef.current.clear();
    const empty = { ...clearSession(), step: 'deleted' as const };
    sessionRef.current = empty;
    setSession(empty);
  }, [cancelGeneration]);

  const resetToWelcome = useCallback(() => {
    cancelGeneration();
    cancelActiveSpeech();
    productFunnel.finishRun();
    // Nueva corrida: limpia check-in sensible vía createBlank en clear path,
    // pero createInitialSession rehidrata progreso invitado seguro (conteo / prefs).
    // Una revisión pendiente sigue valiendo: terminar la pausa no borra el pedido de ayuda.
    const empty = createInitialSession();
    // Forzar welcome tras feedback; conservar conteo en storage.
    const next = { ...empty, step: 'welcome' as const };
    sessionRef.current = next;
    persistGuestProgressFromSession(next);
    setSession(next);
  }, [cancelGeneration]);

  const setRating = useCallback((rating: number) => {
    productFunnel.record('feedback_given');
    setSession((prev) => ({ ...prev, rating }));
  }, []);

  const setSelectedPrice = useCallback((price: string) => {
    setSession((prev) => ({ ...prev, selectedPrice: price }));
  }, []);

  const setWouldRepeat = useCallback((value: boolean) => {
    productFunnel.record('feedback_given');
    setSession((prev) => ({ ...prev, wouldRepeat: value }));
  }, []);

  return {
    session,
    isGenerating,
    generationError,
    safetySeen: safetySeen.current,
    hasSafetyQuestion: doubtfulTexts.length > 0 && STEPS_ASKING.has(session.step),
    doubtfulTexts,
    answerSafetyQuestion,
    isViolenceFirst:
      session.step === 'safety' &&
      violenceComesFirst(
        session.safetyText,
        personalTexts(session),
        violenceText !== null && violenceText === session.safetyText,
      ),
    canOfferGift: freshVisit && !safetySeen.current,
    setStep,
    updateConsent,
    updateCheckIn,
    updateContextSources,
    toggleExcluded,
    tryGenerate,
    startNow,
    startQuick,
    clearAutoStartPlayback,
    confirmAiGenerate,
    setUseAiEngine,
    deleteSession,
    resetToWelcome,
    setRating,
    setSelectedPrice,
    setWouldRepeat,
    isConsentValid: isConsentValid(session.consent),
    isCheckInComplete: isCheckInComplete(session.checkIn),
    isSessionEmpty: isSessionEmpty(session),
  };
}

export type SessionApi = ReturnType<typeof useSession>;
