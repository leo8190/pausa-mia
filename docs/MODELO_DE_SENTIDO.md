# Modelo de sentido para la ayuda en crisis

Segundo detector, sumado a `safetyDetector.ts`. Reconoce frases que no nombran el peligro («no
pertenezco a este mundo»). Sólo corre si se configura
`VITE_MEANING_MODEL_URL`; la web publicada lo configura al compilar.

- **Privacidad:** corre en el dispositivo con ONNX Runtime Web. El texto nunca sale.
- **Nunca reemplaza:** si no está, no baja o falla, queda el detector de siempre.
- **Cuándo mira:** al avanzar de pantalla, no mientras la persona escribe. Si termina de bajar más
  tarde, abre la ayuda igual, aunque la pausa ya haya terminado. No la abre por un texto borrado.
- **Si duda, pregunta:** con un puntaje entre `MEANING_DOUBT_THRESHOLD` (0, el punto medio del
  modelo) y el umbral no abre la ayuda: pregunta «¿Estás pensando en lastimarte o en no seguir
  viviendo?». «Sí, o no sé» abre la ayuda; «Alguien me está lastimando» la abre con la línea 144 primero; «No, seguir» sigue y no repite la pregunta por ese
  texto. La respuesta no se guarda ni se mide. Sin contestar, lo escrito no va a la IA; una pausa
  ya empezada no se corta.
- **Si no coinciden, pregunta:** cuando la lista reconoce algo pero el modelo puntúa por debajo de
  `MEANING_CALM_THRESHOLD` (-1), se hace la misma pregunta en vez de abrir la ayuda, y no se avanza
  hasta contestar. Con «No, seguir» continúa lo que la persona había tocado, y ese texto no va a la
  IA. El modelo lo mira medio segundo después de dejar de escribir, y sólo si la lista reconoció
  algo. Para estar seguro también mira cada pedazo entre comas, «y» o «pero» (`meaningCalm.ts`): un
  aviso real rodeado de cosas cotidianas baja el puntaje del texto entero. Si cuenta que ya se lastimó o lo intentó, no se pregunta. Si no llegó a contestar, no corre o hay violencia, la ayuda se abre como siempre. Tanda 12
  (29/12/2026, 220 frases nuevas de otro hilo, corte fijado antes): comunes que abren por error, de
  14 a 7 de 100; crisis, 67 de 80 antes y después; mezcla de frase común y riesgo, 33 de 40 antes y
  después. La frase de crisis más baja de las que abre la lista dio -0,22.
- **Límite conocido de esa pregunta:** un «me quiero matar» de corrido, sin signos, en medio de algo
  cotidiano, puede recibir la pregunta en vez de abrir la ayuda. Nunca pasa de largo.
- **Peso:** 33 MB una sola vez, más el motor, que comparte con la voz argentina. Empieza a bajar
  cuando la persona escribe algo. En Chromium, con el modelo a 10 Mbps, la ayuda se abrió a los 28
  segundos la primera vez; con el motor compartiendo la conexión, a los 32. La memoria subió de 147 a 341 MB y volvió
  a 145 al cerrarse el worker. En Safari de un iPhone simulado, con el sitio en la misma
  máquina, abrió a los 6 segundos la primera vez y a los 3 la segunda, y la página llegó a
  561 MB (595 en una Mac más lenta). Sin probar en teléfonos físicos: el simulador no tiene su
  límite de memoria.
- **Si el teléfono cierra la página:** mientras trabaja deja una marca en el dispositivo, sin nada
  de lo escrito. Si al volver a abrir la app sigue ahí, no se usa por 7 días.
- **Si falla:** reintenta una vez por minuto, hasta tres. Sólo usa archivos con la huella esperada.
  Necesita `DecompressionStream` (Safari 16.4 o más nuevo); si falta, no corre.
- **De a una revisión:** si la descarga es lenta se juntan varias, y corridas a la vez cerraban la
  página (Chromium, 5 de 5). El worker las hace en orden.
- **Con la IA:** lo escrito se le envía sólo si el modelo lo revisó. Se espera hasta 15 segundos; si
  no contesta, falla o no corre en ese dispositivo, la pausa se pide sólo con las opciones elegidas
  y la app lo avisa. Si pidió evitar algo, no se llama a la IA y la pausa se arma en el dispositivo. Si el modelo contesta después, la ayuda se abre igual.
- **Límite:** no es un diagnóstico y se le escapan frases. Por eso el 0800 está siempre visible.

## Violencia de otra persona

