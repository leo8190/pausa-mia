# Desplegar los servidores

Flujo manual: `.github/workflows/desplegar-servidores.yml`. Mezclar a `main` publica la
web, pero **no** despliega los servidores. Estado al 28/12/2026: la última
vez, el 26/12/2026, desplegó la voz y la API desde `938eb01`.

## Una sola vez (Leo), unos 10 minutos

**1. Crear los dos tokens.** En la Terminal de la Mac, pegá de a una línea:

```bash
brew install flyctl
fly auth login
fly tokens create deploy -a pausa-mia-voz-ar --expiry 2160h
fly tokens create deploy -a pausa-mia-api --expiry 2160h
```

La segunda abre el navegador para entrar a tu cuenta de Fly. Cada una de las dos últimas
muestra un token largo. Copialo **entero**, desde `FlyV1 ` (con el espacio) hasta el final.
No lo pegues en ningún chat. Si ya tenés `fly` instalado, salteá la primera línea.

**2. Crear el entorno en GitHub.** Entrá a
[Environments](https://github.com/leo8190/pausa-mia/settings/environments), tocá
**New environment**, escribí `fly` y tocá **Configure environment**. Después:

1. Marcá **Required reviewers** y agregá `leo8190`. Dejá **sin marcar** «Prevent
   self-review»: vos arrancás y vos aprobás.
2. Tocá **Save protection rules**.
3. En **Deployment branches and tags**, elegí **Selected branches and tags**, tocá
   **Add deployment branch or tag rule**, escribí `main` y confirmá.
4. En **Environment secrets**, tocá **Add environment secret** dos veces:
   - `FLY_API_TOKEN_VOZ`: el token de `pausa-mia-voz-ar`.
   - `FLY_API_TOKEN_API`: el token de `pausa-mia-api`.

Tienen que ir en el entorno y no en los secretos generales del repo: así ninguna otra rama
ni otro flujo los puede leer.

**Vencen a los 90 días.** Cuando pase, «revisar» falla por falta de acceso y no cambia
nada. Repetí el paso 1 y, en el mismo entorno, editá cada secreto para pegar el token
nuevo.

## Cada vez

1. Entrá a [Desplegar servidores](https://github.com/leo8190/pausa-mia/actions/workflows/desplegar-servidores.yml)
   y tocá **Run workflow**. Dejá la rama `main`, elegí el servidor y la acción, y tocá el
   botón verde.
2. Abrí la corrida que aparece. Tocá **Review deployments**, marcá `fly` y tocá
   **Approve and deploy**.
3. Al terminar, el resumen de esa misma página dice cómo salió.

La primera vez, usá **revisar** con cada servidor.

- **revisar**: muestra la imagen publicada y qué variables cambiarían, sin sus valores.
- **desplegar**: arma la imagen en GitHub, copia los datos, espera a que la
  copia termine (hasta 10 minutos por volumen), publica y comprueba. Si algo falla después
  de publicar, vuelve solo a la imagen y la configuración anteriores.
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
