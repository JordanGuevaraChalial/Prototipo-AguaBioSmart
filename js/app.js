/* =========================================================
   AguaBioSmart — lógica funcional
   - Cámara real (getUserMedia) con fallback a input file
   - Lectura de color real desde la foto (canvas + ImageData)
   - Interpolación contra tablas de calibración colorimétrica
   - Geolocalización real del dispositivo
   - Mapa real con Leaflet + OpenStreetMap
   - Historial persistente en localStorage
   ========================================================= */

const STORAGE_KEY = 'agb_scans_v1';
// Coordenadas aproximadas de Luz de América, Santo Domingo de los Tsáchilas (referencia de demo)
const DEFAULT_CENTER = { lat: -0.2939, lng: -79.3903 };

/* ---------- Tablas de calibración colorimétrica ----------
   Cada tabla mapea un color de referencia (RGB) a un valor del
   parámetro. El color medido en la foto se compara contra estos
   puntos y se interpola entre los dos más cercanos. Son valores
   de referencia con fines educativos/demo, no de laboratorio. */
const CAL = {
  ph: [
    { rgb:[220,40,40],  value:4.0 },
    { rgb:[235,110,45], value:5.0 },
    { rgb:[240,175,50], value:6.0 },
    { rgb:[210,205,60], value:6.5 },
    { rgb:[150,200,90], value:7.0 },
    { rgb:[90,185,145],  value:7.5 },
    { rgb:[63,167,150], value:8.0 },
    { rgb:[50,130,168], value:8.5 },
    { rgb:[48,90,165],  value:9.0 }
  ],
  cloro: [
    { rgb:[246,246,240], value:0.0 },
    { rgb:[248,218,208], value:0.2 },
    { rgb:[240,172,168], value:0.5 },
    { rgb:[224,120,130], value:1.0 },
    { rgb:[196,72,96],   value:2.0 },
    { rgb:[150,32,60],   value:4.0 }
  ],
  alcalinidad: [
    { rgb:[234,241,206], value:0 },
    { rgb:[199,224,160], value:40 },
    { rgb:[150,205,140], value:80 },
    { rgb:[100,190,150], value:120 },
    { rgb:[70,170,160],  value:180 },
    { rgb:[50,140,150],  value:240 }
  ],
  dureza: [
    { rgb:[232,222,236], value:0 },
    { rgb:[210,180,220], value:50 },
    { rgb:[190,140,200], value:100 },
    { rgb:[170,100,180], value:150 },
    { rgb:[150,60,160],  value:250 },
    { rgb:[120,30,140],  value:425 }
  ]
};

function colorDist(a,b){
  return Math.sqrt((a[0]-b[0])**2 + (a[1]-b[1])**2 + (a[2]-b[2])**2);
}
function interpolate(rgb, table){
  const ranked = table.map(e => ({ e, d: colorDist(rgb, e.rgb) })).sort((a,b)=>a.d-b.d);
  const [n1, n2] = ranked;
  if (n2.d === 0 || n1.d === 0) return n1.e.value;
  const w1 = 1/n1.d, w2 = 1/n2.d;
  return (n1.e.value*w1 + n2.e.value*w2) / (w1+w2);
}

/* ---------- Reglas de estado por parámetro ---------- */
function statusPH(v){
  if (v >= 6.5 && v <= 8.5) return { status:'good', text:`Dentro del rango seguro (6.5–8.5)` };
  if (v < 6.5) return { status:'danger', text:`Ácida, fuera del rango seguro (mínimo 6.5)` };
  return { status:'amber', text:`Alcalina, por encima del rango recomendado (máximo 8.5)` };
}
function statusCloro(v){
  if (v < 0.5) return { status:'danger', text:`Bajo lo recomendado (0.5–1.0 mg/L) — riesgo de E. coli` };
  if (v <= 1.0) return { status:'good', text:`Dentro del rango recomendado (0.5–1.0 mg/L)` };
  return { status:'amber', text:`Por encima de lo recomendado, puede afectar sabor y olor` };
}
function statusAlcalinidad(v){
  if (v >= 30 && v <= 150) return { status:'good', text:`Nivel normal, sin acción requerida` };
  if (v < 30) return { status:'amber', text:`Baja, el agua puede ser inestable ante cambios de pH` };
  return { status:'amber', text:`Alta, revisar junto con el pH` };
}
function statusDureza(v){
  if (v < 60) return { status:'good', text:`Agua blanda, sin riesgo sanitario` };
  if (v <= 180) return { status:'amber', text:`Moderadamente dura, sin riesgo sanitario` };
  return { status:'amber', text:`Dura, puede generar incrustaciones; sin riesgo sanitario directo` };
}
const STATUS_COLOR = { good:'var(--good)', amber:'var(--amber)', danger:'var(--danger)' };
const STATUS_RANK = { good:0, amber:1, danger:2 };

