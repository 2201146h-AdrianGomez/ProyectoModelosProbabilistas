/* ============================================================================
 * main.js  ·  PARTE 2 (Interfaz)
 *
 * Pegamento de la aplicación: guarda el estado global (la red, la consulta,
 * el resultado), conecta los botones de la barra superior y mantiene todo
 * coherente cuando la red cambia.
 *
 * La aplicación resuelve dos familias de problemas. Al iniciar, la pantalla
 * de selección pregunta cuál (red bayesiana, o HMM: evaluación, decodificación
 * o aprendizaje) y a partir de ahí los botones de la barra superior
 * (Nueva, Abrir, Guardar, Ejemplos, Imprimir) actúan sobre el espacio de
 * trabajo correspondiente.
 * ========================================================================== */
(function () {
  'use strict';
  const RB = window.RB;
  const { h, toast, confirmar, modal, listaDeErrores, bus } = RB.UI;
  const $ = (id) => document.getElementById(id);

  /* ---------------------------- estado global ---------------------------- */

  const app = {
    red: RB.Red.crearRed('Mi red bayesiana'),
    seleccion: null,
    consulta: { vars: [], evidencia: {}, heuristica: 'minfill', ordenManual: '' },
    resultado: null,
    resultadoError: null
  };
  window.RB.app = app; // útil para depurar desde la consola

  // 'red' = redes bayesianas (eliminación de variables); 'hmm' = modelos ocultos de Markov
  const modo = { actual: null };
  window.RB.modo = modo;
  const esHmm = () => modo.actual === 'hmm';

  function limpiarConsulta() {
    const c = app.consulta;
    const existe = (v) => RB.Red.buscar(app.red, v);
    c.vars = c.vars.filter(existe);
    Object.keys(c.evidencia).forEach((k) => {
      const n = existe(k);
      if (!n || !n.estados.includes(c.evidencia[k]) || c.vars.includes(k)) delete c.evidencia[k];
    });
    if (app.seleccion && !existe(app.seleccion)) app.seleccion = null;
  }

  let temporizador = null;
  function guardarBorrador() {
    clearTimeout(temporizador);
    temporizador = setTimeout(() => RB.Almacenamiento.guardarBorrador(app.red, { vars: app.consulta.vars, evidencia: app.consulta.evidencia }), 400);
  }

  // Cualquier cambio en la red invalida el resultado anterior.
  // (Este oyente se registra primero, así el resto de los paneles ya ven el estado limpio.)
  bus.on('red', () => {
    limpiarConsulta();
    app.resultado = null;
    app.resultadoError = null;
    if (!esHmm()) $('nombreRed').value = app.red.nombre;
    bus.emit('consulta');
    guardarBorrador();
  });
  bus.on('posiciones', guardarBorrador);

  /* ------------------------- cargar / reemplazar red ------------------------- */

  function cargarRed(red, consulta, mensaje) {
    app.red = red;
    app.seleccion = null;
    app.resultado = null;
    app.resultadoError = null;
    app.consulta = { vars: [], evidencia: {}, heuristica: app.consulta.heuristica, ordenManual: '' };
    if (consulta) {
      app.consulta.vars = (consulta.consulta || consulta.vars || []).slice();
      app.consulta.evidencia = Object.assign({}, consulta.evidencia || {});
    }
    limpiarConsulta();
    bus.emit('red');
    bus.emit('seleccion');
    bus.emit('carga');
    if (mensaje) toast(mensaje, 'ok');
  }

  async function confirmarDescarte() {
    if (!app.red.nodos.length) return true;
    return confirmar('Reemplazar la red actual', 'La red que tienes ahora se reemplazará. Si no la has guardado en un archivo, se perderán los cambios.', 'Continuar', true);
  }

  /* ------------------------------ acciones barra ------------------------------ */

  async function nuevaRed() {
    if (!(await confirmarDescarte())) return;
    cargarRed(RB.Red.crearRed('Mi red bayesiana'), null, 'Red nueva en blanco.');
  }

  function guardarRed() {
    const v = RB.Red.validar(app.red);
    const texto = RB.Almacenamiento.serializar(app.red, app.consulta.vars.length ? { consulta: app.consulta.vars, evidencia: app.consulta.evidencia } : null);
    RB.Almacenamiento.descargarTexto(RB.Almacenamiento.nombreDeArchivo(app.red), texto);
    toast(v.ok ? 'Red guardada en tu carpeta de descargas.' : 'Guardada, pero la red aún tiene problemas pendientes.', v.ok ? 'ok' : 'info');
  }

  async function abrirArchivo(archivo) {
    if (!archivo) return;
    let texto;
    try {
      texto = await RB.Almacenamiento.leerArchivo(archivo);
    } catch (e) {
      toast(e.message, 'error');
      return;
    }
    // Se reconoce el tipo de archivo: así se abre en el espacio de trabajo que le corresponde
    let formato = null;
    try {
      formato = JSON.parse(texto).formato;
    } catch (e) {
      /* se informa más abajo, como archivo inválido */
    }
    if (formato === RB.HmmAlmacenamiento.FORMATO) {
      if (!esHmm()) elegirProblema('evaluacion', { sinRestaurar: true });
      const abierto = await RB.HmmUI.abrirTexto(texto, archivo.name);
      if (abierto) actualizarChip();
      return;
    }
    if (esHmm() && formato === RB.Almacenamiento.FORMATO) elegirProblema('red', { sinRestaurar: true });
    const r = RB.Almacenamiento.deserializar(texto);
    if (!r.ok) {
      modal('No se pudo abrir el archivo', [h('p', {}, `"${archivo.name}" no es una red ni un modelo válido:`), listaDeErrores(r.errores)]);
      return;
    }
    if (!(await confirmarDescarte())) return;
    cargarRed(r.red, r.consulta, `Se abrió "${r.red.nombre}" (${r.red.nodos.length} nodos).`);
    if (r.avisos.length) toast(r.avisos[0], 'info');
  }

  async function abrirEjemplo(id) {
    const ej = (RB.EJEMPLOS || []).find((e) => e.id === id);
    if (!ej) return;
    if (!(await confirmarDescarte())) return;
    cargarRed(RB.Red.clonar(ej.red), ej.consulta, `Ejemplo cargado: ${ej.titulo}.`);
  }

  async function abrirEjemploHmm(id) {
    const ej = (RB.EJEMPLOS_HMM || []).find((e) => e.id === id);
    if (!ej) return;
    if (RB.HmmUI.hayModelo() && !(await confirmar('Reemplazar el modelo actual', 'El modelo que tienes ahora se reemplazará. Si no lo has guardado en un archivo, se perderán los cambios.', 'Continuar', true))) return;
    RB.HmmUI.usarEjemplo(ej, true);
    actualizarChip();
    toast(`Ejemplo cargado: ${ej.titulo}.`, 'ok');
  }

  /* ------------------------------ menú de ejemplos ------------------------------ */

  function armarMenuEjemplos() {
    const menu = $('menuEjemplos');
    menu.replaceChildren();
    const lista = esHmm()
      ? (RB.EJEMPLOS_HMM || []).map((e) => ({ id: e.id, titulo: e.titulo, texto: e.modelo.descripcion, abrir: () => abrirEjemploHmm(e.id) }))
      : (RB.EJEMPLOS || []).map((e) => ({ id: e.id, titulo: e.titulo, texto: e.red.descripcion, abrir: () => abrirEjemplo(e.id) }));
    lista.forEach((e) => {
      menu.append(
        h('button', { type: 'button', role: 'menuitem', class: 'menu-item', onClick: () => { cerrarMenu(); e.abrir(); } },
          h('strong', {}, e.titulo),
          h('small', {}, e.texto)
        )
      );
    });
    if (!lista.length) menu.append(h('p', { class: 'vacio chico' }, 'No se encontraron ejemplos.'));
  }
  function cerrarMenu() {
    $('menuEjemplos').hidden = true;
    $('btnEjemplos').setAttribute('aria-expanded', 'false');
  }

  /* ------------------------------ ayuda ------------------------------ */

  function mostrarAyudaHmm() {
    const p = RB.Hmm.PROBLEMAS;
    modal('Cómo usar los modelos ocultos de Markov', [
      h('ol', { class: 'ayuda-lista' },
        h('li', {}, h('b', {}, 'Define el modelo λ = (A, B, π). '), 'Escribe los estados ocultos y los símbolos observables (de 2 a 10 de cada uno) y llena π (inicio), A (transición) y B (emisión). Cada fila debe sumar 1; puedes usar fracciones como 1/3.'),
        h('li', {}, h('b', {}, 'Escribe las observaciones. '), 'Agrega los símbolos de la secuencia con los botones o escríbelos separados por comas. Para aprendizaje puedes usar varias secuencias.'),
        h('li', {}, h('b', {}, 'Ejecuta. '), 'El programa elige el algoritmo según el problema: ' + p.map((x) => `${x.titulo} → ${x.algoritmo}`).join('; ') + '.'),
        h('li', {}, h('b', {}, 'Revisa el resultado. '), 'Se muestran las tablas intermedias (toca una celda para ver su cuenta) y una comprobación independiente que enumera todas las trayectorias posibles cuando el modelo es pequeño.'),
        h('li', {}, h('b', {}, 'Guarda e imprime. '), '«Guardar» descarga un archivo .json que puedes volver a abrir; «Imprimir» arma un informe con el modelo, el diagrama y el resultado.')
      ),
      h('p', { class: 'ayuda' }, 'Con secuencias largas (cientos de observaciones) los números se vuelven diminutos; la aplicación lo detecta y usa escalamiento automáticamente.')
    ]);
  }

  function mostrarAyuda() {
    if (esHmm()) return mostrarAyudaHmm();
    modal('Cómo usar la aplicación', [
      h('ol', { class: 'ayuda-lista' },
        h('li', {}, h('b', {}, 'Construye la red. '), 'Agrega entre 3 y 10 nodos. Selecciona un nodo para definir sus estados, marcar sus padres (las flechas que llegan a él) y llenar su tabla de probabilidad condicional.'),
        h('li', {}, h('b', {}, 'Revisa que sea válida. '), 'El recuadro de estado te avisa de ciclos, filas que no suman 1 y otros errores.'),
        h('li', {}, h('b', {}, 'Consulta. '), 'En el panel derecho elige qué quieres saber, qué evidencia tienes y pulsa «Ejecutar». El resultado se compara automáticamente con un cálculo independiente.'),
        h('li', {}, h('b', {}, 'Guarda e imprime. '), '«Guardar» descarga un archivo .json que puedes volver a abrir. «Imprimir informe» genera la estructura, las tablas y la consulta; también sirve para guardar como PDF.')
      ),
      h('p', { class: 'ayuda' }, 'Tip: arrastra los nodos con el mouse para ordenarlos. También puedes soltar un archivo .json sobre la ventana para abrirlo.')
    ]);
  }

  /* ---------------------------------- init ---------------------------------- */

  function init() {
    RB.Grafo.init($('grafo'), app);
    RB.Editor.init(app);
    RB.Consulta.init(app);

    armarMenuEjemplos();

    $('btnNueva').addEventListener('click', () => (esHmm() ? RB.HmmUI.nuevo() : nuevaRed()));
    $('btnGuardar').addEventListener('click', () => (esHmm() ? RB.HmmUI.guardar() : guardarRed()));
    $('btnAbrir').addEventListener('click', () => $('archivoEntrada').click());
    $('archivoEntrada').addEventListener('change', (e) => {
      abrirArchivo(e.target.files[0]);
      e.target.value = '';
    });
    $('btnImprimir').addEventListener('click', () => {
      if (esHmm()) return RB.HmmInforme.imprimir(RB.HmmUI.estado);
      if (!app.red.nodos.length) return toast('No hay nada que imprimir todavía.', 'info');
      RB.Informe.imprimir(app);
    });
    $('btnReorganizar').addEventListener('click', () => RB.Grafo.reorganizar());
    $('btnAyuda').addEventListener('click', mostrarAyuda);

    $('btnEjemplos').addEventListener('click', (e) => {
      e.stopPropagation();
      const abierto = !$('menuEjemplos').hidden;
      $('menuEjemplos').hidden = abierto;
      $('btnEjemplos').setAttribute('aria-expanded', String(!abierto));
    });
    document.addEventListener('click', (e) => {
      if (!e.target.closest('.menu-contenedor')) cerrarMenu();
    });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') cerrarMenu();
    });

    $('nombreRed').addEventListener('change', (e) => {
      const nombre = e.target.value.trim();
      if (esHmm()) {
        e.target.value = RB.HmmUI.ponerNombre(nombre);
        return;
      }
      app.red.nombre = nombre || 'Mi red bayesiana';
      e.target.value = app.red.nombre;
      guardarBorrador();
    });

    // Arrastrar y soltar un archivo
    let contador = 0;
    window.addEventListener('dragenter', (e) => {
      e.preventDefault();
      contador++;
      document.body.classList.add('arrastrando');
    });
    window.addEventListener('dragleave', () => {
      contador = Math.max(0, contador - 1);
      if (!contador) document.body.classList.remove('arrastrando');
    });
    window.addEventListener('dragover', (e) => e.preventDefault());
    window.addEventListener('drop', (e) => {
      e.preventDefault();
      contador = 0;
      document.body.classList.remove('arrastrando');
      const f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
      if (f) abrirArchivo(f);
    });

    // Pantalla inicial: el tipo de problema se elige al principio
    RB.HmmUI.init();
    armarSelector();
    bus.on('abrir-selector', abrirSelector);
    bus.on('hmm-problema', actualizarChip);
    $('btnProblema').addEventListener('click', abrirSelector);
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && !$('selector').hidden && modo.actual) cerrarSelector();
    });
    abrirSelector();
  }

  /* ------------------------ selección del tipo de problema ------------------------ */

  const TARJETAS = () => [
    {
      id: 'red',
      titulo: 'Red bayesiana',
      pregunta: '¿Cuál es la probabilidad de una variable dada cierta evidencia?',
      algoritmo: 'Eliminación de variables',
      datos: 'Una red de 3 a 10 nodos con sus tablas de probabilidad'
    }
  ].concat(RB.Hmm.PROBLEMAS.map((p) => ({ id: p.id, titulo: 'HMM · ' + p.titulo, pregunta: p.pregunta, algoritmo: p.algoritmo, datos: p.datos })));

  function armarSelector() {
    const caja = $('selectorTarjetas');
    caja.replaceChildren();
    TARJETAS().forEach((t) => {
      caja.append(
        h('button', { type: 'button', class: 'tarjeta-problema', dataset: { problema: t.id }, onClick: () => elegirProblema(t.id) },
          h('span', { class: 'tp-familia' }, t.id === 'red' ? 'Redes bayesianas' : 'Modelos ocultos de Markov'),
          h('strong', {}, t.titulo.replace('HMM · ', '')),
          h('span', { class: 'tp-pregunta' }, t.pregunta),
          h('span', { class: 'tp-datos' }, t.datos),
          h('span', { class: 'tp-algoritmo' }, h('small', {}, 'Algoritmo'), h('b', {}, t.algoritmo))
        )
      );
    });
  }

  function abrirSelector() {
    $('selector').hidden = false;
    const actual = modo.actual === 'red' ? 'red' : modo.actual === 'hmm' ? RB.HmmUI.problema : null;
    caja_marcar(actual);
    const boton = document.querySelector('.tarjeta-problema.actual') || document.querySelector('.tarjeta-problema');
    if (boton) boton.focus();
  }
  function caja_marcar(actual) {
    document.querySelectorAll('.tarjeta-problema').forEach((b) => b.classList.toggle('actual', b.dataset.problema === actual));
  }
  function cerrarSelector() {
    $('selector').hidden = true;
  }

  function actualizarChip() {
    const chip = $('btnProblema');
    chip.hidden = !modo.actual;
    if (!modo.actual) return;
    const id = modo.actual === 'red' ? 'red' : RB.HmmUI.problema;
    const t = TARJETAS().find((x) => x.id === id);
    $('chipProblemaTitulo').textContent = t.titulo;
    $('chipProblemaAlgoritmo').textContent = t.algoritmo;
    $('marcaSub').textContent = modo.actual === 'red' ? 'Eliminación de variables' : 'Modelos ocultos de Markov';
    $('nombreRed').setAttribute('aria-label', modo.actual === 'red' ? 'Nombre de la red' : 'Nombre del modelo');
  }

  function elegirProblema(id, opciones) {
    opciones = opciones || {};
    const nuevoModo = id === 'red' ? 'red' : 'hmm';
    const primera = modo.actual === null;
    modo.actual = nuevoModo;
    cerrarSelector();
    $('espacioRed').hidden = nuevoModo !== 'red';
    $('espacioHmm').hidden = nuevoModo !== 'hmm';
    document.body.dataset.modo = nuevoModo;

    if (nuevoModo === 'hmm') {
      const habia = RB.HmmUI.hayModelo() && RB.hmmIniciado;
      RB.HmmUI.activar(id);
      if (!habia && !opciones.sinRestaurar) {
        RB.hmmIniciado = true;
        if (RB.HmmUI.restaurarBorrador()) {
          RB.HmmUI.activar(id);
          toast('Se recuperó tu último modelo.', 'info');
        } else if ((RB.EJEMPLOS_HMM || []).length) {
          RB.HmmUI.usarEjemplo(RB.EJEMPLOS_HMM.find((e) => e.problema === id) || RB.EJEMPLOS_HMM[0], true);
          RB.HmmUI.activar(id);
        }
      }
      RB.hmmIniciado = true;
      $('nombreRed').value = RB.HmmUI.nombreModelo();
    } else {
      if (!RB.redIniciada && !opciones.sinRestaurar) {
        RB.redIniciada = true;
        // Recuperar el último borrador; si no hay, empezar con el primer ejemplo
        const borrador = RB.Almacenamiento.cargarBorrador();
        if (borrador) {
          cargarRed(borrador.red, borrador.consulta, null);
          toast('Se recuperó tu último trabajo.', 'info');
        } else if ((RB.EJEMPLOS || []).length) {
          const ej = RB.EJEMPLOS[0];
          cargarRed(RB.Red.clonar(ej.red), ej.consulta, null);
        } else {
          bus.emit('red');
        }
      }
      RB.redIniciada = true;
      $('nombreRed').value = app.red.nombre;
      window.dispatchEvent(new Event('resize')); // el grafo estaba oculto: se reajusta al tamaño real
    }
    armarMenuEjemplos();
    cerrarMenu();
    actualizarChip();
    void primera;
  }

  document.addEventListener('DOMContentLoaded', init);
})();
