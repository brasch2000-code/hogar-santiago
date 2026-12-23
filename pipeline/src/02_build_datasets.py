"""Procesa las fuentes abiertas del Gran Santiago y genera GeoJSON + metadata.

Salidas en pipeline/data/processed/:
  - comunas_gran_santiago.geojson
  - hexagons_gran_santiago.geojson
  - pois_metro.geojson
  - pois_salud.geojson
  - pois_educacion.geojson
  - pois_servicios.geojson
  - metadata.json

Uso:
    python pipeline/src/02_build_datasets.py
"""

from __future__ import annotations

import json
import math
import re
import unicodedata
from datetime import datetime, timezone
from pathlib import Path

import numpy as np
import pandas as pd
from scipy.spatial import cKDTree

from v2_layers import (
    build_road_graph_and_metrics,
    build_tp_commute_graph,
    compute_hex_park_metrics,
    is_near_falla_san_ramon,
    load_ciclovias,
    load_future_transit,
    load_gtfs_stops_and_tren,
    load_osm_kindergartens,
    load_parks_polygons,
    load_res_streets_and_aeroways,
    load_sinca_mma,
    load_vida_barrio,
)

ROOT = Path(__file__).resolve().parents[2]
RAW_DIR = ROOT / "pipeline" / "data" / "raw"
OUT_DIR = ROOT / "pipeline" / "data" / "processed"
PRICES_PATH = ROOT / "pipeline" / "data" / "reference_prices_santiago.json"
FUTURE_TRANSIT_PATH = ROOT / "pipeline" / "data" / "future_transit_santiago.json"
OUT_DIR.mkdir(parents=True, exist_ok=True)

# 37 comunas del Gran Santiago: 32 Provincia de Santiago + 5 conurbación metropolitana
GRAN_SANTIAGO_CODES = set(range(13101, 13133)) | {
    13201,  # Puente Alto
    13301,  # Colina
    13302,  # Lampa
    13401,  # San Bernardo
    13604,  # Padre Hurtado
}

# Centro de proyección métrica local (Santiago centro)
LAT0 = -33.4489
LON0 = -70.6693
M_PER_DEG_LAT = 111320.0
M_PER_DEG_LON = 111320.0 * math.cos(math.radians(LAT0))

HEX_RADIUS_M = 450.0
BBOX_LAT = (-33.66, -33.24)
BBOX_LON = (-70.87, -70.47)

# Delitos de Mayor Connotación Social (DMCS) presentes en CEAD
DMCS_DELITOS = {
    "Robos con violencia o intimidación",
    "Robo por sorpresa",
    "Robo violento de vehículo motorizado",
    "Robo en lugar habitado",
    "Robo en lugar no habitado",
    "Robo de vehículo motorizado",
    "Robo de objetos de o desde vehículo",
    "Otros robos con fuerza en las cosas",
    "Hurtos",
    "Lesiones leves",
    "Lesiones menos graves",
    "Lesiones graves o gravísimas",
    "Violaciones",
    "Homicidios",
}

VIOLENTOS_DELITOS = {
    "Robos con violencia o intimidación",
    "Robo violento de vehículo motorizado",
    "Lesiones graves o gravísimas",
    "Violaciones",
    "Homicidios",
    "Femicidios",
}

DEPE2_MAP = {
    1: "Municipal",
    2: "Particular Subvencionado",
    3: "Particular Pagado",
    4: "Corp. Adm. Delegada",
    5: "SLEP",
}

DEIS_EXCLUDE_TYPES_RAW = {
    "otro",
    "unidad de procedimientos móvil",
    "laboratorio clínico",
    "vacunatorio",
    "sala externa de toma de muestras (setm)",
    "clínica dental",
    "centro de diálisis",
    "dispositivo incorporado por crisis sanitaria",
    "atención remota",
    "centro de regulación médica de las urgencias (samu)",
    "centro corporación para la nutrición infantil (conin)",
}

# 17 estaciones de combinación vigentes del Metro de Santiago
METRO_COMBINACIONES = {
    "san pablo": "L1/L5",
    "los heroes": "L1/L2",
    "universidad de chile": "L1/L3",
    "baquedano": "L1/L5",
    "los leones": "L1/L6",
    "tobalaba": "L1/L4",
    "santa ana": "L2/L5",
    "puente cal y canto": "L2/L3",
    "franklin": "L2/L6",
    "la cisterna": "L2/L4A",
    "plaza de armas": "L3/L5",
    "irarrazaval": "L3/L5",
    "nunoa": "L3/L6",
    "plaza egana": "L3/L4",
    "vicuna mackenna": "L4/L4A",
    "vicente valdes": "L4/L5",
    "nuble": "L5/L6",
}


def to_xy(lat: np.ndarray | float, lon: np.ndarray | float):
    x = (np.asarray(lon, dtype=float) - LON0) * M_PER_DEG_LON
    y = (np.asarray(lat, dtype=float) - LAT0) * M_PER_DEG_LAT
    return x, y


def to_lonlat(x: float, y: float) -> tuple[float, float]:
    return (round(LON0 + x / M_PER_DEG_LON, 5), round(LAT0 + y / M_PER_DEG_LAT, 5))


def round_coords(obj):
    if isinstance(obj, list):
        if len(obj) >= 2 and isinstance(obj[0], (int, float)) and isinstance(obj[1], (int, float)):
            return [round(float(obj[0]), 5), round(float(obj[1]), 5)]
        return [round_coords(el) for el in obj]
    return obj


def norm_text(s: str) -> str:
    s = unicodedata.normalize("NFKD", str(s or "")).encode("ascii", "ignore").decode("ascii")
    s = re.sub(r"\s+", " ", s).strip().lower()
    return s


DEIS_EXCLUDE_TYPES = {norm_text(t) for t in DEIS_EXCLUDE_TYPES_RAW}


def parse_cl_float(val) -> float | None:
    if val is None or (isinstance(val, float) and math.isnan(val)):
        return None
    s = str(val).strip().replace(",", ".")
    if not s or s.lower() == "nan":
        return None
    try:
        return float(s)
    except ValueError:
        return None


def point_in_ring(lon: float, lat: float, ring: list[list[float]]) -> bool:
    inside = False
    n = len(ring)
    if n < 3:
        return False
    x1, y1 = ring[0][0], ring[0][1]
    for i in range(1, n + 1):
        x2, y2 = ring[i % n][0], ring[i % n][1]
        if ((y1 > lat) != (y2 > lat)) and (lon < (x2 - x1) * (lat - y1) / ((y2 - y1) or 1e-12) + x1):
            inside = not inside
        x1, y1 = x2, y2
    return inside


def point_in_polygon(lon: float, lat: float, coords: list) -> bool:
    if not coords:
        return False
    if not point_in_ring(lon, lat, coords[0]):
        return False
    for hole in coords[1:]:
        if point_in_ring(lon, lat, hole):
            return False
    return True


def build_comuna_matcher(comunas_features: list[dict]):
    entries = []
    for f in comunas_features:
        geom = f["geometry"]
        gtype = geom["type"]
        polys = [geom["coordinates"]] if gtype == "Polygon" else geom["coordinates"]
        all_pts = [pt for poly in polys for ring in poly for pt in ring]
        lons = [p[0] for p in all_pts]
        lats = [p[1] for p in all_pts]
        bbox = (min(lons), min(lats), max(lons), max(lats))
        entries.append((
            int(f["properties"]["cod_comuna"]),
            f["properties"]["Comuna"],
            bbox,
            polys,
        ))

    def match(lon: float, lat: float) -> int | None:
        for cod, _, (minx, miny, maxx, maxy), polys in entries:
            if minx <= lon <= maxx and miny <= lat <= maxy:
                for poly in polys:
                    if point_in_polygon(lon, lat, poly):
                        return cod
        return None

    return match, entries


def compute_area_km2(geom: dict) -> float:
    polys = [geom["coordinates"]] if geom["type"] == "Polygon" else geom["coordinates"]
    total = 0.0
    for poly in polys:
        for idx, ring in enumerate(poly):
            xs = np.array([(p[0] - LON0) * M_PER_DEG_LON for p in ring])
            ys = np.array([(p[1] - LAT0) * M_PER_DEG_LAT for p in ring])
            area = 0.5 * abs(float(np.dot(xs[:-1], ys[1:]) - np.dot(xs[1:], ys[:-1])))
            total += area if idx == 0 else -area
    return round(total / 1e6, 3)


def compute_centroid_lonlat(geom: dict) -> tuple[float, float]:
    polys = [geom["coordinates"]] if geom["type"] == "Polygon" else geom["coordinates"]
    best_ring = max((poly[0] for poly in polys), key=len)
    lons = [p[0] for p in best_ring[:-1]] or [best_ring[0][0]]
    lats = [p[1] for p in best_ring[:-1]] or [best_ring[0][1]]
    return (round(float(np.mean(lons)), 5), round(float(np.mean(lats)), 5))


def extract_osm_point(el: dict) -> tuple[float, float] | None:
    if "lat" in el and "lon" in el:
        return (float(el["lat"]), float(el["lon"]))
    center = el.get("center")
    if isinstance(center, dict) and "lat" in center and "lon" in center:
        return (float(center["lat"]), float(center["lon"]))
    return None


def load_comunas() -> list[dict]:
    data = json.loads((RAW_DIR / "rm_comunas.geojson").read_text(encoding="utf-8"))
    selected = []
    for f in data["features"]:
        cod = int(f["properties"]["cod_comuna"])
        if cod in GRAN_SANTIAGO_CODES:
            f["geometry"]["coordinates"] = round_coords(f["geometry"]["coordinates"])
            selected.append(f)
    selected.sort(key=lambda f: int(f["properties"]["cod_comuna"]))
    print(f"Comunas Gran Santiago: {len(selected)}")
    if len(selected) != 37:
        raise RuntimeError(f"Se esperaban 37 comunas, se encontraron {len(selected)}")
    return selected


def load_enusc_2024() -> tuple[dict[int, float], str]:
    enusc_path = RAW_DIR / "enusc_2024_sae.xlsx"
    df = pd.read_excel(enusc_path, skiprows=2)
    df.columns = ["cod", "comuna", "pct_vhdv", "lim_inf", "lim_sup", "tipo", "cv"]
    df["cod"] = pd.to_numeric(df["cod"], errors="coerce")
    df = df[df["cod"].isin(GRAN_SANTIAGO_CODES)].copy()
    mapping = {
        int(row["cod"]): round(float(row["pct_vhdv"]) * 100.0, 2)
        for _, row in df.iterrows()
        if pd.notna(row["pct_vhdv"])
    }
    missing = GRAN_SANTIAGO_CODES - set(mapping.keys())
    if missing:
        raise RuntimeError(f"ENUSC 2024 SAE incompleto, faltan comunas: {sorted(missing)}")
    print(f"ENUSC 2024 SAE cargado: {len(mapping)} / 37 comunas")
    return mapping, "2024"


def load_cead_security() -> tuple[dict[int, dict], str, str]:
    df = pd.read_parquet(RAW_DIR / "cead_delincuencia.parquet")
    df["year"] = df["fecha"].astype(str).str[:4].astype(int)
    # Pick latest year with full 12 months in RM
    rm = df[df["cut_region"] == 13].copy()
    months_per_year = rm.groupby("year")["fecha"].nunique()
    full_years = sorted(int(y) for y, m in months_per_year.items() if m == 12)
    target_year = full_years[-1]
    print(f"CEAD periodo seleccionado: {target_year} (12 meses)")

    enusc_map, enusc_period = load_enusc_2024()

    rm_y = rm[(rm["year"] == target_year) & (rm["cut_comuna"].isin(GRAN_SANTIAGO_CODES))].copy()
    rm_y["cod_comuna"] = rm_y["cut_comuna"].astype(int)
    rm_y["delito_str"] = rm_y["delito"].astype(str)

    tot = rm_y.groupby("cod_comuna")["delito_n"].sum()
    dmcs = rm_y[rm_y["delito_str"].isin(DMCS_DELITOS)].groupby("cod_comuna")["delito_n"].sum()
    viol = rm_y[rm_y["delito_str"].isin(VIOLENTOS_DELITOS)].groupby("cod_comuna")["delito_n"].sum()
    homic = rm_y[rm_y["delito_str"].isin({"Homicidios", "Femicidios"})].groupby("cod_comuna")["delito_n"].sum()
    les_graves = rm_y[rm_y["delito_str"] == "Lesiones graves o gravísimas"].groupby("cod_comuna")["delito_n"].sum()
    portonazos = rm_y[rm_y["delito_str"] == "Robo violento de vehículo motorizado"].groupby("cod_comuna")["delito_n"].sum()
    robo_viv = rm_y[rm_y["delito_str"] == "Robo en lugar habitado"].groupby("cod_comuna")["delito_n"].sum()

    # Load INE population projections for target_year
    pop_df = pd.read_csv(RAW_DIR / "censo_proyecciones_anio.csv")
    pop_y = pop_df[(pop_df["año"] == target_year) & (pop_df["cut_comuna"].isin(GRAN_SANTIAGO_CODES))]
    pop_map = dict(zip(pop_y["cut_comuna"].astype(int), pop_y["población"].astype(float)))

    enusc_vals = []
    gravedad_vals = []
    veh_res_vals = []
    out: dict[int, dict] = {}
    for cod in sorted(GRAN_SANTIAGO_CODES):
        pob = pop_map.get(cod, np.nan)
        t_all = float(tot.get(cod, 0.0))
        t_dmcs = float(dmcs.get(cod, 0.0))
        t_viol = float(viol.get(cod, 0.0))
        t_hom = float(homic.get(cod, 0.0))
        t_lg = float(les_graves.get(cod, 0.0))
        t_port = float(portonazos.get(cod, 0.0))
        t_rviv = float(robo_viv.get(cod, 0.0))
        dmcs_100k = (t_dmcs / pob) * 100000.0 if pob and pob > 0 else np.nan
        all_100k = (t_all / pob) * 100000.0 if pob and pob > 0 else np.nan
        viol_100k = (t_viol / pob) * 100000.0 if pob and pob > 0 else np.nan
        hom_100k = (t_hom / pob) * 100000.0 if pob and pob > 0 else 0.0
        lg_100k = (t_lg / pob) * 100000.0 if pob and pob > 0 else 0.0
        port_100k = (t_port / pob) * 100000.0 if pob and pob > 0 else 0.0
        rviv_100k = (t_rviv / pob) * 100000.0 if pob and pob > 0 else 0.0
        gravedad_idx = hom_100k * 10.0 + lg_100k
        veh_res_idx = port_100k * 2.0 + rviv_100k
        enusc_pct = enusc_map[cod]

        out[cod] = {
            "poblacion": int(round(pob)) if not np.isnan(pob) else None,
            "cead_periodo": str(target_year),
            "enusc_periodo": enusc_period,
            "enusc_vhdv_pct": enusc_pct,
            "delitos_total": int(round(t_all)),
            "delitos_dmcs": int(round(t_dmcs)),
            "delitos_tasa_100k": round(all_100k, 1),
            "dmcs_tasa_100k": round(dmcs_100k, 1),
            "violencia_tasa_100k": round(viol_100k, 1),
            "homicidios_tasa_100k": round(hom_100k, 1),
            "lesiones_graves_tasa_100k": round(lg_100k, 1),
            "portonazos_tasa_100k": round(port_100k, 1),
            "robo_vivienda_tasa_100k": round(rviv_100k, 1),
            "gravedad_cead_idx": round(gravedad_idx, 1),
            "veh_res_idx": round(veh_res_idx, 1),
        }
        enusc_vals.append(enusc_pct)
        gravedad_vals.append(math.log1p(max(gravedad_idx, 0.0)))
        veh_res_vals.append(math.log1p(max(veh_res_idx, 0.0)))

    # Composite score_seguridad v2: 45% ENUSC + 25% gravedad violenta + 30% portonazos y robo en vivienda
    en_arr = np.array(enusc_vals, dtype=float)
    en_lo, en_hi = float(np.percentile(en_arr, 5)), float(np.percentile(en_arr, 95))
    en_den = max(en_hi - en_lo, 1e-6)

    gr_arr = np.array(gravedad_vals, dtype=float)
    gr_lo, gr_hi = float(np.percentile(gr_arr, 5)), float(np.percentile(gr_arr, 95))
    gr_den = max(gr_hi - gr_lo, 1e-6)

    vr_arr = np.array(veh_res_vals, dtype=float)
    vr_lo, vr_hi = float(np.percentile(vr_arr, 5)), float(np.percentile(vr_arr, 95))
    vr_den = max(vr_hi - vr_lo, 1e-6)

    for cod, rec in out.items():
        en_norm = float(np.clip((rec["enusc_vhdv_pct"] - en_lo) / en_den, 0.0, 1.0))
        gr_norm = float(np.clip((math.log1p(max(rec["gravedad_cead_idx"], 0.0)) - gr_lo) / gr_den, 0.0, 1.0))
        vr_norm = float(np.clip((math.log1p(max(rec["veh_res_idx"], 0.0)) - vr_lo) / vr_den, 0.0, 1.0))
        score_enusc = 96.0 - 84.0 * en_norm
        score_gravedad = 96.0 - 84.0 * gr_norm
        score_veh_res = 96.0 - 84.0 * vr_norm
        rec["score_enusc"] = round(score_enusc, 1)
        rec["score_gravedad_cead"] = round(score_gravedad, 1)
        rec["score_seg_vehicular_resid"] = round(score_veh_res, 1)
        rec["score_seguridad"] = round(0.45 * score_enusc + 0.25 * score_gravedad + 0.30 * score_veh_res, 1)

    return out, str(target_year), enusc_period