/* ---------- Persistencia ---------- */
function loadScans(){
  try { return JSON.parse(localStorage.getItem(STORAGE_KEY)) || []; }
  catch(e){ return []; }
}
function saveScans(list){
  localStorage.setItem(STORAGE_KEY, JSON.stringify(list.slice(0,50)));
}
function addScan(record){
  const list = loadScans();
  list.unshift(record);
  saveScans(list);
}

/* ---------- Geolocalización ---------- */
function getPosition(timeoutMs){
  return new Promise((resolve) => {
    if (!navigator.geolocation) return resolve(null);
    const timer = setTimeout(()=>resolve(null), timeoutMs || 6000);
    navigator.geolocation.getCurrentPosition(
      pos => { clearTimeout(timer); resolve({ lat: pos.coords.latitude, lng: pos.coords.longitude }); },
      ()  => { clearTimeout(timer); resolve(null); },
      { enableHighAccuracy:true, timeout: (timeoutMs||6000) - 200 }
    );
  });
}
async function reverseGeocode(lat, lng){
  try{
    const res = await fetch(`https://nominatim.openstreetmap.org/reverse?format=json&lat=${lat}&lon=${lng}&zoom=14`, {
      headers: { 'Accept':'application/json' }
    });
    if(!res.ok) return null;
    const data = await res.json();
    return data.display_name ? data.display_name.split(',').slice(0,2).join(',').trim() : null;
  }catch(e){ return null; }
}

/* =========================================================
   NAVEGACIÓN Y TABS
   ========================================================= */
const icons = {
  cap: '<path d="M4 7h3l1.5-2h7L17 7h3a1 1 0 011 1v10a1 1 0 01-1 1H4a1 1 0 01-1-1V8a1 1 0 011-1z" stroke="currentColor" stroke-width="1.6" fill="none" stroke-linejoin="round"/><circle cx="12" cy="13" r="3.4" stroke="currentColor" stroke-width="1.6" fill="none"/>',
  res: '<path d="M6 3h9l4 4v14H6z" stroke="currentColor" stroke-width="1.6" fill="none" stroke-linejoin="round"/><path d="M9 12h6M9 15.5h6M9 8.5h3" stroke="currentColor" stroke-width="1.6"/>',
  alert: '<path d="M12 3l9 16H3z" stroke="currentColor" stroke-width="1.6" fill="none" stroke-linejoin="round"/><path d="M12 10v4.2" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/><circle cx="12" cy="17.4" r="0.9" fill="currentColor"/>',
  map: '<path d="M9 4L4 6v14l5-2 6 2 5-2V4l-5 2-6-2z" stroke="currentColor" stroke-width="1.6" fill="none" stroke-linejoin="round"/><path d="M9 4v14M15 6v14" stroke="currentColor" stroke-width="1.6"/>',
  hist: '<circle cx="12" cy="13" r="8" stroke="currentColor" stroke-width="1.6" fill="none"/><path d="M12 9v4l3 2" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>'
};
const tabs = [
  {id:'captura', label:'Captura', icon:icons.cap},
  {id:'resultado', label:'Resultado', icon:icons.res},
  {id:'alertas', label:'Alertas', icon:icons.alert},
  {id:'mapa', label:'Mapa', icon:icons.map},
  {id:'historial', label:'Historial', icon:icons.hist}
];
const navbar = document.getElementById('navbar');
tabs.forEach(t=>{
  const b = document.createElement('button');
  b.className='navbtn';
  b.dataset.tab=t.id;
  b.innerHTML = `<svg viewBox="0 0 24 24">${t.icon}</svg><span>${t.label}</span>`;
  b.onclick = ()=>render(t.id);
  navbar.appendChild(b);
});
function setActive(id){
  document.querySelectorAll('.navbtn').forEach(b=>b.classList.toggle('active', b.dataset.tab===id));
}

