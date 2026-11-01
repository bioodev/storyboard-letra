# storyboard-letra

Tablero para armar el **guion visual de una canción**: cada frase de la letra es
una fila y se le arrastran imágenes. Al final se exporta un ZIP con las imágenes
ya numeradas en orden de montaje, para que el montajista no tenga que ordenar
nada a mano.

Es una *tier list* con otro eje: en vez de clasificar, **secuencia**. Por eso el
número de cada plano manda (001, 002, 003…) y ese orden sobrevive a las
exportaciones.

## Cómo se usa

No hay build ni instalación. Pero no lo abras con doble clic (`file://` tiene
IndexedDB inestable según el navegador): serví la carpeta.

```bash
cd ~/DESARROLLOS/personales/storyboard-letra
python3 -m http.server 8080
# abrir http://localhost:8080
```

Las dependencias vienen por `importmap` desde esm.sh (Preact, htm, fflate), así
que la primera carga necesita internet. Después el navegador las cachea.

> Usá siempre la misma dirección y el mismo puerto: el guion vive en el
> almacenamiento del navegador **por origen**. `localhost:8080` y
> `localhost:8081` son dos proyectos distintos.

### Recorrido

1. **Pegá la letra.** Cada línea es una frase. `[Coro]`, `[Verso 1]`, `(Puente)`
   abren una sección con su color.
2. **Cargá imágenes** desde la biblioteca de la derecha: botón, arrastrar desde
   el escritorio o `Ctrl+V`.
3. **Armá el orden.** Arrastrá el asa `⠿` de una frase para moverla en la
   secuencia; arrastrá una imagen a otra frase o entre dos imágenes para
   reubicarla.
4. **Completá lo que el montajista necesita**: nota de dirección por frase,
   rima (A/B/C), duración en segundos y nota por plano (clic en la imagen).
5. **Exportá.**

### Salidas

| Botón | Qué entrega |
|---|---|
| **ZIP** | `imagenes/001_frase.jpg`… en orden de montaje + `guion.json` + `guion.md` + `LEEME.txt` |
| **PDF** | Hoja de montaje A4 (imprime o guarda como PDF desde el diálogo del navegador) |
| **Backup solo JSON** | El guion sin las imágenes (dentro del menú `⋯`) |

El ZIP es el entregable: la carpeta `imagenes/` se importa directamente en
Premiere, Resolve o CapCut y el orden alfabético **es** el orden de la secuencia.

### Atajos

| Tecla | Acción |
|---|---|
| `Enter` en una frase | Crea la frase siguiente (como en un editor de texto) |
| `Alt+←` / `Alt+→` sobre un plano | Lo mueve dentro de la frase |
| `Ctrl+Z` / `Ctrl+Shift+Z` | Deshacer / rehacer |
| `Ctrl+V` | Pega imágenes del portapapeles |
| `←` / `→` en el visor | Plano anterior / siguiente |
| `Esc` | Cierra el visor o cancela un arrastre |

## Cómo se guarda

Todo vive en el navegador, sin servidor:

- **IndexedDB** (`storyboard-letra`): el documento JSON y los blobs de las
  imágenes con su miniatura.
- **localStorage**: solo preferencias (tema, zoom, reducir al exportar).
- Autoguardado con 450 ms de retardo. El indicador de la cabecera dice
  `Guardando…` / `Guardado`.

Backup real = el **ZIP** (o el JSON, que no incluye imágenes). Borrar los datos
del sitio borra el proyecto.

## El documento

```jsonc
{
  "schemaVersion": 1,
  "titulo": "…", "artista": "…",
  "secciones": [{ "id": "seccion_x", "etiqueta": "Coro", "color": "#6fe3ff" }],
  "lineas": [{
    "id": "linea_x", "seccionId": "seccion_x", "texto": "…",
    "rima": "A", "nota": "zoom in", "duracion": 3.5,
    "tInicio": null, "tFin": null      // reservado para timecode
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

## Estructura

```
index.html   importmap + montaje
styles.css   tema oscuro/claro y hoja de impresión A4
model.js     documento, lectura de la letra, orden de planos (sin DOM)
db.js        IndexedDB: documento + medios
dnd.js       arrastrar y soltar con Pointer Events (mouse y táctil)
export.js    ZIP, JSON, Markdown, LEEME e importación
vistas.js    fila de la letra, plano, visor y pantalla inicial
iconos.js    los pocos SVG que usa la interfaz
app.js       estado, persistencia, atajos y cabecera
```

Sin dependencias de build. `dnd.js` es propio a propósito: SortableJS mueve
nodos por su cuenta y se pelea con el re-render de Preact.

## Pendiente (v1.1)

- Reproductor de audio con «marcar tiempo» sobre la frase (los campos `tInicio`
  y `tFin` ya están en el esquema, no hace falta migrar).
- Importar varias canciones / proyectos en el mismo navegador.
- Exportar el CSV de planos para planillas.
