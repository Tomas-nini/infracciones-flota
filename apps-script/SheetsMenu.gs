/** Menú de la planilla y orden de lo que se escribe a mano. */

function onOpen() {
  SpreadsheetApp.getUi().createMenu('🚛 Flota IA')
    .addItem('Reconocer conductores pendientes', 'menuReconocerConductores')
    .addItem('Normalizar nombres de conductores', 'menuNormalizarNombres')
    .addItem('Traer flota y conductores del Maestro', 'menuTraerMaestro')
    .addSeparator()
    .addItem('Ver clave de acceso', 'menuVerClave')
    .addItem('Cambiar clave de acceso', 'menuCambiarClave')
    .addItem('Preparar planilla', 'setupSpreadsheet')
    .addToUi();
}

/** Ordena lo que se escribe a mano: patente, fechas y confianza del conductor. */
function onEdit(e) {
  if (!e || !e.range) return;
  var h = e.range.getSheet(), nombre = h.getName();
  if (!HOJAS[nombre]) return;
  var cab = encabezados_(h, nombre);
  var f0 = Math.max(2, e.range.getRow()), f1 = Math.min(e.range.getLastRow(), h.getLastRow());
  if (f1 < f0) return;
  for (var c = e.range.getColumn(); c <= e.range.getLastColumn(); c++) {
    var col = cab[c - 1];
    var esFecha = COL_FECHA.indexOf(col) >= 0;
    if (col === 'patente' || esFecha) {
      var r = h.getRange(f0, c, f1 - f0 + 1);
      var antes = r.getValues();
      var despues = antes.map(function (v) {
        var n = esFecha ? fecha_(v[0]) : patente_(v[0]);
        return [n || v[0]]; // si no se entiende, se deja como está
      });
      if (JSON.stringify(antes) !== JSON.stringify(despues)) r.setNumberFormat('@').setValues(despues);
    } else if (col === 'conductor' && nombre === 'INFRACCIONES') {
      h.getRange(f0, cab.indexOf('conductor_confianza') + 1, f1 - f0 + 1).setValues(
        h.getRange(f0, c, f1 - f0 + 1).getValues().map(function (v) { return [v[0] ? 'manual' : '']; }));
    }
  }
}

function menuReconocerConductores() {
  var ui = SpreadsheetApp.getUi();
  completarFilasManuales_();
  var todas = leer_('INFRACCIONES').filter(function (r) { return r.id && r.patente; });
  var vacias = todas.filter(function (r) { return !r.conductor; });
  var elegidas = [];
  var activa = SpreadsheetApp.getActiveSheet();
  if (activa.getName() === 'INFRACCIONES') {
    var rangos = activa.getActiveRangeList() ? activa.getActiveRangeList().getRanges() : [];
    elegidas = todas.filter(function (r) {
      return rangos.some(function (x) { return r._fila >= x.getRow() && r._fila <= x.getLastRow(); });
    });
  }

  var lote = vacias;
  if (elegidas.length) {
    var conNombre = elegidas.filter(function (r) { return r.conductor; }).length;
    var b = ui.alert('Reconocer conductores',
      'Sí: procesar ' + elegidas.length + ' fila(s) seleccionada(s)' +
      (conNombre ? ' (' + conNombre + ' ya tiene(n) conductor y puede reemplazarse)' : '') + '.\n' +
      'No: procesar las ' + vacias.length + ' fila(s) sin conductor.', ui.ButtonSet.YES_NO_CANCEL);
    if (b === ui.Button.YES) lote = elegidas;
    else if (b !== ui.Button.NO) return;
  }
  if (!lote.length) { ui.alert('No hay infracciones sin conductor.'); return; }

  var r = sugerirConductores_(lote);
  var ids = Object.keys(r.sugerencias);
  conBloqueo_(function () {
    var h = hoja_('INFRACCIONES'), cab = encabezados_(h, 'INFRACCIONES');
    var original = {};
    lote.forEach(function (x) { original[x.id] = x.conductor; });
    leer_('INFRACCIONES').forEach(function (f) {
      var s = r.sugerencias[f.id];
      if (!s || f.conductor !== original[f.id]) return; // alguien lo cambió mientras tanto
      h.getRange(f._fila, cab.indexOf('conductor') + 1).setValue(aCelda_(s.conductor)).setNote(s.motivo);
      h.getRange(f._fila, cab.indexOf('conductor_confianza') + 1).setValue(s.confianza);
    });
  });
  ui.alert('Conductores',
    ids.length + ' de ' + lote.length + ' con sugerencia. El motivo queda como nota en cada celda.' +
    (r.error ? '\n\nLa IA no completó el pedido: ' + r.error : ''), ui.ButtonSet.OK);
}

