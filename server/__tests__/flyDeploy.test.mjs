import { chmodSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const APP = 'pausa-mia-voz-ar';
const DIGEST = `sha256:${'a'.repeat(64)}`;
const ANTERIOR = `registry.fly.io/${APP}@${DIGEST}`;
const NUEVA = `registry.fly.io/${APP}:gh-abc-7`;
let dir, correr, imagenValida, compararVariables, env;

/** flyctl y docker de mentira: anotan cada pedido y responden lo mínimo. */
function herramientas({
  produccion = { A: '1' },
  propia = { A: '1' },
  falla = '',
  copia = 'created',
} = {}) {
  const imagen = JSON.stringify([
    { Registry: 'registry.fly.io', Repository: APP, Tag: 'x', Digest: DIGEST },
  ]);
  const vieja = { id: 'vs_vieja', status: 'created' };
  const sinCopia = JSON.stringify([vieja]);
  const conCopia = JSON.stringify([vieja, { id: 'vs_nueva', status: copia }]);
  for (const nombre of ['flyctl', 'docker']) {
    writeFileSync(
      join(dir, nombre),
      `#!/bin/sh
echo "${nombre} $*" >> "${dir}/pedidos"
case "$*" in
  "image show"*) echo '${imagen}';;
  "config show --local"*) echo '${JSON.stringify({ env: propia })}';;
  "config show"*"--toml") echo 'app = "${APP}"';;
  "config show"*) echo '${JSON.stringify({ env: produccion })}';;
  "volumes snapshots list"*) if [ -f "${dir}/copiado" ]; then echo '${conCopia}'; else echo '${sinCopia}'; fi;;
  "volumes snapshots create"*) ${falla === 'snapshots create' ? 'exit 1' : `touch "${dir}/copiado"`};;
  "volumes list"*) echo '[{"id":"vol_1"}]';;
  ${falla ? `*"${falla}"*) exit 1;;` : ''}
esac
`,
    );
    chmodSync(join(dir, nombre), 0o755);
  }
}
const pedidos = () => readFileSync(join(dir, 'pedidos'), 'utf8').trim().split('\n');
const despliegues = () => pedidos().filter((p) => p.startsWith('flyctl deploy'));

