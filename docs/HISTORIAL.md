# Historial de entregas

Registro con fecha, movido desde el README el 25/12/2026 sin cambiar el texto. Describe
cada momento: los valores y estados pueden no ser los actuales. Algunos componentes
que nombra ya no existen (`FutureIntegrations`, `VoiceEngineStatus`, `visitorPing`).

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

## Fases de septiembre y octubre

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
  [NEUTRAL_VOICE_2026-10-04.md](NEUTRAL_VOICE_2026-10-04.md).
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
  [NEUTRAL_VOICE_2026-10-04.md](NEUTRAL_VOICE_2026-10-04.md).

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
  [PRODUCT_FUNNEL_AUDIT_2026-09-26.md](PRODUCT_FUNNEL_AUDIT_2026-09-26.md).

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
Detalle y límites: [VOICE_WARMTH_2026-09-26.md](VOICE_WARMTH_2026-09-26.md).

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
