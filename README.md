# 🎬 storyboard-letra

![Preact](https://img.shields.io/badge/Preact-10.25.4-blue?logo=preact) ![JavaScript](https://img.shields.io/badge/JavaScript-sin%20build-blue?logo=javascript) ![IndexedDB](https://img.shields.io/badge/IndexedDB-local-blue) ![Licencia](https://img.shields.io/badge/licencia-MIT-green)

> Tablero para armar el **guion visual de una canción**: cada frase de la letra es una fila, se le arrastran imágenes y se exporta todo numerado en orden de montaje.

**[Probar en línea](https://storyboard-letra.netlify.app)**

![Tablero con la letra de ejemplo dividida por secciones y planos numerados en cada frase](docs/img/tablero.png)

Es una *tier list* con otro eje: en vez de clasificar, **secuencia**. El número de cada plano (001, 002, 003…) es el orden que recibe quien monta el video.

## 🔄 Cómo funciona

![Arquitectura: la letra, las imágenes y el audio se ordenan en el navegador y se exportan en ZIP o PDF](docs/img/arquitectura.png)

## 📥 Instalación

No hay build ni instalación. Pero no lo abras con doble clic (`file://` tiene
IndexedDB inestable según el navegador): sirve la carpeta.

```bash
git clone https://github.com/bioodev/storyboard-letra.git
cd storyboard-letra
python3 -m http.server 8080
# abrir http://localhost:8080
```

Las dependencias vienen por `importmap` desde esm.sh (Preact, htm, fflate), así
que la primera carga necesita internet. Después el navegador las cachea.

> Usa siempre la misma dirección y el mismo puerto: el guion vive en el
> almacenamiento del navegador **por origen**. `localhost:8080` y
> `localhost:8081` son dos proyectos distintos.

Para abrir un guion guardado, **arrastra el ZIP a la ventana**: el marco punteado
marca dónde soltarlo. También está en el menú `⋯` → *Importar ZIP o JSON*.

## 🚀 Uso

### Recorrido

1. **Pega la letra.** Cada línea es una frase. `[Coro]`, `[Verso 1]`, `(Puente)`
   abren una sección con su color.
2. **Carga el track** (opcional) desde la barra de abajo. Sirve para escuchar la
   canción mientras armas y para marcar en qué segundo entra cada frase.
3. **Carga imágenes** desde la biblioteca de la derecha: botón, arrastrar desde
   el escritorio o `Ctrl+V`.
4. **Arma el orden.** Arrastra el asa `⠿` de una frase para moverla en la
   secuencia; arrastra una imagen a otra frase o entre dos imágenes para
   reubicarla.
5. **Marca los tiempos.** Pon el cursor en una frase, presiona play y usa
   `Alt+M` (o el botón `⏱ marcar`) cuando empieza. Solo se marca el inicio: el
   fin de cada frase es el inicio de la siguiente, así que nunca quedan huecos
   ni solapamientos.
6. **Completa lo que el montajista necesita**: nota de dirección por frase,
   rima (A/B/C) y nota por plano (clic en la imagen).
7. **Exporta.**

Mientras suena, la frase que está sonando se resalta sola. El chip `⏱ 0:12.3`
te deja volver a escuchar ese momento con un clic (`Shift+clic` vuelve a marcar,
la `×` borra la marca).

**Tramos sin voz.** Una frase se puede marcar como **instrumental** con el chip
`sin voz`: pasa a borde discontinuo y cursiva, se le oculta la rima y se exporta
con `"instrumental": true`, para que el montajista sepa que ahí no hay voz y la
imagen sostiene sola. Sirve para intros, puentes y finales instrumentales.

### Salidas

| Botón | Qué entrega |
|---|---|
| **ZIP** | `imagenes/001_frase.jpg`… en orden de montaje + `guion.json` + `guion.md` + `LEEME.txt` |
| **PDF** | Hoja de montaje A4 (imprime o guarda como PDF desde el diálogo del navegador) |
| **Backup solo JSON** | El guion sin las imágenes (dentro del menú `⋯`) |

El ZIP es el entregable: la carpeta `imagenes/` se importa directamente en
Premiere, Resolve o CapCut y el orden alfabético **es** el orden de la secuencia.
Cada plano lleva `inicio` y `fin` en segundos cuando hay marcas. El track se
puede incluir en el ZIP con la casilla «Incluir el track en el ZIP».

### Atajos

| Tecla | Acción |
|---|---|
| `Espacio` | Reproducir / pausar el track |
| `Alt+M` | Marca el inicio de la frase enfocada con el tiempo actual |
| `Enter` en una frase | Crea la frase siguiente (como en un editor de texto) |
| `Alt+←` / `Alt+→` sobre un plano | Lo mueve dentro de la frase |
| `Ctrl+Z` / `Ctrl+Shift+Z` | Deshacer / rehacer |
| `Ctrl+V` | Pega imágenes del portapapeles |
| `←` / `→` en el visor | Plano anterior / siguiente |
| `Esc` | Cierra el visor o cancela un arrastre |

## 💾 Cómo se guarda

Todo vive en el navegador, sin servidor:

- **IndexedDB** (`storyboard-letra`): el documento JSON, los blobs de las
  imágenes con su miniatura y el track.
- **localStorage**: solo preferencias (tema, zoom, reducir al exportar, incluir
  el audio).
- Autoguardado con 450 ms de retardo. El indicador de la cabecera dice
  `Guardando…` / `Guardado`.

Backup real = el **ZIP** (o el JSON, que no incluye imágenes ni audio). Borrar
los datos del sitio borra el proyecto.

## 🧩 El documento

```jsonc
{
  "schemaVersion": 1,
  "titulo": "…", "artista": "…",
  "pista": { "nombre": "tema.wav", "duracion": 152.03 },  // el audio está en IndexedDB
  "secciones": [{ "id": "seccion_x", "etiqueta": "Coro", "color": "#6fe3ff" }],
  "lineas": [{
    "id": "linea_x", "seccionId": "seccion_x", "texto": "…",
    "instrumental": false,                // true = tramo sin voz
    "rima": "A", "nota": "zoom in", "duracion": 3.5,
    "tInicio": 12.62, "tFin": null       // segundos; el fin se deriva
  }],
  "medios": [{ "id": "medio_x", "nombre": "foto.jpg", "tipo": "image/jpeg",
               "ancho": 1920, "alto": 1080 }],   // el blob está en IndexedDB
  "planos": [{ "id": "plano_x", "lineaId": "linea_x",
               "medioId": "medio_x", "nota": "" }]
}
```

- `medios` es la biblioteca y `planos` las apariciones: la misma imagen puede
  usarse en dos frases y borrar una frase no borra la imagen.
- El orden de montaje **no** es un campo: sale de recorrer `lineas` en orden y,
  dentro de cada una, sus `planos` en el orden del array. Un solo lugar donde
  puede estar mal.
- Los tiempos tampoco se guardan completos: se marca `tInicio` y el `fin` de
  cada frase es el `tInicio` de la siguiente (o el final del audio). Si se
  reordena o se borra una frase, los tiempos siguen siendo coherentes.

## ⚠️ Limitaciones

- Un solo proyecto por navegador.
- Borrar los datos del sitio borra el proyecto: el respaldo es el ZIP.
- La primera carga necesita internet (dependencias desde esm.sh).
- No exporta CSV de planos ni permite ajustar tiempos en pasos finos.
- No tiene pruebas automatizadas.

## 🗂️ Estructura

```
index.html       importmap, estilos y entrada de la app
js/
  app.js         estado, persistencia, audio, atajos y cabecera
  vistas.js      fila de la letra, plano, visor, transporte y pantalla inicial
  panel-lateral.js     estructura, biblioteca y opciones
  cabecera-impresa.js  encabezado de la hoja de montaje
  model.js       documento, lectura de la letra, orden y tiempos (sin DOM)
  db.js          IndexedDB: documento, medios y track
  dnd.js         arrastrar y soltar con Pointer Events (mouse y táctil)
  export.js      ZIP, JSON, Markdown, LEEME e importación
  utilidades.js  miniaturas, textos de estado y preferencias
  iconos.js      SVG en línea: trazos propios y de Lucide (ISC)
css/             estilos por zona de la pantalla e impresión
herramientas/    comparador de modelos de imagen (aparte de la app)
docs/            diagrama y captura
```

Sin dependencias de build. `dnd.js` es propio a propósito: SortableJS mueve nodos por su cuenta y se
pelea con el re-render de Preact.

## ⚖️ Licencia

[MIT](LICENSE). Algunos íconos son de [Lucide](https://lucide.dev) (ISC).

## 👤 Autoría

Proyecto de Enrique Fernández Mora (@bioodev), usado en un proyecto propio. Se escribió con agentes de IA, bajo su dirección.