let leafletMap = null; // instancia de Leaflet, se recrea al entrar al tab mapa
let cameraStream = null;

function render(tabId){
  setActive(tabId);
  stopCamera();
  document.getElementById('screen').innerHTML = screens[tabId]();
  if (tabId === 'captura') initCaptura();
  if (tabId === 'resultado') initResultado();
  if (tabId === 'alertas') initAlertas();
  if (tabId === 'mapa') initMapa();
  if (tabId === 'historial') initHistorial();
}

/* =========================================================
   PANTALLAS (HTML)
   ========================================================= */
const screens = {
  captura: () => `
    <div class="cap-body">
      <div class="cap-title">Escanear muestra</div>
      <p class="cap-sub">Sumerge la tira 2 segundos, colócala sobre fondo blanco y alinea cada reactivo dentro de su recuadro punteado.</p>
      <div class="viewfinder" id="viewfinder">
        <video id="camVideo" playsinline muted autoplay></video>
        <div class="placeholder" id="camPlaceholder">Activando cámara…</div>
        <div class="corner tl"></div><div class="corner tr"></div><div class="corner bl"></div><div class="corner br"></div>
        <div class="guide-band" style="top:69px;"><span class="band-label">pH</span></div>
        <div class="guide-band" style="top:109px;"><span class="band-label">Cloro</span></div>
        <div class="guide-band" style="top:149px;"><span class="band-label">Alcalinidad</span></div>
        <div class="guide-band" style="top:189px;"><span class="band-label">Dureza</span></div>
        <div class="scanline" id="scanline"></div>
      </div>
      <div class="cam-actions">
        <button class="scan-btn" id="scanBtn">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none"><path d="M4 7h3l1.5-2h7L17 7h3a1 1 0 011 1v10a1 1 0 01-1 1H4a1 1 0 01-1-1V8a1 1 0 011-1z" stroke="white" stroke-width="1.7"/><circle cx="12" cy="13" r="3.2" stroke="white" stroke-width="1.7"/></svg>
          Escanear tira reactiva
        </button>
        <button class="ghost-btn" id="uploadBtn">Subir foto en su lugar</button>
        <input type="file" id="fileInput" accept="image/*" capture="environment">
      </div>
      <div class="cam-status" id="camStatus"></div>
      <div class="progress-wrap" id="progressWrap">
        <div class="progress-label" id="progressLabel">Capturando imagen…</div>
        <div class="progress-track"><div class="progress-fill" id="progressFill"></div></div>
      </div>
    </div>
  `,
  resultado: () => `<div id="resultadoBody"></div>`,
  alertas: () => `<div id="alertasBody"></div>`,
  mapa: () => `
    <div class="legend">
      <span><i style="background:var(--good);"></i>Seguro</span>
      <span><i style="background:var(--amber);"></i>Precaución</span>
      <span><i style="background:var(--danger);"></i>Riesgo</span>
    </div>
    <div class="map-box"><div id="leafletMap"></div></div>
    <button class="locate-btn" id="locateBtn">Centrar en mi ubicación</button>
    <div class="map-note">Cada punto es una muestra que registraste con esta app en este dispositivo. Actívalo en varios equipos y compartiendo la URL de ngrok para simular el mapa comunitario.</div>
  `,
  historial: () => `<div id="historialBody"></div>`
};

/* =========================================================
   CAPTURA — cámara real + análisis de color
   ========================================================= */
async function initCaptura(){
  const video = document.getElementById('camVideo');
  const placeholder = document.getElementById('camPlaceholder');
  const status = document.getElementById('camStatus');
  const uploadBtn = document.getElementById('uploadBtn');
  const fileInput = document.getElementById('fileInput');
  const scanBtn = document.getElementById('scanBtn');

  uploadBtn.onclick = () => fileInput.click();
  fileInput.onchange = (e) => {
    const file = e.target.files[0];
    if (file) analyzeUploadedFile(file);
  };

  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia){
    placeholder.textContent = 'Este navegador no soporta cámara en vivo. Usa "Subir foto".';
    scanBtn.disabled = true;
    return;
  }

  try{
    cameraStream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: { ideal: 'environment' }, width:{ideal:1280}, height:{ideal:1280} },
      audio:false
    });
    video.srcObject = cameraStream;
    placeholder.style.display = 'none';
    status.textContent = 'Cámara activa — encuadra la tira reactiva.';
    scanBtn.onclick = () => captureFromVideo(video);
  }catch(err){
    placeholder.textContent = 'No se pudo acceder a la cámara (permiso denegado o no disponible). Usa "Subir foto".';
    status.textContent = err && err.message ? err.message : '';
    scanBtn.disabled = true;
  }
}

