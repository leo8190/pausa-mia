/**
 * Recordatorio en el calendario de cada persona. La app no guarda la fecha ni avisa
 * nada: arma un archivo en el dispositivo y no se lo manda a nadie.
 *
 * El evento lleva siempre el mismo texto, sin la pausa elegida ni nada personal: un
 * calendario suele estar a la vista de otros.
 */
const RETURN_URL = 'https://leo8190.github.io/pausa-mia/?pm_source=recordatorio';
/** Abre la portada con el recordatorio a mano, para quien viene de otra app. */
const REMINDER_PARAM = 'recordar';
export const REMINDER_URL = `https://leo8190.github.io/pausa-mia/?${REMINDER_PARAM}=1`;
const TITLE = 'Un rato para mí';
const DETAILS = `Abrí tu pausa: ${RETURN_URL}`;
const EVENT_MINUTES = 10;

export function isReminderLink(search: string): boolean {
  return new URLSearchParams(search).get(REMINDER_PARAM) === '1';
}

/** Al salir de la portada el enlace ya cumplió: recargar no vuelve a ofrecerlo. */
export function removeReminderFromAddress(): void {
  const url = new URL(window.location.href);
  if (!url.searchParams.has(REMINDER_PARAM)) return;
  url.searchParams.delete(REMINDER_PARAM);
  window.history.replaceState(window.history.state, '', url);
}

/** Mañana a esta hora, redondeado para abajo a 5 minutos: nunca salta de día. */
export function reminderDate(now = new Date()): Date {
  return new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate() + 1,
    now.getHours(),
    Math.floor(now.getMinutes() / 5) * 5,
  );
}

export function reminderLabel(date: Date): string {
  const day = new Intl.DateTimeFormat('es-AR', {
    weekday: 'long',
    day: 'numeric',
  }).format(date);
  return `${day.replace(',', '')} a las ${twoDigits(date.getHours())}:${twoDigits(date.getMinutes())}`;
}

function twoDigits(value: number): string {
  return String(value).padStart(2, '0');
}

/** Hora local sin zona: el calendario usa la de la persona. */
function calendarStamp(date: Date): string {
  const day = `${date.getFullYear()}${twoDigits(date.getMonth() + 1)}${twoDigits(date.getDate())}`;
  return `${day}T${twoDigits(date.getHours())}${twoDigits(date.getMinutes())}00`;
}

function eventEnd(start: Date): Date {
  // En hora local: sumar milisegundos daría un fin anterior al inicio al cambiar la hora.
  return new Date(
    start.getFullYear(),
    start.getMonth(),
    start.getDate(),
    start.getHours(),
    start.getMinutes() + EVENT_MINUTES,
  );
}

/** Archivo iCalendar (RFC 5545) (Google, Apple, Outlook), con aviso a la hora justa. */
export function calendarFile(start: Date, now = new Date()): string {
  const utcNow = now.toISOString().replace(/[-:]|\.\d+/g, '');
  return [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Pausa Mia//Recordatorio//ES',
    'BEGIN:VEVENT',
    `UID:${calendarStamp(start)}@pausa-mia`,
    `DTSTAMP:${utcNow}`,
    `DTSTART:${calendarStamp(start)}`,
    `DTEND:${calendarStamp(eventEnd(start))}`,
    `SUMMARY:${TITLE}`,
    `DESCRIPTION:${DETAILS.replace(': ', ':\r\n  ')}`,
    'BEGIN:VALARM',
    'ACTION:DISPLAY',
    `DESCRIPTION:${TITLE}`,
    'TRIGGER:PT0M',
    'END:VALARM',
    'END:VEVENT',
    'END:VCALENDAR',
    '',
  ].join('\r\n');
}
