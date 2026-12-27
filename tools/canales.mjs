/** Enlace y totales de cada canal de difusión. Uso: npm run canales */
import { fileURLToPath } from 'node:url';

const SITE_URL = 'https://leo8190.github.io/pausa-mia/';
const COUNTER_URL = 'https://abacus.jasoncameron.dev/get/pausa-mia-app';
/** Abacus corta a las 30 lecturas y vuelve a responder tras 10 segundos sin pedidos. */
const RATE_LIMIT_WAIT_MS = 11_000;

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export const MILESTONES = {
  inicio: 'empezaron',
  escuchada: 'pausas',
  completa: 'terminadas',
  volvio: 'volvieron',
};

export const CHANNELS = [
  // El regalo abre directo la pausa de un minuto.
  { name: 'WhatsApp a conocidos', source: 'whatsapp', pause: 'un-minuto' },
  { name: 'iProfesional', source: 'iprofesional' },
  { name: "WWWhat's New", source: 'wwwhatsnew' },
  { name: 'TikTok', source: 'tiktok' },
  { name: 'YouTube', source: 'youtube' },
  { name: 'Asociación Mindfulness Argentina', source: 'mindfulness' },
  { name: 'sysarmy', source: 'sysarmy' },
  { name: 'App Store (enlace a la web)', source: 'appstore' },
  { name: 'Product Hunt', source: 'producthunt' },
  { name: 'AlternativeTo', source: 'alternativeto' },
  { name: 'Shipitsoon', source: 'shipitsoon' },
];

/** Para comparar: lo que llega sin un enlace de la lista. */
const OTHER_SOURCES = [
  { name: 'Sin enlace propio', source: 'directo' },
  { name: 'Regalos entre personas', source: 'shared' },
  { name: 'Guías escritas', source: 'buscador' },
  { name: 'Recordatorio', source: 'recordatorio' },
  { name: 'Ícono en el inicio', source: 'icono' },
];

export function channelUrl({ source, pause }) {
  const url = new URL(SITE_URL);
  if (pause) url.searchParams.set('pausa', pause);
  url.searchParams.set('pm_source', source);
  return url.href;
}

/** 404 es «todavía nadie». Cualquier otra falla se muestra como «?», nunca como cero. */
export async function readTotal(milestone, source, fetchImpl = fetch, pause = wait) {
  const read = () =>
    fetchImpl(`${COUNTER_URL}/v1-${milestone}-${source}`, {
      signal: AbortSignal.timeout(10_000),
    });
  try {
    let response = await read();
    if (response.status === 429) {
      await pause(RATE_LIMIT_WAIT_MS);
      response = await read();
    }
    if (response.status === 404) return 0;
    if (!response.ok) return '?';
    const { value } = await response.json();
    return Number.isInteger(value) ? value : '?';
  } catch {
    return '?';
  }
}

async function main() {
  console.log('Enlaces\n');
  for (const channel of CHANNELS)
    console.log(`${channel.name}: ${channelUrl(channel)}`);

  const table = {};
  for (const { name, source } of [...CHANNELS, ...OTHER_SOURCES]) {
    table[name] = {};
    for (const [milestone, label] of Object.entries(MILESTONES)) {
      table[name][label] = await readTotal(milestone, source);
    }
  }
  console.log('\nTotales de quienes dieron permiso (un piso, no el total real)\n');
  console.table(table);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await main();
