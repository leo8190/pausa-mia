/**
 * Prueba de punta a punta de una pausa ya pagada, como la pediría la web: guion con IA,
 * un tramo con la voz de Leonardo y el saldo. Gasta una pausa del paquete y centavos de
 * IA y de voz. Se usa antes de mostrar la compra; ver docs/PAQUETE.md.
 *
 *   PAQUETE_CODIGO=PAUSA-… node server/probarEntrega.mjs [audio.mp3]
 */
import { randomUUID } from 'node:crypto';
import { writeFileSync } from 'node:fs';

const API = process.env.PAQUETE_API ?? 'https://pausa-mia-api.fly.dev';
const VOICE = process.env.PAQUETE_VOZ ?? 'https://pausa-mia-voz-ar.fly.dev';
const ORIGIN = 'https://leo8190.github.io';
const VOICE_SAMPLE_CHARS = 200;
const code = process.env.PAQUETE_CODIGO;
const audioPath = process.argv[2] ?? 'prueba-de-entrega.mp3';

async function request(url, { headers, ...init } = {}) {
  const res = await fetch(url, {
    ...init,
    headers: { Origin: ORIGIN, 'Content-Type': 'application/json', ...headers },
    signal: AbortSignal.timeout(60_000),
  });
  if (res.ok) return res;
  const { error } = await res.json().catch(() => ({}));
  throw new Error(`${new URL(url).pathname}: ${res.status} ${error ?? ''}`);
}
const post = (url, body, headers) =>
  request(url, { method: 'POST', body: JSON.stringify(body), headers });
const status = async () =>
  (await post(`${API}/api/pack/status`, { code }, { 'X-Pausa-Pack': code })).json();

async function main() {
  if (!code) throw new Error('Falta PAQUETE_CODIGO');
  const before = await status();
  if (before.kind !== 'paid' || !before.paid)
    throw new Error('Ese paquete no está pagado');
  console.log(`bien: pagado, quedan ${before.remaining}`);

  const started = Date.now();
  const { script } = await (
    await post(
      `${API}/api/generate-script`,
      {
        payload: {
          operational: { duration: 5, voiceVariant: 'es-AR' },
          personal: [
            { label: 'Momento del día', value: 'Pausa laboral' },
            { label: 'Intención de la pausa', value: 'Calmar el ritmo' },
          ],
          context: [],
        },
      },
      { 'X-Pausa-Pack': code, 'X-Pausa-Use': randomUUID() },
    )
  ).json();
  const seconds = ((Date.now() - started) / 1000).toFixed(1);
  console.log(`bien: guion de ${script.fullText.length} letras en ${seconds} s`);

  const after = await status();
  if (after.remaining !== before.remaining - 1)
    throw new Error(`Tenían que quedar ${before.remaining - 1}: ${after.remaining}`);
  console.log(`bien: se descontó una, quedan ${after.remaining}`);

  const voice = await (await request(`${VOICE}/v1/leonardo/capabilities`)).json();
  const { token, guest } = await (
    await post(`${API}/api/account/voice-token`, {}, { 'X-Pausa-Pack': code })
  ).json();
  if (guest || !token) throw new Error('La voz no reconoció el paquete');
  const audio = await post(
    `${VOICE}/v1/leonardo/tts`,
    {
      text: script.fullText.replace(/\s+/g, ' ').slice(0, VOICE_SAMPLE_CHARS),
      voiceId: voice.voiceId,
      deliverySpeed: voice.deliverySpeed,
    },
    { Authorization: `Bearer ${token}`, 'X-Pausa-Voice-Consent': 'session' },
  );
  const bytes = Buffer.from(await audio.arrayBuffer());
  if (bytes.length < 1000) throw new Error('El audio llegó vacío');
  writeFileSync(audioPath, bytes);
  console.log(`bien: voz de Leonardo en ${audioPath}. Escuchala antes de seguir.`);
}

main().catch((error) => {
  console.error(`FALLÓ. ${error.message}`);
  process.exitCode = 1;
});
