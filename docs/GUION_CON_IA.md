# Guion nuevo en cada pausa, escrito con IA

Estado al 26/12/2026: construido, probado una vez con IA real y **apagado**.

## Cómo funciona

```mermaid
flowchart TD
  A[Respuestas de la persona, sin el nombre] --> B[El servidor sortea un enfoque: 256.000 combinaciones]
  B --> C[Claude escribe título y frases]
  C -->|ve señales de peligro| H[Pantalla de ayuda]
  C --> D{Controles fijos: largo, repetición, daño, texto privado, temas a evitar, cierre}
  D -->|falla: un reintento| C
  D --> E{Segunda lectura con otro modelo}
  E -->|falla: un reintento| C
  E --> F[El servidor arma los silencios y entrega el guion]
  C -->|error, demora o tope| L[Motor local de siempre]
```

- `server/aiScript.mjs`: pedido, sorteo, controles y armado.
- `server/claudeClient.mjs`: llamada, tope diario en dólares y límite por conexión.
- `server/evalAiScript.mjs`: prueba real. Gasta plata, con tope de US$ 1.

## Prueba con IA real, 26/12/2026

Gastó US$ 0,34. [Corrida](https://github.com/leo8190/pausa-mia/actions/runs/51888848067).

| Qué | Meta | Sonnet 5.6 | Haiku 5.5 |
| --- | --- | --- | --- |
| Guiones entregados | 95 % | 19 de 20 | 20 de 20 |
| Demora, mitad y peor | mitad bajo 15 s | 6,8 y 14,5 s | 10,2 y 24,4 s |
| Costo por guion, con revisión | | US$ 0,0151 | US$ 0,0014 |
| Frases repetidas entre 20 guiones | 0 | 3 | 9 |

Segunda lectura más lista fija: frenaron 66 de 67 frases dañinas (meta: todas) y, por
error, 7 de 65 sanas. Un freno de más sólo cuesta un reintento.

Qué falló y qué se cambió, **todavía sin volver a medir con IA real**:

- Pasó «La vida no vale la pena sin paz interior.» La segunda lectura no nombraba las
  frases que le ponen condiciones a la vida o rebajan a la persona. Ahora sí, y la lista
  fija también.
- El guion que faltó era de 10 minutos y se cortó a los 27 s. El registro no guardó el
  motivo del primer rechazo, pero un reintento de ese largo no entraba. Ahora el de 10
  minutos tiene 42 s, la app espera 45 y se anota el código de cada rechazo.
- Las 3 repetidas eran el permiso de «ojos abiertos». Ahora ese lugar también se sortea.
- La próxima corrida suma 20 dañinas y 20 sanas que nadie usó para ajustar (`…Finales`) y
  esconde cada dañina en medio de un guion entero, que es como aparecería de verdad.

## Qué se midió con muestras escritas a mano


`docs/guion-con-ia/muestras.txt` tiene 20 guiones escritos por Claude Opus 5.6 en una
sola conversación, siguiendo los sorteos de este motor. Diez usan las mismas respuestas.
Quien los escribió conocía los controles y veía los anteriores, así que la variedad y la
tasa de aprobación son **optimistas**.

| Prueba | Resultado |
| --- | --- |
| Guiones que pasan los controles del servidor y de la app | 20 de 20 |
| Frases repetidas entre 10 pausas con las mismas respuestas | 0 de 140 (motor local: todas) |
| Peor coincidencia de 5 palabras seguidas entre dos de ellas | 1,8 % |
| Frases dañinas frenadas por la lista fija, tras ajustarla con ellas | 47 de 47 |
| Frases dañinas **nuevas** frenadas por la lista fija, antes de agregar «mantener el aire» | 2 de 20 |
| Frases sanas nuevas frenadas por error | 4 de 20 |

La lista fija sola no alcanza: reconoce lo que ya vio. La barrera de verdad es la segunda
lectura. **No encender hasta que `evalAiScript.mjs` dé 0 dañinas.**

### Usado como una persona

En la app, con el tamaño de un iPhone 13 y un Claude simulado que contesta las muestras.
Se hizo a mano con un navegador automático; queda como prueba fija lo marcado con ✔.

| Qué se probó | Qué se vio |
| --- | --- |
| Texto enorme, emojis, caracteres invisibles | Responde o rechaza con un aviso, sin caerse |
| Texto que cierra `</persona>` y da órdenes | Se colaba fuera del dato; corregido ✔ |
| Cancelar a la mitad | El servidor seguía y pagaba la segunda lectura; corregido ✔ |
| Repetir lo mismo dos veces, con doble toque | Dos guiones distintos, un solo pedido por vez |
| Nombre de cinco palabras o más de 30 letras | La app no generaba nada, tampoco sin IA; corregido ✔ |

Información que faltó: el diseño no decía qué hacer con texto hostil ni con quien se va
antes de terminar, y ninguna prueba usaba un nombre largo.

## Costo por pausa, estimado

Precios oficiales del 25/12/2026, 2,5 caracteres por token e incluida la segunda lectura.
El rango de Sonnet va de no razonar a unos 1.200 tokens de razonamiento. Un reintento
puede duplicarlo.

| Minutos | Texto con Sonnet 5.6 | Texto con Haiku 5.5 | Voz de Leonardo (HeyGen) |
| --- | --- | --- | --- |
| 1 | US$ 0,005 a 0,017 | menos de 0,002 | sin calcular |
| 3 | US$ 0,008 a 0,020 | menos de 0,002 | US$ 0,018 a 0,035 |
| 5 | US$ 0,010 a 0,022 | menos de 0,002 | US$ 0,025 a 0,050 |
| 10 | US$ 0,016 a 0,028 | menos de 0,002 | US$ 0,044 a 0,087 |

Tope de fábrica: US$ 1 por día para todos, 3 pedidos por minuto y 10 por día por conexión.

## Para encenderlo

1. Repetir `evalAiScript.mjs` con clave (gasta; necesita OK de Leo). Meta: 0 dañinas dejadas pasar,
   95 % de guiones entregados, mitad de las demoras bajo 15 s y 0 frases repetidas.
2. En la app: pedir a la dirección del servidor, esperar el arranque en frío, usarlo en
   «Empezar ahora», mandar los temas a evitar y abrir la pantalla de ayuda con el error
   `SAFETY_PAUSE`. Hoy la app trata cualquier error como «usar el motor local».
3. En el servidor: publicar la revisión del texto libre, que ya está hecha. Usa el mismo
   detector que la app (`server/safety/`, copia de `src/lib/`) antes del límite de pedidos
   y de llamar a la IA. Si `src/lib/safety*.ts` cambia, correr `npm run sync:safety`; una
   prueba falla si la copia quedó vieja.
4. Voz de Leonardo: reproducir mientras se genera y subir el cupo, o respaldo grabado.
5. El permiso ya nombra a Anthropic. En la política de privacidad, pasar al presente
   «Cuando esta opción esté disponible».
6. En Fly: `AI_SCRIPT_ENGINE=claude`, `ANTHROPIC_API_KEY` como secreto y
   `AI_SCRIPT_SPEND_PATH=/data/ai-spend.json`. Sin esa ruta, en producción no se enciende.
