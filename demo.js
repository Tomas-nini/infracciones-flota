/* Datos inventados y respuestas simuladas: solo se usan si API_URL está vacía. */
(function (App) {
  const { sumarDias: d, nuevoId, patente } = App.u;
  const flota = [
    ['AA123BB', '101', 'Camión A', 'Chofer Uno'], ['AC456CD', '102', 'Camión B', 'Chofer Dos'],
    ['AE789EF', '103', 'Camión C', 'Chofer Tres'], ['KLM321', '104', 'Camión D', 'Chofer Cuatro']
  ].map(([patente, interno, modelo, conductor_habitual]) => ({ patente, interno, modelo, conductor_habitual, activo: 'SI' }));
  const choferes = ['Chofer Uno', 'Chofer Dos', 'Chofer Tres', 'Chofer Cuatro'].map(nombre_completo => ({ nombre_completo, estado: 'Activo' }));

  const fila = (p, conductor, municipio, acta, motivo, hecho, vence, vol, total, estado, obs = '') => ({
    id: nuevoId(), patente: p, interno: flota.find(f => f.patente === p).interno, conductor,
    conductor_confianza: conductor ? 'alta' : '', municipio, numero_acta: acta, fecha_infraccion: d(hecho),
    hora_infraccion: '14:20', lugar: 'Ruta 0, km 100', motivo, fecha_vencimiento: vence === null ? '' : d(vence),
    importe_voluntario: vol, importe_total: total, estado, pdf_url: '', pdf_drive_id: '', origen_carga: 'IA-PDF',
    observaciones: obs, fecha_carga: d(-3) + ' 09:00'
  });
  const infracciones = [
    fila('AA123BB', 'Chofer Uno', 'Municipio Norte', '0001-000101', 'Exceso de velocidad', -45, -6, 90000, 180000, 'Pendiente'),
    fila('KLM321', '', 'Municipio Sur', '0004-000220', 'Estacionar en lugar prohibido', -30, -1, 40000, 80000, 'En gestión', 'Ese día manejaba el Tres'),
    fila('AC456CD', 'Chofer Dos', 'Municipio Este', '000331', 'Circular sin luces bajas', -20, 0, 35000, 70000, 'Pendiente'),
    fila('AE789EF', '', 'Municipio Norte', '0001-000145', 'Exceso de velocidad', -18, 5, 90000, 180000, 'Pendiente'),
    fila('AA123BB', 'Chofer Uno', 'Municipio Oeste', 'B-7781', 'Semáforo en rojo', -12, 16, 120000, 240000, 'Descargo'),
    fila('AC456CD', 'Chofer Dos', 'Municipio Sur', '0004-000298', 'Exceso de peso por eje', -9, 27, '', 310000, 'Pendiente'),
    fila('KLM321', 'Chofer Cuatro', 'Municipio Este', '000389', 'Carril indebido', -5, 48, 50000, 100000, 'Pendiente'),
    fila('AE789EF', 'Chofer Tres', 'Municipio Oeste', 'B-7820', 'Documentación incompleta', -4, null, '', '', 'Pendiente'),
    fila('AA123BB', 'Chofer Uno', 'Municipio Sur', '0004-000110', 'Exceso de velocidad', -80, -35, 60000, 120000, 'Pagada'),
    fila('KLM321', 'Chofer Cuatro', 'Municipio Norte', '0001-000077', 'Estacionar en lugar prohibido', -95, -50, 30000, 60000, 'Anulada')
  ];
  const espera = ms => new Promise(r => setTimeout(r, ms));
  const falla = (codigo, m, detalle) => Object.assign(new Error(m), { codigo, detalle });
  const copia = x => JSON.parse(JSON.stringify(x));
  const duplicado = (acta, p) => infracciones.find(i => acta && i.numero_acta === acta && i.patente === p) || null;
  let lecturas = 0;

  App.demo = async function (accion, datos) {
    await espera(accion === 'extraer' ? 900 : 200);
    if (accion === 'listar') return copia({ infracciones, flota, choferes });
    if (accion === 'extraer') {
      const n = ++lecturas;
      const x = {
        patente: 'AC456CD', interno: '102', patente_en_flota: true, conductor: 'Chofer Dos', conductor_confianza: 'media',
        municipio: 'Municipio Centro', numero_acta: n % 3 === 2 ? '000331' : 'DEMO-' + n, fecha_infraccion: d(-7), hora_infraccion: '08:45',
        lugar: 'Av. Ejemplo 1200', motivo: 'Exceso de velocidad', tiene_pago_voluntario: true, fecha_vencimiento: d(12),
        importe_voluntario: 75000, importe_total: 150000, confianza_ocr: 'media',
        notas_extraccion: 'Lectura simulada: en modo demostración no se analiza el PDF.'
      };
      x.duplicado = duplicado(x.numero_acta, x.patente);
      return copia(x);
    }
    if (accion === 'crear') {
      const r = datos.infraccion;
      const dup = duplicado(r.numero_acta, patente(r.patente));
      if (dup && !datos.forzar) throw falla('DUPLICADO', 'Ya hay una infracción con esa acta y patente.', copia(dup));
      infracciones.push({ pdf_url: '', pdf_drive_id: '', fecha_carga: d(0) + ' 10:00', ...r });
      return copia(r);
    }
    const i = infracciones.find(x => x.id === datos.id);
    if (accion === 'actualizar') {
      Object.assign(i, datos.cambios);
      if ('conductor' in datos.cambios) i.conductor_confianza = i.conductor ? datos.cambios.conductor_confianza || 'manual' : '';
      return copia(i);
    }
    if (accion === 'adjuntarPdf') {
      Object.assign(i, { pdf_url: 'https://drive.google.com/', pdf_drive_id: 'demo' });
      return copia(i);
    }
    if (accion === 'sugerirConductor') {
      if (/tres/i.test(i.observaciones)) return { conductor: 'Chofer Tres', confianza: 'alta', motivo: 'Las observaciones lo mencionan.' };
      const f = flota.find(x => x.patente === i.patente);
      return { conductor: f.conductor_habitual, confianza: 'media', motivo: 'Es el conductor habitual del camión.' };
    }
  };
})(window.App);
