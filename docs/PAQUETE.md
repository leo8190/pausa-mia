# Paquete de 5 pausas

Estado al 31/12/2026: **encendido** en la web, a **$4.900**, el precio que eligió Leo. Se
probó con plata real: Leo pagó desde otra cuenta de Mercado Pago, el servidor acreditó las 5
pausas y entregó una con IA y la voz de Leonardo. Sin probar con plata real: una devolución.

## Qué se vende

Cinco pausas con texto escrito por IA en el momento (motor de `docs/GUION_CON_IA.md`).
La primera es gratis. Todo lo que hoy es gratis sigue igual, y la ayuda en crisis nunca se
cobra: después de verla, no se ofrece nada en toda la visita.

Se ofrece en dos lugares: al terminar una pausa y, en la portada, sólo a quien ya escuchó
alguna en ese dispositivo. Quien llega por primera vez o por un regalo no ve ninguna oferta.
En la portada no se consulta al servidor hasta que la persona toca el botón, salvo que ya
tenga un código.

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
- Antes de cobrar, el servidor le hace un pedido mínimo a la IA: menos de US$ 0,001 y, si
  anda, no lo repite por 10 minutos. Si la IA lo rechaza (clave vencida, sin saldo o tope de
  gasto), no se vende y la app dice que no se cobró nada. Un corte pasajero no frena la
  venta, porque las pausas no vencen. Rige desde el 31/12/2026.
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

La IA tiene un tope de US$ 1 por día y los regalos pueden usar hasta US$ 0,35, también si
sus pedidos fallan: el resto queda para quien pagó. Si hoy ya no alcanza para escribir las 5
de un paquete, no se vende ni se regala hasta el día siguiente (hora UTC).

Los regalos usan la voz de la parte gratuita, nunca la apartada para quien pagó. Si no hay
más regalos, la app lo dice y las pausas de siempre siguen igual.

## Sólo en la web

