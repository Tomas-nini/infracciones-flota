/**
 * Infracciones de flota: API REST y utilidades.
 *
 * Script Properties:
 *   GEMINI_API_KEY   la cargás vos (Configuración del proyecto > Propiedades)
 *   ROOT_FOLDER_ID   la crea setupSpreadsheet si falta
 *   ACCESS_KEY       la crea setupSpreadsheet si falta (clave del panel web)
 *   SPREADSHEET_ID   la crea setupSpreadsheet
 *   MAESTRO_ID       la guarda el menú al traer flota y conductores
 *   GEMINI_FALLBACK  opcional: "no" desactiva el segundo modelo
 */

/* ───────────── API ───────────── */

/** GET solo informa que el servicio está activo. No devuelve datos. */
function doGet() {
  return json_({ ok: true, datos: { servicio: 'infracciones-flota', activo: true } });
}

/**
 * POST { clave, accion, datos }.
 * El frontend lo envía como text/plain: así el navegador no hace el preflight
 * OPTIONS, que Apps Script no puede responder.
 */
function doPost(e) {
  try {
    var pedido = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    var clave = prop_('ACCESS_KEY');
    if (!clave) throw error_('SIN_CONFIGURAR', 'Falta ejecutar setupSpreadsheet en Apps Script.');
    if (String(pedido.clave || '') !== clave) throw error_('NO_AUTORIZADO', 'Clave de acceso incorrecta.');

    var acciones = {
      listar: accionListar_,
      extraer: accionExtraer_,
      crear: accionCrear_,
      actualizar: accionActualizar_,
      adjuntarPdf: accionAdjuntarPdf_,
      sugerirConductor: accionSugerirConductor_,
      completar: accionCompletar_,
      importar: accionImportar_,
      unir: accionUnir_,
      vincular: accionVincular_
    };
    if (!Object.prototype.hasOwnProperty.call(acciones, pedido.accion)) {
      throw error_('ACCION_INVALIDA', 'Acción desconocida.');
    }
    return json_({ ok: true, datos: acciones[pedido.accion](pedido.datos || {}) });
  } catch (err) {
    if (!err.codigo) console.error(err.stack || err);
    return json_({
      ok: false,
      codigo: err.codigo || 'ERROR',
      error: err.message || 'Error inesperado',
      detalle: err.detalle || null
    });
  }
}

/**
 * Las filas viajan como listas de valores para que miles de actas pesen poco.
 * Si el panel ya tiene esta versión, no se vuelven a mandar.
 */
function accionListar_(d) {
  completarFilasManuales_();
  var filas = leer_('INFRACCIONES').filter(function (r) { return r.id; });
  var resto = {
    flota: leer_('FLOTA').filter(function (f) { return f.patente; }).map(sinFila_),
    // DNI y teléfono no salen de la planilla.
    choferes: leer_('CHOFERES').filter(function (c) { return c.nombre_completo; })
      .map(function (c) { return { nombre_completo: c.nombre_completo, estado: c.estado }; }),
    portales: leer_('PORTALES').filter(function (p) { return p.portal; }).map(sinFila_)
  };
  var raiz = prop_('ROOT_FOLDER_ID');
  resto.carpeta = raiz ? 'https://drive.google.com/drive/folders/' + raiz : '';
  var cols = HOJAS.INFRACCIONES;
  resto.columnas = cols;
  resto.filas = filas.map(function (r) { return cols.map(function (c) { return r[c]; }); });
  var version = Utilities.base64Encode(Utilities.computeDigest(
    Utilities.DigestAlgorithm.MD5, JSON.stringify(resto), Utilities.Charset.UTF_8));
  if (d.version === version) return { version: version, sin_cambios: true };
  resto.version = version;
  if (!('version' in d)) resto.infracciones = filas.map(publica_); // panel anterior, hasta que se recargue
  return resto;
}

function sinFila_(o) { delete o._fila; return o; }

/** Lee el PDF con IA. No graba nada: el usuario revisa antes. */
function accionExtraer_(d) {
  validarPdf_(d.pdf_base64);
  var x = extraerDePdf_(d.pdf_base64);
  var camion = buscar_(leer_('FLOTA'), 'patente', x.patente);
  x.interno = camion ? camion.interno : '';
  x.patente_en_flota = !!camion;

  var choferes = leer_('CHOFERES');
  var enActa = x.conductor ? buscarEnPadron_(x.conductor, choferes) : null;
  if (enActa) {
    x.conductor = enActa;
    x.conductor_confianza = 'alta';
  } else {
    if (x.conductor) {
      x.notas_extraccion = unir_(x.notas_extraccion,
        'El acta nombra a "' + x.conductor + '", que no figura en CHOFERES.');
    }
    var regla = conductorPorReglas_(x, leer_('ASIGNACIONES'), camion, choferes);
    x.conductor = regla ? regla.conductor : '';
    x.conductor_confianza = regla ? regla.confianza : '';
  }
  x.duplicado = duplicado_(leer_('INFRACCIONES'), x);
  return x;
}