def load_metro(match_comuna) -> list[dict]:
    data = json.loads((RAW_DIR / "osm_metro.json").read_text(encoding="utf-8"))
    raw_pts = []
    for el in data.get("elements", []):
        pt = extract_osm_point(el)
        if not pt:
            continue
        lat, lon = pt
        tags = el.get("tags", {})
        name = tags.get("name")
        if not name:
            continue
        if not (BBOX_LAT[0] <= lat <= BBOX_LAT[1] and BBOX_LON[0] <= lon <= BBOX_LON[1]):
            continue
        # Only Santiago Metro (skip Tren Nos / Metrotren / EFE Central)
        network = str(tags.get("network", "")).lower()
        operator = str(tags.get("operator", "")).lower()
        station = str(tags.get("station", "")).lower()
        if "metrotren" in network or "efe" in operator or "alameda - nos" in network:
            continue
        if station != "subway" and "metro" not in network and "metro" not in operator:
            continue
        cod = match_comuna(lon, lat)
        if cod is None:
            continue
        lineas_comb = METRO_COMBINACIONES.get(norm_text(name), "")
        es_comb = bool(lineas_comb)
        raw_pts.append({
            "id": str(el["id"]),
            "nombre": name.strip(),
            "norm": norm_text(name),
            "lat": lat,
            "lon": lon,
            "cod_comuna": cod,
            "wheelchair": tags.get("wheelchair") == "yes",
            "es_combinacion": es_comb,
            "lineas_comb": lineas_comb,
            "num_lineas": 2 if es_comb else 1,
        })

    # Deduplicate transfer nodes < 200 m with same normalized name (or < 110 m regardless)
    kept: list[dict] = []
    for p in raw_pts:
        px, py = to_xy(p["lat"], p["lon"])
        dup = False
        for k in kept:
            kx, ky = to_xy(k["lat"], k["lon"])
            dist = math.hypot(px - kx, py - ky)
            if (p["norm"] == k["norm"] and dist < 250) or dist < 110:
                dup = True
                break
        if not dup:
            kept.append(p)

    matched_comb = {k["norm"] for k in kept if k["es_combinacion"]}
    missing_comb = set(METRO_COMBINACIONES.keys()) - matched_comb
    if missing_comb:
        raise RuntimeError(f"Faltan estaciones de combinación Metro: {sorted(missing_comb)}")

    print(f"Metro deduplicado: {len(kept)} estaciones ({len(matched_comb)} combinaciones, desde {len(raw_pts)} nodos)")
    return kept


def load_deis_salud(match_comuna) -> list[dict]:
    df = pd.read_csv(RAW_DIR / "deis_salud.csv", sep=";", encoding="utf-8-sig", low_memory=False)
    df = df[df["RegionCodigo"].astype(str) == "13"].copy()
    estado = df["EstadoFuncionamiento"].astype(str).str.strip().str.lower()
    df = df[estado.str.startswith("vigente")]

    out = []
    seen = set()
    excluded_closed = 0
    for _, row in df.iterrows():
        tipo_raw = str(row.get("TipoEstablecimientoGlosa", "")).strip()
        tipo_norm = norm_text(tipo_raw)
        if tipo_norm in DEIS_EXCLUDE_TYPES:
            continue
        sistema_raw = str(row.get("TipoSistemaSaludGlosa", "")).strip()
        sistema_norm = norm_text(sistema_raw)
        if "gendam" in sistema_norm or "gendarmer" in sistema_norm or "fuerzas armadas" in sistema_norm or "ffaa" in sistema_norm:
            excluded_closed += 1
            continue
        lat = parse_cl_float(row.get("Latitud"))
        lon = parse_cl_float(row.get("Longitud"))
        if lat is None or lon is None:
            continue
        if not (BBOX_LAT[0] <= lat <= BBOX_LAT[1] and BBOX_LON[0] <= lon <= BBOX_LON[1]):
            continue
        cod = match_comuna(lon, lat)
        if cod is None:
            continue
        nombre = str(row.get("EstablecimientoGlosa", "")).strip()
        if not nombre:
            continue
        nom_norm = norm_text(nombre)
        if (
            "dental" in tipo_norm
            or "sapu dental" in nom_norm
            or ("dental" in nom_norm and "medico" not in nom_norm)
            or "penitenciario" in nom_norm
            or "hospital digital" in nom_norm
        ):
            excluded_closed += 1
            continue
        key = (nom_norm, round(lat, 4), round(lon, 4))
        if key in seen:
            continue
        seen.add(key)

        urg = str(row.get("TieneServicioUrgencia", "")).strip().upper() == "SI"
        if ("hospital" in tipo_norm or "clinica" in tipo_norm) and "dental" not in tipo_norm:
            cat = "hospital_clinica"
        elif "sapu" in tipo_norm or "sar" in tipo_norm or "urgencia" in tipo_norm or urg:
            cat = "urgencia_sapu_sar"
        else:
            cat = "cesfam_consultorio"

        es_priv = "privad" in sistema_norm
        out.append({
            "id": str(row.get("EstablecimientoCodigo", len(out))),
            "nombre": nombre,
            "categoria": cat,
            "subcategoria": tipo_raw,
            "urgencia": urg or cat == "urgencia_sapu_sar" or cat == "hospital_clinica",
            "sistema": "Privado" if es_priv else "Público",
            "lat": round(lat, 5),
            "lon": round(lon, 5),
            "cod_comuna": cod,
        })

    print(f"DEIS Salud vigentes Gran Santiago (público + privado abiertos): {len(out)} (excluidos cerrados/penit./FFAA/dental={excluded_closed})")
    return out


def load_paes_2026() -> dict[int, dict]:
    df = pd.read_csv(RAW_DIR / "mineduc_paes_2026_rbd.csv", encoding="utf-8")
    out: dict[int, dict] = {}
    for _, row in df.iterrows():
        if pd.isna(row.get("RBD")):
            continue
        rbd = int(row["RBD"])
        n25 = int(row.get("paes_n_2025") or 0)
        nall = int(row.get("paes_n_all") or 0)
        if n25 >= 5 and pd.notna(row.get("paes_prom_2025")):
            out[rbd] = {
                "paes_prom": round(float(row["paes_prom_2025"]), 1),
                "paes_lect": round(float(row["paes_lect_2025"]), 1),
                "paes_mate": round(float(row["paes_mate_2025"]), 1),
                "paes_n": n25,
                "paes_cohorte": "egreso 2025",
            }
        elif nall >= 5 and pd.notna(row.get("paes_prom_all")):
            out[rbd] = {
                "paes_prom": round(float(row["paes_prom_all"]), 1),
                "paes_lect": round(float(row["paes_lect_all"]), 1),
                "paes_mate": round(float(row["paes_mate_all"]), 1),
                "paes_n": nall,
                "paes_cohorte": "proceso 2026",
            }
    print(f"PAES 2026 indexado (n >= 5): {len(out)} RBDs nacionales")
    return out


def load_sned_2026() -> dict[int, dict]:
    # SNED 2026-2027 CSV viene codificado en latin1, separador ';' y coma decimal
    df = pd.read_csv(RAW_DIR / "mineduc_sned_2026_2027.csv", sep=";", encoding="latin1", low_memory=False)
    out: dict[int, dict] = {}
    for _, row in df.iterrows():
        if pd.isna(row.get("RBD")):
            continue
        rbd = int(row["RBD"])
        efec = parse_cl_float(row.get("EFECTIVR"))
        ind = parse_cl_float(row.get("INDICER"))
        sel_raw = int(row["SEL"]) if pd.notna(row.get("SEL")) else 0
        exc = "100%" if sel_raw == 1 else ("60%" if sel_raw == 2 else "")
        out[rbd] = {
            "sned_efectiv": round(efec, 1) if efec is not None else None,
            "sned_indice": round(ind, 1) if ind is not None else None,
            "sned_sel": sel_raw,
            "sned_excelencia": exc,
        }
    print(f"SNED 2026-2027 indexado: {len(out)} RBDs nacionales")
    return out


def classify_nivel_escolar(codes: set[int]) -> tuple[bool, bool, bool, str]:
    has_basica = 110 in codes
    has_media = any(c in (310, 410, 510, 610, 710, 810, 910) for c in codes)
    has_adultos = any(
        c in (165, 167, 360, 361, 363, 460, 461, 463, 560, 561, 563, 660, 661, 663, 760, 761, 763)
        for c in codes
    )
    has_esp = any(200 <= c < 300 for c in codes)
    has_parv = 10 in codes
    if has_basica and has_media:
        nivel = "Básica y Media"
    elif has_basica:
        nivel = "Básica"
    elif has_media:
        nivel = "Media"
    elif has_adultos:
        nivel = "Adultos"
    elif has_esp:
        nivel = "Especial / Lenguaje"
    elif has_parv:
        nivel = "Parvularia"
    else:
        nivel = "Otro"
    return (has_basica or has_media), has_basica, has_media, nivel


def calidad_tier(score: float | None) -> str:
    if score is None:
        return "Sin evaluación"
    if score >= 68.0:
        return "Alto"
    if score >= 50.0:
        return "Medio-Alto"
    if score >= 34.0:
        return "Medio"
    return "Bajo"


def load_mineduc(match_comuna, paes_map: dict[int, dict], sned_map: dict[int, dict]) -> tuple[list[dict], dict]:
    df = pd.read_csv(RAW_DIR / "mineduc_ee.csv", sep=";", encoding="utf-8-sig", low_memory=False)
    df = df[(df["COD_REG_RBD"].astype(str) == "13") & (df["ESTADO_ESTAB"].astype(str) == "1")].copy()
    ens_cols = [c for c in df.columns if c.startswith("ENS_")]

    out = []
    cal_x: list[float] = []
    cal_y: list[float] = []
    for _, row in df.iterrows():
        lat = parse_cl_float(row.get("LATITUD"))
        lon = parse_cl_float(row.get("LONGITUD"))
        if lat is None or lon is None:
            continue
        if not (BBOX_LAT[0] <= lat <= BBOX_LAT[1] and BBOX_LON[0] <= lon <= BBOX_LON[1]):
            continue
        cod = match_comuna(lon, lat)
        if cod is None:
            continue
        rbd = int(row["RBD"]) if pd.notna(row.get("RBD")) else -1
        depe_code = int(row["COD_DEPE2"]) if pd.notna(row.get("COD_DEPE2")) else 0
        depe = DEPE2_MAP.get(depe_code, "Otro")
        mat = int(row["MAT_TOTAL"]) if pd.notna(row.get("MAT_TOTAL")) else 0

        codes = {int(row[c]) for c in ens_cols if pd.notna(row.get(c)) and int(row[c]) > 0}
        es_reg, has_bas, has_med, nivel_esc = classify_nivel_escolar(codes)

        p_info = paes_map.get(rbd) if es_reg else None
        s_info = sned_map.get(rbd) if es_reg else None
        if es_reg and p_info and s_info and s_info["sned_efectiv"] is not None:
            cal_x.append(float(s_info["sned_efectiv"]))
            cal_y.append(float(p_info["paes_prom"]))

        out.append({
            "id": str(rbd if rbd >= 0 else len(out)),
            "nombre": str(row.get("NOM_RBD", "")).strip().title(),
            "categoria": "colegio",
            "subcategoria": depe,
            "depe_code": depe_code,
            "matricula": mat,
            "pago_mensual": str(row.get("PAGO_MENSUAL", "")).strip(),
            "es_escolar_regular": es_reg,
            "has_basica": has_bas,
            "has_media": has_med,
            "has_parvularia_ens10": (10 in codes),
            "nivel_escolar": nivel_esc,
            "paes_prom": p_info["paes_prom"] if p_info else None,
            "paes_lect": p_info["paes_lect"] if p_info else None,
            "paes_mate": p_info["paes_mate"] if p_info else None,
            "paes_n": p_info["paes_n"] if p_info else 0,
            "sned_efectiv": s_info["sned_efectiv"] if s_info else None,
            "sned_indice": s_info["sned_indice"] if s_info else None,
            "sned_excelencia": s_info["sned_excelencia"] if s_info else "",
            "lat": round(lat, 5),
            "lon": round(lon, 5),
            "cod_comuna": cod,
        })

    if len(cal_x) < 50:
        raise RuntimeError(f"Muestra insuficiente para calibrar SNED -> PAES: {len(cal_x)} colegios")

    x_arr = np.array(cal_x, dtype=float)
    y_arr = np.array(cal_y, dtype=float)
    slope, intercept = np.polyfit(x_arr, y_arr, 1)
    r_val = float(np.corrcoef(x_arr, y_arr)[0, 1])
    rmse = float(np.sqrt(np.mean((y_arr - (intercept + slope * x_arr)) ** 2)))

    n_reg = 0
    n_eval = 0
    n_alto = 0
    n_exc = 0
    for c in out:
        if not c["es_escolar_regular"]:
            c["calidad_score"] = None
            c["nivel_calidad"] = "Sin evaluación"
            c["fuente_calidad"] = ""
            continue
        n_reg += 1
        p_val = c["paes_prom"]
        s_efec = c["sned_efectiv"]
        sned_eq = (intercept + slope * s_efec) if s_efec is not None else None
        if p_val is not None and sned_eq is not None:
            paes_eq = 0.70 * p_val + 0.30 * sned_eq
            fuente = "PAES+SNED"
        elif p_val is not None:
            paes_eq = p_val
            fuente = "PAES"
        elif sned_eq is not None:
            paes_eq = sned_eq
            fuente = "SNED"
        else:
            paes_eq = None
            fuente = ""

        if paes_eq is not None:
            q_score = round(float(np.clip(5.0 + 95.0 * (paes_eq - 440.0) / (860.0 - 440.0), 0.0, 100.0)), 1)
            n_eval += 1
            if q_score >= 68.0:
                n_alto += 1
        else:
            q_score = None
        if c["sned_excelencia"]:
            n_exc += 1

        c["calidad_score"] = q_score
        c["nivel_calidad"] = calidad_tier(q_score)
        c["fuente_calidad"] = fuente

    calib = {
        "n_calibracion": len(cal_x),
        "r": round(r_val, 3),
        "rmse_paes": round(rmse, 1),
        "slope": round(float(slope), 3),
        "intercept": round(float(intercept), 1),
        "colegios_regulares": n_reg,
        "colegios_evaluados": n_eval,
        "colegios_alto_rendimiento": n_alto,
        "colegios_excelencia_sned": n_exc,
    }
    print(
        f"MINEDUC colegios vigentes Gran Santiago: {len(out)} | "
        f"regulares K-12: {n_reg} | evaluados: {n_eval} ({100.0 * n_eval / max(n_reg, 1):.1f}%) | "
        f"alto (>=68): {n_alto} | excelencia SNED: {n_exc}"
    )
    print(
        f"Calibración SNED EFECTIVR -> PAES 2026: "
        f"PAES_eq = {intercept:.1f} + {slope:.2f} * EFECTIVR (r={r_val:.3f}, RMSE={rmse:.1f}, n={len(cal_x)})"
    )
    return out, calib


