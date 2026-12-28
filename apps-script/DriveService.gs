/** Google Drive: una carpeta por mes de vencimiento dentro de la carpeta raíz. */

var MESES = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto',
  'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];

/** 2027-01-15 va a "Enero 2027". Lleva el año para no mezclar vencimientos de años distintos. */
function nombreCarpeta_(vencimiento) {
  var x = String(vencimiento || '').match(/^(\d{4})-(\d{2})/);
  return x ? MESES[+x[2] - 1] + ' ' + x[1] : 'Sin vencimiento';
}

function carpetaDe_(vencimiento) {
  var idRaiz = prop_('ROOT_FOLDER_ID');
  if (!idRaiz) throw error_('SIN_CONFIGURAR', 'Falta ROOT_FOLDER_ID. Ejecutá setupSpreadsheet.');
  var raiz = DriveApp.getFolderById(idRaiz), nombre = nombreCarpeta_(vencimiento);
  var it = raiz.getFoldersByName(nombre);
  while (it.hasNext()) {
    var c = it.next();
    if (!c.isTrashed()) return c;
  }
  return raiz.createFolder(nombre);
}

function guardarPdf_(fila, base64, nombrePedido) {
  var nombre = /\.pdf$/i.test(nombrePedido || '') ? texto_(nombrePedido) : [
    fila.fecha_infraccion || 'SIN-FECHA',
    fila.patente || 'SIN-PATENTE',
    paraArchivo_(fila.municipio) || 'SIN-MUNICIPIO',
    paraArchivo_(fila.numero_acta) || 'SIN-ACTA'
  ].join('_') + '.pdf';
  var blob = Utilities.newBlob(Utilities.base64Decode(base64), 'application/pdf', nombre);
  return carpetaDe_(fila.fecha_vencimiento).createFile(blob);
}

/** El PDF nuevo ya está adjunto: si el anterior no se puede sacar, el acta igual queda bien. */
function aPapelera_(id) {
  try {
    DriveApp.getFileById(id).setTrashed(true);
  } catch (err) {
    console.error('No se pudo mandar a la papelera el PDF ' + id + ': ' + err);
  }
}

/** Si cambió el vencimiento, el PDF pasa a la carpeta de su mes. Si Drive falla, el cambio de datos igual queda. */
function moverPdf_(fila, vencimiento) {
  if (!fila.pdf_drive_id || nombreCarpeta_(fila.fecha_vencimiento) === nombreCarpeta_(vencimiento)) return;
  try {
    DriveApp.getFileById(fila.pdf_drive_id).moveTo(carpetaDe_(vencimiento));
  } catch (err) {
    console.error('No se pudo mover el PDF de ' + fila.id + ': ' + err);
  }
}

function validarPdf_(base64) {
  // "JVBERi" es "%PDF-" en Base64.
  if (typeof base64 !== 'string' || base64.indexOf('JVBERi') !== 0) {
    throw error_('PDF', 'El archivo no parece un PDF válido.');
  }
  if (base64.length > 20 * 1024 * 1024) throw error_('PDF', 'El PDF supera el máximo de 14 MB.');
}


/** Patente y número de acta de una factura, según el final del nombre del archivo. */
function claveDePdf_(nombre) {
  var patente = String(nombre).toUpperCase().match(/(?:^|[^A-Z0-9])([A-Z]{2}\d{3}[A-Z]{2}|[A-Z]{3}\d{3})(?=[^A-Z0-9])/);
  var acta = String(nombre).match(/(?:_| - )(?:Causa )?([A-Za-z0-9-]*\d[A-Za-z0-9-]*)(?: ?\(\d+\))?\.pdf$/i);
  return patente && acta ? claveActa_(acta[1]) + '|' + patente[1] : '';
}

/** Las facturas marcadas antes del 28/12/2026 no traen el número: "2026-10-05 13-47-00 AH980HK - Conductor - ...". */
function momentoDePdf_(nombre) {
  var m = String(nombre).match(/^(\d{4}-\d\d-\d\d) (\d\d)-(\d\d)-\d\d ([A-Z0-9]{6,7}) - /);
  return m ? m[4] + '|' + m[1] + '|' + m[2] + ':' + m[3] : '';
}

/**
 * Busca en la carpeta de Drive las facturas que se subieron a mano y las adjunta a su acta.
 * No cambia la factura de una acta que ya tiene la suya, salvo que ese archivo ya no esté o que el nuevo
 * tenga el conductor y el anterior no. No borra ninguna: la que se reemplaza queda en Drive.
 * Reconoce la factura por el número de acta del nombre o, si no lo trae, por patente, fecha y hora cuando hay una sola posible.
 */
function accionVincular_(d) {
  var idRaiz = prop_('ROOT_FOLDER_ID');
  if (!idRaiz) return { vinculadas: 0, nombres: [] };
  var pdfs = [], carpetas = [DriveApp.getFolderById(idRaiz)];
  while (carpetas.length) {
    var c = carpetas.pop(), sub = c.getFolders(), it = c.getFilesByType(MimeType.PDF);
    while (sub.hasNext()) carpetas.push(sub.next());
    while (it.hasNext()) {
      var a = it.next();
      pdfs.push({ id: a.getId(), clave: claveDePdf_(a.getName()), momento: momentoDePdf_(a.getName()), nombre: a.getName() });
    }
  }
  return conBloqueo_(function () {
    var filas = leer_('INFRACCIONES').filter(function (f) { return f.id; });
    var marcado = {}, existe = {}, usado = {}, porClave = {}, porMomento = {}, actasEn = {}, cambios = [];
    pdfs.forEach(function (p) { existe[p.id] = true; marcado[p.id] = !!p.momento; });
    filas.forEach(function (f) { if (existe[f.pdf_drive_id]) usado[f.pdf_drive_id] = true; });
    function momento(f) { return f.fecha_infraccion && f.hora_infraccion ? f.patente + '|' + f.fecha_infraccion + '|' + f.hora_infraccion : ''; }
    filas.forEach(function (f) { var m = momento(f); if (m) actasEn[m] = (actasEn[m] || 0) + 1; });
    pdfs.forEach(function (p) {
      if (usado[p.id]) return;
      if (p.clave) { if (!porClave[p.clave] || p.momento) porClave[p.clave] = p; }
      else if (p.momento) (porMomento[p.momento] = porMomento[p.momento] || []).push(p);
    });
    filas.forEach(function (f) {
      var p = clavesDe_(f).map(function (k) { return porClave[k + '|' + f.patente]; }).filter(Boolean)[0];
      if (existe[f.pdf_drive_id] && !(p && marcado[p.id] && !marcado[f.pdf_drive_id])) return;
      var m = momento(f);
      if (!p && actasEn[m] === 1 && (porMomento[m] || []).length === 1) p = porMomento[m][0];
      if (p) cambios.push({ fila: f, cambios: { pdf_drive_id: p.id, pdf_url: 'https://drive.google.com/file/d/' + p.id + '/view' } });
    });
    escribir_('INFRACCIONES', cambios);
    return {
      vinculadas: cambios.length, pdf: pdfs.length,
      nombres: d.nombres ? pdfs.map(function (p) { return p.nombre; }) : undefined
    };
  });
}
