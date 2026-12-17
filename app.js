import { distancia, destino, normDeg, suavizarRumo, formatarDist, formatarErro, cardeal,
  moverRegua, mediaGPS, zonaMorta, elevacaoCamera, faixaInclinacao, anguloPara } from './geo.js?v=5';
import { declinacao } from './declinacao.js?v=5';

const $ = id => document.getElementById(id);
const MARCAS = [100, 250, 500, 1000, 1500];
const AZUL = '#007aff', VERMELHO = '#ff3b30';
const PASSO_PERFIL = 30, PONTOS_PERFIL = 100;          // relevo até ~3 km (limite de 100 pontos por consulta)
const ERRO_INC = 0.35, ERRO_INC_CAL = 0.15;            // erro do sensor de inclinação, graus
const SIM = new URLSearchParams(location.search).has('sim'); // teste no computador
const ler = (k, v) => { try { return JSON.parse(localStorage.getItem(k)) ?? v; } catch { return v; } };
const gravar = (k, v) => localStorage.setItem(k, JSON.stringify(v));

const est = {
  leituras: [], pos: null,
  bruto: null, exibido: null, temBussola: false,
  inclinacao: null,                       // graus, + acima do horizonte
  dist: ler('dist', 500),
  ajuste: ler('ajuste', null),            // giro da linha {graus, lat, lon}
  ajusteInc: ler('ajusteInc', null),      // desvio do sensor de inclinação {graus, lat, lon}
  altura: ler('altura', 1.5),
  perfil: null,                           // {rumo, lat, lon, pontos:[{d,z}]}
  fonte: 'regua',                         // 'inclinacao' | 'infinito' | 'regua'
  faixa: null, arrastando: false, pausaInc: null,
};

/* ---------- ajustes guardados por lugar ---------- */
function aqui(a) {
  const p = est.pos;
  if (!a) return 0;
  if (p && distancia(p.lat, p.lon, a.lat, a.lon) > 500) return 0;
  return a.graus;
}
function rumoVerdadeiro() {
  if (est.bruto == null) return null;
  const d = est.pos ? declinacao(est.pos.lat, est.pos.lon) : 0;
  return normDeg(est.bruto + d + aqui(est.ajuste));
}
function atualizarRumo() {
  const r = rumoVerdadeiro();
  est.exibido = r == null ? null : zonaMorta(est.exibido, r, 0.6);
  pedirPerfil(); agendar();
}

/* ---------- sensores ---------- */
function rumoCameraPorMatriz(a, b, g) {
  const r = Math.PI / 180, x = b * r, y = g * r, z = a * r;
  const cX = Math.cos(x), cY = Math.cos(y), cZ = Math.cos(z), sX = Math.sin(x), sY = Math.sin(y), sZ = Math.sin(z);
  return normDeg(Math.atan2(-cZ * sY - sZ * sX * cY, -sZ * sY + cZ * sX * cY) * 180 / Math.PI);
}
function aoOrientar(e) {
  if (e.beta != null && e.gamma != null) {
    const inc = elevacaoCamera(e.beta, e.gamma);
    est.inclinacao = est.inclinacao == null ? inc : est.inclinacao + 0.08 * (inc - est.inclinacao);
  }
  let h = null;
  if (typeof e.webkitCompassHeading === 'number' && e.webkitCompassHeading >= 0) h = e.webkitCompassHeading; // iPhone (norte magnético)
  else if (e.absolute && e.alpha != null) h = rumoCameraPorMatriz(e.alpha, e.beta, e.gamma);
  if (h != null) { est.temBussola = true; est.bruto = suavizarRumo(est.bruto, h, 0.1); }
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
  est.pos = mediaGPS(est.leituras);
  atualizarRumo();
}
function ligarGPS() {
  if (SIM) { novaLeitura(-21.6947, -45.2553, 6); return; }
  navigator.geolocation?.watchPosition(p => novaLeitura(p.coords.latitude, p.coords.longitude, p.coords.accuracy),
    () => { est.semGPS = true; agendar(); }, { enableHighAccuracy: true, maximumAge: 0 });
}

