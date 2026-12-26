/** Importación desde los portales oficiales (programa flota-multas) y control de actas repetidas. */

var MAX_LOTE = 600;

/**
 * Recibe lo que genera flota-multas, en lotes: { infracciones, camiones, portales }.
 * Se puede repetir: una acta que ya está se actualiza, nunca se duplica.
 */
function accionImportar_(d) {
  var actas = d.infracciones || [];
  if (actas.length > MAX_LOTE) throw error_('DATOS', 'Enviá hasta ' + MAX_LOTE + ' actas por lote.');
  return conBloqueo_(function () {
    if (d.camiones) importarFlota_(d.camiones);
    if (d.portales) importarPortales_(d.portales);
    return importarActas_(actas);
  });
}

function importarFlota_(camiones) {
  fusionar_('FLOTA', camiones.map(function (c) {
    return {
      patente: patente_(c.dominio), base: texto_(c.base), tipo_unidad: texto_(c.tipo_unidad),
      portales_leidos: (c.portales_leidos || []).join(', '), ultima_consulta: texto_(c.ultima_consulta), activo: 'SI'
    };
  }), function (f) { return f.patente; }, ['base', 'tipo_unidad', 'portales_leidos', 'ultima_consulta']);
}

function importarPortales_(portales) {
  fusionar_('PORTALES', portales.map(function (p) {
    return {
      portal: texto_(p.portal), nombre: texto_(p.portal_nombre), estado: texto_(p.estado),
      detalle: texto_(p.cobertura), url: enlace_(p.url_portal), unidades_leidas: texto_(p.unidades_leidas),
      unidades_padron: texto_(p.unidades_padron), fecha: texto_(p.fecha)
    };
  }), function (p) { return p.portal; }, HOJAS.PORTALES);
}

function importarActas_(actas) {
  var res = { nuevas: 0, actualizadas: 0, sin_cambios: 0, omitidas: 0 };
  if (!actas.length) return res;
  var indice = {}, flota = {}, agregar = [], cambiar = {};
  leer_('FLOTA').forEach(function (f) { flota[f.patente] = f; });
  leer_('INFRACCIONES').forEach(function (f) { if (f.id) indexar_(indice, f); });

  actas.forEach(function (a) {
    var x = desdePortal_(a);
    if (!x.patente || !x.numero_acta) { res.omitidas++; return; }
    var f = enIndice_(indice, x);
    if (!f) {
      var camion = flota[x.patente] || {};
      x.id = nuevoId_();
      x.interno = camion.interno || '';
      x.base = x.base || camion.base || '';
      x.estado = { en_descargo: 'Descargo', pagada: 'Pagada' }[a.estado_interno] || 'Pendiente';
      x.origen_carga = 'Portal';
      x.fecha_carga = ahora_();
      agregar.push(x);
      indexar_(indice, x);
      res.nuevas++;
      return;
    }
    var c = cambiosDePortal_(f, x);
    if (!Object.keys(c).length) { res.sin_cambios++; return; }
    if (c.fecha_vencimiento) moverPdf_(f, c.fecha_vencimiento);
    Object.keys(c).forEach(function (k) { f[k] = c[k]; });
    if (f._fila) cambiar[f._fila] = { fila: f, cambios: c };
    res.actualizadas++;
  });
  escribir_('INFRACCIONES', Object.keys(cambiar).map(function (k) { return cambiar[k]; }));
  anexar_('INFRACCIONES', agregar);
  return res;
}

/** Pasa una acta de flota-multas a las columnas de INFRACCIONES. */
function desdePortal_(a) {
  var extra = a.raw_payload || {}, esPba = a.fuente === 'pba';
  var cuando = String(a.fecha_infraccion || ''), hora = hora_(cuando.slice(11));
  var notas = [
    esPba && fecha_(cuando) ? 'Generada en el portal el ' + fecha_(cuando).split('-').reverse().join('/') + '.' : '',
    extra.total_estimado ? 'El total es estimado: el portal muestra solo el importe con descuento.' : '',
    extra.importe_a_confirmar ? 'Importe a confirmar: puede ser el valor con descuento ya vencido.' : '',
    extra.requiere_controlador ? 'La resuelve un controlador.' : ''
  ];
  return {
    patente: patente_(a.dominio), municipio: texto_(a.jurisdiccion), numero_acta: texto_(a.numero_acta),
    // Provincia informa cuándo se generó el acta, no cuándo fue la infracción.
    fecha_infraccion: esPba ? '' : fecha_(cuando), hora_infraccion: esPba || hora === '00:00' ? '' : hora,
    lugar: texto_(extra.lugar), motivo: texto_(a.motivo), fecha_vencimiento: fecha_(a.fecha_vencimiento),
    importe_voluntario: importe_(a.monto_voluntario) || '', importe_total: importe_(a.monto_total) || '',
    base: texto_(a.base), causa: a.causa === a.numero_acta ? '' : texto_(a.causa), juzgado: texto_(a.juzgado),
    fuente: texto_(a.fuente), url_pago: enlace_(a.url_pago), nota_portal: notas.filter(String).join(' '),
    conductor: '', conductor_confianza: '', pdf_url: '', pdf_drive_id: '', observaciones: '', revisada: ''
  };
}

/**
 * Importe y vencimiento: manda el portal. Estado, conductor, observaciones y PDF no se tocan.
 * Una infracción completa, pagada o anulada conserva los importes con los que se cerró.
 */
