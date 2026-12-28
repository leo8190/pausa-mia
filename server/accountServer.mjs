import { randomBytes } from 'node:crypto';
import { URL } from 'node:url';
import {
  ALLOWED_ORIGINS,
  createAiServerHandler,
  getCorsAllowOrigin,
  readBodyLimited,
} from './core.mjs';
import {
  buildSessionCookie,
  buildSessionCookieClear,
  createLoginSecretHash,
  createSessionToken,
  getSessionCookieName,
  getSessionExpirationDate,
  hashSessionToken,
  parseCookieHeader,
  verifyLoginSecret,
} from './accountAuth.mjs';
import {
  ConnectorNotConfiguredError,
  getConnector,
  SUPPORTED_CONNECTOR_PROVIDERS,
} from './connectors.mjs';
import { createGoogleOAuthService } from './googleOAuth.mjs';
import {
  isVoiceAccessConfigured,
  issueVoiceAccessToken,
  issueGuestVoiceAccessToken,
  issuePackVoiceAccessToken,
} from './voiceAccess.mjs';
import { PACK_CREDITS, PackError } from './packs.mjs';
import { revokeGoogleAccountsBeforeDeletion } from './accountDeletion.mjs';
import {
  hashVisitorId,
  isValidProductEvent,
  isValidVisitorId,
  isVisitPath,
  isVisitorsCountPath,
} from './visitors.mjs';
import {
  hashFunnelRunId,
  isFunnelEventPath,
  isFunnelRevokePath,
  validateFunnelEvent,
  validateFunnelRevoke,
} from './funnel.mjs';

const VALID_LOCALES = new Set(['es-AR', 'es-neutro']);

function nowIso() {
  return new Date().toISOString();
}

function isSessionActive(session) {
  if (!session || session.revokedAt) return false;
  return session.expiresAt > nowIso();
}

function setCorsHeaders(req, res, allowedOrigins, credentials = true) {
  const origin = req.headers.origin;
  const allowedOrigin = getCorsAllowOrigin(origin, allowedOrigins, credentials);
  if (allowedOrigin) {
    res.setHeader('Access-Control-Allow-Origin', allowedOrigin);
    res.setHeader('Vary', 'Origin');
    if (credentials) {
      res.setHeader('Access-Control-Allow-Credentials', 'true');
    }
  }
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, DELETE, OPTIONS');
  res.setHeader(
    'Access-Control-Allow-Headers',
    'Content-Type, X-Pausa-Pack, X-Pausa-Use',
  );
}

function sendJson(res, status, body, cookie = null) {
  if (cookie) {
    res.setHeader('Set-Cookie', cookie);
  }
  res.writeHead(status, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify(body));
}

function sendNoContent(res) {
  res.writeHead(204);
  res.end();
}

function sendError(res, status, code, cookie = null, details = undefined) {
  const payload = details ? { error: code, details } : { error: code };
  sendJson(res, status, payload, cookie);
}

function toPublicUser(user) {
  return {
    id: user.id,
    createdAt: user.createdAt,
    displayName: user.displayName,
    locale: user.locale,
    status: user.status,
  };
}

async function readJsonBody(req) {
  const raw = await readBodyLimited(req);
  let body;
  try {
    body = JSON.parse(raw || '{}');
  } catch {
    throw new Error('BODY_INVALID');
  }
  if (body === null || typeof body !== 'object') throw new Error('BODY_INVALID');
  return body;
}

async function requireAuthContext(req, store, sessionPepper) {
  const cookies = parseCookieHeader(req.headers.cookie);
  const sessionToken = cookies[getSessionCookieName()];
  if (!sessionToken) return { ok: false, reason: 'missing' };

  const tokenHash = hashSessionToken(sessionToken, sessionPepper);
  const session = store.getSessionByTokenHash(tokenHash);
  if (!isSessionActive(session)) return { ok: false, reason: 'invalid', tokenHash };

  const user = store.findActiveUserById(session.userId);
  if (!user) return { ok: false, reason: 'missing-user', tokenHash };

  return { ok: true, tokenHash, session, user };
}

function normalizeScopes(scopes) {
  if (!Array.isArray(scopes)) return [];
  return scopes
    .filter((scope) => typeof scope === 'string')
    .map((scope) => scope.trim())
    .filter((scope) => scope.length > 0)
    .slice(0, 20);
}

