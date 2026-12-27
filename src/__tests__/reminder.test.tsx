import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { ReminderCard } from '../components/ReminderCard';
import type { SessionApi } from '../hooks/useSession';
import { getCounterSource } from '../lib/anonymousCounter';
import { clearGuestProgress, saveGuestProgress } from '../lib/guestProgressStorage';
import {
  setInstallPrompt,
  setJustInstalled,
  type BeforeInstallPromptEvent,
} from '../lib/installPrompt';
import { calendarFile, reminderDate, reminderLabel } from '../lib/reminder';
import { createInitialSession } from '../lib/session';

function api(overrides: object = {}, session: object = {}) {
  return {
    session: { ...createInitialSession(), ...session },
    canOfferGift: true,
    ...overrides,
  } as unknown as SessionApi;
}

const button = () => screen.queryByRole('button', { name: 'Anotar en mi calendario' });

describe('fecha y evento', () => {
  it('mañana a esta hora, también a fin de año y sin saltar de día a las 23:59', () => {
    expect(reminderDate(new Date(2026, 11, 31, 22, 13))).toEqual(
      new Date(2027, 0, 1, 22, 10),
    );
    expect(reminderDate(new Date(2026, 11, 25, 23, 59))).toEqual(
      new Date(2026, 11, 26, 23, 55),
    );
    expect(reminderLabel(new Date(2026, 11, 26, 7, 5))).toBe('sábado 26 a las 07:05');
  });

  it('el fin nunca queda antes del inicio, tampoco cuando cambia la hora', () => {
    vi.stubEnv('TZ', 'America/New_York');
    const file = calendarFile(new Date(2026, 9, 31, 1, 55));
    expect(file).toContain('DTSTART:20261031T015500');
    expect(file).toContain('DTEND:20261031T020500');
    const dst = calendarFile(new Date(2026, 10, 1, 1, 55));
    expect(dst).toContain('DTEND:20261101T020500');
    vi.unstubAllEnvs();
  });

  it('el enlace del evento cuenta el regreso', () => {
    const file = calendarFile(new Date(2026, 11, 26, 7, 5));
    const back = file.match(/https:\S+/)![0];
    expect(getCounterSource(new URL(back).search)).toBe('recordatorio');
  });

  it('el archivo cumple el formato: CRLF y renglones de hasta 75 bytes', () => {
    const file = calendarFile(
      new Date(2026, 11, 26, 7, 5),
      new Date('2026-12-25T10:05:09.123Z'),
    );
    expect(file).toContain('DTSTART:20261226T070500\r\n');
    expect(file).toContain('DTSTAMP:20261225T100509Z\r\n');
    expect(file.replaceAll('\r\n', '')).not.toMatch(/[\r\n]/);
    for (const line of file.split('\r\n'))
      expect(new TextEncoder().encode(line).length).toBeLessThanOrEqual(75);
    expect(file.replaceAll('\r\n ', '')).toContain(
      'DESCRIPTION:Abrí tu pausa: https://leo8190.github.io/pausa-mia/?pm_source=recordatorio\r\n',
    );
  });
});

describe('al terminar', () => {
  beforeEach(() =>
    saveGuestProgress({
      duration: 5,
      voiceVariant: 'es-neutro',
      intention: 'descansar',
      style: 'respiracion-natural',
      moment: 'ahora',
      experience: 'basica',
      step: 'feedback',
      meditationCompleted: true,
      meditationCount: 1,
    }),
  );
  afterEach(() => {
    setJustInstalled(false);
    clearGuestProgress();
    vi.restoreAllMocks();
  });

  it('no aparece tras la pantalla de ayuda, sin memoria ni si no quiere repetir', () => {
    const { rerender } = render(<ReminderCard sessionApi={api()} />);
    expect(button()).toBeInTheDocument();
    rerender(<ReminderCard sessionApi={api({ canOfferGift: false })} />);
    expect(button()).toBeNull();
    rerender(<ReminderCard sessionApi={api({}, { wouldRepeat: false })} />);
    expect(button()).toBeNull();
    clearGuestProgress();
    rerender(<ReminderCard sessionApi={api()} />);
    expect(button()).toBeNull();
  });

  it('ofrece el ícono sólo si el navegador puede ponerlo, y confirma', async () => {
    render(<ReminderCard sessionApi={api()} />);
    const install = () => screen.queryByRole('button', { name: /ícono en mi inicio/i });
    expect(install()).toBeNull();
    const prompt = vi.fn().mockResolvedValue(undefined);
    act(() =>
      setInstallPrompt({
        prompt,
        userChoice: Promise.resolve({ outcome: 'accepted', platform: 'web' }),
      } as unknown as BeforeInstallPromptEvent),
    );
    await act(async () => fireEvent.click(install()!));
    expect(prompt).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('status')).toHaveTextContent(/buscá el ícono/i);
    expect(install()).toBeNull();
  });

  it('descarga un texto fijo, con la fecha del toque y sin nada de lo escrito', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date(2026, 11, 25, 20, 0) });
    let file: Blob | undefined;
    URL.createObjectURL = vi.fn((blob) => {
      file = blob as Blob;
      return 'blob:x';
    });
    URL.revokeObjectURL = vi.fn();
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    const sessionApi = api();
    sessionApi.session.checkIn.name = 'Ana';
    sessionApi.session.checkIn.recentSituation = 'algo mío';
    render(<ReminderCard sessionApi={sessionApi} />);
    expect(screen.getByText(/sábado 26 a las 20:00/)).toBeInTheDocument();

    // La pestaña quedó abierta dos días.
    vi.setSystemTime(new Date(2026, 11, 27, 9, 0));
    fireEvent.click(button()!);
    expect(screen.getByText(/lunes 28 a las 09:00/)).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent(/abrí el archivo/i);
    vi.useRealTimers();
    const text = await new Promise<string>((resolve) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result as string);
      reader.readAsText(file!);
    });
    expect(text).toContain('DTSTART:20261228T090000');
    expect(text).not.toMatch(/Ana|algo mío|descansar/);
  });
});
