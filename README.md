# Monitor de infracciones de flota

Una sola app para las infracciones que llegan en PDF y las que se consultan por patente en los portales oficiales.

- **Panel:** GitHub Pages, en la raíz de este repositorio.
- **API:** Google Apps Script, en `apps-script/`.
- **Datos:** Google Sheets. Los PDF quedan en Google Drive, en una carpeta por mes de vencimiento (`Enero 2027`). Si cambia el vencimiento, el PDF se mueve solo.
- **Consulta por patente:** es un sistema aparte, `flota-multas` (carpeta "Relevamiento por patente"). Corre en la computadora porque algunos portales piden un CAPTCHA que valida una persona, y no está en este repositorio.

El repositorio es público: acá va solo código. Patentes, actas, importes y claves no se suben nunca.

## Uso
- **Por pagar** muestra las actas que no vencieron, de la más próxima a la más lejana. Las demás están en **Vencidas**, **Sin vencimiento** y **Completas y pagadas** (incluye las anuladas).
- **Facturas:** en **Por pagar**, cada acta dice **Ver factura** o **Sin factura**. Las facturas llegan a Drive una sola vez, cuando ya tienen el nombre del conductor: las sube el programa de la computadora (`adjuntarPdf`) o se arrastran a mano a la carpeta de Drive. En ese caso `vincular` las adjunta a su acta al abrir el panel o al tocar **Actualizar**: las reconoce por la patente y por el número de acta, que tiene que estar al final del nombre. Si el acta tenía el PDF sin el nombre, pasa a mostrar el que lo tiene.
- **Localidades y portales** muestra una tarjeta por portal con su deuda. Al tocarla se ven solo esas actas.
- **Cargar PDF** lee el acta con IA. Si ya está cargada, no crea otra. Guarda los datos y no sube el PDF a Drive.
- **Buscar repetidas** revisa todas las actas. Al unir dos, la que sale queda copiada en la hoja `REPETIDAS`. Si una de las dos está completa, pagada o anulada, la unida queda en ese estado, con su importe y su vencimiento.
- **Importar portales** carga `web/data/demo_data.json` de flota-multas. El programa también lo sube solo al terminar cada consulta.

## Reglas
- **Misma acta:** igual patente e igual número, sin importar guiones, ceros iniciales ni el `-00` final de Provincia. También se compara el número de causa. Con números de menos de 7 cifras tiene que coincidir el municipio.
- **Al importar:** el importe y el vencimiento los manda el portal. El estado, el conductor, las observaciones y el PDF no se tocan. Las completas, pagadas y anuladas conservan sus importes.
- **Completa:** ya se envió a pagar. No suma en la deuda y sigue completa aunque el portal la siga mostrando impaga.
- **A pagar hoy:** el importe con descuento hasta el día del vencimiento inclusive; después, el total.
- **Provincia** informa cuándo generó el acta, no cuándo fue la infracción. Esa fecha queda en `nota_portal`.

## Actualizar el código
1. Pegá en Apps Script los archivos de `apps-script/`.
2. Si cambiaron las columnas, en la planilla: **🚛 Flota IA > Preparar planilla**. Agrega lo que falta y no borra datos.
3. **Implementar > Administrar implementaciones > editar > Nueva versión**. Así la URL de `config.js` no cambia.
4. Subí el panel a `main`: GitHub Pages lo publica solo.

## Claves
- `GEMINI_API_KEY` y `ACCESS_KEY` viven en las propiedades del script.
- La clave de acceso se ve en **🚛 Flota IA > Ver clave de acceso**. Si se filtra, cambiala en ese mismo menú.
- En el nivel gratuito de Gemini, Google puede usar lo que se le envía, y los PDF suelen traer nombres y DNI.
