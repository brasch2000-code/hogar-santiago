"""Módulo auxiliar v2 para Hogar Santiago:
  - Máscara poblacional (calles residenciales + exclusión aeropuertos)
  - Parques por polígonos reales (pertenencia y distancia al borde + ha)
  - Jardines particulares OSM + vida de barrio (2C.3)
  - Ciclovías OSM (distancia, km en 1 km y GeoJSON simplificado)
  - Red vial principal OSM: grafo en punta/flujo libre, autopistas, tacos y ruido
  - GTFS DTPM Red Movilidad + EFE Tren Nos + grafo compacto de transporte público
  - Proyectos futuros (Metro L7/L8/L9/Ext. L6, EFE Melitrén y Batuco)
  - Sellos ambientales: SINCA MP2,5, ruido vial y traza Falla San Ramón
"""

from __future__ import annotations

import csv
import json
import math
import re
from collections import defaultdict
from pathlib import Path
from typing import Callable

import numpy as np
from scipy.sparse import csr_matrix
from scipy.sparse.csgraph import dijkstra
from scipy.spatial import cKDTree

# Traza aproximada oficial Falla San Ramón (piedemonte oriente RM, norte -> sur)
FALLA_SAN_RAMON_TRACE = [
    (-70.5120, -33.3680),  # Vitacura / Lo Barnechea piedemonte
    (-70.5145, -33.3850),  # San Carlos de Apoquindo
    (-70.5170, -33.4020),  # Av. Las Condes / Vital Apoquindo
    (-70.5190, -33.4190),  # Plaza Los Dominicos oriente / Tomás Moro
    (-70.5250, -33.4420),  # Parque Padre Hurtado oriente / La Reina
    (-70.5300, -33.4680),  # La Reina Alta / Peñalolén norte
    (-70.5345, -33.4920),  # Peñalolén / Arrieta / Consistorial
    (-70.5370, -33.5160),  # La Florida oriente / Quebrada de Macul
    (-70.5385, -33.5430),  # La Florida sur / Santa Amalia oriente
    (-70.5425, -33.5750),  # Puente Alto oriente / Las Vizcachas
    (-70.5475, -33.6050),  # Puente Alto sur piedemonte
]

# Polos laborales principales (lon, lat) para medir tiempos en auto en hora punta
JOB_POLES = {
    "centro": (-70.6506, -33.4378),        # Plaza de Armas / Santiago Centro
    "providencia": (-70.6095, -33.4216),   # Pedro de Valdivia / Los Leones
    "sanhattan": (-70.6003, -33.4126),     # El Golf / Tobalaba
    "cempresarial": (-70.6190, -33.3880),  # Ciudad Empresarial Huechuraba
}

# Pistas Aeropuerto Arturo Merino Benítez (centro aproximado)
SCL_AIRPORT_CENTER = (-70.7937, -33.3929)


def _seg_dist_point(px: float, py: float, ax: float, ay: float, bx: float, by: float) -> float:
    dx, dy = bx - ax, by - ay
    len_sq = dx * dx + dy * dy
    if len_sq <= 1e-12:
        return math.hypot(px - ax, py - ay)
    t = max(0.0, min(1.0, ((px - ax) * dx + (py - ay) * dy) / len_sq))
    return math.hypot(px - (ax + t * dx), py - (ay + t * dy))


def is_near_falla_san_ramon(lat: float, lon: float, to_xy: Callable, thresh_m: float = 600.0) -> bool:
    px, py = to_xy(lat, lon)
    for i in range(len(FALLA_SAN_RAMON_TRACE) - 1):
        ax, ay = to_xy(FALLA_SAN_RAMON_TRACE[i][1], FALLA_SAN_RAMON_TRACE[i][0])
        bx, by = to_xy(FALLA_SAN_RAMON_TRACE[i + 1][1], FALLA_SAN_RAMON_TRACE[i + 1][0])
        if _seg_dist_point(float(px), float(py), float(ax), float(ay), float(bx), float(by)) <= thresh_m:
            return True
    return False


def load_res_streets_and_aeroways(raw_dir: Path, to_xy: Callable) -> tuple[cKDTree, cKDTree]:
    data = json.loads((raw_dir / "osm_res_streets.json").read_text(encoding="utf-8"))
    res_pts = []
    aero_pts = []
    for el in data.get("elements", []):
        c = el.get("center")
        if not isinstance(c, dict) or "lat" not in c or "lon" not in c:
            continue
        tags = el.get("tags") or {}
        x, y = to_xy(float(c["lat"]), float(c["lon"]))
        if "aeroway" in tags:
            aero_pts.append((float(x), float(y)))
        else:
            res_pts.append((float(x), float(y)))
    t_res = cKDTree(np.array(res_pts, dtype=float))
    t_aero = cKDTree(np.array(aero_pts, dtype=float)) if aero_pts else cKDTree(np.array([[-1e7, -1e7]]))
    print(f"Máscara poblacional OSM: {len(res_pts):,} calles residenciales | {len(aero_pts):,} pistas/aeroways")
    return t_res, t_aero


def _poly_area_m2(ring_xy: np.ndarray) -> float:
    if len(ring_xy) < 4:
        return 0.0
    xs = ring_xy[:, 0]
    ys = ring_xy[:, 1]
    return 0.5 * abs(float(np.dot(xs[:-1], ys[1:]) - np.dot(xs[1:], ys[:-1])))


def _sample_ring(ring_xy: np.ndarray, step_m: float = 20.0, max_pts: int = 240) -> np.ndarray:
    pts = []
    for i in range(len(ring_xy) - 1):
        ax, ay = ring_xy[i]
        bx, by = ring_xy[i + 1]
        seg_len = math.hypot(bx - ax, by - ay)
        n = max(1, int(math.ceil(seg_len / step_m)))
        for k in range(n):
            t = k / n
            pts.append((ax + t * (bx - ax), ay + t * (by - ay)))
            if len(pts) >= max_pts:
                return np.array(pts, dtype=float)
    return np.array(pts, dtype=float) if pts else ring_xy[:1]


