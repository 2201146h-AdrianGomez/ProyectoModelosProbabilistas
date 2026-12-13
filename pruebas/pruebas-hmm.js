/* ============================================================================
 * pruebas-hmm.js  ·  PARTE 1 (Núcleo)
 *
 * Pruebas automáticas de los tres algoritmos de HMM, sin dependencias.
 *   Uso:   node pruebas/pruebas-hmm.js
 *
 * Qué comprueban:
 *   A. Validaciones del modelo y de las secuencias.
 *   B. Cálculos hechos A MANO (un HMM de 2 estados) y ejercicios de la guía de estudio.
 *   C. Forward, Backward, Viterbi y Baum-Welch contra la enumeración de todas las
 *      trayectorias, en 300 HMM aleatorios.
 *   D. Secuencias largas (escalamiento) contra un cálculo independiente en logaritmos.
 *   E. Casos límite: secuencias imposibles, modelo simétrico, empates.
 *   F. Los ejemplos de ejemplos-hmm/ (si existen) con sus resultados esperados.
 * ========================================================================== */
'use strict';
const fs = require('fs');
const path = require('path');

require('../js/nucleo/hmm.js');
const RB = globalThis.RB;
const H = RB.Hmm;

let total = 0;
let fallos = 0;
function prueba(nombre, fn) {
  total++;
  try {
    fn();
    console.log('  ✓ ' + nombre);
  } catch (e) {
    fallos++;
    console.log('  ✗ ' + nombre + '\n      ' + e.message);
  }
}
function afirmar(cond, msg) {
  if (!cond) throw new Error(msg || 'la condición es falsa');
}
function cerca(a, b, tol, msg) {
  if (!(Math.abs(a - b) <= tol)) throw new Error(`${msg || 'valores distintos'}: ${a} vs ${b} (tolerancia ${tol})`);
}
function cercaRel(a, b, tol, msg) {
  const d = Math.abs(a - b) / Math.max(Math.abs(a), Math.abs(b), 1e-300);
  if (!(d <= tol)) throw new Error(`${msg || 'valores distintos'}: ${a} vs ${b} (dif. relativa ${d})`);
}
function secciones(t) {
  console.log('\n' + t);
}

