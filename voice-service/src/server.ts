import {
  createServer,
  type IncomingMessage,
  type Server,
  type ServerResponse,
} from 'node:http';
import type { VoiceServiceConfig } from './config.js';
import { bearerToken, issueAccessToken, verifyAccessToken } from './access.js';
import { guestSubject, guestsEnabled } from './guest-access.js';
import { DailyCharBudget } from './budget.js';
import { applyCors } from './cors.js';
import { jsonError, validateText } from './limits.js';
import { readRecordedPhrase } from './phrases.js';
import { synthesizeWav, TtsError } from './piper.js';
import { InMemoryTtsRateLimiter, resolveClientId } from './rate-limit.js';
import {
  HeygenError,
  LEONARDO_DELIVERY_SPEED,
  LEONARDO_VOICE_ID,
  leonardoGenerationVerified,
  synthesizeLeonardoAudio,
  type HeygenFetch,
} from './heygen.js';

const MAX_BODY_BYTES = 16 * 1024;
/**
 * Una frase grabada sólo lee un archivo, y una meditación larga pide decenas
 * seguidas. El límite estricto queda para lo que se genera o se paga.
 */
const MAX_REQUESTS_PER_MINUTE = 300;

function sendJson(res: ServerResponse, status: number, body: unknown): void {
  const payload = JSON.stringify(body);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(payload),
  });
  res.end(payload);
}

function rejectBusy(res: ServerResponse, retryAfterSeconds: number): void {
  res.setHeader('Retry-After', String(retryAfterSeconds));
  sendJson(
    res,
    429,
    jsonError('rate_limited', 'Demasiadas solicitudes. Intentá nuevamente en breve.'),
  );
}

async function readJsonBody(req: IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = [];
  let total = 0;
  for await (const chunk of req) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    total += buf.length;
    if (total > MAX_BODY_BYTES) {
      throw new TtsError('Cuerpo demasiado grande.', 'body_too_large');
    }
    chunks.push(buf);
  }
  const raw = Buffer.concat(chunks).toString('utf8').trim();
  if (!raw) {
    throw new TtsError('Cuerpo vacío.', 'empty_body');
  }
  try {
    return JSON.parse(raw) as unknown;
  } catch {
    throw new TtsError('JSON inválido.', 'invalid_json');
  }
}

export function createVoiceServer(
  config: VoiceServiceConfig,
  dependencies: { heygenFetch?: HeygenFetch } = {},
): Server {
  const ttsRateLimiter = new InMemoryTtsRateLimiter(config.ttsRateLimitPerMinute);
  // A global ceiling also bounds paid requests when a proxy address is shared.
  // Do not trust arbitrary forwarded headers for the paid integration.
  const leonardoRateLimiter = new InMemoryTtsRateLimiter(
    Math.min(config.ttsRateLimitPerMinute, 30),
  );
  const requestLimiter = new InMemoryTtsRateLimiter(MAX_REQUESTS_PER_MINUTE);
  const leonardoBudget = new DailyCharBudget(
    config.leonardoDailyCharBudget,
    config.leonardoBudgetFile,
    Date.now,
    config.leonardoPackReservedChars,
  );
  return createServer((req, res) => {
    void handleRequest(
      req,
      res,
      config,
      requestLimiter,
      ttsRateLimiter,
      leonardoRateLimiter,
      leonardoBudget,
      dependencies,
    );
  });
}

