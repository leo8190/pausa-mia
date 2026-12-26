import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import App from '../App';
import { ReminderCard } from '../components/ReminderCard';
import type { SessionApi } from '../hooks/useSession';
import { clearGuestProgress, saveGuestProgress } from '../lib/guestProgressStorage';
import { isInAppBrowser, openInBrowserUrl } from '../lib/inAppBrowser';
import { isReminderLink, REMINDER_URL } from '../lib/reminder';
import { createInitialSession } from '../lib/session';

const ANDROID =
  'Mozilla/5.0 (Linux; Android 14; SM-A546E Build/UP1A; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/131.0.0.0 Mobile Safari/537.36';
const IPHONE =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148';
const INSTAGRAM_ANDROID = `${ANDROID} Instagram 360.0.0.30.109 Android`;
const INSTAGRAM_IPHONE = `${IPHONE} Instagram 360.0.0.30.109`;
const TIKTOK_ANDROID = `${ANDROID} musical_ly_2023 BytedanceWebview/d8a21c6`;

const api = (overrides: object = {}) =>
  ({
    session: createInitialSession(),
    canOfferGift: true,
    ...overrides,
  }) as unknown as SessionApi;

function useBrowser(userAgent: string) {
  vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue(userAgent);
}

const calendar = () =>
  screen.queryByRole('button', { name: 'Anotar en mi calendario' });

afterEach(() => {
  vi.restoreAllMocks();
  clearGuestProgress();
  window.history.replaceState(null, '', '/');
});

describe('reconocer el navegador de otra app', () => {
  it.each([
    INSTAGRAM_ANDROID,
    INSTAGRAM_IPHONE,
    TIKTOK_ANDROID,
    `${IPHONE} [FBAN/FBIOS;FBAV/490.0.0]`,
    `${ANDROID} [FB_IAB/FB4A;FBAV/490.0.0;]`,
    ANDROID,
  ])('adentro: %s', (userAgent) => expect(isInAppBrowser(userAgent)).toBe(true));

  it.each([
    'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36',
    'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/27.0 Chrome/125.0.0.0 Mobile Safari/537.36',
    'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1',
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  ])('afuera: %s', (userAgent) => expect(isInAppBrowser(userAgent)).toBe(false));

  it('sólo sale de la app donde funciona', () => {
    expect(openInBrowserUrl(REMINDER_URL, INSTAGRAM_ANDROID)).toBe(
      'intent://leo8190.github.io/pausa-mia/?recordar=1#Intent;scheme=https;end',
    );
    expect(openInBrowserUrl(REMINDER_URL, INSTAGRAM_IPHONE)).toBeNull();
    expect(openInBrowserUrl(REMINDER_URL, TIKTOK_ANDROID)).toBeNull();
  });
});

describe('recordatorio adentro de otra app', () => {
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

  it('ofrece abrir el navegador en vez de una descarga que no baja', () => {
    useBrowser(INSTAGRAM_ANDROID);
    render(<ReminderCard sessionApi={api()} />);
    expect(calendar()).toBeNull();
    expect(screen.getByRole('link', { name: 'Abrir en mi navegador' })).toHaveAttribute(
      'href',
      expect.stringMatching(/^intent:/),
    );
  });

  it('en iPhone copia el enlace y, si no puede, lo muestra', async () => {
    useBrowser(INSTAGRAM_IPHONE);
    const writeText = vi.fn().mockResolvedValueOnce(undefined).mockRejectedValue(1);
    vi.stubGlobal(
      'navigator',
      Object.create(navigator, { clipboard: { value: { writeText } } }),
    );
    render(<ReminderCard sessionApi={api()} />);
    expect(screen.queryByRole('link')).toBeNull();
    const copy = screen.getByRole('button', { name: 'Copiar enlace' });
    fireEvent.click(copy);
    expect(await screen.findByText(/Enlace copiado/)).toBeVisible();
    expect(writeText).toHaveBeenCalledWith(REMINDER_URL);
    fireEvent.click(copy);
    expect(await screen.findByRole('textbox')).toHaveValue(REMINDER_URL);
    vi.unstubAllGlobals();
  });

  it('tampoco aparece después de la pantalla de ayuda', () => {
    useBrowser(INSTAGRAM_ANDROID);
    const { container } = render(
      <ReminderCard sessionApi={api({ canOfferGift: false })} />,
    );
    expect(container).toBeEmptyDOMElement();
  });
});

describe('llegar al navegador con el enlace', () => {
  it('la portada ofrece anotarlo y lo saca de la dirección al seguir', () => {
    expect(isReminderLink(new URL(REMINDER_URL).search)).toBe(true);
    window.history.replaceState(null, '', '/?recordar=1');
    render(<App />);
    expect(calendar()).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: /a mi medida/i }));
    expect(window.location.search).toBe('');
  });

  it('sin el enlace, la portada queda como estaba', () => {
    render(<App />);
    expect(calendar()).toBeNull();
  });
});
