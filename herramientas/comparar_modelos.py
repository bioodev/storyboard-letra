#!/usr/bin/env python3
"""Comparador de modelos de imagen por API, con costo y tiempo por corrida.

El objetivo es decidir con datos propios, no con estimaciones: mismo prompt,
mismo encuadre, mismo seed donde el proveedor lo permita. Al final deja una
hoja de contactos HTML para juzgar de un vistazo y un CSV con lo que costó.

Solo usa la biblioteca estándar: no hay nada que instalar.

    ./comparar_modelos.py --prompt "..." --seeds 3
    ./comparar_modelos.py --prompt "..." --modelos cf-schnell,cf-lucid --dry-run

Modelos de Cloudflare incluidos: cf-schnell (flux-1-schnell), cf-lucid
(lucid-origin) y cf-sdxl (SDXL Lightning, beta). Los que usan `multipart`
(flux-2-dev, flux-2-klein-*) se prueban en el playground del dashboard.

Variables de entorno (los proveedores sin credenciales se saltan solos):

    CF_ACCOUNT_ID   y  CF_API_TOKEN    → Cloudflare Workers AI
    FAL_KEY                            → fal.ai

Ver la nota "Integración de fal.ai en storyboard-letra" para el protocolo.
"""

from __future__ import annotations

import argparse
import base64
import csv
import json
import math
import os
import sys
import time
import urllib.error
import urllib.request
from pathlib import Path

# Precios y reglas leídos el 2026-11-01. Si cambian, se cambian acá.
NEURONA_USD = 0.011 / 1000          # Cloudflare: $0,011 por 1.000 neuronas
CF_TILE_USD = 0.0000528             # Cloudflare: por mosaico 512x512
CF_STEP_USD = 0.0001056             # Cloudflare: por paso (¡por mosaico!)

ANCHO, ALTO = 1024, 576             # 16:9. Los modelos por megapíxel cobran esto.


# --------------------------------------------------------------------------
# Utilidades HTTP
# --------------------------------------------------------------------------

def _pedir(url: str, cuerpo: dict | None = None, cabeceras: dict | None = None,
           metodo: str = "POST", espera: int = 120) -> bytes:
    datos = json.dumps(cuerpo).encode() if cuerpo is not None else None
    cabeceras = {"Content-Type": "application/json", **(cabeceras or {})}
    peticion = urllib.request.Request(url, data=datos, headers=cabeceras, method=metodo)
    try:
        with urllib.request.urlopen(peticion, timeout=espera) as respuesta:
            return respuesta.read()
    except urllib.error.HTTPError as error:
        detalle = error.read().decode(errors="replace")[:400]
        raise RuntimeError(f"HTTP {error.code}: {detalle}") from None


def _json(url: str, **kwargs) -> dict:
    return json.loads(_pedir(url, **kwargs))


# --------------------------------------------------------------------------
# Cloudflare Workers AI
# --------------------------------------------------------------------------

def _cf_creditos() -> tuple[str, str] | None:
    cuenta = os.environ.get("CF_ACCOUNT_ID")
    token = os.environ.get("CF_API_TOKEN")
    return (cuenta, token) if cuenta and token else None


def _mosaicos(ancho: int, alto: int) -> int:
    """Cloudflare cobra por mosaicos de 512x512: se redondea hacia arriba por eje."""
    return math.ceil(ancho / 512) * math.ceil(alto / 512)


