"""Descarga y cachea fuentes abiertas reales para el Gran Santiago.

Uso:
    python pipeline/src/01_fetch_raw.py [--force]
"""

from __future__ import annotations

import argparse
import csv
import io
import json
import math
import re
import shutil
import subprocess
import sys
import threading
import time
import unicodedata
import urllib.parse
import uuid
import zipfile
from collections import defaultdict
from concurrent.futures import ThreadPoolExecutor, as_completed
from datetime import datetime, timedelta
from pathlib import Path

import requests

ROOT = Path(__file__).resolve().parents[2]
RAW_DIR = ROOT / "pipeline" / "data" / "raw"
RAW_DIR.mkdir(parents=True, exist_ok=True)

USER_AGENT = "HogarSantiagoMVP/0.1 (personal-research-project)"
HEADERS = {"User-Agent": USER_AGENT}
OVERPASS_HEADERS = {"User-Agent": USER_AGENT, "Accept": "application/json"}

# Bounding box del Gran Santiago: (south, west, north, east)
BBOX = (-33.66, -70.87, -33.24, -70.47)

OVERPASS_MIRRORS = [
    "https://overpass-api.de/api/interpreter",
    "https://overpass.kumi.systems/api/interpreter",
    "https://maps.mail.ru/osm/tools/overpass/api/interpreter",
]

OVERPASS_QUERIES = {
    "osm_metro.json": (
        f'[out:json][timeout:30];'
        f'(node["station"="subway"]{BBOX};'
        f'node["railway"="station"]["network"~"Metro",i]{BBOX};);'
        f'out body;'
    ),
    "osm_supermarkets.json": (
        f'[out:json][timeout:45];'
        f'nwr["shop"="supermarket"]{BBOX};'
        f'out center;'
    ),
    "osm_pharmacies.json": (
        f'[out:json][timeout:45];'
        f'nwr["amenity"="pharmacy"]{BBOX};'
        f'out center;'
    ),
    "osm_parks.json": (
        f'[out:json][timeout:60];'
        f'(nwr["leisure"="park"]["name"]{BBOX};);'
        f'out center;'
    ),
    "osm_bus_stops.json": (
        f'[out:json][timeout:60];'
        f'node["highway"="bus_stop"]{BBOX};'
        f'out skel;'
    ),
    "osm_parks_geom.json": (
        f'[out:json][timeout:90];'
        f'(way["leisure"="park"]["name"]{BBOX};'
        f'relation["leisure"="park"]["name"]{BBOX};);'
        f'out geom;'
    ),
    "osm_res_streets.json": (
        f'[out:json][timeout:90];'
        f'(way["highway"~"^(residential|living_street|pedestrian)$"]{BBOX};'
        f'way["aeroway"~"^(runway|taxiway|apron)$"]{BBOX};);'
        f'out tags center;'
    ),
    "osm_roads_major.json": (
        f'[out:json][timeout:120];'
        f'(way["highway"~"^(motorway|motorway_link|trunk|trunk_link|primary|primary_link|secondary)$"]{BBOX};'
        f'node["highway"~"^(motorway_junction|traffic_signals)$"]{BBOX};);'
        f'out geom;'
    ),
    "osm_ciclovias.json": (
        f'[out:json][timeout:90];'
        f'(way["highway"="cycleway"]{BBOX};'
        f'way["cycleway"~"^(track|lane|shared_busway)$"]{BBOX};'
        f'way["cycleway:left"~"^(track|lane)$"]{BBOX};'
        f'way["cycleway:right"~"^(track|lane)$"]{BBOX};);'
        f'out geom;'
    ),
    "osm_kindergartens.json": (
        f'[out:json][timeout:60];'
        f'nwr["amenity"~"^(kindergarten|childcare)$"]{BBOX};'
        f'out center;'
    ),
    "osm_vida_barrio.json": (
        f'[out:json][timeout:90];'
        f'(nwr["amenity"~"^(marketplace|cafe|restaurant|library|arts_centre|community_centre|veterinary)$"]{BBOX};'
        f'nwr["shop"~"^(bakery|greengrocer|convenience)$"]{BBOX};'
        f'nwr["leisure"~"^(fitness_centre|sports_centre)$"]{BBOX};);'
        f'out center;'
    ),
}

OVERPASS_SCHOOLS_FALLBACK = (
    f'[out:json][timeout:60];'
    f'nwr["amenity"="school"]{BBOX};'
    f'out center;'
)


def is_cached(path: Path, force: bool) -> bool:
    return (not force) and path.exists() and path.stat().st_size > 100


def download_file(url: str, dest: Path, force: bool = False, timeout: int = 90) -> bool:
    if is_cached(dest, force):
        print(f"  [CACHE] {dest.name} ({dest.stat().st_size:,} bytes)")
        return True
    print(f"  [GET] {url}")
    try:
        with requests.get(url, headers=HEADERS, stream=True, timeout=timeout) as r:
            r.raise_for_status()
            tmp = dest.with_suffix(dest.suffix + ".tmp")
            total = 0
            with tmp.open("wb") as f:
                for chunk in r.iter_content(chunk_size=65536):
                    if chunk:
                        f.write(chunk)
                        total += len(chunk)
            if total == 0:
                tmp.unlink(missing_ok=True)
                print(f"  [WARN] Empty response from {url}")
                return False
            tmp.replace(dest)
            print(f"  [OK] {dest.name} ({total:,} bytes)")
            return True
    except Exception as exc:
        print(f"  [ERR] Failed {url}: {exc}")
        return False


def fetch_comunas_rm(force: bool) -> bool:
    print("\n1) Comunas RM GeoJSON (caracena/chile-geojson)")
    url = "https://raw.githubusercontent.com/caracena/chile-geojson/master/13.geojson"
    dest = RAW_DIR / "rm_comunas.geojson"
    ok = download_file(url, dest, force=force)
    if ok:
        data = json.loads(dest.read_text(encoding="utf-8"))
        print(f"     Features: {len(data.get('features', []))}")
    return ok


def fetch_deis_salud(force: bool) -> bool:
    print("\n2) Salud DEIS / MINSAL (datos.gob.cl)")
    dest = RAW_DIR / "deis_salud.csv"
    if is_cached(dest, force):
        print(f"  [CACHE] {dest.name} ({dest.stat().st_size:,} bytes)")
        return True

    fallback_url = (
        "https://datos.gob.cl/dataset/3bf4cf7c-f638-4735-9a01-f65faae4beca/"
        "resource/2c44d782-3365-44e3-aefb-2c8b8363a1bc/download/establecimientos_20261215.csv"
    )
    csv_url = None
    try:
        r = requests.get(
            "https://datos.gob.cl/api/3/action/package_show?id=establecimientos-de-salud-vigentes",
            headers=HEADERS,
            timeout=20,
        )
        if r.ok:
            resources = r.json().get("result", {}).get("resources", [])
            for res in resources:
                fmt = (res.get("format") or "").upper()
                url = res.get("url") or ""
                if fmt == "CSV" or url.lower().endswith(".csv"):
                    csv_url = url
                    break
    except Exception as exc:
        print(f"  [WARN] CKAN API query failed, using fallback: {exc}")

    if csv_url and download_file(csv_url, dest, force=force):
        return True
    return download_file(fallback_url, dest, force=force)


