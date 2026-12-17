import { distancia, destino, normDeg, suavizarRumo, formatarDist, formatarErro, cardeal,
  moverRegua, mediaGPS, zonaMorta } from './geo.js';
import { declinacao } from './declinacao.js';

const $ = id => document.getElementById(id);
const MARCAS = [100, 250, 500, 1000, 1500];
const AMARELO = '#ffd60a', VERDE = '#30d158', AZUL = '#0a84ff';
const SIM = new URLSearchParams(location.search).has('sim'); // teste no computador
const ler = (k, v) => { try { return JSON.parse(localStorage.getItem(k)) ?? v; } catch { return v; } };
const gravar = (k, v) => localStorage.setItem(k, JSON.stringify(v));

const est = {
  leituras: [], pos: null,
  bruto: null, exibido: null, temBussola: false,
  dist: ler('dist', 500),
  ajuste: ler('ajuste', null),   // {graus, lat, lon}
};

/* ---------- rumo ---------- */
function ajusteAqui() {
  const a = est.ajuste, p = est.pos;
  if (!a) return 0;
  if (p && distancia(p.lat, p.lon, a.lat, a.lon) > 500) return 0;
  return a.graus;
}
function rumoVerdadeiro() {
  if (est.bruto == null) return null;
  const d = est.pos ? declinacao(est.pos.lat, est.pos.lon) : 0;
  return normDeg(est.bruto + d + ajusteAqui());
}
function atualizarRumo() {
  const r = rumoVerdadeiro();
  est.exibido = r == null ? null : zonaMorta(est.exibido, r, 0.6);
  agendar();
}

/* ---------- sensores ---------- */
function rumoCameraPorMatriz(a, b, g) {
  const r = Math.PI / 180, x = b * r, y = g * r, z = a * r;
  const cX = Math.cos(x), cY = Math.cos(y), cZ = Math.cos(z), sX = Math.sin(x), sY = Math.sin(y), sZ = Math.sin(z);
  return normDeg(Math.atan2(-cZ * sY - sZ * sX * cY, -sZ * sY + cZ * sX * cY) * 180 / Math.PI);
}
function aoOrientar(e) {
  let h = null;
  if (typeof e.webkitCompassHeading === 'number' && e.webkitCompassHeading >= 0) h = e.webkitCompassHeading; // iPhone (norte magnético)
  else if (e.absolute && e.alpha != null) h = rumoCameraPorMatriz(e.alpha, e.beta, e.gamma);
  if (h == null) return;
  est.temBussola = true;
  est.bruto = suavizarRumo(est.bruto, h, 0.1);
  atualizarRumo();
}
async function pedirSensores() {
  try {
    if (typeof DeviceOrientationEvent?.requestPermission === 'function') {
      if (await DeviceOrientationEvent.requestPermission() !== 'granted') throw 0;
    }
    addEventListener('deviceorientationabsolute', aoOrientar, true);
    addEventListener('deviceorientation', aoOrientar, true);
  } catch { est.semBussola = true; agendar(); }
}
async function ligarCamera() {
  const v = $('video');
  try {
    v.srcObject = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } }, audio: false });
    v.onloadeddata = () => v.classList.add('viva');
  } catch { $('semCam').style.display = 'flex'; $('retic').style.display = 'none'; }
}
function novaLeitura(lat, lon, acc) {
  if (acc > 100) return;
  const m = mediaGPS(est.leituras);
  if (m && distancia(m.lat, m.lon, lat, lon) > Math.max(40, acc * 2)) est.leituras = [];
  est.leituras.push({ lat, lon, acc });
  if (est.leituras.length > 60) est.leituras.shift();
  const primeira = !est.pos;
  est.pos = mediaGPS(est.leituras);
  if (primeira) atualizarRumo();
  agendar();
}
function ligarGPS() {
  if (SIM) { novaLeitura(-21.6947, -45.2553, 6); return; }
  navigator.geolocation?.watchPosition(p => novaLeitura(p.coords.latitude, p.coords.longitude, p.coords.accuracy),
    () => { est.semGPS = true; agendar(); }, { enableHighAccuracy: true, maximumAge: 0 });
}

