# Pausa Mía

**[Pausa Mía](https://leo8190.github.io/pausa-mia/)** es una web gratuita de meditación guiada en
español, con la voz de Leonardo generada con IA. Tocás una vez y empieza; no hace falta crear una cuenta.
También está en la [App Store](https://apps.apple.com/ar/app/id6822142606).

Es una práctica de bienestar general para mayores de 18 años. No es terapia ni reemplaza la
ayuda de un profesional.

Guías con la práctica escrita:

- [Meditación de 1 minuto](https://leo8190.github.io/pausa-mia/meditacion-de-un-minuto/)
- [Meditación para dormir](https://leo8190.github.io/pausa-mia/meditacion-para-dormir/)
- [Meditación para principiantes](https://leo8190.github.io/pausa-mia/meditacion-para-principiantes/)
- [Una pausa en el trabajo](https://leo8190.github.io/pausa-mia/meditacion-en-el-trabajo/)
- [Escaneo corporal de 5 minutos](https://leo8190.github.io/pausa-mia/meditacion-escaneo-corporal/)
- [Meditación con la respiración](https://leo8190.github.io/pausa-mia/meditacion-con-la-respiracion/)
- [Meditación guiada para empezar el día](https://leo8190.github.io/pausa-mia/meditacion-para-empezar-el-dia/)
- [Meditación guiada para antes de estudiar](https://leo8190.github.io/pausa-mia/meditacion-para-estudiar/)
- [¿Se puede meditar acostado?](https://leo8190.github.io/pausa-mia/meditacion-acostado/)

## El código

El proyecto, llamado al principio «Meditación a Medida», convierte un cuestionario breve y fuentes de
contexto opcionales en una meditación guiada reproducible como audio.

Proyecto separado del canal de YouTube **Mapa de la Meditación**.

Este archivo describe cómo funciona hoy. Las entregas anteriores, con sus fechas,
pruebas y decisiones, están en [docs/HISTORIAL.md](docs/HISTORIAL.md).

## Objetivo

Validar si una persona completa un check-in breve, recibe una meditación guiada
realmente personal y estaría dispuesta a pagar por repetir la experiencia.

## Requisitos

- Node.js 22+ (ver `.nvmrc`; las pruebas del servidor usan `node:sqlite`)
- npm 9+

## Comandos

```bash
# Instalar dependencias
npm install

# Desarrollo local (solo frontend)
npm run dev

# Desarrollo con servidor IA local (opcional)
npm run server          # terminal 1
npm run dev             # terminal 2

# Formato
npm run format
npm run format:check

# Análisis estático
npm run lint

# Pruebas (unitarias + flujo React)
npm test

# Compilación de producción
npm run build

# Vista previa del build
npm run preview

# Comprobar que los buscadores puedan leer el sitio (con "-- --enviar", avisarles)
npm run buscadores

# Auditoría de dependencias de producción
npm audit --omit=dev
```

## Flujo implementado

1. **Bienvenida y límites** — bienestar general, no terapia; sin persistencia por defecto.
2. **Consentimiento** — casillas no preseleccionadas; procesamiento sólo con permiso explícito.
3. **Check-in** — momento, estado, intención, experiencia, estilo, duración (1/3/5/10), voz.
4. **Contexto opcional** — diario manual (hoy/ayer/anteayer), notas y archivos de texto opcionales.
5. **Resumen editable** — quitar cualquier dato; IA opcional cuando está disponible.
6. **Consentimiento IA** — si se elige IA, mostrar campos exactos a transmitir.
7. **Generación** — motor local por reglas o IA vía servidor local con fallback.
   El motor local cambia frases y orden según cuántas pausas terminó la persona, con
   frases ya grabadas y sin guardar datos nuevos. Si se pide evitar un tema, el recorte de
   una frase puede no estar grabado y gastar un poco del cupo de voz (hasta 49 caracteres).
8. **Pausa de seguridad** — detector conservador; línea Argentina **0800-999-0091**.
9. **Revisión** — título, duración aproximada y texto completo.
10. **Reproducción** — voz de Leonardo (servicio propio, con permiso), argentina
    neuronal (Piper en el dispositivo o remota con permiso) o neutra neuronal (Piper
    en el dispositivo). La voz del navegador sólo se ofrece si la persona la elige.
11. **Cierre** — valoración y repetición deseada; encuesta opcional de precios, que no
    aparece mientras se vende el paquete ([docs/PAQUETE.md](docs/PAQUETE.md)).
12. **Borrado** — limpia sesión, preferencias locales y cancela audio en curso;
    muestra confirmación explícita (“Borrado confirmado”) sin dejar check-in,
    diario ni guion en pantalla.

## Arquitectura

```
src/
├── components/          # Pasos del flujo UI
├── hooks/               # useSession, useSpeechPlayer (voz del navegador),
│                        # useArgentineVoicePlayer (Piper es-AR y neutro, local o remoto),
│                        # useLeonardoVoicePlayer (voz de Leonardo),
│                        # useLocalFileDrop (arrastrar/soltar sin subir archivos)
├── lib/
│   ├── aiTransmissionPayload.ts # Payload mínimo único para vista previa y envío IA
│   ├── checkInSummary.ts        # Valores de resumen sin dependencia circular
│   ├── scriptEngine.ts       # Motor local + validación de calidad
│   ├── scriptProvider.ts     # Interfaz ScriptProvider (local + IA)
│   ├── contextSources.ts     # Diario manual e importación de .txt, .md, .json y .csv
│   ├── preferencesStorage.ts # Solo variante, duración y estilo
│   ├── durationEstimator.ts  # Estimación por palabras + pausas
│   ├── situationReference.ts # Referencia breve sin citar literalmente
│   ├── safetyDetector.ts     # Pausa de seguridad
│   ├── safetySignals.ts      # Errores de tipeo y señales combinadas
│   ├── voiceService.ts       # Selección de voz Web Speech (sin falsos es-AR)
│   ├── voiceEngine.ts        # Descarga/caché del modelo es-AR y punto único de síntesis
│   ├── piperEngine.ts        # Inferencia Piper real (fonemizador + ONNX Runtime Web + WAV)
│   ├── remoteVoiceService.ts # Cliente POST /v1/tts (vacío en local; Fly en Pages)
│   ├── leonardoVoice.ts      # Cliente de la voz de Leonardo
│   ├── storageFallback.ts    # Memoria de la pestaña si el navegador bloquea localStorage
│   ├── oldBrowserFallback.ts # Dos funciones que faltan en teléfonos viejos
│   ├── meaningClient.ts      # Modelo de ayuda en crisis (con meaningModel y meaningWorker)
│   ├── crisisLines.ts        # Líneas de ayuda de otros países
│   ├── recordedPhrases.ts    # Frases ya grabadas: no gastan cupo de voz
│   ├── anonymousCounter.ts   # Totales anónimos, sólo con permiso
│   ├── returnVisits.ts       # Días de uso en este dispositivo, para contar regresos
│   ├── giftPause.ts          # Regalar una pausa por enlace
│   ├── reminder.ts           # Recordatorio en el calendario
│   ├── inAppBrowser.ts       # Navegadores adentro de Instagram, Facebook o TikTok
│   ├── installPrompt.ts      # Ícono en el inicio del teléfono
│   ├── pack.ts               # Paquete de 5 pausas
│   ├── speechController.ts   # Cancelación global de audio
│   └── session.ts            # Estado de sesión en memoria
├── types/
└── __tests__/           # Unitarias + flujo React

server/
├── core.mjs             # Validadores puros IA (sin escuchar puerto)
├── aiScript.mjs         # Guion con IA: pedido, controles y armado
├── claudeClient.mjs     # Llamada a la IA con tope diario de gasto
├── packs.mjs            # Paquete de 5 pausas y Mercado Pago
├── voiceAccess.mjs      # Permisos cortos para el servicio de voz
├── safety/              # Copia del detector de crisis (npm run sync:safety)
├── accountServer.mjs    # Endpoints de cuenta/sesión/conectores + OAuth Google
├── accountAuth.mjs      # Hash de secretos y cookies HttpOnly de sesión
├── connectors.mjs       # Contrato provider-neutral + adaptadores no configurados
├── store/
│   ├── createStore.mjs  # Selección SQLite preferente, fallback JSON portable
│   ├── schema.sql       # Migración/esquema inicial local
│   ├── sqliteStore.mjs  # Implementación SQLite
│   └── jsonStore.mjs    # Implementación local portable (fallback)
└── index.mjs            # Entrypoint del servidor local

voice-service/           # Servicio Piper es-AR; instancia pública en Fly (autostop)
```

## Modos de generación

| Modo      | Descripción                                                                                                                                                                                                                                                                                                                  |
| --------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Local** | Siempre disponible. Reglas determinísticas, sin red ni claves.                                                                                                                                                                                                                                                               |
| **IA**    | En local requiere `npm run server` con `.env` configurado. Consentimiento independiente. Payload mínimo (`operational`, `personal`, `context`) idéntico en vista previa, detalle JSON y solicitud; sin consentimientos en el cuerpo. Fallback local si falla. En el sitio publicado sólo se llega con un código del paquete. |

Copiar `.env.example` a `.env` para probar IA. Hacen falta `AI_SCRIPT_ENGINE=claude` y `ANTHROPIC_API_KEY`: la app sólo ofrece IA con el motor de Anthropic (`docs/GUION_CON_IA.md`), porque es el que nombran el permiso y la política de privacidad.

## Cuentas y sesión (fase local)

El modo invitado se mantiene como camino por defecto. Esta fase agrega cuenta opcional,
sesión server-side local y OAuth Google para `google_calendar` y `google_drive`
(con `social_networks` explícitamente no configurado).

- Persistencia local: SQLite (`server/data/app.db`) cuando `node:sqlite` está
  disponible; fallback JSON portable (`server/data/app-store.json`) si no.
- `server/data/` y archivos de store local se excluyen del repo vía `.gitignore`;
  nunca se versionan.
- Sesiones: cookie `HttpOnly`, `SameSite=Lax`, `Path=/`, expiración 7 días y token
  aleatorio hasheado en store.
- No se guardan secretos en `VITE_*`, ni se exponen credenciales en respuestas.

### Endpoints de cuenta/sesión

- `POST /api/account/register` — crea cuenta opcional y abre sesión.
- `POST /api/account/login` — inicia sesión para una cuenta existente.
- `POST /api/account/logout` — cierra sesión y limpia cookie.
- `DELETE /api/account` — borra cuenta y datos asociados.
- `GET /api/account/status` — estado actual (`guest` o `account`).

### Endpoints de conectores (provider-neutral)

- `GET /api/connectors/providers` — catálogo con estado por proveedor.
- `GET /api/connectors/:provider/status` — estado `disconnected/connected/revoked/error`.
- `POST /api/connectors/:provider/consents` — guarda consentimiento por proveedor.
- `GET /api/connectors/:provider/consents` — lista consentimientos activos.
- `DELETE /api/connectors/:provider/consents/:consentId` — revoca consentimiento.
- `POST /api/connectors/:provider/oauth/start` — inicia OAuth Google con PKCE,
  `state` anti-CSRF de un solo uso y expiración (requiere consentimiento previo).
- `GET /api/connectors/:provider/oauth/callback` — intercambio de `code` sólo en
  backend; nunca expone tokens al navegador.
- `POST /api/connectors/:provider/oauth/revoke` — revoca token en Google y limpia
  secretos locales.
- `POST /api/connectors/:provider/connect` y `.../revoke` — rutas legacy; para
  Google responden `USE_OAUTH_START` / `USE_OAUTH_REVOKE`.

Proveedores incluidos en el contrato inicial: `google_calendar`, `google_drive`,
`social_networks`.

### UI de conectores para cuenta autenticada

En la pantalla de bienvenida (`AccountPanel`), cuando hay sesión autenticada:

- Se muestran `google_calendar` y `google_drive` con estado visible:
  - `connected` -> "Conectada"
  - `disconnected`/`revoked`/`error` -> "Desconectada"
  - `configured=false` -> "No configurado"
- La conexión exige consentimiento explícito por proveedor (casilla desmarcada).
- Antes de abrir Google se registra consentimiento por API:
  `POST /api/connectors/:provider/consents` (propósito + scopes + evidencia).
- Después se llama `POST /api/connectors/:provider/oauth/start` y se abre
  `authorizationUrl` en una pestaña nueva.
- El frontend nunca maneja tokens OAuth ni secretos.

### Variables de entorno nuevas (servidor)

- `ACCOUNT_DB_PATH` — ruta SQLite local.
- `ACCOUNT_STORE_ENGINE` — `json` para forzar fallback portable.
- `ACCOUNT_STORE_JSON_PATH` — ruta del store JSON fallback.
- `ACCOUNT_ALLOWED_ORIGINS` — lista separada por comas para CORS en
  `/api/account*`, `/api/connectors*`, `/api/visit`, `/api/visitors/count`,
  `/api/funnel/*`, `/api/health` y `/api/generate-script`.
  Si queda vacía usa sólo localhost/127.0.0.1 (puertos 5173/4173). Con cookies
  (`credentials`), `*` se rechaza por seguridad. En Fly se permiten el sitio
  `https://leo8190.github.io` (la app vive en `/pausa-mia`), su espejo
  `https://pausa-mia.pages.dev`, la app Android (`https://localhost`) y la app
  iPhone (`capacitor://localhost`).
- `SESSION_PEPPER` — **obligatorio y fuerte en producción/deploy** (mínimo 32
  caracteres con diversidad). En desarrollo/test, si falta o es débil, el servidor
  genera uno efímero con warning y nunca imprime su valor. También se usa para
  hashear el id anónimo del contador de visitantes.
- `GOOGLE_OAUTH_CLIENT_ID` y `GOOGLE_OAUTH_CLIENT_SECRET` — credenciales OAuth
  sólo en backend.
- `GOOGLE_OAUTH_REDIRECT_URI_CALENDAR` y `GOOGLE_OAUTH_REDIRECT_URI_DRIVE` — URI de
  callback por proveedor.
- `GOOGLE_OAUTH_TOKEN_ENCRYPTION_KEY` — clave para cifrado autenticado AES-256-GCM
  de tokens en reposo (`linked_accounts.token_ciphertext`).
- `GOOGLE_OAUTH_TOKEN_ENCRYPTION_KID` — identificador de clave para rotación.

### Deploy del servidor

- Docker reproducible: `server/Dockerfile` (incluye `HEALTHCHECK` sobre
  `/api/health`).
- Guía y redirect URI: `docs/SERVER_OAUTH_DEPLOYMENT.md`.

### Variable de entorno opcional (frontend cuentas)

- `VITE_ACCOUNT_API_URL` — backend de cuentas opcional para frontend (`http(s)` sin
  credenciales embebidas). Si queda vacío, el cliente usa rutas relativas
  (`/api/...`) en el mismo origen. En el sitio publicado apunta a
  `https://pausa-mia-api.fly.dev`; también recibe las métricas voluntarias.

### Regalar una pausa (25/12/2026)

Al terminar, **Regalar una pausa** abre el menú de compartir del teléfono; sin menú,
copia el mensaje. El enlace (`?pausa=dormir&pm_source=shared`) abre la portada con esa
pausa lista. Sólo lleva un nombre de la lista cerrada de `src/lib/giftPause.ts`: ni quién
lo manda ni nada escrito. Una pausa armada a medida no se comparte (se regala «Primera
vez») y después de la pantalla de ayuda no se ofrece. Como esa pantalla no deja
marca guardada, tampoco se ofrece tras recargar ni al volver antes de dos horas. Quien da permiso al contador suma
en los totales `shared` que ya existían.

### Anotar la próxima pausa (25/12/2026)

Al terminar se puede dejar anotado otro rato para mañana a esa hora: **Anotar en mi
calendario** descarga un `.ics` armado en el dispositivo (`src/lib/reminder.ts`). No hay
enlace a Google Calendar porque la política de privacidad no lo nombra. El texto es siempre el mismo y no nombra la pausa. La
app no guarda la fecha ni manda avisos. Aparece en los mismos casos que el regalo, y se va
si la persona dice que no quiere repetir. Los regresos por ese enlace suman, con permiso,
en `v1-volvio-recordatorio`.

Adentro de Instagram, Facebook, TikTok y similares ese archivo no baja (ver
`src/lib/inAppBrowser.ts`). Ahí se ofrece abrir la web en el navegador (Android) o copiar
el enlace; `?recordar=1` abre la portada con el recordatorio a mano. En TikTok y en iPhone
sólo se copia, porque salir de la app no es confiable.

### Guías escritas para buscadores (25/12/2026)

`public/meditacion-*/` son nueve páginas estáticas, una por búsqueda (dormir, un minuto,
principiantes, trabajo, escaneo corporal, respiración, mañana, estudiar, acostado). Traen la práctica escrita y un botón que abre esa pausa ya elegida
(`?pausa=dormir&pm_source=buscador`). No tienen código ni pedidos externos. Quien da
permiso al contador suma en los totales `buscador`. Ese total incluye a quien
llegó a la guía desde la portada: no equivale a llegadas desde Google. Al agregar una, sumarla a
`public/sitemap.xml` y a la portada; `src/__tests__/guides.test.tsx` lo comprueba.

### Contador anónimo de totales, con permiso (13/10/2026)

No depende de la API de cuentas. Para saber cuántas personas usan la app, el paso "Tu privacidad" ofrece
una casilla opcional y **desmarcada**: "Sumar mis meditaciones al contador
anónimo". Sólo si se marca, el sitio publicado suma 1 a totales públicos en
Abacus (`https://abacus.jasoncameron.dev`, espacio `pausa-mia-app`), sin cookies
ni identificadores. Claves `v1-<hito>-<fuente>`:

- `inicio`: la pestaña empezó el cuestionario o una pausa de un toque (una vez por
  pestaña; hasta el 26/12/2026 las de un toque no sumaban acá).
- `creada`: se generó un guion (cada meditación creada).
- `escuchada`: arrancó el audio de esa meditación (una vez por meditación).
- `completa`: el audio terminó todos sus segmentos (callbacks, no escucha humana).

Fuente: `?pm_source=` de la lista cerrada `meta`, `facebook`, `instagram`,
`threads`, `tiktok`, `youtube`, `x`, `whatsapp`, `okara`, `newsletter`, `shared`,
`recordatorio`, `buscador`, `iprofesional`, `wwwhatsnew`, `mindfulness`, `sysarmy`,
`appstore`, `producthunt`, `alternativeto`, `shipitsoon`; cualquier otro valor cuenta como `directo`. No se envían respuestas, diario,
guion, audio, cuenta, URL ni referrer; Abacus sí recibe datos técnicos de
conexión (IP), por eso se pide permiso, según `AGENTS.md` y la política de
privacidad publicada (actualizada el 13/10/2026 con este contador y Abacus como
proveedor). El permiso se recuerda en el dispositivo (`mam-counter-consent`)
para poder contar regresos: "Dejar de contar" (pie de página) o
"Borrar esta sesión" lo retiran; lo ya sumado no se puede restar porque no está
asociado a nadie. DNT/GPC y `?pm_qa=1` lo desactivan aunque esté marcado. Se
configura sólo con `VITE_ANON_COUNTER_URL` (https) y `VITE_ANON_COUNTER_NAMESPACE`
en el workflow de Pages; `VITE_DISABLE_ANALYTICS=true` lo apaga. Lectura:
`GET https://abacus.jasoncameron.dev/get/pausa-mia-app/v1-creada-meta` (404 si
todavía no hubo eventos). Los totales son un piso (sólo quienes aceptan), públicos
y aproximados: cualquiera que conozca la clave puede leerlos o inflarlos, y Abacus
vence una clave sin uso durante 6 meses.

### Otros idiomas (29/12/2026)

Una pausa guiada en 24 idiomas (`/en/`, `/pt/`, `/ja/`…), los oficiales de los 40 países
que aparecen en App Store Connect. Los textos están en `idiomas/textos/`; después de
tocarlos, `npm run idiomas` rehace las páginas, el sitemap y los enlaces.

- Son páginas aparte, más simples: cuatro pausas de 1 a 7 minutos, sin nada para escribir.
  La detección de crisis sólo se midió en español; no sumar un campo de texto sin medirla
  en ese idioma. La ayuda está siempre a la vista, con la fuente de cada número.
- Hablan con una voz del dispositivo (nunca una por internet), no con la de Leonardo. Si no hay una de ese idioma,
  las frases se leen en pantalla y la pausa dura lo mismo.
- La traducción es de una IA y la página lo dice. Falta que la lea alguien de cada idioma.

### Un enlace por canal (26/12/2026)

`npm run canales` muestra el enlace de cada canal de difusión y sus totales: cuántas
pestañas empezaron, cuántas pausas sonaron, cuántas terminaron y cuántos regresos hubo.
Son sólo de quienes dieron permiso. Quien abre el enlace y se va sin dar permiso no se
cuenta: sumarlo exigiría cambiar la política de privacidad. Para agregar un canal,
sumarlo a `tools/canales.mjs` y a la lista cerrada de `src/lib/anonymousCounter.ts`.

### Métricas voluntarias del recorrido

Fase del 06/10: informe privado por cohortes/días ART, conversiones y
cobertura explícita, sin crear una base vacía cuando no hay datos accesibles.
DNT/GPC bloquean el embudo sin ocultar borrado/reintentos. La API se
desplegó el 26/12/2026; **sin comprobar que reciba eventos reales**. Alcance, pruebas y pendientes:
[USAGE_METRICS_PHASE1_2026-10-06.md](docs/USAGE_METRICS_PHASE1_2026-10-06.md).

Segunda fase local: tiempo opcional de generación/validación del guion, medido
en el cliente y persistido con el resultado consentido, sin contenido personal.
[USAGE_METRICS_PHASE2_2026-10-06.md](docs/USAGE_METRICS_PHASE2_2026-10-06.md).
Los eventos antiguos sin tiempo no equivalen a 0 ms.

El cliente nuevo no envía visitas automáticas. Sólo tras un permiso separado y
opcional envía nombres cerrados de pasos del recorrido a `/api/funnel/event`:
entrada consentida, inicio de cuestionario, guion generado, audio iniciado,
audio terminado por callbacks, cierre, feedback y errores genéricos. El token
aleatorio de cada recorrido vive sólo en memoria; el servidor guarda su hash,
fecha UTC, fuente de enlace de una lista cerrada y los pasos. Nunca envía
respuestas, diario, guion, audio, calificación, cuenta, URL, referrer ni cookies.
Una práctica nueva vuelve a pedir permiso. Retirar permiso o borrar sesión pide
eliminar los recorridos de esa pestaña; si falla, la interfaz avisa y permite
reintentar antes de cerrarla. No se interpreta un evento de audio como prueba de
que alguien lo escuchó. El informe privado agregado se obtiene dentro de la
máquina del servidor con `node /app/server/funnelReport.mjs`; no hay endpoint
público de informe. Conserva sólo los últimos 30 días en la base activa y purga
al iniciar o usar la API; una máquina detenida purga al despertar. Pruebas con
`?pm_qa=1` se excluyen. `?pm_source=instagram|tiktok|okara|newsletter|shared`
clasifica sólo esos enlaces; los demás quedan sin atribución. Detalles y límites
en `docs/PRODUCT_FUNNEL_RELEASE_2026-09-26.md`.

El contador anterior queda como **histórico, separado y no comparable**. Su API
sigue disponible para operaciones y clientes viejos, pero la interfaz nueva no
lo consulta ni muestra como si fueran personas o prácticas completadas:

```bash
curl -sS https://pausa-mia-api.fly.dev/api/visitors/count
# {"uniqueVisitors":N,"pageviews":N,"sessionCompletes":N}
```

## Motores de voz

La voz es independiente del motor que escribe el guion. Ninguna se activa sin un
gesto de la persona, y ninguna reemplaza a otra en silencio.

| Voz                        | Dónde se genera               | Código                                          |
| -------------------------- | ----------------------------- | ----------------------------------------------- |
| **Leonardo**               | `voice-service/`, con permiso | `leonardoVoice.ts`, `useLeonardoVoicePlayer.ts` |
| **Argentina neuronal**     | En el dispositivo (≈114 MB)   | `voiceEngine.ts`, `piperEngine.ts`              |
| **Argentina por internet** | `voice-service/`, con permiso | `remoteVoiceService.ts`                         |
| **Neutra neuronal**        | En el dispositivo (≈63 MB)    | `voiceEngine.ts`, `piperEngine.ts`              |
| **Voz del navegador**      | Voces instaladas              | `voiceService.ts`, `useSpeechPlayer.ts`         |

- Los modelos se descargan sólo al preparar el audio y quedan en `Cache Storage`.
  Los de es-AR se pueden cambiar con `VITE_PIPER_ES_AR_VOICE_URL` y
  `VITE_PIPER_ES_AR_VOICE_CONFIG_URL`.
- La voz neuronal se da por buena sólo después de producir audio real en esa sesión.
- La velocidad y las pausas viven en `voiceCadence.ts`; si este archivo y el código no
  coinciden, manda el código.
- Si algo falla, se muestra la causa y siempre queda la opción de leer el guion.

Si el navegador bloquea `audio.play()` por una política de autoplay (frecuente en
iOS/Safari), el WAV queda expuesto en un reproductor HTML nativo visible y con un
botón de reintento que requiere un gesto. Así la reproducción no depende de que una
promesa asíncrona conserve el gesto original.

### Voz remota (sitio publicado y local)

El sitio publicado incrusta
`VITE_ARGENTINE_TTS_ENDPOINT=https://pausa-mia-voz-ar.fly.dev` en el build de
Pages (`.github/workflows/pages.yml`). Sigue siendo sólo frontend: la UI exige
consentimiento explícito (casilla desmarcada) y, con el endpoint configurado,
muestra la ruta remota en es-AR aunque Piper local esté idle. El servicio recibe
sólo el texto del segmento (`POST /v1/tts`); no diario, perfil ni fuentes.

Esa instancia Fly usa autostop (`min_machines_running = 0`): el primer request
puede tardar por cold start y hay costo de máquina/egress. Este repo no despliega
ni modifica secretos de Fly.

Para desarrollo local (sin tocar el endpoint público):

```bash
# Terminal 1 — servicio (mock sin modelo, o piper con modelo descargado)
cd voice-service && npm install && cp .env.example .env && npm run dev

# Raíz del prototipo — .env
VITE_ARGENTINE_TTS_ENDPOINT=http://127.0.0.1:8787

# Terminal 2
npm run dev
```

Guía de prueba por dispositivo:
`docs/REMOTE_ARGENTINE_VOICE_DEVICE_VERIFICATION.md` (matriz vacía; no asumir
cobertura sin probar). Receta de imagen: `voice-service/README.md` y
`fly.toml.example`.

Independientemente del motor, `voiceService.selectVoice` nunca etiqueta una voz
distinta de `es-AR`/`es_AR` como argentina: si sólo hay `es-MX` u otra variante, el
`fallbackMessage` y el campo `isArgentine: false` lo dejan explícito tanto en la
interfaz como en las pruebas (`voiceService.test.ts`).

## Privacidad y almacenamiento

| Dato                                             | ¿Se guarda?                           | Dónde                                                                        |
| ------------------------------------------------ | ------------------------------------- | ---------------------------------------------------------------------------- |
| Respuestas de sesión (situación, estado, diario) | No por defecto                        | Solo memoria; se borra al cerrar sesión                                      |
| Preferencias (variante, duración, estilo)        | Solo con consentimiento explícito     | `localStorage` del navegador                                                 |
| Transmisión a IA                                 | Solo con consentimiento independiente | Servidor local → proveedor; cuerpo `{ payload }` sin flags de consentimiento |
| Texto del guion a voz remota                     | Solo con consentimiento independiente | `VITE_ARGENTINE_TTS_ENDPOINT` → `POST /v1/tts`; sin diario/perfil/fuentes    |
| Diario completo a IA                             | Nunca                                 | Solo fragmentos seleccionados (máx. 200 chars/campo)                         |
| Coincidencia vista previa / envío                | Sí                                    | Mismo `AiTransmissionPayload`; detalle “Ver datos técnicos exactos”          |

**Borrar sesión** elimina datos en memoria, preferencias guardadas (`mam-saved-preferences`)
y cancela audio activo (Web Speech y el mismo `HTMLAudioElement` de sesión argentina).
La pantalla `Sesión borrada` confirma el resultado con un checklist visible; no es un
reset silencioso.

### Fuentes adicionales

El paso de contexto permite sumar notas o archivos `.txt`, `.md` y `.json` (también
`.csv` si se arrastran), hasta 10 por vez y 5 MB cada uno. Se leen en el navegador, se
usan como máximo 500 caracteres de cada nota y se pueden quitar antes de generar.

### Configuración de producción (frontend)

Variables recomendadas para publicar:

- `VITE_ACCOUNT_API_URL=https://<tu-backend-cuentas>` para cuentas, sesión y conectores.
- `VITE_ARGENTINE_TTS_ENDPOINT=https://<tu-servicio-voz>` para voz es-AR remota opt-in.
- `VITE_BASE_PATH=/` o `/pausa-mia/` según subruta de despliegue.

Ninguna variable `VITE_*` debe incluir secretos (`client_secret`, tokens o claves).

## Pausa de seguridad — Argentina

- Línea nacional: **0800-999-0091** (gratuita, confidencial, 24/7)
- Emergencias inmediatas: **911** o servicios locales
- Fuente oficial: https://www.argentina.gob.ar/node/492429
- No se usa 141 ni 107 como línea general de contención
- No diagnostica ni evalúa riesgo clínico
- Revisa todos los campos libres y las notas, al avanzar de pantalla y antes de generar
- Quita usos cotidianos («me muero de sueño») y busca frases de crisis en el resto;
  ante la duda («me quiero matar») muestra la ayuda
- Frases de prueba y límites conocidos: `src/__tests__/fixtures/safetyPhrases.ts`

## Duración estimada

- Ritmo de narración: ~100 palabras/minuto + pausas entre segmentos
- Tolerancia documentada: **±1 minuto** respecto a la duración elegida (1/3/5/10)
- `estimatedMinutes` se calcula del guion real, no copia la opción elegida

## Publicación estática — Pausa Mía

Estado: **publicado y verificado** en
https://leo8190.github.io/pausa-mia/. GitHub Pages publica sólo el frontend estático.
El TTS argentino remoto activo es `https://pausa-mia-voz-ar.fly.dev` (inyectado en
el build; texto del guion sólo tras consentimiento; Fly con autostop/costo).

Lo que quedó listo para publicar el sitio **Pausa Mía** en GitHub Pages:

| Archivo                       | Función                                                                                               |
| ----------------------------- | ----------------------------------------------------------------------------------------------------- |
| `vite.config.ts`              | `base` configurable vía `VITE_BASE_PATH`, con `/pausa-mia/` por defecto                               |
| `.gitignore`                  | Excluye `node_modules`, `dist`, `.env`, `*.tsbuildinfo` y artefactos de audio                         |
| `public/.nojekyll`            | Evita que GitHub Pages procese el sitio con Jekyll                                                    |
| `public/manifest.webmanifest` | Manifest instalable (`standalone`, `start_url` `/pausa-mia/`, sin service worker)                     |
| `public/icon.svg`             | Ícono local referencial (sin dependencias externas ni datos personales)                               |
| `.github/workflows/pages.yml` | `npm ci` → `npm run build` (con `VITE_BASE_PATH` y `VITE_ARGENTINE_TTS_ENDPOINT`) → artifact → deploy |

### Base path

El `base` de Vite se toma de `VITE_BASE_PATH` y se normaliza para que siempre tenga
barra inicial y final. Sin variable definida, el build asume `/pausa-mia/`, que
corresponde a un repositorio llamado `pausa-mia` servido en
`https://<usuario>.github.io/pausa-mia/`.

```bash
# Build para otra subruta
VITE_BASE_PATH=/otro-nombre/ npm run build

# Build para dominio propio o raíz del sitio
VITE_BASE_PATH=/ npm run build
```

En el workflow, el valor se puede sobrescribir con una variable de repositorio
`VITE_BASE_PATH` sin editar el YAML. Como el `base` también aplica en desarrollo,
`npm run dev` sirve la app en `http://localhost:5173/pausa-mia/`.

### Instalar como aplicación (móvil / escritorio)

Pausa Mía incluye un **Web App Manifest** para instalarse como shell de lanzamiento
(`display: standalone`). No hay service worker: la instalación no implica modo
offline ni caché de diario, perfil, guion o audio.

1. Abrí https://leo8190.github.io/pausa-mia/ (o `http://localhost:5173/pausa-mia/`
   en desarrollo) en un navegador compatible.
2. **Android (Chrome/Edge):** menú → «Instalar aplicación» / «Agregar a la pantalla
   de inicio».
3. **iOS (Safari):** Compartir → «Agregar a pantalla de inicio».
4. **Escritorio (Chrome/Edge/Chromium):** ícono de instalación en la barra de
   direcciones, o menú → «Instalar Pausa Mía…».

El `start_url` del manifest apunta a `/pausa-mia/`, coherente con el `base` por
defecto de Vite y con GitHub Pages. Los archivos de `public/` se copian a `dist/`
en el build; en desarrollo Vite los sirve bajo la misma base.

**Límite de red / TTS:** la app instalada sigue necesitando red para cargar el
sitio y, si se elige, para descargar el modelo Piper local o usar el TTS argentino
remoto tras consentimiento. Sin conexión no hay reproducción TTS garantizada; el
guion puede leerse en pantalla cuando ya esté generado en la sesión actual.

### Qué queda fuera del sitio publicado actual

- Pages sirve sólo archivos estáticos. El servidor (`server/`) y la voz (`voice-service/`)
  corren en Fly y se despliegan aparte: `docs/DESPLEGAR_SERVIDORES.md`.
- La IA se usa sólo con un código del paquete, de regalo o comprado. Sin código, el sitio
  escribe el guion con el **motor local por reglas**.
- La voz argentina Piper se descarga del repositorio público del modelo, sólo cuando la
  persona lo pide. El texto del guion va al servicio de voz sólo con permiso.
- Los artefactos de audio de `artifacts/` quedan ignorados por Git y no viajan al build.

### Publicación verificada

El repositorio `pausa-mia` y su workflow de Pages están activos. La URL pública se
verificó después de una ejecución exitosa de GitHub Actions.

## Limitaciones reales

- La calidad de voz depende del SO y navegador; no hay voz comercial incluida.
- **No podemos prometer que funcione en "cualquier celular o PC".** El motor por
  defecto (Web Speech API) depende de lo que cada sistema operativo instale:
  - Windows/Edge/Chrome de escritorio suelen traer voces `es-MX`/`es-ES`; una voz
    `es-AR` real es poco común salvo que el usuario la instale manualmente.
  - Android varía según fabricante y el motor TTS instalado (Google, Samsung, etc.).
  - iOS/Safari expone voces del sistema, pero con comportamiento de `pause`/`resume`
    menos consistente que en escritorio.
  - Navegadores sin `speechSynthesis` (algunos WebViews embebidos, navegadores muy
    antiguos) no reproducen audio en absoluto; la app sigue mostrando el guion para
    lectura.
  - Cuando no hay voz `es-AR` real, la interfaz lo dice explícitamente
    (`fallbackMessage`, `isArgentine: false`) en vez de etiquetar otra voz como
    argentina.
- La voz argentina neuronal es-AR está implementada y se verifica con una síntesis
  real antes de habilitar la reproducción. La primera preparación descarga unos
  114 MB y necesita `WebAssembly`, `Cache Storage`, `TextDecoder`, HTMLAudioElement
  y un navegador moderno. La ruta remota agrega audio WAV estándar y controles
  nativos si el autoplay está bloqueado. **No hay compatibilidad universal:** no se
  puede garantizar que Piper local, Web Speech ni la ruta remota opcional funcionen
  en cualquier celular, PC, WebView o navegador. En fallo, la UI informa la causa;
  Web Speech y el remoto (`VITE_ARGENTINE_TTS_ENDPOINT`) sólo tras
  gesto/consentimiento explícitos — nunca en silencio. Ver la matriz en
  `docs/REMOTE_ARGENTINE_VOICE_DEVICE_VERIFICATION.md`.
- El detector de seguridad es conservador por frases, no evalúa riesgo clínico.
- La IA pasó su prueba real (`docs/GUION_CON_IA.md`). El paquete se vende sólo en la web
  (`docs/PAQUETE.md`).
- El backend tiene cuentas opcionales, que guardan sólo duración, voz y estilo: nunca el
  diario ni textos personales. La voz por internet pide permiso siempre.
- OAuth quedó activo sólo para `google_calendar` y `google_drive` cuando hay
  variables de entorno configuradas. `social_networks` sigue desactivado.

## Límites del producto

- No es terapia, psicología, tratamiento ni diagnóstico.
- No promete curar, reducir ni resolver condiciones de salud.
- Sólo para mayores de 18 años.
- No reutiliza audio, voces ni credenciales de otros proyectos.

## Licencia

Prototipo de Leonardo Apollonio, bajo la marca comercial **Pausa Mía**, en fase de
prueba pública controlada. **León Developments** es el nombre operativo del equipo,
no una sociedad constituida. No se despliegan
claves, el servidor IA ni OAuth sin configurar primero credenciales y revisión de
seguridad. La voz remota del sitio publicado usa
`https://pausa-mia-voz-ar.fly.dev` (autostop/costo en Fly) y exige consentimiento; en
local el endpoint sigue vacío salvo `.env`.

## Si algo falla

- **Almacenamiento bloqueado o lleno:** la app sigue con la memoria de la pestaña; al
  cerrarla no queda nada guardado.
- **Error inesperado en la pantalla:** `AppErrorBoundary` ofrece volver a abrir o
  borrar lo guardado, en vez de dejarla en blanco.
- **Petición inválida al servidor de cuentas:** responde 400, 413 o 500 y sigue atendiendo.
- **Teléfono viejo (iOS anterior a 16):** `oldBrowserFallback.ts` agrega lo que falta para
  dar el permiso de estadísticas y usar el paquete.
