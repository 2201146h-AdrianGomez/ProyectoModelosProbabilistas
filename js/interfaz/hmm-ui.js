/* ============================================================================
 * hmm-ui.js  ·  PARTE 2 (Interfaz)
 *
 * Espacio de trabajo de los modelos ocultos de Markov (HMM):
 *   - panel izquierdo: editor del modelo (estados, símbolos, π, A y B)
 *   - centro: diagrama de estados y, debajo, la retícula (trellis) o la gráfica
 *             de aprendizaje
 *   - panel derecho: problema elegido, datos (secuencias), ejecución y resultados
 *
 * El tipo de problema (evaluación / decodificación / aprendizaje) lo elige la
 * persona en la pantalla inicial; el algoritmo lo decide el programa con
 * RB.Hmm.algoritmoPara().
 * ========================================================================== */
(function () {
  'use strict';
  const RB = window.RB;
  const H = RB.Hmm;
  const { h, toast, modal, confirmar, listaDeErrores, bus } = RB.UI;
  const $ = (id) => document.getElementById(id);
  const NS = 'http://www.w3.org/2000/svg';

  /* ---------------------------- estado de la pantalla ---------------------------- */

  const S = {
    modelo: null,
    problema: 'evaluacion',
    secuencias: [[]], // listas de ÍNDICES de símbolo
    activa: 0, // secuencia que se está editando
    maxIter: 50,
    tol: 1e-6,
    resultado: null,
    verif: null,
    error: null,
    obsoleto: false,
    sel: null, // { t, j } celda elegida para el detalle
    estadoResaltado: null
  };
  RB.hmmApp = S; // útil para depurar

  const COLOR = {
    nodo: '#eef0ff', borde: '#818cf8', texto: '#1b2236', sub: '#667085', arista: '#8590ad',
    camino: '#0d9488', caminoFondo: '#ccfbf1', sel: '#4f46e5', tenue: '#c3c9dc'
  };

  /* --------------------------------- utilidades --------------------------------- */

  const svgEl = (tag, attrs, texto) => {
    const e = document.createElementNS(NS, tag);
    Object.keys(attrs || {}).forEach((k) => e.setAttribute(k, attrs[k]));
    if (texto != null) e.textContent = texto;
    return e;
  };

  function leerNumero(txt) {
    const t = String(txt).trim().replace(',', '.');
    if (!t) return NaN;
    const f = t.match(/^(\d*\.?\d+)\s*\/\s*(\d*\.?\d+)$/);
    if (f) return +f[1] / +f[2];
    return /^[+-]?(\d+\.?\d*|\.\d+)(e[+-]?\d+)?$/i.test(t) ? +t : NaN;
  }
  const mostrar = (x) => (isFinite(x) ? String(+Number(x).toFixed(6)) : '');
  // Número para tablas de resultados: cifras significativas, o notación científica si es muy pequeño
  function num(x) {
    if (x === null || x === undefined || !isFinite(x)) return '—';
    if (x === 0) return '0';
    const a = Math.abs(x);
    if (a < 1e-4 || a >= 1e6) return x.toExponential(4);
    return String(+x.toPrecision(6));
  }
  const pct = (x) => (isFinite(x) ? (x * 100).toFixed(1) + ' %' : '—');
  const corto = (txt, max) => (txt.length > max ? txt.slice(0, max - 1) + '…' : txt);
  const sub = (txt, n) => h('span', {}, txt, h('sub', {}, n));

  function nombreSecuencia(m, idx) {
    return idx.map((k) => m.simbolos[k]);
  }

  /* ------------------------------ modelo y secuencias ------------------------------ */

  function modeloNuevo() {
    const m = H.crearHmm('Mi modelo oculto de Markov', 2, 2);
    return m;
  }

  function cargarModelo(modelo, secuencias, problema) {
    S.modelo = modelo;
    S.modelo.posiciones = modelo.posiciones || null;
    S.secuencias = secuencias && secuencias.length ? secuencias.map((s) => H.indicesDeNombres(modelo, s)) : [[]];
    S.activa = 0;
    if (problema) {
      S.problema = problema;
      bus.emit('hmm-problema', { id: problema });
    }
    S.resultado = null;
    S.verif = null;
    S.error = null;
    S.obsoleto = false;
    S.sel = null;
    construirTodo();
    guardarBorrador();
  }

  function secuenciasUsadas() {
    return S.problema === 'aprendizaje' ? S.secuencias : [S.secuencias[0] || []];
  }

  let temporizador = null;
  function guardarBorrador() {
    clearTimeout(temporizador);
    temporizador = setTimeout(() => {
      RB.HmmAlmacenamiento.guardarBorrador(S.modelo, { secuencias: S.secuencias.filter((s) => s.length).map((s) => nombreSecuencia(S.modelo, s)), problema: S.problema });
    }, 400);
  }

  // Cualquier cambio en el modelo o en los datos vuelve "obsoleto" el resultado anterior
  function cambio(estructural) {
    if (S.resultado || S.error) S.obsoleto = true;
    S.sel = null;
    S.estadoResaltado = null;
    if (estructural) construirEditor();
    else actualizarSumas();
    construirEstado();
    dibujarDiagrama();
    construirDatos();
    construirResultado();
    construirVisual();
    guardarBorrador();
  }

  /* ------------------------------ edición estructural ------------------------------ */

  function renormalizar(fila, relleno) {
    const s = fila.reduce((a, b) => a + b, 0);
    return s > 0 ? fila.map((x) => x / s) : relleno;
  }

  function agregarEstado() {
    const m = S.modelo;
    if (m.estados.length >= H.MAX_ESTADOS) return toast(`El máximo es ${H.MAX_ESTADOS} estados.`, 'info');
    const N = m.estados.length + 1;
    let k = N;
    while (m.estados.includes('Estado ' + k)) k++;
    m.estados.push('Estado ' + k);
    m.pi.push(0);
    m.A.forEach((f) => f.push(0));
    m.A.push(new Array(N).fill(1 / N));
    m.B.push(new Array(m.simbolos.length).fill(1 / m.simbolos.length));
    m.posiciones = null;
    cambio(true);
  }

  function quitarEstado(i) {
    const m = S.modelo;
    if (m.estados.length <= H.MIN_ESTADOS) return toast(`Se necesitan al menos ${H.MIN_ESTADOS} estados.`, 'info');
    const N = m.estados.length - 1;
    m.estados.splice(i, 1);
    m.pi.splice(i, 1);
    m.pi = renormalizar(m.pi, new Array(N).fill(1 / N));
    m.A.splice(i, 1);
    m.A = m.A.map((f) => {
      f.splice(i, 1);
      return renormalizar(f, new Array(N).fill(1 / N));
    });
    m.B.splice(i, 1);
    m.posiciones = null;
    cambio(true);
  }

  function agregarSimbolo() {
    const m = S.modelo;
    if (m.simbolos.length >= H.MAX_SIMBOLOS) return toast(`El máximo es ${H.MAX_SIMBOLOS} símbolos.`, 'info');
    let k = m.simbolos.length + 1;
    while (m.simbolos.includes('Símbolo ' + k)) k++;
    m.simbolos.push('Símbolo ' + k);
    m.B.forEach((f) => f.push(0));
    cambio(true);
  }

  function quitarSimbolo(k) {
    const m = S.modelo;
    if (m.simbolos.length <= H.MIN_SIMBOLOS) return toast(`Se necesitan al menos ${H.MIN_SIMBOLOS} símbolos.`, 'info');
    const M = m.simbolos.length - 1;
    m.simbolos.splice(k, 1);
    m.B = m.B.map((f) => {
      f.splice(k, 1);
      return renormalizar(f, new Array(M).fill(1 / M));
    });
    // las secuencias pierden ese símbolo y los demás se recorren
    S.secuencias = S.secuencias.map((s) => s.filter((x) => x !== k).map((x) => (x > k ? x - 1 : x)));
    cambio(true);
  }

  function normalizarTodo() {
    const m = S.modelo;
    const N = m.estados.length;
    const M = m.simbolos.length;
    const fix = (f, n) => renormalizar(f.map((x) => (isFinite(x) && x > 0 ? x : 0)), new Array(n).fill(1 / n));
    m.pi = fix(m.pi, N);
    m.A = m.A.map((f) => fix(f, N));
    m.B = m.B.map((f) => fix(f, M));
    cambio(true);
    toast('Las filas se normalizaron para que sumen 1.', 'ok');
  }

  function uniformeTodo() {
    const m = S.modelo;
    const N = m.estados.length;
    const M = m.simbolos.length;
    m.pi = new Array(N).fill(1 / N);
    m.A = Array.from({ length: N }, () => new Array(N).fill(1 / N));
    m.B = Array.from({ length: N }, () => new Array(M).fill(1 / M));
    cambio(true);
  }

  /* ============================ PANEL IZQUIERDO: editor ============================ */

  let celdasSuma = { pi: null, A: [], B: [] };

  function campoNumero(valor, alCambiar) {
    const inp = h('input', {
      class: 'celda-prob',
      type: 'text',
      inputmode: 'decimal',
      value: mostrar(valor),
      spellcheck: 'false',
      'aria-label': 'Probabilidad'
    });
    inp.addEventListener('input', () => {
      const x = leerNumero(inp.value);
      inp.classList.toggle('invalida', !isFinite(x));
      alCambiar(x);
    });
    inp.addEventListener('change', () => {
      const x = leerNumero(inp.value);
      if (isFinite(x)) inp.value = mostrar(x);
    });
    inp.addEventListener('focus', () => inp.select());
    return inp;
  }

  function celdaSuma(fila) {
    const td = h('td', { class: 'suma' });
    const s = fila.reduce((a, b) => a + (isFinite(b) ? b : NaN), 0);
    marcarSuma(td, s);
    return td;
  }
  function marcarSuma(td, s) {
    const ok = isFinite(s) && Math.abs(s - 1) <= H.TOLERANCIA;
    td.className = 'suma ' + (ok ? 'ok' : 'mal');
    td.textContent = isFinite(s) ? (ok ? '1 ✓' : String(+s.toFixed(6))) : '—';
  }

  function actualizarSumas() {
    const m = S.modelo;
    const total = (f) => f.reduce((a, b) => a + (isFinite(b) ? b : NaN), 0);
    if (celdasSuma.pi) marcarSuma(celdasSuma.pi, total(m.pi));
    celdasSuma.A.forEach((td, i) => marcarSuma(td, total(m.A[i])));
    celdasSuma.B.forEach((td, i) => marcarSuma(td, total(m.B[i])));
  }

  function tablaMatriz(titulo, nota, filasNombres, colNombres, datos, clave) {
    const cabeza = h('tr', {}, h('th', { class: 'th-padre' }, ''), colNombres.map((c) => h('th', { class: 'th-estado', title: c }, corto(c, 9))), h('th', { class: 'th-suma' }, 'Σ'));
    const cuerpo = datos.map((fila, i) => {
      const td = celdaSuma(fila);
      celdasSuma[clave].push(td);
      return h('tr', {},
        h('td', { class: 'td-padre', title: filasNombres[i] }, corto(filasNombres[i], 11)),
        fila.map((v, k) => h('td', {}, campoNumero(v, (x) => { datos[i][k] = x; actualizarSumas(); alEditarNumero(); }))),
        td
      );
    });
    return h('div', { class: 'bloque' },
      h('div', { class: 'cpt-titulo' }, titulo),
      h('div', { class: 'cpt-scroll' }, h('table', { class: 'cpt' }, h('thead', {}, cabeza), h('tbody', {}, cuerpo))),
      nota && h('p', { class: 'ayuda' }, nota)
    );
  }

  let avisoNumero = null;
  function alEditarNumero() {
    clearTimeout(avisoNumero);
    avisoNumero = setTimeout(() => cambio(false), 150);
  }

  function listaNombres(titulo, nombres, quitar, agregar, max, etiquetaAgregar) {
    return h('div', { class: 'bloque' },
      h('label', { class: 'etiqueta' }, titulo + ` (${nombres.length} de ${max} como máximo)`),
      nombres.map((n, i) =>
        h('div', { class: 'fila' },
          h('span', { class: 'num-estado' }, i + 1),
          renombrador(titulo, n, i),
          h('button', { class: 'btn btn-suave btn-chico', type: 'button', 'aria-label': 'Quitar ' + n, title: 'Quitar', onClick: () => quitar(i) }, '✕')
        )
      ),
      h('button', { class: 'btn btn-suave', type: 'button', style: 'margin-top:8px', onClick: agregar }, etiquetaAgregar)
    );
  }

  function renombrador(tipo, valor, i) {
    const esEstado = tipo.startsWith('Estados');
    const inp = h('input', { class: 'campo campo-chico', type: 'text', value: valor, maxlength: 24, spellcheck: 'false', 'aria-label': 'Nombre ' + (i + 1) });
    inp.addEventListener('change', () => {
      const lista = esEstado ? S.modelo.estados : S.modelo.simbolos;
      const nuevo = inp.value.trim();
      if (!nuevo) {
        inp.value = lista[i];
        return;
      }
      if (lista.some((x, k) => k !== i && x.trim().toLowerCase() === nuevo.toLowerCase())) {
        toast(`Ya existe "${nuevo}".`, 'error');
        inp.value = lista[i];
        return;
      }
      lista[i] = nuevo;
      S.modelo.posiciones = S.modelo.posiciones; // las posiciones se guardan por índice interno
      cambio(true);
    });
    return inp;
  }

  function construirEditor() {
    const m = S.modelo;
    celdasSuma = { pi: null, A: [], B: [] };
    const panel = $('hmmEditor');
    panel.replaceChildren();

    const piTd = celdaSuma(m.pi);
    celdasSuma.pi = piTd;
    const tablaPi = h('div', { class: 'bloque' },
      h('div', { class: 'cpt-titulo' }, 'π — inicio: P(q', h('sub', {}, '1'), ' = estado)'),
      h('div', { class: 'cpt-scroll' },
        h('table', { class: 'cpt' },
          h('thead', {}, h('tr', {}, m.estados.map((e) => h('th', { class: 'th-estado', title: e }, corto(e, 9))), h('th', { class: 'th-suma' }, 'Σ'))),
          h('tbody', {}, h('tr', {}, m.pi.map((v, i) => h('td', {}, campoNumero(v, (x) => { m.pi[i] = x; actualizarSumas(); alEditarNumero(); }))), piTd))
        )
      )
    );

    panel.append(
      h('section', { class: 'seccion' }, listaNombres('Estados ocultos', m.estados, quitarEstado, agregarEstado, H.MAX_ESTADOS, '+ Agregar estado')),
      h('section', { class: 'seccion' }, listaNombres('Símbolos observables', m.simbolos, quitarSimbolo, agregarSimbolo, H.MAX_SIMBOLOS, '+ Agregar símbolo')),
      h('section', { class: 'seccion' },
        h('h2', {}, 'Parámetros λ = (A, B, π)'),
        tablaPi,
        tablaMatriz('A — transición: P(q', 'Cada fila es el estado de ORIGEN y debe sumar 1.', m.estados, m.estados, m.A, 'A'),
        tablaMatriz('B — emisión: P(símbolo | estado)', 'Cada fila es un estado oculto y debe sumar 1.', m.estados, m.simbolos, m.B, 'B'),
        h('div', { class: 'fila' },
          h('button', { class: 'btn btn-suave', type: 'button', onClick: normalizarTodo, title: 'Divide cada fila entre su suma' }, 'Normalizar filas'),
          h('button', { class: 'btn btn-suave', type: 'button', onClick: uniformeTodo, title: 'Todos los valores iguales' }, 'Poner uniforme')
        ),
        h('p', { class: 'ayuda' }, 'Puedes escribir decimales (0.25) o fracciones (1/3).')
      )
    );
    // El título de A necesita subíndices: se corrige tras construirlo
    const titulos = panel.querySelectorAll('.cpt-titulo');
    if (titulos[1]) titulos[1].replaceChildren('A — transición: P(q', h('sub', {}, 't+1'), ' = destino | q', h('sub', {}, 't'), ' = origen)');
  }

  function construirEstado() {
    const v = H.validar(S.modelo);
    const caja = $('hmmEstadoModelo');
    caja.className = 'estado-red ' + (v.ok ? 'ok' : 'mal');
    caja.replaceChildren(...[
      h('div', { class: 'estado-linea' },
        h('span', { class: 'estado-icono' }, v.ok ? '✓' : '!'),
        h('strong', {}, v.ok ? 'El modelo es válido' : 'El modelo tiene problemas'),
        h('span', { class: 'estado-conteo' }, `${S.modelo.estados.length} estados · ${S.modelo.simbolos.length} símbolos`)
      ),
      !v.ok && listaDeErrores(v.errores.slice(0, 4)),
      !v.ok && v.errores.length > 4 && h('p', { class: 'ayuda' }, `… y ${v.errores.length - 4} más.`)
    ].filter(Boolean));
  }

  /* ================================ DIAGRAMA DE ESTADOS ================================ */

  const ANCHO = 760;
  const ALTO = 470;
  const RADIO = 34;

  function posiciones() {
    const m = S.modelo;
    const N = m.estados.length;
    if (!m.posiciones || Object.keys(m.posiciones).length !== N) {
      m.posiciones = {};
      const cx = ANCHO / 2;
      const cy = ALTO / 2;
      const r = N === 2 ? 150 : Math.min(190, 70 + N * 22);
      m.estados.forEach((e, i) => {
        const ang = N === 2 ? (i === 0 ? Math.PI : 0) : -Math.PI / 2 + (2 * Math.PI * i) / N;
        m.posiciones[e] = { x: cx + r * 1.25 * Math.cos(ang), y: cy + r * 0.92 * Math.sin(ang) };
      });
    }
    return m.estados.map((e) => m.posiciones[e] || { x: ANCHO / 2, y: ALTO / 2 });
  }

  function flecha(a, b, p, ancho, destacado, etiqueta, centro) {
    // curva cuadrática que se desvía a la izquierda del sentido a→b (así a→b y b→a no se encimen)
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const L = Math.hypot(dx, dy) || 1;
    const curva = Math.min(46, 22 + L * 0.06);
    const c = { x: (a.x + b.x) / 2 + (-dy / L) * curva, y: (a.y + b.y) / 2 + (dx / L) * curva };
    const dirA = { x: c.x - a.x, y: c.y - a.y };
    const dirB = { x: c.x - b.x, y: c.y - b.y };
    const la = Math.hypot(dirA.x, dirA.y) || 1;
    const lb = Math.hypot(dirB.x, dirB.y) || 1;
    const p0 = { x: a.x + (dirA.x / la) * RADIO, y: a.y + (dirA.y / la) * RADIO };
    const p2 = { x: b.x + (dirB.x / lb) * (RADIO + 5), y: b.y + (dirB.y / lb) * (RADIO + 5) };
    const color = destacado ? COLOR.camino : COLOR.arista;
    const g = svgEl('g', {});
    g.append(
      svgEl('path', { d: `M${p0.x},${p0.y} Q${c.x},${c.y} ${p2.x},${p2.y}`, fill: 'none', stroke: color, 'stroke-width': ancho, 'marker-end': destacado ? 'url(#puntaCamino)' : 'url(#punta)', opacity: destacado ? 1 : 0.85 })
    );
    if (etiqueta) {
      const mx = 0.25 * p0.x + 0.5 * c.x + 0.25 * p2.x;
      const my = 0.25 * p0.y + 0.5 * c.y + 0.25 * p2.y;
      const t = svgEl('text', { x: mx, y: my + 4, 'text-anchor': 'middle', 'font-size': 12, fill: '#344054', stroke: '#fbfcff', 'stroke-width': 3.5, 'paint-order': 'stroke' }, etiqueta);
      g.append(t);
    }
    return g;
  }

  function autobucle(a, p, ancho, etiqueta) {
    const cx = ANCHO / 2;
    const cy = ALTO / 2;
    let ux = a.x - cx;
    let uy = a.y - cy;
    let l = Math.hypot(ux, uy);
    if (l < 1) {
      ux = 0;
      uy = -1;
      l = 1;
    }
    ux /= l;
    uy /= l;
    const rot = (x, y, ang) => ({ x: x * Math.cos(ang) - y * Math.sin(ang), y: x * Math.sin(ang) + y * Math.cos(ang) });
    const e1 = rot(ux, uy, -0.55);
    const e2 = rot(ux, uy, 0.55);
    const k1 = rot(ux, uy, -0.95);
    const k2 = rot(ux, uy, 0.95);
    const R = RADIO;
    const g = svgEl('g', {});
    g.append(
      svgEl('path', {
        d: `M${a.x + e1.x * R},${a.y + e1.y * R} C${a.x + k1.x * (R + 58)},${a.y + k1.y * (R + 58)} ${a.x + k2.x * (R + 58)},${a.y + k2.y * (R + 58)} ${a.x + e2.x * (R + 4)},${a.y + e2.y * (R + 4)}`,
        fill: 'none', stroke: COLOR.arista, 'stroke-width': ancho, 'marker-end': 'url(#punta)', opacity: 0.85
      })
    );
    if (etiqueta) g.append(svgEl('text', { x: a.x + ux * (R + 40), y: a.y + uy * (R + 40) + 4, 'text-anchor': 'middle', 'font-size': 12, fill: '#344054', stroke: '#fbfcff', 'stroke-width': 3.5, 'paint-order': 'stroke' }, etiqueta));
    return g;
  }

  let svgDiagrama = null;
  let arrastreNodo = null;

  function dibujarDiagrama() {
    if (!svgDiagrama) return;
    const m = S.modelo;
    const N = m.estados.length;
    const pos = posiciones();
    svgDiagrama.replaceChildren();
    const ley = $('hmmLeyendaCamino');
    if (ley) ley.hidden = S.problema !== 'decodificacion';
    const defs = svgEl('defs', {});
    const punta = (id, color) =>
      defs.append(
        svgEl('marker', { id, viewBox: '0 0 10 10', refX: 9, refY: 5, markerWidth: 11, markerHeight: 11, markerUnits: 'userSpaceOnUse', orient: 'auto' }).appendChild(svgEl('path', { d: 'M0,0 L10,5 L0,10 z', fill: color })).parentNode
      );
    punta('punta', COLOR.arista);
    punta('puntaCamino', COLOR.camino);
    svgDiagrama.append(defs);

    const gA = svgEl('g', { 'data-capa': 'aristas' });
    const gN = svgEl('g', { 'data-capa': 'nodos' });
    svgDiagrama.append(gA, gN);

    // estados del camino de Viterbi (para resaltarlos)
    const r = S.resultado;
    const camino = r && !S.obsoleto && S.problema === 'decodificacion' && r.camino && r.camino.length ? r.camino : null;
    const enCamino = new Map();
    if (camino) camino.forEach((i, t) => enCamino.set(i, (enCamino.get(i) || []).concat(t + 1)));
    const aristasCamino = new Set();
    if (camino) for (let t = 1; t < camino.length; t++) aristasCamino.add(camino[t - 1] + '>' + camino[t]);

    for (let i = 0; i < N; i++) {
      for (let j = 0; j < N; j++) {
        const p = m.A[i][j];
        if (!(p > 1e-12)) continue;
        const mostrarEt = N <= 4;
        const et = mostrarEt ? String(+p.toFixed(3)) : '';
        const ancho = 1 + 3 * p;
        const dest = aristasCamino.has(i + '>' + j);
        const g = i === j ? autobucle(pos[i], p, ancho, et) : flecha(pos[i], pos[j], p, ancho, dest, et);
        g.append(svgEl('title', {}, `P(${m.estados[j]} | ${m.estados[i]}) = ${p}`));
        gA.append(g);
      }
    }

    m.estados.forEach((nombre, i) => {
      const g = svgEl('g', { transform: `translate(${pos[i].x},${pos[i].y})`, style: 'cursor:grab', 'data-i': i });
      const activo = enCamino.has(i);
      const resaltado = S.estadoResaltado === i;
      g.append(
        svgEl('circle', { r: RADIO, fill: activo ? COLOR.caminoFondo : COLOR.nodo, stroke: resaltado ? COLOR.sel : activo ? COLOR.camino : COLOR.borde, 'stroke-width': resaltado || activo ? 3 : 2 }),
        svgEl('text', { y: -1, 'text-anchor': 'middle', 'font-size': 13, 'font-weight': 700, fill: COLOR.texto }, corto(nombre, 8)),
        svgEl('text', { y: 13, 'text-anchor': 'middle', 'font-size': 10.5, fill: COLOR.sub }, `π ${+(+m.pi[i]).toFixed(2)}`)
      );
      if (activo) g.append(svgEl('text', { y: RADIO + 16, 'text-anchor': 'middle', 'font-size': 11.5, 'font-weight': 700, fill: COLOR.camino }, 't = ' + enCamino.get(i).join(', ')));
      const emi = m.simbolos.map((s, k) => `${s}: ${m.B[i][k]}`).join('\n');
      g.append(svgEl('title', {}, `${nombre}\nπ = ${m.pi[i]}\nEmisión:\n${emi}`));
      gN.append(g);
    });
  }

  function iniciarArrastre() {
    const aPunto = (e) => {
      const p = svgDiagrama.createSVGPoint();
      p.x = e.clientX;
      p.y = e.clientY;
      return p.matrixTransform(svgDiagrama.getScreenCTM().inverse());
    };
    svgDiagrama.addEventListener('pointerdown', (e) => {
      const g = e.target.closest('g[data-i]');
      if (!g) return;
      const i = +g.dataset.i;
      const pos = posiciones()[i];
      const p = aPunto(e);
      arrastreNodo = { i, dx: pos.x - p.x, dy: pos.y - p.y, movio: false };
      svgDiagrama.setPointerCapture(e.pointerId);
    });
    svgDiagrama.addEventListener('pointermove', (e) => {
      if (!arrastreNodo) return;
      const p = aPunto(e);
      const nom = S.modelo.estados[arrastreNodo.i];
      S.modelo.posiciones[nom] = { x: Math.max(RADIO + 6, Math.min(ANCHO - RADIO - 6, p.x + arrastreNodo.dx)), y: Math.max(RADIO + 24, Math.min(ALTO - RADIO - 6, p.y + arrastreNodo.dy)) };
      arrastreNodo.movio = true;
      dibujarDiagrama();
    });
    const fin = () => {
      if (arrastreNodo && arrastreNodo.movio) guardarBorrador();
      arrastreNodo = null;
    };
    svgDiagrama.addEventListener('pointerup', fin);
    svgDiagrama.addEventListener('pointercancel', fin);
  }

  function reorganizar() {
    S.modelo.posiciones = null;
    dibujarDiagrama();
    guardarBorrador();
  }

  /** Diagrama como SVG autónomo (para el informe de impresión). */
  function diagramaComoSvg() {
    const copia = svgDiagrama.cloneNode(true);
    copia.setAttribute('xmlns', NS);
    copia.setAttribute('viewBox', `0 0 ${ANCHO} ${ALTO}`);
    copia.setAttribute('width', '100%');
    copia.removeAttribute('class');
    copia.setAttribute('style', 'display:block;margin:0 auto;max-width:700px');
    copia.setAttribute('font-family', 'Arial, Helvetica, sans-serif');
    copia.querySelectorAll('g[data-i]').forEach((g) => g.removeAttribute('style'));
    return copia.outerHTML;
  }

  /* ============================= RETÍCULA (trellis) y gráfica ============================= */

  function construirVisual() {
    const caja = $('hmmVisual');
    const titulo = $('hmmVisualTitulo');
    caja.replaceChildren();
    const r = S.resultado;
    if (!r || S.error || S.obsoleto) {
      titulo.textContent = 'Retícula (trellis)';
      caja.append(h('p', { class: 'vacio chico', style: 'padding:14px 18px' }, S.obsoleto && r ? 'El modelo o los datos cambiaron: ejecuta de nuevo para actualizar esta gráfica.' : 'Aquí aparecerá la retícula de estados × tiempo, o la gráfica de aprendizaje, cuando ejecutes el algoritmo.'));
      return;
    }
    if (S.problema === 'aprendizaje') {
      titulo.textContent = 'Log-verosimilitud por iteración';
      caja.append(graficaAprendizaje(r));
    } else {
      titulo.textContent = S.problema === 'decodificacion' ? 'Retícula: camino de Viterbi' : 'Retícula: probabilidad de cada estado (γ)';
      if (r.imposible) caja.append(h('p', { class: 'vacio chico', style: 'padding:14px 18px' }, 'La secuencia es imposible con este modelo: no hay retícula que dibujar.'));
      else caja.append(reticula(r));
    }
  }

  function reticula(r) {
    const m = S.modelo;
    const obs = S.secuencias[0];
    const T = obs.length;
    const N = m.estados.length;
    const dx = Math.max(44, Math.min(96, Math.floor(700 / T)));
    const dy = 40;
    const x0 = 96;
    const y0 = 26;
    const ancho = x0 + dx * (T - 1) + 50;
    const alto = y0 + dy * (N - 1) + 56;
    const svg = svgEl('svg', { viewBox: `0 0 ${ancho} ${alto}`, width: ancho, height: alto, role: 'img', 'aria-label': 'Retícula de estados por instante', style: 'display:block' });
    const X = (t) => x0 + dx * t;
    const Y = (i) => y0 + dy * i;
    // etiquetas de estado y de instante
    m.estados.forEach((e, i) => svg.append(svgEl('text', { x: x0 - 22, y: Y(i) + 4, 'text-anchor': 'end', 'font-size': 12, 'font-weight': 600, fill: COLOR.texto }, corto(e, 11))));
    for (let t = 0; t < T; t++) {
      svg.append(svgEl('text', { x: X(t), y: y0 + dy * (N - 1) + 30, 'text-anchor': 'middle', 'font-size': 11.5, fill: COLOR.sub }, corto(m.simbolos[obs[t]], Math.max(4, Math.floor(dx / 7)))));
      svg.append(svgEl('text', { x: X(t), y: y0 + dy * (N - 1) + 44, 'text-anchor': 'middle', 'font-size': 10.5, fill: '#98a2b3' }, 't=' + (t + 1)));
    }
    if (S.problema === 'decodificacion') {
      // flechas ψ (tenues) y camino óptimo (marcado)
      const onCamino = new Set(r.camino.map((i, t) => t + ':' + i));
      for (let t = 1; t < T; t++) {
        for (let j = 0; j < N; j++) {
          const i = r.psi[t][j];
          const dest = onCamino.has(t + ':' + j) && onCamino.has(t - 1 + ':' + i) && r.camino[t - 1] === i;
          svg.append(svgEl('line', { x1: X(t - 1), y1: Y(i), x2: X(t), y2: Y(j), stroke: dest ? COLOR.camino : COLOR.tenue, 'stroke-width': dest ? 4 : 1.2, opacity: dest ? 1 : 0.9 }));
        }
      }
      for (let t = 0; t < T; t++) {
        for (let i = 0; i < N; i++) {
          const dest = r.camino[t] === i;
          svg.append(svgEl('circle', { cx: X(t), cy: Y(i), r: dest ? 13 : 9, fill: dest ? COLOR.caminoFondo : '#fff', stroke: dest ? COLOR.camino : COLOR.tenue, 'stroke-width': dest ? 3 : 1.5 }));
        }
      }
    } else {
      // evaluación: relleno proporcional a γ
      for (let t = 0; t < T; t++) {
        for (let i = 0; i < N; i++) {
          const g = r.gamma[t][i];
          const masProb = r.masProbables[t] === i;
          const c = svgEl('circle', { cx: X(t), cy: Y(i), r: 15, fill: `rgba(13,148,136,${(0.08 + 0.92 * g).toFixed(3)})`, stroke: masProb ? COLOR.camino : COLOR.tenue, 'stroke-width': masProb ? 2.6 : 1.2 });
          c.append(svgEl('title', {}, `γ${t + 1}(${m.estados[i]}) = ${num(g)}`));
          svg.append(c);
          svg.append(svgEl('text', { x: X(t), y: Y(i) + 3.5, 'text-anchor': 'middle', 'font-size': 10, 'font-weight': 700, fill: g > 0.55 ? '#fff' : COLOR.texto, 'pointer-events': 'none' }, Math.round(g * 100)));
        }
      }
    }
    return h('div', { class: 'visual-scroll' }, svg);
  }

  function graficaAprendizaje(r) {
    const its = r.iteraciones;
    const W = 560;
    const Hh = 190;
    const mx = 62;
    const my = 24;
    const svg = svgEl('svg', { viewBox: `0 0 ${W} ${Hh + 34}`, width: W, height: Hh + 34, role: 'img', 'aria-label': 'Log-verosimilitud por iteración', style: 'display:block;margin:6px auto' });
    const ys = its.map((x) => x.logVerosimilitud);
    let lo = Math.min(...ys);
    let hi = Math.max(...ys);
    if (hi - lo < 1e-9) {
      hi += 0.5;
      lo -= 0.5;
    }
    const X = (k) => mx + ((W - mx - 16) * k) / Math.max(1, its.length - 1);
    const Y = (v) => my + (Hh - 2 * my) * (1 - (v - lo) / (hi - lo));
    for (let g = 0; g <= 4; g++) {
      const v = lo + ((hi - lo) * g) / 4;
      svg.append(svgEl('line', { x1: mx, x2: W - 16, y1: Y(v), y2: Y(v), stroke: '#e4e8f4' }));
      svg.append(svgEl('text', { x: mx - 6, y: Y(v) + 4, 'text-anchor': 'end', 'font-size': 11, fill: COLOR.sub }, v.toFixed(Math.abs(hi - lo) < 0.01 ? 5 : 2)));
    }
    const pts = ys.map((v, k) => `${X(k)},${Y(v)}`).join(' ');
    svg.append(svgEl('polyline', { points: pts, fill: 'none', stroke: COLOR.camino, 'stroke-width': 2.6, 'stroke-linejoin': 'round' }));
    ys.forEach((v, k) => {
      if (its.length <= 40 || k % Math.ceil(its.length / 40) === 0) {
        const c = svgEl('circle', { cx: X(k), cy: Y(v), r: 3.6, fill: '#fff', stroke: COLOR.camino, 'stroke-width': 2 });
        c.append(svgEl('title', {}, `Modelo ${its[k].n}: log P(O|λ) = ${v}`));
        svg.append(c);
      }
    });
    svg.append(svgEl('text', { x: (mx + W - 16) / 2, y: Hh + 22, 'text-anchor': 'middle', 'font-size': 12, fill: COLOR.sub }, 'iteración (modelo λ₀ → λ₁ → …)'));
    svg.append(svgEl('text', { x: 4, y: 10, 'font-size': 12, fill: COLOR.sub }, 'log P(O | λ)'));
    return h('div', { class: 'visual-scroll' }, svg);
  }

  /* ============================== PANEL DERECHO: datos ============================== */

  function chipsSecuencia(idx, k, activa) {
    const m = S.modelo;
    const cont = h('div', { class: 'chips-seq' + (activa ? ' activa' : '') });
    if (!idx.length) cont.append(h('span', { class: 'vacio chico' }, 'Vacía: elige símbolos abajo.'));
    idx.forEach((s, t) =>
      cont.append(
        h('span', { class: 'chip-seq', title: `O${t + 1}` },
          h('small', {}, t + 1),
          m.simbolos[s],
          activa && h('button', { type: 'button', 'aria-label': 'Quitar observación ' + (t + 1), onClick: () => { S.secuencias[k].splice(t, 1); cambio(false); } }, '×')
        )
      )
    );
    return cont;
  }

  function construirProblema() {
    const p = H.PROBLEMAS.find((x) => x.id === S.problema);
    const caja = $('hmmProblema');
    caja.replaceChildren(
      h('div', { class: 'problema-actual' },
        h('div', { class: 'problema-etq' }, 'Problema elegido'),
        h('strong', {}, p.titulo),
        h('p', {}, p.pregunta),
        h('div', { class: 'algoritmo-auto' },
          h('span', {}, 'Algoritmo que usará el programa'),
          h('b', {}, H.algoritmoPara(p.id))
        ),
        h('p', { class: 'ayuda' }, p.resumen),
        h('button', { class: 'btn btn-suave', type: 'button', onClick: () => bus.emit('abrir-selector') }, 'Cambiar tipo de problema')
      )
    );
  }

  function aplicarTexto(texto) {
    const m = S.modelo;
    const partes = texto.split(/[,;\n→>]+/).map((x) => x.trim()).filter(Boolean);
    const lista = partes.length === 1 && /\s/.test(partes[0]) && !m.simbolos.some((s) => s.toLowerCase() === partes[0].toLowerCase()) ? partes[0].split(/\s+/) : partes;
    const idx = [];
    for (const nombre of lista) {
      let k = m.simbolos.findIndex((s) => s.trim().toLowerCase() === nombre.toLowerCase());
      if (k < 0 && /^\d+$/.test(nombre) && +nombre >= 1 && +nombre <= m.simbolos.length) k = +nombre - 1;
      if (k < 0) {
        toast(`"${nombre}" no es un símbolo del modelo.`, 'error');
        return false;
      }
      idx.push(k);
    }
    if (idx.length > H.MAX_LONGITUD) {
      toast(`El máximo es ${H.MAX_LONGITUD} observaciones por secuencia.`, 'error');
      return false;
    }
    S.secuencias[S.activa] = idx;
    cambio(false);
    return true;
  }

  function muestra() {
    const m = S.modelo;
    if (!H.validar(m).ok) return toast('Primero corrige el modelo para poder generar una muestra.', 'info');
    const elegir = (p) => {
      let u = Math.random();
      for (let i = 0; i < p.length; i++) {
        u -= p[i];
        if (u < 0) return i;
      }
      return p.length - 1;
    };
    let q = elegir(m.pi);
    const o = [];
    for (let t = 0; t < 6; t++) {
      o.push(elegir(m.B[q]));
      q = elegir(m.A[q]);
    }
    S.secuencias[S.activa] = o;
    cambio(false);
  }

  function construirDatos() {
    const m = S.modelo;
    const caja = $('hmmDatos');
    caja.replaceChildren();
    const aprende = S.problema === 'aprendizaje';
    if (!aprende && S.activa !== 0) S.activa = 0;
    if (S.activa >= S.secuencias.length) S.activa = S.secuencias.length - 1;

    const visibles = aprende ? S.secuencias : [S.secuencias[0]];
    const lista = h('div', { class: 'lista-secuencias' });
    visibles.forEach((idx, k) => {
      const activa = aprende ? k === S.activa : true;
      lista.append(
        h('div', { class: 'secuencia' + (activa ? ' activa' : ''), onClick: aprende && !activa ? () => { S.activa = k; construirDatos(); } : null },
          h('div', { class: 'secuencia-cab' },
            h('b', {}, aprende ? `Secuencia ${k + 1}` : 'Secuencia de observaciones'),
            h('span', { class: 'ayuda' }, `${idx.length} observaciones`),
            aprende && S.secuencias.length > 1 && h('button', { class: 'btn btn-suave btn-chico', type: 'button', title: 'Quitar esta secuencia', onClick: (e) => { e.stopPropagation(); S.secuencias.splice(k, 1); S.activa = Math.max(0, Math.min(S.activa, S.secuencias.length - 1)); cambio(false); } }, '✕')
          ),
          chipsSecuencia(idx, k, activa)
        )
      );
    });
    caja.append(lista);

    // botones de símbolos
    caja.append(
      h('div', { class: 'bloque' },
        h('label', { class: 'etiqueta' }, 'Agregar observación' + (aprende ? ` a la secuencia ${S.activa + 1}` : '')),
        h('div', { class: 'botones-simbolo' },
          m.simbolos.map((s, k) =>
            h('button', { class: 'btn btn-suave', type: 'button', onClick: () => {
              if (S.secuencias[S.activa].length >= H.MAX_LONGITUD) return toast(`El máximo es ${H.MAX_LONGITUD} observaciones.`, 'info');
              S.secuencias[S.activa].push(k);
              cambio(false);
            } }, '+ ', s)
          )
        )
      )
    );

    const entrada = h('input', { class: 'campo', id: 'hmmTexto', type: 'text', placeholder: 'o escribe: ' + corto(m.simbolos.slice(0, 3).join(', '), 40), spellcheck: 'false', 'aria-label': 'Escribir la secuencia' });
    entrada.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        if (aplicarTexto(entrada.value)) entrada.value = '';
      }
    });
    caja.append(
      h('div', { class: 'bloque' },
        h('div', { class: 'fila' },
          entrada,
          h('button', { class: 'btn', type: 'button', onClick: () => { if (aplicarTexto(entrada.value)) entrada.value = ''; } }, 'Aplicar')
        ),
        h('p', { class: 'ayuda' }, 'Separa con comas los nombres de los símbolos (o sus números 1, 2, …). «Aplicar» reemplaza la secuencia.'),
        h('div', { class: 'fila', style: 'margin-top:8px' },
          h('button', { class: 'btn btn-suave', type: 'button', onClick: () => { S.secuencias[S.activa] = []; cambio(false); } }, 'Vaciar'),
          h('button', { class: 'btn btn-suave', type: 'button', onClick: muestra, title: 'Genera 6 observaciones al azar con el modelo' }, 'Muestra al azar'),
          aprende && h('button', { class: 'btn btn-suave', type: 'button', onClick: () => { if (S.secuencias.length >= 20) return toast('El máximo es 20 secuencias.', 'info'); S.secuencias.push([]); S.activa = S.secuencias.length - 1; cambio(false); } }, '+ Secuencia')
        )
      )
    );

    if (aprende) {
      const iter = h('input', { class: 'campo campo-chico', type: 'number', min: 1, max: 1000, value: S.maxIter, 'aria-label': 'Máximo de iteraciones' });
      iter.addEventListener('change', () => { S.maxIter = Math.max(1, Math.min(1000, Math.round(+iter.value) || 50)); iter.value = S.maxIter; });
      const tol = h('select', { class: 'campo campo-chico', 'aria-label': 'Tolerancia' },
        [['1e-4', '0.0001'], ['1e-6', '0.000001'], ['1e-8', '0.00000001'], ['0', 'sin límite (todas las iteraciones)']].map(([v, t]) => h('option', { value: v, selected: String(S.tol) === String(+v) }, t))
      );
      tol.addEventListener('change', () => { S.tol = +tol.value; });
      caja.append(
        h('div', { class: 'bloque' },
          h('div', { class: 'fila' }, h('label', { class: 'etiqueta sin-margen' }, 'Máximo de iteraciones'), iter),
          h('div', { class: 'fila' }, h('label', { class: 'etiqueta sin-margen' }, 'Detener si la mejora es menor que'), tol)
        )
      );
    }

    const ok = H.validar(m).ok;
    const hayDatos = secuenciasUsadas().every((s) => s.length) && secuenciasUsadas().length > 0;
    const algoritmo = H.algoritmoPara(S.problema);
    caja.append(
      ...[
        h('button', { class: 'btn btn-primario btn-grande', id: 'hmmEjecutar', type: 'button', disabled: !ok || !hayDatos, onClick: ejecutar }, 'Ejecutar ' + algoritmo),
        !ok && h('p', { class: 'ayuda ayuda-mal' }, 'Corrige el modelo (panel izquierdo) para poder ejecutar.'),
        ok && !hayDatos && h('p', { class: 'ayuda' }, aprende ? 'Todas las secuencias necesitan al menos una observación.' : 'Agrega al menos una observación.')
      ].filter(Boolean)
    );
    const selOpt = caja.querySelector('select option[selected]');
    if (selOpt) selOpt.selected = true;
  }

  /* ================================== ejecución ================================== */

  function ejecutar() {
    S.error = null;
    S.resultado = null;
    S.verif = null;
    S.sel = null;
    const m = S.modelo;
    try {
      const usar = secuenciasUsadas();
      if (S.problema === 'aprendizaje') {
        S.resultado = H.resolver(m, 'aprendizaje', usar, { maxIter: S.maxIter, tol: S.tol });
        S.verif = H.verificar(m, 'aprendizaje', null, S.resultado);
      } else {
        S.resultado = H.resolver(m, S.problema, usar[0]);
        S.verif = S.resultado.imposible ? null : H.verificar(m, S.problema, usar[0], S.resultado);
      }
      S.obsoleto = false;
    } catch (e) {
      S.error = e.message;
      S.obsoleto = false;
    }
    dibujarDiagrama();
    construirResultado();
    construirVisual();
    const dest = $('hmmResultado');
    if (dest && dest.scrollIntoView) dest.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }

  /* ================================ PANEL DERECHO: resultado ================================ */

  function tablaVerificacion() {
    const v = S.verif;
    if (!v) return null;
    if (v.disponible === false) return h('div', { class: 'verif neutra' }, h('b', {}, 'Comprobación independiente no disponible. '), v.motivo + ' El resultado se calculó igualmente con el algoritmo.');
    if (S.problema === 'evaluacion') {
      return h('div', { class: 'verif ' + (v.ok ? 'ok' : 'mal') },
        h('b', {}, v.ok ? '✓ Verificado. ' : '✗ No coincide. '),
        `Se sumaron las ${v.total.toLocaleString('es-MX')} trayectorias posibles (sin usar α ni β) y se obtuvo ${num(v.pReferencia)}. ` +
          (v.difBackward !== null && v.difBackward !== undefined ? 'Backward da el mismo valor.' : '')
      );
    }
    if (S.problema === 'decodificacion') {
      return h('div', { class: 'verif ' + (v.ok ? 'ok' : 'mal') },
        h('b', {}, v.ok ? '✓ Verificado. ' : '✗ No coincide. '),
        `Entre las ${v.total.toLocaleString('es-MX')} trayectorias posibles, la mejor tiene probabilidad ${num(v.pReferencia)}; es la misma que la de Viterbi.`
      );
    }
    const partes = [];
    partes.push(v.monotona ? 'log P(O|λ) nunca bajó entre iteraciones' : `log P(O|λ) bajó ${v.peorBajada.toExponential(2)}`);
    partes.push(v.filasValidas ? 'el modelo aprendido sigue siendo válido (las filas suman 1)' : 'el modelo aprendido no es válido');
    if (v.comparaIteracion) partes.push(v.comparaIteracion.ok ? 'la primera iteración coincide con un EM calculado por enumeración de trayectorias' : `la primera iteración difiere ${v.comparaIteracion.maxDiferencia.toExponential(2)} del EM por enumeración`);
    return h('div', { class: 'verif ' + (v.ok ? 'ok' : 'mal') }, h('b', {}, v.ok ? '✓ Verificado. ' : '✗ Revisar. '), partes.join('; ') + '.');
  }

  function seleccionable(td, tipo, t, j) {
    td.classList.add('celda-click');
    if (S.sel && S.sel.tipo === tipo && S.sel.t === t && S.sel.j === j) td.classList.add('celda-sel');
    td.tabIndex = 0;
    td.setAttribute('role', 'button');
    const elegir = () => {
      S.sel = { tipo, t, j };
      S.estadoResaltado = j;
      dibujarDiagrama();
      construirResultado();
    };
    td.addEventListener('click', elegir);
    td.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); elegir(); } });
    return td;
  }

  function tablaTiempoEstado(titulo, matriz, opciones) {
    const m = S.modelo;
    opciones = opciones || {};
    const cab = h('tr', {}, h('th', {}, 't'), h('th', {}, 'Obs.'), m.estados.map((e) => h('th', { class: 'th-num', title: e }, corto(e, 8))), opciones.extraCab && h('th', {}, opciones.extraCab));
    const obs = S.secuencias[0];
    const filas = matriz.map((fila, t) =>
      h('tr', {},
        h('td', {}, t + 1),
        h('td', { title: m.simbolos[obs[t]] }, corto(m.simbolos[obs[t]], 9)),
        fila.map((x, j) => {
          const td = h('td', { class: 'num' + (opciones.resalta && opciones.resalta(t, j) ? ' resalta' : '') }, opciones.formato ? opciones.formato(x, t, j) : num(x));
          return opciones.clic ? seleccionable(td, opciones.clic, t, j) : td;
        }),
        opciones.extra && h('td', {}, opciones.extra(t))
      )
    );
    return h('div', { class: 'cpt-scroll tabla-res' }, h('table', { class: 'mini-tabla' }, h('thead', {}, cab), h('tbody', {}, filas)));
  }

  function detalleCelda(r) {
    const sel = S.sel;
    const m = S.modelo;
    if (!sel) return h('p', { class: 'ayuda' }, 'Toca una celda de la tabla para ver su cálculo paso a paso.');
    const obs = S.secuencias[0];
    const { t, j } = sel;
    const nombre = m.estados[j];
    const O = m.simbolos[obs[t]];
    if (sel.tipo === 'alpha') {
      if (r.escalado) return h('p', { class: 'ayuda' }, 'Con escalamiento, α está normalizado por fila; el paso a paso no se muestra para no mezclar escalas.');
      const a = r.forward.alpha;
      if (t === 0) {
        return h('div', { class: 'paso-detalle' },
          h('b', {}, `α1(${nombre}) = π(${nombre}) · b(${nombre}, ${O})`),
          h('p', { class: 'mono' }, `= ${num(m.pi[j])} · ${num(m.B[j][obs[0]])} = ${num(a[0][j])}`)
        );
      }
      const d = H.detalleForward(m, a, obs, t, j);
      return h('div', { class: 'paso-detalle' },
        h('b', {}, `α${t + 1}(${nombre}) = [ Σᵢ α${t}(i) · a(i, ${nombre}) ] · b(${nombre}, ${O})`),
        h('table', { class: 'mini-tabla' },
          h('thead', {}, h('tr', {}, h('th', {}, 'Desde'), h('th', {}, `α${t}(i)`), h('th', {}, `a(i,${corto(nombre, 6)})`), h('th', {}, 'Producto'))),
          h('tbody', {}, d.terminos.map((x) => h('tr', {}, h('td', {}, m.estados[x.i]), h('td', { class: 'num' }, num(x.alphaAnterior)), h('td', { class: 'num' }, num(x.a)), h('td', { class: 'num' }, num(x.producto)))),
            h('tr', {}, h('td', { colspan: 3 }, h('b', {}, 'Suma')), h('td', { class: 'num' }, num(d.suma))))
        ),
        h('p', { class: 'mono' }, `α${t + 1}(${nombre}) = ${num(d.suma)} · ${num(d.b)} = ${num(d.resultado)}`)
      );
    }
    if (sel.tipo === 'delta') {
      if (r.escalado) return h('p', { class: 'ayuda' }, 'Con escalamiento, δ está dividido entre su máximo en cada fila; el paso a paso no se muestra.');
      if (t === 0) {
        return h('div', { class: 'paso-detalle' },
          h('b', {}, `δ1(${nombre}) = π(${nombre}) · b(${nombre}, ${O})`),
          h('p', { class: 'mono' }, `= ${num(m.pi[j])} · ${num(m.B[j][obs[0]])} = ${num(r.delta[0][j])}`)
        );
      }
      const d = H.detalleViterbi(m, r.delta, r.psi, obs, t, j);
      return h('div', { class: 'paso-detalle' },
        h('b', {}, `δ${t + 1}(${nombre}) = [ máxᵢ δ${t}(i) · a(i, ${nombre}) ] · b(${nombre}, ${O})`),
        h('table', { class: 'mini-tabla' },
          h('thead', {}, h('tr', {}, h('th', {}, 'Desde'), h('th', {}, `δ${t}(i)`), h('th', {}, `a(i,${corto(nombre, 6)})`), h('th', {}, 'Producto'))),
          h('tbody', {}, d.candidatos.map((x) => h('tr', { class: x.i === d.ganador ? 'ganador' : '' }, h('td', {}, m.estados[x.i] + (x.i === d.ganador ? '  ← máximo' : '')), h('td', { class: 'num' }, num(x.deltaAnterior)), h('td', { class: 'num' }, num(x.a)), h('td', { class: 'num' }, num(x.producto)))))
        ),
        h('p', { class: 'mono' }, `δ${t + 1}(${nombre}) = ${num(d.maximo)} · ${num(d.b)} = ${num(d.resultado)}   ψ${t + 1}(${nombre}) = ${m.estados[d.ganador]}`)
      );
    }
    return null;
  }

  function resultadoEvaluacion(r) {
    const m = S.modelo;
    const obs = S.secuencias[0];
    if (r.imposible) {
      return [
        h('div', { class: 'res-titulo' }, 'P(O | λ) = 0'),
        h('div', { class: 'verif mal' }, h('b', {}, 'Secuencia imposible. '), 'Con este modelo es imposible observar esa secuencia (alguna observación tiene probabilidad 0 en todos los caminos posibles). Revisa A y B.')
      ];
    }
    return [
      h('div', { class: 'res-titulo' }, 'P(O | λ) = ', h('span', { class: 'gran-num' }, r.pO < 1e-4 ? r.pO.toExponential(6) : String(+r.pO.toPrecision(9)))),
      h('div', { class: 'res-meta' },
        h('div', {}, h('span', { class: 'meta-etq' }, 'Algoritmo'), h('span', {}, 'Forward-Backward')),
        h('div', {}, h('span', { class: 'meta-etq' }, 'Secuencia'), obs.map((k, t) => h('span', { class: 'pastilla evidencia' }, m.simbolos[k]))),
        h('div', {}, h('span', { class: 'meta-etq' }, 'log P(O|λ)'), h('span', { class: 'mono' }, r.logPO.toFixed(6))),
        r.escalado && h('div', {}, h('span', { class: 'meta-etq' }, 'Escalamiento'), h('span', {}, 'Los números eran demasiado pequeños: α y β se normalizaron en cada instante (método de Rabiner) para no perder cifras.'))
      ),
      tablaVerificacion(),
      h('details', { class: 'detalle', open: true },
        h('summary', {}, r.escalado ? 'Forward: α normalizado' : 'Forward: α (probabilidad de ver O₁…Oₜ y estar en el estado en t)'),
        tablaTiempoEstado('α', r.forward.alpha, { clic: 'alpha' }),
        detalleCelda(r)
      ),
      h('details', { class: 'detalle' },
        h('summary', {}, 'Backward: β (probabilidad de ver el resto, dado el estado)'),
        tablaTiempoEstado('β', r.backward.beta),
        !r.escalado && h('p', { class: 'mono' }, `P(O|λ) = Σ π(i)·b(i,O₁)·β₁(i) = ${num(r.pOBackward)}`)
      ),
      h('details', { class: 'detalle', open: true },
        h('summary', {}, 'Posteriores γ: P(estado en t | toda la secuencia)'),
        tablaTiempoEstado('γ', r.gamma, { formato: (x) => pct(x), resalta: (t, j) => r.masProbables[t] === j, extraCab: 'Más probable', extra: (t) => m.estados[r.masProbables[t]] }),
        h('p', { class: 'ayuda' }, 'En verde, el estado individual más probable de cada instante. Ojo: no siempre forman la mejor trayectoria completa (eso lo resuelve Viterbi).')
      )
    ];
  }

  function resultadoDecodificacion(r) {
    const m = S.modelo;
    const obs = S.secuencias[0];
    if (r.imposible) {
      return [
        h('div', { class: 'res-titulo' }, 'Sin trayectoria posible'),
        h('div', { class: 'verif mal' }, h('b', {}, 'Secuencia imposible. '), 'Todas las trayectorias tienen probabilidad 0 con este modelo. Revisa A y B.')
      ];
    }
    const cam = h('div', { class: 'camino-viterbi' });
    r.camino.forEach((i, t) => {
      if (t) cam.append(h('span', { class: 'flecha-camino' }, '→'));
      cam.append(h('span', { class: 'pastilla consulta', title: `t = ${t + 1}, observación: ${m.simbolos[obs[t]]}` }, m.estados[i]));
    });
    return [
      h('div', { class: 'res-titulo' }, 'Q* = argmax P(Q, O | λ)'),
      cam,
      h('div', { class: 'res-meta' },
        h('div', {}, h('span', { class: 'meta-etq' }, 'Algoritmo'), h('span', {}, 'Viterbi')),
        h('div', {}, h('span', { class: 'meta-etq' }, 'P*'), h('span', { class: 'mono' }, r.pStar < 1e-4 ? r.pStar.toExponential(6) : String(+r.pStar.toPrecision(9)))),
        h('div', {}, h('span', { class: 'meta-etq' }, 'log P*'), h('span', { class: 'mono' }, r.logPStar.toFixed(6))),
        r.escalado && h('div', {}, h('span', { class: 'meta-etq' }, 'Escalamiento'), h('span', {}, 'δ se normaliza en cada instante para no perder cifras; el camino no cambia.'))
      ),
      tablaVerificacion(),
      h('details', { class: 'detalle', open: true },
        h('summary', {}, 'δ: mejor probabilidad de un camino que termina en cada estado'),
        tablaTiempoEstado('δ', r.delta, { clic: 'delta', resalta: (t, j) => r.camino[t] === j }),
        detalleCelda(r)
      ),
      h('details', { class: 'detalle' },
        h('summary', {}, 'ψ: de qué estado viene el mejor camino (retroceso)'),
        tablaTiempoEstado('ψ', r.psi, { formato: (x, t) => (t === 0 ? '—' : m.estados[x]), resalta: (t, j) => r.camino[t] === j }),
        h('p', { class: 'ayuda' }, 'Se parte del estado con mayor δ en el último instante y se sigue ψ hacia atrás. Los empates se resuelven a favor del estado de índice menor.')
      )
    ];
  }

  function tablaParametros(modelo, etiqueta) {
    const filaTabla = (titulo, cols, datos, filasNom) =>
      h('div', { class: 'bloque' },
        h('div', { class: 'cpt-titulo chico' }, titulo),
        h('div', { class: 'cpt-scroll' },
          h('table', { class: 'mini-tabla' },
            h('thead', {}, h('tr', {}, h('th', {}, ''), cols.map((c) => h('th', { class: 'th-num', title: c }, corto(c, 8))))),
            h('tbody', {}, datos.map((f, i) => h('tr', {}, h('td', {}, corto(filasNom[i], 10)), f.map((x) => h('td', { class: 'num' }, num(x))))))
          )
        )
      );
    return h('div', {},
      h('p', { class: 'etiqueta' }, etiqueta),
      filaTabla('π', modelo.estados, [modelo.pi], ['π']),
      filaTabla('A', modelo.estados, modelo.A, modelo.estados),
      filaTabla('B', modelo.simbolos, modelo.B, modelo.estados)
    );
  }

  function resultadoAprendizaje(r) {
    const its = r.iteraciones;
    const primera = its[0];
    const ultima = its[its.length - 1];
    const aviso = H.esSimetrico(r.modeloInicial);
    return [
      h('div', { class: 'res-titulo' }, 'Modelo aprendido λ*'),
      h('div', { class: 'res-meta' },
        h('div', {}, h('span', { class: 'meta-etq' }, 'Algoritmo'), h('span', {}, 'Baum-Welch (EM)')),
        h('div', {}, h('span', { class: 'meta-etq' }, 'Datos'), h('span', {}, `${r.secuencias.length} secuencia${r.secuencias.length === 1 ? '' : 's'} · ${r.secuencias.reduce((a, s) => a + s.length, 0)} observaciones`)),
        h('div', {}, h('span', { class: 'meta-etq' }, 'Iteraciones'), h('span', {}, String(its.length - 1))),
        h('div', {}, h('span', { class: 'meta-etq' }, 'log P(O|λ)'), h('span', { class: 'mono' }, `${primera.logVerosimilitud.toFixed(6)}  →  ${ultima.logVerosimilitud.toFixed(6)}`)),
        h('div', {}, h('span', { class: 'meta-etq' }, 'Se detuvo'), h('span', {}, r.motivo))
      ),
      aviso && h('div', { class: 'verif neutra' }, h('b', {}, 'Modelo inicial simétrico. '), 'Todos los estados son idénticos, así que Baum-Welch no puede distinguirlos (solo cambia B). Prueba con valores iniciales distintos en A, B o π.'),
      tablaVerificacion(),
      h('div', { class: 'fila', style: 'flex-wrap:wrap' },
        h('button', { class: 'btn btn-primario', type: 'button', onClick: usarModeloAprendido }, 'Usar el modelo aprendido'),
        h('span', { class: 'ayuda' }, 'Lo copia al editor para evaluarlo o decodificar con él.')
      ),
      tablaParametros(r.modelo, 'Parámetros aprendidos'),
      h('details', { class: 'detalle' },
        h('summary', {}, `Iteraciones (${its.length})`),
        h('div', { class: 'cpt-scroll tabla-res' },
          h('table', { class: 'mini-tabla' },
            h('thead', {}, h('tr', {}, h('th', {}, 'Modelo'), h('th', { class: 'th-num' }, 'log P(O|λ)'), h('th', { class: 'th-num' }, 'Mejora'))),
            h('tbody', {}, its.map((x) => h('tr', {}, h('td', {}, 'λ' + x.n), h('td', { class: 'num' }, x.logVerosimilitud.toFixed(8)), h('td', { class: 'num' }, x.mejora === null ? '—' : x.mejora.toExponential(3)))))
          )
        )
      ),
      h('details', { class: 'detalle' }, h('summary', {}, 'Modelo inicial (antes de aprender)'), tablaParametros(r.modeloInicial, ''))
    ];
  }

  function usarModeloAprendido() {
    const r = S.resultado;
    if (!r || S.problema !== 'aprendizaje') return;
    const nuevo = H.clonar(r.modelo);
    nuevo.nombre = S.modelo.nombre;
    nuevo.descripcion = S.modelo.descripcion;
    nuevo.posiciones = S.modelo.posiciones;
    S.modelo = nuevo;
    S.resultado = null;
    S.verif = null;
    S.obsoleto = false;
    construirTodo();
    guardarBorrador();
    toast('El modelo aprendido ya está en el editor.', 'ok');
  }

  function construirResultado() {
    const caja = $('hmmResultado');
    caja.replaceChildren();
    if (S.error) {
      caja.append(h('div', { class: 'tarjeta tarjeta-error' }, h('strong', {}, 'No se pudo calcular'), h('span', {}, S.error)));
      return;
    }
    if (!S.resultado) {
      caja.append(h('p', { class: 'vacio' }, 'Define el modelo y los datos, y pulsa «Ejecutar». Aquí verás el resultado, las tablas intermedias y su verificación.'));
      return;
    }
    const r = S.resultado;
    const cuerpo = S.problema === 'evaluacion' ? resultadoEvaluacion(r) : S.problema === 'decodificacion' ? resultadoDecodificacion(r) : resultadoAprendizaje(r);
    caja.append(
      h('div', { class: 'tarjeta' + (S.obsoleto ? ' obsoleta' : '') },
        S.obsoleto && h('div', { class: 'banner-obsoleto' }, 'El modelo o los datos cambiaron. Vuelve a ejecutar para actualizar.'),
        cuerpo
      )
    );
  }

  /* ================================= construcción general ================================= */

  function construirTodo() {
    construirEditor();
    construirEstado();
    construirProblema();
    dibujarDiagrama();
    construirDatos();
    construirResultado();
    construirVisual();
    $('nombreRed').value = S.modelo.nombre;
  }

  function init() {
    svgDiagrama = $('hmmDiagrama');
    iniciarArrastre();
    $('btnReorganizarHmm').addEventListener('click', reorganizar);
    S.modelo = modeloNuevo();
    construirTodo();
  }

  /* ================================= API para main.js ================================= */

  function activar(problema) {
    if (problema && S.problema !== problema) {
      S.problema = problema;
      S.sel = null;
      S.estadoResaltado = null;
      // el resultado de otro tipo de problema no se mezcla con el nuevo
      S.resultado = null;
      S.verif = null;
      S.error = null;
      S.obsoleto = false;
    }
    construirProblema();
    construirDatos();
    construirResultado();
    construirVisual();
    dibujarDiagrama();
    guardarBorrador();
  }

  function usarEjemplo(ej, mantenerProblema) {
    const m = H.clonar(ej.modelo);
    m.posiciones = null;
    cargarModelo(m, ej.secuencias, mantenerProblema ? null : ej.problema);
  }

  function restaurarBorrador() {
    const b = RB.HmmAlmacenamiento.cargarBorrador();
    if (!b) return false;
    cargarModelo(b.modelo, b.secuencias, null);
    return true;
  }

  async function nuevo() {
    if (!(await confirmar('Reemplazar el modelo actual', 'El modelo que tienes ahora se reemplazará. Si no lo has guardado en un archivo, se perderán los cambios.', 'Continuar', true))) return false;
    cargarModelo(modeloNuevo(), null, null);
    toast('Modelo nuevo en blanco (2 estados, 2 símbolos).', 'ok');
    return true;
  }

  function guardar() {
    const v = H.validar(S.modelo);
    const texto = RB.HmmAlmacenamiento.serializar(S.modelo, { secuencias: S.secuencias.filter((s) => s.length).map((s) => nombreSecuencia(S.modelo, s)), problema: S.problema });
    RB.Almacenamiento.descargarTexto(RB.HmmAlmacenamiento.nombreDeArchivo(S.modelo), texto);
    toast(v.ok ? 'Modelo guardado en tu carpeta de descargas.' : 'Guardado, pero el modelo aún tiene problemas pendientes.', v.ok ? 'ok' : 'info');
  }

  async function abrirTexto(texto, nombreArchivo) {
    const r = RB.HmmAlmacenamiento.deserializar(texto);
    if (!r.ok) {
      await modal('No se pudo abrir el archivo', [h('p', {}, `"${nombreArchivo}" no es un modelo válido:`), listaDeErrores(r.errores)]);
      return false;
    }
    if (!(await confirmar('Reemplazar el modelo actual', 'El modelo que tienes ahora se reemplazará. Si no lo has guardado en un archivo, se perderán los cambios.', 'Continuar', true))) return false;
    cargarModelo(r.modelo, r.secuencias, r.problema);
    toast(`Se abrió "${r.modelo.nombre}" (${r.modelo.estados.length} estados, ${r.modelo.simbolos.length} símbolos).`, 'ok');
    if (r.avisos.length) toast(r.avisos[0], 'info');
    return true;
  }

  function nombreModelo() {
    return S.modelo.nombre;
  }
  function ponerNombre(n) {
    S.modelo.nombre = n || 'Mi modelo oculto de Markov';
    guardarBorrador();
    return S.modelo.nombre;
  }

  RB.HmmUI = {
    init, activar, nuevo, guardar, abrirTexto, usarEjemplo, restaurarBorrador,
    nombreModelo, ponerNombre, diagramaComoSvg,
    estado: S,
    get problema() { return S.problema; },
    hayModelo: () => !!S.modelo
  };
})();
