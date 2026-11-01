/* ==========================================================================
   Vistas del guion: fila de la letra, plano, visor y pantalla inicial.

   Reciben todo por props y no tocan IndexedDB: el estado y la persistencia
   viven en app.js.
   ========================================================================== */

import { h } from 'preact';
import { useState, useRef, useEffect } from 'preact/hooks';
import htm from 'htm';

import { Icono } from './iconos.js';
import {
  nuevoId, agregarLineaDespues, dividirLinea, vaciarLinea, quitarLinea,
  moverPlano, quitarPlano, numeroPlano,
} from './model.js';

const html = htm.bind(h);

const LETRA_EJEMPLO = `[Intro]
Se abre la puerta y entra la ciudad

[Verso 1]
Caminé las calles con el ruido en la piel
cada esquina guarda lo que no dije ayer
/ la luz se parte / la sombra queda

[Coro]
Si me pierdo, que sea en tu voz
si me encuentro, que sea en los dos

[Puente]
Nadie dijo que era fácil
nadie dijo que doliera`;

/* --------------------------------------------------------------------------
   Fila de la letra
   -------------------------------------------------------------------------- */

export function Fila({
  linea, color, entradas, secciones, medios, onVer, onAbrirArchivos,
  onEditar, onAbrirEdicion, onCerrarEdicion, onAplicar, onAviso, onFocoLinea,
}) {
  const campo = (clave, valor, extra = {}) => html`
    <input
      class=${`campo ${extra.clase ?? ''}`}
      value=${valor ?? ''}
      placeholder=${extra.placeholder ?? ''}
      type=${extra.tipo ?? 'text'}
      min=${extra.min}
      step=${extra.step}
      aria-label=${extra.etiqueta ?? clave}
      onFocus=${onAbrirEdicion}
      onBlur=${onCerrarEdicion}
      onInput=${e => onEditar(d => {
        const l = d.lineas.find(x => x.id === linea.id);
        if (!l) return;
        const bruto = e.currentTarget.value;
        if (extra.tipo === 'number') {
          l[clave] = bruto.trim() === '' ? null : Math.max(0, Number(bruto) || 0);
        } else {
          l[clave] = bruto;
        }
      })}
    />
  `;

  return html`
    <article class="linea" data-linea=${linea.id} style=${`--color:${color ?? 'var(--borde)'}`}>
      <button
        class="linea__asa"
        data-arrastrar="linea"
        data-id=${linea.id}
        title="Arrastrar para reordenar la secuencia"
        aria-label="Mover esta frase"
      >⠿</button>

      <div class="linea__cuerpo">
        <textarea
          class="linea__texto"
          rows="1"
          value=${linea.texto}
          placeholder="Frase de la letra…"
          aria-label="Frase de la letra"
          onFocus=${onAbrirEdicion}
          onBlur=${onCerrarEdicion}
          onFocusCapture=${() => onFocoLinea(linea.id)}
          onInput=${e => onEditar(d => {
            const l = d.lineas.find(x => x.id === linea.id);
            if (l) l.texto = e.currentTarget.value;
          })}
          onKeyDown=${e => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault();
              const nuevaId = nuevoId('linea');
              onAplicar(d => { agregarLineaDespues(d, linea.id).id = nuevaId; });
              requestAnimationFrame(() => {
                document.querySelector(`[data-linea="${nuevaId}"] textarea`)?.focus();
              });
            }
          }}
        ></textarea>
        <div class="linea__texto-impreso">${linea.texto}</div>

        <div class="linea__meta-impreso">
          ${linea.rima && html`<span>Rima ${linea.rima}</span>`}
          ${linea.duracion ? html`<span>${linea.duracion} s</span>` : null}
          ${linea.nota && html`<span>${linea.nota}</span>`}
        </div>

        <div class="linea__meta">
          <select
            class="campo campo--seccion"
            value=${linea.seccionId}
            aria-label="Sección"
            onChange=${e => onAplicar(d => {
              const l = d.lineas.find(x => x.id === linea.id);
              if (l) l.seccionId = e.currentTarget.value;
            })}
          >
            ${secciones.map(s => html`<option value=${s.id} key=${s.id}>${s.etiqueta}</option>`)}
          </select>

          ${campo('rima', linea.rima, { clase: 'campo--rima', placeholder: 'rima', etiqueta: 'Rima' })}
          ${campo('nota', linea.nota, { clase: 'campo--nota', placeholder: 'nota de dirección', etiqueta: 'Nota de dirección' })}
          <${CampoDuracion}
            valor=${linea.duracion}
            onAbrirEdicion=${onAbrirEdicion}
            onCerrarEdicion=${onCerrarEdicion}
            onCambio=${(numero) => onEditar(d => {
              const l = d.lineas.find(x => x.id === linea.id);
              if (l) l.duracion = numero;
            })}
          />
          <span class="sufijo">s</span>

          <span class="cuenta-planos">
            ${entradas.length} ${entradas.length === 1 ? 'plano' : 'planos'}
          </span>

          <span class="herramientas">
            <button
              class="btn btn--icono btn--fantasma"
              title="Dividir la frase por «/» o por saltos de línea"
              onClick=${() => {
                let creadas = 0;
                onAplicar(d => { creadas = dividirLinea(d, linea.id); });
                if (!creadas) {
                  onAviso('Para dividir, separá la frase con « / » o con un salto de línea.', true);
                }
              }}
            ><${Icono} nombre="tijera" /></button>
            <button
              class="btn btn--icono btn--fantasma"
              title="Vaciar los planos de esta frase"
              onClick=${() => onAplicar(d => vaciarLinea(d, linea.id))}
            ><${Icono} nombre="alto" /></button>
            <button
              class="btn btn--icono btn--fantasma btn--peligro"
              title="Eliminar la frase y sus planos"
              onClick=${() => {
                if (entradas.length && !confirm('Esta frase tiene planos. ¿Eliminarla igual?')) return;
                onAplicar(d => quitarLinea(d, linea.id));
              }}
            ><${Icono} nombre="basura" /></button>
          </span>
        </div>

        <div class="planos">
          ${entradas.map(entrada => html`
            <${Plano}
              key=${entrada.plano.id}
              entrada=${entrada}
              medio=${medios.get(entrada.plano.medioId)}
              onVer=${onVer}
              onAplicar=${onAplicar}
              linea=${linea}
              entradasDeLinea=${entradas}
            />
          `)}

          ${entradas.length === 0
            ? html`
              <div class="planos__vacio">
                Soltá una imagen acá
                <button
                  class="btn btn--icono btn--fantasma"
                  title="Elegir imágenes para esta frase"
                  onClick=${() => onAbrirArchivos(linea.id, 0)}
                ><${Icono} nombre="mas" /></button>
              </div>
            `
            : html`
              <button
                class="plano plano--agregar"
                title="Añadir imágenes a esta frase"
                onClick=${() => onAbrirArchivos(linea.id, entradas.length)}
              ><${Icono} nombre="mas" /></button>
            `}
        </div>
      </div>
    </article>
  `;
}