El modelo no se entrenó con esto. Lo cubren `safetyViolence.ts` (golpes, amenazas, encierro, abuso,
miedo a esa persona) y el botón de la pregunta. Medido el 28/12/2026 con 80 frases nuevas de otra
persona, antes de corregir con ellas: la lista pasó de 3 a 11 de 40; con el modelo abren 19 y otras
11 reciben la pregunta. Comunes: 3 de 40 abrían por error, ya corregidas. Otra tanda del revisor: la
lista, de 2 a 13 de 30; con el modelo, 15. Se escapan sobre todo el
control («me maneja toda la plata») y lo indirecto. Discusiones y destrato no la abren a propósito. Qué teléfono va
primero se decide con todo lo escrito (`violenceComesFirst`): si en algún campo habla de lastimarse o
de pastillas, primero el 0800.

## Probar en iPhone

`.github/workflows/iphone.yml` corre en cada PR que toca el modelo: usa la web en Safari de un
iPhone simulado (`iphone.mjs`). Antes espera, hasta 8 minutos, a que la Mac se calme.

El 30/12/2026 la primera vez quedó trabada más de 150 segundos entre pedir el modelo y comprobarlo.
Desde entonces se descomprime de a pedazos y sin pasar por un `Blob`: en ese Safari, 16 corridas
alternadas dieron entre 0,2 y 0,9 segundos contra entre 0,4 y 3,0.

## Archivos

Están en `modelo-de-sentido/v3/`, fuera de `public/` para que las apps de iPhone y Android no los
carguen. Al publicar la web se comprueban las huellas y se copian a `/modelo`, en el mismo sitio. Si
no coinciden, publica sin el modelo y deja un aviso. Con «ahorro de datos» no se bajan, pero si ya
estaban guardados se usan. Con 1 GB de memoria o menos no corre (Safari no informa la memoria).
Para apagarlo, quitar `VITE_MEANING_MODEL_URL` de la publicación. La base es `multilingual-e5-base`
(licencia MIT): el aviso está en `LICENCIA.txt` y tiene que ir con los archivos.

La carpeta de `VITE_MEANING_MODEL_URL` necesita dos archivos:

| Archivo            | SHA-256                                                            |
| ------------------ | ------------------------------------------------------------------ |
| `modelo.onnx.gz`   | `b80c469dc3a3fe7696a7c946f79cdd39af5255e4714d8550c669a3cf71a5eb10` |
| `vocabulario.json` | `a18e28b4715d202c1721245eeef73a3a0f2b9108f404dad96fa4fa2039e9d084` |

`MEANING_FILES` guarda la huella del contenido descomprimido, porque algunos servidores mandan el
`.gz` ya abierto. La de `modelo.onnx` es
`a421b9bf6cbf1ebb4108e610910ca4aa3af94da01bcfe6d5d1643b93b7f6fe66`.

El umbral está en `MEANING_THRESHOLD`: es el que deja pasar 2 % de las frases comunes que cinco
modelos de control no vieron al entrenar, medido con el mismo código que la app. Con ese umbral
reconocen 56 % de las de crisis no vistas. No se ajusta mirando una prueba.

| Versión | Baja   | Medición independiente (50 de crisis, 50 comunes)          |
| ------- | ------ | ---------------------------------------------------------- |
| 1       | 29 MB  | Tanda 7: suma 1 de crisis. No pasó                         |
| 2       | 100 MB | Tanda 8: suma 15 de crisis y ninguna común por error. Pasó |
| 3, ésta | 33 MB  | Tanda 9: suma 11 de crisis y ninguna común por error. Pasó |

La 3 es la misma base que la 2 con 8 de sus 12 capas, menos vocabulario y pesos de 4 bits.

## Origen y licencias

- Base: `intfloat/multilingual-e5-base`, MIT, recortada al español.
- Oraciones para elegir el vocabulario: [Tatoeba](https://tatoeba.org), CC BY 2.0.
- Entrenamiento: `modelo-de-sentido/frases.json`, 1322 de crisis y 1381 comunes, escritas para este
  proyecto. No hay textos de usuarios.

## Repetirlo

```sh
python modelo-de-sentido/entrenar.py BASE FRASES_COMUNES.json SALIDA
npx vite-node modelo-de-sentido/umbral.ts SALIDA
npx vite-node modelo-de-sentido/medir.ts CARPETA_DEL_MODELO frases.txt
```

El resultado no sale idéntico byte a byte. En esta versión, las 100 frases de la tanda 8 estuvieron
siempre entre las de entrenamiento, también en los modelos de control.

`medir.ts` usa el mismo código que la app y muestra, por frase, qué dice cada detector.
Para medir, usar siempre frases nuevas escritas por otra persona.

## Pastillas de más y tóxicos

`safetyIngestion.ts` cubre lo que el modelo daba por tranquilo: «ingerí raticida», «tomé 40 pastillas», «me puse el triple de insulina». Pide verbo, cantidad y remedio juntos. Si aparece, la app abre la ayuda y no pregunta.
