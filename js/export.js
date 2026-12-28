/* ==========================================================================
   Entregables.

   Tres salidas, todas locales:
     - ZIP   → las imágenes ya renombradas en orden de montaje + guion.json
     - PDF   → se genera con el diálogo de impresión del navegador (Ctrl+P)
     - JSON  → backup del guion sin imágenes

   El ZIP es el entregable importante: el montajista importa la carpeta y ya
   tiene la secuencia armada, sin tener que ordenar nada a mano.
   ========================================================================== */

import { zipSync, unzipSync, strToU8, strFromU8 } from 'fflate';
import {
  VERSION_ESQUEMA, planosOrdenados, numeroPlano,
  extensionDe, slug, duracionTotal, tiemposDeLineas, formatearTiempo,
} from './model.js';

/* --------------------------------------------------------------------------
   Nombres y textos
   -------------------------------------------------------------------------- */

export function nombreBase(doc) {
  const fecha = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  return `${slug(doc.titulo || 'guion', 40)}-${fecha}`;
}

function nombreDeArchivo(doc, entrada, medio, indice) {
  const ext = extensionDe(medio?.tipo, medio?.nombre);
  const frase = slug(entrada.linea.texto, 22) || 'plano';
  return `imagenes/${numeroPlano(entrada.numero)}_${frase}.${ext}`;
}

export function manifiesto(doc, medios) {
  const pista = doc.pista?.duracion ? doc.pista : null;
  const tiempos = tiemposDeLineas(doc, pista?.duracion ?? null);

  const orden = planosOrdenados(doc).map(entrada => {
    const medio = medios.get(entrada.plano.medioId);
    const tiempo = tiempos.get(entrada.linea.id) ?? null;
    const duracion = tiempo?.fin != null
      ? Number((tiempo.fin - tiempo.inicio).toFixed(2))
      : entrada.linea.duracion ?? null;

    return {
      numero: entrada.numero,
      archivo: nombreDeArchivo(doc, entrada, medio, entrada.numero),
      planoId: entrada.plano.id,
      lineaId: entrada.linea.id,
      medioId: entrada.plano.medioId,
      archivoOriginal: medio?.nombre ?? null,
      seccion: doc.secciones.find(s => s.id === entrada.linea.seccionId)?.etiqueta ?? '',
      linea: entrada.linea.texto,
      instrumental: Boolean(entrada.linea.instrumental),
      rima: entrada.linea.rima || '',
      notaLinea: entrada.linea.nota || '',
      notaPlano: entrada.plano.nota || '',
      inicio: tiempo?.inicio ?? null,
      fin: tiempo?.fin ?? null,
      duracion,
      tInicio: entrada.linea.tInicio ?? null,
    };
  });

  return {
    schemaVersion: VERSION_ESQUEMA,
    generado: new Date().toISOString(),
    titulo: doc.titulo,
    artista: doc.artista,
    bpm: doc.bpm,
    pista: pista ? { nombre: pista.nombre, duracion: pista.duracion } : null,
    totalPlanos: orden.length,
    duracionTotal: duracionTotal(doc),
    orden,
    documento: doc,
  };
}

