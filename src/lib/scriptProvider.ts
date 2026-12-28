import type {
  CheckInData,
  ContextSource,
  GeneratedScript,
  ScriptEngineType,
} from '../types';
import {
  buildAiTransmissionPayload,
  serializeAiTransmissionPayload,
  withoutWrittenText,
} from './aiTransmissionPayload';
import {
  ConsentRequiredError,
  generateScript,
  validateScriptQuality,
} from './scriptEngine';
import { collectSensitiveSourceTexts } from './sensitiveOverlap';
import { scanTextForDanger } from './safetyDetector';
import {
  clearPackVoice,
  finishPackUse,
  markPackDelivery,
  reportPackRejection,
  getPackCode,
  packRequestHeaders,
  packsEnabled,
  activatePackVoice,
} from './pack';
import { buildAccountApiUrl } from './accountApiUrl';
import { getPracticeConflicts } from './practiceCoherence';

export class AiTransmissionConsentError extends Error {
  constructor() {
    super('Se requiere consentimiento de transmisión a IA activo.');
    this.name = 'AiTransmissionConsentError';
  }
}

/** El servidor vio señales de peligro: se abre la ayuda, nunca otro guion. */
export class ScriptSafetyPauseError extends Error {
  constructor() {
    super('SAFETY_PAUSE');
    this.name = 'ScriptSafetyPauseError';
  }
}

export interface ScriptGenerationContext {
  checkIn: CheckInData;
  excluded: Set<string>;
  sessionProcessing: boolean;
  aiTransmission: boolean;
  contextSources: ContextSource[];
  /** Pausas ya terminadas, para que el motor local no repita el mismo guion. */
  variation?: number;
  /** La revisión de crisis no terminó: a la IA van sólo las opciones, sin texto propio. */
  withholdText?: boolean;
  signal?: AbortSignal;
}

/** 3 s más que el tope del servidor (`totalTimeoutMs` en server/aiScript.mjs). */
export const aiWaitMs = (duration: number) => (duration >= 10 ? 45000 : 30000);

function checkCancellation(signal?: AbortSignal): void {
  if (signal?.aborted) throw new DOMException('Preparation cancelled', 'AbortError');
}

export interface ScriptProviderResult {
  script: GeneratedScript;
  engine: ScriptEngineType;
  fallbackUsed?: boolean;
  /** La IA escribió sin leer lo que la persona contó. */
  textWithheld?: boolean;
}

export interface ScriptProvider {
  readonly name: string;
  readonly engine: ScriptEngineType;
  isAvailable(): Promise<boolean>;
  generate(context: ScriptGenerationContext): Promise<ScriptProviderResult>;
}

export class LocalScriptProvider implements ScriptProvider {
  readonly name = 'Motor local por reglas';
  readonly engine: ScriptEngineType = 'local';

  async isAvailable(): Promise<boolean> {
    return true;
  }

  async generate(context: ScriptGenerationContext): Promise<ScriptProviderResult> {
    checkCancellation(context.signal);
    const script = generateScript(context.checkIn, context.excluded, {
      sessionProcessing: context.sessionProcessing,
      contextSources: context.contextSources,
      variation: context.variation,
      engine: 'local',
    });
    return { script, engine: 'local' };
  }
}

export class AiScriptProvider implements ScriptProvider {
  readonly name = 'Motor IA (servidor local)';
  readonly engine: ScriptEngineType = 'ai';
  private readonly apiUrl: string;

  constructor(
    apiUrl = '/api/generate-script',
    private readonly packCode: string | null = null,
  ) {
    this.apiUrl = apiUrl;
  }

  async isAvailable(): Promise<boolean> {
    try {
      const res = await fetch('/api/health', { signal: AbortSignal.timeout(2000) });
      if (!res.ok) return false;
      const data = (await res.json()) as {
        aiEnabled?: boolean;
        aiProvider?: string;
      };
      // El permiso y la política nombran a Anthropic: con otro proveedor no se ofrece.
      return data.aiEnabled === true && data.aiProvider === 'anthropic';
    } catch {
      return false;
    }
  }

