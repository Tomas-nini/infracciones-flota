/** Google Sheets: estructura, preparación, lectura y escritura. */

var HOJAS = {
  INFRACCIONES: ['id', 'patente', 'interno', 'conductor', 'conductor_confianza', 'municipio',
    'numero_acta', 'fecha_infraccion', 'hora_infraccion', 'lugar', 'motivo', 'fecha_vencimiento',
    'importe_voluntario', 'importe_total', 'estado', 'pdf_url', 'pdf_drive_id', 'origen_carga',
    'observaciones', 'fecha_carga', 'base', 'causa', 'juzgado', 'fuente', 'url_pago', 'nota_portal', 'revisada'],
  FLOTA: ['patente', 'interno', 'modelo', 'conductor_habitual', 'activo', 'base', 'tipo_unidad',
    'portales_leidos', 'ultima_consulta'],
  CHOFERES: ['nombre_completo', 'dni', 'alias_o_apodos', 'telefono', 'estado'],
  ASIGNACIONES: ['fecha_desde', 'fecha_hasta', 'patente', 'conductor', 'notas'],
  PORTALES: ['portal', 'nombre', 'estado', 'detalle', 'url', 'unidades_leidas', 'unidades_padron', 'fecha']
};
// Las repetidas que se unen se guardan acá antes de sacarlas de INFRACCIONES.
HOJAS.REPETIDAS = ['unida_a', 'fecha_union'].concat(HOJAS.INFRACCIONES);
// Completa: ya se envió a pagar. Un relevamiento nuevo no la reabre aunque el portal la siga mostrando.
var ESTADOS = ['Pendiente', 'En gestión', 'Descargo', 'Completa', 'Pagada', 'Anulada'];
var CERRADOS = ['Completa', 'Pagada', 'Anulada'];
var CONFIANZAS = ['alta', 'media', 'baja', 'manual'];
var COL_FECHA = ['fecha_infraccion', 'fecha_vencimiento', 'fecha_desde', 'fecha_hasta'];
var COL_IMPORTE = ['importe_voluntario', 'importe_total'];
var EDITABLES = ['estado', 'conductor', 'conductor_confianza', 'observaciones',
  'fecha_vencimiento', 'importe_voluntario', 'importe_total', 'revisada'];
var ZONA = 'America/Argentina/Buenos_Aires';

/** Ejecutar una vez. Se puede repetir: nunca borra datos. */
function setupSpreadsheet() {
  var libro = SpreadsheetApp.getActiveSpreadsheet();
  if (!libro) throw new Error('Abrí Apps Script desde la planilla (Extensiones > Apps Script).');
  libro.setSpreadsheetTimeZone(ZONA);

  Object.keys(HOJAS).forEach(function (nombre) {
    var cols = HOJAS[nombre];
    var h = libro.getSheetByName(nombre) || libro.insertSheet(nombre);
    if (h.getMaxColumns() < cols.length) h.insertColumnsAfter(h.getMaxColumns(), cols.length - h.getMaxColumns());
    if (h.getLastRow() === 0) h.getRange(1, 1, 1, cols.length).setValues([cols]);
    else agregarColumnas_(h, cols);
    var cab = encabezados_(h, nombre); // corta si hay una hoja previa con otras columnas
    h.setFrozenRows(1);
    h.getRange(1, 1, 1, cab.length).setFontWeight('bold').setBackground('#F5F5F7').setFontColor('#1D1D1F');
    var filas = h.getMaxRows() - 1;
    cab.forEach(function (c, i) {
      if (cols.indexOf(c) >= 0) h.getRange(2, i + 1, filas).setNumberFormat(formato_(c));
    });
  });

  // Listas desplegables. Nombres y patentes avisan pero no bloquean.
  lista_('INFRACCIONES', 'estado', ESTADOS);
  lista_('INFRACCIONES', 'conductor_confianza', CONFIANZAS);
  lista_('INFRACCIONES', 'origen_carga', ['IA-PDF', 'PDF', 'Manual', 'Portal']);
  lista_('INFRACCIONES', 'revisada', ['SI']);
  lista_('FLOTA', 'activo', ['SI', 'NO']);
  lista_('CHOFERES', 'estado', ['Activo', 'Inactivo']);
  listaDesde_('INFRACCIONES', 'conductor', 'CHOFERES', 'nombre_completo');
  listaDesde_('INFRACCIONES', 'patente', 'FLOTA', 'patente');
  listaDesde_('FLOTA', 'conductor_habitual', 'CHOFERES', 'nombre_completo');
  listaDesde_('ASIGNACIONES', 'conductor', 'CHOFERES', 'nombre_completo');
  listaDesde_('ASIGNACIONES', 'patente', 'FLOTA', 'patente');

  var props = PropertiesService.getScriptProperties();
  props.setProperty('SPREADSHEET_ID', libro.getId());
  if (!props.getProperty('ROOT_FOLDER_ID')) {
    props.setProperty('ROOT_FOLDER_ID', DriveApp.createFolder('Infracciones - Flota').getId());
  }
  if (!props.getProperty('ACCESS_KEY')) props.setProperty('ACCESS_KEY', nuevaClave_());
  libro.toast('Planilla lista. La clave del panel está en 🚛 Flota IA > Ver clave de acceso.', 'Infracciones', 10);
}