function accionCrear_(d) {
  var r = d.infraccion || {};
  var fila = {
    id: /^INF-[A-Z0-9]{8,16}$/.test(r.id || '') ? r.id : nuevoId_(),
    patente: patente_(r.patente),
    interno: texto_(r.interno),
    conductor: texto_(r.conductor),
    conductor_confianza: r.conductor ? enLista_(r.conductor_confianza, CONFIANZAS, 'manual') : '',
    municipio: texto_(r.municipio),
    numero_acta: texto_(r.numero_acta),
    fecha_infraccion: fecha_(r.fecha_infraccion),
    hora_infraccion: hora_(r.hora_infraccion),
    lugar: texto_(r.lugar),
    motivo: texto_(r.motivo),
    fecha_vencimiento: fecha_(r.fecha_vencimiento),
    importe_voluntario: importeEscrito_(r.importe_voluntario),
    importe_total: importeEscrito_(r.importe_total),
    estado: enLista_(r.estado, ESTADOS, 'Pendiente'),
    pdf_url: '',
    pdf_drive_id: '',
    origen_carga: r.origen_carga === 'IA-PDF' ? 'IA-PDF' : 'Manual',
    observaciones: texto_(r.observaciones),
    fecha_carga: ahora_()
  };
  if (!fila.patente) throw error_('DATOS', 'La patente es obligatoria.');
  if (d.pdf_base64) validarPdf_(d.pdf_base64);

  return conBloqueo_(function () {
    var existentes = leer_('INFRACCIONES');
    // Un reintento del mismo pedido no genera otra fila.
    var previa = buscar_(existentes, 'id', fila.id);
    if (previa) return publica_(previa);

    var dup = duplicado_(existentes, fila);
    if (dup) throw error_('DUPLICADO', 'Ya hay una infracción con esa acta y patente.', dup);
    var camion = buscar_(leer_('FLOTA'), 'patente', fila.patente);
    if (camion) {
      fila.interno = fila.interno || camion.interno;
      fila.base = camion.base;
    }
    var archivo = null;
    if (d.pdf_base64) {
      archivo = guardarPdf_(fila, d.pdf_base64);
      fila.pdf_url = archivo.getUrl();
      fila.pdf_drive_id = archivo.getId();
    }
    try {
      agregar_('INFRACCIONES', fila);
    } catch (err) {
      if (archivo) archivo.setTrashed(true); // no dejar un PDF sin fila
      throw err;
    }
    return publica_(fila);
  });
}

function accionActualizar_(d) {
  var c = {};
  EDITABLES.forEach(function (k) {
    if (d.cambios && Object.prototype.hasOwnProperty.call(d.cambios, k)) c[k] = d.cambios[k];
  });
  if (!Object.keys(c).length) throw error_('DATOS', 'No hay cambios para guardar.');
  if ('estado' in c && ESTADOS.indexOf(c.estado) < 0) throw error_('DATOS', 'Estado inválido.');
  if ('fecha_vencimiento' in c) {
    var f = fecha_(c.fecha_vencimiento);
    if (c.fecha_vencimiento && !f) throw error_('DATOS', 'Fecha de vencimiento inválida.');
    c.fecha_vencimiento = f;
  }
  COL_IMPORTE.forEach(function (k) { if (k in c) c[k] = importeEscrito_(c[k]); });
  if ('conductor' in c) {
    c.conductor = texto_(c.conductor);
    c.conductor_confianza = c.conductor ? enLista_(c.conductor_confianza, CONFIANZAS, 'manual') : '';
  } else {
    delete c.conductor_confianza;
  }
  if ('observaciones' in c) c.observaciones = texto_(c.observaciones);

  return conBloqueo_(function () {
    var antes = buscar_(leer_('INFRACCIONES'), 'id', d.id);
    if (!antes) throw error_('NO_EXISTE', 'Esa infracción ya no está en la planilla.');
    actualizar_('INFRACCIONES', d.id, c);
    if ('fecha_vencimiento' in c) moverPdf_(antes, c.fecha_vencimiento);
    return publica_(buscar_(leer_('INFRACCIONES'), 'id', d.id));
  });
}

/**
 * Agrega el PDF a una infracción que ya estaba y completa lo que le falte.
 * nombre: cómo se llama el archivo en Drive; si no viene, se arma con los datos del acta.
 * reemplazar: si el acta ya tenía un PDF, el anterior va a la papelera de Drive.
 */
