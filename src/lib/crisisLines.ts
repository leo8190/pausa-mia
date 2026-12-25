/**
 * Líneas de ayuda fuera de Argentina para la pantalla de ayuda. Cada una se leyó en
 * su fuente oficial el 25/12/2026: no sumar ni cambiar un número sin hacer lo mismo.
 */
export interface CrisisLine {
  country: string;
  /** Como se muestra. */
  phone: string;
  /** Como se marca. */
  dial: string;
  note: string;
  source: string;
}

export const CRISIS_LINES: CrisisLine[] = [
  {
    country: 'Chile',
    phone: '*4141',
    dial: '*4141',
    note: 'Gratis, las 24 horas, desde un celular. Si al tocarlo no llama, marcalo a mano.',
    source: 'https://www.minsal.cl/linea-de-atencion-4141-no-estas-solo-no-estas-sola/',
  },
  {
    country: 'Colombia',
    phone: '106',
    dial: '106',
    note: 'Gratis. En algunos lugares puede no atender las 24 horas. Si no responden, llamá al 123.',
    source: 'https://minsalud.gov.co/salud/publica/salud-mental/Paginas/linea-106.aspx',
  },
  {
    country: 'España',
    phone: '024',
    dial: '024',
    note: 'Gratis, las 24 horas. Emergencias: 112.',
    source: 'https://www.sanidad.gob.es/linea024/home.htm',
  },
  {
    country: 'Estados Unidos',
    phone: '988',
    dial: '988',
    note: 'Gratis. Para hablar en español, marcá 2.',
    source: 'https://988lifeline.org/get-help/what-to-expect/',
  },
  {
    country: 'México',
    phone: '800 911 2000',
    dial: '8009112000',
    note: 'Gratis, las 24 horas.',
    source: 'https://www.gob.mx/conasama/articulos/linea-de-la-vida-800-911-2000',
  },
  {
    country: 'Perú',
    phone: '113',
    dial: '113',
    note: 'Gratis, las 24 horas. Elegí la opción 5, salud mental.',
    source: 'https://www.gob.pe/555',
  },
  {
    country: 'Uruguay',
    phone: '0800 0767',
    dial: '08000767',
    note: 'Gratis, las 24 horas.',
    source:
      'https://www.gub.uy/presidencia/comunicacion/noticias/dia-nacional-prevencion-suicidio-2026',
  },
];
