"""Valida los GeoJSON procesados del Gran Santiago e imprime tabla de control.

Uso:
    python pipeline/src/03_validate.py
"""

from __future__ import annotations

import json
import math
import sys
import unicodedata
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
    trans_extra_fc = load_fc("pois_transporte_extra.geojson")
    ciclovias_fc = load_fc("pois_ciclovias.geojson")
    salud_fc = load_fc("pois_salud.geojson")
    edu_fc = load_fc("pois_educacion.geojson")
    prv_fc = load_fc("pois_parvularia.geojson")
    serv_fc = load_fc("pois_servicios.geojson")
    commute_graph = json.loads((PROC / "commute_graph.json").read_text(encoding="utf-8"))
    meta = json.loads((PROC / "metadata.json").read_text(encoding="utf-8"))

    # 1. Comunas checks
    n_com = len(comunas_fc["features"])
    check(n_com == 37, f"Comunas count == 37 (got {n_com})", errors)
    df_c = pd.DataFrame([f["properties"] for f in comunas_fc["features"]])
    req_c = [
        "cod_comuna",
        "comuna",
        "enusc_vhdv_pct",
        "homicidios_tasa_100k",
        "lesiones_graves_tasa_100k",
        "dmcs_tasa_100k",
        "score_enusc",
        "score_gravedad_cead",
        "score_seguridad",
        "score_calidad_colegios",
        "score_acceso_colegios",
        "score_colegios",
        "score_educacion",
        "venta_uf_m2_depto",
        "arriendo_clp_m2_depto",
        "sii_vut_mediana_uf_m2",
        "sii_ah_count",
    ]
    check(not df_c[req_c].isna().any().any(), "Comunas: sin nulos en seguridad (ENUSC/CEAD), calidad escolar, SII ni precios", errors)

    # Sanity checks de seguridad compuestos
    sec_by_name = dict(zip(df_c["comuna"], df_c["score_seguridad"]))
    check(sec_by_name["Vitacura"] > sec_by_name["Puente Alto"], f"Seguridad: Vitacura ({sec_by_name['Vitacura']}) > Puente Alto ({sec_by_name['Puente Alto']})", errors)
    check(sec_by_name["Las Condes"] > sec_by_name["Puente Alto"], f"Seguridad: Las Condes ({sec_by_name['Las Condes']}) > Puente Alto ({sec_by_name['Puente Alto']})", errors)
    check(sec_by_name["Providencia"] > sec_by_name["Santiago"], f"Seguridad: Providencia ({sec_by_name['Providencia']}) > Santiago ({sec_by_name['Santiago']})", errors)
    check(sec_by_name["Lo Barnechea"] > sec_by_name["La Pintana"], f"Seguridad: Lo Barnechea ({sec_by_name['Lo Barnechea']}) > La Pintana ({sec_by_name['La Pintana']})", errors)

    # Sanity checks de calidad académica escolar
    cal_by_name = dict(zip(df_c["comuna"], df_c["score_calidad_colegios"]))
    col_by_name = dict(zip(df_c["comuna"], df_c["score_colegios"]))
    edu_by_name = dict(zip(df_c["comuna"], df_c["score_educacion"]))
    check(cal_by_name["Vitacura"] > cal_by_name["La Pintana"], f"Calidad escolar: Vitacura ({cal_by_name['Vitacura']}) > La Pintana ({cal_by_name['La Pintana']})", errors)
    check(cal_by_name["Las Condes"] > cal_by_name["La Pintana"], f"Calidad escolar: Las Condes ({cal_by_name['Las Condes']}) > La Pintana ({cal_by_name['La Pintana']})", errors)
    check(cal_by_name["Providencia"] > cal_by_name["Lo Espejo"], f"Calidad escolar: Providencia ({cal_by_name['Providencia']}) > Lo Espejo ({cal_by_name['Lo Espejo']})", errors)
    check(cal_by_name["Ñuñoa"] > cal_by_name["Cerro Navia"], f"Calidad escolar: Ñuñoa ({cal_by_name['Ñuñoa']}) > Cerro Navia ({cal_by_name['Cerro Navia']})", errors)
    check(col_by_name["Vitacura"] > col_by_name["La Pintana"], f"Score colegios: Vitacura ({col_by_name['Vitacura']}) > La Pintana ({col_by_name['La Pintana']})", errors)
    check(col_by_name["Las Condes"] > col_by_name["La Pintana"], f"Score colegios: Las Condes ({col_by_name['Las Condes']}) > La Pintana ({col_by_name['La Pintana']})", errors)
    check(col_by_name["Providencia"] > col_by_name["Lo Espejo"], f"Score colegios: Providencia ({col_by_name['Providencia']}) > Lo Espejo ({col_by_name['Lo Espejo']})", errors)
    check(edu_by_name["Vitacura"] > edu_by_name["La Pintana"], f"Educación: Vitacura ({edu_by_name['Vitacura']}) > La Pintana ({edu_by_name['La Pintana']})", errors)
    check(edu_by_name["Las Condes"] > edu_by_name["La Pintana"], f"Educación: Las Condes ({edu_by_name['Las Condes']}) > La Pintana ({edu_by_name['La Pintana']})", errors)
    check(edu_by_name["Providencia"] > edu_by_name["La Pintana"], f"Educación: Providencia ({edu_by_name['Providencia']}) > La Pintana ({edu_by_name['La Pintana']})", errors)
    check(edu_by_name["Ñuñoa"] > edu_by_name["La Pintana"], f"Educación: Ñuñoa ({edu_by_name['Ñuñoa']}) > La Pintana ({edu_by_name['La Pintana']})", errors)

    # 2. Hexagons checks
    n_hex = len(hex_fc["features"])
    check(1200 <= n_hex <= 2900, f"Hexágonos HABITADOS en rango [1200, 2900] (got {n_hex})", errors)
    df_h = pd.DataFrame([f["properties"] for f in hex_fc["features"]])
    com_hex_counts = df_h.groupby("comuna").size()
    check(
        len(com_hex_counts) == 37 and int(com_hex_counts.min()) >= 5,
        f"Las 37 comunas retienen >= 5 hexágonos habitados (comunas={len(com_hex_counts)}, mín={int(com_hex_counts.min())})",
        errors,
    )
    score_cols = [
        "score_transporte",
        "score_trans_metro_tren",
        "score_trans_bus",
        "score_trans_auto",
        "score_trans_bici",
        "score_trans_futuro",
        "score_calidad_colegios",
        "score_acceso_colegios",
        "score_colegios",
        "score_edu_jardines",
        "score_edu_salas_cuna",
        "score_parvularia",
        "score_educacion",
        "score_salud",
        "score_sal_primaria",
        "score_sal_urgencia",
        "score_sal_primaria_pub",
        "score_sal_urg_pub",
        "score_sal_primaria_priv",
        "score_sal_urg_priv",
        "score_servicios",
        "score_serv_parques",
        "score_serv_super",
        "score_serv_farma",
        "score_serv_barrio",
        "score_seguridad",
        "score_seg_vehicular_resid",
        "score_enusc",
        "score_gravedad_cead",
    ]
    extra_nonnull = [
        "metro_comb_dist_m",
        "tren_dist_m",
        "buses_punta_1h_500m",
        "auto_min_centro_punta",
        "auto_taco_extra_pct",
        "ciclovia_dist_m",
        "ciclovia_km_1km",
        "futuro_dist_m",
        "parque_dist_m",
        "parques_ha_1km",
        "ferias_800m",
        "comercios_barrio_800m",
        "deporte_cultura_800m",
        "jardin_dist_m",
        "jardines_1km",
        "salas_cuna_1km",
        "score_seguridad_comuna",
        "delta_seguridad_stop",
        "stop_nivel_relativo",
        "stop_robos_violencia_12m",
        "stop_lesiones_12m",
        "stop_robos_fuerza_12m",
        "stop_hurtos_12m",
        "cuadrante_nombre",
        "comisaria_nombre",
        "enusc_vhdv_pct",
        "homicidios_tasa_100k",
        "lesiones_graves_tasa_100k",
        "portonazos_tasa_100k",
        "robo_vivienda_tasa_100k",
        "aire_mp25_anual",
        "alerta_aire",
        "alerta_ruido",
        "alerta_falla_san_ramon",
        "factor_micro_precio_depto",
        "factor_micro_precio_casa",
        "sii_ah_codigo",
        "sii_vut_clp_m2",
        "sii_vut_uf_m2",
        "sii_cat_constructiva",
        "sii_densidad",
        "sii_ah_origen",
    ]
    check(not df_h[score_cols + extra_nonnull].isna().any().any(), "Hexágonos: sin NaNs/nulos en puntajes ni métricas ENUSC/CEAD/STOP/cuadrante/SII", errors)
    for col in score_cols:
        mn, mx = float(df_h[col].min()), float(df_h[col].max())
        check(0.0 <= mn and mx <= 100.0, f"{col} en [0, 100] (min={mn:.1f}, max={mx:.1f})", errors)

    # SII Reavalúo 2026 differentiated price factor checks
    fd_min, fd_max = float(df_h["factor_micro_precio_depto"].min()), float(df_h["factor_micro_precio_depto"].max())
    fc_min, fc_max = float(df_h["factor_micro_precio_casa"].min()), float(df_h["factor_micro_precio_casa"].max())
    check(0.75 <= fd_min and fd_max <= 1.32, f"factor_micro_precio_depto en [0.75, 1.32] (min={fd_min:.3f}, max={fd_max:.3f})", errors)
    check(0.65 <= fc_min and fc_max <= 1.48, f"factor_micro_precio_casa en [0.65, 1.48] (min={fc_min:.3f}, max={fc_max:.3f})", errors)

    dep_means = df_h.groupby("comuna")["factor_micro_precio_depto"].mean()
    cas_means = df_h.groupby("comuna")["factor_micro_precio_casa"].mean()
    check(
        bool((dep_means.between(0.97, 1.03)).all()),
        f"Media comunal factor_micro_precio_depto en [0.97, 1.03] (min={dep_means.min():.3f}, max={dep_means.max():.3f})",
        errors,
    )
    check(
        bool((cas_means.between(0.97, 1.03)).all()),
        f"Media comunal factor_micro_precio_casa en [0.97, 1.03] (min={cas_means.min():.3f}, max={cas_means.max():.3f})",
        errors,
    )
    direct_or_c = df_h["sii_ah_origen"].isin(["directo", "comercial_acotado"])
    is_urb = (df_h["paraderos_500m"] >= 3) | (df_h["colegios_1km"] >= 1) | (df_h["supermercados_1km"] >= 1)
    urb_cov = float(direct_or_c[is_urb].mean())
    min_com_hxc = int(direct_or_c.groupby(df_h["comuna"]).sum().min())
    check(
        urb_cov >= 0.75,
        f"Cobertura SII H/X/C en trama urbana consolidada >= 75% (got {100.0 * urb_cov:.1f}%, global {100.0 * float(direct_or_c.mean()):.1f}%)",
        errors,
    )
    check(
        min_com_hxc >= 10,
        f"Todas las 37 comunas tienen >= 10 hexágonos SII directos/C (mínimo={min_com_hxc})",
        errors,
    )
    std_dep = float(df_h["factor_micro_precio_depto"].std())
    std_cas = float(df_h["factor_micro_precio_casa"].std())
    check(
        std_cas > std_dep,
        f"Dispersión factor_casa ({std_cas:.3f}) > factor_depto ({std_dep:.3f})",
        errors,
    )

    d_min, d_max = float(df_h["delta_seguridad_stop"].min()), float(df_h["delta_seguridad_stop"].max())
    check(-15.0 <= d_min and d_max <= 15.0, f"delta_seguridad_stop en [-15, 15] (min={d_min:.1f}, max={d_max:.1f})", errors)
    for cname in ("Providencia", "Ñuñoa", "Santiago"):
        sub_s = df_h[df_h["comuna"] == cname]["score_seguridad"]
        rng = float(sub_s.max() - sub_s.min())
        check(rng >= 15.0, f"Variación micro seguridad en {cname} >= 15 pts (rango={rng:.1f})", errors)
    check(meta["counts"].get("cuadrantes_rm", 0) >= 250, f"Cuadrantes RM >= 250 (got {meta['counts'].get('cuadrantes_rm', 0)})", errors)

    # Coords inside Gran Santiago
    coords_ok = (
        df_h["lat"].between(-33.70, -33.20).all()
        and df_h["lon"].between(-70.90, -70.44).all()
    )
    check(bool(coords_ok), "Hexágonos dentro del bounding box del Gran Santiago", errors)

    # 3. POI counts
    n_metro = len(metro_fc["features"])
    n_comb = sum(1 for f in metro_fc["features"] if f["properties"].get("es_combinacion"))
    n_salud = len(salud_fc["features"])
    n_edu = len(edu_fc["features"])
    n_reg = sum(1 for f in edu_fc["features"] if f["properties"].get("es_escolar_regular"))
    n_eval = sum(1 for f in edu_fc["features"] if f["properties"].get("calidad_score") is not None)
    n_alto = sum(1 for f in edu_fc["features"] if f["properties"].get("nivel_calidad") == "Alto")
    n_exc = sum(1 for f in edu_fc["features"] if f["properties"].get("sned_excelencia"))
    n_prv = len(prv_fc["features"])
    n_sc = sum(1 for f in prv_fc["features"] if f["properties"].get("tiene_sala_cuna"))
    serv_cats = pd.Series([f["properties"]["categoria"] for f in serv_fc["features"]]).value_counts().to_dict()
    n_sup = serv_cats.get("supermercado", 0)
    n_far = serv_cats.get("farmacia", 0)
    n_pk = serv_cats.get("parque", 0)

    check(110 <= n_metro <= 165, f"Estaciones Metro deduplicadas en [110, 165] (got {n_metro})", errors)
    check(n_comb == 17, f"Estaciones Metro combinación == 17 (got {n_comb})", errors)
    metro_names_low = [f["properties"].get("nombre", "").lower() for f in metro_fc["features"]]
    check(
        all("alameda" != nm and "metrotren" not in nm for nm in metro_names_low),
        "Bug 4: pois_metro.geojson sin estación EFE Alameda / Metrotren",
        errors,
    )

    tren_feats = [f for f in trans_extra_fc["features"] if f["properties"].get("categoria") == "tren_efe"]
    fut_feats = [f for f in trans_extra_fc["features"] if f["properties"].get("categoria") == "transporte_futuro"]
    check(len(tren_feats) == 10, f"EFE Tren Nos == 10 estaciones (got {len(tren_feats)})", errors)
    check(len(fut_feats) >= 60, f"Estaciones futuras Metro/EFE >= 60 (got {len(fut_feats)})", errors)

    def _norm(s: str) -> str:
        return "".join(ch for ch in unicodedata.normalize("NFD", str(s).lower()) if unicodedata.category(ch) != "Mn")

    bad_salud_terms = ("clinica dental", "centro dental", "sapu dental", "laboratorio clinico", "dialisis", "gendarmeria", "penitenciari", "atencion remota", "hospital digital")
    bad_salud = [
        f["properties"].get("nombre", "")
        for f in salud_fc["features"]
        if any(t in _norm(f"{f['properties'].get('nombre', '')} {f['properties'].get('subcategoria', '')}") for t in bad_salud_terms)
        or (
            "dental" in _norm(f"{f['properties'].get('nombre', '')} {f['properties'].get('subcategoria', '')}")
            and "medico" not in _norm(f"{f['properties'].get('nombre', '')}")
        )
    ]
    check(len(bad_salud) == 0, f"Bug 1: 0 establecimientos excluidos en pois_salud.geojson (got {len(bad_salud)})", errors)

    # Bug 3: urban centroids close to an inhabited hexagon of the same comuna
    m_lat = 111320.0
    m_lon = 111320.0 * math.cos(math.radians(-33.4489))
    max_cent_dist = 0.0
    for _, crow in df_c.iterrows():
        sub_c = df_h[df_h["cod_comuna"] == crow["cod_comuna"]]
        dists_c = np.hypot((sub_c["lon"] - crow["lon"]) * m_lon, (sub_c["lat"] - crow["lat"]) * m_lat)
        max_cent_dist = max(max_cent_dist, float(dists_c.min()))
    check(max_cent_dist <= 1500.0, f"Bug 3: centroides comunales urbanos <= 1500 m de hex habitado (max={max_cent_dist:.0f} m)", errors)

    # Parques por pertenencia (0 m) y ha verdes
    n_pk_zero = int((df_h["parque_dist_m"] == 0).sum())
    check(n_pk_zero >= 200 and float(df_h["parques_ha_1km"].max()) > 5.0, f"Parques poligonales: hex con dist=0 m ({n_pk_zero}) y ha_1km máx={df_h['parques_ha_1km'].max():.1f}", errors)

    # Bug 2: consistencia AH code -> Cat./Dens. (segunda y tercera letra de código SII si es H/X/C)
    ah_mismatches = 0
    for _, hrow in df_h.iterrows():
        code = str(hrow["sii_ah_codigo"] or "").upper()
        if len(code) >= 3 and code[0] in ("H", "X", "C"):
            c_map = {"A": "Alta", "B": "Alta", "M": "Media", "C": "Media", "D": "Baja", "E": "Baja"}
            d_map = {"A": "Alta", "M": "Media", "B": "Baja"}
            # En SII, algunos códigos usan dígitos; solo validar cuando siguen esquema letra clara
            if code[1] in ("A", "M", "B") and code[2] in d_map:
                if code[1] == "A" and hrow["sii_cat_constructiva"] != "Alta":
                    ah_mismatches += 1
    check(ah_mismatches == 0, f"Bug 2: consistencia SII código AH vs categoría (discrepancias={ah_mismatches})", errors)

    # Ciclovías y commute_graph.json
    check(len(ciclovias_fc["features"]) >= 1500, f"Ciclovías OSM tramos >= 1500 (got {len(ciclovias_fc['features'])})", errors)
    check(
        len(commute_graph.get("auto", {}).get("nodes", [])) >= 1000
        and len(commute_graph.get("tp", {}).get("nodes", [])) >= 1000,
        f"commute_graph.json válido (auto={len(commute_graph.get('auto', {}).get('nodes', []))}, tp={len(commute_graph.get('tp', {}).get('nodes', []))})",
        errors,
    )

    check(n_salud >= 200, f"Centros de salud DEIS >= 200 (got {n_salud})", errors)
    check(n_edu >= 500, f"Colegios MINEDUC >= 500 (got {n_edu})", errors)
    check(n_reg >= 1400, f"Colegios regulares K-12 >= 1400 (got {n_reg})", errors)
    check(n_eval >= 1400, f"Colegios evaluados PAES/SNED >= 1400 (got {n_eval})", errors)
    check(n_alto >= 80, f"Colegios rendimiento Alto (>=68) >= 80 (got {n_alto})", errors)
    check(n_exc >= 250, f"Colegios Excelencia SNED >= 250 (got {n_exc})", errors)
    check(n_prv >= 800, f"Jardines y Salas Cuna >= 800 (got {n_prv})", errors)
    check(n_sc >= 300, f"Establecimientos con Sala Cuna >= 300 (got {n_sc})", errors)
    check(n_sup >= 150, f"Supermercados OSM >= 150 (got {n_sup})", errors)
    check(n_far >= 200, f"Farmacias OSM >= 200 (got {n_far})", errors)
    check(n_pk >= 300, f"Parques OSM >= 300 (got {n_pk})", errors)

    # 4. File size sanity
    hex_size_mb = meta["file_sizes_bytes"]["hexagons_gran_santiago.geojson"] / (1024 * 1024)
    check(hex_size_mb < 6.0, f"Tamaño hexagons_gran_santiago.geojson < 6 MB ({hex_size_mb:.2f} MB)", errors)

    # 5. Summary sanity-check table
    print(f"\n=== TABLA DE CONTROL — COMUNAS (ENUSC {meta['enusc_periodo']} + CEAD {meta['cead_periodo']}) ===")
    sub = df_c[df_c["comuna"].isin(SAMPLE_COMUNAS)].copy()
    sub["orden"] = sub["comuna"].apply(lambda x: SAMPLE_COMUNAS.index(x))
    sub = sub.sort_values("orden")[
        [
            "comuna",
            "enusc_vhdv_pct",
            "homicidios_tasa_100k",
            "lesiones_graves_tasa_100k",
            "dmcs_tasa_100k",
            "score_seguridad",
            "score_transporte",
        ]
    ]
    print(sub.to_string(index=False))

    print("\n=== TOP 5 COMUNAS POR SCORE SEGURIDAD (compuesto ENUSC + gravedad CEAD) ===")
    print(
        df_c.sort_values("score_seguridad", ascending=False)[
            ["comuna", "enusc_vhdv_pct", "homicidios_tasa_100k", "lesiones_graves_tasa_100k", "score_seguridad"]
        ]
        .head(5)
        .to_string(index=False)
    )
    print("\n=== BOTTOM 5 COMUNAS POR SCORE SEGURIDAD (compuesto ENUSC + gravedad CEAD) ===")
    print(
        df_c.sort_values("score_seguridad")[
            ["comuna", "enusc_vhdv_pct", "homicidios_tasa_100k", "lesiones_graves_tasa_100k", "score_seguridad"]
        ]
        .head(5)
        .to_string(index=False)
    )

    print("\n=== COMPARACIÓN MICRO: HEXÁGONOS CERCA DE COMBINACIÓN vs LÍNEA SIMPLE ===")
    near_comb = (
        df_h[(df_h["metro_comb_dist_m"] <= 500) & (df_h["metro_comb_cercano"].isin(["Plaza Egaña", "Tobalaba", "Irarrázaval"]))]
        .sort_values("metro_comb_dist_m")
        .drop_duplicates("metro_comb_cercano")
        .head(3)
    )
    near_single = (
        df_h[(df_h["metro_dist_m"] <= 500) & (df_h["metro_comb_dist_m"] >= 1800) & (~df_h["metro_cercano_comb"])]
        .sort_values("metro_comb_dist_m", ascending=False)
        .drop_duplicates("metro_cercano")
        .head(3)
    )
    cols_m = ["hex_id", "comuna", "metro_cercano", "metro_dist_m", "metro_comb_cercano", "metro_comb_dist_m", "paraderos_500m", "score_transporte"]
    print("-- Cerca de combinación (<= 500 m):")
    print(near_comb[cols_m].to_string(index=False))
    print("-- Cerca de estación simple (<= 500 m, comb >= 1800 m):")
    print(near_single[cols_m].to_string(index=False))

    print(f"\n=== TABLA CALIDAD ESCOLAR (PAES {meta.get('paes_periodo')} + SNED {meta.get('sned_periodo')}) ===")
    edu_sub = df_c[df_c["comuna"].isin(SAMPLE_COMUNAS)].copy()
    edu_sub["orden"] = edu_sub["comuna"].apply(lambda x: SAMPLE_COMUNAS.index(x))
    edu_sub = edu_sub.sort_values("orden")[
        [
            "comuna",
            "colegios_regulares_total",
            "colegios_paes_prom",
            "colegios_alto_total",
            "colegios_excelencia_total",
            "score_calidad_colegios",
            "score_colegios",
            "score_educacion",
        ]
    ]
    print(edu_sub.to_string(index=False))

    print(f"\n=== MICRO-SEGURIDAD STOP ({meta.get('stop_periodo')}) + PLAN CUADRANTE ===")
    for cname in ("Providencia", "Ñuñoa", "Santiago", "Las Condes", "Maipú", "Puente Alto"):
        sub = df_h[df_h["comuna"] == cname].sort_values("score_seguridad")
        lo, hi = sub.iloc[0], sub.iloc[-1]
        print(f"  {cname} (ancla={lo['score_seguridad_comuna']:.1f}):")
        print(
            f"    - Crítico : {lo['score_seguridad']:4.1f} (Δ={lo['delta_seguridad_stop']:+5.1f}) | "
            f"RV={lo['stop_robos_violencia_12m']} Les={lo['stop_lesiones_12m']} RF={lo['stop_robos_fuerza_12m']} | "
            f"{lo['cuadrante_nombre']} · {lo['comisaria_nombre']}"
        )
        print(
            f"    - Calmado : {hi['score_seguridad']:4.1f} (Δ={hi['delta_seguridad_stop']:+5.1f}) | "
            f"RV={hi['stop_robos_violencia_12m']} Les={hi['stop_lesiones_12m']} RF={hi['stop_robos_fuerza_12m']} | "
            f"{hi['cuadrante_nombre']} · {hi['comisaria_nombre']}"
        )

    print(f"\n=== CALIBRACIÓN MICRO PRECIOS SII ({meta.get('sii_periodo', '2026')}) ===")
    for cname in ("Providencia", "Las Condes", "Lo Barnechea", "Ñuñoa", "Santiago", "Puente Alto"):
        sub_p = df_h[df_h["comuna"] == cname]
        if sub_p.empty:
            continue
        sub_d = sub_p.sort_values("factor_micro_precio_depto")
        lo_d, hi_d = sub_d.iloc[0], sub_d.iloc[-1]
        sub_k = sub_p.sort_values("factor_micro_precio_casa")
        lo_k, hi_k = sub_k.iloc[0], sub_k.iloc[-1]
        print(f"  {cname} (AH únicas={sub_p['sii_ah_codigo'].nunique()}, directas={(sub_p['sii_ah_origen']=='directo').sum()}/{len(sub_p)}):")
        print(
            f"    - Depto: {lo_d['venta_uf_m2_depto']:5.1f} UF/m² (×{lo_d['factor_micro_precio_depto']:.2f} {lo_d['sii_ah_codigo']} {lo_d['sii_vut_uf_m2']:.1f} UF/m² [{lo_d['sii_ah_origen']}]) "
            f"↔ {hi_d['venta_uf_m2_depto']:5.1f} UF/m² (×{hi_d['factor_micro_precio_depto']:.2f} {hi_d['sii_ah_codigo']} {hi_d['sii_vut_uf_m2']:.1f} UF/m² [{hi_d['sii_ah_origen']}])"
        )
        print(
            f"    - Casa : {lo_k['venta_uf_m2_casa']:5.1f} UF/m² (×{lo_k['factor_micro_precio_casa']:.2f} {lo_k['sii_ah_codigo']} Cat.{lo_k['sii_cat_constructiva']}/Dens.{lo_k['sii_densidad']}) "
            f"↔ {hi_k['venta_uf_m2_casa']:5.1f} UF/m² (×{hi_k['factor_micro_precio_casa']:.2f} {hi_k['sii_ah_codigo']} Cat.{hi_k['sii_cat_constructiva']}/Dens.{hi_k['sii_densidad']})"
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