function accionAdjuntarPdf_(d) {
  validarPdf_(d.pdf_base64);
  return conBloqueo_(function () {
    var fila = buscar_(leer_('INFRACCIONES'), 'id', d.id);
    if (!fila) throw error_('NO_EXISTE', 'Esa infracción ya no está en la planilla.');
    var anterior = fila.pdf_drive_id;
    if (anterior && !d.reemplazar) throw error_('DATOS', 'Esa infracción ya tiene un PDF.');
    var cambios = faltantes_(fila, d.datos || {});
    Object.keys(cambios).forEach(function (c) { fila[c] = cambios[c]; });
    var archivo = guardarPdf_(fila, d.pdf_base64, d.nombre);
    cambios.pdf_url = archivo.getUrl();
    cambios.pdf_drive_id = archivo.getId();
    try {
      actualizar_('INFRACCIONES', fila.id, cambios);
    } catch (err) {
      archivo.setTrashed(true);
      throw err;
    }
    if (anterior) aPapelera_(anterior);
    return publica_(buscar_(leer_('INFRACCIONES'), 'id', d.id));
  });
}

/**
 * Marca como completas las actas que ya se enviaron a pagar: { actas: [datos leídos del PDF] }.
 * La que no está se agrega. Los importes del PDF mandan, porque son los de la boleta que se pagó.
 * Devuelve, en el mismo orden, el id de cada una y si ya tiene su PDF.
 */
function accionCompletar_(d) {
  var actas = d.actas || [];
  if (actas.length > MAX_LOTE) throw error_('DATOS', 'Enviá hasta ' + MAX_LOTE + ' actas por lote.');
  return conBloqueo_(function () {
    var indice = {}, flota = {}, agregar = [], cambiar = {};
    leer_('FLOTA').forEach(function (f) { flota[f.patente] = f; });
    leer_('INFRACCIONES').forEach(function (f) { if (f.id) indexar_(indice, f); });
    var res = actas.map(function (a) {
      var x = { patente: patente_(a.patente), numero_acta: texto_(a.numero_acta), municipio: texto_(a.municipio), causa: '' };
      if (!patenteValida_(x.patente) || !x.numero_acta) return { error: 'Falta la patente o el número de acta.' };
      var f = enIndice_(indice, x), nueva = !f;
      if (nueva) {
        var camion = flota[x.patente] || {};
        f = {};
        HOJAS.INFRACCIONES.forEach(function (c) { f[c] = ''; });
        f.id = nuevoId_(); f.patente = x.patente; f.numero_acta = x.numero_acta; f.municipio = x.municipio;
        f.interno = camion.interno || ''; f.base = camion.base || '';
        f.estado = 'Pendiente'; f.origen_carga = 'PDF'; f.fecha_carga = ahora_();
      }
      var c = faltantes_(f, a), vol = importe_(a.importe_voluntario), tot = importe_(a.importe_total);
      if (CERRADOS.indexOf(f.estado) < 0) {
        c.estado = 'Completa';
        if (vol !== '' && vol !== f.importe_voluntario) c.importe_voluntario = vol;
        if (tot !== '' && tot !== f.importe_total) c.importe_total = tot;
      }
      if (c.fecha_vencimiento) moverPdf_(f, c.fecha_vencimiento);
      Object.keys(c).forEach(function (k) { f[k] = c[k]; });
      if (nueva) { agregar.push(f); indexar_(indice, f); }
      else if (f._fila && Object.keys(c).length) {
        var previo = cambiar[f._fila];
        cambiar[f._fila] = { fila: f, cambios: previo ? Object.assign(previo.cambios, c) : c };
      }
      return { id: f.id, nueva: nueva, estado: f.estado, tiene_pdf: !!f.pdf_drive_id };
    });
    escribir_('INFRACCIONES', Object.keys(cambiar).map(function (k) { return cambiar[k]; }));
    anexar_('INFRACCIONES', agregar);
    return res;
  });
}

/** Datos del acta leída que la fila todavía no tiene. */
function faltantes_(fila, x) {
  var leido = {
    conductor: texto_(x.conductor), municipio: texto_(x.municipio),
    fecha_infraccion: fecha_(x.fecha_infraccion), hora_infraccion: hora_(x.hora_infraccion),
    lugar: texto_(x.lugar), motivo: texto_(x.motivo), fecha_vencimiento: fecha_(x.fecha_vencimiento),
    observaciones: texto_(x.observaciones)
  };
  // Los importes se completan solo si no había ninguno: no se mezclan dos fuentes.
  if (fila.importe_voluntario === '' && fila.importe_total === '') {
    leido.importe_voluntario = importe_(x.importe_voluntario);
    leido.importe_total = importe_(x.importe_total);
  }
  var c = {};
  Object.keys(leido).forEach(function (k) { if (fila[k] === '' && leido[k] !== '') c[k] = leido[k]; });
  if (c.conductor) c.conductor_confianza = enLista_(x.conductor_confianza, CONFIANZAS, 'manual');
  return c;
}