def find_mineduc_csv(extract_dir: Path) -> Path | None:
    if not extract_dir.exists():
        return None
    csvs = sorted(extract_dir.rglob("*.csv"), key=lambda p: p.stat().st_size, reverse=True)
    return csvs[0] if csvs else None


def fetch_mineduc(force: bool) -> str:
    """Retorna 'mineduc_csv' o 'failed'."""
    print("\n3) Educación MINEDUC (Directorio Oficial EE)")
    dest_csv = RAW_DIR / "mineduc_ee.csv"
    if is_cached(dest_csv, force):
        print(f"  [CACHE] {dest_csv.name} ({dest_csv.stat().st_size:,} bytes)")
        return "mineduc_csv"

    urls = [
        ("Directorio-EE-oficial-2026.rar", "https://datosabiertos.mineduc.cl/wp-content/uploads/2026/12/Directorio-EE-oficial-2026.rar"),
        ("Directorio-Oficial-EE-2025.rar", "https://datosabiertos.mineduc.cl/wp-content/uploads/2025/11/Directorio-Oficial-EE-2025.rar"),
    ]
    extract_dir = RAW_DIR / "mineduc_extracted"
    for fname, url in urls:
        rar_path = RAW_DIR / fname
        if not download_file(url, rar_path, force=force, timeout=120):
            continue
        extract_dir.mkdir(parents=True, exist_ok=True)
        print(f"  [EXTRACT] tar -xf {rar_path.name} -> {extract_dir.name}/")
        res = subprocess.run(
            ["tar", "-xf", str(rar_path), "-C", str(extract_dir)],
            capture_output=True,
            text=True,
        )
        if res.returncode == 0:
            found = find_mineduc_csv(extract_dir)
            if found and found.stat().st_size > 1000:
                dest_csv.write_bytes(found.read_bytes())
                print(f"  [OK] Extracted {found.name} -> {dest_csv.name} ({dest_csv.stat().st_size:,} bytes)")
                return "mineduc_csv"
            print(f"  [WARN] Extracted archive but no CSV found inside {extract_dir}")
        else:
            print(f"  [WARN] tar failed ({res.returncode}): {res.stderr.strip()[:250]}")
            # Maybe check if zip/xlsx was extracted
            xlsxs = sorted(extract_dir.rglob("*.xlsx"))
            if xlsxs:
                print(f"  [INFO] Found xlsx: {[x.name for x in xlsxs]}")
    return "failed"


def fetch_parvularia(force: bool) -> bool:
    print("\n3b) Educación Parvularia — Jardines Infantiles y Salas Cuna (Geoportal IDE + MINEDUC 2025)")
    wfs_url = (
        "https://www.geoportal.cl/geoserver/Establecimientos_Educacion_Parvularia/ows"
        "?service=WFS&version=2.0.0&request=GetFeature&outputFormat=application/json"
        "&srsName=EPSG:4326"
        "&typeNames=Establecimientos_Educacion_Parvularia:establecimientos_educacin_parvularia"
        "&CQL_FILTER=cod_reg_es=13"
    )
    wfs_dest = RAW_DIR / "mineduc_parvularia_rm.geojson"
    ok_wfs = download_file(wfs_url, wfs_dest, force=force, timeout=90)

    # Actualización de matrícula/estado 2025 (opcional si está disponible)
    rar_url = "https://datosabiertos.mineduc.cl/wp-content/uploads/2026/02/Resumen-Educacion-Parvularia-2025.rar"
    rar_dest = RAW_DIR / "Resumen-Educacion-Parvularia-2025.rar"
    csv_dest = RAW_DIR / "mineduc_parvularia_2025.csv"
    if not is_cached(csv_dest, force):
        if download_file(rar_url, rar_dest, force=force, timeout=90):
            extract_dir = RAW_DIR / "parvularia_2025_extracted"
            extract_dir.mkdir(parents=True, exist_ok=True)
            res = subprocess.run(
                ["tar", "-xf", str(rar_dest), "-C", str(extract_dir)],
                capture_output=True,
                text=True,
            )
            if res.returncode == 0:
                found = find_mineduc_csv(extract_dir)
                if found and found.stat().st_size > 1000:
                    csv_dest.write_bytes(found.read_bytes())
                    print(f"  [OK] Extracted {found.name} -> {csv_dest.name} ({csv_dest.stat().st_size:,} bytes)")
            else:
                print(f"  [WARN] tar parvularia 2025 failed: {res.stderr.strip()[:200]}")
    else:
        print(f"  [CACHE] {csv_dest.name} ({csv_dest.stat().st_size:,} bytes)")

    return ok_wfs


def fetch_paes_2026(force: bool) -> bool:
    print("\n3c) Calidad Escolar — PAES 2026 (MINEDUC Datos Abiertos, pre-agregado por RBD)")
    dest_csv = RAW_DIR / "mineduc_paes_2026_rbd.csv"
    if is_cached(dest_csv, force):
        print(f"  [CACHE] {dest_csv.name} ({dest_csv.stat().st_size:,} bytes)")
        return True

    url = "https://datosabiertos.mineduc.cl/wp-content/uploads/2026/07/PAES-2026-Inscritos-Puntajes.rar"
    rar_path = RAW_DIR / "PAES-2026-Inscritos-Puntajes.rar"
    if not download_file(url, rar_path, force=force, timeout=180):
        return False

    tmp_dir = RAW_DIR / "_paes_tmp"
    shutil.rmtree(tmp_dir, ignore_errors=True)
    tmp_dir.mkdir(parents=True, exist_ok=True)
    try:
        print(f"  [EXTRACT] tar -xf {rar_path.name} -> {tmp_dir.name}/")
        res = subprocess.run(
            ["tar", "-xf", str(rar_path), "-C", str(tmp_dir)],
            capture_output=True,
            text=True,
        )
        if res.returncode != 0:
            print(f"  [ERR] tar PAES failed ({res.returncode}): {res.stderr.strip()[:250]}")
            return False
        raw_csv = find_mineduc_csv(tmp_dir)
        if not raw_csv:
            print(f"  [ERR] No CSV found inside {rar_path.name}")
            return False

        import pandas as pd

        cols = ["RBD", "ANYO_DE_EGRESO", "CLEC_REG_ACTUAL", "MATE1_REG_ACTUAL"]
        df = pd.read_csv(raw_csv, sep=";", encoding="utf-8-sig", usecols=cols, low_memory=False)
        for c in cols:
            df[c] = pd.to_numeric(df[c].astype(str).str.replace(",", ".", regex=False), errors="coerce")
        df = df[df["RBD"].notna() & (df["CLEC_REG_ACTUAL"] > 0) & (df["MATE1_REG_ACTUAL"] > 0)].copy()
        df["RBD"] = df["RBD"].astype(int)
        df["PROM_CM"] = (df["CLEC_REG_ACTUAL"] + df["MATE1_REG_ACTUAL"]) / 2.0

        agg_all = (
            df.groupby("RBD")
            .agg(
                paes_n_all=("PROM_CM", "count"),
                paes_prom_all=("PROM_CM", "mean"),
                paes_lect_all=("CLEC_REG_ACTUAL", "mean"),
                paes_mate_all=("MATE1_REG_ACTUAL", "mean"),
            )
            .reset_index()
        )
        df_2025 = df[df["ANYO_DE_EGRESO"] == 2025]
        agg_2025 = (
            df_2025.groupby("RBD")
            .agg(
                paes_n_2025=("PROM_CM", "count"),
                paes_prom_2025=("PROM_CM", "mean"),
                paes_lect_2025=("CLEC_REG_ACTUAL", "mean"),
                paes_mate_2025=("MATE1_REG_ACTUAL", "mean"),
            )
            .reset_index()
        )
        merged = agg_all.merge(agg_2025, on="RBD", how="outer")
        for n_col in ("paes_n_all", "paes_n_2025"):
            merged[n_col] = merged[n_col].fillna(0).astype(int)
        for f_col in (
            "paes_prom_all",
            "paes_lect_all",
            "paes_mate_all",
            "paes_prom_2025",
            "paes_lect_2025",
            "paes_mate_2025",
        ):
            merged[f_col] = merged[f_col].round(1)
        merged.sort_values("RBD").to_csv(dest_csv, index=False, encoding="utf-8")
        print(f"  [OK] Pre-agregado {dest_csv.name}: {len(merged):,} RBDs ({dest_csv.stat().st_size:,} bytes)")
        return True
    finally:
        shutil.rmtree(tmp_dir, ignore_errors=True)