# Cada modelo de Cloudflare tiene su propio esquema y su propia fórmula. Los que
# usan `multipart` (flux-2-dev, flux-2-klein-*) no están acá: su esquema no
# documenta los campos y piden subir archivos, así que se prueban en el
# playground del dashboard o con un Worker.
CF_MODELOS = {
    "flux-1-schnell": {
        "etiqueta": "Cloudflare flux-1-schnell",
        "ruta": "@cf/black-forest-labs/flux-1-schnell",
        "pasos_max": 8, "pasos_def": 4,
        "seed": False, "tamano": False,
        "cuerpo": lambda p, s, w, h, n: {"prompt": p, "steps": n},
        # Salida fija 1024x1024 = 4 mosaicos, sin importar lo pedido.
        "neuronas": lambda w, h, n: 4 * (4.8 + n * 9.6),
        "nota": "1024x1024 fijo, sin seed",
    },
    "lucid-origin": {
        "etiqueta": "Cloudflare Lucid Origin (Leonardo)",
        "ruta": "@cf/leonardo/lucid-origin",
        "pasos_max": 40, "pasos_def": 20,
        "seed": True, "tamano": True,
        "cuerpo": lambda p, s, w, h, n: {
            "prompt": p, "width": w, "height": h, "num_steps": n,
            **({"seed": s} if s is not None else {})},
        "neuronas": lambda w, h, n: _mosaicos(w, h) * (636 + n * 12),
        "nota": "16:9 y seed reales",
    },
    "sdxl-lightning": {
        "etiqueta": "Cloudflare SDXL Lightning (beta)",
        "ruta": "@cf/bytedance/stable-diffusion-xl-lightning",
        "pasos_max": 20, "pasos_def": 8,
        "seed": True, "tamano": True,
        "cuerpo": lambda p, s, w, h, n: {
            "prompt": p, "width": w, "height": h, "num_steps": n,
            **({"seed": s} if s is not None else {})},
        # Beta sin fila de precio publicada: no se inventa un número.
        "neuronas": lambda w, h, n: None,
        "nota": "beta; precio no publicado",
    },
}


def cf_generar(modelo: str, prompt: str, seed: int | None, pasos: int,
               ancho: int, alto: int) -> tuple[bytes, str]:
    creditos = _cf_creditos()
    if not creditos:
        raise RuntimeError("faltan CF_ACCOUNT_ID / CF_API_TOKEN")
    cuenta, token = creditos
    info = CF_MODELOS[modelo]

    pasos = max(1, min(info["pasos_max"], pasos))
    if not info["tamano"]:
        cuerpo = info["cuerpo"](prompt, None, ancho, alto, pasos)
    else:
        cuerpo = info["cuerpo"](prompt, seed if info["seed"] else None,
                                ancho, alto, pasos)

    url = (f"https://api.cloudflare.com/client/v4/accounts/{cuenta}"
           f"/ai/run/{info['ruta']}")
    crudo = _json(url, cuerpo=cuerpo, cabeceras={"Authorization": f"Bearer {token}"})
    b64 = (crudo.get("result") or {}).get("image") or crudo.get("image")
    if not b64:
        raise RuntimeError(f"respuesta sin imagen: {str(crudo)[:300]}")
    return base64.b64decode(b64), "jpg"


# --------------------------------------------------------------------------
# fal.ai (cola: submit → status → result → descarga)
# --------------------------------------------------------------------------

def _fal_submit(endpoint: str, entrada: dict) -> bytes:
    clave = os.environ.get("FAL_KEY")
    if not clave:
        raise RuntimeError("falta FAL_KEY")
    cabeceras = {"Authorization": f"Key {clave}"}
    envio = _json(f"https://queue.fal.run/{endpoint}",
                  cuerpo=entrada, cabeceras=cabeceras)
    estado_url = envio["status_url"]
    respuesta_url = envio["response_url"]

    for _ in range(120):
        estado = _json(estado_url, metodo="GET", cabeceras=cabeceras)
        if estado.get("status") == "COMPLETED":
            if estado.get("error"):
                raise RuntimeError(f"el modelo falló: {estado['error']}")
            break
        time.sleep(1.5)
    else:
        raise RuntimeError("la cola no terminó en 3 minutos")

    resultado = _json(respuesta_url, metodo="GET", cabeceras=cabeceras)
    return resultado["images"][0]["url"].encode()


def _descargar(url: bytes) -> bytes:
    with urllib.request.urlopen(url.decode(), timeout=120) as r:
        return r.read()