function stopCamera(){
  if (cameraStream){
    cameraStream.getTracks().forEach(t=>t.stop());
    cameraStream = null;
  }
}

function captureFromVideo(video){
  if (!video.videoWidth){
    document.getElementById('camStatus').textContent = 'La cámara aún está iniciando, intenta de nuevo en un segundo.';
    return;
  }
  const viewfinder = document.getElementById('viewfinder');
  const rectContainer = viewfinder.getBoundingClientRect();
  const rectVideo = video.getBoundingClientRect(); // igual a viewfinder, object-fit cover

  const canvas = document.getElementById('workCanvas');
  canvas.width = video.videoWidth;
  canvas.height = video.videoHeight;
  const ctx = canvas.getContext('2d');
  ctx.drawImage(video, 0, 0, canvas.width, canvas.height);

  // Mapeo de coordenadas CSS (dentro del viewfinder) -> píxeles naturales del video,
  // replicando el comportamiento de object-fit:cover.
  const containerW = rectContainer.width, containerH = rectContainer.height;
  const vw = video.videoWidth, vh = video.videoHeight;
  const scale = Math.max(containerW / vw, containerH / vh);
  const dispW = vw * scale, dispH = vh * scale;
  const offsetX = (containerW - dispW) / 2;
  const offsetY = (containerH - dispH) / 2;

  const bandsCSS = [ {top:69}, {top:109}, {top:149}, {top:189} ]; // pH, cloro, alcalinidad, dureza
  const bandW = 36, bandH = 34, bandLeft = 112;

  const samples = bandsCSS.map(b=>{
    const x0 = Math.max(0, (bandLeft - offsetX) / scale);
    const y0 = Math.max(0, (b.top - offsetY) / scale);
    const w0 = Math.min(canvas.width - x0, bandW / scale);
    const h0 = Math.min(canvas.height - y0, bandH / scale);
    return sampleRegion(ctx, x0, y0, Math.max(1,w0), Math.max(1,h0));
  });

  runScanAnimation(samples);
}

function analyzeUploadedFile(file){
  const img = new Image();
  const url = URL.createObjectURL(file);
  img.onload = () => {
    const canvas = document.getElementById('workCanvas');
    canvas.width = img.naturalWidth;
    canvas.height = img.naturalHeight;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(img, 0, 0);
    URL.revokeObjectURL(url);

    // Sin marco de referencia en vivo: se asume que la tira ocupa una franja
    // vertical centrada de la foto, muestreando 4 bandas horizontales.
    const w = canvas.width, h = canvas.height;
    const bandX = w * 0.5 - (w*0.14)/2, bandW = w*0.14;
    const tops = [0.22, 0.41, 0.60, 0.79];
    const samples = tops.map(t=> sampleRegion(ctx, bandX, h*t - (h*0.06)/2, bandW, h*0.06));
    runScanAnimation(samples);
  };
  img.src = url;
}

function sampleRegion(ctx, x, y, w, h){
  x = Math.max(0, Math.round(x)); y = Math.max(0, Math.round(y));
  w = Math.max(1, Math.round(w)); h = Math.max(1, Math.round(h));
  const maxW = ctx.canvas.width - x, maxH = ctx.canvas.height - y;
  w = Math.min(w, maxW); h = Math.min(h, maxH);
  const data = ctx.getImageData(x, y, w, h).data;
  let r=0,g=0,b=0,n=0;
  for (let i=0; i<data.length; i+=4){ r+=data[i]; g+=data[i+1]; b+=data[i+2]; n++; }
  return n ? [r/n, g/n, b/n] : [255,255,255];
}

