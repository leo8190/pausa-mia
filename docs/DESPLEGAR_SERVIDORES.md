# Desplegar los servidores

Flujo manual: `.github/workflows/desplegar-servidores.yml`. Mezclar a `main` publica la
web, pero **no** despliega los servidores. Estado al 25/12/2026: preparado, nunca
ejecutado contra Fly.

## Una sola vez (Leo)

1. En la terminal, un token por servidor, con vencimiento de 90 días:
   ```bash
   fly tokens create deploy -a pausa-mia-voz-ar --expiry 2160h
   fly tokens create deploy -a pausa-mia-api --expiry 2160h
   ```
2. En GitHub, **Settings → Environments → New environment**, con el nombre `fly`:
   - **Required reviewers**: `leo8190`.
   - **Deployment branches**: sólo `main`.
   - **Environment secrets**: `FLY_API_TOKEN_VOZ` y `FLY_API_TOKEN_API`.

Los tokens van en el entorno y no en los secretos generales del repo: así ninguna otra
rama ni otro flujo los puede leer. Nunca van en un chat.

## Cada vez

**Actions → Desplegar servidores (manual) → Run workflow**, y aprobar cuando lo pide.

- **revisar**: muestra la imagen publicada y qué variables cambiarían, sin sus valores.
- **desplegar**: arma la imagen en GitHub, copia los datos, publica y comprueba. Si algo
  falla, vuelve solo a la imagen y la configuración anteriores.
- **volver**: pide la imagen anterior, que quedó en el resumen de cada corrida. Vuelve el
  código; la configuración y los datos quedan como están.

Orden: primero VOZ, después API. Para la voz, la comprobación pide una frase ya grabada,
que no genera ni gasta.

## Qué lo protege

- No hay `push` ni `pull_request`: un PR de afuera no lo arranca ni recibe los tokens.
- Sólo corre desde `main` y si lo arranca el dueño del repo.
- El armado, donde corren instaladores de terceros, no recibe el token.
- Los registros son públicos: se muestran nombres de variables, nunca valores.
- Si Fly tiene una variable que falta en el `fly.toml`, no despliega.

La copia de datos es una instantánea del volumen de Fly. Volver atrás no la restaura: eso
se hace a mano y sólo si se dañaron datos.
