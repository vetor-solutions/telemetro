import { distancia, destino, angDiff, normDeg, suavizarRumo, formatarDist, formatarErro, cardeal,
  moverRegua, mediaGPS, zonaMorta } from './geo.js';
import { declinacao } from './declinacao.js';

const $ = id => document.getElementById(id);
const MARCAS = [100, 250, 500, 1000, 1500];
const SIM = new URLSearchParams(location.search).has('sim'); // teste no computador
const ler = (k, v) => { try { return JSON.parse(localStorage.getItem(k)) ?? v; } catch { return v; } };

const est = {
  leituras: [],            // GPS com o celular parado
  pos: null,               // {lat, lon, erro}
  bruto: null,             // rumo magnético suavizado
  exibido: null,           // rumo verdadeiro mostrado (com zona morta)
  temBussola: false,
  dist: ler('dist', 500),
  ajuste: ler('ajuste', null), // {graus, lat, lon}
};

/* ---------- rumo ---------- */
function ajusteAqui() {
  const a = est.ajuste, p = est.pos;
  if (!a) return 0;
  if (p && distancia(p.lat, p.lon, a.lat, a.lon) > 500) return 0; // ajuste feito em outro lugar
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
  } catch { $('rumoTxt').textContent = 'Sem bússola: libere Movimento e Orientação no Safari'; }
}
async function ligarCamera() {
  try {
    $('video').srcObject = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } }, audio: false });
  } catch {
    $('camMsg').style.display = 'flex';
    $('camMsg').textContent = 'Câmera bloqueada. Libere em Ajustes › Safari › Câmera.';
  }
}
function novaLeitura(lat, lon, acc) {
  if (acc > 100) return;
  const m = mediaGPS(est.leituras);
  if (m && distancia(m.lat, m.lon, lat, lon) > Math.max(40, acc * 2)) est.leituras = []; // mudou de lugar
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
    () => { $('gps').textContent = 'Sem GPS'; }, { enableHighAccuracy: true, maximumAge: 0 });
}

/* ---------- mapa ---------- */
const URL_SAT = 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}';
const mapa = L.map('mapa', { zoomControl: false, keyboard: false, dragging: false, touchZoom: 'center',
  scrollWheelZoom: 'center', doubleClickZoom: 'center', boxZoom: false, attributionControl: true })
  .setView([-21.6947, -45.2553], 17);
L.tileLayer(URL_SAT, { maxZoom: 20, maxNativeZoom: 18, attribution: '© Esri, Maxar' }).addTo(mapa);
const linha = L.polyline([], { color: '#ffb020', weight: 3, interactive: false }).addTo(mapa);
const eu = L.circleMarker([0, 0], { radius: 7, color: '#fff', weight: 2, fillColor: '#4da3ff', fillOpacity: 1, interactive: false });
const ALVO_SVG = '<svg viewBox="0 0 44 44" width="44" height="44"><g fill="none" stroke="#000" stroke-width="5"><circle cx="22" cy="22" r="12"/><path d="M22 0v12M22 32v12M0 22h12M32 22h12"/></g><g fill="none" stroke="#3ddc84" stroke-width="2.5"><circle cx="22" cy="22" r="12"/><path d="M22 0v12M22 32v12M0 22h12M32 22h12"/></g></svg>';
const alvo = L.marker([0, 0], { interactive: false, icon: L.divIcon({ className: 'alvo', html: ALVO_SVG, iconSize: [44, 44], iconAnchor: [22, 22] }) });
const marcas = MARCAS.map(m => L.marker([0, 0], { interactive: false,
  icon: L.divIcon({ className: '', html: `<span class="marca">${m >= 1000 ? (m / 1000).toLocaleString('pt-BR') + ' km' : m + ' m'}</span>`, iconSize: [0, 0] }) }));

/* ---------- desenho ---------- */
let pendente = false;
function agendar() { if (!pendente) { pendente = true; requestAnimationFrame(desenhar); } }
function desenhar() {
  pendente = false;
  const p = est.pos, h = est.exibido;
  $('gps').textContent = p ? `GPS ± ${Math.round(p.erro)} m` : 'GPS…';
  $('gps').style.color = !p ? '#fff' : p.erro <= 15 ? 'var(--ok)' : 'var(--ac)';
  $('rumoTxt').textContent = h == null ? (est.temBussola ? '' : $('rumoTxt').textContent) : `${String(Math.round(h)).padStart(3, '0')}° ${cardeal(h)}`;
  if (!p || h == null) { $('dist').textContent = '—'; $('erro').textContent = ''; return; }
  const ll = [p.lat, p.lon], ponto = destino(p.lat, p.lon, h, est.dist);
  eu.setLatLng(ll).addTo(mapa);
  linha.setLatLngs([ll, destino(p.lat, p.lon, h, Math.max(2000, est.dist * 1.3))]);
  MARCAS.forEach((m, i) => { // esconde a marca que ficaria embaixo do alvo
    if (Math.abs(m - est.dist) < est.dist * 0.06) marcas[i].remove(); else marcas[i].setLatLng(destino(p.lat, p.lon, h, m)).addTo(mapa);
  });
  alvo.setLatLng(ponto).addTo(mapa);
  mapa.setView(ponto, mapa.getZoom(), { animate: false });
  $('dist').textContent = formatarDist(est.dist, p.erro);
  $('erro').textContent = formatarErro(p.erro);
}

