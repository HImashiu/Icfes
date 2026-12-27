# Videos filmados "con el celular" (cuarto 3D)

Un computador en un escritorio de noche, con la página de verdad en la pantalla. Cada toma se calcula una sola vez con
trazado de rayos (unos 90 s por toma); después la cámara se mueve a mano, la pantalla se dibuja en vivo y un video de
19 s sale en unos 2 minutos.

Los archivos trabajan en una carpeta temporal `$S` (nada de eso se sube al repositorio):

1. `modelos.py` baja los objetos de Poly Haven (CC0) a `$S/ph`.
2. `paginas.cjs` saca las fotos de `/jugar/` sin responder y respondida (`e1a.png`, `e1b.png`).
3. `escena.py` arma el cuarto (Python con `bpy`) y `tomas.py` calcula las tomas y su profundidad.
4. `pasa.py` las prepara para el navegador. Al lado de `video.html` va la letra: `app/site/fonts/figtree-normal-latin.woff2` como `fig.woff2`.
5. `voz.py` graba la voz (Kokoro, Apache 2.0) y `suena.py` la mezcla. Escribir «íkfes» para que diga ICFES.
6. `guion.json` tiene los tiempos, los textos y el cursor. `node filma.cjs prueba 40,330` muestra cuadros sueltos;
   `node filma.cjs parte 0 4` (y 1, 2, 3) filma todo. Se une con ffmpeg a 30 cuadros por segundo.

Si cambia la pregunta, hay que recalcular las tomas: la luz del cuarto sale de los colores de la página.

**Crédito obligatorio** (CC BY 4.0): computador, "Apple MacBook Pro 16 inch 2021" de jasperchui2007 en Sketchfab
(https://sketchfab.com/3d-models/6a42b31bac064b00a91fbfebec07c852), con el logo quitado y materiales cambiados. Ponerlo en
el texto de cada publicación: `Modelo 3D: jasperchui2007 (Sketchfab), CC BY 4.0`.
