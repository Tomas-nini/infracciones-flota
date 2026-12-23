/* Formatos, fechas y ayudas de DOM. */
(function (App) {
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const ENT = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
  const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ENT[c]);

  const pesos = new Intl.NumberFormat('es-AR', { style: 'currency', currency: 'ARS', maximumFractionDigits: 0 });
  const dinero = v => (v === '' || v == null ? '—' : pesos.format(v));

  const hoyISO = () => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  };
  const dias = iso => (iso ? Math.round((Date.parse(iso) - Date.parse(hoyISO())) / 864e5) : null);
  const sumarDias = n => new Date(Date.parse(hoyISO()) + n * 864e5).toISOString().slice(0, 10);
  const fecha = iso => (iso ? iso.slice(0, 10).split('-').reverse().join('/') : '—');
  const relativo = iso => {
    const n = dias(iso);
    if (n === null) return 'Sin fecha';
    if (n === 0) return 'Vence hoy';
    if (n === 1) return 'Vence mañana';
    if (n === -1) return 'Venció ayer';
    return n < 0 ? `Venció hace ${-n} días` : `Vence en ${n} días`;
  };

  const patente = v => String(v || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  const patenteValida = p => /^([A-Z]{3}\d{3}|[A-Z]{2}\d{3}[A-Z]{2})$/.test(p);
  const plano = v => String(v ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

  /* Igual que en Apps Script: entiende 45.000, 45.000,50 y 45000.50 */
  const importe = v => {
    if (typeof v === 'number') return v;
    let s = String(v ?? '').replace(/[^\d.,]/g, '');
    if (!s) return '';
    if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.');
    else if (/^\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, '');
    const n = Number(s);
    return Number.isFinite(n) ? n : '';
  };
  const importeCampo = v => (v === '' || v == null ? '' : new Intl.NumberFormat('es-AR', { maximumFractionDigits: 2 }).format(v));

  const ESTADOS = ['Pendiente', 'En gestión', 'Descargo', 'Pagada', 'Anulada'];
  const CERRADOS = ['Pagada', 'Anulada'];
  const cerrada = i => CERRADOS.includes(i.estado);
  const URGENCIAS = {
    vencida: 'Vencidas',
    semana: 'Vencen en 7 días o menos',
    proxima: 'Próximas (8 a 30 días)',
    lejana: 'Más de 30 días o sin vencimiento'
  };
  const urgencia = i => {
    const n = dias(i.fecha_vencimiento);
    if (n === null || n > 30) return 'lejana';
    return n < 0 ? 'vencida' : n <= 7 ? 'semana' : 'proxima';
  };
  const claseEstado = e => 'e-' + plano(e || 'Pendiente').replace(/\s+/g, '-');

  function toast(msg, tipo = '') {
    const t = document.createElement('div');
    t.className = 'toast ' + tipo;
    t.textContent = msg;
    $('#toasts').append(t);
    setTimeout(() => t.remove(), tipo === 'mal' ? 7000 : 3000);
  }

  const nuevoId = () => 'INF-' + [...crypto.getRandomValues(new Uint8Array(6))]
    .map(b => b.toString(16).padStart(2, '0')).join('').toUpperCase();

  const MAX_MB = 14;
  const pdfInvalido = a => (!/\.pdf$/i.test(a.name) && a.type !== 'application/pdf') ? `${a.name} no es un PDF.`
    : a.size > MAX_MB * 1048576 ? `${a.name} supera los ${MAX_MB} MB.` : '';
  const base64 = file => new Promise((ok, mal) => {
    const r = new FileReader();
    r.onload = () => ok(r.result.slice(r.result.indexOf(',') + 1));
    r.onerror = () => mal(new Error('No se pudo leer el archivo.'));
    r.readAsDataURL(file);
  });

  App.u = { $, $$, esc, dinero, hoyISO, dias, sumarDias, fecha, relativo, patente, patenteValida, plano, importe,
    importeCampo, ESTADOS, cerrada, URGENCIAS, urgencia, claseEstado, toast, nuevoId, base64, pdfInvalido };
})(window.App);