/** Suma al final las columnas de una versión nueva, solo si la hoja ya es de este sistema. */
function agregarColumnas_(h, cols) {
  var ultima = h.getLastColumn();
  var cab = h.getRange(1, 1, 1, ultima).getValues()[0].map(function (v) { return String(v).trim(); });
  var faltan = cols.filter(function (c) { return cab.indexOf(c) < 0; });
  if (!faltan.length || cab.indexOf(cols[0]) < 0) return;
  var sobran = ultima + faltan.length - h.getMaxColumns();
  if (sobran > 0) h.insertColumnsAfter(h.getMaxColumns(), sobran);
  h.getRange(1, ultima + 1, 1, faltan.length).setValues([faltan]);
}

function columna_(h, nombre, col) {
  return h.getRange(2, encabezados_(h, nombre).indexOf(col) + 1, h.getMaxRows() - 1);
}
function lista_(nombre, col, valores) {
  columna_(hoja_(nombre), nombre, col).setDataValidation(
    SpreadsheetApp.newDataValidation().requireValueInList(valores, true).setAllowInvalid(false).build());
}
function listaDesde_(nombre, col, origen, colOrigen) {
  columna_(hoja_(nombre), nombre, col).setDataValidation(
    SpreadsheetApp.newDataValidation()
      .requireValueInRange(columna_(hoja_(origen), origen, colOrigen), true).setAllowInvalid(true).build());
}
function nuevaClave_() { return Utilities.getUuid().replace(/-/g, '').slice(0, 20); }

function libro_() {
  var activo = SpreadsheetApp.getActiveSpreadsheet();
  return activo || SpreadsheetApp.openById(prop_('SPREADSHEET_ID'));
}

function hoja_(nombre) {
  var h = libro_().getSheetByName(nombre);
  if (!h) throw error_('SIN_CONFIGURAR', 'Falta la hoja ' + nombre + '. Ejecutá setupSpreadsheet.');
  return h;
}

/** Encabezados reales de la hoja: se pueden reordenar columnas sin romper nada. */
function encabezados_(h, nombre) {
  var cab = h.getRange(1, 1, 1, Math.max(1, h.getLastColumn())).getValues()[0].map(function (v) {
    return String(v).trim();
  });
  var faltan = HOJAS[nombre].filter(function (c) { return cab.indexOf(c) < 0; });
  if (faltan.length) {
    throw error_('SIN_CONFIGURAR', 'En la hoja ' + nombre + ' faltan las columnas: ' + faltan.join(', '));
  }
  return cab;
}

function leer_(nombre) {
  var h = hoja_(nombre);
  var cab = encabezados_(h, nombre);
  var n = h.getLastRow() - 1;
  if (n < 1) return [];
  return h.getRange(2, 1, n, cab.length).getValues().map(function (valores, i) {
    var o = { _fila: i + 2 };
    cab.forEach(function (c, j) {
      if (HOJAS[nombre].indexOf(c) >= 0) o[c] = deCelda_(c, valores[j]);
    });
    return o;
  });
}

