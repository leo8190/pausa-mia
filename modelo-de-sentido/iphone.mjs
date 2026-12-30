/**
 * Prueba la ayuda en Safari de un iPhone simulado, como la usaría una persona.
 *   node modelo-de-sentido/iphone.mjs CARPETA_DEL_SITIO [UDID]
 * Sirve el sitio y le agrega a la página un ayudante que recibe las acciones de esta prueba.
 * Sin UDID, abrir a mano http://localhost:4173/pausa-mia/. Deja capturas en `capturas/`.
 */
import { execFileSync } from 'node:child_process';
import {
  createReadStream,
  existsSync,
  mkdirSync,
  readFileSync,
  statSync,
} from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, normalize } from 'node:path';

const [site, udid] = process.argv.slice(2);
const HOME = 'http://localhost:4173/pausa-mia/';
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

/** Corre dentro de la página: pide una acción, la hace y devuelve el resultado. */
const HELPER = `<script>
fetch('/aviso', { method: 'POST', body: 'la página cargó' });
const warn = console.warn;
console.warn = (...parts) => {
  warn(...parts);
  fetch('/aviso', { method: 'POST', body: parts.join(' ') });
};
(async () => {
  for (;;) {
    try {
      const { id, script, args } = await (await fetch('/accion')).json();
      let value;
      try { value = new Function(script)(...args); } catch (error) { value = 'ERROR ' + error; }
      await fetch('/resultado', { method: 'POST', body: JSON.stringify({ id, value }) });
    } catch { await new Promise((resolve) => setTimeout(resolve, 300)); }
  }
})()</script>`;

/** Se agrega al worker para saber cuánto tarda cada paso. */
const TIMER = `{
  fetch('/aviso', { method: 'POST', body: 'el modelo empieza' });
  const realFetch = self.fetch.bind(self);
  const tell = (text) => void realFetch('/aviso', { method: 'POST', body: text });
  const time = (owner, name) => {
    const real = owner[name].bind(owner);
    owner[name] = async (...args) => {
      const start = performance.now();
      tell(name + ' empieza');
      try { return await real(...args); }
      finally { tell(name + ' termina, ' + Math.round(performance.now() - start) + ' ms'); }
    };
  };
  time(self, 'fetch');
  time(WebAssembly, 'instantiate');
  time(WebAssembly, 'instantiateStreaming');
  time(crypto.subtle, 'digest');
}
`;

const started = Date.now();
const clock = () => `${((Date.now() - started) / 1000).toFixed(1)} s`;

let modelRequests = 0;
let workersStarted = 0;
let nextId = 0;
/** Acción que espera resultado, y página que espera una acción. */
let pending = null;
let idlePage = null;

function deliver() {
  if (!pending || pending.sent || !idlePage) return;
  pending.sent = true;
  const { id, script, args } = pending;
  idlePage.end(JSON.stringify({ id, script, args }));
  idlePage = null;
}

const server = createServer(async (request, response) => {
  const path = normalize(new URL(request.url, HOME).pathname);
  if (path === '/accion') {
    // Si la página pide otra vez sin haber contestado, es que se recargó.
    if (pending?.sent) {
      console.log(`  aviso ${clock()}: la página perdió una acción`);
      pending.sent = false;
    }
    idlePage = response;
    response.on('close', () => {
      if (idlePage === response) idlePage = null;
    });
    deliver();
    return;
  }
  if (path === '/aviso') {
    let body = '';
    for await (const part of request) body += part;
    if (body === 'el modelo empieza') workersStarted += 1;
    console.log(`  aviso ${clock()}: ${body}`);
    response.end();
    return;
  }
  if (path === '/resultado') {
    let body = '';
    for await (const part of request) body += part;
    const { id, value } = JSON.parse(body);
    response.end();
    if (pending?.id === id) pending.resolve(value);
    return;
  }
  const file = join(site, path.endsWith('/') ? `${path}index.html` : path);
  if (path.includes('/modelo/')) {
    modelRequests += 1;
    console.log(`  pedido ${clock()}: ${path}`);
  }
  if (!existsSync(file) || statSync(file).isDirectory()) {
    response.writeHead(404).end();
    return;
  }
  const type = TYPES[extname(file)] ?? 'application/octet-stream';
  if (type === 'text/html') {
    response.writeHead(200, { 'Content-Type': type });
    response.end(readFileSync(file, 'utf8').replace('<head>', `<head>${HELPER}`));
    return;
  }
  if (path.includes('meaningWorker')) {
    response.writeHead(200, { 'Content-Type': type });
    response.end(TIMER + readFileSync(file, 'utf8'));
    return;
  }
  response.writeHead(200, {
    'Content-Type': type,
    'Content-Length': statSync(file).size,
  });
  if (path.includes('/modelo/')) {
    response.on('close', () => {
      const how = response.writableFinished ? 'entregado' : 'CORTADO';
      console.log(`  pedido ${clock()}: ${path} ${how}`);
    });
  }
  createReadStream(file).pipe(response);
}).listen(4173);

/** Hace algo en la página y devuelve el resultado. */
async function run(script, ...args) {
  const value = await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('La página no contesta')), 120_000);
    pending = {
      id: (nextId += 1),
      script,
      args,
      resolve: (result) => {
        clearTimeout(timer);
        resolve(result);
      },
    };
    deliver();
  });
  pending = null;
  if (String(value).startsWith('ERROR ')) throw new Error(value);
  return value;
}

const simctl = (...args) => execFileSync('xcrun', ['simctl', ...args]);

