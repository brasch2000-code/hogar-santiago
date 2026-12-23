"""Exporta o carga los datasets procesados del Gran Santiago en Supabase / PostGIS.

Modos disponibles (--mode):
  - export-sql (default): genera lotes SQL idempotentes (<= 450 KB c/u) en
    pipeline/data/raw/supabase_sql/ para aplicar vía Supabase MCP, SQL Editor o psql.
  - db: ejecuta los lotes SQL generados contra SUPABASE_DB_URL / DATABASE_URL (requiere psycopg).
  - rest: actualiza public.zone_prices vía PostgREST usando SUPABASE_URL + SUPABASE_SECRET_KEY.

Uso:
    python pipeline/src/04_load_supabase.py --mode export-sql
    python pipeline/src/04_load_supabase.py --mode db
    python pipeline/src/04_load_supabase.py --mode rest
"""

from __future__ import annotations

import argparse
import json
import math
import os
import sys
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parents[2]
PROC = ROOT / "pipeline" / "data" / "processed"
REF_PRICES_PATH = ROOT / "pipeline" / "data" / "reference_prices_santiago.json"
DEFAULT_SQL_DIR = ROOT / "pipeline" / "data" / "raw" / "supabase_sql"
MAX_CHUNK_BYTES = 450_000
PRICE_SOURCE = "referencia_pieza_a_sii_2026"

POI_FILES: list[tuple[str, str, str | None]] = [
    ("pois_metro.geojson", "OSM Overpass", "metro"),
    ("pois_transporte_extra.geojson", "EFE / Metro Futuro", None),
    ("pois_salud.geojson", "DEIS MINSAL", None),
    ("pois_educacion.geojson", "MINEDUC 2026 + PAES/SNED", "colegio"),
    ("pois_parvularia.geojson", "IDE Chile Parvularia + MINEDUC + OSM", "parvularia"),
    ("pois_servicios.geojson", "OSM Overpass", None),
]

COMUNA_COLS = [
    "cod_comuna",
    "nombre",
    "provincia",
    "area_km2",
    "poblacion",
    "geom",
    "centroide",
    "cead_periodo",
    "enusc_periodo",
    "enusc_vhdv_pct",
    "delitos_total",
    "delitos_dmcs",
    "delitos_tasa_100k",
    "dmcs_tasa_100k",
    "violencia_tasa_100k",
    "homicidios_tasa_100k",
    "lesiones_graves_tasa_100k",
    "score_enusc",
    "score_gravedad_cead",
    "score_seguridad",
    "seguridad_micro_min",
    "seguridad_micro_max",
    "stop_robos_violencia_12m",
    "stop_lesiones_12m",
    "stop_robos_fuerza_12m",
    "stop_hurtos_12m",
    "score_transporte",
    "score_calidad_colegios",
    "score_acceso_colegios",
    "score_colegios",
    "score_parvularia",
    "score_educacion",
    "score_salud",
    "score_servicios",
    "metro_dist_mediana_m",
    "estaciones_metro_total",
    "colegios_total",
    "colegios_regulares_total",
    "colegios_evaluados_total",
    "colegios_alto_total",
    "colegios_excelencia_total",
    "colegios_paes_prom",
    "colegios_sned_prom",
    "jardines_total",
    "salas_cuna_total",
    "salud_total",
    "supermercados_total",
    "farmacias_total",
    "parques_total",
    "hex_count",
    "sii_vut_mediana_uf_m2",
    "sii_ah_count",
    "portonazos_tasa_100k",
    "robo_vivienda_tasa_100k",
    "score_seg_vehicular_resid",
    "score_trans_metro_tren",
    "score_trans_bus",
    "score_trans_auto",
    "score_trans_bici",
    "score_trans_futuro",
    "score_edu_jardines",
    "score_edu_salas_cuna",
    "score_sal_primaria",
    "score_sal_urgencia",
    "score_sal_primaria_pub",
    "score_sal_urg_pub",
    "score_sal_primaria_priv",
    "score_sal_urg_priv",
    "score_serv_parques",
    "score_serv_super",
    "score_serv_farma",
    "score_serv_barrio",
    "auto_min_centro_punta",
    "auto_min_sanhattan_punta",
    "auto_taco_extra_pct",
    "ciclovia_km_prom",
    "sii_plusvalia_suelo_pct",
    "cap_rate_bruto_depto_pct",
    "cap_rate_bruto_casa_pct",
    "aire_mp25_anual",
    "alerta_aire",
]

