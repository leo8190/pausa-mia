import { useCallback, useEffect, useState } from 'react';
import type { SessionApi } from '../hooks/useSession';
import {
  PackRequestError,
  fetchPackOffer,
  fetchPackStatus,
  formatArs,
  getPackCode,
  hasUnheardPackPause,
  normalizePackCode,
  packsEnabled,
  removePackCode,
  savePackCode,
  startPackCheckout,
  startPackTrial,
  type PackOffer,
  type PackStatus,
} from '../lib/pack';

const CONNECTION_ERROR = 'No pudimos conectar. Probá de nuevo en un rato.';

const ERROR_MESSAGES: Record<string, string> = {
  TRIALS_EXHAUSTED: 'Por hoy se terminaron las pausas de regalo. Mañana hay más.',
  SALES_PAUSED: 'Ahora no estamos vendiendo pausas. No se te cobró nada.',
};

interface PackCardProps {
  sessionApi: SessionApi;
  /**
   * closing: cualquiera, al terminar una pausa. home: quien compró o está pagando.
   * form: quien tiene pausas, de regalo o compradas, y no eligió usarlas.
   */
  place: 'closing' | 'home' | 'form';
}

export function PackCard(props: PackCardProps) {
  if (!packsEnabled() || props.sessionApi.safetySeen) return null;
  if (props.place !== 'closing' && !getPackCode()) return null;
  return <PackCardContent {...props} />;
}