Apple exige compra dentro de la app para desbloquear contenido digital y no deja poner
enlaces a otro medio de pago salvo en algunos países ([reglas 3.1.1 y 3.1.3](https://developer.apple.com/app-store/review/guidelines/)).
Por eso el servidor sólo vende a las páginas de `PACK_RETURN_URLS`, y la app de iPhone no
debe llevar `VITE_PACKS_ENABLED`. Vender en iPhone requiere compras de Apple, aparte.

## La clave de la IA vence

Hay que crear otra antes y cargarla en Fly (paso 4 de abajo). Si vence, nadie puede usar lo
que ya pagó hasta que se cambie: la app arma la pausa con frases ya escritas, avisa y no
descuenta nada. La venta, mientras tanto, se frena sola.

## Cómo se encendió, por si hay que repetirlo

Se hizo del 26 al 31/12/2026, salvo el paso 8. Hay tres llaves separadas: el secreto
`ANTHROPIC_API_KEY` en Fly (sin él, el servidor no vende ni escribe con IA), el despliegue de
los servidores y la variable `VITE_PACKS_ENABLED` de GitHub (sin ella, la web no muestra
nada). No pasar a un paso si falla el anterior.

1. **IA aprobada: hecho.** Pasó la prueba real del 26/12/2026 (`docs/GUION_CON_IA.md`). Si
   después cambian los pedidos, los modelos o la revisión, hay que repetirla.
2. **Mezclar** el cambio de `fly.toml`, `voice-service/fly.toml` y la política de privacidad,
   con la fecha de vigencia de ese día. Si el encendido no sigue enseguida, no mezclar: la
   política ya habla en presente y el próximo despliegue de la voz sube el cupo.
3. **Desplegar la voz** (`docs/DESPLEGAR_SERVIDORES.md`): «revisar» y después «desplegar».
   Cupo de 12.000 letras por día, 8.500 apartadas para quien pagó: hasta US$ 0,35 diarios.
4. **Cargar `ANTHROPIC_API_KEY`** como secreto en `pausa-mia-api`: una clave propia de
   producción, no la de las pruebas. Tope de US$ 1 por día en el servidor.
5. **Desplegar la API**, igual que la voz. Comprobar que ya vende, aunque la web no lo muestre:

   ```bash
   api=https://pausa-mia-api.fly.dev/api/pack
   web='Origin: https://leo8190.github.io'
   json='Content-Type: application/json'
   curl -s "$api/offer" -H "$web"   # {"enabled":true,"sales":true,"priceArs":4900,"credits":5}
   ```

   Lo que cuenta es `"sales":true`: `enabled` sigue en `true` aunque la venta esté en pausa.

6. **Una compra real, todavía sin botón.** Quien paga tiene que usar otra cuenta de Mercado
   Pago: nadie puede pagarse a sí mismo.

   ```bash
   curl -s -X POST "$api/checkout" -H "$web" -H "$json" -d '{}'   # code y checkoutUrl
   curl -s -X POST "$api/status" -H "$web" -H "$json" -d '{"code":"PAUSA-…"}'
   ```

   Abrir `checkoutUrl`, ver $4.900 en una cuota y sin efectivo, y pagar. `status` tiene que
   decir `paid: true` y `remaining: 5`.

7. **Una entrega real, todavía sin botón.** Pide un guion y un tramo de voz con ese código,
   y comprueba que quede una pausa menos. Escuchar el audio.

   ```bash
   PAQUETE_CODIGO=PAUSA-… node server/probarEntrega.mjs
   ```

8. **Devolver esa compra** desde Mercado Pago (optativo). El paquete se revisa una vez por
   día; para verlo en el momento, repetir `checkout` con ese código en el cuerpo: tiene que
   dar un código nuevo, y `status` del viejo, `remaining: 0`. No pagar el enlace nuevo.
9. **Recién ahí, encender la web:** variable del repo `VITE_PACKS_ENABLED` en `true` y
   volver a correr «Publicar Pausa Mía en GitHub Pages». Recorrerla en el celular con una
   pausa de regalo.

## Para apagarlo

Un enlace de Mercado Pago sigue cobrando hasta 3 días después de creado, así que nunca se
empieza por sacar la clave de la IA ni el botón.

1. **Frenar ventas y regalos nuevos:** en `fly.toml`, `PACK_SALES_PAUSED = "true"`, mezclar
   y desplegar la API. La web deja de vender y lo ya pagado se sigue entregando. Para una
   pausa corta, alcanza con esto.
2. **Esperar 3 días**, a que venzan los enlaces.
3. **Devolver la plata** desde Mercado Pago de cada paquete con pausas sin usar. Los números
   de pago y las pausas usadas están en `/data/packs.json`.
4. **Esconder el paquete:** sacar `VITE_PACKS_ENABLED` y volver a publicar la web.
5. **Sacar el secreto `ANTHROPIC_API_KEY`** de `pausa-mia-api`. Apaga la IA.
6. **Bajar la voz y volver la política**, en un PR nuevo: no sirve revertir el del encendido,
   porque el despliegue se frena si faltan variables que Fly ya tiene. En
   `voice-service/fly.toml`, `LEONARDO_DAILY_CHAR_BUDGET` en 3.000 y las otras tres
   (`LEONARDO_PACK_RESERVED_CHARS`, `LEONARDO_PACK_DAILY_CHAR_BUDGET` y
   `LEONARDO_GIFT_DAILY_CHAR_BUDGET`) en 0, sin borrarlas; desplegar la voz. En la política,
   volver las dos frases a «Cuando esté disponible» y cambiar la fecha.

**Urgencia** (la IA escribió algo dañino): sacar primero la clave, que corta todo al
reiniciar. Quien pagó queda sin pausas: devolver toda compra pendiente, y revisar Mercado
Pago durante 3 días por pagos que entren después.

El registro (`/data/packs.json`) se copia en cada despliegue y con las copias automáticas
de Fly, que duran unos 5 días.
