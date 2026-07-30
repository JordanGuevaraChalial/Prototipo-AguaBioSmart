# AguaBioSmart — Prototipo funcional

App web (HTML + CSS + JS puro) que hace real lo que el mockup solo simulaba:

- **Cámara real** (`getUserMedia`) con visor en vivo y guías de encuadre para las 4 zonas de la tira reactiva. Si el navegador o el permiso fallan, hay un botón "Subir foto" que abre la cámara nativa del celular (`<input type="file" capture="environment">`).
- **Análisis de color real**: al escanear, se toma un frame del video (o de la foto subida), se recorta cada una de las 4 franjas y se calcula el color promedio real de esos píxeles.
- **Interpolación colorimétrica**: cada color medido se compara contra una tabla de calibración (RGB → valor de pH / cloro / alcalinidad / dureza) y se interpola entre los dos puntos de referencia más cercanos. Son tablas de referencia con fines educativos, no de laboratorio certificado.
- **Geolocalización real** del dispositivo (`navigator.geolocation`) al momento de escanear, con geocodificación inversa opcional (Nominatim/OpenStreetMap) para mostrar un nombre de lugar.
- **Mapa real** con Leaflet + capas de OpenStreetMap, mostrando cada muestra guardada como un punto de color (verde/ámbar/rojo) según el resultado.
- **Historial persistente** en `localStorage` del navegador (por dispositivo).

## Cómo probarla en tu celular con ngrok

La cámara y la geolocalización **solo funcionan en un contexto seguro** (HTTPS, o `localhost`). Por eso necesitas un túnel HTTPS como ngrok para probarla desde el celular.

### 1. Levanta un servidor local

Desde la carpeta `aguabiosmart/` (donde están `index.html`, `style.css`, `app.js`):

```bash
# Opción A: Python (viene preinstalado en la mayoría de sistemas)
python3 -m http.server 8000

# Opción B: Node
npx serve -l 8000
```

Verifica que abre en tu propio navegador: `http://localhost:8000`

### 2. Expón ese puerto con ngrok

- Registrarse en ngrok: https://dashboard.ngrok.com/login
- Copia tu authtoken del dashboard
- Corre una vez: ngrok config add-authtoken TOKEN

En otra terminal:

```bash
ngrok http 8000
```

Ngrok te dará una URL pública tipo `https://algo-random.ngrok-free.app`. Ábrela desde el navegador de tu celular (Chrome/Safari).

### 3. Da los permisos cuando el navegador los pida

- Permiso de **cámara** → para escanear la tira.
- Permiso de **ubicación** → para geolocalizar la muestra y verla en el mapa.

Si niegas alguno, la app sigue funcionando (usa "Subir foto" o guarda sin coordenadas).

## Notas para la sustentación

- Como no cuentan con un biosensor físico real, cualquier objeto con 4 franjas de color (una tira de papel pintada, una tarjeta de colores, o incluso la tira reactiva real si la consiguen) sirve para la demo: el sistema lee el color real de la foto, no un valor fijo.
- Las tablas de calibración (`CAL` en `app.js`) son el punto que pueden defender/ajustar frente al profesor: expliquen que en un producto real estas tablas saldrían de calibrar las tiras reactivas específicas que se compren, fotografiándolas en concentraciones conocidas.
- El historial y el mapa son **por dispositivo** (no hay backend/base de datos compartida). Para simular el "mapa comunitario" del proyecto original, pueden escanear desde 2-3 celulares distintos usando la misma URL de ngrok y mostrar cómo cada uno guarda su propio punto — o, como siguiente paso, conectar un backend (Firebase, Supabase) para centralizar los datos entre usuarios.
