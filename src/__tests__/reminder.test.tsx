import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { ReminderCard } from '../components/ReminderCard';
import type { SessionApi } from '../hooks/useSession';
import { getCounterSource } from '../lib/anonymousCounter';
import { clearGuestProgress, saveGuestProgress } from '../lib/guestProgressStorage';
import {
  calendarFile,
  googleCalendarUrl,
  reminderDate,
  reminderLabel,
} from '../lib/reminder';
import { createInitialSession } from '../lib/session';

function api(overrides: object = {}, session: object = {}) {
  return {
    session: { ...createInitialSession(), ...session },
    canOfferGift: true,
    ...overrides,
  } as unknown as SessionApi;
}

const link = () => screen.queryByRole('link', { name: 'Anotar en Google Calendar' });

describe('fecha y evento', () => {
  it('mañana a esta hora, también a fin de año y al redondear pasada la medianoche', () => {
    expect(reminderDate(new Date(2026, 11, 31, 22, 13))).toEqual(
      new Date(2027, 0, 1, 22, 15),
    );
    expect(reminderDate(new Date(2026, 11, 25, 23, 59))).toEqual(
      new Date(2026, 11, 27, 0, 0),
    );
    expect(reminderLabel(new Date(2026, 11, 26, 7, 5))).toBe('sábado 26 a las 07:05');
  });

  it('Google recibe hora local y un texto fijo que cuenta el regreso', () => {
    const url = new URL(googleCalendarUrl(new Date(2026, 11, 31, 23, 55)));
    expect(url.origin).toBe('https://calendar.google.com');
    expect(url.searchParams.get('dates')).toBe('20261231T235500/20270101T000500');
    const back = url.searchParams.get('details')!.match(/https:\S+/)![0];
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
    clearGuestProgress();
    vi.restoreAllMocks();
  });

  it('se ofrece sin llevar nada de lo escrito', () => {
    const sessionApi = api();
    sessionApi.session.checkIn.name = 'Ana';
    sessionApi.session.checkIn.recentSituation = 'algo mío';
    render(<ReminderCard sessionApi={sessionApi} />);
    expect(decodeURIComponent(link()!.getAttribute('href')!)).not.toMatch(
      /Ana|algo.mío|descansar/,
    );
    expect(link()).toHaveAttribute('rel', 'noopener noreferrer');
  });

  it('no aparece tras la pantalla de ayuda, sin memoria ni si no quiere repetir', () => {
    const { rerender } = render(<ReminderCard sessionApi={api()} />);
    expect(link()).toBeInTheDocument();
    rerender(<ReminderCard sessionApi={api({ canOfferGift: false })} />);
    expect(link()).toBeNull();
    rerender(<ReminderCard sessionApi={api({}, { wouldRepeat: false })} />);
    expect(link()).toBeNull();
    clearGuestProgress();
    rerender(<ReminderCard sessionApi={api()} />);
    expect(link()).toBeNull();
  });

  it('para otro calendario descarga el archivo y avisa', () => {
    URL.createObjectURL = vi.fn(() => 'blob:x');
    URL.revokeObjectURL = vi.fn();
    const click = vi
      .spyOn(HTMLAnchorElement.prototype, 'click')
      .mockImplementation(() => {});
    render(<ReminderCard sessionApi={api()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Uso otro calendario' }));
    expect(click).toHaveBeenCalledOnce();
    expect(screen.getByRole('status')).toHaveTextContent(/descargamos el evento/i);
  });
});
