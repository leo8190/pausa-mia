# Meditación a Medida

Prototipo web local, en español, que convierte un cuestionario breve y fuentes de
contexto opcionales en una meditación guiada reproducible como audio.

Proyecto separado del canal de YouTube **Mapa de la Meditación**.

## Ritmo del español neutro — 14/10/2026

Tras escuchar la prueba pública, Leonardo señaló que «Español neutro» sonaba un
poco lento. Se reduce su factor de duración de 1,5 a 1,4: la articulación resulta
aproximadamente un 7 % más rápida. Conserva el modelo, el tono, las pausas entre
oraciones de 0,9 s y la reproducción a 1x. El ajuste sólo corresponde a la voz
neutra local; las voces argentina y Leonardo conservan sus parámetros.

## Versión web — 06/10/2026

Esta entrega reúne la voz neutra neuronal latinoamericana, el pequeño ajuste de
velocidad aprobado durante las pruebas y una sola sesión de voz residente al
alternar. Conserva la opción argentina, las pausas, el modo invitado y los permisos.
Los apartados fechados anteriores son evidencia histórica: «no publicado» describe
el estado de esa fase, no una certificación del despliegue actual.

La voz clonada de Leonardo y los servidores nuevos no quedan habilitados por esta
entrega estática. Su integración necesita acceso seguro y verificaciones propias.
Tampoco constituye publicación en tiendas ni validación legal/comercial completa.

## Objetivo de esta fase

### Foco al confirmar el borrado — 16/10/2026

La confirmación de «Borrar esta sesión» enfoca «Cancelar» para facilitar su uso
con teclado y devuelve el foco al botón de borrado al cancelar. No mueve el foco
al montar el botón por primera vez. Un test Vitest verifica dos aperturas y
cancelaciones consecutivas, sin borrar datos.

Verificado: `npx vitest run src` (465 pruebas, 51 archivos), `npx eslint src`,
`npx tsc -b`, `npm run build` y Prettier sobre los dos archivos modificados de
`src/`. La suite emite avisos de React `act` en pruebas de bienvenida; no falla.
Verificación en DOM simulado, sin prueba manual con lector de pantalla.

### Alternativa neuronal para español neutro — prueba local 04/10/2026

- La opción neutra ya no depende por defecto de la voz básica del teléfono.
  Usa un modelo latinoamericano propio (`es_MX-ald-medium`) con las pausas serenas
  existentes. La voz argentina no cambia; el neutro nunca usa su servicio remoto.
- Preparación explícita y caché del modelo (aprox. 63 MB), sin enviar el guion.
  Audio y texto preparados sólo en memoria; cancelación al cambiar de voz o borrar.
  Si falla, otra voz del dispositivo se ofrece sólo tras una elección explícita.
- Modelo/licencia y muestra real generada documentados en
  [NEUTRAL_VOICE_2026-10-04.md](docs/NEUTRAL_VOICE_2026-10-04.md).
  Leonardo valoró positivamente el timbre; el 05/10 se ajustó sólo el factor de
  duración neutro 1,6 → 1,5 para hablar un poco más rápido, sin acortar silencios.
  No publicado ni acreditado en iPhone físico; la nueva cadencia se entrega como
  muestra. No se contrató un proveedor pago ni cambió la voz argentina.

### Memoria del audio — preparación local 05/10/2026

- Una sola sesión neuronal residente. Al cambiar voz, se espera el final del
  trabajo anterior y se libera antes de cargar la nueva. Los archivos descargados
  permanecen en caché; no se cambia sonido, cadencia ni consentimiento.
- Las solicitudes del mismo modelo comparten carga y se sintetizan en orden.
  Cancelaciones no producen audio tardío; errores de carga o síntesis no bloquean la cola.
  Si falla la liberación, no se acumulan modelos ni se reintenta automáticamente;
  se explica cómo recuperar la página y se conserva la lectura del guion.
- 476/476 pruebas, lint/formato/build correctos y revisión independiente. Ahorro
  real de RAM/latencia en Android/iPhone todavía no medido. Sin publicación,
  voz clonada nueva, servicio, credenciales ni gastos; alcance y continuidad en
  [NEUTRAL_VOICE_2026-10-04.md](docs/NEUTRAL_VOICE_2026-10-04.md).

### Embudo de uso: primera fase local — 26/09/2026

- Separados entrada consentida, cuestionario, guion válido, audio iniciado,
  audio terminado, cierre, feedback y errores genéricos. Finalizar audio exige
  callbacks de todos los segmentos; detener/adelantar/cancelar no cuenta.
- Observador sólo en memoria, opcional y exclusivo de desarrollo:
  `VITE_PRODUCT_FUNNEL_PREVIEW=true npm run dev`. Se borra al retirar permiso,
  borrar o reiniciar sesión. Sin texto privado, identificadores, red ni persistencia.
- NO PUBLICADO. La rama retira los pings legados automáticos, pero no implementa
  aún colector remoto, estadísticas por campaña ni retención de producción.
  No mezclar los cinco session_complete históricos con audios escuchados enteros.
- Auditoría, unidades, pruebas y fase pendiente en
  [PRODUCT_FUNNEL_AUDIT_2026-09-26.md](docs/PRODUCT_FUNNEL_AUDIT_2026-09-26.md).