/* Vista principal: indicadores, filtros y tabla agrupada por vencimiento. */
(function (App) {
  const u = App.u, { $, esc } = u;
  const f = { texto: '', estado: '', patente: '', urgencia: '', historial: false };

  const visibles = () => App.datos.infracciones
    .filter(i => {
      // Elegir un estado cerrado en el filtro alcanza para verlo, sin activar el historial.
      if (u.cerrada(i) && !f.historial && f.estado !== i.estado) return false;
      if (f.estado && i.estado !== f.estado) return false;
      if (f.patente && i.patente !== f.patente) return false;
      if (f.urgencia && (u.cerrada(i) || u.urgencia(i) !== f.urgencia)) return false;
      if (f.texto) {
        const campos = u.plano([i.patente, i.interno, i.numero_acta, i.conductor, i.municipio].join(' '));
        const t = u.plano(f.texto).trim();
        if (!campos.includes(t) && !(u.patente(t) && i.patente.includes(u.patente(t)))) return false;
      }
      return true;
    })
    .sort((a, b) => (a.fecha_vencimiento || '9999').localeCompare(b.fecha_vencimiento || '9999'));

  function kpis() {
    const abiertas = App.datos.infracciones.filter(i => !u.cerrada(i));
    const n = k => abiertas.filter(i => u.urgencia(i) === k).length;
    const monto = i => (i.importe_total !== '' ? i.importe_total : i.importe_voluntario);
    const conMonto = abiertas.filter(i => monto(i) !== '');
    const total = conMonto.reduce((s, i) => s + monto(i), 0);
    const sin = abiertas.length - conMonto.length;
    const minimos = conMonto.filter(i => i.importe_total === '').length;
    const pie = [minimos && `${minimos} con importe mínimo`, sin && `${sin} sin importe`].filter(Boolean).join(' · ') || 'Sin descuento por pago voluntario';
    const tarjeta = (id, titulo, valor, pie, clase = '') =>
      `<button class="kpi ${clase}" data-kpi="${id}" aria-pressed="${id !== 'total' && f.urgencia === id}">
        <span>${titulo}</span><strong>${valor}</strong><small>${pie}</small></button>`;
    $('#kpis').innerHTML =
      tarjeta('', 'Pendientes totales', abiertas.length, 'Sin pagar ni anular') +
      tarjeta('vencida', 'Vencidas', n('vencida'), 'Pasaron la fecha límite', 'k-rojo') +
      tarjeta('semana', 'Por vencer esta semana', n('semana'), 'De hoy a 7 días', 'k-ambar') +
      `<div class="kpi"><span>Importe total en riesgo</span><strong>${u.dinero(total)}</strong><small>${
        pie}</small></div>`;
  }

  function fila(i) {
    const urg = u.cerrada(i) ? 'cerrada' : u.urgencia(i);
    const monto = i.importe_total !== '' ? i.importe_total : i.importe_voluntario;
    return `<tr data-id="${esc(i.id)}">
      <td class="c-vence"><button class="abrir" aria-label="Ver infracción ${esc(i.numero_acta || 'sin acta')} de ${esc(i.patente)}">${u.fecha(i.fecha_vencimiento)}</button>
        <span class="badge b-${urg}">${urg === 'cerrada' ? 'Cerrada' : u.relativo(i.fecha_vencimiento)}</span></td>
      <td class="c-pat"><b>${esc(i.patente)}</b><small>${i.interno ? 'Interno ' + esc(i.interno) : ''}</small></td>
      <td class="c-cond">${i.conductor ? esc(i.conductor) : '<span class="falta">Sin conductor</span>'}</td>
      <td class="c-motivo">${esc(i.municipio || 'Sin municipio')}<small>${esc(i.motivo)}</small></td>
      <td class="c-acta">${esc(i.numero_acta || '—')}</td>
      <td class="c-monto">${u.dinero(monto)}</td>
      <td class="c-estado"><span class="chip ${u.claseEstado(i.estado)}">${esc(i.estado || 'Pendiente')}</span></td></tr>`;
  }

  function lista() {
    const v = visibles();
    if (!v.length) {
      const hay = f.texto || f.estado || f.patente || f.urgencia;
      $('#lista').innerHTML = `<div class="vacio"><h2>${hay ? 'Sin resultados' : 'No hay infracciones pendientes'}</h2>
        <p>${hay ? 'Ninguna infracción coincide con los filtros.' : 'Cargá la primera con un PDF o a mano.'}</p>
        <button class="btn btn-suave" data-accion="${hay ? 'limpiar' : 'nueva'}">${hay ? 'Quitar filtros' : 'Nueva infracción'}</button></div>`;
      return;
    }
    const grupos = Object.entries(u.URGENCIAS)
      .map(([k, t]) => [k, t, v.filter(i => !u.cerrada(i) && u.urgencia(i) === k)]);
    grupos.push(['cerrada', 'Pagadas y anuladas', v.filter(u.cerrada).reverse()]);
    $('#lista').innerHTML = `<table><thead><tr><th>Vencimiento</th><th>Patente</th><th>Conductor</th>
      <th>Municipio y motivo</th><th>Acta</th><th class="c-monto">Importe</th><th>Estado</th></tr></thead>` +
      grupos.filter(g => g[2].length).map(([k, t, filas]) =>
        `<tbody><tr class="grupo"><th colspan="7" scope="rowgroup"><i class="punto p-${k}"></i>${t}<em>${filas.length}</em></th></tr>
        ${filas.map(fila).join('')}</tbody>`).join('') + '</table>';
  }

  function opciones() {
    const op = (v, t, s) => `<option value="${esc(v)}"${v === s ? ' selected' : ''}>${esc(t)}</option>`;
    const patentes = [...new Set([...App.datos.flota, ...App.datos.infracciones].map(x => x.patente).filter(Boolean))].sort();
    $('#f-estado').innerHTML = op('', 'Todos los estados', f.estado) + u.ESTADOS.map(e => op(e, e, f.estado)).join('');
    $('#f-patente').innerHTML = op('', 'Todas las patentes', f.patente) + patentes.map(p => op(p, p, f.patente)).join('');
    $('#f-urgencia').innerHTML = op('', 'Toda urgencia', f.urgencia) +
      Object.entries(u.URGENCIAS).map(([k, t]) => op(k, t, f.urgencia)).join('');
    $('#dl-patentes').innerHTML = App.datos.flota.map(x => `<option value="${esc(x.patente)}">${esc(['Interno ' + x.interno, x.modelo].join(' · '))}</option>`).join('');
    $('#dl-choferes').innerHTML = App.datos.choferes.map(c => `<option value="${esc(c.nombre_completo)}"></option>`).join('');
  }

  function render() {
    const foco = document.activeElement?.closest?.('#lista tr')?.dataset.id;
    kpis(); opciones(); lista();
    if (foco) $(`#lista tr[data-id="${CSS.escape(foco)}"] .abrir`)?.focus();
  }

  /* Mientras llega la primera lectura de la planilla. */
  function esqueleto() {
    const b = (w, h = 14) => `<i class="hueso" style="width:${w};height:${h}px"></i>`;
    $('#kpis').innerHTML = Array(4).fill(`<div class="kpi" aria-hidden="true">${b('55%')}${b('40%', 30)}${b('65%', 12)}</div>`).join('');
    $('#lista').innerHTML = `<div aria-hidden="true">${Array(7).fill(`<div class="hueso-fila">${b('80%')}${b('70%')}${b('85%')}${b('95%')}${b('60%')}</div>`).join('')}</div>`;
  }

  function limpiar() {
    Object.assign(f, { texto: '', estado: '', patente: '', urgencia: '' });
    $('#f-texto').value = '';
    render();
  }

  function iniciar() {
    $('#f-texto').addEventListener('input', e => { f.texto = e.target.value; lista(); });
    for (const k of ['estado', 'patente', 'urgencia']) {
      $('#f-' + k).addEventListener('change', e => { f[k] = e.target.value; kpis(); lista(); });
    }
    $('#f-historial').addEventListener('change', e => { f.historial = e.target.checked; lista(); });
    $('#kpis').addEventListener('click', e => {
      const b = e.target.closest('[data-kpi]');
      if (!b) return;
      f.urgencia = f.urgencia === b.dataset.kpi ? '' : b.dataset.kpi;
      render();
    });
    $('#lista').addEventListener('click', e => {
      const a = e.target.closest('[data-accion]')?.dataset.accion;
      if (a === 'limpiar') return limpiar();
      if (a === 'nueva') return App.nueva.abrir();
      const tr = e.target.closest('tr[data-id]');
      if (tr) App.detalle.abrir(tr.dataset.id);
    });
  }

  App.panel = { iniciar, render, esqueleto };
})(window.App);

