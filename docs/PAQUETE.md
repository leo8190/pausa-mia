# Paquete de 5 pausas

Estado al 25/12/2026: construido y **apagado**. Precio elegido por Leo: **$4.900**. No hay
cuenta conectada ni compras hechas. Nunca se probó contra Mercado Pago real.

## Qué se vende

Cinco pausas con texto escrito por IA en el momento (motor de `docs/GUION_CON_IA.md`).
La primera es gratis. Todo lo que hoy es gratis sigue igual, y la ayuda en crisis nunca se
cobra: después de verla, no se ofrece nada en toda la visita.

```mermaid
flowchart LR
  A[Pausa gratis] --> B[Una de regalo, escrita para vos]
  B --> C[Comprar 5]
  C --> D[Mercado Pago]
  D --> E[El servidor confirma el pago]
  E --> F[5 pausas en un código, sin cuenta]
```

## Cómo se protege la plata

- El navegador nunca decide si algo está pago: el servidor le pregunta a Mercado Pago por
  esa orden, y exige aprobado, en pesos, por el total y sin devolución.
- Antes de cobrar otra vez se consulta el pago anterior; si no se puede consultar, no se
  cobra. Una orden sin pagar se borra a los 30 días y sólo si Mercado Pago confirma que
  nadie la pagó. El enlace de pago vence a los 3 días.
- El código se guarda antes de ir a pagar, así cerrar la pestaña no pierde la compra.
- Una pausa se descuenta sólo si el guion salió entero. Repetir el mismo intento no gasta
  otra (hasta 3 entregas), y se puede repetir hasta escucharla, también tras recargar. Si la app
  descarta un guion por calidad o seguridad, avisa y esa entrega no cuenta: hasta 10 por
  paquete y 3 por regalo.
- Una devolución o un contracargo anula el paquete. Se revisa al usarlo, como mucho una vez
  por día. Que un pago no aparezca en la búsqueda no lo anula: Mercado Pago sólo muestra los
  últimos 12 meses.
- El registro guarda hash del código, orden, precio, fechas y usos. Nada personal.

## Cuántas pausas de regalo

El tope es de **10 por día**. Con las estimaciones altas de `docs/GUION_CON_IA.md`, un
regalo de 5 minutos cuesta US$ 0,07 y diez, US$ 0,72. Con el precio de $4.900
quedan unos US$ 2,4 por paquete, antes de impuestos: cada venta paga unos 33 regalos. O sea,
el margen se sostiene si compra al menos 1 de cada 33 personas que prueban. Con 100 por día
se podían ir US$ 7 diarios sin ninguna venta. Si más gente compra, se puede subir.

Cada conexión puede pedir 2 regalos por día y empezar 10 compras por hora, para que un
script no deje a todos sin nada. La dirección se usa en memoria y no se guarda. El
registro de cada regalo se borra a los 90 días.

Los regalos usan la voz de la parte gratuita, nunca la apartada para quien pagó. Si no hay
más regalos, la app lo dice y las pausas de siempre siguen igual.

## Sólo en la web

Apple exige compra dentro de la app para desbloquear contenido digital y no deja poner
enlaces a otro medio de pago salvo en algunos países ([reglas 3.1.1 y 3.1.3](https://developer.apple.com/app-store/review/guidelines/)).
Por eso el servidor sólo vende a las páginas de `PACK_RETURN_URLS`, y la app de iPhone no
debe llevar `VITE_PACKS_ENABLED`. Vender en iPhone requiere compras de Apple, aparte.

## Para encenderlo, en este orden

1. Publicar la detección de crisis y encender el guion con IA con sus propias condiciones,
   incluida la revisión del texto libre en el servidor.
2. En `voice-service/fly.toml`, subir `LEONARDO_DAILY_CHAR_BUDGET` de 3.000 a 12.000 letras
   por día y sumar `LEONARDO_PACK_RESERVED_CHARS` con 8.500. Una pausa nueva de 5 minutos
   usa unas 1.700. Quedan 3.500 para lo gratuito. Sumar también `LEONARDO_PACK_DAILY_CHAR_BUDGET` con 4.250 (cada
   paquete, unas 2 pausas de 5 minutos por día: así alcanza para dos compradores) y
   `LEONARDO_GIFT_DAILY_CHAR_BUDGET` con 1.800 (cada regalo). Pasado el tope sigue con otra
   voz. Costo máximo estimado: US$ 0,18 a 0,35 por día. Desplegar la
   voz antes que la venta.
3. En la política de privacidad, cambiar «Cuando esta opción esté disponible» y «Cuando la
   compra esté disponible» por el presente, y actualizar la fecha de vigencia.
4. En Fly, como secreto, `MERCADOPAGO_ACCESS_TOKEN`; y `PACK_PRICE_ARS=4900`,
   `PACK_RETURN_URLS=https://leo8190.github.io/pausa-mia/`, `PACK_LEDGER_PATH=/data/packs.json`.
5. Probar una compra con usuarios de prueba de Mercado Pago y otra real, con devolución.
6. En `.github/workflows/pages.yml`, `VITE_PACKS_ENABLED: 'true'`.

Sacar las variables del servidor también frena las pausas ya compradas: antes, devolver la
plata. El registro (`/data/packs.json`) necesita copia de seguridad.