/* --------------------------------------------------------------------------
   Duración: campo con estado propio
   Si el valor viniera directo del documento, cada tecla lo normalizaría a
   número y «3.» se convertiría en «3» (imposible escribir decimales).
   -------------------------------------------------------------------------- */

function CampoDuracion({ valor, onCambio, onAbrirEdicion, onCerrarEdicion }) {
  const [texto, setTexto] = useState(valor == null ? '' : String(valor));
  const enfocado = useRef(false);

  useEffect(() => {
    if (!enfocado.current) setTexto(valor == null ? '' : String(valor));
  }, [valor]);

  return html`
    <input
      class="campo campo--dur"
      type="text"
      inputmode="decimal"
      value=${texto}
      placeholder="0"
      aria-label="Duración en segundos"
      onFocus=${() => { enfocado.current = true; onAbrirEdicion(); }}
      onBlur=${() => {
        enfocado.current = false;
        setTexto(valor == null ? '' : String(valor));
        onCerrarEdicion();
      }}
      onInput=${e => {
        const bruto = e.currentTarget.value;
        setTexto(bruto);
        const numero = Number.parseFloat(bruto.replace(',', '.'));
        onCambio(Number.isFinite(numero) ? Math.max(0, numero) : null);
      }}
    />
  `;
}

/* --------------------------------------------------------------------------
   Plano
   -------------------------------------------------------------------------- */

