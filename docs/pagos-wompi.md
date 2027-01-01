# Pagos de Cóndor Plus con Wompi

Cobro mensual automático (tarjeta o Nequi), con días gratis la primera vez, y un solo pago (PSE y los demás medios) en Hasta el examen y Ruta 300+.

| Plan | Precio | Qué da | Cobro |
|---|---|---|---|
| Cóndor Plus | $19.900 al mes | Plus un mes | cada mes (7 días gratis) o un solo mes |
| Hasta el examen | $14.900 por cada 30 días que falten, entre $24.900 y $89.900 | Plus hasta el día del examen (calendario A o B) | un pago |
| Ruta 300+ | $49.900 | Plus 12 semanas, el tablero de la ruta en Progreso, Plan, y garantía | un pago |
| Plan Parche | $59.900 al mes | Plus para 4; los otros tres entran con un código | cada mes |

**Garantía de la Ruta 300+** (`app/src/lib/guarantee.js`, migración 0061). Quien cumple y saca menos de 300 en el ICFES elige
su dinero de vuelta o 6 meses más de Plus:

1. Completas al menos 10 de las 12 semanas de la ruta, con 120 preguntas o más en cada una.
2. Durante la ruta sacas 300 o más en 2 simulacros completos: las dos sesiones, con tiempo y con al menos la mitad de las preguntas nuevas para ti.
3. Presentas el Saber 11 entre 14 días antes y 90 días después de que termine tu ruta.
4. El ICFES te da menos de 300 y nos avisas aquí dentro de los 150 días siguientes al examen. Para confirmarlo te pedimos el reporte del ICFES a tu nombre.

El servidor cuenta las semanas y vuelve a calificar los simulacros con las claves; nadie puede escribir su propio puntaje.
Las solicitudes llegan a `#admin/garantias`: pide el reporte del ICFES por correo, revisa nombre, fecha y puntaje, y aprueba o
niega. Los 6 meses se dan solos al aprobar. El dinero lo envías tú (Wompi solo anula pagos con tarjeta del mismo día; lo
demás es una transferencia) y luego marcas «Ya envié el dinero».

Plus son 100 preguntas al día y 5 exámenes al mes (3 en los días gratis). En un año solo circulan 15 de los 23 exámenes:
`app_limits` (`plus_questions`, `plus_month_exams`, `trial_exams`, `year_exams`), migración 0060.

La app de Android cobra con Google Play: `docs/app-android.md`.

Código: `app/worker/pay.js` (servidor), `app/src/lib/pay.js` y `app/src/screens/PlusPay.jsx` (pantalla),
`supabase/migrations/0059_plus_payments.sql` (base de datos).

## Quién puede pagar

| Llaves | `PRICES.published` | Quién ve el pago |
|---|---|---|
| de prueba (`pub_test_…`) | cualquiera | solo cuentas de `app_admins` |
| reales (`pub_prod_…`) | `false` | solo cuentas de `app_admins` |
| reales | `true` | todos los estudiantes |

`PRICES` está en `app/src/lib/plans.js`: precios, días gratis (`trialDays`, 0 los quita) y `published`.
No se pone `published: true` sin el permiso escrito del ICFES para usar sus preguntas en un producto de pago.

## Configurar (primero con las llaves de prueba)

1. Aplicar las migraciones 0059, 0060 y 0061, en ese orden.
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
- Cancelar, pagar un plan de un solo pago, y repetir los días gratis con la misma tarjeta en otra cuenta (no debe dejar).

Después: las mismas cuatro llaves con las de producción, la URL de eventos de producción, un pago real propio y
`published: true`.

## Cómo se comporta

- Un cobro que falla se intenta otra vez a los días 1, 3 y 6; después la suscripción termina. Plus se acaba en su fecha.
- Si Wompi no responde, el pago queda en espera y la tarea de cada hora pregunta por él. Nunca se cobra de nuevo mientras
  hay uno en espera.
- Cancelar conserva Plus hasta la fecha pagada.
- Quien ya tiene Plus y compra «Hasta el examen» paga solo desde el día en que se le acaba.
- Plan Parche: quien sale conserva Plus hasta el fin del mes pagado y su puesto se libera ese día, para que un puesto no
  pase de mano en mano. Una devolución le quita el mes a los cuatro.
- Cuando el ICFES publique las fechas del año siguiente, cambiarlas en `EXAM_DATES` (`app/src/lib/goal.js`): de ahí salen
  el precio y el final de «Hasta el examen».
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