/* Panel lateral: datos completos y edición con guardado inmediato. */
(function (App) {
  const u = App.u, { $, esc } = u;
  const el = $('#drawer');
  let id = null, volverA = null;
  let cola = Promise.resolve(), pendientes = 0;
  const actual = () => App.datos.infracciones.find(i => i.id === id);
  const dato = (t, v) => `<div><dt>${t}</dt><dd>${esc(v || '—')}</dd></div>`;

  function render() {
    const i = actual();
    if (!i) return cerrar();
    const urg = u.cerrada(i) ? 'cerrada' : u.urgencia(i);
    const pdf = /^https:\/\//.test(i.pdf_url) ? i.pdf_url : '';
    el.innerHTML = `
      <header class="d-cab">
        <div><h2 id="d-titulo">${esc(i.patente)}</h2><p>${esc([i.interno && 'Interno ' + i.interno, i.municipio].filter(Boolean).join(' · '))}</p></div>
        <button class="cerrar" data-a="cerrar" aria-label="Cerrar">✕</button>
      </header>
      <div class="d-cuerpo">
        <div class="d-vence"><span class="badge b-${urg}">${urg === 'cerrada' ? esc(i.estado) : u.relativo(i.fecha_vencimiento)}</span>
          <span id="d-guardado" class="guardado" role="status"></span></div>
        ${pdf ? `<a class="btn btn-suave ancho" href="${esc(pdf)}" target="_blank" rel="noopener">Ver PDF en Drive</a>`
              : `<label class="btn btn-suave ancho adjuntar">Adjuntar PDF<input id="d-pdf" type="file" accept="application/pdf,.pdf"></label>`}
        <label for="d-estado">Estado</label>
        <select id="d-estado" data-campo="estado">${u.ESTADOS.map(e => `<option${e === i.estado ? ' selected' : ''}>${e}</option>`).join('')}</select>
        <label for="d-conductor">Conductor ${i.conductor_confianza ? `<small>confianza ${esc(i.conductor_confianza)}</small>` : ''}</label>
        <input id="d-conductor" data-campo="conductor" list="dl-choferes" autocomplete="off" value="${esc(i.conductor)}" placeholder="Sin conductor">
        <button class="btn btn-texto" data-a="sugerir">Sugerir conductor con IA</button>
        <div id="d-sugerencia"></div>
        <label for="d-obs">Observaciones</label>
        <textarea id="d-obs" data-campo="observaciones" rows="3">${esc(i.observaciones)}</textarea>
        <div class="tres">
          <div><label for="d-vto">Vencimiento</label><input id="d-vto" type="date" data-campo="fecha_vencimiento" value="${esc(i.fecha_vencimiento)}"></div>
          <div><label for="d-vol">Pago voluntario</label><input id="d-vol" inputmode="decimal" data-campo="importe_voluntario" value="${u.importeCampo(i.importe_voluntario)}"></div>
          <div><label for="d-tot">Importe total</label><input id="d-tot" inputmode="decimal" data-campo="importe_total" value="${u.importeCampo(i.importe_total)}"></div>
        </div>
        <dl>${dato('Acta', i.numero_acta)}${dato('Fecha y hora', [u.fecha(i.fecha_infraccion), i.hora_infraccion].filter(Boolean).join(' '))}
          ${dato('Motivo', i.motivo)}${dato('Lugar', i.lugar)}
          ${dato('Carga', [i.origen_carga, u.fecha(i.fecha_carga)].filter(Boolean).join(' · '))}</dl>
      </div>`;
  }

  /* Los guardados van de a uno, en orden. */
  function guardar(cambios, campo) {
    const deId = id;
    pendientes++;
    marca('Guardando…');
    cola = cola.then(async () => {
      try {
        const r = await App.api.llamar('actualizar', { id: deId, cambios });
        App.reemplazar(r);
        if (id === deId) {
          if (campo?.isConnected && campo.dataset.campo.startsWith('importe')) campo.value = u.importeCampo(r[campo.dataset.campo]);
          marca('Guardado en Sheets');
        }
        return true;
      } catch (e) {
        const i = App.datos.infracciones.find(x => x.id === deId);
        if (campo?.isConnected && i) {
          const k = campo.dataset.campo;
          campo.value = k.startsWith('importe') ? u.importeCampo(i[k]) : i[k];
        }
        if (id === deId) marca('');
        u.toast('No se guardó: ' + e.message, 'mal');
        return false;
      } finally { pendientes--; }
    });
    return cola;
  }
  const marca = t => { const g = $('#d-guardado'); if (g) g.textContent = t; };

  async function sugerir(b) {
    const deId = id, caja = $('#d-sugerencia');
    b.disabled = true; b.textContent = 'Buscando conductor…';
    try {
      await cola; // que use las observaciones recién escritas
      const s = await App.api.llamar('sugerirConductor', { id: deId });
      if (id !== deId) return;
      caja.innerHTML = s.conductor
        ? `<div class="sugerencia"><p><b>${esc(s.conductor)}</b> <small>confianza ${esc(s.confianza)}</small></p><p>${esc(s.motivo)}</p>
            <button class="btn btn-primario" data-a="aplicar">Usar este conductor</button></div>`
        : `<div class="sugerencia"><p>${esc(s.motivo)}</p></div>`;
      caja.dataset.conductor = s.conductor; caja.dataset.confianza = s.confianza;
    } catch (e) {
      if (id === deId) u.toast(e.message, 'mal');
    } finally { b.disabled = false; b.textContent = 'Sugerir conductor con IA'; }
  }

  function abrir(nuevoId) {
    id = nuevoId;
    volverA = nuevoId;
    render();
    el.inert = false;
    el.classList.add('abierto');
    $('#velo').hidden = false;
    document.body.classList.add('fijo');
    el.focus();
  }
  function cerrar() {
    if (!id) return;
    if (el.contains(document.activeElement)) document.activeElement.blur(); // dispara el guardado del campo en edición
    id = null;
    el.classList.remove('abierto');
    el.inert = true;
    $('#velo').hidden = true;
    document.body.classList.remove('fijo');
    $(`#lista tr[data-id="${CSS.escape(volverA)}"] .abrir`)?.focus();
  }

  async function adjuntar(input) {
    const deId = id, archivo = input.files[0], boton = input.parentElement;
    if (!archivo) return;
    const mal = u.pdfInvalido(archivo);
    if (mal) { input.value = ''; return u.toast(mal, 'mal'); }
    pendientes++;
    input.disabled = true; boton.classList.add('espera'); marca('Subiendo PDF…');
    try {
      App.reemplazar(await App.api.llamar('adjuntarPdf', { id: deId, pdf_base64: await u.base64(archivo) }));
      u.toast('PDF guardado en Drive', 'bien');
      if (id === deId) render();
    } catch (e) {
      u.toast('No se subió el PDF: ' + e.message, 'mal');
      if (id === deId) { marca(''); input.value = ''; input.disabled = false; boton.classList.remove('espera'); }
    } finally { pendientes--; }
  }

  function iniciar() {
    $('#velo').addEventListener('click', cerrar);
    document.addEventListener('keydown', e => { if (e.key === 'Escape' && id) cerrar(); });
    el.addEventListener('change', e => {
      if (e.target.id === 'd-pdf') return adjuntar(e.target);
      const k = e.target.dataset.campo;
      if (!k) return;
      const v = k.startsWith('importe') ? u.importe(e.target.value) : e.target.value.trim();
      if (v !== actual()?.[k]) guardar({ [k]: v }, e.target);
    });
    el.addEventListener('click', async e => {
      const b = e.target.closest('[data-a]');
      if (!b) return;
      if (b.dataset.a === 'cerrar') cerrar();
      if (b.dataset.a === 'sugerir') sugerir(b);
      if (b.dataset.a === 'aplicar') {
        const { conductor, confianza } = $('#d-sugerencia').dataset;
        b.disabled = true;
        const deId = id;
        const bien = await guardar({ conductor, conductor_confianza: confianza });
        if (id !== deId) return;
        if (bien) { render(); marca('Guardado en Sheets'); } else b.disabled = false;
      }
    });
  }

  /* Tras un refresco se redibuja solo si no se está usando. */
  const refrescar = () => {
    if (id && !pendientes && !el.contains(document.activeElement)) render();
  };
  App.detalle = { iniciar, abrir, refrescar, ocupado: () => pendientes > 0 };
})(window.App);

