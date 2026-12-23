"use client";

import { useMemo, useState } from "react";
import { Search, TrainFront, Scale, Check } from "lucide-react";
import { formatCLP, formatMeters, formatUF, scoreBadgeClass } from "@/lib/scoring";
import type {
  ComunaProps,
  EffectiveScale,
  EvaluatedZone,
  HexagonProps,
  SearchPreferences,
  SelectedZone,
} from "@/lib/types";

interface RankingComunaItem {
  props: ComunaProps;
  evalData: EvaluatedZone;
}

interface RankingHexItem {
  props: HexagonProps;
  evalData: EvaluatedZone;
}

interface RankingListProps {
  comunaItems: RankingComunaItem[];
  hexItems: RankingHexItem[];
  prefs: SearchPreferences;
  selected: SelectedZone | null;
  activeScale: EffectiveScale;
  compareKeys: Set<string>;
  compareFull: boolean;
  onSelectComuna: (props: ComunaProps) => void;
  onSelectHex: (props: HexagonProps) => void;
  onToggleCompareComuna: (props: ComunaProps) => void;
  onToggleCompareHex: (props: HexagonProps) => void;
}

export function RankingList({
  comunaItems,
  hexItems,
  prefs,
  selected,
  activeScale,
  compareKeys,
  compareFull,
  onSelectComuna,
  onSelectHex,
  onToggleCompareComuna,
  onToggleCompareHex,
}: RankingListProps) {
  const [tab, setTab] = useState<"comunas" | "micro">(activeScale === "micro" ? "micro" : "comunas");
  const [query, setQuery] = useState("");
  const [comunaFilter, setComunaFilter] = useState<string>("all");

  const comunaOptions = useMemo(() => {
    return [...comunaItems]
      .map((i) => ({ cod: i.props.cod_comuna, name: i.props.comuna }))
      .sort((a, b) => a.name.localeCompare(b.name, "es"));
  }, [comunaItems]);

  const filteredComunas = useMemo(() => {
    const q = query.trim().toLowerCase();
    return [...comunaItems]
      .filter((i) => !q || i.props.comuna.toLowerCase().includes(q))
      .filter((i) => !prefs.soloEnPresupuesto || i.evalData.calzaPresupuesto)
      .filter((i) => i.evalData.cumpleMaxMinutos)
      .sort((a, b) => b.evalData.scoreTotal - a.evalData.scoreTotal);
  }, [comunaItems, query, prefs.soloEnPresupuesto]);

  const filteredHex = useMemo(() => {
    const q = query.trim().toLowerCase();
    return [...hexItems]
      .filter((i) => comunaFilter === "all" || String(i.props.cod_comuna) === comunaFilter)
      .filter(
        (i) =>
          !q ||
          i.props.comuna.toLowerCase().includes(q) ||
          i.props.metro_cercano.toLowerCase().includes(q) ||
          i.props.metro_comb_cercano.toLowerCase().includes(q)
      )
      .filter((i) => !prefs.soloEnPresupuesto || i.evalData.calzaPresupuesto)
      .filter((i) => i.evalData.cumpleMaxMinutos)
      .sort((a, b) => b.evalData.scoreTotal - a.evalData.scoreTotal)
      .slice(0, 40);
  }, [hexItems, comunaFilter, query, prefs.soloEnPresupuesto]);

  const formatTotal = (val: number) =>
    prefs.operacion === "arriendo" ? `${formatCLP(val)}/mes` : formatUF(val);

  return (
    <div className="flex flex-col gap-2.5">
      <div className="flex rounded-lg bg-slate-100 p-0.5">
        <button
          type="button"
          onClick={() => setTab("comunas")}
          className={`flex-1 rounded-md px-2 py-1.5 text-xs font-medium transition ${
            tab === "comunas" ? "bg-white text-slate-900 shadow-sm" : "text-slate-600 hover:text-slate-900"
          }`}
        >
          Comunas ({filteredComunas.length})
        </button>
        <button
          type="button"
          onClick={() => setTab("micro")}
          className={`flex-1 rounded-md px-2 py-1.5 text-xs font-medium transition ${
            tab === "micro" ? "bg-white text-slate-900 shadow-sm" : "text-slate-600 hover:text-slate-900"
          }`}
        >
          Top Micro ({filteredHex.length})
        </button>
      </div>

      <div className="space-y-1.5">
        <div className="relative">
          <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-slate-400" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={tab === "comunas" ? "Buscar comuna..." : "Buscar comuna o estación Metro..."}
            className="w-full rounded-lg border border-slate-200 bg-white py-1.5 pl-8 pr-2.5 text-xs text-slate-800 placeholder:text-slate-400 focus:border-emerald-500 focus:outline-none"
          />
        </div>
        {tab === "micro" && (
          <select
            value={comunaFilter}
            onChange={(e) => setComunaFilter(e.target.value)}
            className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-700 focus:border-emerald-500 focus:outline-none"
          >
            <option value="all">Todas las comunas (37)</option>
            {comunaOptions.map((c) => (
              <option key={c.cod} value={String(c.cod)}>
                {c.name}
              </option>
            ))}
          </select>
        )}
      </div>

      <div className="space-y-1.5">
        {tab === "comunas" ? (
          filteredComunas.length === 0 ? (
            <p className="rounded-lg border border-dashed border-slate-200 p-4 text-center text-xs text-slate-500">
              No hay comunas que coincidan con tu filtro.
            </p>
          ) : (
            filteredComunas.map((item, idx) => {
              const isSelected = selected?.kind === "comuna" && selected.id === item.props.cod_comuna;
              const diff = item.evalData.diffPresupuestoPct;
              const inCompare = compareKeys.has(`comuna:${item.props.cod_comuna}`);
              return (
                <div
                  key={item.props.cod_comuna}
                  onClick={() => onSelectComuna(item.props)}
                  className={`cursor-pointer rounded-xl border p-2.5 text-left transition ${
                    isSelected
                      ? "border-emerald-600 bg-emerald-50/60 ring-1 ring-emerald-600/30"
                      : "border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50"
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="font-mono text-[10px] font-semibold text-slate-400">#{idx + 1}</span>
                        <span className="truncate text-xs font-semibold text-slate-900">
                          {item.props.comuna}
                        </span>
                      </div>
                      <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-slate-600">
                        <span className="font-medium">{formatTotal(item.evalData.precioTotalEstimado)}</span>
                        <span
                          className={`rounded px-1 py-0.2 text-[10px] font-medium ${
                            diff <= 0 ? "bg-emerald-100 text-emerald-800" : "bg-rose-100 text-rose-700"
                          }`}
                        >
                          {diff <= 0 ? `${Math.round(diff)}%` : `+${Math.round(diff)}%`}
                        </span>
                        {item.evalData.commuteResult && (
                          <span className="rounded bg-indigo-50 px-1 py-0.2 text-[10px] font-semibold text-indigo-700">
                            ~{Math.round(item.evalData.commuteResult.minPunta)} min
                          </span>
                        )}
                      </div>
                    </div>
                    <span
                      className={`shrink-0 rounded-lg px-2 py-1 font-mono text-xs font-bold ${scoreBadgeClass(
                        item.evalData.scoreTotal
                      )}`}
                    >
                      {item.evalData.scoreTotal.toFixed(1)}
                    </span>
                  </div>
                  <div className="mt-2 flex items-center justify-between gap-2 border-t border-slate-100 pt-1.5 text-[10px] text-slate-500">
                    <div className="flex items-center gap-2">
                      <span>
                        Seg <strong className="text-slate-800">{Math.round(item.evalData.metricMap.score_seguridad)}</strong>
                      </span>
                      <span>
                        Trans <strong className="text-slate-800">{Math.round(item.evalData.metricMap.score_transporte)}</strong>
                      </span>
                      <span>
                        Edu <strong className="text-slate-800">{Math.round(item.evalData.metricMap.score_educacion)}</strong>
                      </span>
                      <span>
                        Serv <strong className="text-slate-800">{Math.round(item.evalData.metricMap.score_servicios)}</strong>
                      </span>
                    </div>
                    <button
                      type="button"
                      disabled={!inCompare && compareFull}
                      onClick={(e) => {
                        e.stopPropagation();
                        onToggleCompareComuna(item.props);
                      }}
                      title={inCompare ? "Quitar del comparador" : "Agregar al comparador (máx. 3)"}
                      className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-semibold transition ${
                        inCompare
                          ? "bg-emerald-600 text-white"
                          : "bg-slate-100 text-slate-600 hover:bg-slate-200 disabled:opacity-40"
                      }`}
                    >
                      {inCompare ? <Check className="h-2.5 w-2.5" /> : <Scale className="h-2.5 w-2.5" />}
                      {inCompare ? "En comp." : "Comparar"}
                    </button>
                  </div>
                </div>
              );
            })
          )
        ) : filteredHex.length === 0 ? (
          <p className="rounded-lg border border-dashed border-slate-200 p-4 text-center text-xs text-slate-500">
            No hay micro-zonas dentro de este filtro.
          </p>
        ) : (
          filteredHex.map((item, idx) => {
            const isSelected = selected?.kind === "micro" && selected.id === item.props.hex_id;
            const diff = item.evalData.diffPresupuestoPct;
            const inCompare = compareKeys.has(`micro:${item.props.hex_id}`);
            return (
              <div
                key={item.props.hex_id}
                onClick={() => onSelectHex(item.props)}
                className={`cursor-pointer rounded-xl border p-2.5 text-left transition ${
                  isSelected
                    ? "border-emerald-600 bg-emerald-50/60 ring-1 ring-emerald-600/30"
                    : "border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50"
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="font-mono text-[10px] font-semibold text-slate-400">#{idx + 1}</span>
                      <span className="truncate text-xs font-semibold text-slate-900">
                        {item.props.comuna}
                      </span>
                    </div>
                    <div className="mt-0.5 flex items-center gap-1 truncate text-[11px] text-slate-600">
                      <TrainFront className="h-3 w-3 shrink-0 text-slate-400" />
                      <span className="truncate">
                        {item.props.metro_cercano} ({formatMeters(item.props.metro_dist_m)})
                      </span>
                      {item.props.metro_cercano_comb && (
                        <span className="shrink-0 rounded bg-amber-100 px-1 text-[9px] font-semibold text-amber-800">
                          Comb.
                        </span>
                      )}
                    </div>
                    <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] text-slate-600">
                      <span className="font-medium">{formatTotal(item.evalData.precioTotalEstimado)}</span>
                      <span
                        className={`rounded px-1 text-[10px] font-medium ${
                          diff <= 0 ? "bg-emerald-100 text-emerald-800" : "bg-rose-100 text-rose-700"
                        }`}
                      >
                        {diff <= 0 ? `${Math.round(diff)}%` : `+${Math.round(diff)}%`}
                      </span>
                      {item.evalData.commuteResult && (
                        <span className="rounded bg-indigo-50 px-1 text-[10px] font-semibold text-indigo-700">
                          ~{Math.round(item.evalData.commuteResult.minPunta)} min
                        </span>
                      )}
                    </div>
                  </div>
                  <span
                    className={`shrink-0 rounded-lg px-2 py-1 font-mono text-xs font-bold ${scoreBadgeClass(
                      item.evalData.scoreTotal
                    )}`}
                  >
                    {item.evalData.scoreTotal.toFixed(1)}
                  </span>
                </div>
                <div className="mt-2 flex items-center justify-between gap-2 border-t border-slate-100 pt-1.5 text-[10px] text-slate-500">
                  <div className="flex items-center gap-2">
                    <span>
                      Seg <strong className="text-slate-800">{Math.round(item.evalData.metricMap.score_seguridad)}</strong>
                    </span>
                    <span>
                      Trans <strong className="text-slate-800">{Math.round(item.evalData.metricMap.score_transporte)}</strong>
                    </span>
                    <span>
                      Edu <strong className="text-slate-800">{Math.round(item.evalData.metricMap.score_educacion)}</strong>
                    </span>
                    <span>
                      Serv <strong className="text-slate-800">{Math.round(item.evalData.metricMap.score_servicios)}</strong>
                    </span>
                  </div>
                  <button
                    type="button"
                    disabled={!inCompare && compareFull}
                    onClick={(e) => {
                      e.stopPropagation();
                      onToggleCompareHex(item.props);
                    }}
                    title={inCompare ? "Quitar del comparador" : "Agregar al comparador (máx. 3)"}
                    className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-semibold transition ${
                      inCompare
                        ? "bg-emerald-600 text-white"
                        : "bg-slate-100 text-slate-600 hover:bg-slate-200 disabled:opacity-40"
                    }`}
                  >
                    {inCompare ? <Check className="h-2.5 w-2.5" /> : <Scale className="h-2.5 w-2.5" />}
                    {inCompare ? "En comp." : "Comparar"}
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
