const WINDOW_SECONDS = 0.05;
/** Las ventanas 20 dB por debajo de la más fuerte son pausas, no voz. */
const SPEECH_GATE = 0.1;
export const TARGET_SPEECH_RMS = 0.135;
const MIN_GAIN = 0.25;
const MAX_GAIN = 2;
const SOFT_LIMIT = 0.8;
const CEILING = 0.95;

/** Energía de la voz (0–1) sin contar las pausas; 0 si es silencio. */
export function speechRms(pcm: Buffer, sampleRate: number): number {
  const size = Math.max(1, Math.round(sampleRate * WINDOW_SECONDS));
  const total = Math.floor(pcm.length / 2);
  const energies: number[] = [];
  for (let start = 0; start + size <= total; start += size) {
    let sum = 0;
    for (let i = start; i < start + size; i++) {
      const sample = pcm.readInt16LE(i * 2) / 32768;
      sum += sample * sample;
    }
    energies.push(sum / size);
  }
  const loudest = energies.reduce((max, value) => Math.max(max, value), 0);
  if (loudest < 1e-6) return 0;
  const speech = energies.filter((value) => value >= loudest * SPEECH_GATE ** 2);
  return Math.sqrt(speech.reduce((sum, value) => sum + value, 0) / speech.length);
}

const SENTENCE_GAP_SECONDS = 0.4;

/** Tramos de voz separados por el silencio digital que Piper deja entre oraciones. */
function sentences(pcm: Buffer, sampleRate: number): [number, number][] {
  const gap = Math.round(sampleRate * SENTENCE_GAP_SECONDS);
  const total = Math.floor(pcm.length / 2);
  const parts: [number, number][] = [];
  let start = -1;
  let end = 0;
  for (let i = 0; i < total; i++) {
    if (pcm.readInt16LE(i * 2) === 0) continue;
    if (start >= 0 && i - end > gap) {
      parts.push([start, end]);
      start = i;
    }
    if (start < 0) start = i;
    end = i + 1;
  }
  if (start >= 0) parts.push([start, end]);
  return parts;
}

/**
 * Piper lleva el pico de cada oración al máximo, y por eso unas suenan hasta
 * 5 dB más fuertes que otras. Iguala la energía de la voz y deja aire en los
 * picos; no toca velocidad, tono ni pausas.
 */
export function levelPcm16(pcm: Buffer, sampleRate: number): Buffer {
  const output = Buffer.alloc(pcm.length - (pcm.length % 2));
  const range = CEILING - SOFT_LIMIT;
  for (const [start, end] of sentences(pcm, sampleRate)) {
    const current = speechRms(pcm.subarray(start * 2, end * 2), sampleRate);
    const gain = current
      ? Math.min(MAX_GAIN, Math.max(MIN_GAIN, TARGET_SPEECH_RMS / current))
      : 1;
    for (let i = start; i < end; i++) {
      const sample = (pcm.readInt16LE(i * 2) / 32768) * gain;
      const size = Math.abs(sample);
      const limited =
        size > SOFT_LIMIT
          ? SOFT_LIMIT + range * Math.tanh((size - SOFT_LIMIT) / range)
          : size;
      output.writeInt16LE(Math.round(Math.sign(sample) * limited * 32767), i * 2);
    }
  }
  return output;
}
