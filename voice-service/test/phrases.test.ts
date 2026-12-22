import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import { issueAccessToken } from '../src/access.ts';
import { loadConfig } from '../src/config.ts';
import { LEONARDO_DELIVERY_SPEED, LEONARDO_VOICE_ID } from '../src/heygen.ts';
import { levelPcm16, speechRms, TARGET_SPEECH_RMS } from '../src/level.ts';
import { phraseKey, readRecordedPhrase } from '../src/phrases.ts';
import { createVoiceServer } from '../src/server.ts';
import { buildSilentWav } from '../src/wav.ts';

const SECRET = 'offline-test-access-secret-0123456789abcdef';
const ORIGIN = 'https://localhost';
const RATE = 22050;
const FIXED = 'Dejá que la respiración siga como venía.';
const PERSONAL = 'Gracias por darte este rato, Ana.';

function tone(seconds: number, level: number): Buffer {
  const pcm = Buffer.alloc(Math.round(RATE * seconds) * 2);
  for (let i = 0; i < pcm.length / 2; i++) {
    const value = level * Math.sin((2 * Math.PI * 180 * (i + 0.5)) / RATE);
    pcm.writeInt16LE(Math.round(value * 32767), i * 2);
  }
  return pcm;
}

const silence = (seconds: number) => Buffer.alloc(Math.round(RATE * seconds) * 2);
const decibels = (ratio: number) => 20 * Math.log10(ratio);

describe('volumen parejo', () => {
  it('lleva oraciones fuertes y suaves a la misma energía, también dentro de una frase', () => {
    const gap = silence(0.9);
    const levelled = levelPcm16(Buffer.concat([tone(1, 0.5), gap, tone(1, 0.1)]), RATE);
    const second = tone(1, 0.5).length + gap.length;
    const first = speechRms(levelled.subarray(0, tone(1, 0.5).length), RATE);
    const last = speechRms(levelled.subarray(second), RATE);
    assert.ok(Math.abs(decibels(first / TARGET_SPEECH_RMS)) < 0.3);
    assert.ok(Math.abs(decibels(last / first)) < 0.3);
  });

  it('conserva duración y pausas, no satura y deja el silencio como está', () => {
    const peak = Buffer.concat([tone(0.05, 1), tone(2, 0.05), silence(0.9)]);
    const levelled = levelPcm16(peak, RATE);
    assert.equal(levelled.length, peak.length);
    assert.equal(levelled.subarray(-silence(0.9).length).equals(silence(0.9)), true);
    let max = 0;
    for (let i = 0; i < levelled.length; i += 2)
      max = Math.max(max, Math.abs(levelled.readInt16LE(i)));
    assert.ok(max <= Math.ceil(0.95 * 32767));
    assert.equal(levelPcm16(silence(0.5), RATE).equals(silence(0.5)), true);
  });
});

