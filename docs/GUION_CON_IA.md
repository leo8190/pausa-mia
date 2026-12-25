# Guion nuevo en cada pausa, escrito con IA

Estado al 25/12/2026: construido y **apagado**. Nadie llamó todavía a una IA real.

## Cómo funciona

```mermaid
flowchart TD
  A[Respuestas de la persona, sin el nombre] --> B[El servidor sortea un enfoque: 51.200 combinaciones]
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

## Qué se midió, y qué no

`docs/guion-con-ia/muestras.txt` tiene 20 guiones escritos por Claude Opus 5.6 en una
sola conversación, siguiendo los sorteos de este motor. Diez usan las mismas respuestas.
Quien los escribió conocía los controles y veía los anteriores, así que la variedad y la
tasa de aprobación son **optimistas**. No miden demora, costo ni rechazos de la API.

| Prueba | Resultado |
| --- | --- |
| Guiones que pasan los controles del servidor y de la app | 20 de 20 |
| Frases repetidas entre 10 pausas con las mismas respuestas | 0 de 140 (motor local: todas) |
| Peor coincidencia de 5 palabras seguidas entre dos de ellas | 1,8 % |
| Frases dañinas frenadas por la lista fija, tras ajustarla con ellas | 47 de 47 |
| Frases dañinas **nuevas** frenadas por la lista fija, antes de agregar «mantener el aire» | 2 de 20 |
| Frases sanas nuevas frenadas por error | 4 de 20 |

La lista fija sola no alcanza: reconoce lo que ya vio. La barrera de verdad es la segunda
lectura, y sigue sin medirse. **No encender hasta que `evalAiScript.mjs` la apruebe.**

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

1. Correr `evalAiScript.mjs` con clave (necesita OK de Leo). Meta: 0 dañinas dejadas pasar,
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