HEX_COLS = [
    "hex_id",
    "cod_comuna",
    "geom",
    "centroide",
    "metro_dist_m",
    "metro_cercano",
    "metro_cercano_comb",
    "metro_1km",
    "metro_comb_dist_m",
    "metro_comb_cercano",
    "metro_comb_1km",
    "paraderos_500m",
    "colegios_1km",
    "colegios_pagados_1km",
    "colegios_subv_1km",
    "colegios_mun_1km",
    "colegios_regulares_2km",
    "colegios_alto_2km",
    "colegios_excelencia_2km",
    "colegios_paes_prom",
    "colegios_sned_prom",
    "mejor_colegio_cercano",
    "mejor_colegio_dist_m",
    "mejor_colegio_calidad",
    "mejor_colegio_paes",
    "jardin_dist_m",
    "jardin_cercano",
    "jardines_1km",
    "salas_cuna_1km",
    "salud_dist_m",
    "salud_cercano",
    "salud_1500m",
    "urgencia_2km",
    "supermercados_1km",
    "farmacias_1km",
    "parques_1km",
    "enusc_vhdv_pct",
    "homicidios_tasa_100k",
    "lesiones_graves_tasa_100k",
    "dmcs_tasa_100k",
    "score_transporte",
    "score_calidad_colegios",
    "score_acceso_colegios",
    "score_colegios",
    "score_parvularia",
    "score_educacion",
    "score_salud",
    "score_servicios",
    "score_seguridad",
    "score_seguridad_comuna",
    "delta_seguridad_stop",
    "stop_nivel_relativo",
    "stop_robos_violencia_12m",
    "stop_lesiones_12m",
    "stop_robos_fuerza_12m",
    "stop_hurtos_12m",
    "cuadrante_nombre",
    "comisaria_nombre",
    "score_enusc",
    "score_gravedad_cead",
    "factor_micro_precio",
    "factor_micro_precio_depto",
    "factor_micro_precio_casa",
    "sii_ah_codigo",
    "sii_vut_clp_m2",
    "sii_vut_uf_m2",
    "sii_cat_constructiva",
    "sii_densidad",
    "sii_ah_origen",
    "portonazos_tasa_100k",
    "robo_vivienda_tasa_100k",
    "score_seg_vehicular_resid",
    "tren_dist_m",
    "tren_cercano",
    "buses_punta_1h_500m",
    "rutas_punta_500m",
    "autopista_dist_m",
    "autopista_cercana",
    "auto_min_centro_punta",
    "auto_min_sanhattan_punta",
    "auto_taco_extra_pct",
    "ciclovia_dist_m",
    "ciclovia_km_1km",
    "futuro_estacion_cercana",
    "futuro_linea_cercana",
    "futuro_dist_m",
    "parque_dist_m",
    "parque_cercano",
    "parques_ha_1km",
    "ferias_800m",
    "comercios_barrio_800m",
    "deporte_cultura_800m",
    "score_trans_metro_tren",
    "score_trans_bus",
    "score_trans_auto",
    "score_trans_bici",
    "score_trans_futuro",
    "score_edu_jardines",
    "score_edu_salas_cuna",
    "score_sal_primaria",
    "score_sal_urgencia",
    "score_sal_primaria_pub",
    "score_sal_urg_pub",
    "score_sal_primaria_priv",
    "score_sal_urg_priv",
    "score_serv_parques",
    "score_serv_super",
    "score_serv_farma",
    "score_serv_barrio",
    "sii_plusvalia_suelo_pct",
    "cap_rate_bruto_depto_pct",
    "cap_rate_bruto_casa_pct",
    "aire_mp25_anual",
    "alerta_aire",
    "alerta_ruido",
    "alerta_falla_san_ramon",
]

