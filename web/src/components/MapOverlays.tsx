"use client";

import { useState } from "react";
import { Layers, ChevronDown } from "lucide-react";
import { METRIC_LABELS } from "@/lib/scoring";
import type {
  DatasetMetadata,
  EffectiveScale,
  HeatmapMetric,
  LayerVisibility,
  ScaleMode,
} from "@/lib/types";

interface MapOverlaysProps {
  scaleMode: ScaleMode;
  effectiveScale: EffectiveScale;
  currentZoom: number;
  onScaleModeChange: (mode: ScaleMode) => void;
  heatmapMetric: HeatmapMetric;
  onHeatmapMetricChange: (metric: HeatmapMetric) => void;
  layers: LayerVisibility;
  onToggleLayer: (key: keyof LayerVisibility) => void;
  metadata: DatasetMetadata;
}

const HEATMAP_OPTIONS: HeatmapMetric[] = [
  "score_total",
  "score_precio",
  "score_seguridad",
  "score_transporte",
  "score_educacion",
  "score_calidad_colegios",
  "score_salud",
  "score_servicios",
];

export function MapOverlays({
  scaleMode,
  effectiveScale,
  currentZoom,
  onScaleModeChange,
  heatmapMetric,
  onHeatmapMetricChange,
  layers,
  onToggleLayer,
  metadata,
}: MapOverlaysProps) {
  const [layersOpen, setLayersOpen] = useState(false);

  return (
    <>
      {/* Top-left controls: scale & heatmap metric */}
      <div className="pointer-events-auto absolute left-3 top-3 z-10 flex flex-wrap items-center gap-2">
        <div className="flex items-center gap-1 rounded-xl border border-slate-200/90 bg-white/95 p-1 shadow-md backdrop-blur">
          {(["auto", "comunas", "micro"] as ScaleMode[]).map((mode) => (
            <button
              key={mode}
              type="button"
              onClick={() => onScaleModeChange(mode)}
              className={`rounded-lg px-2.5 py-1 text-xs font-medium transition ${
                scaleMode === mode
                  ? "bg-slate-900 text-white shadow-sm"
                  : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
              }`}
            >
              {mode === "auto" ? "Auto" : mode === "comunas" ? "Comunas" : "Micro"}
            </button>
          ))}
          <span className="ml-1 hidden border-l border-slate-200 pl-2 pr-1.5 font-mono text-[10px] text-slate-500 sm:inline">
            z{currentZoom.toFixed(1)} · {effectiveScale === "micro" ? "Hex" : "Macro"}
          </span>
        </div>

        <select
          value={heatmapMetric}
          onChange={(e) => onHeatmapMetricChange(e.target.value as HeatmapMetric)}
          aria-label="Capa de mapa de calor"
          className="rounded-xl border border-slate-200/90 bg-white/95 px-3 py-1.5 text-xs font-medium text-slate-800 shadow-md backdrop-blur focus:border-emerald-500 focus:outline-none"
        >
          {HEATMAP_OPTIONS.map((m) => (
            <option key={m} value={m}>
              Calor: {METRIC_LABELS[m]}
            </option>
          ))}
        </select>
      </div>

      {/* Top-right collapsible layers popover */}
      <div className="pointer-events-auto absolute right-3 top-3 z-10 flex flex-col items-end">
        <button
          type="button"
          onClick={() => setLayersOpen((v) => !v)}
          className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200/90 bg-white/95 px-3 py-1.5 text-xs font-medium text-slate-800 shadow-md backdrop-blur hover:bg-slate-50"
        >
          <Layers className="h-3.5 w-3.5 text-emerald-600" />
          <span>Capas</span>
          <ChevronDown className={`h-3.5 w-3.5 text-slate-400 transition ${layersOpen ? "rotate-180" : ""}`} />
        </button>

        {layersOpen && (
          <div className="mt-2 w-64 rounded-xl border border-slate-200 bg-white/95 p-3 shadow-lg backdrop-blur">
            <div className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
              Puntos de interés y radios
            </div>
            <div className="space-y-2 text-xs text-slate-700">
              <label className="flex cursor-pointer items-center justify-between gap-2">
                <span className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={layers.metro}
                    onChange={() => onToggleLayer("metro")}
                    className="h-3.5 w-3.5 rounded border-slate-300 text-emerald-600"
                  />
                  <span className="flex items-center gap-1.5">
                    <span className="h-2.5 w-2.5 rounded-full bg-rose-600 ring-1 ring-amber-400" />
                    Metro y comb. ({metadata.counts.metro_combinaciones})
                  </span>
                </span>
                <span className="font-mono text-[10px] text-slate-400">{metadata.counts.metro}</span>
              </label>

              <label className="flex cursor-pointer items-center justify-between gap-2">
                <span className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={layers.transporteFuturo}
                    onChange={() => onToggleLayer("transporteFuturo")}
                    className="h-3.5 w-3.5 rounded border-slate-300 text-emerald-600"
                  />
                  <span className="flex items-center gap-1.5">
                    <span className="h-2.5 w-2.5 rounded-full bg-violet-600 ring-1 ring-dashed ring-slate-400" />
                    Tren Nos + Futuro L7–L9/EFE
                  </span>
                </span>
                <span className="font-mono text-[10px] text-slate-400">
                  {(metadata.counts.tren_efe_nos ?? 0) + (metadata.counts.transporte_futuro ?? 0)}
                </span>
              </label>

              <label className="flex cursor-pointer items-center justify-between gap-2">
                <span className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={layers.ciclovias}
                    onChange={() => onToggleLayer("ciclovias")}
                    className="h-3.5 w-3.5 rounded border-slate-300 text-emerald-600"
                  />
                  <span className="flex items-center gap-1.5">
                    <span className="h-1 w-3 rounded bg-cyan-600" />
                    Ciclovías ({metadata.counts.ciclovias_km ?? 0} km)
                  </span>
                </span>
                <span className="font-mono text-[10px] text-slate-400">
                  {metadata.counts.ciclovias_tramos ?? 0}
                </span>
              </label>

              <label className="flex cursor-pointer items-center justify-between gap-2">
                <span className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={layers.salud}
                    onChange={() => onToggleLayer("salud")}
                    className="h-3.5 w-3.5 rounded border-slate-300 text-emerald-600"
                  />
                  <span className="flex items-center gap-1.5">
                    <span className="h-2.5 w-2.5 rounded-full bg-sky-600" />
                    Salud (DEIS)
                  </span>
                </span>
                <span className="font-mono text-[10px] text-slate-400">{metadata.counts.salud}</span>
              </label>

              <div>
                <label className="flex cursor-pointer items-center justify-between gap-2">
                  <span className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={layers.educacion}
                      onChange={() => onToggleLayer("educacion")}
                      className="h-3.5 w-3.5 rounded border-slate-300 text-emerald-600"
                    />
                    <span className="flex items-center gap-1.5">
                      <span className="h-2.5 w-2.5 rounded-full bg-indigo-600" />
                      Colegios (PAES + SNED)
                    </span>
                  </span>
                  <span className="font-mono text-[10px] text-slate-400">
                    {metadata.counts.colegios_evaluados}/{metadata.counts.educacion}
                  </span>
                </label>
                <div className="ml-5 mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[9.5px] text-slate-500">
                  <span className="inline-flex items-center gap-1">
                    <span className="h-2 w-2 rounded-full bg-emerald-600" />
                    Alto
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <span className="h-2 w-2 rounded-full bg-indigo-600" />
                    M-Alto
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <span className="h-2 w-2 rounded-full bg-amber-600" />
                    Medio
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <span className="h-2 w-2 rounded-full bg-rose-600" />
                    Bajo
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <span className="h-2 w-2 rounded-full bg-slate-400" />
                    S.E.
                  </span>
                </div>
              </div>

              <label className="flex cursor-pointer items-center justify-between gap-2">
                <span className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={layers.parvularia}
                    onChange={() => onToggleLayer("parvularia")}
                    className="h-3.5 w-3.5 rounded border-slate-300 text-emerald-600"
                  />
                  <span className="flex items-center gap-1.5">
                    <span className="h-2.5 w-2.5 rounded-full bg-pink-600" />
                    Jardines y Salas Cuna
                  </span>
                </span>
                <span className="font-mono text-[10px] text-slate-400">
                  {metadata.counts.jardines_infantiles} ({metadata.counts.salas_cuna} SC)
                </span>
              </label>

              <label className="flex cursor-pointer items-center justify-between gap-2">
                <span className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={layers.servicios}
                    onChange={() => onToggleLayer("servicios")}
                    className="h-3.5 w-3.5 rounded border-slate-300 text-emerald-600"
                  />
                  <span className="flex items-center gap-1.5">
                    <span className="h-2.5 w-2.5 rounded-full bg-emerald-500" />
                    Super / Farma / Parques
                  </span>
                </span>
                <span className="font-mono text-[10px] text-slate-400">
                  {metadata.counts.supermercados + metadata.counts.farmacias + metadata.counts.parques}
                </span>
              </label>

              <div className="border-t border-slate-100 pt-2">
                <label className="flex cursor-pointer items-center gap-2">
                  <input
                    type="checkbox"
                    checked={layers.radios}
                    onChange={() => onToggleLayer("radios")}
                    className="h-3.5 w-3.5 rounded border-slate-300 text-emerald-600"
                  />
                  <span>Radios 500 m / 1 km al seleccionar</span>
                </label>
              </div>
            </div>
            <div className="mt-2.5 border-t border-slate-100 pt-2 text-[10px] text-slate-500">
              <span className="inline-flex items-center gap-1">
                <span className="h-2.5 w-2.5 rounded-full bg-amber-400 ring-1 ring-slate-800" />
                Combinación Metro (doble peso micro)
              </span>
            </div>
          </div>
        )}
      </div>

      {/* Bottom-right legend (clear of Next.js dev indicator, zoom controls, and map attribution) */}
      <div className="pointer-events-auto absolute bottom-8 right-12 z-10 max-w-xs rounded-xl border border-slate-200/90 bg-white/95 px-3 py-2 shadow-md backdrop-blur">
        <div className="mb-1 flex items-center justify-between gap-3 text-[11px] font-semibold text-slate-700">
          <span>{METRIC_LABELS[heatmapMetric]}</span>
          <span className="font-mono text-[10px] font-normal text-slate-400">0–100</span>
        </div>
        <div
          className="h-2 w-full rounded-full"
          style={{
            background: "linear-gradient(90deg, #dc2626 0%, #f97316 28%, #eab308 55%, #10b981 78%, #047857 100%)",
          }}
        />
        <div className="mt-0.5 flex justify-between font-mono text-[10px] text-slate-500">
          <span>15</span>
          <span>38</span>
          <span>58</span>
          <span>76</span>
          <span>92+</span>
        </div>
        <p className="mt-1.5 text-[10px] leading-tight text-slate-500">
          Precios referenciales (Pieza A) · Datos INE/CEAD/DEIS/MINEDUC/OSM
        </p>
      </div>
    </>
  );
}
