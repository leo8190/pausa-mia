import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { speechRms, TARGET_SPEECH_RMS } from '../src/level.ts';
import { clearLeonardoTone } from '../src/tone.ts';

const RATE = 24_000;

function mix(...parts: [hz: number, level: number][]): Buffer {
  const pcm = Buffer.alloc(RATE * 2);
  for (let i = 0; i < RATE; i++) {
    const value = parts.reduce(
      (sum, [hz, level]) => sum + level * Math.sin((2 * Math.PI * hz * i) / RATE),
      0,
    );
    pcm.writeInt16LE(Math.round(value * 32767), i * 2);
  }
  return pcm;
}

/** Nivel de una frecuencia, en decibeles, después de que se asientan los filtros. */
function levelAt(pcm: Buffer, hz: number): number {
  let [sin, cos] = [0, 0];
  for (let i = RATE / 2; i < RATE; i++) {
    const sample = pcm.readInt16LE(i * 2) / 32768;
    sin += sample * Math.sin((2 * Math.PI * hz * i) / RATE);
    cos += sample * Math.cos((2 * Math.PI * hz * i) / RATE);
  }
  return 20 * Math.log10(Math.hypot(sin, cos) / (RATE / 4));
}

describe('claridad de la voz de Leonardo', () => {
  it('suma graves y agudos y saca caja, sin tocar la duración', () => {
    const before = mix([120, 0.05], [430, 0.05], [1000, 0.05], [7000, 0.05]);
    const after = clearLeonardoTone(before, RATE);
    assert.equal(after.length, before.length);
    const change = (hz: number) => levelAt(after, hz) - levelAt(before, hz);
    const reference = change(1000);
    const relative = (hz: number) => change(hz) - reference;
    assert.ok(relative(120) > 3 && relative(120) < 6, `graves ${relative(120)}`);
    assert.ok(relative(430) < -1.5 && relative(430) > -4, `caja ${relative(430)}`);
    assert.ok(relative(7000) > 6 && relative(7000) < 10, `agudos ${relative(7000)}`);
  });

  it('deja cada frase al mismo volumen y no satura', () => {
    for (const level of [0.12, 0.2, 0.3]) {
      const after = clearLeonardoTone(mix([200, level], [900, level]), RATE);
      const ratio = speechRms(after, RATE) / TARGET_SPEECH_RMS;
      assert.ok(Math.abs(20 * Math.log10(ratio)) < 0.5, `${level}: ${ratio}`);
      let peak = 0;
      for (let i = 0; i < after.length; i += 2)
        peak = Math.max(peak, Math.abs(after.readInt16LE(i)));
      assert.ok(peak < 0.96 * 32767);
    }
  });

  it('conserva el silencio', () => {
    const silence = Buffer.alloc(RATE);
    assert.equal(clearLeonardoTone(silence, RATE).equals(silence), true);
  });
});
