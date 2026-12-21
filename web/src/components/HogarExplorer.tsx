"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Building2, SlidersHorizontal, ListOrdered, Loader2, AlertCircle } from "lucide-react";
import { DEFAULT_PREFERENCES, evaluateZone } from "@/lib/scoring";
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
} from "@/lib/types";
import { PreferencesPanel } from "./PreferencesPanel";
import { RankingList } from "./RankingList";
import { SantiagoMap } from "./SantiagoMap";
import { MapOverlays } from "./MapOverlays";
import { ZoneDetailDrawer } from "./ZoneDetailDrawer";

async function fetchJson<T>(url: string): Promise<T> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Error ${res.status} al cargar ${url}`);
  return res.json() as Promise<T>;
}

export function HogarExplorer() {
  const [datasets, setDatasets] = useState<LoadedDatasets | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [prefs, setPrefs] = useState<SearchPreferences>(DEFAULT_PREFERENCES);
  const [sidebarTab, setSidebarTab] = useState<"filtros" | "ranking">("ranking");
  const [scaleMode, setScaleMode] = useState<ScaleMode>("auto");
  const [effectiveScale, setEffectiveScale] = useState<EffectiveScale>("comunas");
  const [currentZoom, setCurrentZoom] = useState(10.8);
  const [heatmapMetric, setHeatmapMetric] = useState<HeatmapMetric>("score_total");
  const [layers, setLayers] = useState<LayerVisibility>({
    metro: true,
    salud: false,
    educacion: false,
    servicios: false,
    radios: true,
  });

  const [selected, setSelected] = useState<SelectedZone | null>(null);
  const [focusTarget, setFocusTarget] = useState<FocusTarget | null>(null);

  useEffect(() => {
    let active = true;
    Promise.all([
      fetchJson<LoadedDatasets["comunas"]>("/data/comunas_gran_santiago.geojson"),
      fetchJson<LoadedDatasets["hexagons"]>("/data/hexagons_gran_santiago.geojson"),
      fetchJson<LoadedDatasets["metro"]>("/data/pois_metro.geojson"),
      fetchJson<LoadedDatasets["salud"]>("/data/pois_salud.geojson"),
      fetchJson<LoadedDatasets["educacion"]>("/data/pois_educacion.geojson"),
      fetchJson<LoadedDatasets["servicios"]>("/data/pois_servicios.geojson"),
      fetchJson<LoadedDatasets["metadata"]>("/data/metadata.json"),
    ])
      .then(([comunas, hexagons, metro, salud, educacion, servicios, metadata]) => {
        if (!active) return;
        setDatasets({ comunas, hexagons, metro, salud, educacion, servicios, metadata });
      })
      .catch((err) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : "No se pudieron cargar los datos.");
      });
    return () => {
      active = false;
    };
  }, []);

  const comunaEvalMap = useMemo(() => {
    const m = new Map<number, EvaluatedZone>();
    if (!datasets) return m;
    for (const f of datasets.comunas.features) {
      m.set(f.properties.cod_comuna, evaluateZone(f.properties, prefs));
    }
    return m;
  }, [datasets, prefs]);

  const hexEvalMap = useMemo(() => {
    const m = new Map<string, EvaluatedZone>();
    if (!datasets) return m;
    for (const f of datasets.hexagons.features) {
      m.set(f.properties.hex_id, evaluateZone(f.properties, prefs));
    }
    return m;
  }, [datasets, prefs]);

  const comunaItems = useMemo(() => {
    if (!datasets) return [];
    return datasets.comunas.features.map((f) => ({
      props: f.properties,
      evalData: comunaEvalMap.get(f.properties.cod_comuna)!,
    }));
  }, [datasets, comunaEvalMap]);

  const hexItems = useMemo(() => {
    if (!datasets) return [];
    return datasets.hexagons.features.map((f) => ({
      props: f.properties,
      evalData: hexEvalMap.get(f.properties.hex_id)!,
    }));
  }, [datasets, hexEvalMap]);

  const selectedEval = useMemo(() => {
    if (!selected) return null;
    if (selected.kind === "comuna") {
      return comunaEvalMap.get(selected.id) ?? null;
    }
    return hexEvalMap.get(selected.id) ?? null;
  }, [selected, comunaEvalMap, hexEvalMap]);

  const handleEffectiveScaleChange = useCallback((scale: EffectiveScale, zoom: number) => {
    setEffectiveScale(scale);
    setCurrentZoom(zoom);
  }, []);

  const handleToggleLayer = useCallback((key: keyof LayerVisibility) => {
    setLayers((prev) => ({ ...prev, [key]: !prev[key] }));
  }, []);

  const handleSelectComuna = useCallback((props: ComunaProps) => {
    setSelected({ kind: "comuna", id: props.cod_comuna, props });
    setFocusTarget({ lon: props.lon, lat: props.lat, zoom: 11.4, nonce: Date.now() });
  }, []);

  const handleSelectHex = useCallback((props: HexagonProps) => {
    setSelected({ kind: "micro", id: props.hex_id, props });
    setFocusTarget({ lon: props.lon, lat: props.lat, zoom: 14.0, nonce: Date.now() });
  }, []);

  const handleZoomToComuna = useCallback((lon: number, lat: number) => {
    setScaleMode("auto");
    setFocusTarget({ lon, lat, zoom: 13.2, nonce: Date.now() });
  }, []);

  if (error) {
    return (
      <div className="flex h-screen flex-col items-center justify-center gap-3 bg-slate-50 p-6 text-center">
        <AlertCircle className="h-10 w-10 text-rose-600" />
        <h1 className="text-lg font-bold text-slate-900">No se pudieron cargar los datos</h1>
        <p className="max-w-md text-sm text-slate-600">{error}</p>
        <p className="text-xs text-slate-500">
          Ejecuta <code className="rounded bg-slate-200 px-1.5 py-0.5">npm run sync-data</code> en{" "}
          <code>web/</code>.
        </p>
      </div>
    );
  }

  if (!datasets) {
    return (
      <div className="flex h-screen flex-col items-center justify-center gap-3 bg-slate-50 p-6">
        <Loader2 className="h-8 w-8 animate-spin text-emerald-600" />
        <div className="text-sm font-medium text-slate-700">
          Cargando Gran Santiago (37 comunas y 2.531 micro-zonas)...
        </div>
      </div>
    );
  }

  const ufClpRef = datasets.metadata.precios_referencia.uf_clp_referencia;

  return (
    <div className="flex h-screen flex-col overflow-hidden bg-slate-50">
      {/* Compact top header */}
      <header className="z-20 flex h-12 shrink-0 items-center justify-between border-b border-slate-200 bg-white px-4">
        <div className="flex items-center gap-2.5">
          <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-emerald-600 text-white">
            <Building2 className="h-4 w-4" />
          </div>
          <div className="leading-tight">
            <h1 className="text-sm font-bold text-slate-900">Hogar Santiago</h1>
            <p className="hidden text-[10px] text-slate-500 sm:block">
              Comparador territorial · Gran Santiago ({datasets.metadata.counts.comunas} comunas ·{" "}
              {datasets.metadata.counts.hexagons.toLocaleString("es-CL")} micro-zonas)
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2 text-[11px] text-slate-500">
          <span className="hidden rounded-full bg-amber-50 px-2.5 py-0.5 font-medium text-amber-800 ring-1 ring-amber-200 md:inline">
            Precios referenciales (Pieza A) · UF ${ufClpRef.toLocaleString("es-CL")}
          </span>
          <span className="rounded-full bg-slate-100 px-2 py-0.5 font-mono text-[10px] text-slate-600">
            ENUSC {datasets.metadata.enusc_periodo} + CEAD {datasets.metadata.cead_periodo}
          </span>
        </div>
      </header>

      {/* Main layout */}
      <div className="relative flex min-h-0 flex-1 flex-col lg:flex-row">
        {/* Left sidebar */}
        <aside className="flex max-h-[42vh] w-full shrink-0 flex-col border-b border-slate-200 bg-white lg:max-h-none lg:w-[340px] lg:border-b-0 lg:border-r">
          <div className="flex shrink-0 border-b border-slate-200 p-2">
            <div className="flex w-full rounded-lg bg-slate-100 p-0.5">
              <button
                type="button"
                onClick={() => setSidebarTab("filtros")}
                className={`inline-flex flex-1 items-center justify-center gap-1.5 rounded-md px-2 py-1.5 text-xs font-medium transition ${
                  sidebarTab === "filtros"
                    ? "bg-white text-slate-900 shadow-sm"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                <SlidersHorizontal className="h-3.5 w-3.5" />
                Lo que busco
              </button>
              <button
                type="button"
                onClick={() => setSidebarTab("ranking")}
                className={`inline-flex flex-1 items-center justify-center gap-1.5 rounded-md px-2 py-1.5 text-xs font-medium transition ${
                  sidebarTab === "ranking"
                    ? "bg-white text-slate-900 shadow-sm"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                <ListOrdered className="h-3.5 w-3.5" />
                Ranking
              </button>
            </div>
          </div>

          <div className="panel-scroll min-h-0 flex-1 overflow-y-auto p-3.5">
            {sidebarTab === "filtros" ? (
              <PreferencesPanel prefs={prefs} onChange={setPrefs} ufClpRef={ufClpRef} />
            ) : (
              <RankingList
                comunaItems={comunaItems}
                hexItems={hexItems}
                prefs={prefs}
                selected={selected}
                activeScale={effectiveScale}
                onSelectComuna={handleSelectComuna}
                onSelectHex={handleSelectHex}
              />
            )}
          </div>
        </aside>

        {/* Center map area */}
        <main className="relative min-h-[320px] flex-1">
          <SantiagoMap
            datasets={datasets}
            comunaEvalMap={comunaEvalMap}
            hexEvalMap={hexEvalMap}
            prefs={prefs}
            heatmapMetric={heatmapMetric}
            scaleMode={scaleMode}
            layers={layers}
            selected={selected}
            focusTarget={focusTarget}
            onEffectiveScaleChange={handleEffectiveScaleChange}
            onSelectComuna={handleSelectComuna}
            onSelectHex={handleSelectHex}
          />
          <MapOverlays
            scaleMode={scaleMode}
            effectiveScale={effectiveScale}
            currentZoom={currentZoom}
            onScaleModeChange={setScaleMode}
            heatmapMetric={heatmapMetric}
            onHeatmapMetricChange={setHeatmapMetric}
            layers={layers}
            onToggleLayer={handleToggleLayer}
            metadata={datasets.metadata}
          />
        </main>

        {/* Right detail drawer */}
        <ZoneDetailDrawer
          selected={selected}
          evaluated={selectedEval}
          prefs={prefs}
          ufClpRef={ufClpRef}
          enuscPeriodo={datasets.metadata.enusc_periodo}
          ceadPeriodo={datasets.metadata.cead_periodo}
          onClose={() => setSelected(null)}
          onZoomToComuna={handleZoomToComuna}
        />
      </div>
    </div>
  );
}
