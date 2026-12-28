/* Encabezado que solo se ve al imprimir la hoja de montaje. */

import { h } from 'preact';
import htm from 'htm';

import { formatearDuracion } from './export.js';

const html = htm.bind(h);

export function CabeceraImpresa({ doc, totalPlanos, totalSegundos }) {
  return html`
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
  `;
}
