import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import App from '../App';
import { PackCard } from '../components/PackCard';
import type { SessionApi } from '../hooks/useSession';
import {
  PACK_KEY,
  clearPackVoice,
  formatArs,
  getPackCode,
  packRequestHeaders,
  packVoiceHeaders,
  removePackCode,
  savePackCode,
} from '../lib/pack';
import { createAiProvider, ScriptSafetyPauseError } from '../lib/scriptProvider';
import { saveGuestProgress } from '../lib/guestProgressStorage';
import { createInitialSession } from '../lib/session';

const CODE = 'PAUSA-ABCD-EFGH-JKMN';
const reply = (body: unknown, status = 200) =>
  Promise.resolve(new Response(JSON.stringify(body), { status }));

let routes: Record<string, () => Promise<Response>>;
const api = () =>
  ({
    safetySeen: false,
    isConsentValid: false,
    setUseAiEngine: vi.fn(),
    setStep: vi.fn(),
  }) as unknown as SessionApi;

beforeEach(() => {
  localStorage.clear();
  removePackCode();
  vi.stubEnv('VITE_PACKS_ENABLED', 'true');
  routes = {
    offer: () => reply({ enabled: true, priceArs: 4900, credits: 5 }),
    trial: () => reply({ code: CODE }, 201),
  };
  vi.stubGlobal(
    'fetch',
    vi.fn((url: string) => {
      const route = Object.keys(routes).find((name) => String(url).endsWith(name));
      return route ? routes[route]() : reply({}, 404);
    }),
  );
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  clearPackVoice();
});

const packStatus = (kind: string, credits: number, remaining: number) => () =>
  reply({ kind, paid: kind === 'trial' || credits > 0, credits, remaining });

