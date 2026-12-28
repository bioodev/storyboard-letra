/* Panel lateral: estructura de la letra, biblioteca de imágenes y opciones. */

import { h } from 'preact';
import htm from 'htm';

import { quitarSeccion, agregarSeccion, usosDeMedio } from './model.js';
import { Icono } from './iconos.js';
import { formatearBytes } from './utilidades.js';

const html = htm.bind(h);

export function PanelLateral({
  doc, medios, aplicar, editar, abrirEdicion, cerrarEdicion, abrirSelector, borrarMedioDeBiblioteca, reducir, setReducir, pista, incluirAudio, setIncluirAudio, uso,
}) {
  return html`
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
  `;
}
