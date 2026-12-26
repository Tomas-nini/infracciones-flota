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

function guardarPdf_(fila, base64) {
  var nombre = [
    fila.fecha_infraccion || 'SIN-FECHA',
    fila.patente || 'SIN-PATENTE',
    paraArchivo_(fila.municipio) || 'SIN-MUNICIPIO',
    paraArchivo_(fila.numero_acta) || 'SIN-ACTA'
  ].join('_') + '.pdf';
  var blob = Utilities.newBlob(Utilities.base64Decode(base64), 'application/pdf', nombre);
  return carpetaDe_(fila.fecha_vencimiento).createFile(blob);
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