  async generate(context: ScriptGenerationContext): Promise<ScriptProviderResult> {
    checkCancellation(context.signal);
    if (!context.sessionProcessing) {
      throw new ConsentRequiredError();
    }
    if (!context.aiTransmission) {
      throw new AiTransmissionConsentError();
    }
    const conflicts = getPracticeConflicts(context.checkIn, context.excluded);
    if (conflicts.length) throw new Error(conflicts.join(' '));

    // Sin saber qué evitar, la IA escribiría guiones que después habría que descartar.
    if (
      context.withholdText &&
      !context.excluded.has('avoidTopics') &&
      context.checkIn.avoidTopics.trim()
    ) {
      clearPackVoice();
      const result = await new LocalScriptProvider().generate(context);
      return { ...result, fallbackUsed: true };
    }

    const consent = {
      sessionProcessing: true,
      aiTransmission: true,
      savePreferences: false,
    };
    const payload = context.withholdText
      ? buildAiTransmissionPayload(
          withoutWrittenText(context.checkIn),
          context.excluded,
          [],
          consent,
        )
      : buildAiTransmissionPayload(
          context.checkIn,
          context.excluded,
          context.contextSources,
          consent,
        );
    if (!payload) {
      throw new AiTransmissionConsentError();
    }

    const request = new AbortController();
    const cancel = () => request.abort();
    context.signal?.addEventListener('abort', cancel, { once: true });
    const timeout = setTimeout(cancel, aiWaitMs(payload.operational.duration));
    let discarded = false;
    try {
      const send = () =>
        fetch(this.apiUrl, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...(this.packCode ? packRequestHeaders(this.packCode) : {}),
          },
          body: serializeAiTransmissionPayload(payload),
          signal: request.signal,
        });
      const conflict = async (response: Response) => {
        if (response.status !== 409) return null;
        const body = (await response.json().catch(() => null)) as {
          error?: string;
        } | null;
        return body?.error ?? null;
      };

      let res = await send();
      let reason = await conflict(res);
      if (this.packCode && reason === 'PACK_USE_SPENT') {
        // Esa pausa ya se repitió todo lo posible: se usa otra, una sola vez.
        finishPackUse();
        res = await send();
        reason = await conflict(res);
      }
      if (reason === 'SAFETY_PAUSE') throw new ScriptSafetyPauseError();
      if (!res.ok) throw new Error(`AI server error: ${res.status}`);

      const data = (await res.json()) as { script: GeneratedScript };
      checkCancellation(context.signal);
      discarded = true;
      const safety = scanTextForDanger(data.script.fullText);
      if (safety.triggered) {
        throw new Error('AI response triggered safety filter');
      }

      const freeTextSources = collectSensitiveSourceTexts(
        context.checkIn,
        context.excluded,
        context.contextSources,
      );
      const quality = validateScriptQuality(data.script, {
        freeTextSources,
        checkIn: context.checkIn,
        excluded: context.excluded,
      });
      if (!quality.valid) {
        throw new Error('AI_RESPONSE_QUALITY_FAILED');
      }

      discarded = false;
      if (this.packCode) {
        markPackDelivery();
        activatePackVoice(this.packCode);
      }
      return {
        script: { ...data.script, engine: 'ai' },
        engine: 'ai',
        textWithheld: context.withholdText ?? false,
      };
    } catch (error) {
      // Retirar permiso o salir cancela; un fallo de red sí conserva el fallback.
      checkCancellation(context.signal);
      if (error instanceof ScriptSafetyPauseError) throw error;
      clearPackVoice();
      // Se espera: un reintento inmediato no tiene que encontrar la pausa gastada.
      if (this.packCode && discarded) await reportPackRejection(this.packCode);
      const local = new LocalScriptProvider();
      const result = await local.generate(context);
      return { ...result, fallbackUsed: true };
    } finally {
      clearTimeout(timeout);
      context.signal?.removeEventListener('abort', cancel);
    }
  }
}

export function createLocalProvider(): ScriptProvider {
  return new LocalScriptProvider();
}

export function createAiProvider(): ScriptProvider {
  const code = packsEnabled() ? getPackCode() : null;
  return code
    ? new AiScriptProvider(buildAccountApiUrl('/api/generate-script'), code)
    : new AiScriptProvider();
}
