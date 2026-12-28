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
  /* Vacío es válido: borra el importe. Un texto como "a confirmar" no. */
  const importeInvalido = v => {
    const s = String(v ?? '').replace(/[$\s]/g, '');
    return s !== '' && (importe(s) === '' || !/^[\d.,]+$/.test(s));
  };
  const importeCampo = v => (v === '' || v == null ? '' : new Intl.NumberFormat('es-AR', { maximumFractionDigits: 2 }).format(v));

  const ESTADOS = ['Pendiente', 'En gestión', 'Descargo', 'Completa', 'Pagada', 'Anulada'];
  const CERRADOS = ['Completa', 'Pagada', 'Anulada'];
  const cerrada = i => CERRADOS.includes(i.estado);
  /* Dónde se ve cada acta. Las que todavía no vencieron van primero: son las que hay que pagar. */
  const VISTAS = { pagar: 'Por pagar', vencidas: 'Vencidas', sinfecha: 'Sin vencimiento', cerradas: 'Completas y pagadas' };
  const vista = i => {
    if (cerrada(i)) return 'cerradas';
    const n = dias(i.fecha_vencimiento);
    return n === null ? 'sinfecha' : n < 0 ? 'vencidas' : 'pagar';
  };
  /* El importe con descuento vale hasta el vencimiento inclusive. Si es el único dato, se usa como mínimo. */
  const conDescuento = i => i.importe_voluntario !== '' && dias(i.fecha_vencimiento) >= 0 && i.fecha_vencimiento !== '';
  const aPagar = i => (conDescuento(i) ? i.importe_voluntario : i.importe_total !== '' ? i.importe_total : i.importe_voluntario);
  const esMinimo = i => i.importe_total === '' && i.importe_voluntario !== '' && !conDescuento(i);
  const suma = l => l.reduce((s, i) => s + (aPagar(i) || 0), 0);

  /* Misma regla que claveActa_ en Apps Script: el "-00" final de Provincia no cambia el acta. */
  const claveActa = v => {
    let s = String(v || '').toUpperCase().trim();
    if (/^\d{2,3}\D+\d{3}\D+\d{6,9}\D+\d\D+00$/.test(s)) s = s.replace(/\D+00$/, '');
    s = s.replace(/[^A-Z0-9]/g, '');
    if (/^0\d{13}00$/.test(s)) s = s.slice(0, -2);
    return s.replace(/^0+/, '');
  };
  const claveMunicipio = v => plano(v).replace(/\(.*?\)/g, ' ')
    .replace(/\b(municipalidad|municipio|comuna|provincia|de|del|la|el)\b/g, ' ').replace(/[^a-z0-9]/g, '');
  const mismoLugar = (a, b) => { const m = claveMunicipio(a), n = claveMunicipio(b); return !m || !n || m.includes(n) || n.includes(m); };
  /* La Plata usa un número corto y pone el completo en la causa: valen los dos. */
  const clavesDe = i => { const a = claveActa(i.numero_acta), c = claveActa(i.causa); return [a, c.length >= 7 && c !== a ? c : ''].filter(Boolean); };
  const mismaActa = (a, b) => {
    if (!a.patente || a.patente !== b.patente) return false;
    const de = clavesDe(b), iguales = clavesDe(a).filter(k => de.includes(k));
    return iguales.some(k => k.length >= 7) || (iguales.length > 0 && mismoLugar(a.municipio, b.municipio));
  };
  const claseEstado = e => 'badge e-' + plano(e || 'Pendiente').replace(/\s+/g, '-');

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

  App.u = { $, $$, esc, dinero, hoyISO, dias, sumarDias, fecha, relativo, patente, patenteValida, plano, importe, importeInvalido,
    importeCampo, ESTADOS, cerrada, VISTAS, vista, conDescuento, aPagar, esMinimo, suma, clavesDe, mismaActa, claseEstado, toast, nuevoId, base64, pdfInvalido };
})(window.App);