### Comentarios voluntarios de la beta — 24/09/2026

- Sección opcional al finalizar y acceso desplegable desde la bienvenida, sin
  obligar a completar una sesión, crear una cuenta ni responder la encuesta.
- Abre el correo con destinatario, asunto y cuerpo fijos; no adjunta datos de la
  cuenta, diario, respuestas ni guion. El usuario puede editar y decide enviarlo.
  Se avisa que el destinatario verá su dirección de remitente.
- Dirección visible y botón para copiarla; si el navegador no permite copiar,
  queda seleccionada para hacerlo manualmente, sin anunciar un éxito inexistente.
- Verificación: 384 pruebas en 44 archivos, lint, formato y compilación correctos.
  Incluye seis regresiones de contenido fijo, copia y sección opcional. No prueba
  recepción de correos ni suma participantes reales al experimento.
- Entrega estática separada desde `4fee855`: no incorpora L04, cambios de
  servidores, permisos Google, voces, analítica, dependencias ni anuncios pagos.

### Borrado de cuenta y permisos Google — 18/09/2026

- Antes de borrar la cuenta y sus datos del servidor, se intenta revocar cada
  vínculo de Google. La espera total está limitada a cinco segundos, en paralelo
  y sin reintentos; se cancela la solicitud si vence el plazo. Después se elimina
  la cuenta local aunque Google falle, sin conservar tokens para reintentos.
- La respuesta distingue permiso revocado, ausencia de vínculo y revocación no
  confirmada. Un token ausente o una respuesta ambigua no acreditan revocación.
  Los errores del proveedor y los secretos no se devuelven al navegador.
- Si la revocación no se confirma, la interfaz muestra un aviso y el enlace a las
  conexiones de Google para retirar el permiso manualmente. También advierte
  ante un servidor anterior que no informa el resultado. Un fallo del propio
  borrado muestra error y no anuncia éxito ni oculta la cuenta.
- El mensaje diferencia los datos de la cuenta de los guardados en el dispositivo.
  No se implementó el borrado de analítica ni de copias de respaldo; tampoco se
  declara resuelto el flujo independiente de desconexión (L04/L05).
- Verificación: 378 pruebas en 43 archivos (16 nuevas), lint, formato, sintaxis
  del servidor y compilación correctos. Cuatro regresiones de borrado/aviso
  fallaban antes de implementar. Google está simulado: sin cuentas reales,
  llamadas de revocación externas ni despliegue.
- Esta entrega conserva la mejora de arranque `eb578e5`. Requiere entrega coordinada
  de interfaz y servidor; la versión anterior de la interfaz no muestra el nuevo
  aviso. Las bases Android/iPhone no se modificaron.

### Arranque argentino sin trabajo descartado — 17/09/2026

- «Preparar audio» y «Empezar ahora» preparan el primer segmento real en el
  dispositivo; al reproducir se consume ese mismo audio una sola vez. Se elimina
  la síntesis previa de una frase de prueba que se descartaba. No se cambia voz,
  cadencia, guion ni controles nativos de iPhone.
- El comienzo preparado vive sólo en memoria. Se descarta al cambiar su texto,
  preparar otra vez, detener, reiniciar, cambiar de modo, borrar la sesión o salir
  del reproductor. Una preparación cancelada que termina tarde no puede revivirlo.
- El calentamiento remoto sigue usando exclusivamente una frase fija, nunca el
  comienzo personal; conserva el consentimiento explícito. No se hicieron llamadas
  reales al servicio ni se modificó el servidor.
- Verificado: 362 pruebas en 42 archivos, lint, formato y build correctos. Once
  pruebas nuevas del ciclo del audio y dos pruebas de interfaz reforzadas.
  La evidencia demuestra una síntesis inicial en lugar de dos; no es una medición
  de segundos ahorrados en teléfonos. La descarga inicial del modelo y la demora
  del servicio remoto siguen pendientes. No hay validación auditiva nueva.
- La integración en la base Android se entrega por separado. El código compartido
  no sustituye una prueba de arranque y audio en un dispositivo real.

### Estado personal opcional — 17/09/2026 (L07)

- «¿Cómo te sentís?» permite «Prefiero no responder». Se puede completar el flujo
  rápido o revisar el guion sin ese dato; el atajo no inventa un estado tranquilo.
- Al dejar «Otro» se descarta su texto, sin mantenerlo oculto ni usarlo al generar.
  El resumen y el envío a IA omiten el estado no compartido. Consentimiento y pausa
  de seguridad siguen vigentes para los demás datos presentes.
- El guion local conserva al menos dos detalles distintos de práctica. Cliente y
  servidor rechazan una salida que declare usar un estado no proporcionado; el
  cliente recurre al motor local. El prompt prohíbe inferir el estado omitido.
- Este control verifica los identificadores declarados por la IA, no demuestra
  ausencia de toda inferencia posible en lenguaje natural. No constituye aprobación
  legal ni aceptación de Apple/Google. No se modificaron voces ni cobros.
- El cambio forma parte del código compartido por web y móvil. Cada paquete debe
  reconstruirse; el despliegue del servidor es independiente.
