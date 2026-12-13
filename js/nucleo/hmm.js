/* ============================================================================
 * hmm.js  ·  PARTE 1 (Núcleo)
 *
 * Modelos Ocultos de Markov (HMM) y sus TRES problemas clásicos:
 *
 *   1. EVALUACIÓN     ¿Qué tan probable es esta secuencia de observaciones?
 *                     → algoritmo FORWARD (con BACKWARD para comprobar y para
 *                       calcular las probabilidades posteriores γ).
 *   2. DECODIFICACIÓN ¿Cuál es la secuencia de estados ocultos más probable?
 *                     → algoritmo de VITERBI.
 *   3. APRENDIZAJE    ¿Qué parámetros hacen más probables los datos?
 *                     → algoritmo de BAUM-WELCH (EM).
 *
 * Un HMM es λ = (A, B, π):
 *   estados   nombres de los N estados ocultos
 *   simbolos  nombres de los M símbolos que se pueden observar
 *   pi[i]     P(q1 = Si)
 *   A[i][j]   P(q(t+1) = Sj | q(t) = Si)        (N × N, cada fila suma 1)
 *   B[j][k]   P(O(t) = vk   | q(t) = Sj)        (N × M, cada fila suma 1)
 *
 * Una SECUENCIA de observaciones es un arreglo de índices de símbolo
 * (0 … M-1). Con nombres, usar indicesDeNombres().
 *
 * Números muy pequeños: con secuencias largas, los productos de
 * probabilidades se salen del rango de los decimales del computador. Por eso
 * cada algoritmo primero calcula "a lo directo" (los mismos números que se
 * obtienen a mano) y, solo si detecta que se están perdiendo cifras, repite
 * el cálculo con ESCALAMIENTO (Rabiner, 1989) y avisa con `escalado: true`.
 *
 * Como en inferencia.js, también hay un método de REFERENCIA independiente
 * (enumerar todas las trayectorias de estados) para comprobar resultados.
 * ========================================================================== */
