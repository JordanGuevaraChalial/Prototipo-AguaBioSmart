/* =========================================================
   AguaBioSmart — Prototipo funcional (datos simulados)
   Todo el "análisis" ocurre en el navegador, sin backend.
   ========================================================= */

// ---------- Estado en memoria (sin localStorage) ----------
const state = {
  samples: [],     // historial de muestras analizadas
  current: null,   // última muestra analizada
  map: null,
  markersLayer: null
};

// Coordenadas aproximadas de la parroquia Luz de América (Sto. Domingo Tsáchilas)
// Uso demostrativo: cada muestra se ubica con un pequeño desplazamiento aleatorio.
const BASE_COORDS = { lat: -0.283, lng: -79.317 };

// ---------- Rangos de referencia (simplificados, fines académicos) ----------
const RANGES = {
  ph: { min: 6.0, max: 9.0, goodMin: 6.5, goodMax: 8.5, unit: '', label: 'pH' },
  cloro: { min: 0, max: 3.0, goodMin: 0.2, goodMax: 1.0, unit: 'mg/L', label: 'Cloro libre' },
  alcalinidad: { min: 0, max: 250, goodMin: 30, goodMax: 150, unit: 'mg/L CaCO₃', label: 'Alcalinidad' },
  dureza: { min: 0, max: 400, goodMin: 0, goodMax: 150, unit: 'mg/L CaCO₃', label: 'Dureza' }
};

const RECOMMENDATIONS = {
  good: 'Los parámetros analizados se encuentran dentro de rangos aceptables. Se recomienda repetir el monitoreo de forma periódica, especialmente después de lluvias fuertes.',
  warn: 'Se detectaron valores fuera del rango óptimo. Se recomienda hervir el agua antes de consumirla y repetir la prueba en 48 horas para confirmar la tendencia.',
  bad: 'Riesgo alto detectado. No se recomienda el consumo directo del agua. Hierva el agua al menos 1 minuto o utilice un método de desinfección adicional, y reporte el resultado a la junta de agua de su sector.'
};

// ---------- Utilidades ----------
function rand(min, max){ return Math.random() * (max - min) + min; }

function classify(param, value){
  const r = RANGES[param];
  if (value >= r.goodMin && value <= r.goodMax) return 'good';
  const spread = (r.max - r.min) * 0.15;
  if (value < r.goodMin - spread || value > r.goodMax + spread) return 'bad';
  return 'warn';
}

function overallRisk(classes){
  if (classes.includes('bad')) return 'bad';
  if (classes.includes('warn')) return 'warn';
  return 'good';
}

function riskCopy(risk){
  return { good: 'Calidad buena', warn: 'Calidad moderada', bad: 'Riesgo alto' }[risk];
}

// ---------- Simulación del análisis colorimétrico ----------
function simulateAnalysis(location){
  // Genera valores plausibles, con tendencia ocasional a rangos de riesgo
  // para que el prototipo muestre variedad de escenarios.
  const skew = Math.random(); // 0-1, controla qué tan "problemática" es la muestra

  const ph = rand(6.0 - skew * 0.6, 9.0 + skew * 0.4);
  const cloro = skew > 0.55 ? rand(0, 0.15) : rand(0.15, 1.4);
  const alcalinidad = rand(20 - skew * 15, 160 + skew * 60);
  const dureza = rand(40, 150 + skew * 250);

  const values = { ph, cloro, alcalinidad, dureza };
  const classes = {};
  Object.keys(values).forEach(k => { classes[k] = classify(k, values[k]); });

  const risk = overallRisk(Object.values(classes));

  return {
    id: 'M' + Date.now(),
    location: location || 'Ubicación no especificada',
    date: new Date(),
    coords: {
      lat: BASE_COORDS.lat + rand(-0.01, 0.01),
      lng: BASE_COORDS.lng + rand(-0.01, 0.01)
    },
    values,
    classes,
    risk
  };
}

// ---------- Navegación entre pantallas ----------
function showScreen(name){
  document.querySelectorAll('.screen').forEach(s => {
    s.hidden = s.dataset.screen !== name;
  });
  document.querySelectorAll('.nav-btn').forEach(b => {
    b.classList.toggle('is-active', b.dataset.nav === name);
  });
  if (name === 'mapa') initMapIfNeeded();
}

document.querySelectorAll('.nav-btn').forEach(btn => {
  btn.addEventListener('click', () => showScreen(btn.dataset.nav));
});

// ---------- Captura ----------
const photoInput = document.getElementById('photo-input');
const previewImg = document.getElementById('preview-img');
const idleStrip = document.getElementById('idle-strip');
const fileBtnLabel = document.getElementById('file-btn-label');
const analyzeBtn = document.getElementById('analyze-btn');
const locationInput = document.getElementById('location-input');

photoInput.addEventListener('change', () => {
  const file = photoInput.files[0];
  if (!file) return;
  const url = URL.createObjectURL(file);
  previewImg.src = url;
  previewImg.hidden = false;
  idleStrip.style.display = 'none';
  fileBtnLabel.textContent = file.name.length > 24 ? file.name.slice(0, 24) + '…' : file.name;
});

