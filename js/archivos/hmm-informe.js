/* ============================================================================
 * hmm-informe.js  ·  PARTE 3 (Archivos y salidas)
 *
 * Informe imprimible de un modelo oculto de Markov:
 *   - el diagrama de estados,
 *   - los parámetros λ = (A, B, π),
 *   - el problema resuelto, el algoritmo usado y su resultado con las tablas
 *     intermedias (α, β, γ  /  δ, ψ  /  iteraciones de Baum-Welch),
 *   - la verificación independiente.
 *
 * "Imprimir" abre el cuadro de impresión del navegador; desde ahí también se
 * puede elegir "Guardar como PDF".
 * ========================================================================== */
(function () {
  'use strict';
  const RB = window.RB;
  const H = RB.Hmm;

  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  function num(x) {
    if (x === null || x === undefined || !isFinite(x)) return '—';
    if (x === 0) return '0';
    const a = Math.abs(x);
    return a < 1e-4 || a >= 1e6 ? x.toExponential(4) : String(+x.toPrecision(6));
  }
  const pct = (x) => (isFinite(x) ? (x * 100).toFixed(1) + ' %' : '—');

  const ESTILO = `
    *{box-sizing:border-box}
    body{font-family:Arial,Helvetica,sans-serif;color:#1b2236;margin:0;padding:28px 34px;font-size:12.5px;line-height:1.45}
    h1{font-size:22px;margin:0 0 2px;color:#312e81}
    h2{font-size:15px;margin:26px 0 8px;padding-bottom:4px;border-bottom:2px solid #c7d2fe;color:#312e81}
    h3{font-size:13px;margin:16px 0 6px}
    .sub{color:#667085;margin:0 0 6px}
    table{border-collapse:collapse;margin:6px 0 4px;page-break-inside:avoid}
    th,td{border:1px solid #cbd2e1;padding:4px 9px;text-align:left}
    th{background:#eef1fb}
    td.num{text-align:right;font-family:Consolas,Menlo,monospace}
    td.res{background:#ccfbf1;font-weight:bold}
    .grafo{border:1px solid #dfe3ef;border-radius:8px;padding:8px;margin:8px 0;page-break-inside:avoid}
    .pastilla{display:inline-block;padding:1px 8px;border-radius:99px;margin:0 4px 2px 0;font-size:11.5px}
    .c{background:#ccfbf1;border:1px solid #0d9488}.e{background:#fef3c7;border:1px solid #d97706}
    .ok{color:#047857;font-weight:bold}.mal{color:#b91c1c;font-weight:bold}
    .gran{font-family:Consolas,Menlo,monospace;font-size:16px;font-weight:bold}
    .bloque{page-break-inside:avoid}
    .pie{margin-top:28px;color:#98a2b3;font-size:11px;border-top:1px solid #e4e8f1;padding-top:8px}
    @media print{body{padding:0}h2{page-break-after:avoid}}
  `;

  const fila = (cells, tag) => '<tr>' + cells.map((c) => `<${tag || 'td'}${typeof c === 'object' && c.cls ? ` class="${c.cls}"` : ''}>${typeof c === 'object' ? c.t : esc(c)}</${tag || 'td'}>`).join('') + '</tr>';

  function tablaMatriz(titulo, filas, cols, datos) {
    const cab = '<tr><th></th>' + cols.map((c) => `<th>${esc(c)}</th>`).join('') + '<th>Σ</th></tr>';
    const cuerpo = datos
      .map((f, i) => `<tr><th>${esc(filas[i])}</th>${f.map((x) => `<td class="num">${esc(num(x))}</td>`).join('')}<td class="num">${esc(num(f.reduce((a, b) => a + b, 0)))}</td></tr>`)
      .join('');
    return `<div class="bloque"><h3>${titulo}</h3><table><thead>${cab}</thead><tbody>${cuerpo}</tbody></table></div>`;
  }

  function tablaTiempo(titulo, m, obs, matriz, opciones) {
    opciones = opciones || {};
    const cab = '<tr><th>t</th><th>Obs.</th>' + m.estados.map((e) => `<th>${esc(e)}</th>`).join('') + (opciones.extra ? `<th>${esc(opciones.extra)}</th>` : '') + '</tr>';
    const cuerpo = matriz
      .map((f, t) => {
        const celdas = f.map((x, j) => `<td class="num${opciones.resalta && opciones.resalta(t, j) ? ' res' : ''}">${esc(opciones.formato ? opciones.formato(x, t) : num(x))}</td>`).join('');
        return `<tr><td>${t + 1}</td><td>${esc(m.simbolos[obs[t]])}</td>${celdas}${opciones.extra ? `<td>${esc(opciones.fExtra(t))}</td>` : ''}</tr>`;
      })
      .join('');
    return `<div class="bloque"><h3>${titulo}</h3><table><thead>${cab}</thead><tbody>${cuerpo}</tbody></table></div>`;
  }

  function seccionResultado(S) {
    const m = S.modelo;
    const r = S.resultado;
    const prob = H.PROBLEMAS.find((p) => p.id === S.problema);
    const cab = `<h2>4. Problema resuelto: ${esc(prob.titulo)}</h2><p><b>Pregunta:</b> ${esc(prob.pregunta)}<br><b>Algoritmo elegido por el programa:</b> ${esc(prob.algoritmo)}</p>`;
    if (S.error) return `${cab}<p class="mal">No se pudo calcular: ${esc(S.error)}</p>`;
    if (!r || S.obsoleto) return `${cab}<p>Todavía no se ha ejecutado el algoritmo con el modelo actual.</p>`;
    const verif = (() => {
      const v = S.verif;
      if (!v) return '';
      if (v.disponible === false) return `<p><b>Comprobación independiente:</b> no disponible. ${esc(v.motivo)}</p>`;
      if (S.problema === 'aprendizaje') {
        return `<p><b>Comprobación:</b> <span class="${v.ok ? 'ok' : 'mal'}">${v.ok ? '✓ correcta' : '✗ revisar'}</span> — log P(O|λ) ${v.monotona ? 'no bajó nunca' : 'bajó en alguna iteración'}${v.comparaIteracion ? '; la primera iteración ' + (v.comparaIteracion.ok ? 'coincide' : 'no coincide') + ' con un EM calculado por enumeración de trayectorias' : ''}.</p>`;
      }
      return `<p><b>Comprobación independiente:</b> <span class="${v.ok ? 'ok' : 'mal'}">${v.ok ? '✓ coincide' : '✗ no coincide'}</span> con la enumeración de las ${v.total.toLocaleString('es-MX')} trayectorias posibles (valor de referencia ${esc(num(v.pReferencia))}).</p>`;
    })();

    if (S.problema === 'aprendizaje') {
      const its = r.iteraciones;
      return `${cab}
        <p><b>Datos:</b> ${r.secuencias.length} secuencia(s) — ${r.secuencias.map((s, k) => `<br>${k + 1}. ${s.map((i) => esc(m.simbolos[i])).join(', ')}`).join('')}</p>
        <p><b>Iteraciones:</b> ${its.length - 1} · <b>log P(O|λ):</b> ${its[0].logVerosimilitud.toFixed(6)} → ${its[its.length - 1].logVerosimilitud.toFixed(6)} · <b>Se detuvo:</b> ${esc(r.motivo)}</p>
        ${verif}
        <h3>Modelo aprendido</h3>
        ${tablaMatriz('π', ['π'], m.estados, [r.modelo.pi])}
        ${tablaMatriz('A', m.estados, m.estados, r.modelo.A)}
        ${tablaMatriz('B', m.estados, m.simbolos, r.modelo.B)}
        <div class="bloque"><h3>Iteraciones</h3><table><thead>${fila(['Modelo', 'log P(O|λ)', 'Mejora'], 'th')}</thead><tbody>${its
          .slice(0, 60)
          .map((x) => fila(['λ' + x.n, x.logVerosimilitud.toFixed(8), x.mejora === null ? '—' : x.mejora.toExponential(3)]))
          .join('')}</tbody></table>${its.length > 60 ? `<p>… (${its.length - 60} iteraciones más)</p>` : ''}</div>`;
    }
    const obs = S.secuencias[0];
    const secuencia = `<p><b>Observaciones:</b> ${obs.map((k) => `<span class="pastilla e">${esc(m.simbolos[k])}</span>`).join('')}</p>`;
    if (r.imposible) return `${cab}${secuencia}<p class="mal">La secuencia es imposible con este modelo (probabilidad 0).</p>`;
    if (S.problema === 'evaluacion') {
      return `${cab}${secuencia}
        <p><b>Resultado:</b> <span class="gran">P(O | λ) = ${esc(r.pO < 1e-4 ? r.pO.toExponential(6) : String(+r.pO.toPrecision(9)))}</span> &nbsp; (log P = ${r.logPO.toFixed(6)})${r.escalado ? ' — se usó escalamiento' : ''}</p>
        ${verif}
        ${tablaTiempo('Forward α' + (r.escalado ? ' (normalizado)' : ''), m, obs, r.forward.alpha)}
        ${tablaTiempo('Backward β', m, obs, r.backward.beta)}
        ${tablaTiempo('Posteriores γ = P(estado en t | O, λ)', m, obs, r.gamma, { formato: pct, resalta: (t, j) => r.masProbables[t] === j, extra: 'Más probable', fExtra: (t) => m.estados[r.masProbables[t]] })}`;
    }
    return `${cab}${secuencia}
      <p><b>Camino más probable Q*:</b> ${r.camino.map((i) => `<span class="pastilla c">${esc(m.estados[i])}</span>`).join(' → ')}<br>
      <b>P* =</b> <span class="gran">${esc(r.pStar < 1e-4 ? r.pStar.toExponential(6) : String(+r.pStar.toPrecision(9)))}</span> &nbsp; (log P* = ${r.logPStar.toFixed(6)})${r.escalado ? ' — se usó escalamiento' : ''}</p>
      ${verif}
      ${tablaTiempo('δ (mejor probabilidad de un camino que termina en el estado)' + (r.escalado ? ' — normalizado' : ''), m, obs, r.delta, { resalta: (t, j) => r.camino[t] === j })}
      ${tablaTiempo('ψ (estado anterior del mejor camino)', m, obs, r.psi, { formato: (x, t) => (t === 0 ? '—' : m.estados[x]), resalta: (t, j) => r.camino[t] === j })}`;
  }

  function generar(S) {
    const m = S.modelo;
    const fecha = new Date().toLocaleDateString('es-MX', { year: 'numeric', month: 'long', day: 'numeric' });
    const aristas = [];
    m.estados.forEach((a, i) => m.estados.forEach((b, j) => m.A[i][j] > 0 && aristas.push(`${esc(a)} → ${esc(b)} (${num(m.A[i][j])})`)));
    return `<!doctype html><html lang="es"><head><meta charset="utf-8"><title>Informe · ${esc(m.nombre)}</title><style>${ESTILO}</style></head><body>
      <h1>${esc(m.nombre)}</h1>
      <p class="sub">Informe de modelo oculto de Markov · ${esc(fecha)}</p>
      ${m.descripcion ? `<p>${esc(m.descripcion)}</p>` : ''}
      <h2>1. Diagrama de estados</h2>
      <div class="grafo">${RB.HmmUI.diagramaComoSvg()}</div>
      <p><b>Estados ocultos (${m.estados.length}):</b> ${m.estados.map(esc).join(', ')}<br><b>Símbolos observables (${m.simbolos.length}):</b> ${m.simbolos.map(esc).join(', ')}</p>
      <h2>2. Parámetros del modelo λ = (A, B, π)</h2>
      ${tablaMatriz('π — distribución inicial', ['π'], m.estados, [m.pi])}
      ${tablaMatriz('A — transiciones (fila = estado de origen)', m.estados, m.estados, m.A)}
      ${tablaMatriz('B — emisiones (fila = estado oculto)', m.estados, m.simbolos, m.B)}
      <h2>3. Transiciones con probabilidad positiva</h2>
      <p>${aristas.join(' &nbsp;·&nbsp; ')}</p>
      ${seccionResultado(S)}
      <div class="pie">Generado con la aplicación de Modelos probabilistas (HMM: Forward-Backward, Viterbi y Baum-Welch).</div>
    </body></html>`;
  }

  function imprimir(S) {
    const html = generar(S);
    const iframe = document.createElement('iframe');
    iframe.setAttribute('aria-hidden', 'true');
    iframe.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;';
    document.body.appendChild(iframe);
    const doc = iframe.contentWindow.document;
    doc.open();
    doc.write(html);
    doc.close();
    setTimeout(() => {
      try {
        iframe.contentWindow.focus();
        iframe.contentWindow.print();
      } finally {
        setTimeout(() => iframe.remove(), 2000);
      }
    }, 250);
  }

  RB.HmmInforme = { generar, imprimir };
})();