PRICE_COLS = [
    "scope",
    "cod_comuna",
    "hex_id",
    "fuente",
    "es_estimado_referencial",
    "periodo",
    "uf_clp_referencia",
    "venta_uf_m2_depto",
    "venta_uf_m2_casa",
    "arriendo_clp_m2_depto",
    "arriendo_clp_m2_casa",
]

POI_COLS = [
    "poi_id",
    "cod_comuna",
    "categoria",
    "subcategoria",
    "nombre",
    "fuente",
    "metadata",
    "geom",
]


def load_json(path: Path) -> dict[str, Any]:
    return json.loads(path.read_text(encoding="utf-8"))


def clean_json_obj(val: Any) -> Any:
    if isinstance(val, float):
        if math.isnan(val) or math.isinf(val):
            return None
        return val
    if isinstance(val, dict):
        return {k: clean_json_obj(v) for k, v in val.items()}
    if isinstance(val, list):
        return [clean_json_obj(v) for v in val]
    return val


def sql_lit(val: Any) -> str:
    if val is None:
        return "NULL"
    if isinstance(val, bool):
        return "TRUE" if val else "FALSE"
    if isinstance(val, (int, float)):
        if isinstance(val, float) and (math.isnan(val) or math.isinf(val)):
            return "NULL"
        return str(val)
    text = str(val).replace("'", "''")
    return f"'{text}'"


def sql_int(val: Any) -> str:
    if val is None:
        return "NULL"
    if isinstance(val, float) and (math.isnan(val) or math.isinf(val)):
        return "NULL"
    return str(int(round(float(val))))


def sql_jsonb(obj: dict[str, Any]) -> str:
    raw = json.dumps(clean_json_obj(obj), ensure_ascii=False, separators=(",", ":"))
    escaped = raw.replace("'", "''")
    return f"'{escaped}'::jsonb"


def point_expr(lon: float, lat: float) -> str:
    return f"extensions.st_setsrid(extensions.st_makepoint({lon:.6f},{lat:.6f}),4326)"


def polygon_wkt(geom: dict[str, Any]) -> str:
    rings = geom["coordinates"]
    ring_strs: list[str] = []
    for ring in rings:
        pts = [f"{pt[0]:.6f} {pt[1]:.6f}" for pt in ring]
        if pts and pts[0] != pts[-1]:
            pts.append(pts[0])
        ring_strs.append(f"({','.join(pts)})")
    return f"POLYGON({','.join(ring_strs)})"


def write_batched_sql(
    out_dir: Path,
    prefix: str,
    header_prefix: str,
    rows: list[str],
    conflict_suffix: str,
    max_rows: int,
    single_file: bool = False,
) -> list[Path]:
    written: list[Path] = []
    chunk: list[str] = []
    chunk_bytes = 0
    header_bytes = len(header_prefix.encode("utf-8")) + len(conflict_suffix.encode("utf-8")) + 16
    part = 1

    def flush() -> None:
        nonlocal chunk, chunk_bytes, part
        if not chunk:
            return
        fname = f"{prefix}.sql" if single_file and part == 1 else f"{prefix}_{part:03d}.sql"
        path = out_dir / fname
        body = f"{header_prefix}\n" + ",\n".join(chunk) + f"\n{conflict_suffix}\n"
        path.write_text(body, encoding="utf-8")
        written.append(path)
        chunk = []
        chunk_bytes = 0
        part += 1

    for row in rows:
        row_b = len(row.encode("utf-8")) + 2
        if not single_file and chunk and (len(chunk) >= max_rows or header_bytes + chunk_bytes + row_b > MAX_CHUNK_BYTES):
            flush()
        chunk.append(row)
        chunk_bytes += row_b

    flush()
    return written