- Verificación: 351 pruebas en 41 archivos, lint, formato, compilación de producción
  y sintaxis del servidor correctos. Incluye 120 combinaciones sin estado, ambos
  recorridos de la interfaz, descarte de texto y respuesta IA inválida simulada.
  Sin prueba nueva de audio real ni cambios de infraestructura.

### Interfaz simplificada — 17/09/2026

- Sin descargas de fragmentos, contadores de segmentos ni pasos numerados. Al
  escuchar, el texto queda en «Leer la meditación» y los controles aparecen cuando
  hacen falta. Se conserva la posibilidad de editar, pausar, detener y reiniciar.
- Diario, archivos, cuenta y encuesta de precios son opcionales. Se quitaron
  diagnósticos internos, repeticiones y conexiones que todavía no están disponibles.
- Se conservan permisos explícitos, vista de los datos que se compartirían con IA,
  revocación, borrado y avisos de seguridad. No se cambiaron servicios ni voces.
- Pruebas de interfaz cubren las dos voces, el control nativo de audio, lectura
  opcional, edición, permisos y borrado. La revisión visual en Chrome con tamaño
  de celular no sustituye una prueba de audio en un iPhone real.
- Verificado: 334 pruebas en 40 archivos, lint, formato y compilación de producción
  correctos. Lectura y regreso a edición comprobados también en el navegador.

### Segundo ajuste de velocidad — 15/09/2026

A pedido de Leonardo (“Más lenta puede ser?”): Piper local/remoto pasa de 1.35
a 1.60, Web Speech neutro de 0.72 a 0.62 y argentino de 0.70 a 0.60. Se conserva
el tono natural, el guion, las pausas existentes y la reproducción remota a 1;
no se duplica la ralentización. Los valores del ajuste anterior debajo son históricos.
Esto modifica la velocidad al hablar, no resuelve la espera de arranque en frío.
Verificación: 312 pruebas del producto y 10 del servicio de voz correctas; lint,
formato y ambas compilaciones correctos. No se cambian permisos ni servicios.

### Ajuste de coherencia y voz — 15/09/2026

- Intención significa propósito y estilo significa técnica: las veinte combinaciones
  siguen disponibles y el check-in muestra un resumen combinado.
- Avisos para evitar respiración/cuerpo/emociones cuando ese mismo tema sostiene la
  práctica elegida; no se cambia la elección silenciosamente. Se omiten oraciones
  completas, no palabras sueltas que dejen instrucciones rotas. El filtro literal
  no pretende comprender todos los sinónimos ni todas las contradicciones posibles.
- Cierre para dormir compatible con concentración suave, sin forzar vigilia; se
  quitaron exigencias de incomodidad y referencias a sostener un minuto con sólo
  segundos de pausa. Se preservan los ajustes editoriales y de privacidad previos.
- “Empezar ahora” respeta duración y voz seleccionadas, conservando inicio con un
  solo clic. Una intención excluida tampoco reaparece en el título.
- Piper local pasa de 1.28 a 1.35. Servicio remoto: default configurable 1.35 y
  0.65 segundos entre frases; reproducción remota a velocidad 1 para no aplicar
  ralentización dos veces. Web Speech neutro 0.72, argentino 0.70, tono natural 1.
  Se conservan el normalizador de pronunciación y las pausas argentinas existentes.
- Verificación sobre la última versión pública 310a42e, no sobre la carpeta local
  atrasada: 312 pruebas en 37 archivos, incluidas 480 combinaciones de práctica;
  formato, lint y build correctos. Servicio de voz: 10 pruebas y build correctos.
  Aviso de conflicto y recuperación al cambiar opciones comprobados en navegador.
- El nuevo prompt del servidor IA queda preparado en código; no se desplegó el
  servidor de cuentas/IA en esta entrega. La validación del cliente protege también
  las respuestas IA. No se activaron servicios nuevos ni suscripciones.
