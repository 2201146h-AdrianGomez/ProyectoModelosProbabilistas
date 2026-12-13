/* ============================================================================
 * hmm-almacenamiento.js  ·  PARTE 3 (Archivos y salidas)
 *
 * Guardar y abrir modelos ocultos de Markov (HMM) en archivos JSON, validando
 * que lo que se abre sea un modelo correcto. El formato está documentado en
 * docs/FORMATO.md (sección "Modelos ocultos de Markov").
 *
 * Un archivo guarda: el modelo (estados, símbolos, π, A, B), las secuencias de
 * observaciones escritas con los NOMBRES de los símbolos, y el tipo de problema
 * que se estaba resolviendo.
 *
 * serializar / deserializar son "puras": también corren en Node (pruebas y
 * generador de ejemplos).
 * ========================================================================== */
(function (root) {
  'use strict';
  const RB = (root.RB = root.RB || {});

  const FORMATO = 'modelo-oculto-markov';
  const VERSION = 1;
  const CLAVE_BORRADOR = 'hmm-borrador-v1';
  const PROBLEMAS = ['evaluacion', 'decodificacion', 'aprendizaje'];

  const q = JSON.stringify;
  const lista = (arr) => '[' + arr.map((x) => q(x)).join(', ') + ']';
  const numeros = (arr) => '[' + arr.map((x) => String(x)).join(', ') + ']';
  const matriz = (m, sangria) => '[\n' + m.map((f) => `${sangria}  ${numeros(f)}`).join(',\n') + `\n${sangria}]`;

  /* ------------------------------ escribir JSON ----------------------------- */

  // extra (opcional): { secuencias: [[nombres...], ...], problema: 'evaluacion'|... }
  // Las secuencias se escriben con nombres de símbolos (no con índices) para que el archivo se lea solo.
  function serializar(modelo, extra) {
    extra = extra || {};
    const secs = (extra.secuencias || []).filter((s) => Array.isArray(s) && s.length);
    const partes = [
      `  "formato": ${q(FORMATO)}`,
      `  "version": ${VERSION}`,
      `  "nombre": ${q(modelo.nombre || 'Mi modelo oculto de Markov')}`,
      `  "descripcion": ${q(modelo.descripcion || '')}`,
      `  "estados": ${lista(modelo.estados)}`,
      `  "simbolos": ${lista(modelo.simbolos)}`,
      `  "pi": ${numeros(modelo.pi)}`,
      `  "A": ${matriz(modelo.A, '  ')}`,
      `  "B": ${matriz(modelo.B, '  ')}`
    ];
    if (extra.problema && PROBLEMAS.includes(extra.problema)) partes.push(`  "problema": ${q(extra.problema)}`);
    if (secs.length) partes.push(`  "secuencias": [\n` + secs.map((s) => `    ${lista(s)}`).join(',\n') + `\n  ]`);
    const pos = modelo.posiciones;
    if (pos && Object.keys(pos).length) {
      const filas = modelo.estados
        .filter((e) => pos[e] && isFinite(pos[e].x) && isFinite(pos[e].y))
        .map((e) => `    ${q(e)}: { "x": ${Math.round(pos[e].x)}, "y": ${Math.round(pos[e].y)} }`);
      if (filas.length) partes.push(`  "posiciones": {\n${filas.join(',\n')}\n  }`);
    }
    return '{\n' + partes.join(',\n') + '\n}\n';
  }

  /* ------------------------------- leer JSON -------------------------------- */

  // Convierte el texto de un archivo en un modelo y lo valida.
  // Devuelve { ok, modelo, secuencias (nombres), problema, errores, avisos }.
  function deserializar(texto) {
    const H = RB.Hmm;
    const falla = (msg) => ({ ok: false, modelo: null, secuencias: [], problema: null, errores: [msg], avisos: [] });
    if (!H) return falla('El núcleo de HMM (hmm.js) no está cargado.');
    let obj;
    try {
      obj = JSON.parse(texto);
    } catch (e) {
      return falla('El archivo no es un JSON válido (' + e.message + ').');
    }
    if (!obj || typeof obj !== 'object' || Array.isArray(obj)) {
      return falla('El archivo no contiene un objeto JSON con un modelo.');
    }
    if (obj.formato === 'red-bayesiana') {
      return falla('Este archivo es una red bayesiana, no un modelo oculto de Markov. Cambie el tipo de problema a "Red bayesiana" para abrirlo.');
    }
    if (obj.formato !== FORMATO) {
      return falla(`El archivo no parece un modelo de esta aplicación (debe incluir "formato": "${FORMATO}").`);
    }
    if (typeof obj.version !== 'number' || obj.version > VERSION) {
      return falla(`La versión del formato (${obj.version}) no es compatible; esta aplicación entiende hasta la versión ${VERSION}.`);
    }
    for (const campo of ['estados', 'simbolos', 'pi', 'A', 'B']) {
      if (!Array.isArray(obj[campo])) return falla(`El archivo no tiene la lista "${campo}".`);
    }

    const modelo = {
      nombre: typeof obj.nombre === 'string' && obj.nombre.trim() ? obj.nombre : 'Modelo sin nombre',
      descripcion: typeof obj.descripcion === 'string' ? obj.descripcion : '',
      estados: obj.estados.slice(),
      simbolos: obj.simbolos.slice(),
      pi: obj.pi.slice(),
      A: obj.A.map((f) => (Array.isArray(f) ? f.slice() : f)),
      B: obj.B.map((f) => (Array.isArray(f) ? f.slice() : f)),
      posiciones: null,
      secuencias: []
    };
    const v = H.validar(modelo);
    if (!v.ok) return { ok: false, modelo: null, secuencias: [], problema: null, errores: v.errores, avisos: [] };

    const avisos = [];
    // posiciones del diagrama (opcionales)
    if (obj.posiciones && typeof obj.posiciones === 'object' && !Array.isArray(obj.posiciones)) {
      const pos = {};
      modelo.estados.forEach((e) => {
        const p = obj.posiciones[e];
        if (p && isFinite(p.x) && isFinite(p.y)) pos[e] = { x: Number(p.x), y: Number(p.y) };
      });
      if (Object.keys(pos).length === modelo.estados.length) modelo.posiciones = pos;
    }
    // secuencias
    const secuencias = [];
    if (obj.secuencias !== undefined) {
      if (!Array.isArray(obj.secuencias)) avisos.push('"secuencias" no es una lista; se ignoró.');
      else {
        obj.secuencias.forEach((s, i) => {
          if (!Array.isArray(s) || !s.length) {
            avisos.push(`La secuencia ${i + 1} está vacía o mal escrita; se ignoró.`);
            return;
          }
          try {
            H.indicesDeNombres(modelo, s);
            if (s.length > H.MAX_LONGITUD) throw new Error(`es demasiado larga (máximo ${H.MAX_LONGITUD})`);
            secuencias.push(s.map(String));
          } catch (e) {
            avisos.push(`La secuencia ${i + 1} ${e.message.replace(/^La secuencia /, '')}; se ignoró.`);
          }
        });
      }
    }
    const problema = PROBLEMAS.includes(obj.problema) ? obj.problema : null;
    return { ok: true, modelo, secuencias, problema, errores: [], avisos };
  }

  /* ------------------------ funciones del navegador ------------------------ */

  function nombreDeArchivo(modelo) {
    const base = String(modelo.nombre || 'modelo-oculto-de-markov')
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '');
    return 'hmm-' + (base || 'modelo') + '.json';
  }

  function guardarBorrador(modelo, extra) {
    try {
      root.localStorage.setItem(CLAVE_BORRADOR, JSON.stringify({ modelo, extra: extra || {} }));
    } catch (e) {
      /* sin almacenamiento disponible: no pasa nada */
    }
  }

  function cargarBorrador() {
    try {
      const txt = root.localStorage.getItem(CLAVE_BORRADOR);
      if (!txt) return null;
      const d = JSON.parse(txt);
      if (!d || !d.modelo) return null;
      const r = deserializar(serializar(d.modelo, d.extra));
      return r.ok ? { modelo: r.modelo, secuencias: r.secuencias, problema: r.problema } : null;
    } catch (e) {
      return null;
    }
  }

  RB.HmmAlmacenamiento = {
    FORMATO, VERSION, PROBLEMAS,
    serializar, deserializar,
    nombreDeArchivo, guardarBorrador, cargarBorrador
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = RB.HmmAlmacenamiento;
})(typeof window !== 'undefined' ? window : globalThis);