function getConfiguredScopesFromConsents(store, userId, provider) {
  const activeConsents = store.listActiveConsents(userId, provider);
  const mergedScopes = activeConsents.flatMap((consent) =>
    Array.isArray(consent.scopes) ? consent.scopes : [],
  );
  return [...new Set(normalizeScopes(mergedScopes))];
}

function sendPackError(res, error) {
  if (error instanceof PackError) sendError(res, error.status, error.message);
  else if (error instanceof Error && error.message === 'BODY_INVALID')
    sendError(res, 400, 'BODY_INVALID');
  else if (error instanceof Error && error.message === 'BODY_TOO_LARGE')
    sendError(res, 413, 'BODY_TOO_LARGE');
  else {
    // Sólo el código de error: nunca el token ni los datos del pago.
    console.error('[packs] falló el pedido');
    sendError(res, 502, 'PACK_UNAVAILABLE');
  }
}

async function handlePackRequest(req, res, pathname, packs, allowedOrigins, clientIp) {
  const origin = req.headers.origin;
  setCorsHeaders(req, res, allowedOrigins, false);
  res.setHeader('Cache-Control', 'no-store');
  if (!getCorsAllowOrigin(origin, allowedOrigins, false)) {
    sendError(res, 403, 'ORIGIN_NOT_ALLOWED');
    return;
  }
  if (req.method === 'OPTIONS') {
    sendNoContent(res);
    return;
  }
  const available = Boolean(packs?.sellsTo(origin));
  if (req.method === 'GET' && pathname === '/api/pack/offer') {
    sendJson(
      res,
      200,
      available
        ? {
            enabled: true,
            sales: packs.selling(),
            priceArs: packs.priceArs,
            credits: PACK_CREDITS,
          }
        : { enabled: false },
    );
    return;
  }
  if (req.method !== 'POST') {
    sendError(res, 404, 'NOT_FOUND');
    return;
  }
  if (!available) {
    sendError(res, 403, 'PACK_NOT_AVAILABLE');
    return;
  }
  try {
    const { code, useId } = (await readJsonBody(req)) ?? {};
    if (pathname === '/api/pack/trial') {
      sendJson(res, 201, { code: packs.startTrial(clientIp) });
    } else if (pathname === '/api/pack/checkout') {
      sendJson(res, 201, await packs.startCheckout(origin, code, clientIp));
    } else if (pathname === '/api/pack/status') {
      sendJson(res, 200, await packs.status(code));
    } else if (pathname === '/api/pack/reject') {
      packs.reject(code, useId);
      sendNoContent(res);
    } else {
      sendError(res, 404, 'NOT_FOUND');
    }
  } catch (error) {
    sendPackError(res, error);
  }
}