function Plano({ entrada, medio, onVer, onAplicar, linea, entradasDeLinea }) {
  const { plano, numero } = entrada;

  const moverDentro = (delta) => {
    const indice = entradasDeLinea.findIndex(e => e.plano.id === plano.id);
    const destino = indice + delta;
    if (destino < 0 || destino >= entradasDeLinea.length) return;
    onAplicar(d => moverPlano(d, plano.id, linea.id, destino));
  };

  return html`
    <div
      class="plano"
      data-plano=${plano.id}
      data-linea=${linea.id}
      data-arrastrar="plano"
      data-id=${plano.id}
      tabindex="0"
      role="button"
      title=${`Plano ${numeroPlano(numero)}${medio?.nombre ? ` · ${medio.nombre}` : ''}\nClic para ver · Alt+←/→ para mover`}
      onClick=${() => onVer(numero)}
      onKeyDown=${e => {
        if (!e.altKey) return;
        if (e.key === 'ArrowLeft') { e.preventDefault(); moverDentro(-1); }
        if (e.key === 'ArrowRight') { e.preventDefault(); moverDentro(1); }
      }}
    >
      <span class="plano__num">${numeroPlano(numero)}</span>
      ${medio
        ? html`<img src=${medio.miniatura ?? medio.url} alt=${medio.nombre ?? `Plano ${numero}`} loading="lazy" draggable="false" />`
        : html`<span class="plano__falta">sin imagen</span>`}
      ${plano.nota && html`<span class="plano__nota">${plano.nota}</span>`}
      <button
        class="plano__quitar"
        title="Quitar este plano"
        onClick=${e => {
          e.stopPropagation();
          onAplicar(d => quitarPlano(d, plano.id));
        }}
      >×</button>
    </div>
  `;
}

/* --------------------------------------------------------------------------
   Visor a pantalla completa
   -------------------------------------------------------------------------- */

export function Visor({ entrada, total, medio, onCerrar, onIr, onNota, onQuitar }) {
  const { plano, linea, numero } = entrada;

  return html`
    <div class="visor" role="dialog" aria-modal="true">
      <div class="visor__barra">
        <span class="visor__num">${numeroPlano(numero)}</span>
        <span>de ${total}</span>
        <span style="flex:1"></span>
        <button class="btn btn--icono btn--fantasma" title="Anterior (←)" onClick=${() => onIr(Math.max(1, numero - 1))}>
          <${Icono} nombre="flechaIzq" />
        </button>
        <button class="btn btn--icono btn--fantasma" title="Siguiente (→)" onClick=${() => onIr(Math.min(total, numero + 1))}>
          <${Icono} nombre="flechaDer" />
        </button>
        <button class="btn btn--icono" title="Cerrar (Esc)" onClick=${onCerrar}>
          <${Icono} nombre="cerrar" />
        </button>
      </div>

      <div class="visor__lienzo">
        ${medio
          ? html`<img src=${medio.url} alt=${medio.nombre} />`
          : html`<p class="ayuda">La imagen de este plano no está en la biblioteca.</p>`}
      </div>

      <div class="visor__pie">
        <div class="visor__letra">
          <small>${linea.rima ? `Rima ${linea.rima}` : 'Frase'}${linea.duracion ? ` · ${linea.duracion} s` : ''}</small>
          ${linea.texto}
          ${linea.nota && html`<small style="text-transform:none;letter-spacing:0;margin-top:4px">${linea.nota}</small>`}
        </div>

        <input
          class="visor__nota"
          value=${plano.nota}
          placeholder="Nota de este plano (zoom, transición, color…)"
          aria-label="Nota del plano"
          onInput=${e => onNota(e.currentTarget.value)}
        />

        <button class="btn btn--peligro" onClick=${onQuitar}>
          <${Icono} nombre="basura" /> Quitar plano
        </button>
      </div>
    </div>
  `;
}

/* --------------------------------------------------------------------------
   Pantalla inicial
   -------------------------------------------------------------------------- */

export function Bienvenida({ onCrear, onImportar, onAbrirArchivos }) {
  const [texto, setTexto] = useState('');

  const crear = () => {
    if (!texto.trim()) return;
    onCrear(texto);
  };

  return html`
    <div class="bienvenida">
      <h1>Pegá la letra</h1>
      <p>
        Cada línea va a ser una frase del tablero. Marcá las secciones con
        <code>[Coro]</code>, <code>[Verso 1]</code>, <code>(Puente)</code>.
      </p>

      <textarea
        value=${texto}
        placeholder=${'[Verso 1]\nPrimera frase de la canción\nSegunda frase, la que sigue'}
        onInput=${e => setTexto(e.currentTarget.value)}
        onKeyDown=${e => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) crear(); }}
      ></textarea>

      <div class="bienvenida__acciones">
        <button class="btn btn--acento" onClick=${crear} disabled=${!texto.trim()}>
          Crear las frases
        </button>
        <button class="btn" onClick=${() => setTexto(LETRA_EJEMPLO)}>Usar un ejemplo</button>
        <button class="btn btn--fantasma" onClick=${onImportar}>Importar un ZIP</button>
        <button class="btn btn--fantasma" onClick=${onAbrirArchivos}>Solo imágenes</button>
      </div>

      <p class="pista">
        Todo queda en este navegador. Cuando termines, <b>ZIP</b> te baja las
        imágenes numeradas en orden de montaje y <b>PDF</b> la hoja de contacto.
      </p>
    </div>
  `;
}