beforeEach(async () => {
  dir = mkdtempSync(join(tmpdir(), 'fly-'));
  vi.stubEnv('PATH', `${dir}:${process.env.PATH}`);
  vi.stubEnv('RUNNER_TEMP', dir);
  vi.stubEnv('GITHUB_STEP_SUMMARY', join(dir, 'resumen'));
  vi.spyOn(console, 'log').mockImplementation(() => {});
  vi.spyOn(console, 'error').mockImplementation(() => {});
  vi.resetModules();
  ({ correr, imagenValida, compararVariables } =
    await import('../../.github/scripts/fly.mjs'));
  env = {
    SERVIDOR: 'VOZ',
    FLY_API_TOKEN: 'falso',
    GITHUB_SHA: 'abc',
    GITHUB_RUN_ID: '7',
  };
  herramientas();
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe('despliegue manual de los servidores', () => {
  it('sólo acepta imágenes exactas de la misma app', () => {
    expect(imagenValida(APP, ANTERIOR)).toBe(ANTERIOR);
    expect(imagenValida(APP, NUEVA)).toBe(NUEVA);
    for (const mala of [
      '',
      undefined,
      `registry.fly.io/${APP}`,
      `registry.fly.io/${APP}-otra:x`,
      'registry.fly.io/pausa-mia-api:x',
      `docker.io/${APP}:x`,
      `${NUEVA} --app otra`,
      `${NUEVA}\n`,
      `${NUEVA}$(id)`,
    ])
      expect(imagenValida(APP, mala), String(mala)).toBeNull();
  });

  it('nombra las variables que cambian sin mostrar sus valores', async () => {
    expect(compararVariables({ A: '1', B: '2' }, { A: '3', C: '4' })).toEqual({
      sePierden: ['B'],
      seSuman: ['C'],
      cambian: ['A'],
    });
    herramientas({ produccion: { A: 'valor-viejo' }, propia: { A: 'valor-nuevo' } });
    await correr('revisar', env);
    const texto = readFileSync(join(dir, 'resumen'), 'utf8');
    expect(texto).toContain(ANTERIOR);
    expect(texto).not.toMatch(/valor-/);
    expect(despliegues()).toEqual([]);
  });

  it('copia los datos antes de desplegar y no vuelve atrás si todo anda', async () => {
    const probar = vi.fn(async () => {});
    await correr('revisar', env);
    await correr('desplegar', env, probar);
    expect(despliegues()).toHaveLength(1);
    expect(despliegues()[0]).toContain(NUEVA);
    const orden = pedidos();
    expect(orden.findIndex((p) => p.includes('snapshots create vol_1'))).toBeLessThan(
      orden.findIndex((p) => p.startsWith('flyctl deploy')),
    );
  });

  it('no despliega hasta que la copia nueva esté terminada', async () => {
    herramientas({ copia: 'pending' });
    await correr('revisar', env);
    await expect(
      correr('desplegar', env, vi.fn(), { esperaMs: 1, intentos: 3 }),
    ).rejects.toThrow('no terminó a tiempo');
    expect(pedidos().filter((p) => p.includes('snapshots list'))).toHaveLength(4);
    expect(despliegues()).toEqual([]);
  });

  it('guarda la configuración publicada para volver atrás', async () => {
    await correr('revisar', env);
    expect(readFileSync(join(dir, 'fly-anterior.toml'), 'utf8')).toContain(APP);
  });

  it('vuelve sola a la imagen y la configuración anteriores si la comprobación falla', async () => {
    const probar = vi.fn().mockRejectedValueOnce(new Error('no suena'));
    await correr('revisar', env);
    await expect(correr('desplegar', env, probar)).rejects.toThrow('falló');
    expect(despliegues()).toHaveLength(2);
    expect(despliegues()[1]).toContain(ANTERIOR);
    expect(despliegues()[1]).toContain('fly-anterior.toml');
    expect(probar).toHaveBeenCalledTimes(2);
    expect(readFileSync(join(dir, 'resumen'), 'utf8')).toContain('volví atrás');
  });

  it('avisa fuerte si tampoco puede volver atrás', async () => {
    herramientas({ falla: 'deploy' });
    await correr('revisar', env);
    await expect(correr('desplegar', env, vi.fn())).rejects.toThrow('falló');
    expect(readFileSync(join(dir, 'resumen'), 'utf8')).toContain('ATENCIÓN');
  });

  it('no despliega si se perdería una variable, falla la copia o falta el token', async () => {
    herramientas({ produccion: { A: '1', B: '2' } });
    await correr('revisar', env);
    await expect(correr('desplegar', env, vi.fn())).rejects.toThrow('B');
    herramientas({ falla: 'snapshots create' });
    await correr('revisar', env);
    await expect(correr('desplegar', env, vi.fn())).rejects.toThrow();
    await expect(correr('desplegar', { ...env, FLY_API_TOKEN: '' })).rejects.toThrow(
      'Falta el secreto',
    );
    expect(despliegues()).toEqual([]);
  });

  it('«volver» usa sólo una imagen válida y la configuración publicada', async () => {
    await correr('revisar', env);
    await expect(
      correr('volver', { ...env, IMAGEN_ANTERIOR: 'otra:x' }, vi.fn()),
    ).rejects.toThrow('No cambié nada');
    expect(despliegues()).toEqual([]);
    await correr('volver', { ...env, IMAGEN_ANTERIOR: NUEVA }, vi.fn());
    expect(despliegues()[0]).toContain('fly-anterior.toml');
  });

  it('el flujo sólo arranca a mano, desde main, por el dueño y con el entorno', () => {
    const flujo = readFileSync('.github/workflows/desplegar-servidores.yml', 'utf8');
    const disparadores = flujo.slice(
      flujo.indexOf('\non:'),
      flujo.indexOf('\npermissions:'),
    );
    expect(disparadores.match(/^ {2}\w+:/gm)).toEqual(['  workflow_dispatch:']);
    expect(flujo).toContain("if: github.ref == 'refs/heads/main' && github.actor ==");
    expect(flujo).toMatch(/^ {4}environment: fly$/m);
    expect(flujo).toMatch(/^permissions:\n {2}contents: read\n\n/m);
    // Lo que escribe quien lo arranca nunca se pega dentro de un comando.
    for (const linea of flujo
      .split('\n')
      .filter((l) => /^\s*(run:|node |curl )/.test(l)))
      expect(linea).not.toContain('${{');
    const armar = flujo.slice(
      flujo.indexOf('name: Armar la imagen'),
      flujo.indexOf('name: Desplegar, comprobar'),
    );
    expect(armar).not.toContain('secrets');
  });
});
