/**
 * Módulo Utils: Helpers
 * Funções puras reutilizáveis: clamp, lerp, distance,
 * random range, conversão de unidades, validações.
 */
export function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

export function lerp(a, b, t) {
  return a + (b - a) * t;
}

export function randomRange(min, max) {
  return Math.random() * (max - min) + min;
}

export function distance(a, b) {
  const dx = a.x - b.x;
  const dz = a.z - b.z;
  return Math.sqrt(dx * dx + dz * dz);
}

export default class Helpers {
  // Classe agregadora opcional para consistência
}