function menuNormalizarNombres() {
  var ui = SpreadsheetApp.getUi();
  var choferes = leer_('CHOFERES').filter(function (c) { return c.nombre_completo; });
  if (!choferes.length) { ui.alert('La hoja CHOFERES está vacía.'); return; }
  var lugares = [['INFRACCIONES', 'conductor'], ['FLOTA', 'conductor_habitual'], ['ASIGNACIONES', 'conductor']];
  var mapa = {}, dudosos = [], error = '';

  lugares.forEach(function (l) {
    leer_(l[0]).forEach(function (f) {
      var v = f[l[1]];
      if (!v || v in mapa || dudosos.indexOf(v) >= 0) return;
      var oficial = buscarEnPadron_(v, choferes);
      if (oficial) mapa[v] = oficial; else dudosos.push(v);
    });
  });
  if (dudosos.length) {
    try {
      var ia = normalizarNombresIA_(dudosos, choferes);
      Object.keys(ia).forEach(function (k) { mapa[k] = ia[k]; });
    } catch (err) { error = err.message; }
  }

  var cambios = 0;
  conBloqueo_(function () {
    lugares.forEach(function (l) {
      var h = hoja_(l[0]), col = encabezados_(h, l[0]).indexOf(l[1]) + 1;
      leer_(l[0]).forEach(function (f) {
        var v = f[l[1]];
        if (!v || !mapa[v] || mapa[v] === v) return;
        h.getRange(f._fila, col).setValue(aCelda_(mapa[v])).setNote('Antes: ' + v);
        cambios++;
      });
    });
  });
  var sin = dudosos.filter(function (d) { return !mapa[d]; });
  ui.alert('Nombres', cambios + ' celda(s) corregida(s).' +
    (sin.length ? '\n\nSin coincidencia segura: ' + sin.join(', ') : '') +
    (error ? '\n\nLa IA no completó el pedido: ' + error : ''), ui.ButtonSet.OK);
}

/**
 * Copia camiones y conductores desde la planilla "Maestro - Flota y Dotacion".
 * Solo lee el Maestro. Agrega lo que falta y completa celdas vacías; no pisa
 * ni borra nada de FLOTA ni de CHOFERES. Se puede repetir cuando haya altas.
 */
function menuTraerMaestro() {
  var ui = SpreadsheetApp.getUi();
  var props = PropertiesService.getScriptProperties();
  var id = props.getProperty('MAESTRO_ID');
  if (!id) {
    var r = ui.prompt('Traer flota y conductores', 'Pegá el enlace de la planilla Maestro - Flota y Dotacion:', ui.ButtonSet.OK_CANCEL);
    if (r.getSelectedButton() !== ui.Button.OK) return;
    id = (r.getResponseText().match(/[-\w]{25,}/) || [])[0];
    if (!id) { ui.alert('Ese enlace no parece de una planilla de Google.'); return; }
  }
  var maestro;
  try { maestro = SpreadsheetApp.openById(id); } catch (err) {
    props.deleteProperty('MAESTRO_ID');
    ui.alert('No se pudo abrir el Maestro. Revisá el enlace y que tu cuenta tenga acceso.');
    return;
  }
  var datos;
  try { datos = leerMaestro_(maestro); } catch (err) { ui.alert(err.message); return; }
  props.setProperty('MAESTRO_ID', id);
  var res = conBloqueo_(function () {
    return {
      flota: fusionar_('FLOTA', datos.flota, function (f) { return patente_(f.patente); }),
      choferes: fusionar_('CHOFERES', datos.choferes, function (f) { return claveNombre_(f.nombre_completo); })
    };
  });
  var enFlota = {};
  leer_('FLOTA').forEach(function (f) { enFlota[f.patente] = true; });
  var faltan = {};
  leer_('INFRACCIONES').forEach(function (r) { if (r.patente && !enFlota[r.patente]) faltan[r.patente] = true; });
  ui.alert('Flota y conductores',
    'Camiones agregados: ' + res.flota + '\nConductores agregados: ' + res.choferes +
    (Object.keys(faltan).length ? '\n\nTienen infracciones y no están en el Maestro: ' + Object.keys(faltan).join(', ') : ''),
    ui.ButtonSet.OK);
}

function menuVerClave() {
  var ui = SpreadsheetApp.getUi();
  ui.alert('Clave de acceso al panel', prop_('ACCESS_KEY') || 'Ejecutá primero "Preparar planilla".', ui.ButtonSet.OK);
}

function menuCambiarClave() {
  var ui = SpreadsheetApp.getUi();
  if (ui.alert('Cambiar clave', 'Todos los dispositivos van a tener que ingresar la clave nueva.', ui.ButtonSet.OK_CANCEL) !== ui.Button.OK) return;
  PropertiesService.getScriptProperties().setProperty('ACCESS_KEY', nuevaClave_());
  menuVerClave();
}
