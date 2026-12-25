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

/**
 * Una casa o un teléfono recibe un bloque IPv6 /64 entero: cada aparato puede usar
 * millones de direcciones. El cupo es del bloque, igual que una casa comparte su IPv4.
 */
function ipv6Network(ip: string): string {
  const [head, tail] = new URL(`http://[${ip}]`).hostname.slice(1, -1).split('::');
  const left = head ? head.split(':') : [];
  const right = tail ? tail.split(':') : [];
  const zeros = Array<string>(8 - left.length - right.length).fill('0');
  return `${[...left, ...zeros, ...right].slice(0, 4).join(':')}::/64`;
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
  if (version === 6) ip = ipv6Network(ip);
  const day = new Date(nowMs).toISOString().slice(0, 10);
  const opaque = createHmac('sha256', config.leonardoAccessSecret!)
    .update(`pausa-mia-guest-voice-v1:${day}:${ip}`)
    .digest('base64url');
  return `guest_${opaque}`;
}