def fal_zimage(prompt: str, seed: int | None, pasos: int) -> tuple[bytes, str]:
    entrada = {
        "prompt": prompt,
        "image_size": {"width": ANCHO, "height": ALTO},
        "num_inference_steps": max(1, min(8, pasos)),
        "output_format": "jpeg",
        "enable_safety_checker": True,
    }
    if seed is not None:
        entrada["seed"] = seed
    return _descargar(_fal_submit("fal-ai/z-image/turbo", entrada)), "jpg"


def fal_flux_schnell(prompt: str, seed: int | None, pasos: int) -> tuple[bytes, str]:
    entrada = {
        "prompt": prompt,
        "image_size": {"width": ANCHO, "height": ALTO},
        "num_inference_steps": max(1, min(12, pasos)),
        "output_format": "jpeg",
    }
    if seed is not None:
        entrada["seed"] = seed
    return _descargar(_fal_submit("fal-ai/flux/schnell", entrada)), "jpg"


def fal_nb2(prompt: str, seed: int | None, pasos: int) -> tuple[bytes, str]:
    entrada = {
        "prompt": prompt,
        "aspect_ratio": "16:9",
        "resolution": "1K",
        "output_format": "jpeg",
        "num_images": 1,
    }
    if seed is not None:
        entrada["seed"] = seed
    return _descargar(_fal_submit("fal-ai/nano-banana-2", entrada)), "jpg"


# --------------------------------------------------------------------------
# Catálogo
# --------------------------------------------------------------------------

def _usd_por_mp(precio_mp: float) -> float:
    return precio_mp * (ANCHO * ALTO) / 1_000_000


def _fal_disponible() -> bool:
    return bool(os.environ.get("FAL_KEY"))


def _cf_usd(modelo: str, pasos: int) -> float | None:
    neuronas = CF_MODELOS[modelo]["neuronas"](ANCHO, ALTO, pasos)
    return None if neuronas is None else neuronas * NEURONA_USD


def _cf_entrada(modelo: str) -> dict:
    info = CF_MODELOS[modelo]
    return {
        "etiqueta": info["etiqueta"],
        "disponible": lambda: _cf_creditos() is not None,
        "falta": "CF_ACCOUNT_ID / CF_API_TOKEN",
        "usd": lambda pasos: _cf_usd(modelo, pasos),
        "generar": lambda prompt, seed, pasos: cf_generar(
            modelo, prompt, seed, pasos, ANCHO, ALTO),
        "seed": info["seed"], "aspecto": info["tamano"],
        "nota": info["nota"],
    }


MODELOS = {
    "cf-schnell": _cf_entrada("flux-1-schnell"),
    "cf-lucid": _cf_entrada("lucid-origin"),
    "cf-sdxl": _cf_entrada("sdxl-lightning"),
    "fal-zimage": {
        "etiqueta": "fal Z-Image Turbo",
        "disponible": _fal_disponible,
        "falta": "FAL_KEY",
        "usd": lambda pasos: _usd_por_mp(0.005),
        "generar": fal_zimage,
        "seed": True, "aspecto": True,
        "nota": "16:9 real, seed, 8 pasos",
    },
    "fal-flux-schnell": {
        "etiqueta": "fal FLUX.1 schnell",
        "disponible": _fal_disponible,
        "falta": "FAL_KEY",
        "usd": lambda pasos: _usd_por_mp(0.003),
        "generar": fal_flux_schnell,
        "seed": True, "aspecto": True,
        "nota": "16:9 real, seed, 12 pasos",
    },
    "fal-nb2": {
        "etiqueta": "fal Nano Banana 2",
        "disponible": _fal_disponible,
        "falta": "FAL_KEY",
        "usd": lambda pasos: 0.08,
        "generar": fal_nb2,
        "seed": True, "aspecto": True,
        "nota": "el caro; referencia del techo de calidad",
    },
}


# --------------------------------------------------------------------------
# Hoja de contactos
# --------------------------------------------------------------------------

