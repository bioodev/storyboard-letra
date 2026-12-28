/* ==========================================================================
   storyboard-letra — interfaz

   Sin build: Preact + htm por importmap (ver index.html).
   El estado es un único documento JSON; las imágenes viven en `medios` como
   Map(id → { blob, url, miniatura }) y los blobs en IndexedDB.
   ========================================================================== */

import { h, render } from 'preact';
import { useState, useEffect, useRef, useMemo, useCallback } from 'preact/hooks';
import htm from 'htm';

import {
  documentoVacio, nuevoId, leerLetra, planosOrdenados,
  agregarPlano, moverPlano, quitarPlano, vaciarLinea, moverLinea,
  agregarLineaDespues, quitarLinea, dividirLinea, agregarSeccion, quitarSeccion,
  usosDeMedio, duracionTotal, tiemposDeLineas,
} from './model.js';
import {
  cargarDocumento, guardarDocumento, guardarMedio, leerTodosLosMedios,
  borrarMedio, borrarTodo, usoAproximado,
  leerPista, guardarPista, borrarPista,
} from './db.js';
import { crearArrastre } from './dnd.js';
import { Icono } from './iconos.js';
import { Fila, Visor, Bienvenida, Transporte } from './vistas.js';
import {
  construirZip, exportarJSON, importarArchivo, descargar, nombreBase,
  formatearDuracion,
} from './export.js';

const html = htm.bind(h);

const ZOOMS = { s: 96, m: 128, l: 180 };
const NOMBRE_ZOOM = { s: 'S', m: 'M', l: 'L' };



/* --------------------------------------------------------------------------
   Utilidades de imagen
   -------------------------------------------------------------------------- */