/* ---------- mapa ---------- */
const URL_SAT = 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}';
const mapa = L.map('mapa', { zoomControl: false, keyboard: false, dragging: false, touchZoom: 'center',
  scrollWheelZoom: 'center', doubleClickZoom: 'center', boxZoom: false, zoomSnap: 0.25 })
  .setView([-21.6947, -45.2553], 17);
mapa.attributionControl.setPrefix(false);
L.tileLayer(URL_SAT, { maxZoom: 20, maxNativeZoom: 18, attribution: '© Esri, Maxar' }).addTo(mapa);
const sombraLinha = L.polyline([], { color: '#000', weight: 6, opacity: 0.35, interactive: false }).addTo(mapa);
const linha = L.polyline([], { color: AMARELO, weight: 3, interactive: false }).addTo(mapa);
const eu = L.circleMarker([0, 0], { radius: 7, color: '#fff', weight: 3, fillColor: AZUL, fillOpacity: 1, interactive: false });
const ALVO_SVG = `<svg viewBox="0 0 48 48" width="48" height="48"><g fill="none" stroke-linecap="round">
  <g stroke="rgba(0,0,0,.55)" stroke-width="5"><circle cx="24" cy="24" r="11"/><path d="M24 3v10M24 35v10M3 24h10M35 24h10"/></g>
  <g stroke="${VERDE}" stroke-width="2.4"><circle cx="24" cy="24" r="11"/><path d="M24 3v10M24 35v10M3 24h10M35 24h10"/></g></g>
  <circle cx="24" cy="24" r="2.6" fill="${VERDE}"/></svg>`;
const alvo = L.marker([0, 0], { interactive: false, icon: L.divIcon({ className: '', html: ALVO_SVG, iconSize: [48, 48], iconAnchor: [24, 24] }) });
const rotulo = m => (m >= 1000 ? (m / 1000).toLocaleString('pt-BR') + ' km' : m + ' m');
const marcas = MARCAS.map(m => L.marker([0, 0], { interactive: false,
  icon: L.divIcon({ className: '', html: `<span class="marca">${rotulo(m)}</span>`, iconSize: [0, 0] }) }));

/* ---------- desenho ---------- */
let pendente = false;
function agendar() { if (!pendente) { pendente = true; requestAnimationFrame(desenhar); } }
function partes(m, erro) { // "≈ 1,24 km" → partes para a tipografia
  const t = formatarDist(m, erro).replace('≈ ', ''), i = t.lastIndexOf(' ');
  return { num: t.slice(0, i), uni: t.slice(i + 1) };
}
function desenhar() {
  pendente = false;
  const p = est.pos, h = est.exibido;
  const gps = $('gps');
  gps.className = 'capsula vidro ' + (!p ? '' : p.erro <= 15 ? 'bom' : 'medio');
  gps.querySelector('span').textContent = p ? `± ${Math.round(p.erro)} m` : est.semGPS ? 'Sem localização' : 'Procurando GPS…';
  const r = $('rumo');
  if (h != null) { r.textContent = `${cardeal(h)}  ${String(Math.round(h)).padStart(3, '0')}°`; r.classList.add('on'); }
  $('foto').disabled = !p || h == null;
  if (!p || h == null) {
    const falta = est.semBussola ? 'Libere Movimento e Orientação no Safari' : est.semGPS ? 'Libere a localização no Safari' : !p ? 'Procurando sua posição…' : 'Aguardando a bússola…';
    $('dist').innerHTML = `<span class="espera">${falta}</span>`; $('sub').textContent = '';
    return;
  }
  const ll = [p.lat, p.lon], ponto = destino(p.lat, p.lon, h, est.dist);
  const fim = destino(p.lat, p.lon, h, Math.max(2000, est.dist * 1.3));
  eu.setLatLng(ll).addTo(mapa);
  linha.setLatLngs([ll, fim]); sombraLinha.setLatLngs([ll, fim]);
  MARCAS.forEach((m, i) => {
    if (Math.abs(m - est.dist) < est.dist * 0.08) marcas[i].remove();
    else marcas[i].setLatLng(destino(p.lat, p.lon, h, m)).addTo(mapa);
  });
  alvo.setLatLng(ponto).addTo(mapa);
  mapa.setView(ponto, mapa.getZoom(), { animate: false });
  const { num, uni } = partes(est.dist, p.erro);
  $('dist').innerHTML = `<span class="aprox">≈</span><span class="num">${num}</span><span class="uni">${uni}</span>`;
  $('sub').innerHTML = `<span id="erro">${formatarErro(p.erro)}</span>`;
}

