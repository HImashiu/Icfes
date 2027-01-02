# La app de Android y Google Play

La app (`android/`) abre condoricfes.com/app a pantalla completa y vende Plus con Google Play. Las pantallas son las del
sitio: publicar el sitio actualiza la app. Solo se sube una versión nueva a Google Play si cambia algo de `android/`.

Google obliga a cobrar con su sistema todo lo digital que se venda dentro de la app, y a no enviar a pagar por fuera. Por eso
dentro de la app no aparece Wompi, y en la página no aparece Google Play. Es el mismo Plus, en la misma cuenta.

| | En la página | En la app |
|---|---|---|
| Quién cobra | Wompi | Google Play |
| Precio | `app/src/lib/plans.js` | el mismo; cada precio es un producto de Google Play |
| Comisión | la de Wompi | la de Google (cerca del 15 %): de $19.900 quedan unos $16.900 antes de impuestos |
| Devoluciones | Wompi o transferencia | Play Console, en Pedidos. Cóndor quita el Plus solo |

## Lo que solo puede hacer Juan

1. **Abrir la cuenta** en https://play.google.com/console (US$25, un solo pago; piden cédula). Una cuenta personal nueva
   tiene que probar la app con 12 personas durante 14 días seguidos antes de publicarla; una de empresa no, pero pide el
   número D-U-N-S.
2. **Crear la app**: nombre «Cóndor: ICFES Saber 11», español (Latinoamérica), aplicación, gratis. Aceptar la firma de Google Play
   y subir `condor-1.0.1.aab` en Prueba interna.
3. **Perfil de pagos** en Play Console, para recibir la plata.
4. **Llave para el servidor.** En Google Cloud: un proyecto, activar «Google Play Android Developer API», crear una cuenta de
   servicio y bajar su llave JSON. En Play Console, Usuarios y permisos: invitar el correo de esa cuenta con «Ver datos
   financieros», «Administrar pedidos y suscripciones» y «Administrar la presencia en la tienda» solo para esta app. El
   permiso puede tardar un día en servir.

   ```bash
   npx wrangler secret put PLAY_ACCOUNT < ~/condor-play.json
   ```

5. **Productos.** Los crea todos, con el precio de Colombia y los días gratis:

   ```bash
   PLAY_KEY_FILE=~/condor-play.json node scripts/play-products.mjs --apply
   ```

   Sin `--apply` solo muestra la lista. Se repite si cambian los precios. Si Google rechaza la versión de regiones,
   `PLAY_REGIONS_VERSION` lleva la que diga el mensaje.
6. **Unir la app con el sitio.** Hecho el 2 de enero de 2027: las tres huellas están en `PLAY_CERTS` (`app/worker/play.js`).
   Si Google cambia la llave, en Play Console, Protected with Play, Play Store protection, Manage Play app signing, «Copy all
   certificate fingerprints», y se agregan ahí.

   https://condoricfes.com/.well-known/assetlinks.json debe mostrarlas. Sin esto la app abre con barra de navegador y no vende.
7. **Base de datos**: migraciones 0062 y 0063. Después, publicar el sitio.

## Probar antes de vender

En Play Console, Configuración, Prueba de licencias: agregar los correos del equipo. Sus compras no cobran. Con las llaves de
prueba de Wompi, solo las cuentas de `app_admins` ven el pago y solo cuentan compras de prueba. **La venta también necesita las
llaves de Wompi configuradas**, porque de ellas sale si el sitio está en pruebas o en real.

En un teléfono con la app instalada desde Google Play:

- Abre sin barra de navegador, entra con Google y vuelve a la app.
- Planes dice los precios de Google. Empezar los días gratis: **la ventana de Google tiene que decir 7 días gratis**. Si cobra de
  una vez, no publicar.
