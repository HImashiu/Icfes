# Videos filmados "con el celular" (cuarto 3D)

Un computador usado en un cuarto oscuro, con la página de verdad en la pantalla y sin más luz que esa: así se ve lo que un
estudiante graba con su celular. Cada toma se calcula una sola vez con
trazado de rayos (unos 90 s por toma); después la cámara se mueve a mano, la pantalla se dibuja en vivo y un video de
19 s sale en unos 2 minutos.

Los archivos trabajan en una carpeta temporal `$S` (nada de eso se sube al repositorio):

1. `modelos.py` baja los objetos de Poly Haven (CC0) a `$S/ph`.
2. `paginas.cjs` saca las fotos de `/jugar/` sin responder y respondida (`e1a.png`, `e1b.png`).
3. `mugre.py` hace el polvo y las huellas a partir de fotos reales, nada dibujado: `mugre.png` (vidrio), `cuerpo.png`
   (cuerpo y teclas) y `lente.png` (lente del celular). Las fotos van en `$S/tex`:
   - `ninja/fp/1.jpg` a `52.jpg`: huellas de https://texture.ninja/textures/Fingerprints/12 (CC0).
   - `glass/Glass Texture_01.jpg` a `25`: vidrio sucio de https://www.premiumbeat.com/blog/free-glass-textures/. Uso libre,
     también comercial, pero **no se pueden volver a repartir**: no subirlas al repositorio.
   - `wood_table_worn_*`: mesa escaneada de Poly Haven (CC0), 2K.
   Las fotos de vidrio son primeros planos: se repiten en chico (`k`) para que el polvo tenga su tamaño real. Más grande o
   más claro parece salpicadura de cloro.
4. `escena.py` arma el cuarto (Python con `bpy`) y `noche.py` lo deja de noche: cuarto casi negro, computador negro y teclas
   levantadas con luz que se escapa por los bordes (la línea se mide de las propias teclas, `aro.png`). Detrás va un cuarto
   real: la foto 360 `lythwood_room` de Poly Haven (CC0, 4K `.hdr`, en `$S/bg`). La cámara ve ese cuarto, pero al computador
   casi no le llega su luz: solo lo alumbra la pantalla. Se ajusta con `FONDO`, `LUZ`, `KL` (letras), `ARO` (bordes), `CUARTO`,
   `GIRO` e `INC`.
5. `python mano.py track.json 7` planea **una sola toma sin cortes**: el recorrido está en `W` y es nuestro; de una grabación real
   (`track.json` de una app de rastreo de cámara) sale solo el pulso, las correcciones pequeñas y cómo acelera y frena la mano.
   Escribe `mano.json` (la cámara 120 veces por segundo) y `camino.json` (desde dónde tomar las fotos). Las grabaciones no se
   suben al repositorio. Después, `tomas.py` hace esas fotos con y sin respuesta (siete normales y dos de ángulo ancho que
   rellenan los bordes) y el navegador pasa de una a otra.
6. `pasa.py` las prepara para el navegador. Al lado de `video.html` va la letra
   TikTok Sans (OFL, `@fontsource/tiktok-sans`, latin 700) como `tk.woff2`.
7. `voz.py` graba la voz (Kokoro, Apache 2.0) y `suena.py` la mezcla. Escribir «íkfes» para que diga ICFES.
8. `guion.json` tiene los tiempos, los textos y el cursor. `node filma.cjs prueba 40,330` muestra cuadros sueltos;
   `node filma.cjs parte 0 4` (y 1, 2, 3) filma todo. Los cuadros que ya existen no se repiten: vaciar
   `cuadros/` antes de volver a filmar. Se une con ffmpeg a 30 cuadros por segundo.

`video.js` imita al celular paso a paso: pulso, enfoque que duda, exposición que empieza quemada, lente con grasa (velo y
rayas de luz), muaré entre los píxeles y el sensor, franjas que bajan, imagen que se tuerce al leerse por filas, sombras
alisadas y nitidez de más. Se ajustó comparándolo con fotos reales de un portátil a oscuras.

Si cambia la pregunta, hay que recalcular las tomas: la luz del cuarto sale de los colores de la página.

**Crédito obligatorio** (CC BY 4.0): computador, "Apple MacBook Pro 16 inch 2021" de jasperchui2007 en Sketchfab
(https://sketchfab.com/3d-models/6a42b31bac064b00a91fbfebec07c852), con el logo quitado y materiales cambiados. Ponerlo en
el texto de cada publicación: `Modelo 3D: jasperchui2007 (Sketchfab), CC BY 4.0`.