/* Vista principal: indicadores, pestañas por vencimiento, filtros y tablas. */
(function (App) {
  const u = App.u, { $, $$, esc } = u;
  const vacios = () => ({ base: '', texto: '', municipio: '', pago: '', estado: '', fuente: '', sinFactura: '' });
  let f = vacios(), vista = 'pagar', tope = 150;
  const PAGOS = { descuento: 'Con descuento vigente', sin_descuento: 'Sin descuento', sin_importe: 'Sin importe informado' };
  const pago = i => (u.aPagar(i) === '' ? 'sin_importe' : u.conDescuento(i) ? 'descuento' : 'sin_descuento');
  const tieneFactura = i => /^https:\/\//.test(i.pdf_url);
  const VISTAS = { ...u.VISTAS, unidades: 'Unidades' };

  const buscable = i => i._b || (i._b = u.plano([i.patente, i.interno, i.numero_acta, i.causa, i.conductor, i.municipio, i.motivo, i.lugar, i.juzgado].join(' ')));
  function coincide(campos, patente) {
    const t = u.plano(f.texto).trim(), p = u.patente(t);
    return !t || campos.includes(t) || (p.length > 2 && (patente || '').includes(p));
  }
  const filtradas = () => App.datos.infracciones.filter(i =>
    (!f.base || i.base === f.base) && (!f.fuente || (i.fuente || 'otras') === f.fuente) && (!f.municipio || i.municipio === f.municipio) && (!f.estado || i.estado === f.estado) &&
    (!f.pago || pago(i) === f.pago) && coincide(buscable(i), i.patente));
  const enVista = i => u.vista(i) === vista && (vista !== 'pagar' || !f.sinFactura || !tieneFactura(i));
  const porVencer = (a, b) => (a.fecha_vencimiento || '9999').localeCompare(b.fecha_vencimiento || '9999') || a.patente.localeCompare(b.patente);
  const ORDEN = {
    pagar: porVencer,
    vencidas: (a, b) => porVencer(b, a),
    sinfecha: (a, b) => (b.fecha_infraccion || '').localeCompare(a.fecha_infraccion || ''),
    cerradas: (a, b) => porVencer(b, a)
  };

  const claseVence = i => {
    if (u.cerrada(i)) return '';
    const n = u.dias(i.fecha_vencimiento);
    return n === null ? '' : n < 0 ? 'badge--vencida' : n <= 7 ? 'badge--pronto' : 'badge--nueva';
  };
  const cuantas = n => `${n.toLocaleString('es-AR')} acta${n === 1 ? '' : 's'}`;

  function kpis() {
    const abiertas = App.datos.infracciones.filter(i => !u.cerrada(i));
    const pagar = abiertas.filter(i => u.vista(i) === 'pagar').sort(porVencer);
    const semana = pagar.filter(i => u.dias(i.fecha_vencimiento) <= 7);
    const ahorro = pagar.filter(i => u.conDescuento(i) && i.importe_total !== '').reduce((s, i) => s + i.importe_total - i.importe_voluntario, 0);
    const sin = abiertas.filter(i => u.aPagar(i) === '').length;
    const tarjeta = (t, v, pie) => `<article class="kpi-card"><span class="kpi-card__label">${t}</span>
      <strong class="kpi-card__value tabular">${v}</strong><span class="kpi-card__meta">${pie}</span></article>`;
    $('#kpis').innerHTML =
      tarjeta('Por pagar, sin vencer', u.dinero(u.suma(pagar)), pagar.length ? `${cuantas(pagar.length)} · la primera vence el ${u.fecha(pagar[0].fecha_vencimiento)}` : 'No hay actas por vencer') +
      tarjeta('Vencen en 7 días', u.dinero(u.suma(semana)), cuantas(semana.length)) +
      tarjeta('Ahorro si se pagan a tiempo', u.dinero(ahorro), 'Descuento por pago voluntario vigente') +
      tarjeta('Deuda total abierta', u.dinero(u.suma(abiertas)), `${cuantas(abiertas.length)}${sin ? ` · ${sin.toLocaleString('es-AR')} sin importe no suman` : ''}`);
  }

  function pestanias(todas) {
    const n = {};
    todas.forEach(i => { const v = u.vista(i); n[v] = (n[v] || 0) + 1; });
    n.unidades = unidades().length;
    $('#vistas').innerHTML = Object.entries(VISTAS).map(([k, t]) => `<button class="segmented__btn${k === vista ? ' is-active' : ''}" data-vista="${k}" aria-pressed="${k === vista}">${t}
      <span class="count-chip">${(n[k] || 0).toLocaleString('es-AR')}</span></button>`).join('');
    return n;
  }

  function fila(i) {
    const monto = u.aPagar(i);
    const pie = u.conDescuento(i) && i.importe_total !== '' ? `Después: ${u.dinero(i.importe_total)}` : u.esMinimo(i) ? 'Importe mínimo' : '';
    return `<tr class="is-clickable" data-id="${esc(i.id)}">
      <td class="c-vence"><button class="abrir tabular" aria-label="Ver acta ${esc(i.numero_acta || 'sin número')} de ${esc(i.patente)}">${u.fecha(i.fecha_vencimiento)}</button>
        ${u.cerrada(i) || !i.fecha_vencimiento ? '' : `<span class="badge ${claseVence(i)}">${u.relativo(i.fecha_vencimiento)}</span>`}</td>
      <td class="c-pat"><span class="plate-badge">${esc(i.patente || 'Sin patente')}</span><small>${esc(i.base)}</small></td>
      <td class="c-motivo">${esc(i.municipio || 'Sin jurisdicción')}<small title="${esc(i.motivo)}">${esc(i.motivo)}</small></td>
      <td class="c-acta tabular">${esc(i.numero_acta || '—')}${tieneFactura(i) ? `<a class="ver-factura" href="${esc(i.pdf_url)}" target="_blank" rel="noopener" aria-label="Ver factura del acta ${esc(i.numero_acta || 'sin número')}">Ver factura</a>`
        : u.vista(i) === 'pagar' ? '<small class="falta">Sin factura</small>' : ''}</td>
      <td class="c-cond">${i.conductor ? esc(i.conductor) : '<span class="falta">Sin conductor</span>'}</td>
      <td class="c-monto tabular"><strong>${monto === '' ? 'Sin importe' : u.dinero(monto)}</strong><small>${pie}</small></td>
      <td class="c-estado"><span class="${u.claseEstado(i.estado)}">${esc(i.estado || 'Pendiente')}</span></td></tr>`;
  }

  const GRUPOS = [['Vencen en 7 días o menos', n => n <= 7], ['Vencen entre 8 y 30 días', n => n > 7 && n <= 30], ['Vencen en más de 30 días', n => n > 30]];
  function tabla(l) {
    const cab = `<table class="data-table"><thead><tr><th>Vencimiento</th><th>Dominio</th><th>Jurisdicción y motivo</th><th>Acta</th><th>Conductor</th><th class="text-right">A pagar hoy</th><th>Estado</th></tr></thead>`;
    const corte = l.slice(0, tope), mas = l.length - corte.length;
    let cuerpo;
    if (vista === 'pagar') {
      cuerpo = GRUPOS.map(([t, va]) => {
        const del = i => va(u.dias(i.fecha_vencimiento)), todas = l.filter(del), filas = corte.filter(del);
        return filas.length ? `<tbody><tr class="grupo"><th colspan="7" scope="rowgroup">${t}<em>${cuantas(todas.length)} · ${u.dinero(u.suma(todas))}</em></th></tr>${filas.map(fila).join('')}</tbody>` : '';
      }).join('');
    } else cuerpo = `<tbody>${corte.map(fila).join('')}</tbody>`;
    return cab + cuerpo + '</table>' + (mas ? `<div class="mas"><button class="btn btn--secondary btn--sm" data-accion="mas">Ver ${Math.min(mas, 150)} más de ${mas.toLocaleString('es-AR')}</button></div>` : '');
  }

  /* Una fila por camión, con su deuda abierta y los portales que ya se leyeron. */
  const CLAVE = { pba: 'Provincia', caba: 'CABA', laplata: 'La Plata' };
  function unidades() {
    return App.datos.flota.filter(c => (!f.base || c.base === f.base) && coincide(u.plano([c.patente, c.interno, c.modelo, c.tipo_unidad, c.base].join(' ')), c.patente));
  }
  function tablaUnidades() {
    const abiertas = {};
    App.datos.infracciones.forEach(i => { if (!u.cerrada(i)) (abiertas[i.patente] = abiertas[i.patente] || []).push(i); });
    const l = unidades().map(c => { const a = abiertas[c.patente] || []; return { ...c, n: a.length, pagar: a.filter(i => u.vista(i) === 'pagar').length, monto: u.suma(a) }; })
      .sort((a, b) => b.monto - a.monto || a.patente.localeCompare(b.patente));
    const lectura = c => {
      const leidos = String(c.portales_leidos || '').split(',').map(s => s.trim());
      if (!c.ultima_consulta) return '<span class="falta">Sin consultar en portales</span>';
      const faltan = Object.keys(CLAVE).filter(k => !leidos.includes(k)).map(k => CLAVE[k]);
      return faltan.length ? `<span class="badge badge--pronto">Falta ${faltan.join(', ')}</span>` : '<span class="badge badge--ok">Completa</span>';
    };
    return `<table class="data-table t-unidades"><thead><tr><th>Dominio</th><th>Base</th><th>Tipo</th><th>Lectura de portales</th><th class="text-right">Actas abiertas</th><th class="text-right">Por pagar</th><th class="text-right">Deuda</th><th>Última consulta</th></tr></thead>
      <tbody>${l.map(c => `<tr class="is-clickable" data-unidad="${esc(c.patente)}"><td><button class="abrir plate-badge" aria-label="Ver actas de ${esc(c.patente)}">${esc(c.patente)}</button></td><td>${esc(c.base || '—')}</td><td>${esc(c.tipo_unidad || c.modelo || '—')}</td>
        <td>${lectura(c)}</td><td class="text-right tabular">${c.n}</td><td class="text-right tabular">${c.pagar}</td><td class="text-right tabular"><strong>${u.dinero(c.monto)}</strong></td><td class="tabular">${c.ultima_consulta ? u.fecha(c.ultima_consulta) : '—'}</td></tr>`).join('')}</tbody></table>`;
  }

  function lista() {
    const todas = filtradas(), n = pestanias(todas);
    for (const k of ['municipio', 'pago', 'estado']) $('#f-' + k).disabled = vista === 'unidades';
    if (vista === 'unidades') {
      $('#resumen').innerHTML = '<span>Tocá una unidad para ver todas sus actas.</span>';
      $('#lista').innerHTML = n.unidades ? tablaUnidades() : vacio(n);
      return;
    }
    const l = todas.filter(enVista).sort(ORDEN[vista]);
    const sin = l.filter(i => u.aPagar(i) === '').length;
    const faltan = vista === 'pagar' ? l.filter(i => !tieneFactura(i)).length : 0;
    const boton = vista !== 'pagar' ? '' : f.sinFactura ? 'Ver todas' : faltan ? `Ver ${faltan.toLocaleString('es-AR')} sin factura` : '';
    $('#resumen').innerHTML = l.length ? `<span><b>${cuantas(l.length)}</b> · <b class="tabular">${u.dinero(u.suma(l))}</b>${sin ? ` · ${sin.toLocaleString('es-AR')} sin importe` : ''}</span>
      ${boton ? `<button class="btn-texto" data-accion="sin-factura" aria-pressed="${Boolean(f.sinFactura)}">${boton}</button>` : ''}
      <button class="btn-texto" data-accion="csv">Exportar esta lista</button>` : '';
    $('#lista').innerHTML = l.length ? tabla(l) : vacio(n);
  }
  function vacio(n) {
    const otras = Object.keys(u.VISTAS).filter(k => k !== vista && n[k]);
    const hay = Object.values(f).some(Boolean);
    return `<div class="empty-state"><p class="empty-state__title">${hay ? 'Nada coincide en esta pestaña' : 'No hay actas en esta pestaña'}</p>
      <p class="empty-state__desc">${hay && otras.length ? 'Hay resultados en: ' + otras.map(k => `${u.VISTAS[k]} (${n[k]})`).join(', ') + '.' : hay ? 'Probá con otra búsqueda.' : ''}</p>
      ${hay ? '<button class="btn btn--secondary btn--sm" data-accion="limpiar">Quitar filtros</button>' : ''}</div>`;
  }

  function opciones() {
    const op = (v, t, s) => `<option value="${esc(v)}"${v === s ? ' selected' : ''}>${esc(t)}</option>`;
    const unicos = (l, k) => [...new Set(l.map(x => x[k]).filter(Boolean))].sort((a, b) => a.localeCompare(b));
    const muni = unicos(App.datos.infracciones, 'municipio');
    $('#f-municipio').innerHTML = op('', 'Todas las jurisdicciones', f.municipio) + muni.map(m => op(m, m, f.municipio)).join('');
    $('#f-pago').innerHTML = op('', 'Todas las situaciones', f.pago) + Object.entries(PAGOS).map(([k, t]) => op(k, t, f.pago)).join('');
    $('#f-estado').innerHTML = op('', 'Todos los estados', f.estado) + u.ESTADOS.map(e => op(e, e, f.estado)).join('');
    const bases = unicos([...App.datos.flota, ...App.datos.infracciones], 'base');
    $('#bases').hidden = !bases.length;
    $('#bases').innerHTML = [['', 'Todas las bases'], ...bases.map(b => [b, b])].map(([v, t]) =>
      `<button class="segmented__btn${v === f.base ? ' is-active' : ''}" data-base="${esc(v)}" aria-pressed="${v === f.base}">${esc(t)}</button>`).join('');
    $('#dl-patentes').innerHTML = App.datos.flota.map(x => `<option value="${esc(x.patente)}">${esc([x.interno && 'Interno ' + x.interno, x.modelo].filter(Boolean).join(' · '))}</option>`).join('');
    $('#dl-choferes').innerHTML = App.datos.choferes.map(c => `<option value="${esc(c.nombre_completo)}"></option>`).join('');
  }

  const ESTADO_PORTAL = { ok: ['Completo', 'ok'], parcial: ['Parcial', 'warn'], bloqueado_captcha: ['Pide CAPTCHA', 'warn'], no_disponible_cuota: ['Sin cupo por ahora', 'err'], caido: ['Caído en origen', 'err'] };
  /* Una tarjeta por portal, con lo que se debe ahí. Las actas que no vienen de un portal van en la última. */
  function portales() {
    const l = App.datos.portales, por = {};
    App.datos.infracciones.forEach(i => { if (!u.cerrada(i)) (por[i.fuente || 'otras'] = por[i.fuente || 'otras'] || []).push(i); });
    $('#portales').hidden = !l.length;
    const tarjeta = (clave, nombre, estado, detalle, pie) => {
      const a = por[clave] || [];
      return `<article class="portal-card${f.fuente === clave ? ' is-active' : ''}"><div><div class="portal-card__top"><h3 class="portal-card__title">${esc(nombre)}</h3>${estado}</div>
        <p class="portal-card__desc" title="${esc(detalle)}">${esc(detalle)}</p></div>
        ${a.length ? `<button class="portal-card__deuda" data-fuente="${esc(clave)}" aria-pressed="${f.fuente === clave}"><strong class="tabular">${a.some(i => u.aPagar(i) !== '') ? u.dinero(u.suma(a)) : 'Sin importe'}</strong><span>${f.fuente === clave ? 'Quitar filtro' : `Ver ${cuantas(a.length)}`}</span></button>`
                   : '<p class="portal-card__deuda sin">Sin actas abiertas</p>'}
        <div class="portal-card__footer">${pie}</div></article>`;
    };
    $('#portales').innerHTML = `<div class="section-header"><div><h2 class="section-title" id="t-portales">Localidades y portales</h2>
      <p class="section-subtitle">Deuda abierta y unidades leídas en cada uno. Mientras falten unidades, la deuda total es un piso.</p></div></div>
      <div class="portals-grid">${l.map(p => {
        const [t, c] = ESTADO_PORTAL[p.estado] || [p.estado, 'neutral'];
        return tarjeta(p.portal, p.nombre || p.portal, `<span class="portal-card__status"><span class="status-dot status-dot--${c}"></span>${esc(t)}</span>`, p.detalle,
          `<span class="tabular">${esc(p.unidades_leidas || 0)}/${esc(p.unidades_padron || '—')} unidades leídas</span>
          ${/^https:\/\//.test(p.url) ? `<a class="portal-card__link" href="${esc(p.url)}" target="_blank" rel="noopener noreferrer">Abrir portal ↗</a>` : ''}`);
      }).join('')}${por.otras ? tarjeta('otras', 'Otras localidades', '', 'Actas cargadas por PDF, a mano o desde la planilla inicial que no aparecieron en los portales', `<span>${new Set(por.otras.map(i => i.municipio).filter(Boolean)).size} jurisdicciones</span>`) : ''}</div>`;
  }

  function csv() {
    const cols = ['patente', 'base', 'municipio', 'numero_acta', 'fecha_infraccion', 'motivo', 'fecha_vencimiento', 'a_pagar_hoy', 'importe_voluntario', 'importe_total', 'conductor', 'estado', 'url_pago'];
    const celda = v => { const t = String(v ?? ''); return `"${(/^[=+\-@]/.test(t) ? "'" + t : t).replace(/"/g, '""')}"`; };
    const filas = filtradas().filter(enVista).sort(ORDEN[vista])
      .map(i => cols.map(c => celda(c === 'a_pagar_hoy' ? u.aPagar(i) : i[c])).join(';'));
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob(['\uFEFF' + [cols.join(';'), ...filas].join('\r\n')], { type: 'text/csv;charset=utf-8' }));
    a.download = `infracciones_${vista}_${u.hoyISO()}.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }

  function render() {
    const foco = document.activeElement?.closest?.('#lista tr')?.dataset.id;
    kpis(); opciones(); lista(); portales();
    const c = App.datos.carpeta || '';
    $('#lnk-drive').hidden = !c.startsWith('https://drive.google.com/');
    if (c) $('#lnk-drive').href = c;
    if (foco) $(`#lista tr[data-id="${CSS.escape(foco)}"] .abrir`)?.focus({ preventScroll: true });
  }

  /* Mientras llega la primera lectura de la planilla. */
  function esqueleto() {
    const b = (w, h = 14) => `<i class="hueso" style="width:${w};height:${h}px"></i>`;
    $('#kpis').innerHTML = Array(4).fill(`<div class="kpi-card" aria-hidden="true">${b('55%')}${b('70%', 28)}${b('80%', 12)}</div>`).join('');
    $('#lista').innerHTML = `<div aria-hidden="true">${Array(8).fill(`<div class="hueso-fila">${b('80%')}${b('70%')}${b('95%')}${b('80%')}${b('60%')}</div>`).join('')}</div>`;
  }

  function limpiar() { f = vacios(); $('#f-texto').value = ''; tope = 150; opciones(); lista(); portales(); }

  function iniciar() {
    let espera;
    $('#f-texto').addEventListener('input', e => { clearTimeout(espera); espera = setTimeout(() => { f.texto = e.target.value; tope = 150; lista(); }, 120); });
    for (const k of ['municipio', 'pago', 'estado']) $('#f-' + k).addEventListener('change', e => { f[k] = e.target.value; tope = 150; lista(); });
    $('#btn-limpiar').addEventListener('click', limpiar);
    $('#vistas').addEventListener('click', e => {
      const k = e.target.closest('[data-vista]')?.dataset.vista;
      if (k) { vista = k; f.sinFactura = ''; tope = 150; lista(); $(`[data-vista="${k}"]`).focus(); }
    });
    $('#bases').addEventListener('click', e => {
      const b = e.target.closest('[data-base]');
      if (b) { f.base = b.dataset.base; tope = 150; opciones(); lista(); }
    });
    $('#resumen').addEventListener('click', e => { 
      const a = e.target.dataset.accion;
      if (a === 'csv') csv();
      if (a === 'sin-factura') { f.sinFactura = f.sinFactura ? '' : 'si'; tope = 150; lista(); $('[data-accion="sin-factura"]')?.focus(); }
    });
    $('#lista').addEventListener('click', e => {
      if (e.target.closest('a')) return; // la factura se abre en Drive, sin abrir el detalle
      const a = e.target.closest('[data-accion]')?.dataset.accion;
      if (a === 'limpiar') return limpiar();
      if (a === 'mas') { tope += 150; return lista(); }
      const tr = e.target.closest('tr[data-id]'), c = e.target.closest('tr[data-unidad]')?.dataset.unidad;
      if (tr) App.detalle.abrir(tr.dataset.id);
      if (c) {
        f = { ...vacios(), texto: c }; $('#f-texto').value = c;
        const suyas = App.datos.infracciones.filter(i => i.patente === c).map(u.vista);
        vista = Object.keys(u.VISTAS).find(k => suyas.includes(k)) || 'pagar';
        opciones(); lista(); portales();
      }
    });
    $('#portales').addEventListener('click', e => {
      const k = e.target.closest('[data-fuente]')?.dataset.fuente;
      if (!k) return;
      const quitar = f.fuente === k;
      f = { ...vacios(), fuente: quitar ? '' : k }; $('#f-texto').value = ''; tope = 150;
      const hay = filtradas().map(u.vista);
      if (!hay.includes(vista)) vista = Object.keys(u.VISTAS).find(v => hay.includes(v)) || 'pagar';
      opciones(); lista(); portales();
      if (!quitar) $('#vistas').scrollIntoView({ block: 'center', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
      $(`[data-fuente="${CSS.escape(k)}"]`)?.focus({ preventScroll: true });
    });
  }

  App.panel = { iniciar, render, esqueleto, claseVence };
})(window.App);