PARV_ORIGEN_MAP = {
    1: "MINEDUC / Particular",
    2: "JUNJI",
    3: "Fundación Integra",
}


def load_parvularia(match_comuna, colegios: list[dict]) -> list[dict]:
    wfs_path = RAW_DIR / "mineduc_parvularia_rm.geojson"
    data = json.loads(wfs_path.read_text(encoding="utf-8"))

    # Optional 2025 enrollment & status override by (ORIGEN, ID_ESTAB)
    csv_2025_path = RAW_DIR / "mineduc_parvularia_2025.csv"
    status_2025: dict[tuple[int, int], dict] = {}
    if csv_2025_path.exists():
        df25 = pd.read_csv(csv_2025_path, sep=",", encoding="utf-8-sig", low_memory=False)
        df25 = df25[df25["COD_REG_ESTAB"].astype(str) == "13"].copy()
        sc_cols = [c for c in ["SC_MEN_SI", "SC_MEN_H", "SC_MEN_M", "SC_MAY_SI", "SC_MAY_H", "SC_MAY_M"] if c in df25.columns]
        med_cols = [c for c in ["MED_MEN_SI", "MED_MEN_H", "MED_MEN_M", "MED_MAY_SI", "MED_MAY_H", "MED_MAY_M"] if c in df25.columns]
        for _, r in df25.iterrows():
            if pd.isna(r.get("ORIGEN")) or pd.isna(r.get("ID_ESTAB")):
                continue
            key = (int(r["ORIGEN"]), int(r["ID_ESTAB"]))
            sc_sum = sum(float(r[c]) for c in sc_cols if pd.notna(r.get(c)))
            med_sum = sum(float(r[c]) for c in med_cols if pd.notna(r.get(c)))
            estado_val = int(r["ESTADO_ESTAB_M"]) if pd.notna(r.get("ESTADO_ESTAB_M")) else -1
            mat_val = int(r["N_TOTAL"]) if pd.notna(r.get("N_TOTAL")) else 0
            status_2025[key] = {
                "estado": estado_val,
                "tiene_sala_cuna": sc_sum > 0,
                "tiene_jardin": med_sum > 0,
                "matricula": mat_val,
            }
        print(f"MINEDUC Parvularia 2025 CSV indexado (RM): {len(status_2025)} establecimientos")

    raw_items: list[dict] = []
    for f in data.get("features", []):
        geom = f.get("geometry") or {}
        coords = geom.get("coordinates")
        if geom.get("type") != "Point" or not isinstance(coords, list) or len(coords) < 2:
            continue
        lon, lat = float(coords[0]), float(coords[1])
        if not (BBOX_LAT[0] <= lat <= BBOX_LAT[1] and BBOX_LON[0] <= lon <= BBOX_LON[1]):
            continue
        cod = match_comuna(lon, lat)
        if cod is None:
            continue
        props = f.get("properties") or {}
        origen = int(props.get("origen") or 0)
        id_estab = int(props.get("id_estab") or 0)
        key = (origen, id_estab)

        if key in status_2025:
            st = status_2025[key]
            estado = st["estado"]
            tiene_sc = st["tiene_sala_cuna"]
            tiene_jardin = st["tiene_jardin"]
            matricula = st["matricula"]
        else:
            estado = int(props.get("estado_est") or 0)
            sc_sum = sum(float(props.get(k) or 0) for k in ("sc_men_si", "sc_men_h", "sc_men_m", "sc_may_si", "sc_may_h", "sc_may_m"))
            med_sum = sum(float(props.get(k) or 0) for k in ("med_men_si", "med_men_h", "med_men_m", "med_may_si", "med_may_h", "med_may_m"))
            tiene_sc = sc_sum > 0
            tiene_jardin = med_sum > 0
            matricula = int(props.get("n_total") or 0)

        if origen == 1:
            if estado != 1:
                continue
        else:
            if estado in (2, 3, 4):
                continue
        if not (tiene_sc or tiene_jardin):
            continue

        nombre = str(props.get("nom_estab") or "Jardín Infantil").strip().title()
        raw_items.append({
            "id": f"prv_{origen}_{id_estab}",
            "nombre": nombre,
            "norm": norm_text(nombre),
            "categoria": "parvularia",
            "subcategoria": PARV_ORIGEN_MAP.get(origen, "Otro"),
            "tiene_sala_cuna": bool(tiene_sc),
            "tiene_jardin": bool(tiene_jardin),
            "matricula": matricula,
            "lat": round(lat, 5),
            "lon": round(lon, 5),
            "cod_comuna": cod,
        })

    # Add Pre-Kínder / Kínder (ENS=10) inside active MINEDUC schools (closes Oriente gap)
    n_prek_added = 0
    for col in colegios:
        if col.get("has_parvularia_ens10"):
            raw_items.append({
                "id": f"prek_{col['id']}",
                "nombre": f"{col['nombre']} (Pre-K/K)",
                "norm": norm_text(col["nombre"]),
                "categoria": "parvularia",
                "subcategoria": "Preescolar en Colegio",
                "tiene_sala_cuna": False,
                "tiene_jardin": True,
                "matricula": 0,
                "lat": col["lat"],
                "lon": col["lon"],
                "cod_comuna": col["cod_comuna"],
            })
            n_prek_added += 1

    # Add private OSM kindergartens & childcare
    osm_k = load_osm_kindergartens(RAW_DIR, match_comuna, norm_text, BBOX_LAT, BBOX_LON)
    raw_items.extend(osm_k)

    if not raw_items:
        return []
    xs, ys = to_xy([r["lat"] for r in raw_items], [r["lon"] for r in raw_items])
    pts = np.column_stack([xs, ys])
    tree = cKDTree(pts)
    keep = np.ones(len(raw_items), dtype=bool)
    for i in range(len(raw_items)):
        if not keep[i]:
            continue
        for j in tree.query_ball_point(pts[i], 60.0):
            if j > i and (raw_items[i]["norm"] == raw_items[j]["norm"] or raw_items[j]["subcategoria"] == "Jardín Particular (OSM)"):
                if raw_items[j]["tiene_sala_cuna"] and not raw_items[i]["tiene_sala_cuna"]:
                    raw_items[i]["tiene_sala_cuna"] = True
                keep[j] = False
    kept = [r for r, k in zip(raw_items, keep) if k]
    sc_cnt = sum(1 for r in kept if r["tiene_sala_cuna"])
    print(
        f"Jardines, Pre-K/K y Salas Cuna Gran Santiago: {len(kept)} "
        f"({sc_cnt} con Sala Cuna | Pre-K colegio={n_prek_added}, OSM={len(osm_k)}, desde {len(raw_items)})"
    )
    return kept


def load_osm_servicios(filename: str, categoria: str, match_comuna, dedupe_m: float = 40.0) -> list[dict]:
    data = json.loads((RAW_DIR / filename).read_text(encoding="utf-8"))
    raw = []
    for el in data.get("elements", []):
        pt = extract_osm_point(el)
        if not pt:
            continue
        lat, lon = pt
        if not (BBOX_LAT[0] <= lat <= BBOX_LAT[1] and BBOX_LON[0] <= lon <= BBOX_LON[1]):
            continue
        cod = match_comuna(lon, lat)
        if cod is None:
            continue
        tags = el.get("tags", {})
        name = tags.get("name") or tags.get("brand") or categoria.capitalize()
        raw.append({
            "id": f"{categoria[:3]}_{el['id']}",
            "nombre": name.strip(),
            "categoria": categoria,
            "subcategoria": tags.get("brand") or tags.get("operator") or "",
            "lat": round(lat, 5),
            "lon": round(lon, 5),
            "cod_comuna": cod,
        })

    # Spatial deduplication for overlapping node+way entries
    if not raw:
        return []
    xs, ys = to_xy([r["lat"] for r in raw], [r["lon"] for r in raw])
    pts = np.column_stack([xs, ys])
    tree = cKDTree(pts)
    keep_mask = np.ones(len(raw), dtype=bool)
    for i in range(len(raw)):
        if not keep_mask[i]:
            continue
        for j in tree.query_ball_point(pts[i], dedupe_m):
            if j > i and norm_text(raw[i]["nombre"]) == norm_text(raw[j]["nombre"]):
                keep_mask[j] = False
    kept = [r for r, k in zip(raw, keep_mask) if k]
    print(f"OSM {categoria}: {len(kept)} (desde {len(raw)})")
    return kept


def load_bus_stops_xy(match_comuna) -> np.ndarray:
    data = json.loads((RAW_DIR / "osm_bus_stops.json").read_text(encoding="utf-8"))
    pts = []
    for el in data.get("elements", []):
        if "lat" in el and "lon" in el:
            lat, lon = float(el["lat"]), float(el["lon"])
            if BBOX_LAT[0] <= lat <= BBOX_LAT[1] and BBOX_LON[0] <= lon <= BBOX_LON[1]:
                if match_comuna(lon, lat) is not None:
                    x, y = to_xy(lat, lon)
                    pts.append((float(x), float(y)))
    arr = np.array(pts, dtype=float)
    print(f"OSM paraderos bus dentro de Gran Santiago: {len(arr)}")
    return arr


def make_hex_polygon(cx: float, cy: float, radius: float) -> list[list[float]]:
    ring = []
    for k in range(6):
        ang = math.radians(60 * k)  # flat-top hexagon
        lon, lat = to_lonlat(cx + radius * math.cos(ang), cy + radius * math.sin(ang))
        ring.append([lon, lat])
    ring.append(ring[0])
    return ring


def generate_hex_centers(match_comuna) -> list[tuple[float, float, float, float, int]]:
    minx, miny = to_xy(BBOX_LAT[0], BBOX_LON[0])
    maxx, maxy = to_xy(BBOX_LAT[1], BBOX_LON[1])
    dx = 1.5 * HEX_RADIUS_M
    dy = math.sqrt(3.0) * HEX_RADIUS_M

    centers = []
    col = 0
    x = float(minx)
    while x <= float(maxx):
        y_offset = 0.5 * dy if (col % 2 == 1) else 0.0
        y = float(miny) + y_offset
        while y <= float(maxy):
            lon, lat = to_lonlat(x, y)
            cod = match_comuna(lon, lat)
            if cod is not None:
                centers.append((x, y, lon, lat, cod))
            y += dy
        x += dx
        col += 1
    print(f"Hexágonos candidatos dentro de las 37 comunas: {len(centers)}")
    return centers


def build_tree(items: list[dict]) -> tuple[cKDTree, np.ndarray]:
    xs, ys = to_xy([p["lat"] for p in items], [p["lon"] for p in items])
    pts = np.column_stack([xs, ys])
    return cKDTree(pts), pts


def to_feature_collection(items: list[dict]) -> dict:
    features = []
    for p in items:
        props = {k: v for k, v in p.items() if k not in ("lat", "lon", "norm")}
        features.append({
            "type": "Feature",
            "geometry": {"type": "Point", "coordinates": [round(float(p["lon"]), 5), round(float(p["lat"]), 5)]},
            "properties": props,
        })
    return {"type": "FeatureCollection", "features": features}


def format_comisaria(raw_unidad: str, raw_dest: str) -> str:
    txt = str(raw_unidad or raw_dest or "").strip()
    if not txt:
        return "Sin información"
    txt = re.sub(r"\s+", " ", txt)
    txt = txt.title()
    # Clean Chilean ordinal police abbreviations (e.g., "19A." -> "19ª", "21A.COM." -> "21ª Comisaría ")
    txt = re.sub(r"\b(\d+)(?:A|Ra|Da|Ta|Va|Ma|Na)\.\s*", r"\1ª ", txt)
    txt = re.sub(r"\bSubcom\.\s*", "Subcomisaría ", txt)
    txt = re.sub(r"\bCom\.\s*", "Comisaría ", txt)
    txt = re.sub(r"\bEst\.\s*", "Estación ", txt)
    txt = re.sub(r"\b2Do\.\s*", "2° ", txt)
    txt = txt.replace("Pablo.Silva", "Pablo Silva")
    txt = re.sub(r"\s+", " ", txt).strip()
    # Restore Chilean Spanish accents on common comuna/place names
    replacements = {
        "Nunoa": "Ñuñoa",
        "Maipu": "Maipú",
        "Penalolen": "Peñalolén",
        "Penaflor": "Peñaflor",
        "Conchali": "Conchalí",
        "San Ramon": "San Ramón",
        "San Joaquin": "San Joaquín",
        "Poblacion": "Población",
        " De ": " de ",
        " Del ": " del ",
    }
    for old, new in replacements.items():
        txt = txt.replace(old, new)
    return txt


def load_stop_layers() -> tuple[dict[str, tuple[cKDTree, np.ndarray]], float, str]:
    files = {
        "rob_vi": "stop_robos_violencia.json",
        "les": "stop_lesiones.json",
        "rob_fu": "stop_robos_fuerza.json",
        "hurto": "stop_hurtos.json",
    }
    layers: dict[str, tuple[cKDTree, np.ndarray]] = {}
    stop_area = None
    periodo = ""

    for key, fname in files.items():
        data = json.loads((RAW_DIR / fname).read_text(encoding="utf-8"))
        feats = data.get("features", [])
        if not feats:
            raise RuntimeError(f"Archivo S.T.O.P. vacío: {fname}")
        f0_props = feats[0].get("properties") or {}
        if not periodo and f0_props.get("event_fecha_min") and f0_props.get("event_fecha_max"):
            periodo = f"{f0_props['event_fecha_min']} a {f0_props['event_fecha_max']}"

        pts_xy = []
        vals = []
        for f in feats[1:]:
            cant = (f.get("properties") or {}).get("cantidad")
            if cant is None:
                continue
            geom = f.get("geometry") or {}
            coords = geom.get("coordinates") or []
            if geom.get("type") == "Polygon" and coords and coords[0]:
                ring = coords[0]
                if stop_area is None and len(ring) >= 4:
                    sx, sy = to_xy([p[1] for p in ring], [p[0] for p in ring])
                    stop_area = 0.5 * abs(float(np.dot(sx[:-1], sy[1:]) - np.dot(sx[1:], sy[:-1])))
                lons = [p[0] for p in ring[:-1]] or [ring[0][0]]
                lats = [p[1] for p in ring[:-1]] or [ring[0][1]]
                cx, cy = to_xy(float(np.mean(lats)), float(np.mean(lons)))
                pts_xy.append((float(cx), float(cy)))
                vals.append(float(cant))

        arr_pts = np.array(pts_xy, dtype=float)
        arr_vals = np.array(vals, dtype=float)
        layers[key] = (cKDTree(arr_pts), arr_vals)
        print(f"STOP {key}: {len(arr_vals):,} hexágonos, {int(round(float(np.sum(arr_vals)))):,} eventos")

    if not stop_area or stop_area <= 0:
        stop_area = 234800.0
    print(f"STOP periodo: {periodo} | área hex oficial: {stop_area / 1e6:.4f} km²")
    return layers, float(stop_area), periodo