async function runScanAnimation(samples){
  const btn = document.getElementById('scanBtn');
  const wrap = document.getElementById('progressWrap');
  const fill = document.getElementById('progressFill');
  const label = document.getElementById('progressLabel');
  const scanline = document.getElementById('scanline');
  const uploadBtn = document.getElementById('uploadBtn');

  btn.disabled = true; if(uploadBtn) uploadBtn.disabled = true;
  btn.innerHTML = 'Analizando…';
  wrap.classList.add('show');
  scanline.classList.add('show');
  requestAnimationFrame(()=>{ fill.style.width = '100%'; });

  const posPromise = getPosition(5000);

  await wait(900); label.textContent = 'Decodificando color de reactivos…';
  await wait(800); label.textContent = 'Comparando con tabla de referencia…';

  const pos = await posPromise;
  let placeName = null;
  if (pos) placeName = await reverseGeocode(pos.lat, pos.lng);

  const record = buildRecord(samples, pos, placeName);
  addScan(record);

  await wait(400);
  render('resultado');
}
function wait(ms){ return new Promise(res=>setTimeout(res, ms)); }

function buildRecord(samples, pos, placeName){
  const phVal = clamp(interpolate(samples[0], CAL.ph), 3, 10);
  const cloroVal = clamp(interpolate(samples[1], CAL.cloro), 0, 5);
  const alcVal = clamp(interpolate(samples[2], CAL.alcalinidad), 0, 300);
  const durVal = clamp(interpolate(samples[3], CAL.dureza), 0, 500);

  const ph = { value: phVal, ...statusPH(phVal) };
  const cloro = { value: cloroVal, ...statusCloro(cloroVal) };
  const alcalinidad = { value: alcVal, ...statusAlcalinidad(alcVal) };
  const dureza = { value: durVal, ...statusDureza(durVal) };

  const worst = [ph, cloro, alcalinidad, dureza].reduce((a,b)=> STATUS_RANK[b.status] > STATUS_RANK[a.status] ? b : a);

  return {
    id: Date.now(),
    timestamp: new Date().toISOString(),
    place: placeName,
    coords: pos,
    ph, cloro, alcalinidad, dureza,
    overall: worst.status
  };
}
function clamp(v,min,max){ return Math.max(min, Math.min(max, v)); }

/* =========================================================
   RESULTADO
   ========================================================= */
