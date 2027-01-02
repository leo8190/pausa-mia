import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  act,
  fireEvent,
  render,
  renderHook,
  screen,
  waitFor,
} from '@testing-library/react';
import App from '../App';
import { DeletedStep } from '../components/DeletedStep';
import { PackCard } from '../components/PackCard';
import { SummaryStep } from '../components/SummaryStep';
import { useSession, type SessionApi } from '../hooks/useSession';
import { generateScript } from '../lib/scriptEngine';
import {
  PACK_KEY,
  clearPackVoice,
  finishPackUse,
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
  sessionStorage.clear();
  removePackCode();
  vi.stubEnv('VITE_PACKS_ENABLED', 'true');
  routes = {
    offer: () => reply({ enabled: true, sales: true, priceArs: 4900, credits: 5 }),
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

describe('después de contar el momento en una frase', () => {
  const card = (sessionApi: SessionApi) =>
    render(<PackCard sessionApi={sessionApi} place="phrase" />);

  it('el regalo lleva a ver qué se envía, sin pasar por el formulario', async () => {
    const sessionApi = api();
    card(sessionApi);
    fireEvent.click(screen.getByRole('button', { name: 'Probar una gratis' }));
    await waitFor(() => expect(sessionApi.setStep).toHaveBeenCalledWith('ai-consent'));
    expect(sessionApi.setUseAiEngine).toHaveBeenCalledWith(true);
  });

  it('quien compró usa la suya', async () => {
    savePackCode(CODE);
    routes.status = packStatus('paid', 5, 4);
    const sessionApi = api();
    card(sessionApi);
    fireEvent.click(
      await screen.findByRole('button', { name: 'Crear una pausa nueva' }),
    );
    expect(sessionApi.setStep).toHaveBeenCalledWith('ai-consent');
  });

  it('con el regalo ya usado ofrece el paquete, y después de la ayuda nada', async () => {
    savePackCode(CODE);
    routes.status = packStatus('trial', 1, 0);
    const view = card(api());
    expect(
      await screen.findByRole('button', { name: 'Comprar por $4.900' }),
    ).toBeInTheDocument();
    view.unmount();
    card({ ...api(), safetySeen: true });
    expect(screen.queryByRole('button')).toBeNull();
  });
});

describe('oferta en la portada para quien vuelve', () => {
  const returning = (meditationCount = 2) =>
    saveGuestProgress({
      duration: 3,
      voiceVariant: 'leonardo',
      intention: '',
      style: '',
      moment: '',
      experience: '',
      step: 'welcome',
      meditationCompleted: true,
      meditationCount,
    });
  const askedPack = () =>
    vi.mocked(fetch).mock.calls.filter(([url]) => String(url).includes('/api/pack/'));
  const free = () => screen.queryByRole('button', { name: 'Probar una gratis' });

  it('no aparece la primera vez, ni con un regalo, ni después de la ayuda', () => {
    const first = render(<App />);
    expect(free()).not.toBeInTheDocument();
    first.unmount();

    returning();
    window.history.replaceState(null, '', '/?pausa=dormir');
    const gift = render(<App />);
    expect(free()).not.toBeInTheDocument();
    gift.unmount();
    window.history.replaceState(null, '', '/');

    sessionStorage.setItem('mam-no-offers', '1');
    render(<App />);
    expect(screen.getByText('Qué bueno que volviste')).toBeInTheDocument();
    expect(free()).not.toBeInTheDocument();
  });
  it('ofrece una gratis sin precio, sin consultar al servidor hasta el toque', async () => {
    returning();
    const { container } = render(<App />);
    expect(container.querySelectorAll('.pack-card')).toHaveLength(1);
    expect(screen.queryByText(/\$/)).not.toBeInTheDocument();
    expect(askedPack()).toHaveLength(0);
    fireEvent.click(free()!);
    await waitFor(() => expect(getPackCode()).toBe(CODE));
    expect(askedPack()).toHaveLength(1);
    await waitFor(() =>
      expect(screen.queryByText('Qué bueno que volviste')).not.toBeInTheDocument(),
    );
  });
  it('si no quedan regalos lo dice y deja reintentar', async () => {
    returning();
    routes.trial = () => reply({ error: 'TRIALS_EXHAUSTED' }, 429);
    render(<App />);
    fireEvent.click(free()!);
    expect(await screen.findByText(/mañana hay más/i)).toBeInTheDocument();
    expect(free()).toBeEnabled();
  });
  it('recuerda el regalo sin usar y, ya usado, deja comprar', async () => {
    returning();
    savePackCode(CODE);
    routes.status = packStatus('trial', 1, 1);
    const unused = render(<App />);
    expect(await screen.findByText(/de regalo/)).toBeInTheDocument();
    expect(screen.queryByText(/4\.900/)).not.toBeInTheDocument();
    unused.unmount();

    routes.status = packStatus('trial', 1, 0);
    render(<App />);
    expect(
      await screen.findByRole('button', { name: 'Comprar por $4.900' }),
    ).toBeInTheDocument();
  });
  it('un regalo que tarda no saca a nadie de la pausa que empezó', async () => {
    returning();
    let answer!: (value: Response) => void;
    routes.trial = () => new Promise((resolve) => (answer = resolve));
    render(<App />);
    fireEvent.click(free()!);
    fireEvent.click(screen.getByRole('button', { name: /^Empezar ahora/ }));
    await act(async () => answer(await reply({ code: CODE }, 201)));
    await waitFor(() => expect(getPackCode()).toBe(CODE));
    await act(async () => {});
    expect(screen.queryByText('Tu privacidad')).not.toBeInTheDocument();
  });
  it.each(['return', 'closing'] as const)(
    'con la ayuda o su pregunta abierta, un pedido que tarda no mueve nada (%s)',
    async (place) => {
      for (const help of [{ safetySeen: true }, { hasSafetyQuestion: true }]) {
        removePackCode();
        let answer!: (value: Response) => void;
        routes.trial = () => new Promise((resolve) => (answer = resolve));
        const session = api();
        const view = render(<PackCard sessionApi={session} place={place} />);
        fireEvent.click(
          await screen.findByRole('button', { name: 'Probar una gratis' }),
        );
        view.rerender(<PackCard sessionApi={{ ...session, ...help }} place={place} />);
        await act(async () => answer(await reply({ code: CODE }, 201)));
        await waitFor(() => expect(getPackCode()).toBe(CODE));
        await act(async () => {});
        expect(session.setStep).not.toHaveBeenCalled();
        expect(session.setUseAiEngine).not.toHaveBeenCalled();
        view.unmount();
      }
    },
  );
  it('si al tocar Comprar el pago ya estaba hecho, muestra sus pausas', async () => {
    returning();
    savePackCode(CODE);
    routes.status = packStatus('trial', 1, 0);
    routes.checkout = () => reply({ code: CODE, checkoutUrl: null });
    const { container } = render(<App />);
    const buy = await screen.findByRole('button', { name: /comprar/i });
    routes.status = packStatus('paid', 5, 5);
    fireEvent.click(buy);
    expect(await screen.findByText(/te quedan 5 pausas/i)).toBeInTheDocument();
    expect(screen.getByText('Tu código')).toBeInTheDocument();
    expect(container.querySelectorAll('.pack-card')).toHaveLength(1);
  });
  it('a quien compró le muestra una sola tarjeta, la de sus pausas', async () => {
    returning();
    savePackCode(CODE);
    routes.status = packStatus('paid', 5, 3);
    const { container } = render(<App />);
    expect(await screen.findByText(/te quedan 3 pausas/i)).toBeInTheDocument();
    await act(async () => {});
    expect(container.querySelectorAll('.pack-card')).toHaveLength(1);
  });
});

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
  it('con la venta en pausa no cobra ni regala, pero deja usar lo pagado', async () => {
    routes.offer = () =>
      reply({ enabled: true, sales: false, priceArs: 4900, credits: 5 });
    const { unmount } = render(<PackCard sessionApi={api()} place="closing" />);
    expect(await screen.findByText('Ya tengo un código')).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: /Probar|Comprar/ }),
    ).not.toBeInTheDocument();
    unmount();

    savePackCode(CODE);
    routes.status = packStatus('paid', 0, 0);
    const pending = render(<PackCard sessionApi={api()} place="home" />);
    expect(await screen.findByText(/no pagues ahora/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Ya pagué' })).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: /Mercado Pago/ }),
    ).not.toBeInTheDocument();
    pending.unmount();

    routes.status = packStatus('paid', 5, 3);
    render(<PackCard sessionApi={api()} place="home" />);
    expect(
      await screen.findByRole('button', { name: 'Crear una pausa nueva' }),
    ).toBeInTheDocument();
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
    // El comprador ve otro nombre en Mercado Pago: se avisa antes de pagar.
    expect(screen.getByText(/TrasteFiel/)).toBeInTheDocument();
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
    routes.offer = () =>
      reply({ enabled: true, sales: true, priceArs: 4900, credits: 5 });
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

describe('visita', () => {
  const progress = {
    duration: 3 as const,
    voiceVariant: 'es-AR' as const,
    intention: 'calmar-ritmo' as const,
    style: 'respiracion-natural' as const,
    moment: 'ahora' as const,
    experience: 'basica' as const,
    meditationCompleted: true,
    meditationCount: 1,
  };
  it('después de la ayuda, recargar no vuelve a ofrecer nada', async () => {
    saveGuestProgress({ ...progress, step: 'summary' });
    savePackCode(CODE);
    routes.status = packStatus('paid', 5, 5);
    const { result, unmount } = renderHook(() => useSession());
    act(() => result.current.setStep('safety'));
    expect(result.current.safetySeen).toBe(true);
    unmount();
    expect(renderHook(() => useSession()).result.current.safetySeen).toBe(true);
    expect(Object.values(sessionStorage)).not.toContain('safety');
  });
  it('con el paquete apagado no guarda nada de la ayuda', () => {
    vi.stubEnv('VITE_PACKS_ENABLED', '');
    const { result } = renderHook(() => useSession());
    act(() => result.current.setStep('safety'));
    expect(sessionStorage).toHaveLength(0);
  });
  it('con una de regalo se puede ir y volver entre las dos opciones', async () => {
    savePackCode(CODE);
    routes.status = packStatus('trial', 1, 1);
    saveGuestProgress({ ...progress, step: 'summary' });
    const { result } = renderHook(() => useSession());
    act(() => result.current.setUseAiEngine(true));
    const view = render(<SummaryStep sessionApi={result.current} />);
    act(() => result.current.setUseAiEngine(false));
    view.rerender(<SummaryStep sessionApi={result.current} />);
    expect(screen.getByLabelText(/con ayuda de inteligencia/i)).toBeInTheDocument();
    view.unmount();
    // Tras recargar, la de regalo se vuelve a ofrecer en el resumen.
    render(<SummaryStep sessionApi={result.current} />);
    expect(
      await screen.findByRole('button', { name: 'Crear una pausa nueva' }),
    ).toBeInTheDocument();
  });
});

describe('quitar el código', () => {
  it('también se puede con una pausa de regalo', async () => {
    savePackCode(CODE);
    routes.status = packStatus('trial', 1, 0);
    render(<PackCard sessionApi={api()} place="closing" />);
    fireEvent.click(await screen.findByRole('button', { name: /quitarlo de acá/i }));
    expect(getPackCode()).toBeNull();
  });
  it('al borrar la sesión se ofrece quitarlo, aun sin conexión', () => {
    savePackCode(CODE);
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('caído')));
    render(<DeletedStep sessionApi={{ ...api(), isSessionEmpty: true }} />);
    expect(screen.getByText(CODE)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Quitar también el código' }));
    expect(getPackCode()).toBeNull();
    expect(screen.queryByText(CODE)).not.toBeInTheDocument();
  });
});

it('sólo ofrece IA si el servidor usa a Anthropic, como dice el permiso', async () => {
  const health = (body: unknown) => {
    routes.health = () => reply(body);
    return createAiProvider().isAvailable();
  };
  expect(await health({ aiEnabled: true })).toBe(false);
  expect(await health({ aiEnabled: true, aiProvider: 'anthropic' })).toBe(true);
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
  const script = generateScript(context.checkIn, new Set(), {
    sessionProcessing: true,
    contextSources: [],
  });
  const usesSent = () =>
    vi
      .mocked(fetch)
      .mock.calls.filter(([url]) => String(url).endsWith('generate-script'))
      .map(([, init]) => (init!.headers as Record<string, string>)['X-Pausa-Use']);

  it('si la app descarta el guion, avisa para no gastar la pausa', async () => {
    savePackCode(CODE);
    routes['generate-script'] = () =>
      reply({ script: { ...script, usedDetails: ['inventado'] } });
    routes.reject = () => Promise.resolve(new Response(null, { status: 204 }));
    expect((await createAiProvider().generate(context)).fallbackUsed).toBe(true);
    const [, init] = vi
      .mocked(fetch)
      .mock.calls.find(([url]) => String(url).endsWith('/reject'))!;
    expect(JSON.parse(String(init!.body))).toEqual({
      code: CODE,
      useId: usesSent()[0],
    });
    // Un guion que sirve o una falla del servidor no avisan nada.
    vi.mocked(fetch).mockClear();
    routes['generate-script'] = () => reply({ script });
    await createAiProvider().generate(context);
    routes['generate-script'] = () => reply({}, 500);
    await createAiProvider().generate(context);
    expect(
      vi.mocked(fetch).mock.calls.some(([url]) => String(url).endsWith('/reject')),
    ).toBe(false);
  });
  it('si se pierde antes de escucharla, repetirla no gasta otra', async () => {
    savePackCode(CODE);
    routes['generate-script'] = () => reply({ script });
    routes.status = packStatus('trial', 1, 0);
    expect((await createAiProvider().generate(context)).engine).toBe('ai');
    render(<PackCard sessionApi={api()} place="form" />);
    expect(
      await screen.findByRole('button', { name: 'Volver a crearla' }),
    ).toBeInTheDocument();
    await createAiProvider().generate(context);
    finishPackUse();
    await createAiProvider().generate(context);
    const [first, second, third] = usesSent();
    expect(second).toBe(first);
    expect(third).not.toBe(first);
  });
  it('agotados los intentos de una pausa, usa otra una sola vez', async () => {
    savePackCode(CODE);
    let calls = 0;
    routes['generate-script'] = () =>
      (calls += 1) === 1 ? reply({ error: 'PACK_USE_SPENT' }, 409) : reply({ script });
    expect((await createAiProvider().generate(context)).engine).toBe('ai');
    expect(new Set(usesSent()).size).toBe(2);
    routes['generate-script'] = () => reply({ error: 'PACK_USE_SPENT' }, 409);
    vi.mocked(fetch).mockClear();
    expect((await createAiProvider().generate(context)).fallbackUsed).toBe(true);
    expect(usesSent()).toHaveLength(2);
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