/* Nueva infracción: lectura de PDFs con IA o carga manual, siempre con revisión. */
(function (App) {
  const u = App.u, { $, $$, esc } = u;
  const el = $('#nueva');
  let modo = 'ia', items = [], sel = null, leyendo = false, guardando = false, manualId = '';

  function abrir() {
    modo = 'ia'; items = []; sel = null; manualId = u.nuevoId();
    render();
    el.showModal();
  }
  function cerrar() {
    if (guardando) return;
    const sinGuardar = items.filter(i => i.estado !== 'guardada').length;
    const manual = modo === 'manual' && $$('#n-form input, #n-form textarea').some(c => c.value);
    if ((sinGuardar || manual) && !confirm(sinGuardar ? `Hay ${sinGuardar} PDF sin guardar. ¿Cerrar igual?` : '¿Descartar lo que escribiste?')) return;
    items.forEach(i => URL.revokeObjectURL(i.url));
    items = []; sel = null;
    el.close();
  }

  const ETIQUETA = { espera: 'En espera', leyendo: 'Leyendo…', lista: 'Para revisar', error: 'No se pudo leer', guardada: 'Guardada' };

  function render() {
    el.innerHTML = `
      <header class="n-cab"><h2 id="n-titulo">Nueva infracción</h2>
        <div class="segmento" role="group" aria-label="Modo de carga">
          <button data-modo="ia" aria-pressed="${modo === 'ia'}">Con IA</button>
          <button data-modo="manual" aria-pressed="${modo === 'manual'}">Manual</button></div>
        <button class="cerrar" data-a="cerrar" aria-label="Cerrar">✕</button></header>
      <div class="n-cuerpo">${modo === 'manual' ? formulario({}, null) : vistaIA()}</div>`;
    if (modo === 'manual' || sel?.datos) alertas();
  }

  function vistaIA() {
    const zona = `<label class="zona ${items.length ? 'chica' : ''}" id="zona"><input type="file" id="n-archivos" accept="application/pdf,.pdf" multiple>
      <b>${items.length ? 'Agregar más PDF' : 'Arrastrá los PDF acá'}</b>${items.length ? '' : '<span>o hacé clic para elegirlos. Uno por infracción, hasta 14 MB.</span>'}</label>`;
    if (!items.length) return zona;
    return `<div class="cola">${zona}${items.map(i => `<button class="item i-${i.estado}" data-item="${i.id}" aria-pressed="${i === sel}">
        <b>${esc(i.nombre)}</b><small>${ETIQUETA[i.estado]}</small></button>`).join('')}</div>${panelItem()}`;
  }

  function panelItem() {
    if (!sel) return '';
    if (sel.estado === 'lista') {
      return `<div class="revision"><iframe src="${sel.url}" title="PDF original"></iframe>${formulario(sel.datos, sel)}</div>`;
    }
    if (sel.estado === 'error') {
      return `<div class="estado-item"><h3>No se pudo leer este PDF</h3><p>${esc(sel.error)}</p>
        <button class="btn btn-primario" data-a="reintentar">Volver a leer</button>
        <button class="btn btn-suave" data-a="completar">Completar a mano</button></div>`;
    }
    if (sel.estado === 'guardada') return '<div class="estado-item"><h3>Infracción guardada</h3><p>Ya está en la planilla y el PDF en Drive.</p></div>';
    return '<div class="estado-item"><div class="girando"></div><p>Leyendo los datos del PDF…</p></div>';
  }

  function formulario(x, item) {
    const c = (k, t, extra = '', clase = '') => `<div class="${clase}"><label for="n-${k}">${t}</label>
      <input id="n-${k}" name="${k}" value="${esc(k.startsWith('importe') ? u.importeCampo(x[k]) : x[k] ?? '')}" autocomplete="off" ${extra}></div>`;
    const conf = x.confianza_ocr;
    return `<form id="n-form" novalidate>
      ${conf ? `<div class="lectura l-${conf}"><b>Confianza de lectura ${conf}</b>${x.notas_extraccion ? `<p>${esc(x.notas_extraccion)}</p>` : ''}</div>` : ''}
      <div id="n-alertas"></div>
      <div class="grilla">
        ${c('patente', 'Patente', 'list="dl-patentes" required')}
        ${c('interno', 'Interno')}
        ${c('numero_acta', 'Número de acta')}
        ${c('municipio', 'Municipio')}
        ${c('fecha_vencimiento', x.tiene_pago_voluntario ? 'Vence pago voluntario' : 'Vencimiento', 'type="date"')}
        ${c('fecha_infraccion', 'Fecha de infracción', 'type="date"')}
        ${c('hora_infraccion', 'Hora', 'type="time"')}
        ${c('conductor', 'Conductor', 'list="dl-choferes"')}
        ${c('importe_voluntario', 'Pago voluntario', 'inputmode="decimal"')}
        ${c('importe_total', 'Importe total', 'inputmode="decimal"')}
        ${c('motivo', 'Motivo', '', 'todo')}
        ${c('lugar', 'Lugar', '', 'todo')}
        <div class="todo"><label for="n-observaciones">Observaciones</label><textarea id="n-observaciones" name="observaciones" rows="2">${esc(x.observaciones ?? '')}</textarea></div>
        ${item ? '' : '<div class="todo"><label for="n-pdf">PDF (opcional)</label><input id="n-pdf" type="file" accept="application/pdf,.pdf"></div>'}
      </div>
      <footer class="n-pie"><p id="n-error" class="error" role="alert"></p>
        <button class="btn btn-primario" id="n-guardar">Guardar infracción</button></footer></form>`;
  }

  /* Avisos que no bloquean: duplicado, patente rara o fuera de la flota. */
  const clave = a => String(a || '').toUpperCase().replace(/[^A-Z0-9]/g, '').replace(/^0+/, '');
  function duplicada() {
    const p = u.patente($('#n-patente').value), a = clave($('#n-numero_acta').value);
    return p && a ? App.datos.infracciones.find(i => i.patente === p && clave(i.numero_acta) === a) : null;
  }
  /* La infracción ya está cargada sin archivo (por ejemplo, vino del Excel) y este es su PDF. */
  const puedeAdjuntar = dup => modo === 'ia' && sel && App.datos.infracciones.some(i => i.id === dup.id && !i.pdf_drive_id);
  function alertas(dup = duplicada()) {
    const p = u.patente($('#n-patente').value), l = [];
    if (dup) l.push(`<b>Posible duplicado.</b> El acta ${esc(dup.numero_acta)} de ${esc(dup.patente)} ya está cargada (${esc(dup.estado)}).${
      puedeAdjuntar(dup) ? ' <button type="button" class="btn btn-suave" data-a="adjuntar">Agregarle este PDF</button>' : ''}`);
    if (p && !u.patenteValida(p)) l.push('La patente no tiene formato AAA123 ni AA123BB.');
    else if (p && !App.datos.flota.some(f => f.patente === p)) l.push('Esta patente no está en la hoja FLOTA.');
    $('#n-alertas').innerHTML = l.map(t => `<p class="alerta">${t}</p>`).join('');
    const b = $('#n-guardar');
    b.textContent = dup ? 'Guardar igual' : 'Guardar infracción';
    b.dataset.forzar = dup ? '1' : '';
  }

  const leerForm = () => Object.fromEntries(new FormData($('#n-form')));
  const conservar = () => { if (sel?.estado === 'lista' && $('#n-form')) Object.assign(sel.datos, leerForm(), {
    importe_voluntario: u.importe($('#n-importe_voluntario').value), importe_total: u.importe($('#n-importe_total').value) }); };

  function agregar(archivos) {
    conservar();
    for (const a of archivos) {
      const mal = u.pdfInvalido(a);
      if (mal) { u.toast(mal, 'mal'); continue; }
      items.push({ id: u.nuevoId(), nombre: a.name, archivo: a, url: URL.createObjectURL(a), estado: 'espera' });
    }
    sel = sel || items[0] || null;
    render();
    procesar();
  }

  /* De a un PDF por vez, para respetar el límite por minuto del nivel gratuito. */
  async function procesar() {
    if (leyendo) return;
    leyendo = true;
    let i;
    while ((i = items.find(x => x.estado === 'espera'))) {
      i.estado = 'leyendo'; actualizarItem(i);
      try {
        i.datos = await App.api.llamar('extraer', { pdf_base64: await u.base64(i.archivo) });
        i.datos.conductorIA = i.datos.conductor; i.datos.confianzaIA = i.datos.conductor_confianza;
        i.estado = 'lista';
      } catch (e) { i.estado = 'error'; i.error = e.message; }
      if (!items.includes(i)) continue; // se cerró la ventana
      actualizarItem(i);
    }
    leyendo = false;
  }
  /* Si el usuario está revisando otro PDF, solo cambia la etiqueta de la cola. */
  function actualizarItem(i) {
    if (modo !== 'ia' || !items.includes(i)) return;
    if (i === sel || !sel) return render();
    const b = $(`[data-item="${i.id}"]`);
    if (b) { b.className = 'item i-' + i.estado; $('small', b).textContent = ETIQUETA[i.estado]; }
  }

  function siguiente(item) {
    item.estado = 'guardada';
    const sigue = items.find(i => i.estado === 'lista') || items.find(i => i.estado !== 'guardada');
    if (!sigue) return cerrar();
    sel = sigue; render();
  }

  async function adjuntar(b) {
    const item = sel, dup = duplicada();
    if (!dup) return alertas();
    guardando = true; b.disabled = $('#n-guardar').disabled = true; b.textContent = 'Subiendo…';
    try {
      const r = await App.api.llamar('adjuntarPdf', { id: dup.id, pdf_base64: await u.base64(item.archivo) });
      guardando = false;
      App.reemplazar(r);
      u.toast('PDF agregado a la infracción existente', 'bien');
      siguiente(item);
    } catch (e) {
      guardando = false; $('#n-guardar').disabled = false;
      alertas();
      $('#n-error').textContent = 'No se subió el PDF: ' + e.message;
    }
  }

  async function guardar(b) {
    const x = leerForm(), error = t => { $('#n-error').textContent = t; };
    x.patente = u.patente(x.patente);
    if (!x.patente) { error('Completá la patente.'); return $('#n-patente').focus(); }
    const item = modo === 'ia' ? sel : null;
    const pdf = item ? item.archivo : $('#n-pdf').files[0];
    if (pdf && u.pdfInvalido(pdf)) return error(u.pdfInvalido(pdf));
    const previo = item?.datos;
    const infraccion = {
      ...x, id: item ? item.id : manualId, estado: 'Pendiente',
      importe_voluntario: u.importe(x.importe_voluntario), importe_total: u.importe(x.importe_total),
      conductor_confianza: !x.conductor ? '' : previo?.conductorIA === x.conductor ? previo.confianzaIA : 'manual',
      origen_carga: item && !item.aMano ? 'IA-PDF' : 'Manual'
    };
    guardando = true; b.disabled = true; b.textContent = 'Guardando…'; error('');
    try {
      const r = await App.api.llamar('crear', { infraccion, pdf_base64: pdf ? await u.base64(pdf) : '', forzar: b.dataset.forzar === '1' });
      guardando = false;
      App.reemplazar(r);
      u.toast('Infracción guardada', 'bien');
      if (item) {
        siguiente(item);
      } else { modo = 'ia'; cerrar(); }
    } catch (e) {
      guardando = false; b.disabled = false;
      alertas(e.codigo === 'DUPLICADO' ? e.detalle : undefined);
      if (e.codigo !== 'DUPLICADO') error('No se guardó: ' + e.message);
    }
  }

  function iniciar() {
    el.addEventListener('cancel', e => { e.preventDefault(); cerrar(); });
    el.addEventListener('submit', e => { e.preventDefault(); guardar($('#n-guardar')); });
    el.addEventListener('click', e => {
      const b = e.target.closest('button');
      if (!b || guardando) return;
      if (b.dataset.modo && b.dataset.modo !== modo) { conservar(); modo = b.dataset.modo; render(); }
      if (b.dataset.item) { conservar(); sel = items.find(i => i.id === b.dataset.item); render(); }
      if (b.dataset.a === 'cerrar') cerrar();
      if (b.dataset.a === 'adjuntar') adjuntar(b);
      if (b.dataset.a === 'reintentar') { sel.estado = 'espera'; render(); procesar(); }
      if (b.dataset.a === 'completar') { sel.estado = 'lista'; sel.aMano = true; sel.datos = {}; render(); }
    });
    el.addEventListener('change', e => {
      if (e.target.id === 'n-archivos') return agregar([...e.target.files]);
      if (e.target.name === 'patente') {
        e.target.value = u.patente(e.target.value);
        const f = App.datos.flota.find(x => x.patente === e.target.value);
        if (f) $('#n-interno').value = f.interno;
      }
      if (['patente', 'numero_acta'].includes(e.target.name)) alertas();
    });
    // Soltar un PDF fuera de la zona no debe sacar al usuario de la página.
    for (const t of ['dragover', 'drop']) window.addEventListener(t, e => e.preventDefault());
    el.addEventListener('dragover', () => $('#zona')?.classList.add('encima'));
    el.addEventListener('dragleave', () => $('#zona')?.classList.remove('encima'));
    el.addEventListener('drop', e => { $('#zona')?.classList.remove('encima'); if (modo === 'ia' && !guardando) agregar([...e.dataTransfer.files]); });
  }

  App.nueva = { iniciar, abrir };
})(window.App);

