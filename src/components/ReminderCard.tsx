import { useId, useState } from 'react';
import type { SessionApi } from '../hooks/useSession';
import { loadGuestProgress } from '../lib/guestProgressStorage';
import { calendarFile, reminderDate, reminderLabel } from '../lib/reminder';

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
export function ReminderCard({ sessionApi }: { sessionApi: SessionApi }) {
  const id = useId();
  const [start, setStart] = useState(() => reminderDate());
  const [downloaded, setDownloaded] = useState(false);
  // Igual que el regalo: después de la pantalla de ayuda no se le pide nada a la persona.
  if (!sessionApi.canOfferGift || !loadGuestProgress()) return null;
  if (sessionApi.session.wouldRepeat === false) return null;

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
      <p className="field-hint" role="status">
        {downloaded &&
          'Abrí el archivo «pausa-mia» que se descargó para agregarlo. Si no bajó, probá desde Chrome o Safari.'}
      </p>
    </section>
  );
}
