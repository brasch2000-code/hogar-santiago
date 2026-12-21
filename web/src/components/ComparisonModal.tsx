"use client";

import { useState } from "react";
import { X, Download, Printer, Trash2, CheckCircle2, AlertTriangle, Loader2, Award } from "lucide-react";
import {
  buildProsAndCons,
  getCompareItemSubtitle,
  getCompareItemTitle,
  isPropertyEval,
} from "@/lib/properties";
import { formatCLP, formatMeters, formatUF, scoreBadgeClass } from "@/lib/scoring";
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
  const bestSeg = Math.max(
    ...items.map((x) => (x.item.kind === "property" ? x.item.hex.score_seguridad : x.item.props.score_seguridad))
  );
  const bestTrans = Math.max(
    ...items.map((x) => (x.item.kind === "property" ? x.item.hex.score_transporte : x.item.props.score_transporte))
  );
  const bestEdu = Math.max(
    ...items.map((x) => (x.item.kind === "property" ? x.item.hex.score_educacion : x.item.props.score_educacion))
  );
  const bestServ = Math.max(
    ...items.map((x) => (x.item.kind === "property" ? x.item.hex.score_servicios : x.item.props.score_servicios))
  );

  const radarSeries = items.map(({ item, evaluated }) => {
    const env = item.kind === "property" ? item.hex : item.props;
    return {
      label: getCompareItemTitle(item),
      scores: {
        precio: evaluated.scorePrecio,
        seguridad: env.score_seguridad,
        transporte: env.score_transporte,
        educacion: env.score_educacion,
        salud: env.score_salud,
        servicios: env.score_servicios,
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
                  {items.map(({ item }) => {
                    const e = item.kind === "property" ? item.hex : item.props;
                    const h = item.kind === "comuna" ? null : item.kind === "property" ? item.hex : item.props;
                    return (
                      <td
                        key={item.key}
                        className={`px-3 py-2 ${
                          e.score_seguridad === bestSeg ? "bg-emerald-50/70" : ""
                        }`}
                      >
                        <div className="font-mono font-bold text-slate-900">
                          {e.score_seguridad.toFixed(1)} / 100
                        </div>
                        <div className="text-[10.5px] text-slate-600">
                          ENUSC {metadata.enusc_periodo}:{" "}
                          <strong>{e.enusc_vhdv_pct.toFixed(2).replace(".", ",")}%</strong>
                        </div>
                        <div className="text-[10.5px] text-slate-600">
                          Homic: {e.homicidios_tasa_100k.toFixed(1)} · Les.G:{" "}
                          {e.lesiones_graves_tasa_100k.toFixed(1)} /100k
                        </div>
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
                    Transporte (Metro + Comb.)
                  </td>
                  {items.map(({ item }) => {
                    if (item.kind === "comuna") {
                      return (
                        <td
                          key={item.key}
                          className={`px-3 py-2 ${
                            item.props.score_transporte === bestTrans ? "bg-emerald-50/70" : ""
                          }`}
                        >
                          <div className="font-mono font-bold text-slate-900">
                            {item.props.score_transporte.toFixed(1)} / 100
                          </div>
                          <div className="text-[10.5px] text-slate-600">
                            {item.props.estaciones_metro_total} estaciones · mediana{" "}
                            {formatMeters(item.props.metro_dist_mediana_m)}
                          </div>
                        </td>
                      );
                    }
                    const h = item.kind === "property" ? item.hex : item.props;
                    return (
                      <td
                        key={item.key}
                        className={`px-3 py-2 ${
                          h.score_transporte === bestTrans ? "bg-emerald-50/70" : ""
                        }`}
                      >
                        <div className="font-mono font-bold text-slate-900">
                          {h.score_transporte.toFixed(1)} / 100
                        </div>
                        <div className="text-[10.5px] text-slate-600">
                          Metro: <strong>{h.metro_cercano}</strong> ({formatMeters(h.metro_dist_m)})
                        </div>
                        <div className="text-[10.5px] text-slate-600">
                          Comb.: <strong>{h.metro_comb_cercano}</strong> (
                          {formatMeters(h.metro_comb_dist_m)})
                        </div>
                        <div className="text-[10px] text-slate-500">
                          Paraderos 500 m: {h.paraderos_500m}
                        </div>
                      </td>
                    );
                  })}
                </tr>
                <tr>
                  <td className="bg-slate-50 px-3 py-2 font-semibold text-slate-700">
                    Educación (Calidad + Jardines)
                  </td>
                  {items.map(({ item }) => {
                    if (item.kind === "comuna") {
                      return (
                        <td
                          key={item.key}
                          className={`px-3 py-2 ${
                            item.props.score_educacion === bestEdu ? "bg-emerald-50/70" : ""
                          }`}
                        >
                          <div className="font-mono font-bold text-slate-900">
                            {item.props.score_educacion.toFixed(1)} / 100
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
                          h.score_educacion === bestEdu ? "bg-emerald-50/70" : ""
                        }`}
                      >
                        <div className="font-mono font-bold text-slate-900">
                          {h.score_educacion.toFixed(1)} / 100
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
                  {items.map(({ item }) => {
                    if (item.kind === "comuna") {
                      return (
                        <td key={item.key} className="px-3 py-2">
                          <div className="font-mono font-bold text-slate-900">
                            {item.props.score_salud.toFixed(1)} / 100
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
                          {h.score_salud.toFixed(1)} / 100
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
                    Servicios y parques (OSM)
                  </td>
                  {items.map(({ item }) => {
                    if (item.kind === "comuna") {
                      return (
                        <td
                          key={item.key}
                          className={`px-3 py-2 ${
                            item.props.score_servicios === bestServ ? "bg-emerald-50/70" : ""
                          }`}
                        >
                          <div className="font-mono font-bold text-slate-900">
                            {item.props.score_servicios.toFixed(1)} / 100
                          </div>
                          <div className="text-[10.5px] text-slate-600">
                            Super: {item.props.supermercados_total} · Farma: {item.props.farmacias_total}{" "}
                            · Parq: {item.props.parques_total}
                          </div>
                        </td>
                      );
                    }
                    const h = item.kind === "property" ? item.hex : item.props;
                    return (
                      <td
                        key={item.key}
                        className={`px-3 py-2 ${
                          h.score_servicios === bestServ ? "bg-emerald-50/70" : ""
                        }`}
                      >
                        <div className="font-mono font-bold text-slate-900">
                          {h.score_servicios.toFixed(1)} / 100
                        </div>
                        <div className="text-[10.5px] text-slate-600">
                          Super: {h.supermercados_1km} · Farma: {h.farmacias_1km} · Parq:{" "}
                          {h.parques_1km} (1 km)
                        </div>
                      </td>
                    );
                  })}
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}