export function createAppHandler(options = {}) {
  const allowedOrigins = options.allowedOrigins ?? ALLOWED_ORIGINS;
  const aiHandler = createAiServerHandler({
    ...(options.ai ?? {}),
    allowedOrigins,
  });
  /** Igual, pero gasta de la parte de los regalos. */
  const giftAiHandler = createAiServerHandler({
    ...(options.ai ?? {}),
    generateScript: options.ai?.generateGiftScript ?? options.ai?.generateScript,
    allowedOrigins,
  });

  const store = options.store;
  const sessionPepper =
    options.sessionPepper ??
    process.env.SESSION_PEPPER ??
    randomBytes(16).toString('hex');
  const voiceAccessSecret =
    options.voiceAccessSecret ?? process.env.LEONARDO_ACCESS_SECRET;
  const voiceGuestsEnabled =
    options.voiceGuestsEnabled ?? process.env.LEONARDO_GUESTS_ENABLED === 'true';
  const voiceTrustFlyProxy =
    options.voiceTrustFlyProxy ?? process.env.FLY_APP_NAME === 'pausa-mia-api';
  const clientIpOf = (req) =>
    voiceTrustFlyProxy ? req.headers['fly-client-ip'] : req.socket.remoteAddress;

  if (!store) {
    throw new Error('STORE_REQUIRED');
  }
  const googleOAuth = options.googleOAuthService ?? createGoogleOAuthService();
  const isGoogleProvider = (provider) =>
    provider === 'google_calendar' || provider === 'google_drive';
  const isProviderConfigured = (provider) =>
    isGoogleProvider(provider) ? googleOAuth.isProviderConfigured(provider) : false;
  // Sólo se vende con el motor que nombran el permiso y la política: el de Anthropic.
  const packs = options.ai?.generateScript ? (options.packs ?? null) : null;
  const recentFunnelStarts = [];

  async function handleRequest(req, res) {
    let requestUrl;
    try {
      requestUrl = new URL(req.url ?? '/', 'http://localhost');
    } catch {
      // «GET //» no es una dirección válida.
      sendError(res, 400, 'URL_INVALID');
      return;
    }
    const pathname = requestUrl.pathname;

    if (isFunnelEventPath(pathname) || isFunnelRevokePath(pathname)) {
      setCorsHeaders(req, res, allowedOrigins, false);
      res.setHeader('Cache-Control', 'no-store');
      res.setHeader('Referrer-Policy', 'no-referrer');
      if (!getCorsAllowOrigin(req.headers.origin, allowedOrigins, false)) {
        sendError(res, 403, 'ORIGIN_NOT_ALLOWED');
        return;
      }
      if (req.method === 'OPTIONS') {
        sendNoContent(res);
        return;
      }
      if (
        (req.method !== 'POST' || !isFunnelEventPath(pathname)) &&
        (req.method !== 'DELETE' || !isFunnelRevokePath(pathname))
      ) {
        res.writeHead(405);
        res.end();
        return;
      }
      if (
        req.method === 'POST' &&
        (req.headers.dnt === '1' || req.headers['sec-gpc'] === '1')
      ) {
        sendNoContent(res);
        return;
      }
      try {
        const body = await readJsonBody(req);
        if (req.method === 'POST') {
          const input = validateFunnelEvent(body);
          if (!input) {
            sendError(res, 400, 'FUNNEL_EVENT_INVALID');
            return;
          }
          if (input.event === 'entry') {
            const now = Date.now();
            while (recentFunnelStarts[0] < now - 60_000) {
              recentFunnelStarts.shift();
            }
            if (recentFunnelStarts.length >= 120) {
              sendError(res, 429, 'FUNNEL_RATE_LIMIT');
              return;
            }
            recentFunnelStarts.push(now);
          }
          const result = store.recordFunnelEvent({
            runHash: hashFunnelRunId(input.runId, sessionPepper),
            event: input.event,
            source: input.source,
            qa: input.qa,
            elapsedMs: input.elapsedMs,
          });
          if (result === 'gone') {
            sendError(res, 410, 'FUNNEL_RUN_GONE');
            return;
          }
          sendNoContent(res);
          return;
        }
        const runId = validateFunnelRevoke(body);
        if (!runId) {
          sendError(res, 400, 'FUNNEL_REVOKE_INVALID');
          return;
        }
        store.revokeFunnelRun(hashFunnelRunId(runId, sessionPepper));
        sendNoContent(res);
      } catch (error) {
        if (error instanceof Error && error.message === 'BODY_INVALID') {
          sendError(res, 400, 'BODY_INVALID');
        } else if (error instanceof Error && error.message === 'BODY_TOO_LARGE') {
          sendError(res, 413, 'BODY_TOO_LARGE');
        } else {
          sendError(res, 500, 'INTERNAL_ERROR');
        }
      }
      return;
    }

    if (pathname.startsWith('/api/pack/')) {
      await handlePackRequest(
        req,
        res,
        pathname,
        packs,
        allowedOrigins,
        clientIpOf(req),
      );
      return;
    }

    let handleAi = aiHandler;
    if (packs && pathname === '/api/generate-script') {
      if (req.method === 'OPTIONS') {
        setCorsHeaders(req, res, allowedOrigins, false);
        const allowed = getCorsAllowOrigin(req.headers.origin, allowedOrigins, false);
        res.writeHead(allowed ? 204 : 403);
        res.end();
        return;
      }
      if (
        req.method === 'POST' &&
        getCorsAllowOrigin(req.headers.origin, allowedOrigins, false)
      ) {
        // Se descuenta sólo un guion entregado entero. Una falla, una cancelación o
        // la pantalla de ayuda no gastan nada.
        let use;
        let closed = false;
        res.once('close', () => {
          closed = true;
          if (res.statusCode === 200 && res.writableFinished) use?.deliver();
          else use?.release();
        });
        try {
          use = await packs.reserve(
            req.headers['x-pausa-pack'],
            req.headers['x-pausa-use'],
          );
        } catch (error) {
          setCorsHeaders(req, res, allowedOrigins, false);
          sendPackError(res, error);
          return;
        }
        if (use.kind === 'trial') handleAi = giftAiHandler;
        // Se fue mientras confirmábamos el pago: no se le pide nada a la IA.
        if (closed) {
          use.release();
          return;
        }
      }
    }

    // Contador first-party: CORS allowlist (sin cookies). Count permite sin Origin (ops).
    if (isVisitPath(pathname) || isVisitorsCountPath(pathname)) {
      setCorsHeaders(req, res, allowedOrigins, false);

      if (req.method === 'OPTIONS') {
        if (!getCorsAllowOrigin(req.headers.origin, allowedOrigins, false)) {
          res.writeHead(403);
          res.end();
          return;
        }
        res.writeHead(204);
        res.end();
        return;
      }

      if (req.method === 'POST' && isVisitPath(pathname)) {
        if (!getCorsAllowOrigin(req.headers.origin, allowedOrigins, false)) {
          sendError(res, 403, 'ORIGIN_NOT_ALLOWED');
          return;
        }

        try {
          const body = await readJsonBody(req);
          const visitorId = typeof body.id === 'string' ? body.id.trim() : '';
          if (!isValidVisitorId(visitorId)) {
            sendError(res, 400, 'VISITOR_ID_INVALID');
            return;
          }

          // event opcional: por defecto pageview (compat con el ping #18).
          const rawEvent =
            body.event === undefined || body.event === null ? 'pageview' : body.event;
          if (!isValidProductEvent(rawEvent)) {
            sendError(res, 400, 'EVENT_INVALID');
            return;
          }

          const visitorHash = hashVisitorId(visitorId, sessionPepper);
          store.recordUniqueVisitor(visitorHash);
          store.recordProductEvent(rawEvent, visitorHash);
          sendNoContent(res);
        } catch (error) {
          if (error instanceof Error && error.message === 'BODY_INVALID') {
            sendError(res, 400, 'BODY_INVALID');
            return;
          }
          if (error instanceof Error && error.message === 'BODY_TOO_LARGE') {
            sendError(res, 413, 'BODY_TOO_LARGE');
            return;
          }
          sendError(res, 500, 'INTERNAL_ERROR');
        }
        return;
      }

      if (req.method === 'GET' && isVisitorsCountPath(pathname)) {
        const origin = req.headers.origin;
        if (origin && !getCorsAllowOrigin(origin, allowedOrigins, false)) {
          sendError(res, 403, 'ORIGIN_NOT_ALLOWED');
          return;
        }
        sendJson(res, 200, {
          uniqueVisitors: store.countUniqueVisitors(),
          pageviews: store.countProductEvents('pageview'),
          sessionCompletes: store.countProductEvents('session_complete'),
        });
        return;
      }

      res.writeHead(405);
      res.end('Method not allowed');
      return;
    }

    if (pathname.startsWith('/api/account') || pathname.startsWith('/api/connectors')) {
      setCorsHeaders(req, res, allowedOrigins);

      if (req.method === 'OPTIONS') {
        if (!getCorsAllowOrigin(req.headers.origin, allowedOrigins, true)) {
          res.writeHead(403);
          res.end();
          return;
        }
        res.writeHead(204);
        res.end();
        return;
      }

      if (
        req.headers.origin &&
        !getCorsAllowOrigin(req.headers.origin, allowedOrigins, true)
      ) {
        sendError(res, 403, 'ORIGIN_NOT_ALLOWED');
        return;
      }
    }

    if (req.method === 'GET' && pathname === '/api/account/status') {
      const auth = await requireAuthContext(req, store, sessionPepper);
      if (!auth.ok) {
        sendJson(res, 200, {
          authenticated: false,
          mode: 'guest',
          accountDeletionGuard: 'expected-user-id',
        });
        return;
      }
      sendJson(res, 200, {
        authenticated: true,
        accountDeletionGuard: 'expected-user-id',
        mode: 'account',
        user: toPublicUser(auth.user),
        session: { id: auth.session.id, expiresAt: auth.session.expiresAt },
      });
      return;
    }

    if (req.method === 'POST' && pathname === '/api/account/register') {
      try {
        const body = await readJsonBody(req);
        const displayName =
          typeof body.displayName === 'string' ? body.displayName.trim() : '';
        const locale = typeof body.locale === 'string' ? body.locale : 'es-AR';
        const loginSecret =
          typeof body.loginSecret === 'string' ? body.loginSecret : '';

        if (displayName.length > 80) {
          sendError(res, 400, 'DISPLAY_NAME_INVALID');
          return;
        }
        if (!VALID_LOCALES.has(locale)) {
          sendError(res, 400, 'LOCALE_INVALID');
          return;
        }
        if (loginSecret.length < 8 || loginSecret.length > 256) {
          sendError(res, 400, 'LOGIN_SECRET_INVALID');
          return;
        }

        const { hash, salt } = createLoginSecretHash(loginSecret);
        const user = store.createUser({
          displayName: displayName.length > 0 ? displayName : null,
          locale,
          loginSecretHash: hash,
          loginSecretSalt: salt,
        });

        const token = createSessionToken();
        const tokenHash = hashSessionToken(token, sessionPepper);
        const expiresAt = getSessionExpirationDate().toISOString();
        const session = store.createSession({ userId: user.id, tokenHash, expiresAt });
        const secureCookie =
          req.headers['x-forwarded-proto'] === 'https' ||
          requestUrl.protocol === 'https:';

        sendJson(
          res,
          201,
          {
            user: toPublicUser(user),
            accountDeletionGuard: 'expected-user-id',
            session: { id: session.id, expiresAt: session.expiresAt },
          },
          buildSessionCookie(token, secureCookie),
        );
      } catch (error) {
        if (error instanceof Error && error.message === 'BODY_INVALID') {
          sendError(res, 400, 'BODY_INVALID');
          return;
        }
        sendError(res, 500, 'INTERNAL_ERROR');
      }
      return;
    }

    if (req.method === 'POST' && pathname === '/api/account/login') {
      try {
        const body = await readJsonBody(req);
        const userId = typeof body.userId === 'string' ? body.userId.trim() : '';
        const loginSecret =
          typeof body.loginSecret === 'string' ? body.loginSecret : '';
        if (!userId || !loginSecret) {
          sendError(res, 400, 'LOGIN_INVALID');
          return;
        }

        const user = store.findActiveUserById(userId);
        if (
          !user ||
          !verifyLoginSecret(loginSecret, user.loginSecretHash, user.loginSecretSalt)
        ) {
          sendError(res, 401, 'LOGIN_INVALID');
          return;
        }

        const token = createSessionToken();
        const tokenHash = hashSessionToken(token, sessionPepper);
        const expiresAt = getSessionExpirationDate().toISOString();
        const session = store.createSession({ userId: user.id, tokenHash, expiresAt });
        const secureCookie =
          req.headers['x-forwarded-proto'] === 'https' ||
          requestUrl.protocol === 'https:';

        sendJson(
          res,
          200,
          {
            user: toPublicUser(user),
            accountDeletionGuard: 'expected-user-id',
            session: { id: session.id, expiresAt: session.expiresAt },
          },
          buildSessionCookie(token, secureCookie),
        );
      } catch (error) {
        if (error instanceof Error && error.message === 'BODY_INVALID') {
          sendError(res, 400, 'BODY_INVALID');
          return;
        }
        sendError(res, 500, 'INTERNAL_ERROR');
      }
      return;
    }

    if (req.method === 'POST' && pathname === '/api/account/voice-token') {
      const auth = await requireAuthContext(req, store, sessionPepper);
      if (!auth.ok && !voiceGuestsEnabled) {
        sendError(res, 401, 'AUTH_REQUIRED');
        return;
      }
      if (!isVoiceAccessConfigured(voiceAccessSecret)) {
        sendError(res, 503, 'VOICE_ACCESS_NOT_CONFIGURED');
        return;
      }
      res.setHeader('Cache-Control', 'no-store');
      if (packs && req.headers['x-pausa-pack']) {
        let subject = null;
        try {
          subject = packs.voiceSubject(req.headers['x-pausa-pack']);
        } catch {
          // Un código que no sirve deja a la persona con el acceso de siempre.
        }
        if (subject) {
          sendJson(res, 200, issuePackVoiceAccessToken(subject, voiceAccessSecret));
          return;
        }
      }
      if (!auth.ok) {
        if (
          !req.headers.origin ||
          !getCorsAllowOrigin(req.headers.origin, allowedOrigins, true)
        ) {
          sendError(res, 403, 'ORIGIN_NOT_ALLOWED');
          return;
        }
        const access = issueGuestVoiceAccessToken(clientIpOf(req), voiceAccessSecret);
        if (!access) {
          sendError(res, 403, 'GUEST_CONNECTION_REQUIRED');
          return;
        }
        sendJson(res, 200, access);
        return;
      }
      sendJson(res, 200, issueVoiceAccessToken(auth.user.id, voiceAccessSecret));
      return;
    }

    if (req.method === 'POST' && pathname === '/api/account/logout') {
      const auth = await requireAuthContext(req, store, sessionPepper);
      if (auth.ok) {
        store.revokeSessionByTokenHash(auth.tokenHash);
      }
      const secureCookie =
        req.headers['x-forwarded-proto'] === 'https' ||
        requestUrl.protocol === 'https:';
      sendJson(res, 200, { ok: true }, buildSessionCookieClear(secureCookie));
      return;
    }

    if (req.method === 'DELETE' && pathname === '/api/account') {
      const auth = await requireAuthContext(req, store, sessionPepper);
      if (!auth.ok) {
        sendError(res, 401, 'UNAUTHORIZED');
        return;
      }

      try {
        const body = await readJsonBody(req);
        if (
          Object.prototype.hasOwnProperty.call(body, 'expectedUserId') &&
          (typeof body.expectedUserId !== 'string' ||
            body.expectedUserId !== auth.user.id)
        ) {
          sendError(res, 409, 'ACCOUNT_CHANGED');
          return;
        }
      } catch {
        sendError(res, 400, 'BODY_INVALID');
        return;
      }

      const googleRevocation = await revokeGoogleAccountsBeforeDeletion(
        store.listLinkedAccountsByUser(auth.user.id),
        (linked, options) => googleOAuth.revokeLinkedAccount(linked, options),
      );
      // A provider failure must not retain the user's account or local secrets.
      store.deleteAccount(auth.user.id);
      const secureCookie =
        req.headers['x-forwarded-proto'] === 'https' ||
        requestUrl.protocol === 'https:';
      sendJson(
        res,
        200,
        { ok: true, googleRevocation },
        buildSessionCookieClear(secureCookie),
      );
      return;
    }

    if (req.method === 'GET' && pathname === '/api/connectors/providers') {
      const auth = await requireAuthContext(req, store, sessionPepper);
      const providers = SUPPORTED_CONNECTOR_PROVIDERS.map((provider) => ({
        provider,
        state: auth.ok
          ? store.getProviderState(auth.user.id, provider)
          : 'disconnected',
        configured: isProviderConfigured(provider),
      }));
      sendJson(res, 200, { providers });
      return;
    }

    const connectorPrefix = '/api/connectors/';
    if (pathname.startsWith(connectorPrefix)) {
      const suffix = pathname.slice(connectorPrefix.length);
      const parts = suffix.split('/').filter(Boolean);
      const provider = parts[0];

      if (!SUPPORTED_CONNECTOR_PROVIDERS.includes(provider)) {
        sendError(res, 404, 'CONNECTOR_NOT_FOUND');
        return;
      }

      if (req.method === 'GET' && parts.length === 2 && parts[1] === 'status') {
        const auth = await requireAuthContext(req, store, sessionPepper);
        const state = auth.ok
          ? store.getProviderState(auth.user.id, provider)
          : 'disconnected';
        sendJson(res, 200, {
          provider,
          state,
          configured: isProviderConfigured(provider),
        });
        return;
      }

      if (
        req.method === 'POST' &&
        parts.length === 3 &&
        parts[1] === 'oauth' &&
        parts[2] === 'start'
      ) {
        const auth = await requireAuthContext(req, store, sessionPepper);
        if (!auth.ok) {
          sendError(res, 401, 'UNAUTHORIZED');
          return;
        }
        if (!isGoogleProvider(provider)) {
          sendError(res, 501, 'CONNECTOR_NOT_CONFIGURED', null, {
            provider,
            configured: false,
          });
          return;
        }
        if (!googleOAuth.isProviderConfigured(provider)) {
          sendError(res, 501, 'CONNECTOR_NOT_CONFIGURED', null, {
            provider,
            missingEnv: googleOAuth.getMissingConfig(provider),
          });
          return;
        }

        const scopes = getConfiguredScopesFromConsents(store, auth.user.id, provider);
        if (scopes.length === 0) {
          sendError(res, 409, 'CONSENT_REQUIRED', null, {
            provider,
            hint: 'Crea primero un consentimiento activo con scopes para iniciar OAuth.',
          });
          return;
        }

        try {
          const started = googleOAuth.createStart({
            userId: auth.user.id,
            provider,
            scopes,
          });
          sendJson(res, 200, {
            provider,
            configured: true,
            authorizationUrl: started.authorizationUrl,
            expiresAt: started.expiresAt,
            redirectUri: googleOAuth.getRedirectUri(provider),
          });
        } catch (error) {
          sendError(res, 500, 'OAUTH_START_FAILED');
        }
        return;
      }

      if (
        req.method === 'GET' &&
        parts.length === 3 &&
        parts[1] === 'oauth' &&
        parts[2] === 'callback'
      ) {
        const auth = await requireAuthContext(req, store, sessionPepper);
        if (!auth.ok) {
          sendError(res, 401, 'UNAUTHORIZED');
          return;
        }
        if (!isGoogleProvider(provider)) {
          sendError(res, 501, 'CONNECTOR_NOT_CONFIGURED', null, {
            provider,
            configured: false,
          });
          return;
        }

        const state = requestUrl.searchParams.get('state') ?? '';
        const code = requestUrl.searchParams.get('code') ?? '';
        const providerError = requestUrl.searchParams.get('error') ?? '';
        if (providerError) {
          sendError(res, 400, 'OAUTH_AUTHORIZATION_DENIED', null, {
            provider,
            providerError,
          });
          return;
        }

        try {
          const linked = await googleOAuth.exchangeCode({ code, state });
          if (linked.provider !== provider || linked.userId !== auth.user.id) {
            sendError(res, 400, 'OAUTH_STATE_INVALID');
            return;
          }
          store.upsertLinkedAccount({
            userId: linked.userId,
            provider: linked.provider,
            providerAccountRef: linked.providerAccountRef,
            status: 'active',
            scopes: linked.scopes,
            tokenCiphertext: linked.tokenCiphertext,
            tokenKid: linked.tokenKid,
            errorMessage: null,
          });
          sendJson(res, 200, { ok: true, provider, state: 'connected' });
        } catch (error) {
          const message =
            error instanceof Error ? error.message : 'OAUTH_CALLBACK_FAILED';
          if (
            message === 'OAUTH_STATE_INVALID' ||
            message === 'OAUTH_CALLBACK_INVALID'
          ) {
            sendError(res, 400, message);
            return;
          }
          if (message === 'OAUTH_PROVIDER_NOT_CONFIGURED') {
            sendError(res, 501, 'CONNECTOR_NOT_CONFIGURED', null, {
              provider,
              missingEnv: googleOAuth.getMissingConfig(provider),
            });
            return;
          }
          if (
            message === 'OAUTH_TOKEN_EXCHANGE_FAILED' ||
            message === 'OAUTH_TOKEN_RESPONSE_INVALID'
          ) {
            sendError(res, 502, 'OAUTH_TOKEN_EXCHANGE_FAILED');
            return;
          }
          sendError(res, 500, 'OAUTH_CALLBACK_FAILED');
        }
        return;
      }

      if (
        req.method === 'POST' &&
        parts.length === 3 &&
        parts[1] === 'oauth' &&
        parts[2] === 'revoke'
      ) {
        const auth = await requireAuthContext(req, store, sessionPepper);
        if (!auth.ok) {
          sendError(res, 401, 'UNAUTHORIZED');
          return;
        }
        if (!isGoogleProvider(provider)) {
          sendError(res, 501, 'CONNECTOR_NOT_CONFIGURED', null, {
            provider,
            configured: false,
          });
          return;
        }
        const linkedAccount = store.getLinkedAccount(auth.user.id, provider);
        if (!linkedAccount) {
          sendError(res, 404, 'LINKED_ACCOUNT_NOT_FOUND');
          return;
        }

        try {
          if (googleOAuth.isProviderConfigured(provider)) {
            await googleOAuth.revokeLinkedAccount(linkedAccount);
          }
          store.revokeLinkedAccount(auth.user.id, provider, null);
          sendJson(res, 200, { ok: true, provider, state: 'revoked' });
        } catch (error) {
          store.revokeLinkedAccount(auth.user.id, provider, 'oauth-revoke-failed');
          sendError(res, 502, 'OAUTH_TOKEN_REVOKE_FAILED', null, {
            provider,
            localState: 'revoked',
          });
        }
        return;
      }

      if (req.method === 'GET' && parts.length === 2 && parts[1] === 'consents') {
        const auth = await requireAuthContext(req, store, sessionPepper);
        if (!auth.ok) {
          sendError(res, 401, 'UNAUTHORIZED');
          return;
        }
        sendJson(res, 200, {
          provider,
          consents: store.listActiveConsents(auth.user.id, provider),
        });
        return;
      }

      if (req.method === 'POST' && parts.length === 2 && parts[1] === 'consents') {
        const auth = await requireAuthContext(req, store, sessionPepper);
        if (!auth.ok) {
          sendError(res, 401, 'UNAUTHORIZED');
          return;
        }

        try {
          const body = await readJsonBody(req);
          const purpose = typeof body.purpose === 'string' ? body.purpose.trim() : '';
          const evidence =
            typeof body.evidence === 'string' ? body.evidence.trim() : '';
          const expiresAt = typeof body.expiresAt === 'string' ? body.expiresAt : null;
          const scopes = normalizeScopes(body.scopes);

          if (!purpose || purpose.length > 100) {
            sendError(res, 400, 'PURPOSE_INVALID');
            return;
          }
          if (!evidence || evidence.length > 500) {
            sendError(res, 400, 'EVIDENCE_INVALID');
            return;
          }

          const consent = store.createConsent({
            userId: auth.user.id,
            provider,
            purpose,
            scopes,
            evidence,
            expiresAt,
          });
          sendJson(res, 201, { provider, consent });
        } catch (error) {
          if (error instanceof Error && error.message === 'BODY_INVALID') {
            sendError(res, 400, 'BODY_INVALID');
            return;
          }
          if (error instanceof Error && error.message === 'BODY_TOO_LARGE') {
            sendError(res, 413, 'BODY_TOO_LARGE');
            return;
          }
          sendError(res, 500, 'INTERNAL_ERROR');
        }
        return;
      }

      if (
        req.method === 'DELETE' &&
        parts.length === 3 &&
        parts[1] === 'consents' &&
        parts[2].length > 0
      ) {
        const auth = await requireAuthContext(req, store, sessionPepper);
        if (!auth.ok) {
          sendError(res, 401, 'UNAUTHORIZED');
          return;
        }

        const revoked = store.revokeConsent(parts[2], auth.user.id, provider);
        if (!revoked) {
          sendError(res, 404, 'CONSENT_NOT_FOUND');
          return;
        }
        sendJson(res, 200, { ok: true });
        return;
      }

      if (
        req.method === 'POST' &&
        parts.length === 2 &&
        (parts[1] === 'connect' || parts[1] === 'revoke')
      ) {
        const auth = await requireAuthContext(req, store, sessionPepper);
        if (!auth.ok) {
          sendError(res, 401, 'UNAUTHORIZED');
          return;
        }

        const connector = getConnector(provider);
        if (!connector) {
          sendError(res, 404, 'CONNECTOR_NOT_FOUND');
          return;
        }

        try {
          if (parts[1] === 'connect') {
            if (isGoogleProvider(provider)) {
              sendError(res, 409, 'USE_OAUTH_START', null, {
                provider,
                startPath: `/api/connectors/${provider}/oauth/start`,
              });
              return;
            }
            await connector.connect({ userId: auth.user.id });
          } else {
            if (isGoogleProvider(provider)) {
              sendError(res, 409, 'USE_OAUTH_REVOKE', null, {
                provider,
                revokePath: `/api/connectors/${provider}/oauth/revoke`,
              });
              return;
            }
            await connector.revoke({ userId: auth.user.id });
          }
          sendJson(res, 200, { ok: true });
        } catch (error) {
          if (error instanceof ConnectorNotConfiguredError) {
            sendError(res, 501, 'CONNECTOR_NOT_CONFIGURED', null, {
              provider,
              state: store.getProviderState(auth.user.id, provider),
            });
            return;
          }
          sendError(res, 500, 'CONNECTOR_ERROR');
        }
        return;
      }
    }

    await handleAi(req, res);
  }

  // Un error sin atrapar en una sola petición apagaría el servidor entero.
  return async function appHandler(req, res) {
    try {
      await handleRequest(req, res);
    } catch {
      console.error('[account-server] request failed');
      if (res.headersSent) res.destroy();
      else sendError(res, 500, 'INTERNAL_ERROR');
    }
  };
}
