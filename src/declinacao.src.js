// Declinação magnética (WMM-2025) para converter o norte da bússola em norte verdadeiro.
import geomagnetism from 'geomagnetism';
let modelo = null;
export function declinacao(lat, lon, data = new Date()) {
  if (!modelo) modelo = geomagnetism.model(data);
  return modelo.point([lat, lon]).decl; // graus, positivo = leste
}
