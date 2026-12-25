export interface VoiceServiceConfig {
  port: number;
  /** Opt-in server-only HeyGen integration. Never export these to Vite. */
  leonardoEnabled: boolean;
  leonardoGenerationVerified: boolean;
  heygenApiKey?: string;
  /** HMAC secret shared with the account API that issues short-lived access tokens. */
  leonardoAccessSecret?: string;
  /** Global paid-character ceiling per UTC day; 0 keeps generation disabled. */
  leonardoDailyCharBudget: number;
  /** Part of that ceiling that only buyers of a pack can use. */
  leonardoPackReservedChars: number;
  /** Daily ceiling for each paid pack and each gift. Unset: no generated voice for them. */
  leonardoPackDailyCharBudget: number;
  leonardoGiftDailyCharBudget: number;
  /** Optional persistent counter path (e.g. on a volume) so restarts do not reset it. */
  leonardoBudgetFile?: string;
  /** Explicit opt-in; guests share the existing global paid budget. */
  leonardoGuestsEnabled: boolean;
  leonardoGuestDailyCharBudget: number;
  /** Only the deployed Fly HTTP proxy supplies a trusted Fly-Client-IP. */
  leonardoTrustFlyProxy: boolean;
  allowedOrigins: string[];
  requireOrigin: boolean;
  backend: 'mock' | 'piper';
  piperBin: string;
  modelPath: string;
  configPath: string;
  maxTextChars: number;
  ttsRateLimitPerMinute: number;
  /** Carpeta con las frases fijas ya grabadas; vacía, todo se genera al momento. */
  phrasesDir?: string;
  /**
   * Multiplicador Piper length_scale (>1 = más lento). Alineado con
   * SERENE_CADENCE_SCALE del cliente (1.6) para guiadas calmadas.
   */
  lengthScale: number;
}

function parseOrigins(raw: string | undefined): string[] {
  if (!raw || !raw.trim()) return [];
  return raw
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
}

function parseBoolean(raw: string | undefined, fallback: boolean): boolean {
  if (!raw) return fallback;
  const normalized = raw.trim().toLowerCase();
  if (['1', 'true', 'yes', 'on'].includes(normalized)) return true;
  if (['0', 'false', 'no', 'off'].includes(normalized)) return false;
  return fallback;
}

function parseNonNegativeInt(raw: string | undefined): number {
  const value = Number.parseInt(raw ?? '0', 10);
  return Number.isFinite(value) && value > 0 ? value : 0;
}

/** Cadencia serena por defecto (mismo factor que Piper local en el cliente). */
export const DEFAULT_ARGENTINE_LENGTH_SCALE = 1.6;

export function loadConfig(env: NodeJS.ProcessEnv = process.env): VoiceServiceConfig {
  const backendRaw = (env.ARG_TTS_BACKEND ?? 'piper').toLowerCase();
  const backend = backendRaw === 'mock' ? 'mock' : 'piper';
  const maxTextChars = Number.parseInt(env.ARG_MAX_TEXT_CHARS ?? '800', 10);
  const ttsRateLimitPerMinute = Number.parseInt(
    env.ARG_TTS_RATE_LIMIT_PER_MINUTE ?? '30',
    10,
  );
  const lengthScaleRaw = Number.parseFloat(
    env.ARG_TTS_LENGTH_SCALE ?? String(DEFAULT_ARGENTINE_LENGTH_SCALE),
  );
  const lengthScale =
    Number.isFinite(lengthScaleRaw) && lengthScaleRaw >= 0.5 && lengthScaleRaw <= 3
      ? lengthScaleRaw
      : DEFAULT_ARGENTINE_LENGTH_SCALE;

  return {
    leonardoEnabled: parseBoolean(env.LEONARDO_TTS_ENABLED, false),
    leonardoGenerationVerified: parseBoolean(env.LEONARDO_GENERATION_VERIFIED, false),
    heygenApiKey: env.HEYGEN_API_KEY,
    leonardoAccessSecret: env.LEONARDO_ACCESS_SECRET,
    leonardoDailyCharBudget: parseNonNegativeInt(env.LEONARDO_DAILY_CHAR_BUDGET),
    leonardoPackReservedChars: parseNonNegativeInt(env.LEONARDO_PACK_RESERVED_CHARS),
    leonardoPackDailyCharBudget: parseNonNegativeInt(
      env.LEONARDO_PACK_DAILY_CHAR_BUDGET,
    ),
    leonardoGiftDailyCharBudget: parseNonNegativeInt(
      env.LEONARDO_GIFT_DAILY_CHAR_BUDGET,
    ),
    leonardoBudgetFile: env.LEONARDO_BUDGET_FILE?.trim() || undefined,
    leonardoGuestsEnabled: parseBoolean(env.LEONARDO_GUESTS_ENABLED, false),
    leonardoGuestDailyCharBudget: Math.min(
      parseNonNegativeInt(env.LEONARDO_GUEST_DAILY_CHAR_BUDGET),
      1200,
    ),
    leonardoTrustFlyProxy: env.FLY_APP_NAME === 'pausa-mia-voz-ar',
    port: Number.parseInt(env.PORT ?? '8787', 10) || 8787,
    allowedOrigins: parseOrigins(env.ARG_ALLOWED_ORIGINS),
    requireOrigin: parseBoolean(env.ARG_REQUIRE_ORIGIN, false),
    backend,
    piperBin: env.PIPER_BIN ?? 'piper',
    modelPath: env.PIPER_MODEL_PATH ?? './models/es_AR-daniela-high.onnx',
    configPath: env.PIPER_CONFIG_PATH ?? './models/es_AR-daniela-high.onnx.json',
    maxTextChars:
      Number.isFinite(maxTextChars) && maxTextChars > 0 ? maxTextChars : 800,
    ttsRateLimitPerMinute:
      Number.isFinite(ttsRateLimitPerMinute) && ttsRateLimitPerMinute > 0
        ? ttsRateLimitPerMinute
        : 30,
    phrasesDir: env.VOICE_PHRASES_DIR?.trim() || undefined,
    lengthScale,
  };
}