export function textoMarkdown(doc, medios) {
  const total = duracionTotal(doc);
  const lineas = [];

  lineas.push(`# ${doc.titulo || 'Sin título'}`);
  if (doc.artista) lineas.push(`**${doc.artista}**`);
  lineas.push('');

  // El orden de montaje sale de recorrer las frases y, dentro de cada una, sus
  // planos. Se agrupa por frase para que se lea como un storyboard.
  const orden = planosOrdenados(doc);
  const conPlanos = doc.lineas
    .map(linea => ({
      linea,
      seccion: doc.secciones.find(s => s.id === linea.seccionId),
      planos: orden.filter(e => e.linea.id === linea.id),
    }))
    .filter(bloque => bloque.planos.length);

  const totalPlanos = conPlanos.reduce((n, b) => n + b.planos.length, 0);
  const duracion = doc.pista?.duracion ?? total;
  lineas.push(`_${totalPlanos} planos${duracion ? ` · ~${formatearDuracion(duracion)}` : ''} · exportado el ${new Date().toLocaleDateString('es-CL')}_`);
  lineas.push('');

  const tiempos = tiemposDeLineas(doc, doc.pista?.duracion ?? null);

  let seccionActual = null;
  for (const bloque of conPlanos) {
    if (bloque.seccion?.id !== seccionActual) {
      seccionActual = bloque.seccion?.id ?? null;
      lineas.push('', `## ${bloque.seccion?.etiqueta ?? 'Sin sección'}`, '');
    }

    const tiempo = tiempos.get(bloque.linea.id) ?? null;
    const detalles = [];
    if (tiempo) {
      detalles.push(`${formatearTiempo(tiempo.inicio)} → ${tiempo.fin != null ? formatearTiempo(tiempo.fin) : '—'}`);
      if (tiempo.fin != null) detalles.push(`${(tiempo.fin - tiempo.inicio).toFixed(1)} s`);
    } else if (bloque.linea.duracion) {
      detalles.push(`${bloque.linea.duracion} s`);
    }
    if (bloque.linea.instrumental) detalles.push('instrumental, sin voz');
    else if (bloque.linea.rima) detalles.push(`rima ${bloque.linea.rima}`);

    lineas.push(bloque.linea.instrumental
      ? `### — ${bloque.linea.texto}`
      : `### "${bloque.linea.texto}"`);
    if (detalles.length) lineas.push(`_${detalles.join(' · ')}_`);
    if (bloque.linea.nota) lineas.push(`> ${bloque.linea.nota}`);
    lineas.push('');

    for (const entrada of bloque.planos) {
      const medio = medios.get(entrada.plano.medioId);
      const archivo = nombreDeArchivo(doc, entrada, medio, entrada.numero);
      const nota = entrada.plano.nota ? ` — ${entrada.plano.nota}` : '';
      lineas.push(`- **${numeroPlano(entrada.numero)}** \`${archivo}\`${nota}`);
    }
    lineas.push('');
  }

  return lineas.join('\n');
}

export function textoLeeme(doc, { incluirAudio = false } = {}) {
  const pista = doc.pista;
  const hayTiempos = doc.lineas.some(l => l.tInicio != null);
  const hayInstrumentales = doc.lineas.some(l => l.instrumental);

  return `GUION DE MONTAJE — ${doc.titulo || 'Sin título'}${doc.artista ? ` (${doc.artista})` : ''}
Generado el ${new Date().toLocaleString('es-CL')}

QUÉ HAY EN ESTE ZIP

  imagenes/   Las imágenes, ya renombradas con su número de plano (001, 002…).
              Ese número ES el orden de montaje. No hace falta ordenar nada.
  guion.json  El detalle plano por plano (frase, sección, notas, tiempos)
              más el documento completo por si hay que volver a importarlo.
  guion.md    Lo mismo, en texto que se lee sin programas.
  LEEME.txt   Este archivo.
${incluirAudio && pista ? `  audio/      El track completo (${pista.nombre}), el mismo con el que se marcaron los tiempos.\n` : ''}
CÓMO USARLO

  1. Importa la carpeta imagenes/ en tu editor (Premiere, Resolve, CapCut, etc.).
     El orden alfabético de los nombres es el orden de la secuencia.
  2. Cada archivo corresponde a la frase de la letra indicada en guion.json.
  3. Si un mismo archivo aparece repetido con números distintos, es intencional:
     esa imagen se usa más de una vez.
  4. Las notas de dirección están en "notaLinea" (frase) y "notaPlano" (imagen).
${hayInstrumentales ? `
  5. Las frases marcadas como instrumentales no llevan voz: son tramos donde
     la imagen sostiene sola. En guion.json llevan "instrumental": true.
` : ''}
TIEMPOS

${hayTiempos
    ? `  Cada plano trae "inicio" y "fin" en segundos, medidos sobre el track${pista?.duracion ? ` (${pista.duracion.toFixed(1)} s)` : ''}.
  El fin de una frase es el inicio de la siguiente, así que las marcas
  coinciden con el corte: no hay huecos ni solapamientos.`
    : '  No se marcaron tiempos en este guion: solo hay orden de planos.'}

NOTA

  Las transiciones y los efectos no vienen definidos: se aplican en el editor.
  Aquí solo está la estructura — qué imagen, en qué frase, en qué orden y cuándo.
`;
}

export function formatearDuracion(segundos) {
  const total = Math.max(0, Math.round(Number(segundos) || 0));
  const m = Math.floor(total / 60);
  const s = total % 60;
  return m ? `${m}:${String(s).padStart(2, '0')}` : `${s} s`;
}

