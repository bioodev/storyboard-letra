/* ==========================================================================
   Modelo del guion visual.

   Todo el documento es JSON serializable: sirve tal cual como backup y como
   manifiesto para el montajista. Los blobs de las imágenes NO viven acá,
   viven en IndexedDB (ver db.js) y el documento solo guarda sus metadatos.

   Unidades:
     sección → agrupa frases (verso, coro, puente…). Solo aporta color y orden.
     línea   → una frase o rima de la letra. Es la fila del tablero.
     medio   → una imagen de la biblioteca (se puede reutilizar).
     plano   → una imagen puesta en una línea. Es la unidad que se numera y
               que el montajista importa en orden.
   ========================================================================== */

export const VERSION_ESQUEMA = 1;

// Paleta de secciones. Se repite cuando hay más secciones que colores.
export const COLORES = [
  '#d8ff3e', '#6fe3ff', '#ffa06f', '#c79bff',
  '#7dffb0', '#ffd166', '#ff8fa8', '#9aa6ff',
];

let contador = 0;

export function nuevoId(prefijo) {
  contador += 1;
  return `${prefijo}_${Date.now().toString(36)}${contador.toString(36)}`;
}

export function documentoVacio() {
  const ahora = new Date().toISOString();
  return {
    schemaVersion: VERSION_ESQUEMA,
    id: nuevoId('doc'),
    titulo: 'Sin título',
    artista: '',
    bpm: null,
    creado: ahora,
    actualizado: ahora,
    // Metadatos del track (el audio vive en IndexedDB, ver db.js).
    pista: null,
    secciones: [{ id: nuevoId('seccion'), etiqueta: 'General', color: COLORES[0] }],
    lineas: [],
    medios: [],
    planos: [],
  };
}

export function nuevaLinea(seccionId, texto = '') {
  return {
    id: nuevoId('linea'),
    seccionId,
    texto,
    // Una frase instrumental no es letra: es un tramo sin voz que igual
    // necesita imágenes. Se marca para que se vea y se exporte distinto.
    instrumental: false,
    rima: '',
    nota: '',
    duracion: null,
    tInicio: null, // reservado para el timecode (v1.1)
    tFin: null,
  };
}

/* --------------------------------------------------------------------------
   Lectura de la letra pegada.
   Una línea de texto = una frase. `[Coro]`, `(Puente)` o `{Intro}` crean
   sección. Las líneas en blanco separan pero no crean nada.
   -------------------------------------------------------------------------- */

export function leerLetra(texto, doc) {
  const secciones = doc.secciones.map(s => ({ ...s }));
  let actual = secciones[0]?.id ?? null;

  if (!secciones.length) {
    const primera = { id: nuevoId('seccion'), etiqueta: 'General', color: COLORES[0] };
    secciones.push(primera);
    actual = primera.id;
  }

  const lineas = [];
  for (const cruda of String(texto).split(/\r?\n/)) {
    const t = cruda.trim();
    if (!t) continue;

    const marca = t.match(/^[[({](.+?)[\])}]$/);
    if (marca && marca[1].length <= 40) {
      const etiqueta = marca[1].trim();
      let seccion = secciones.find(s => s.etiqueta.toLowerCase() === etiqueta.toLowerCase());
      if (!seccion) {
        seccion = {
          id: nuevoId('seccion'),
          etiqueta,
          color: COLORES[secciones.length % COLORES.length],
        };
        secciones.push(seccion);
      }
      actual = seccion.id;
      continue;
    }

    lineas.push(nuevaLinea(actual, t));
  }

  // Fuera las secciones que quedaron sin frases (p. ej. la «General» inicial
  // cuando la letra ya trae sus propias marcas).
  const usadas = new Set(lineas.map(l => l.seccionId));
  const conFrases = secciones.filter(s => usadas.has(s.id));

  return {
    secciones: conFrases.length ? conFrases : secciones.slice(0, 1),
    lineas,
  };
}

/* --------------------------------------------------------------------------
   Planos y orden
   -------------------------------------------------------------------------- */

/** Planos agrupados por línea, en el orden de montaje (el orden de las líneas
 *  manda). Devuelve [{ plano, linea, numero }] con el número global 1..n. */