function initResultado(){
  const list = loadScans();
  const body = document.getElementById('resultadoBody');
  if (!list.length){
    body.innerHTML = `<div class="app-top-space"></div><div class="res-empty">Aún no has escaneado ninguna tira.<br>Ve a la pestaña <strong>Captura</strong> para tomar tu primera muestra.</div>`;
    return;
  }
  const r = list[0];
  const dt = new Date(r.timestamp);
  const dateLabel = dt.toLocaleDateString('es-EC', {day:'2-digit', month:'short'}) + ' · ' + dt.toLocaleTimeString('es-EC', {hour:'2-digit', minute:'2-digit'});

  const banners = {
    good: { grad:'linear-gradient(135deg, var(--good), #1f5f47)', tag:'Veredicto', title:'Agua apta para consumo', text:'Los parámetros medidos están dentro de rangos seguros. Continúa el monitoreo periódico.' },
    amber:{ grad:'linear-gradient(135deg, var(--amber), #b97a26)', tag:'Veredicto', title:'Precaución — revisar antes de consumir', text:'Uno o más parámetros están fuera del rango ideal. Se recomienda una segunda verificación.' },
    danger:{ grad:'linear-gradient(135deg, var(--danger), #7c2c14)', tag:'Veredicto', title:'Riesgo — no se recomienda consumir sin tratar', text:'El cloro residual medido no alcanza para neutralizar bacterias como E. coli.' }
  };
  const b = banners[r.overall];

  let extra = '';
  if (r.overall === 'danger'){
    extra = `
      <div class="bact-banner">${bacteriaSvg()}<div><h4>Riesgo: Escherichia coli</h4><p>Un cloro residual bajo no logra eliminar bacterias como E. coli, comunes en fuentes contaminadas por heces de animales o aguas residuales.</p></div></div>
      <div class="section-label">Recomendación inmediata</div>
      <div class="boil-card">${boilSvg()}<div class="boil-text"><div class="boil-tag">Acción prioritaria</div><h4>Hierve el agua 1 minuto</h4><p>Deja hervir a borbotón antes de beber o cocinar, mientras se corrige el nivel de cloro en la fuente.</p></div></div>
      <div class="section-label">Posibles causas de contaminación</div>
      <div class="cause-row">
        <div class="cause-chip">${causeIcon('agro')}<h5>Agricultura</h5><p>Químicos y pesticidas cerca de la fuente</p></div>
        <div class="cause-chip">${causeIcon('livestock')}<h5>Ganadería</h5><p>Desechos animales sin tratamiento</p></div>
        <div class="cause-chip">${causeIcon('sewage')}<h5>Aguas residuales</h5><p>Descargas domésticas sin depurar</p></div>
      </div>`;
  } else if (r.overall === 'good'){
    extra = `<div class="boil-card good">${boilSvg()}<div class="boil-text"><div class="boil-tag">Estado</div><h4>Sin acciones urgentes</h4><p>Repite el monitoreo cada mes o tras lluvias fuertes, que pueden alterar la fuente.</p></div></div>`;
  } else {
    extra = `<div class="boil-card">${boilSvg()}<div class="boil-text"><div class="boil-tag">Sugerencia</div><h4>Verifica de nuevo en unos días</h4><p>Repite la prueba y, si persiste, consulta con la Junta de Agua Potable de tu sector.</p></div></div>`;
  }

  body.innerHTML = `
    <div class="section-label" style="padding-top:16px;">${dateLabel}${r.place ? ' · '+r.place : ''}</div>
    <div class="res-banner" style="background:${b.grad};">
      <div class="tag">${b.tag}</div><h3>${b.title}</h3><p>${b.text}</p>
    </div>
    ${extra}
    <div class="section-label">Parámetros medidos</div>
    <div class="param-list">
      ${paramRow('pH', r.ph.value.toFixed(1), pct(r.ph.value,3,10), STATUS_COLOR[r.ph.status], r.ph.text)}
      ${paramRow('Cloro residual', r.cloro.value.toFixed(2)+' mg/L', pct(r.cloro.value,0,3), STATUS_COLOR[r.cloro.status], r.cloro.text)}
      ${paramRow('Alcalinidad', Math.round(r.alcalinidad.value)+' mg/L', pct(r.alcalinidad.value,0,240), STATUS_COLOR[r.alcalinidad.status], r.alcalinidad.text)}
      ${paramRow('Dureza', Math.round(r.dureza.value)+' mg/L', pct(r.dureza.value,0,400), STATUS_COLOR[r.dureza.status], r.dureza.text)}
    </div>
  `;
}
function pct(v,min,max){ return Math.round(clamp((v-min)/(max-min)*100, 4, 100)); }

/* =========================================================
   ALERTAS
   ========================================================= */
function initAlertas(){
  const list = loadScans().filter(r => r.overall !== 'good');
  const body = document.getElementById('alertasBody');
  if (!list.length){
    body.innerHTML = `<div class="res-empty">No hay alertas activas.<br>Tus muestras recientes están dentro de rangos seguros.</div>`;
    return;
  }
  body.innerHTML = list.map(r=>{
    const dt = new Date(r.timestamp);
    const dateLabel = dt.toLocaleDateString('es-EC', {day:'2-digit', month:'short'}) + ' · ' + dt.toLocaleTimeString('es-EC', {hour:'2-digit', minute:'2-digit'});
    const worstParam = [ ['pH', r.ph], ['Cloro residual', r.cloro], ['Alcalinidad', r.alcalinidad], ['Dureza', r.dureza] ]
      .reduce((a,b)=> STATUS_RANK[b[1].status] > STATUS_RANK[a[1].status] ? b : a);
    const title = r.overall === 'danger' ? 'Posible presencia de E. coli' : `Revisar ${worstParam[0].toLowerCase()}`;
    return alertRow(STATUS_COLOR[r.overall], title, `${dateLabel}${r.place ? ' · '+r.place : ''} — ${worstParam[1].text}`);
  }).join('');
}

/* =========================================================
   MAPA — Leaflet real + geolocalización
   ========================================================= */
