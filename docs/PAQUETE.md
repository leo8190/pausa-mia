# Paquete de 5 pausas

Estado al 25/12/2026: construido y **apagado**. No hay cuenta conectada, precio elegido ni
compras hechas. Nunca se probó contra Mercado Pago real.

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
- El código se guarda antes de ir a pagar, así cerrar la pestaña no pierde la compra.
- Una pausa se descuenta sólo si el guion salió entero. Repetir el mismo intento no gasta
  otra (hasta 3 entregas).
- Una devolución hecha en Mercado Pago anula el paquete en la siguiente consulta, a más
  tardar a las 24 horas.
- El registro guarda hash del código, orden, precio, fechas y usos. Nada personal.

## Sólo en la web

Apple exige compra dentro de la app para desbloquear contenido digital y no deja poner
enlaces a otro medio de pago salvo en algunos países ([reglas 3.1.1 y 3.1.3](https://developer.apple.com/app-store/review/guidelines/)).
Por eso el servidor sólo vende a las páginas de `PACK_RETURN_URLS`, y la app de iPhone no
debe llevar `VITE_PACKS_ENABLED`. Vender en iPhone requiere compras de Apple, aparte.

## Para encenderlo, en este orden

1. Publicar la detección de crisis y encender el guion con IA con sus propias condiciones,
   incluida la revisión del texto libre en el servidor.
2. Subir `LEONARDO_DAILY_CHAR_BUDGET` en `voice-service/fly.toml`. Hoy son 3.000 letras por
   día para todos, y una pausa nueva de 5 minutos usa unas 1.700: alcanza para una.
3. Actualizar la política de privacidad: nombra a Mercado Pago y deja de decir «sin
   inteligencia artificial».
4. En Fly, como secreto, `MERCADOPAGO_ACCESS_TOKEN`; y `PACK_PRICE_ARS`,
   `PACK_RETURN_URLS=https://leo8190.github.io/pausa-mia/`, `PACK_LEDGER_PATH=/data/packs.json`.
5. Probar una compra con usuarios de prueba de Mercado Pago y otra real, con devolución.
6. En `.github/workflows/pages.yml`, `VITE_PACKS_ENABLED: 'true'`.

Sacar las variables del servidor también frena las pausas ya compradas: antes, devolver la
plata. El registro (`/data/packs.json`) necesita copia de seguridad.
