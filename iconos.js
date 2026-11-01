/* ==========================================================================
   Iconos en línea (sin librería, sin sprites, sin fuente de iconos).
   ========================================================================== */

import { h } from 'preact';
import htm from 'htm';

const html = htm.bind(h);

/* --------------------------------------------------------------------------
   Iconos
   -------------------------------------------------------------------------- */

const TRAZOS = {
  deshacer: ['M3 10h9a5 5 0 0 1 0 10H7', 'M7 6 3 10l4 4'],
  rehacer: ['M21 10h-9a5 5 0 0 0 0 10h5', 'M17 6l4 4-4 4'],
  descargar: ['M12 3v12', 'M7 11l5 5 5-5', 'M4 20h16'],
  imprimir: ['M7 8V3h10v5', 'M5 8h14a1 1 0 0 1 1 1v6h-4', 'M3 15V9a1 1 0 0 1 1-1', 'M7 14h10v7H7z'],
  subir: ['M12 20V8', 'M7 12l5-5 5 5', 'M4 4h16'],
  imagen: ['M3 5h18v14H3z', 'M3 15l5-5 4 4 3-3 6 6', 'M15.5 8.5h.01'],
  mas: ['M12 5v14', 'M5 12h14'],
  sol: ['M12 4V2', 'M12 22v-2', 'M4 12H2', 'M22 12h-2', 'M6 6L4.5 4.5', 'M19.5 19.5L18 18', 'M18 6l1.5-1.5', 'M4.5 19.5L6 18', 'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8'],
  luna: ['M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z'],
  ajustes: ['M4 6h16', 'M4 12h16', 'M4 18h16'],
  tijera: ['M6 3l12 12', 'M18 3L6 15', 'M5 18a2 2 0 1 0 0-4 2 2 0 0 0 0 4', 'M19 18a2 2 0 1 0 0-4 2 2 0 0 0 0 4'],
  basura: ['M5 7h14', 'M10 11v6', 'M14 11v6', 'M6 7l1 13h10l1-13', 'M9 7V4h6v3'],
  cerrar: ['M6 6l12 12', 'M18 6L6 18'],
  flechaIzq: ['M15 5l-7 7 7 7'],
  flechaDer: ['M9 5l7 7-7 7'],
  alto: ['M8 5h8v14H8z'],
  reloj: ['M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18', 'M12 7v5l3 2'],
  silencio: ['M11 5L6 9H3v6h3l5 4V5z', 'M22 9l-6 6', 'M16 9l6 6'],
  sonido: ['M11 5L6 9H3v6h3l5 4V5z', 'M16 9a4 4 0 0 1 0 6', 'M19 5.5a8 8 0 0 1 0 13'],
};

export function Icono({ nombre }) {
  const trazos = TRAZOS[nombre] ?? [];
  return html`
    <svg viewBox="0 0 24 24" aria-hidden="true">
      ${trazos.map(d => html`<path d=${d} />`)}
    </svg>
  `;
}