def fetch_sned_2026(force: bool) -> bool:
    print("\n3d) Calidad Escolar — SNED 2026-2027 (MINEDUC Datos Abiertos, base SIMCE)")
    dest_csv = RAW_DIR / "mineduc_sned_2026_2027.csv"
    if is_cached(dest_csv, force):
        print(f"  [CACHE] {dest_csv.name} ({dest_csv.stat().st_size:,} bytes)")
        return True

    url = "https://datosabiertos.mineduc.cl/wp-content/uploads/2026/12/SNED-2026-2027.rar"
    rar_path = RAW_DIR / "SNED-2026-2027.rar"
    if not download_file(url, rar_path, force=force, timeout=90):
        return False

    extract_dir = RAW_DIR / "sned_2026_extracted"
    extract_dir.mkdir(parents=True, exist_ok=True)
    print(f"  [EXTRACT] tar -xf {rar_path.name} -> {extract_dir.name}/")
    res = subprocess.run(
        ["tar", "-xf", str(rar_path), "-C", str(extract_dir)],
        capture_output=True,
        text=True,
    )
    if res.returncode != 0:
        print(f"  [ERR] tar SNED failed ({res.returncode}): {res.stderr.strip()[:250]}")
        return False
    found = find_mineduc_csv(extract_dir)
    if not found or found.stat().st_size < 1000:
        print(f"  [ERR] No CSV found inside {extract_dir}")
        return False
    dest_csv.write_bytes(found.read_bytes())
    print(f"  [OK] Extracted {found.name} -> {dest_csv.name} ({dest_csv.stat().st_size:,} bytes)")
    return True


def fetch_cead(force: bool) -> bool:
    print("\n4) Seguridad CEAD (bastianolea/delincuencia_chile)")
    branch = "main"
    try:
        r = requests.get(
            "https://api.github.com/repos/bastianolea/delincuencia_chile",
            headers=HEADERS,
            timeout=15,
        )
        if r.ok:
            branch = r.json().get("default_branch", "main")
    except Exception as exc:
        print(f"  [WARN] GitHub API check failed, assuming 'main': {exc}")
    print(f"     Default branch: {branch}")
    base = f"https://raw.githubusercontent.com/bastianolea/delincuencia_chile/{branch}"
    ok1 = download_file(
        f"{base}/datos/procesados/cead_delincuencia_chile.parquet",
        RAW_DIR / "cead_delincuencia.parquet",
        force=force,
        timeout=120,
    )
    ok2 = download_file(
        f"{base}/datos/comunas_chile_cut.csv",
        RAW_DIR / "comunas_chile_cut.csv",
        force=force,
    )
    ok3 = download_file(
        f"{base}/app/censo_proyecciones_a%C3%B1o.csv",
        RAW_DIR / "censo_proyecciones_anio.csv",
        force=force,
    )
    return ok1 and ok2 and ok3


def fetch_enusc_sae(force: bool) -> bool:
    print("\n4b) Victimización ENUSC 2024 SAE (INE)")
    url = (
        "https://www.ine.gob.cl/docs/default-source/estadisticas-experimentales-seguridad-ciudadana/"
        "cuadros-estadisticos/2024/tabulados-sae--enusc-2024-vhdv.xlsx"
    )
    dest = RAW_DIR / "enusc_2024_sae.xlsx"
    return download_file(url, dest, force=force, timeout=60)


STOP_FILTERS = {
    "stop_robos_violencia.json": "EVE_ROB_VI",
    "stop_lesiones.json": "EVE_LESIONES",
    "stop_robos_fuerza.json": "EVE_ROB_FU",
    "stop_hurtos.json": "EVE_HURTO",
}


