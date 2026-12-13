/* ============================================================================
 * generar-ejemplos-hmm.js  ·  PARTE 3 (Archivos y salidas)
 *
 * Define 5 modelos ocultos de Markov de ejemplo (2, 3, 4, 5 y 6 estados) y genera:
 *   - ejemplos-hmm/*.json                    los modelos en el formato documentado
 *   - ejemplos-hmm/resultados-esperados.json resultados calculados por ENUMERACIÓN de
 *                                            todas las trayectorias (método independiente
 *                                            de Forward, Viterbi y Baum-Welch)
 *   - js/archivos/ejemplos-hmm-data.js       los mismos ejemplos embebidos para el menú
 *                                            "Ejemplos" (la página funciona con doble clic)
 *
 * Uso:   node herramientas/generar-ejemplos-hmm.js
 * ========================================================================== */
'use strict';
const fs = require('fs');
const path = require('path');

require('../js/nucleo/hmm.js');
require('../js/archivos/hmm-almacenamiento.js');
const RB = globalThis.RB;
const H = RB.Hmm;
const raiz = path.join(__dirname, '..');

// Generador pseudoaleatorio con semilla: los ejemplos salen idénticos cada vez
function mulberry32(a) {
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function muestrear(m, T, rnd) {
  const elegir = (p) => {
    let u = rnd();
    for (let i = 0; i < p.length; i++) {
      u -= p[i];
      if (u < 0) return i;
    }
    return p.length - 1;
  };
  let q = elegir(m.pi);
  const o = [];
  for (let t = 0; t < T; t++) {
    o.push(m.simbolos[elegir(m.B[q])]);
    q = elegir(m.A[q]);
  }
  return o;
}

const EJEMPLOS = [
  /* ------------------------------------------------------------ 1 · 2 estados */
  {
    archivo: 'ejemplo1-2-estados-clima-paraguas.json',
    titulo: 'Ejemplo 1 · Clima y paraguas (2 estados)',
    problema: 'evaluacion',
    modelo: {
      nombre: 'Clima y paraguas',
      descripcion: 'Un guardia de un edificio sin ventanas ve cada día si los visitantes traen paraguas; el clima (oculto) es Soleado o Lluvioso.',
      estados: ['Soleado', 'Lluvioso'],
      simbolos: ['Sin paraguas', 'Con paraguas'],
      pi: [0.6, 0.4],
      A: [[0.7, 0.3], [0.4, 0.6]],
      B: [[0.9, 0.1], [0.2, 0.8]]
    },
    principal: ['Sin paraguas', 'Con paraguas'],
    otras: 2,
    largo: 5,
    semilla: 11
  },
  /* ------------------------------------------------------------ 2 · 3 estados */
  {
    archivo: 'ejemplo2-3-estados-actividades.json',
    titulo: 'Ejemplo 2 · Clima y actividades (3 estados)',
    problema: 'decodificacion',
    modelo: {
      nombre: 'Clima y actividades',
      descripcion: 'Se conoce lo que hace una persona cada día (caminar, comprar o limpiar) y se quiere deducir el clima oculto.',
      estados: ['Soleado', 'Nublado', 'Lluvioso'],
      simbolos: ['Caminar', 'Comprar', 'Limpiar'],
      pi: [0.5, 0.3, 0.2],
      A: [[0.6, 0.3, 0.1], [0.3, 0.4, 0.3], [0.2, 0.3, 0.5]],
      B: [[0.6, 0.3, 0.1], [0.3, 0.4, 0.3], [0.1, 0.3, 0.6]]
    },
    principal: ['Caminar', 'Caminar', 'Comprar', 'Limpiar', 'Limpiar'],
    otras: 2,
    largo: 6,
    semilla: 22
  },
  /* ------------------------------------------------------------ 3 · 4 estados */
  {
    archivo: 'ejemplo3-4-estados-maquina.json',
    titulo: 'Ejemplo 3 · Desgaste de una máquina (4 estados)',
    problema: 'aprendizaje',
    modelo: {
      nombre: 'Desgaste de una máquina',
      descripcion: 'El estado interno de la máquina (Nueva, Buena, Desgastada, Falla) no se ve; solo se mide el sonido del sensor.',
      estados: ['Nueva', 'Buena', 'Desgastada', 'Falla'],
      simbolos: ['Silencio', 'Zumbido', 'Vibración'],
      pi: [0.7, 0.2, 0.1, 0],
      A: [[0.8, 0.15, 0.05, 0], [0, 0.7, 0.25, 0.05], [0, 0, 0.7, 0.3], [0, 0, 0, 1]],
      B: [[0.8, 0.15, 0.05], [0.5, 0.4, 0.1], [0.2, 0.4, 0.4], [0.05, 0.25, 0.7]]
    },
    principal: ['Silencio', 'Silencio', 'Zumbido', 'Vibración', 'Vibración'],
    otras: 3,
    largo: 6,
    semilla: 33
  },
  /* ------------------------------------------------------------ 4 · 5 estados */
  {
    archivo: 'ejemplo4-5-estados-guia-ejercicio7.json',
    titulo: 'Ejemplo 4 · Ejercicio 7 de la guía (5 estados)',
    problema: 'evaluacion',
    modelo: {
      nombre: 'Guía ejercicio 7',
      descripcion:
        'Modelo del ejercicio 7 de la guía de estudio (5 estados, 3 símbolos, π uniforme), observación v2, v1, v3, v2. Resultado correcto P(O|λ)=0.00909798 (la guía usa b₂(v1)=0.6 en un paso y obtiene 0.01173, pero la fila del estado 2 de B es 0.2, 0.4, 0.4).',
      estados: ['S1', 'S2', 'S3', 'S4', 'S5'],
      simbolos: ['v1', 'v2', 'v3'],
      pi: [0.2, 0.2, 0.2, 0.2, 0.2],
      A: [
        [0.4, 0.3, 0.1, 0.1, 0.1],
        [0.2, 0.4, 0.1, 0.2, 0.1],
        [0.1, 0.1, 0.5, 0.2, 0.1],
        [0.1, 0.2, 0.2, 0.4, 0.1],
        [0.05, 0.05, 0.1, 0.1, 0.7]
      ],
      B: [[0.5, 0.3, 0.2], [0.2, 0.4, 0.4], [0.6, 0.3, 0.1], [0.4, 0.4, 0.2], [0.7, 0.2, 0.1]]
    },
    principal: ['v2', 'v1', 'v3', 'v2'],
    otras: 2,
    largo: 5,
    semilla: 44
  },
  /* ------------------------------------------------------------ 5 · 6 estados */
  {
    archivo: 'ejemplo5-6-estados-guia-ejercicio8.json',
    titulo: 'Ejemplo 5 · Ejercicio 8 de la guía (6 estados)',
    problema: 'decodificacion',
    modelo: {
      nombre: 'Guía ejercicio 8',
      descripcion:
        'Modelo del ejercicio 8 de la guía de estudio (6 estados, 4 símbolos), observación v3, v1, v4, v2. El camino más probable es S1, S1, S1, S1 con probabilidad 0.0001125.',
      estados: ['S1', 'S2', 'S3', 'S4', 'S5', 'S6'],
      simbolos: ['v1', 'v2', 'v3', 'v4'],
      pi: [0.25, 0.2, 0.2, 0.15, 0.1, 0.1],
      A: [
        [0.5, 0.3, 0.1, 0.05, 0.03, 0.02],
        [0.2, 0.4, 0.2, 0.1, 0.05, 0.05],
        [0.1, 0.2, 0.4, 0.15, 0.1, 0.05],
        [0.05, 0.1, 0.15, 0.5, 0.15, 0.05],
        [0.03, 0.05, 0.1, 0.2, 0.5, 0.12],
        [0.02, 0.03, 0.05, 0.1, 0.2, 0.6]
      ],
      B: [
        [0.3, 0.3, 0.2, 0.2],
        [0.2, 0.4, 0.2, 0.2],
        [0.2, 0.2, 0.4, 0.2],
        [0.2, 0.2, 0.2, 0.4],
        [0.15, 0.25, 0.3, 0.3],
        [0.1, 0.2, 0.3, 0.4]
      ]
    },
    principal: ['v3', 'v1', 'v4', 'v2'],
    otras: 2,
    largo: 5,
    semilla: 55
  }
];

const ITER_APRENDIZAJE = 20;
const esperados = [];
const embebidos = [];

fs.mkdirSync(path.join(raiz, 'ejemplos-hmm'), { recursive: true });

EJEMPLOS.forEach((ej, k) => {
  const m = H.crearHmm(ej.modelo.nombre, ej.modelo.estados.length, ej.modelo.simbolos.length);
  Object.assign(m, JSON.parse(JSON.stringify(ej.modelo)));
  const v = H.validar(m);
  if (!v.ok) throw new Error(`${ej.archivo}: ${v.errores.join('; ')}`);

  // secuencias de aprendizaje: la principal más algunas muestreadas del propio modelo
  const rnd = mulberry32(ej.semilla);
  const secuencias = [ej.principal];
  for (let i = 0; i < ej.otras; i++) secuencias.push(muestrear(m, ej.largo, rnd));

  // posiciones del diagrama: círculo (se recalculan en la interfaz si faltan, se dejan fuera)
  const texto = RB.HmmAlmacenamiento.serializar(m, { secuencias, problema: ej.problema });
  // comprobar que el archivo se puede volver a leer
  const lectura = RB.HmmAlmacenamiento.deserializar(texto);
  if (!lectura.ok) throw new Error(`${ej.archivo} no se puede leer: ${lectura.errores.join('; ')}`);
  fs.writeFileSync(path.join(raiz, 'ejemplos-hmm', ej.archivo), texto, 'utf8');

  // resultados esperados por ENUMERACIÓN
  const idx = secuencias.map((s) => H.indicesDeNombres(m, s));
  const obs = idx[0];
  const enu = H.enumerarTrayectorias(m, obs, true);
  if (!enu.disponible) throw new Error(`${ej.archivo}: demasiadas trayectorias para enumerar`);
  const bw = H.baumWelch(m, idx, { maxIter: ITER_APRENDIZAJE, tol: 0 });
  // log-verosimilitud del modelo final calculada por enumeración (independiente de Forward)
  let logEnum = 0;
  idx.forEach((s) => {
    const e = H.enumerarTrayectorias(bw.modelo, s);
    if (!e.disponible) throw new Error('no se puede enumerar para verificar el aprendizaje');
    logEnum += Math.log(e.pO);
  });
  const ultima = bw.iteraciones[bw.iteraciones.length - 1].logVerosimilitud;
  if (Math.abs(ultima - logEnum) > 1e-8) throw new Error(`${ej.archivo}: log-verosimilitud final ${ultima} ≠ enumeración ${logEnum}`);

  esperados.push({
    archivo: ej.archivo,
    estados: m.estados.length,
    simbolos: m.simbolos.length,
    metodo: 'enumeración de las ' + enu.total + ' trayectorias posibles',
    observacion: ej.principal,
    evaluacion: { pO: enu.pO },
    decodificacion: { camino: enu.mejor.map((i) => m.estados[i]), probabilidad: enu.mejorP },
    aprendizaje: { secuencias: secuencias.length, iteraciones: ITER_APRENDIZAJE, logVerosimilitudFinal: logEnum }
  });
  embebidos.push({
    id: 'hmm' + (k + 1),
    titulo: ej.titulo,
    estados: m.estados.length,
    problema: ej.problema,
    modelo: lectura.modelo,
    secuencias,
    principal: ej.principal
  });
  console.log(`✓ ${ej.archivo}  (N=${m.estados.length}, M=${m.simbolos.length}, P(O|λ)=${enu.pO.toPrecision(8)}, camino ${enu.mejor.map((i) => m.estados[i]).join('-')})`);
});

fs.writeFileSync(
  path.join(raiz, 'ejemplos-hmm', 'resultados-esperados.json'),
  JSON.stringify(
    { descripcion: 'Resultados de referencia calculados por enumeración de todas las trayectorias, para comparar con Forward, Viterbi y Baum-Welch.', ejemplos: esperados },
    null,
    2
  ) + '\n',
  'utf8'
);
fs.writeFileSync(
  path.join(raiz, 'js', 'archivos', 'ejemplos-hmm-data.js'),
  '/* Archivo GENERADO por herramientas/generar-ejemplos-hmm.js — no editar a mano. */\nwindow.RB = window.RB || {};\nwindow.RB.EJEMPLOS_HMM = ' +
    JSON.stringify(embebidos, null, 1) +
    ';\n',
  'utf8'
);
console.log('\nListo: ejemplos-hmm/ y js/archivos/ejemplos-hmm-data.js');
