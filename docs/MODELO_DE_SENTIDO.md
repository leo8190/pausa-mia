# Modelo de sentido para la ayuda en crisis

Segundo detector, sumado a `safetyDetector.ts`. Reconoce frases que no nombran el peligro («no
pertenezco a este mundo»). **Está apagado**: sólo corre si se configura `VITE_MEANING_MODEL_URL`.

- **Privacidad:** corre en el dispositivo con ONNX Runtime Web. El texto nunca sale.
- **Nunca reemplaza:** si no está, no baja o falla, queda el detector de siempre.
- **Cuándo mira:** al avanzar de pantalla, no mientras la persona escribe. Si la respuesta llega
  tarde, corta el audio y abre la ayuda igual.
- **Peso:** 29 MB una sola vez, más el motor, que comparte con la voz argentina. Se empieza a bajar cuando la
  persona escribe algo.
- **Límite:** no es un diagnóstico y se le escapan frases. Por eso el 0800 está siempre visible.

## Archivos

La carpeta de `VITE_MEANING_MODEL_URL` tiene dos archivos, que no van en el repo:

| Archivo            | SHA-256                                                            |
| ------------------ | ------------------------------------------------------------------ |
| `modelo.onnx`      | `dce2ab758e92c907bf7681e021658b9ba28c64c9b095b59a49c152a4e3e5587e` |
| `vocabulario.json` | `240c1f01a05710805609ab35a2768e981b13f2a2838dfe6f914e715b9906c989` |

El umbral está en `MEANING_THRESHOLD`: es el que deja pasar 2 % de las frases comunes que el modelo
no vio al entrenar. Con ese umbral reconoce 64 % de las de crisis no vistas. No se ajusta mirando una prueba.

## Origen y licencias

- Base: `sentence-transformers/paraphrase-multilingual-MiniLM-L12-v2`, Apache 2.0, recortada al español.
- Palabras para el recorte: paquete npm `an-array-of-spanish-words`, MIT.
- Entrenamiento: `modelo-de-sentido/frases.json`, 1083 de crisis y 1023 comunes, escritas para este
  proyecto. No hay textos de usuarios.

## Repetirlo

```sh
python modelo-de-sentido/entrenar.py BASE PALABRAS.json SALIDA
npx vite-node modelo-de-sentido/medir.ts CARPETA_DEL_MODELO frases.txt
```

`medir.ts` usa el mismo código que la app y muestra, por frase, qué dice cada detector.
Para medir, usar siempre frases nuevas escritas por otra persona.
