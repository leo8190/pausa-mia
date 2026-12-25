import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import type { IncomingMessage } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import { DailyCharBudget } from '../src/budget.ts';
import { issueAccessToken } from '../src/access.ts';
import { loadConfig } from '../src/config.ts';
import { guestSubject } from '../src/guest-access.ts';
import {
  HEYGEN_SPEECH_URL,
  LEONARDO_DELIVERY_SPEED,
  LEONARDO_VOICE_ID,
} from '../src/heygen.ts';
import { phraseKey } from '../src/phrases.ts';
import { createVoiceServer } from '../src/server.ts';
// @ts-expect-error El servidor de cuentas es JavaScript sin tipos.
import { issueGuestVoiceAccessToken } from '../../server/voiceAccess.mjs';
import { buildSilentWav } from '../src/wav.ts';

const SECRET = 'offline-guest-access-secret-0123456789abcdef';
const NOW = Date.UTC(2026, 9, 9, 12);
const config = (file: string, extra: NodeJS.ProcessEnv = {}) =>
  loadConfig({
    LEONARDO_TTS_ENABLED: 'true',
    LEONARDO_GENERATION_VERIFIED: 'true',
    HEYGEN_API_KEY: 'offline-only-test',
    LEONARDO_ACCESS_SECRET: SECRET,
    LEONARDO_DAILY_CHAR_BUDGET: '3000',
    LEONARDO_BUDGET_FILE: file,
    LEONARDO_GUESTS_ENABLED: 'true',
    LEONARDO_GUEST_DAILY_CHAR_BUDGET: '1200',
    ARG_ALLOWED_ORIGINS: 'https://localhost',
    ARG_REQUIRE_ORIGIN: 'true',
    ...extra,
  });
const request = (ip: string, headers: IncomingMessage['headers'] = {}) =>
  ({ socket: { remoteAddress: ip }, headers }) as IncomingMessage;
const headers = { Origin: 'https://localhost', 'X-Pausa-Voice-Consent': 'session' };
const filePath = () => join(mkdtempSync(join(tmpdir(), 'pausa-guest-')), 'budget.json');

