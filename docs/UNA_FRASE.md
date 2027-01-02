# Contar tu momento en una frase

En la portada se puede escribir una frase en lugar de responder el formulario. Son una frase y
dos toques: «Armar mi pausa» y «Empezar».

1. Al tocar, lo escrito pasa primero por la detección de crisis: la lista contesta al instante y
   el modelo del dispositivo hasta en 5 segundos. Si el modelo no llega (primera descarga), se
   sigue, y la ayuda se abre apenas conteste, también con la pausa sonando.
2. `src/lib/momentPhrase.ts` elige momento, estado, intención, práctica y minutos con reglas, sin
   red. Si no reconoce nada, lo dice y propone una pausa general.
3. La pantalla «Tu pausa está lista» muestra lo que entendió. Se puede cambiar o quitar.

**Qué sale del dispositivo.** La frase, nada: el guion usa frases de la app, ya grabadas. Sólo si
la persona elige la pausa escrita con IA se le muestra qué se envía y se le pide permiso, con las
mismas reglas de siempre (`docs/GUION_CON_IA.md`). La frase no se guarda, y lo que se entendió
tampoco, hasta que la pausa empieza.

**Para mejorar las reglas:** sumar la frase y lo esperado en
`src/__tests__/fixtures/momentPhrases.ts` antes de tocar una expresión.
