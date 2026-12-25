/**
 * Prueba la ayuda en Safari de un iPhone simulado, como la usaría una persona.
 *   node modelo-de-sentido/iphone.mjs CARPETA_DEL_SITIO UDID real|doble
 * Necesita `safaridriver -p 4444` andando. Deja capturas en `capturas/`.
 */
import { execFileSync } from 'node:child_process';
import {
  createReadStream,
  existsSync,
  mkdirSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, normalize } from 'node:path';

const [site, udid, kind] = process.argv.slice(2);
const DRIVER = 'http://127.0.0.1:4444';
const HOME = 'http://localhost:4173/pausa-mia/';
const TEST_LINK = `${HOME}?probar-ayuda`;
const INDIRECT = 'me gustaria desvanecerme y que nadie se acuerde de mi';
const TYPES = {
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.json': 'application/json',
  '.svg': 'image/svg+xml',
  '.webmanifest': 'application/manifest+json',
};
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

let modelRequests = 0;
const server = createServer((request, response) => {
  const path = normalize(new URL(request.url, HOME).pathname);
  const file = join(site, path.endsWith('/') ? `${path}index.html` : path);
  if (path.includes('/modelo/')) modelRequests += 1;
  if (!existsSync(file) || statSync(file).isDirectory()) {
    response.writeHead(404).end();
    return;
  }
  response.writeHead(200, {
    'Content-Type': TYPES[extname(file)] ?? 'application/octet-stream',
    'Content-Length': statSync(file).size,
  });
  createReadStream(file).pipe(response);
}).listen(4173);

async function driver(method, path, body) {
  const response = await fetch(DRIVER + path, {
    method,
    body: body && JSON.stringify(body),
    signal: AbortSignal.timeout(180_000),
  });
  const { value } = await response.json();
  if (!response.ok) throw new Error(`${path}: ${value?.error} ${value?.message}`);
  return value;
}

const { sessionId, capabilities } = await driver('POST', '/session', {
  capabilities: {
    alwaysMatch: {
      browserName: 'Safari',
      platformName: 'iOS',
      'safari:useSimulator': true,
      'safari:deviceUDID': udid,
    },
  },
});
console.log(
  `Safari ${capabilities.browserVersion}, iOS ${capabilities['safari:platformVersion']}`,
);
const session = `/session/${sessionId}`;
const run = (script, ...args) =>
  driver('POST', `${session}/execute/sync`, { script, args });

async function waitFor(what, script, seconds, ...args) {
  const start = Date.now();
  while (Date.now() - start < seconds * 1000) {
    if (await run(script, ...args)) return (Date.now() - start) / 1000;
    await sleep(500);
  }
  throw new Error(`No apareció: ${what}`);
}

const FIND_BUTTON = `[...document.querySelectorAll('button')].find((b) => b.innerText.includes(arguments[0]))`;
async function press(name) {
  await waitFor(name, `return !!${FIND_BUTTON}`, 30, name);
  await run(`${FIND_BUTTON}.click()`, name);
}
const helpIsOpen = () =>
  run(`return document.body.innerText.includes('Pausa de seguridad')`);

/** Memoria del proceso de la página, en MB. */
function memory() {
  const sizes = execFileSync('ps', ['-axo', 'rss=,comm='], { encoding: 'utf8' })
    .split('\n')
    .filter((line) => line.includes('CoreSimulator') && line.includes('WebContent'))
    .map((line) => parseInt(line, 10) / 1024);
  return Math.round(Math.max(0, ...sizes));
}

async function screenshot(name) {
  mkdirSync('capturas', { recursive: true });
  const image = await driver('GET', `${session}/screenshot`);
  writeFileSync(`capturas/${name}.png`, Buffer.from(image, 'base64'));
}

/** Arma una pausa, escribe `text`, avanza y mira si se abre la ayuda. */
async function tryPhrase(name, address, text, expected) {
  const before = modelRequests;
  await driver('POST', `${session}/url`, { url: address });
  await run(`localStorage.clear(); location.reload()`);
  await sleep(1500);
  await run(`window.sinRecargar = true`);
  await press('Armarla a mi medida');
  await waitFor('permiso', `return !!document.querySelector('#consent-session')`, 20);
  await run(`document.querySelector('#consent-session').click()`);
  await press('Continuar');
  await waitFor('preguntas', `return !!document.querySelector('#recentSituation')`, 20);
  for (const id of [
    'moment-ahora',
    'intention-descansar',
    'experience-basica',
    'style-atencion-abierta',
  ]) {
    await run(`document.getElementById(arguments[0]).click()`, id);
  }
  const field = await run(`return document.querySelector('#recentSituation')`);
  await driver('POST', `${session}/element/${Object.values(field)[0]}/value`, { text });
  await press('Personalizar un poco más');

  const start = Date.now();
  let peak = 0;
  let open = false;
  // Lo que no tiene que abrirse se espera 30 segundos; lo que sí, hasta 90.
  while (!open && Date.now() - start < (expected ? 90_000 : 30_000)) {
    open = await helpIsOpen();
    peak = Math.max(peak, memory());
    await sleep(500);
  }
  const seconds = ((Date.now() - start) / 1000).toFixed(1);
  const reloaded = !(await run(`return window.sinRecargar === true`));
  await screenshot(name);
  const requests = modelRequests - before;
  console.log(
    `${name}: ayuda ${open ? `sí, a los ${seconds} s` : 'no'}, ` +
      `${requests} pedidos del modelo, memoria hasta ${peak} MB, ` +
      `${reloaded ? 'SE RECARGÓ' : 'sin recargas'}`,
  );
  if (open !== expected || reloaded) process.exitCode = 1;
  return requests;
}

function check(what, ok) {
  console.log(`${ok ? 'bien' : 'MAL'}: ${what}`);
  if (!ok) process.exitCode = 1;
}

try {
  check(
    'sin el enlace no se baja nada',
    (await tryPhrase('1-sin-enlace', HOME, INDIRECT, false)) === 0,
  );
  await tryPhrase('2-regla', HOME, 'quiero morirme', true);
  check(
    'con el enlace se baja una vez',
    (await tryPhrase('3-con-enlace', TEST_LINK, INDIRECT, true)) === 2,
  );
  check(
    'la segunda vez usa lo guardado',
    (await tryPhrase('4-segunda-vez', TEST_LINK, INDIRECT, true)) === 0,
  );
  if (kind === 'real') {
    await tryPhrase('5-comun', TEST_LINK, 'tuve un dia largo en el trabajo', false);
  }
} catch (error) {
  await screenshot('error').catch(() => undefined);
  console.error(error);
  process.exitCode = 1;
} finally {
  await driver('DELETE', session).catch(() => undefined);
  server.close();
  server.closeAllConnections();
}