function accionSugerirConductor_(d) {
  var inf = buscar_(leer_('INFRACCIONES'), 'id', d.id);
  if (!inf) throw error_('NO_EXISTE', 'Esa infracción ya no está en la planilla.');
  var r = sugerirConductores_([inf]);
  if (r.error && !r.sugerencias[inf.id]) throw error_('IA', r.error);
  return r.sugerencias[inf.id] || {
    conductor: '', confianza: '',
    motivo: 'No hay datos suficientes. Cargá una asignación, un conductor habitual o una observación.'
  };
}

/* ───────────── Utilidades ───────────── */

function patente_(v) { return String(v || '').toUpperCase().replace(/[^A-Z0-9]/g, ''); }

function patenteValida_(p) { return /^([A-Z]{3}\d{3}|[A-Z]{2}\d{3}[A-Z]{2})$/.test(p); }

/** Devuelve YYYY-MM-DD o ''. Interpreta DD/MM/YYYY. */
function fecha_(v) {
  if (v instanceof Date) return isNaN(v) ? '' : Utilities.formatDate(v, ZONA, 'yyyy-MM-dd');
  var s = String(v || '').trim(), a, m, d, x;
  if ((x = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/))) { a = +x[1]; m = +x[2]; d = +x[3]; }
  else if ((x = s.match(/^(\d{1,2})[\/.\-](\d{1,2})[\/.\-](\d{4}|\d{2})$/))) {
    d = +x[1]; m = +x[2]; a = +x[3]; if (a < 100) a += 2000;
  } else return '';
  var f = new Date(Date.UTC(a, m - 1, d));
  if (f.getUTCMonth() !== m - 1 || f.getUTCDate() !== d) return '';
  return a + '-' + ('0' + m).slice(-2) + '-' + ('0' + d).slice(-2);
}

function hora_(v) {
  if (v instanceof Date) return isNaN(v) ? '' : Utilities.formatDate(v, ZONA, 'HH:mm');
  var x = String(v || '').match(/(\d{1,2})[:.](\d{2})/);
  return x && +x[1] < 24 && +x[2] < 60 ? ('0' + x[1]).slice(-2) + ':' + x[2] : '';
}

/** Número o ''. Entiende 45.000, 45.000,50 y 45000.50. */
function importe_(v) {
  if (typeof v === 'number') return isFinite(v) && v >= 0 ? v : '';
  var s = String(v === null || v === undefined ? '' : v).replace(/[^\d.,]/g, '');
  if (!s) return '';
  if (s.indexOf(',') >= 0) s = s.replace(/\./g, '').replace(',', '.');
  else if (/^\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, '');
  var n = Number(s);
  return isFinite(n) ? n : '';
}

/** Para lo que escribe una persona: vacío borra el importe; un texto que no es un número se rechaza. */
function importeEscrito_(v) {
  var n = importe_(v), s = String(v === null || v === undefined ? '' : v).replace(/[$\s]/g, '');
  if (s && (n === '' || !/^[\d.,]+$/.test(s))) throw error_('DATOS', 'El importe tiene que ser un número.');
  return n;
}

function texto_(v) { return String(v === null || v === undefined ? '' : v).trim().slice(0, 2000); }
function enLista_(v, lista, defecto) { return lista.indexOf(v) >= 0 ? v : defecto; }
function unir_(a, b) { return [a, b].filter(String).join(' '); }
function ahora_() { return Utilities.formatDate(new Date(), ZONA, 'yyyy-MM-dd HH:mm'); }
function nuevoId_() { return 'INF-' + Utilities.getUuid().replace(/-/g, '').slice(0, 12).toUpperCase(); }
function prop_(k) { return PropertiesService.getScriptProperties().getProperty(k); }

function paraArchivo_(v) {
  return sinTildes_(v).toUpperCase().replace(/[^A-Z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60);
}
function sinTildes_(v) { return String(v || '').normalize('NFD').replace(/[\u0300-\u036f]/g, ''); }

function buscar_(filas, campo, valor) {
  if (!valor) return null;
  for (var i = 0; i < filas.length; i++) if (filas[i][campo] === valor) return filas[i];
  return null;
}

function publica_(r) {
  var o = {};
  HOJAS.INFRACCIONES.forEach(function (c) { o[c] = r[c]; });
  return o;
}

function conBloqueo_(fn) {
  var l = LockService.getScriptLock();
  if (!l.tryLock(20000)) throw error_('OCUPADO', 'La planilla está ocupada. Probá de nuevo en unos segundos.');
  try { return fn(); } finally { l.releaseLock(); }
}

function error_(codigo, mensaje, detalle) {
  var e = new Error(mensaje);
  e.codigo = codigo;
  e.detalle = detalle;
  return e;
}

function json_(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}
