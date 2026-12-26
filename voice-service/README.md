# Servicio remoto opcional — voz argentina (Piper `es_AR-daniela-high`)

Endpoint HTTP pequeño para sintetizar texto a `audio/wav`. El frontend lo ofrece
como alternativa opt-in a descargar el modelo Piper local (WAV estándar). Nunca
lo usa en silencio: requiere `VITE_ARGENTINE_TTS_ENDPOINT` y un consentimiento
explícito.

Este directorio **no despliega nada**. El modelo ONNX (~114 MB) no se versiona
en Git; la imagen Docker lo descarga en el build.

## Endpoints

| Método | Ruta      | Respuesta                                     |
| ------ | --------- | --------------------------------------------- |
| GET    | `/health` | JSON `{ ok, backend, maxTextChars }`          |
| POST   | `/v1/tts` | Cuerpo JSON `{ "text": "..." }` → `audio/wav` |

Errores: JSON `{ "error", "code" }` con 4xx/5xx.

## Variables de entorno

Ver `.env.example`.

- `ARG_ALLOWED_ORIGINS` — lista coma-separada de orígenes CORS (p. ej. el Vite
  local). Sin coincidencia → 403.
- `ARG_REQUIRE_ORIGIN` — `true` exige header `Origin` (sin `Origin` → 403). Default
  `false` para desarrollo/tests locales.
- `ARG_TTS_BACKEND` — `mock` (WAV silencioso determinístico, sin modelo) o
  `piper` (binario real + modelo).
- `PIPER_BIN`, `PIPER_MODEL_PATH`, `PIPER_CONFIG_PATH` — sólo con `piper`.
- `ARG_MAX_TEXT_CHARS` — límite por request (default 800; alineado al frontend).
- `ARG_TTS_RATE_LIMIT_PER_MINUTE` — límite por cliente para `POST /v1/tts`
  (ventana de 1 minuto, default 30). Exceso → `429` + `Retry-After`. Las frases
  grabadas no lo consumen.
- `VOICE_PHRASES_DIR` — carpeta con las frases fijas ya grabadas. Vacía, todo se
  genera al momento.