describe('PackCard', () => {
  it('apagado no muestra nada ni consulta al servidor', () => {
    vi.stubEnv('VITE_PACKS_ENABLED', '');
    const { container } = render(<PackCard sessionApi={api()} place="closing" />);
    expect(container).toBeEmptyDOMElement();
    expect(fetch).not.toHaveBeenCalled();
  });
  it('después de la pantalla de ayuda no ofrece nada', () => {
    const { container } = render(
      <PackCard sessionApi={{ ...api(), safetySeen: true }} place="closing" />,
    );
    expect(container).toBeEmptyDOMElement();
    expect(fetch).not.toHaveBeenCalled();
  });
  it('primero ofrece una gratis, sin precio', async () => {
    const session = api();
    render(<PackCard sessionApi={session} place="closing" />);
    fireEvent.click(await screen.findByRole('button', { name: 'Probar una gratis' }));
    expect(screen.queryByText(/\$/)).not.toBeInTheDocument();
    await waitFor(() => expect(session.setStep).toHaveBeenCalledWith('consent'));
    expect(session.setUseAiEngine).toHaveBeenCalledWith(true);
    expect(getPackCode()).toBe(CODE);
  });
  it('si no quedan regalos por hoy, lo dice', async () => {
    routes.trial = () => reply({ error: 'TRIALS_EXHAUSTED' }, 429);
    render(<PackCard sessionApi={api()} place="closing" />);
    fireEvent.click(await screen.findByRole('button', { name: 'Probar una gratis' }));
    expect(await screen.findByText(/mañana hay más/i)).toBeInTheDocument();
  });
  it('tras la de regalo muestra precio y que no es suscripción', async () => {
    savePackCode(CODE);
    routes.status = packStatus('trial', 1, 0);
    render(<PackCard sessionApi={api()} place="closing" />);
    expect(
      await screen.findByRole('button', { name: 'Comprar por $4.900' }),
    ).toBeInTheDocument();
    expect(screen.getByText(/no es una suscripción/i)).toBeInTheDocument();
  });
  it('no lleva a una dirección que no sea Mercado Pago', async () => {
    savePackCode(CODE);
    routes.status = packStatus('trial', 1, 0);
    routes.checkout = () => reply({ code: CODE, checkoutUrl: 'https://evil.test/' });
    render(<PackCard sessionApi={api()} place="closing" />);
    fireEvent.click(await screen.findByRole('button', { name: /comprar/i }));
    expect(await screen.findByText(/no pudimos conectar/i)).toBeInTheDocument();
  });
  it('con el servidor caído, quien compró ve que puede reintentar', async () => {
    savePackCode(CODE);
    routes.offer = () => Promise.reject(new Error('caído'));
    routes.status = () => reply({ error: 'NOT_FOUND' }, 404);
    render(<PackCard sessionApi={api()} place="home" />);
    expect(await screen.findByRole('button', { name: 'Reintentar' })).toBeVisible();
    routes.offer = () => reply({ enabled: true, priceArs: 4900, credits: 5 });
    routes.status = packStatus('paid', 5, 4);
    fireEvent.click(screen.getByRole('button', { name: 'Reintentar' }));
    expect(await screen.findByText(/te quedan 4 pausas/i)).toBeInTheDocument();
  });
  it('sólo olvida un código que el servidor dice no conocer', async () => {
    savePackCode(CODE);
    routes.status = () => reply({ error: 'PACK_NOT_FOUND' }, 404);
    render(<PackCard sessionApi={api()} place="closing" />);
    expect(await screen.findByText(/probás una escrita/i)).toBeInTheDocument();
    expect(getPackCode()).toBeNull();
  });
  it('al recargar a mitad de camino, vuelve a ofrecer la pausa comprada', async () => {
    savePackCode(CODE);
    routes.status = packStatus('paid', 5, 5);
    saveGuestProgress({
      duration: 3,
      voiceVariant: 'es-AR',
      intention: 'calmar-ritmo',
      style: 'respiracion-natural',
      moment: 'ahora',
      experience: 'basica',
      step: 'summary',
      meditationCompleted: true,
      meditationCount: 1,
    });
    render(<App />);
    expect(screen.getByRole('heading', { name: 'Tu resumen' })).toBeInTheDocument();
    fireEvent.click(await screen.findByRole('button', { name: /crear una pausa/i }));
    expect(
      screen.getByRole('heading', { name: /tu pausa de hoy/i }),
    ).toBeInTheDocument();
    // El atajo daría una pausa común en lugar de la comprada.
    expect(screen.queryByRole('button', { name: 'Empezar ahora' })).toBeNull();
  });
  it('en la portada, quien no compró no ve nada del paquete', async () => {
    render(<App />);
    expect(screen.queryByText(/escrita/i)).not.toBeInTheDocument();
    expect(
      vi.mocked(fetch).mock.calls.some(([url]) => String(url).includes('/pack/')),
    ).toBe(false);
  });
});

describe('uso de una pausa', () => {
  const context = {
    checkIn: {
      ...createInitialSession().checkIn,
      moment: 'ahora' as const,
      intention: 'calmar-ritmo' as const,
      experience: 'basica' as const,
      style: 'respiracion-natural' as const,
    },
    excluded: new Set<string>(),
    sessionProcessing: true,
    aiTransmission: true,
    contextSources: [],
  };
  it('si falla, el reintento usa el mismo número y no gasta otra', async () => {
    savePackCode(CODE);
    routes['generate-script'] = () => reply({ error: 'INTERNAL_ERROR' }, 500);
    const result = await createAiProvider().generate(context);
    expect(result.fallbackUsed).toBe(true);
    const { useId } = JSON.parse(localStorage.getItem(PACK_KEY)!);
    expect(packRequestHeaders(CODE)['X-Pausa-Use']).toBe(useId);
    expect(packVoiceHeaders()).toEqual({});
  });
  it('si el servidor ve peligro, no entrega otro guion', async () => {
    savePackCode(CODE);
    routes['generate-script'] = () => reply({ error: 'SAFETY_PAUSE' }, 409);
    await expect(createAiProvider().generate(context)).rejects.toBeInstanceOf(
      ScriptSafetyPauseError,
    );
  });
});

it('escribe el precio como en Argentina', () => {
  expect([formatArs(900), formatArs(4900), formatArs(12500)]).toEqual([
    '$900',
    '$4.900',
    '$12.500',
  ]);
});