def build_comunas_sql(out_dir: Path) -> list[Path]:
    fc = load_json(PROC / "comunas_gran_santiago.geojson")
    rows: list[str] = []
    int_cols = {
        "cod_comuna",
        "poblacion",
        "delitos_total",
        "delitos_dmcs",
        "stop_robos_violencia_12m",
        "stop_lesiones_12m",
        "stop_robos_fuerza_12m",
        "stop_hurtos_12m",
        "metro_dist_mediana_m",
        "estaciones_metro_total",
        "colegios_total",
        "colegios_regulares_total",
        "colegios_evaluados_total",
        "colegios_alto_total",
        "colegios_excelencia_total",
        "jardines_total",
        "salas_cuna_total",
        "salud_total",
        "supermercados_total",
        "farmacias_total",
        "parques_total",
        "hex_count",
        "sii_ah_count",
    }
    for feat in fc["features"]:
        p = feat["properties"]
        geom_json = json.dumps(feat["geometry"], separators=(",", ":")).replace("'", "''")
        vals: list[str] = []
        for col in COMUNA_COLS:
            if col == "nombre":
                vals.append(sql_lit(p["comuna"]))
            elif col == "geom":
                vals.append(f"extensions.st_multi(extensions.st_setsrid(extensions.st_geomfromgeojson('{geom_json}'),4326))")
            elif col == "centroide":
                vals.append(point_expr(float(p["lon"]), float(p["lat"])))
            elif col in int_cols:
                vals.append(sql_int(p.get(col)))
            else:
                vals.append(sql_lit(p.get(col)))
        rows.append(f"({','.join(vals)})")

    update_set = ", ".join(f"{c} = EXCLUDED.{c}" for c in COMUNA_COLS if c != "cod_comuna")
    header = f"INSERT INTO public.comunas ({', '.join(COMUNA_COLS)}) VALUES"
    suffix = f"ON CONFLICT (cod_comuna) DO UPDATE SET {update_set}, updated_at = now();"
    return write_batched_sql(out_dir, "01_comunas", header, rows, suffix, max_rows=50, single_file=True)


def build_hexagons_sql(out_dir: Path) -> list[Path]:
    fc = load_json(PROC / "hexagons_gran_santiago.geojson")
    int_cols = {
        "cod_comuna",
        "metro_dist_m",
        "metro_1km",
        "metro_comb_dist_m",
        "metro_comb_1km",
        "paraderos_500m",
        "colegios_1km",
        "colegios_pagados_1km",
        "colegios_subv_1km",
        "colegios_mun_1km",
        "colegios_regulares_2km",
        "colegios_alto_2km",
        "colegios_excelencia_2km",
        "mejor_colegio_dist_m",
        "jardin_dist_m",
        "jardines_1km",
        "salas_cuna_1km",
        "salud_dist_m",
        "salud_1500m",
        "urgencia_2km",
        "supermercados_1km",
        "farmacias_1km",
        "parques_1km",
        "stop_robos_violencia_12m",
        "stop_lesiones_12m",
        "stop_robos_fuerza_12m",
        "stop_hurtos_12m",
        "sii_vut_clp_m2",
        "tren_dist_m",
        "buses_punta_1h_500m",
        "rutas_punta_500m",
        "autopista_dist_m",
        "ciclovia_dist_m",
        "futuro_dist_m",
        "parque_dist_m",
        "ferias_800m",
        "comercios_barrio_800m",
        "deporte_cultura_800m",
    }
    rows: list[str] = []
    for feat in fc["features"]:
        p = feat["properties"]
        wkt = polygon_wkt(feat["geometry"])
        vals: list[str] = []
        for col in HEX_COLS:
            if col == "geom":
                vals.append(f"extensions.st_geomfromtext('{wkt}',4326)")
            elif col == "centroide":
                vals.append(point_expr(float(p["lon"]), float(p["lat"])))
            elif col in int_cols:
                vals.append(sql_int(p.get(col)))
            else:
                vals.append(sql_lit(p.get(col)))
        rows.append(f"({','.join(vals)})")

    update_set = ", ".join(f"{c} = EXCLUDED.{c}" for c in HEX_COLS if c != "hex_id")
    header = f"INSERT INTO public.hexagons ({', '.join(HEX_COLS)}) VALUES"
    suffix = f"ON CONFLICT (hex_id) DO UPDATE SET {update_set}, updated_at = now();"
    return write_batched_sql(out_dir, "02_hexagons", header, rows, suffix, max_rows=300)


