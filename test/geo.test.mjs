// Rodar: node --test test/
import test from 'node:test';
import assert from 'node:assert/strict';
import { distancia, rumo, destino, angDiff, normDeg, desvioLateral, meiaLarguraCone,
  metrosPorPixel, erroDistanciaMapa, suavizarRumo, formatarDist, formatarErro, cardeal,
  moverRegua, mediaGPS, zonaMorta, elevacaoCamera, ondeBate, anguloPara, faixaInclinacao } from '../geo.js';
import { declinacao } from '../declinacao.js';

test('declinação magnética em Três Corações ≈ −22,6° (WMM-2025)', () => {
  perto(declinacao(-21.6947, -45.2553, new Date('2026-12-17')), -22.6, 0.3);
});

const perto = (a, b, tol) => assert.ok(Math.abs(a - b) <= tol, `${a} não está a ±${tol} de ${b}`);

test('distância: 1 grau de latitude ≈ 111,2 km', () => {
  perto(distancia(-21.69, -45.25, -20.69, -45.25), 111195, 50);
});

test('distância: ponto a ponto igual = 0', () => {
  assert.equal(distancia(-21.69, -45.25, -21.69, -45.25), 0);
});

test('destino e distância são inversos (1,5 km em vários rumos)', () => {
  for (const r of [0, 37, 90, 181, 270, 359]) {
    const [la, lo] = destino(-21.695, -45.253, r, 1500);
    perto(distancia(-21.695, -45.253, la, lo), 1500, 0.01);
    perto(Math.abs(angDiff(r, rumo(-21.695, -45.253, la, lo))), 0, 0.001);
  }
});

test('rumo: norte, leste, sul, oeste', () => {
  perto(rumo(0, 0, 1, 0), 0, 1e-9);
  perto(rumo(0, 0, 0, 1), 90, 1e-9);
  perto(rumo(0, 0, -1, 0), 180, 1e-9);
  perto(rumo(0, 0, 0, -1), 270, 1e-9);
});

test('angDiff atravessa o norte', () => {
  assert.equal(angDiff(350, 10), 20);
  assert.equal(angDiff(10, 350), -20);
  assert.equal(normDeg(-30), 330);
});

test('desvio lateral e cone de incerteza', () => {
  perto(desvioLateral(1500, 95, 90), 130.7, 0.2);       // 5° a 1,5 km ≈ 131 m
  perto(meiaLarguraCone(1500, 5), 131.2, 0.2);
});

test('metros por pixel no equador, zoom 0 e 17', () => {
  perto(metrosPorPixel(0, 0), 156543.03, 0.01);
  perto(metrosPorPixel(0, 17), 1.194, 0.001);
});

test('erro de distância combina GPS e toque', () => {
  // posição fixada (3 m) e zoom 17 em Três Corações: toque ≈ 6 px × 1,11 m
  const e = erroDistanciaMapa({ erroPosicao: 3, lat: -21.69, zoom: 17 });
  perto(e, 7.3, 0.3);
  // GPS ruim domina
  perto(erroDistanciaMapa({ erroPosicao: 40, lat: -21.69, zoom: 17 }), 40.6, 0.3);
});

test('suavização circular não salta no norte', () => {
  const v = suavizarRumo(355, 5, 0.5);
  assert.ok(v === 0 || Math.abs(angDiff(0, v)) < 1e-9);
});

test('régua: precisa perto de 1,5 km e limitada', () => {
  perto(moverRegua(1500, 1) - 1500, 4.5, 0.1);         // 1 px ≈ 4,5 m a 1,5 km
  assert.equal(moverRegua(20, -5000), 10);
  assert.equal(moverRegua(4000, 5000), 5000);
  perto(moverRegua(moverRegua(800, 120), -120), 800, 1e-9);
});

test('média do GPS pesa as leituras boas', () => {
  const m = mediaGPS([{ lat: -21.69, lon: -45.25, acc: 5 }, { lat: -21.70, lon: -45.26, acc: 50 }]);
  assert.ok(Math.abs(m.lat + 21.69) < 0.0002);
  assert.equal(m.erro, 5);
  assert.equal(mediaGPS([]), null);
});

test('zona morta segura o rumo no tripé', () => {
  assert.equal(zonaMorta(100, 100.4), 100);
  assert.equal(zonaMorta(100, 101), 101);
  assert.equal(zonaMorta(359.8, 0.2), 359.8);
});

const plano = Array.from({ length: 101 }, (_, i) => ({ d: i * 30, z: 870 }));

test('inclinação: em pé = 0°, deitado = −90°, inclinado para baixo = negativo', () => {
  perto(elevacaoCamera(90, 0), 0, 1e-9);
  perto(elevacaoCamera(0, 0), -90, 1e-9);
  perto(elevacaoCamera(88, 0), -2, 1e-9);
  perto(elevacaoCamera(93, 0), 3, 1e-9);
});

test('terreno plano: 6 m de altura e 2,29° para baixo ≈ 150 m', () => {
  perto(ondeBate(plano, 876, -2.2906), 150, 1);
});

test('mirando no horizonte ou acima: infinito', () => {
  assert.equal(ondeBate(plano, 876, 0), Infinity);
  assert.equal(ondeBate(plano, 876, 1), Infinity);
});

test('morro na frente: a visada para no morro', () => {
  const morro = plano.map(p => ({ d: p.d, z: p.d >= 600 ? 870 + (p.d - 600) * 0.2 : 870 }));
  const d = ondeBate(morro, 876, -0.2);       // no plano iria a ~1,7 km
  assert.ok(d > 600 && d < 700, `bateu em ${d}`);
});

test('anguloPara é o inverso de ondeBate', () => {
  for (const d of [80, 150, 420, 900]) perto(ondeBate(plano, 876, anguloPara(plano, 876, d)), d, 0.5);
});

test('faixa honesta cresce com a distância', () => {
  const f150 = faixaInclinacao(plano, 876, anguloPara(plano, 876, 150), 0.2);
  const f500 = faixaInclinacao(plano, 876, anguloPara(plano, 876, 500), 0.2);
  assert.ok(f150.max - f150.min < 30, `150 m: ${f150.min}–${f150.max}`);
  assert.ok(f500.max - f500.min > 200, `500 m: ${f500.min}–${f500.max}`);
});

test('formatação honesta', () => {
  assert.equal(formatarDist(823, 7), '≈ 825 m');
  assert.equal(formatarDist(1237, 8), '≈ 1,24 km');
  assert.equal(formatarErro(7.3), '± 10 m');
  assert.equal(formatarErro(132), '± 150 m');
  assert.equal(cardeal(44), 'NE');
});