/* Arranque, sesión y sincronización con la planilla. */
(function (App) {
  const u = App.u, { $ } = u;
  App.datos = { infracciones: [], flota: [], choferes: [] };
  const demo = !App.config.API_URL;
  let cargando = false, entro = false, version = 0;

  /* Aplica una fila devuelta por el servidor sin esperar al próximo refresco. */
  App.reemplazar = r => {
    version++;
    const l = App.datos.infracciones, n = l.findIndex(i => i.id === r.id);
    if (n < 0) l.push(r); else l[n] = { ...l[n], ...r };
    App.panel.render();
  };

  App.pedirClave = msg => {
    entro = false;
    $('#app').hidden = true;
    $('#acceso').hidden = false;
    $('#acceso-error').textContent = msg || '';
    $('#btn-nueva').hidden = $('#btn-actualizar').hidden = true;
    $('#sync').textContent = '';
    $('#clave').focus();
  };

  async function cargar(silencioso) {
    if (cargando || App.detalle.ocupado()) return;
    cargando = true;
    const v = version;
    if (!entro && (demo || App.api.clave.leer())) {
      App.panel.esqueleto();
      $('#acceso').hidden = true;
      $('#app').hidden = false;
    }
    if (!silencioso) $('#sync').textContent = 'Cargando…';
    try {
      const datos = await App.api.llamar('listar');
      if (v === version) App.datos = datos; // si hubo un guardado mientras tanto, esta copia ya es vieja
      entro = true;
      $('#acceso').hidden = true;
      $('#app').hidden = false;
      $('#btn-nueva').hidden = $('#btn-actualizar').hidden = false;
      App.panel.render();
      App.detalle.refrescar();
      $('#sync').textContent = 'Actualizado ' + new Date().toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit' });
    } catch (e) {
      if (e.codigo === 'NO_AUTORIZADO') return;
      $('#sync').textContent = 'Sin conexión con la planilla';
      if (!entro) App.pedirClave(e.message);
      else if (!silencioso) u.toast(e.message, 'mal');
    } finally { cargando = false; }
  }

  function arrancar() {
    App.panel.iniciar(); App.detalle.iniciar(); App.nueva.iniciar();
    $('#btn-nueva').addEventListener('click', App.nueva.abrir);
    $('#btn-actualizar').addEventListener('click', () => cargar());
    $('#form-acceso').addEventListener('submit', async e => {
      e.preventDefault();
      const b = $('#form-acceso button');
      App.api.clave.guardar($('#clave').value.trim());
      b.disabled = true; $('#acceso-error').textContent = '';
      await cargar();
      b.disabled = false;
      if (entro) $('#clave').value = '';
    });

    $('#demo').hidden = !demo;
    if (demo || App.api.clave.leer()) cargar(); else App.pedirClave();

    const refrescar = () => { if (entro && !document.hidden) cargar(true); };
    setInterval(refrescar, Math.max(20, App.config.REFRESCO_SEG) * 1000);
    document.addEventListener('visibilitychange', refrescar);
  }
  document.addEventListener('DOMContentLoaded', arrancar);
})(window.App);