/* --------------------------------------------------------------------------
   ZIP de entrega
   -------------------------------------------------------------------------- */

async function redimensionar(blob, lado = 1920) {
  try {
    const mapa = await createImageBitmap(blob);
    const escala = Math.min(1, lado / Math.max(mapa.width, mapa.height));
    if (escala >= 1) {
      mapa.close?.();
      return blob;
    }

    const ancho = Math.max(1, Math.round(mapa.width * escala));
    const alto = Math.max(1, Math.round(mapa.height * escala));
    const lienzo = document.createElement('canvas');
    lienzo.width = ancho;
    lienzo.height = alto;
    lienzo.getContext('2d').drawImage(mapa, 0, 0, ancho, alto);
    mapa.close?.();

    const reducida = await new Promise(ok => lienzo.toBlob(ok, 'image/jpeg', 0.9));
    return reducida ?? blob;
  } catch {
    return blob;
  }
}

export async function construirZip(doc, medios, { reducir = false, audio = null } = {}) {
  const entradas = planosOrdenados(doc);
  const archivos = {};

  for (const entrada of entradas) {
    const medio = medios.get(entrada.plano.medioId);
    if (!medio?.blob) continue;

    const nombre = nombreDeArchivo(doc, entrada, medio, entrada.numero);
    if (archivos[nombre]) continue; // mismo plano repetido: se escribe una vez

    const blob = reducir ? await redimensionar(medio.blob) : medio.blob;
    archivos[nombre] = [new Uint8Array(await blob.arrayBuffer()), { level: 0 }];
  }

  if (audio?.blob) {
    const ext = extensionDe(audio.tipo, audio.nombre);
    archivos[`audio/${slug(audio.nombre.replace(/\.[^.]+$/, ''), 60)}.${ext}`] =
      [new Uint8Array(await audio.blob.arrayBuffer()), { level: 6 }];
  }

  archivos['guion.json'] = strToU8(JSON.stringify(manifiesto(doc, medios), null, 2));
  archivos['guion.md'] = strToU8(textoMarkdown(doc, medios));
  archivos['LEEME.txt'] = strToU8(textoLeeme(doc, { incluirAudio: Boolean(audio?.blob) }));

  const comprimido = zipSync(archivos, { level: 6 });
  return new Blob([comprimido], { type: 'application/zip' });
}

export function exportarJSON(doc, medios) {
  const texto = JSON.stringify(manifiesto(doc, medios), null, 2);
  return new Blob([texto], { type: 'application/json' });
}

/* --------------------------------------------------------------------------
   Importación
   -------------------------------------------------------------------------- */

function normalizarDocumento(doc) {
  if (!doc || typeof doc !== 'object') throw new Error('El archivo no parece un guion de storyboard-letra.');

  const base = {
    schemaVersion: VERSION_ESQUEMA,
    id: doc.id ?? `doc_${Date.now().toString(36)}`,
    titulo: doc.titulo ?? 'Sin título',
    artista: doc.artista ?? '',
    bpm: doc.bpm ?? null,
    pista: doc.pista && typeof doc.pista === 'object' ? doc.pista : null,
    creado: doc.creado ?? new Date().toISOString(),
    actualizado: new Date().toISOString(),
    secciones: Array.isArray(doc.secciones) ? doc.secciones : [],
    lineas: Array.isArray(doc.lineas) ? doc.lineas : [],
    medios: Array.isArray(doc.medios) ? doc.medios : [],
    planos: Array.isArray(doc.planos) ? doc.planos : [],
  };

  if (!base.secciones.length) {
    base.secciones = [{ id: 'seccion_importada', etiqueta: 'General', color: '#d8ff3e' }];
  }
  for (const linea of base.lineas) {
    linea.seccionId ??= base.secciones[0].id;
    linea.rima ??= '';
    linea.nota ??= '';
    linea.instrumental ??= false;
    linea.duracion ??= null;
    linea.tInicio ??= null;
    linea.tFin ??= null;
  }

  return base;
}

/**
 * Acepta el ZIP de entrega o un JSON suelto.
 * Devuelve { documento, medios: [{ id, blob }], aviso }.
 */