/* ---------- relevo ao longo da mira (Open-Meteo, modelo Copernicus de 90 m) ---------- */
let buscando = false, tPerfil = 0;
function perfilServe() {
  const pf = est.perfil, p = est.pos, h = est.exibido;
  if (!pf || !p || h == null) return false;
  return Math.abs(((h - pf.rumo + 540) % 360) - 180) < 1.5 && distancia(p.lat, p.lon, pf.lat, pf.lon) < 25;
}
function pedirPerfil() {
  if (buscando || perfilServe() || !est.pos || est.exibido == null) return;
  const agora = Date.now();
  if (agora - tPerfil < 700) { setTimeout(pedirPerfil, 700 - (agora - tPerfil)); return; }
  tPerfil = agora; buscando = true;
  const { lat, lon } = est.pos, rumo = est.exibido, ds = [], las = [], los = [];
  for (let i = 0; i < PONTOS_PERFIL; i++) {
    const d = i * PASSO_PERFIL, [a, o] = destino(lat, lon, rumo, d);
    ds.push(d); las.push(a.toFixed(5)); los.push(o.toFixed(5));
  }
  fetch(`https://api.open-meteo.com/v1/elevation?latitude=${las.join(',')}&longitude=${los.join(',')}`)
    .then(r => r.json())
    .then(j => {
      if (!Array.isArray(j.elevation)) throw 0;
      // o modelo vem em quadrados de 90 m (degraus); a média móvel de 3 pontos (90 m) suaviza os degraus
      const z = j.elevation, n = z.length;
      const suave = z.map((_, i) => { const a = z[Math.max(0, i - 1)], b = z[i], c = z[Math.min(n - 1, i + 1)]; return (a + b + c) / 3; });
      est.perfil = { rumo, lat, lon, pontos: suave.map((v, i) => ({ d: ds[i], z: v })) };
    })
    .catch(() => { est.semRelevo = true; })
    .finally(() => { buscando = false; agendar(); if (!perfilServe()) setTimeout(pedirPerfil, 1500); });
}
const olho = () => est.perfil.pontos[0].z + est.altura;

/* ---------- cálculo pela inclinação ---------- */
function calcular() {
  est.faixa = null;
  if (est.arrastando || est.inclinacao == null || !perfilServe()) { est.fonte = 'regua'; return; }
  if (est.pausaInc != null && Math.abs(est.inclinacao - est.pausaInc) < 1) { est.fonte = 'regua'; return; }
  est.pausaInc = null;
  const cal = aqui(est.ajusteInc) !== 0;
  const f = faixaInclinacao(est.perfil.pontos, olho(), est.inclinacao + aqui(est.ajusteInc), cal ? ERRO_INC_CAL : ERRO_INC);
  if (!isFinite(f.d)) { est.fonte = 'infinito'; return; }
  est.fonte = 'inclinacao'; est.dist = f.d; est.faixa = f;
}
function aprenderComRegua() {   // a régua mostra a distância certa; o app aprende o desvio do sensor
  if (est.inclinacao == null || !perfilServe()) return;
  const precisa = anguloPara(est.perfil.pontos, olho(), est.dist);
  const desvio = precisa - est.inclinacao;
  if (Math.abs(desvio) <= 4) {
    est.ajusteInc = { graus: desvio, lat: est.pos.lat, lon: est.pos.lon };
    gravar('ajusteInc', est.ajusteInc); est.pausaInc = null;
  } else est.pausaInc = est.inclinacao;   // fora do razoável (ex.: mirando no alto de uma parede): só pausa
}

/* ---------- mapa ---------- */
const URL_SAT = 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}';
const mapa = L.map('mapa', { zoomControl: false, keyboard: false, dragging: false, touchZoom: 'center',
  scrollWheelZoom: 'center', doubleClickZoom: 'center', boxZoom: false, zoomSnap: 0.25 })
  .setView([-21.6947, -45.2553], 17);
mapa.attributionControl.setPrefix(false);
L.tileLayer(URL_SAT, { maxZoom: 20, maxNativeZoom: 18, attribution: '© Esri, Maxar' }).addTo(mapa);
const contorno = L.polyline([], { color: '#fff', weight: 8, opacity: 0.9, interactive: false }).addTo(mapa);
const linha = L.polyline([], { color: AZUL, weight: 4.5, interactive: false }).addTo(mapa);
const eu = L.marker([0, 0], { interactive: false, icon: L.divIcon({ className: '', iconSize: [30, 30], iconAnchor: [15, 15],
  html: `<svg width="30" height="30" viewBox="0 0 30 30"><circle cx="15" cy="15" r="14" fill="${AZUL}" opacity=".18"/><circle cx="15" cy="15" r="8" fill="${AZUL}" stroke="#fff" stroke-width="3"/></svg>` }) });