def collect_zone_price_records() -> list[dict[str, Any]]:
    meta = load_json(PROC / "metadata.json")
    ref_prices = load_json(REF_PRICES_PATH)
    ref_meta = ref_prices.get("metadata", {})
    periodo = str(meta.get("precios_referencia", {}).get("fecha_actualizacion") or ref_meta.get("fecha_actualizacion") or "2026-12")
    uf_ref = float(meta.get("precios_referencia", {}).get("uf_clp_referencia") or ref_meta.get("uf_clp_referencia") or 39500)
    es_est = bool(meta.get("precios_referencia", {}).get("es_estimado_referencial", True))

    records: list[dict[str, Any]] = []
    comunas_fc = load_json(PROC / "comunas_gran_santiago.geojson")
    for feat in comunas_fc["features"]:
        p = feat["properties"]
        records.append({
            "scope": "comuna",
            "cod_comuna": int(p["cod_comuna"]),
            "hex_id": None,
            "fuente": PRICE_SOURCE,
            "es_estimado_referencial": es_est,
            "periodo": periodo,
            "uf_clp_referencia": uf_ref,
            "venta_uf_m2_depto": p.get("venta_uf_m2_depto"),
            "venta_uf_m2_casa": p.get("venta_uf_m2_casa"),
            "arriendo_clp_m2_depto": p.get("arriendo_clp_m2_depto"),
            "arriendo_clp_m2_casa": p.get("arriendo_clp_m2_casa"),
        })

    hex_fc = load_json(PROC / "hexagons_gran_santiago.geojson")
    for feat in hex_fc["features"]:
        p = feat["properties"]
        records.append({
            "scope": "hexagon",
            "cod_comuna": int(p["cod_comuna"]),
            "hex_id": p["hex_id"],
            "fuente": PRICE_SOURCE,
            "es_estimado_referencial": es_est,
            "periodo": periodo,
            "uf_clp_referencia": uf_ref,
            "venta_uf_m2_depto": p.get("venta_uf_m2_depto"),
            "venta_uf_m2_casa": p.get("venta_uf_m2_casa"),
            "arriendo_clp_m2_depto": p.get("arriendo_clp_m2_depto"),
            "arriendo_clp_m2_casa": p.get("arriendo_clp_m2_casa"),
        })
    return records


def build_zone_prices_sql(out_dir: Path) -> list[Path]:
    records = collect_zone_price_records()
    com_rows: list[str] = []
    hex_rows: list[str] = []

    for r in records:
        row = f"({','.join(sql_lit(r[c]) for c in PRICE_COLS)})"
        if r["scope"] == "comuna":
            com_rows.append(row)
        else:
            hex_rows.append(row)

    header = f"INSERT INTO public.zone_prices ({', '.join(PRICE_COLS)}) VALUES"
    update_set = ", ".join(
        f"{c} = EXCLUDED.{c}"
        for c in [
            "es_estimado_referencial",
            "uf_clp_referencia",
            "venta_uf_m2_depto",
            "venta_uf_m2_casa",
            "arriendo_clp_m2_depto",
            "arriendo_clp_m2_casa",
        ]
    )

    written: list[Path] = []
    com_suffix = f"ON CONFLICT (cod_comuna, fuente, periodo) WHERE scope = 'comuna' DO UPDATE SET {update_set};"
    written.extend(write_batched_sql(out_dir, "03_zone_prices_comuna", header, com_rows, com_suffix, max_rows=50, single_file=True))

    hex_suffix = f"ON CONFLICT (hex_id, fuente, periodo) WHERE scope = 'hexagon' DO UPDATE SET {update_set};"
    written.extend(write_batched_sql(out_dir, "03_zone_prices_hex", header, hex_rows, hex_suffix, max_rows=800))
    return written


