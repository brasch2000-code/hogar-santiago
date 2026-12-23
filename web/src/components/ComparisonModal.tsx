"use client";

import { useState } from "react";
import {
  X,
  Download,
  Printer,
  Trash2,
  CheckCircle2,
  AlertTriangle,
  Loader2,
  Award,
  SlidersHorizontal,
  Receipt,
  ShieldAlert,
  GraduationCap,
  TrainFront,
  HeartPulse,
  ShoppingBag,
  ExternalLink,
} from "lucide-react";
import {
  buildProsAndCons,
  getCompareItemSubtitle,
  getCompareItemTitle,
  isPropertyEval,
} from "@/lib/properties";
import {
  WEIGHT_KEYS,
  WEIGHT_LABELS,
  formatCLP,
  formatMeters,
  formatUF,
  getNormalizedWeights,
  scoreBadgeClass,
  scoreColorHex,
} from "@/lib/scoring";
import { generateComparisonPdf } from "@/lib/pdfReport";
import type {
  CompareItem,
  DatasetMetadata,
  EvaluatedZone,
  PropertyEvaluation,
  SearchPreferences,
} from "@/lib/types";
import { RadarChart } from "./RadarChart";

interface ComparisonModalProps {
  open: boolean;
  items: Array<{ item: CompareItem; evaluated: EvaluatedZone | PropertyEvaluation }>;
  prefs: SearchPreferences;
  metadata: DatasetMetadata;
  onClose: () => void;
  onRemove: (key: string) => void;
}

