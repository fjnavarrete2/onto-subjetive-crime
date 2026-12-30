// Semántica de los símbolos de opinión, en correspondencia con
// ontology.util (Report.mapBelief y Report.mapUncertainty).
//
// Un símbolo es <creencia><incertidumbre>. La creencia es T, X o F, y se
// omite cuando es T. La incertidumbre es uno de los cinco niveles de abajo.
// El base rate es 0,5 en toda la librería.

export const BASE_RATE = 0.5;

const INCERTIDUMBRE = {
  '!': 0.0,
  '~': 0.2,
  '?': 0.5,
  '??': 0.8,
  '???': 1.0,
};

// Pares [símbolo, clave de traducción] en el orden en que se ofrecen.
export const OPCIONES_OPINION = [
  ['!',   'cierto'],
  ['~',   'ligeramente_dudoso'],
  ['?',   'dudoso'],
  ['??',  'muy_dudoso'],
  ['???', 'completamente_inseguro'],
  ['X~',  'ligeramente_inseguro'],
  ['X?',  'inseguro'],
  ['X??', 'muy_inseguro'],
  ['F?',  'podria_ser_falso'],
  ['F~',  'posiblemente_falso'],
  ['F!',  'falso_confirmado'],
];

const CLAVE_POR_SIMBOLO = Object.fromEntries(OPCIONES_OPINION);

/** Clave de traducción de un símbolo, o null si no se reconoce. */
export function claveOpinion(simbolo) {
  return CLAVE_POR_SIMBOLO[(simbolo || '').trim()] ?? null;
}

/**
 * Descompone un símbolo en la opinión que representa.
 * Devuelve { b, d, u, a, proyeccion } o null si el símbolo no es válido.
 */
export function descomponerOpinion(simbolo) {
  const s = (simbolo || '').trim();
  if (!s) return null;

  const creencia = ['T', 'X', 'F'].includes(s[0]) ? s[0] : '';
  const resto = creencia ? s.slice(1) : s;

  const u = INCERTIDUMBRE[resto];
  if (u === undefined) return null;

  let b;
  if (creencia === 'X') b = (1 - u) / 2;
  else if (creencia === 'F') b = 0;
  else b = 1 - u;                       // T explícita o implícita

  const d = Math.max(0, 1 - b - u);
  return { b, d, u, a: BASE_RATE, proyeccion: b + BASE_RATE * u };
}

/** true si el elemento lleva opinión de algún revisor. */
export function tieneOpinion(simbolo) {
  return Boolean((simbolo || '').trim());
}
