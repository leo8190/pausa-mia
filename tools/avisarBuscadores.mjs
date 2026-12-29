/**
 * Avisa a los buscadores qué páginas hay (IndexNow: Bing y otros; Google no participa).
 * Uso: npm run buscadores             comprueba y no manda nada
 *      npm run buscadores -- --enviar manda las direcciones públicas del sitemap
 */
import { fileURLToPath } from 'node:url';

export const SITE_URL = 'https://leo8190.github.io/pausa-mia/';
/** No es un secreto: el protocolo pide publicarla en el sitio, en public/<clave>.txt. */
export const KEY = '77d1561164771824341f6db8cc39ec6c';
/** Bing dice 403 si no valida la clave; otros contestan 202 aunque la rechacen. */
const ENDPOINT = 'https://www.bing.com/indexnow';

const get = (fetchImpl, url) => fetchImpl(url, { signal: AbortSignal.timeout(15_000) });

export function buildNotice(sitemap) {
  const urlList = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map(([, url]) => url);
  if (urlList.length === 0) throw new Error('El sitemap no tiene direcciones.');
  // Una clave en una subcarpeta sólo vale para lo que está adentro.
  const outside = urlList.filter((url) => !url.startsWith(SITE_URL));
  if (outside.length > 0) throw new Error(`Fuera del sitio: ${outside.join(', ')}`);
  return {
    host: new URL(SITE_URL).host,
    key: KEY,
    keyLocation: `${SITE_URL}${KEY}.txt`,
    urlList,
  };
}

/** Todo se lee de la web publicada: avisar de una página que no abre no sirve. */
export async function checkPublished(fetchImpl = fetch) {
  const sitemap = await get(fetchImpl, `${SITE_URL}sitemap.xml`);
  if (!sitemap.ok) throw new Error(`El sitemap responde ${sitemap.status}.`);
  const notice = buildNotice(await sitemap.text());

  const key = await get(fetchImpl, notice.keyLocation);
  if (!key.ok || (await key.text()).trim() !== KEY)
    throw new Error('La clave no está publicada.');

  const statuses = await Promise.all(
    notice.urlList.map(async (url) => [url, (await get(fetchImpl, url)).status]),
  );
  const broken = statuses.filter(([, status]) => status !== 200);
  if (broken.length > 0) throw new Error(`No abren: ${broken.join(' · ')}`);
  return notice;
}

export async function sendNotice(notice, fetchImpl = fetch) {
  const { status } = await fetchImpl(ENDPOINT, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
    body: JSON.stringify(notice),
    signal: AbortSignal.timeout(15_000),
  });
  if (status === 200) return 'Recibido.';
  if (status === 202) return 'Recibido; falta que validen la clave.';
  throw new Error(`El buscador lo rechazó (${status}).`);
}

async function main() {
  const notice = await checkPublished();
  console.log(`Listas para avisar (${notice.urlList.length}):`);
  for (const url of notice.urlList) console.log(`  ${url}`);
  if (process.argv.includes('--enviar')) console.log(await sendNotice(notice));
  else console.log('No se mandó nada. Para mandar: npm run buscadores -- --enviar');
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  try {
    await main();
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