Build de imagen (no es runtime): `HF_REVISION` (default `main`) pinnea el
commit de [`rhasspy/piper-voices`](https://huggingface.co/rhasspy/piper-voices).

## Modelo (no versionado)

Voz: `es_AR-daniela-high` de [`rhasspy/piper-voices`](https://huggingface.co/rhasspy/piper-voices)
(archivos del modelo publicados bajo MIT; revisar `MODEL_CARD` y atribuciones del
dataset).

Local (sin Docker):

```bash
cd voice-service
chmod +x scripts/download-model.sh
# Opcional: pin a un commit de Hugging Face
# HF_REVISION=<commit_sha> EXPECTED_ONNX_SHA256=<sha256> ./scripts/download-model.sh
./scripts/download-model.sh
```

Instalá el binario [Piper](https://github.com/rhasspy/piper/releases) o
`pip install piper-tts==1.6.0` y dejá `piper` en el `PATH`, o apuntá `PIPER_BIN`.

## Ejecución local

```bash
cd voice-service
npm install
cp .env.example .env   # ARG_TTS_BACKEND=mock para probar sin modelo
npm test
npm run dev            # http://127.0.0.1:8787
```

Con Piper real:

```bash
# .env
ARG_TTS_BACKEND=piper
PIPER_MODEL_PATH=./models/es_AR-daniela-high.onnx
PIPER_CONFIG_PATH=./models/es_AR-daniela-high.onnx.json
ARG_ALLOWED_ORIGINS=http://localhost:5173,http://127.0.0.1:5173
npm run dev
```

Prueba rápida:

```bash
curl -sS http://127.0.0.1:8787/health
curl -sS -X POST http://127.0.0.1:8787/v1/tts \
  -H 'Content-Type: application/json' \
  -d '{"text":"Respirá despacio."}' \
  -o /tmp/out.wav
file /tmp/out.wav
```

## Frontend

En la raíz del prototipo:

```bash
# .env
VITE_ARGENTINE_TTS_ENDPOINT=http://127.0.0.1:8787
```

Reiniciá `npm run dev`. En `PlaybackStep` (es-AR), con el endpoint configurado,
la alternativa remota aparece junto a Piper local (Piper primero; casilla de
consentimiento **desmarcada**; el botón sigue deshabilitado hasta marcarla).
Sin endpoint, el aviso de configuración faltante aparece sólo si Piper local
falla o el navegador no soporta WASM/ONNX. Sólo tras consentimiento se envía
el texto del guion.

## Docker / Fly.io

Instancia pública activa (no desplegada por este repo):
`https://pausa-mia-voz-ar.fly.dev`. El frontend publicado apunta ahí y sólo
envía texto del guion tras consentimiento. Autostop/costo: cold start posible;
máquina y egress facturan. No modificar secretos ni redesplegar desde aquí.

- `Dockerfile` — Node + `piper-tts==1.6.0` (CLI `piper`) + descarga de
  `es_AR-daniela-high` / `.onnx.json` a `/models` en el build (`ARG HF_REVISION`,
  default `main`). Imagen autosuficiente; sin volumen. Destinada a linux/amd64
  (Fly shared-cpu). El servicio spawnea `piper --model --config --output_raw`.
- `fly.toml.example` — **ejemplo** de `shared-cpu-1x`, **1GB**,
  `auto_stop_machines`, `min_machines_running = 0`. Copiá a `fly.toml`; no es
  configuración activa de este repo.

**Advertencia de costos:** un `fly deploy` real puede generar gasto (máquinas,
egress, cold starts). Este repo **no despliega**. Copiá el ejemplo y desplegá
sólo con autorización explícita y tras revisar la factura estimada de Fly.

## Frases grabadas

El guion local se arma con unas 175 frases fijas. Generarlas en cada sesión
agotaba la CPU compartida: tras unas 9 frases, cada una pasaba de 2,5 a más de 20 s
y la meditación se cortaba. Por eso el servicio busca primero la grabación en
`VOICE_PHRASES_DIR/<voz>/<huella>.<wav|mp3>` (`es-AR` o `leonardo`) y sólo genera lo
que falta: la frase con el nombre de la persona, un texto nuevo o un guion con IA.
La respuesta lo indica en `X-Pausa-Voice-Source: recorded | live`. Sin la carpeta
funciona como antes, más lento.

Para volver a grabar después de cambiar textos o ajustes de voz:

1. `npx vite-node voice-service/scripts/list-phrases.ts lista.json` (desde la raíz).
2. `python scripts/record_phrases.py lista.json tomas 4`, con `piper-tts==1.6.0` y el
   modelo del servicio. Deja varias tomas por frase.
3. Elegir una toma por frase, comparando su transcripción con el texto.
4. `npm run build && node scripts/finish-phrases.mjs elegidas es-AR` iguala el volumen.
5. Copiar la carpeta al volumen, en `/data/phrases/es-AR`.

La voz de Leonardo usa las mismas frases, pero grabarlas gasta saldo de HeyGen:
requiere su autorización. Con la grabación, `/v1/leonardo/tts` no llama al proveedor ni
descuenta el presupuesto diario; sigue pidiendo permiso y acceso.

## Límites y salud

- Texto máx. `ARG_MAX_TEXT_CHARS` (default 800) y cuerpo HTTP ≤ 16 KiB.
- CORS: sólo orígenes en `ARG_ALLOWED_ORIGINS`. Con `ARG_REQUIRE_ORIGIN=true`,
  requests sin `Origin` también se rechazan con 403.
- Tope general de 300 pedidos/min por cliente, grabados o no.
- Rate limit en memoria para lo que genera `POST /v1/tts`, por cliente (`fly-client-ip`,
  `x-forwarded-for`, fallback `remoteAddress`) con `ARG_TTS_RATE_LIMIT_PER_MINUTE`
  (default 30/min). No aplica a `GET /health` ni a `OPTIONS`.
- `GET /health` — `{ ok, backend, maxTextChars }` sin síntesis.
- Backend `mock`: WAV silencioso determinístico (tests / sin modelo).
- Backend `piper`: CLI `piper` + `es_AR-daniela-high` (en Docker, ya en `/models`).

## Privacidad

El servicio sólo debe recibir el texto del guion. No persistir cuerpos por
defecto. Las frases grabadas son textos fijos de la app, cargados a mano: ninguna
sesión agrega archivos. CORS restringe orígenes. El frontend no envía diario, perfil ni fuentes.

## Voz de Leonardo (HeyGen)

El adaptador separado conserva `/v1/tts` de Piper y agrega:

- `GET /v1/leonardo/capabilities`: identidad fija, velocidad `0.85` y
  `generationVerified`. Es sólo una lectura local; no genera audio ni consume
  HeyGen. No informa la clave ni el texto de una sesión.
- `POST /v1/leonardo/tts`: `{ "text": "…", "voiceId":
"db2a543de8bd431899957059671861b4", "deliverySpeed": 0.85 }`, con
  `X-Pausa-Voice-Consent: session`. Rechaza otra identidad, velocidad, campos
  adicionales o más de 800 caracteres. Devuelve WAV/MP3 según los bytes reales,
  con las cabeceras `X-Pausa-Voice-Provider`, `X-Pausa-Voice-Id` y
  `X-Pausa-Voice-Speed` expuestas al cliente.
- `POST /v1/leonardo/guest-token`: permiso para usar esta voz sin cuenta. No
  recibe guion ni cookies. Exige origen permitido y la cabecera
  `X-Pausa-Voice-Consent: session`. Devuelve un token de hasta 15 minutos y el
  saldo que queda en el día.

**Límites de gasto.** Tope global de **12.000 caracteres por día UTC**
(`LEONARDO_DAILY_CHAR_BUDGET`) y, dentro de ese tope, **1.200 por conexión y día**
para invitados (`LEONARDO_GUEST_DAILY_CHAR_BUDGET`). Renovar el token o recargar la
página no renueva el saldo, y las fallas o cancelaciones no lo devuelven porque el
proveedor puede cobrarlas.

`LEONARDO_PACK_RESERVED_CHARS` aparta una parte del tope global para quien compró un
paquete: invitados, cuentas y pausas de regalo no la pueden usar. Sin esa variable no se
aparta nada. `LEONARDO_PACK_DAILY_CHAR_BUDGET` y `LEONARDO_GIFT_DAILY_CHAR_BUDGET` son el
tope diario de cada paquete y de cada regalo; sin ellas, un paquete o un regalo no genera
voz nueva.

El token de invitado se ata a un identificador HMAC de conexión y día. En IPv6 la conexión
es el bloque /64, para que una misma red no multiplique su cupo. En Fly se usa
sólo `Fly-Client-IP`; fuera de Fly se ignoran los encabezados reenviados
([Fly Request headers](https://docs.fly.io/networking/request-headers)). El archivo de
`LEONARDO_BUDGET_FILE` guarda contadores e identificadores diarios, nunca la IP en
claro, el guion ni el audio; si está corrupto, no se genera voz. El acceso de invitados
queda apagado si falta `LEONARDO_GUESTS_ENABLED=true`, ese archivo o el secreto de
acceso.

Si la dirección cambia entre el permiso y el pedido de voz (de wifi a datos, por
ejemplo), el servicio no lo rechaza: cobra y limita a la conexión que hace el pedido,
igual que si hubiera pedido otro permiso. Un permiso ajeno no gasta el cupo de quien lo
pidió ni suma cupo. Con un servicio anterior a este cambio, que responde 401, la app
renueva el permiso una sola vez; ese 401 llega antes de generar o cobrar.

Permanece **deshabilitado** por defecto. Sólo se habilita cuando coinciden
`LEONARDO_TTS_ENABLED=true`, `LEONARDO_GENERATION_VERIFIED=true` y una
`HEYGEN_API_KEY` cargada exclusivamente en el proceso servidor. El segundo
indicador registra una verificación deliberada de generación mediante la clave
propia de ese despliegue; una prueba exitosa mediante el conector MCP no demuestra
que esa autenticación de la API pública funciona. No hay pruebas de salud que
sinteticen texto ni reintentos automáticos.

Usar referencias `op://` y `op run --env-file=<archivo-de-referencias> -- npm start`
para ese proceso. Nunca resolver una clave a disco, en el navegador, en `VITE_*`,
en comandos, logs o mensajes. La autorización y el acceso a 1Password son un
requisito previo; este código no los instala ni los acredita.

La API oficial `POST https://api.heygen.com/v3/models/audio/tts` recibe la voz fija,
`model: heygen-voice-1`, `language: es`, `speed: 0.85` y la indicación `[calm]` antes
del texto, el mismo tono de las frases grabadas en `VOICE_PHRASES_DIR/leonardo`.
El PCM recibido pasa por `src/tone.ts`, que le devuelve cuerpo y claridad (el clon
copia el sonido opaco de la cámara web), y por `src/level.ts`; sale como WAV.
No enviar una variante regional: el modelo responde 400 a `es-AR` y el acento sale
del clon. Se realiza una única petición; si HeyGen la rechaza, el registro guarda
sólo el estado y el código. La descarga posterior admite sólo HTTPS de
`heygen-resources-prod.s3.amazonaws.com` o `resource2.heygen.ai`, sin redirecciones
ni credenciales y con prueba de identidad en el ID devuelto o un segmento exacto
del camino. El total tiene límite de 45 segundos y 4 MiB. La
extensión o etiqueta del proveedor no sustituye la inspección de bytes. No se
cambia otra vez velocidad ni afinación.

Antes de exponer un despliegue público, configurar HTTPS, orígenes explícitos y
`ARG_REQUIRE_ORIGIN=true`, además de autenticación/controles de acceso del
servicio y el presupuesto de generación correspondiente. **CORS y el encabezado
de consentimiento no son autenticación**. El limitador local impone un máximo
global de 30 solicitudes/minuto (o el límite configurado si es menor), sin
confiar en encabezados de IP enviados por el cliente. No reemplaza controles de
acceso, presupuesto o límites compartidos si hay varias instancias. Los errores
del proveedor se devuelven resumidos, sin su cuerpo ni el guion. No se almacena
audio ni texto de las sesiones y las respuestas indican `no-store`.

Fuentes primarias: [Speech de HeyGen](https://developers.heygen.com/docs/voices/heygen-voice-speech).
Los tests de este adaptador usan HTTP simulado; no acreditan autenticación,
despliegue público ni reproducción en dispositivo.