/* ---------- régua ---------- */
let xAnt = null, deslocamento = 0;
const regua = $('regua');
if (ler('reguaUsada', false)) $('dicaRegua').style.opacity = 0;
regua.addEventListener('pointerdown', e => { xAnt = e.clientX; regua.setPointerCapture(e.pointerId); $('dicaRegua').style.opacity = 0; });
regua.addEventListener('pointermove', e => {
  if (xAnt == null) return;
  const dx = e.clientX - xAnt; xAnt = e.clientX;
  est.dist = moverRegua(est.dist, -dx);         // puxar para a esquerda afasta, como uma fita métrica
  deslocamento += dx; $('riscos').style.backgroundPosition = `${deslocamento}px center, ${deslocamento}px center`;
  agendar();
});
const soltar = () => { if (xAnt != null) { gravar('dist', est.dist); gravar('reguaUsada', true); } xAnt = null; };
regua.addEventListener('pointerup', soltar); regua.addEventListener('pointercancel', soltar);

/* ---------- girar a linha ---------- */
function girar(g) {
  if (!est.pos) return;
  est.ajuste = { graus: ajusteAqui() + g, lat: est.pos.lat, lon: est.pos.lon };
  gravar('ajuste', est.ajuste);
  est.exibido = rumoVerdadeiro(); agendar();
}
$('girarE').onclick = () => girar(-0.5);
$('girarD').onclick = () => girar(0.5);

/* ---------- foto da medida ---------- */
const espera = ms => new Promise(r => setTimeout(r, ms));
const carregarImg = src => new Promise(ok => { const i = new Image(); i.crossOrigin = 'anonymous'; i.onload = () => ok(i); i.onerror = () => ok(null); i.src = src; });
const FONTE = '-apple-system, "SF Pro Display", "Segoe UI", sans-serif';
const REDONDA = 'ui-rounded, "SF Pro Rounded", -apple-system, "Segoe UI", sans-serif';
function retangulo(ctx, x, y, w, h, r) { ctx.beginPath(); ctx.roundRect ? ctx.roundRect(x, y, w, h, r) : ctx.rect(x, y, w, h); }

