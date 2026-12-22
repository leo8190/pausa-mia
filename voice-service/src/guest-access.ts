import { createHmac } from 'node:crypto';
import type { IncomingMessage } from 'node:http';
import { isIP } from 'node:net';
import { MIN_ACCESS_SECRET_LENGTH } from './access.js';
import type { VoiceServiceConfig } from './config.js';

export function guestsEnabled(config: VoiceServiceConfig): boolean {
  return Boolean(
    config.leonardoGuestsEnabled &&
    config.leonardoGuestDailyCharBudget > 0 &&
    config.leonardoBudgetFile &&
    (config.leonardoAccessSecret?.length ?? 0) >= MIN_ACCESS_SECRET_LENGTH,
  );
}

/** Same connection/day => same opaque subject, even across token/page restarts.
 * On Fly, accept only its own HTTP proxy header, never X-Forwarded-For.
 * Off Fly, ignore all forwarded headers and use the TCP peer for local QA.
 */
export function guestSubject(
  req: IncomingMessage,
  config: VoiceServiceConfig,
  nowMs: number = Date.now(),
): string | null {
  if (!guestsEnabled(config)) return null;
  const raw = config.leonardoTrustFlyProxy
    ? req.headers['fly-client-ip']
    : req.socket.remoteAddress;
  if (typeof raw !== 'string') return null;
  let ip = raw.trim().toLowerCase();
  if (ip.startsWith('::ffff:')) ip = ip.slice('::ffff:'.length);
  const version = isIP(ip);
  if (!version) return null;
  if (version === 6) ip = new URL(`http://[${ip}]`).hostname.slice(1, -1);
  const day = new Date(nowMs).toISOString().slice(0, 10);
  const opaque = createHmac('sha256', config.leonardoAccessSecret!)
    .update(`pausa-mia-guest-voice-v1:${day}:${ip}`)
    .digest('base64url');
  return `guest_${opaque}`;
}