(function (root) {
  'use strict';
  const RB = (root.RB = root.RB || {});

  const MIN_ESTADOS = 2;
  const MAX_ESTADOS = 10;
  const MIN_SIMBOLOS = 2;
  const MAX_SIMBOLOS = 10;
  const MAX_LONGITUD = 200;
  const TOLERANCIA = 1e-6; // cuánto puede alejarse de 1 la suma de una fila
  const LIMITE_ENUMERACION = 3e6; // trayectorias que se enumeran como máximo
  const POCO = 1e-200; // por debajo de esto se considera que se están perdiendo cifras

  /* ------------------------------ catálogo de problemas ----------------------------- */

  // Lo usa la pantalla inicial: según el problema elegido, el programa decide el algoritmo.
  const PROBLEMAS = [
    {
      id: 'evaluacion',
      titulo: 'Evaluación',
      pregunta: '¿Qué tan probable es que el modelo produzca esta secuencia de observaciones?',
      algoritmo: 'Forward-Backward',
      resumen: 'Calcula P(O | λ) con el algoritmo Forward, lo comprueba con Backward y da la probabilidad de cada estado en cada instante (γ).',
      datos: 'Modelo λ y una secuencia de observaciones'
    },
    {
      id: 'decodificacion',
      titulo: 'Decodificación',
      pregunta: '¿Cuál es la secuencia de estados ocultos más probable para estas observaciones?',
      algoritmo: 'Viterbi',
      resumen: 'Encuentra la trayectoria de estados Q* que maximiza P(Q, O | λ) y su probabilidad.',
      datos: 'Modelo λ y una secuencia de observaciones'
    },
    {
      id: 'aprendizaje',
      titulo: 'Aprendizaje',
      pregunta: '¿Qué parámetros del modelo explican mejor las observaciones?',
      algoritmo: 'Baum-Welch',
      resumen: 'Ajusta A, B y π de forma iterativa (algoritmo EM) para que P(O | λ) crezca en cada iteración.',
      datos: 'Un modelo inicial y una o más secuencias de observaciones'
    }
  ];

  function algoritmoPara(idProblema) {
    const p = PROBLEMAS.find((x) => x.id === idProblema);
    return p ? p.algoritmo : null;
  }

  /* ------------------------------------ modelo ------------------------------------- */

  function filaUniforme(n) {
    return new Array(n).fill(1 / n);
  }

  function crearHmm(nombre, N, M) {
    N = N || 2;
    M = M || 2;
    return {
      nombre: nombre || 'Mi HMM',
      descripcion: '',
      estados: Array.from({ length: N }, (_, i) => 'Estado ' + (i + 1)),
      simbolos: Array.from({ length: M }, (_, k) => 'Símbolo ' + (k + 1)),
      pi: filaUniforme(N),
      A: Array.from({ length: N }, () => filaUniforme(N)),
      B: Array.from({ length: N }, () => filaUniforme(M)),
      posiciones: null,
      secuencias: [] // secuencias de ejemplo (nombres de símbolos), opcionales
    };
  }

  function clonar(m) {
    return JSON.parse(JSON.stringify(m));
  }

  const suma = (v) => v.reduce((a, b) => a + b, 0);

  function validar(m) {
    const errores = [];
    const N = (m.estados || []).length;
    const M = (m.simbolos || []).length;
    if (N < MIN_ESTADOS || N > MAX_ESTADOS) errores.push(`El modelo debe tener entre ${MIN_ESTADOS} y ${MAX_ESTADOS} estados ocultos (ahora tiene ${N}).`);
    if (M < MIN_SIMBOLOS || M > MAX_SIMBOLOS) errores.push(`El modelo debe tener entre ${MIN_SIMBOLOS} y ${MAX_SIMBOLOS} símbolos de observación (ahora tiene ${M}).`);
    const repetido = (lista) => lista.find((x, i) => lista.findIndex((y) => y.trim().toLowerCase() === x.trim().toLowerCase()) !== i);
    (m.estados || []).forEach((e, i) => {
      if (typeof e !== 'string' || !e.trim()) errores.push(`El estado ${i + 1} no tiene nombre.`);
    });
    (m.simbolos || []).forEach((e, i) => {
      if (typeof e !== 'string' || !e.trim()) errores.push(`El símbolo ${i + 1} no tiene nombre.`);
    });
    const re = repetido((m.estados || []).filter((x) => typeof x === 'string'));
    if (re !== undefined) errores.push(`Hay dos estados ocultos con el nombre "${re}".`);
    const rs = repetido((m.simbolos || []).filter((x) => typeof x === 'string'));
    if (rs !== undefined) errores.push(`Hay dos símbolos con el nombre "${rs}".`);
    if (errores.length) return { ok: false, errores };

    const filaValida = (fila, largo, etiqueta) => {
      if (!Array.isArray(fila) || fila.length !== largo) {
        errores.push(`${etiqueta} debe tener ${largo} valores.`);
        return;
      }
      if (fila.some((x) => typeof x !== 'number' || !isFinite(x) || x < 0 || x > 1 + TOLERANCIA)) {
        errores.push(`${etiqueta} tiene valores que no están entre 0 y 1.`);
        return;
      }
      const s = suma(fila);
      if (Math.abs(s - 1) > TOLERANCIA) errores.push(`${etiqueta} suma ${+s.toFixed(6)} en lugar de 1.`);
    };
    filaValida(m.pi, N, 'La distribución inicial π');
    if (!Array.isArray(m.A) || m.A.length !== N) errores.push(`La matriz A debe tener ${N} filas.`);
    else m.A.forEach((f, i) => filaValida(f, N, `La fila de A para "${m.estados[i]}"`));
    if (!Array.isArray(m.B) || m.B.length !== N) errores.push(`La matriz B debe tener ${N} filas.`);
    else m.B.forEach((f, i) => filaValida(f, M, `La fila de B para "${m.estados[i]}"`));
    return { ok: errores.length === 0, errores };
  }

  function indicesDeNombres(m, nombres) {
    return nombres.map((n) => {
      const k = m.simbolos.findIndex((s) => s.trim().toLowerCase() === String(n).trim().toLowerCase());
      if (k < 0) throw new Error(`"${n}" no es un símbolo del modelo.`);
      return k;
    });
  }

  function validarSecuencia(m, obs, etiqueta) {
    const nom = etiqueta || 'La secuencia';
    if (!Array.isArray(obs) || obs.length < 1) throw new Error(`${nom} está vacía.`);
    if (obs.length > MAX_LONGITUD) throw new Error(`${nom} tiene ${obs.length} observaciones; el máximo es ${MAX_LONGITUD}.`);
    obs.forEach((k, t) => {
      if (!Number.isInteger(k) || k < 0 || k >= m.simbolos.length) throw new Error(`${nom}: la observación ${t + 1} no es un símbolo válido.`);
    });
  }

  /* -------------------------------------- FORWARD -------------------------------------- */

  // Versión "a lo directo": α1(i) = πi·bi(O1);  αt+1(j) = [Σi αt(i)·aij]·bj(Ot+1)
  function forwardDirecto(m, obs) {
    const N = m.estados.length;
    const T = obs.length;
    const alpha = [];
    alpha.push(m.pi.map((p, i) => p * m.B[i][obs[0]]));
    for (let t = 1; t < T; t++) {
      const fila = new Array(N);
      for (let j = 0; j < N; j++) {
        let s = 0;
        for (let i = 0; i < N; i++) s += alpha[t - 1][i] * m.A[i][j];
        fila[j] = s * m.B[j][obs[t]];
      }
      alpha.push(fila);
    }
    return { alpha, pO: suma(alpha[T - 1]) };
  }

  // Versión escalada: cada fila de α se divide entre c_t = su suma. P(O) = Π c_t.
  function forwardEscalado(m, obs) {
    const N = m.estados.length;
    const T = obs.length;
    const alpha = [];
    const c = [];
    let fila = m.pi.map((p, i) => p * m.B[i][obs[0]]);
    for (let t = 0; t < T; t++) {
      if (t > 0) {
        const nueva = new Array(N);
        for (let j = 0; j < N; j++) {
          let s = 0;
          for (let i = 0; i < N; i++) s += alpha[t - 1][i] * m.A[i][j];
          nueva[j] = s * m.B[j][obs[t]];
        }
        fila = nueva;
      }
      const ct = suma(fila);
      if (ct === 0) return { imposible: true, alpha, c };
      c.push(ct);
      alpha.push(fila.map((x) => x / ct));
    }
    return { alpha, c, logPO: c.reduce((a, x) => a + Math.log(x), 0) };
  }

  /**
   * Problema 1 (evaluación): P(O | λ).
   * Devuelve { alpha[t][i], pO, logPO, escalado, imposible }.
   *  - Si no hay pérdida de cifras, alpha son los αt(i) "de libro".
   *  - Si hubo que escalar, alpha son los αt(i) normalizados (cada fila suma 1) y c los factores.
   */
  function forward(m, obs) {
    validarSecuencia(m, obs);
    const d = forwardDirecto(m, obs);
    if (d.pO > POCO) return { alpha: d.alpha, pO: d.pO, logPO: Math.log(d.pO), escalado: false, imposible: false };
    const e = forwardEscalado(m, obs);
    if (e.imposible) return { alpha: d.alpha, pO: 0, logPO: -Infinity, escalado: false, imposible: true };
    return { alpha: e.alpha, c: e.c, pO: Math.exp(e.logPO), logPO: e.logPO, escalado: true, imposible: false };
  }

  /* ------------------------------------- BACKWARD ------------------------------------- */

  // βT(i) = 1;  βt(i) = Σj aij·bj(Ot+1)·βt+1(j).  Con c (escalado): se divide entre c(t+1).
  function backward(m, obs, c) {
    validarSecuencia(m, obs);
    const N = m.estados.length;
    const T = obs.length;
    const beta = new Array(T);
    beta[T - 1] = new Array(N).fill(1);
    for (let t = T - 2; t >= 0; t--) {
      const fila = new Array(N);
      for (let i = 0; i < N; i++) {
        let s = 0;
        for (let j = 0; j < N; j++) s += m.A[i][j] * m.B[j][obs[t + 1]] * beta[t + 1][j];
        fila[i] = c ? s / c[t + 1] : s;
      }
      beta[t] = fila;
    }
    return { beta, escalado: !!c };
  }

  // P(O|λ) calculada con β:  Σi πi·bi(O1)·β1(i)   (sin escalar)
  function probConBackward(m, obs, beta) {
    return suma(m.pi.map((p, i) => p * m.B[i][obs[0]] * beta[0][i]));
  }

  /**
   * Evaluación completa: Forward + Backward + posteriores.
   *   gamma[t][i] = P(qt = Si | O, λ) = αt(i)·βt(i) / P(O|λ)
   */
  function evaluar(m, obs) {
    const f = forward(m, obs);
    if (f.imposible) return { forward: f, imposible: true, pO: 0, logPO: -Infinity };
    const b = backward(m, obs, f.escalado ? f.c : null);
    const T = obs.length;
    const N = m.estados.length;
    const gamma = [];
    for (let t = 0; t < T; t++) {
      const fila = new Array(N);
      for (let i = 0; i < N; i++) fila[i] = f.alpha[t][i] * b.beta[t][i];
      // sin escalar: se divide entre P(O); escalado: ya viene dividido, solo se corrige redondeo
      const s = suma(fila);
      gamma.push(fila.map((x) => x / s));
    }
    const pOBackward = f.escalado ? null : probConBackward(m, obs, b.beta);
    const masProbables = gamma.map((fila) => fila.reduce((mejor, x, i) => (x > fila[mejor] ? i : mejor), 0));
    return {
      forward: f, backward: b, gamma, masProbables,
      pO: f.pO, logPO: f.logPO, pOBackward, escalado: f.escalado, imposible: false
    };
  }

  /** Cuenta detallada de αt+1(j) (para mostrar el "paso a paso"). t y j empiezan en 0. */
  function detalleForward(m, alpha, obs, t, j) {
    const N = m.estados.length;
    const terminos = [];
    let s = 0;
    for (let i = 0; i < N; i++) {
      const p = alpha[t - 1][i] * m.A[i][j];
      terminos.push({ i, alphaAnterior: alpha[t - 1][i], a: m.A[i][j], producto: p });
      s += p;
    }
    return { terminos, suma: s, b: m.B[j][obs[t]], resultado: s * m.B[j][obs[t]] };
  }

  /* ------------------------------------- VITERBI ------------------------------------- */

  // Recorre el trellis. Si `normalizar`, cada fila de δ se divide entre su máximo (el argmax no cambia).
  function viterbiCalculo(m, obs, normalizar) {
    const N = m.estados.length;
    const T = obs.length;
    const delta = [];
    const psi = [];
    const log = []; // logaritmo del factor por el que se dividió cada fila
    let fila = m.pi.map((p, i) => p * m.B[i][obs[0]]);
    psi.push(new Array(N).fill(-1));
    for (let t = 0; t < T; t++) {
      if (t > 0) {
        const nueva = new Array(N);
        const ps = new Array(N);
        for (let j = 0; j < N; j++) {
          let mejor = -1;
          let mejorV = -1;
          for (let i = 0; i < N; i++) {
            const v = delta[t - 1][i] * m.A[i][j];
            if (v > mejorV) {
              mejorV = v;
              mejor = i;
            }
          }
          nueva[j] = mejorV * m.B[j][obs[t]];
          ps[j] = mejor;
        }
        fila = nueva;
        psi.push(ps);
      }
      let esc = 1;
      if (normalizar) {
        esc = Math.max(...fila);
        if (esc === 0) return { imposible: true, delta, psi, log };
        fila = fila.map((x) => x / esc);
      }
      log.push(Math.log(esc));
      delta.push(fila);
    }
    return { delta, psi, log };
  }

  function mejorDe(fila) {
    let k = 0;
    for (let i = 1; i < fila.length; i++) if (fila[i] > fila[k]) k = i;
    return k;
  }

  /**
   * Problema 2 (decodificación): trayectoria más probable.
   * Devuelve { delta, psi, camino (índices de estado), pStar, logPStar, escalado, imposible }.
   * Los empates se resuelven a favor del estado con el índice más pequeño.
   */
  function viterbi(m, obs) {
    validarSecuencia(m, obs);
    const T = obs.length;
    let r = viterbiCalculo(m, obs, false);
    let escalado = false;
    const pDirecto = Math.max(...r.delta[T - 1]);
    if (!(pDirecto > POCO)) {
      const e = viterbiCalculo(m, obs, true);
      if (e.imposible) return { delta: r.delta, psi: r.psi, camino: [], pStar: 0, logPStar: -Infinity, escalado: false, imposible: true };
      r = e;
      escalado = true;
    }
    const camino = new Array(T);
    camino[T - 1] = mejorDe(r.delta[T - 1]);
    for (let t = T - 2; t >= 0; t--) camino[t] = r.psi[t + 1][camino[t + 1]];
    const logP = Math.log(r.delta[T - 1][camino[T - 1]]) + r.log.reduce((a, x) => a + x, 0);
    return { delta: r.delta, psi: r.psi, camino, pStar: Math.exp(logP), logPStar: logP, escalado, imposible: false };
  }

  /** Cuenta detallada de δt(j): candidatos δt-1(i)·aij y cuál gana. */
  function detalleViterbi(m, delta, psi, obs, t, j) {
    const N = m.estados.length;
    const candidatos = [];
    for (let i = 0; i < N; i++) candidatos.push({ i, deltaAnterior: delta[t - 1][i], a: m.A[i][j], producto: delta[t - 1][i] * m.A[i][j] });
    const ganador = psi[t][j];
    return { candidatos, ganador, maximo: candidatos[ganador].producto, b: m.B[j][obs[t]], resultado: candidatos[ganador].producto * m.B[j][obs[t]] };
  }

  /** Probabilidad conjunta P(Q, O | λ) de una trayectoria concreta (para comprobar). */
  function probTrayectoria(m, obs, camino) {
    let p = m.pi[camino[0]] * m.B[camino[0]][obs[0]];
    for (let t = 1; t < obs.length; t++) p *= m.A[camino[t - 1]][camino[t]] * m.B[camino[t]][obs[t]];
    return p;
  }

  /* ----------------------------------- BAUM-WELCH ----------------------------------- */

  /**
   * Cantidades de una secuencia con escalamiento: α̂, β̂, c, γ y ξ.
   *   γt(i)   = α̂t(i)·β̂t(i)
   *   ξt(i,j) = α̂t(i)·aij·bj(Ot+1)·β̂t+1(j) / c(t+1)
   */
  function estimar(m, obs) {
    const N = m.estados.length;
    const T = obs.length;
    const f = forwardEscalado(m, obs);
    if (f.imposible) return null;
    const b = backward(m, obs, f.c);
    const gamma = [];
    for (let t = 0; t < T; t++) {
      const fila = f.alpha[t].map((x, i) => x * b.beta[t][i]);
      const s = suma(fila);
      gamma.push(fila.map((x) => x / s));
    }
    const xi = [];
    for (let t = 0; t < T - 1; t++) {
      const mat = Array.from({ length: N }, () => new Array(N).fill(0));
      let s = 0;
      for (let i = 0; i < N; i++) {
        for (let j = 0; j < N; j++) {
          mat[i][j] = f.alpha[t][i] * m.A[i][j] * m.B[j][obs[t + 1]] * b.beta[t + 1][j];
          s += mat[i][j];
        }
      }
      xi.push(mat.map((fila) => fila.map((x) => x / s)));
    }
    return { gamma, xi, logPO: f.logPO };
  }

  /**
   * Una iteración de Baum-Welch sobre una o varias secuencias.
   *   π̄i  = promedio de γ1(i)
   *   āij = Σ ξt(i,j) / Σ γt(i)         (t = 1 … T-1)
   *   b̄j(k) = Σ(t: Ot=vk) γt(j) / Σ γt(j)
   * Si un estado nunca se visita (denominador 0) se conservan sus filas anteriores.
   */
  function unaIteracion(m, secuencias) {
    const N = m.estados.length;
    const M = m.simbolos.length;
    const piNum = new Array(N).fill(0);
    const aNum = Array.from({ length: N }, () => new Array(N).fill(0));
    const aDen = new Array(N).fill(0);
    const bNum = Array.from({ length: N }, () => new Array(M).fill(0));
    const bDen = new Array(N).fill(0);
    let logL = 0;
    const detalle = [];
    secuencias.forEach((obs, s) => {
      const e = estimar(m, obs);
      if (!e) throw new Error(`La secuencia ${s + 1} tiene probabilidad 0 con el modelo actual; cambia los parámetros iniciales (por ejemplo, evita ceros en B o A).`);
      logL += e.logPO;
      detalle.push({ gamma: e.gamma, xi: e.xi });
      for (let i = 0; i < N; i++) piNum[i] += e.gamma[0][i];
      e.xi.forEach((mat) => {
        for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) aNum[i][j] += mat[i][j];
      });
      for (let t = 0; t < obs.length; t++) {
        for (let i = 0; i < N; i++) {
          bNum[i][obs[t]] += e.gamma[t][i];
          bDen[i] += e.gamma[t][i];
          if (t < obs.length - 1) aDen[i] += e.gamma[t][i];
        }
      }
    });
    const nuevo = clonar(m);
    nuevo.pi = piNum.map((x) => x / secuencias.length);
    for (let i = 0; i < N; i++) {
      if (aDen[i] > 0) nuevo.A[i] = aNum[i].map((x) => x / aDen[i]);
      if (bDen[i] > 0) nuevo.B[i] = bNum[i].map((x) => x / bDen[i]);
    }
    return { modelo: nuevo, logVerosimilitud: logL, detalle, numeradores: { pi: piNum, A: aNum, aDen, B: bNum, bDen } };
  }

  function logVerosimilitud(m, secuencias) {
    return secuencias.reduce((acc, obs) => {
      const f = forward(m, obs);
      return acc + f.logPO;
    }, 0);
  }

  /**
   * Problema 3 (aprendizaje). Repite unaIteracion hasta que la mejora de
   * log P(O|λ) sea menor que `tol` o se llegue a `maxIter`.
   * Devuelve { modeloInicial, modelo, iteraciones: [{n, logVerosimilitud, mejora}], convergio, motivo, primera }.
   */
  function baumWelch(m, secuencias, opciones) {
    const op = Object.assign({ maxIter: 100, tol: 1e-8 }, opciones || {});
    if (!Array.isArray(secuencias) || !secuencias.length) throw new Error('Hace falta al menos una secuencia de observaciones.');
    secuencias.forEach((s, k) => validarSecuencia(m, s, secuencias.length > 1 ? `La secuencia ${k + 1}` : 'La secuencia'));
    const iteraciones = [];
    let actual = clonar(m);
    let primera = null;
    let convergio = false;
    let motivo = `Se alcanzó el máximo de ${op.maxIter} iteraciones.`;
    let anterior = null;
    for (let n = 1; n <= op.maxIter; n++) {
      const r = unaIteracion(actual, secuencias);
      if (n === 1) primera = r;
      // r.logVerosimilitud es log P(O | modelo ANTES de esta actualización)
      const mejora = anterior === null ? null : r.logVerosimilitud - anterior;
      iteraciones.push({ n: n - 1, logVerosimilitud: r.logVerosimilitud, mejora });
      if (mejora !== null && Math.abs(mejora) < op.tol) {
        convergio = true;
        motivo = `La mejora de log P(O|λ) fue menor que ${op.tol}.`;
        break;
      }
      anterior = r.logVerosimilitud;
      actual = r.modelo;
      if (n === op.maxIter) {
        const lf = logVerosimilitud(actual, secuencias);
        iteraciones.push({ n, logVerosimilitud: lf, mejora: lf - anterior });
      }
    }
    return { modeloInicial: clonar(m), modelo: actual, iteraciones, convergio, motivo, primera, secuencias };
  }

  /** ¿El modelo es "simétrico" (todas las filas de A iguales y de B iguales)? Baum-Welch no puede romper esa simetría. */
  function esSimetrico(m) {
    const iguales = (M) => M.every((f) => f.every((x, k) => Math.abs(x - M[0][k]) < 1e-9));
    return iguales(m.A) && iguales(m.B) && m.pi.every((x) => Math.abs(x - m.pi[0]) < 1e-9);
  }

  /* ------------------------------ referencia por enumeración ------------------------------ */

  function numTrayectorias(m, T) {
    return Math.pow(m.estados.length, T);
  }

  /**
   * Método independiente: recorre TODAS las trayectorias de estados (N^T) sin usar α, β ni δ.
   * Devuelve P(O|λ), la mejor trayectoria, y (si se pide) γ y ξ posteriores.
   */
  function enumerarTrayectorias(m, obs, conPosteriores) {
    const N = m.estados.length;
    const T = obs.length;
    const total = numTrayectorias(m, T);
    if (total > LIMITE_ENUMERACION) return { disponible: false, total };
    const q = new Array(T).fill(0);
    let pO = 0;
    let mejorP = -1;
    let mejor = null;
    const gamma = conPosteriores ? Array.from({ length: T }, () => new Array(N).fill(0)) : null;
    const xi = conPosteriores ? Array.from({ length: Math.max(0, T - 1) }, () => Array.from({ length: N }, () => new Array(N).fill(0))) : null;
    for (let n = 0; n < total; n++) {
      const p = probTrayectoria(m, obs, q);
      pO += p;
      if (p > mejorP) {
        mejorP = p;
        mejor = q.slice();
      }
      if (conPosteriores && p > 0) {
        for (let t = 0; t < T; t++) gamma[t][q[t]] += p;
        for (let t = 0; t < T - 1; t++) xi[t][q[t]][q[t + 1]] += p;
      }
      // avanzar el "odómetro"
      for (let t = T - 1; t >= 0; t--) {
        if (++q[t] < N) break;
        q[t] = 0;
      }
    }
    if (conPosteriores && pO > 0) {
      gamma.forEach((f) => f.forEach((_, i) => (f[i] /= pO)));
      xi.forEach((mat) => mat.forEach((f) => f.forEach((_, j) => (f[j] /= pO))));
    }
    return { disponible: true, total, pO, mejorP, mejor, gamma, xi };
  }

  const relativa = (a, b) => Math.abs(a - b) / Math.max(Math.abs(a), Math.abs(b), 1e-300);

  /**
   * Comprueba un resultado contra el método de referencia.
   * problema: 'evaluacion' | 'decodificacion' | 'aprendizaje'
   */
  function verificar(m, problema, obs, resultado) {
    if (problema === 'aprendizaje') {
      const its = resultado.iteraciones;
      let peorBajada = 0;
      its.forEach((it) => {
        if (it.mejora !== null && it.mejora < peorBajada) peorBajada = it.mejora;
      });
      const monotona = peorBajada > -1e-9;
      const out = { disponible: true, ok: monotona, monotona, peorBajada, filasValidas: validar(resultado.modelo).ok, comparaIteracion: null };
      // Si es pequeño, se compara la 1.ª iteración con un EM hecho con enumeración de trayectorias
      const secs = resultado.secuencias;
      if (secs.every((s) => numTrayectorias(m, s.length) <= 2e5)) {
        const nuevo = reestimarPorEnumeracion(m, secs);
        const p = resultado.primera.modelo;
        let dif = 0;
        const comp = (X, Y) => X.forEach((f, i) => f.forEach((x, k) => (dif = Math.max(dif, Math.abs(x - Y[i][k])))));
        comp([p.pi], [nuevo.pi]);
        comp(p.A, nuevo.A);
        comp(p.B, nuevo.B);
        out.comparaIteracion = { maxDiferencia: dif, ok: dif < 1e-9 };
        out.ok = out.ok && dif < 1e-9;
      }
      out.ok = out.ok && out.filasValidas;
      return out;
    }
    const ref = enumerarTrayectorias(m, obs, false);
    if (!ref.disponible) return { disponible: false, total: ref.total, motivo: `Hay ${ref.total.toExponential(1)} trayectorias posibles: demasiadas para enumerarlas.` };
    if (problema === 'evaluacion') {
      const dif = relativa(resultado.pO, ref.pO);
      const bw = resultado.pOBackward;
      const difB = bw === null || bw === undefined ? null : relativa(bw, ref.pO);
      return { disponible: true, total: ref.total, pReferencia: ref.pO, difRelativa: dif, difBackward: difB, ok: dif < 1e-9 && (difB === null || difB < 1e-9) };
    }
    // decodificación: se compara la PROBABILIDAD de la trayectoria (puede haber empates entre trayectorias)
    const pCamino = probTrayectoria(m, obs, resultado.camino);
    const dif = relativa(resultado.pStar, ref.mejorP);
    const difCamino = relativa(pCamino, ref.mejorP);
    return { disponible: true, total: ref.total, pReferencia: ref.mejorP, caminoReferencia: ref.mejor, difRelativa: dif, difCamino, ok: dif < 1e-9 && difCamino < 1e-9 };
  }

  // EM de un paso, calculado con posteriores por enumeración (independiente de α/β)
  function reestimarPorEnumeracion(m, secuencias) {
    const N = m.estados.length;
    const M = m.simbolos.length;
    const piN = new Array(N).fill(0);
    const aN = Array.from({ length: N }, () => new Array(N).fill(0));
    const aD = new Array(N).fill(0);
    const bN = Array.from({ length: N }, () => new Array(M).fill(0));
    const bD = new Array(N).fill(0);
    secuencias.forEach((obs) => {
      const e = enumerarTrayectorias(m, obs, true);
      for (let i = 0; i < N; i++) piN[i] += e.gamma[0][i];
      e.xi.forEach((mat) => mat.forEach((f, i) => f.forEach((x, j) => (aN[i][j] += x))));
      obs.forEach((k, t) => {
        for (let i = 0; i < N; i++) {
          bN[i][k] += e.gamma[t][i];
          bD[i] += e.gamma[t][i];
          if (t < obs.length - 1) aD[i] += e.gamma[t][i];
        }
      });
    });
    const nuevo = clonar(m);
    nuevo.pi = piN.map((x) => x / secuencias.length);
    for (let i = 0; i < N; i++) {
      if (aD[i] > 0) nuevo.A[i] = aN[i].map((x) => x / aD[i]);
      if (bD[i] > 0) nuevo.B[i] = bN[i].map((x) => x / bD[i]);
    }
    return nuevo;
  }

  /* ----------------------------------- despachador ----------------------------------- */

  /**
   * Resuelve el problema elegido con el algoritmo que le corresponde.
   *   evaluacion     → evaluar()      (Forward-Backward)
   *   decodificacion → viterbi()
   *   aprendizaje    → baumWelch()    (obs es una lista de secuencias)
   */
  function resolver(m, problema, obs, opciones) {
    const v = validar(m);
    if (!v.ok) throw new Error('El modelo no es válido: ' + v.errores[0]);
    if (problema === 'evaluacion') return Object.assign({ problema, algoritmo: algoritmoPara(problema) }, evaluar(m, obs));
    if (problema === 'decodificacion') return Object.assign({ problema, algoritmo: algoritmoPara(problema) }, viterbi(m, obs));
    if (problema === 'aprendizaje') return Object.assign({ problema, algoritmo: algoritmoPara(problema) }, baumWelch(m, obs, opciones));
    throw new Error('Tipo de problema desconocido: ' + problema);
  }

  RB.Hmm = {
    MIN_ESTADOS, MAX_ESTADOS, MIN_SIMBOLOS, MAX_SIMBOLOS, MAX_LONGITUD, TOLERANCIA, LIMITE_ENUMERACION,
    PROBLEMAS, algoritmoPara,
    crearHmm, clonar, validar, indicesDeNombres, validarSecuencia,
    forward, backward, evaluar, detalleForward, probConBackward,
    viterbi, detalleViterbi, probTrayectoria,
    estimar, unaIteracion, baumWelch, logVerosimilitud, esSimetrico,
    enumerarTrayectorias, numTrayectorias, verificar, resolver
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = RB.Hmm;
})(typeof window !== 'undefined' ? window : globalThis);