PLANTILLA = """<!doctype html>
<meta charset="utf-8">
<title>Comparador de modelos</title>
<style>
  :root {{ color-scheme: dark; }}
  body {{ font: 14px/1.5 system-ui, sans-serif; background: #111; color: #eee;
         margin: 24px; }}
  h1 {{ font-size: 20px; margin: 0 0 4px; }}
  p.prompt {{ color: #aaa; max-width: 70ch; }}
  table {{ border-collapse: collapse; }}
  th, td {{ padding: 6px; vertical-align: top; text-align: center; }}
  th {{ font-weight: 600; color: #9cd; }}
  img {{ max-width: 320px; display: block; border-radius: 4px; }}
  .meta {{ font-size: 12px; color: #888; }}
  .err {{ color: #f77; font-size: 12px; max-width: 280px; }}
  tfoot td {{ border-top: 1px solid #333; color: #ccc; }}
</style>
<h1>Comparador de modelos</h1>
<p class="prompt">{prompt}</p>
<table>
  <thead><tr><th>seed</th>{cabeceras}</tr></thead>
  <tbody>{filas}</tbody>
  <tfoot><tr><td>total</td>{totales}</tr></tfoot>
</table>
"""


def escribir_contacto(destino: Path, prompt: str, modelos: list[str],
                      filas: list[dict]) -> None:
    cabeceras = "".join(
        f"<th>{MODELOS[m]['etiqueta']}<br><span class='meta'>"
        f"{MODELOS[m]['nota']}</span></th>" for m in modelos)

    por_seed: dict[str, list[dict]] = {}
    for fila in filas:
        por_seed.setdefault(str(fila["seed"]), []).append(fila)

    cuerpo = []
    for seed, grupo in por_seed.items():
        celdas = []
        for modelo in modelos:
            fila = next((f for f in grupo if f["modelo"] == modelo), None)
            if not fila:
                celdas.append("<td class='meta'>—</td>")
            elif fila["error"]:
                celdas.append(f"<td class='err'>{fila['error']}</td>")
            else:
                costo = f"${float(fila['usd']):.4f}" if fila["usd"] else "precio ?"
                celdas.append(
                    f"<td><img src='{fila['archivo']}' alt='{modelo} seed {seed}'>"
                    f"<span class='meta'>{costo} · "
                    f"{fila['ms']} ms</span></td>")
        cuerpo.append(f"<tr><td>{seed}</td>{''.join(celdas)}</tr>")

    totales = []
    for modelo in modelos:
        suma = sum(float(f["usd"]) for f in filas
                   if f["modelo"] == modelo and not f["error"] and f["usd"])
        totales.append(f"<td>${suma:.4f}</td>")

    destino.write_text(PLANTILLA.format(
        prompt=prompt, cabeceras=cabeceras,
        filas="".join(cuerpo), totales="".join(totales)), encoding="utf-8")


# --------------------------------------------------------------------------
# Programa
# --------------------------------------------------------------------------