// Generador pseudoaleatorio con semilla (para que las pruebas sean repetibles)
function mulberry32(a) {
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function filaAleatoria(rnd, n, conCeros) {
  let v = Array.from({ length: n }, () => (conCeros && rnd() < 0.2 ? 0 : 0.05 + rnd()));
  if (v.every((x) => x === 0)) v[0] = 1;
  const s = v.reduce((a, b) => a + b, 0);
  return v.map((x) => x / s);
}
function hmmAleatorio(rnd, N, M, conCeros) {
  const m = H.crearHmm('aleatorio', N, M);
  m.pi = filaAleatoria(rnd, N, false);
  m.A = Array.from({ length: N }, () => filaAleatoria(rnd, N, conCeros));
  m.B = Array.from({ length: N }, () => filaAleatoria(rnd, M, false));
  return m;
}
const construir = (A, B, pi) => {
  const m = H.crearHmm('prueba', pi.length, B[0].length);
  m.A = A;
  m.B = B;
  m.pi = pi;
  return m;
};
const uniforme = (n, k) => Array.from({ length: n }, () => new Array(k).fill(1 / k));

/* ================================================================== A */
secciones('A. Validaciones');

prueba('un modelo uniforme recién creado es válido', () => {
  afirmar(H.validar(H.crearHmm('x', 3, 4)).ok);
});
prueba('menos de 2 estados o de 2 símbolos se rechaza', () => {
  afirmar(!H.validar(H.crearHmm('x', 1, 2)).ok);
  afirmar(!H.validar(H.crearHmm('x', 2, 1)).ok);
});
prueba('más de 10 estados o de 10 símbolos se rechaza', () => {
  afirmar(!H.validar(H.crearHmm('x', 11, 2)).ok);
  afirmar(!H.validar(H.crearHmm('x', 2, 11)).ok);
});
prueba('nombres de estados repetidos se rechazan', () => {
  const m = H.crearHmm('x', 2, 2);
  m.estados = ['Sol', 'sol'];
  const v = H.validar(m);
  afirmar(!v.ok && v.errores[0].toLowerCase().includes('sol'), v.errores.join('; '));
});
prueba('una fila de A que no suma 1 se rechaza y dice cuál', () => {
  const m = H.crearHmm('x', 2, 2);
  m.A[1] = [0.5, 0.2];
  const v = H.validar(m);
  afirmar(!v.ok && v.errores.some((e) => e.includes('suma 0.7') && e.includes('A')), v.errores.join('; '));
});
prueba('π y B también se validan', () => {
  const m = H.crearHmm('x', 2, 2);
  m.pi = [0.9, 0.9];
  afirmar(!H.validar(m).ok);
  const n = H.crearHmm('x', 2, 2);
  n.B[0] = [1.2, -0.2];
  afirmar(!H.validar(n).ok);
});
prueba('valores NaN o texto en las matrices se rechazan', () => {
  const m = H.crearHmm('x', 2, 2);
  m.A[0] = [NaN, 1];
  afirmar(!H.validar(m).ok);
  m.A[0] = ['0.5', 0.5];
  afirmar(!H.validar(m).ok);
});
prueba('una secuencia vacía, con símbolo inexistente o demasiado larga se rechaza', () => {
  const m = H.crearHmm('x', 2, 2);
  let msj = 0;
  [[], [0, 5], new Array(H.MAX_LONGITUD + 1).fill(0), [0.5]].forEach((s) => {
    try {
      H.forward(m, s);
    } catch (e) {
      msj++;
    }
  });
  afirmar(msj === 4);
});
prueba('indicesDeNombres traduce nombres de símbolos y avisa si no existe', () => {
  const m = H.crearHmm('x', 2, 3);
  m.simbolos = ['Baja', 'Media', 'Alta'];
  afirmar(H.indicesDeNombres(m, ['alta', 'Baja']).join() === '2,0');
  let lanzo = false;
  try {
    H.indicesDeNombres(m, ['Rara']);
  } catch (e) {
    lanzo = e.message.includes('Rara');
  }
  afirmar(lanzo);
});
prueba('el catálogo asigna: evaluación→Forward-Backward, decodificación→Viterbi, aprendizaje→Baum-Welch', () => {
  afirmar(H.algoritmoPara('evaluacion') === 'Forward-Backward');
  afirmar(H.algoritmoPara('decodificacion') === 'Viterbi');
  afirmar(H.algoritmoPara('aprendizaje') === 'Baum-Welch');
  afirmar(H.algoritmoPara('otro') === null);
});

/* ================================================================== B */
secciones('B. Cálculos a mano y ejercicios de la guía');

// HMM de 2 estados resuelto a mano:
//   π = (0.6, 0.4)   A = [[0.7, 0.3], [0.4, 0.6]]   B = [[0.9, 0.1], [0.2, 0.8]]   O = (0, 1)
//   α1 = (0.54, 0.08)
//   α2(1) = (0.54·0.7 + 0.08·0.4)·0.1 = 0.041      α2(2) = (0.54·0.3 + 0.08·0.6)·0.8 = 0.168
//   P(O) = 0.209
//   β1 = (0.7·0.1 + 0.3·0.8, 0.4·0.1 + 0.6·0.8) = (0.31, 0.52)
//   δ2(1) = máx(0.54·0.7, 0.08·0.4)·0.1 = 0.0378     δ2(2) = máx(0.54·0.3, 0.08·0.6)·0.8 = 0.1296
//   camino óptimo: (S1, S2) con probabilidad 0.1296
const MANO = construir([[0.7, 0.3], [0.4, 0.6]], [[0.9, 0.1], [0.2, 0.8]], [0.6, 0.4]);
const O_MANO = [0, 1];

prueba('Forward: α1 = (0.54, 0.08) y α2 = (0.041, 0.168)', () => {
  const f = H.forward(MANO, O_MANO);
  cerca(f.alpha[0][0], 0.54, 1e-12);
  cerca(f.alpha[0][1], 0.08, 1e-12);
  cerca(f.alpha[1][0], 0.041, 1e-12);
  cerca(f.alpha[1][1], 0.168, 1e-12);
});
prueba('Forward: P(O|λ) = 0.209', () => {
  cerca(H.forward(MANO, O_MANO).pO, 0.209, 1e-12);
});
prueba('Backward: β2 = (1, 1) y β1 = (0.31, 0.52)', () => {
  const b = H.backward(MANO, O_MANO).beta;
  cerca(b[1][0], 1, 1e-12);
  cerca(b[0][0], 0.31, 1e-12);
  cerca(b[0][1], 0.52, 1e-12);
});
prueba('Backward da la misma P(O|λ) que Forward: Σ πi·bi(O1)·β1(i) = 0.209', () => {
  const e = H.evaluar(MANO, O_MANO);
  cerca(e.pOBackward, 0.209, 1e-12);
});
prueba('Posteriores γ: γ1 = (0.54·0.31, 0.08·0.52)/0.209 y cada instante suma 1', () => {
  const e = H.evaluar(MANO, O_MANO);
  cerca(e.gamma[0][0], (0.54 * 0.31) / 0.209, 1e-12);
  cerca(e.gamma[0][1], (0.08 * 0.52) / 0.209, 1e-12);
  e.gamma.forEach((f) => cerca(f[0] + f[1], 1, 1e-12));
});
prueba('Viterbi: δ2 = (0.0378, 0.1296), camino (S1, S2) y P* = 0.1296', () => {
  const v = H.viterbi(MANO, O_MANO);
  cerca(v.delta[1][0], 0.0378, 1e-12);
  cerca(v.delta[1][1], 0.1296, 1e-12);
  afirmar(v.camino.join() === '0,1');
  cerca(v.pStar, 0.1296, 1e-12);
  afirmar(v.psi[1].join() === '0,0', 'ψ2 = ' + v.psi[1]);
});
prueba('Baum-Welch (1 iteración, a mano): π̄ = γ1 = (0.54·0.31, 0.08·0.52)/0.209', () => {
  const r = H.unaIteracion(MANO, [O_MANO]);
  cerca(r.modelo.pi[0], (0.54 * 0.31) / 0.209, 1e-12);
  cerca(r.modelo.pi[1], (0.08 * 0.52) / 0.209, 1e-12);
  // ā11 = ξ1(1,1) / γ1(1)   con  ξ1(i,j) = α1(i)·aij·bj(O2)·β2(j) / P(O)
  const xi11 = (0.54 * 0.7 * 0.1) / 0.209;
  const g1 = (0.54 * 0.31) / 0.209;
  cerca(r.modelo.A[0][0], xi11 / g1, 1e-12);
});

// --- Ejercicio 7 de la guía (evaluación, 5 estados) ---
const EJ7 = construir(
  [[0.4, 0.3, 0.1, 0.1, 0.1], [0.2, 0.4, 0.1, 0.2, 0.1], [0.1, 0.1, 0.5, 0.2, 0.1], [0.1, 0.2, 0.2, 0.4, 0.1], [0.05, 0.05, 0.1, 0.1, 0.7]],
  [[0.5, 0.3, 0.2], [0.2, 0.4, 0.4], [0.6, 0.3, 0.1], [0.4, 0.4, 0.2], [0.7, 0.2, 0.1]],
  [0.2, 0.2, 0.2, 0.2, 0.2]
);
prueba('Ejercicio 7 de la guía: α1 y α3 coinciden con los de la guía', () => {
  const f = H.forward(EJ7, [1, 0, 2, 1]);
  [0.06, 0.08, 0.06, 0.08, 0.04].forEach((v, i) => cerca(f.alpha[0][i], v, 1e-12));
  // α2(1), α2(3), α2(4), α2(5) coinciden con la guía; α2(2) se verifica en la prueba siguiente
  [0.028, null, 0.0384, 0.028, 0.0392].forEach((v, i) => v !== null && cerca(f.alpha[1][i], v, 1e-12, 'α2(' + (i + 1) + ')'));
});
prueba('Ejercicio 7: α2(2) = 0.074·b2(O1) = 0.074·0.2 = 0.0148 y P(O|λ) = 0.00909798 (suma exacta de las 625 trayectorias)', () => {
  // NOTA: la guía usa 0.6 como b2(O1), pero 0.6 es b3(O1); en la matriz B, la fila del estado 2 es (0.2, 0.4, 0.4).
  const f = H.forward(EJ7, [1, 0, 2, 1]);
  cerca(f.alpha[1][1], 0.0148, 1e-12);
  cerca(f.pO, 0.00909798, 1e-12);
  cerca(H.enumerarTrayectorias(EJ7, [1, 0, 2, 1]).pO, 0.00909798, 1e-12);
});

// --- Ejercicio 8 de la guía (decodificación, 6 estados) ---
const EJ8 = construir(
  [[0.5, 0.3, 0.1, 0.05, 0.03, 0.02], [0.2, 0.4, 0.2, 0.1, 0.05, 0.05], [0.1, 0.2, 0.4, 0.15, 0.1, 0.05], [0.05, 0.1, 0.15, 0.5, 0.15, 0.05], [0.03, 0.05, 0.1, 0.2, 0.5, 0.12], [0.02, 0.03, 0.05, 0.1, 0.2, 0.6]],
  [[0.3, 0.3, 0.2, 0.2], [0.2, 0.4, 0.2, 0.2], [0.2, 0.2, 0.4, 0.2], [0.2, 0.2, 0.2, 0.4], [0.15, 0.25, 0.3, 0.3], [0.1, 0.2, 0.3, 0.4]],
  [0.25, 0.2, 0.2, 0.15, 0.1, 0.1]
);
prueba('Ejercicio 8 de la guía: δ1…δ4 y camino óptimo (S1,S1,S1,S1) coinciden', () => {
  const v = H.viterbi(EJ8, [2, 0, 3, 1]);
  const guia = [
    [0.05, 0.04, 0.08, 0.03, 0.03, 0.03],
    [0.0075, 0.0032, 0.0064, 0.003, 0.00225, 0.0018],
    [0.00075, 0.00045, 0.000512, 0.0006, 0.0003375, 0.000432],
    [0.0001125, 0.00009, 0.00004096, 0.00006, 0.0000422, 0.00005184]
  ];
  guia.forEach((fila, t) => fila.forEach((x, i) => cerca(v.delta[t][i], x, t === 3 && i === 4 ? 1e-6 : 1e-12, `δ${t + 1}(${i + 1})`)));
  afirmar(v.camino.join() === '0,0,0,0', 'camino ' + v.camino);
  cerca(v.pStar, 0.0001125, 1e-12);
});

// --- Ejercicio 9 de la guía (aprendizaje, 7 estados, 1 iteración, parámetros uniformes) ---
prueba('Ejercicio 9 de la guía: tras 1 iteración B = (0.4, 0.4, 0.2) y π y A quedan uniformes', () => {
  const m = H.crearHmm('ej9', 7, 3);
  const r = H.baumWelch(m, [[0, 1, 2, 0, 1]], { maxIter: 1 });
  r.modelo.B.forEach((f) => {
    cerca(f[0], 0.4, 1e-12);
    cerca(f[1], 0.4, 1e-12);
    cerca(f[2], 0.2, 1e-12);
  });
  r.modelo.pi.forEach((x) => cerca(x, 1 / 7, 1e-12));
  r.modelo.A.forEach((f) => f.forEach((x) => cerca(x, 1 / 7, 1e-12)));
});
prueba('Ejercicio 9: con parámetros uniformes α_t(i) = 1/(7·3^t) (valores de la guía)', () => {
  const m = H.crearHmm('ej9', 7, 3);
  const f = H.forward(m, [0, 1, 2, 0, 1]);
  f.alpha.forEach((fila, t) => fila.forEach((x) => cerca(x, 1 / (7 * Math.pow(3, t + 1)), 1e-15)));
});

/* ================================================================== C */
secciones('C. HMM aleatorios: los tres algoritmos contra la enumeración de trayectorias');

const rnd = mulberry32(20261104);
const CASOS = [];
for (let k = 0; k < 300; k++) {
  const N = 2 + Math.floor(rnd() * 3); // 2…4
  const M = 2 + Math.floor(rnd() * 3); // 2…4
  const T = 1 + Math.floor(rnd() * 6); // 1…6
  const m = hmmAleatorio(rnd, N, M, k % 3 === 0);
  const obs = Array.from({ length: T }, () => Math.floor(rnd() * M));
  CASOS.push({ m, obs, N, M, T });
}
prueba('Forward = enumeración (300 modelos, error relativo < 1e-9)', () => {
  CASOS.forEach(({ m, obs }, k) => {
    const ref = H.enumerarTrayectorias(m, obs).pO;
    const f = H.forward(m, obs);
    if (ref === 0) afirmar(f.pO === 0, 'caso ' + k);
    else cercaRel(f.pO, ref, 1e-9, 'caso ' + k);
  });
});
prueba('Backward = Forward (la misma P(O|λ) calculada desde el final)', () => {
  CASOS.forEach(({ m, obs }, k) => {
    const e = H.evaluar(m, obs);
    if (e.imposible) return;
    cercaRel(e.pOBackward, e.pO, 1e-9, 'caso ' + k);
  });
});
prueba('γ (posteriores) = posteriores por enumeración', () => {
  CASOS.forEach(({ m, obs }, k) => {
    const e = H.evaluar(m, obs);
    if (e.imposible) return;
    const ref = H.enumerarTrayectorias(m, obs, true);
    e.gamma.forEach((fila, t) => fila.forEach((x, i) => cerca(x, ref.gamma[t][i], 1e-9, `caso ${k} γ${t + 1}(${i + 1})`)));
    fila_suma_1(e.gamma);
  });
  function fila_suma_1(g) {
    g.forEach((f) => cerca(f.reduce((a, b) => a + b, 0), 1, 1e-9));
  }
});
prueba('Viterbi: la probabilidad del camino coincide con la mejor trayectoria enumerada', () => {
  CASOS.forEach(({ m, obs }, k) => {
    const v = H.viterbi(m, obs);
    const ref = H.enumerarTrayectorias(m, obs);
    if (ref.mejorP === 0) return afirmar(v.imposible, 'caso ' + k);
    cercaRel(v.pStar, ref.mejorP, 1e-9, 'caso ' + k);
    cercaRel(H.probTrayectoria(m, obs, v.camino), ref.mejorP, 1e-9, 'camino del caso ' + k);
  });
});
prueba('Viterbi: P* ≤ P(O|λ) (una trayectoria no puede pesar más que la suma de todas)', () => {
  CASOS.forEach(({ m, obs }, k) => {
    const v = H.viterbi(m, obs);
    const f = H.forward(m, obs);
    afirmar(v.pStar <= f.pO * (1 + 1e-12), 'caso ' + k);
  });
});
prueba('Baum-Welch: una iteración = EM hecho con posteriores por enumeración (60 modelos)', () => {
  CASOS.filter((c) => H.enumerarTrayectorias(c.m, c.obs).pO > 0)
    .slice(0, 60)
    .forEach(({ m, obs }, k) => {
      const r = H.unaIteracion(m, [obs]);
      const ref = H.verificar(m, 'aprendizaje', null, { iteraciones: [], modelo: r.modelo, primera: r, secuencias: [obs] });
      afirmar(ref.comparaIteracion && ref.comparaIteracion.ok, 'caso ' + k + ' dif ' + (ref.comparaIteracion && ref.comparaIteracion.maxDiferencia));
    });
});
prueba('Baum-Welch con varias secuencias = EM por enumeración', () => {
  const r2 = mulberry32(7);
  for (let k = 0; k < 20; k++) {
    const m = hmmAleatorio(r2, 3, 3, false);
    const secs = [0, 1, 2].map(() => Array.from({ length: 2 + Math.floor(r2() * 4) }, () => Math.floor(r2() * 3)));
    const r = H.baumWelch(m, secs, { maxIter: 1 });
    const v = H.verificar(m, 'aprendizaje', null, r);
    afirmar(v.comparaIteracion && v.comparaIteracion.ok, 'caso ' + k);
  }
});
prueba('Baum-Welch: log P(O|λ) nunca baja entre iteraciones (60 modelos × 25 iteraciones)', () => {
  CASOS.filter((c) => c.T >= 3 && H.forward(c.m, c.obs).pO > 0)
    .slice(0, 60)
    .forEach(({ m, obs }, k) => {
      const r = H.baumWelch(m, [obs], { maxIter: 25, tol: 0 });
      r.iteraciones.forEach((it) => afirmar(it.mejora === null || it.mejora > -1e-9, `caso ${k} iteración ${it.n}: mejora ${it.mejora}`));
    });
});
prueba('Baum-Welch: π, A y B siguen sumando 1 después de aprender', () => {
  CASOS.filter((c) => c.T >= 2 && H.forward(c.m, c.obs).pO > 0)
    .slice(0, 60)
    .forEach(({ m, obs }, k) => {
      const r = H.baumWelch(m, [obs], { maxIter: 15 });
      afirmar(H.validar(r.modelo).ok, 'caso ' + k + ': ' + H.validar(r.modelo).errores.join('; '));
    });
});
prueba('Baum-Welch: aprende parámetros claros de unos datos generados por un modelo conocido', () => {
  const verdadero = construir([[0.9, 0.1], [0.2, 0.8]], [[0.8, 0.2], [0.1, 0.9]], [0.5, 0.5]);
  const r3 = mulberry32(99);
  const elegir = (p) => (r3() < p[0] ? 0 : 1);
  const secs = [];
  for (let s = 0; s < 30; s++) {
    let q = elegir(verdadero.pi);
    const o = [];
    for (let t = 0; t < 40; t++) {
      o.push(elegir(verdadero.B[q]));
      q = elegir(verdadero.A[q]);
    }
    secs.push(o);
  }
  const inicial = construir([[0.6, 0.4], [0.4, 0.6]], [[0.6, 0.4], [0.4, 0.6]], [0.5, 0.5]);
  const antes = H.logVerosimilitud(inicial, secs);
  const r = H.baumWelch(inicial, secs, { maxIter: 300, tol: 1e-9 });
  const despues = H.logVerosimilitud(r.modelo, secs);
  afirmar(despues > antes + 10, `no mejoró lo suficiente: ${antes} → ${despues}`);
  // el aprendizaje reconoce que el estado 1 se queda en sí mismo mucho tiempo
  afirmar(Math.max(r.modelo.A[0][0], r.modelo.A[1][1]) > 0.75, 'A aprendida: ' + JSON.stringify(r.modelo.A));
});

/* ================================================================== D */
secciones('D. Secuencias largas (escalamiento)');

// Forward en el dominio de logaritmos: referencia independiente
function logForward(m, obs) {
  const N = m.estados.length;
  const lse = (xs) => {
    const mx = Math.max(...xs);
    return mx === -Infinity ? -Infinity : mx + Math.log(xs.reduce((a, x) => a + Math.exp(x - mx), 0));
  };
  let la = m.pi.map((p, i) => Math.log(p) + Math.log(m.B[i][obs[0]]));
  for (let t = 1; t < obs.length; t++) {
    la = Array.from({ length: N }, (_, j) => lse(la.map((x, i) => x + Math.log(m.A[i][j]))) + Math.log(m.B[j][obs[t]]));
  }
  return lse(la);
}
function logViterbi(m, obs) {
  const N = m.estados.length;
  let ld = m.pi.map((p, i) => Math.log(p) + Math.log(m.B[i][obs[0]]));
  for (let t = 1; t < obs.length; t++) {
    ld = Array.from({ length: N }, (_, j) => Math.max(...ld.map((x, i) => x + Math.log(m.A[i][j]))) + Math.log(m.B[j][obs[t]]));
  }
  return Math.max(...ld);
}
const largo = (() => {
  const r4 = mulberry32(5);
  const m = hmmAleatorio(r4, 4, 3, false);
  // el símbolo 0 es raro en todos los estados: 200 repeticiones dan ~1e-340 (se desbordaría hacia 0 sin escalar)
  m.B = m.B.map(() => [0.02, 0.49, 0.49]);
  const obs = new Array(200).fill(0);
  return { m, obs };
})();
prueba('T = 200: Forward detecta la pérdida de cifras, escala y su log P(O|λ) coincide con el cálculo en logaritmos', () => {
  const f = H.forward(largo.m, largo.obs);
  afirmar(f.escalado, 'debía usar escalamiento');
  cerca(f.logPO, logForward(largo.m, largo.obs), 1e-8);
});
prueba('T = 200: Viterbi escalado: log P* coincide con el cálculo en logaritmos', () => {
  const v = H.viterbi(largo.m, largo.obs);
  afirmar(v.escalado && v.camino.length === 200);
  cerca(v.logPStar, logViterbi(largo.m, largo.obs), 1e-8);
  afirmar(v.logPStar <= H.forward(largo.m, largo.obs).logPO + 1e-9);
});
prueba('T = 200: Backward escalado da γ que suman 1 en cada instante', () => {
  const e = H.evaluar(largo.m, largo.obs);
  afirmar(e.escalado);
  e.gamma.forEach((f) => cerca(f.reduce((a, b) => a + b, 0), 1, 1e-9));
});
prueba('T = 200: Baum-Welch sube la log-verosimilitud sin perder cifras', () => {
  const r = H.baumWelch(largo.m, [largo.obs], { maxIter: 10, tol: 0 });
  r.iteraciones.forEach((it) => afirmar(isFinite(it.logVerosimilitud) && (it.mejora === null || it.mejora > -1e-8)));
  afirmar(r.iteraciones[r.iteraciones.length - 1].logVerosimilitud > r.iteraciones[0].logVerosimilitud);
});
prueba('una secuencia corta NO se escala (los números son los de libro)', () => {
  afirmar(!H.forward(MANO, O_MANO).escalado && !H.viterbi(MANO, O_MANO).escalado);
});

/* ================================================================== E */
secciones('E. Casos límite');

prueba('una secuencia imposible (probabilidad 0) se detecta en Forward y Viterbi', () => {
  const m = construir([[0.5, 0.5], [0.5, 0.5]], [[1, 0], [1, 0]], [0.5, 0.5]); // nunca emite el símbolo 1
  const f = H.forward(m, [0, 1]);
  afirmar(f.imposible && f.pO === 0);
  afirmar(H.viterbi(m, [0, 1]).imposible);
  afirmar(H.evaluar(m, [0, 1]).imposible);
});
prueba('Baum-Welch explica por qué no puede aprender con una secuencia imposible', () => {
  const m = construir([[0.5, 0.5], [0.5, 0.5]], [[1, 0], [1, 0]], [0.5, 0.5]);
  let msj = '';
  try {
    H.baumWelch(m, [[0, 1]], { maxIter: 3 });
  } catch (e) {
    msj = e.message;
  }
  afirmar(msj.includes('probabilidad 0'), msj);
});
prueba('una secuencia de longitud 1 funciona en los tres algoritmos', () => {
  const f = H.forward(MANO, [0]);
  cerca(f.pO, 0.6 * 0.9 + 0.4 * 0.2, 1e-12);
  afirmar(H.viterbi(MANO, [0]).camino.join() === '0');
  const r = H.baumWelch(MANO, [[0]], { maxIter: 3 });
  afirmar(H.validar(r.modelo).ok);
});
prueba('un modelo simétrico se detecta (Baum-Welch no puede romper la simetría)', () => {
  afirmar(H.esSimetrico(H.crearHmm('x', 3, 3)));
  afirmar(!H.esSimetrico(MANO));
  const r = H.baumWelch(H.crearHmm('x', 3, 3), [[0, 1, 2, 0, 1, 2]], { maxIter: 20 });
  // todas las filas de A siguen iguales entre sí
  afirmar(r.modelo.A.every((f) => f.every((x, k) => Math.abs(x - r.modelo.A[0][k]) < 1e-9)));
});
prueba('Viterbi resuelve empates a favor del estado de índice menor', () => {
  const m = construir([[0.5, 0.5], [0.5, 0.5]], [[0.5, 0.5], [0.5, 0.5]], [0.5, 0.5]);
  afirmar(H.viterbi(m, [0, 1, 0]).camino.join() === '0,0,0');
});
prueba('resolver() usa el algoritmo que corresponde a cada tipo de problema', () => {
  afirmar(H.resolver(MANO, 'evaluacion', O_MANO).algoritmo === 'Forward-Backward');
  afirmar(H.resolver(MANO, 'decodificacion', O_MANO).algoritmo === 'Viterbi');
  afirmar(H.resolver(MANO, 'aprendizaje', [O_MANO], { maxIter: 2 }).algoritmo === 'Baum-Welch');
  let lanzo = false;
  try {
    H.resolver(MANO, 'otro', O_MANO);
  } catch (e) {
    lanzo = true;
  }
  afirmar(lanzo);
});
prueba('resolver() rechaza un modelo inválido antes de calcular', () => {
  const m = H.crearHmm('x', 2, 2);
  m.A[0] = [0.9, 0.9];
  let msj = '';
  try {
    H.resolver(m, 'evaluacion', [0]);
  } catch (e) {
    msj = e.message;
  }
  afirmar(msj.includes('no es válido'), msj);
});
prueba('verificar() confirma Forward, Viterbi y Baum-Welch en el ejemplo hecho a mano', () => {
  const ev = H.verificar(MANO, 'evaluacion', O_MANO, H.evaluar(MANO, O_MANO));
  const de = H.verificar(MANO, 'decodificacion', O_MANO, H.viterbi(MANO, O_MANO));
  const ap = H.verificar(MANO, 'aprendizaje', null, H.baumWelch(MANO, [O_MANO], { maxIter: 5 }));
  afirmar(ev.ok && de.ok && ap.ok && ev.total === 4);
});
prueba('verificar() avisa cuando hay demasiadas trayectorias para enumerar', () => {
  const m = H.crearHmm('x', 5, 2);
  const obs = new Array(12).fill(0);
  const v = H.verificar(m, 'evaluacion', obs, H.evaluar(m, obs));
  afirmar(v.disponible === false && v.motivo.includes('trayectorias'));
});

/* ================================================================== F */
secciones('F. Ejemplos de ejemplos-hmm/');

const dirEj = path.join(__dirname, '..', 'ejemplos-hmm');
if (fs.existsSync(dirEj) && fs.existsSync(path.join(dirEj, 'resultados-esperados.json'))) {
  require('../js/archivos/hmm-almacenamiento.js');
  const esperados = JSON.parse(fs.readFileSync(path.join(dirEj, 'resultados-esperados.json'), 'utf8'));
  const archivos = fs.readdirSync(dirEj).filter((f) => /^ejemplo.*\.json$/.test(f)).sort();
  prueba('hay 5 ejemplos de HMM con distinto número de estados', () => {
    afirmar(archivos.length === 5, 'hay ' + archivos.length);
  });
  archivos.forEach((a) => {
    prueba(`${a}: se abre sin errores y el resultado coincide con lo esperado y con la enumeración`, () => {
      const r = RB.HmmAlmacenamiento.deserializar(fs.readFileSync(path.join(dirEj, a), 'utf8'));
      afirmar(r.ok, r.errores && r.errores.join('; '));
      const m = r.modelo;
      const esp = esperados.ejemplos.find((e) => e.archivo === a);
      afirmar(esp, 'sin resultado esperado');
      const secs = r.secuencias.map((s) => H.indicesDeNombres(m, s));
      const ev = H.verificar(m, 'evaluacion', secs[0], H.evaluar(m, secs[0]));
      afirmar(ev.ok, 'Forward no coincide con la enumeración');
      cercaRel(H.forward(m, secs[0]).pO, esp.evaluacion.pO, 1e-9, 'P(O|λ)');
      const v = H.viterbi(m, secs[0]);
      afirmar(H.verificar(m, 'decodificacion', secs[0], v).ok, 'Viterbi no coincide con la enumeración');
      afirmar(v.camino.map((i) => m.estados[i]).join() === esp.decodificacion.camino.join(), 'camino distinto: ' + v.camino.map((i) => m.estados[i]).join());
      const bw = H.baumWelch(m, secs, { maxIter: esp.aprendizaje.iteraciones });
      cerca(bw.iteraciones[bw.iteraciones.length - 1].logVerosimilitud, esp.aprendizaje.logVerosimilitudFinal, 1e-7, 'log-verosimilitud tras aprender');
      afirmar(H.verificar(m, 'aprendizaje', null, bw).ok, 'Baum-Welch no pasó la verificación');
    });
  });
} else {
  console.log('  (sin carpeta ejemplos-hmm/: se omite)');
}

/* ================================================================== G */
secciones('G. Archivos JSON de HMM');
require('../js/archivos/hmm-almacenamiento.js');
const HA = RB.HmmAlmacenamiento;
prueba('guardar y volver a abrir devuelve el mismo modelo y las mismas secuencias', () => {
  const m = H.crearHmm('Ida y vuelta', 3, 2);
  m.A = [[0.5, 0.25, 0.25], [0.1, 0.8, 0.1], [0, 0, 1]];
  m.simbolos = ['cara', 'cruz'];
  const r = HA.deserializar(HA.serializar(m, { secuencias: [['cara', 'cruz', 'cruz']], problema: 'aprendizaje' }));
  afirmar(r.ok, r.errores.join('; '));
  afirmar(JSON.stringify(r.modelo.A) === JSON.stringify(m.A) && r.modelo.simbolos.join() === 'cara,cruz');
  afirmar(r.secuencias[0].join() === 'cara,cruz,cruz' && r.problema === 'aprendizaje');
});
prueba('un archivo que no es JSON, o de otro formato, da un error claro', () => {
  afirmar(!HA.deserializar('{ no es json').ok);
  afirmar(HA.deserializar('{"formato":"otra-cosa","version":1}').errores[0].includes('no parece'));
  afirmar(HA.deserializar('{"formato":"red-bayesiana","version":1}').errores[0].includes('red bayesiana'));
});
prueba('un modelo con A que no suma 1 se rechaza al abrir', () => {
  const m = H.crearHmm('x', 2, 2);
  const obj = JSON.parse(HA.serializar(m));
  obj.A[0] = [0.9, 0.9];
  const r = HA.deserializar(JSON.stringify(obj));
  afirmar(!r.ok && r.errores[0].includes('suma'), r.errores.join('; '));
});
prueba('una secuencia con un símbolo desconocido se ignora con un aviso (el modelo sí se abre)', () => {
  const m = H.crearHmm('x', 2, 2);
  const r = HA.deserializar(HA.serializar(m, { secuencias: [['Símbolo 1'], ['Símbolo 1', 'Raro']] }));
  afirmar(r.ok && r.secuencias.length === 1 && r.avisos.length === 1, JSON.stringify(r));
});

/* ------------------------------------------------------------------ fin */
console.log(`\n${total - fallos}/${total} pruebas correctas${fallos ? ` — ${fallos} FALLARON` : ''}.`);
process.exit(fallos ? 1 : 0);
