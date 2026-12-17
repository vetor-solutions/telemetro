import { distancia, rumo, destino, angDiff, normDeg, desvioLateral, erroDistanciaMapa,
  suavizarRumo, formatarDist, formatarErro, cardeal } from './geo.js';

const $ = id => document.getElementById(id);
const ERRO_CAL = 4, ERRO_SEM_CAL = 20, ALCANCE = 2000, MARCAS = [100, 250, 500, 1000, 1500];
const CENTRO_PADRAO = [-21.6947, -45.2553]; // Três Corações

const est = {
  gps: null,                       // {lat, lon, acc}
  fixa: JSON.parse(localStorage.getItem('posFixa') || 'null'),
  cal: JSON.parse(localStorage.getItem('calibracao') || 'null'),
  bruto: null,                     // rumo da bússola, suavizado
  temSensor: false,
  travado: false, rumoTravado: null,
  modo: 'normal',                  // normal | posicao | cal1 | cal2
  brutoMarcado: null,
  alvo: null,
  inclinacao: null,
};

/* ---------- posição e rumo ---------- */
function posicao() {
  if (est.fixa) return { lat: est.fixa.lat, lon: est.fixa.lon, erro: 3, fonte: 'fixa' };
  if (est.gps) return { lat: est.gps.lat, lon: est.gps.lon, erro: est.gps.acc, fonte: 'gps' };
  return null;
}
function calValida() {
  const p = posicao();
  if (!est.cal) return false;
  if (!p) return true;
  return distancia(p.lat, p.lon, est.cal.lat, est.cal.lon) < 500;
}
function rumoAtual() {
  if (est.travado) return est.rumoTravado;
  if (est.bruto == null) return null;
  return normDeg(est.bruto + (calValida() ? est.cal.offset : 0));
}
const erroRumo = () => (calValida() ? ERRO_CAL : ERRO_SEM_CAL);

/* ---------- sensores ---------- */
function rumoCameraPorMatriz(a, b, g) {
  // direção para onde aponta a traseira do aparelho (câmera), projetada no plano horizontal
  const r = Math.PI / 180, x = b * r, y = g * r, z = a * r;
  const cX = Math.cos(x), cY = Math.cos(y), cZ = Math.cos(z), sX = Math.sin(x), sY = Math.sin(y), sZ = Math.sin(z);
  const vx = -cZ * sY - sZ * sX * cY, vy = -sZ * sY + cZ * sX * cY;
  return normDeg(Math.atan2(vx, vy) * 180 / Math.PI);
}
function aoOrientar(e) {
  let h = null;
  if (typeof e.webkitCompassHeading === 'number' && e.webkitCompassHeading >= 0) h = e.webkitCompassHeading; // iPhone
  else if (e.absolute && e.alpha != null) h = rumoCameraPorMatriz(e.alpha, e.beta, e.gamma);           // Android
  if (e.beta != null) est.inclinacao = e.beta - 90;
  if (h == null) return;
  est.temSensor = true;
  est.bruto = suavizarRumo(est.bruto, h, 0.15);
  agendar();
}
async function pedirSensores() {
  try {
    if (typeof DeviceOrientationEvent !== 'undefined' && typeof DeviceOrientationEvent.requestPermission === 'function') {
      const r = await DeviceOrientationEvent.requestPermission();
      if (r !== 'granted') throw new Error('negado');
    }
    window.addEventListener('deviceorientationabsolute', aoOrientar, true);
    window.addEventListener('deviceorientation', aoOrientar, true);
  } catch {
    aviso('Sem acesso à bússola. No iPhone: Ajustes › Safari › Movimento e Orientação. Dá para usar o mapa mesmo assim.');
  }
}
async function ligarCamera() {
  const msg = $('camMsg');
  try {
    const s = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 } }, audio: false });
    $('video').srcObject = s;
  } catch {
    msg.style.display = 'flex';
    msg.textContent = 'Câmera indisponível. Libere em Ajustes › Safari › Câmera. O mapa funciona sem ela.';
  }
}
function ligarGPS() {
  if (!navigator.geolocation) return;
  navigator.geolocation.watchPosition(p => {
    const primeira = !est.gps;
    est.gps = { lat: p.coords.latitude, lon: p.coords.longitude, acc: p.coords.accuracy };
    if (primeira && !est.fixa) mapa.setView([est.gps.lat, est.gps.lon], 15);
    agendar();
  }, () => { if (!est.fixa) aviso('Sem localização. Toque em "Minha posição" e marque no mapa onde você está.'); },
  { enableHighAccuracy: true, maximumAge: 5000 });
}

/* ---------- mapa ---------- */
const sat = L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
  { maxZoom: 19, maxNativeZoom: 18, attribution: 'Imagens © Esri, Maxar, Earthstar' });
const rotulos = L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}',
  { maxZoom: 19, maxNativeZoom: 18 });
