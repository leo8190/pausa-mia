import { useId, useState } from 'react';
import type { SessionApi } from '../hooks/useSession';
import { useAddToHome } from '../hooks/useAddToHome';
import { loadGuestProgress } from '../lib/guestProgressStorage';
import { isInAppBrowser, openInBrowserUrl } from '../lib/inAppBrowser';
import {
  calendarFile,
  REMINDER_URL,
  reminderDate,
  reminderLabel,
} from '../lib/reminder';

function downloadCalendarFile(start: Date) {
  const url = URL.createObjectURL(
    new Blob([calendarFile(start)], { type: 'text/calendar;charset=utf-8' }),
  );
  const link = document.createElement('a');
  link.href = url;
  link.download = 'pausa-mia.ics';
  document.body.append(link);
  link.click();
  link.remove();
  // Algunos navegadores leen el archivo después del toque.
  window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

/** Dejarse anotada la próxima pausa. Una sola vez: nada de avisos que se repiten. */
export function ReminderCard({
  sessionApi,
  arriving = false,
}: {
  sessionApi: SessionApi;
  /** Llegó por el enlace que se dio en otra app: acá todavía no hay ninguna pausa. */
  arriving?: boolean;
}) {
  const id = useId();
  const [start, setStart] = useState(() => reminderDate());
  const [downloaded, setDownloaded] = useState(false);
  const { canPrompt, promptInstall } = useAddToHome();
  const [installed, setInstalled] = useState(false);
  // Igual que el regalo: después de la pantalla de ayuda no se le pide nada a la persona.
  if (!sessionApi.canOfferGift || (!arriving && !loadGuestProgress())) return null;
  if (sessionApi.session.wouldRepeat === false) return null;
  if (isInAppBrowser()) return <OpenOutsideCard />;

  return (
    <section className="closing-offer" aria-labelledby={`${id}-title`}>
      <h3 id={`${id}-title`}>¿Otro rato para vos mañana?</h3>
      <p id={`${id}-help`} className="field-hint">
        Anotalo en tu calendario para el {reminderLabel(start)}. Después podés cambiar
        la hora. No dice qué pausa hiciste.
      </p>
      <button
        type="button"
        className="btn btn-secondary"
        aria-describedby={`${id}-help`}
        onClick={() => {
          // La pestaña pudo quedar abierta desde otro día.
          const next = reminderDate();
          setStart(next);
          downloadCalendarFile(next);
          setDownloaded(true);
        }}
      >
        Anotar en mi calendario
      </button>
      {canPrompt && (
        <button
          type="button"
          className="btn btn-ghost"
          onClick={() => void promptInstall().then(setInstalled)}
        >
          Dejar el ícono en mi inicio
        </button>
      )}
      <p className="field-hint" role="status">
        {installed && 'Listo: buscá el ícono de Pausa Mía en tu teléfono. '}
        {downloaded &&
          'Abrí el archivo «pausa-mia» que se descargó para agregarlo. Si no bajó, probá desde Chrome o Safari.'}
      </p>
    </section>
  );
}

/** Adentro de Instagram o Facebook el archivo no baja: primero hay que salir de ahí. */
function OpenOutsideCard() {
  const id = useId();
  const [result, setResult] = useState<'idle' | 'copied' | 'manual'>('idle');
  const browserUrl = openInBrowserUrl(REMINDER_URL);

  async function copy() {
    try {
      await navigator.clipboard.writeText(REMINDER_URL);
      setResult('copied');
    } catch {
      setResult('manual');
    }
  }

  return (
    <section className="closing-offer" aria-labelledby={`${id}-title`}>
      <h3 id={`${id}-title`}>¿Otro rato para vos mañana?</h3>
      <p id={`${id}-help`} className="field-hint">
        Estás adentro de otra app y desde acá no se puede anotar en tu calendario.{' '}
        {browserUrl
          ? 'Abrí Pausa Mía en tu navegador y anotalo ahí.'
          : 'Copiá el enlace, pegalo en tu navegador y anotalo ahí.'}
      </p>
      {browserUrl && (
        <a
          className="btn btn-secondary"
          href={browserUrl}
          aria-describedby={`${id}-help`}
        >
          Abrir en mi navegador
        </a>
      )}
      <button
        type="button"
        className={`btn ${browserUrl ? 'btn-ghost' : 'btn-secondary'}`}
        aria-describedby={`${id}-help`}
        onClick={() => void copy()}
      >
        Copiar enlace
      </button>
      <p className="field-hint" role="status">
        {result === 'copied' && 'Enlace copiado. Pegalo en Chrome o Safari.'}
        {result === 'manual' && 'No pudimos copiarlo. Copiá este enlace:'}
      </p>
      {result === 'manual' && (
        <input
          type="text"
          className="gift-pause-link"
          aria-label="Enlace para abrir en tu navegador"
          value={REMINDER_URL}
          readOnly
          onFocus={(event) => event.currentTarget.select()}
        />
      )}
    </section>
  );
}
