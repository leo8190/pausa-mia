import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { WelcomeStep } from '../components/WelcomeStep';
import { COLLECTIONS, RAPIDA_1_MIN } from '../lib/collections';
import { clearGuestProgress, saveGuestProgress } from '../lib/guestProgressStorage';
import { createInitialSession } from '../lib/session';
import type { SessionApi } from '../hooks/useSession';
import { ADD_TO_HOME_HINT } from '../hooks/useAddToHome';

function mockSessionApi(overrides: Partial<SessionApi> = {}): SessionApi {
  return {
    session: createInitialSession(),
    setStep: vi.fn(),
    updateCheckIn: vi.fn(),
    deleteSession: vi.fn(),
    ...overrides,
  } as unknown as SessionApi;
}

describe('WelcomeStep CTA y planes free-core', () => {
  beforeEach(() => {
    clearGuestProgress();
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({}),
      }),
    );
  });

  afterEach(() => {
    clearGuestProgress();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('ofrece empezar en un toque como único CTA primario y planes sin precios inventados', () => {
    const setStep = vi.fn();
    const startQuick = vi.fn();
    const { container } = render(
      <WelcomeStep sessionApi={mockSessionApi({ setStep, startQuick })} />,
    );

    const primaryButtons = container.querySelectorAll('button.btn-primary');
    expect(primaryButtons).toHaveLength(1);
    expect(primaryButtons[0]).toHaveTextContent(/^Empezar ahora · 3 min$/);
    expect(primaryButtons[0]).toHaveAccessibleDescription(/audio/i);
    fireEvent.click(primaryButtons[0]);
    expect(startQuick).toHaveBeenCalledWith(
      expect.objectContaining({ duration: 3, experience: 'primera-vez' }),
    );
    expect(setStep).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: /a mi medida/i }));
    expect(setStep).toHaveBeenCalledWith('consent');
    expect(screen.getByText(/mayores de 18 años/i)).toBeVisible();

    expect(screen.getByText(/cómo funciona \(sin muro de pago\)/i)).toBeVisible();

    const plansBody = container.querySelector('.welcome-plans-body');
    expect(plansBody).toBeTruthy();
    const plansText = plansBody!.textContent ?? '';
    expect(plansText).toMatch(/gratis sin cuenta/i);
    expect(plansText).toMatch(/como\s+invitado/i);
    expect(plansText).toMatch(/sin tarjeta/i);
    expect(plansText).toMatch(/suscripción obligatoria/i);
    expect(plansText).toMatch(/cuenta es opcional/i);
    expect(plansText).toMatch(/progreso seguro/i);
    expect(plansText).toMatch(/este dispositivo/i);
    expect(plansText).toMatch(/apoyo opcional/i);
    expect(plansText).not.toMatch(/\$\s*\d|ARS|\d+\s*\/\s*mes|\d+\s*pesos/i);
    expect(within(plansBody as HTMLElement).queryByText(/\$/)).toBeNull();
  });

  it('cada pausa de la grilla empieza en un toque con todos sus campos', () => {
    const startQuick = vi.fn();
    render(<WelcomeStep sessionApi={mockSessionApi({ startQuick })} />);

    expect(screen.getByRole('heading', { name: /^otras pausas$/i })).toBeVisible();
    for (const preset of [RAPIDA_1_MIN, ...COLLECTIONS]) {
      fireEvent.click(screen.getByRole('button', { name: new RegExp(preset.title) }));
      expect(startQuick).toHaveBeenLastCalledWith({
        duration: preset.duration,
        style: preset.style,
        experience: preset.experience,
        intention: preset.intention,
        moment: preset.moment,
      });
    }
  });

  it('a quien vuelve le ofrece repetir su última pausa', () => {
    saveGuestProgress({
      duration: 10,
      voiceVariant: 'es-AR',
      intention: 'descansar',
      style: 'recorrido-corporal',
      moment: 'antes-de-dormir',
      experience: 'habitual',
      step: 'feedback',
      meditationCompleted: true,
      meditationCount: 1,
    });
    const startQuick = vi.fn();
    render(<WelcomeStep sessionApi={mockSessionApi({ startQuick })} />);
    fireEvent.click(screen.getByRole('button', { name: 'Repetir mi pausa · 10 min' }));
    expect(startQuick).toHaveBeenCalledWith({
      duration: 10,
      intention: 'descansar',
      style: 'recorrido-corporal',
      moment: 'antes-de-dormir',
      experience: 'habitual',
    });
  });
});