async function desenharMapa(ctx, x0, y0, W, H, p, h) {
  const z = Math.min(18, Math.round(mapa.getZoom()) + 1);
  const ponto = destino(p.lat, p.lon, h, est.dist);
  const c = mapa.project(ponto, z), ox = c.x - W / 2, oy = c.y - H / 2;
  ctx.save(); retangulo(ctx, x0, y0, W, H, 28); ctx.clip();
  ctx.fillStyle = '#1c1c1e'; ctx.fillRect(x0, y0, W, H);
  const tiles = [];
  for (let tx = Math.floor(ox / 256); tx <= Math.floor((ox + W) / 256); tx++)
    for (let ty = Math.floor(oy / 256); ty <= Math.floor((oy + H) / 256); ty++)
      tiles.push(carregarImg(URL_SAT.replace('{z}', z).replace('{y}', ty).replace('{x}', tx))
        .then(i => i && ctx.drawImage(i, x0 + tx * 256 - ox, y0 + ty * 256 - oy)));
  await Promise.all(tiles);
  const px = ll => { const q = mapa.project(ll, z); return [x0 + q.x - ox, y0 + q.y - oy]; };
  const [ax, ay] = px([p.lat, p.lon]), [bx, by] = px(destino(p.lat, p.lon, h, Math.max(2000, est.dist * 1.3)));
  ctx.lineCap = 'round';
  for (const [cor, lw] of [['rgba(0,0,0,.35)', 10], [AMARELO, 5]]) { ctx.strokeStyle = cor; ctx.lineWidth = lw; ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(bx, by); ctx.stroke(); }
  ctx.fillStyle = AZUL; ctx.strokeStyle = '#fff'; ctx.lineWidth = 5; ctx.beginPath(); ctx.arc(ax, ay, 13, 0, 7); ctx.fill(); ctx.stroke();
  const cx = x0 + W / 2, cy = y0 + H / 2;
  for (const [cor, lw] of [['rgba(0,0,0,.55)', 10], [VERDE, 4.5]]) {
    ctx.strokeStyle = cor; ctx.lineWidth = lw; ctx.beginPath(); ctx.arc(cx, cy, 24, 0, 7);
    for (const [a, b, c2, d] of [[0, -46, 0, -26], [0, 26, 0, 46], [-46, 0, -26, 0], [26, 0, 46, 0]]) { ctx.moveTo(cx + a, cy + b); ctx.lineTo(cx + c2, cy + d); }
    ctx.stroke();
  }
  ctx.fillStyle = 'rgba(255,255,255,.7)'; ctx.font = `22px ${FONTE}`; ctx.textAlign = 'right';
  ctx.fillText('Imagens © Esri, Maxar', x0 + W - 18, y0 + H - 16); ctx.textAlign = 'left';
  ctx.restore();
}
async function compor() {
  const p = est.pos, h = est.exibido, v = $('video'), W = 1080, M = 36;
  const temCam = v.videoWidth > 0, box = $('cam').getBoundingClientRect();
  const hCam = temCam ? Math.round(W * Math.min(1.1, box.height / box.width)) : 0;
  const hInfo = 270, hMapa = 700, hRodape = 90;
  const cv = document.createElement('canvas'); cv.width = W; cv.height = hCam + hInfo + hMapa + hRodape;
  const ctx = cv.getContext('2d');
  ctx.fillStyle = '#000'; ctx.fillRect(0, 0, W, cv.height);
  if (temCam) {
    const s = Math.max(W / v.videoWidth, hCam / v.videoHeight), sw = W / s, sh = hCam / s;
    ctx.drawImage(v, (v.videoWidth - sw) / 2, (v.videoHeight - sh) / 2, sw, sh, 0, 0, W, hCam);
    const cx = W / 2, cy = hCam / 2;
    ctx.lineCap = 'round';
    for (const [cor, lw] of [['rgba(0,0,0,.45)', 7], ['#fff', 3.5]]) {
      ctx.strokeStyle = cor; ctx.lineWidth = lw; ctx.beginPath(); ctx.arc(cx, cy, 40, 0, 7);
      for (const [a, b, c2, d] of [[0, -86, 0, -48], [0, 48, 0, 86], [-86, 0, -48, 0], [48, 0, 86, 0]]) { ctx.moveTo(cx + a, cy + b); ctx.lineTo(cx + c2, cy + d); }
      ctx.stroke();
    }
    ctx.fillStyle = AMARELO; ctx.beginPath(); ctx.arc(cx, cy, 6, 0, 7); ctx.fill();
  }
  // leitura
  const y = hCam, { num, uni } = partes(est.dist, p.erro);
  ctx.textBaseline = 'alphabetic';
  let x = M + 4;
  ctx.fillStyle = 'rgba(235,235,245,.6)'; ctx.font = `500 64px ${REDONDA}`; ctx.fillText('≈', x, y + 140); x += ctx.measureText('≈ ').width;
  ctx.fillStyle = '#fff'; ctx.font = `700 124px ${REDONDA}`; ctx.fillText(num, x, y + 140); x += ctx.measureText(num).width + 14;
  ctx.fillStyle = 'rgba(235,235,245,.6)'; ctx.font = `600 58px ${REDONDA}`; ctx.fillText(uni, x, y + 140);
  ctx.fillStyle = AMARELO; ctx.font = `600 40px ${FONTE}`; const e = formatarErro(p.erro); ctx.fillText(e, M + 6, y + 205);
  const ew = ctx.measureText(e + '   ').width;
  ctx.fillStyle = 'rgba(235,235,245,.6)'; ctx.fillText(`${cardeal(h)} ${String(Math.round(h)).padStart(3, '0')}°`, M + 6 + ew, y + 205);
  await desenharMapa(ctx, M, hCam + hInfo, W - 2 * M, hMapa - 10, p, h);
  // rodapé
  const yr = hCam + hInfo + hMapa, agora = new Date();
  ctx.fillStyle = 'rgba(235,235,245,.6)'; ctx.font = `28px ${FONTE}`;
  ctx.fillText(`${agora.toLocaleString('pt-BR', { dateStyle: 'medium', timeStyle: 'short' })}   ·   ${p.lat.toFixed(5)}, ${p.lon.toFixed(5)}`, M + 6, yr + 52);
  ctx.textAlign = 'right'; ctx.fillStyle = 'rgba(235,235,245,.35)'; ctx.font = `600 26px ${FONTE}`;
  ctx.fillText('Telêmetro', W - M - 6, yr + 52); ctx.textAlign = 'left';
  return cv;
}

