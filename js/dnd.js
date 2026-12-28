/* ==========================================================================
   Arrastrar y soltar con Pointer Events.

   Tres gestos, un solo controlador:
     - el asa de una frase  → reordenar la secuencia de la letra
     - un plano (imagen ya puesta) → moverlo dentro de su frase o a otra
     - una imagen de la biblioteca → crear un plano nuevo en la frase soltada

   No usa SortableJS a propósito: el DOM lo manda Preact y una librería que
   mueve nodos por su cuenta se pelea con el re-render. Acá solo calculamos
   índices y dejamos que el estado reconstruya la vista.
   ========================================================================== */

const UMBRAL_PX = 6;
const MARGEN_SCROLL = 90;
const PASO_SCROLL = 16;

export function crearArrastre(acciones) {
  let gesto = null;

  function alPresionar(e) {
    if (e.pointerType === 'mouse' && e.button !== 0) return;

    const tirador = e.target.closest?.('[data-arrastrar]');
    if (!tirador) return;

    // Los controles dentro de una tarjeta no arrastran: se usan.
    if (e.target.closest('button:not([data-arrastrar]), input, textarea, select, a')) return;

    const tipo = tirador.dataset.arrastrar;
    if (!tipo) return;

    gesto = {
      tipo,
      id: tirador.dataset.id,
      el: tirador,
      lineaOriginal: tirador.dataset.linea ?? null,
      x0: e.clientX,
      y0: e.clientY,
      puntero: e.pointerId,
      activo: false,
      fantasma: null,
      desfaseX: 0,
      desfaseY: 0,
      tocados: new Set(),
    };

    window.addEventListener('pointermove', alMover, { passive: false });
    window.addEventListener('pointerup', alSoltar);
    window.addEventListener('pointercancel', alCancelar);
    window.addEventListener('keydown', alTeclear);
  }

  function activar(e) {
    gesto.activo = true;
    document.body.classList.add('arrastrando');

    const rect = gesto.el.getBoundingClientRect();
    const clon = gesto.el.cloneNode(true);
    clon.classList.add('fantasma');
    clon.classList.remove('origen');
    clon.removeAttribute('data-arrastrar');
    clon.removeAttribute('id');
    clon.style.width = `${rect.width}px`;
    clon.style.height = `${rect.height}px`;
    clon.style.left = `${rect.left}px`;
    clon.style.top = `${rect.top}px`;
    clon.querySelectorAll('[id]').forEach(n => n.removeAttribute('id'));

    document.body.appendChild(clon);
    gesto.fantasma = clon;
    gesto.desfaseX = e.clientX - rect.left;
    gesto.desfaseY = e.clientY - rect.top;
    gesto.el.classList.add('origen');
  }

  function alMover(e) {
    if (!gesto || e.pointerId !== gesto.puntero) return;

    if (!gesto.activo) {
      const distancia = Math.hypot(e.clientX - gesto.x0, e.clientY - gesto.y0);
      if (distancia < UMBRAL_PX) return;
      activar(e);
    }

    if (e.cancelable) e.preventDefault();
    posicionar(e);
    resaltar(e);
    desplazar(e);
  }

  function posicionar(e) {
    if (!gesto.fantasma) return;
    gesto.fantasma.style.left = `${e.clientX - gesto.desfaseX}px`;
    gesto.fantasma.style.top = `${e.clientY - gesto.desfaseY}px`;
  }

  function resaltar(e) {
    limpiarResaltes();

    const punto = document.elementFromPoint(e.clientX, e.clientY);
    if (!punto) return;

    if (gesto.tipo === 'linea') {
      punto.closest('.linea[data-linea]')?.classList.add('linea--destino');
      return;
    }

    const zona = punto.closest('[data-linea]');
    if (!zona) return;

    zona.classList.add('linea--destino');
    if (gesto.tipo !== 'plano') return;

    const hermanos = planosDe(zona).filter(el => el.dataset.plano !== gesto.id);
    const indice = indiceEnZona(zona, e.clientX, e.clientY, gesto.id);

    if (!hermanos.length) return;
    const antes = hermanos[Math.min(indice, hermanos.length - 1)];
    if (indice >= hermanos.length) {
      marcar(antes, 'plano--despues');
    } else {
      marcar(antes, 'plano--antes');
    }
  }

  function marcar(el, clase) {
    if (!el) return;
    el.classList.add(clase);
    gesto.tocados.add(el);
  }

  function limpiarResaltes() {
    if (!gesto) return;
    for (const el of gesto.tocados) {
      el.classList.remove('plano--antes', 'plano--despues');
    }
    gesto.tocados.clear();
    document.querySelectorAll('.linea--destino').forEach(el => el.classList.remove('linea--destino'));
  }

  function desplazar(e) {
    const scroller = document.querySelector('.guion');
    const propio = scroller && scroller.scrollHeight > scroller.clientHeight + 2;

    // Si la página entera scrollea (móvil, o cuando .guion no tiene alto fijo),
    // se mueve la ventana; si no, el contenedor del guion.
    if (propio) {
      const rect = scroller.getBoundingClientRect();
      if (e.clientY < rect.top + MARGEN_SCROLL) scroller.scrollBy(0, -PASO_SCROLL);
      else if (e.clientY > rect.bottom - MARGEN_SCROLL) scroller.scrollBy(0, PASO_SCROLL);
      return;
    }

    if (e.clientY < MARGEN_SCROLL) window.scrollBy(0, -PASO_SCROLL);
    else if (e.clientY > window.innerHeight - MARGEN_SCROLL) window.scrollBy(0, PASO_SCROLL);
  }

  function destino(e) {
    const punto = document.elementFromPoint(e.clientX, e.clientY);
    if (!punto) return null;

    if (gesto.tipo === 'linea') {
      if (!punto.closest('.guion')) return null;
      return { indice: indiceDeLinea(e.clientY, gesto.id) };
    }

    const zona = punto.closest('[data-linea]');
    if (!zona) return null;

    return {
      lineaId: zona.dataset.linea,
      indice: indiceEnZona(zona, e.clientX, e.clientY, gesto.id),
    };
  }

  function alSoltar(e) {
    if (!gesto || e.pointerId !== gesto.puntero) return;

    if (!gesto.activo) {
      limpiar();
      return;
    }

    const objetivo = destino(e);
    const { tipo, id } = gesto;
    limpiar();

    if (!objetivo) return;

    if (tipo === 'linea') {
      acciones.moverLinea(id, objetivo.indice);
    } else if (tipo === 'plano') {
      acciones.moverPlano(id, objetivo.lineaId, objetivo.indice);
    } else if (tipo === 'medio') {
      acciones.agregarDesdeMedio(id, objetivo.lineaId, objetivo.indice);
    }
  }

  function alCancelar() {
    limpiar();
  }

  function alTeclear(e) {
    if (e.key === 'Escape' && gesto) {
      e.preventDefault();
      limpiar();
    }
  }

  function limpiar() {
    if (!gesto) return;
    limpiarResaltes();
    gesto.fantasma?.remove();
    gesto.el?.classList.remove('origen');
    document.body.classList.remove('arrastrando');

    window.removeEventListener('pointermove', alMover);
    window.removeEventListener('pointerup', alSoltar);
    window.removeEventListener('pointercancel', alCancelar);
    window.removeEventListener('keydown', alTeclear);
    gesto = null;
  }

  // El índice original no hace falta: si el usuario suelta en el mismo lugar,
  // el estado queda igual. Solo importa el destino que calculamos al soltar.

  document.addEventListener('pointerdown', alPresionar);

  return () => {
    document.removeEventListener('pointerdown', alPresionar);
    limpiar();
  };
}

/* --------------------------------------------------------------------------
   Geometría
   -------------------------------------------------------------------------- */

function planosDe(zona) {
  return [...zona.querySelectorAll('.plano[data-plano]')];
}

/** Cuenta cuántos planos de la zona quedan antes del puntero. */
function indiceEnZona(zona, x, y, excluirId) {
  let indice = 0;
  for (const el of planosDe(zona)) {
    if (el.dataset.plano === excluirId) continue;
    if (estaAntes(el.getBoundingClientRect(), x, y)) indice += 1;
  }
  return indice;
}

/** Cuenta cuántas frases quedan antes del puntero, sin contar la arrastrada. */
function indiceDeLinea(y, excluirId) {
  let indice = 0;
  for (const el of document.querySelectorAll('.linea[data-linea]')) {
    if (el.dataset.linea === excluirId) continue;
    const rect = el.getBoundingClientRect();
    if (y > rect.top + rect.height / 2) indice += 1;
  }
  return indice;
}

function estaAntes(rect, x, y) {
  if (y < rect.top) return true;
  if (y > rect.bottom) return false;
  return x < rect.left + rect.width / 2;
}