/* Panel lateral: datos completos y edición con guardado inmediato. */
(function (App) {
  const u = App.u, { $, esc } = u;
  const el = $('#drawer');
  let id = null, volverA = null;
  let cola = Promise.resolve(), pendientes = 0;
  const actual = () => App.datos.infracciones.find(i => i.id === id);
  const dato = (t, v, largo) => (v ? `<div class="detail-list__row${largo ? ' detail-list__row--stack' : ''}"><dt>${t}</dt><dd>${esc(v)}</dd></div>` : '');

  function render() {
    const i = actual();
    if (!i) return cerrar();
    const seguro = v => (/^https:\/\//.test(v) ? v : ''), pdf = seguro(i.pdf_url), pago = seguro(i.url_pago);
    el.innerHTML = `
      <header class="drawer__header">
        <div><div class="drawer__plate-row"><span class="plate-badge" id="d-titulo">${esc(i.patente)}</span>
          ${i.base ? `<span class="base-tag">${esc(i.base)}</span>` : ''}${i.interno ? `<span class="base-tag">Interno ${esc(i.interno)}</span>` : ''}</div>
          <h3 class="drawer__title">${esc(i.municipio || 'Sin jurisdicción')}</h3></div>
        <button class="icon-btn" data-a="cerrar" aria-label="Cerrar">✕</button>
      </header>
      <div class="drawer__body">
        <div class="d-vence"><span class="badge ${App.panel.claseVence(i)}">${u.cerrada(i) ? esc(i.estado) : u.relativo(i.fecha_vencimiento)}</span>
          <span id="d-guardado" class="guardado" role="status"></span></div>
        <div class="amount-panel"><div><span class="amount-panel__label">A pagar hoy</span>
            <strong class="amount-panel__value tabular">${u.aPagar(i) === '' ? 'Sin importe' : u.dinero(u.aPagar(i))}</strong></div>
          ${u.conDescuento(i) && i.importe_total !== '' ? `<div class="amount-panel__right"><span class="amount-panel__label">Después del ${u.fecha(i.fecha_vencimiento)}</span>
            <strong class="amount-panel__subvalue tabular">${u.dinero(i.importe_total)}</strong></div>` : ''}</div>
        ${i.nota_portal ? `<p class="nota">${esc(i.nota_portal)}</p>` : ''}
        <label for="d-estado">Estado</label>
        <select id="d-estado" class="select" data-campo="estado">${u.ESTADOS.map(e => `<option${e === i.estado ? ' selected' : ''}>${e}</option>`).join('')}</select>
        <label for="d-conductor">Conductor ${i.conductor_confianza ? `<small>confianza ${esc(i.conductor_confianza)}</small>` : ''}</label>
        <input id="d-conductor" class="input" data-campo="conductor" list="dl-choferes" autocomplete="off" value="${esc(i.conductor)}" placeholder="Sin conductor">
        <button class="btn-texto" data-a="sugerir">Sugerir conductor con IA</button>
        <div id="d-sugerencia"></div>
        <label for="d-obs">Observaciones</label>
        <textarea id="d-obs" class="input" data-campo="observaciones" rows="3">${esc(i.observaciones)}</textarea>
        <div class="tres">
          <div><label for="d-vto">Vencimiento</label><input id="d-vto" class="input" type="date" data-campo="fecha_vencimiento" value="${esc(i.fecha_vencimiento)}"></div>
          <div><label for="d-vol">Con descuento</label><input id="d-vol" class="input" inputmode="decimal" data-campo="importe_voluntario" value="${u.importeCampo(i.importe_voluntario)}"></div>
          <div><label for="d-tot">Importe total</label><input id="d-tot" class="input" inputmode="decimal" data-campo="importe_total" value="${u.importeCampo(i.importe_total)}"></div>
        </div>
        <dl class="detail-list">${dato('Acta', i.numero_acta)}${dato('Causa', i.causa)}${dato('Juzgado', i.juzgado, true)}
          ${dato('Fecha y hora', i.fecha_infraccion && [u.fecha(i.fecha_infraccion), i.hora_infraccion].filter(Boolean).join(' '))}
          ${dato('Motivo', i.motivo, true)}${dato('Lugar', i.lugar, true)}
          ${dato('Origen', [i.origen_carga, i.fuente && i.origen_carga !== 'Portal' && 'también en el portal', u.fecha(i.fecha_carga)].filter(Boolean).join(' · '))}</dl>
      </div>
      <footer class="drawer__footer">
        ${pdf ? `<a class="btn btn--primary btn--full" href="${esc(pdf)}" target="_blank" rel="noopener">Ver factura en Drive</a>` : ''}
        ${pago ? `<a class="btn ${pdf ? 'btn--secondary' : 'btn--primary'} btn--full" href="${esc(pago)}" target="_blank" rel="noopener noreferrer">Ir al portal oficial de pago</a>` : ''}
        ${pdf ? '' : `<label class="btn btn--secondary btn--full adjuntar">Adjuntar factura<input id="d-pdf" type="file" accept="application/pdf,.pdf"></label>`}
      </footer>`;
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
          // Estos cambian el importe a pagar o la pestaña: se redibuja si no se está escribiendo en otro campo.
          const activo = document.activeElement;
          if (campo && campo.dataset.campo !== 'conductor' && campo.dataset.campo !== 'observaciones' && (activo === campo || !el.contains(activo) || activo === el)) {
            const donde = campo.id;
            render();
            $('#' + donde)?.focus();
          } else if (campo?.isConnected && campo.dataset.campo.startsWith('importe')) campo.value = u.importeCampo(r[campo.dataset.campo]);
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
            <button class="btn btn--primary" data-a="aplicar">Usar este conductor</button></div>`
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
    el.classList.add('is-open');
    $('#velo').hidden = false;
    document.body.classList.add('fijo');
    el.focus();
  }
  function cerrar() {
    if (!id) return;
    if (el.contains(document.activeElement)) document.activeElement.blur(); // dispara el guardado del campo en edición
    id = null;
    el.classList.remove('is-open');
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
      if (k.startsWith('importe') && u.importeInvalido(e.target.value)) {
        e.target.value = u.importeCampo(actual()?.[k]);
        return u.toast('Ese importe no es un número. Quedó el que estaba.', 'mal');
      }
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
      <header class="n-cab"><h2 id="n-titulo">Cargar infracción</h2>
        <div class="segmented" role="group" aria-label="Modo de carga">
          <button class="segmented__btn" data-modo="ia" aria-pressed="${modo === 'ia'}">Con IA</button>
          <button class="segmented__btn" data-modo="manual" aria-pressed="${modo === 'manual'}">Manual</button></div>
        <button class="icon-btn" data-a="cerrar" aria-label="Cerrar">✕</button></header>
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
        <button class="btn btn--primary" data-a="reintentar">Volver a leer</button>
        <button class="btn btn--secondary" data-a="completar">Completar a mano</button></div>`;
    }
    if (sel.estado === 'guardada') return '<div class="estado-item"><h3>Infracción guardada</h3><p>Ya está en la planilla y el PDF en Drive.</p></div>';
    return '<div class="estado-item"><div class="girando"></div><p>Leyendo los datos del PDF…</p></div>';
  }

  function formulario(x, item) {
    const c = (k, t, extra = '', clase = '') => `<div class="${clase}"><label for="n-${k}">${t}</label>
      <input id="n-${k}" class="input" name="${k}" value="${esc(k.startsWith('importe') ? u.importeCampo(x[k]) : x[k] ?? '')}" autocomplete="off" ${extra}></div>`;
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
        <div class="todo"><label for="n-observaciones">Observaciones</label><textarea id="n-observaciones" class="input" name="observaciones" rows="2">${esc(x.observaciones ?? '')}</textarea></div>
        ${item ? '' : '<div class="todo"><label for="n-pdf">PDF (opcional)</label><input id="n-pdf" type="file" accept="application/pdf,.pdf"></div>'}
      </div>
      <footer class="n-pie"><p id="n-error" class="error" role="alert"></p>
        <button class="btn btn--primary" id="n-guardar">Guardar infracción</button></footer></form>`;
  }

  /* Una repetida no se guarda otra vez: se le agrega el PDF a la que ya está. */
  function duplicada() {
    const x = { patente: u.patente($('#n-patente').value), numero_acta: $('#n-numero_acta').value, municipio: $('#n-municipio').value };
    return App.datos.infracciones.find(i => u.mismaActa(i, x)) || null;
  }
  function alertas(dup = duplicada()) {
    const p = u.patente($('#n-patente').value), l = [];
    if (dup) {
      const fila = App.datos.infracciones.find(i => i.id === dup.id);
      const falta = modo === 'ia' && sel && fila && !fila.pdf_drive_id;
      l.push(`<b>Esta acta ya está cargada.</b> Es la ${esc(dup.numero_acta)} de ${esc(dup.patente)} (${esc(dup.estado)}). ${falta
        ? 'No se crea otra: se le agrega este PDF y los datos que le falten. <button type="button" class="btn btn--secondary" data-a="adjuntar">Agregar a la existente</button>'
        : 'No se crea otra.'} <button type="button" class="btn btn--secondary" data-ver="${esc(dup.id)}">Ver la que ya está</button>`);
    }
    if (p && !u.patenteValida(p)) l.push('La patente no tiene formato AAA123 ni AA123BB.');
    else if (p && !App.datos.flota.some(f => f.patente === p)) l.push('Esta patente no está en la hoja FLOTA.');
    $('#n-alertas').innerHTML = l.map(t => `<p class="alerta">${t}</p>`).join('');
    $('#n-guardar').disabled = !!dup;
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

  function importeMal(error) {
    const campo = ['#n-importe_voluntario', '#n-importe_total'].map(s => $(s)).find(c => u.importeInvalido(c.value));
    if (campo) { error('El importe tiene que ser un número. Si no lo sabés, dejalo vacío.'); campo.focus(); }
    return !!campo;
  }

  async function adjuntar(b) {
    const item = sel, dup = duplicada();
    if (!dup) return alertas();
    if (importeMal(t => { $('#n-error').textContent = t; })) return;
    guardando = true; b.disabled = $('#n-guardar').disabled = true; b.textContent = 'Subiendo…';
    try {
      const r = await App.api.llamar('adjuntarPdf', { id: dup.id, pdf_base64: await u.base64(item.archivo), datos: { ...leerForm(), conductor_confianza: item.datos.confianzaIA } });
      guardando = false;
      App.reemplazar(r);
      u.toast('PDF agregado a la que ya estaba', 'bien');
      siguiente(item);
    } catch (e) {
      guardando = false;
      alertas();
      $('#n-error').textContent = 'No se subió el PDF: ' + e.message;
    }
  }

  async function guardar(b) {
    const x = leerForm(), error = t => { $('#n-error').textContent = t; };
    x.patente = u.patente(x.patente);
    if (!x.patente) { error('Completá la patente.'); return $('#n-patente').focus(); }
    if (importeMal(error)) return;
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
      const r = await App.api.llamar('crear', { infraccion, pdf_base64: pdf ? await u.base64(pdf) : '' });
      guardando = false;
      App.reemplazar(r);
      u.toast('Infracción guardada', 'bien');
      if (item) {
        siguiente(item);
      } else { modo = 'ia'; cerrar(); }
    } catch (e) {
      guardando = false; b.disabled = false; b.textContent = 'Guardar infracción';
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
      if (b.dataset.ver) { const id = b.dataset.ver; cerrar(); if (!el.open) App.detalle.abrir(id); }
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
      if (['patente', 'numero_acta', 'municipio'].includes(e.target.name)) alertas();
    });
    // Soltar un PDF fuera de la zona no debe sacar al usuario de la página.
    for (const t of ['dragover', 'drop']) window.addEventListener(t, e => e.preventDefault());
    el.addEventListener('dragover', () => $('#zona')?.classList.add('encima'));
    el.addEventListener('dragleave', () => $('#zona')?.classList.remove('encima'));
    el.addEventListener('drop', e => { $('#zona')?.classList.remove('encima'); if (modo === 'ia' && !guardando) agregar([...e.dataTransfer.files]); });
  }

  App.nueva = { iniciar, abrir };
})(window.App);

/* Control de actas repetidas e importación de lo consultado en los portales. */
(function (App) {
  const u = App.u, { $, esc } = u;
  const el = $('#control');
  let ocupado = false;

  /* Seguras: misma acta y patente. Dudosas: coinciden en parte y las decide una persona. */
  function buscar() {
    const l = App.datos.infracciones, seguras = [], dudosas = [], usadas = new Set();
    const agrupar = claves => { const m = new Map(); l.forEach(i => claves(i).forEach(k => m.has(k) ? m.get(k).push(i) : m.set(k, [i]))); return [...m.values()].filter(g => g.length > 1); };
    for (const g of agrupar(i => (i.patente ? u.clavesDe(i).map(k => k + '|' + i.patente) : []))) {
      const base = g.find(i => !usadas.has(i.id)), iguales = base ? g.filter(i => !usadas.has(i.id) && u.mismaActa(base, i)) : [];
      if (iguales.length > 1) { seguras.push(iguales); iguales.forEach(i => usadas.add(i.id)); }
    }
    const duda = (g, motivo) => {
      const r = g.filter(i => !usadas.has(i.id));
      if (r.length > 1 && !r.every(i => i.revisada)) { dudosas.push([motivo, r]); r.forEach(i => usadas.add(i.id)); }
    };
    agrupar(i => u.clavesDe(i).filter(k => k.length >= 7)).forEach(g => duda(g, 'El mismo número de acta en distintas patentes'));
    agrupar(i => (i.patente && i.fecha_infraccion && i.hora_infraccion ? [[i.patente, i.fecha_infraccion, i.hora_infraccion].join('|')] : []))
      .forEach(g => duda(g, 'La misma patente, fecha y hora, con distinto número de acta'));
    return { seguras, dudosas };
  }

  /* Queda la que tiene más trabajo hecho: PDF, conductor, estado, observaciones. */
  const peso = i => (i.pdf_url ? 8 : 0) + (i.conductor ? 4 : 0) + (i.estado !== 'Pendiente' ? 4 : 0) + (i.observaciones ? 2 : 0) + (i.fuente ? 1 : 0);
  const ordenar = g => [...g].sort((a, b) => peso(b) - peso(a));

  function repetidas() {
    const { seguras, dudosas } = buscar();
    const ficha = i => `<li><b>${esc(i.numero_acta)}</b> · ${esc(i.patente)}<small>${esc([i.municipio, i.fecha_infraccion && u.fecha(i.fecha_infraccion) + ' ' + i.hora_infraccion, i.motivo, u.aPagar(i) === '' ? 'sin importe' : u.dinero(u.aPagar(i)), i.estado].filter(Boolean).join(' · '))}</small></li>`;
    const caja = (g, t, botones) => `<article class="caso">${t ? `<p>${t}</p>` : ''}<ul>${g.map(ficha).join('')}</ul><div class="caso-b">${botones}</div></article>`;
    const ids = g => esc(ordenar(g).map(i => i.id).join(','));
    el.innerHTML = `<header class="n-cab"><h2 id="c-titulo">Actas repetidas</h2><button class="icon-btn" data-a="cerrar" aria-label="Cerrar">✕</button></header>
      <div class="n-cuerpo"><p class="nota">Se revisaron ${App.datos.infracciones.length.toLocaleString('es-AR')} actas, sin importar cómo esté escrito el número.</p>
      ${seguras.length ? `<h3>Repetidas (${seguras.length})</h3>${seguras.map(g => caja(g, '', `<button class="btn btn--primary btn--sm" data-unir="${ids(g)}">Unir en una</button>`)).join('')}`
        : '<p class="lectura l-alta"><b>No hay actas repetidas.</b></p>'}
      ${dudosas.length ? `<h3>Para revisar (${dudosas.length})</h3>${dudosas.map(([t, g]) => caja(g, t + '.',
        `<button class="btn btn--secondary btn--sm" data-distintas="${ids(g)}">Son distintas</button><button class="btn btn--ghost btn--sm" data-unir="${ids(g)}">Es la misma, unir</button>`)).join('')}` : ''}
      </div>`;
    if (!el.open) el.showModal();
  }

  async function unir(ids) {
    const [queda, ...salen] = ids;
    for (const quitar of salen) {
      const r = await App.api.llamar('unir', { conservar: queda, quitar });
      App.datos.infracciones = App.datos.infracciones.filter(i => i.id !== quitar);
      App.reemplazar(r);
    }
    u.toast('Unidas. La copia quedó en la hoja REPETIDAS.', 'bien');
  }

  /* ── Importar ── */
  function importar() {
    el.innerHTML = `<header class="n-cab"><h2 id="c-titulo">Importar portales</h2><button class="icon-btn" data-a="cerrar" aria-label="Cerrar">✕</button></header>
      <div class="n-cuerpo"><p class="nota">Suma lo que consultó el programa de tu computadora. Las actas que ya están se actualizan y no se duplican. Tus estados, conductores, observaciones y PDF no cambian.</p>
      <label class="zona chica-alta"><input type="file" id="i-archivo" accept=".json,application/json"><b>Elegir demo_data.json</b><span>Está en la carpeta del relevamiento por patente, en web, data.</span></label>
      <div id="i-estado" role="status"></div></div>`;
    el.showModal();
  }

  const CAMPOS = ['dominio', 'jurisdiccion', 'numero_acta', 'causa', 'juzgado', 'fecha_infraccion', 'motivo', 'monto_total', 'monto_voluntario', 'fecha_vencimiento', 'url_pago', 'fuente', 'estado_interno', 'raw_payload', 'base'];
  async function subir(archivo) {
    const est = $('#i-estado'), LOTE = 500;
    let d;
    try { d = JSON.parse(await archivo.text()); } catch { d = null; }
    if (!Array.isArray(d?.infracciones) || !Array.isArray(d.camiones)) { est.innerHTML = '<p class="error">Ese archivo no es el del relevamiento por patente. Buscá web/data/demo_data.json.</p>'; return; }
    const total = d.infracciones.length, t = { nuevas: 0, actualizadas: 0, sin_cambios: 0, omitidas: 0 };
    const avance = n => { est.innerHTML = `<p>Subiendo ${n.toLocaleString('es-AR')} de ${total.toLocaleString('es-AR')} actas. No cierres esta ventana.</p><progress max="${total}" value="${n}"></progress>`; };
    ocupado = true; $('#i-archivo').disabled = true; avance(0);
    try {
      await App.api.llamar('importar', { camiones: d.camiones, portales: d.estado_portales || [] });
      for (let n = 0; n < total; n += LOTE) {
        const lote = d.infracciones.slice(n, n + LOTE).map(i => Object.fromEntries(CAMPOS.map(c => [c, i[c]])));
        const r = await App.api.llamar('importar', { infracciones: lote });
        for (const k in t) t[k] += r[k];
        avance(Math.min(total, n + LOTE));
      }
      const n = k => t[k].toLocaleString('es-AR');
      est.innerHTML = `<p class="lectura l-alta"><b>Listo.</b> ${n('nuevas')} nuevas, ${n('actualizadas')} ya estaban y se completaron, ${n('sin_cambios')} sin cambios${t.omitidas ? `, ${n('omitidas')} sin patente o número` : ''}.</p>`;
    } catch (e) {
      est.innerHTML = `<p class="error">Se cortó: ${esc(e.message)} Lo que ya subió quedó guardado. Volvé a elegir el archivo y sigue sin duplicar.</p>`;
      $('#i-archivo').disabled = false; $('#i-archivo').value = '';
    } finally { ocupado = false; App.recargar(); }
  }

  function iniciar() {
    $('#btn-repetidas').addEventListener('click', repetidas);
    $('#btn-importar').addEventListener('click', importar);
    el.addEventListener('cancel', e => { if (ocupado) e.preventDefault(); });
    el.addEventListener('change', e => { if (e.target.id === 'i-archivo' && e.target.files[0]) subir(e.target.files[0]); });
    el.addEventListener('click', async e => {
      const b = e.target.closest('button');
      if (!b || ocupado) return;
      if (b.dataset.a === 'cerrar') return el.close();
      const ids = (b.dataset.unir || b.dataset.distintas || '').split(',').filter(Boolean);
      if (!ids.length) return;
      ocupado = true; b.disabled = true; b.textContent = 'Guardando…';
      try {
        if (b.dataset.unir) await unir(ids);
        else for (const id of ids) App.reemplazar(await App.api.llamar('actualizar', { id, cambios: { revisada: 'SI' } }));
      } catch (err) { u.toast(err.message, 'mal'); }
      ocupado = false;
      repetidas();
    });
  }
  App.control = { iniciar, buscar, ocupado: () => ocupado };
})(window.App);

/* Arranque, sesión y sincronización con la planilla. */
(function (App) {
  const u = App.u, { $ } = u;
  App.datos = { infracciones: [], flota: [], choferes: [], portales: [] };
  let cargando = false, entro = false, cambios = 0, version = '';

  /* Aplica una fila devuelta por el servidor sin esperar al próximo refresco. */
  App.reemplazar = r => {
    cambios++;
    const l = App.datos.infracciones, n = l.findIndex(i => i.id === r.id);
    if (n < 0) l.push(r); else l[n] = { ...l[n], ...r, _b: '' };
    App.panel.render();
  };

  App.pedirClave = msg => {
    entro = false; version = '';
    $('#app').hidden = $('#acciones').hidden = true;
    $('#acceso').hidden = false;
    $('#acceso-error').textContent = msg || '';
    $('#clave').focus();
  };

  async function cargar(silencioso) {
    if (cargando || App.detalle.ocupado() || App.control.ocupado()) return;
    cargando = true;
    const v = cambios;
    if (!entro && App.api.clave.leer()) {
      App.panel.esqueleto();
      $('#acceso').hidden = true;
      $('#app').hidden = $('#acciones').hidden = false;
    }
    if (!silencioso) $('#sync').textContent = 'Cargando…';
    try {
      const d = await App.api.llamar('listar', { version });
      if (!d.sin_cambios && v === cambios) { // si hubo un guardado mientras tanto, esta copia ya es vieja
        version = d.version;
        App.datos = { flota: d.flota, choferes: d.choferes, portales: d.portales, carpeta: d.carpeta,
          infracciones: d.filas.map(f => Object.fromEntries(d.columnas.map((c, n) => [c, f[n]]))) };
      }
      const primera = !entro;
      entro = true;
      $('#acceso').hidden = true;
      $('#app').hidden = $('#acciones').hidden = false;
      if (primera || !d.sin_cambios) { App.panel.render(); App.detalle.refrescar(); }
      $('#sync').textContent = 'Actualizado ' + new Date().toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit' });
    } catch (e) {
      if (e.codigo === 'NO_AUTORIZADO') return;
      $('#sync').textContent = 'Sin conexión con la planilla';
      if (!entro) App.pedirClave(e.message);
      else if (!silencioso) u.toast(e.message, 'mal');
    } finally { cargando = false; }
  }
  App.recargar = () => cargar();

  /** Adjunta a su acta las facturas que se subieron a mano a la carpeta de Drive. */
  async function vincular() {
    try {
      const { vinculadas: n } = await App.api.llamar('vincular');
      if (!n) return;
      u.toast(n === 1 ? 'Se adjuntó 1 factura de Drive' : `Se adjuntaron ${n} facturas de Drive`, 'bien');
      await cargar(true);
    } catch (e) { console.warn('No se buscaron facturas en Drive:', e.message); } // el panel sirve igual
  }

  document.addEventListener('DOMContentLoaded', () => {
    App.panel.iniciar(); App.detalle.iniciar(); App.nueva.iniciar(); App.control.iniciar();
    $('#btn-nueva').addEventListener('click', App.nueva.abrir);
    $('#btn-actualizar').addEventListener('click', () => cargar().then(vincular));
    $('#form-acceso').addEventListener('submit', async e => {
      e.preventDefault();
      const b = $('#form-acceso button');
      App.api.clave.guardar($('#clave').value.trim());
      b.disabled = true; $('#acceso-error').textContent = '';
      await cargar();
      b.disabled = false;
      if (entro) $('#clave').value = '';
    });
    if (App.api.clave.leer()) cargar().then(() => { if (entro) vincular(); }); else App.pedirClave();
    const refrescar = () => { if (entro && !document.hidden) cargar(true); };
    setInterval(refrescar, Math.max(30, App.config.REFRESCO_SEG) * 1000);
    document.addEventListener('visibilitychange', refrescar);
  });
})(window.App);
