# AguaBioSmart — Prototipo funcional

Prototipo web (HTML/CSS/JS puro, sin frameworks ni instalación de dependencias) que simula el
funcionamiento de la app móvil descrita en el proyecto: captura de la tira reactiva, interpretación
automática de parámetros (pH, cloro, alcalinidad, dureza), alertas/recomendaciones, historial y
mapa de riesgo hídrico comunitario.

**Los datos del análisis son simulados** (generados aleatoriamente en el navegador) — no hay
procesamiento real de imagen ni backend. Es un prototipo de interfaz y flujo, pensado para
presentación académica.

## Estructura de archivos

```
aguabiosmart/
├── index.html        → estructura de las 4 pantallas de la app
├── css/
│   └── style.css      → estilos (paleta, tipografía, componentes)
├── js/
│   └── app.js          → lógica: simulación de análisis, navegación, historial, mapa
└── README.md
```

## Cómo ejecutarlo en VS Code

**Opción A — Extensión Live Server (recomendada)**
1. Abre la carpeta `aguabiosmart` en VS Code (`Archivo → Abrir carpeta…`).
2. Instala la extensión **Live Server** (de Ritwick Dey) desde el panel de extensiones.
3. Click derecho sobre `index.html` → **"Open with Live Server"**.
4. Se abrirá automáticamente en tu navegador en `http://127.0.0.1:5500`.

**Opción B — Servidor local con Python** (si no quieres instalar extensiones)
1. Abre una terminal en VS Code dentro de la carpeta del proyecto (`Ctrl + ñ` o `Terminal → Nueva terminal`).
2. Ejecuta:
   ```bash
   python -m http.server 8000
   ```
3. Abre tu navegador en `http://localhost:8000`.

**Opción C — Abrir directamente**
También puedes hacer doble clic en `index.html` y abrirlo directo en el navegador. Todo funciona
excepto que algunos navegadores restringen la carga de imágenes locales (`<input type="file">`
sigue funcionando bien igual).

> El mapa (pestaña "Mapa") necesita conexión a internet porque carga los mapas base de
> OpenStreetMap y la librería Leaflet desde un CDN.

## Qué probar en la demo

1. **Captura**: sube cualquier foto (simula la tira reactiva), escribe un sector y pulsa
   "Analizar muestra".
2. **Resultado**: verás la tira con los 4 parámetros coloreados según el resultado, los valores
   numéricos y una recomendación/alerta según el nivel de riesgo.
3. **Historial**: cada muestra analizada queda registrada aquí; haz varias para poblar la lista.
4. **Mapa**: cada muestra aparece como un punto de color (verde/ámbar/rojo) cerca de Luz de
   América, simulando el mapa de riesgo hídrico comunitario que describe el proyecto.

## Próximos pasos si quieren llevarlo más lejos

- Reemplazar `simulateAnalysis()` en `js/app.js` por un análisis real de color de la imagen
  (por ejemplo, leyendo píxeles de zonas fijas de la tira con `<canvas>`).
- Conectar el historial a una base de datos (Firebase, Supabase) para persistencia real y
  compartir resultados entre usuarios.
- Ajustar los rangos de referencia (`RANGES` en `app.js`) con los valores normativos exactos
  que estén usando como fuente (INEN, OMS, etc.).