async function initMapa(){
  const el = document.getElementById('leafletMap');
  const list = loadScans();

  leafletMap = L.map(el, { zoomControl:true }).setView([DEFAULT_CENTER.lat, DEFAULT_CENTER.lng], 13);
  L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
    maxZoom: 19,
    attribution: '&copy; OpenStreetMap'
  }).addTo(leafletMap);

  const colorFor = { good:'#2F8F6E', amber:'#D69A3C', danger:'#B5451F' };
  const pointsWithCoords = list.filter(r=>r.coords);

  pointsWithCoords.forEach(r=>{
    const dt = new Date(r.timestamp);
    const marker = L.circleMarker([r.coords.lat, r.coords.lng], {
      radius: 9, color:'#fff', weight:2, fillColor: colorFor[r.overall], fillOpacity:0.95
    }).addTo(leafletMap);
    marker.bindPopup(`<strong>${r.place || 'Muestra registrada'}</strong><br>${dt.toLocaleString('es-EC')}<br>pH ${r.ph.value.toFixed(1)} · Cloro ${r.cloro.value.toFixed(2)} mg/L`);
  });

  if (pointsWithCoords.length){
    const bounds = L.latLngBounds(pointsWithCoords.map(r=>[r.coords.lat, r.coords.lng]));
    leafletMap.fitBounds(bounds.pad(0.3));
  }

  document.getElementById('locateBtn').onclick = async () => {
    const pos = await getPosition(6000);
    if (pos) leafletMap.setView([pos.lat, pos.lng], 15);
    else alert('No se pudo obtener tu ubicación. Revisa los permisos de ubicación del navegador.');
  };

  // Asegura el layout correcto tras insertar el contenedor en el DOM
  setTimeout(()=> leafletMap.invalidateSize(), 150);
}

/* =========================================================
   HISTORIAL
   ========================================================= */
function initHistorial(){
  const list = loadScans();
  const body = document.getElementById('historialBody');
  if (!list.length){
    body.innerHTML = `<div class="hist-empty">Aún no hay muestras registradas.<br>Cada escaneo que hagas quedará guardado aquí, en este dispositivo.</div>`;
    return;
  }
  body.innerHTML = list.map(r=>{
    const dt = new Date(r.timestamp);
    const dateLabel = dt.toLocaleDateString('es-EC', {day:'2-digit', month:'short'}) + ' · ' + dt.toLocaleTimeString('es-EC', {hour:'2-digit', minute:'2-digit'});
    const statusLabel = { good:'Seguro', amber:'Precaución', danger:'Riesgo' }[r.overall];
    return histRow(dateLabel, r.place || (r.coords ? `${r.coords.lat.toFixed(4)}, ${r.coords.lng.toFixed(4)}` : 'Sin ubicación'), statusLabel, STATUS_COLOR[r.overall]);
  }).join('') + `<button class="clear-btn" id="clearHistBtn">Borrar historial de este dispositivo</button>`;

  document.getElementById('clearHistBtn').onclick = () => {
    if (confirm('¿Borrar todas las muestras guardadas en este dispositivo?')){
      saveScans([]);
      initHistorial();
    }
  };
}

