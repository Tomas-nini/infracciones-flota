/* Comunicación con Apps Script. */
(function (App) {
  const CLAVE = 'infracciones.clave';
  let enMemoria = '';
  const clave = {
    leer() { try { return localStorage.getItem(CLAVE) || enMemoria; } catch { return enMemoria; } },
    guardar(v) { enMemoria = v; try { localStorage.setItem(CLAVE, v); } catch { /* queda en memoria */ } },
    borrar() { enMemoria = ''; try { localStorage.removeItem(CLAVE); } catch { /* nada */ } }
  };

  async function llamar(accion, datos = {}) {
    if (!App.config.API_URL) return App.demo(accion, datos);
    let r;
    try {
      // Sin cabeceras propias: text/plain evita el preflight, que Apps Script no admite.
      const resp = await fetch(App.config.API_URL, {
        method: 'POST',
        body: JSON.stringify({ clave: clave.leer(), accion, datos }),
        redirect: 'follow'
      });
      r = await resp.json();
    } catch {
      throw Object.assign(new Error('No se pudo conectar con la planilla. Revisá internet y la URL de la Web App.'), { codigo: 'RED' });
    }
    if (r.ok) return r.datos;
    const e = Object.assign(new Error(r.error), { codigo: r.codigo, detalle: r.detalle });
    if (r.codigo === 'NO_AUTORIZADO') { clave.borrar(); App.pedirClave(r.error); }
    throw e;
  }

  App.api = { llamar, clave };
})(window.App);