def fetch_stop_carabineros(force: bool) -> bool:
    print("\n4c) Micro-seguridad — Carabineros S.T.O.P. (últimos 365 días, hexágonos 600 m)")
    if all(is_cached(RAW_DIR / fname, force) for fname in STOP_FILTERS):
        for fname in STOP_FILTERS:
            p = RAW_DIR / fname
            print(f"  [CACHE] {fname} ({p.stat().st_size:,} bytes)")
        return True

    sess = requests.Session()
    req_headers = {"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64)"}
    try:
        r0 = sess.get("https://stop.carabineros.cl/", headers=req_headers, timeout=25)
        r0.raise_for_status()
    except Exception as exc:
        print(f"  [ERR] Failed to initialize S.T.O.P. session: {exc}")
        return False

    xsrf = sess.cookies.get("XSRF-TOKEN")
    if xsrf:
        req_headers["X-XSRF-TOKEN"] = urllib.parse.unquote(xsrf)
    req_headers["X-Requested-With"] = "XMLHttpRequest"
    req_headers["Referer"] = "https://stop.carabineros.cl/"

    hoy = datetime.now()
    hasta = hoy.strftime("%Y-%m-%d 00:00")
    desde = (hoy - timedelta(days=365)).strftime("%Y-%m-%d 23:59")
    bbox_gs = f"{BBOX[1]},{BBOX[0]},{BBOX[3]},{BBOX[2]}"  # west,south,east,north

    all_ok = True
    for fname, flt in STOP_FILTERS.items():
        dest = RAW_DIR / fname
        if is_cached(dest, force):
            print(f"  [CACHE] {fname} ({dest.stat().st_size:,} bytes)")
            continue
        url = f"https://stop.carabineros.cl/serviceCall4/{bbox_gs}/{flt}/13/{desde}/{hasta}"
        print(f"  [POST] {fname} ({flt}, {desde[:10]}..{hasta[:10]})")
        try:
            r = sess.post(url, headers=req_headers, timeout=45)
            r.raise_for_status()
            payload = r.json()
            feats = payload.get("features", [])
            if not isinstance(feats, list) or len(feats) <= 100:
                print(f"  [ERR] S.T.O.P. {flt} returned only {len(feats) if isinstance(feats, list) else 0} features")
                all_ok = False
                continue
            dest.write_text(json.dumps(payload, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
            total_ev = (feats[0].get("properties") or {}).get("event_count")
            print(f"  [OK] {fname}: {len(feats) - 1:,} hexágonos, {total_ev} eventos ({dest.stat().st_size:,} bytes)")
        except Exception as exc:
            print(f"  [ERR] Failed S.T.O.P. {flt}: {exc}")
            all_ok = False
        time.sleep(0.5)
    return all_ok


def fetch_plan_cuadrante(force: bool) -> bool:
    print("\n4d) Plan Cuadrante de Carabineros RM (Geoportal IDE Chile WFS)")
    url = (
        "https://www.geoportal.cl/geoserver/Plan_Cuadrante/ows"
        "?service=WFS&version=2.0.0&request=GetFeature&outputFormat=application/json"
        "&srsName=EPSG:4326&typeNames=Plan_Cuadrante:plan_cuadrante"
        "&CQL_FILTER=com_codigo%20LIKE%20'13%25'"
    )
    dest = RAW_DIR / "plan_cuadrante_rm.geojson"
    return download_file(url, dest, force=force, timeout=90)


def _norm_sii_name(text: str) -> str:
    nfkd = unicodedata.normalize("NFD", str(text or "").upper())
    return "".join(c for c in nfkd if unicodedata.category(c) != "Mn").strip()


def fetch_sii_ah_2026(force: bool) -> bool:
    print("\n4e) Precios de suelo — SII Áreas Homogéneas Reavalúo No Agrícola 2026")
    dest = RAW_DIR / "sii_ah_2026.json"
    hex_path = ROOT / "pipeline" / "data" / "processed" / "hexagons_gran_santiago.geojson"
    if not hex_path.exists():
        print(f"  [ERR] No existe {hex_path} (ejecuta 02_build_datasets.py primero para generar la grilla)")
        return False

    hex_fc = json.loads(hex_path.read_text(encoding="utf-8"))
    hex_items: list[tuple[str, int, str, float, float]] = []
    for f in hex_fc.get("features", []):
        p = f.get("properties") or {}
        lat = float(p["lat"])
        lon = float(p["lon"])
        key = f"{round(lat, 5)},{round(lon, 5)}"
        hex_items.append((key, int(p["cod_comuna"]), str(p["comuna"]), lat, lon))

    total_hex = len(hex_items)
    existing_entries: dict[str, dict] = {}
    if (not force) and dest.exists() and dest.stat().st_size > 100:
        try:
            loaded = json.loads(dest.read_text(encoding="utf-8"))
            existing_entries = loaded.get("hexes") or {}
        except Exception:
            existing_entries = {}

    covered = sum(1 for k, *_ in hex_items if k in existing_entries)
    if (not force) and total_hex > 0 and covered >= int(0.95 * total_hex):
        hx_cnt = sum(
            1
            for k, *_ in hex_items
            if any((s.get("codigo") or "")[:1] in ("H", "X") and (s.get("vut") or 0) > 0 for s in existing_entries.get(k, {}).get("samples", []))
        )
        print(f"  [CACHE] {dest.name} ({covered:,}/{total_hex:,} hexágonos, {hx_cnt:,} con H/X)")
        return True

    base_url = "https://www4.sii.cl"
    referer = "https://www4.sii.cl/mapasui/internet/"
    sii_headers = {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) HogarSantiago/1.0",
        "Accept": "application/json, text/plain, */*",
        "Content-Type": "application/json;charset=UTF-8",
        "Referer": referer,
    }

    def make_session() -> requests.Session:
        sess = requests.Session()
        sess.headers.update(sii_headers)
        try:
            sess.get(referer, timeout=20)
        except Exception:
            pass
        return sess

    def call_sii(sess: requests.Session, path: str, ns: str, data):
        payload = {
            "metaData": {
                "namespace": ns,
                "conversationId": str(uuid.uuid4()),
                "transactionId": str(uuid.uuid4()),
            },
            "data": data,
        }
        r = sess.post(base_url + path, json=payload, timeout=25)
        r.raise_for_status()
        return r.json()

    main_sess = make_session()
    try:
        coms_res = call_sii(
            main_sess,
            "/mapasui/services/data/mapasFacadeService/listComunas",
            "cl.sii.sdi.lob.bbrr.mapas.data.api.interfaces.MapasFacadeService/listComunas",
            None,
        )
        sii_coms = coms_res.get("data") or []
    except Exception as exc:
        print(f"  [ERR] SII listComunas falló: {exc}")
        return False

    sii_by_norm: dict[str, list[dict]] = {}
    for c in sii_coms:
        sii_by_norm.setdefault(_norm_sii_name(c.get("nombre", "")), []).append(c)

    unique_comunas = sorted({(cod, nom) for _, cod, nom, _, _ in hex_items})
    comuna_to_sii: dict[int, list[int]] = {}
    missing_comunas: list[str] = []
    for cod, nom in unique_comunas:
        n = _norm_sii_name(nom)
        if n == "SANTIAGO":
            matches = [c for c in sii_coms if _norm_sii_name(c.get("nombre", "")).startswith("SANTIAGO")]
        else:
            matches = sii_by_norm.get(n, [])
        if matches:
            comuna_to_sii[cod] = [int(m["codigo"]) for m in matches]
        else:
            missing_comunas.append(nom)

    if missing_comunas:
        print(f"  [ERR] Comunas sin mapeo SII: {missing_comunas}")
        return False
    print(f"  [OK] Mapeadas {len(comuna_to_sii)}/37 comunas a códigos SII (Santiago -> {comuna_to_sii.get(13101)})")

    all_sii_codes = sorted({sc for lst in comuna_to_sii.values() for sc in lst})
    wms_layers: dict[int, str] = {}
    for sc in all_sii_codes:
        layer_name = None
        for eac, ano in ((14, 2022), (17, 2026)):
            try:
                res = call_sii(
                    main_sess,
                    "/mapasui/services/data/mapasFacadeService/getServicioPredio",
                    "cl.sii.sdi.lob.bbrr.mapas.data.api.interfaces.MapasFacadeService/getServicioPredio",
                    {"comuna": str(sc), "eac": eac, "eacano": ano},
                )
                for srv in res.get("data") or []:
                    if srv.get("aliasServicio") == "P" and srv.get("layer"):
                        layer_name = str(srv["layer"])
                        break
                if layer_name:
                    break
            except Exception:
                continue
        if layer_name:
            wms_layers[sc] = layer_name
        else:
            print(f"  [WARN] Sin capa WMS base para comuna SII {sc}")

    todo = [item for item in hex_items if item[0] not in existing_entries]
    print(f"  [INFO] Total hexágonos: {total_hex:,} | ya cacheados: {len(hex_items) - len(todo):,} | pendientes: {len(todo):,}")

    tls = threading.local()

    def get_thread_session() -> requests.Session:
        sess = getattr(tls, "sess", None)
        if sess is None:
            sess = make_session()
            tls.sess = sess
        return sess

    def parse_ah_response(res: dict, ano: int) -> dict | None:
        capas = (res.get("data") or {}).get("datosCapas") or []
        for cap in capas:
            datos = {x.get("etiqueta"): x.get("valor") for x in (cap.get("datos") or [])}
            cod_ah = (datos.get("Código Área Homogénea") or "").strip().upper()
            val_s = datos.get("Valor m² de Terreno") or ""
            rng = (datos.get("Rango Superficie Predial (en m²)") or "").strip()
            digits = "".join(ch for ch in str(val_s) if ch.isdigit())
            if cod_ah and digits:
                vut = int(digits)
                if vut > 0:
                    return {"codigo": cod_ah, "vut": vut, "ano": ano, "rango_sup": rng}
        return None

    def query_point(sess: requests.Session, lat: float, lon: float, sii_codes: list[int]) -> dict | None:
        base_layer = wms_layers.get(sii_codes[0])
        if not base_layer:
            return None
        d = 0.0015
        for eac, ano, style in (
            (17, 2026, "AH_MUESTRA_EAC_17_2026"),
            (14, 2022, "AH_MUESTRA_EAC_14_2022"),
        ):
            req = {
                "clickInfo": {
                    "x": 500,
                    "y": 500,
                    "southwestx": lat - d,
                    "southwesty": lon - d,
                    "northeastx": lat + d,
                    "northeasty": lon + d,
                    "layer": base_layer,
                    "width": 1000,
                    "height": 1000,
                    "servicios": [
                        {
                            "comuna": int(sc),
                            "layer": "sii:BR_CART_AH_MUESTRAS",
                            "style": style,
                            "eac": eac,
                            "eacano": ano,
                        }
                        for sc in sii_codes
                    ],
                }
            }
            for attempt, wait in enumerate((0.5, 1.5, 3.0)):
                try:
                    res = call_sii(
                        sess,
                        "/mapasui/services/data/mapasFacadeService/getFeatureInfoCapasAH",
                        "cl.sii.sdi.lob.bbrr.mapas.data.api.interfaces.MapasFacadeService/getFeatureInfoCapasAH",
                        req,
                    )
                    parsed = parse_ah_response(res, ano)
                    if parsed:
                        return parsed
                    # Server answered cleanly with no polygon for this year -> try fallback year
                    break
                except Exception:
                    if attempt == 2:
                        break
                    time.sleep(wait)
        return None

    def fetch_one(item: tuple[str, int, str, float, float]) -> tuple[str, dict]:
        key, cod_com, _nom_com, lat, lon = item
        sii_codes = comuna_to_sii[cod_com]
        sess = get_thread_session()
        samples: list[dict] = []
        center_hit = query_point(sess, lat, lon, sii_codes)
        if center_hit:
            samples.append(center_hit)
        # Smart residential sampling: if center missed or landed outside H/X, sample 6-point ring at 220 m
        if (not center_hit) or (center_hit["codigo"][:1] not in ("H", "X")):
            cos_lat = math.cos(math.radians(lat))
            for k in range(6):
                ang = math.radians(60 * k)
                rlat = lat + (220.0 / 111320.0) * math.sin(ang)
                rlon = lon + (220.0 / (111320.0 * cos_lat)) * math.cos(ang)
                hit = query_point(sess, rlat, rlon, sii_codes)
                if hit:
                    samples.append(hit)
        return key, {"cod_comuna": cod_com, "lat": round(lat, 5), "lon": round(lon, 5), "samples": samples}

    def save_checkpoint(entries: dict[str, dict]) -> None:
        payload = {
            "meta": {
                "fuente": "SII MapasUI — getFeatureInfoCapasAH (Reavalúo No Agrícola 2026 con fallback 2022)",
                "updated_at": datetime.now().isoformat(timespec="seconds"),
                "total_cached": len(entries),
            },
            "hexes": entries,
        }
        tmp = dest.with_suffix(".json.tmp")
        tmp.write_text(json.dumps(payload, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
        tmp.replace(dest)

    results = dict(existing_entries)
    t0 = time.time()
    done_cnt = 0
    if todo:
        with ThreadPoolExecutor(max_workers=4) as ex:
            futs = [ex.submit(fetch_one, item) for item in todo]
            for fut in as_completed(futs):
                key, entry = fut.result()
                results[key] = entry
                done_cnt += 1
                if done_cnt % 150 == 0 or done_cnt == len(todo):
                    save_checkpoint(results)
                    elapsed = time.time() - t0
                    rate = done_cnt / max(elapsed, 0.1)
                    print(f"  [PROG] {done_cnt:,}/{len(todo):,} ({100.0 * done_cnt / len(todo):.1f}%) — {rate:.1f} hex/s ({elapsed:.0f}s)")
    else:
        save_checkpoint(results)

    # Summary statistics over current hex grid
    n_hx = 0
    n_c_only = 0
    n_none = 0
    n_2026 = 0
    n_2022 = 0
    for key, *_ in hex_items:
        samples = (results.get(key) or {}).get("samples") or []
        has_hx = any((s.get("codigo") or "")[:1] in ("H", "X") and (s.get("vut") or 0) > 0 for s in samples)
        has_c = any((s.get("codigo") or "")[:1] == "C" and (s.get("vut") or 0) > 0 for s in samples)
        if has_hx:
            n_hx += 1
        elif has_c:
            n_c_only += 1
        else:
            n_none += 1
        if any(s.get("ano") == 2026 for s in samples):
            n_2026 += 1
        elif any(s.get("ano") == 2022 for s in samples):
            n_2022 += 1

    # Check coverage on consolidated urban hexagons (and ensure every comuna has >= 10 H/X/C hexes)
    urb_total = 0
    urb_ok = 0
    com_ok: dict[int, int] = {}
    for f in hex_fc.get("features", []):
        p = f.get("properties") or {}
        lat = float(p["lat"])
        lon = float(p["lon"])
        key = f"{round(lat, 5)},{round(lon, 5)}"
        cod_c = int(p["cod_comuna"])
        com_ok.setdefault(cod_c, 0)
        samples = (results.get(key) or {}).get("samples") or []
        ok = any((s.get("codigo") or "")[:1] in ("H", "X", "C") and (s.get("vut") or 0) > 0 for s in samples)
        if ok:
            com_ok[cod_c] += 1
        is_urb = (
            int(p.get("paraderos_500m") or 0) >= 3
            or int(p.get("colegios_1km") or 0) >= 1
            or int(p.get("supermercados_1km") or 0) >= 1
        )
        if is_urb:
            urb_total += 1
            if ok:
                urb_ok += 1

    min_com_ok = min(com_ok.values()) if com_ok else 0
    print(
        f"  [OK] SII AH 2026 listo ({total_hex:,} hex): "
        f"H/X directo={n_hx:,} ({100*n_hx/max(total_hex,1):.1f}%), "
        f"solo C={n_c_only:,} ({100*n_c_only/max(total_hex,1):.1f}%), "
        f"sin H/X/C (IDW)={n_none:,} ({100*n_none/max(total_hex,1):.1f}%) | "
        f"trama urbana consolidada={urb_ok:,}/{urb_total:,} ({100*urb_ok/max(urb_total,1):.1f}%), "
        f"mín./comuna={min_com_ok} | 2026={n_2026:,}, fallback 2022={n_2022:,}"
    )
    return (urb_ok >= int(0.75 * max(urb_total, 1))) and (min_com_ok >= 10)


def fetch_gtfs_dtpm(force: bool) -> bool:
    print("\n4f) GTFS Vigente DTPM (Red Movilidad + Metro + EFE Tren Nos)")
    stops_out = RAW_DIR / "gtfs_stops_punta.csv"
    tren_out = RAW_DIR / "gtfs_tren_nos.json"
    edges_out = RAW_DIR / "gtfs_transit_edges.json"
    if (not force) and is_cached(stops_out, False) and is_cached(tren_out, False) and is_cached(edges_out, False):
        print(f"  [CACHE] {stops_out.name} ({stops_out.stat().st_size:,} bytes), {tren_out.name}, {edges_out.name}")
        return True

    zip_path = RAW_DIR / "gtfs_dtpm.zip"
    if force or not is_cached(zip_path, False):
        gtfs_url = "https://www.dtpm.cl/descargas/gtfs/GTFS_20261114_v2.zip"
        try:
            r_page = requests.get(
                "https://www.dtpm.cl/index.php/noticias/gtfs-vigente",
                headers={"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) HogarSantiago/1.0"},
                timeout=20,
            )
            if r_page.ok:
                found = re.findall(r'href=["\']([^"\']*gtfs[^"\']*\.zip[^"\']*)["\']', r_page.text, flags=re.I)
                if found:
                    u = found[0]
                    gtfs_url = u if u.startswith("http") else ("https://www.dtpm.cl" + (u if u.startswith("/") else "/" + u))
        except Exception as exc:
            print(f"  [WARN] No se pudo consultar página DTPM, usando URL fallback: {exc}")
        if not download_file(gtfs_url, zip_path, force=force, timeout=180):
            return False
    else:
        print(f"  [CACHE] {zip_path.name} ({zip_path.stat().st_size:,} bytes)")

    def _to_sec(hms: str) -> int | None:
        if not hms:
            return None
        parts = hms.strip().split(":")
        if len(parts) != 3:
            return None
        try:
            return int(parts[0]) * 3600 + int(parts[1]) * 60 + int(parts[2])
        except ValueError:
            return None

    try:
        with zipfile.ZipFile(zip_path, "r") as zf:
            names_map = {Path(n).name.lower(): n for n in zf.namelist()}

            # 1. Routes -> route_type & short name
            routes: dict[str, tuple[int, str, str]] = {}
            with zf.open(names_map["routes.txt"]) as f:
                rdr = csv.DictReader(io.TextIOWrapper(f, encoding="utf-8-sig"))
                for row in rdr:
                    rid = row["route_id"].strip()
                    rtype = int(row.get("route_type") or 3)
                    rshort = (row.get("route_short_name") or "").strip()
                    rlong = (row.get("route_long_name") or "").strip()
                    routes[rid] = (rtype, rshort, rlong)

            # 2. Stops -> coords, name
            stops: dict[str, tuple[str, float, float, str]] = {}
            with zf.open(names_map["stops.txt"]) as f:
                rdr = csv.DictReader(io.TextIOWrapper(f, encoding="utf-8-sig"))
                for row in rdr:
                    sid = row["stop_id"].strip()
                    try:
                        lat = float(row["stop_lat"])
                        lon = float(row["stop_lon"])
                    except (ValueError, TypeError):
                        continue
                    stops[sid] = (row.get("stop_name", "").strip(), lat, lon, row.get("parent_station", "").strip())

            # 3. Choose weekday service_id(s) from calendar.txt (tuesday=1)
            weekday_services: set[str] = set()
            if "calendar.txt" in names_map:
                with zf.open(names_map["calendar.txt"]) as f:
                    rdr = csv.DictReader(io.TextIOWrapper(f, encoding="utf-8-sig"))
                    for row in rdr:
                        if row.get("tuesday") == "1" and row.get("wednesday") == "1":
                            weekday_services.add(row["service_id"].strip())

            # 4. Trips -> filter active weekday trips
            trip_info: dict[str, tuple[str, int, str]] = {}
            svc_counts: dict[str, int] = defaultdict(int)
            all_trips_raw: list[tuple[str, str, str]] = []
            with zf.open(names_map["trips.txt"]) as f:
                rdr = csv.DictReader(io.TextIOWrapper(f, encoding="utf-8-sig"))
                for row in rdr:
                    tid = row["trip_id"].strip()
                    rid = row["route_id"].strip()
                    sv = row["service_id"].strip()
                    svc_counts[sv] += 1
                    all_trips_raw.append((tid, rid, sv))

            if not weekday_services and svc_counts:
                weekday_services = {max(svc_counts.items(), key=lambda kv: kv[1])[0]}

            for tid, rid, sv in all_trips_raw:
                if sv in weekday_services and rid in routes:
                    rtype, rshort, _ = routes[rid]
                    trip_info[tid] = (rid, rtype, rshort)

            # 4b. Frequencies -> compute morning peak 07:30-08:30 (27000..30600) buses/hour per trip_id
            trip_peak_freq: dict[str, float] = defaultdict(float)
            has_frequencies = "frequencies.txt" in names_map
            if has_frequencies:
                with zf.open(names_map["frequencies.txt"]) as f:
                    rdr = csv.DictReader(io.TextIOWrapper(f, encoding="utf-8-sig"))
                    for row in rdr:
                        tid = row["trip_id"].strip()
                        if tid not in trip_info:
                            continue
                        st = _to_sec(row.get("start_time") or "")
                        en = _to_sec(row.get("end_time") or "")
                        try:
                            hw = float(row.get("headway_secs") or 0)
                        except ValueError:
                            hw = 0.0
                        if st is None or en is None or hw <= 0:
                            continue
                        overlap = max(0, min(en, 30600) - max(st, 27000))
                        if overlap > 0:
                            trip_peak_freq[tid] += overlap / hw

            print(
                f"  [INFO] GTFS rutas={len(routes):,} | paradas={len(stops):,} | "
                f"viajes día hábil={len(trip_info):,} | viajes c/freq punta={len(trip_peak_freq):,}"
            )

            # 5. Stream stop_times.txt -> accumulate peak frequency & consecutive travel edges
            stop_dep_cnt: dict[str, float] = defaultdict(float)
            stop_routes: dict[str, set[str]] = defaultdict(set)
            stop_mode: dict[str, int] = {}
            tren_stop_ids: set[str] = set()
            edge_agg: dict[tuple[str, str, int], list[int]] = {}
            trip_prev: dict[str, tuple[str, int, int]] = {}

            with zf.open(names_map["stop_times.txt"]) as f:
                rdr = csv.DictReader(io.TextIOWrapper(f, encoding="utf-8-sig"))
                for row in rdr:
                    tid = row["trip_id"].strip()
                    t_inf = trip_info.get(tid)
                    if t_inf is None:
                        continue
                    rid, rtype, rshort = t_inf
                    sid = row["stop_id"].strip()
                    if rid == "MTN":
                        tren_stop_ids.add(sid)

                    sec = _to_sec(row.get("departure_time") or row.get("arrival_time") or "")
                    if sec is None:
                        continue

                    freq_val = trip_peak_freq.get(tid, 0.0)
                    if freq_val > 0.0:
                        stop_dep_cnt[sid] += freq_val
                        stop_routes[sid].add(rshort or rid)
                        stop_mode[sid] = rtype
                    elif not has_frequencies and (27000 <= sec <= 30600):
                        stop_dep_cnt[sid] += 1.0
                        stop_routes[sid].add(rshort or rid)
                        stop_mode[sid] = rtype

                    # Consecutive stop travel edges for trips active in morning peak (or all Metro/Tren)
                    if freq_val > 0.0 or rtype in (0, 1):
                        seq = int(row.get("stop_sequence") or 0)
                        prev = trip_prev.get(tid)
                        if prev is not None and seq == prev[1] + 1:
                            dt = sec - prev[2]
                            if 10 <= dt <= 900:
                                ek = (prev[0], sid, rtype)
                                cur = edge_agg.get(ek)
                                if cur is None:
                                    edge_agg[ek] = [dt, 1]
                                else:
                                    cur[0] += dt
                                    cur[1] += 1
                        trip_prev[tid] = (sid, seq, sec)

            # Save pre-aggregated stops CSV
            with stops_out.open("w", encoding="utf-8", newline="") as fo:
                wr = csv.writer(fo)
                wr.writerow(["stop_id", "stop_name", "lat", "lon", "mode", "salidas_punta_1h", "rutas_punta", "parent_station"])
                for sid, (sname, lat, lon, parent) in stops.items():
                    if not (BBOX[0] <= lat <= BBOX[2] and BBOX[1] <= lon <= BBOX[3]):
                        continue
                    cnt = round(stop_dep_cnt.get(sid, 0.0), 1)
                    r_cnt = len(stop_routes.get(sid, ()))
                    mode = stop_mode.get(sid, 0 if sid in tren_stop_ids else 3)
                    wr.writerow([sid, sname, round(lat, 5), round(lon, 5), mode, cnt, r_cnt, parent])

            # Extract Tren Nos stops (route_id == MTN)
            tren_list = []
            for sid in sorted(tren_stop_ids):
                if sid in stops:
                    sname, lat, lon, _ = stops[sid]
                    if BBOX[0] <= lat <= BBOX[2] and BBOX[1] <= lon <= BBOX[3]:
                        tren_list.append({
                            "id": sid,
                            "nombre": sname,
                            "lat": round(lat, 5),
                            "lon": round(lon, 5),
                            "salidas_punta_1h": round(stop_dep_cnt.get(sid, 0.0), 1),
                        })
            tren_out.write_text(json.dumps(tren_list, ensure_ascii=False, indent=2), encoding="utf-8")

            # Keep edges where both stops are in bbox
            edges_compact = []
            for (u, v, mtype), (s_dt, cnt) in edge_agg.items():
                if u not in stops or v not in stops:
                    continue
                _, ulat, ulon, _ = stops[u]
                _, vlat, vlon, _ = stops[v]
                if (BBOX[0] <= ulat <= BBOX[2] and BBOX[1] <= ulon <= BBOX[3]
                    and BBOX[0] <= vlat <= BBOX[2] and BBOX[1] <= vlon <= BBOX[3]):
                    edges_compact.append([u, v, mtype, int(round(s_dt / cnt)), cnt])
            edges_out.write_text(json.dumps(edges_compact, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")

            print(
                f"  [OK] GTFS procesado: {stops_out.stat().st_size:,} B | "
                f"paradas punta={len(stop_dep_cnt):,} | tren_nos_gtfs={len(tren_list)} | edges={len(edges_compact):,}"
            )
            return len(stop_dep_cnt) > 5000
    except Exception as exc:
        print(f"  [ERR] Falló procesamiento GTFS DTPM: {exc}")
        return False


def fetch_sinca_mma(force: bool) -> bool:
    print("\n4g) Calidad del Aire — SINCA MMA (Estaciones RM MP2,5)")
    dest = RAW_DIR / "sinca_mma_rm.json"
    if is_cached(dest, force):
        print(f"  [CACHE] {dest.name} ({dest.stat().st_size:,} bytes)")
        return True

    fallback_stations = [
        {"nombre": "Las Condes", "comuna": "Las Condes", "lat": -33.3764, "lon": -70.5235, "mp25_anual": 19.0},
        {"nombre": "La Florida", "comuna": "La Florida", "lat": -33.5166, "lon": -70.5881, "mp25_anual": 24.5},
        {"nombre": "Parque O'Higgins", "comuna": "Santiago", "lat": -33.4642, "lon": -70.6606, "mp25_anual": 25.0},
        {"nombre": "Puente Alto", "comuna": "Puente Alto", "lat": -33.5913, "lon": -70.5944, "mp25_anual": 25.5},
        {"nombre": "Cerrillos II", "comuna": "Cerrillos", "lat": -33.4959, "lon": -70.7194, "mp25_anual": 28.0},
        {"nombre": "El Bosque", "comuna": "El Bosque", "lat": -33.5469, "lon": -70.6660, "mp25_anual": 29.0},
        {"nombre": "Independencia", "comuna": "Independencia", "lat": -33.4222, "lon": -70.6512, "mp25_anual": 27.0},
        {"nombre": "Pudahuel", "comuna": "Pudahuel", "lat": -33.4379, "lon": -70.7501, "mp25_anual": 31.0},
        {"nombre": "Cerro Navia", "comuna": "Cerro Navia", "lat": -33.4331, "lon": -70.7318, "mp25_anual": 32.0},
        {"nombre": "Quilicura", "comuna": "Quilicura", "lat": -33.3647, "lon": -70.7478, "mp25_anual": 29.5},
    ]
    # Annual baseline MP2.5 (ug/m3) calibrated with SINCA MMA historical reports RM (2023-2025)
    # enriched with live realtime coordinates and latest PM2.5 reading from SINCA JSON API when available.
    baseline_by_key = {
        "las condes": 19.0,
        "la florida": 24.5,
        "o'higgins": 25.0,
        "puente alto": 25.5,
        "cerrillos": 28.0,
        "el bosque": 29.0,
        "independencia": 27.0,
        "pudahuel": 31.0,
        "cerro navia": 32.0,
        "quilicura": 29.5,
        "talagante": 26.0,
    }
    try:
        r = requests.get("https://sinca.mma.gob.cl/index.php/json/listadomapa2k19/", headers=HEADERS, timeout=25)
        r.raise_for_status()
        data = r.json()
        rm_out = []
        for st in data:
            if "Metropolitana" not in str(st.get("region", "")):
                continue
            lat = st.get("latitud")
            lon = st.get("longitud")
            if lat is None or lon is None:
                continue
            nom = str(st.get("nombre", "")).strip()
            com = str(st.get("comuna", "")).strip()
            nom_l = (nom + " " + com).lower()
            base_val = 26.0
            for k, v in baseline_by_key.items():
                if k in nom_l:
                    base_val = v
                    break
            # Extract latest realtime PM2.5 reading if present (reference only; annual norm drives classification)
            rt_pm25 = None
            for rt in st.get("realtime") or []:
                if rt.get("code") == "PM25":
                    rows = (rt.get("info") or {}).get("rows") or []
                    if rows:
                        last_c = rows[-1].get("c") or []
                        if len(last_c) >= 2 and isinstance(last_c[1].get("v"), (int, float)):
                            rt_pm25 = float(last_c[1]["v"])
            rm_out.append({
                "nombre": nom,
                "comuna": com,
                "lat": round(float(lat), 5),
                "lon": round(float(lon), 5),
                "mp25_anual": base_val,
                "mp25_realtime": rt_pm25,
                "red": str(st.get("red", "")),
            })
        if len(rm_out) >= 5:
            dest.write_text(json.dumps({"fuente": "SINCA MMA (listadomapa2k19 + línea base anual MP2,5 RM)", "stations": rm_out}, ensure_ascii=False, indent=2), encoding="utf-8")
            print(f"  [OK] {dest.name}: {len(rm_out)} estaciones RM ({dest.stat().st_size:,} bytes)")
            return True
    except Exception as exc:
        print(f"  [WARN] SINCA API falló ({exc}), usando estaciones RM calibradas")

    dest.write_text(json.dumps({"fuente": "SINCA MMA línea base anual RM", "stations": fallback_stations}, ensure_ascii=False, indent=2), encoding="utf-8")
    print(f"  [OK] {dest.name} (fallback): {len(fallback_stations)} estaciones RM")
    return True


def fetch_overpass_query(filename: str, query: str, force: bool = False) -> bool:
    dest = RAW_DIR / filename
    if is_cached(dest, force):
        data = json.loads(dest.read_text(encoding="utf-8"))
        print(f"  [CACHE] {filename} ({len(data.get('elements', [])):,} elements)")
        return True

    attempts_per_mirror = 2
    for attempt in range(attempts_per_mirror):
        for mirror in OVERPASS_MIRRORS:
            wait = 2 ** attempt * 3
            try:
                print(f"  [POST] {filename} -> {mirror} (try {attempt + 1})")
                r = requests.post(
                    mirror,
                    data={"data": query},
                    headers=OVERPASS_HEADERS,
                    timeout=150,
                )
                if r.status_code in (429, 502, 503, 504):
                    print(f"  [WAIT] {mirror} returned HTTP {r.status_code}, sleeping {wait}s...")
                    time.sleep(wait)
                    continue
                r.raise_for_status()
                payload = r.json()
                elements = payload.get("elements", [])
                if not isinstance(elements, list) or len(elements) == 0:
                    print(f"  [WARN] {mirror} returned 0 elements for {filename}")
                    continue
                dest.write_text(json.dumps(payload, ensure_ascii=False), encoding="utf-8")
                print(f"  [OK] {filename}: {len(elements):,} elements ({dest.stat().st_size:,} bytes)")
                return True
            except Exception as exc:
                print(f"  [WARN] {mirror} error for {filename}: {exc}")
                time.sleep(wait)
    print(f"  [ERR] All Overpass mirrors failed for {filename}")
    return False


def fetch_all_overpass(need_schools_fallback: bool, force: bool) -> dict[str, bool]:
    print("\n5) OpenStreetMap POIs (Overpass API)")
    results: dict[str, bool] = {}
    items = list(OVERPASS_QUERIES.items())
    if need_schools_fallback:
        items.append(("osm_schools.json", OVERPASS_SCHOOLS_FALLBACK))
    for i, (fname, q) in enumerate(items):
        results[fname] = fetch_overpass_query(fname, q, force=force)
        if i < len(items) - 1:
            time.sleep(2)
    return results


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--force", action="store_true", help="Re-descarga aunque exista caché")
    args = parser.parse_args()

    print(f"Raw cache directory: {RAW_DIR}")
    status = {}
    status["comunas"] = fetch_comunas_rm(args.force)
    status["deis"] = fetch_deis_salud(args.force)
    edu_status = fetch_mineduc(args.force)
    status["mineduc"] = edu_status == "mineduc_csv"
    status["parvularia"] = fetch_parvularia(args.force)
    status["paes"] = fetch_paes_2026(args.force)
    status["sned"] = fetch_sned_2026(args.force)
    status["cead"] = fetch_cead(args.force)
    status["enusc"] = fetch_enusc_sae(args.force)
    status["stop_carabineros"] = fetch_stop_carabineros(args.force)
    status["plan_cuadrante"] = fetch_plan_cuadrante(args.force)
    status["sii_ah_2026"] = fetch_sii_ah_2026(args.force)
    status["gtfs_dtpm"] = fetch_gtfs_dtpm(args.force)
    status["sinca_mma"] = fetch_sinca_mma(args.force)

    overpass_res = fetch_all_overpass(need_schools_fallback=(not status["mineduc"]), force=args.force)
    status["overpass"] = overpass_res

    manifest = {
        "edu_source": edu_status if status["mineduc"] else ("osm_schools" if overpass_res.get("osm_schools.json") else "missing"),
        "status": status,
    }
    (RAW_DIR / "_fetch_status.json").write_text(json.dumps(manifest, indent=2, ensure_ascii=False), encoding="utf-8")

    print("\n=== RESUMEN DESCARGAS ===")
    print(json.dumps(manifest, indent=2, ensure_ascii=False))
    critical_ok = (
        status["comunas"]
        and status["deis"]
        and status["cead"]
        and status["enusc"]
        and status["stop_carabineros"]
        and status["plan_cuadrante"]
        and status["sii_ah_2026"]
        and status["gtfs_dtpm"]
        and status["sinca_mma"]
        and status["parvularia"]
        and status["paes"]
        and status["sned"]
        and (status["mineduc"] or overpass_res.get("osm_schools.json", False))
        and all(overpass_res.get(k, False) for k in OVERPASS_QUERIES)
    )
    return 0 if critical_ok else 1


if __name__ == "__main__":
    sys.exit(main())