async function handleRequest(
  req: IncomingMessage,
  res: ServerResponse,
  config: VoiceServiceConfig,
  requestLimiter: InMemoryTtsRateLimiter,
  ttsRateLimiter: InMemoryTtsRateLimiter,
  leonardoRateLimiter: InMemoryTtsRateLimiter,
  leonardoBudget: DailyCharBudget,
  dependencies: { heygenFetch?: HeygenFetch },
): Promise<void> {
  try {
    const corsOk = applyCors(req, res, config);
    if (!corsOk) {
      sendJson(res, 403, jsonError('cors_denied', 'Origen no permitido.'));
      return;
    }

    if (req.method === 'OPTIONS') {
      res.writeHead(204);
      res.end();
      return;
    }

    const url = new URL(req.url ?? '/', `http://${req.headers.host ?? 'localhost'}`);

    if (req.method === 'GET' && url.pathname === '/health') {
      sendJson(res, 200, {
        ok: true,
        backend: config.backend,
        maxTextChars: config.maxTextChars,
      });
      return;
    }

    if (req.method === 'GET' && url.pathname === '/v1/leonardo/capabilities') {
      res.setHeader('Cache-Control', 'no-store');
      sendJson(res, 200, {
        provider: 'heygen',
        voiceId: LEONARDO_VOICE_ID,
        deliverySpeed: LEONARDO_DELIVERY_SPEED,
        generationVerified: leonardoGenerationVerified(config),
        guestAccess: {
          enabled: guestsEnabled(config),
          dailyCharLimit: config.leonardoGuestDailyCharBudget,
        },
      });
      return;
    }

    if (req.method === 'POST' && url.pathname === '/v1/leonardo/guest-token') {
      res.setHeader('Cache-Control', 'no-store');
      if (!leonardoGenerationVerified(config) || !guestsEnabled(config)) {
        sendJson(
          res,
          503,
          jsonError('guests_disabled', 'El acceso invitado no está disponible.'),
        );
        return;
      }
      if (req.headers['x-pausa-voice-consent'] !== 'session') {
        sendJson(
          res,
          403,
          jsonError('consent_required', 'Necesitamos permiso para preparar esta voz.'),
        );
        return;
      }
      const subject = guestSubject(req, config);
      if (!subject) {
        sendJson(
          res,
          403,
          jsonError('guest_connection_required', 'No pudimos verificar tu conexión.'),
        );
        return;
      }
      // La app pide un permiso por frase y un guion de 10 minutos tiene más de 30. El
      // permiso no genera nada: el gasto lo limitan el presupuesto y las frases nuevas.
      const rate = requestLimiter.check(`guest-token:${subject}`);
      if (!rate.ok) {
        res.setHeader('Retry-After', String(rate.retryAfterSeconds));
        sendJson(res, 429, jsonError('rate_limited', 'Probá más tarde.'));
        return;
      }
      sendJson(res, 200, {
        token: issueAccessToken(subject, config.leonardoAccessSecret!),
        remainingChars: leonardoBudget.availableChars({
          subject,
          maxChars: config.leonardoGuestDailyCharBudget,
        }),
        dailyCharLimit: config.leonardoGuestDailyCharBudget,
      });
      return;
    }

    if (req.method === 'POST' && url.pathname === '/v1/leonardo/tts') {
      if (!leonardoGenerationVerified(config)) {
        throw new HeygenError('leonardo_disabled', 503);
      }
      if (req.headers['x-pausa-voice-consent'] !== 'session') {
        sendJson(
          res,
          403,
          jsonError('consent_required', 'Necesitamos permiso para preparar esta voz.'),
        );
        return;
      }
      const tokenSubject = verifyAccessToken(
        bearerToken(req.headers.authorization),
        config.leonardoAccessSecret,
      );
      const isGuest = tokenSubject?.startsWith('guest_') ?? false;
      // Un invitado puede cambiar de dirección entre el permiso y el pedido. Siempre
      // cuenta la conexión de este pedido, igual que si pidiera otro permiso: un
      // permiso ajeno no gasta el cupo de quien lo pidió ni suma cupo propio.
      const subject = isGuest ? guestSubject(req, config) : tokenSubject;
      if (!subject) {
        res.setHeader('WWW-Authenticate', 'Bearer');
        sendJson(
          res,
          401,
          jsonError('auth_required', 'Ingresá a tu cuenta para usar esta voz.'),
        );
        return;
      }
      const requests = requestLimiter.check(`leonardo:${subject}`);
      if (!requests.ok) {
        rejectBusy(res, requests.retryAfterSeconds);
        return;
      }
      if (
        req.headers['content-type']?.split(';')[0].trim().toLowerCase() !==
        'application/json'
      ) {
        sendJson(
          res,
          415,
          jsonError('invalid_content_type', 'Se espera un guion en formato JSON.'),
        );
        return;
      }
      const body = await readJsonBody(req);
      const fields =
        body && typeof body === 'object' && !Array.isArray(body)
          ? (body as Record<string, unknown>)
          : null;
      if (
        !fields ||
        fields.voiceId !== LEONARDO_VOICE_ID ||
        fields.deliverySpeed !== LEONARDO_DELIVERY_SPEED ||
        Object.keys(fields).some(
          (key) => !['text', 'voiceId', 'deliverySpeed'].includes(key),
        )
      ) {
        sendJson(
          res,
          400,
          jsonError(
            'voice_identity_mismatch',
            'La solicitud no corresponde a la voz elegida.',
          ),
        );
        return;
      }
      const validated = validateText(fields.text, Math.min(config.maxTextChars, 800));
      if (!validated.ok) {
        sendJson(res, 400, validated.body);
        return;
      }
      const recorded = await readRecordedPhrase(
        config.phrasesDir,
        'leonardo',
        validated.text,
      );
      if (recorded) {
        res.writeHead(200, {
          'Content-Type': 'audio/mpeg',
          'Content-Length': recorded.length,
          'Cache-Control': 'no-store',
          'X-Content-Type-Options': 'nosniff',
          'X-Pausa-Voice-Provider': 'heygen',
          'X-Pausa-Voice-Id': LEONARDO_VOICE_ID,
          'X-Pausa-Voice-Speed': String(LEONARDO_DELIVERY_SPEED),
          'X-Pausa-Voice-Source': 'recorded',
        });
        res.end(recorded);
        return;
      }
      const subjectLimit = leonardoRateLimiter.check(`subject:${subject}`);
      const clientLimit = subjectLimit.ok
        ? leonardoRateLimiter.check(`client:${req.socket.remoteAddress ?? 'unknown'}`)
        : subjectLimit;
      const globalLimit = clientLimit.ok
        ? leonardoRateLimiter.check('global')
        : clientLimit;
      if (!globalLimit.ok) {
        rejectBusy(res, globalLimit.retryAfterSeconds);
        return;
      }
      const guest = isGuest
        ? { subject, maxChars: config.leonardoGuestDailyCharBudget }
        : undefined;
      // Sólo la API de cuentas firma estos dos, y «pack_» sólo para un paquete pago.
      const pack = subject.startsWith('pack_')
        ? { subject, maxChars: config.leonardoPackDailyCharBudget }
        : subject.startsWith('gift_')
          ? { subject, maxChars: config.leonardoGiftDailyCharBudget }
          : undefined;
      const budget = leonardoBudget.reserve(validated.text.length, guest, pack);
      if (!budget.ok) {
        res.setHeader('Retry-After', String(budget.retryAfterSeconds));
        sendJson(
          res,
          429,
          jsonError(
            budget.code ?? 'budget_exhausted',
            budget.code === 'guest_limit_reached'
              ? 'Llegaste al límite de voz para invitados de hoy. Elegí otra voz o volvé mañana.'
              : 'La voz de Leonardo alcanzó su límite de hoy. Probá con otra voz o volvé mañana.',
          ),
        );
        return;
      }
      const controller = new AbortController();
      const cancel = () => controller.abort();
      const cancelOnClose = () => {
        if (!res.writableEnded) cancel();
      };
      req.once('aborted', cancel);
      res.once('close', cancelOnClose);
      try {
        const audio = await synthesizeLeonardoAudio(validated.text, config, {
          signal: controller.signal,
          fetch: dependencies.heygenFetch,
        });
        if (res.destroyed) return;
        res.writeHead(200, {
          'Content-Type': audio.contentType,
          'Content-Length': audio.bytes.length,
          'Cache-Control': 'no-store',
          'X-Content-Type-Options': 'nosniff',
          'X-Pausa-Voice-Provider': 'heygen',
          'X-Pausa-Voice-Id': LEONARDO_VOICE_ID,
          'X-Pausa-Voice-Speed': String(LEONARDO_DELIVERY_SPEED),
          // Con esto la app sabe, antes de empezar, si alcanza para la pausa entera.
          'X-Pausa-Voice-Remaining': String(leonardoBudget.availableChars(guest, pack)),
        });
        res.end(audio.bytes);
      } finally {
        req.off('aborted', cancel);
        res.off('close', cancelOnClose);
      }
      return;
    }

    if (req.method === 'POST' && url.pathname === '/v1/tts') {
      const clientId = resolveClientId(req);
      const requests = requestLimiter.check(`tts:${clientId}`);
      if (!requests.ok) {
        rejectBusy(res, requests.retryAfterSeconds);
        return;
      }

      const body = await readJsonBody(req);
      const textField =
        body && typeof body === 'object' && 'text' in body
          ? (body as { text: unknown }).text
          : undefined;
      const validated = validateText(textField, config.maxTextChars);
      if (!validated.ok) {
        sendJson(res, 400, validated.body);
        return;
      }

      const recorded = await readRecordedPhrase(
        config.phrasesDir,
        'es-AR',
        validated.text,
      );
      if (!recorded) {
        const rateLimit = ttsRateLimiter.check(clientId);
        if (!rateLimit.ok) {
          rejectBusy(res, rateLimit.retryAfterSeconds);
          return;
        }
      }
      const wav = recorded ?? (await synthesizeWav(validated.text, config));
      res.writeHead(200, {
        'Content-Type': 'audio/wav',
        'Content-Length': wav.length,
        'Cache-Control': 'no-store',
        'X-Pausa-Voice-Source': recorded ? 'recorded' : 'live',
      });
      res.end(wav);
      return;
    }

    sendJson(res, 404, jsonError('not_found', 'Ruta no encontrada.'));
  } catch (err) {
    if (res.destroyed) return;
    if (err instanceof HeygenError) {
      sendJson(res, err.httpStatus, jsonError(err.code, err.message));
      return;
    }
    if (err instanceof TtsError) {
      const status =
        err.code === 'body_too_large'
          ? 413
          : err.code === 'model_missing' || err.code === 'piper_spawn_failed'
            ? 503
            : 400;
      sendJson(res, status, jsonError(err.code, err.message));
      return;
    }
    sendJson(res, 500, jsonError('internal_error', 'Error interno'));
  }
}