describe('WelcomeStep hábito invitado', () => {
  beforeEach(() => {
    clearGuestProgress();
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({}),
      }),
    );
  });

  afterEach(() => {
    clearGuestProgress();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('no muestra la señal de hábito sin progreso o con count 0', () => {
    const first = render(<WelcomeStep sessionApi={mockSessionApi()} />);
    expect(first.container.querySelector('.welcome-habit')).toBeNull();
    expect(screen.queryByText(/llevás \d+ pausas? en este dispositivo/i)).toBeNull();
    first.unmount();

    saveGuestProgress({
      duration: 5,
      voiceVariant: 'es-neutro',
      intention: '',
      style: '',
      moment: '',
      experience: '',
      step: 'welcome',
      meditationCompleted: false,
      meditationCount: 0,
    });
    const { container } = render(<WelcomeStep sessionApi={mockSessionApi()} />);
    expect(container.querySelector('.welcome-habit')).toBeNull();
    expect(screen.queryByText(/llevás \d+ pausas? en este dispositivo/i)).toBeNull();
  });

  it('muestra singular con 1 pausa en este dispositivo', () => {
    saveGuestProgress({
      duration: 5,
      voiceVariant: 'es-AR',
      intention: '',
      style: '',
      moment: '',
      experience: '',
      step: 'welcome',
      meditationCompleted: true,
      meditationCount: 1,
    });
    const { container } = render(<WelcomeStep sessionApi={mockSessionApi()} />);
    const habit = container.querySelector('.welcome-habit');
    expect(habit).toBeTruthy();
    expect(habit).toBeVisible();
    expect(habit).toHaveAttribute('role', 'status');
    expect(habit).toHaveTextContent('Llevás 1 pausa en este dispositivo.');
  });

  it('muestra plural con N pausas en este dispositivo', () => {
    saveGuestProgress({
      duration: 3,
      voiceVariant: 'es-neutro',
      intention: '',
      style: '',
      moment: '',
      experience: '',
      step: 'feedback',
      meditationCompleted: true,
      meditationCount: 3,
    });
    const { container } = render(<WelcomeStep sessionApi={mockSessionApi()} />);
    const habit = container.querySelector('.welcome-habit');
    expect(habit).toBeTruthy();
    expect(habit).toBeVisible();
    expect(habit).toHaveAttribute('role', 'status');
    expect(habit).toHaveTextContent('Llevás 3 pausas en este dispositivo.');
  });
});

describe('WelcomeStep línea navegador y Agregar a inicio', () => {
  beforeEach(() => {
    clearGuestProgress();
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({}),
      }),
    );
    vi.stubGlobal(
      'matchMedia',
      vi.fn().mockImplementation((query: string) => ({
        matches: false,
        media: query,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        addListener: vi.fn(),
        removeListener: vi.fn(),
        dispatchEvent: vi.fn(),
        onchange: null,
      })),
    );
  });

  afterEach(() => {
    clearGuestProgress();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('sin beforeinstallprompt muestra hint honesto (no botón falso de tienda)', () => {
    render(<WelcomeStep sessionApi={mockSessionApi()} />);
    expect(screen.getByText(ADD_TO_HOME_HINT)).toBeVisible();
    expect(screen.queryByRole('button', { name: /^agregar a inicio$/i })).toBeNull();
    expect(screen.queryByText(/app store|google play/i)).toBeNull();

    const primaryButtons = document.querySelectorAll('button.btn-primary');
    expect(primaryButtons).toHaveLength(1);
    expect(primaryButtons[0]).toHaveTextContent(/^Empezar ahora · 3 min$/);
  });

  it('con beforeinstallprompt muestra Agregar a inicio', async () => {
    render(<WelcomeStep sessionApi={mockSessionApi()} />);

    const prompt = vi.fn().mockResolvedValue(undefined);
    const bip = new Event('beforeinstallprompt') as Event & {
      prompt: () => Promise<void>;
      userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
    };
    Object.defineProperty(bip, 'prompt', { value: prompt });
    Object.defineProperty(bip, 'userChoice', {
      value: Promise.resolve({ outcome: 'dismissed', platform: 'web' }),
    });

    await act(async () => {
      window.dispatchEvent(bip);
    });

    const btn = await screen.findByRole('button', {
      name: /^agregar a inicio$/i,
    });
    expect(btn).toBeVisible();
    expect(btn).toHaveClass('btn-ghost');
    expect(screen.queryByText(ADD_TO_HOME_HINT)).toBeNull();

    // Sigue habiendo un solo primario
    const primaryButtons = document.querySelectorAll('button.btn-primary');
    expect(primaryButtons).toHaveLength(1);
  });
});

describe('WelcomeStep con la venta encendida', () => {
  afterEach(() => vi.unstubAllEnvs());

  it('no dice que no hay precios', () => {
    vi.stubEnv('VITE_PACKS_ENABLED', 'true');
    render(<WelcomeStep sessionApi={mockSessionApi()} />);
    expect(screen.queryByText(/no hay planes de pago/i)).toBeNull();
    expect(
      screen.getByText(/las pausas de esta página son gratis/i),
    ).toBeInTheDocument();
  });
});

describe('WelcomeStep franja Quién hace esto', () => {
  beforeEach(() => {
    clearGuestProgress();
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({}),
      }),
    );
  });

  afterEach(() => {
    clearGuestProgress();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('muestra Quién hace esto visible sin competir con el CTA primario', () => {
    const { container } = render(<WelcomeStep sessionApi={mockSessionApi()} />);

    expect(screen.getByRole('heading', { name: /^quién hace esto$/i })).toBeVisible();
    expect(screen.getByRole('link', { name: /escribir al equipo/i })).toBeVisible();

    const primaryButtons = container.querySelectorAll('button.btn-primary');
    expect(primaryButtons).toHaveLength(1);
    expect(primaryButtons[0]).toHaveTextContent(/^Empezar ahora · 3 min$/);

    const strip = container.querySelector('.who-makes-this');
    expect(strip).toBeTruthy();
    expect((strip!.textContent ?? '').toLowerCase()).not.toMatch(
      /empleo|carreras?|hiring|jobs?/,
    );
  });
});
