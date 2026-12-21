"""Valida los GeoJSON procesados del Gran Santiago e imprime tabla de control.

Uso:
    python pipeline/src/03_validate.py
"""

from __future__ import annotations

import json
import sys
from pathlib import Path

import numpy as np
import pandas as pd

ROOT = Path(__file__).resolve().parents[2]
PROC = ROOT / "pipeline" / "data" / "processed"

SAMPLE_COMUNAS = [
    "Vitacura",
    "Las Condes",
    "Providencia",
    "Ñuñoa",
    "Santiago",
    "San Miguel",
    "La Florida",
    "Maipú",
    "Estación Central",
    "Puente Alto",
]


def load_fc(name: str) -> dict:
    return json.loads((PROC / name).read_text(encoding="utf-8"))


def check(cond: bool, msg: str, errors: list[str]) -> None:
    prefix = "[OK]" if cond else "[FAIL]"
    print(f"{prefix} {msg}")
    if not cond:
        errors.append(msg)


def main() -> int:
    errors: list[str] = []
    comunas_fc = load_fc("comunas_gran_santiago.geojson")
    hex_fc = load_fc("hexagons_gran_santiago.geojson")
    metro_fc = load_fc("pois_metro.geojson")
    salud_fc = load_fc("pois_salud.geojson")
    edu_fc = load_fc("pois_educacion.geojson")
    serv_fc = load_fc("pois_servicios.geojson")
    meta = json.loads((PROC / "metadata.json").read_text(encoding="utf-8"))

    # 1. Comunas checks
    n_com = len(comunas_fc["features"])
    check(n_com == 37, f"Comunas count == 37 (got {n_com})", errors)
    df_c = pd.DataFrame([f["properties"] for f in comunas_fc["features"]])
    req_c = ["cod_comuna", "comuna", "dmcs_tasa_100k", "score_seguridad", "venta_uf_m2_depto", "arriendo_clp_m2_depto"]
    check(not df_c[req_c].isna().any().any(), "Comunas: sin nulos en seguridad ni precios", errors)

    # 2. Hexagons checks
    n_hex = len(hex_fc["features"])
    check(1200 <= n_hex <= 4500, f"Hexágonos en rango [1200, 4500] (got {n_hex})", errors)
    df_h = pd.DataFrame([f["properties"] for f in hex_fc["features"]])
    score_cols = ["score_transporte", "score_educacion", "score_salud", "score_servicios", "score_seguridad"]
    check(not df_h[score_cols].isna().any().any(), "Hexágonos: sin NaNs/nulos en puntajes", errors)
    for col in score_cols:
        mn, mx = float(df_h[col].min()), float(df_h[col].max())
        check(0.0 <= mn and mx <= 100.0, f"{col} en [0, 100] (min={mn:.1f}, max={mx:.1f})", errors)

    # Coords inside Gran Santiago
    coords_ok = (
        df_h["lat"].between(-33.70, -33.20).all()
        and df_h["lon"].between(-70.90, -70.44).all()
    )
    check(bool(coords_ok), "Hexágonos dentro del bounding box del Gran Santiago", errors)

    # 3. POI counts
    n_metro = len(metro_fc["features"])
    n_salud = len(salud_fc["features"])
    n_edu = len(edu_fc["features"])
    serv_cats = pd.Series([f["properties"]["categoria"] for f in serv_fc["features"]]).value_counts().to_dict()
    n_sup = serv_cats.get("supermercado", 0)
    n_far = serv_cats.get("farmacia", 0)
    n_pk = serv_cats.get("parque", 0)

    check(110 <= n_metro <= 165, f"Estaciones Metro deduplicadas en [110, 165] (got {n_metro})", errors)
    check(n_salud >= 200, f"Centros de salud DEIS >= 200 (got {n_salud})", errors)
    check(n_edu >= 500, f"Colegios MINEDUC >= 500 (got {n_edu})", errors)
    check(n_sup >= 150, f"Supermercados OSM >= 150 (got {n_sup})", errors)
    check(n_far >= 200, f"Farmacias OSM >= 200 (got {n_far})", errors)
    check(n_pk >= 300, f"Parques OSM >= 300 (got {n_pk})", errors)

    # 4. File size sanity
    hex_size_mb = meta["file_sizes_bytes"]["hexagons_gran_santiago.geojson"] / (1024 * 1024)
    check(hex_size_mb < 6.0, f"Tamaño hexagons_gran_santiago.geojson < 6 MB ({hex_size_mb:.2f} MB)", errors)

    # 5. Summary sanity-check table
    print("\n=== TABLA DE CONTROL — COMUNAS DE REFERENCIA (CEAD " + meta["cead_periodo"] + ") ===")
    sub = df_c[df_c["comuna"].isin(SAMPLE_COMUNAS)].copy()
    sub["orden"] = sub["comuna"].apply(lambda x: SAMPLE_COMUNAS.index(x))
    sub = sub.sort_values("orden")[
        [
            "comuna",
            "hex_count",
            "venta_uf_m2_depto",
            "arriendo_clp_m2_depto",
            "dmcs_tasa_100k",
            "score_seguridad",
            "score_transporte",
            "score_servicios",
            "metro_dist_mediana_m",
        ]
    ]
    print(sub.to_string(index=False))

    print("\n=== TOP 5 COMUNAS POR SCORE SEGURIDAD (menor tasa DMCS) ===")
    print(
        df_c.sort_values("dmcs_tasa_100k")[["comuna", "poblacion", "dmcs_tasa_100k", "score_seguridad"]]
        .head(5)
        .to_string(index=False)
    )
    print("\n=== BOTTOM 5 COMUNAS POR SCORE SEGURIDAD (mayor tasa DMCS) ===")
    print(
        df_c.sort_values("dmcs_tasa_100k", ascending=False)[["comuna", "poblacion", "dmcs_tasa_100k", "score_seguridad"]]
        .head(5)
        .to_string(index=False)
    )

    if errors:
        print(f"\nVALIDACIÓN FALLÓ ({len(errors)} errores):")
        for e in errors:
            print("  -", e)
        return 1
    print("\nVALIDACIÓN EXITOSA: todos los controles pasaron.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