function PackCardContent({ sessionApi, place }: PackCardProps) {
  const [offer, setOffer] = useState<PackOffer | null>(null);
  const [status, setStatus] = useState<PackStatus | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [typedCode, setTypedCode] = useState('');

  const load = useCallback(async () => {
    const code = getPackCode();
    const [nextOffer, nextStatus] = await Promise.all([
      fetchPackOffer(),
      code
        ? fetchPackStatus(code).catch((error: unknown) => {
            // Un código que el servidor no conoce no sirve para nada.
            if (error instanceof PackRequestError && error.code === 'PACK_NOT_FOUND') {
              removePackCode();
              return null;
            }
            throw error;
          })
        : null,
    ]);
    return { nextOffer, nextStatus };
  }, []);

  useEffect(() => {
    let active = true;
    load()
      .then(({ nextOffer, nextStatus }) => {
        if (!active) return;
        setOffer(nextOffer);
        setStatus(nextStatus);
      })
      .catch(() => {
        // Quien pagó tiene que saber que sus pausas siguen ahí.
        if (active && getPackCode()) setMessage(CONNECTION_ERROR);
      })
      .finally(() => {
        if (active) setLoaded(true);
      });
    return () => {
      active = false;
    };
  }, [load]);

  const run = async (action: () => Promise<void>) => {
    if (busy) return;
    setBusy(true);
    setMessage('');
    try {
      await action();
    } catch (error) {
      const reason = error instanceof PackRequestError ? error.code : '';
      setMessage(ERROR_MESSAGES[reason] ?? CONNECTION_ERROR);
    } finally {
      setBusy(false);
    }
  };

  const refresh = () =>
    run(async () => {
      const { nextOffer, nextStatus } = await load();
      setOffer(nextOffer);
      setStatus(nextStatus);
      if (nextStatus && !nextStatus.paid)
        setMessage('Todavía no vemos el pago. Puede tardar unos minutos.');
    });

  const createPause = () => {
    sessionApi.setUseAiEngine(true);
    sessionApi.setStep(sessionApi.isConsentValid ? 'checkin' : 'consent');
  };

  const tryFree = () =>
    run(async () => {
      await startPackTrial();
      createPause();
    });

  const buy = () =>
    run(async () => {
      const url = await startPackCheckout();
      if (url) window.location.assign(url);
      else {
        const { nextStatus } = await load();
        setStatus(nextStatus);
      }
    });

  const applyTypedCode = () =>
    run(async () => {
      const code = normalizePackCode(typedCode);
      if (!code) {
        setMessage('Ese código no tiene el formato PAUSA-XXXX-XXXX-XXXX.');
        return;
      }
      try {
        const next = await fetchPackStatus(code);
        savePackCode(code);
        setStatus(next);
        setTypedCode('');
      } catch (error) {
        if (!(error instanceof PackRequestError) || error.code !== 'PACK_NOT_FOUND')
          throw error;
        setMessage('No encontramos ese código. Revisalo y probá de nuevo.');
      }
    });

  const code = getPackCode();
  const isPaidPack = status?.kind === 'paid';
  if (!loaded || (!offer && !message)) return null;
  if (place === 'home' && !isPaidPack && !message) return null;

  const pending = isPaidPack && !status.paid;
  const unheard = (status?.credits ?? 0) > 0 && hasUnheardPackPause();
  const canCreate = unheard || (status?.remaining ?? 0) > 0;
  if (place === 'form' && !canCreate) return null;
  const buyButton = offer?.sales && (
    <>
      <button
        type="button"
        className={`btn ${pending ? 'btn-secondary' : 'btn-primary'}`}
        disabled={busy}
        onClick={buy}
      >
        {pending ? 'Volver a Mercado Pago' : `Comprar por ${formatArs(offer.priceArs)}`}
      </button>
      <p className="field-hint">
        Precio final, en pesos. Pagás una sola vez con Mercado Pago: no es una
        suscripción. Ahí vas a ver «TrasteFiel», el nombre de la cuenta que cobra.{' '}
        <a href={`${import.meta.env.BASE_URL}paquete/`}>Condiciones</a>
      </p>
    </>
  );

  return (
    <section className="pack-card" aria-labelledby="pack-title">
      {!offer ? (
        <h3 id="pack-title">Tus pausas</h3>
      ) : pending ? (
        <>
          <h3 id="pack-title">Estamos esperando tu pago</h3>
          <p>
            Si ya pagaste, tocá «Ya pagué».{' '}
            {offer.sales
              ? 'Si no, podés retomarlo cuando quieras.'
              : 'Si no, no pagues ahora: la venta está en pausa.'}
          </p>
          <button
            type="button"
            className="btn btn-primary"
            disabled={busy}
            onClick={refresh}
          >
            Ya pagué
          </button>
          {buyButton}
        </>
      ) : canCreate ? (
        <>
          <h3 id="pack-title">
            {unheard
              ? 'Tu última pausa quedó sin escuchar'
              : !isPaidPack
                ? 'Tenés una pausa escrita para vos, de regalo'
                : status.remaining === 1
                  ? 'Te queda 1 pausa escrita para vos'
                  : `Te quedan ${status?.remaining} pausas escritas para vos`}
          </h3>
          {unheard && <p>Podés volver a crearla sin gastar otra.</p>}
          <button type="button" className="btn btn-primary" onClick={createPause}>
            {unheard ? 'Volver a crearla' : 'Crear una pausa nueva'}
          </button>
        </>
      ) : !offer.sales ? (
        <>
          <h3 id="pack-title">Pausas escritas de cero para vos</h3>
          <p>
            Ahora no hay nuevas. Si ya tenés un paquete, lo podés usar con tu código.
            Las pausas de siempre siguen gratis.
          </p>
        </>
      ) : status ? (
        <>
          <h3 id="pack-title">{offer.credits} pausas escritas de cero para vos</h3>
          <ul>
            <li>Un texto nuevo cada vez, a partir de lo que elegís contar.</li>
            <li>De 1 a 10 minutos, en la voz que prefieras.</li>
            <li>No vencen. Las pausas de siempre siguen gratis.</li>
          </ul>
          {buyButton}
        </>
      ) : (
        <>
          <h3 id="pack-title">¿Probás una escrita de cero para vos?</h3>
          <p>
            La que escuchaste se arma con frases ya escritas. Esta la escribe una
            inteligencia artificial en el momento, con lo que elijas contar. La primera
            es gratis.
          </p>
          <button
            type="button"
            className="btn btn-primary"
            disabled={busy}
            onClick={tryFree}
          >
            Probar una gratis
          </button>
        </>
      )}

      <p role="status" className="pack-message">
        {message}
      </p>
      {!offer && message && (
        <button
          type="button"
          className="btn btn-secondary"
          disabled={busy}
          onClick={refresh}
        >
          Reintentar
        </button>
      )}

      {code && status && (
        <details className="collapsible-details">
          <summary>Tu código</summary>
          <p>
            <strong className="pack-code">{code}</strong>
          </p>
          <p className="field-hint">
            Guardalo: sirve para usar tus pausas en otro dispositivo. No tiene tu nombre
            ni tus respuestas.
          </p>
          <button
            type="button"
            className="btn btn-ghost btn-small"
            onClick={() => {
              removePackCode();
              setStatus(null);
            }}
          >
            Ya lo guardé, quitarlo de acá
          </button>
        </details>
      )}
      {offer && !isPaidPack && (
        <details className="collapsible-details">
          <summary>Ya tengo un código</summary>
          <form
            onSubmit={(event) => {
              event.preventDefault();
              void applyTypedCode();
            }}
          >
            <label htmlFor="pack-code-input">Código del paquete</label>
            <input
              id="pack-code-input"
              type="text"
              autoComplete="off"
              autoCapitalize="characters"
              placeholder="PAUSA-XXXX-XXXX-XXXX"
              value={typedCode}
              onChange={(event) => setTypedCode(event.target.value)}
            />
            <button
              type="submit"
              className="btn btn-secondary btn-small"
              disabled={busy}
            >
              Usar código
            </button>
          </form>
        </details>
      )}
    </section>
  );
}