export function planosOrdenados(doc) {
  const porLinea = new Map();
  for (const plano of doc.planos) {
    const lista = porLinea.get(plano.lineaId);
    if (lista) lista.push(plano);
    else porLinea.set(plano.lineaId, [plano]);
  }

  const salida = [];
  for (const linea of doc.lineas) {
    for (const plano of porLinea.get(linea.id) ?? []) {
      salida.push({ plano, linea, numero: salida.length + 1 });
    }
  }
  return salida;
}

export function planosDeLinea(doc, lineaId) {
  return doc.planos.filter(p => p.lineaId === lineaId);
}

export function usosDeMedio(doc, medioId) {
  return doc.planos.filter(p => p.medioId === medioId).length;
}

/** Reagrupa el array plano de planos según el orden de las líneas. */
export function normalizarPlanos(doc) {
  const porLinea = new Map();
  for (const plano of doc.planos) {
    const lista = porLinea.get(plano.lineaId);
    if (lista) lista.push(plano);
    else porLinea.set(plano.lineaId, [plano]);
  }

  const normalizados = [];
  for (const linea of doc.lineas) {
    for (const plano of porLinea.get(linea.id) ?? []) normalizados.push(plano);
    porLinea.delete(linea.id);
  }
  // Huérfanos (no debería haber): se conservan al final para no perder datos.
  for (const sobrantes of porLinea.values()) normalizados.push(...sobrantes);
  doc.planos = normalizados;
}

export function agregarPlano(doc, lineaId, medioId, indice = null) {
  const plano = { id: nuevoId('plano'), lineaId, medioId, nota: '' };
  const deLinea = planosDeLinea(doc, lineaId);

  if (indice === null || indice >= deLinea.length) {
    const ultimo = deLinea[deLinea.length - 1];
    const pos = ultimo ? doc.planos.indexOf(ultimo) + 1 : doc.planos.length;
    doc.planos.splice(pos, 0, plano);
  } else {
    const referencia = deLinea[Math.max(0, indice)];
    const pos = referencia ? doc.planos.indexOf(referencia) : doc.planos.length;
    doc.planos.splice(pos, 0, plano);
  }

  normalizarPlanos(doc);
  return plano;
}

/** Mueve un plano a otra línea y/o posición (índice entre los planos de esa
 *  línea, sin contar el que se mueve). */
export function moverPlano(doc, planoId, lineaId, indice = null) {
  const plano = doc.planos.find(p => p.id === planoId);
  if (!plano) return;

  plano.lineaId = lineaId;
  doc.planos = doc.planos.filter(p => p.id !== planoId);

  const deLinea = planosDeLinea(doc, lineaId);
  if (indice === null || indice >= deLinea.length) {
    const ultimo = deLinea[deLinea.length - 1];
    const pos = ultimo ? doc.planos.indexOf(ultimo) + 1 : doc.planos.length;
    doc.planos.splice(pos, 0, plano);
  } else {
    const referencia = deLinea[Math.max(0, indice)];
    const pos = referencia ? doc.planos.indexOf(referencia) : doc.planos.length;
    doc.planos.splice(pos, 0, plano);
  }

  normalizarPlanos(doc);
}

export function quitarPlano(doc, planoId) {
  doc.planos = doc.planos.filter(p => p.id !== planoId);
}

export function vaciarLinea(doc, lineaId) {
  doc.planos = doc.planos.filter(p => p.lineaId !== lineaId);
}

/* --------------------------------------------------------------------------
   Líneas
   -------------------------------------------------------------------------- */

export function moverLinea(doc, lineaId, indice) {
  const i = doc.lineas.findIndex(l => l.id === lineaId);
  if (i < 0) return;

  const [linea] = doc.lineas.splice(i, 1);
  const destino = Math.max(0, Math.min(doc.lineas.length, indice));
  doc.lineas.splice(destino, 0, linea);
  normalizarPlanos(doc);
}

export function agregarLineaDespues(doc, lineaId, texto = '') {
  const i = doc.lineas.findIndex(l => l.id === lineaId);
  const referencia = doc.lineas[i];
  const seccionId = referencia?.seccionId ?? doc.secciones[0]?.id ?? null;
  const linea = nuevaLinea(seccionId, texto);
  // Hereda el tipo de la frase anterior: si venías describiendo un tramo sin
  // voz, la siguiente también lo es.
  linea.instrumental = Boolean(referencia?.instrumental);
  doc.lineas.splice(i < 0 ? doc.lineas.length : i + 1, 0, linea);
  return linea;
}

export function quitarLinea(doc, lineaId) {
  doc.lineas = doc.lineas.filter(l => l.id !== lineaId);
  doc.planos = doc.planos.filter(p => p.lineaId !== lineaId);
}