def _sample_interior(ring_xy: np.ndarray, step_m: float = 80.0, max_pts: int = 80) -> list[tuple[float, float]]:
    if len(ring_xy) < 4:
        return []
    minx, miny = float(ring_xy[:, 0].min()), float(ring_xy[:, 1].min())
    maxx, maxy = float(ring_xy[:, 0].max()), float(ring_xy[:, 1].max())
    if (maxx - minx) < step_m * 1.2 or (maxy - miny) < step_m * 1.2:
        return []
    # Adaptive step so huge parks stay bounded
    area_box = (maxx - minx) * (maxy - miny)
    eff_step = max(step_m, math.sqrt(area_box / max_pts))
    xs_ring = ring_xy[:, 0]
    ys_ring = ring_xy[:, 1]
    n_r = len(ring_xy)
    out = []
    y = miny + 0.5 * eff_step
    while y < maxy:
        x = minx + 0.5 * eff_step
        while x < maxx:
            inside = False
            x1, y1 = xs_ring[0], ys_ring[0]
            for i in range(1, n_r):
                x2, y2 = xs_ring[i], ys_ring[i]
                if ((y1 > y) != (y2 > y)) and (x < (x2 - x1) * (y - y1) / ((y2 - y1) or 1e-12) + x1):
                    inside = not inside
                x1, y1 = x2, y2
            if inside:
                out.append((x, y))
                if len(out) >= max_pts:
                    return out
            x += eff_step
        y += eff_step
    return out


def _stitch_outer_ways(ways_geom: list[list[tuple[float, float]]]) -> list[list[tuple[float, float]]]:
    """Une segmentos 'outer' de relaciones OSM en anillos cerrados aproximados."""
    unused = [list(w) for w in ways_geom if len(w) >= 2]
    rings = []
    while unused:
        cur = unused.pop(0)
        changed = True
        while changed and math.hypot(cur[0][0] - cur[-1][0], cur[0][1] - cur[-1][1]) > 5.0:
            changed = False
            for idx, seg in enumerate(unused):
                if math.hypot(cur[-1][0] - seg[0][0], cur[-1][1] - seg[0][1]) <= 15.0:
                    cur.extend(seg[1:])
                    unused.pop(idx)
                    changed = True
                    break
                if math.hypot(cur[-1][0] - seg[-1][0], cur[-1][1] - seg[-1][1]) <= 15.0:
                    cur.extend(list(reversed(seg))[1:])
                    unused.pop(idx)
                    changed = True
                    break
        if len(cur) >= 3:
            if cur[0] != cur[-1]:
                cur.append(cur[0])
            rings.append(cur)
    return rings


def load_parks_polygons(
    raw_dir: Path,
    match_comuna: Callable,
    to_xy: Callable,
    to_lonlat: Callable,
    norm_text: Callable,
    bbox_lat: tuple[float, float],
    bbox_lon: tuple[float, float],
) -> tuple[list[dict], list[dict]]:
    """Retorna (park_pois_para_geojson, park_entities_con_bordes_xy)."""
    data = json.loads((raw_dir / "osm_parks_geom.json").read_text(encoding="utf-8"))
    raw_polys: list[dict] = []

    skip_words = ("bandejon", "rotonda", "isla vial", "median")
    for el in data.get("elements", []):
        tags = el.get("tags") or {}
        name = str(tags.get("name") or "").strip()
        if not name:
            continue
        nn = norm_text(name)
        is_strip = any(w in nn for w in skip_words)

        rings_xy: list[np.ndarray] = []
        if el["type"] == "way":
            geom = el.get("geometry") or []
            if len(geom) >= 4:
                xs, ys = to_xy([g["lat"] for g in geom], [g["lon"] for g in geom])
                ring = np.column_stack([xs, ys])
                if math.hypot(ring[0, 0] - ring[-1, 0], ring[0, 1] - ring[-1, 1]) > 5.0:
                    ring = np.vstack([ring, ring[0]])
                rings_xy.append(ring)
        elif el["type"] == "relation":
            outers = []
            for mem in el.get("members") or []:
                if mem.get("type") == "way" and mem.get("role", "outer") in ("outer", "") and mem.get("geometry"):
                    g = mem["geometry"]
                    xs, ys = to_xy([pt["lat"] for pt in g], [pt["lon"] for pt in g])
                    outers.append(list(zip(xs.tolist(), ys.tolist())))
            for stitched in _stitch_outer_ways(outers):
                rings_xy.append(np.array(stitched, dtype=float))

        for ring in rings_xy:
            area_m2 = _poly_area_m2(ring)
            if area_m2 < 1500.0:
                continue
            if is_strip and area_m2 < 4000.0:
                continue
            cx = float(ring[:-1, 0].mean())
            cy = float(ring[:-1, 1].mean())
            lon, lat = to_lonlat(cx, cy)
            if not (bbox_lat[0] <= lat <= bbox_lat[1] and bbox_lon[0] <= lon <= bbox_lon[1]):
                continue
            cod = match_comuna(lon, lat)
            if cod is None:
                continue
            border_pts = _sample_ring(ring, step_m=22.0, max_pts=220)
            inner_pts = _sample_interior(ring, step_m=85.0, max_pts=70)
            all_pts = np.vstack([border_pts, np.array(inner_pts, dtype=float)]) if inner_pts else border_pts
            raw_polys.append({
                "id": f"par_{el['id']}",
                "nombre": name,
                "norm": nn,
                "cod_comuna": cod,
                "lon": lon,
                "lat": lat,
                "cx": cx,
                "cy": cy,
                "area_ha": round(area_m2 / 10000.0, 2),
                "pts": all_pts,
            })

    # Merge contiguous/adjacent same-name polygons (border pts within 200 m) into one logical park
    by_name: dict[str, list[dict]] = defaultdict(list)
    for rp in raw_polys:
        by_name[rp["norm"]].append(rp)

    entities: list[dict] = []
    for nn, group in by_name.items():
        if len(group) == 1:
            entities.append(group[0])
            continue
        # Simple union-find based on distance between centroids/border bounding box
        n = len(group)
        parent = list(range(n))

        def find(i: int) -> int:
            while parent[i] != i:
                parent[i] = parent[parent[i]]
                i = parent[i]
            return i

        trees = [cKDTree(g["pts"]) for g in group]
        for i in range(n):
            for j in range(i + 1, n):
                if find(i) == find(j):
                    continue
                d_min, _ = trees[i].query(group[j]["pts"], k=1)
                if float(np.min(d_min)) <= 200.0:
                    parent[find(j)] = find(i)

        clusters: dict[int, list[dict]] = defaultdict(list)
        for i in range(n):
            clusters[find(i)].append(group[i])

        for cl in clusters.values():
            best = max(cl, key=lambda g: g["area_ha"])
            total_ha = round(sum(g["area_ha"] for g in cl), 2)
            merged_pts = np.vstack([g["pts"] for g in cl])
            entities.append({
                "id": best["id"],
                "nombre": best["nombre"],
                "norm": nn,
                "cod_comuna": best["cod_comuna"],
                "lon": best["lon"],
                "lat": best["lat"],
                "cx": best["cx"],
                "cy": best["cy"],
                "area_ha": total_ha,
                "pts": merged_pts,
            })

    park_pois = [
        {
            "id": e["id"],
            "nombre": e["nombre"],
            "categoria": "parque",
            "subcategoria": f"{e['area_ha']:.1f} ha",
            "area_ha": e["area_ha"],
            "lat": round(float(e["lat"]), 5),
            "lon": round(float(e["lon"]), 5),
            "cod_comuna": e["cod_comuna"],
        }
        for e in entities
    ]
    total_pts = sum(len(e["pts"]) for e in entities)
    print(f"Parques polígonos OSM: {len(entities):,} entidades fusionadas (desde {len(raw_polys):,} polígonos >=1500m², {total_pts:,} pts borde/interior)")
    return park_pois, entities


