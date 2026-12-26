import { describe, expect, it, vi } from 'vitest';
import { CHANNELS, MILESTONES, channelUrl, readTotal } from '../canales.mjs';
import { COUNTER_MILESTONES, getCounterSource } from '../../src/lib/anonymousCounter';
import { giftFromSearch } from '../../src/lib/giftPause';

describe('un enlace por canal', () => {
  it.each(CHANNELS)('$name suma en su propio total', (channel) => {
    const { search } = new URL(channelUrl(channel));
    expect(getCounterSource(search)).toBe(channel.source);
    expect(giftFromSearch(search)?.duration ?? null).toBe(channel.pause ? 1 : null);
  });

  it('no repite fuentes y lee hitos que la app suma', () => {
    expect(new Set(CHANNELS.map(({ source }) => source)).size).toBe(CHANNELS.length);
    const counted = [...Object.values(COUNTER_MILESTONES), 'volvio'];
    for (const milestone of Object.keys(MILESTONES))
      expect(counted).toContain(milestone);
  });

  it('distingue «nadie» de «no se pudo leer»', async () => {
    const answer = (status, body) =>
      vi.fn(async () => new Response(JSON.stringify(body), { status }));
    const noWait = vi.fn();
    expect(await readTotal('inicio', 'x', answer(200, { value: 7 }))).toBe(7);
    expect(await readTotal('inicio', 'x', answer(404, {}))).toBe(0);
    expect(await readTotal('inicio', 'x', answer(429, {}), noWait)).toBe('?');
    const limited = answer(200, { value: 3 }).mockResolvedValueOnce(
      new Response('{}', { status: 429 }),
    );
    expect(await readTotal('inicio', 'x', limited, noWait)).toBe(3);
    expect(noWait).toHaveBeenCalledTimes(2);
    expect(await readTotal('inicio', 'x', answer(200, {}))).toBe('?');
    expect(await readTotal('inicio', 'x', vi.fn().mockRejectedValue(1))).toBe('?');
  });
});