const alvo = L.marker([0, 0], { interactive: false, icon: L.divIcon({ className: '', iconSize: [34, 34], iconAnchor: [17, 17],
  html: `<svg width="34" height="34" viewBox="0 0 34 34" style="filter:drop-shadow(0 1px 3px rgba(0,0,0,.45))"><circle cx="17" cy="17" r="15" fill="none" stroke="#fff" stroke-width="2"/><circle cx="17" cy="17" r="8" fill="${VERMELHO}" stroke="#fff" stroke-width="3"/></svg>` }) });
const rotulo = m => (m >= 1000 ? (m / 1000).toLocaleString('pt-BR') + ' km' : m + ' m');
const marcas = MARCAS.map(m => L.marker([0, 0], { interactive: false,
  icon: L.divIcon({ className: '', html: `<span class="marca">${rotulo(m)}</span>`, iconSize: [0, 0] }) }));

/* ---------- desenho ---------- */
let pendente = false;
function agendar() { if (!pendente) { pendente = true; requestAnimationFrame(desenhar); } }
function partes(m, erro) {
  const t = formatarDist(m, erro).replace('≈ ', ''), i = t.lastIndexOf(' ');
  return { num: t.slice(0, i), uni: t.slice(i + 1) };
}
const curto = m => formatarDist(m, m * 0.1).replace('≈ ', '');
const fmtInc = g => `${g < 0 ? '↓' : '↑'} ${Math.abs(g).toFixed(1).replace('.', ',')}°`;
function textoErro(p) {
  if (est.fonte === 'inclinacao' && est.faixa) {
    const { min, max, d } = est.faixa;
    if (!isFinite(max) || max / Math.max(min, 1) > 1.5) return `entre <b>${curto(min)}</b> e <b>${isFinite(max) ? curto(max) : 'o horizonte'}</b>`;
    const e = Math.max(p.erro, (max - min) / 2, Math.abs(d - min));
    return `<b>${formatarErro(e)}</b>`;
  }
  return `<b>${formatarErro(p.erro)}</b>`;
}
function erroNumerico(p) {
  if (est.fonte === 'inclinacao' && est.faixa && isFinite(est.faixa.max)) return Math.max(p.erro, (est.faixa.max - est.faixa.min) / 2);
  return p.erro;
}
const ICONE_INC = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M3 20h18M4 8l16 9"/></svg>';
const ICONE_REGUA = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="7" width="20" height="10" rx="2"/><path d="M6 7v4M10 7v3M14 7v4M18 7v3"/></svg>';