def load_plan_cuadrante():
    data = json.loads((RAW_DIR / "plan_cuadrante_rm.geojson").read_text(encoding="utf-8"))
    entries = []
    centroids_xy = []
    for f in data.get("features", []):
        geom = f.get("geometry") or {}
        gtype = geom.get("type")
        if gtype not in ("Polygon", "MultiPolygon"):
            continue
        polys = [geom["coordinates"]] if gtype == "Polygon" else geom["coordinates"]
        all_pts = [pt for poly in polys for ring in poly for pt in ring]
        if not all_pts:
            continue
        lons = [p[0] for p in all_pts]
        lats = [p[1] for p in all_pts]
        bbox = (min(lons), min(lats), max(lons), max(lats))
        props = f.get("properties") or {}
        raw_desc = str(props.get("cua_descri") or "").strip()
        raw_num = str(props.get("num_cuad") or "").strip()
        cuad_nom = raw_desc if raw_desc else (f"Cuadrante {raw_num}" if raw_num else "Sin cuadrante")
        com_nom = format_comisaria(props.get("unidad"), props.get("destacamen"))
        cx, cy = to_xy(float(np.mean(lats)), float(np.mean(lons)))
        centroids_xy.append((float(cx), float(cy)))
        entries.append((bbox, polys, cuad_nom, com_nom))

    tree = cKDTree(np.array(centroids_xy, dtype=float))

    def match_cuadrante(lon: float, lat: float) -> tuple[str, str]:
        for (minx, miny, maxx, maxy), polys, cuad_nom, com_nom in entries:
            if minx <= lon <= maxx and miny <= lat <= maxy:
                for poly in polys:
                    if point_in_polygon(lon, lat, poly):
                        return cuad_nom, com_nom
        # Fallback for border hexagons: nearest cuadrante centroid
        qx, qy = to_xy(lat, lon)
        _, idx = tree.query([float(qx), float(qy)], k=1)
        return entries[int(idx)][2], entries[int(idx)][3]

    print(f"Plan Cuadrante RM cargado: {len(entries)} cuadrantes")
    return match_cuadrante, len(entries)


def load_sii_ah_2026() -> tuple[dict[tuple[float, float], dict], cKDTree | None, list[dict]]:
    path = RAW_DIR / "sii_ah_2026.json"
    if not path.exists():
        raise FileNotFoundError(
            f"No se encontró {path}. Ejecuta primero: python pipeline/src/01_fetch_raw.py"
        )
    raw = json.loads(path.read_text(encoding="utf-8"))
    hexes = raw.get("hexes") or {}
    by_key: dict[tuple[float, float], dict] = {}
    items: list[dict] = []
    pts_xy: list[tuple[float, float]] = []
    for k, entry in hexes.items():
        lat = round(float(entry["lat"]), 5)
        lon = round(float(entry["lon"]), 5)
        rec = {
            "cod_comuna": int(entry["cod_comuna"]),
            "lat": lat,
            "lon": lon,
            "samples": entry.get("samples") or [],
        }
        by_key[(lat, lon)] = rec
        items.append(rec)
        x, y = to_xy(lat, lon)
        pts_xy.append((float(x), float(y)))
    tree = cKDTree(np.array(pts_xy, dtype=float)) if pts_xy else None
    print(f"SII Áreas Homogéneas 2026 cargado: {len(items):,} hexágonos cacheados")
    return by_key, tree, items


_SII_YZ_MAP = {"A": 1.0, "M": 0.0, "B": -1.0}
_SII_YZ_LABEL = {"A": "Alta", "M": "Media", "B": "Baja"}


def _decode_ah_yz(code: str) -> tuple[float, float]:
    c = (code or "").strip().upper()
    y_ch = c[1] if len(c) >= 2 else ""
    z_ch = c[2] if len(c) >= 3 else ""
    return _SII_YZ_MAP.get(y_ch, 0.0), _SII_YZ_MAP.get(z_ch, 0.0)


def _label_yz(val: float) -> str:
    if val >= 0.35:
        return "Alta"
    if val <= -0.35:
        return "Baja"
    return "Media"


def _pick_dominant_sample(samples: list[dict], target_vut: float) -> dict:
    counts: dict[str, int] = {}
    for s in samples:
        code = str(s.get("codigo") or "").upper()
        counts[code] = counts.get(code, 0) + 1
    max_cnt = max(counts.values())
    top_codes = {c for c, cnt in counts.items() if cnt == max_cnt}
    cands = [s for s in samples if str(s.get("codigo") or "").upper() in top_codes]
    cands.sort(key=lambda s: abs(math.log(max(float(s["vut"]), 1.0) / max(target_vut, 1.0))))
    return cands[0]


