# Pagos de Cóndor Plus con Wompi

Cobro mensual automático (tarjeta o Nequi), con días gratis la primera vez, o un solo mes por PSE y los demás medios.
Código: `app/worker/pay.js` (servidor), `app/src/lib/pay.js` y `app/src/screens/PlusPay.jsx` (pantalla),
`supabase/migrations/0059_plus_payments.sql` (base de datos).

## Quién puede pagar

| Llaves | `PRICES.published` | Quién ve el pago |
|---|---|---|
| de prueba (`pub_test_…`) | cualquiera | solo cuentas de `app_admins` |
| reales (`pub_prod_…`) | `false` | solo cuentas de `app_admins` |
| reales | `true` | todos los estudiantes |

`PRICES` está en `app/src/lib/plans.js`: precio (`plus`), días gratis (`trialDays`, 0 los quita) y `published`.
No se pone `published: true` sin el permiso escrito del ICFES para usar sus preguntas en un producto de pago.

## Configurar (primero con las llaves de prueba)

1. Aplicar la migración 0059.
2. En https://comercios.wompi.co, en la sección para programadores, copiar las cuatro llaves y guardarlas desde `app/`. Cada
   comando pide el valor; no se escribe en ningún archivo ni en un chat.

   ```bash
   npx wrangler secret put WOMPI_PUBLIC
   npx wrangler secret put WOMPI_PRIVATE
   npx wrangler secret put WOMPI_EVENTS
   npx wrangler secret put WOMPI_INTEGRITY
   npx wrangler secret put PAY_TOKEN
   ```

   `PAY_TOKEN` no es de Wompi: es la clave entre el sitio y la base. Sale del editor SQL de Supabase con
   `select value from growth_secrets where key = 'pay_worker';`
3. En la misma página de Wompi, poner la URL de eventos: `https://condoricfes.com/app/api/pay/events`. La de pruebas y la
   de producción se guardan por separado.
4. Publicar (`npm run deploy`), entrar con una cuenta de administrador y abrir `https://condoricfes.com/app/#planes`.
   Si falta una llave, la pantalla dice cuál.

## Probar

Tarjeta 4242 4242 4242 4242 (aprobada), 4111 1111 1111 1111 (rechazada); Nequi 3991111111 (aprobado), 3992222222
(rechazado); PSE banco "1" (aprobado) o "2" (rechazado). Cualquier fecha futura y CVC.

- Empezar los días gratis: Planes dice la fecha del primer cobro y no hay ninguna transacción en Wompi.
- Adelantar el cobro para verlo: `update plus_subscriptions set next_charge_at = now() where env = 'test';` y esperar la
  tarea de cada hora (minuto 5).
- Cancelar, pagar un solo mes, y repetir los días gratis con la misma tarjeta en otra cuenta (no debe dejar).

Después: las mismas cuatro llaves con las de producción, la URL de eventos de producción, un pago real propio y
`published: true`.

## Cómo se comporta

- Un cobro que falla se intenta otra vez a los días 1, 3 y 6; después la suscripción termina. Plus se acaba en su fecha.
- Si Wompi no responde, el pago queda en espera y la tarea de cada hora pregunta por él. Nunca se cobra de nuevo mientras
  hay uno en espera.
- Cancelar conserva Plus hasta la fecha pagada.
- Devolver dinero: se anula en el panel de Wompi. Si Wompi avisa la anulación, el mes se quita solo; si no, se corrige con
  `admin_set_plus`.
- En los registros del worker, `"check":"duplicate"` es alguien que pagó dos veces el mismo enlace (hay que devolverle),
  y `"check":"mismatch"`, un pago con un valor distinto al pedido.
- La tarea hace hasta 12 cobros por hora, por el límite del plan gratis de Cloudflare. Con más de unos 5.000 suscriptores
  hay que subir `limit` en `payCron` y usar el plan de pago.

Totales del mes:

```sql
select kind, status, count(*), sum(amount_cents) / 100 as pesos
  from plus_payments where env = 'prod' and created_at >= date_trunc('month', now()) group by 1, 2 order by 1, 2;
```