/** Divide una frase en varias. Corta por salto de línea o por " / ". */
export function dividirLinea(doc, lineaId) {
  const i = doc.lineas.findIndex(l => l.id === lineaId);
  if (i < 0) return 0;

  const linea = doc.lineas[i];
  const trozos = linea.texto
    .split(/\s*\/\s*|\n+/)
    .map(t => t.trim())
    .filter(Boolean);

  if (trozos.length < 2) return 0;

  linea.texto = trozos[0];
  const nuevas = trozos.slice(1).map(texto => {
    const parte = nuevaLinea(linea.seccionId, texto);
    parte.instrumental = linea.instrumental;
    return parte;
  });
  doc.lineas.splice(i + 1, 0, ...nuevas);
  normalizarPlanos(doc);
  return nuevas.length;
}

/* --------------------------------------------------------------------------
   Secciones
   -------------------------------------------------------------------------- */

export function agregarSeccion(doc) {
  const seccion = {
    id: nuevoId('seccion'),
    etiqueta: `Sección ${doc.secciones.length + 1}`,
    color: COLORES[doc.secciones.length % COLORES.length],
  };
  doc.secciones.push(seccion);
  return seccion;
}

export function quitarSeccion(doc, seccionId) {
  if (doc.secciones.length <= 1) return false;
  doc.secciones = doc.secciones.filter(s => s.id !== seccionId);
  const respaldo = doc.secciones[0].id;
  for (const linea of doc.lineas) {
    if (linea.seccionId === seccionId) linea.seccionId = respaldo;
  }
  return true;
}

/* --------------------------------------------------------------------------
   Utilidades
   -------------------------------------------------------------------------- */

export function sinAcentos(texto) {
  return String(texto).normalize('NFD').replace(/[\u0300-\u036f]/g, '');
}

export function slug(texto, maximo = 28) {
  const limpio = sinAcentos(texto)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return (limpio || 'sin-titulo').slice(0, maximo).replace(/-+$/, '');
}

export function numeroPlano(n) {
  return String(n).padStart(3, '0');
}

export function extensionDe(tipo, nombre = '') {
  const porTipo = {
    'image/jpeg': 'jpg',
    'image/png': 'png',
    'image/webp': 'webp',
    'image/gif': 'gif',
    'image/avif': 'avif',
    'image/svg+xml': 'svg',
    'image/bmp': 'bmp',
  };
  if (porTipo[tipo]) return porTipo[tipo];
  const m = String(nombre).match(/\.([a-z0-9]{2,5})$/i);
  return m ? m[1].toLowerCase() : 'jpg';
}

/** Suma de duraciones declaradas, en segundos. */
export function duracionTotal(doc) {
  return doc.lineas.reduce((suma, l) => suma + (Number(l.duracion) || 0), 0);
}

/* --------------------------------------------------------------------------
   Tiempos del track

   Se marca solo el inicio de cada frase: el fin es el inicio de la siguiente
   frase marcada (o el final del audio). Menos trabajo y menos datos que
   mantener coherentes.
   -------------------------------------------------------------------------- */

export function tiemposDeLineas(doc, duracionAudio = null) {
  const mapa = new Map();
  const lineas = doc.lineas;

  for (let i = 0; i < lineas.length; i++) {
    const inicio = lineas[i].tInicio;
    if (inicio == null) continue;

    let fin = null;
    for (let j = i + 1; j < lineas.length; j++) {
      if (lineas[j].tInicio != null) {
        fin = lineas[j].tInicio;
        break;
      }
    }
    if (fin == null && duracionAudio) fin = duracionAudio;
    mapa.set(lineas[i].id, { inicio, fin });
  }

  return mapa;
}

/** Marca de tiempo legible: 0:12.3 · 2:05.0 */
export function formatearTiempo(segundos) {
  if (segundos == null || !Number.isFinite(Number(segundos))) return '';
  const total = Math.max(0, Number(segundos));
  const minutos = Math.floor(total / 60);
  const resto = total % 60;
  return `${minutos}:${String(Math.floor(resto)).padStart(2, '0')}.${Math.floor((resto % 1) * 10)}`;
}

/** Duración corta para la fila: 3.5 s. */
export function formatearSegundos(segundos) {
  if (segundos == null) return '';
  return `${Number(segundos).toFixed(1)} s`;
}
