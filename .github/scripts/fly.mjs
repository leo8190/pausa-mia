/**
 * Despliega o vuelve atrás uno de los dos servidores de Fly. Lo usa sólo
 * .github/workflows/desplegar-servidores.yml. Los registros son públicos: nunca se
 * escriben valores de configuración, sólo nombres.
 */
import { execFileSync } from 'node:child_process';
import { appendFileSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

export const SERVIDORES = {
  VOZ: {
    app: 'pausa-mia-voz-ar',
    config: 'voice-service/fly.toml',
    dockerfile: 'voice-service/Dockerfile',
    contexto: 'voice-service',
  },
  API: {
    app: 'pausa-mia-api',
    config: 'fly.toml',
    dockerfile: 'server/Dockerfile',
    contexto: '.',
  },
};
const ORIGEN = 'https://leo8190.github.io';

/** Sólo imágenes de esa misma app, con etiqueta o huella exacta. */
export function imagenValida(app, imagen) {
  const resto = String(imagen ?? '').startsWith(`registry.fly.io/${app}`)
    ? imagen.slice(`registry.fly.io/${app}`.length)
    : '';
  return /^(:[A-Za-z0-9_][A-Za-z0-9_.-]{0,127})?(@sha256:[0-9a-f]{64})?$/.test(resto) &&
    resto !== ''
    ? imagen
    : null;
}

/** La imagen que corre ahora. Si las máquinas no coinciden, no se adivina. */
export function imagenPublicada(app, json) {
  const maquinas = Array.isArray(json) ? json : [json];
  const imagenes = new Set(
    maquinas.map((m) => {
      const { Registry, Repository, Tag, Digest } = m ?? {};
      const etiqueta = Tag ? `:${Tag}` : '';
      return imagenValida(
        app,
        `${Registry}/${Repository}${Digest ? `@${Digest}` : etiqueta}`,
      );
    }),
  );
  const [imagen] = imagenes;
  if (imagenes.size !== 1 || !imagen)
    throw new Error('No pude identificar la imagen publicada. No cambié nada.');
  return imagen;
}

/** Nombres de variables, sin valores, que cambiarían al desplegar. */
export function compararVariables(publicada = {}, nueva = {}) {
  const claves = [
    ...new Set([...Object.keys(publicada), ...Object.keys(nueva)]),
  ].sort();
  return {
    sePierden: claves.filter((k) => !(k in nueva)),
    seSuman: claves.filter((k) => !(k in publicada)),
    cambian: claves.filter(
      (k) => k in nueva && k in publicada && String(nueva[k]) !== String(publicada[k]),
    ),
  };
}

const temporal = process.env.RUNNER_TEMP ?? tmpdir();
const estado = join(temporal, 'fly-estado.json');
const configAnterior = join(temporal, 'fly-anterior.toml');

function resumen(texto) {
  console.log(texto);
  if (process.env.GITHUB_STEP_SUMMARY)
    appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${texto}\n\n`);
}
const mostrar = (cmd, args) => execFileSync(cmd, args, { stdio: 'inherit' });
function leerTexto(...args) {
  const texto = execFileSync('flyctl', args, {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'inherit'],
  });
  if (!texto.trim()) throw new Error('Fly no respondió nada. No cambié nada.');
  return texto;
}
const leer = (...args) => JSON.parse(leerTexto(...args));
const pausa = (ms) => new Promise((listo) => setTimeout(listo, ms));

/** Fly sólo agenda la copia: se espera a que figure una nueva y terminada. */
export async function copiarDatos(
  app,
  volumen,
  { esperaMs = 10_000, intentos = 60 } = {},
) {
  const copias = () =>
    leer('volumes', 'snapshots', 'list', volumen, '--app', app, '--json') ?? [];
  const previas = new Set(copias().map(({ id }) => id));
  mostrar('flyctl', ['volumes', 'snapshots', 'create', volumen, '--app', app]);
  for (let i = 0; i < intentos; i++) {
    const nueva = copias().find(
      ({ id, status }) => id && !previas.has(id) && status === 'created',
    );
    if (nueva) {
      resumen(
        `Copia de los datos terminada: \`${nueva.id}\` (volumen \`${volumen}\`).`,
      );
      return nueva.id;
    }
    await pausa(esperaMs);
  }
  throw new Error('La copia de los datos no terminó a tiempo. No desplegué.');
}

async function pedir(url, init = {}) {
  return fetch(url, {
    ...init,
    headers: { Origin: ORIGEN, ...init.headers },
    signal: AbortSignal.timeout(30_000),
  });
}
function exigir(condicion, que) {
  if (!condicion) throw new Error(`Falló la comprobación: ${que}`);
  console.log(`bien: ${que}`);
}

