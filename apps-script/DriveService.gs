/** Google Drive: una carpeta por patente dentro de la carpeta raíz. */

function carpetaDe_(patente) {
  var idRaiz = prop_('ROOT_FOLDER_ID');
  if (!idRaiz) throw error_('SIN_CONFIGURAR', 'Falta ROOT_FOLDER_ID. Ejecutá setupSpreadsheet.');
  var raiz = DriveApp.getFolderById(idRaiz);
  var it = raiz.getFoldersByName(patente);
  while (it.hasNext()) {
    var c = it.next();
    if (!c.isTrashed()) return c;
  }
  return raiz.createFolder(patente);
}

function guardarPdf_(fila, base64) {
  var nombre = [
    fila.fecha_infraccion || 'SIN-FECHA',
    fila.patente,
    paraArchivo_(fila.municipio) || 'SIN-MUNICIPIO',
    paraArchivo_(fila.numero_acta) || 'SIN-ACTA'
  ].join('_') + '.pdf';
  var blob = Utilities.newBlob(Utilities.base64Decode(base64), 'application/pdf', nombre);
  return carpetaDe_(fila.patente).createFile(blob);
}

function validarPdf_(base64) {
  // "JVBERi" es "%PDF-" en Base64.
  if (typeof base64 !== 'string' || base64.indexOf('JVBERi') !== 0) {
    throw error_('PDF', 'El archivo no parece un PDF válido.');
  }
  if (base64.length > 20 * 1024 * 1024) throw error_('PDF', 'El PDF supera el máximo de 14 MB.');
}