const ruas = L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '© OpenStreetMap' });
const ini = est.fixa ? [est.fixa.lat, est.fixa.lon] : CENTRO_PADRAO;
const mapa = L.map('mapa', { zoomControl: false, keyboard: false, layers: [sat, rotulos] }).setView(ini, 15);
L.control.layers({ 'Satélite': L.layerGroup([sat, rotulos]), 'Ruas': ruas }, null, { position: 'topright' }).addTo(mapa);
L.control.scale({ imperial: false, position: 'bottomleft' }).addTo(mapa);

const camadas = {
  cone: L.polygon([], { color: '#ffb020', weight: 0, fillOpacity: 0.16, interactive: false }).addTo(mapa),
  linha: L.polyline([], { color: '#ffb020', weight: 3, interactive: false }).addTo(mapa),
  precisao: L.circle(ini, { radius: 0, color: '#4da3ff', weight: 1, fillOpacity: 0.1, interactive: false }).addTo(mapa),
  eu: L.circleMarker(ini, { radius: 7, color: '#fff', weight: 2, fillColor: '#4da3ff', fillOpacity: 1, interactive: false }).addTo(mapa),
  alvoLinha: L.polyline([], { color: '#fff', weight: 2, dashArray: '6 6', interactive: false }).addTo(mapa),
  alvo: L.circleMarker([0, 0], { radius: 8, color: '#000', weight: 2, fillColor: '#3ddc84', fillOpacity: 1, interactive: false }),
  marcas: MARCAS.map(m => L.marker([0, 0], { interactive: false,
    icon: L.divIcon({ className: '', html: `<span class="marca">${m >= 1000 ? (m / 1000).toLocaleString('pt-BR') + ' km' : m + ' m'}</span>`, iconSize: [0, 0] }) })),
};

mapa.on('click', e => {
  const { lat, lng } = e.latlng;
  if (est.modo === 'posicao') {
    est.fixa = { lat, lon: lng };
    localStorage.setItem('posFixa', JSON.stringify(est.fixa));
    sairModo(); aviso('Posição fixada aqui. Agora faça a calibração da bússola.', 4000);
  } else if (est.modo === 'cal2') {
    const p = posicao();
    if (!p) return aviso('Marque sua posição primeiro.');
    if (distancia(p.lat, p.lon, lat, lng) < 50) return aviso('Escolha um ponto mais longe (mais de 50 m).', 3000);
    const real = rumo(p.lat, p.lon, lat, lng);
    est.cal = { offset: angDiff(est.brutoMarcado, real), lat: p.lat, lon: p.lon, data: Date.now() };
    localStorage.setItem('calibracao', JSON.stringify(est.cal));
    est.travado = false;
    sairModo();
    const o = Math.round(est.cal.offset);
    aviso(`Bússola calibrada (correção de ${o > 0 ? '+' : ''}${o}°).`, 4000);
  } else if (est.modo === 'normal') {
    est.alvo = { lat, lon: lng };
  }
  agendar();
});

/* ---------- desenho ---------- */
let pendente = false;
function agendar() { if (!pendente) { pendente = true; requestAnimationFrame(desenhar); } }
function desenhar() {
  pendente = false;
  const p = posicao(), h = rumoAtual();
  // HUD
  $('rumoTxt').textContent = h == null ? (est.temSensor ? 'Rumo —' : 'Sem bússola') : `Rumo ${String(Math.round(h)).padStart(3, '0')}° ${cardeal(h)}`;
  $('calTxt').textContent = calValida() ? '✓ calibrado' : 'não calibrado';
  $('calTxt').style.color = calValida() ? 'var(--ok)' : 'var(--ac)';
  $('incTxt').textContent = est.inclinacao == null ? '' : `${est.inclinacao >= 0 ? '+' : '−'}${Math.abs(est.inclinacao).toFixed(1).replace('.', ',')}°`;
  $('trava').style.display = est.travado ? 'block' : 'none';
  $('btTravar').classList.toggle('on', est.travado);
  $('btTravar').textContent = est.travado ? 'Destravar' : 'Travar mira';
  $('btPosicao').textContent = est.fixa ? 'Posição ✓' : 'Minha posição';
  if (!p) return;
  const ll = [p.lat, p.lon];
  camadas.eu.setLatLng(ll);
  camadas.precisao.setLatLng(ll).setRadius(p.erro);
  // linha de visada
  if (h != null) {
    camadas.linha.setLatLngs([ll, destino(p.lat, p.lon, h, ALCANCE)]);
    const e = erroRumo(), arco = [];
    for (let a = -e; a <= e + 0.01; a += e / 8) arco.push(destino(p.lat, p.lon, h + a, ALCANCE));
    camadas.cone.setLatLngs([ll, ...arco]);
    MARCAS.forEach((m, i) => camadas.marcas[i].setLatLng(destino(p.lat, p.lon, h, m)).addTo(mapa));
  }
  // alvo
  if (est.alvo) {
    const d = distancia(p.lat, p.lon, est.alvo.lat, est.alvo.lon);
    const err = erroDistanciaMapa({ erroPosicao: p.erro, lat: p.lat, zoom: mapa.getZoom() });
    const r = rumo(p.lat, p.lon, est.alvo.lat, est.alvo.lon);
    camadas.alvo.setLatLng([est.alvo.lat, est.alvo.lon]).addTo(mapa);
    camadas.alvoLinha.setLatLngs([ll, [est.alvo.lat, est.alvo.lon]]);
    $('dist').className = ''; $('dist').textContent = formatarDist(d, err);
    $('erro').textContent = formatarErro(err);
    let det = `Rumo ${String(Math.round(r)).padStart(3, '0')}° · posição ${p.fonte === 'fixa' ? 'fixada' : `GPS ±${Math.round(p.erro)} m`}`;
    if (h != null) {
      const lat = desvioLateral(d, r, h), fora = Math.abs(angDiff(h, r)) > erroRumo();
      det += ` · ${Math.round(Math.abs(lat))} m à ${lat > 0 ? 'direita' : 'esquerda'} da mira${fora ? ' (fora da faixa)' : ''}`;
    }
    if (mapa.getZoom() < 17) det += ' · aproxime o mapa para tocar com mais precisão';
    $('det').textContent = det;
  }
}

