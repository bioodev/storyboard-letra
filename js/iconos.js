/* ==========================================================================
   Iconos en línea: sin librería, sin fuente, sin sprite.

   Cada icono es una lista de formas [etiqueta, atributos]. El trazo lo pone
   la clase `.ico` (una sola vez en el CSS), así heredan el color del contexto.

   Los trazos de subir, imprimir, tijera, borrar y menú son de Lucide
   (https://lucide.dev, licencia ISC,
   Copyright (c) Lucide Contributors). El resto son propios.
   ========================================================================== */

import { h } from 'preact';
import htm from 'htm';

const html = htm.bind(h);

const ICONOS = {
  deshacer: [
    ['path', { d: 'M3 10h9a5 5 0 0 1 0 10H7' }],
    ['path', { d: 'M7 6 3 10l4 4' }],
  ],
  rehacer: [
    ['path', { d: 'M21 10h-9a5 5 0 0 0 0 10h5' }],
    ['path', { d: 'M17 6l4 4-4 4' }],
  ],
  descargar: [
    ['path', { d: 'M12 3v12' }],
    ['path', { d: 'M7 11l5 5 5-5' }],
    ['path', { d: 'M4 20h16' }],
  ],
  subir: [
    ['path', { d: 'M12 3v12' }],
    ['path', { d: 'm17 8-5-5-5 5' }],
    ['path', { d: 'M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4' }],
  ],
  imprimir: [
    ['path', { d: 'M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2' }],
    ['path', { d: 'M6 9V3a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v6' }],
    ['rect', { x: '6', y: '14', width: '12', height: '8', rx: '1' }],
  ],
  imagen: [
    ['path', { d: 'M3 5h18v14H3z' }],
    ['path', { d: 'M3 15l5-5 4 4 3-3 6 6' }],
    ['path', { d: 'M15.5 8.5h.01' }],
  ],
  mas: [
    ['path', { d: 'M12 5v14' }],
    ['path', { d: 'M5 12h14' }],
  ],
  sol: [
    ['path', { d: 'M12 4V2' }],
    ['path', { d: 'M12 22v-2' }],
    ['path', { d: 'M4 12H2' }],
    ['path', { d: 'M22 12h-2' }],
    ['path', { d: 'M6 6L4.5 4.5' }],
    ['path', { d: 'M19.5 19.5L18 18' }],
    ['path', { d: 'M18 6l1.5-1.5' }],
    ['path', { d: 'M4.5 19.5L6 18' }],
    ['path', { d: 'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8' }],
  ],
  luna: [
    ['path', { d: 'M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z' }],
  ],
  menu: [
    ['path', { d: 'M4 5h16' }],
    ['path', { d: 'M4 12h16' }],
    ['path', { d: 'M4 19h16' }],
  ],
  tijera: [
    ['circle', { cx: '6', cy: '6', r: '3' }],
    ['path', { d: 'M8.12 8.12 12 12' }],
    ['path', { d: 'M20 4 8.12 15.88' }],
    ['circle', { cx: '6', cy: '18', r: '3' }],
    ['path', { d: 'M14.8 14.8 20 20' }],
  ],
  limpiar: [
    ['path', { d: 'M21 21H8a2 2 0 0 1-1.42-.587l-3.994-3.999a2 2 0 0 1 0-2.828l10-10a2 2 0 0 1 2.829 0l5.999 6a2 2 0 0 1 0 2.828L12.834 21' }],
    ['path', { d: 'm5.082 11.09 8.828 8.828' }],
  ],
  basura: [
    ['path', { d: 'M5 7h14' }],
    ['path', { d: 'M10 11v6' }],
    ['path', { d: 'M14 11v6' }],
    ['path', { d: 'M6 7l1 13h10l1-13' }],
    ['path', { d: 'M9 7V4h6v3' }],
  ],
  cerrar: [
    ['path', { d: 'M6 6l12 12' }],
    ['path', { d: 'M18 6L6 18' }],
  ],
  flechaIzq: [['path', { d: 'M15 5l-7 7 7 7' }]],
  flechaDer: [['path', { d: 'M9 5l7 7-7 7' }]],
  reloj: [
    ['path', { d: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18' }],
    ['path', { d: 'M12 7v5l3 2' }],
  ],
  // Rellenos: el triángulo y las barras se leen mejor sólidos a 14 px.
  play: [['path', { d: 'M6 4.5v15l12-7.5z' }]],
  pausa: [
    ['rect', { x: '6.5', y: '5', width: '3.6', height: '14', rx: '1.2' }],
    ['rect', { x: '13.9', y: '5', width: '3.6', height: '14', rx: '1.2' }],
  ],
  silencio: [
    ['path', { d: 'M11 5L6 9H3v6h3l5 4V5z' }],
    ['path', { d: 'M22 9l-6 6' }],
    ['path', { d: 'M16 9l6 6' }],
  ],
  sonido: [
    ['path', { d: 'M11 5L6 9H3v6h3l5 4V5z' }],
    ['path', { d: 'M16 9a4 4 0 0 1 0 6' }],
    ['path', { d: 'M19 5.5a8 8 0 0 1 0 13' }],
  ],
};

export function Icono({ nombre, relleno = false }) {
  const formas = ICONOS[nombre] ?? [];
  return html`
    <svg
      class=${`ico ${relleno ? 'ico--relleno' : ''}`}
      viewBox="0 0 24 24"
      aria-hidden="true"
      focusable="false"
    >
      ${formas.map(([etiqueta, atributos]) => h(etiqueta, atributos))}
    </svg>
  `;
}