def compute_hex_park_metrics(hex_xy: np.ndarray, entities: list[dict], hex_radius_m: float = 450.0) -> list[dict]:
    # Build global KDTree of all park border/interior sample points tagged with park index
    pts_list = []
    idx_list = []
    for ei, ent in enumerate(entities):
        pts_list.append(ent["pts"])
        idx_list.append(np.full(len(ent["pts"]), ei, dtype=np.int32))
    all_pts = np.vstack(pts_list)
    all_eidx = np.concatenate(idx_list)
    tree = cKDTree(all_pts)

    # Nearest border/interior point for each hexagon
    min_dists, min_pidx = tree.query(hex_xy, k=1)
    # Effective parks within 1 km of hexagon center (or overlapping hexagon)
    ball_1k = tree.query_ball_point(hex_xy, r=1000.0)
    # Any park whose sample point falls within hexagon effective radius (430 m) belongs to the hexagon (dist = 0)
    ball_in = tree.query_ball_point(hex_xy, r=hex_radius_m * 0.96)

    results = []
    for i in range(len(hex_xy)):
        nearest_ent = entities[int(all_eidx[int(min_pidx[i])])]
        in_set = {int(all_eidx[j]) for j in ball_in[i]}
        if in_set:
            # Prefer largest overlapping park as nearest with dist 0 m
            best_in = max(in_set, key=lambda ei: entities[ei]["area_ha"])
            dist_m = 0
            p_name = entities[best_in]["nombre"]
        else:
            dist_m = int(round(max(0.0, float(min_dists[i]) - 0.0)))
            p_name = nearest_ent["nombre"]

        near_set = {int(all_eidx[j]) for j in ball_1k[i]} | in_set
        n_1k = len(near_set)
        ha_1k = round(sum(min(entities[ei]["area_ha"], 25.0) for ei in near_set), 2)

        s_dist = 100.0 * math.exp(-dist_m / 650.0)
        s_cnt = 100.0 * (1.0 - math.exp(-n_1k / 3.2))
        s_ha = 100.0 * (1.0 - math.exp(-ha_1k / 8.0))
        score_parques = round(min(100.0, 0.35 * s_dist + 0.30 * s_cnt + 0.35 * s_ha), 1)
        results.append({
            "parque_dist_m": dist_m,
            "parque_cercano": p_name,
            "parques_1km": n_1k,
            "parques_ha_1km": ha_1k,
            "score_serv_parques": score_parques,
        })
    return results