- En las pruebas un mes dura 5 minutos: Plus se renueva solo, y al cancelar llega hasta su fecha.
- Comprar la Ruta 300+, cerrar la app a la mitad y volver a abrir Planes: la compra aparece.
- Devolver una compra en Play Console: en una hora se quita.
- Perfil, Eliminar mi cuenta.

Para vender a todos falta lo mismo que en la página: permiso escrito del ICFES, llaves reales y `published: true`.

## Ficha de la tienda

Imágenes en `android/store/`, la portada con el logo de `Wordmark.jsx`. No muestran preguntas del ICFES. Si cambia el diseño de la app, se rehacen todas (y las del sitio) con `node scripts/app-pictures.cjs`.

**Título** (30): `Cóndor: ICFES Saber 11`
**Descripción corta** (80): `Practica para el Saber 11 todos los días y descubre qué te falta estudiar.`

**Descripción completa**

> Cóndor te ayuda a preparar el examen Saber 11 con preguntas de cuadernillos que publicó el ICFES, cada una con su fuente.
>
> • Practica por materia y ve la corrección al instante.
> • Repasa tus errores.
> • Mira tu avance en las cinco pruebas y qué practicar hoy.
> • Haz simulacros con tiempo.
> • Gana láminas mientras estudias.
> • Estudia con tus amigos: aquí no hay rankings.
>
> Los puntajes son estimados y Cóndor no promete un resultado.
>
> Cóndor es un proyecto independiente. No representa al ICFES ni al Ministerio de Educación, y no tiene relación con ellos. Información oficial del examen: https://www.icfes.gov.co

Cuando Plus esté a la venta (no antes: la ficha no puede ofrecer lo que nadie puede comprar), se agrega antes de «Los puntajes»:

> Gratis tienes 15 preguntas al día. Con Cóndor Plus son 100 al día, 5 simulacros completos al mes y todos tus errores para
> repasar. La suscripción se renueva cada mes hasta que la canceles en Google Play.

**Formularios de Play Console**

- Público: 13 a 15, 16 a 17 y 18 o más. No marcar menores de 13: cambia las reglas.
- Anuncios: no. App del gobierno: no.
- Acceso: hace falta una cuenta de Google; sirve cualquiera.
- Privacidad: https://condoricfes.com/privacidad · Eliminar cuenta: https://condoricfes.com/eliminar-cuenta (tiene que abrir
  antes de enviar los formularios: Google la revisa)
- Seguridad de los datos: recoge nombre, correo, identificador de usuario, historial de compras, actividad en la app y errores
  de la app. Se cifra al enviarse y se puede pedir que se elimine. Revisar contra `app/site/privacidad.html` antes de enviar.

## Compilar

Java 17 o más y el SDK de Android 36. La llave de subida no está en el repositorio: quien la tenga pone su archivo en
`CONDOR_KEYS`. Si se pierde, Google deja pedir otra en Play Console.

```bash
cd android && CONDOR_KEYS=/ruta/keystore.properties gradle :app:bundleRelease
```

Queda en `android/app/build/outputs/bundle/release/app-release.aab`. Cada subida necesita un `versionCode` mayor en
`android/app/build.gradle` (la 1.0.0 se cerraba al abrir: la biblioteca de Google activa `ManageDataLauncherActivity` en cada
arranque y esa pantalla tiene que estar declarada en `AndroidManifest.xml`). Los iconos salen de `python3 android/icons.py`.

## Cómo se comporta

- El teléfono solo entrega el número de la compra. `app/worker/play.js` le pregunta a Google y solo entonces da el Plus
  (`supabase/migrations/0063_google_play.sql`).
- Una compra que el servidor no reconoce no se acepta, y Google devuelve el dinero a los tres días.
- Cada hora se revisan las renovaciones, los pagos en efectivo que estaban en espera y las devoluciones.
- Cancelar en Planes cancela en Google. Cancelar en Google Play se ve en Planes en minutos.
- El dinero de la garantía de la Ruta 300+ comprada en la app se devuelve desde Play Console.