/* ---------- régua ---------- */
let xAnt = null, deslocamento = 0;
const regua = $('regua');
regua.addEventListener('pointerdown', e => { xAnt = e.clientX; regua.setPointerCapture(e.pointerId); });
regua.addEventListener('pointermove', e => {
  if (xAnt == null) return;
  const dx = e.clientX - xAnt; xAnt = e.clientX;
  est.dist = moverRegua(est.dist, -dx);          // arrastar para a esquerda afasta, como puxar uma fita
  deslocamento += dx; $('riscos').style.backgroundPositionX = `${deslocamento}px, ${deslocamento}px`;
  agendar();
});
const soltar = () => { if (xAnt != null) localStorage.setItem('dist', JSON.stringify(est.dist)); xAnt = null; };
regua.addEventListener('pointerup', soltar); regua.addEventListener('pointercancel', soltar);

/* ---------- girar a linha (ajuste fino da bússola) ---------- */
function girar(g) {
  if (!est.pos) return;
  est.ajuste = { graus: ajusteAqui() + g, lat: est.pos.lat, lon: est.pos.lon };
  localStorage.setItem('ajuste', JSON.stringify(est.ajuste));
  est.exibido = rumoVerdadeiro(); agendar();
}
$('girarE').onclick = () => girar(-0.5);
$('girarD').onclick = () => girar(0.5);

/* ---------- foto da medida ---------- */
const espera = ms => new Promise(r => setTimeout(r, ms));
function carregarImg(src) {
  return new Promise(ok => { const i = new Image(); i.crossOrigin = 'anonymous'; i.onload = () => ok(i); i.onerror = () => ok(null); i.src = src; });
}
async function desenharMapa(ctx, y0, W, H, p, h) {
  const z = Math.min(18, Math.round(mapa.getZoom()) + 1);
  const ponto = destino(p.lat, p.lon, h, est.dist);
  const c = mapa.project(ponto, z), ox = c.x - W / 2, oy = c.y - H / 2;
  const tiles = [];
  for (let tx = Math.floor(ox / 256); tx <= Math.floor((ox + W) / 256); tx++)
    for (let ty = Math.floor(oy / 256); ty <= Math.floor((oy + H) / 256); ty++)
      tiles.push(carregarImg(URL_SAT.replace('{z}', z).replace('{y}', ty).replace('{x}', tx)).then(i => i && ctx.drawImage(i, tx * 256 - ox, y0 + ty * 256 - oy)));
  ctx.save(); ctx.beginPath(); ctx.rect(0, y0, W, H); ctx.clip();
  ctx.fillStyle = '#111'; ctx.fillRect(0, y0, W, H);
  await Promise.all(tiles);
  const px = ll => { const q = mapa.project(ll, z); return [q.x - ox, y0 + q.y - oy]; };
  const [ax, ay] = px([p.lat, p.lon]), [bx, by] = px(destino(p.lat, p.lon, h, Math.max(2000, est.dist * 1.3)));
  ctx.strokeStyle = '#ffb020'; ctx.lineWidth = 5; ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(bx, by); ctx.stroke();
  ctx.fillStyle = '#4da3ff'; ctx.strokeStyle = '#fff'; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(ax, ay, 11, 0, 7); ctx.fill(); ctx.stroke();
  for (const [cor, lw] of [['#000', 9], ['#3ddc84', 4]]) {
    ctx.strokeStyle = cor; ctx.lineWidth = lw; ctx.beginPath(); ctx.arc(W / 2, y0 + H / 2, 26, 0, 7);
    ctx.moveTo(W / 2, y0 + H / 2 - 50); ctx.lineTo(W / 2, y0 + H / 2 - 26); ctx.moveTo(W / 2, y0 + H / 2 + 26); ctx.lineTo(W / 2, y0 + H / 2 + 50);
    ctx.moveTo(W / 2 - 50, y0 + H / 2); ctx.lineTo(W / 2 - 26, y0 + H / 2); ctx.moveTo(W / 2 + 26, y0 + H / 2); ctx.lineTo(W / 2 + 50, y0 + H / 2);
    ctx.stroke();
  }
  ctx.fillStyle = '#fffc'; ctx.font = '22px system-ui, sans-serif'; ctx.fillText('Imagens © Esri, Maxar', 16, y0 + H - 16);
  ctx.restore();
}
async function compor() {
  const p = est.pos, h = est.exibido, v = $('video'), W = 1080;
  const temCam = v.videoWidth > 0, box = $('cam').getBoundingClientRect();
  const hCam = temCam ? Math.round(W * box.height / box.width) : 0, hInfo = 250, hMapa = 760;
  const cv = document.createElement('canvas'); cv.width = W; cv.height = hCam + hInfo + hMapa;
  const ctx = cv.getContext('2d');
  ctx.fillStyle = '#000'; ctx.fillRect(0, 0, W, cv.height);
  if (temCam) { // mesmo enquadramento da tela (cover)
    const s = Math.max(W / v.videoWidth, hCam / v.videoHeight), sw = W / s, sh = hCam / s;
    ctx.drawImage(v, (v.videoWidth - sw) / 2, (v.videoHeight - sh) / 2, sw, sh, 0, 0, W, hCam);
    ctx.strokeStyle = '#ffb020'; ctx.lineWidth = 5; const cx = W / 2, cy = hCam / 2;
    ctx.beginPath(); ctx.arc(cx, cy, 34, 0, 7); ctx.moveTo(cx, cy - 80); ctx.lineTo(cx, cy - 48); ctx.moveTo(cx, cy + 48); ctx.lineTo(cx, cy + 80);
    ctx.moveTo(cx - 80, cy); ctx.lineTo(cx - 48, cy); ctx.moveTo(cx + 48, cy); ctx.lineTo(cx + 80, cy); ctx.stroke();
  }
  const y = hCam;
  ctx.fillStyle = '#fff'; ctx.font = '800 104px system-ui, sans-serif'; ctx.textBaseline = 'alphabetic';
  const txt = formatarDist(est.dist, p.erro); ctx.fillText(txt, 40, y + 120);
  ctx.fillStyle = '#ffb020'; ctx.font = '700 52px system-ui, sans-serif'; ctx.fillText(formatarErro(p.erro), 60 + measure(ctx, txt), y + 120);
  ctx.fillStyle = '#d4d4d8'; ctx.font = '34px system-ui, sans-serif';
  ctx.fillText(`Rumo ${String(Math.round(h)).padStart(3, '0')}° ${cardeal(h)} · GPS ± ${Math.round(p.erro)} m`, 40, y + 180);
  const agora = new Date();
  ctx.fillStyle = '#a1a1aa'; ctx.font = '30px system-ui, sans-serif';
  ctx.fillText(`${agora.toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })} · ${p.lat.toFixed(5)}, ${p.lon.toFixed(5)}`, 40, y + 228);
  await desenharMapa(ctx, hCam + hInfo, W, hMapa, p, h);
  return cv;
}
function measure(ctx, txt) { ctx.save(); ctx.font = '800 104px system-ui, sans-serif'; const w = ctx.measureText(txt).width; ctx.restore(); return w; }