function desenhar() {
  pendente = false;
  const p = est.pos, h = est.exibido;
  const gps = $('gps');
  gps.className = 'capsula vidroEscuro ' + (!p ? '' : p.erro <= 15 ? 'bom' : 'medio');
  gps.querySelector('span').textContent = p ? `± ${Math.round(p.erro)} m` : est.semGPS ? 'Sem localização' : 'Procurando GPS…';
  const lc = $('leituraCam');
  if (h != null) {
    lc.textContent = `${cardeal(h)} ${String(Math.round(h)).padStart(3, '0')}°` + (est.inclinacao != null ? `   ${fmtInc(est.inclinacao)}` : '');
    lc.classList.add('on');
  }
  $('foto').disabled = !p || h == null;
  if (!p || h == null) {
    const falta = est.semBussola ? 'Libere Movimento e Orientação no Safari' : est.semGPS ? 'Libere a localização no Safari' : !p ? 'Procurando sua posição…' : 'Aguardando a bússola…';
    $('dist').innerHTML = `<span class="espera">${falta}</span>`; $('sub').textContent = ''; $('modo').style.visibility = 'hidden';
    return;
  }
  calcular();
  const ll = [p.lat, p.lon], fim = destino(p.lat, p.lon, h, Math.max(2000, est.dist * 1.3));
  eu.setLatLng(ll).addTo(mapa);
  linha.setLatLngs([ll, fim]); contorno.setLatLngs([ll, fim]);
  MARCAS.forEach((m, i) => {
    if (Math.abs(m - est.dist) < est.dist * 0.08 && est.fonte !== 'infinito') marcas[i].remove();
    else marcas[i].setLatLng(destino(p.lat, p.lon, h, m)).addTo(mapa);
  });
  const modo = $('modo'); modo.style.visibility = 'visible';
  if (est.fonte === 'infinito') {
    alvo.remove();
    mapa.setView(destino(p.lat, p.lon, h, Math.min(1500, est.dist)), mapa.getZoom(), { animate: false });
    $('dist').innerHTML = '<span class="num">∞</span>';
    $('sub').innerHTML = 'Mirando no horizonte. Abaixe um pouco.';
    modo.innerHTML = ICONE_INC + fmtInc(est.inclinacao + aqui(est.ajusteInc));
    return;
  }
  const ponto = destino(p.lat, p.lon, h, est.dist);
  alvo.setLatLng(ponto).addTo(mapa);
  mapa.setView(ponto, mapa.getZoom(), { animate: false });
  const { num, uni } = partes(est.dist, erroNumerico(p));
  $('dist').innerHTML = `<span class="aprox">≈</span><span class="num">${num}</span><span class="uni">${uni}</span>`;
  $('sub').innerHTML = textoErro(p);
  modo.innerHTML = est.fonte === 'inclinacao' ? ICONE_INC + 'Inclinação' : ICONE_REGUA + 'Régua';
}

/* ---------- régua ---------- */
let xAnt = null, deslocamento = 0;
const regua = $('regua');
if (ler('reguaUsada', false)) $('dicaRegua').style.opacity = 0;
regua.addEventListener('pointerdown', e => {
  xAnt = e.clientX; regua.setPointerCapture(e.pointerId); $('dicaRegua').style.opacity = 0;
  est.arrastando = true;
});
regua.addEventListener('pointermove', e => {
  if (xAnt == null) return;
  const dx = e.clientX - xAnt; xAnt = e.clientX;
  if (est.fonte === 'infinito' && !isFinite(est.dist)) est.dist = 1500;
  est.dist = moverRegua(est.dist, -dx);          // puxar para a esquerda afasta, como uma fita métrica
  deslocamento += dx; $('riscos').style.backgroundPosition = `${deslocamento}px center, ${deslocamento}px center`;
  agendar();
});
const soltar = () => {
  if (xAnt == null) return;
  xAnt = null; est.arrastando = false;
  gravar('dist', est.dist); gravar('reguaUsada', true);
  aprenderComRegua(); agendar();
};
regua.addEventListener('pointerup', soltar); regua.addEventListener('pointercancel', soltar);

/* ---------- girar a linha ---------- */
function girar(g) {
  if (!est.pos) return;
  est.ajuste = { graus: aqui(est.ajuste) + g, lat: est.pos.lat, lon: est.pos.lon };
  gravar('ajuste', est.ajuste);
  est.exibido = rumoVerdadeiro(); pedirPerfil(); agendar();
}
$('girarE').onclick = () => girar(-0.5);
$('girarD').onclick = () => girar(0.5);

