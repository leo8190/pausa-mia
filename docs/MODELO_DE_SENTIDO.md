# Modelo de sentido para la ayuda en crisis

Segundo detector, sumado a `safetyDetector.ts`. Reconoce frases que no nombran el peligro («no
pertenezco a este mundo»). **Está apagado**: sólo corre si se configura `VITE_MEANING_MODEL_URL`.

- **Privacidad:** corre en el dispositivo con ONNX Runtime Web. El texto nunca sale.
- **Nunca reemplaza:** si no está, no baja o falla, queda el detector de siempre.
- **Cuándo mira:** al avanzar de pantalla, no mientras la persona escribe. Si la respuesta llega
  tarde, corta el audio y abre la ayuda igual.
- **Peso:** 100 MB una sola vez, más el motor, que comparte con la voz argentina. Se empieza a
  bajar cuando la persona escribe algo. En Chromium, con 10 Mbps, la ayuda se abrió a los 85
  segundos la primera vez, con la pausa ya empezada. Suma casi 400 MB de memoria: sin probar en
  teléfonos reales.
- **Límite:** no es un diagnóstico y se le escapan frases. Por eso el 0800 está siempre visible.

## Archivos

La carpeta de `VITE_MEANING_MODEL_URL` tiene dos archivos, que no van en el repo:

| Archivo            | SHA-256                                                            |
| ------------------ | ------------------------------------------------------------------ |
| `modelo.onnx`      | `675ae09f0df152adfc703b9a27025c525e5509bc8a9a5477c7a048cb9d1d4959` |
| `vocabulario.json` | `dcb04a74f30053403909e153e631addde9c7df0706e2a5fd4d3401dadfaf8357` |

El umbral está en `MEANING_THRESHOLD`: es el que deja pasar 2 % de las frases comunes que cinco
modelos de control no vieron al entrenar, medido con el mismo código que la app. Con ese umbral
reconocen 56 % de las de crisis no vistas. No se ajusta mirando una prueba.

La primera versión (29 MB) no pasó la medición independiente: sumó 1 frase de crisis de 50.

## Origen y licencias

- Base: `intfloat/multilingual-e5-base`, MIT, recortada al español.
- Palabras para el recorte: paquete npm `an-array-of-spanish-words`, MIT.
- Entrenamiento: `modelo-de-sentido/frases.json`, 1272 de crisis y 1331 comunes, escritas para este
  proyecto. No hay textos de usuarios.

## Repetirlo

```sh
python modelo-de-sentido/entrenar.py BASE PALABRAS.json SALIDA
npx vite-node modelo-de-sentido/umbral.ts SALIDA
npx vite-node modelo-de-sentido/medir.ts CARPETA_DEL_MODELO frases.txt
```

`medir.ts` usa el mismo código que la app y muestra, por frase, qué dice cada detector.
Para medir, usar siempre frases nuevas escritas por otra persona.