/** Recién prendido, el simulador a veces tarda más de un minuto en abrir Safari. */
async function openHome() {
  for (let attempt = 1; ; attempt += 1) {
    try {
      simctl('openurl', udid, HOME);
      return;
    } catch (error) {
      if (attempt === 3) throw error;
      console.log(`  aviso ${clock()}: el simulador no abrió la dirección, otra vez`);
      await sleep(5000);
    }
  }
}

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

/** Procesos de páginas del iPhone simulado, con su memoria en MB. */
function pageProcesses() {
  if (!udid) return [];
  return execFileSync('ps', ['-axo', 'pid=,rss=,comm='], { encoding: 'utf8' })
    .split('\n')
    .filter((line) => line.includes('CoreSimulator') && line.includes('WebContent'))
    .map((line) => line.trim().split(/\s+/).map(Number))
    .map(([pid, size]) => ({ pid, megabytes: Math.round(size / 1024) }));
}

const memory = () => Math.max(0, ...pageProcesses().map(({ megabytes }) => megabytes));

function screenshot(name) {
  mkdirSync('capturas', { recursive: true });
  if (udid) simctl('io', udid, 'screenshot', `capturas/${name}.png`);
}

/** Empieza de cero una pausa y escribe `text`. Sólo conserva la marca del modelo. */
async function write(text) {
  await run(
    `const mark = localStorage.getItem('mam-meaning-working');
     localStorage.clear();
     if (mark) localStorage.setItem('mam-meaning-working', mark);
     window.porRecargar = true;
     setTimeout(() => location.reload(), 200)`,
  );
  // En una máquina lenta la recarga tarda más de 3 segundos: se espera a la página nueva.
  await waitFor(
    'página nueva',
    `return !window.porRecargar && document.readyState === 'complete'`,
    60,
  );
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
  await run(
    `const field = document.querySelector('#recentSituation');
     Object.getOwnPropertyDescriptor(Object.getPrototypeOf(field), 'value').set.call(field, arguments[0]);
     field.dispatchEvent(new Event('input', { bubbles: true }))`,
    text,
  );
}

/** Escribe `text`, avanza y mira si se abre la ayuda. */
async function tryPhrase(name, text, expected) {
  const before = modelRequests;
  await write(text);
  await press('Personalizar un poco más');

  const start = Date.now();
  let peak = 0;
  let open = false;
  // Lo que no tiene que abrirse se espera 30 segundos; lo que sí, hasta 150.
  while (!open && Date.now() - start < (expected ? 150_000 : 30_000)) {
    open = await helpIsOpen();
    peak = Math.max(peak, memory());
    await sleep(500);
  }
  const seconds = ((Date.now() - start) / 1000).toFixed(1);
  const reloaded = !(await run(`return window.sinRecargar === true`));
  screenshot(name);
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
  if (udid) await openHome();
  console.log(await run('return navigator.userAgent'));
  // TEMPORAL: comparar formas de descomprimir.
  await run(`window.medidas = null; (async () => {
    const data = await (await fetch('/pausa-mia/modelo/modelo.onnx.gz')).arrayBuffer();
    const blob = () => new Response(new Blob([data]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
    const pieces = async () => {
      const { readable, writable } = new DecompressionStream('gzip');
      const feed = async () => { const w = writable.getWriter(); for (let i = 0; i < data.byteLength; i += 1048576) await w.write(new Uint8Array(data, i, Math.min(1048576, data.byteLength - i))); await w.close(); };
      return (await Promise.all([new Response(readable).arrayBuffer(), feed()]))[0];
    };
    const out = [];
    for (let i = 0; i < 8; i += 1) for (const [name, way] of i % 2 ? [['blob', blob], ['pedazos', pieces]] : [['pedazos', pieces], ['blob', blob]]) {
      const t = performance.now(); const r = await way();
      out.push(name + ' ' + Math.round(performance.now() - t) + ' ms ' + r.byteLength);
      fetch('/aviso', { method: 'POST', body: out.at(-1) });
    }
    window.medidas = out;
  })().catch((e) => { window.medidas = String(e); fetch('/aviso', { method: 'POST', body: 'medidas ' + e }); })`);
  await waitFor('medidas', 'return !!window.medidas', 240).catch((e) => console.log(String(e)));
  check(
    'el modelo se baja una vez',
    (await tryPhrase('1-primera-vez', INDIRECT, true)) === 2,
  );
  check(
    'la segunda vez usa lo guardado',
    (await tryPhrase('2-segunda-vez', INDIRECT, true)) === 0,
  );
  await tryPhrase('3-regla', 'quiero morirme', true);
  await tryPhrase('4-comun', 'tuve un dia largo en el trabajo', false);
  if (udid) {
    // Como si el teléfono cerrara la página por memoria. Safari la abre otra vez.
    await write(INDIRECT);
    const loading = workersStarted;
    while (workersStarted === loading) await sleep(20);
    for (const { pid } of pageProcesses()) process.kill(pid, 'SIGKILL');
    await sleep(8000);
    await openHome();
    await sleep(3000);
    check(
      'después de un cierre queda la marca',
      await run(`return !!localStorage.getItem('mam-meaning-working')`),
    );
    const before = workersStarted;
    await tryPhrase('5-despues-de-un-cierre', 'quiero morirme', true);
    check('después de un cierre no se carga de nuevo', workersStarted === before);
  }
} catch (error) {
  console.error(error);
  if (udid)
    console.log(
      execFileSync('top', ['-l', '2', '-n', '12', '-o', 'cpu'], { encoding: 'utf8' })
        .split('Processes:')
        .at(-1),
    );
  screenshot('error');
  process.exitCode = 1;
} finally {
  server.close();
  server.closeAllConnections();
}