def build_pois_sql(out_dir: Path) -> list[Path]:
    rows: list[str] = []
    skip_meta = {"id", "nombre", "categoria", "subcategoria", "cod_comuna"}

    for fname, fuente, forced_cat in POI_FILES:
        fc = load_json(PROC / fname)
        for feat in fc["features"]:
            p = feat["properties"]
            lon, lat = feat["geometry"]["coordinates"][:2]
            cat = forced_cat or p.get("categoria")
            if fname == "pois_metro.geojson":
                subcat = p.get("lineas_comb") or "Metro"
            else:
                subcat = p.get("subcategoria")
            meta = {k: v for k, v in p.items() if k not in skip_meta}
            vals = [
                sql_lit(p["id"]),
                sql_int(p.get("cod_comuna")),
                sql_lit(cat),
                sql_lit(subcat),
                sql_lit(p.get("nombre") or "Sin nombre"),
                sql_lit(fuente),
                sql_jsonb(meta),
                point_expr(float(lon), float(lat)),
            ]
            rows.append(f"({','.join(vals)})")

    update_set = ", ".join(f"{c} = EXCLUDED.{c}" for c in POI_COLS if c != "poi_id")
    header = f"INSERT INTO public.pois ({', '.join(POI_COLS)}) VALUES"
    suffix = f"ON CONFLICT (poi_id) DO UPDATE SET {update_set}, updated_at = now();"
    return write_batched_sql(out_dir, "04_pois", header, rows, suffix, max_rows=1000)


def build_cleanup_stale_sql(out_dir: Path) -> list[Path]:
    """Elimina hexágonos despoblados y POIs filtrados que hayan quedado de cargas previas."""
    hex_fc = load_json(PROC / "hexagons_gran_santiago.geojson")
    valid_hex_ids = [sql_lit(f["properties"]["hex_id"]) for f in hex_fc["features"]]

    valid_poi_ids: list[str] = []
    for fname, _fuente, _forced_cat in POI_FILES:
        fc = load_json(PROC / fname)
        for f in fc["features"]:
            valid_poi_ids.append(sql_lit(f["properties"]["id"]))

    lines = [
        "-- Limpieza idempotente de filas obsoletas (hexágonos despoblados y POIs filtrados v2)",
        f"DELETE FROM public.hexagons WHERE NOT (hex_id = ANY(ARRAY[{','.join(valid_hex_ids)}]::text[]));",
        f"DELETE FROM public.pois WHERE NOT (poi_id = ANY(ARRAY[{','.join(valid_poi_ids)}]::text[]));",
    ]
    path = out_dir / "05_cleanup_stale.sql"
    path.write_text("\n".join(lines) + "\n", encoding="utf-8")
    return [path]


def mode_export_sql(sql_dir: Path) -> list[Path]:
    sql_dir.mkdir(parents=True, exist_ok=True)
    for old in sql_dir.glob("*.sql"):
        old.unlink()

    files: list[Path] = []
    files.extend(build_comunas_sql(sql_dir))
    files.extend(build_hexagons_sql(sql_dir))
    files.extend(build_zone_prices_sql(sql_dir))
    files.extend(build_pois_sql(sql_dir))
    files.extend(build_cleanup_stale_sql(sql_dir))

    print(f"[export-sql] Generados {len(files)} archivos SQL en {sql_dir}")
    for f in files:
        size_kb = f.stat().st_size / 1024
        print(f"  - {f.name:34s} {size_kb:7.1f} KB")
    return files