/* ---------- Fragmentos reutilizables ---------- */
function paramRow(name, val, pctVal, color, status){
  return `<div class="param">
    <div class="param-top"><span class="param-name">${name}</span><span class="param-val">${val}</span></div>
    <div class="param-bar"><i style="width:${pctVal}%; background:${color};"></i></div>
    <div class="param-status">${status}</div>
  </div>`;
}
function alertRow(color, title, text){
  return `<div class="alert-item"><div class="alert-dot" style="background:${color};"></div><div><h4>${title}</h4><p>${text}</p></div></div>`;
}
function histRow(date, place, status, color){
  return `<div class="hist-item"><div class="hist-left"><h4>${place}</h4><p>${date}</p></div><div class="hist-badge" style="background:${color};">${status}</div></div>`;
}
function bacteriaSvg(){
  return `<svg viewBox="0 0 60 60" fill="none">
    <rect x="14" y="18" width="32" height="24" rx="12" fill="#B5451F" opacity="0.9"/>
    <ellipse cx="30" cy="30" rx="15" ry="10.5" fill="#D9714A"/>
    <ellipse cx="24" cy="27" rx="2.6" ry="2.6" fill="#5C1E0C"/>
    <ellipse cx="35" cy="33" rx="2.2" ry="2.2" fill="#5C1E0C"/>
    <path d="M15 30 C 8 27, 5 22, 3 24" stroke="#B5451F" stroke-width="1.6" fill="none" stroke-linecap="round"/>
    <path d="M15 33 C 8 36, 4 40, 2 39" stroke="#B5451F" stroke-width="1.6" fill="none" stroke-linecap="round"/>
    <path d="M45 28 C 52 24, 56 20, 58 21" stroke="#B5451F" stroke-width="1.6" fill="none" stroke-linecap="round"/>
    <path d="M45 33 C 52 37, 55 41, 58 40" stroke="#B5451F" stroke-width="1.6" fill="none" stroke-linecap="round"/>
    <path d="M30 20 C 30 15, 27 13, 28 10" stroke="#B5451F" stroke-width="1.6" fill="none" stroke-linecap="round"/>
    <path d="M32 41 C 33 46, 30 48, 31 51" stroke="#B5451F" stroke-width="1.6" fill="none" stroke-linecap="round"/>
  </svg>`;
}
function boilSvg(){
  return `<svg class="boil-icon" viewBox="0 0 60 60" fill="none">
    <path d="M22 20 C 20 16, 24 13, 22 8" stroke="#9FE3D4" stroke-width="2.4" fill="none" stroke-linecap="round"/>
    <path d="M30 20 C 28 16, 32 13, 30 8" stroke="#9FE3D4" stroke-width="2.4" fill="none" stroke-linecap="round"/>
    <path d="M38 20 C 36 16, 40 13, 38 8" stroke="#9FE3D4" stroke-width="2.4" fill="none" stroke-linecap="round"/>
    <path d="M12 26 h36 l-3 20 a4 4 0 01-4 3.4H19a4 4 0 01-4-3.4z" fill="#0E3A3F" stroke="#3FA796" stroke-width="1.6"/>
    <rect x="10" y="23" width="40" height="5" rx="2.5" fill="#155C61"/>
    <path d="M50 27 h5 a4 4 0 014 4v2a4 4 0 01-4 4h-5" stroke="#3FA796" stroke-width="2" fill="none"/>
  </svg>`;
}
function causeIcon(type){
  if (type==='agro'){
    return `<svg viewBox="0 0 44 44" fill="none">
      <path d="M6 34h32" stroke="#8a7f6f" stroke-width="1.6" stroke-linecap="round"/>
      <path d="M10 34 V22 M18 34 V18 M26 34 V22 M34 34 V18" stroke="#2F8F6E" stroke-width="2.6" stroke-linecap="round"/>
      <circle cx="10" cy="18" r="3" fill="#3FA796"/><circle cx="18" cy="14" r="3" fill="#3FA796"/>
      <circle cx="26" cy="18" r="3" fill="#3FA796"/><circle cx="34" cy="14" r="3" fill="#3FA796"/>
      <path d="M22 34c3-4 3-8 0-11" stroke="#C1622E" stroke-width="1.6" fill="none" stroke-linecap="round"/>
    </svg>`;
  }
  if (type==='livestock'){
    return `<svg viewBox="0 0 44 44" fill="none">
      <ellipse cx="22" cy="24" rx="13" ry="8.5" fill="#D8B98A"/>
      <circle cx="10" cy="19" r="6" fill="#D8B98A"/>
      <circle cx="7.5" cy="16.5" r="1.4" fill="#5A4630"/>
      <path d="M4 14 l2 3M6 12 l1.6 3.4" stroke="#5A4630" stroke-width="1.4" stroke-linecap="round"/>
      <rect x="10" y="14" width="5" height="3" rx="1" fill="#B5451F" opacity="0.7"/>
      <path d="M12 33 v4M20 33 v4M28 33 v4" stroke="#8a7f6f" stroke-width="2" stroke-linecap="round"/>
      <path d="M6 36c8 3 24 3 32-1" stroke="#C1622E" stroke-width="1.6" fill="none" stroke-linecap="round" opacity="0.7"/>
    </svg>`;
  }
  return `<svg viewBox="0 0 44 44" fill="none">
    <rect x="8" y="10" width="8" height="24" rx="2" fill="#8a7f6f"/>
    <path d="M16 16 h14" stroke="#8a7f6f" stroke-width="5" stroke-linecap="round"/>
    <path d="M30 16 v14" stroke="#8a7f6f" stroke-width="5" stroke-linecap="round"/>
    <path d="M8 34 q10 6 22 2" stroke="#B5451F" stroke-width="2.2" fill="none" stroke-linecap="round" opacity="0.75"/>
    <path d="M6 38 q12 5 24 1" stroke="#C1622E" stroke-width="2" fill="none" stroke-linecap="round" opacity="0.5"/>
  </svg>`;
}

/* ---------- Arranque ---------- */
render('captura');
