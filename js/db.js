/* ==========================================================================
   Persistencia local en IndexedDB.

   Dos almacenes:
     documento → un único registro con el JSON del guion.
     medios    → blobs de las imágenes + su miniatura, por id.

   IndexedDB y no localStorage: las fotos no caben en 5 MB y acá el límite
   depende del disco disponible.
   ========================================================================== */

const NOMBRE = 'storyboard-letra';
const VERSION = 2;
const CLAVE_DOC = 'actual';

let apertura = null;

function abrir() {
  if (apertura) return apertura;

  apertura = new Promise((ok, mal) => {
    if (!('indexedDB' in globalThis)) {
      mal(new Error('Este navegador no tiene IndexedDB.'));
      return;
    }

    const solicitud = indexedDB.open(NOMBRE, VERSION);

    solicitud.onupgradeneeded = () => {
      const db = solicitud.result;
      if (!db.objectStoreNames.contains('documento')) db.createObjectStore('documento');
      if (!db.objectStoreNames.contains('medios')) db.createObjectStore('medios');
      // v2: el track que se usa para marcar los tiempos.
      if (!db.objectStoreNames.contains('pista')) db.createObjectStore('pista');
    };
    solicitud.onsuccess = () => ok(solicitud.result);
    solicitud.onerror = () => mal(solicitud.error);
    solicitud.onblocked = () => mal(new Error('Otra pestaña está usando la base de datos.'));
  });

  return apertura;
}

function pedir(almacen, modo, operacion) {
  return abrir().then(db => new Promise((ok, mal) => {
    let resultado;
    let tx;

    try {
      tx = db.transaction(almacen, modo);
      const store = tx.objectStore(almacen);
      const solicitud = operacion(store);

      if (solicitud && typeof solicitud.onsuccess !== 'undefined') {
        solicitud.onsuccess = () => { resultado = solicitud.result; };
        solicitud.onerror = () => mal(solicitud.error);
      } else {
        resultado = solicitud;
      }
    } catch (error) {
      mal(traducirError(error));
      return;
    }

    tx.oncomplete = () => ok(resultado);
    tx.onerror = () => mal(traducirError(tx.error));
    tx.onabort = () => mal(traducirError(tx.error));
  }));
}

function traducirError(error) {
  if (error?.name === 'QuotaExceededError') {
    return new Error('No queda espacio en el navegador para más imágenes. Exporta un ZIP y libera la biblioteca.');
  }
  return error ?? new Error('Error desconocido al acceder a la base local.');
}

export async function cargarDocumento() {
  return (await pedir('documento', 'readonly', s => s.get(CLAVE_DOC))) ?? null;
}

export async function guardarDocumento(doc) {
  await pedir('documento', 'readwrite', s => s.put(doc, CLAVE_DOC));
}

export async function guardarMedio(id, blob, miniatura, meta = {}) {
  const registro = { id, blob, miniatura, ...meta };
  await pedir('medios', 'readwrite', s => s.put(registro, id));
  return registro;
}

export async function leerMedio(id) {
  return (await pedir('medios', 'readonly', s => s.get(id))) ?? null;
}

export async function leerTodosLosMedios() {
  return (await pedir('medios', 'readonly', s => s.getAll())) ?? [];
}

export async function borrarMedio(id) {
  await pedir('medios', 'readwrite', s => s.delete(id));
}

/* ------------------------------ El track ------------------------------ */

export async function guardarPista(registro) {
  await pedir('pista', 'readwrite', s => s.put(registro, CLAVE_DOC));
}

export async function leerPista() {
  return (await pedir('pista', 'readonly', s => s.get(CLAVE_DOC))) ?? null;
}

export async function borrarPista() {
  await pedir('pista', 'readwrite', s => s.delete(CLAVE_DOC));
}

export async function borrarTodo() {
  await pedir('medios', 'readwrite', s => s.clear());
  await pedir('documento', 'readwrite', s => s.clear());
  await pedir('pista', 'readwrite', s => s.clear());
}

/** Uso aproximado del almacenamiento del navegador, en bytes. */
export async function usoAproximado() {
  try {
    const { usage } = await navigator.storage.estimate();
    return usage ?? 0;
  } catch {
    return 0;
  }
}
