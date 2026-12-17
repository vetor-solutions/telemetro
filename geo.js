// Fórmulas do Telêmetro da Janela (sem dependências; testadas em test/geo.test.mjs)
export const R_TERRA = 6371008.8; // raio médio da Terra, m
const rad = d => d * Math.PI / 180;
const deg = r => r * 180 / Math.PI;

/** Normaliza ângulo para 0..360 */
export function normDeg(a) { return ((a % 360) + 360) % 360; }

/** Diferença angular b - a em -180..180 */
export function angDiff(a, b) { return ((b - a + 540) % 360) - 180; }

/** Distância em metros (haversine) */
export function distancia(lat1, lon1, lat2, lon2) {
  const dLat = rad(lat2 - lat1), dLon = rad(lon2 - lon1);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.sin(dLon / 2) ** 2;
  return 2 * R_TERRA * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** Rumo inicial de 1 para 2, graus a partir do norte verdadeiro (0..360) */
export function rumo(lat1, lon1, lat2, lon2) {
  const p1 = rad(lat1), p2 = rad(lat2), dl = rad(lon2 - lon1);
  const y = Math.sin(dl) * Math.cos(p2);
  const x = Math.cos(p1) * Math.sin(p2) - Math.sin(p1) * Math.cos(p2) * Math.cos(dl);
  return normDeg(deg(Math.atan2(y, x)));
}

/** Ponto a dist metros de (lat,lon) no rumo dado: [lat, lon] */
export function destino(lat, lon, rumoGraus, dist) {
  const d = dist / R_TERRA, b = rad(rumoGraus), p1 = rad(lat), l1 = rad(lon);
  const p2 = Math.asin(Math.sin(p1) * Math.cos(d) + Math.cos(p1) * Math.sin(d) * Math.cos(b));
  const l2 = l1 + Math.atan2(Math.sin(b) * Math.sin(d) * Math.cos(p1), Math.cos(d) - Math.sin(p1) * Math.sin(p2));
  return [deg(p2), ((deg(l2) + 540) % 360) - 180];
}

/** Desvio lateral (m) de um ponto a dist metros, rumo r, em relação à linha de visada de rumo h */
export function desvioLateral(dist, r, h) { return dist * Math.sin(rad(angDiff(h, r))); }

/** Largura (m) da faixa de incerteza da bússola a uma distância: ±erroGraus */
export function meiaLarguraCone(dist, erroGraus) { return dist * Math.tan(rad(erroGraus)); }

/** Metros por pixel CSS no mapa Web Mercator (tiles 256) */
export function metrosPorPixel(lat, zoom) { return 156543.03392 * Math.cos(rad(lat)) / 2 ** zoom; }

/**
 * Erro estimado (±m, ~1 desvio) da distância medida tocando no mapa:
 * posição do observador (precisão do GPS ou ~3 m se fixada à mão) combinada
 * com a imprecisão do toque (dedo ≈ 6 px na escala do mapa).
 */
export function erroDistanciaMapa({ erroPosicao, lat, zoom, pxToque = 6 }) {
  const eToque = pxToque * metrosPorPixel(lat, zoom);
  return Math.sqrt(erroPosicao ** 2 + eToque ** 2);
}

/** Média circular suave para bússola: retorna novo valor filtrado */
export function suavizarRumo(anterior, novo, k = 0.2) {
  if (anterior == null || Number.isNaN(anterior)) return normDeg(novo);
  return normDeg(anterior + k * angDiff(anterior, novo));
}

/** Arredonda de forma honesta: passo conforme o tamanho do erro */
export function arredondar(m, erro = 0) {
  const passo = erro >= 100 ? 50 : erro >= 20 || m >= 1000 ? 10 : 5;
  return Math.round(m / passo) * passo;
}

/** "≈ 1,24 km" / "≈ 820 m" */
export function formatarDist(m, erro = 0) {
  const v = arredondar(m, erro);
  if (v >= 1000) return '≈ ' + (v / 1000).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' km';
  return '≈ ' + v.toLocaleString('pt-BR') + ' m';
}

export function formatarErro(e) {
  const v = e >= 100 ? Math.ceil(e / 50) * 50 : e >= 20 ? Math.ceil(e / 10) * 10 : Math.max(5, Math.ceil(e / 5) * 5);
  return '± ' + v.toLocaleString('pt-BR') + ' m';
}

/** Régua: arrastar dx pixels muda a distância em proporção (1 px ≈ 0,3%), entre min e max */
export function moverRegua(dist, dx, min = 10, max = 5000) {
  return Math.min(max, Math.max(min, dist * Math.exp(dx * 0.003)));
}

/**
 * Média das leituras de GPS com o celular parado (tripé), pesada pela precisão.
 * leituras: [{lat, lon, acc}]. Erro informado = a melhor precisão vista (sem prometer mais que isso).
 */
export function mediaGPS(leituras) {
  if (!leituras.length) return null;
  let sw = 0, la = 0, lo = 0, melhor = Infinity;
  for (const { lat, lon, acc } of leituras) {
    const w = 1 / Math.max(acc, 1) ** 2; sw += w; la += lat * w; lo += lon * w; melhor = Math.min(melhor, acc);
  }
  return { lat: la / sw, lon: lo / sw, erro: Math.max(3, melhor) };
}

/** Filtro para tripé: só muda o rumo exibido se a variação passar da zona morta */
export function zonaMorta(exibido, novo, limite = 0.6) {
  if (exibido == null) return novo;
  return Math.abs(angDiff(exibido, novo)) > limite ? novo : exibido;
}

/** Rumo cardeal curto em pt-BR */
export function cardeal(g) {
  const n = ['N', 'NNE', 'NE', 'ENE', 'L', 'ESE', 'SE', 'SSE', 'S', 'SSO', 'SO', 'OSO', 'O', 'ONO', 'NO', 'NNO'];
  return n[Math.round(normDeg(g) / 22.5) % 16];
}