def load_osm_kindergartens(
    raw_dir: Path,
    match_comuna: Callable,
    norm_text: Callable,
    bbox_lat: tuple[float, float],
    bbox_lon: tuple[float, float],
) -> list[dict]:
    data = json.loads((raw_dir / "osm_kindergartens.json").read_text(encoding="utf-8"))
    out = []
    for el in data.get("elements", []):
        if "lat" in el and "lon" in el:
            lat, lon = float(el["lat"]), float(el["lon"])
        elif isinstance(el.get("center"), dict):
            lat, lon = float(el["center"]["lat"]), float(el["center"]["lon"])
        else:
            continue
        if not (bbox_lat[0] <= lat <= bbox_lat[1] and bbox_lon[0] <= lon <= bbox_lon[1]):
            continue
        cod = match_comuna(lon, lat)
        if cod is None:
            continue
        tags = el.get("tags") or {}
        name = str(tags.get("name") or "").strip()
        if not name:
            continue
        nn = norm_text(name)
        amenity = str(tags.get("amenity") or "")
        is_sc = amenity == "childcare" or ("sala cuna" in nn) or ("salacuna" in nn) or ("nursery" in nn) or ("after" in nn)
        out.append({
            "id": f"osm_k_{el['id']}",
            "nombre": name.title() if name.isupper() else name,
            "norm": nn,
            "categoria": "parvularia",
            "subcategoria": "Jardín Particular (OSM)",
            "tiene_sala_cuna": bool(is_sc),
            "tiene_jardin": True,
            "matricula": 0,
            "lat": round(lat, 5),
            "lon": round(lon, 5),
            "cod_comuna": cod,
        })
    print(f"Jardines / Childcare OSM con nombre: {len(out):,}")
    return out


def load_vida_barrio(
    raw_dir: Path,
    match_comuna: Callable,
    to_xy: Callable,
    bbox_lat: tuple[float, float],
    bbox_lon: tuple[float, float],
) -> tuple[cKDTree, cKDTree, cKDTree, dict[str, int]]:
    data = json.loads((raw_dir / "osm_vida_barrio.json").read_text(encoding="utf-8"))
    ferias = []
    comercios = []
    deporte = []
    for el in data.get("elements", []):
        if "lat" in el and "lon" in el:
            lat, lon = float(el["lat"]), float(el["lon"])
        elif isinstance(el.get("center"), dict):
            lat, lon = float(el["center"]["lat"]), float(el["center"]["lon"])
        else:
            continue
        if not (bbox_lat[0] <= lat <= bbox_lat[1] and bbox_lon[0] <= lon <= bbox_lon[1]):
            continue
        if match_comuna(lon, lat) is None:
            continue
        x, y = to_xy(lat, lon)
        tags = el.get("tags") or {}
        am = tags.get("amenity", "")
        sh = tags.get("shop", "")
        le = tags.get("leisure", "")
        if am == "marketplace":
            ferias.append((float(x), float(y)))
        elif am in ("cafe", "restaurant", "veterinary") or sh in ("bakery", "greengrocer", "convenience"):
            comercios.append((float(x), float(y)))
        elif le in ("fitness_centre", "sports_centre") or am in ("library", "arts_centre", "community_centre"):
            deporte.append((float(x), float(y)))

    dummy = np.array([[-1e7, -1e7]], dtype=float)
    t_f = cKDTree(np.array(ferias, dtype=float) if ferias else dummy)
    t_c = cKDTree(np.array(comercios, dtype=float) if comercios else dummy)
    t_d = cKDTree(np.array(deporte, dtype=float) if deporte else dummy)
    counts = {"ferias": len(ferias), "comercios": len(comercios), "deporte_cultura": len(deporte)}
    print(f"Vida de barrio OSM: {counts}")
    return t_f, t_c, t_d, counts


def load_ciclovias(
    raw_dir: Path,
    to_xy: Callable,
    bbox_lat: tuple[float, float],
    bbox_lon: tuple[float, float],
) -> tuple[dict, cKDTree, np.ndarray, float]:
    """Retorna (geojson_fc_simplificado, tree_muestras, longitudes_por_muestra_m, total_km)."""
    data = json.loads((raw_dir / "osm_ciclovias.json").read_text(encoding="utf-8"))
    features = []
    sample_xy = []
    sample_len = []
    total_m = 0.0

    for el in data.get("elements", []):
        if el["type"] != "way":
            continue
        geom = el.get("geometry") or []
        if len(geom) < 2:
            continue
        coords = []
        pts_xy = []
        for g in geom:
            lat, lon = float(g["lat"]), float(g["lon"])
            if bbox_lat[0] - 0.02 <= lat <= bbox_lat[1] + 0.02 and bbox_lon[0] - 0.02 <= lon <= bbox_lon[1] + 0.02:
                coords.append([round(lon, 4), round(lat, 4)])
                x, y = to_xy(lat, lon)
                pts_xy.append((float(x), float(y)))
        if len(coords) < 2:
            continue

        # Simplify coords slightly by removing consecutive duplicates after rounding
        simp = [coords[0]]
        for c in coords[1:]:
            if c != simp[-1]:
                simp.append(c)
        if len(simp) >= 2:
            tags = el.get("tags") or {}
            features.append({
                "type": "Feature",
                "geometry": {"type": "LineString", "coordinates": simp},
                "properties": {"nombre": str(tags.get("name") or "")[:40]},
            })

        # Sample segments evenly (~35m spacing) for accurate km-in-1km and distance
        for i in range(len(pts_xy) - 1):
            ax, ay = pts_xy[i]
            bx, by = pts_xy[i + 1]
            seg_l = math.hypot(bx - ax, by - ay)
            if seg_l < 1.0:
                continue
            total_m += seg_l
            n_sub = max(1, int(math.ceil(seg_l / 35.0)))
            part_l = seg_l / n_sub
            for k in range(n_sub):
                t = (k + 0.5) / n_sub
                sample_xy.append((ax + t * (bx - ax), ay + t * (by - ay)))
                sample_len.append(part_l)

    fc = {"type": "FeatureCollection", "features": features}
    tree = cKDTree(np.array(sample_xy, dtype=float)) if sample_xy else cKDTree(np.array([[-1e7, -1e7]]))
    len_arr = np.array(sample_len, dtype=float) if sample_len else np.array([0.0])
    total_km = round(total_m / 1000.0, 1)
    print(f"Ciclovías OSM: {len(features):,} tramos | {total_km:,.1f} km totales | {len(sample_xy):,} muestras")
    return fc, tree, len_arr, total_km