let arquivo = null;
$('foto').onclick = async () => {
  if (!est.pos || est.exibido == null) return;
  const cont = $('contagem');
  cont.classList.add('on');
  for (const n of [2, 1]) { $('contaNum').outerHTML = `<span id="contaNum">${n}</span>`; await espera(1000); }
  cont.classList.remove('on');
  const flash = $('flash'); flash.style.transition = 'none'; flash.style.opacity = 0.85;
  requestAnimationFrame(() => { flash.style.transition = 'opacity .35s'; flash.style.opacity = 0; });
  const cv = await compor();
  const blob = await new Promise(r => cv.toBlob(r, 'image/jpeg', 0.92));
  const a = new Date(), d2 = n => String(n).padStart(2, '0');
  arquivo = new File([blob], `telemetro-${a.getFullYear()}${d2(a.getMonth() + 1)}${d2(a.getDate())}-${d2(a.getHours())}${d2(a.getMinutes())}${d2(a.getSeconds())}.jpg`, { type: 'image/jpeg' });
  $('imgResultado').src = URL.createObjectURL(blob);
  $('resultado').classList.add('on');
};
$('btSalvar').onclick = async () => {
  if (!arquivo) return;
  if (navigator.canShare?.({ files: [arquivo] })) { try { await navigator.share({ files: [arquivo] }); } catch {} return; }
  const l = document.createElement('a'); l.href = URL.createObjectURL(arquivo); l.download = arquivo.name; l.click();
};
$('btFechar').onclick = () => $('resultado').classList.remove('on');

/* ---------- início ---------- */
$('ajuda').onclick = () => $('comoUsar').classList.add('on');
$('btEntendi').onclick = () => $('comoUsar').classList.remove('on');
async function comecar() {
  const s = pedirSensores();     // no iPhone isso precisa vir direto do toque
  gravar('visto', true);
  $('boasVindas').classList.remove('on'); $('rapido').classList.remove('on');
  await s; ligarCamera(); ligarGPS();
  try { await navigator.wakeLock?.request('screen'); } catch {}
  mapa.invalidateSize(); agendar();
}
$('btComecar').onclick = comecar;
$('btRapido').onclick = comecar;
$(ler('visto', false) ? 'rapido' : 'boasVindas').classList.add('on');

addEventListener('keydown', e => { // computador: setas giram a "bússola"
  if (est.temBussola || !['ArrowLeft', 'ArrowRight'].includes(e.key)) return;
  est.bruto = normDeg((est.bruto ?? 90) + (e.key === 'ArrowRight' ? 2 : -2)); atualizarRumo();
});
if (SIM) est.bruto = 90;
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
agendar();