describe('frases grabadas', () => {
  const dir = mkdtempSync(join(tmpdir(), 'pausa-frases-'));
  mkdirSync(join(dir, 'es-AR'));
  mkdirSync(join(dir, 'leonardo'));
  const wav = buildSilentWav({ durationMs: 321 });
  const mp3 = Buffer.concat([Buffer.from('ID3'), Buffer.alloc(2048, 7)]);
  writeFileSync(join(dir, 'es-AR', `${phraseKey(FIXED)}.wav`), wav);
  writeFileSync(join(dir, 'leonardo', `${phraseKey(FIXED)}.mp3`), mp3);

  it('nombra por huella: ignora espacios y forma Unicode, y nunca arma rutas con el texto', () => {
    assert.match(phraseKey('../../etc/passwd'), /^[0-9a-f]{32}$/);
    assert.equal(phraseKey(`  ${FIXED.normalize('NFD')} `), phraseKey(FIXED));
    assert.notEqual(phraseKey(FIXED), phraseKey(PERSONAL));
  });

  it('devuelve null sin carpeta, sin grabación o con un archivo cortado', async () => {
    assert.equal(await readRecordedPhrase(undefined, 'es-AR', FIXED), null);
    assert.equal(await readRecordedPhrase(dir, 'es-AR', PERSONAL), null);
    writeFileSync(
      join(dir, 'es-AR', `${phraseKey('Cortada.')}.wav`),
      wav.subarray(0, 900),
    );
    assert.equal(await readRecordedPhrase(dir, 'es-AR', 'Cortada.'), null);
    writeFileSync(join(dir, 'leonardo', `${phraseKey('Cortada.')}.mp3`), 'ID3');
    assert.equal(await readRecordedPhrase(dir, 'leonardo', 'Cortada.'), null);
  });

  async function withServer(run: (base: string, calls: string[]) => Promise<void>) {
    const calls: string[] = [];
    const server = createVoiceServer(
      loadConfig({
        LEONARDO_TTS_ENABLED: 'true',
        LEONARDO_GENERATION_VERIFIED: 'true',
        HEYGEN_API_KEY: 'offline-test-placeholder',
        LEONARDO_ACCESS_SECRET: SECRET,
        LEONARDO_DAILY_CHAR_BUDGET: '5',
        ARG_TTS_BACKEND: 'mock',
        ARG_TTS_RATE_LIMIT_PER_MINUTE: '1',
        ARG_ALLOWED_ORIGINS: ORIGIN,
        ARG_REQUIRE_ORIGIN: 'true',
        VOICE_PHRASES_DIR: dir,
      }),
      {
        heygenFetch: async (input) => {
          calls.push(String(input));
          return new Response(null, { status: 500 });
        },
      },
    );
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    try {
      await run(`http://127.0.0.1:${(server.address() as AddressInfo).port}`, calls);
    } finally {
      server.close();
      await once(server, 'close');
    }
  }

  it('entrega una meditación larga grabada sin gastar el límite de lo que se genera', async () => {
    await withServer(async (base) => {
      const say = (text: string, origin = ORIGIN) =>
        fetch(`${base}/v1/tts`, {
          method: 'POST',
          headers: { Origin: origin, 'Content-Type': 'application/json' },
          body: JSON.stringify({ text }),
        });
      for (let i = 0; i < 60; i++) {
        const response = await say(` ${FIXED} `);
        assert.equal(response.status, 200);
        assert.equal(response.headers.get('X-Pausa-Voice-Source'), 'recorded');
        assert.equal(Buffer.from(await response.arrayBuffer()).equals(wav), true);
      }
      const live = await say(PERSONAL);
      assert.equal(live.status, 200);
      assert.equal(live.headers.get('X-Pausa-Voice-Source'), 'live');
      const busy = await say(PERSONAL);
      assert.equal(busy.status, 429);
      assert.ok(Number(busy.headers.get('Retry-After')) > 0);
      assert.equal((await say(FIXED)).status, 200);
      assert.equal((await say(FIXED, 'https://example.com')).status, 403);
    });
  });

  it('usa la voz grabada de Leonardo sin llamar al proveedor ni gastar, y sigue pidiendo permiso', async () => {
    await withServer(async (base, calls) => {
      const say = (text: string, headers: Record<string, string>) =>
        fetch(`${base}/v1/leonardo/tts`, {
          method: 'POST',
          headers: { Origin: ORIGIN, 'Content-Type': 'application/json', ...headers },
          body: JSON.stringify({
            text,
            voiceId: LEONARDO_VOICE_ID,
            deliverySpeed: LEONARDO_DELIVERY_SPEED,
          }),
        });
      const Authorization = `Bearer ${issueAccessToken('subject-abc', SECRET)}`;
      const consent = { 'X-Pausa-Voice-Consent': 'session' };
      assert.equal((await say(FIXED, { Authorization })).status, 403);
      assert.equal((await say(FIXED, consent)).status, 401);
      for (let i = 0; i < 40; i++) {
        const response = await say(FIXED, { ...consent, Authorization });
        assert.equal(response.status, 200);
        assert.equal(response.headers.get('Content-Type'), 'audio/mpeg');
        assert.equal(response.headers.get('X-Pausa-Voice-Id'), LEONARDO_VOICE_ID);
        assert.equal(Buffer.from(await response.arrayBuffer()).equals(mp3), true);
      }
      const unrecorded = await say(PERSONAL, { ...consent, Authorization });
      assert.equal(unrecorded.status, 429);
      assert.equal((await unrecorded.json()).code, 'budget_exhausted');
      assert.deepEqual(calls, []);
    });
  });
});