def load_sinca_mma(raw_dir: Path, to_xy: Callable) -> tuple[cKDTree, np.ndarray, list[dict]]:
    data = json.loads((raw_dir / "sinca_mma_rm.json").read_text(encoding="utf-8"))
    stations = data.get("stations") or []
    pts = []
    vals = []
    for st in stations:
        x, y = to_xy(float(st["lat"]), float(st["lon"]))
        pts.append((float(x), float(y)))
        vals.append(float(st["mp25_anual"]))
    print(f"SINCA MMA RM: {len(stations)} estaciones cargadas")
    return cKDTree(np.array(pts, dtype=float)), np.array(vals, dtype=float), stations


def load_gtfs_stops_and_tren(
    raw_dir: Path,
    future_json_path: Path,
    match_comuna: Callable,
    to_xy: Callable,
) -> tuple[list[dict], cKDTree, np.ndarray, np.ndarray, list[dict]]:
    """Carga paradas GTFS punta y estaciones operativas EFE Tren Nos."""
    fut_data = json.loads(future_json_path.read_text(encoding="utf-8"))
    bus_pts = []
    bus_freq = []
    bus_routes = []
    all_stops_rows = []

    with (raw_dir / "gtfs_stops_punta.csv").open(encoding="utf-8") as f:
        for row in csv.DictReader(f):
            lat = float(row["lat"])
            lon = float(row["lon"])
            mode = int(row["mode"])
            freq = float(row["salidas_punta_1h"])
            r_cnt = int(row["rutas_punta"])
            all_stops_rows.append(row)
            if mode == 3 and freq > 0:
                x, y = to_xy(lat, lon)
                bus_pts.append((float(x), float(y)))
                bus_freq.append(freq)
                bus_routes.append(r_cnt)

    t_bus = cKDTree(np.array(bus_pts, dtype=float))
    freq_arr = np.array(bus_freq, dtype=float)
    routes_arr = np.array(bus_routes, dtype=int)

    # Tren Nos: prefer GTFS MTN stops, deduplicated by normalized station name (Andén 1 / 2 -> 1 station)
    tren_gtfs = json.loads((raw_dir / "gtfs_tren_nos.json").read_text(encoding="utf-8"))
    tren_fallback = fut_data.get("tren_nos_fallback") or []
    comb_names = {"alameda": "L1/Tren Nos", "lo valledor": "L6/Tren Nos"}
    tren_stations: list[dict] = []
    seen_tren_xy: list[tuple[str, float, float]] = []
    raw_tren = tren_gtfs if len(tren_gtfs) >= 8 else tren_fallback
    for st in raw_tren:
        lat, lon = float(st["lat"]), float(st["lon"])
        cod = match_comuna(lon, lat)
        if cod is None:
            continue
        nm = str(st["nombre"]).strip()
        nm_clean = re.sub(r"^Estación\s+", "", nm, flags=re.I).strip()
        nm_clean = re.sub(r"\s*[-–]\s*And[eé]n\s*\d+$", "", nm_clean, flags=re.I).strip()
        nm_clean = re.sub(r"\s+And[eé]n\s*\d+$", "", nm_clean, flags=re.I).strip()
        nm_low = nm_clean.lower()
        sx, sy = to_xy(lat, lon)
        dup = False
        for prev_n, px, py in seen_tren_xy:
            if prev_n == nm_low or math.hypot(float(sx) - px, float(sy) - py) < 250.0:
                dup = True
                break
        if dup:
            continue
        seen_tren_xy.append((nm_low, float(sx), float(sy)))
        comb_line = ""
        for ck, cv in comb_names.items():
            if ck in nm_low:
                comb_line = cv
                break
        tren_stations.append({
            "id": f"efe_{st['id']}",
            "nombre": nm_clean,
            "categoria": "tren_efe",
            "subcategoria": "EFE Tren Nos (bip!)",
            "es_combinacion": bool(comb_line),
            "lineas_comb": comb_line,
            "salidas_punta_1h": float(st.get("salidas_punta_1h", 12.0)),
            "lat": round(lat, 5),
            "lon": round(lon, 5),
            "cod_comuna": cod,
        })

    print(
        f"GTFS DTPM punta (07:30-08:30): {len(bus_pts):,} paraderos bus activos "
        f"(freq med={float(np.median(freq_arr)):.1f}/h, max={float(np.max(freq_arr)):.1f}/h) | "
        f"EFE Tren Nos={len(tren_stations)} est."
    )
    return tren_stations, t_bus, freq_arr, routes_arr, all_stops_rows


def load_future_transit(future_json_path: Path, match_comuna: Callable) -> list[dict]:
    fut_data = json.loads(future_json_path.read_text(encoding="utf-8"))
    out = []
    for st in fut_data.get("estaciones_futuras") or []:
        lat, lon = float(st["lat"]), float(st["lon"])
        cod = match_comuna(lon, lat)
        if cod is None:
            continue
        out.append({
            "id": st["id"],
            "nombre": st["nombre"],
            "categoria": "transporte_futuro",
            "subcategoria": f"{st['linea']} · {st['estado']} ({st['horizonte']})",
            "linea": st["linea"],
            "modo": st["modo"],
            "estado": st["estado"],
            "horizonte": st["horizonte"],
            "peso_temporal": float(st["peso_temporal"]),
            "lat": round(lat, 5),
            "lon": round(lon, 5),
            "cod_comuna": cod,
        })
    print(f"Proyectos futuros cargados: {len(out)} estaciones (L7/Ext.L6/L8/L9/Melitrén/Batuco)")
    return out