- Referencias: [opciones oficiales de Piper 1.6.0](https://github.com/OHF-Voice/piper1-gpl/blob/v1.6.0/src/piper/__main__.py)
  y [guía corporal para dormir de UCLA](https://www.uclahealth.org/sites/default/files/documents/BodyScanForSleep_Transcript.pdf?f=22ffff6a),
  como orientación editorial, sin copiar el guion ni prometer efectos terapéuticos.
- La duración continúa siendo estimada, no cronometrada para cada voz/dispositivo.
  La calidez subjetiva requiere escucha; no se afirma validación humana. La demora
  de arranque en frío sigue siendo un pendiente separado de la velocidad al hablar.
- `npm ci` informa 6 avisos de dependencias del frontend (3 moderados, 2 altos,
  1 crítico): preexistentes, sin cambios de versiones en esta entrega; revisión
  separada pendiente. El servicio de voz no reportó vulnerabilidades en npm.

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

# Auditoría de dependencias de producción
npm audit --omit=dev
```

## Flujo implementado

1. **Bienvenida y límites** — bienestar general, no terapia; sin persistencia por defecto.
2. **Consentimiento** — casillas no preseleccionadas; procesamiento sólo con permiso explícito.
3. **Check-in** — momento, estado, intención, experiencia, estilo, duración (3/5/10), voz.
4. **Contexto opcional** — diario manual (hoy/ayer/anteayer), notas y archivos de texto opcionales.
5. **Resumen editable** — quitar cualquier dato; IA opcional cuando está disponible.
6. **Consentimiento IA** — si se elige IA, mostrar campos exactos a transmitir.
7. **Generación** — motor local por reglas o IA vía servidor local con fallback.
8. **Pausa de seguridad** — detector conservador; línea Argentina **0800-999-0091**.
9. **Revisión** — título, duración aproximada y texto completo.
10. **Reproducción** — voz argentina neuronal real (Piper/ONNX) para es-AR, con
    ruta remota opcional (WAV) tras consentimiento explícito, o fallback a Web
    Speech; Web Speech directo para español neutro.
11. **Cierre** — valoración y repetición deseada; encuesta opcional de precios (sin checkout).
12. **Borrado** — limpia sesión, preferencias locales y cancela audio en curso;
    muestra confirmación explícita (“Borrado confirmado”) sin dejar check-in,
    diario ni guion en pantalla.

## Arquitectura

```
src/
├── components/          # Pasos del flujo UI
├── hooks/               # useSession, useSpeechPlayer (Web Speech, es-neutro),
│                        # useArgentineVoicePlayer (voz neuronal es-AR local o remota),
│                        # useLocalFileDrop (arrastrar/soltar sin subir archivos)
├── lib/
│   ├── aiTransmissionPayload.ts # Payload mínimo único para vista previa y envío IA
│   ├── checkInSummary.ts        # Valores de resumen sin dependencia circular
│   ├── scriptEngine.ts       # Motor local + validación de calidad
│   ├── scriptProvider.ts     # Interfaz ScriptProvider (local + IA)
│   ├── contextSources.ts     # Diario manual e importación local
│   ├── preferencesStorage.ts # Solo variante, duración y estilo
│   ├── durationEstimator.ts  # Estimación por palabras + pausas
│   ├── situationReference.ts # Referencia breve sin citar literalmente
│   ├── safetyDetector.ts     # Pausa de seguridad
│   ├── safetySignals.ts      # Errores de tipeo y señales combinadas
│   ├── voiceService.ts       # Selección de voz Web Speech (sin falsos es-AR)
│   ├── voiceEngine.ts        # Descarga/caché del modelo es-AR y punto único de síntesis
│   ├── piperEngine.ts        # Inferencia Piper real (fonemizador + ONNX Runtime Web + WAV)
│   ├── remoteVoiceService.ts # Cliente POST /v1/tts (vacío en local; Fly en Pages)
│   ├── onlineConnector.ts    # Estado honesto de conectores/OAuth en frontend
│   ├── speechController.ts   # Cancelación global de audio
│   └── session.ts            # Estado de sesión en memoria
├── types/
└── __tests__/           # Unitarias + flujo React

server/
├── core.mjs             # Validadores puros IA (sin escuchar puerto)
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

| Modo      | Descripción                                                                                                                                                                                                                                                                                            |
| --------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Local** | Siempre disponible. Reglas determinísticas, sin red ni claves.                                                                                                                                                                                                                                         |
| **IA**    | Requiere `npm run server` con `.env` configurado. Consentimiento independiente. Payload mínimo (`operational`, `personal`, `context`) idéntico en vista previa, detalle JSON y solicitud; sin consentimientos en el cuerpo. Fallback local si falla. **Experimental** hasta prueba con proveedor real. |

Copiar `.env.example` a `.env` para probar IA. Sin `OPENAI_API_KEY`, el modo IA queda desactivado.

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

### Contador anónimo de totales, con permiso (13/10/2026)

Mientras la API de cuentas no esté restaurada, el embudo detallado no recibe
eventos. Para saber cuántas personas usan la app, el paso "Tu privacidad" ofrece
una casilla opcional y **desmarcada**: "Sumar mis meditaciones al contador
anónimo". Sólo si se marca, el sitio publicado suma 1 a totales públicos en
Abacus (`https://abacus.jasoncameron.dev`, espacio `pausa-mia-app`), sin cookies,
almacenamiento ni identificadores. Claves `v1-<hito>-<fuente>`:

- `inicio`: la pestaña empezó el cuestionario (una vez por pestaña).
- `creada`: se generó un guion (cada meditación creada).
- `escuchada`: arrancó el audio de esa meditación (una vez por meditación).
- `completa`: el audio terminó todos sus segmentos (callbacks, no escucha humana).

Fuente: `?pm_source=` de la lista cerrada `meta`, `facebook`, `instagram`,
`threads`, `tiktok`, `youtube`, `x`, `whatsapp`, `okara`, `newsletter`, `shared`;
cualquier otro valor cuenta como `directo`. No se envían respuestas, diario,
guion, audio, cuenta, URL ni referrer; Abacus sí recibe datos técnicos de
conexión (IP), por eso se pide permiso, según `AGENTS.md` y la política de
privacidad publicada (actualizada el 13/10/2026 con este contador y Abacus como
proveedor). El permiso vive sólo en memoria: "Dejar de contar" (pie de página) o
"Borrar esta sesión" lo retiran; lo ya sumado no se puede restar porque no está
asociado a nadie. DNT/GPC y `?pm_qa=1` lo desactivan aunque esté marcado. Se
configura sólo con `VITE_ANON_COUNTER_URL` (https) y `VITE_ANON_COUNTER_NAMESPACE`
en el workflow de Pages; `VITE_DISABLE_ANALYTICS=true` lo apaga. Lectura:
`GET https://abacus.jasoncameron.dev/get/pausa-mia-app/v1-creada-meta` (404 si
todavía no hubo eventos). Los totales son un piso (sólo quienes aceptan), públicos
y aproximados: cualquiera que conozca la clave puede leerlos o inflarlos, y Abacus
vence una clave sin uso durante 6 meses.

### Métricas voluntarias del recorrido

Fase local nueva del06/10: informe privado por cohortes/días ART, conversiones y
cobertura explícita, sin crear una base vacía cuando no hay datos accesibles.
DNT/GPC bloquean el embudo sin ocultar borrado/reintentos. Código preparado,
**no desplegado ni recibiendo eventos reales**; el servicio de API está pendiente
de restauración. Alcance, pruebas y pendientes:
[USAGE_METRICS_PHASE1_2026-10-06.md](docs/USAGE_METRICS_PHASE1_2026-10-06.md).

Segunda fase local: tiempo opcional de generación/validación del guion, medido
en el cliente y persistido con el resultado consentido, sin contenido personal.
[USAGE_METRICS_PHASE2_2026-10-06.md](docs/USAGE_METRICS_PHASE2_2026-10-06.md).
Tampoco está desplegada; eventos antiguos sin tiempo no equivalen a0ms.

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

La reproducción es independiente del motor de generación del guion. Hay tres motores
de **voz** posibles, evaluados y mostrados en `CheckInStep` y `PlaybackStep` mediante
`voiceEngine.ts` y `VoiceEngineStatus.tsx`:

| Motor                           | Estado                                                       | Cómo funciona                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| ------------------------------- | ------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Web Speech API**              | Disponible según navegador/SO                                | Usa las voces instaladas en el dispositivo. Es el único motor para español neutro y el fallback confirmado para es-AR.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| **Neuronal es-AR (Piper/ONNX)** | Real; requiere un gesto explícito ("Preparar voz argentina") | Ejecuta `es_AR-daniela-high` (`rhasspy/piper-voices`, archivos del modelo publicados bajo MIT; revisar también el `MODEL_CARD` y las atribuciones del dataset) enteramente en el navegador: fonemizador Piper (WASM/espeak-ng) + inferencia ONNX Runtime Web + conversión PCM→WAV (`piperEngine.ts`). El modelo (≈114 MB) y su config se descargan sólo al presionar el botón, con progreso visible, y quedan en `Cache Storage` para sesiones futuras. Sobreescribible con `VITE_PIPER_ES_AR_VOICE_URL`/`VITE_PIPER_ES_AR_VOICE_CONFIG_URL` para servir el modelo desde un host propio.                                                            |
| **Remoto es-AR (opcional)**     | Activo en el sitio publicado; nunca automático               | Si `VITE_ARGENTINE_TTS_ENDPOINT` está definido, `PlaybackStep` muestra primero "Usar voz argentina remota" en es-AR (antes que Piper local) para preferir la voz neuronal WAV frente al Web Speech genérico. Opt-in: casilla de consentimiento desmarcada y botón deshabilitado hasta marcarla. Evita descargar el modelo local. El cliente (`remoteVoiceService.ts`) hace `POST { text }` a `VITE_ARGENTINE_TTS_ENDPOINT/v1/tts`. El build de Pages usa `https://pausa-mia-voz-ar.fly.dev`. El servicio (`voice-service/`) usa Piper `es_AR-daniela-high` con `--length_scale` sereno (~1.28; `ARG_TTS_LENGTH_SCALE`). Fly tiene autostop y costo. |

`voiceEngine.getVoiceEngineStatuses()` verifica de forma honesta, en cada dispositivo:

- Si el navegador soporta la Web Speech API (`speechSynthesis`).
- Si el navegador soporta las APIs que un runtime WASM/ONNX necesita (`WebAssembly`,
  `Cache Storage`, `TextDecoder`, `fetch` y `HTMLAudioElement`/`Audio`).
- Si la síntesis neuronal ya produjo realmente un `Blob` de audio **en esta sesión de
  navegador** (`hasVerifiedNeuralVoiceInSession`). Un `HEAD` exitoso al modelo nunca
  alcanza para marcar el motor como "disponible": sólo una inferencia real lo hace.

En `PlaybackStep`, si la variante elegida es es-AR, la interfaz prioriza la voz
neuronal frente al Web Speech del navegador (erres genéricas poco fiables). Con
`VITE_ARGENTINE_TTS_ENDPOINT` configurado, la remota WAV aparece **antes** que
"Preparar voz argentina" local; ambas siguen siendo opt-in. La preparación local
usa `length_scale` × 1.28; el fallback Web Speech es-AR baja rate/pitch y refuerza
`rr` / erre inicial sólo en el texto hablado (el guion visible no cambia). Las
pausas entre frases se alargan un ~12 % en rutas argentinas. El WAV remoto se
reproduce en el mismo `HTMLAudioElement` de sesión con `playbackRate` ≈ 0.78125
(`1 / 1.28`) para igualar la cadencia serena de Piper local si el servicio en
Fly aún no aplicó `--length_scale`. Si la preparación o la
reproducción fallan (o el navegador no soporta WASM/ONNX), se muestra el error
explícito y —si hay endpoint— la remota **antes** de "Usar voz del dispositivo
(no es argentina)"; sin endpoint, el aviso de servicio faltante y después la voz
no argentina. Web Speech y el remoto **nunca** se activan automáticamente. Sin
Web Speech (p. ej. español neutro en un navegador sin síntesis), "Reproducir"
queda deshabilitado y aparece "Leer el guion".

Si el navegador bloquea `audio.play()` por una política de autoplay (frecuente en
iOS/Safari), el WAV queda expuesto en un reproductor HTML nativo visible y con un
botón de reintento que requiere un gesto. Así la reproducción no depende de que una
promesa asíncrona conserve el gesto original.

En el check-in y en reproducción también aparece “Compatibilidad de este dispositivo”:
son comprobaciones locales de HTMLAudioElement/WAV, WebAssembly, Cache Storage,
TextDecoder, Web Speech y configuración del endpoint. “Configurado / opt-in” no
significa que el servidor esté disponible; el diagnóstico nunca hace un request ni
incluye guion, diario, perfil o la URL del endpoint. Se puede copiar para comparar
resultados entre celulares y PCs.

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

El paso de contexto permite agregar, con selección independiente, archivos locales
exportados por la persona: perfil de Google, calendario de Google, diario/notas y
exportaciones de Instagram, Facebook, X, LinkedIn o TikTok. Se pueden elegir varios
archivos, soltarlos en la zona de importación y, cuando corresponde, leer CSV. Se
interpretan en el navegador, se pueden quitar antes de generar y no se envían a
servidores. Los botones de conexión directa del frontend permanecen deshabilitados por
ahora en este paso; el flujo OAuth real se gestiona desde el panel de cuenta
autenticada en Bienvenida.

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
- Tolerancia documentada: **±1 minuto** respecto a la duración elegida (3/5/10)
- `estimatedMinutes` se calcula del guion real, no copia la opción elegida

## Verificaciones ejecutadas

| Comando                | Resultado                                                                |
| ---------------------- | ------------------------------------------------------------------------ |
| `npm run format:check` | ✅                                                                       |
| `npm run lint`         | ✅                                                                       |
| `npm test`             | ✅ 203 tests (unitarias + flujo React + servidor mockeado; sin API real) |
| `npm run build`        | ✅                                                                       |
| `voice-service` tests  | ✅ 3 tests (`ARG_TTS_BACKEND=mock`, sin modelo ni deploy)                |
| `npm audit --omit=dev` | (no re-ejecutado en este handoff)                                        |

### Auditoría de motores de voz y modos disponibles (2026-08-19)

- `FutureIntegrations`, `ContextStep`, `scriptProvider`, `AiConsentStep`, `voiceService`
  y `useSpeechPlayer` fueron auditados: las fuentes externas sólo se agregan mediante
  archivos locales con consentimiento por selección y las conexiones OAuth siguen
  desactivadas. `scriptProvider` ya declaraba el motor IA
  como dependiente de un servidor local configurado, con fallback honesto al motor
  local; `SummaryStep` ya deshabilita la opción IA cuando `aiAvailable` es falso.
- Se agregó `voiceEngine.ts` con tres adaptadores explícitos (`web-speech`,
  `neural-piper-es-ar` y `remote-wav-es-ar`) y el panel `VoiceEngineStatusPanel`, visible en el check-in y
  en la reproducción, que reporta disponibilidad real por dispositivo en vez de un
  texto genérico.
- Se agregó el campo `isArgentine` a `VoiceSelection` y la función exportada
  `isArgentineVoice` para que ninguna voz distinta de `es-AR`/`es_AR` pueda
  etiquetarse como argentina, con pruebas dedicadas.
- Se integró la voz neuronal es-AR real (`es_AR-daniela-high`, `rhasspy/piper-voices`,
  archivos del modelo bajo MIT; revisar `MODEL_CARD` para las atribuciones del
  dataset) mediante un adaptador propio (`piperEngine.ts`): fonemizador Piper
  (WASM/espeak-ng, cargado como script clásico), inferencia con ONNX Runtime Web
  (`onnxruntime-web/wasm`) y conversión PCM→WAV en el cliente. Se optó por un
  adaptador propio en vez de `@mintplex-labs/piper-tts-web@1.0.5` porque esa versión
  no incluye `es_AR` en su lista fija de voces y fija la URL del modelo a un espejo de
  terceros (`diffusionstudio/piper-voices`) que, verificado con la API de Hugging Face
  el 2026-08-19, no contiene la carpeta `es/es_AR`. El adaptador acepta cualquier URL
  de modelo `.onnx`/config, con `rhasspy/piper-voices` como valor por defecto
  (confirmado con `HEAD`: 114.199.011 bytes).
- El modelo (≈114 MB) se descarga sólo tras el gesto explícito "Preparar voz
  argentina" en `PlaybackStep`, con progreso visible y caché en `Cache Storage`
  (`loadAndCacheNeuralVoiceModel`). El motor sólo se marca "disponible" después de
  que una síntesis real devuelve un `Blob` de audio en esa sesión de navegador
  (`hasVerifiedNeuralVoiceInSession`); un `HEAD` exitoso nunca es suficiente.
- Si la preparación o la síntesis fallan, `useArgentineVoicePlayer` expone el error
  textual y `PlaybackStep` nunca cae a Web Speech ni al remoto en silencio: Web Speech
  sólo tras "Usar voz del dispositivo (no es argentina)"; remoto sólo tras casilla de
  consentimiento + "Usar voz argentina remota" (visible con `VITE_ARGENTINE_TTS_ENDPOINT`
  configurado aunque Piper local esté idle). Español neutro sigue usando Web Speech
  directamente, sin pasar por Piper.
- Ruta remota: `remoteVoiceService.ts` + modo `remote` en `useArgentineVoicePlayer`
  (HTMLAudioElement + object URLs); si el autoplay es bloqueado, expone controles
  nativos visibles, además de acciones para abrir o descargar el WAV. El chequeo remoto no hace requests automáticos y sólo muestra
  `Opt-in` cuando el endpoint está configurado. Servicio de referencia en
  `voice-service/` (tests con backend `mock`; Piper real documentado, modelo no
  versionado). Verificación por dispositivo:
  `docs/REMOTE_ARGENTINE_VOICE_DEVICE_VERIFICATION.md`.
- Pruebas nuevas: `piperEngine.test.ts` (11 casos: partición de texto en fragmentos,
  codificación WAV/clamping de muestras, descarga con progreso, síntesis con sesión
  ONNX mockeada, incluida la tensor `sid` sólo con `speaker_id_map` no vacío);
  `voiceEngine.test.ts` ampliado (incluye una síntesis neuronal completa de extremo a
  extremo con ONNX Runtime, fonemizador y `fetch` mockeados, que confirma que
  `getVoiceEngineStatuses` sólo pasa a "disponible" tras esa síntesis real); y
  `playbackStep.test.tsx` (alternativa remota visible con endpoint, consentimiento
  requerido y aviso de endpoint ausente sólo tras fallo local). Suite
  frontend: ver tabla de verificaciones arriba.

El modo IA sigue **experimental**: no se ejecutó ninguna llamada real a OpenAI en
esta verificación. Las pruebas de servidor usan `callProvider` mockeado y puerto efímero.
El servidor local valida entrada/salida, restringe orígenes a
`localhost`/`127.0.0.1` en puertos 5173 y 4173 (incluye `/api/health`), limita el
cuerpo a 16 KiB y usa Structured Outputs estrictos cuando el hostname es `api.openai.com`.

### Revisión editorial de casos sintéticos (2026-08-19)

Los cinco casos priorizados de `docs/SCRIPT_EVAL_CASES.md` (1, 2, 3, 8 y 9) se
regeneraron con el motor local: los cinco quedaron **sin segmentos duplicados**,
con el **cierre siempre como los dos últimos segmentos** (sin texto posterior) y
con la **duración estimada dentro de la tolerancia** (±1 minuto) respecto a los 3,
5 o 10 minutos elegidos. Detalle completo en
`docs/LOCAL_SCRIPT_EVALUATION_2026-08-19.md`. La calidad contemplativa subjetiva
sigue pendiente de revisión humana ciega según `docs/SCRIPT_QUALITY_RUBRIC.md`.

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

- El servidor local de IA (`server/`) no se despliega: Pages sirve sólo archivos estáticos.
- Sin `/api` disponible, `isAvailable()` falla de forma controlada y el sitio publicado
  usa el **motor local por reglas**. La voz argentina Piper sí puede descargarse bajo
  demanda desde el repositorio público del modelo, únicamente después de que la
  persona lo solicita.
- La publicación estática actual todavía no incluye backend de cuentas, OAuth,
  pagos ni analítica. El único envío opcional a un tercero es el texto del guion al
  TTS remoto de Fly, y sólo tras consentimiento explícito.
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
  gesto/consentimiento explícitos — nunca en silencio. Ver matriz vacía en
  `docs/REMOTE_ARGENTINE_VOICE_DEVICE_VERIFICATION.md`.
- El detector de seguridad es conservador por frases, no evalúa riesgo clínico.
- El modo IA requiere servidor local y proveedor configurado; no se incluyen claves. Sigue experimental hasta una prueba real autorizada.
- El backend local ya tiene cuentas opcionales y sesiones seguras, pero el sitio
  publicado todavía no las expone; tampoco hay checkout ni OAuth real. No se envía
  diario/perfil. El sitio publicado apunta a `https://pausa-mia-voz-ar.fly.dev` y
  sólo envía texto del guion tras consentimiento (nunca en silencio; con endpoint la
  ayuda por internet aparece sólo si falla la preparación en el dispositivo).
- OAuth quedó activo sólo para `google_calendar` y `google_drive` cuando hay
  variables de entorno configuradas. `social_networks` sigue desactivado.

## Voz simple y articulación — 17/09/2026

La elección habitual es argentino o neutro. Se retiraron los paneles técnicos del
check-in y reproductor. Sólo si la voz argentina falla aparece ayuda por internet,
con permiso explícito por sesión y opción de retirarlo; se explica que el guion
puede contener detalles personales. Las respuestas tardías se descartan al cancelar.

Se eliminaron alteraciones de escritura como `rit-mo`, `rrespirá` y `cerrrá`.
Piper ahora sintetiza una oración por inferencia, conservando todos los fonemas y
0.65 s entre oraciones. Mantiene `length_scale=1.6`, tono natural y reproducción 1x;
se reduce la variabilidad de síntesis (`noise_scale=0.5`, `noise_w=0.3`) en navegador
y servicio. Web Speech conserva la escritura española y ya no elige una voz de otro
idioma cuando no hay ninguna voz en español.

Verificación: 310 pruebas de aplicación y 10 del servicio, lint, formato y ambas
compilaciones correctos. Comparación local con el modelo real y transcripción
automática reconoció «hacerlo perfecto» en la muestra ajustada. Esto no reemplaza
una escucha humana ni garantiza todas las erres; la calidad del modelo y de las
voces del dispositivo sigue siendo un límite. No se cambiaron guiones para ocultar
palabras difíciles ni se contrató otro proveedor.

Los valores y recomendaciones de voz anteriores en este README son históricos;
esta sección describe la entrega del 17 de septiembre.

## Voz más cálida — preparación local 26/09/2026

Se amplió la pausa entre oraciones de Piper de 0.65 a 0.9 segundos en navegador y
servicio. Se conserva la articulación anterior: `length_scale=1.6`, ruido 0.5/0.3,
tono natural y reproducción 1x. No se agrega silencio antes de la primera palabra.
Web Speech mantiene velocidad 0.62/0.6 y prefiere voces locales identificadas como
Premium o Enhanced/Mejorada dentro del idioma compatible, si el navegador ya las
ofrece. Es una preferencia por metadatos, no una medida perceptual de calidad.
No descarga voces, selecciona un proveedor nuevo ni agrega controles técnicos.

Algunas indicaciones de llegada y respiración ahora invitan con «Podés/Puedes»;
se mantiene la escritura de «ritmo» y «hacerlo perfecto». No se modifican el
guion recibido de IA, la personalización ni los permisos.

Verificación: `npm test -- --reporter=dot` (395/395, 44 archivos), `npm run lint`,
`npm run format:check`, `npm run build`; servicio de voz 10/10 y TypeScript sin
errores. Tests nuevos verifican PCM de ambas oraciones, silencio sólo entre ellas,
idioma, selección de calidad sin nuevas voces de red y guiones/duración.
No hubo síntesis/escucha nueva con modelo real, QA en iPhone ni publicación. La
calidez del timbre sigue pendiente de escucha; no se declara conseguida por tests.
Detalle y límites: [VOICE_WARMTH_2026-09-26.md](docs/VOICE_WARMTH_2026-09-26.md).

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

## Servidor nuevo — 8 de octubre de 2026

API publicada en https://pausa-mia-api.fly.dev. Inicialización vacía expresamente
autorizada; las cuentas anteriores no fueron recuperadas. Una máquina512MB y
un volumen cifrado1GB en gru; arranque posterior exigeSQLite existente y válido.
Registro/sesión entrePages yFly, token de voz autenticado y métricas de tiempo
verificados realmente;44pruebas dirigidas,lint,formato y compilaciones correctas.
Secrets sólo deCodex por el cargador/op y stdin aFly; la raíz se normaliza para
SESSION_PEPPER como PMv1_ + base64url, nunca se coloca en frontend/repo/argumentos.
Hay una copia externa AES-256-GCM cuya recuperación y alteración se comprobaron
en memoria; las instrucciones canónicas privadas conservan referencias yQA.
La voz deLeonardo y el flagfrontend de tiempos aún no están activados.

## Preparación de audio local acotada — 13/10/2026

La preparación inicial de la voz local puede esperar recursos, el runtime o una
inferencia. Ahora tiene un máximo de 60 segundos: cancela la solicitud y muestra
una alternativa explícita o la lectura del guion. Un resultado tardío no vuelve
al reproductor después de cancelar ni reemplaza otra preparación. La alternativa
requiere un clic de la persona; no cambia silenciosamente de voz.

ONNX Runtime usa un solo hilo, compatible con GitHub Pages sin aislamiento de
origen cruzado, y limita su arranque WASM a 30 segundos. Fuentes oficiales:
[ONNX Runtime — rendimiento](https://onnxruntime.ai/docs/tutorials/web/performance-diagnosis.html)
y [configuración WASM](https://onnxruntime.ai/docs/api/js/interfaces/Env.WebAssemblyFlags.html).
No se modificaron los consentimientos, datos de medición, presupuestos ni HeyGen.

Verificación focal: `npx vitest run src/__tests__/argentineStartup.test.ts
src/__tests__/neutralVoicePlayer.test.ts src/__tests__/neutralVoiceEngine.test.ts
src/__tests__/productFunnel.test.tsx src/__tests__/useArgentineRemotePlayer.test.ts`.
Los nuevos casos cubren el plazo, cancelación y audio que llega tarde. La medición
interna existente recibió las seis etapas desde una reproducción completa real
con QA en la web base d24ee69; esa prueba se excluye del informe de usos reales.
El caso anterior de Chrome no tiene una causa única acreditada: las protecciones
corrigen la espera indefinida y la advertencia de hilos, sin atribuirle una causa
no demostrada. Evidencia y estado de publicación se conservan en el registro
canónico `docs/GROWTH_DASHBOARD.md` del proyecto.