let arquivo = null;
$('foto').onclick = async () => {
  if (!est.pos || est.exibido == null) return;
  $('contagem').style.display = 'flex';
  for (const n of [2, 1]) { $('contaNum').textContent = n; await espera(1000); }
  $('contagem').style.display = 'none';
  const cv = await compor();
  const blob = await new Promise(r => cv.toBlob(r, 'image/jpeg', 0.9));
  const a = new Date(), d2 = n => String(n).padStart(2, '0');
  arquivo = new File([blob], `telemetro-${a.getFullYear()}${d2(a.getMonth() + 1)}${d2(a.getDate())}-${d2(a.getHours())}${d2(a.getMinutes())}${d2(a.getSeconds())}.jpg`, { type: 'image/jpeg' });
  $('imgResultado').src = URL.createObjectURL(blob);
  $('resultado').style.display = 'flex';
};
$('btSalvar').onclick = async () => {
  if (!arquivo) return;
  if (navigator.canShare?.({ files: [arquivo] })) { try { await navigator.share({ files: [arquivo] }); } catch {} return; }
  const l = document.createElement('a'); l.href = URL.createObjectURL(arquivo); l.download = arquivo.name; l.click();
};
$('btFechar').onclick = () => { $('resultado').style.display = 'none'; };

/* ---------- início ---------- */
$('ajuda').onclick = () => { $('comoFunciona').style.display = 'flex'; };
$('btFecharAjuda').onclick = () => { $('comoFunciona').style.display = 'none'; };
$('btComecar').onclick = async () => {
  const s = pedirSensores();      // no iPhone isso precisa vir direto do toque
  $('inicio').style.display = 'none';
  await s; ligarCamera(); ligarGPS();
  try { await navigator.wakeLock?.request('screen'); } catch {}
  mapa.invalidateSize(); agendar();
};
addEventListener('keydown', e => { // computador: setas giram a "bússola"
  if (est.temBussola || !['ArrowLeft', 'ArrowRight'].includes(e.key)) return;
  est.bruto = normDeg((est.bruto ?? 90) + (e.key === 'ArrowRight' ? 2 : -2)); atualizarRumo();
});
if (SIM) { est.bruto = 90; }
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