# Velocidades promedio (km/h): (flujo_libre, hora_punta_0800)
ROAD_SPEEDS_KMH = {
    "motorway": (85.0, 44.0),
    "motorway_link": (50.0, 32.0),
    "trunk": (60.0, 26.0),
    "trunk_link": (40.0, 24.0),
    "primary": (48.0, 21.0),
    "primary_link": (36.0, 20.0),
    "secondary": (40.0, 19.0),
}


def build_road_graph_and_metrics(
    raw_dir: Path,
    hex_xy: np.ndarray,
    hex_ids: list[str],
    to_xy: Callable,
    to_lonlat: Callable,
) -> tuple[list[dict], dict]:
    """Construye grafo vial OSM (grid snap ~220 m para compacidad), calcula acceso a
    autopistas, tiempos en punta a 4 polos laborales, índice de taco y exposición a ruido.
    """
    data = json.loads((raw_dir / "osm_roads_major.json").read_text(encoding="utf-8"))
    elements = data.get("elements", [])

    signals_xy = []
    junction_xy = []
    junction_names = []
    mw_sample_xy = []
    tr_sample_xy = []
    pr_sample_xy = []
    road_ways = []

    for el in elements:
        tags = el.get("tags") or {}
        hw = tags.get("highway", "")
        if el["type"] == "node":
            lat, lon = float(el["lat"]), float(el["lon"])
            x, y = to_xy(lat, lon)
            if hw == "traffic_signals":
                signals_xy.append((float(x), float(y)))
            elif hw == "motorway_junction":
                junction_xy.append((float(x), float(y)))
                junction_names.append(str(tags.get("name") or tags.get("ref") or "Enlace autopista").strip())
        elif el["type"] == "way" and hw in ROAD_SPEEDS_KMH:
            geom = el.get("geometry") or []
            if len(geom) >= 2:
                road_ways.append((hw, tags, geom))
                # Keep noise & highway-access samples
                step = 2 if hw in ("motorway", "trunk") else 4
                for idx_g, g in enumerate(geom):
                    if idx_g % step == 0 or idx_g == len(geom) - 1:
                        gx, gy = to_xy(float(g["lat"]), float(g["lon"]))
                        if hw == "motorway":
                            mw_sample_xy.append((float(gx), float(gy)))
                        elif hw == "motorway_link":
                            junction_xy.append((float(gx), float(gy)))
                            junction_names.append(str(tags.get("name") or "Acceso autopista").strip())
                        elif hw == "trunk":
                            tr_sample_xy.append((float(gx), float(gy)))
                        elif hw == "primary":
                            pr_sample_xy.append((float(gx), float(gy)))

    t_sig = cKDTree(np.array(signals_xy, dtype=float)) if signals_xy else cKDTree(np.array([[-1e7, -1e7]]))
    t_junc = cKDTree(np.array(junction_xy, dtype=float))
    t_mw = cKDTree(np.array(mw_sample_xy, dtype=float))
    t_tr = cKDTree(np.array(tr_sample_xy, dtype=float)) if tr_sample_xy else cKDTree(np.array([[-1e7, -1e7]]))
    t_pr = cKDTree(np.array(pr_sample_xy, dtype=float)) if pr_sample_xy else cKDTree(np.array([[-1e7, -1e7]]))

    # Build grid-snapped road graph (cell ~260 m keeps ~3,000-4,000 nodes & compact JSON)
    SNAP = 260.0
    node_map: dict[tuple[int, int], int] = {}
    node_acc_xy: list[list[float]] = []  # [sum_x, sum_y, count]
    edge_best: dict[tuple[int, int], tuple[float, float]] = {}  # (u, v) -> (sec_peak, sec_free)

    def get_node(x: float, y: float) -> int:
        key = (int(round(x / SNAP)), int(round(y / SNAP)))
        nid = node_map.get(key)
        if nid is None:
            nid = len(node_acc_xy)
            node_map[key] = nid
            node_acc_xy.append([x, y, 1.0])
        else:
            acc = node_acc_xy[nid]
            acc[0] += x
            acc[1] += y
            acc[2] += 1.0
        return nid

    # Inner ring center (more congested during morning peak)
    cx0, cy0 = to_xy(-33.438, -70.630)

    def add_edge(u: int, v: int, sp: float, sf: float) -> None:
        if u == v:
            return
        cur = edge_best.get((u, v))
        if cur is None or sp < cur[0]:
            edge_best[(u, v)] = (sp, sf)

    for hw, tags, geom in road_ways:
        v_free_kmh, v_peak_kmh = ROAD_SPEEDS_KMH[hw]
        is_oneway = str(tags.get("oneway", "")).lower() in ("yes", "1", "true") or hw in ("motorway", "motorway_link")
        is_rev = str(tags.get("oneway", "")) == "-1"

        prev_n = None
        acc_dist = 0.0
        prev_xy = None
        for g in geom:
            x, y = to_xy(float(g["lat"]), float(g["lon"]))
            x, y = float(x), float(y)
            if prev_xy is not None:
                acc_dist += math.hypot(x - prev_xy[0], y - prev_xy[1])
            nid = get_node(x, y)
            if prev_n is not None and nid != prev_n and acc_dist > 5.0:
                # Apply slightly heavier congestion inside central urban ring (< 7 km)
                in_core = math.hypot(x - float(cx0), y - float(cy0)) <= 7000.0
                eff_peak_kmh = v_peak_kmh * (0.80 if in_core and hw == "motorway" else (0.86 if in_core else 1.0))
                sf = acc_dist / (v_free_kmh / 3.6)
                sp = acc_dist / (eff_peak_kmh / 3.6)
                # Penalize traffic signals lightly when crossing arterial edge
                if hw not in ("motorway", "motorway_link"):
                    mx, my = 0.5 * (x + prev_xy[0]), 0.5 * (y + prev_xy[1])
                    d_sig, _ = t_sig.query([mx, my], k=1)
                    if float(d_sig) <= 55.0:
                        sp += 14.0
                        sf += 4.0
                if is_rev:
                    add_edge(nid, prev_n, sp, sf)
                elif is_oneway:
                    add_edge(prev_n, nid, sp, sf)
                else:
                    add_edge(prev_n, nid, sp, sf)
                    add_edge(nid, prev_n, sp, sf)
                prev_n = nid
                acc_dist = 0.0
            elif prev_n is None:
                prev_n = nid
            prev_xy = (x, y)

    nodes_xy = np.array([[a[0] / a[2], a[1] / a[2]] for a in node_acc_xy], dtype=float)
    n_nodes = len(nodes_xy)

    # Filter to largest connected component (or reachable nodes) for clean routing
    us = []
    vs = []
    wp = []
    wf = []
    for (u, v), (sp, sf) in edge_best.items():
        us.append(u)
        vs.append(v)
        wp.append(sp)
        wf.append(sf)

    # Reverse adjacency matrix for fast reverse Dijkstra (dest -> all origins)
    mat_peak_rev = csr_matrix((wp, (vs, us)), shape=(n_nodes, n_nodes))
    mat_free_rev = csr_matrix((wf, (vs, us)), shape=(n_nodes, n_nodes))
    t_nodes = cKDTree(nodes_xy)

    # Solve peak & free-flow travel times to the 4 job poles
    pole_peak = {}
    pole_free = {}
    for pname, (plon, plat) in JOB_POLES.items():
        px, py = to_xy(plat, plon)
        _, pnode = t_nodes.query([float(px), float(py)], k=1)
        pole_peak[pname] = dijkstra(mat_peak_rev, directed=True, indices=int(pnode))
        pole_free[pname] = dijkstra(mat_free_rev, directed=True, indices=int(pnode))

    # Nearest graph node & highway/noise distances for each hexagon
    hex_ndist, hex_nidx = t_nodes.query(hex_xy, k=1)
    junc_dists, junc_idxs = t_junc.query(hex_xy, k=1)
    mw_dists, _ = t_mw.query(hex_xy, k=1)
    tr_dists, _ = t_tr.query(hex_xy, k=1)
    pr_dists, _ = t_pr.query(hex_xy, k=1)

    scl_x, scl_y = to_xy(SCL_AIRPORT_CENTER[1], SCL_AIRPORT_CENTER[0])

    # Keep only nodes actually used or connected to keep JSON compact
    # Also map hex_id -> [nodeIdx, accessSec]
    hex_node_map: dict[str, list[int]] = {}
    metrics = []
    for i, hid in enumerate(hex_ids):
        nid = int(hex_nidx[i])
        acc_sec = float(hex_ndist[i]) / 6.5  # ~23 km/h local street access
        hex_node_map[hid] = [nid, int(round(acc_sec))]

        # Average peak & free times to Centro & Sanhattan (and 4 poles for auto score)
        p_cen = float(pole_peak["centro"][nid])
        f_cen = float(pole_free["centro"][nid])
        p_san = float(pole_peak["sanhattan"][nid])
        f_san = float(pole_free["sanhattan"][nid])
        p_pro = float(pole_peak["providencia"][nid])
        f_pro = float(pole_free["providencia"][nid])
        p_emp = float(pole_peak["cempresarial"][nid])
        f_emp = float(pole_free["cempresarial"][nid])

        # Fallbacks if isolated road node
        if not np.isfinite(p_cen):
            p_cen = 2400.0
            f_cen = 1500.0
        if not np.isfinite(p_san):
            p_san = 2400.0
            f_san = 1500.0
        valid_p = [v for v in (p_cen, p_san, p_pro, p_emp) if np.isfinite(v)]
        valid_f = [v for v in (f_cen, f_san, f_pro, f_emp) if np.isfinite(v)]
        mean_p = float(np.mean(valid_p)) if valid_p else 2400.0
        mean_f = float(np.mean(valid_f)) if valid_f else 1500.0

        min_cen = round((p_cen + acc_sec + 120.0) / 60.0, 1)
        min_san = round((p_san + acc_sec + 120.0) / 60.0, 1)
        mean_min_p = (mean_p + acc_sec + 120.0) / 60.0
        taco_extra_pct = round(max(0.0, min(140.0, ((mean_p - mean_f) / max(mean_f, 1.0)) * 100.0)), 1)

        a_dist = int(round(float(junc_dists[i])))
        a_name = junction_names[int(junc_idxs[i])] or "Enlace autopista"

        # Auto score: 50% time to job poles + 30% sweet-spot access to highway + 20% lower congestion penalty
        s_time = 100.0 * math.exp(-max(0.0, mean_min_p - 14.0) / 28.0)
        s_hwy = 100.0 * math.exp(-max(0.0, a_dist - 350.0) / 1600.0)
        s_taco = 100.0 * float(np.clip(1.0 - (taco_extra_pct - 35.0) / 90.0, 0.0, 1.0))
        score_auto = round(float(np.clip(0.50 * s_time + 0.30 * s_hwy + 0.20 * s_taco, 0.0, 100.0)), 1)

        # Noise exposure seal (2C.2): motorway, trunk, primary, or SCL runway approach cone
        dmw = float(mw_dists[i])
        dtr = float(tr_dists[i])
        dpr = float(pr_dists[i])
        dx_scl = float(hex_xy[i, 0]) - float(scl_x)
        dy_scl = float(hex_xy[i, 1]) - float(scl_y)
        in_scl_cone = abs(dx_scl) <= 2200.0 and abs(dy_scl) <= 6000.0 and math.hypot(dx_scl, dy_scl) <= 6200.0

        if dmw <= 160.0 or dtr <= 90.0 or in_scl_cone:
            alerta_ruido = "Alta (eje vial / autopista)" if not in_scl_cone else "Alta (cono aéreo SCL)"
        elif dmw <= 300.0 or dpr <= 95.0:
            alerta_ruido = "Moderada"
        else:
            alerta_ruido = "Baja"

        metrics.append({
            "autopista_dist_m": a_dist,
            "autopista_cercana": a_name[:42],
            "auto_min_centro_punta": min_cen,
            "auto_min_sanhattan_punta": min_san,
            "auto_taco_extra_pct": taco_extra_pct,
            "score_trans_auto": score_auto,
            "alerta_ruido": alerta_ruido,
        })

    # Serialize compact reverse adjacency list for browser Dijkstra
    rev_adj: list[list[list[int]]] = [[] for _ in range(n_nodes)]
    for (u, v), (sp, sf) in edge_best.items():
        rev_adj[v].append([u, int(round(sp)), int(round(sf))])

    nodes_ll = []
    for x, y in nodes_xy:
        lon, lat = to_lonlat(float(x), float(y))
        nodes_ll.append([round(lon, 4), round(lat, 4)])

    auto_graph = {
        "nodes": nodes_ll,
        "rev": rev_adj,
        "hexNode": hex_node_map,
    }
    print(f"Grafo vial OSM: {n_nodes:,} nodos | {len(edge_best):,} aristas dirigidas | autopistas/enlaces={len(junction_xy):,}")
    return metrics, auto_graph