def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__,
                                     formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--prompt", help="el prompt a comparar")
    parser.add_argument("--prompt-file", help="o un archivo con el prompt")
    parser.add_argument("--modelos", default=",".join(MODELOS),
                        help=f"lista separada por comas ({', '.join(MODELOS)})")
    parser.add_argument("--seeds", type=int, default=2, help="cuántos seeds por modelo")
    parser.add_argument("--seed-inicial", type=int, default=100)
    parser.add_argument("--pasos", type=int, default=4)
    parser.add_argument("--salida", default="comparacion", help="carpeta de salida")
    parser.add_argument("--max-usd", type=float, default=1.0, help="tope de gasto")
    parser.add_argument("--dry-run", action="store_true",
                        help="solo mostrar el plan y el costo estimado")
    parser.add_argument("--permitir-beta", action="store_true",
                        help="incluye modelos sin precio publicado (costo desconocido)")
    parser.add_argument("--env", help="archivo KEY=VALOR con las credenciales "
                                      "(se carga antes de decidir qué correr)")
    args = parser.parse_args()

    if args.env:
        for linea in Path(args.env).read_text(encoding="utf-8").splitlines():
            linea = linea.strip()
            if not linea or linea.startswith("#") or "=" not in linea:
                continue
            clave, valor = linea.split("=", 1)
            os.environ.setdefault(clave.strip(), valor.strip().strip("'\""))


    prompt = args.prompt or (
        Path(args.prompt_file).read_text(encoding="utf-8").strip()
        if args.prompt_file else None)
    if not prompt:
        parser.error("falta --prompt o --prompt-file")

    elegidos = [m.strip() for m in args.modelos.split(",") if m.strip()]
    desconocidos = [m for m in elegidos if m not in MODELOS]
    if desconocidos:
        parser.error(f"modelo desconocido: {', '.join(desconocidos)}")

    print(f"\nprompt: {prompt[:110]}{'…' if len(prompt) > 110 else ''}")
    print(f"encuadre: {ANCHO}x{ALTO} (los que lo permiten) · pasos: {args.pasos}"
          f" · {args.seeds} corrida(s) por modelo\n")

    plan, unitario, total = [], {}, 0.0
    for modelo in elegidos:
        info = MODELOS[modelo]
        if not info["disponible"]():
            print(f"  – {info['etiqueta']}: se salta (falta {info['falta']})")
            continue

        precio = info["usd"](args.pasos)
        if precio is None:
            if not args.permitir_beta:
                print(f"  – {info['etiqueta']}: precio no publicado; "
                      "se salta (usar --permitir-beta para probarlo igual)")
                continue
            precio = 0.0
            print(f"  ! {info['etiqueta']}: precio desconocido, no entra en el tope")

        unitario[modelo] = precio
        total += precio * args.seeds
        plan.append(modelo)
        print(f"  + {info['etiqueta']:<34} ${precio * args.seeds:.4f}  ({info['nota']})")

    if not plan:
        print("\nNo queda ningún modelo para correr (faltan credenciales o precios).")
        return 1

    print(f"\n  total estimado: ${total:.4f}")
    if total > args.max_usd:
        print(f"  se pasa del tope (${args.max_usd:.2f}); no se genera nada.")
        return 1
    if args.dry_run:
        print("  (dry-run: no se llamó a nadie)\n")
        return 0

    carpeta = Path(args.salida)
    carpeta.mkdir(parents=True, exist_ok=True)
    filas: list[dict] = []

    for modelo in plan:
        info = MODELOS[modelo]
        (carpeta / modelo).mkdir(exist_ok=True)
        for i in range(args.seeds):
            seed = None if not info["seed"] else args.seed_inicial + i
            print(f"  · {info['etiqueta']} seed={seed} … ", end="", flush=True)
            arranque = time.time()
            try:
                bytes_imagen, extension = info["generar"](prompt, seed, args.pasos)
                nombre = (carpeta / modelo / f"s{seed if seed is not None else i}"
                          ).with_suffix(f".{extension}")
                nombre.write_bytes(bytes_imagen)
                ms = int((time.time() - arranque) * 1000)
                filas.append({"modelo": modelo, "seed": seed, "ms": ms,
                              "usd": f"{unitario[modelo]:.5f}",
                              "archivo": str(nombre), "error": ""})
                print(f"ok · {ms} ms")
            except Exception as error:  # noqa: BLE001 — se reporta y se sigue
                ms = int((time.time() - arranque) * 1000)
                filas.append({"modelo": modelo, "seed": seed, "ms": ms, "usd": "",
                              "archivo": "", "error": str(error)[:200]})
                print(f"falló · {error}")

    csv_path = carpeta / "resultados.csv"
    with csv_path.open("w", newline="", encoding="utf-8") as archivo:
        escritor = csv.DictWriter(
            archivo, fieldnames=["modelo", "seed", "ms", "usd", "archivo", "error"])
        escritor.writeheader()
        escritor.writerows(filas)

    contacto = carpeta / "contacto.html"
    escribir_contacto(contacto, prompt, plan, filas)

    gastado = sum(float(f["usd"]) for f in filas if f["usd"] and not f["error"])
    print(f"\n  gastado ≈ ${gastado:.4f}")
    print(f"  hoja de contactos: {contacto.resolve()}")
    print(f"  detalle:           {csv_path.resolve()}\n")
    return 0


if __name__ == "__main__":
    sys.exit(main())
