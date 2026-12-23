"use client";

import { useEffect, useRef, useState } from "react";
import * as maplibregl from "maplibre-gl";
import type { GeoJSONSource, Map as MapLibreMap } from "maplibre-gl";
import {
  METRIC_LABELS,
  formatCLP,
  formatMeters,
  formatUF,
  makeCirclePolygon,
} from "@/lib/scoring";
import type {
  ComunaProps,
  EffectiveScale,
  EvaluatedZone,
  FocusTarget,
  HeatmapMetric,
  HexagonProps,
  LayerVisibility,
  LoadedDatasets,
  ScaleMode,
  SearchPreferences,
  SelectedZone,
  UserProperty,
} from "@/lib/types";

export const ZOOM_THRESHOLD = 11.8;

const CARTO_POSITRON_STYLE =
  "https://basemaps.cartocdn.com/gl/positron-gl-style/style.json";

const OSM_FALLBACK_STYLE: maplibregl.StyleSpecification = {
  version: 8,
  sources: {
    osm: {
      type: "raster",
      tiles: ["https://tile.openstreetmap.org/{z}/{x}/{y}.png"],
      tileSize: 256,
      attribution: "© OpenStreetMap contributors",
    },
  },
  layers: [{ id: "osm-tiles", type: "raster", source: "osm" }],
};

interface SantiagoMapProps {
  datasets: LoadedDatasets;
  comunaEvalMap: Map<number, EvaluatedZone>;
  hexEvalMap: Map<string, EvaluatedZone>;
  prefs: SearchPreferences;
  heatmapMetric: HeatmapMetric;
  scaleMode: ScaleMode;
  layers: LayerVisibility;
  selected: SelectedZone | null;
  focusTarget: FocusTarget | null;
  userProperties: UserProperty[];
  commuteDestinations?: Array<{ id: string; label: string; lon: number; lat: number; modo: "tp" | "auto" }>;
  pickMode: boolean;
  pickedCoords: { lon: number; lat: number } | null;
  onMapPick: (lon: number, lat: number) => void;
  onSelectProperty: (prop: UserProperty) => void;
  onEffectiveScaleChange: (scale: EffectiveScale, zoom: number) => void;
  onSelectComuna: (props: ComunaProps) => void;
  onSelectHex: (props: HexagonProps) => void;
}

function buildFillColorExpr(): maplibregl.ExpressionSpecification {
  return [
    "interpolate",
    ["linear"],
    ["coalesce", ["feature-state", "metricValue"], 50],
    15,
    "#dc2626",
    38,
    "#f97316",
    58,
    "#eab308",
    76,
    "#10b981",
    92,
    "#047857",
  ];
}