def build_tp_commute_graph(
    all_stops_rows: list[dict],
    raw_dir: Path,
    hex_xy: np.ndarray,
    hex_ids: list[str],
    to_xy: Callable,
    to_lonlat: Callable,
) -> dict:
    """Construye grafo compacto de transporte público (super-nodos ~480 m) desde GTFS DTPM."""
    edges_raw = json.loads((raw_dir / "gtfs_transit_edges.json").read_text(encoding="utf-8"))

    # Map every GTFS stop_id -> cluster super-node ID (~480 m grid for buses, exact separate-or-shared for metro/train)
    SNAP = 480.0
    stop_to_cnode: dict[str, int] = {}
    cnode_map: dict[tuple[int, int, int], int] = {}
    cnode_acc: list[list[float]] = []  # [sum_x, sum_y, count, is_rail]

    for row in all_stops_rows:
        sid = row["stop_id"]
        lat, lon = float(row["lat"]), float(row["lon"])
        mode = int(row["mode"])
        is_rail = 1 if mode in (0, 1) else 0
        x, y = to_xy(lat, lon)
        x, y = float(x), float(y)
        eff_snap = 220.0 if is_rail else SNAP
        key = (is_rail, int(round(x / eff_snap)), int(round(y / eff_snap)))
        cid = cnode_map.get(key)
        if cid is None:
            cid = len(cnode_acc)
            cnode_map[key] = cid
            cnode_acc.append([x, y, 1.0, float(is_rail)])
        else:
            acc = cnode_acc[cid]
            acc[0] += x
            acc[1] += y
            acc[2] += 1.0
        stop_to_cnode[sid] = cid

    nodes_xy = np.array([[a[0] / a[2], a[1] / a[2]] for a in cnode_acc], dtype=float)
    n_nodes = len(nodes_xy)
    edge_best: dict[tuple[int, int], float] = {}

    for u_sid, v_sid, mtype, dt_sec, _cnt in edges_raw:
        u = stop_to_cnode.get(u_sid)
        v = stop_to_cnode.get(v_sid)
        if u is None or v is None or u == v:
            continue
        w = max(20.0, float(dt_sec))
        # Slight penalty for bus vs rail reflects reliability in peak traffic
        if int(mtype) == 3:
            w *= 1.15
        cur = edge_best.get((u, v))
        if cur is None or w < cur:
            edge_best[(u, v)] = w

    # Add walkable transfers between nearby super-nodes (<= 400 m) including Metro <-> Bus/Train
    t_cnodes = cKDTree(nodes_xy)
    walk_speed = 1.25  # m/s
    pairs = t_cnodes.query_pairs(r=420.0, output_type="ndarray")
    for u_i, v_i in pairs:
        u, v = int(u_i), int(v_i)
        d_m = float(math.hypot(nodes_xy[u, 0] - nodes_xy[v, 0], nodes_xy[u, 1] - nodes_xy[v, 1]))
        # Transfer penalty (waiting/entry) ~180 s
        tw = d_m / walk_speed + 180.0
        for a, b in ((u, v), (v, u)):
            cur = edge_best.get((a, b))
            if cur is None or tw < cur:
                edge_best[(a, b)] = tw

    rev_adj: list[list[list[int]]] = [[] for _ in range(n_nodes)]
    for (u, v), w in edge_best.items():
        rev_adj[v].append([u, int(round(w))])

    # Map each hex_id to up to 3 nearest TP super-nodes
    hex_stops: dict[str, list[list[int]]] = {}
    dists_all, idxs_all = t_cnodes.query(hex_xy, k=min(3, n_nodes))
    for i, hid in enumerate(hex_ids):
        lst = []
        for ds, ix in zip(np.atleast_1d(dists_all[i]), np.atleast_1d(idxs_all[i])):
            lst.append([int(ix), int(round(float(ds) / walk_speed))])
        hex_stops[hid] = lst

    nodes_ll = []
    for x, y in nodes_xy:
        lon, lat = to_lonlat(float(x), float(y))
        nodes_ll.append([round(lon, 4), round(lat, 4)])

    print(f"Grafo TP GTFS: {n_nodes:,} super-nodos | {len(edge_best):,} aristas dirigidas")
    return {
        "nodes": nodes_ll,
        "rev": rev_adj,
        "hexStops": hex_stops,
    }