def main() -> None:
    comunas_features = load_comunas()
    match_comuna, comuna_entries = build_comuna_matcher(comunas_features)
    comuna_names = {cod: name for cod, name, _, _ in comuna_entries}

    prices_raw = json.loads(PRICES_PATH.read_text(encoding="utf-8"))
    prices_map = {int(c["cod_comuna"]): c for c in prices_raw["comunas"]}
    uf_clp_ref = float(prices_raw["metadata"].get("uf_clp_referencia", 39500))

    cead_map, cead_period, enusc_period = load_cead_security()
    stop_layers, stop_area, stop_periodo = load_stop_layers()
    match_cuadrante, n_cuadrantes_rm = load_plan_cuadrante()
    sii_by_key, sii_tree, sii_items = load_sii_ah_2026()

    metro = load_metro(match_comuna)
    metro_comb = [m for m in metro if m["es_combinacion"]]
    salud = load_deis_salud(match_comuna)
    paes_map = load_paes_2026()
    sned_map = load_sned_2026()
    colegios, calidad_calib = load_mineduc(match_comuna, paes_map, sned_map)
    reg_colegios = [c for c in colegios if c["es_escolar_regular"]]
    eval_colegios = [c for c in reg_colegios if c["calidad_score"] is not None]
    parvularia = load_parvularia(match_comuna, colegios)
    salas_cuna = [p for p in parvularia if p["tiene_sala_cuna"]]
    supermercados = load_osm_servicios("osm_supermarkets.json", "supermercado", match_comuna)
    farmacias = load_osm_servicios("osm_pharmacies.json", "farmacia", match_comuna)
    parques_pois, park_entities = load_parks_polygons(RAW_DIR, match_comuna, to_xy, to_lonlat, norm_text, BBOX_LAT, BBOX_LON)
    bus_xy = load_bus_stops_xy(match_comuna)
    t_res_streets, t_aeroways = load_res_streets_and_aeroways(RAW_DIR, to_xy)
    t_ferias, t_comercios, t_deporte, vida_counts = load_vida_barrio(RAW_DIR, match_comuna, to_xy, BBOX_LAT, BBOX_LON)
    ciclovias_fc, t_bici, bici_lens, bici_total_km = load_ciclovias(RAW_DIR, to_xy, BBOX_LAT, BBOX_LON)
    t_sinca, sinca_mp25_vals, sinca_stations = load_sinca_mma(RAW_DIR, to_xy)
    tren_nos, t_gtfs_bus, gtfs_freq_arr, gtfs_routes_arr, gtfs_all_rows = load_gtfs_stops_and_tren(
        RAW_DIR, FUTURE_TRANSIT_PATH, match_comuna, to_xy
    )
    futuro_estaciones = load_future_transit(FUTURE_TRANSIT_PATH, match_comuna)

    # Spatial indices
    t_metro, _ = build_tree(metro)
    t_metro_comb, _ = build_tree(metro_comb)
    t_tren, _ = build_tree(tren_nos)
    # Operational rail (Metro L1-L6 + EFE Tren Nos) and combined hubs (17 Metro + Alameda + Lo Valledor)
    metro_tren = metro + tren_nos
    metro_tren_comb = metro_comb + [t for t in tren_nos if t["es_combinacion"]]
    t_metro_tren, _ = build_tree(metro_tren)
    t_mt_comb, _ = build_tree(metro_tren_comb)
    t_futuro, _ = build_tree(futuro_estaciones)
    fut_pesos = np.array([f["peso_temporal"] for f in futuro_estaciones], dtype=float)

    t_salud, _ = build_tree(salud)
    urg_items = [s for s in salud if s["categoria"] in ("hospital_clinica", "urgencia_sapu_sar") or s["urgencia"]]
    salud_pub = [s for s in salud if s["sistema"] == "Público"]
    salud_priv = [s for s in salud if s["sistema"] == "Privado"]
    urg_pub = [s for s in urg_items if s["sistema"] == "Público"]
    urg_priv = [s for s in urg_items if s["sistema"] == "Privado"]
    t_urg, _ = build_tree(urg_items)
    t_salud_pub, _ = build_tree(salud_pub)
    t_salud_priv, _ = build_tree(salud_priv)
    t_urg_pub, _ = build_tree(urg_pub)
    t_urg_priv, _ = build_tree(urg_priv)

    t_colegios, _ = build_tree(colegios)
    t_col_reg, _ = build_tree(reg_colegios)
    t_col_eval, eval_pts = build_tree(eval_colegios)
    t_col_pag, _ = build_tree([c for c in colegios if c["depe_code"] == 3])
    t_col_sub, _ = build_tree([c for c in colegios if c["depe_code"] == 2])
    t_col_mun, _ = build_tree([c for c in colegios if c["depe_code"] in (1, 5)])
    t_jardines, _ = build_tree(parvularia)
    t_salas_cuna, _ = build_tree(salas_cuna)
    t_super, _ = build_tree(supermercados)
    t_farma, _ = build_tree(farmacias)
    t_bus = cKDTree(bus_xy)

    # Urban equipment tree (for inhabited-zone filtering — excludes parks/buses alone!)
    equip_pts = np.vstack([
        np.column_stack(to_xy([p["lat"] for p in metro_tren], [p["lon"] for p in metro_tren])),
        np.column_stack(to_xy([p["lat"] for p in salud], [p["lon"] for p in salud])),
        np.column_stack(to_xy([p["lat"] for p in colegios], [p["lon"] for p in colegios])),
        np.column_stack(to_xy([p["lat"] for p in parvularia], [p["lon"] for p in parvularia])),
        np.column_stack(to_xy([p["lat"] for p in supermercados], [p["lon"] for p in supermercados])),
        np.column_stack(to_xy([p["lat"] for p in farmacias], [p["lon"] for p in farmacias])),
    ])
    t_equip = cKDTree(equip_pts)

    # Inhabited hexagon filter: remove rural/cordillera/airport/industrial uninhabited hexes
    candidates = generate_hex_centers(match_comuna)
    cand_xy = np.array([(c[0], c[1]) for c in candidates], dtype=float)
    aero_dists, _ = t_aeroways.query(cand_xy, k=1)
    res_cnt_400 = t_res_streets.query_ball_point(cand_xy, r=400.0, return_length=True)
    res_cnt_550 = t_res_streets.query_ball_point(cand_xy, r=550.0, return_length=True)
    equip_dists, _ = t_equip.query(cand_xy, k=1)

    kept = []
    for idx_c, c in enumerate(candidates):
        cx, cy, lon, lat, cod = c
        # Exclude airport runways/aprons
        if float(aero_dists[idx_c]) <= 450.0:
            continue
        # Check SII residential direct sample (H or X) if cached near center
        has_sii_hx = False
        rec_s = sii_by_key.get((round(float(lat), 5), round(float(lon), 5)))
        if rec_s is None and sii_tree is not None:
            ds_tmp, is_tmp = sii_tree.query([float(cx), float(cy)], k=1)
            if float(ds_tmp) <= 120.0:
                rec_s = sii_items[int(is_tmp)]
        if rec_s:
            for s in rec_s.get("samples") or []:
                if str(s.get("codigo") or "")[:1].upper() in ("H", "X") and float(s.get("vut") or 0) > 0:
                    has_sii_hx = True
                    break

        rc4 = int(res_cnt_400[idx_c])
        rc5 = int(res_cnt_550[idx_c])
        eqd = float(equip_dists[idx_c])
        # Rule: (a) SII H/X + residential street/equip nearby OR (b) consolidated residential fabric + equip <= 1100 m
        is_populated = (has_sii_hx and (rc5 >= 1 or eqd <= 950.0)) or (rc4 >= 4 and eqd <= 1100.0)
        if is_populated:
            kept.append(c)

    print(f"Hexágonos HABITADOS retenidos (eliminadas zonas despobladas/aeropuerto/cerros): {len(kept)} (desde {len(candidates)} candidatos)")

    hex_xy = np.array([(c[0], c[1]) for c in kept], dtype=float)
    hex_ids = [f"hx_{c[4]}_{i:04d}" for i, c in enumerate(kept)]

    # Spatial lookups
    metro_dists, metro_idxs = t_metro.query(hex_xy, k=1)
    comb_dists, comb_idxs = t_metro_comb.query(hex_xy, k=1)
    tren_dists, tren_idxs = t_tren.query(hex_xy, k=1)
    mt_dists, _ = t_metro_tren.query(hex_xy, k=1)
    mt_comb_dists, _ = t_mt_comb.query(hex_xy, k=1)
    fut_dists, fut_idxs = t_futuro.query(hex_xy, k=1)

    salud_dists, salud_idxs = t_salud.query(hex_xy, k=1)
    salud_pub_dists, _ = t_salud_pub.query(hex_xy, k=1)
    salud_priv_dists, _ = t_salud_priv.query(hex_xy, k=1)
    jardin_dists, jardin_idxs = t_jardines.query(hex_xy, k=1)
    sc_dists, _ = t_salas_cuna.query(hex_xy, k=1)

    metro_1k = t_metro.query_ball_point(hex_xy, r=1000.0, return_length=True)
    comb_1k = t_metro_comb.query_ball_point(hex_xy, r=1000.0, return_length=True)
    mt_1k = t_metro_tren.query_ball_point(hex_xy, r=1000.0, return_length=True)
    mt_comb_1k = t_mt_comb.query_ball_point(hex_xy, r=1000.0, return_length=True)
    bus_500 = t_bus.query_ball_point(hex_xy, r=500.0, return_length=True)
    gtfs_bus_500 = t_gtfs_bus.query_ball_point(hex_xy, r=500.0)

    col_1k = t_colegios.query_ball_point(hex_xy, r=1000.0, return_length=True)
    col_pag_1k = t_col_pag.query_ball_point(hex_xy, r=1000.0, return_length=True)
    col_sub_1k = t_col_sub.query_ball_point(hex_xy, r=1000.0, return_length=True)
    col_mun_1k = t_col_mun.query_ball_point(hex_xy, r=1000.0, return_length=True)
    jard_1k = t_jardines.query_ball_point(hex_xy, r=1000.0, return_length=True)
    sc_1k = t_salas_cuna.query_ball_point(hex_xy, r=1000.0, return_length=True)

    salud_1500 = t_salud.query_ball_point(hex_xy, r=1500.0, return_length=True)
    salud_pub_1500 = t_salud_pub.query_ball_point(hex_xy, r=1500.0, return_length=True)
    salud_priv_1500 = t_salud_priv.query_ball_point(hex_xy, r=1500.0, return_length=True)
    urg_2k = t_urg.query_ball_point(hex_xy, r=2000.0, return_length=True)
    urg_pub_2k = t_urg_pub.query_ball_point(hex_xy, r=2000.0, return_length=True)
    urg_priv_2k = t_urg_priv.query_ball_point(hex_xy, r=2000.0, return_length=True)

    sup_1k = t_super.query_ball_point(hex_xy, r=1000.0, return_length=True)
    far_1k = t_farma.query_ball_point(hex_xy, r=1000.0, return_length=True)
    ferias_800 = t_ferias.query_ball_point(hex_xy, r=800.0, return_length=True)
    com_800 = t_comercios.query_ball_point(hex_xy, r=800.0, return_length=True)
    dep_800 = t_deporte.query_ball_point(hex_xy, r=800.0, return_length=True)

    # Parks by real polygon border distance and membership (0 m if inside/overlapping)
    park_metrics = compute_hex_park_metrics(hex_xy, park_entities, HEX_RADIUS_M)

    # Ciclovías distance & km within 1 km
    bici_dists, _ = t_bici.query(hex_xy, k=1)
    bici_ball_1k = t_bici.query_ball_point(hex_xy, r=1000.0)

    # Road graph (auto peak/free travel times, highway access, congestion & noise)
    road_metrics, auto_graph = build_road_graph_and_metrics(RAW_DIR, hex_xy, hex_ids, to_xy, to_lonlat)
    tp_graph = build_tp_commute_graph(gtfs_all_rows, RAW_DIR, hex_xy, hex_ids, to_xy, to_lonlat)

    # Future transit weighted score across all stations
    fut_xy = np.column_stack(to_xy([f["lat"] for f in futuro_estaciones], [f["lon"] for f in futuro_estaciones]))

    # SINCA IDW MP2.5 interpolation
    sinca_dists_all, sinca_idxs_all = t_sinca.query(hex_xy, k=min(3, len(sinca_mp25_vals)))

    # Project STOP 600m hex counts onto our 450m hexes via 7-point sampling * area_ratio
    r_stop = math.sqrt(stop_area / (1.5 * math.sqrt(3.0)))
    hit_r = r_stop * 0.95
    our_area = 1.5 * math.sqrt(3.0) * (HEX_RADIUS_M ** 2)
    area_ratio = our_area / stop_area
    sample_offsets = [(0.0, 0.0)] + [
        (250.0 * math.cos(math.radians(60 * k + 30)), 250.0 * math.sin(math.radians(60 * k + 30)))
        for k in range(6)
    ]
    stop_proj: dict[str, np.ndarray] = {}
    for key, (tree, vals) in stop_layers.items():
        acc = np.zeros(len(kept), dtype=float)
        for ox, oy in sample_offsets:
            qpts = np.column_stack([hex_xy[:, 0] + ox, hex_xy[:, 1] + oy])
            dists, idxs = tree.query(qpts, k=1)
            hit = dists <= hit_r
            acc[hit] += vals[idxs[hit]]
        stop_proj[key] = np.round((acc / len(sample_offsets)) * area_ratio).astype(int)

    hex_records = []
    for i, (cx, cy, lon, lat, cod) in enumerate(kept):
        m_dist = float(metro_dists[i])
        m_1k = int(metro_1k[i])
        mc_dist = float(comb_dists[i])
        mc_1k = int(comb_1k[i])
        m_near = metro[int(metro_idxs[i])]
        mc_near = metro_comb[int(comb_idxs[i])]
        tr_dist = float(tren_dists[i])
        tr_near = tren_nos[int(tren_idxs[i])]
        mt_dist_i = float(mt_dists[i])
        mt_comb_dist_i = float(mt_comb_dists[i])
        mt_1k_i = int(mt_1k[i])
        mt_comb_1k_i = int(mt_comb_1k[i])

        b_500 = int(bus_500[i])
        g_idxs = gtfs_bus_500[i]
        buses_punta_1h = int(round(sum(gtfs_freq_arr[j] for j in g_idxs))) if g_idxs else 0
        rutas_punta_cnt = int(round(max((gtfs_routes_arr[j] for j in g_idxs), default=0) * 1.4)) if g_idxs else 0
        # Avoid runaway sum from opposite directions/clusters: cap display reasonably while scoring on log/exp
        c_1k = int(col_1k[i])
        cp_1k = int(col_pag_1k[i])
        cs_1k = int(col_sub_1k[i])
        cm_1k = int(col_mun_1k[i])
        s_dist = float(salud_dists[i])
        s_1500 = int(salud_1500[i])
        u_2k = int(urg_2k[i])
        sp_1k = int(sup_1k[i])
        fm_1k = int(far_1k[i])
        pm = park_metrics[i]
        pk_1k = pm["parques_1km"]
        pk_dist = pm["parque_dist_m"]
        pk_ha = pm["parques_ha_1km"]

        # Transporte v2 sub-scores (0-100) — Metro influence reduced (42% default)
        s_mt_dist = 100.0 * math.exp(-mt_dist_i / 1700.0)
        s_mt_comb = 100.0 * math.exp(-mt_comb_dist_i / 2300.0)
        s_mt_cnt = 100.0 * min((mt_1k_i + mt_comb_1k_i) / 3.0, 1.0)
        score_trans_metro_tren = round(min(100.0, 0.55 * s_mt_dist + 0.30 * s_mt_comb + 0.15 * s_mt_cnt), 1)

        s_bus_freq = 100.0 * (1.0 - math.exp(-buses_punta_1h / 180.0))
        s_bus_stops = 100.0 * min(b_500 / 12.0, 1.0)
        score_trans_bus = round(min(100.0, 0.72 * s_bus_freq + 0.28 * s_bus_stops), 1)

        rm = road_metrics[i]
        score_trans_auto = rm["score_trans_auto"]

        bici_dist_i = int(round(float(bici_dists[i])))
        bici_km_i = round(float(np.sum(bici_lens[bici_ball_1k[i]])) / 1000.0, 2) if bici_ball_1k[i] else 0.0
        score_trans_bici = round(
            min(100.0, 0.50 * (100.0 * math.exp(-bici_dist_i / 650.0)) + 0.50 * (100.0 * (1.0 - math.exp(-bici_km_i / 2.2)))),
            1,
        )

        f_near = futuro_estaciones[int(fut_idxs[i])]
        f_dist_i = int(round(float(fut_dists[i])))
        f_d_all = np.hypot(fut_xy[:, 0] - hex_xy[i, 0], fut_xy[:, 1] - hex_xy[i, 1])
        score_trans_futuro = round(float(np.clip(100.0 * np.max(fut_pesos * np.exp(-f_d_all / 1100.0)), 0.0, 100.0)), 1)

        score_transporte = round(
            min(100.0, 0.42 * score_trans_metro_tren + 0.23 * score_trans_bus + 0.18 * score_trans_auto + 0.10 * score_trans_bici + 0.07 * score_trans_futuro),
            1,
        )

        # Quality-aware school score (PAES 2026 + SNED 2026-2027 EFECTIVR based on SIMCE)
        eval_idxs_2k = t_col_eval.query_ball_point(hex_xy[i], r=2000.0)
        if len(eval_idxs_2k) < 2:
            e_dists_raw, e_idxs_raw = t_col_eval.query(hex_xy[i], k=3)
            e_dists = np.atleast_1d(e_dists_raw).astype(float)
            e_idxs = [int(idx) for idx in np.atleast_1d(e_idxs_raw)]
        else:
            e_idxs = [int(idx) for idx in eval_idxs_2k]
            pts_sub = eval_pts[e_idxs]
            e_dists = np.hypot(pts_sub[:, 0] - hex_xy[i, 0], pts_sub[:, 1] - hex_xy[i, 1])

        q_vals = np.array([eval_colegios[j]["calidad_score"] for j in e_idxs], dtype=float)
        w_dist = np.exp(-e_dists / 1400.0)
        mean_w = float(np.sum(q_vals * w_dist) / np.sum(w_dist))
        top3_order = np.argsort(-q_vals)[:3]
        top3_q = float(np.mean(q_vals[top3_order]))
        min_eval_dist = float(np.min(e_dists))
        dist_factor = 1.0 if min_eval_dist <= 1500.0 else math.exp(-(min_eval_dist - 1500.0) / 2500.0)
        score_calidad_colegios = round(
            float(np.clip((0.55 * top3_q + 0.45 * mean_w) * dist_factor, 0.0, 100.0)),
            1,
        )

        best_pos = int(np.argmax(q_vals))
        best_col = eval_colegios[e_idxs[best_pos]]
        best_col_dist_m = int(round(float(e_dists[best_pos])))

        reg_idxs_2k = t_col_reg.query_ball_point(hex_xy[i], r=2000.0)
        n_reg_2k = len(reg_idxs_2k)
        depe_set_2k = {reg_colegios[j]["depe_code"] for j in reg_idxs_2k}
        div_2k = (
            (1 if 3 in depe_set_2k else 0)
            + (1 if 2 in depe_set_2k else 0)
            + (1 if (1 in depe_set_2k or 5 in depe_set_2k) else 0)
        )
        score_acceso_colegios = round(
            min(100.0, 85.0 * (1.0 - math.exp(-n_reg_2k / 4.5)) + 15.0 * (div_2k / 3.0)),
            1,
        )
        score_colegios = round(0.80 * score_calidad_colegios + 0.20 * score_acceso_colegios, 1)

        c_alto_2k = sum(1 for j in eval_idxs_2k if eval_colegios[j]["calidad_score"] >= 68.0)
        c_exc_2k = sum(1 for j in reg_idxs_2k if reg_colegios[j]["sned_excelencia"])
        paes_vals_loc = [eval_colegios[j]["paes_prom"] for j in e_idxs if eval_colegios[j]["paes_prom"] is not None]
        sned_vals_loc = [eval_colegios[j]["sned_efectiv"] for j in e_idxs if eval_colegios[j]["sned_efectiv"] is not None]
        col_paes_prom = round(float(np.mean(paes_vals_loc)), 1) if paes_vals_loc else None
        col_sned_prom = round(float(np.mean(sned_vals_loc)), 1) if sned_vals_loc else None

        # Jardines / Pre-K and Salas Cuna split cleanly
        j_dist = float(jardin_dists[i])
        sc_dist = float(sc_dists[i])
        j_1k = int(jard_1k[i])
        sc_1k_i = int(sc_1k[i])
        score_edu_jardines = round(
            min(100.0, 0.45 * (100.0 * math.exp(-j_dist / 850.0)) + 0.55 * (100.0 * (1.0 - math.exp(-j_1k / 4.0)))),
            1,
        )
        score_edu_salas_cuna = round(
            min(100.0, 0.45 * (100.0 * math.exp(-sc_dist / 950.0)) + 0.55 * (100.0 * (1.0 - math.exp(-sc_1k_i / 2.0)))),
            1,
        )
        score_parvularia = round(0.60 * score_edu_jardines + 0.40 * score_edu_salas_cuna, 1)
        score_educacion = round(
            0.60 * score_calidad_colegios + 0.15 * score_acceso_colegios + 0.15 * score_edu_jardines + 0.10 * score_edu_salas_cuna,
            1,
        )

        # Salud v2: clean public/private + primary/urgency sub-scores
        def _sal_pair(dist_val: float, cnt1500: int, urg2k: int) -> tuple[float, float]:
            prim = round(min(100.0, 0.60 * (100.0 * math.exp(-dist_val / 1400.0)) + 0.40 * (100.0 * (1.0 - math.exp(-cnt1500 / 3.5)))), 1)
            urg_s = round(min(100.0, 100.0 * (1.0 - math.exp(-urg2k / 2.0))), 1)
            return prim, urg_s

        sal_prim, sal_urg = _sal_pair(s_dist, s_1500, u_2k)
        sal_prim_pub, sal_urg_pub = _sal_pair(float(salud_pub_dists[i]), int(salud_pub_1500[i]), int(urg_pub_2k[i]))
        sal_prim_priv, sal_urg_priv = _sal_pair(float(salud_priv_dists[i]), int(salud_priv_1500[i]), int(urg_priv_2k[i]))
        score_salud = round(0.65 * sal_prim + 0.35 * sal_urg, 1)

        # Servicios y Parques v2 (+ Vida de Barrio 2C.3)
        score_serv_parques = pm["score_serv_parques"]
        score_serv_super = round(100.0 * (1.0 - math.exp(-sp_1k / 2.0)), 1)
        score_serv_farma = round(100.0 * (1.0 - math.exp(-fm_1k / 4.0)), 1)
        fe_800 = int(ferias_800[i])
        co_800 = int(com_800[i])
        dp_800 = int(dep_800[i])
        score_serv_barrio = round(
            min(
                100.0,
                0.25 * (100.0 * (1.0 - math.exp(-fe_800 / 1.0)))
                + 0.45 * (100.0 * (1.0 - math.exp(-co_800 / 14.0)))
                + 0.30 * (100.0 * (1.0 - math.exp(-dp_800 / 3.0))),
            ),
            1,
        )
        score_servicios = round(
            0.35 * score_serv_parques + 0.30 * score_serv_super + 0.20 * score_serv_farma + 0.15 * score_serv_barrio,
            1,
        )

        # Air quality (SINCA IDW) & Falla San Ramón seal (2C.2)
        sd_a = np.maximum(np.atleast_1d(sinca_dists_all[i]).astype(float), 100.0)
        si_a = np.atleast_1d(sinca_idxs_all[i]).astype(int)
        ws_a = 1.0 / (sd_a ** 2)
        mp25_val = round(float(np.sum(ws_a * sinca_mp25_vals[si_a]) / np.sum(ws_a)), 1)
        alerta_aire = "Buena" if mp25_val <= 22.0 else ("Moderada" if mp25_val <= 27.5 else "Alta MP2,5 invernal")
        alerta_falla = is_near_falla_san_ramon(lat, lon, to_xy, thresh_m=600.0)

        sec = cead_map[cod]
        score_seguridad_comuna = sec["score_seguridad"]
        rv_12m = int(stop_proj["rob_vi"][i])
        les_12m = int(stop_proj["les"][i])
        rf_12m = int(stop_proj["rob_fu"][i])
        hur_12m = int(stop_proj["hurto"][i])
        riesgo_stop = 2.0 * rv_12m + 1.5 * les_12m + 1.0 * rf_12m
        cuad_nom, com_nom = match_cuadrante(lon, lat)

        micro_access = 0.45 * score_transporte + 0.35 * score_servicios + 0.20 * score_salud

        hex_records.append({
            "hex_id": hex_ids[i],
            "cx": cx,
            "cy": cy,
            "lon": lon,
            "lat": lat,
            "cod_comuna": cod,
            "comuna": comuna_names[cod],
            "metro_dist_m": int(round(m_dist)),
            "metro_cercano": m_near["nombre"],
            "metro_cercano_comb": bool(m_near["es_combinacion"]),
            "metro_1km": m_1k,
            "metro_comb_dist_m": int(round(mc_dist)),
            "metro_comb_cercano": mc_near["nombre"],
            "metro_comb_1km": mc_1k,
            "tren_dist_m": int(round(tr_dist)),
            "tren_cercano": tr_near["nombre"],
            "paraderos_500m": b_500,
            "buses_punta_1h_500m": buses_punta_1h,
            "rutas_punta_500m": rutas_punta_cnt,
            "autopista_dist_m": rm["autopista_dist_m"],
            "autopista_cercana": rm["autopista_cercana"],
            "auto_min_centro_punta": rm["auto_min_centro_punta"],
            "auto_min_sanhattan_punta": rm["auto_min_sanhattan_punta"],
            "auto_taco_extra_pct": rm["auto_taco_extra_pct"],
            "ciclovia_dist_m": bici_dist_i,
            "ciclovia_km_1km": bici_km_i,
            "futuro_estacion_cercana": f_near["nombre"],
            "futuro_linea_cercana": f_near["linea"],
            "futuro_dist_m": f_dist_i,
            "colegios_1km": c_1k,
            "colegios_pagados_1km": cp_1k,
            "colegios_subv_1km": cs_1k,
            "colegios_mun_1km": cm_1k,
            "colegios_regulares_2km": n_reg_2k,
            "colegios_alto_2km": c_alto_2k,
            "colegios_excelencia_2km": c_exc_2k,
            "colegios_paes_prom": col_paes_prom,
            "colegios_sned_prom": col_sned_prom,
            "mejor_colegio_cercano": best_col["nombre"],
            "mejor_colegio_dist_m": best_col_dist_m,
            "mejor_colegio_calidad": best_col["calidad_score"],
            "mejor_colegio_paes": best_col["paes_prom"],
            "jardin_dist_m": int(round(j_dist)),
            "jardin_cercano": parvularia[int(jardin_idxs[i])]["nombre"],
            "jardines_1km": j_1k,
            "salas_cuna_1km": sc_1k_i,
            "salud_dist_m": int(round(s_dist)),
            "salud_cercano": salud[int(salud_idxs[i])]["nombre"],
            "salud_1500m": s_1500,
            "urgencia_2km": u_2k,
            "supermercados_1km": sp_1k,
            "farmacias_1km": fm_1k,
            "parques_1km": pk_1k,
            "parque_dist_m": pk_dist,
            "parque_cercano": pm["parque_cercano"],
            "parques_ha_1km": pk_ha,
            "ferias_800m": fe_800,
            "comercios_barrio_800m": co_800,
            "deporte_cultura_800m": dp_800,
            "score_trans_metro_tren": score_trans_metro_tren,
            "score_trans_bus": score_trans_bus,
            "score_trans_auto": score_trans_auto,
            "score_trans_bici": score_trans_bici,
            "score_trans_futuro": score_trans_futuro,
            "score_transporte": score_transporte,
            "score_calidad_colegios": score_calidad_colegios,
            "score_acceso_colegios": score_acceso_colegios,
            "score_colegios": score_colegios,
            "score_edu_jardines": score_edu_jardines,
            "score_edu_salas_cuna": score_edu_salas_cuna,
            "score_parvularia": score_parvularia,
            "score_educacion": score_educacion,
            "score_sal_primaria": sal_prim,
            "score_sal_urgencia": sal_urg,
            "score_sal_primaria_pub": sal_prim_pub,
            "score_sal_urg_pub": sal_urg_pub,
            "score_sal_primaria_priv": sal_prim_priv,
            "score_sal_urg_priv": sal_urg_priv,
            "score_salud": score_salud,
            "score_serv_parques": score_serv_parques,
            "score_serv_super": score_serv_super,
            "score_serv_farma": score_serv_farma,
            "score_serv_barrio": score_serv_barrio,
            "score_servicios": score_servicios,
            "score_seguridad": score_seguridad_comuna,
            "score_seguridad_comuna": score_seguridad_comuna,
            "stop_robos_violencia_12m": rv_12m,
            "stop_lesiones_12m": les_12m,
            "stop_robos_fuerza_12m": rf_12m,
            "stop_hurtos_12m": hur_12m,
            "riesgo_stop": riesgo_stop,
            "cuadrante_nombre": cuad_nom,
            "comisaria_nombre": com_nom,
            "score_enusc": sec["score_enusc"],
            "score_gravedad_cead": sec["score_gravedad_cead"],
            "score_seg_vehicular_resid": sec["score_seg_vehicular_resid"],
            "enusc_vhdv_pct": sec["enusc_vhdv_pct"],
            "homicidios_tasa_100k": sec["homicidios_tasa_100k"],
            "lesiones_graves_tasa_100k": sec["lesiones_graves_tasa_100k"],
            "portonazos_tasa_100k": sec["portonazos_tasa_100k"],
            "robo_vivienda_tasa_100k": sec["robo_vivienda_tasa_100k"],
            "dmcs_tasa_100k": sec["dmcs_tasa_100k"],
            "aire_mp25_anual": mp25_val,
            "alerta_aire": alerta_aire,
            "alerta_ruido": rm["alerta_ruido"],
            "alerta_falla_san_ramon": alerta_falla,
            "micro_access": micro_access,
        })

    df_hex = pd.DataFrame(hex_records)

    # Intra-comunal micro-security modulation (±15 pts around ENUSC+CEAD comuna anchor)
    df_hex["log_riesgo_stop"] = np.log1p(np.maximum(df_hex["riesgo_stop"].to_numpy(dtype=float), 0.0))
    df_hex["delta_seguridad_stop"] = 0.0
    for cod, grp in df_hex.groupby("cod_comuna"):
        vals = grp["log_riesgo_stop"].to_numpy(dtype=float)
        std = float(np.std(vals))
        if len(vals) > 1 and std > 1e-6:
            z = (vals - float(np.mean(vals))) / std
            raw_delta = np.clip(-7.5 * z, -15.0, 15.0)
            centered = np.clip(raw_delta - float(np.mean(raw_delta)), -15.0, 15.0)
        else:
            centered = np.zeros_like(vals)
        df_hex.loc[grp.index, "delta_seguridad_stop"] = np.round(centered, 1)

    df_hex["score_seguridad"] = np.round(
        np.clip(df_hex["score_seguridad_comuna"] + df_hex["delta_seguridad_stop"], 5.0, 98.0),
        1,
    )

    def stop_nivel_label(delta: float) -> str:
        if delta >= 6.0:
            return "Más tranquilo"
        if delta <= -11.0:
            return "Foco crítico"
        if delta <= -6.0:
            return "Presión alta"
        return "Promedio comunal"

    df_hex["stop_nivel_relativo"] = df_hex["delta_seguridad_stop"].apply(stop_nivel_label)

    # Compute empirical nominal VUT 2026/2022 reajustment ratio on identical (cod_comuna, AH_code) pairs
    by_ah_yr: dict[tuple[int, str, int], list[float]] = {}
    for entry in sii_items:
        cc = int(entry["cod_comuna"])
        for s in entry.get("samples") or []:
            ac = str(s.get("codigo") or "").strip().upper()
            yr = int(s.get("ano") or 0)
            vv = float(s.get("vut") or 0)
            if ac and yr in (2022, 2026) and vv > 0:
                by_ah_yr.setdefault((cc, ac, yr), []).append(vv)

    pair_ratios_all = []
    comuna_plusvalia: dict[int, list[float]] = {}
    for (cc, ac, yr), vals in by_ah_yr.items():
        if yr == 2026 and (cc, ac, 2022) in by_ah_yr:
            rat = float(np.median(vals)) / float(np.median(by_ah_yr[(cc, ac, 2022)]))
            if 0.6 <= rat <= 3.0:
                pair_ratios_all.append(rat)
                comuna_plusvalia.setdefault(cc, []).append((rat - 1.0) * 100.0)
    sii_2022_to_2026_factor = float(np.median(pair_ratios_all)) if pair_ratios_all else 1.34
    global_plusvalia_pct = round((sii_2022_to_2026_factor - 1.0) * 100.0, 1)
    comuna_plusvalia_map = {
        cc: round(float(np.median(vs)), 1) for cc, vs in comuna_plusvalia.items() if vs
    }
    print(f"SII ajuste empírico 2022->2026: x{sii_2022_to_2026_factor:.4f} (n={len(pair_ratios_all)} pares idénticos, +{global_plusvalia_pct}%)")

    # SII Áreas Homogéneas 2026: resolve sample per hexagon (H/X directo -> C acotado -> IDW interpolado)
    sii_codes_raw: list[str] = []
    sii_vuts_raw: list[float] = []
    sii_y_raw: list[float] = []
    sii_z_raw: list[float] = []
    sii_origens: list[str] = []
    for row_lat, row_lon, row_cx, row_cy in zip(
        df_hex["lat"].to_numpy(dtype=float),
        df_hex["lon"].to_numpy(dtype=float),
        df_hex["cx"].to_numpy(dtype=float),
        df_hex["cy"].to_numpy(dtype=float),
    ):
        rec = sii_by_key.get((round(float(row_lat), 5), round(float(row_lon), 5)))
        if rec is None and sii_tree is not None:
            dist_s, idx_s = sii_tree.query([float(row_cx), float(row_cy)], k=1)
            if float(dist_s) <= 500.0:
                rec = sii_items[int(idx_s)]
        samples = (rec or {}).get("samples") or []
        norm_samples = []
        for s in samples:
            v_raw = float(s.get("vut") or 0)
            if v_raw <= 0:
                continue
            yr_s = int(s.get("ano") or 2026)
            v_adj = v_raw * sii_2022_to_2026_factor if yr_s == 2022 else v_raw
            norm_samples.append({**s, "vut": v_adj})

        hx_samples = [s for s in norm_samples if str(s.get("codigo") or "")[:1].upper() in ("H", "X")]
        c_samples = [s for s in norm_samples if str(s.get("codigo") or "")[:1].upper() == "C"]
        if hx_samples:
            gmean_v = math.exp(float(np.mean([math.log(float(s["vut"])) for s in hx_samples])))
            dom = _pick_dominant_sample(hx_samples, gmean_v)
            dom_code = str(dom["codigo"]).upper()
            y_v, z_v = _decode_ah_yz(dom_code)
            sii_codes_raw.append(dom_code)
            sii_vuts_raw.append(gmean_v)
            sii_y_raw.append(y_v)
            sii_z_raw.append(z_v)
            sii_origens.append("directo")
        elif c_samples:
            gmean_v = math.exp(float(np.mean([math.log(float(s["vut"])) for s in c_samples])))
            dom = _pick_dominant_sample(c_samples, gmean_v)
            dom_code = str(dom["codigo"]).upper()
            y_v, z_v = _decode_ah_yz(dom_code)
            sii_codes_raw.append(dom_code)
            sii_vuts_raw.append(gmean_v)
            sii_y_raw.append(y_v)
            sii_z_raw.append(z_v)
            sii_origens.append("comercial_acotado")
        else:
            sii_codes_raw.append("")
            sii_vuts_raw.append(np.nan)
            sii_y_raw.append(np.nan)
            sii_z_raw.append(np.nan)
            sii_origens.append("interpolado")

    df_hex["sii_ah_codigo"] = sii_codes_raw
    df_hex["sii_vut_eff"] = sii_vuts_raw
    df_hex["sii_y_val"] = sii_y_raw
    df_hex["sii_z_val"] = sii_z_raw
    df_hex["sii_ah_origen"] = sii_origens

    # Cap pure commercial (C) VUTs relative to each comuna's residential P90 (H/X)
    valid_global_vuts = df_hex.loc[df_hex["sii_ah_origen"] == "directo", "sii_vut_eff"].dropna().to_numpy(dtype=float)
    global_median_vut = float(np.median(valid_global_vuts)) if len(valid_global_vuts) else 350000.0
    for cod, grp in df_hex.groupby("cod_comuna"):
        hx_v = grp.loc[grp["sii_ah_origen"] == "directo", "sii_vut_eff"].dropna().to_numpy(dtype=float)
        c_idx = grp.index[grp["sii_ah_origen"] == "comercial_acotado"]
        if len(c_idx) > 0 and len(hx_v) >= 2:
            cap_val = 1.15 * float(np.percentile(hx_v, 90))
            df_hex.loc[c_idx, "sii_vut_eff"] = np.minimum(
                df_hex.loc[c_idx, "sii_vut_eff"].to_numpy(dtype=float),
                cap_val,
            )

    # IDW (1/d^2) interpolation using 3 nearest H/X or C hexes in the same comuna
    for cod, grp in df_hex.groupby("cod_comuna"):
        miss_idx = grp.index[grp["sii_ah_origen"] == "interpolado"]
        if len(miss_idx) == 0:
            continue
        ref_df = grp[grp["sii_ah_origen"].isin(["directo", "comercial_acotado"]) & grp["sii_vut_eff"].notna()]
        if len(ref_df) == 0:
            df_hex.loc[miss_idx, "sii_vut_eff"] = global_median_vut
            df_hex.loc[miss_idx, "sii_y_val"] = 0.0
            df_hex.loc[miss_idx, "sii_z_val"] = 0.0
            df_hex.loc[miss_idx, "sii_ah_codigo"] = "SIN_AH"
            continue

        ref_xy = ref_df[["cx", "cy"]].to_numpy(dtype=float)
        ref_v = ref_df["sii_vut_eff"].to_numpy(dtype=float)
        ref_y = ref_df["sii_y_val"].to_numpy(dtype=float)
        ref_z = ref_df["sii_z_val"].to_numpy(dtype=float)
        ref_codes = ref_df["sii_ah_codigo"].to_numpy(dtype=object)
        ref_hx_only = ref_df[ref_df["sii_ah_origen"] == "directo"]
        hx_tree = cKDTree(ref_hx_only[["cx", "cy"]].to_numpy(dtype=float)) if len(ref_hx_only) > 0 else None
        hx_codes = ref_hx_only["sii_ah_codigo"].to_numpy(dtype=object) if len(ref_hx_only) > 0 else None

        k_use = min(3, len(ref_df))
        r_tree = cKDTree(ref_xy)
        q_xy = df_hex.loc[miss_idx, ["cx", "cy"]].to_numpy(dtype=float)
        dists_all, idxs_all = r_tree.query(q_xy, k=k_use)
        if k_use == 1:
            dists_all = dists_all[:, None]
            idxs_all = idxs_all[:, None]

        for pos, row_idx in enumerate(miss_idx):
            ds = np.maximum(dists_all[pos].astype(float), 1.0)
            ix = idxs_all[pos].astype(int)
            ws = 1.0 / (ds ** 2)
            ws /= np.sum(ws)
            v_interp = math.exp(float(np.sum(ws * np.log(np.maximum(ref_v[ix], 1.0)))))
            if hx_tree is not None and hx_codes is not None:
                _, nearest_hx = hx_tree.query(q_xy[pos], k=1)
                ah_cod = str(hx_codes[int(nearest_hx)])
            else:
                ah_cod = str(ref_codes[int(ix[0])])
            # Derive Cat/Dens consistently from the assigned reference AH code so ficha never contradicts code
            y_interp, z_interp = _decode_ah_yz(ah_cod)
            df_hex.loc[row_idx, "sii_vut_eff"] = v_interp
            df_hex.loc[row_idx, "sii_y_val"] = y_interp
            df_hex.loc[row_idx, "sii_z_val"] = z_interp
            df_hex.loc[row_idx, "sii_ah_codigo"] = ah_cod

    df_hex["sii_vut_clp_m2"] = np.round(df_hex["sii_vut_eff"].to_numpy(dtype=float)).astype(int)
    df_hex["sii_vut_uf_m2"] = np.round(df_hex["sii_vut_eff"].to_numpy(dtype=float) / uf_clp_ref, 1)
    df_hex["sii_cat_constructiva"] = [_label_yz(float(v)) for v in df_hex["sii_y_val"].to_numpy(dtype=float)]
    df_hex["sii_densidad"] = [_label_yz(float(v)) for v in df_hex["sii_z_val"].to_numpy(dtype=float)]

    # Dual differentiated micro-price factors per comuna (Depto vs Casa)
    # Uses log-VUT elasticity + Constructive Category (Y) + Density (Z) + gentle urban tie-breaker
    df_hex["acc_dep"] = (
        0.55 * df_hex["score_transporte"]
        + 0.35 * df_hex["score_servicios"]
        + 0.10 * df_hex["score_salud"]
    )
    df_hex["acc_cas"] = (
        0.45 * df_hex["score_servicios"]
        + 0.35 * df_hex["score_seguridad"]
        + 0.20 * df_hex["score_calidad_colegios"]
    )

    def _recenter_clipped(vals: np.ndarray, lo: float, hi: float) -> np.ndarray:
        out = np.clip(vals, lo, hi)
        for _ in range(3):
            m = float(np.mean(out))
            if abs(m - 1.0) <= 0.004 or m <= 1e-6:
                break
            out = np.clip(out / m, lo, hi)
        return out

    df_hex["factor_micro_precio_depto"] = 1.0
    df_hex["factor_micro_precio_casa"] = 1.0
    df_hex["factor_micro_precio"] = 1.0
    for cod, grp in df_hex.groupby("cod_comuna"):
        v_arr = np.maximum(grp["sii_vut_eff"].to_numpy(dtype=float), 1.0)
        y_arr = grp["sii_y_val"].to_numpy(dtype=float)
        z_arr = grp["sii_z_val"].to_numpy(dtype=float)
        ad_arr = grp["acc_dep"].to_numpy(dtype=float)
        ac_arr = grp["acc_cas"].to_numpy(dtype=float)

        if len(v_arr) > 1:
            if len(v_arr) >= 10:
                p5, p95 = float(np.percentile(v_arr, 5)), float(np.percentile(v_arr, 95))
                v_win = np.clip(v_arr, p5, p95)
            else:
                v_win = v_arr.copy()
            g_c = math.exp(float(np.mean(np.log(v_win))))
            v_win = np.clip(v_win, 0.22 * g_c, 4.5 * g_c)
            g_c = math.exp(float(np.mean(np.log(v_win))))
            l_i = np.log(v_win / g_c)

            y_tilde = y_arr - float(np.mean(y_arr))
            z_tilde = z_arr - float(np.mean(z_arr))

            ad_std = float(np.std(ad_arr))
            a_dep = np.clip((ad_arr - float(np.mean(ad_arr))) / ad_std, -2.0, 2.0) if ad_std > 1e-6 else np.zeros_like(ad_arr)
            ac_std = float(np.std(ac_arr))
            a_cas = np.clip((ac_arr - float(np.mean(ac_arr))) / ac_std, -2.0, 2.0) if ac_std > 1e-6 else np.zeros_like(ac_arr)

            raw_dep = np.exp(0.28 * l_i + 0.08 * y_tilde + 0.025 * a_dep)
            raw_cas = np.exp(0.42 * l_i + 0.22 * y_tilde - 0.12 * z_tilde + 0.025 * a_cas)
            f_dep = _recenter_clipped(raw_dep, 0.75, 1.32)
            f_cas = _recenter_clipped(raw_cas, 0.65, 1.48)
        else:
            f_dep = np.ones_like(v_arr)
            f_cas = np.ones_like(v_arr)

        f_dep_r = np.round(f_dep, 3)
        f_cas_r = np.round(f_cas, 3)
        df_hex.loc[grp.index, "factor_micro_precio_depto"] = f_dep_r
        df_hex.loc[grp.index, "factor_micro_precio_casa"] = f_cas_r
        df_hex.loc[grp.index, "factor_micro_precio"] = np.round(0.5 * (f_dep_r + f_cas_r), 3)

    sii_counts = df_hex["sii_ah_origen"].value_counts().to_dict()
    sii_ah_unicas = int(df_hex["sii_ah_codigo"].nunique())
    print(
        f"SII 2026 calibración dual: {sii_ah_unicas} AH únicas | "
        f"directo={sii_counts.get('directo', 0)}, "
        f"comercial_acotado={sii_counts.get('comercial_acotado', 0)}, "
        f"interpolado={sii_counts.get('interpolado', 0)}"
    )
    print(
        f"  factor_depto: [{df_hex['factor_micro_precio_depto'].min():.3f}, {df_hex['factor_micro_precio_depto'].max():.3f}] "
        f"(std={df_hex['factor_micro_precio_depto'].std():.3f}) | "
        f"factor_casa: [{df_hex['factor_micro_precio_casa'].min():.3f}, {df_hex['factor_micro_precio_casa'].max():.3f}] "
        f"(std={df_hex['factor_micro_precio_casa'].std():.3f})"
    )

    hex_features = []
    for row in df_hex.to_dict(orient="records"):
        cod = row["cod_comuna"]
        p_base = prices_map[cod]
        f_dep = float(row["factor_micro_precio_depto"])
        f_cas = float(row["factor_micro_precio_casa"])
        v_uf_d = round(p_base["venta_uf_m2_depto"] * f_dep, 1)
        v_uf_c = round(p_base["venta_uf_m2_casa"] * f_cas, 1)
        a_clp_d = int(round((p_base["arriendo_clp_m2_depto"] * f_dep) / 100.0) * 100)
        a_clp_c = int(round((p_base["arriendo_clp_m2_casa"] * f_cas) / 100.0) * 100)
        cap_d = round((a_clp_d * 12.0) / max(v_uf_d * uf_clp_ref, 1.0) * 100.0, 2)
        cap_c = round((a_clp_c * 12.0) / max(v_uf_c * uf_clp_ref, 1.0) * 100.0, 2)
        plus_pct = comuna_plusvalia_map.get(cod, global_plusvalia_pct)

        props = {
            "hex_id": row["hex_id"],
            "cod_comuna": cod,
            "comuna": row["comuna"],
            "lon": row["lon"],
            "lat": row["lat"],
            "metro_dist_m": row["metro_dist_m"],
            "metro_cercano": row["metro_cercano"],
            "metro_cercano_comb": row["metro_cercano_comb"],
            "metro_1km": row["metro_1km"],
            "metro_comb_dist_m": row["metro_comb_dist_m"],
            "metro_comb_cercano": row["metro_comb_cercano"],
            "metro_comb_1km": row["metro_comb_1km"],
            "tren_dist_m": row["tren_dist_m"],
            "tren_cercano": row["tren_cercano"],
            "paraderos_500m": row["paraderos_500m"],
            "buses_punta_1h_500m": row["buses_punta_1h_500m"],
            "rutas_punta_500m": row["rutas_punta_500m"],
            "autopista_dist_m": row["autopista_dist_m"],
            "autopista_cercana": row["autopista_cercana"],
            "auto_min_centro_punta": row["auto_min_centro_punta"],
            "auto_min_sanhattan_punta": row["auto_min_sanhattan_punta"],
            "auto_taco_extra_pct": row["auto_taco_extra_pct"],
            "ciclovia_dist_m": row["ciclovia_dist_m"],
            "ciclovia_km_1km": row["ciclovia_km_1km"],
            "futuro_estacion_cercana": row["futuro_estacion_cercana"],
            "futuro_linea_cercana": row["futuro_linea_cercana"],
            "futuro_dist_m": row["futuro_dist_m"],
            "colegios_1km": row["colegios_1km"],
            "colegios_pagados_1km": row["colegios_pagados_1km"],
            "colegios_subv_1km": row["colegios_subv_1km"],
            "colegios_mun_1km": row["colegios_mun_1km"],
            "colegios_regulares_2km": row["colegios_regulares_2km"],
            "colegios_alto_2km": row["colegios_alto_2km"],
            "colegios_excelencia_2km": row["colegios_excelencia_2km"],
            "colegios_paes_prom": None if pd.isna(row["colegios_paes_prom"]) else float(row["colegios_paes_prom"]),
            "colegios_sned_prom": None if pd.isna(row["colegios_sned_prom"]) else float(row["colegios_sned_prom"]),
            "mejor_colegio_cercano": row["mejor_colegio_cercano"],
            "mejor_colegio_dist_m": row["mejor_colegio_dist_m"],
            "mejor_colegio_calidad": row["mejor_colegio_calidad"],
            "mejor_colegio_paes": None if pd.isna(row["mejor_colegio_paes"]) else float(row["mejor_colegio_paes"]),
            "jardin_dist_m": row["jardin_dist_m"],
            "jardin_cercano": row["jardin_cercano"],
            "jardines_1km": row["jardines_1km"],
            "salas_cuna_1km": row["salas_cuna_1km"],
            "salud_dist_m": row["salud_dist_m"],
            "salud_cercano": row["salud_cercano"],
            "salud_1500m": row["salud_1500m"],
            "urgencia_2km": row["urgencia_2km"],
            "supermercados_1km": row["supermercados_1km"],
            "farmacias_1km": row["farmacias_1km"],
            "parques_1km": row["parques_1km"],
            "parque_dist_m": row["parque_dist_m"],
            "parque_cercano": row["parque_cercano"],
            "parques_ha_1km": row["parques_ha_1km"],
            "ferias_800m": row["ferias_800m"],
            "comercios_barrio_800m": row["comercios_barrio_800m"],
            "deporte_cultura_800m": row["deporte_cultura_800m"],
            "score_trans_metro_tren": row["score_trans_metro_tren"],
            "score_trans_bus": row["score_trans_bus"],
            "score_trans_auto": row["score_trans_auto"],
            "score_trans_bici": row["score_trans_bici"],
            "score_trans_futuro": row["score_trans_futuro"],
            "score_transporte": row["score_transporte"],
            "score_calidad_colegios": row["score_calidad_colegios"],
            "score_acceso_colegios": row["score_acceso_colegios"],
            "score_colegios": row["score_colegios"],
            "score_edu_jardines": row["score_edu_jardines"],
            "score_edu_salas_cuna": row["score_edu_salas_cuna"],
            "score_parvularia": row["score_parvularia"],
            "score_educacion": row["score_educacion"],
            "score_sal_primaria": row["score_sal_primaria"],
            "score_sal_urgencia": row["score_sal_urgencia"],
            "score_sal_primaria_pub": row["score_sal_primaria_pub"],
            "score_sal_urg_pub": row["score_sal_urg_pub"],
            "score_sal_primaria_priv": row["score_sal_primaria_priv"],
            "score_sal_urg_priv": row["score_sal_urg_priv"],
            "score_salud": row["score_salud"],
            "score_serv_parques": row["score_serv_parques"],
            "score_serv_super": row["score_serv_super"],
            "score_serv_farma": row["score_serv_farma"],
            "score_serv_barrio": row["score_serv_barrio"],
            "score_servicios": row["score_servicios"],
            "score_seguridad": row["score_seguridad"],
            "score_seguridad_comuna": row["score_seguridad_comuna"],
            "delta_seguridad_stop": row["delta_seguridad_stop"],
            "stop_nivel_relativo": row["stop_nivel_relativo"],
            "stop_robos_violencia_12m": row["stop_robos_violencia_12m"],
            "stop_lesiones_12m": row["stop_lesiones_12m"],
            "stop_robos_fuerza_12m": row["stop_robos_fuerza_12m"],
            "stop_hurtos_12m": row["stop_hurtos_12m"],
            "cuadrante_nombre": row["cuadrante_nombre"],
            "comisaria_nombre": row["comisaria_nombre"],
            "score_enusc": row["score_enusc"],
            "score_gravedad_cead": row["score_gravedad_cead"],
            "score_seg_vehicular_resid": row["score_seg_vehicular_resid"],
            "enusc_vhdv_pct": row["enusc_vhdv_pct"],
            "homicidios_tasa_100k": row["homicidios_tasa_100k"],
            "lesiones_graves_tasa_100k": row["lesiones_graves_tasa_100k"],
            "portonazos_tasa_100k": row["portonazos_tasa_100k"],
            "robo_vivienda_tasa_100k": row["robo_vivienda_tasa_100k"],
            "dmcs_tasa_100k": row["dmcs_tasa_100k"],
            "factor_micro_precio": row["factor_micro_precio"],
            "factor_micro_precio_depto": row["factor_micro_precio_depto"],
            "factor_micro_precio_casa": row["factor_micro_precio_casa"],
            "sii_ah_codigo": row["sii_ah_codigo"],
            "sii_vut_clp_m2": int(row["sii_vut_clp_m2"]),
            "sii_vut_uf_m2": float(row["sii_vut_uf_m2"]),
            "sii_cat_constructiva": row["sii_cat_constructiva"],
            "sii_densidad": row["sii_densidad"],
            "sii_ah_origen": row["sii_ah_origen"],
            "sii_plusvalia_suelo_pct": plus_pct,
            "cap_rate_bruto_depto_pct": cap_d,
            "cap_rate_bruto_casa_pct": cap_c,
            "aire_mp25_anual": row["aire_mp25_anual"],
            "alerta_aire": row["alerta_aire"],
            "alerta_ruido": row["alerta_ruido"],
            "alerta_falla_san_ramon": bool(row["alerta_falla_san_ramon"]),
            "venta_uf_m2_depto": v_uf_d,
            "venta_uf_m2_casa": v_uf_c,
            "arriendo_clp_m2_depto": a_clp_d,
            "arriendo_clp_m2_casa": a_clp_c,
        }
        hex_features.append({
            "type": "Feature",
            "geometry": {"type": "Polygon", "coordinates": [make_hex_polygon(row["cx"], row["cy"], HEX_RADIUS_M)]},
            "properties": props,
        })

    # Count POIs per comuna for macro properties
    def count_by_comuna(items: list[dict]) -> dict[int, int]:
        counts: dict[int, int] = {}
        for p in items:
            c = p["cod_comuna"]
            counts[c] = counts.get(c, 0) + 1
        return counts

    cnt_metro = count_by_comuna(metro)
    cnt_salud = count_by_comuna(salud)
    cnt_col = count_by_comuna(colegios)
    cnt_col_reg = count_by_comuna(reg_colegios)
    cnt_col_eval = count_by_comuna(eval_colegios)
    cnt_col_alto = count_by_comuna([c for c in eval_colegios if c["calidad_score"] >= 68.0])
    cnt_col_exc = count_by_comuna([c for c in reg_colegios if c["sned_excelencia"]])
    cnt_jard = count_by_comuna(parvularia)
    cnt_sc = count_by_comuna(salas_cuna)
    cnt_sup = count_by_comuna(supermercados)
    cnt_far = count_by_comuna(farmacias)
    cnt_pk = count_by_comuna(parques_pois)

    com_paes_lists: dict[int, list[float]] = {}
    com_sned_lists: dict[int, list[float]] = {}
    for c in reg_colegios:
        if c["paes_prom"] is not None:
            com_paes_lists.setdefault(c["cod_comuna"], []).append(c["paes_prom"])
        if c["sned_efectiv"] is not None:
            com_sned_lists.setdefault(c["cod_comuna"], []).append(c["sned_efectiv"])

    out_comunas = []
    for f in comunas_features:
        cod = int(f["properties"]["cod_comuna"])
        grp = df_hex[df_hex["cod_comuna"] == cod]
        p_base = prices_map[cod]
        sec = cead_map[cod]
        if len(grp) > 0:
            med_lon = float(grp["lon"].median())
            med_lat = float(grp["lat"].median())
            dists_c = np.hypot((grp["lon"] - med_lon) * M_PER_DEG_LON, (grp["lat"] - med_lat) * M_PER_DEG_LAT)
            best_c = grp.loc[dists_c.idxmin()]
            clon, clat = round(float(best_c["lon"]), 5), round(float(best_c["lat"]), 5)
        else:
            clon, clat = compute_centroid_lonlat(f["geometry"])

        cap_c_d = round((p_base["arriendo_clp_m2_depto"] * 12.0) / max(p_base["venta_uf_m2_depto"] * uf_clp_ref, 1.0) * 100.0, 2)
        cap_c_c = round((p_base["arriendo_clp_m2_casa"] * 12.0) / max(p_base["venta_uf_m2_casa"] * uf_clp_ref, 1.0) * 100.0, 2)
        mp25_c = round(float(grp["aire_mp25_anual"].mean()), 1) if len(grp) else 26.0
        al_aire_c = "Buena" if mp25_c <= 22.0 else ("Moderada" if mp25_c <= 27.5 else "Alta MP2,5 invernal")

        props = {
            "cod_comuna": cod,
            "comuna": f["properties"]["Comuna"],
            "provincia": f["properties"]["Provincia"],
            "area_km2": compute_area_km2(f["geometry"]),
            "lon": clon,
            "lat": clat,
            "poblacion": sec["poblacion"],
            "cead_periodo": sec["cead_periodo"],
            "enusc_periodo": sec["enusc_periodo"],
            "enusc_vhdv_pct": sec["enusc_vhdv_pct"],
            "delitos_total": sec["delitos_total"],
            "delitos_dmcs": sec["delitos_dmcs"],
            "delitos_tasa_100k": sec["delitos_tasa_100k"],
            "dmcs_tasa_100k": sec["dmcs_tasa_100k"],
            "violencia_tasa_100k": sec["violencia_tasa_100k"],
            "homicidios_tasa_100k": sec["homicidios_tasa_100k"],
            "lesiones_graves_tasa_100k": sec["lesiones_graves_tasa_100k"],
            "portonazos_tasa_100k": sec["portonazos_tasa_100k"],
            "robo_vivienda_tasa_100k": sec["robo_vivienda_tasa_100k"],
            "score_enusc": sec["score_enusc"],
            "score_gravedad_cead": sec["score_gravedad_cead"],
            "score_seg_vehicular_resid": sec["score_seg_vehicular_resid"],
            "score_seguridad": sec["score_seguridad"],
            "seguridad_micro_min": round(float(grp["score_seguridad"].min()), 1),
            "seguridad_micro_max": round(float(grp["score_seguridad"].max()), 1),
            "stop_robos_violencia_12m": int(grp["stop_robos_violencia_12m"].sum()),
            "stop_lesiones_12m": int(grp["stop_lesiones_12m"].sum()),
            "stop_robos_fuerza_12m": int(grp["stop_robos_fuerza_12m"].sum()),
            "stop_hurtos_12m": int(grp["stop_hurtos_12m"].sum()),
            "score_trans_metro_tren": round(float(grp["score_trans_metro_tren"].mean()), 1),
            "score_trans_bus": round(float(grp["score_trans_bus"].mean()), 1),
            "score_trans_auto": round(float(grp["score_trans_auto"].mean()), 1),
            "score_trans_bici": round(float(grp["score_trans_bici"].mean()), 1),
            "score_trans_futuro": round(float(grp["score_trans_futuro"].mean()), 1),
            "score_transporte": round(float(grp["score_transporte"].mean()), 1),
            "auto_min_centro_punta": round(float(grp["auto_min_centro_punta"].mean()), 1),
            "auto_min_sanhattan_punta": round(float(grp["auto_min_sanhattan_punta"].mean()), 1),
            "auto_taco_extra_pct": round(float(grp["auto_taco_extra_pct"].mean()), 1),
            "ciclovia_km_prom": round(float(grp["ciclovia_km_1km"].mean()), 2),
            "score_calidad_colegios": round(float(grp["score_calidad_colegios"].mean()), 1),
            "score_acceso_colegios": round(float(grp["score_acceso_colegios"].mean()), 1),
            "score_colegios": round(float(grp["score_colegios"].mean()), 1),
            "score_edu_jardines": round(float(grp["score_edu_jardines"].mean()), 1),
            "score_edu_salas_cuna": round(float(grp["score_edu_salas_cuna"].mean()), 1),
            "score_parvularia": round(float(grp["score_parvularia"].mean()), 1),
            "score_educacion": round(float(grp["score_educacion"].mean()), 1),
            "score_sal_primaria": round(float(grp["score_sal_primaria"].mean()), 1),
            "score_sal_urgencia": round(float(grp["score_sal_urgencia"].mean()), 1),
            "score_sal_primaria_pub": round(float(grp["score_sal_primaria_pub"].mean()), 1),
            "score_sal_urg_pub": round(float(grp["score_sal_urg_pub"].mean()), 1),
            "score_sal_primaria_priv": round(float(grp["score_sal_primaria_priv"].mean()), 1),
            "score_sal_urg_priv": round(float(grp["score_sal_urg_priv"].mean()), 1),
            "score_salud": round(float(grp["score_salud"].mean()), 1),
            "score_serv_parques": round(float(grp["score_serv_parques"].mean()), 1),
            "score_serv_super": round(float(grp["score_serv_super"].mean()), 1),
            "score_serv_farma": round(float(grp["score_serv_farma"].mean()), 1),
            "score_serv_barrio": round(float(grp["score_serv_barrio"].mean()), 1),
            "score_servicios": round(float(grp["score_servicios"].mean()), 1),
            "metro_dist_mediana_m": int(round(float(grp["metro_dist_m"].median()))),
            "estaciones_metro_total": cnt_metro.get(cod, 0),
            "colegios_total": cnt_col.get(cod, 0),
            "colegios_regulares_total": cnt_col_reg.get(cod, 0),
            "colegios_evaluados_total": cnt_col_eval.get(cod, 0),
            "colegios_alto_total": cnt_col_alto.get(cod, 0),
            "colegios_excelencia_total": cnt_col_exc.get(cod, 0),
            "colegios_paes_prom": round(float(np.mean(com_paes_lists[cod])), 1) if com_paes_lists.get(cod) else None,
            "colegios_sned_prom": round(float(np.mean(com_sned_lists[cod])), 1) if com_sned_lists.get(cod) else None,
            "jardines_total": cnt_jard.get(cod, 0),
            "salas_cuna_total": cnt_sc.get(cod, 0),
            "salud_total": cnt_salud.get(cod, 0),
            "supermercados_total": cnt_sup.get(cod, 0),
            "farmacias_total": cnt_far.get(cod, 0),
            "parques_total": cnt_pk.get(cod, 0),
            "hex_count": int(len(grp)),
            "venta_uf_m2_depto": p_base["venta_uf_m2_depto"],
            "venta_uf_m2_casa": p_base["venta_uf_m2_casa"],
            "arriendo_clp_m2_depto": p_base["arriendo_clp_m2_depto"],
            "arriendo_clp_m2_casa": p_base["arriendo_clp_m2_casa"],
            "sii_vut_mediana_uf_m2": round(float(grp["sii_vut_uf_m2"].median()), 1),
            "sii_ah_count": int(grp["sii_ah_codigo"].nunique()),
            "sii_plusvalia_suelo_pct": comuna_plusvalia_map.get(cod, global_plusvalia_pct),
            "cap_rate_bruto_depto_pct": cap_c_d,
            "cap_rate_bruto_casa_pct": cap_c_c,
            "aire_mp25_anual": mp25_c,
            "alerta_aire": al_aire_c,
            "es_precio_referencial": True,
        }
        out_comunas.append({
            "type": "Feature",
            "geometry": f["geometry"],
            "properties": props,
        })

    def write_json(name: str, obj: dict) -> int:
        path = OUT_DIR / name
        text = json.dumps(obj, ensure_ascii=False, separators=(",", ":"))
        path.write_text(text, encoding="utf-8")
        size = path.stat().st_size
        print(f"  [OUT] {name}: {size / 1024:.1f} KB")
        return size

    commute_graph_obj = {
        "meta": {
            "generated_at": datetime.now(timezone.utc).isoformat(),
            "auto_nodes": len(auto_graph["nodes"]),
            "tp_nodes": len(tp_graph["nodes"]),
            "walk_speed_mps": 1.25,
        },
        "auto": auto_graph,
        "tp": tp_graph,
    }

    print("\nExportando GeoJSON y grafo de traslados optimizados...")
    sizes = {
        "comunas_gran_santiago.geojson": write_json(
            "comunas_gran_santiago.geojson", {"type": "FeatureCollection", "features": out_comunas}
        ),
        "hexagons_gran_santiago.geojson": write_json(
            "hexagons_gran_santiago.geojson", {"type": "FeatureCollection", "features": hex_features}
        ),
        "pois_metro.geojson": write_json("pois_metro.geojson", to_feature_collection(metro)),
        "pois_transporte_extra.geojson": write_json(
            "pois_transporte_extra.geojson", to_feature_collection(tren_nos + futuro_estaciones)
        ),
        "pois_ciclovias.geojson": write_json("pois_ciclovias.geojson", ciclovias_fc),
        "pois_salud.geojson": write_json("pois_salud.geojson", to_feature_collection(salud)),
        "pois_educacion.geojson": write_json("pois_educacion.geojson", to_feature_collection(colegios)),
        "pois_parvularia.geojson": write_json("pois_parvularia.geojson", to_feature_collection(parvularia)),
        "pois_servicios.geojson": write_json(
            "pois_servicios.geojson", to_feature_collection(supermercados + farmacias + parques_pois)
        ),
        "commute_graph.json": write_json("commute_graph.json", commute_graph_obj),
    }

    metadata = {
        "generated_at_utc": datetime.now(timezone.utc).isoformat(),
        "region": "Gran Santiago (37 comunas)",
        "version": "v2",
        "hex_radius_m": HEX_RADIUS_M,
        "counts": {
            "comunas": len(out_comunas),
            "hexagons": len(hex_features),
            "metro": len(metro),
            "metro_combinaciones": len(metro_comb),
            "tren_efe_nos": len(tren_nos),
            "transporte_futuro": len(futuro_estaciones),
            "ciclovias_tramos": len(ciclovias_fc["features"]),
            "ciclovias_km": round(bici_total_km, 1),
            "salud": len(salud),
            "educacion": len(colegios),
            "colegios_regulares": calidad_calib["colegios_regulares"],
            "colegios_evaluados": calidad_calib["colegios_evaluados"],
            "colegios_alto_rendimiento": calidad_calib["colegios_alto_rendimiento"],
            "colegios_excelencia_sned": calidad_calib["colegios_excelencia_sned"],
            "jardines_infantiles": len(parvularia),
            "salas_cuna": len(salas_cuna),
            "supermercados": len(supermercados),
            "farmacias": len(farmacias),
            "parques": len(parques_pois),
            "ferias_libres": vida_counts["ferias"],
            "comercios_barrio": vida_counts["comercios"],
            "deporte_cultura": vida_counts["deporte_cultura"],
            "estaciones_sinca": len(sinca_stations),
            "paraderos_bus_indexados": int(len(bus_xy)),
            "cuadrantes_rm": n_cuadrantes_rm,
            "sii_ah_unicas": sii_ah_unicas,
            "sii_hex_directos": int(sii_counts.get("directo", 0)),
            "sii_hex_comerciales": int(sii_counts.get("comercial_acotado", 0)),
            "sii_hex_interpolados": int(sii_counts.get("interpolado", 0)),
        },
        "file_sizes_bytes": sizes,
        "cead_periodo": cead_period,
        "enusc_periodo": enusc_period,
        "stop_periodo": stop_periodo,
        "paes_periodo": "2026",
        "sned_periodo": "2026-2027",
        "sii_periodo": "Reavalúo No Agrícola 2026",
        "calidad_escolar_calibracion": {
            "n_calibracion": calidad_calib["n_calibracion"],
            "r": calidad_calib["r"],
            "rmse_paes": calidad_calib["rmse_paes"],
            "slope": calidad_calib["slope"],
            "intercept": calidad_calib["intercept"],
        },
        "precios_referencia": prices_raw["metadata"],
        "fuentes": {
            "limites_comunales": "caracena/chile-geojson (base BCN / IDE Chile)",
            "mascara_poblada": "Filtro de hexágonos habitados (SII H/X + malla vial residencial OSM + equipamiento urbano, excluyendo aeropuerto SCL y zonas rurales/cordillera)",
            "seguridad_enusc": f"INE — ENUSC {enusc_period} Estimación de Áreas Pequeñas (SAE), % hogares victimizados por delitos violentos",
            "seguridad_cead": f"CEAD Subsecretaría de Prevención del Delito ({cead_period}) vía bastianolea/delincuencia_chile (delitos violentos graves, portonazos y robo en vivienda) + proyecciones INE",
            "seguridad_stop": f"Carabineros de Chile — S.T.O.P. ({stop_periodo}), hexágonos oficiales de 600 m (z-score intra-comunal sobre hexágonos habitados)",
            "plan_cuadrante": "Geoportal IDE Chile — Plan Cuadrante de Carabineros RM (325 cuadrantes oficiales)",
            "salud": "DEIS / MINSAL — Establecimientos de Salud Vigentes filtrados (sin dentales, laboratorios, diálisis, Gendarmería, FF.AA. ni virtuales) y separados en Público (FONASA) / Privado",
            "educacion": "MINEDUC — Directorio Oficial de Establecimientos Educacionales 2026",
            "calidad_escolar": "MINEDUC Datos Abiertos — PAES 2026 + SNED 2026-2027 (EFECTIVR calibrado a escala PAES)",
            "parvularia": "Geoportal IDE Chile (MINEDUC/JUNJI/Integra) + Resumen Parvularia 2025 + Pre-K/K en colegios MINEDUC (ENS=10) + jardines particulares OSM",
            "transporte_metro_efe": "OpenStreetMap (Metro L1–L6 con 17 combinaciones, excl. EFE) + GTFS DTPM (EFE Tren Nos 10 est.)",
            "transporte_gtfs_dtpm": "DTPM GTFS oficial (frequencies.txt, service_id='L', punta mañana 07:30–08:30) — frecuencias de buses Red y grafo TP",
            "transporte_futuro": "OpenStreetMap / cartera pública — Metro L7 (+ext.), Ext. L6, L8, L9, EFE Tren Melipilla y EFE Tren Batuco (70 est. en Gran Santiago)",
            "red_vial_y_ciclovias": "OpenStreetMap (Overpass API) — Grafo vial mayor (autopistas, enlaces, semáforos, ruido vial) y red de ciclovías",
            "parques_y_vida_barrio": "OpenStreetMap (Overpass API) — Polígonos reales de parques (pertenencia 0 m y distancia al borde), supermercados, farmacias, ferias libres, comercio de barrio y deporte/cultura",
            "ambiente": "MMA SINCA (MP2,5 anual IDW), modelo de ruido vial/cono aéreo SCL y traza referencial Falla San Ramón (600 m)",
            "precios_suelo_sii": "SII MapasUI Áreas Homogéneas Reavalúo No Agrícola 2026 (ajuste empírico 2022→2026 en fallback, VUT suelo, Cat./Dens. consistente y plusvalía suelo 2022→2026)",
        },
        "formulas_scores": {
            "score_seguridad": "Comuna: 45% score_seg_enusc + 25% score_seg_cead_violento + 30% score_seg_cead_propiedad (portonazos + robo vivienda). Micro: ancla comunal + modulación STOP intra-comunal acotada ±15 pts (solo hexágonos habitados), rango [5, 98]",
            "score_transporte": "42% score_trans_metro_tren (Metro L1-L6 + Tren Nos) + 23% score_trans_bus (GTFS DTPM punta 07:30-08:30) + 18% score_trans_auto (grafo vial OSM punta 4 polos + autopista + taco) + 10% score_trans_bici (dist y km ciclovías 1 km) + 7% score_trans_futuro (L7/L8/L9/Melitrén/Batuco)",
            "score_calidad_colegios": "PAES 2026 + SNED 2026-2027 (EFECTIVR calibrado linealmente a escala PAES, [440, 860] -> [5, 100]); por hexágono en 2 km (o 3 más cercanos): 55% top-3 calidad + 45% promedio ponderado por distancia",
            "score_educacion": "60% score_calidad_colegios + 15% score_acceso_colegios + 15% score_edu_jardines (incl. Pre-K/K y OSM) + 10% score_edu_salas_cuna",
            "score_salud": "65% score_salud_primaria + 35% score_salud_urgencia (con variantes separadas Público/FONASA y Privado/Clínicas)",
            "score_servicios": "35% score_serv_parques (borde real, 0 m si solapa + ha verdes 1 km) + 30% score_serv_super + 20% score_serv_farma + 15% score_serv_barrio (ferias, comercio barrio, deporte/cultura en 800 m)",
            "factor_micro_precio_depto": "SII Reavalúo 2026 (H/X directo, C acotado a 1.15*P90 H/X, IDW 3 vecinos, fallback 2022 ajustado por ratio empírico 2026/2022); exp(0.28*ln(VUT/gmean) + 0.08*Y_tilde + 0.025*z_acc_dep), acotado [0.75, 1.32], media 1.00 por comuna",
            "factor_micro_precio_casa": "SII Reavalúo 2026; exp(0.42*ln(VUT/gmean) + 0.22*Y_tilde - 0.12*Z_tilde + 0.025*z_acc_cas), acotado [0.65, 1.48], media 1.00 por comuna",
        },
    }
    (OUT_DIR / "metadata.json").write_text(json.dumps(metadata, indent=2, ensure_ascii=False), encoding="utf-8")
    print(f"  [OUT] metadata.json")


if __name__ == "__main__":
    main()