async function miniaturaDe(archivo, lado = 520) {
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
   App
   -------------------------------------------------------------------------- */

function App() {
  const [doc, setDoc] = useState(null);
  const [medios, setMedios] = useState(() => new Map());
  const [estado, setEstado] = useState('listo');
  const [aviso, setAviso] = useState(null);
  const [zoom, setZoom] = useState(() => leerPreferencia('sl:zoom', 'm'));
  const [tema, setTema] = useState(() => leerPreferencia('sl:tema', 'oscuro'));
  const [reducir, setReducir] = useState(() => leerPreferencia('sl:reducir', 'no') === 'si');
  const [incluirAudio, setIncluirAudio] = useState(() => leerPreferencia('sl:audiozip', 'no') === 'si');
  const [pista, setPista] = useState(null);
  const [tiempo, setTiempo] = useState(0);
  const [reproduciendo, setReproduciendo] = useState(false);
  const [menu, setMenu] = useState(false);
  const [visor, setVisor] = useState(null);
  const [soltandoArchivos, setSoltandoArchivos] = useState(false);
  const [uso, setUso] = useState(0);
  const [ocupado, setOcupado] = useState(false);
  const [importando, setImportando] = useState(null);

  const docRef = useRef(null);
  const historial = useRef({ pasado: [], futuro: [] });
  const edicion = useRef({ activa: false, respaldo: null });
  const entradaArchivos = useRef(null);
  const entradaImportar = useRef(null);
  const entradaAudio = useRef(null);
  const audioRef = useRef(null);
  const lineaEnFoco = useRef(null);

  docRef.current = doc;

  /* ---------- Derivados ---------- */

  const orden = useMemo(() => (doc ? planosOrdenados(doc) : []), [doc]);

  const porLinea = useMemo(() => {
    const mapa = new Map();
    for (const entrada of orden) {
      const lista = mapa.get(entrada.linea.id);
      if (lista) lista.push(entrada);
      else mapa.set(entrada.linea.id, [entrada]);
    }
    return mapa;
  }, [orden]);

  const seccionesPorId = useMemo(
    () => new Map((doc?.secciones ?? []).map(s => [s.id, s])),
    [doc],
  );

  const entradaVisor = visor != null ? orden.find(e => e.numero === visor) : null;

  useEffect(() => {
    if (visor != null && !entradaVisor) setVisor(null);
  }, [visor, entradaVisor]);

  const duracionAudio = pista?.duracion ?? doc?.pista?.duracion ?? null;

  // Inicio y fin de cada frase marcada (el fin es el inicio de la siguiente).
  const tiempos = useMemo(
    () => (doc ? tiemposDeLineas(doc, duracionAudio) : new Map()),
    [doc, duracionAudio],
  );

  const lineaActivaId = useMemo(() => {
    if (!tiempos.size) return null;
    for (const [id, tramo] of tiempos) {
      if (tiempo >= tramo.inicio && (tramo.fin == null || tiempo < tramo.fin)) return id;
    }
    return null;
  }, [tiempos, tiempo]);

  /* ---------- Estado y persistencia ---------- */

  const mostrarAviso = useCallback((texto, esError = false) => {
    setAviso({ texto, esError, id: Date.now() });
  }, []);

  useEffect(() => {
    let vivo = true;

    (async () => {
      try {
        const guardado = await cargarDocumento();
        const registros = await leerTodosLosMedios();
        const pistaGuardada = await leerPista();
        const mapa = new Map();

        for (const registro of registros) {
          mapa.set(registro.id, {
            id: registro.id,
            blob: registro.blob,
            url: URL.createObjectURL(registro.blob),
            miniatura: URL.createObjectURL(registro.miniatura ?? registro.blob),
            nombre: registro.nombre ?? 'imagen',
            tipo: registro.tipo ?? registro.blob?.type ?? '',
            ancho: registro.ancho ?? null,
            alto: registro.alto ?? null,
          });
        }

        if (!vivo) return;
        setMedios(mapa);
        if (pistaGuardada?.blob) {
          setPista({
            ...pistaGuardada,
            url: URL.createObjectURL(pistaGuardada.blob),
          });
        }
        setDoc(guardado ?? documentoVacio());
        setEstado('guardado');
      } catch (error) {
        if (!vivo) return;
        setDoc(documentoVacio());
        mostrarAviso(error.message, true);
      }
    })();

    usoAproximado().then(bytes => vivo && setUso(bytes));
    return () => { vivo = false; };
  }, [mostrarAviso]);

  // Autoguardado
  useEffect(() => {
    if (!doc) return;
    setEstado('guardando');
    const temporizador = setTimeout(async () => {
      try {
        await guardarDocumento(doc);
        setEstado('guardado');
      } catch (error) {
        setEstado('error');
        mostrarAviso(error.message, true);
      }
    }, 450);
    return () => clearTimeout(temporizador);
  }, [doc, mostrarAviso]);

  useEffect(() => {
    document.documentElement.dataset.tema = tema;
    guardarPreferencia('sl:tema', tema);
  }, [tema]);

  useEffect(() => {
    guardarPreferencia('sl:zoom', zoom);
  }, [zoom]);

  useEffect(() => {
    const titulo = doc?.titulo?.trim();
    document.title = titulo && titulo !== 'Sin título'
      ? `${titulo} — storyboard`
      : 'storyboard-letra';
  }, [doc?.titulo]);

  useEffect(() => {
    guardarPreferencia('sl:reducir', reducir ? 'si' : 'no');
  }, [reducir]);

  useEffect(() => {
    if (!aviso) return;
    const temporizador = setTimeout(() => setAviso(null), 3600);
    return () => clearTimeout(temporizador);
  }, [aviso]);

  /* ---------- Mutaciones ---------- */

  const aplicar = useCallback((fn, { historial: conHistorial = true } = {}) => {
    setDoc(prev => {
      if (!prev) return prev;
      if (conHistorial) {
        historial.current.pasado.push(prev);
        if (historial.current.pasado.length > 100) historial.current.pasado.shift();
        historial.current.futuro.length = 0;
      }
      const copia = structuredClone(prev);
      fn(copia);
      copia.actualizado = new Date().toISOString();
      return copia;
    });
  }, []);

  // Edición de texto: un solo punto de deshacer por campo tocado.
  const abrirEdicion = useCallback(() => {
    edicion.current = { activa: true, respaldo: docRef.current };
  }, []);

  const cerrarEdicion = useCallback(() => {
    edicion.current.activa = false;
    edicion.current.respaldo = null;
  }, []);

  const editar = useCallback((fn) => {
    if (edicion.current.activa && edicion.current.respaldo) {
      historial.current.pasado.push(edicion.current.respaldo);
      if (historial.current.pasado.length > 100) historial.current.pasado.shift();
      historial.current.futuro.length = 0;
      edicion.current.respaldo = null;
    }
    aplicar(fn, { historial: false });
  }, [aplicar]);

  const deshacer = useCallback(() => {
    const anterior = historial.current.pasado.pop();
    if (!anterior) return;
    setDoc(actual => {
      if (actual) historial.current.futuro.push(actual);
      return anterior;
    });
  }, []);

  const rehacer = useCallback(() => {
    const siguiente = historial.current.futuro.pop();
    if (!siguiente) return;
    setDoc(actual => {
      if (actual) historial.current.pasado.push(actual);
      return siguiente;
    });
  }, []);

  /* ---------- Arrastrar y soltar ---------- */

  useEffect(() => crearArrastre({
    moverLinea: (id, indice) => aplicar(d => moverLinea(d, id, indice)),
    moverPlano: (id, lineaId, indice) => aplicar(d => moverPlano(d, id, lineaId, indice)),
    agregarDesdeMedio: (medioId, lineaId, indice) => aplicar(d => agregarPlano(d, lineaId, medioId, indice)),
  }), [aplicar]);

  /* ---------- Imágenes ---------- */

  const agregarArchivos = useCallback(async (archivos, { lineaId = null, indice = null } = {}) => {
    const esImagen = (archivo) => archivo.type.startsWith('image/')
      || /\.(jpe?g|png|webp|gif|avif|bmp|svg)$/i.test(archivo.name ?? '');

    const lista = [...archivos].filter(esImagen);
    if (!lista.length) {
      mostrarAviso('Esos archivos no son imágenes.', true);
      return;
    }

    const nuevos = [];
    const fallidos = [];

    for (const archivo of lista) {
      try {
        const { mini, ancho, alto } = await miniaturaDe(archivo);
        const id = nuevoId('medio');
        await guardarMedio(id, archivo, mini, {
          nombre: archivo.name,
          tipo: archivo.type,
          ancho,
          alto,
          bytes: archivo.size,
        });

        nuevos.push({
          id,
          blob: archivo,
          url: URL.createObjectURL(archivo),
          miniatura: URL.createObjectURL(mini),
          nombre: archivo.name,
          tipo: archivo.type,
          ancho,
          alto,
        });
      } catch {
        fallidos.push(archivo.name);
      }
    }

    if (nuevos.length) {
      setMedios(prev => {
        const copia = new Map(prev);
        for (const nuevo of nuevos) copia.set(nuevo.id, nuevo);
        return copia;
      });

      aplicar(d => {
        nuevos.forEach((nuevo, i) => {
          d.medios.push({
            id: nuevo.id,
            nombre: nuevo.nombre,
            tipo: nuevo.tipo,
            ancho: nuevo.ancho,
            alto: nuevo.alto,
            bytes: nuevo.blob.size,
            creado: new Date().toISOString(),
          });
          if (lineaId) agregarPlano(d, lineaId, nuevo.id, indice == null ? null : indice + i);
        });
      });

      const n = nuevos.length;
      mostrarAviso(lineaId
        ? `${n} imagen${n === 1 ? '' : 'es'} añadida${n === 1 ? '' : 's'} a la frase.`
        : `${n} imagen${n === 1 ? '' : 'es'} en la biblioteca. Arrástrala a una frase.`);
    }

    if (fallidos.length) mostrarAviso(`No pude leer: ${fallidos.join(', ')}`, true);
    usoAproximado().then(setUso);
  }, [aplicar, mostrarAviso]);

  const agregarRef = useRef(agregarArchivos);
  agregarRef.current = agregarArchivos;
  const importarRef = useRef(null);

  // Pegar imágenes con Ctrl+V
  useEffect(() => {
    const alPegar = (e) => {
      const archivos = [...(e.clipboardData?.files ?? [])].filter(f => f.type.startsWith('image/'));
      if (!archivos.length) return;
      e.preventDefault();
      agregarRef.current(archivos, { lineaId: lineaEnFoco.current ?? null });
    };
    document.addEventListener('paste', alPegar);
    return () => document.removeEventListener('paste', alPegar);
  }, []);

  useEffect(() => {
    document.body.classList.toggle('arrastrando-archivos', soltandoArchivos);
  }, [soltandoArchivos]);

  // Archivos arrastrados desde el escritorio
  useEffect(() => {
    const sobre = (e) => {
      if (!e.dataTransfer?.types?.includes('Files')) return;
      e.preventDefault();
      setSoltandoArchivos(true);
    };
    const sale = (e) => {
      if (e.relatedTarget) return;
      setSoltandoArchivos(false);
    };
    const suelta = (e) => {
      const archivos = [...(e.dataTransfer?.files ?? [])];
      if (!archivos.length) return;
      e.preventDefault();
      setSoltandoArchivos(false);

      // Un ZIP (o un JSON) se importa como guion; el resto son imágenes.
      const guion = archivos.find(a => /\.(zip|json)$/i.test(a.name));
      if (guion) {
        importarRef.current(guion);
        return;
      }

      const zona = e.target.closest?.('[data-linea]');
      agregarRef.current(archivos, {
        lineaId: zona?.dataset.linea ?? null,
      });
    };

    window.addEventListener('dragover', sobre);
    window.addEventListener('dragleave', sale);
    window.addEventListener('drop', suelta);
    return () => {
      window.removeEventListener('dragover', sobre);
      window.removeEventListener('dragleave', sale);
      window.removeEventListener('drop', suelta);
    };
  }, []);

  const abrirSelector = useCallback((lineaId = null, indice = null) => {
    lineaEnFoco.current = lineaId;
    if (entradaArchivos.current) {
      entradaArchivos.current.dataset.linea = lineaId ?? '';
      entradaArchivos.current.dataset.indice = indice ?? '';
      entradaArchivos.current.value = '';
      entradaArchivos.current.click();
    }
  }, []);

  const alElegirArchivos = (e) => {
    const archivos = [...(e.currentTarget.files ?? [])];
    const lineaId = e.currentTarget.dataset.linea || null;
    const indice = e.currentTarget.dataset.indice ? Number(e.currentTarget.dataset.indice) : null;
    e.currentTarget.value = '';
    if (archivos.length) agregarArchivos(archivos, { lineaId, indice });
  };

  const borrarMedioDeBiblioteca = async (medioId) => {
    if (!doc) return;
    const usos = usosDeMedio(doc, medioId);
    if (usos && !confirm(`Esta imagen se usa en ${usos} plano(s). ¿Quitarla de la biblioteca y de esos planos?`)) return;

    await borrarMedio(medioId);
    setMedios(prev => {
      const copia = new Map(prev);
      const entrada = copia.get(medioId);
      if (entrada) {
        URL.revokeObjectURL(entrada.url);
        URL.revokeObjectURL(entrada.miniatura);
      }
      copia.delete(medioId);
      return copia;
    });
    aplicar(d => {
      d.medios = d.medios.filter(m => m.id !== medioId);
      d.planos = d.planos.filter(p => p.medioId !== medioId);
    });
    mostrarAviso('Imagen quitada.');
    usoAproximado().then(setUso);
  };

  /* ---------- El track: cargar, mover, marcar ---------- */

  const elegirAudio = useCallback(() => {
    if (entradaAudio.current) {
      entradaAudio.current.value = '';
      entradaAudio.current.click();
    }
  }, []);

  const alElegirAudio = async (e) => {
    const archivo = e.currentTarget.files?.[0];
    e.currentTarget.value = '';
    if (!archivo) return;

    if (!archivo.type.startsWith('audio/')) {
      mostrarAviso('Ese archivo no es audio.', true);
      return;
    }

    const url = URL.createObjectURL(archivo);
    if (pista?.url) URL.revokeObjectURL(pista.url);
    setPista({ blob: archivo, url, nombre: archivo.name, tipo: archivo.type, duracion: null });
    setTiempo(0);
    setReproduciendo(false);

    try {
      await guardarPista({ blob: archivo, nombre: archivo.name, tipo: archivo.type });
    } catch (error) {
      mostrarAviso(error.message, true);
    }

    aplicar(d => {
      d.pista = { nombre: archivo.name, tipo: archivo.type, duracion: null };
    });
    mostrarAviso('Track cargado. Presiona play y marca cada frase con Alt+M.');
  };

  const alCargarMetadatos = (e) => {
    const duracion = e.currentTarget.duration;
    if (!Number.isFinite(duracion)) return;
    setPista(actual => (actual ? { ...actual, duracion } : actual));
    const guardada = docRef.current?.pista?.duracion ?? 0;
    if (Math.abs(guardada - duracion) > 0.01) {
      aplicar(d => { d.pista = { ...(d.pista ?? {}), duracion: Number(duracion.toFixed(3)) }; }, { historial: false });
    }
  };

  const quitarAudio = async () => {
    if (!confirm('¿Quitar el track? Las marcas de tiempo de la letra se conservan.')) return;
    audioRef.current?.pause();
    if (pista?.url) URL.revokeObjectURL(pista.url);
    setPista(null);
    setTiempo(0);
    setReproduciendo(false);
    await borrarPista();
    aplicar(d => { d.pista = null; });
    mostrarAviso('Track quitado.');
  };

  const alternarReproduccion = useCallback(() => {
    const audio = audioRef.current;
    if (!audio) return;
    if (audio.paused) {
      audio.play().catch(() => mostrarAviso('El navegador no permitió reproducir. Inténtalo otra vez.', true));
    } else {
      audio.pause();
    }
  }, [mostrarAviso]);

  const buscarTiempo = useCallback((segundos) => {
    const audio = audioRef.current;
    if (!audio) return;
    const limite = Number.isFinite(audio.duration) ? audio.duration : segundos;
    audio.currentTime = Math.max(0, Math.min(segundos, limite));
    setTiempo(audio.currentTime);
  }, []);

  const irATiempo = useCallback((segundos) => {
    const audio = audioRef.current;
    if (!audio) return;
    buscarTiempo(segundos);
    audio.play().catch(() => { /* sin gesto de usuario, se queda en pausa */ });
  }, [buscarTiempo]);

  const marcarLinea = useCallback((lineaId) => {
    const audio = audioRef.current;
    if (!audio || !Number.isFinite(audio.currentTime)) {
      mostrarAviso('Primero carga el track.', true);
      return;
    }
    const marca = Number(audio.currentTime.toFixed(2));
    aplicar(d => {
      const linea = d.lineas.find(l => l.id === lineaId);
      if (linea) linea.tInicio = marca;
    });
  }, [aplicar, mostrarAviso]);

  const limpiarMarca = useCallback((lineaId) => {
    aplicar(d => {
      const linea = d.lineas.find(l => l.id === lineaId);
      if (linea) linea.tInicio = null;
    });
  }, [aplicar]);

  /* ---------- Exportar / importar ---------- */

  const exportarZip = async () => {
    if (!doc) return;
    if (!doc.planos.length) {
      mostrarAviso('Todavía no hay planos que exportar.', true);
      return;
    }

    setOcupado(true);
    await new Promise(r => setTimeout(r, 80)); // deja pintar el estado

    try {
      const audio = incluirAudio && pista?.blob
        ? { blob: pista.blob, nombre: pista.nombre, tipo: pista.tipo }
        : null;
      const zip = await construirZip(doc, medios, { reducir, audio });
      descargar(zip, `${nombreBase(doc)}.zip`);
      mostrarAviso('ZIP listo: imágenes numeradas en orden de montaje.');
    } catch (error) {
      mostrarAviso(error.message, true);
    } finally {
      setOcupado(false);
    }
  };

  const exportarSoloJson = () => {
    if (!doc) return;
    descargar(exportarJSON(doc, medios), `${nombreBase(doc)}.json`);
    mostrarAviso('Backup JSON descargado.');
  };

  const importarDesdeArchivo = async (archivo) => {
    if (!archivo) return;

    try {
      const { documento, medios: nuevos, audio, aviso: texto } = await importarArchivo(archivo);

      if (doc?.planos.length && !confirm('Importar reemplaza el guion actual. ¿Continuar?')) return;

      setOcupado(true);
      setImportando({ hechos: 0, total: nuevos.length });

      // Guarda las imágenes que vengan en el ZIP.
      const mapa = new Map();
      for (let i = 0; i < nuevos.length; i++) {
        const { id, blob } = nuevos[i];
        const { mini, ancho, alto } = await miniaturaDe(blob);
        const nombre = documento.medios.find(m => m.id === id)?.nombre ?? 'imagen';
        await guardarMedio(id, blob, mini, { nombre, tipo: blob.type, ancho, alto, bytes: blob.size });
        mapa.set(id, {
          id,
          blob,
          url: URL.createObjectURL(blob),
          miniatura: URL.createObjectURL(mini),
          nombre,
          tipo: blob.type,
          ancho,
          alto,
        });
        if (i % 4 === 0) setImportando({ hechos: i + 1, total: nuevos.length });
      }

      for (const entrada of medios.values()) {
        URL.revokeObjectURL(entrada.url);
        URL.revokeObjectURL(entrada.miniatura);
      }

      // El track puede venir dentro del ZIP; si no, se conserva el que hubiera.
      if (audio) {
        if (pista?.url) URL.revokeObjectURL(pista.url);
        await guardarPista(audio);
        setPista({ ...audio, url: URL.createObjectURL(audio.blob), duracion: null });
        setTiempo(0);
        setReproduciendo(false);
      } else if (documento.pista && pista && documento.pista.nombre !== pista.nombre) {
        // El backup traía otro track y no venía el audio: no mezclar.
        if (pista.url) URL.revokeObjectURL(pista.url);
        setPista(null);
        setTiempo(0);
        setReproduciendo(false);
      }

      setMedios(mapa);
      setDoc(documento);
      mostrarAviso(texto);
      usoAproximado().then(setUso);
    } catch (error) {
      mostrarAviso(`No pude importar: ${error.message}`, true);
    } finally {
      setImportando(null);
      setOcupado(false);
    }
  };

  importarRef.current = importarDesdeArchivo;

  const alElegirImportar = (e) => {
    const archivo = e.currentTarget.files?.[0];
    e.currentTarget.value = '';
    if (archivo) importarDesdeArchivo(archivo);
  };

  const limpiarTodo = async () => {
    if (!confirm('Se borra el guion y las imágenes de este navegador. Exporta antes un ZIP si quieres conservarlo. ¿Continuar?')) return;
    await borrarTodo();
    for (const entrada of medios.values()) {
      URL.revokeObjectURL(entrada.url);
      URL.revokeObjectURL(entrada.miniatura);
    }
    if (pista?.url) URL.revokeObjectURL(pista.url);
    audioRef.current?.pause();
    historial.current = { pasado: [], futuro: [] };
    setMedios(new Map());
    setPista(null);
    setTiempo(0);
    setReproduciendo(false);
    setDoc(documentoVacio());
    setUso(0);
    mostrarAviso('Todo borrado. Empiezas de cero.');
  };

  /* ---------- Atajos ---------- */

  useEffect(() => {
    const alTeclear = (e) => {
      const meta = e.ctrlKey || e.metaKey;
      const escribiendo = /^(INPUT|TEXTAREA|SELECT)$/.test(e.target?.tagName);

      if (meta && e.key.toLowerCase() === 'z') {
        if (escribiendo && document.activeElement?.tagName === 'TEXTAREA') return;
        e.preventDefault();
        if (e.shiftKey) rehacer();
        else deshacer();
      }

      if (meta && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        rehacer();
      }

      // Alt+M: marca el inicio de la frase enfocada con el tiempo del audio.
      if (e.altKey && !meta && e.key.toLowerCase() === 'm') {
        e.preventDefault();
        if (lineaEnFoco.current) marcarLinea(lineaEnFoco.current);
      }

      // Espacio: play/pausa, salvo que se esté escribiendo o sobre un botón.
      if (e.code === 'Space' && !/^(INPUT|TEXTAREA|SELECT|BUTTON)$/.test(e.target?.tagName)) {
        e.preventDefault();
        alternarReproduccion();
      }

      if (e.key === 'Escape' && menu) setMenu(false);

      if (visor != null) {
        if (e.key === 'ArrowRight') setVisor(v => Math.min(orden.length, v + 1));
        if (e.key === 'ArrowLeft') setVisor(v => Math.max(1, v - 1));
        if (e.key === 'Escape') setVisor(null);
      }
    };

    window.addEventListener('keydown', alTeclear);
    return () => window.removeEventListener('keydown', alTeclear);
  }, [deshacer, rehacer, menu, visor, orden.length, marcarLinea, alternarReproduccion]);

  if (!doc) {
    return html`<div class="app"><p class="cargando">Abriendo el guion…</p></div>`;
  }

  const totalPlanos = orden.length;
  const totalSegundos = duracionTotal(doc);

  /* ---------- Guion ---------- */

  const bloques = [];
  let seccionAnterior = null;

  for (const linea of doc.lineas) {
    if (linea.seccionId !== seccionAnterior) {
      const seccion = seccionesPorId.get(linea.seccionId);
      const deSeccion = doc.lineas.filter(l => l.seccionId === linea.seccionId).length;
      bloques.push(html`
        <div class="seccion" key=${`sec-${linea.id}`} style=${`--color:${seccion?.color ?? 'var(--acento)'}`}>
          <span class="seccion__punto"></span>
          <span class="seccion__nombre">${seccion?.etiqueta ?? 'Sin sección'}</span>
          <span class="seccion__regla"></span>
          <span class="seccion__cuenta">${deSeccion} frase${deSeccion === 1 ? '' : 's'}</span>
        </div>
      `);
      seccionAnterior = linea.seccionId;
    }

    bloques.push(html`
      <${Fila}
        key=${linea.id}
        linea=${linea}
        color=${seccionesPorId.get(linea.seccionId)?.color}
        entradas=${porLinea.get(linea.id) ?? []}
        secciones=${doc.secciones}
        medios=${medios}
        orden=${orden}
        activa=${linea.id === lineaActivaId}
        marca=${tiempos.get(linea.id) ?? null}
        hayTrack=${Boolean(pista)}
        onMarcar=${marcarLinea}
        onIrATiempo=${irATiempo}
        onLimpiarMarca=${limpiarMarca}
        onVer=${setVisor}
        onAbrirArchivos=${abrirSelector}
        onEditar=${editar}
        onAbrirEdicion=${abrirEdicion}
        onCerrarEdicion=${cerrarEdicion}
        onAplicar=${aplicar}
        onAviso=${mostrarAviso}
        onFocoLinea=${(id) => { lineaEnFoco.current = id; }}
      />
    `);
  }

  /* ---------- Render ---------- */

  return html`
    <div class="app" style=${`--miniatura:${ZOOMS[zoom]}px`}>
      <header class="cabecera">
        <div class="marca">
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <rect x="3" y="10" width="5" height="10" rx="1.5" fill="#d8ff3e" />
            <rect x="9.5" y="4" width="5" height="16" rx="1.5" fill="#d8ff3e" />
            <rect x="16" y="13" width="5" height="7" rx="1.5" fill="#d8ff3e" />
          </svg>
          <b>storyboard</b>
        </div>

        <div class="track">
          <input
            class="track__titulo"
            value=${doc.titulo}
            placeholder="Título del track"
            aria-label="Título del track"
            onFocus=${abrirEdicion}
            onBlur=${cerrarEdicion}
            onInput=${e => editar(d => { d.titulo = e.currentTarget.value; })}
          />
          <input
            class="track__artista"
            value=${doc.artista}
            placeholder="artista"
            aria-label="Artista"
            onFocus=${abrirEdicion}
            onBlur=${cerrarEdicion}
            onInput=${e => editar(d => { d.artista = e.currentTarget.value; })}
          />
        </div>

        <div class="acciones">
          <span class="estado" data-estado=${ocupado ? 'guardando' : estado} title="Se guarda solo en este navegador">
            ${ocupado ? 'Exportando…' : textoEstado(estado)}
          </span>

          <button class="btn btn--icono btn--fantasma" title="Deshacer (Ctrl+Z)" onClick=${deshacer}>
            <${Icono} nombre="deshacer" />
          </button>
          <button class="btn btn--icono btn--fantasma" title="Rehacer (Ctrl+Shift+Z)" onClick=${rehacer}>
            <${Icono} nombre="rehacer" />
          </button>

          <button
            class="btn btn--icono btn--fantasma"
            title="Tamaño de las miniaturas"
            onClick=${() => setZoom(z => (z === 's' ? 'm' : z === 'm' ? 'l' : 's'))}
          >${NOMBRE_ZOOM[zoom]}</button>

          <button
            class="btn btn--icono btn--fantasma"
            title=${tema === 'oscuro' ? 'Tema claro' : 'Tema oscuro'}
            onClick=${() => setTema(t => (t === 'oscuro' ? 'claro' : 'oscuro'))}
          >
            <${Icono} nombre=${tema === 'oscuro' ? 'sol' : 'luna'} />
          </button>

          <div class="menu">
            <button
              class="btn btn--icono"
              title="Más acciones"
              aria-expanded=${menu}
              onClick=${() => setMenu(v => !v)}
            ><${Icono} nombre="menu" /></button>

            ${menu && html`
              <div class="menu__panel">
                <button class="menu__item" onClick=${() => { setMenu(false); entradaImportar.current?.click(); }}>
                  <${Icono} nombre="subir" /> Importar ZIP o JSON
                </button>
                <button class="menu__item" onClick=${() => { setMenu(false); exportarSoloJson(); }}>
                  <${Icono} nombre="descargar" /> Backup solo JSON
                </button>
                <button class="menu__item menu__item--peligro" onClick=${() => { setMenu(false); limpiarTodo(); }}>
                  <${Icono} nombre="basura" /> Borrar todo
                </button>
              </div>
            `}
          </div>

          <button class="btn" title="Imprimir o guardar como PDF (Ctrl+P)" onClick=${() => window.print()}>
            <${Icono} nombre="imprimir" /> PDF
          </button>

          <button class="btn btn--acento" title="Descargar el ZIP con las imágenes en orden" onClick=${exportarZip}>
            <${Icono} nombre="descargar" /> ZIP
          </button>
        </div>
      </header>

      <main class="cuerpo">
        <section class="guion" aria-label="Guion visual">
          <div class="impreso">
            <h1>${doc.titulo || 'Sin título'}</h1>
            <div class="meta">
              ${doc.artista && html`<span>${doc.artista}</span>`}
              <span>${totalPlanos} plano${totalPlanos === 1 ? '' : 's'}</span>
              ${totalSegundos ? html`<span>~${formatearDuracion(totalSegundos)}</span>` : null}
              <span>${new Date().toLocaleDateString('es-CL')}</span>
            </div>
            <p class="regla">
              Se lee de arriba hacia abajo. El número de cada imagen es su orden de montaje.
            </p>
          </div>

          ${doc.lineas.length === 0
            ? html`<${Bienvenida}
                onCrear=${(texto) => aplicar(d => {
                  const { secciones, lineas } = leerLetra(texto, d);
                  d.secciones = secciones;
                  d.lineas = lineas;
                  d.planos = [];
                })}
                onImportar=${() => entradaImportar.current?.click()}
                onAbrirArchivos=${() => abrirSelector()}
              />`
            : bloques}

          ${doc.lineas.length > 0 && html`
            <button
              class="btn btn--fantasma btn-anadir-frase"
              onClick=${() => {
                const ultima = doc.lineas[doc.lineas.length - 1];
                const nuevaId = nuevoId('linea');
                aplicar(d => { agregarLineaDespues(d, ultima.id).id = nuevaId; });
                requestAnimationFrame(() => {
                  document.querySelector(`[data-linea="${nuevaId}"] textarea`)?.focus();
                });
              }}
            >＋ Agregar frase al final</button>
          `}
        </section>

        <aside class="lateral" aria-label="Biblioteca y estructura">
          <div class="lateral__bloque">
            <h2 class="lateral__titulo">Estructura <span>${doc.lineas.length} frase${doc.lineas.length === 1 ? '' : 's'}</span></h2>

            ${doc.secciones.map(seccion => html`
              <div class="seccion-fila" key=${seccion.id}>
                <span class="seccion__punto" style=${`--color:${seccion.color}`}></span>
                <input
                  class="campo"
                  value=${seccion.etiqueta}
                  aria-label="Nombre de la sección"
                  onFocus=${abrirEdicion}
                  onBlur=${cerrarEdicion}
                  onInput=${e => editar(d => {
                    const s = d.secciones.find(x => x.id === seccion.id);
                    if (s) s.etiqueta = e.currentTarget.value;
                  })}
                />
                <button
                  class="btn btn--icono btn--fantasma"
                  title="Quitar sección (sus frases pasan a la primera)"
                  onClick=${() => aplicar(d => { quitarSeccion(d, seccion.id); })}
                ><${Icono} nombre="cerrar" /></button>
              </div>
            `)}

            <button class="btn btn--fantasma" onClick=${() => aplicar(agregarSeccion)}>
              <${Icono} nombre="mas" /> Nueva sección
            </button>
          </div>

          <div class="lateral__bloque">
            <h2 class="lateral__titulo">Imágenes <span>${doc.medios.length}</span></h2>

            <button class="btn btn--fantasma" onClick=${() => abrirSelector()}>
              <${Icono} nombre="imagen" /> Agregar imágenes
            </button>

            ${doc.medios.length
              ? html`
                <div class="medios">
                  ${doc.medios.map(medio => {
                    const datos = medios.get(medio.id);
                    const usos = usosDeMedio(doc, medio.id);
                    return html`
                      <div
                        class="medio"
                        key=${medio.id}
                        data-arrastrar="medio"
                        data-id=${medio.id}
                        tabindex="0"
                        title=${`${medio.nombre} · ${usos} uso${usos === 1 ? '' : 's'}\nArrástrala a una frase`}
                      >
                        ${datos
                          ? html`<img src=${datos.miniatura ?? datos.url} alt=${medio.nombre} loading="lazy" draggable="false" />`
                          : html`<span class="plano__falta">sin archivo</span>`}
                        ${medio.nombre && html`<span class="medio__nombre">${medio.nombre}</span>`}
                        <span class="medio__usos">${usos}</span>
                        <button
                          class="plano__quitar"
                          title="Quitar de la biblioteca"
                          onClick=${e => { e.stopPropagation(); borrarMedioDeBiblioteca(medio.id); }}
                        >×</button>
                      </div>
                    `;
                  })}
                </div>
              `
              : html`<div class="soltar-archivos">Sin imágenes todavía.<br />Arrástralas aquí o pégalas con Ctrl+V.</div>`}
          </div>

          <label class="interruptor">
            <input type="checkbox" checked=${reducir} onChange=${e => setReducir(e.currentTarget.checked)} />
            Reducir a 1920 px al exportar
          </label>

          <label class="interruptor">
            <input
              type="checkbox"
              checked=${incluirAudio}
              disabled=${!pista}
              onChange=${e => setIncluirAudio(e.currentTarget.checked)}
            />
            Incluir el track en el ZIP
          </label>

          <p class="ayuda">
            <kbd>Ctrl</kbd>+<kbd>V</kbd> pega una imagen · <kbd>Alt</kbd>+<kbd>M</kbd> marca la frase enfocada con el tiempo del audio
            ${uso ? html`<br />${formatearBytes(uso)} guardados en este navegador.` : null}
          </p>

          <p class="ayuda">
            Hecho por <a href="https://github.com/bioodev" target="_blank" rel="noopener">Enrique Fernández Mora (@bioodev)</a> ·
            <a href="https://github.com/bioodev/storyboard-letra" target="_blank" rel="noopener">Código en GitHub</a>
          </p>
        </aside>
      </main>

      <${Transporte}
        pista=${pista}
        pistaEsperada=${doc.pista}
        tiempo=${tiempo}
        reproduciendo=${reproduciendo}
        onAlternar=${alternarReproduccion}
        onBuscar=${buscarTiempo}
        onCargar=${elegirAudio}
        onQuitar=${quitarAudio}
      />

      <audio
        ref=${audioRef}
        src=${pista?.url}
        preload="metadata"
        onTimeUpdate=${e => setTiempo(e.currentTarget.currentTime)}
        onLoadedMetadata=${alCargarMetadatos}
        onPlay=${() => setReproduciendo(true)}
        onPause=${() => setReproduciendo(false)}
        onEnded=${() => setReproduciendo(false)}
      ></audio>

      ${entradaVisor && html`
        <${Visor}
          entrada=${entradaVisor}
          total=${orden.length}
          medio=${medios.get(entradaVisor.plano.medioId)}
          onCerrar=${() => setVisor(null)}
          onIr=${setVisor}
          onNota=${(texto) => editar(d => {
            const plano = d.planos.find(p => p.id === entradaVisor.plano.id);
            if (plano) plano.nota = texto;
          })}
          onQuitar=${() => {
            aplicar(d => quitarPlano(d, entradaVisor.plano.id));
            setVisor(null);
          }}
        />
      `}

      ${soltandoArchivos && html`
        <div class="arrastre-aviso" aria-hidden="true">
          <span>Suelta el ZIP del guion o las imágenes</span>
        </div>
      `}

      ${importando && html`
        <div class="aviso" role="status">
          Importando imágenes… ${importando.hechos} de ${importando.total}
        </div>
      `}

      ${aviso && html`
        <div class="aviso ${aviso.esError ? 'aviso--error' : ''}" role="status">${aviso.texto}</div>
      `}

      <input
        ref=${entradaArchivos}
        type="file"
        accept="image/*"
        multiple
        hidden
        onChange=${alElegirArchivos}
      />
      <input
        ref=${entradaImportar}
        type="file"
        accept=".zip,.json,application/zip,application/json"
        hidden
        onChange=${alElegirImportar}
      />
      <input
        ref=${entradaAudio}
        type="file"
        accept="audio/*"
        hidden
        onChange=${alElegirAudio}
      />
    </div>
  `;
}

/* --------------------------------------------------------------------------
   Auxiliares
   -------------------------------------------------------------------------- */

function textoEstado(estado) {
  if (estado === 'guardando') return 'Guardando…';
  if (estado === 'error') return 'Sin guardar';
  if (estado === 'guardado') return 'Guardado';
  return '';
}

function formatearBytes(bytes) {
  if (!bytes) return '';
  const mb = bytes / (1024 * 1024);
  if (mb >= 1) return `${mb.toFixed(1)} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

function leerPreferencia(clave, porDefecto) {
  try {
    return localStorage.getItem(clave) ?? porDefecto;
  } catch {
    return porDefecto;
  }
}

function guardarPreferencia(clave, valor) {
  try {
    localStorage.setItem(clave, valor);
  } catch {
    /* modo privado: no pasa nada */
  }
}

const contenedor = document.getElementById('app');
contenedor.textContent = '';
render(html`<${App} />`, contenedor);