function deCelda_(col, v) {
  if (COL_IMPORTE.indexOf(col) >= 0) return importe_(v);
  if (COL_FECHA.indexOf(col) >= 0) return fecha_(v);
  if (col === 'hora_infraccion') return hora_(v);
  if (col === 'patente') return patente_(v);
  if (v instanceof Date) return Utilities.formatDate(v, ZONA, 'yyyy-MM-dd HH:mm');
  return String(v === null || v === undefined ? '' : v).replace(/^'(?=[=+])/, '').trim();
}

/** Un texto que empieza con = o + no debe ejecutarse como fórmula. */
function aCelda_(v) {
  if (v === null || v === undefined) return '';
  return typeof v === 'string' && /^[=+]/.test(v) ? "'" + v : v;
}

function formato_(col) {
  return COL_IMPORTE.indexOf(col) >= 0 ? '#,##0.00' : '@';
}

function agregar_(nombre, o) { anexar_(nombre, [o]); }

function anexar_(nombre, filas) {
  if (!filas.length) return;
  var h = hoja_(nombre), cab = encabezados_(h, nombre);
  var desde = h.getLastRow() + 1, faltan = desde + filas.length - 1 - h.getMaxRows();
  if (faltan > 0) h.insertRowsAfter(h.getMaxRows(), Math.max(faltan, 50));
  var r = h.getRange(desde, 1, filas.length, cab.length);
  r.setNumberFormats(filas.map(function () { return cab.map(formato_); }));
  r.setValues(filas.map(function (o) { return cab.map(function (c) { return aCelda_(o[c]); }); }));
  SpreadsheetApp.flush();
}

/**
 * Escribe cambios en muchas filas con pocas llamadas: [{ fila: registro leído, cambios: {} }].
 * Junta filas vecinas y no toca columnas que no son del sistema.
 */
function escribir_(nombre, lista) {
  if (!lista.length) return;
  var h = hoja_(nombre), cab = encabezados_(h, nombre);
  var tramos = [];
  cab.forEach(function (c, i) {
    if (HOJAS[nombre].indexOf(c) < 0) return;
    var t = tramos[tramos.length - 1];
    if (t && t.desde + t.cols.length === i) t.cols.push(c); else tramos.push({ desde: i, cols: [c] });
  });
  lista.sort(function (a, b) { return a.fila._fila - b.fila._fila; });
  var grupos = [];
  lista.forEach(function (x) {
    var o = {};
    HOJAS[nombre].forEach(function (c) { o[c] = c in x.cambios ? x.cambios[c] : x.fila[c]; });
    var g = grupos[grupos.length - 1];
    if (g && g.desde + g.filas.length === x.fila._fila) g.filas.push(o); else grupos.push({ desde: x.fila._fila, filas: [o] });
  });
  grupos.forEach(function (g) {
    tramos.forEach(function (t) {
      var r = h.getRange(g.desde, t.desde + 1, g.filas.length, t.cols.length);
      r.setNumberFormats(g.filas.map(function () { return t.cols.map(formato_); }));
      r.setValues(g.filas.map(function (o) { return t.cols.map(function (c) { return aCelda_(o[c]); }); }));
    });
  });
  SpreadsheetApp.flush();
}

/** Busca por id en el momento de escribir: la hoja pudo haberse reordenado. */
function actualizar_(nombre, id, cambios) {
  if (!id) return false;
  var fila = buscar_(leer_(nombre), 'id', id);
  if (!fila) return false;
  var h = hoja_(nombre);
  var cab = encabezados_(h, nombre);
  Object.keys(cambios).forEach(function (c) {
    h.getRange(fila._fila, cab.indexOf(c) + 1).setNumberFormat(formato_(c)).setValue(aCelda_(cambios[c]));
  });
  SpreadsheetApp.flush();
  return true;
}

/** Da id y valores por defecto a filas escritas a mano en la planilla. */
function completarFilasManuales_() {
  var hay = leer_('INFRACCIONES').some(function (r) { return r.patente && !r.id; });
  if (!hay) return;
  conBloqueo_(function () {
    var h = hoja_('INFRACCIONES');
    var cab = encabezados_(h, 'INFRACCIONES');
    leer_('INFRACCIONES').forEach(function (r) {
      if (!r.patente || r.id) return;
      var pone = { id: nuevoId_() };
      if (!r.estado) pone.estado = 'Pendiente';
      if (!r.origen_carga) pone.origen_carga = 'Manual';
      if (!r.fecha_carga) pone.fecha_carga = ahora_();
      Object.keys(pone).forEach(function (c) {
        h.getRange(r._fila, cab.indexOf(c) + 1).setNumberFormat('@').setValue(pone[c]);
      });
    });
    SpreadsheetApp.flush();
  });
}

/** Lee el Maestro por el nombre de sus columnas (fila 2). */
function leerMaestro_(maestro) {
  function tabla(nombre, columnas) {
    var h = maestro.getSheetByName(nombre);
    if (!h) throw error_('MAESTRO', 'El Maestro no tiene la hoja "' + nombre + '".');
    var v = h.getDataRange().getDisplayValues();
    var cab = (v[1] || []).map(function (t) { return String(t).replace(/\s+/g, ' ').trim(); });
    var pos = columnas.map(function (c) {
      var n = cab.indexOf(c);
      if (n < 0) throw error_('MAESTRO', 'En "' + nombre + '" falta la columna "' + c + '".');
      return n;
    });
    return v.slice(2).map(function (f) { return pos.map(function (n) { return String(f[n]).trim(); }); });
  }

  var flota = [], grupo = '';
  tabla('Fichas Pólizas', ['Dominio', 'Vehículo', 'Modelo']).forEach(function (f) {
    var p = patente_(f[0]);
    if (!p && f[1]) grupo = f[1]; // renglón que titula un grupo, como "Fletes BLANCO"
    if (!patenteValida_(p)) return;
    flota.push({ patente: p, modelo: [f[1], f[2]].filter(String).join(' ') || grupo, activo: 'SI' });
  });

  // El rol está en una columna sin título: se busca por contenido.
  var h = maestro.getSheetByName('Conductores y Acompañantes');
  if (!h) throw error_('MAESTRO', 'El Maestro no tiene la hoja "Conductores y Acompañantes".');
  var roles = h.getDataRange().getDisplayValues().slice(2).map(function (f) {
    return f.some(function (c) { return String(c).trim().toLowerCase() === 'conductor'; });
  });
  var choferes = tabla('Conductores y Acompañantes', ['Apellido', 'Nombre', 'DNI', 'Teléfono / Contacto'])
    .map(function (f, i) {
      return roles[i] && f[0] ? {
        nombre_completo: f[0] + ' ' + f[1], dni: f[2], telefono: f[3], estado: 'Activo'
      } : null;
    }).filter(Boolean);
  return { flota: flota, choferes: choferes };
}

/**
 * Agrega filas nuevas y completa celdas vacías de las que ya están. Las columnas de
 * `pisar` se actualizan aunque tengan valor. Devuelve cuántas agregó.
 */
function fusionar_(nombre, nuevas, clave, pisar) {
  var porClave = {}, agregar = [], cambiar = {};
  leer_(nombre).forEach(function (f) { porClave[clave(f)] = f; });
  nuevas.forEach(function (n) {
    var k = clave(n), f = porClave[k];
    if (!k) return;
    if (!f) { porClave[k] = n; agregar.push(n); return; }
    if (!f._fila) return; // repetida dentro del mismo origen
    Object.keys(n).forEach(function (c) {
      if (!n[c] || String(f[c]) === String(n[c])) return;
      if (f[c] && (pisar || []).indexOf(c) < 0) return;
      (cambiar[k] = cambiar[k] || { fila: f, cambios: {} }).cambios[c] = n[c];
    });
  });
  escribir_(nombre, Object.keys(cambiar).map(function (k) { return cambiar[k]; }));
  anexar_(nombre, agregar);
  return agregar.length;
}