function escapeHtml(text: string): string {
  return text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

export function SantiagoMap({
  datasets,
  comunaEvalMap,
  hexEvalMap,
  prefs,
  heatmapMetric,
  scaleMode,
  layers,
  selected,
  focusTarget,
  userProperties,
  commuteDestinations = [],
  pickMode,
  pickedCoords,
  onMapPick,
  onSelectProperty,
  onEffectiveScaleChange,
  onSelectComuna,
  onSelectHex,
}: SantiagoMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<MapLibreMap | null>(null);
  const popupRef = useRef<maplibregl.Popup | null>(null);
  const [mapReady, setMapReady] = useState(false);

  // Refs for latest state inside MapLibre event handlers
  const comunaEvalRef = useRef(comunaEvalMap);
  const hexEvalRef = useRef(hexEvalMap);
  const prefsRef = useRef(prefs);
  const metricRef = useRef(heatmapMetric);
  const scaleModeRef = useRef(scaleMode);
  const onScaleChangeRef = useRef(onEffectiveScaleChange);
  const onSelectComunaRef = useRef(onSelectComuna);
  const onSelectHexRef = useRef(onSelectHex);
  const onSelectPropertyRef = useRef(onSelectProperty);
  const onMapPickRef = useRef(onMapPick);
  const pickModeRef = useRef(pickMode);
  const datasetsRef = useRef(datasets);
  const propsByIdRef = useRef<Map<string, UserProperty>>(new Map());

  useEffect(() => {
    comunaEvalRef.current = comunaEvalMap;
    hexEvalRef.current = hexEvalMap;
    prefsRef.current = prefs;
    metricRef.current = heatmapMetric;
    scaleModeRef.current = scaleMode;
    onScaleChangeRef.current = onEffectiveScaleChange;
    onSelectComunaRef.current = onSelectComuna;
    onSelectHexRef.current = onSelectHex;
    onSelectPropertyRef.current = onSelectProperty;
    onMapPickRef.current = onMapPick;
    pickModeRef.current = pickMode;
    datasetsRef.current = datasets;
    const pm = new Map<string, UserProperty>();
    for (const up of userProperties) pm.set(up.id, up);
    propsByIdRef.current = pm;
  });

  // Lookup maps for click events (MapLibre serializes feature props)
  const comunaByIdRef = useRef<Map<number, ComunaProps>>(new Map());
  const hexByIdRef = useRef<Map<string, HexagonProps>>(new Map());

  useEffect(() => {
    const cm = new Map<number, ComunaProps>();
    for (const f of datasets.comunas.features) {
      cm.set(f.properties.cod_comuna, f.properties);
    }
    comunaByIdRef.current = cm;

    const hm = new Map<string, HexagonProps>();
    for (const f of datasets.hexagons.features) {
      hm.set(f.properties.hex_id, f.properties);
    }
    hexByIdRef.current = hm;
  }, [datasets]);

  const applyDataAndLayers = (map: MapLibreMap, ds: LoadedDatasets) => {
    if (map.getSource("comunas")) return;

    map.addSource("comunas", {
      type: "geojson",
      data: ds.comunas as unknown as GeoJSON.FeatureCollection,
      promoteId: "cod_comuna",
    });

    map.addSource("hexagons", {
      type: "geojson",
      data: ds.hexagons as unknown as GeoJSON.FeatureCollection,
      promoteId: "hex_id",
    });

    map.addSource("pois-metro", {
      type: "geojson",
      data: ds.metro as unknown as GeoJSON.FeatureCollection,
    });

    map.addSource("pois-transporte-extra", {
      type: "geojson",
      data: ds.transporteExtra as unknown as GeoJSON.FeatureCollection,
    });

    map.addSource("pois-ciclovias", {
      type: "geojson",
      data: ds.ciclovias as unknown as GeoJSON.FeatureCollection,
    });

    map.addSource("commute-destinations", {
      type: "geojson",
      data: { type: "FeatureCollection", features: [] },
    });

    map.addSource("pois-salud", {
      type: "geojson",
      data: ds.salud as unknown as GeoJSON.FeatureCollection,
    });

    map.addSource("pois-educacion", {
      type: "geojson",
      data: ds.educacion as unknown as GeoJSON.FeatureCollection,
    });

    map.addSource("pois-parvularia", {
      type: "geojson",
      data: ds.parvularia as unknown as GeoJSON.FeatureCollection,
    });

    map.addSource("pois-servicios", {
      type: "geojson",
      data: ds.servicios as unknown as GeoJSON.FeatureCollection,
    });

    map.addSource("selection-rings", {
      type: "geojson",
      data: { type: "FeatureCollection", features: [] },
    });

    map.addSource("user-properties", {
      type: "geojson",
      data: { type: "FeatureCollection", features: [] },
    });

    map.addSource("pick-preview", {
      type: "geojson",
      data: { type: "FeatureCollection", features: [] },
    });

    const colorExpr = buildFillColorExpr();

    // Comuna fill (macro)
    map.addLayer({
      id: "comunas-fill",
      type: "fill",
      source: "comunas",
      paint: {
        "fill-color": colorExpr,
        "fill-opacity": [
          "case",
          ["boolean", ["feature-state", "dimmed"], false],
          0.1,
          0.55,
        ],
      },
    });

    // Hexagon fill (micro)
    map.addLayer({
      id: "hexagons-fill",
      type: "fill",
      source: "hexagons",
      layout: { visibility: "none" },
      paint: {
        "fill-color": colorExpr,
        "fill-opacity": [
          "case",
          ["boolean", ["feature-state", "dimmed"], false],
          0.1,
          0.62,
        ],
      },
    });

    // Subtle hex borders
    map.addLayer({
      id: "hexagons-line",
      type: "line",
      source: "hexagons",
      layout: { visibility: "none" },
      paint: {
        "line-color": [
          "case",
          ["boolean", ["feature-state", "selected"], false],
          "#0f172a",
          "rgba(15, 23, 42, 0.16)",
        ],
        "line-width": [
          "case",
          ["boolean", ["feature-state", "selected"], false],
          2.6,
          0.5,
        ],
      },
    });

    // Comuna boundary lines (solid in macro, dashed orientation in micro)
    map.addLayer({
      id: "comunas-line",
      type: "line",
      source: "comunas",
      paint: {
        "line-color": [
          "case",
          ["boolean", ["feature-state", "selected"], false],
          "#0f172a",
          "rgba(30, 41, 59, 0.55)",
        ],
        "line-width": [
          "case",
          ["boolean", ["feature-state", "selected"], false],
          2.8,
          1.2,
        ],
      },
    });

    // Comuna labels in macro mode
    map.addLayer({
      id: "comunas-label",
      type: "symbol",
      source: "comunas",
      layout: {
        "text-field": ["get", "comuna"],
        "text-size": 10.5,
        "text-anchor": "center",
        "text-max-width": 8,
      },
      paint: {
        "text-color": "#0f172a",
        "text-halo-color": "rgba(255,255,255,0.92)",
        "text-halo-width": 1.6,
      },
    });

    // Selection 500m / 1km rings
    map.addLayer({
      id: "selection-rings-fill",
      type: "fill",
      source: "selection-rings",
      filter: ["==", ["geometry-type"], "Polygon"],
      paint: {
        "fill-color": ["match", ["get", "kind"], "r500", "#0f172a", "#475569"],
        "fill-opacity": ["match", ["get", "kind"], "r500", 0.06, 0.03],
      },
    });

    map.addLayer({
      id: "selection-rings-line",
      type: "line",
      source: "selection-rings",
      filter: ["==", ["geometry-type"], "Polygon"],
      paint: {
        "line-color": ["match", ["get", "kind"], "r500", "#0f172a", "#334155"],
        "line-width": ["match", ["get", "kind"], "r500", 2, 1.4],
        "line-dasharray": [4, 3],
      },
    });

    // POIs: Servicios
    map.addLayer({
      id: "pois-servicios-circle",
      type: "circle",
      source: "pois-servicios",
      layout: { visibility: "none" },
      paint: {
        "circle-radius": ["interpolate", ["linear"], ["zoom"], 10, 2.5, 14, 4.5],
        "circle-color": [
          "match",
          ["get", "categoria"],
          "supermercado",
          "#059669",
          "farmacia",
          "#0d9488",
          "parque",
          "#22c55e",
          "#64748b",
        ],
        "circle-stroke-color": "#ffffff",
        "circle-stroke-width": 0.9,
        "circle-opacity": 0.88,
      },
    });

    // POIs: Educación (coloreados por nivel de calidad PAES 2026 + SNED 2026-2027)
    map.addLayer({
      id: "pois-educacion-circle",
      type: "circle",
      source: "pois-educacion",
      layout: { visibility: "none" },
      paint: {
        "circle-radius": [
          "interpolate",
          ["linear"],
          ["zoom"],
          10,
          [
            "match",
            ["get", "nivel_calidad"],
            "Alto",
            3.0,
            "Medio-Alto",
            2.6,
            "Medio",
            2.3,
            "Bajo",
            2.2,
            1.8,
          ],
          14,
          [
            "match",
            ["get", "nivel_calidad"],
            "Alto",
            5.6,
            "Medio-Alto",
            4.6,
            "Medio",
            4.0,
            "Bajo",
            3.8,
            3.0,
          ],
        ],
        "circle-color": [
          "match",
          ["get", "nivel_calidad"],
          "Alto",
          "#059669",
          "Medio-Alto",
          "#4f46e5",
          "Medio",
          "#d97706",
          "Bajo",
          "#e11d48",
          "#94a3b8",
        ],
        "circle-stroke-color": "#ffffff",
        "circle-stroke-width": 0.9,
        "circle-opacity": 0.88,
      },
    });

    // POIs: Jardines Infantiles y Salas Cuna (Parvularia)
    map.addLayer({
      id: "pois-parvularia-circle",
      type: "circle",
      source: "pois-parvularia",
      layout: { visibility: "none" },
      paint: {
        "circle-radius": [
          "case",
          ["boolean", ["get", "tiene_sala_cuna"], false],
          4.4,
          3.4,
        ],
        "circle-color": [
          "case",
          ["boolean", ["get", "tiene_sala_cuna"], false],
          "#db2777",
          "#f472b6",
        ],
        "circle-stroke-color": "#ffffff",
        "circle-stroke-width": 0.9,
        "circle-opacity": 0.9,
      },
    });

    // POIs: Salud
    map.addLayer({
      id: "pois-salud-circle",
      type: "circle",
      source: "pois-salud",
      layout: { visibility: "none" },
      paint: {
        "circle-radius": [
          "match",
          ["get", "categoria"],
          "hospital_clinica",
          6,
          "urgencia_sapu_sar",
          4.5,
          3.4,
        ],
        "circle-color": [
          "match",
          ["get", "categoria"],
          "hospital_clinica",
          "#0369a1",
          "urgencia_sapu_sar",
          "#0284c7",
          "#38bdf8",
        ],
        "circle-stroke-color": "#ffffff",
        "circle-stroke-width": 1.1,
      },
    });

    // POIs: Metro regular
    map.addLayer({
      id: "pois-metro-regular",
      type: "circle",
      source: "pois-metro",
      filter: ["!=", ["get", "es_combinacion"], true],
      paint: {
        "circle-radius": ["interpolate", ["linear"], ["zoom"], 10, 3.2, 13, 4.8, 15, 6],
        "circle-color": "#e11d48",
        "circle-stroke-color": "#ffffff",
        "circle-stroke-width": 1.4,
      },
    });

    // POIs: 17 Combinaciones Metro (amber double-ring badge)
    map.addLayer({
      id: "pois-metro-comb-halo",
      type: "circle",
      source: "pois-metro",
      filter: ["==", ["get", "es_combinacion"], true],
      paint: {
        "circle-radius": ["interpolate", ["linear"], ["zoom"], 10, 7, 13, 9.5, 15, 11.5],
        "circle-color": "rgba(245, 158, 11, 0.25)",
        "circle-stroke-color": "#0f172a",
        "circle-stroke-width": 1.5,
      },
    });

    map.addLayer({
      id: "pois-metro-comb",
      type: "circle",
      source: "pois-metro",
      filter: ["==", ["get", "es_combinacion"], true],
      paint: {
        "circle-radius": ["interpolate", ["linear"], ["zoom"], 10, 4.5, 13, 6.5, 15, 7.5],
        "circle-color": "#f59e0b",
        "circle-stroke-color": "#0f172a",
        "circle-stroke-width": 1.4,
      },
    });

    // Labels for Metro combinations at zoom >= 12.2
    map.addLayer({
      id: "pois-metro-comb-label",
      type: "symbol",
      source: "pois-metro",
      filter: ["==", ["get", "es_combinacion"], true],
      minzoom: 12.0,
      layout: {
        "text-field": ["concat", ["get", "nombre"], " (", ["get", "lineas_comb"], ")"],
        "text-size": 10.5,
        "text-offset": [0, 1.25],
        "text-anchor": "top",
      },
      paint: {
        "text-color": "#0f172a",
        "text-halo-color": "rgba(255,255,255,0.95)",
        "text-halo-width": 1.8,
      },
    });

    // Center marker for selected zone
    map.addLayer({
      id: "selection-center",
      type: "circle",
      source: "selection-rings",
      filter: ["==", ["geometry-type"], "Point"],
      paint: {
        "circle-radius": 6,
        "circle-color": "#0f172a",
        "circle-stroke-color": "#ffffff",
        "circle-stroke-width": 2.2,
      },
    });

    // User Properties (Pieza B) violet pins
    map.addLayer({
      id: "user-properties-halo",
      type: "circle",
      source: "user-properties",
      paint: {
        "circle-radius": 12,
        "circle-color": "rgba(124, 58, 237, 0.24)",
        "circle-stroke-color": "#7c3aed",
        "circle-stroke-width": 1.6,
      },
    });
    map.addLayer({
      id: "user-properties-pin",
      type: "circle",
      source: "user-properties",
      paint: {
        "circle-radius": 7,
        "circle-color": "#7c3aed",
        "circle-stroke-color": "#ffffff",
        "circle-stroke-width": 2.2,
      },
    });
    map.addLayer({
      id: "user-properties-label",
      type: "symbol",
      source: "user-properties",
      layout: {
        "text-field": ["get", "titulo"],
        "text-size": 10.5,
        "text-offset": [0, 1.35],
        "text-anchor": "top",
        "text-max-width": 12,
      },
      paint: {
        "text-color": "#4c1d95",
        "text-halo-color": "rgba(255,255,255,0.96)",
        "text-halo-width": 1.8,
      },
    });

    // Ciclovías OSM (LineString)
    map.addLayer({
      id: "pois-ciclovias-line",
      type: "line",
      source: "pois-ciclovias",
      layout: { visibility: "none", "line-join": "round", "line-cap": "round" },
      paint: {
        "line-color": "#0891b2",
        "line-width": ["interpolate", ["linear"], ["zoom"], 10, 1.3, 14, 2.8],
        "line-opacity": 0.85,
      },
    });

    // Transporte extra: EFE Tren Nos (operativo) + Futuro Metro/EFE
    map.addLayer({
      id: "pois-transporte-futuro",
      type: "circle",
      source: "pois-transporte-extra",
      filter: ["==", ["get", "categoria"], "transporte_futuro"],
      layout: { visibility: "none" },
      paint: {
        "circle-radius": ["interpolate", ["linear"], ["zoom"], 10, 3.0, 14, 5.2],
        "circle-color": "#ffffff",
        "circle-stroke-color": "#7c3aed",
        "circle-stroke-width": 2.0,
        "circle-opacity": 0.92,
      },
    });
    map.addLayer({
      id: "pois-tren-efe",
      type: "circle",
      source: "pois-transporte-extra",
      filter: ["==", ["get", "categoria"], "tren_efe"],
      layout: { visibility: "none" },
      paint: {
        "circle-radius": ["interpolate", ["linear"], ["zoom"], 10, 4.0, 14, 6.5],
        "circle-color": "#7c3aed",
        "circle-stroke-color": "#ffffff",
        "circle-stroke-width": 1.6,
      },
    });

    // Destinos laborales / estudio ("Mi trabajo")
    map.addLayer({
      id: "commute-destinations-halo",
      type: "circle",
      source: "commute-destinations",
      paint: {
        "circle-radius": 13,
        "circle-color": "rgba(15, 118, 110, 0.22)",
        "circle-stroke-color": "#0f766e",
        "circle-stroke-width": 1.6,
      },
    });
    map.addLayer({
      id: "commute-destinations-pin",
      type: "circle",
      source: "commute-destinations",
      paint: {
        "circle-radius": 7,
        "circle-color": "#0f766e",
        "circle-stroke-color": "#ffffff",
        "circle-stroke-width": 2.2,
      },
    });
    map.addLayer({
      id: "commute-destinations-label",
      type: "symbol",
      source: "commute-destinations",
      layout: {
        "text-field": ["get", "label"],
        "text-size": 10.5,
        "text-offset": [0, -1.3],
        "text-anchor": "bottom",
      },
      paint: {
        "text-color": "#115e59",
        "text-halo-color": "rgba(255,255,255,0.96)",
        "text-halo-width": 1.8,
      },
    });

    // Pick-mode preview marker
    map.addLayer({
      id: "pick-preview-pin",
      type: "circle",
      source: "pick-preview",
      paint: {
        "circle-radius": 8,
        "circle-color": "#ec4899",
        "circle-stroke-color": "#ffffff",
        "circle-stroke-width": 2.4,
      },
    });

    // Click & Hover handlers
    const showZonePopup = (
      e: maplibregl.MapLayerMouseEvent,
      title: string,
      subtitle: string,
      ev: EvaluatedZone
    ) => {
      const m = metricRef.current;
      const p = prefsRef.current;
      const priceText =
        p.operacion === "arriendo"
          ? `${formatCLP(ev.precioTotalEstimado)}/mes`
          : formatUF(ev.precioTotalEstimado);
      const html = `
        <div style="min-width:165px">
          <div style="font-weight:700;color:#0f172a">${escapeHtml(title)}</div>
          ${subtitle ? `<div style="font-size:11px;color:#475569;margin-bottom:3px">${escapeHtml(subtitle)}</div>` : ""}
          <div style="display:flex;justify-content:space-between;gap:10px;margin-top:2px">
            <span style="color:#64748b">Puntaje total</span>
            <strong style="font-family:monospace">${ev.scoreTotal.toFixed(1)}</strong>
          </div>
          ${
            m !== "score_total"
              ? `<div style="display:flex;justify-content:space-between;gap:10px">
                   <span style="color:#64748b">${escapeHtml(METRIC_LABELS[m].split(" (")[0])}</span>
                   <strong style="font-family:monospace">${ev.metricMap[m].toFixed(1)}</strong>
                 </div>`
              : ""
          }
          <div style="display:flex;justify-content:space-between;gap:10px">
            <span style="color:#64748b">Est. ${p.superficieM2} m²</span>
            <strong>${escapeHtml(priceText)}</strong>
          </div>
        </div>
      `;
      popupRef.current?.setLngLat(e.lngLat).setHTML(html).addTo(map);
    };

    const showPoiPopup = (e: maplibregl.MapLayerMouseEvent, title: string, detail: string) => {
      const html = `
        <div>
          <div style="font-weight:700;color:#0f172a">${escapeHtml(title)}</div>
          <div style="font-size:11px;color:#475569">${escapeHtml(detail)}</div>
        </div>
      `;
      popupRef.current?.setLngLat(e.lngLat).setHTML(html).addTo(map);
    };

    // Intercept map clicks in pickMode
    map.on("click", (e) => {
      if (pickModeRef.current) {
        onMapPickRef.current(e.lngLat.lng, e.lngLat.lat);
      }
    });

    map.on("click", "user-properties-pin", (e) => {
      if (pickModeRef.current) return;
      const feat = e.features?.[0];
      if (!feat) return;
      const id = String(feat.properties?.id);
      const up = propsByIdRef.current.get(id);
      if (up) {
        e.originalEvent.stopPropagation();
        onSelectPropertyRef.current(up);
      }
    });

    map.on("mousemove", "user-properties-pin", (e) => {
      if (pickModeRef.current) return;
      map.getCanvas().style.cursor = "pointer";
      const feat = e.features?.[0];
      if (!feat) return;
      const id = String(feat.properties?.id);
      const up = propsByIdRef.current.get(id);
      if (up) {
        const pr = up.operacion === "arriendo" ? `${formatCLP(up.precioValor)}/mes` : formatUF(up.precioValor);
        showPoiPopup(e, up.titulo, `Mi Propiedad · ${up.comuna} · ${pr}`);
      }
    });

    map.on("mouseleave", "user-properties-pin", () => {
      map.getCanvas().style.cursor = pickModeRef.current ? "crosshair" : "";
      popupRef.current?.remove();
    });

    map.on("click", "comunas-fill", (e) => {
      if (pickModeRef.current) return;
      const propHits = map.queryRenderedFeatures(e.point, { layers: ["user-properties-pin"] });
      if (propHits.length > 0) return;
      const feat = e.features?.[0];
      if (!feat) return;
      const cod = Number(feat.properties?.cod_comuna);
      const props = comunaByIdRef.current.get(cod);
      if (props) onSelectComunaRef.current(props);
    });

    map.on("click", "hexagons-fill", (e) => {
      if (pickModeRef.current) return;
      const propHits = map.queryRenderedFeatures(e.point, { layers: ["user-properties-pin"] });
      if (propHits.length > 0) return;
      const feat = e.features?.[0];
      if (!feat) return;
      const hid = String(feat.properties?.hex_id);
      const props = hexByIdRef.current.get(hid);
      if (props) onSelectHexRef.current(props);
    });

    map.on("mousemove", "comunas-fill", (e) => {
      map.getCanvas().style.cursor = "pointer";
      const feat = e.features?.[0];
      if (!feat) return;
      const cod = Number(feat.properties?.cod_comuna);
      const props = comunaByIdRef.current.get(cod);
      const ev = comunaEvalRef.current.get(cod);
      if (props && ev) {
        showZonePopup(e, props.comuna, `Comuna · ${props.hex_count} micro-zonas`, ev);
      }
    });

    map.on("mouseleave", "comunas-fill", () => {
      map.getCanvas().style.cursor = "";
      popupRef.current?.remove();
    });

    map.on("mousemove", "hexagons-fill", (e) => {
      map.getCanvas().style.cursor = "pointer";
      const feat = e.features?.[0];
      if (!feat) return;
      const hid = String(feat.properties?.hex_id);
      const props = hexByIdRef.current.get(hid);
      const ev = hexEvalRef.current.get(hid);
      if (props && ev) {
        const sub = `Metro ${props.metro_cercano} (${formatMeters(props.metro_dist_m)})${
          props.metro_cercano_comb ? " · Comb." : ""
        }`;
        showZonePopup(e, props.comuna, sub, ev);
      }
    });

    map.on("mouseleave", "hexagons-fill", () => {
      map.getCanvas().style.cursor = "";
      popupRef.current?.remove();
    });

    const poiHandlers: Array<[string, (p: Record<string, unknown>) => [string, string]]> = [
      [
        "pois-metro-comb",
        (p) => [`Metro ${String(p.nombre)}`, `Combinación ${String(p.lineas_comb || "")}`],
      ],
      ["pois-metro-regular", (p) => [`Metro ${String(p.nombre)}`, "Estación de 1 línea"]],
      [
        "pois-tren-efe",
        (p) => [
          `EFE Tren Nos · ${String(p.nombre)}`,
          p.es_combinacion ? `Combinación ${String(p.lineas_comb || "")}` : "Operativo con tarjeta bip!",
        ],
      ],
      [
        "pois-transporte-futuro",
        (p) => [
          `${String(p.nombre)} (Proyecto futuro)`,
          `${String(p.linea || "")} · ${String(p.estado || "")} (${String(p.horizonte || "")})`,
        ],
      ],
      [
        "pois-ciclovias-line",
        (p) => [String(p.nombre || "Ciclovía"), p.superficie ? `Superficie: ${String(p.superficie)}` : "Red ciclovía OSM"],
      ],
      [
        "pois-salud-circle",
        (p) => [String(p.nombre), String(p.subcategoria || p.categoria || "Salud")],
      ],
      [
        "pois-educacion-circle",
        (p) => {
          const depe = String(p.subcategoria || "");
          const nivel = String(p.nivel_escolar || "");
          const qTier = String(p.nivel_calidad || "Sin evaluación");
          const parts = [depe, nivel].filter(Boolean);
          if (typeof p.calidad_score === "number") {
            parts.push(`Calidad ${qTier} (${Math.round(p.calidad_score)}/100)`);
          } else {
            parts.push(qTier);
          }
          if (typeof p.paes_prom === "number") {
            parts.push(`PAES ${Math.round(p.paes_prom)}`);
          }
          if (typeof p.sned_efectiv === "number") {
            const snedStr = `SNED ${p.sned_efectiv.toFixed(1).replace(".", ",")}`;
            parts.push(p.sned_excelencia ? `${snedStr} · Exc. ${String(p.sned_excelencia)}` : snedStr);
          }
          return [String(p.nombre), parts.join(" · ")];
        },
      ],
      [
        "pois-parvularia-circle",
        (p) => [
          String(p.nombre),
          `${p.tiene_sala_cuna && p.tiene_jardin ? "Sala Cuna + Jardín" : p.tiene_sala_cuna ? "Sala Cuna" : "Jardín Infantil"} · ${String(p.subcategoria || "")}`,
        ],
      ],
      [
        "pois-servicios-circle",
        (p) => [String(p.nombre), String(p.categoria || "Servicio")],
      ],
    ];

    for (const [layerId, fmt] of poiHandlers) {
      map.on("mousemove", layerId, (e) => {
        map.getCanvas().style.cursor = "pointer";
        const feat = e.features?.[0];
        if (!feat || !feat.properties) return;
        const [t, d] = fmt(feat.properties as Record<string, unknown>);
        showPoiPopup(e, t, d);
      });
      map.on("mouseleave", layerId, () => {
        map.getCanvas().style.cursor = "";
        popupRef.current?.remove();
      });
    }
  };

  // Initialize MapLibre once
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    maplibregl.setWorkerUrl("/maplibre-gl-worker.mjs");

    const map = new maplibregl.Map({
      container: containerRef.current,
      style: CARTO_POSITRON_STYLE,
      center: [-70.648, -33.448],
      zoom: 10.8,
      minZoom: 9.5,
      maxZoom: 16.5,
      attributionControl: { compact: true },
    });

    map.addControl(new maplibregl.NavigationControl({ showCompass: false }), "bottom-right");
    popupRef.current = new maplibregl.Popup({
      closeButton: false,
      closeOnClick: false,
      className: "hogar-popup",
      offset: 12,
    });

    let switchedFallback = false;
    const handleStyleError = (ev: maplibregl.ErrorEvent) => {
      if (!switchedFallback && !map.isStyleLoaded() && ev?.error) {
        const msg = String((ev.error as Error)?.message ?? ev.error ?? "");
        if (!msg.toLowerCase().includes("worker")) {
          switchedFallback = true;
          map.setStyle(OSM_FALLBACK_STYLE);
        }
      }
    };
    map.on("error", handleStyleError);

    const handleZoom = () => {
      const z = map.getZoom();
      const mode = scaleModeRef.current;
      const eff: EffectiveScale =
        mode === "comunas" ? "comunas" : mode === "micro" ? "micro" : z >= ZOOM_THRESHOLD ? "micro" : "comunas";
      onScaleChangeRef.current(eff, z);
    };

    map.on("load", () => {
      applyDataAndLayers(map, datasetsRef.current);
      setMapReady(true);
      handleZoom();
    });

    map.on("style.load", () => {
      if (switchedFallback && !map.getSource("comunas")) {
        applyDataAndLayers(map, datasetsRef.current);
        setMapReady(true);
        handleZoom();
      }
    });

    map.on("zoom", handleZoom);
    mapRef.current = map;

    return () => {
      popupRef.current?.remove();
      map.remove();
      mapRef.current = null;
      setMapReady(false);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Sync effective scale visibility whenever zoom or scaleMode changes
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady || !map.getLayer("comunas-fill")) return;

    const applyVisibility = () => {
      const z = map.getZoom();
      const eff: EffectiveScale =
        scaleMode === "comunas"
          ? "comunas"
          : scaleMode === "micro"
          ? "micro"
          : z >= ZOOM_THRESHOLD
          ? "micro"
          : "comunas";
      onScaleChangeRef.current(eff, z);

      map.setLayoutProperty("comunas-fill", "visibility", eff === "comunas" ? "visible" : "none");
      map.setLayoutProperty("comunas-label", "visibility", eff === "comunas" ? "visible" : "none");
      map.setLayoutProperty("hexagons-fill", "visibility", eff === "micro" ? "visible" : "none");
      map.setLayoutProperty("hexagons-line", "visibility", eff === "micro" ? "visible" : "none");

      if (eff === "micro") {
        map.setPaintProperty("comunas-line", "line-dasharray", [4, 2]);
      } else {
        map.setPaintProperty("comunas-line", "line-dasharray", [1, 0]);
      }
    };

    applyVisibility();
    map.on("zoomend", applyVisibility);
    return () => {
      map.off("zoomend", applyVisibility);
    };
  }, [mapReady, scaleMode]);

  // Update feature-state for comunas & hexagons on preferences/metric/selection change
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady || !map.getSource("comunas")) return;

    for (const [cod, ev] of comunaEvalMap.entries()) {
      map.setFeatureState(
        { source: "comunas", id: cod },
        {
          metricValue: ev.metricMap[heatmapMetric],
          dimmed: (prefs.soloEnPresupuesto && !ev.calzaPresupuesto) || !ev.cumpleMaxMinutos,
          selected: selected?.kind === "comuna" && selected.id === cod,
        }
      );
    }

    for (const [hid, ev] of hexEvalMap.entries()) {
      map.setFeatureState(
        { source: "hexagons", id: hid },
        {
          metricValue: ev.metricMap[heatmapMetric],
          dimmed: (prefs.soloEnPresupuesto && !ev.calzaPresupuesto) || !ev.cumpleMaxMinutos,
          selected:
            (selected?.kind === "micro" && selected.id === hid) ||
            (selected?.kind === "property" && selected.hex.hex_id === hid),
        }
      );
    }
  }, [mapReady, comunaEvalMap, hexEvalMap, heatmapMetric, prefs.soloEnPresupuesto, selected]);

  // Sync toggleable POI layers
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady || !map.getLayer("pois-metro-regular")) return;

    const metroVis = layers.metro ? "visible" : "none";
    map.setLayoutProperty("pois-metro-regular", "visibility", metroVis);
    map.setLayoutProperty("pois-metro-comb", "visibility", metroVis);
    map.setLayoutProperty("pois-metro-comb-halo", "visibility", metroVis);
    map.setLayoutProperty("pois-metro-comb-label", "visibility", metroVis);
    const futVis = layers.transporteFuturo ? "visible" : "none";
    map.setLayoutProperty("pois-tren-efe", "visibility", futVis);
    map.setLayoutProperty("pois-transporte-futuro", "visibility", futVis);
    map.setLayoutProperty("pois-ciclovias-line", "visibility", layers.ciclovias ? "visible" : "none");
    map.setLayoutProperty("pois-salud-circle", "visibility", layers.salud ? "visible" : "none");
    map.setLayoutProperty("pois-educacion-circle", "visibility", layers.educacion ? "visible" : "none");
    map.setLayoutProperty("pois-parvularia-circle", "visibility", layers.parvularia ? "visible" : "none");
    map.setLayoutProperty("pois-servicios-circle", "visibility", layers.servicios ? "visible" : "none");
  }, [mapReady, layers]);

  // Sync selection rings (500 m & 1 km)
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;
    const src = map.getSource("selection-rings") as GeoJSONSource | undefined;
    if (!src) return;

    if (!selected || !layers.radios) {
      src.setData({ type: "FeatureCollection", features: [] });
      return;
    }

    const { lon, lat } =
      selected.kind === "property" ? selected.property : selected.props;
    const features: GeoJSON.Feature[] = [
      {
        type: "Feature",
        properties: { kind: "r1000" },
        geometry: { type: "Polygon", coordinates: [makeCirclePolygon(lon, lat, 1000)] },
      },
      {
        type: "Feature",
        properties: { kind: "r500" },
        geometry: { type: "Polygon", coordinates: [makeCirclePolygon(lon, lat, 500)] },
      },
      {
        type: "Feature",
        properties: { kind: "center" },
        geometry: { type: "Point", coordinates: [lon, lat] },
      },
    ];
    src.setData({ type: "FeatureCollection", features });
  }, [mapReady, selected, layers.radios]);

  // Sync user properties violet pins
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;
    const src = map.getSource("user-properties") as GeoJSONSource | undefined;
    if (!src) return;
    const features: GeoJSON.Feature[] = userProperties.map((up) => ({
      type: "Feature",
      properties: { id: up.id, titulo: up.titulo },
      geometry: { type: "Point", coordinates: [up.lon, up.lat] },
    }));
    src.setData({ type: "FeatureCollection", features });
  }, [mapReady, userProperties]);

  // Sync work/study commute destination pins
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;
    const src = map.getSource("commute-destinations") as GeoJSONSource | undefined;
    if (!src) return;
    const features: GeoJSON.Feature[] = commuteDestinations.map((d) => ({
      type: "Feature",
      properties: { id: d.id, label: `[Destino] ${d.label} (${d.modo === "tp" ? "TP" : "Auto"})` },
      geometry: { type: "Point", coordinates: [d.lon, d.lat] },
    }));
    src.setData({ type: "FeatureCollection", features });
  }, [mapReady, commuteDestinations]);

  // Sync pick mode cursor and preview pin
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;
    map.getCanvas().style.cursor = pickMode ? "crosshair" : "";
    const src = map.getSource("pick-preview") as GeoJSONSource | undefined;
    if (!src) return;
    if (!pickedCoords) {
      src.setData({ type: "FeatureCollection", features: [] });
      return;
    }
    src.setData({
      type: "FeatureCollection",
      features: [
        {
          type: "Feature",
          properties: {},
          geometry: { type: "Point", coordinates: [pickedCoords.lon, pickedCoords.lat] },
        },
      ],
    });
  }, [mapReady, pickMode, pickedCoords]);

  // Fly to focusTarget when user clicks a ranking item or "Ver micro-zonas aquí"
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady || !focusTarget) return;
    map.flyTo({
      center: [focusTarget.lon, focusTarget.lat],
      zoom: focusTarget.zoom,
      duration: 850,
    });
  }, [mapReady, focusTarget]);

  return <div ref={containerRef} className="h-full w-full" />;
}