analyzeBtn.addEventListener('click', () => {
  analyzeBtn.disabled = true;
  analyzeBtn.textContent = 'Analizando muestra…';

  setTimeout(() => {
    const sample = simulateAnalysis(locationInput.value.trim());
    state.samples.unshift(sample);
    state.current = sample;

    renderResult(sample);
    renderHistory();
    if (state.map) renderMapMarkers();

    analyzeBtn.disabled = false;
    analyzeBtn.textContent = 'Analizar muestra';
    showScreen('resultados');

    // reset de la tarjeta de captura para la próxima muestra
    previewImg.hidden = true;
    idleStrip.style.display = 'flex';
    fileBtnLabel.textContent = 'Subir foto de la tira';
    photoInput.value = '';
  }, 1100);
});

// ---------- Resultados ----------
function renderResult(sample){
  document.getElementById('result-empty').hidden = true;
  const content = document.getElementById('result-content');
  content.hidden = false;

  const banner = document.getElementById('risk-banner');
  banner.className = 'risk-banner risk--' + sample.risk;
  document.getElementById('risk-label').textContent = riskCopy(sample.risk);
  document.getElementById('risk-meta').textContent =
    sample.location + ' · ' + formatDate(sample.date);

  // strip visual
  document.querySelectorAll('#result-strip .strip-pad').forEach(pad => {
    const p = pad.dataset.param;
    pad.className = 'strip-pad is-' + sample.classes[p];
  });

  // readouts
  const grid = document.getElementById('readout-grid');
  grid.innerHTML = '';
  Object.keys(RANGES).forEach(key => {
    const r = RANGES[key];
    const val = sample.values[key];
    const cls = sample.classes[key];
    const item = document.createElement('div');
    item.className = 'readout-item';
    item.innerHTML = `
      <p class="readout-item__label">${r.label}</p>
      <p class="readout-item__value">${val.toFixed(key === 'ph' ? 2 : 1)} <small>${r.unit}</small></p>
      <span class="readout-item__tag ${cls}">${cls === 'good' ? 'ÓPTIMO' : cls === 'warn' ? 'ATENCIÓN' : 'RIESGO'}</span>
    `;
    grid.appendChild(item);
  });

  document.getElementById('alert-title').textContent =
    sample.risk === 'good' ? 'Todo en orden' : sample.risk === 'warn' ? 'Recomendación preventiva' : 'Alerta sanitaria';
  document.getElementById('alert-body').textContent = RECOMMENDATIONS[sample.risk];
}

document.getElementById('goto-history-btn').addEventListener('click', () => showScreen('historial'));

// ---------- Historial ----------
function renderHistory(){
  const list = document.getElementById('history-list');
  const empty = document.getElementById('history-empty');
  list.innerHTML = '';

  if (state.samples.length === 0){
    empty.hidden = false;
    return;
  }
  empty.hidden = true;

  state.samples.forEach(sample => {
    const li = document.createElement('li');
    li.className = 'history-card';
    li.innerHTML = `
      <div class="history-card__strip">
        ${Object.keys(RANGES).map(k => `<span class="mini-pad" style="background:${padColor(sample.classes[k])}"></span>`).join('')}
      </div>
      <div class="history-card__body">
        <p class="history-card__loc">${sample.location}</p>
        <p class="history-card__meta">${formatDate(sample.date)}</p>
      </div>
      <span class="history-card__badge ${sample.risk}">${riskCopy(sample.risk).toUpperCase()}</span>
    `;
    li.addEventListener('click', () => {
      state.current = sample;
      renderResult(sample);
      showScreen('resultados');
    });
    list.appendChild(li);
  });
}

function padColor(cls){
  return { good: '#4C8C61', warn: '#D9A441', bad: '#B4463D' }[cls];
}

function formatDate(d){
  return d.toLocaleDateString('es-EC', { day: '2-digit', month: 'short' }) + ' · ' +
         d.toLocaleTimeString('es-EC', { hour: '2-digit', minute: '2-digit' });
}

// ---------- Mapa de riesgo ----------
function initMapIfNeeded(){
  if (state.map) return;
  state.map = L.map('map', { zoomControl: true }).setView([BASE_COORDS.lat, BASE_COORDS.lng], 13);
  L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
    attribution: '&copy; OpenStreetMap',
    maxZoom: 18
  }).addTo(state.map);
  state.markersLayer = L.layerGroup().addTo(state.map);
  renderMapMarkers();
  setTimeout(() => state.map.invalidateSize(), 200);
}

function renderMapMarkers(){
  state.markersLayer.clearLayers();
  state.samples.forEach(sample => {
    const color = padColor(sample.risk);
    const marker = L.circleMarker([sample.coords.lat, sample.coords.lng], {
      radius: 9,
      fillColor: color,
      color: '#16312C',
      weight: 1.5,
      fillOpacity: 0.9
    }).bindPopup(`<strong>${sample.location}</strong><br>${riskCopy(sample.risk)}<br>${formatDate(sample.date)}`);
    marker.addTo(state.markersLayer);
  });
}

// ---------- Estado inicial ----------
showScreen('captura');
