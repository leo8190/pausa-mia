import { levelPcm16 } from './level.js';

type Filter = { b: [number, number, number]; a: [number, number] };

function filter(b: number[], a: number[]): Filter {
  const [b0, b1, b2] = b.map((value) => value / a[0]);
  return { b: [b0, b1, b2], a: [a[1] / a[0], a[2] / a[0]] };
}

function highPass(hz: number, sampleRate: number): Filter {
  const w = (2 * Math.PI * hz) / sampleRate;
  const alpha = Math.sin(w) / Math.SQRT2;
  const cos = Math.cos(w);
  return filter(
    [(1 + cos) / 2, -(1 + cos), (1 + cos) / 2],
    [1 + alpha, -2 * cos, 1 - alpha],
  );
}

function bell(hz: number, decibels: number, q: number, sampleRate: number): Filter {
  const gain = 10 ** (decibels / 40);
  const w = (2 * Math.PI * hz) / sampleRate;
  const alpha = Math.sin(w) / (2 * q);
  const cos = -2 * Math.cos(w);
  return filter(
    [1 + alpha * gain, cos, 1 - alpha * gain],
    [1 + alpha / gain, cos, 1 - alpha / gain],
  );
}

function shelf(
  side: 'low' | 'high',
  hz: number,
  decibels: number,
  sampleRate: number,
): Filter {
  const gain = 10 ** (decibels / 40);
  const w = (2 * Math.PI * hz) / sampleRate;
  const cos = Math.cos(w);
  const slope = 0.9;
  const alpha = (Math.sin(w) / 2) * Math.sqrt((gain + 1 / gain) * (1 / slope - 1) + 2);
  const edge = 2 * Math.sqrt(gain) * alpha;
  const k = side === 'low' ? 1 : -1;
  return filter(
    [
      gain * (gain + 1 - k * (gain - 1) * cos + edge),
      k * 2 * gain * (gain - 1 - k * (gain + 1) * cos),
      gain * (gain + 1 - k * (gain - 1) * cos - edge),
    ],
    [
      gain + 1 + k * (gain - 1) * cos + edge,
      -k * 2 * (gain - 1 + k * (gain + 1) * cos),
      gain + 1 + k * (gain - 1) * cos - edge,
    ],
  );
}

/** Lugar para los picos que suben con los filtros; el volumen se empareja después. */
const HEADROOM = 0.6;

/**
 * El clon copia el sonido apagado de la cámara web con la que se grabó: le faltan
 * graves y agudos, y le sobran medios. Estos filtros acercan su balance al de una voz
 * bien grabada y son los mismos de las frases ya grabadas. No tocan velocidad,
 * afinación ni pausas.
 */
export function clearLeonardoTone(pcm: Buffer, sampleRate: number): Buffer {
  const samples = Float64Array.from({ length: Math.floor(pcm.length / 2) }, (_, i) =>
    pcm.readInt16LE(i * 2),
  );
  for (const { b, a } of [
    highPass(65, sampleRate),
    shelf('low', 190, 4.2, sampleRate),
    bell(430, -3.6, 0.9, sampleRate),
    bell(2700, 0.9, 0.8, sampleRate),
    shelf('high', 3900, 7.7, sampleRate),
  ]) {
    let [x1, x2, y1, y2] = [0, 0, 0, 0];
    for (let i = 0; i < samples.length; i++) {
      const x = samples[i];
      const y = b[0] * x + b[1] * x1 + b[2] * x2 - a[0] * y1 - a[1] * y2;
      [x2, x1, y2, y1] = [x1, x, y1, y];
      samples[i] = y;
    }
  }
  const output = Buffer.alloc(samples.length * 2);
  samples.forEach((value, i) => {
    const sample = Math.round(value * HEADROOM);
    output.writeInt16LE(Math.max(-32767, Math.min(32767, sample)), i * 2);
  });
  return levelPcm16(output, sampleRate);
}