export function ComparisonModal({
  open,
  items,
  prefs,
  metadata,
  onClose,
  onRemove,
}: ComparisonModalProps) {
  const [exporting, setExporting] = useState(false);
  const [exportedMsg, setExportedMsg] = useState<string | null>(null);

  if (!open || items.length === 0) return null;

  const sorted = [...items].sort((a, b) => b.evaluated.scoreTotal - a.evaluated.scoreTotal);
  const winner = sorted[0];

  const bestTotal = Math.max(...items.map((x) => x.evaluated.scoreTotal));
  const bestSeg = Math.max(...items.map((x) => x.evaluated.metricMap.score_seguridad));
  const bestTrans = Math.max(...items.map((x) => x.evaluated.metricMap.score_transporte));
  const bestEdu = Math.max(...items.map((x) => x.evaluated.metricMap.score_educacion));
  const bestServ = Math.max(...items.map((x) => x.evaluated.metricMap.score_servicios));

  const norm = getNormalizedWeights(prefs.pesos);
  const ufClpRef = metadata.precios_referencia.uf_clp_referencia;
  const siiPeriodo = metadata.sii_periodo ?? "Reavalúo No Agrícola 2026";
  const gridColsClass =
    items.length === 1
      ? "grid-cols-1"
      : items.length === 2
      ? "grid-cols-1 md:grid-cols-2"
      : "grid-cols-1 md:grid-cols-2 lg:grid-cols-3";

  const radarSeries = items.map(({ item, evaluated }) => {
    return {
      label: getCompareItemTitle(item),
      scores: {
        precio: evaluated.scorePrecio,
        seguridad: evaluated.metricMap.score_seguridad,
        transporte: evaluated.metricMap.score_transporte,
        educacion: evaluated.metricMap.score_educacion,
        salud: evaluated.metricMap.score_salud,
        servicios: evaluated.metricMap.score_servicios,
      },
    };
  });

  const handleDownloadPdf = async () => {
    setExporting(true);
    setExportedMsg(null);
    try {
      const res = await generateComparisonPdf({ items, prefs, metadata });
      setExportedMsg(`PDF descargado: ${res.filename} (${res.pageCount} págs.)`);
    } catch (err) {
      setExportedMsg(err instanceof Error ? `Error al generar PDF: ${err.message}` : "Error al generar PDF.");
    } finally {
      setExporting(false);
    }
  };

  return (
    <div
      style={{ zIndex: 100 }}
      className="fixed inset-0 flex items-center justify-center overflow-y-auto bg-slate-900/55 p-3 backdrop-blur-sm print:static print:bg-white print:p-0"
    >
      <div className="my-auto flex max-h-[90vh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl print:max-h-none print:border-0 print:shadow-none">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50 px-5 py-3.5">
          <div>
            <h2 className="text-base font-bold text-slate-900">
              Comparador Lado a Lado ({items.length}/3)
            </h2>
            <p className="text-xs text-slate-500">
              {prefs.operacion === "arriendo" ? "Arriendo" : "Compra"} ·{" "}
              {prefs.tipologia === "depto" ? "Depto" : "Casa"} · Presupuesto máx.{" "}
              {prefs.operacion === "arriendo"
                ? formatCLP(prefs.presupuestoMax)
                : formatUF(prefs.presupuestoMax)}{" "}
              · {prefs.superficieM2} m²
            </p>
          </div>
          <div className="flex items-center gap-2 print:hidden">
            <button
              type="button"
              onClick={handleDownloadPdf}
              disabled={exporting}
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-emerald-700 disabled:opacity-60"
            >
              {exporting ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Download className="h-3.5 w-3.5" />}
              Descargar PDF
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              <Printer className="h-3.5 w-3.5" />
              Imprimir
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Cerrar comparador"
              className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-200 hover:text-slate-900"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="panel-scroll space-y-5 overflow-y-auto p-5">
          {exportedMsg && (
            <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2 text-xs font-medium text-emerald-800">
              {exportedMsg}
            </div>
          )}

          {/* Winner banner */}
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-emerald-50/70 px-4 py-2.5">
            <div className="flex items-center gap-2 text-xs text-emerald-900">
              <Award className="h-4 w-4 text-emerald-600" />
              <span>
                Mejor opción según tus pesos:{" "}
                <strong>{getCompareItemTitle(winner.item)}</strong>
              </span>
            </div>
            <span className={`rounded-lg px-2.5 py-0.5 font-mono text-xs font-bold ${scoreBadgeClass(winner.evaluated.scoreTotal)}`}>
              {winner.evaluated.scoreTotal.toFixed(1)} / 100
            </span>
          </div>

          {/* Radar + Pros/Contras */}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
            <div className="flex items-center justify-center rounded-xl border border-slate-200 bg-slate-50/40 p-3 lg:col-span-5">
              <RadarChart series={radarSeries} size={280} />
            </div>

            <div className="space-y-2.5 lg:col-span-7">
              <h3 className="text-xs font-bold uppercase tracking-wide text-slate-500">
                Pros y contras automáticos
              </h3>
              {items.map(({ item, evaluated }) => {
                const pc = buildProsAndCons(item, evaluated, prefs);
                return (
                  <div key={item.key} className="rounded-xl border border-slate-200 p-3">
                    <div className="mb-1.5 flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <div className="truncate text-xs font-bold text-slate-900">
                          {getCompareItemTitle(item)}
                        </div>
                        <div className="text-[10px] text-slate-500">{getCompareItemSubtitle(item)}</div>
                      </div>
                      <button
                        type="button"
                        onClick={() => onRemove(item.key)}
                        className="shrink-0 rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600 print:hidden"
                        aria-label="Quitar del comparador"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                    <div className="grid grid-cols-1 gap-1.5 text-[11px] sm:grid-cols-2">
                      <ul className="space-y-1 text-emerald-800">
                        {pc.pros.map((p, i) => (
                          <li key={i} className="flex items-start gap-1">
                            <CheckCircle2 className="mt-0.5 h-3 w-3 shrink-0 text-emerald-600" />
                            <span>{p}</span>
                          </li>
                        ))}
                      </ul>
                      <ul className="space-y-1 text-rose-800">
                        {pc.contras.map((c, i) => (
                          <li key={i} className="flex items-start gap-1">
                            <AlertTriangle className="mt-0.5 h-3 w-3 shrink-0 text-amber-600" />
                            <span>{c}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Side-by-side table */}
          <div className="overflow-x-auto rounded-xl border border-slate-200">
            <table className="w-full min-w-[600px] border-collapse text-xs">
              <thead>
                <tr className="bg-slate-900 text-left text-white">
                  <th className="w-44 px-3 py-2.5 font-semibold">Indicador</th>
                  {items.map(({ item }) => (
                    <th key={item.key} className="px-3 py-2.5 font-semibold">
                      <div className="truncate">{getCompareItemTitle(item)}</div>
                      <div className="text-[10px] font-normal text-slate-300">
                        {getCompareItemSubtitle(item)}
                      </div>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                <tr>
                  <td className="bg-slate-50 px-3 py-2 font-semibold text-slate-700">Puntaje Total</td>
                  {items.map(({ item, evaluated }) => (
                    <td
                      key={item.key}
                      className={`px-3 py-2 font-mono font-bold ${
                        evaluated.scoreTotal === bestTotal ? "bg-emerald-50 text-emerald-800" : "text-slate-900"
                      }`}
                    >
                      {evaluated.scoreTotal.toFixed(1)} / 100
                    </td>
                  ))}
                </tr>
                <tr>
                  <td className="bg-slate-50 px-3 py-2 font-semibold text-slate-700">Precio total / unitario</td>
                  {items.map(({ item, evaluated }) => {
                    const op = item.kind === "property" ? item.property.operacion : prefs.operacion;
                    const tip = item.kind === "property" ? item.property.tipologia : prefs.tipologia;
                    const h = item.kind === "comuna" ? null : item.kind === "property" ? item.hex : item.props;
                    const tot =
                      op === "arriendo"
                        ? `${formatCLP(evaluated.precioTotalEstimado)}/mes`
                        : formatUF(evaluated.precioTotalEstimado);
                    const unit =
                      op === "arriendo"
                        ? `${formatCLP(evaluated.precioM2)}/m²`
                        : `${formatUF(evaluated.precioM2, 1)}/m²`;
                    const d = Math.round(evaluated.diffPresupuestoPct);
                    const siiFactor = h
                      ? tip === "depto"
                        ? h.factor_micro_precio_depto
                        : h.factor_micro_precio_casa
                      : null;
                    return (
                      <td key={item.key} className="px-3 py-2">
                        <div className="font-bold text-slate-900">{tot}</div>
                        <div className="text-[11px] text-slate-500">
                          {unit} · {item.kind === "property" ? "Real" : "Ref. Pieza A"}
                        </div>
                        {h && siiFactor !== null && (
                          <div className="mt-0.5 text-[10px] text-slate-600">
                            SII 2026: <strong>{h.sii_ah_codigo}</strong> · Suelo{" "}
                            {h.sii_vut_uf_m2.toLocaleString("es-CL", {
                              minimumFractionDigits: 1,
                              maximumFractionDigits: 1,
                            })}{" "}
                            UF/m² · Cat. {h.sii_cat_constructiva} · ×{siiFactor.toFixed(2).replace(".", ",")}
                          </div>
                        )}
                        <div
                          className={`mt-0.5 text-[10px] font-semibold ${
                            d <= 0 ? "text-emerald-700" : "text-rose-700"
                          }`}
                        >
                          {d <= 0 ? `${Math.abs(d)}% bajo presupuesto` : `+${d}% sobre presupuesto`}
                        </div>
                      </td>
                    );
                  })}
                </tr>
                <tr>
                  <td className="bg-slate-50 px-3 py-2 font-semibold text-slate-700">vs. Referencia sector</td>
                  {items.map(({ item, evaluated }) => {
                    if (item.kind !== "property" || !isPropertyEval(evaluated)) {
                      return (
                        <td key={item.key} className="px-3 py-2 text-slate-400">
                          — (referencia de zona)
                        </td>
                      );
                    }
                    const d = Math.round(evaluated.diffVsSectorPct);
                    return (
                      <td
                        key={item.key}
                        className={`px-3 py-2 font-semibold ${
                          d <= 0 ? "text-emerald-700" : "text-amber-800"
                        }`}
                      >
                        {d <= 0 ? `${d}% vs sector` : `+${d}% vs sector`}
                      </td>
                    );
                  })}
                </tr>
                <tr>
                  <td className="bg-slate-50 px-3 py-2 font-semibold text-slate-700">
                    Seguridad (ENUSC + CEAD + STOP)
                  </td>
                  {items.map(({ item, evaluated }) => {
                    const e = item.kind === "property" ? item.hex : item.props;
                    const h = item.kind === "comuna" ? null : item.kind === "property" ? item.hex : item.props;
                    return (
                      <td
                        key={item.key}
                        className={`px-3 py-2 ${
                          evaluated.metricMap.score_seguridad === bestSeg ? "bg-emerald-50/70" : ""
                        }`}
                      >
                        <div className="font-mono font-bold text-slate-900">
                          {evaluated.metricMap.score_seguridad.toFixed(1)} / 100
                        </div>
                        <div className="text-[10.5px] text-slate-600">
                          ENUSC {metadata.enusc_periodo}:{" "}
                          <strong>{e.enusc_vhdv_pct.toFixed(2).replace(".", ",")}%</strong>
                        </div>
                        <div className="text-[10.5px] text-slate-600">
                          Homic: {e.homicidios_tasa_100k.toFixed(1)} · Les.G:{" "}
                          {e.lesiones_graves_tasa_100k.toFixed(1)} /100k
                        </div>
                        {e.portonazos_tasa_100k !== undefined && (
                          <div className="text-[10px] text-slate-600">
                            Portonazos: {e.portonazos_tasa_100k.toFixed(1)} · Robo viv.:{" "}
                            {(e.robo_vivienda_tasa_100k ?? 0).toFixed(1)} /100k
                          </div>
                        )}
                        {h ? (
                          <>
                            <div className="mt-0.5 text-[10px] font-medium text-slate-700">
                              STOP 12m ({h.delta_seguridad_stop >= 0 ? "+" : ""}
                              {h.delta_seguridad_stop.toFixed(1)} pts): RV {h.stop_robos_violencia_12m} · Les{" "}
                              {h.stop_lesiones_12m} · RF {h.stop_robos_fuerza_12m}
                            </div>
                            <div className="text-[10px] text-slate-500">
                              {h.cuadrante_nombre} · {h.comisaria_nombre}
                            </div>
                          </>
                        ) : item.kind === "comuna" ? (
                          <div className="mt-0.5 text-[10px] text-slate-500">
                            Micro STOP: {item.props.seguridad_micro_min.toFixed(0)}–
                            {item.props.seguridad_micro_max.toFixed(0)}/100
                          </div>
                        ) : null}
                      </td>
                    );
                  })}
                </tr>
                <tr>
                  <td className="bg-slate-50 px-3 py-2 font-semibold text-slate-700">
                    Transporte Multimodal
                  </td>
                  {items.map(({ item, evaluated }) => {
                    if (item.kind === "comuna") {
                      return (
                        <td
                          key={item.key}
                          className={`px-3 py-2 ${
                            evaluated.metricMap.score_transporte === bestTrans ? "bg-emerald-50/70" : ""
                          }`}
                        >
                          <div className="font-mono font-bold text-slate-900">
                            {evaluated.metricMap.score_transporte.toFixed(1)} / 100
                          </div>
                          {evaluated.commuteResult && (
                            <div className="text-[10.5px] font-semibold text-teal-800">
                              Viaje punta: ~{Math.round(evaluated.commuteResult.minPunta)} min
                            </div>
                          )}
                          <div className="text-[10.5px] text-slate-600">
                            {item.props.estaciones_metro_total} est. Metro · mediana{" "}
                            {formatMeters(item.props.metro_dist_mediana_m)}
                          </div>
                          {item.props.auto_min_centro_punta !== undefined && (
                            <div className="text-[10px] text-slate-500">
                              Auto punta Centro/Sanh.: {Math.round(item.props.auto_min_centro_punta)}/
                              {Math.round(item.props.auto_min_sanhattan_punta ?? 0)} min · Ciclovía{" "}
                              {(item.props.ciclovia_km_prom ?? 0).toFixed(1)} km
                            </div>
                          )}
                        </td>
                      );
                    }
                    const h = item.kind === "property" ? item.hex : item.props;
                    return (
                      <td
                        key={item.key}
                        className={`px-3 py-2 ${
                          evaluated.metricMap.score_transporte === bestTrans ? "bg-emerald-50/70" : ""
                        }`}
                      >
                        <div className="font-mono font-bold text-slate-900">
                          {evaluated.metricMap.score_transporte.toFixed(1)} / 100
                        </div>
                        {evaluated.commuteResult && (
                          <div className="text-[10.5px] font-semibold text-teal-800">
                            Viaje punta: ~{Math.round(evaluated.commuteResult.minPunta)} min
                          </div>
                        )}
                        <div className="text-[10.5px] text-slate-600">
                          Metro: <strong>{h.metro_cercano}</strong> ({formatMeters(h.metro_dist_m)})
                          {h.tren_dist_m !== undefined && h.tren_dist_m <= 2000
                            ? ` · Tren Nos ${formatMeters(h.tren_dist_m)}`
                            : ""}
                        </div>
                        <div className="text-[10px] text-slate-600">
                          Buses Red punta: <strong>{h.buses_punta_1h_500m ?? 0}/h</strong> · Ciclovías:{" "}
                          {(h.ciclovia_km_1km ?? 0).toFixed(1)} km
                        </div>
                        {h.auto_min_centro_punta !== undefined && (
                          <div className="text-[10px] text-slate-500">
                            Auto punta: {Math.round(h.auto_min_centro_punta)}/
                            {Math.round(h.auto_min_sanhattan_punta ?? 0)} min (+
                            {Math.round(h.auto_taco_extra_pct ?? 0)}% taco)
                          </div>
                        )}
                        {h.futuro_estacion_cercana && h.futuro_dist_m !== undefined && h.futuro_dist_m <= 2000 && (
                          <div className="text-[10px] font-medium text-violet-700">
                            Futuro: {h.futuro_estacion_cercana} ({h.futuro_linea_cercana},{" "}
                            {formatMeters(h.futuro_dist_m)})
                          </div>
                        )}
                      </td>
                    );
                  })}
                </tr>
                <tr>
                  <td className="bg-slate-50 px-3 py-2 font-semibold text-slate-700">
                    Educación (Calidad + Jardines)
                  </td>
                  {items.map(({ item, evaluated }) => {
                    if (item.kind === "comuna") {
                      return (
                        <td
                          key={item.key}
                          className={`px-3 py-2 ${
                            evaluated.metricMap.score_educacion === bestEdu ? "bg-emerald-50/70" : ""
                          }`}
                        >
                          <div className="font-mono font-bold text-slate-900">
                            {evaluated.metricMap.score_educacion.toFixed(1)} / 100
                          </div>
                          <div className="text-[10px] text-slate-500">
                            Cal: <strong>{item.props.score_calidad_colegios.toFixed(0)}</strong> · Col:{" "}
                            {item.props.score_colegios.toFixed(0)} · Jard/SC:{" "}
                            {item.props.score_parvularia.toFixed(0)}
                          </div>
                          <div className="text-[10.5px] text-slate-600">
                            {item.props.colegios_paes_prom !== null
                              ? `PAES prom. ${Math.round(item.props.colegios_paes_prom)} · `
                              : ""}
                            {item.props.colegios_alto_total} altos · {item.props.colegios_excelencia_total} exc.
                          </div>
                          <div className="text-[10px] text-pink-800">
                            {item.props.colegios_regulares_total} K-12 · {item.props.jardines_total} jardines (
                            {item.props.salas_cuna_total} SC)
                          </div>
                        </td>
                      );
                    }
                    const h = item.kind === "property" ? item.hex : item.props;
                    return (
                      <td
                        key={item.key}
                        className={`px-3 py-2 ${
                          evaluated.metricMap.score_educacion === bestEdu ? "bg-emerald-50/70" : ""
                        }`}
                      >
                        <div className="font-mono font-bold text-slate-900">
                          {evaluated.metricMap.score_educacion.toFixed(1)} / 100
                        </div>
                        <div className="text-[10px] text-slate-500">
                          Cal: <strong>{h.score_calidad_colegios.toFixed(0)}</strong> · Col:{" "}
                          {h.score_colegios.toFixed(0)} · Jard/SC: {h.score_parvularia.toFixed(0)}
                        </div>
                        <div className="text-[10.5px] text-emerald-800">
                          {h.colegios_paes_prom !== null
                            ? `PAES prom. ${Math.round(h.colegios_paes_prom)} · `
                            : ""}
                          {h.colegios_alto_2km} altos · {h.colegios_excelencia_2km} exc. (2 km)
                        </div>
                        <div className="text-[10px] text-slate-600">
                          Mejor: <strong>{h.mejor_colegio_cercano}</strong> (
                          {formatMeters(h.mejor_colegio_dist_m)})
                        </div>
                        <div className="text-[10px] text-pink-800">
                          {h.jardines_1km} jardines ({h.salas_cuna_1km} SC) · {formatMeters(h.jardin_dist_m)}
                        </div>
                      </td>
                    );
                  })}
                </tr>
                <tr>
                  <td className="bg-slate-50 px-3 py-2 font-semibold text-slate-700">
                    Salud (DEIS / MINSAL)
                  </td>
                  {items.map(({ item, evaluated }) => {
                    if (item.kind === "comuna") {
                      return (
                        <td key={item.key} className="px-3 py-2">
                          <div className="font-mono font-bold text-slate-900">
                            {evaluated.metricMap.score_salud.toFixed(1)} / 100
                          </div>
                          <div className="text-[10.5px] text-slate-600">
                            {item.props.salud_total} centros vigentes
                          </div>
                        </td>
                      );
                    }
                    const h = item.kind === "property" ? item.hex : item.props;
                    return (
                      <td key={item.key} className="px-3 py-2">
                        <div className="font-mono font-bold text-slate-900">
                          {evaluated.metricMap.score_salud.toFixed(1)} / 100
                        </div>
                        <div className="text-[10.5px] text-slate-600">
                          {h.salud_cercano} ({formatMeters(h.salud_dist_m)}) · Urg. 2 km: {h.urgencia_2km}
                        </div>
                      </td>
                    );
                  })}
                </tr>
                <tr>
                  <td className="bg-slate-50 px-3 py-2 font-semibold text-slate-700">
                    Servicios, Parques y Ambiente
                  </td>
                  {items.map(({ item, evaluated }) => {
                    if (item.kind === "comuna") {
                      return (
                        <td
                          key={item.key}
                          className={`px-3 py-2 ${
                            evaluated.metricMap.score_servicios === bestServ ? "bg-emerald-50/70" : ""
                          }`}
                        >
                          <div className="font-mono font-bold text-slate-900">
                            {evaluated.metricMap.score_servicios.toFixed(1)} / 100
                          </div>
                          <div className="text-[10.5px] text-slate-600">
                            Super: {item.props.supermercados_total} · Farma: {item.props.farmacias_total}{" "}
                            · Parq: {item.props.parques_total}
                          </div>
                          {item.props.aire_mp25_anual !== undefined && (
                            <div className="text-[10px] text-slate-500">
                              Aire MP2,5: {item.props.aire_mp25_anual.toFixed(1)} µg/m³ ({item.props.alerta_aire})
                            </div>
                          )}
                        </td>
                      );
                    }
                    const h = item.kind === "property" ? item.hex : item.props;
                    return (
                      <td
                        key={item.key}
                        className={`px-3 py-2 ${
                          evaluated.metricMap.score_servicios === bestServ ? "bg-emerald-50/70" : ""
                        }`}
                      >
                        <div className="font-mono font-bold text-slate-900">
                          {evaluated.metricMap.score_servicios.toFixed(1)} / 100
                        </div>
                        <div className="text-[10.5px] text-slate-600">
                          Super: {h.supermercados_1km} · Farma: {h.farmacias_1km} · Parq:{" "}
                          {h.parques_1km} ({(h.parques_ha_1km ?? 0).toFixed(1)} ha)
                        </div>
                        {h.parque_dist_m !== undefined && (
                          <div className="text-[10px] text-emerald-800">
                            Parque a {formatMeters(h.parque_dist_m)} · Ferias {h.ferias_800m ?? 0} · Barrio{" "}
                            {h.comercios_barrio_800m ?? 0}
                          </div>
                        )}
                        <div className="text-[9.5px] text-slate-500">
                          Ruido: {h.alerta_ruido ?? "—"} · Aire: {h.alerta_aire ?? "—"}
                          {h.alerta_falla_san_ramon ? " · Falla San Ramón" : ""}
                        </div>
                      </td>
                    );
                  })}
                </tr>
              </tbody>
            </table>
          </div>

          {/* SECCIONES DETALLADAS ADICIONALES (espejo de la ficha derecha por caso) */}
          <div className="space-y-4 border-t border-slate-200 pt-5">
            <div>
              <h3 className="text-sm font-bold text-slate-900">
                Detalle completo por opción (mismos respaldos que la ficha derecha)
              </h3>
              <p className="text-xs text-slate-500">
                Desglose ponderado, calibración SII, seguridad micro STOP/Cuadrante, calidad académica PAES/SNED, jardines, transporte, salud y servicios.
              </p>
            </div>

            {/* 1. Desglose ponderado de las 6 dimensiones */}
            <section className="rounded-xl border border-slate-200 bg-white p-4">
              <div className="mb-3 flex items-center gap-2">
                <SlidersHorizontal className="h-4 w-4 text-slate-700" />
                <h4 className="text-xs font-bold uppercase tracking-wide text-slate-800">
                  Desglose ponderado (0–100) y aporte al puntaje total
                </h4>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[560px] border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 text-left text-[11px] text-slate-500">
                      <th className="w-40 py-1.5 pr-3 font-semibold">Dimensión (Peso)</th>
                      {items.map(({ item }) => (
                        <th key={item.key} className="px-2 py-1.5 font-semibold text-slate-800">
                          <span className="truncate">{getCompareItemTitle(item)}</span>
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {WEIGHT_KEYS.map((key) => {
                      const pctW = Math.round(norm[key] * 100);
                      const vals = items.map(({ evaluated }) => {
                        const map = {
                          precio: evaluated.scorePrecio,
                          seguridad: evaluated.metricMap.score_seguridad,
                          transporte: evaluated.metricMap.score_transporte,
                          educacion: evaluated.metricMap.score_educacion,
                          salud: evaluated.metricMap.score_salud,
                          servicios: evaluated.metricMap.score_servicios,
                        };
                        return map[key];
                      });
                      const rowBest = Math.max(...vals);
                      return (
                        <tr key={key}>
                          <td className="py-2 pr-3 font-medium text-slate-700">
                            {WEIGHT_LABELS[key]}{" "}
                            <span className="font-mono text-[10px] text-slate-400">({pctW}%)</span>
                          </td>
                          {items.map(({ item }, idx) => {
                            const val = vals[idx];
                            const contrib = val * norm[key];
                            const isLeader = items.length > 1 && val === rowBest;
                            return (
                              <td
                                key={item.key}
                                className={`px-2 py-2 ${isLeader ? "bg-emerald-50/50" : ""}`}
                              >
                                <div className="mb-1 flex items-baseline justify-between gap-2">
                                  <span
                                    className={`font-mono text-xs font-bold ${
                                      isLeader ? "text-emerald-800" : "text-slate-900"
                                    }`}
                                  >
                                    {val.toFixed(1)}
                                  </span>
                                  <span className="font-mono text-[10px] text-slate-500">
                                    +{contrib.toFixed(1)} pts
                                  </span>
                                </div>
                                <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100">
                                  <div
                                    className="h-full rounded-full"
                                    style={{
                                      width: `${Math.max(2, Math.min(100, val))}%`,
                                      backgroundColor: scoreColorHex(val),
                                    }}
                                  />
                                </div>
                              </td>
                            );
                          })}
                        </tr>
                      );
                    })}
                    <tr className="bg-slate-50">
                      <td className="py-2 pr-3 font-bold text-slate-900">Total ponderado</td>
                      {items.map(({ item, evaluated }) => (
                        <td key={item.key} className="px-2 py-2 font-mono font-bold text-slate-900">
                          {evaluated.scoreTotal.toFixed(1)} / 100
                        </td>
                      ))}
                    </tr>
                  </tbody>
                </table>
              </div>
            </section>

            {/* 2. Precio, Calibración SII 2026 y Ficha de Propiedad */}
            <section className="rounded-xl border border-slate-200 bg-white p-4">
              <div className="mb-3 flex items-center gap-2">
                <Receipt className="h-4 w-4 text-emerald-700" />
                <h4 className="text-xs font-bold uppercase tracking-wide text-slate-800">
                  Precio, Calibración SII ({siiPeriodo}) y Ficha de Propiedad
                </h4>
              </div>
              <div className={`grid gap-3 ${gridColsClass}`}>
                {items.map(({ item, evaluated }) => {
                  const isProp = item.kind === "property";
                  const userProp = isProp ? item.property : null;
                  const h = item.kind === "comuna" ? null : item.kind === "property" ? item.hex : item.props;
                  const op = userProp ? userProp.operacion : prefs.operacion;
                  const tip = userProp ? userProp.tipologia : prefs.tipologia;
                  const m2 = userProp ? userProp.superficieM2 : prefs.superficieM2;
                  const isArriendo = op === "arriendo";
                  const totalLabel = isArriendo
                    ? `${formatCLP(evaluated.precioTotalEstimado)}/mes`
                    : formatUF(evaluated.precioTotalEstimado, 0);
                  const altLabel = isArriendo
                    ? `≈ ${formatUF(evaluated.precioTotalEstimado / ufClpRef, 1)}/mes`
                    : `≈ ${formatCLP(evaluated.precioTotalEstimado * ufClpRef)}`;
                  const unitLabel = isArriendo
                    ? `${formatCLP(evaluated.precioM2)}/m²`
                    : `${formatUF(evaluated.precioM2, 1)}/m²`;
                  const propEval = isPropertyEval(evaluated) ? evaluated : null;

                  return (
                    <div key={item.key} className="space-y-2 rounded-xl border border-slate-200 bg-slate-50/60 p-3">
                      <div>
                        <div className="truncate text-xs font-bold text-slate-900">
                          {getCompareItemTitle(item)}
                        </div>
                        <div className="text-[10.5px] text-slate-500">
                          {isProp ? "Precio real (Pieza B)" : "Precio estimado (Pieza A)"} ·{" "}
                          {tip === "depto" ? "Depto" : "Casa"} · {m2} m²
                        </div>
                      </div>
                      <div className="flex flex-wrap items-baseline justify-between gap-1">
                        <span className="text-base font-bold text-slate-900">{totalLabel}</span>
                        <span className="text-[11px] font-medium text-slate-500">{altLabel}</span>
                      </div>
                      <div className="flex flex-wrap items-center justify-between gap-1 text-[11px] text-slate-600">
                        <span>Unitario: <strong>{unitLabel}</strong></span>
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                            evaluated.diffPresupuestoPct <= 0
                              ? "bg-emerald-100 text-emerald-800"
                              : "bg-rose-100 text-rose-700"
                          }`}
                        >
                          {evaluated.diffPresupuestoPct <= 0
                            ? `${Math.abs(Math.round(evaluated.diffPresupuestoPct))}% bajo presup.`
                            : `+${Math.round(evaluated.diffPresupuestoPct)}% sobre presup.`}
                        </span>
                      </div>

                      {h ? (
                        <div className="rounded-lg border border-slate-200 bg-white p-2 text-[10.5px] text-slate-700">
                          <div className="mb-1.5 flex flex-wrap items-center justify-between gap-1">
                            <span className="font-bold text-slate-800">Calibración SII</span>
                            <span
                              className={`rounded-full px-2 py-0.5 text-[9.5px] font-semibold ${
                                h.sii_ah_origen === "directo"
                                  ? "bg-emerald-100 text-emerald-800"
                                  : h.sii_ah_origen === "comercial_acotado"
                                  ? "bg-amber-100 text-amber-800"
                                  : "bg-slate-200 text-slate-700"
                              }`}
                            >
                              {h.sii_ah_origen === "directo"
                                ? `AH ${h.sii_ah_codigo}`
                                : h.sii_ah_origen === "comercial_acotado"
                                ? `AH ${h.sii_ah_codigo} (comercial)`
                                : `Entorno (${h.sii_ah_codigo})`}
                            </span>
                          </div>
                          <div className="grid grid-cols-3 gap-1 text-center">
                            <div className="rounded bg-slate-50 px-1 py-1 ring-1 ring-slate-200/70">
                              <div className="font-mono text-[10.5px] font-bold text-slate-900">
                                {h.sii_vut_uf_m2.toLocaleString("es-CL", {
                                  minimumFractionDigits: 1,
                                  maximumFractionDigits: 1,
                                })}{" "}
                                UF/m²
                              </div>
                              <div className="text-[9px] text-slate-500">
                                {formatCLP(h.sii_vut_clp_m2)}/m²
                              </div>
                            </div>
                            <div className="rounded bg-slate-50 px-1 py-1 ring-1 ring-slate-200/70">
                              <div className="text-[10.5px] font-bold text-slate-900">
                                {h.sii_cat_constructiva}
                              </div>
                              <div className="text-[9px] text-slate-500">Cat. constr.</div>
                            </div>
                            <div className="rounded bg-slate-50 px-1 py-1 ring-1 ring-slate-200/70">
                              <div className="text-[10.5px] font-bold text-slate-900">
                                {h.sii_densidad}
                              </div>
                              <div className="text-[9px] text-slate-500">Densificación</div>
                            </div>
                          </div>
                          <div className="mt-1.5 flex items-center justify-between text-[10px] text-slate-500">
                            <span>
                              Depto{" "}
                              <strong className="font-mono text-slate-800">
                                ×{h.factor_micro_precio_depto.toFixed(2).replace(".", ",")}
                              </strong>
                              {" · "}Casa{" "}
                              <strong className="font-mono text-slate-800">
                                ×{h.factor_micro_precio_casa.toFixed(2).replace(".", ",")}
                              </strong>
                            </span>
                            <span className="text-[9px] text-slate-400">VUT suelo</span>
                          </div>
                        </div>
                      ) : item.kind === "comuna" && item.props.sii_vut_mediana_uf_m2 !== undefined ? (
                        <div className="rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-[10.5px] text-slate-600">
                          Suelo SII mediano:{" "}
                          <strong className="font-mono text-slate-900">
                            {item.props.sii_vut_mediana_uf_m2.toLocaleString("es-CL", {
                              minimumFractionDigits: 1,
                              maximumFractionDigits: 1,
                            })}{" "}
                            UF/m²
                          </strong>{" "}
                          · <strong>{item.props.sii_ah_count ?? 0}</strong> áreas homogéneas
                        </div>
                      ) : null}

                      {isProp && propEval && userProp && (
                        <div className="space-y-1 rounded-lg border border-violet-200 bg-white p-2 text-[10.5px] text-slate-600">
                          <div className="flex items-center justify-between">
                            <span className="text-slate-500">Ref. sector:</span>
                            <span className="font-mono font-medium text-slate-800">
                              {isArriendo
                                ? `${formatCLP(propEval.sectorRefM2)}/m²`
                                : `${formatUF(propEval.sectorRefM2, 1)}/m²`}
                            </span>
                          </div>
                          <div className="flex items-center justify-between">
                            <span className="text-slate-500">Real vs sector:</span>
                            <span
                              className={`font-semibold ${
                                propEval.diffVsSectorPct <= 0 ? "text-emerald-700" : "text-amber-800"
                              }`}
                            >
                              {propEval.diffVsSectorPct <= 0
                                ? `${Math.round(propEval.diffVsSectorPct)}% más barata`
                                : `+${Math.round(propEval.diffVsSectorPct)}% más cara`}
                            </span>
                          </div>
                          <div className="border-t border-slate-100 pt-1">
                            {userProp.dormitorios ?? "—"} dorm. · {userProp.banos ?? "—"} baños · {userProp.direccion}
                          </div>
                          {userProp.notas && <p className="italic text-slate-500">{userProp.notas}</p>}
                          {userProp.urlReferencia && (
                            <a
                              href={userProp.urlReferencia}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-1 font-medium text-violet-700 hover:underline"
                            >
                              Abrir aviso de referencia <ExternalLink className="h-3 w-3" />
                            </a>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </section>

            {/* 3. Seguridad en detalle */}
            <section className="rounded-xl border border-slate-200 bg-white p-4">
              <div className="mb-3 flex items-center gap-2">
                <ShieldAlert className="h-4 w-4 text-slate-700" />
                <h4 className="text-xs font-bold uppercase tracking-wide text-slate-800">
                  Seguridad en detalle — ENUSC {metadata.enusc_periodo}, CEAD {metadata.cead_periodo} & Carabineros STOP
                </h4>
              </div>
              <div className={`grid gap-3 ${gridColsClass}`}>
                {items.map(({ item }) => {
                  const e = item.kind === "property" ? item.hex : item.props;
                  const h = item.kind === "comuna" ? null : item.kind === "property" ? item.hex : item.props;
                  return (
                    <div key={item.key} className="space-y-2 rounded-xl border border-slate-200 bg-slate-50/60 p-3">
                      <div className="flex items-center justify-between gap-2">
                        <span className="truncate text-xs font-bold text-slate-900">
                          {getCompareItemTitle(item)}
                        </span>
                        <span className="shrink-0 font-mono text-xs font-bold text-slate-800">
                          {e.score_seguridad.toFixed(1)}/100
                        </span>
                      </div>
                      <div className="grid grid-cols-2 gap-1.5 text-[10.5px]">
                        <div className="rounded-lg bg-white p-2 ring-1 ring-slate-200/70">
                          <div className="text-[9.5px] text-slate-500">Hogares victimizados</div>
                          <div className="font-mono text-xs font-bold text-slate-900">
                            {e.enusc_vhdv_pct.toFixed(2).replace(".", ",")}%
                          </div>
                          <div className="text-[9px] text-slate-400">
                            ENUSC · {e.score_enusc.toFixed(0)} pts (65%)
                          </div>
                        </div>
                        <div className="rounded-lg bg-white p-2 ring-1 ring-slate-200/70">
                          <div className="text-[9.5px] text-slate-500">Homicidios / 100k</div>
                          <div className="font-mono text-xs font-bold text-slate-900">
                            {e.homicidios_tasa_100k.toFixed(1).replace(".", ",")}
                          </div>
                          <div className="text-[9px] text-slate-400">CEAD {metadata.cead_periodo}</div>
                        </div>
                        <div className="rounded-lg bg-white p-2 ring-1 ring-slate-200/70">
                          <div className="text-[9.5px] text-slate-500">Lesiones graves / 100k</div>
                          <div className="font-mono text-xs font-bold text-slate-900">
                            {e.lesiones_graves_tasa_100k.toFixed(1).replace(".", ",")}
                          </div>
                          <div className="text-[9px] text-slate-400">
                            Gravedad: {e.score_gravedad_cead.toFixed(0)} pts (35%)
                          </div>
                        </div>
                        <div className="rounded-lg bg-white p-2 ring-1 ring-slate-200/70">
                          <div className="text-[9.5px] text-slate-500">Tasa DMCS / 100k (ref.)</div>
                          <div className="font-mono text-xs font-bold text-slate-900">
                            {e.dmcs_tasa_100k.toLocaleString("es-CL", { maximumFractionDigits: 1 })}
                          </div>
                          <div className="text-[9px] text-slate-400">No pondera índice</div>
                        </div>
                      </div>

                      {h ? (
                        <div className="space-y-1.5 rounded-lg border border-slate-200 bg-white p-2">
                          <div className="flex flex-wrap items-center justify-between gap-1">
                            <span className="text-[10px] font-bold text-slate-800">
                              Micro STOP ({metadata.stop_periodo})
                            </span>
                            <span
                              className={`rounded-full px-1.5 py-0.5 text-[9.5px] font-semibold ${
                                h.stop_nivel_relativo === "Más tranquilo"
                                  ? "bg-emerald-100 text-emerald-800"
                                  : h.stop_nivel_relativo === "Foco crítico"
                                  ? "bg-rose-100 text-rose-800"
                                  : h.stop_nivel_relativo === "Presión alta"
                                  ? "bg-amber-100 text-amber-800"
                                  : "bg-slate-200 text-slate-700"
                              }`}
                            >
                              {h.stop_nivel_relativo} ({h.delta_seguridad_stop >= 0 ? "+" : ""}
                              {h.delta_seguridad_stop.toFixed(1)} vs {h.score_seguridad_comuna.toFixed(0)})
                            </span>
                          </div>
                          <div className="grid grid-cols-4 gap-1 text-center text-[10px]">
                            <div className="rounded bg-slate-50 py-1 ring-1 ring-slate-200/70">
                              <div className="font-mono text-[11px] font-bold text-slate-900">
                                {h.stop_robos_violencia_12m}
                              </div>
                              <div className="text-[8.5px] text-slate-500">R. Viol.</div>
                            </div>
                            <div className="rounded bg-slate-50 py-1 ring-1 ring-slate-200/70">
                              <div className="font-mono text-[11px] font-bold text-slate-900">
                                {h.stop_lesiones_12m}
                              </div>
                              <div className="text-[8.5px] text-slate-500">Lesiones</div>
                            </div>
                            <div className="rounded bg-slate-50 py-1 ring-1 ring-slate-200/70">
                              <div className="font-mono text-[11px] font-bold text-slate-900">
                                {h.stop_robos_fuerza_12m}
                              </div>
                              <div className="text-[8.5px] text-slate-500">R. Fuerza</div>
                            </div>
                            <div className="rounded bg-slate-50 py-1 ring-1 ring-slate-200/70">
                              <div className="font-mono text-[11px] font-bold text-slate-500">
                                {h.stop_hurtos_12m}
                              </div>
                              <div className="text-[8.5px] text-slate-400">Hurtos ref.</div>
                            </div>
                          </div>
                          <div className="rounded bg-slate-50 px-2 py-1 text-[10px] text-slate-700 ring-1 ring-slate-200/70">
                            <strong>{h.cuadrante_nombre}</strong> · {h.comisaria_nombre}
                          </div>
                        </div>
                      ) : item.kind === "comuna" ? (
                        <div className="rounded-lg border border-slate-200 bg-white p-2 text-[10.5px] text-slate-600">
                          <div>
                            Rango micro STOP:{" "}
                            <strong className="font-mono text-slate-900">
                              {item.props.seguridad_micro_min.toFixed(0)}–{item.props.seguridad_micro_max.toFixed(0)}/100
                            </strong>
                          </div>
                          <div className="mt-1 grid grid-cols-4 gap-1 text-center text-[10px]">
                            <div className="rounded bg-slate-50 py-1 ring-1 ring-slate-200/70">
                              <div className="font-mono text-[10.5px] font-bold text-slate-900">
                                {item.props.stop_robos_violencia_12m.toLocaleString("es-CL")}
                              </div>
                              <div className="text-[8.5px] text-slate-500">R. Viol.</div>
                            </div>
                            <div className="rounded bg-slate-50 py-1 ring-1 ring-slate-200/70">
                              <div className="font-mono text-[10.5px] font-bold text-slate-900">
                                {item.props.stop_lesiones_12m.toLocaleString("es-CL")}
                              </div>
                              <div className="text-[8.5px] text-slate-500">Lesiones</div>
                            </div>
                            <div className="rounded bg-slate-50 py-1 ring-1 ring-slate-200/70">
                              <div className="font-mono text-[10.5px] font-bold text-slate-900">
                                {item.props.stop_robos_fuerza_12m.toLocaleString("es-CL")}
                              </div>
                              <div className="text-[8.5px] text-slate-500">R. Fuerza</div>
                            </div>
                            <div className="rounded bg-slate-50 py-1 ring-1 ring-slate-200/70">
                              <div className="font-mono text-[10.5px] font-bold text-slate-500">
                                {item.props.stop_hurtos_12m.toLocaleString("es-CL")}
                              </div>
                              <div className="text-[8.5px] text-slate-400">Hurtos</div>
                            </div>
                          </div>
                        </div>
                      ) : null}
                    </div>
                  );
                })}
              </div>
            </section>

            {/* 4. Educación en detalle */}
            <section className="rounded-xl border border-slate-200 bg-white p-4">
              <div className="mb-3 flex items-center gap-2">
                <GraduationCap className="h-4 w-4 text-indigo-600" />
                <h4 className="text-xs font-bold uppercase tracking-wide text-slate-800">
                  Educación en detalle — PAES {metadata.paes_periodo}, SNED {metadata.sned_periodo} & Jardines/Salas Cuna
                </h4>
              </div>
              <div className={`grid gap-3 ${gridColsClass}`}>
                {items.map(({ item }) => {
                  const e = item.kind === "property" ? item.hex : item.props;
                  const h = item.kind === "comuna" ? null : item.kind === "property" ? item.hex : item.props;
                  return (
                    <div key={item.key} className="space-y-2 rounded-xl border border-slate-200 bg-slate-50/60 p-3">
                      <div className="flex items-center justify-between gap-2">
                        <span className="truncate text-xs font-bold text-slate-900">
                          {getCompareItemTitle(item)}
                        </span>
                        <span className="shrink-0 font-mono text-xs font-bold text-slate-800">
                          {e.score_educacion.toFixed(1)}/100
                        </span>
                      </div>
                      <div className="flex flex-wrap gap-1 text-[9.5px] font-medium">
                        <span className="rounded bg-indigo-50 px-1.5 py-0.5 text-indigo-800">
                          Colegios 80%: <strong>{e.score_colegios.toFixed(0)}</strong>
                        </span>
                        <span className="rounded bg-emerald-50 px-1.5 py-0.5 text-emerald-800">
                          Calidad: <strong>{e.score_calidad_colegios.toFixed(0)}</strong>
                        </span>
                        <span className="rounded bg-slate-200/70 px-1.5 py-0.5 text-slate-700">
                          Acceso 20%: <strong>{e.score_acceso_colegios.toFixed(0)}</strong>
                        </span>
                        <span className="rounded bg-pink-50 px-1.5 py-0.5 text-pink-800">
                          Jard./SC 20%: <strong>{e.score_parvularia.toFixed(0)}</strong>
                        </span>
                      </div>
                      <div className="grid grid-cols-2 gap-1.5 text-[10.5px]">
                        <div className="rounded-lg bg-white p-2 ring-1 ring-slate-200/70">
                          <div className="text-[9.5px] text-slate-500">PAES {metadata.paes_periodo} prom.</div>
                          <div className="font-mono text-xs font-bold text-slate-900">
                            {e.colegios_paes_prom !== null ? `${Math.round(e.colegios_paes_prom)} pts` : "—"}
                          </div>
                          <div className="text-[9px] text-slate-400">
                            {e.colegios_sned_prom !== null
                              ? `SNED ${e.colegios_sned_prom.toFixed(1).replace(".", ",")}`
                              : `SNED ${metadata.sned_periodo}`}
                          </div>
                        </div>
                        <div className="rounded-lg bg-white p-2 ring-1 ring-slate-200/70">
                          <div className="text-[9.5px] text-slate-500">
                            Altos / Exc. {h ? "(2 km)" : "(comuna)"}
                          </div>
                          <div className="font-mono text-xs font-bold text-emerald-700">
                            {h
                              ? `${h.colegios_alto_2km} / ${h.colegios_excelencia_2km}`
                              : item.kind === "comuna"
                              ? `${item.props.colegios_alto_total} / ${item.props.colegios_excelencia_total}`
                              : "—"}
                          </div>
                          <div className="text-[9px] text-slate-400">Cal. ≥ 68 / SNED</div>
                        </div>
                      </div>

                      {h ? (
                        <div className="space-y-1 text-[10.5px] text-slate-600">
                          <div className="rounded-lg bg-emerald-50/70 px-2 py-1.5 text-emerald-950 ring-1 ring-emerald-100">
                            Mejor colegio: <strong>{h.mejor_colegio_cercano}</strong> (
                            {formatMeters(h.mejor_colegio_dist_m)} ·{" "}
                            {h.mejor_colegio_paes !== null
                              ? `PAES ${Math.round(h.mejor_colegio_paes)}`
                              : `Cal. ${Math.round(h.mejor_colegio_calidad)}/100`}
                            )
                          </div>
                          <div>
                            <strong>{h.colegios_regulares_2km}</strong> K-12 en 2 km ·{" "}
                            <strong>{h.colegios_1km}</strong> estab. en 1 km ({h.colegios_pagados_1km} pag. /{" "}
                            {h.colegios_subv_1km} subv. / {h.colegios_mun_1km} mun.-SLEP)
                          </div>
                          <div>
                            <strong>{h.jardines_1km}</strong> jardines en 1 km (
                            <strong>{h.salas_cuna_1km}</strong> con sala cuna)
                          </div>
                          <div className="text-[10px] text-slate-500">
                            Jardín cercano: <strong className="text-slate-700">{h.jardin_cercano}</strong> (
                            {formatMeters(h.jardin_dist_m)})
                          </div>
                        </div>
                      ) : item.kind === "comuna" ? (
                        <div className="space-y-0.5 text-[10.5px] text-slate-600">
                          <div>
                            <strong>{item.props.colegios_regulares_total}</strong> regulares K-12 (
                            {item.props.colegios_evaluados_total} eval. de {item.props.colegios_total} estab.)
                          </div>
                          <div>
                            <strong>{item.props.jardines_total}</strong> jardines infantiles (
                            <strong>{item.props.salas_cuna_total}</strong> con sala cuna)
                          </div>
                        </div>
                      ) : null}
                    </div>
                  );
                })}
              </div>
            </section>

            {/* 5. Transporte, Salud y Servicios en detalle */}
            <section className="rounded-xl border border-slate-200 bg-white p-4">
              <div className="mb-3 flex flex-wrap items-center gap-2">
                <TrainFront className="h-4 w-4 text-rose-600" />
                <HeartPulse className="h-4 w-4 text-sky-600" />
                <ShoppingBag className="h-4 w-4 text-emerald-600" />
                <h4 className="text-xs font-bold uppercase tracking-wide text-slate-800">
                  Transporte, Salud y Servicios en detalle
                </h4>
              </div>
              <div className={`grid gap-3 ${gridColsClass}`}>
                {items.map(({ item }) => {
                  const e = item.kind === "property" ? item.hex : item.props;
                  const h = item.kind === "comuna" ? null : item.kind === "property" ? item.hex : item.props;
                  return (
                    <div key={item.key} className="space-y-2.5 rounded-xl border border-slate-200 bg-slate-50/60 p-3 text-[10.5px]">
                      <div className="truncate text-xs font-bold text-slate-900">
                        {getCompareItemTitle(item)}
                      </div>

                      <div className="rounded-lg bg-white p-2 ring-1 ring-slate-200/70">
                        <div className="mb-1 flex items-center justify-between font-bold text-slate-800">
                          <span className="inline-flex items-center gap-1">
                            <TrainFront className="h-3.5 w-3.5 text-rose-600" />
                            Transporte
                          </span>
                          <span className="font-mono">{e.score_transporte.toFixed(1)}/100</span>
                        </div>
                        {h ? (
                          <dl className="space-y-0.5 text-slate-600">
                            <div className="flex justify-between gap-2">
                              <dt className="text-slate-500">Metro cercano</dt>
                              <dd className="text-right font-medium text-slate-900">
                                {h.metro_cercano} ({formatMeters(h.metro_dist_m)})
                                {h.metro_cercano_comb ? " · Comb." : ""}
                              </dd>
                            </div>
                            <div className="flex justify-between gap-2">
                              <dt className="text-slate-500">Combinación</dt>
                              <dd className="text-right font-medium text-slate-900">
                                {h.metro_comb_cercano} ({formatMeters(h.metro_comb_dist_m)})
                              </dd>
                            </div>
                            <div className="flex justify-between gap-2">
                              <dt className="text-slate-500">Estaciones 1 km</dt>
                              <dd className="font-mono font-medium text-slate-900">
                                {h.metro_1km} ({h.metro_comb_1km} comb.)
                              </dd>
                            </div>
                            <div className="flex justify-between gap-2">
                              <dt className="text-slate-500">Paraderos Red 500 m</dt>
                              <dd className="font-mono font-medium text-slate-900">{h.paraderos_500m}</dd>
                            </div>
                          </dl>
                        ) : item.kind === "comuna" ? (
                          <div className="text-slate-600">
                            <strong>{item.props.estaciones_metro_total}</strong> est. Metro · mediana{" "}
                            <strong>{formatMeters(item.props.metro_dist_mediana_m)}</strong>
                          </div>
                        ) : null}
                      </div>

                      <div className="rounded-lg bg-white p-2 ring-1 ring-slate-200/70">
                        <div className="mb-1 flex items-center justify-between font-bold text-slate-800">
                          <span className="inline-flex items-center gap-1">
                            <HeartPulse className="h-3.5 w-3.5 text-sky-600" />
                            Salud (DEIS)
                          </span>
                          <span className="font-mono">{e.score_salud.toFixed(1)}/100</span>
                        </div>
                        {h ? (
                          <div className="space-y-0.5 text-slate-600">
                            <div>
                              Cercano: <strong className="text-slate-900">{h.salud_cercano}</strong> (
                              {formatMeters(h.salud_dist_m)})
                            </div>
                            <div>
                              <strong>{h.salud_1500m}</strong> centros en 1,5 km ·{" "}
                              <strong>{h.urgencia_2km}</strong> urgencias/hosp. en 2 km
                            </div>
                          </div>
                        ) : item.kind === "comuna" ? (
                          <div className="text-slate-600">
                            <strong>{item.props.salud_total}</strong> establecimientos vigentes
                          </div>
                        ) : null}
                      </div>

                      <div className="rounded-lg bg-white p-2 ring-1 ring-slate-200/70">
                        <div className="mb-1 flex items-center justify-between font-bold text-slate-800">
                          <span className="inline-flex items-center gap-1">
                            <ShoppingBag className="h-3.5 w-3.5 text-emerald-600" />
                            Servicios (OSM)
                          </span>
                          <span className="font-mono">{e.score_servicios.toFixed(1)}/100</span>
                        </div>
                        <div className="grid grid-cols-3 gap-1 text-center">
                          <div className="rounded bg-slate-50 py-1">
                            <div className="font-mono font-bold text-slate-900">
                              {h ? h.supermercados_1km : item.kind === "comuna" ? item.props.supermercados_total : 0}
                            </div>
                            <div className="text-[9px] text-slate-500">{h ? "Super 1km" : "Super"}</div>
                          </div>
                          <div className="rounded bg-slate-50 py-1">
                            <div className="font-mono font-bold text-slate-900">
                              {h ? h.farmacias_1km : item.kind === "comuna" ? item.props.farmacias_total : 0}
                            </div>
                            <div className="text-[9px] text-slate-500">{h ? "Farma 1km" : "Farma"}</div>
                          </div>
                          <div className="rounded bg-slate-50 py-1">
                            <div className="font-mono font-bold text-slate-900">
                              {h ? h.parques_1km : item.kind === "comuna" ? item.props.parques_total : 0}
                            </div>
                            <div className="text-[9px] text-slate-500">{h ? "Parq. 1km" : "Parques"}</div>
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          </div>
        </div>
      </div>
    </div>
  );
}