/* ---------- modos e botões ---------- */
let tAviso;
function aviso(txt, ms = 5000) {
  if (est.modo !== 'normal') return;
  const f = $('faixa'); clearTimeout(tAviso);
  f.innerHTML = ''; f.textContent = txt; f.style.display = 'block';
  tAviso = setTimeout(() => { if (est.modo === 'normal') f.style.display = 'none'; }, ms);
}
function faixa(txt, botoes) {
  const f = $('faixa'); clearTimeout(tAviso);
  f.innerHTML = `<div>${txt}</div><div class="bts"></div>`;
  for (const [rot, fn, pri] of botoes) {
    const b = document.createElement('button'); b.textContent = rot; if (pri) b.className = 'pri';
    b.onclick = fn; f.querySelector('.bts').append(b);
  }
  f.style.display = 'block';
}
function sairModo() { est.modo = 'normal'; $('faixa').style.display = 'none'; agendar(); }

$('btTravar').onclick = () => {
  if (rumoAtual() == null && !est.travado) return aviso('Sem bússola para travar.');
  est.travado = !est.travado; est.rumoTravado = est.travado ? rumoAtual() : null; agendar();
};
$('btPosicao').onclick = () => {
  est.modo = 'posicao';
  faixa('Toque no mapa <b>exatamente onde você está</b> (a sua janela). Aproxime bem o mapa antes.', [
    ...(est.fixa ? [['Usar GPS', () => { est.fixa = null; localStorage.removeItem('posFixa'); sairModo(); }]] : []),
    ['Cancelar', sairModo]]);
};
$('btCalibrar').onclick = () => {
  if (!posicao()) return aviso('Marque sua posição primeiro (botão "Minha posição").');
  if (est.bruto == null) return aviso('A bússola ainda não respondeu. Mexa o celular em forma de 8 e tente de novo.');
  est.modo = 'cal1'; est.travado = false;
  faixa('<b>1.</b> Mire o centro da câmera num ponto que você reconheça no mapa (torre, igreja, quina de prédio), longe de você.', [
    ['Marcar mira', () => {
      est.brutoMarcado = est.bruto; est.modo = 'cal2';
      est.travado = true; est.rumoTravado = normDeg(est.bruto + (calValida() ? est.cal.offset : 0));
      faixa('<b>2.</b> Agora toque <b>esse mesmo ponto</b> no mapa.', [['Cancelar', () => { est.travado = false; sairModo(); }]]);
      agendar();
    }, true],
    ...(est.cal ? [['Apagar', () => { est.cal = null; localStorage.removeItem('calibracao'); sairModo(); }]] : []),
    ['Cancelar', sairModo]]);
};
$('ajuda').onclick = $('btLerAntes').onclick = () => { $('comoFunciona').style.display = 'block'; };
$('btFecharAjuda').onclick = () => { $('comoFunciona').style.display = 'none'; };

$('btComecar').onclick = async () => {
  const sens = pedirSensores();          // precisa ser o primeiro passo do toque (iPhone)
  $('inicio').style.display = 'none';
  await sens;
  ligarCamera(); ligarGPS();
  try { await navigator.wakeLock?.request('screen'); } catch {}
  mapa.invalidateSize();
  setTimeout(() => { if (!est.temSensor) { agendar(); } }, 3000);
  agendar();
};

// teste no computador: setas giram a mira quando não há bússola
window.addEventListener('keydown', e => {
  if (est.temSensor || !['ArrowLeft', 'ArrowRight'].includes(e.key)) return;
  est.bruto = normDeg((est.bruto ?? 0) + (e.key === 'ArrowRight' ? 2 : -2)); agendar();
});

if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
agendar();
