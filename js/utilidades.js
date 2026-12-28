/* Miniaturas, textos de estado y preferencias: funciones sin estado. */

export const ZOOMS = { s: 96, m: 128, l: 180 };
export const NOMBRE_ZOOM = { s: 'S', m: 'M', l: 'L' };



/* --------------------------------------------------------------------------
   Utilidades de imagen
   -------------------------------------------------------------------------- */

export async function miniaturaDe(archivo, lado = 520) {
  try {
    const mapa = await createImageBitmap(archivo);
    const ancho = mapa.width;
    const alto = mapa.height;
    const escala = Math.min(1, lado / Math.max(ancho, alto));

    const lienzo = document.createElement('canvas');
    lienzo.width = Math.max(1, Math.round(ancho * escala));
    lienzo.height = Math.max(1, Math.round(alto * escala));

    const ctx = lienzo.getContext('2d');
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(mapa, 0, 0, lienzo.width, lienzo.height);
    mapa.close?.();

    const mini = await new Promise(ok => lienzo.toBlob(ok, 'image/jpeg', 0.82));
    return { mini: mini ?? archivo, ancho, alto };
  } catch {
    // Formato raro o imagen corrupta: se guarda igual, sin miniatura propia.
    return { mini: archivo, ancho: null, alto: null };
  }
}

/* --------------------------------------------------------------------------
   Auxiliares
   -------------------------------------------------------------------------- */

export function textoEstado(estado) {
  if (estado === 'guardando') return 'Guardando…';
  if (estado === 'error') return 'Sin guardar';
  if (estado === 'guardado') return 'Guardado';
  return '';
}

export function formatearBytes(bytes) {
  if (!bytes) return '';
  const mb = bytes / (1024 * 1024);
  if (mb >= 1) return `${mb.toFixed(1)} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

export function leerPreferencia(clave, porDefecto) {
  try {
    return localStorage.getItem(clave) ?? porDefecto;
  } catch {
    return porDefecto;
  }
}

export function guardarPreferencia(clave, valor) {
  try {
    localStorage.setItem(clave, valor);
  } catch {
    /* modo privado: no pasa nada */
  }
}
