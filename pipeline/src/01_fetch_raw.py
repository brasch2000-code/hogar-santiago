"""Descarga y cachea fuentes abiertas reales para el Gran Santiago.

Uso:
    python pipeline/src/01_fetch_raw.py [--force]
"""

from __future__ import annotations

import argparse
import json
import shutil
import subprocess
import sys
import time
import urllib.parse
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
                    timeout=90,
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
        and status["parvularia"]
        and status["paes"]
        and status["sned"]
        and (status["mineduc"] or overpass_res.get("osm_schools.json", False))
        and all(overpass_res.get(k, False) for k in OVERPASS_QUERIES)
    )
    return 0 if critical_ok else 1


if __name__ == "__main__":
    sys.exit(main())
