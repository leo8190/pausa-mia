import { useId, useState } from 'react';
import type { SessionApi } from '../hooks/useSession';
import { loadGuestProgress } from '../lib/guestProgressStorage';
import {
  calendarFile,
  googleCalendarUrl,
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
export function ReminderCard({ sessionApi }: { sessionApi: SessionApi }) {
  const id = useId();
  const [start] = useState(() => reminderDate());
  const [downloaded, setDownloaded] = useState(false);
  // Igual que el regalo: después de la pantalla de ayuda no se le pide nada a la persona.
  if (!sessionApi.canOfferGift || !loadGuestProgress()) return null;
  if (sessionApi.session.wouldRepeat === false) return null;

  return (
    <section className="closing-offer" aria-labelledby={`${id}-title`}>
      <h3 id={`${id}-title`}>¿Otro rato para vos mañana?</h3>
      <p id={`${id}-help`} className="field-hint">
        Anotalo en tu calendario para el {reminderLabel(start)}. Podés cambiar la hora
        antes de guardarlo. No dice qué pausa hiciste.
      </p>
      <a
        className="btn btn-secondary"
        href={googleCalendarUrl(start)}
        target="_blank"
        rel="noopener noreferrer"
        aria-describedby={`${id}-help`}
      >
        Anotar en Google Calendar
      </a>
      <button
        type="button"
        className="btn btn-secondary btn-small"
        aria-describedby={`${id}-help`}
        onClick={() => {
          downloadCalendarFile(start);
          setDownloaded(true);
        }}
      >
        Uso otro calendario
      </button>
      <p className="field-hint" role="status">
        {downloaded && 'Descargamos el evento. Abrí el archivo para agregarlo.'}
      </p>
    </section>
  );
}