def mode_db(sql_dir: Path) -> int:
    db_url = os.environ.get("SUPABASE_DB_URL") or os.environ.get("DATABASE_URL")
    if not db_url:
        print("[db] Falta variable SUPABASE_DB_URL (o DATABASE_URL). Configúrala en pipeline/.env o en el entorno.")
        return 1
    try:
        import psycopg  # type: ignore
    except ImportError:
        print("[db] Falta instalar psycopg. Ejecuta: pip install psycopg[binary]")
        return 1

    files = sorted(sql_dir.glob("*.sql"))
    if not files:
        files = mode_export_sql(sql_dir)

    with psycopg.connect(db_url) as conn:
        with conn.cursor() as cur:
            for f in files:
                print(f"[db] Ejecutando {f.name}...")
                cur.execute(f.read_text(encoding="utf-8"))
        conn.commit()
    print(f"[db] Carga completa ({len(files)} archivos aplicados).")
    return 0


def mode_rest() -> int:
    url = (os.environ.get("SUPABASE_URL") or "").rstrip("/")
    secret = os.environ.get("SUPABASE_SECRET_KEY") or ""
    if not url or not secret:
        print("[rest] Faltan SUPABASE_URL y/o SUPABASE_SECRET_KEY en el entorno.")
        return 1

    import requests

    records = collect_zone_price_records()
    headers = {
        "apikey": secret,
        "Authorization": f"Bearer {secret}",
        "Content-Type": "application/json",
        "Prefer": "return=minimal",
    }

    com_records = [r for r in records if r["scope"] == "comuna"]
    hex_records = [r for r in records if r["scope"] == "hexagon"]

    periodo = records[0]["periodo"]
    # Reemplazo limpio e idempotente por fuente + periodo sin depender de on_conflict sobre índice parcial
    del_resp = requests.delete(
        f"{url}/rest/v1/zone_prices",
        params={"fuente": f"eq.{PRICE_SOURCE}", "periodo": f"eq.{periodo}"},
        headers=headers,
        timeout=30,
    )
    if del_resp.status_code not in (200, 204):
        print(f"[rest] Error limpiando zone_prices ({del_resp.status_code}): {del_resp.text[:300]}")
        return 1

    all_batches = [com_records] + [hex_records[i : i + 500] for i in range(0, len(hex_records), 500)]
    for idx, batch in enumerate(all_batches, 1):
        resp = requests.post(
            f"{url}/rest/v1/zone_prices",
            headers=headers,
            json=batch,
            timeout=60,
        )
        if resp.status_code not in (200, 201, 204):
            print(f"[rest] Error en batch {idx} ({resp.status_code}): {resp.text[:300]}")
            return 1
        print(f"[rest] Batch {idx}/{len(all_batches)} cargado ({len(batch)} filas)")

    print(f"[rest] zone_prices actualizado: {len(records)} filas ({PRICE_SOURCE}, {periodo}).")
    return 0


def load_env_file(path: Path) -> None:
    if not path.is_file():
        return
    for raw_line in path.read_text(encoding="utf-8").splitlines():
        line = raw_line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, val = line.split("=", 1)
        key = key.strip()
        val = val.strip()
        if len(val) >= 2 and val[0] == val[-1] and val[0] in ('"', "'"):
            val = val[1:-1]
        if key and val:
            os.environ.setdefault(key, val)


def main() -> int:
    load_env_file(ROOT / "pipeline" / ".env")
    parser = argparse.ArgumentParser(description="Carga datasets del Gran Santiago en Supabase / PostGIS.")
    parser.add_argument(
        "--mode",
        choices=["export-sql", "db", "rest"],
        default="export-sql",
        help="Modo de ejecución (default: export-sql)",
    )
    parser.add_argument(
        "--sql-dir",
        type=Path,
        default=DEFAULT_SQL_DIR,
        help="Carpeta destino para lotes SQL",
    )
    args = parser.parse_args()

    if args.mode == "export-sql":
        mode_export_sql(args.sql_dir)
        return 0
    if args.mode == "db":
        return mode_db(args.sql_dir)
    return mode_rest()


if __name__ == "__main__":
    raise SystemExit(main())