async function comprobarVoz(base) {
  const salud = await pedir(`${base}/health`);
  exigir(salud.ok && (await salud.json()).ok === true, 'el servicio de voz responde');
  const voz = await (await pedir(`${base}/v1/leonardo/capabilities`)).json();
  exigir(voz.generationVerified === true, 'la voz de Leonardo está habilitada');
  exigir(
    voz.guestAccess?.enabled === true && voz.guestAccess.dailyCharLimit <= 1200,
    'los invitados entran, con su tope',
  );
  const permiso = { 'X-Pausa-Voice-Consent': 'session' };
  const pase = await pedir(`${base}/v1/leonardo/guest-token`, {
    method: 'POST',
    headers: permiso,
  });
  const { token } = await pase.json();
  exigir(pase.ok && typeof token === 'string', 'se entrega el permiso de invitado');
  // Una frase ya grabada: no genera ni gasta.
  const [text] = JSON.parse(readFileSync('src/lib/recordedPhrases.json', 'utf8'));
  const audio = await pedir(`${base}/v1/leonardo/tts`, {
    method: 'POST',
    headers: {
      ...permiso,
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({
      text,
      voiceId: voz.voiceId,
      deliverySpeed: voz.deliverySpeed,
    }),
  });
  exigir(
    audio.ok && audio.headers.get('x-pausa-voice-source') === 'recorded',
    'una frase grabada suena',
  );
}
async function comprobarApi(base) {
  const salud = await pedir(`${base}/api/health`);
  exigir(salud.ok && (await salud.json()).status === 'ok', 'la API responde');
  const cuenta = await pedir(`${base}/api/account/status`);
  exigir(
    cuenta.ok && (await cuenta.json()).mode === 'guest',
    'el modo invitado funciona',
  );
}

async function comprobar(servidor, intentos = 8, esperaMs = 10_000) {
  const base = `https://${SERVIDORES[servidor].app}.fly.dev`;
  for (let i = 1; ; i++) {
    try {
      await (servidor === 'VOZ' ? comprobarVoz(base) : comprobarApi(base));
      return;
    } catch (error) {
      if (i >= intentos) throw error;
      console.log(`Intento ${i}: ${error.message}. Pruebo de nuevo.`);
      await pausa(esperaMs);
    }
  }
}

function publicar(app, config, imagen) {
  mostrar('flyctl', [
    'deploy',
    '--app',
    app,
    '--config',
    config,
    '--image',
    imagen,
    '--ha=false',
    '--yes',
  ]);
}

export async function correr(
  accion,
  env = process.env,
  probar = comprobar,
  copia = {},
) {
  const servidor = env.SERVIDOR;
  const datos = Object.hasOwn(SERVIDORES, servidor ?? '') ? SERVIDORES[servidor] : null;
  if (!datos) throw new Error('Servidor desconocido.');
  const { app, config } = datos;
  if (accion !== 'armar' && !env.FLY_API_TOKEN)
    throw new Error(`Falta el secreto FLY_API_TOKEN_${servidor} en el entorno «fly».`);
  const nueva = `registry.fly.io/${app}:gh-${env.GITHUB_SHA}-${env.GITHUB_RUN_ID}`;

  if (accion === 'revisar') {
    const anterior = imagenPublicada(
      app,
      leer('image', 'show', '--app', app, '--json'),
    );
    const publicada = leer('config', 'show', '--app', app);
    const propia = leer('config', 'show', '--local', '--config', config);
    const cambios = compararVariables(publicada.env, propia.env);
    writeFileSync(configAnterior, leerTexto('config', 'show', '--app', app, '--toml'));
    writeFileSync(estado, JSON.stringify({ anterior, cambios }));
    const lista = (nombres) => nombres.join(', ') || 'ninguna';
    resumen(
      [
        `**${app}**. Imagen publicada antes de esta corrida, para volver atrás:`,
        `\`${anterior}\``,
        `Variables que se perderían: ${lista(cambios.sePierden)}. Nuevas: ${lista(cambios.seSuman)}. Con otro valor: ${lista(cambios.cambian)}.`,
      ].join('\n\n'),
    );
    return;
  }
  if (accion === 'armar') {
    mostrar('docker', [
      'build',
      '--platform',
      'linux/amd64',
      '--file',
      datos.dockerfile,
      '--tag',
      nueva,
      datos.contexto,
    ]);
    return;
  }

  const { anterior, cambios } = JSON.parse(readFileSync(estado, 'utf8'));
  if (accion === 'volver') {
    const elegida = imagenValida(app, env.IMAGEN_ANTERIOR);
    if (!elegida) throw new Error(`Esa imagen no es de ${app}. No cambié nada.`);
    // Se vuelve sólo el código: la configuración queda como está publicada.
    publicar(app, configAnterior, elegida);
    await probar(servidor);
    resumen(`Listo: ${app} volvió a \`${elegida}\`. Antes corría \`${anterior}\`.`);
    return;
  }
  if (accion !== 'desplegar') throw new Error('Acción desconocida.');
  if (cambios.sePierden.length)
    throw new Error(
      `Fly tiene variables que faltan en ${config}: ${cambios.sePierden.join(', ')}. No cambié nada.`,
    );
  mostrar('flyctl', ['auth', 'docker']);
  mostrar('docker', ['push', nueva]);
  // Copia de los datos antes de tocar la máquina.
  const volumenes = leer('volumes', 'list', '--app', app, '--json');
  if (!volumenes.length)
    throw new Error('No encontré el volumen de datos. No desplegué.');
  for (const { id } of volumenes) await copiarDatos(app, id, copia);
  try {
    publicar(app, config, nueva);
    await probar(servidor);
  } catch (error) {
    console.error(error.message);
    try {
      publicar(app, configAnterior, anterior);
      await probar(servidor);
      resumen(`**Falló y volví atrás.** ${app} corre otra vez \`${anterior}\`.`);
    } catch {
      resumen(
        `**ATENCIÓN: falló y no pude confirmar la vuelta atrás.** Revisar ${app}; la imagen anterior es \`${anterior}\`.`,
      );
    }
    throw new Error('El despliegue falló.', { cause: error });
  }
  resumen(`**Listo.** ${app} corre \`${nueva}\`. Para volver: \`${anterior}\`.`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  correr(process.argv[2]).catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
