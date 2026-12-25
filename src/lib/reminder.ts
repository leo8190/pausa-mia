/**
 * Recordatorio en el calendario de cada persona. La app no guarda la fecha ni avisa
 * nada: abre Google Calendar con el evento escrito o arma un archivo para los demás.
 *
 * El evento lleva siempre el mismo texto, sin la pausa elegida ni nada personal: un
 * calendario suele estar a la vista de otros.
 */
const RETURN_URL = 'https://leo8190.github.io/pausa-mia/?pm_source=recordatorio';
const TITLE = 'Un rato para mí';
const DETAILS = `Abrí tu pausa: ${RETURN_URL}`;
const EVENT_MINUTES = 10;

/** Mañana a esta hora, redondeado a 5 minutos. */
export function reminderDate(now = new Date()): Date {
  return new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate() + 1,
    now.getHours(),
    Math.round(now.getMinutes() / 5) * 5,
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
  return new Date(start.getTime() + EVENT_MINUTES * 60_000);
}

export function googleCalendarUrl(start: Date): string {
  const params = new URLSearchParams({
    action: 'TEMPLATE',
    text: TITLE,
    details: DETAILS,
    dates: `${calendarStamp(start)}/${calendarStamp(eventEnd(start))}`,
  });
  return `https://calendar.google.com/calendar/render?${params}`;
}

/** Archivo iCalendar (RFC 5545) para Apple, Outlook y otros, con aviso a la hora justa. */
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