export async function importarArchivo(archivo) {
  const esZip = /\.zip$/i.test(archivo.name) || archivo.type === 'application/zip';

  if (!esZip) {
    const texto = await archivo.text();
    const json = JSON.parse(texto);
    const documento = normalizarDocumento(json.documento ?? json);
    return {
      documento,
      medios: [],
      aviso: documento.medios.length
        ? 'Guion importado sin imágenes: este JSON no las incluye.'
        : 'Guion importado.',
    };
  }

  const datos = new Uint8Array(await archivo.arrayBuffer());
  let contenido;
  try {
    contenido = unzipSync(datos);
  } catch {
    throw new Error('No pude leer el ZIP. ¿Está dañado?');
  }

  const entradaJson = Object.keys(contenido).find(n => /(^|\/)guion\.json$/i.test(n))
    ?? Object.keys(contenido).find(n => /\.json$/i.test(n));

  if (!entradaJson) throw new Error('El ZIP no tiene guion.json: no parece un backup de storyboard-letra.');

  const crudo = JSON.parse(strFromU8(contenido[entradaJson]));
  const documento = normalizarDocumento(crudo.documento ?? crudo);

  // Empareja las imágenes del zip con los medios del documento.
  const medios = [];
  const porRuta = new Map();
  for (const [ruta, bytes] of Object.entries(contenido)) {
    if (ruta.endsWith('/')) continue;
    if (!/\.(jpe?g|png|webp|gif|avif|bmp|svg)$/i.test(ruta)) continue;
    porRuta.set(ruta, bytes);
    porRuta.set(ruta.split('/').pop(), bytes);
  }

  const orden = Array.isArray(crudo.orden) ? crudo.orden : [];
  for (const item of orden) {
    const bytes = porRuta.get(item.archivo) ?? porRuta.get(item.archivo?.split('/').pop());
    if (!bytes) continue;
    const id = item.medioId;
    if (!id || medios.some(m => m.id === id)) continue;
    medios.push({ id, blob: new Blob([bytes]) });
  }

  const faltantes = documento.medios
    .filter(m => documento.planos.some(p => p.medioId === m.id))
    .filter(m => !medios.some(x => x.id === m.id)).length;

  // La biblioteca del backup puede traer imágenes que no están en ningún plano
  // (reservas, variantes). Se restauran si el archivo viene en el ZIP.
  for (const medio of documento.medios) {
    if (medios.some(x => x.id === medio.id)) continue;
    const bytes = porRuta.get(`imagenes/${medio.nombre}`) ?? porRuta.get(medio.nombre);
    if (!bytes) continue;
    medios.push({ id: medio.id, blob: new Blob([bytes], { type: medio.tipo }) });
  }

  // Las que no vinieron y tampoco se usan no tienen sentido como huecos.
  if (medios.length) {
    const referenciados = new Set(documento.planos.map(p => p.medioId));
    documento.medios = documento.medios.filter(m =>
      referenciados.has(m.id) || medios.some(x => x.id === m.id));
  }

  // El audio es opcional en el ZIP: si viene, se restaura junto al guion.
  let audio = null;
  const entradaAudio = Object.keys(contenido).find(n => /(^|\/)audio\/[^/]+$/i.test(n));
  if (entradaAudio) {
    const nombre = entradaAudio.split('/').pop();
    audio = {
      nombre,
      tipo: tipoDeAudio(nombre),
      blob: new Blob([contenido[entradaAudio]], { type: tipoDeAudio(nombre) }),
    };
  }

  return {
    documento,
    medios,
    audio,
    aviso: faltantes
      ? `Guion importado con ${medios.length} imágenes; faltan ${faltantes}.`
      : `Guion importado con ${medios.length} imágenes.`,
  };
}

function tipoDeAudio(nombre) {
  const ext = nombre.split('.').pop()?.toLowerCase();
  const tipos = {
    mp3: 'audio/mpeg', wav: 'audio/wav', ogg: 'audio/ogg', oga: 'audio/ogg',
    m4a: 'audio/mp4', aac: 'audio/aac', flac: 'audio/flac', opus: 'audio/opus',
    webm: 'audio/webm',
  };
  return tipos[ext] ?? 'audio/mpeg';
}

/* --------------------------------------------------------------------------
   Descarga
   -------------------------------------------------------------------------- */

export function descargar(blob, nombre) {
  const url = URL.createObjectURL(blob);
  const enlace = document.createElement('a');
  enlace.href = url;
  enlace.download = nombre;
  document.body.appendChild(enlace);
  enlace.click();
  enlace.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}