function cambiosDePortal_(f, x) {
  var c = {}, cerrada = CERRADOS.indexOf(f.estado) >= 0;
  function pone(k, v) { if (String(f[k]) !== String(v)) c[k] = v; }
  ['municipio', 'fecha_infraccion', 'hora_infraccion', 'lugar', 'motivo'].forEach(function (k) {
    if (!f[k] && x[k]) pone(k, x[k]);
  });
  ['base', 'causa', 'juzgado', 'fuente', 'url_pago', 'nota_portal'].forEach(function (k) { if (x[k]) pone(k, x[k]); });
  if (cerrada) return c;
  if (x.fecha_vencimiento) pone('fecha_vencimiento', x.fecha_vencimiento);
  if (x.importe_voluntario !== '' || x.importe_total !== '') {
    pone('importe_voluntario', x.importe_voluntario);
    pone('importe_total', x.importe_total);
  }
  return c;
}

function enlace_(v) { return /^https:\/\//.test(v || '') ? texto_(v) : ''; }

/* ───────────── Actas repetidas ───────────── */

/**
 * Número de acta sin importar cómo esté escrito. Provincia agrega "-00" al final en
 * algunos documentos: 02-076-00460840-3 y 02-076-00460840-3-00 son la misma.
 * El panel usa la misma regla (app.js, claveActa).
 */
function claveActa_(v) {
  var s = String(v || '').toUpperCase().trim();
  if (/^\d{2,3}\D+\d{3}\D+\d{6,9}\D+\d\D+00$/.test(s)) s = s.replace(/\D+00$/, '');
  s = s.replace(/[^A-Z0-9]/g, '');
  if (/^0\d{13}00$/.test(s)) s = s.slice(0, -2);
  return s.replace(/^0+/, '');
}

function claveMunicipio_(v) {
  return sinTildes_(v).toLowerCase().replace(/\(.*?\)/g, ' ')
    .replace(/\b(municipalidad|municipio|comuna|provincia|de|del|la|el)\b/g, ' ').replace(/[^a-z0-9]/g, '');
}

/** La Plata usa un número corto y pone el completo en la causa: valen los dos. */
function clavesDe_(f) {
  var a = claveActa_(f.numero_acta), c = claveActa_(f.causa);
  return [a, c.length >= 7 && c !== a ? c : ''].filter(String);
}

/** Un número corto puede repetirse entre municipios: ahí también tiene que coincidir el lugar. */
function mismaActa_(a, b) {
  if (!a.patente || a.patente !== b.patente) return false;
  var de = clavesDe_(b), iguales = clavesDe_(a).filter(function (k) { return de.indexOf(k) >= 0; });
  if (!iguales.length) return false;
  if (iguales.some(function (k) { return k.length >= 7; })) return true;
  var m = claveMunicipio_(a.municipio), n = claveMunicipio_(b.municipio);
  return !m || !n || m.indexOf(n) >= 0 || n.indexOf(m) >= 0;
}

function indexar_(indice, f) {
  clavesDe_(f).forEach(function (k) { (indice[k + '|' + f.patente] = indice[k + '|' + f.patente] || []).push(f); });
}
function enIndice_(indice, x) {
  var halladas = [];
  clavesDe_(x).forEach(function (k) { halladas = halladas.concat(indice[k + '|' + x.patente] || []); });
  return halladas.filter(function (f) { return mismaActa_(f, x); })[0];
}

function duplicado_(filas, x) {
  var f = filas.filter(function (r) { return r.id && mismaActa_(r, x); })[0];
  return f ? { id: f.id, numero_acta: f.numero_acta, patente: f.patente, estado: f.estado, fecha_carga: f.fecha_carga } : null;
}

/** Une dos filas de la misma acta. La que sale queda copiada en la hoja REPETIDAS. */
function accionUnir_(d) {
  return conBloqueo_(function () {
    var filas = leer_('INFRACCIONES');
    var queda = buscar_(filas, 'id', d.conservar), sale = buscar_(filas, 'id', d.quitar);
    if (!queda || !sale || queda === sale) throw error_('NO_EXISTE', 'Alguna de las dos ya no está en la planilla.');
    var c = {};
    HOJAS.INFRACCIONES.forEach(function (k) {
      if (k !== 'id' && k !== 'revisada' && queda[k] === '' && sale[k] !== '') c[k] = sale[k];
    });
    var cierra = CERRADOS.indexOf(sale.estado) >= 0 && CERRADOS.indexOf(queda.estado) < 0;
    if (cierra || (queda.estado === 'Pendiente' && sale.estado !== 'Pendiente')) c.estado = sale.estado;
    // Una completa, pagada o anulada no vuelve a la deuda, y conserva el importe y el vencimiento con los que se cerró.
    if (cierra && (sale.importe_voluntario !== '' || sale.importe_total !== '')) {
      COL_IMPORTE.forEach(function (k) { c[k] = sale[k]; });
    }
    if (cierra && sale.fecha_vencimiento) c.fecha_vencimiento = sale.fecha_vencimiento;
    if (sale.observaciones && queda.observaciones && queda.observaciones.indexOf(sale.observaciones) < 0) {
      c.observaciones = queda.observaciones + ' ' + sale.observaciones;
    }
    var copia = publica_(sale);
    copia.unida_a = queda.id;
    copia.fecha_union = ahora_();
    agregar_('REPETIDAS', copia);
    if (Object.keys(c).length) actualizar_('INFRACCIONES', queda.id, c);
    if (c.fecha_vencimiento) moverPdf_(queda, c.fecha_vencimiento);
    hoja_('INFRACCIONES').deleteRow(sale._fila);
    SpreadsheetApp.flush();
    return publica_(buscar_(leer_('INFRACCIONES'), 'id', queda.id));
  });
}