/* ---------- ajustes ---------- */
const mostrarAltura = () => { $('altValor').textContent = est.altura.toLocaleString('pt-BR', { maximumFractionDigits: 1 }) + ' m'; };
function mudarAltura(d) { est.altura = Math.min(80, Math.max(0.5, Math.round((est.altura + d) * 2) / 2)); gravar('altura', est.altura); mostrarAltura(); agendar(); }
$('altMenos').onclick = () => mudarAltura(-0.5);
$('altMais').onclick = () => mudarAltura(0.5);
mostrarAltura();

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
  for (const [cor, lw] of [['#fff', 14], [AZUL, 8]]) { ctx.strokeStyle = cor; ctx.lineWidth = lw; ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(bx, by); ctx.stroke(); }
  ctx.fillStyle = AZUL; ctx.strokeStyle = '#fff'; ctx.lineWidth = 6; ctx.beginPath(); ctx.arc(ax, ay, 15, 0, 7); ctx.fill(); ctx.stroke();
  const cx = x0 + W / 2, cy = y0 + H / 2;
  ctx.shadowColor = 'rgba(0,0,0,.45)'; ctx.shadowBlur = 8;
  ctx.strokeStyle = '#fff'; ctx.lineWidth = 4; ctx.beginPath(); ctx.arc(cx, cy, 30, 0, 7); ctx.stroke();
  ctx.fillStyle = VERMELHO; ctx.lineWidth = 6; ctx.beginPath(); ctx.arc(cx, cy, 16, 0, 7); ctx.fill(); ctx.stroke();
  ctx.shadowBlur = 0;
  ctx.fillStyle = 'rgba(255,255,255,.75)'; ctx.font = `22px ${FONTE}`; ctx.textAlign = 'right';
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
    ctx.fillStyle = VERMELHO; ctx.strokeStyle = '#fff'; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.arc(cx, cy, 7, 0, 7); ctx.fill(); ctx.stroke();
  }
  const y = hCam; ctx.textBaseline = 'alphabetic';
  let x = M + 4;
  if (est.fonte === 'infinito') {
    ctx.fillStyle = '#fff'; ctx.font = `700 124px ${REDONDA}`; ctx.fillText('∞', x, y + 140);
  } else {
    const { num, uni } = partes(est.dist, erroNumerico(p));
    ctx.fillStyle = 'rgba(235,235,245,.6)'; ctx.font = `500 64px ${REDONDA}`; ctx.fillText('≈', x, y + 140); x += ctx.measureText('≈ ').width;
    ctx.fillStyle = '#fff'; ctx.font = `700 124px ${REDONDA}`; ctx.fillText(num, x, y + 140); x += ctx.measureText(num).width + 14;
    ctx.fillStyle = 'rgba(235,235,245,.6)'; ctx.font = `600 58px ${REDONDA}`; ctx.fillText(uni, x, y + 140);
  }
  const tmp = document.createElement('div'); tmp.innerHTML = est.fonte === 'infinito' ? 'mirando no horizonte' : textoErro(p);
  const linha2 = `${tmp.textContent}   ·   ${est.fonte === 'regua' ? 'régua' : 'inclinação ' + fmtInc(est.inclinacao + aqui(est.ajusteInc))}   ·   ${cardeal(h)} ${String(Math.round(h)).padStart(3, '0')}°`;
  ctx.fillStyle = '#0a84ff'; ctx.font = `600 38px ${FONTE}`; ctx.fillText(linha2, M + 6, y + 205);
  await desenharMapa(ctx, M, hCam + hInfo, W - 2 * M, hMapa - 10, p, h);
  const yr = hCam + hInfo + hMapa, agora = new Date();
  ctx.fillStyle = 'rgba(235,235,245,.6)'; ctx.font = `28px ${FONTE}`;
  ctx.fillText(`${agora.toLocaleString('pt-BR', { dateStyle: 'medium', timeStyle: 'short' })}   ·   ${p.lat.toFixed(5)}, ${p.lon.toFixed(5)}   ·   altura ${est.altura.toLocaleString('pt-BR')} m`, M + 6, yr + 52);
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
  calcular();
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
  const primeira = !ler('visto', false);
  gravar('visto', true);
  $('boasVindas').classList.remove('on'); $('rapido').classList.remove('on');
  await s; ligarCamera(); ligarGPS();
  try { await navigator.wakeLock?.request('screen'); } catch {}
  mapa.invalidateSize(); agendar();
  if (primeira) $('comoUsar').classList.add('on');   // primeira vez: já pergunta a altura
}
$('btComecar').onclick = comecar;
$('btRapido').onclick = comecar;
$(ler('visto', false) ? 'rapido' : 'boasVindas').classList.add('on');

addEventListener('keydown', e => { // computador: setas simulam bússola e inclinação
  if (est.temBussola) return;
  if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { est.bruto = normDeg((est.bruto ?? 90) + (e.key === 'ArrowRight' ? 2 : -2)); atualizarRumo(); }
  if (e.key === 'ArrowUp' || e.key === 'ArrowDown') { est.inclinacao = (est.inclinacao ?? -2) + (e.key === 'ArrowUp' ? 0.1 : -0.1); agendar(); }
});
if (SIM) { est.bruto = 90; est.inclinacao = -2.3; }
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js?v=5').catch(() => {});
agendar();
window.__telemetroOk = true;   // sinal para o aviso de "não carregou" do index.html