describe('guest voice access and persistent shared budget', () => {
  it('ignores spoofed forwarded headers off Fly; rotates identity only at UTC midnight', () => {
    const cfg = config(filePath());
    const plain = guestSubject(request('127.0.0.1'), cfg, NOW)!;
    assert.match(plain, /^guest_[A-Za-z0-9_-]{43}$/);
    assert.equal(
      guestSubject(
        request('::ffff:127.0.0.1', {
          'fly-client-ip': '198.51.100.1',
          'x-forwarded-for': '203.0.113.1',
        }),
        cfg,
        NOW,
      ),
      plain,
    );
    assert.notEqual(
      guestSubject(request('127.0.0.1'), cfg, NOW + 12 * 3600_000),
      plain,
    );
    const fly = config(filePath(), { FLY_APP_NAME: 'pausa-mia-voz-ar' });
    assert.equal(guestSubject(request('127.0.0.1'), fly, NOW), null);
    assert.equal(
      guestSubject(
        request('127.0.0.1', { 'fly-client-ip': 'bad,198.51.100.1' }),
        fly,
        NOW,
      ),
      null,
    );
    assert.equal(
      guestSubject(request('127.0.0.1', { 'fly-client-ip': '2001:db8::1' }), fly, NOW),
      guestSubject(
        request('127.0.0.1', { 'fly-client-ip': '2001:0db8:0:0:0:0:0:1' }),
        fly,
        NOW,
      ),
    );
  });

  it('gives one allowance to a whole IPv6 /64, matching the account API', () => {
    const cfg = config(filePath(), { FLY_APP_NAME: 'pausa-mia-voz-ar' });
    const subjectOf = (ip: string) =>
      guestSubject(request('127.0.0.1', { 'fly-client-ip': ip }), cfg, NOW)!;
    const home = subjectOf('2001:db8:1:2::1');
    for (const ip of [
      '2001:db8:1:2:aaaa:bbbb:cccc:dddd',
      '2001:0DB8:0001:0002:ffff:ffff:ffff:ffff',
      '2001:db8:1:2:3::',
      '2001:db8:1:2:0:0:192.0.2.1',
    ])
      assert.equal(subjectOf(ip), home, ip);
    for (const ip of ['2001:db8:1:3::1', '2001:db8:1::1', '2001:db8::1:2:0:0:1', '::1'])
      assert.notEqual(subjectOf(ip), home, ip);
    assert.notEqual(subjectOf('198.51.100.1'), subjectOf('198.51.100.2'));
    for (const ip of ['2001:db8:1:2::1', '2001:db8::1', '::', '::1', '198.51.100.1'])
      assert.equal(
        issueGuestVoiceAccessToken(ip, SECRET, NOW)!.token.split('.')[2],
        subjectOf(ip),
        ip,
      );
  });

  it('preserves the existing global total and enforces both ceilings atomically across restarts', () => {
    const file = filePath();
    writeFileSync(file, JSON.stringify({ day: '2026-10-09', usedChars: 1123 }));
    const guest = {
      subject: guestSubject(request('127.0.0.1'), config(file), NOW)!,
      maxChars: 1200,
    };
    let budget = new DailyCharBudget(3000, file, () => NOW);
    assert.equal(budget.reserve(1020, guest).ok, true);
    budget = new DailyCharBudget(3000, file, () => NOW);
    assert.equal(budget.availableChars(guest), 180);
    const denied = budget.reserve(181, guest);
    assert.equal(denied.ok, false);
    assert.equal(!denied.ok && denied.code, 'guest_limit_reached');
    assert.equal(budget.reserve(180, guest).ok, true);
    assert.equal(budget.reserve(677).ok, true);
    assert.equal(budget.reserve(1).ok, false);
    const saved = readFileSync(file, 'utf8');
    assert.equal(JSON.parse(saved).usedChars, 3000);
    assert.equal(JSON.parse(saved).guestChars[guest.subject], 1200);
    assert.ok(!saved.includes('127.0.0.1'));
    assert.ok(!saved.includes(SECRET));
  });

  it('fails closed for corrupt guest counters, and clears daily identifiers at natural rollover', () => {
    const file = filePath();
    const subject = guestSubject(request('127.0.0.1'), config(file), NOW)!;
    for (const guestChars of [{ [subject]: -1 }, { [subject]: 2 }, { rawIp: 1 }, []]) {
      writeFileSync(
        file,
        JSON.stringify({ day: '2026-10-09', usedChars: 1, guestChars }),
      );
      const budget = new DailyCharBudget(3000, file, () => NOW);
      assert.equal(budget.availableChars(), 0);
      assert.equal(budget.reserve(1).ok, false);
    }
    writeFileSync(
      file,
      JSON.stringify({
        day: '2026-10-08',
        usedChars: 3000,
        guestChars: { [subject]: 1200 },
      }),
    );
    const budget = new DailyCharBudget(3000, file, () => NOW);
    const newGuest = {
      subject: guestSubject(request('127.0.0.2'), config(file), NOW)!,
      maxChars: 1200,
    };
    assert.equal(budget.reserve(10, newGuest).ok, true);
    assert.equal(JSON.parse(readFileSync(file, 'utf8')).guestChars[subject], undefined);
  });

  it('requires origin and consent, permits an anonymous signed token, and token renewal cannot refill it', async () => {
    const file = filePath();
    const cfg = config(file, { LEONARDO_GUEST_DAILY_CHAR_BUDGET: '40' });
    let paidCalls = 0;
    const server = createVoiceServer(cfg, {
      heygenFetch: async (input) => {
        if (String(input) === HEYGEN_SPEECH_URL) {
          paidCalls++;
          return Response.json({
            data: {
              audio_url: `https://resource2.heygen.ai/text_to_speech/test/${LEONARDO_VOICE_ID}/audio.wav`,
            },
          });
        }
        return new Response(buildSilentWav({ durationMs: 200 }), {
          headers: { 'Content-Type': 'audio/wav' },
        });
      },
    });
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    try {
      const url = `${base}/v1/leonardo/guest-token`;
      assert.equal((await fetch(url, { method: 'POST' })).status, 403);
      assert.equal(
        (await fetch(url, { method: 'POST', headers: { Origin: 'https://localhost' } }))
          .status,
        403,
      );
      assert.equal(
        (
          await fetch(url, {
            method: 'POST',
            headers: { ...headers, Origin: 'https://other.test' },
          })
        ).status,
        403,
      );
      const access = await fetch(url, { method: 'POST', headers });
      assert.equal(access.status, 200);
      assert.equal(access.headers.get('Cache-Control'), 'no-store');
      const { token, remainingChars } = (await access.json()) as {
        token: string;
        remainingChars: number;
      };
      assert.equal(remainingChars, 40);
      const body = JSON.stringify({
        text: 'Respirá con calma.',
        voiceId: LEONARDO_VOICE_ID,
        deliverySpeed: LEONARDO_DELIVERY_SPEED,
      });
      const forged = `${token.slice(0, -4)}AAAA`;
      assert.equal(
        (
          await fetch(`${base}/v1/leonardo/tts`, {
            method: 'POST',
            headers: {
              ...headers,
              'Content-Type': 'application/json',
              Authorization: `Bearer ${forged}`,
            },
            body,
          })
        ).status,
        401,
      );
      assert.equal(paidCalls, 0);
      const post = () =>
        fetch(`${base}/v1/leonardo/tts`, {
          method: 'POST',
          headers: {
            ...headers,
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body,
        });
      assert.equal((await post()).status, 200);
      assert.equal((await post()).status, 200);
      const renewed = (await (
        await fetch(url, {
          method: 'POST',
          headers: { ...headers, 'x-forwarded-for': '198.51.100.10' },
        })
      ).json()) as { remainingChars: number };
      assert.equal(renewed.remainingChars, 40 - 2 * 'Respirá con calma.'.length);
      const denied = await post();
      assert.equal(denied.status, 429);
      assert.equal(
        ((await denied.json()) as { code: string }).code,
        'guest_limit_reached',
      );
      assert.equal(paidCalls, 2);
    } finally {
      server.close();
      await once(server, 'close');
    }
  });

  it('charges the connection that speaks when the address changes, never the token owner', async () => {
    const file = filePath();
    const text = 'Respirá con calma.';
    const cfg = config(file, {
      FLY_APP_NAME: 'pausa-mia-voz-ar',
      LEONARDO_GUEST_DAILY_CHAR_BUDGET: String(text.length),
    });
    let paidCalls = 0;
    const server = createVoiceServer(cfg, {
      heygenFetch: async (input) => {
        if (String(input) === HEYGEN_SPEECH_URL) {
          paidCalls++;
          return Response.json({
            data: {
              audio_url: `https://resource2.heygen.ai/text_to_speech/test/${LEONARDO_VOICE_ID}/audio.wav`,
            },
          });
        }
        return new Response(buildSilentWav({ durationMs: 200 }), {
          headers: { 'Content-Type': 'audio/wav' },
        });
      },
    });
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    const subjectOf = (ip: string) =>
      guestSubject(request('127.0.0.1', { 'fly-client-ip': ip }), cfg)!;
    const speak = async (ip: string | undefined, token: string) => {
      const response = await fetch(`${base}/v1/leonardo/tts`, {
        method: 'POST',
        headers: {
          ...headers,
          ...(ip ? { 'Fly-Client-IP': ip } : {}),
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          text,
          voiceId: LEONARDO_VOICE_ID,
          deliverySpeed: LEONARDO_DELIVERY_SPEED,
        }),
      });
      await response.arrayBuffer();
      return response.status;
    };
    try {
      const wifi = '198.51.100.1';
      const mobile = '203.0.113.9';
      const token = issueAccessToken(subjectOf(wifi), SECRET);
      // Sin una dirección comprobable no hay voz, aunque la firma sea válida.
      assert.equal(await speak(undefined, token), 401);
      const expired = issueAccessToken(subjectOf(wifi), SECRET, Date.now(), -1);
      assert.equal(await speak(mobile, expired), 401);
      assert.equal(paidCalls, 0);

      assert.equal(await speak(mobile, token), 200);
      const { usedChars, guestChars } = JSON.parse(readFileSync(file, 'utf8'));
      assert.equal(usedChars, text.length);
      assert.deepEqual(guestChars, { [subjectOf(mobile)]: text.length });
      // El cupo del que habla se agotó: otro permiso ajeno no lo recarga.
      const another = issueAccessToken(subjectOf('192.0.2.7'), SECRET);
      assert.equal(await speak(mobile, another), 429);
      assert.equal(await speak(mobile, token), 429);
      assert.equal(await speak(wifi, token), 200);
      assert.equal(paidCalls, 2);
    } finally {
      server.close();
      await once(server, 'close');
    }
  });

  it('lets a guest prepare a 10-minute recorded session, one token per phrase, without spending', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'pausa-guest-phrases-'));
    const text = 'Dejá que la respiración siga como venía.';
    mkdirSync(join(dir, 'leonardo'));
    writeFileSync(
      join(dir, 'leonardo', `${phraseKey(text)}.mp3`),
      Buffer.concat([Buffer.from('ID3'), Buffer.alloc(2048, 7)]),
    );
    const server = createVoiceServer(config(filePath(), { VOICE_PHRASES_DIR: dir }), {
      heygenFetch: async () => {
        throw new Error('no provider call expected');
      },
    });
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    try {
      for (let i = 0; i < 80; i++) {
        const access = await fetch(`${base}/v1/leonardo/guest-token`, {
          method: 'POST',
          headers,
        });
        assert.equal(access.status, 200);
        const { token, remainingChars } = await access.json();
        assert.equal(remainingChars, 1200);
        const spoken = await fetch(`${base}/v1/leonardo/tts`, {
          method: 'POST',
          headers: {
            ...headers,
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            text,
            voiceId: LEONARDO_VOICE_ID,
            deliverySpeed: LEONARDO_DELIVERY_SPEED,
          }),
        });
        assert.equal(spoken.status, 200);
        assert.equal(spoken.headers.get('X-Pausa-Voice-Source'), 'recorded');
        await spoken.arrayBuffer();
      }
    } finally {
      server.close();
      await once(server, 'close');
    }
  });
});
