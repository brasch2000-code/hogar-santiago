"use client";

import {
  X,
  ZoomIn,
  ShieldAlert,
  TrainFront,
  GraduationCap,
  HeartPulse,
  ShoppingBag,
  Info,
  Scale,
  Check,
  ExternalLink,
  Pencil,
} from "lucide-react";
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
import { isPropertyEval } from "@/lib/properties";
import type {
  EvaluatedZone,
  HexagonProps,
  PropertyEvaluation,
  SearchPreferences,
  SelectedZone,
  UserProperty,
} from "@/lib/types";

interface ZoneDetailDrawerProps {
  selected: SelectedZone | null;
  evaluated: EvaluatedZone | PropertyEvaluation | null;
  prefs: SearchPreferences;
  ufClpRef: number;
  enuscPeriodo: string;
  ceadPeriodo: string;
  stopPeriodo: string;
  paesPeriodo: string;
  snedPeriodo: string;
  siiPeriodo?: string;
  inCompare: boolean;
  compareFull: boolean;
  onToggleCompare: () => void;
  onEditProperty?: (prop: UserProperty) => void;
  onClose: () => void;
  onZoomToComuna: (lon: number, lat: number) => void;
}

export function ZoneDetailDrawer({
  selected,
  evaluated,
  prefs,
  ufClpRef,
  enuscPeriodo,
  ceadPeriodo,
  stopPeriodo,
  paesPeriodo,
  snedPeriodo,
  siiPeriodo = "Reavalúo No Agrícola 2026",
  inCompare,
  compareFull,
  onToggleCompare,
  onEditProperty,
  onClose,
  onZoomToComuna,
}: ZoneDetailDrawerProps) {
  if (!selected || !evaluated) return null;

  const norm = getNormalizedWeights(prefs.pesos);
  const isProp = selected.kind === "property";
  const isMicro = selected.kind === "micro" || isProp;
  const hexProps: HexagonProps | null = isProp
    ? selected.hex
    : selected.kind === "micro"
    ? selected.props
    : null;
  const p = isProp ? selected.hex : selected.props;
  const userProp = isProp ? selected.property : null;

  const activeOp = userProp ? userProp.operacion : prefs.operacion;
  const activeTip = userProp ? userProp.tipologia : prefs.tipologia;
  const activeM2 = userProp ? userProp.superficieM2 : prefs.superficieM2;
  const isArriendo = activeOp === "arriendo";

  const unitLabel = isArriendo ? `${formatCLP(evaluated.precioM2)}/m²` : `${formatUF(evaluated.precioM2, 1)}/m²`;
  const totalLabel = isArriendo
    ? `${formatCLP(evaluated.precioTotalEstimado)}/mes`
    : formatUF(evaluated.precioTotalEstimado, 0);
  const approxAlt = isArriendo
    ? `≈ ${formatUF(evaluated.precioTotalEstimado / ufClpRef, 1)}/mes`
    : `≈ ${formatCLP(evaluated.precioTotalEstimado * ufClpRef)}`;

  const diff = evaluated.diffPresupuestoPct;
  const propEval = isPropertyEval(evaluated) ? evaluated : null;

  const dimScoreMap = {
    precio: evaluated.scorePrecio,
    seguridad: evaluated.metricMap.score_seguridad,
    transporte: evaluated.metricMap.score_transporte,
    educacion: evaluated.metricMap.score_educacion,
    salud: evaluated.metricMap.score_salud,
    servicios: evaluated.metricMap.score_servicios,
  };

  return (
    <>
      <div
        className="fixed inset-0 z-30 bg-slate-900/25 backdrop-blur-[1px] lg:hidden"
        onClick={onClose}
        aria-hidden="true"
      />
      <aside className="panel-scroll fixed inset-y-0 right-0 z-40 flex w-full max-w-sm flex-col overflow-y-auto border-l border-slate-200 bg-white shadow-2xl lg:relative lg:z-20 lg:w-[360px] lg:shadow-lg">
        {/* Header */}
        <div className="sticky top-0 z-10 flex items-start justify-between gap-3 border-b border-slate-200 bg-white/95 p-4 backdrop-blur">
          <div className="min-w-0">
            <div className="mb-1 flex flex-wrap items-center gap-1.5">
              <span
                className={`rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${
                  isProp
                    ? "bg-violet-100 text-violet-800"
                    : isMicro
                    ? "bg-indigo-100 text-indigo-800"
                    : "bg-slate-100 text-slate-700"
                }`}
              >
                {isProp ? "Mi Propiedad (Pieza B)" : isMicro ? "Micro-zona · Hex ~450 m" : "Comuna"}
              </span>
              {selected.kind === "micro" && (
                <span className="font-mono text-[10px] text-slate-400">{selected.props.hex_id}</span>
              )}
            </div>
            <h2 className="truncate text-lg font-bold text-slate-900">
              {userProp ? userProp.titulo : p.comuna}
            </h2>
            {isMicro && hexProps && (
              <p className="truncate text-xs text-slate-500">
                {userProp ? `${userProp.comuna} · ` : ""}Metro {hexProps.metro_cercano} (
                {formatMeters(hexProps.metro_dist_m)})
              </p>
            )}
          </div>

          <div className="flex items-start gap-2">
            <div
              className={`flex flex-col items-center rounded-xl px-2.5 py-1.5 ${scoreBadgeClass(
                evaluated.scoreTotal
              )}`}
            >
              <span className="font-mono text-lg font-bold leading-none">
                {evaluated.scoreTotal.toFixed(1)}
              </span>
              <span className="text-[9px] uppercase tracking-wider opacity-90">Puntaje</span>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Cerrar ficha"
              className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="space-y-4 p-4">
          <div className="flex gap-2">
            <button
              type="button"
              disabled={!inCompare && compareFull}
              onClick={onToggleCompare}
              className={`inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition ${
                inCompare
                  ? "border-emerald-600 bg-emerald-600 text-white"
                  : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50 disabled:opacity-40"
              }`}
            >
              {inCompare ? <Check className="h-3.5 w-3.5" /> : <Scale className="h-3.5 w-3.5" />}
              {inCompare ? "En comparador" : compareFull ? "Comparador lleno (3/3)" : "Agregar a comparar"}
            </button>
            {isProp && userProp && onEditProperty && (
              <button
                type="button"
                onClick={() => onEditProperty(userProp)}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-900 transition hover:bg-amber-100"
              >
                <Pencil className="h-3.5 w-3.5" />
                Editar
              </button>
            )}
            {!isMicro && (
              <button
                type="button"
                onClick={() => onZoomToComuna(p.lon, p.lat)}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-indigo-200 bg-indigo-50 px-3 py-2 text-xs font-semibold text-indigo-800 transition hover:bg-indigo-100"
              >
                <ZoomIn className="h-4 w-4" />
                Micro
              </button>
            )}
          </div>

          {/* Precio */}
          <section className="rounded-xl border border-slate-200 bg-slate-50/70 p-3">
            <div className="mb-1 flex items-center justify-between gap-2">
              <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                {isProp ? "Precio real (Pieza B)" : "Precio estimado (Pieza A)"}
              </span>
              <span
                className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                  diff <= 0 ? "bg-emerald-100 text-emerald-800" : "bg-rose-100 text-rose-700"
                }`}
              >
                {diff <= 0
                  ? `${Math.abs(Math.round(diff))}% bajo presup.`
                  : `${Math.round(diff)}% sobre presup.`}
              </span>
            </div>
            <div className="flex items-baseline justify-between gap-2">
              <span className="text-xl font-bold text-slate-900">{totalLabel}</span>
              <span className="text-xs font-medium text-slate-500">{approxAlt}</span>
            </div>
            <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] text-slate-600">
              <span>
                {activeTip === "depto" ? "Depto" : "Casa"} · {activeM2} m²
              </span>
              <span>Unitario: {unitLabel}</span>
              {selected.kind === "micro" && hexProps && (() => {
                const activeFactor =
                  activeTip === "depto"
                    ? hexProps.factor_micro_precio_depto
                    : hexProps.factor_micro_precio_casa;
                const pct = Math.round((activeFactor - 1) * 100);
                const pctLabel = `${pct >= 0 ? "+" : ""}${pct}% vs. comuna`;
                return (
                  <span>
                    Ajuste {activeTip}:{" "}
                    <strong>×{activeFactor.toFixed(2).replace(".", ",")}</strong> ({pctLabel})
                  </span>
                );
              })()}
            </div>

            {isMicro && hexProps && (
              <div className="mt-2 rounded-lg border border-slate-200 bg-white p-2.5 text-[10.5px] text-slate-700">
                <div className="mb-1.5 flex flex-wrap items-center justify-between gap-1.5">
                  <span className="font-bold text-slate-800">
                    Calibración SII — {siiPeriodo}
                  </span>
                  <span
                    className={`rounded-full px-2 py-0.5 text-[9.5px] font-semibold ${
                      hexProps.sii_ah_origen === "directo"
                        ? "bg-emerald-100 text-emerald-800"
                        : hexProps.sii_ah_origen === "comercial_acotado"
                        ? "bg-amber-100 text-amber-800"
                        : "bg-slate-200 text-slate-700"
                    }`}
                  >
                    {hexProps.sii_ah_origen === "directo"
                      ? `AH ${hexProps.sii_ah_codigo}`
                      : hexProps.sii_ah_origen === "comercial_acotado"
                      ? `AH ${hexProps.sii_ah_codigo} (comercial acotado)`
                      : `Entorno cercano (${hexProps.sii_ah_codigo})`}
                  </span>
                </div>
                <div className="grid grid-cols-3 gap-1.5 text-center">
                  <div className="rounded bg-slate-50 px-1.5 py-1 ring-1 ring-slate-200/70">
                    <div className="font-mono text-[11px] font-bold text-slate-900">
                      {hexProps.sii_vut_uf_m2.toLocaleString("es-CL", {
                        minimumFractionDigits: 1,
                        maximumFractionDigits: 1,
                      })}{" "}
                      UF/m²
                    </div>
                    <div className="text-[9px] text-slate-500">
                      {formatCLP(hexProps.sii_vut_clp_m2)}/m²
                    </div>
                  </div>
                  <div className="rounded bg-slate-50 px-1.5 py-1 ring-1 ring-slate-200/70">
                    <div className="text-[11px] font-bold text-slate-900">
                      {hexProps.sii_cat_constructiva}
                    </div>
                    <div className="text-[9px] text-slate-500">Cat. constr.</div>
                  </div>
                  <div className="rounded bg-slate-50 px-1.5 py-1 ring-1 ring-slate-200/70">
                    <div className="text-[11px] font-bold text-slate-900">
                      {hexProps.sii_densidad}
                    </div>
                    <div className="text-[9px] text-slate-500">Densificación</div>
                  </div>
                </div>
                <div className="mt-1.5 flex items-center justify-between text-[10px] text-slate-500">
                  <span>
                    Depto{" "}
                    <strong className="font-mono text-slate-800">
                      ×{hexProps.factor_micro_precio_depto.toFixed(2).replace(".", ",")}
                    </strong>
                    {" · "}Casa{" "}
                    <strong className="font-mono text-slate-800">
                      ×{hexProps.factor_micro_precio_casa.toFixed(2).replace(".", ",")}
                    </strong>
                  </span>
                  <span className="text-[9.5px] text-slate-400">VUT suelo SII</span>
                </div>
              </div>
            )}

            {selected.kind === "comuna" &&
              selected.props.sii_vut_mediana_uf_m2 !== undefined && (
                <div className="mt-2 rounded-lg bg-white px-2.5 py-1.5 text-[10.5px] text-slate-600 ring-1 ring-slate-200">
                  Suelo SII mediano:{" "}
                  <strong className="font-mono text-slate-900">
                    {selected.props.sii_vut_mediana_uf_m2.toLocaleString("es-CL", {
                      minimumFractionDigits: 1,
                      maximumFractionDigits: 1,
                    })}{" "}
                    UF/m²
                  </strong>{" "}
                  · <strong>{selected.props.sii_ah_count ?? 0}</strong> áreas homogéneas ({siiPeriodo})
                </div>
              )}

            {isProp && propEval && (
              <div className="mt-2 rounded-lg bg-white px-2.5 py-1.5 text-[11px] ring-1 ring-slate-200">
                <div className="flex items-center justify-between">
                  <span className="text-slate-500">Referencia del sector:</span>
                  <span className="font-mono font-medium text-slate-800">
                    {isArriendo
                      ? `${formatCLP(propEval.sectorRefM2)}/m²`
                      : `${formatUF(propEval.sectorRefM2, 1)}/m²`}
                  </span>
                </div>
                <div className="mt-0.5 flex items-center justify-between">
                  <span className="text-slate-500">Comparación real vs sector:</span>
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
              </div>
            )}

            {userProp && (userProp.dormitorios !== undefined || userProp.urlReferencia || userProp.notas) && (
              <div className="mt-2 space-y-1 border-t border-slate-200 pt-2 text-[11px] text-slate-600">
                {(userProp.dormitorios !== undefined || userProp.banos !== undefined) && (
                  <div>
                    {userProp.dormitorios ?? "—"} dorm. · {userProp.banos ?? "—"} baños · {userProp.direccion}
                  </div>
                )}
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

            {!isProp && (
              <p className="mt-1.5 flex items-start gap-1 text-[10px] leading-tight text-slate-500">
                <Info className="mt-0.5 h-3 w-3 shrink-0 text-slate-400" />
                Valor referencial estimado (no proviene de avisos scrapeados). UF ref. {formatCLP(ufClpRef)}.
              </p>
            )}

            {/* Gastos comunes / Dividendo estimado */}
            {(evaluated.gastoComunEstimadoClp > 0 || (activeOp === "venta" && evaluated.dividendoEstimadoClp)) && (
              <div className="mt-2 flex flex-wrap items-center justify-between gap-2 rounded-lg bg-white px-2.5 py-1.5 text-[10.5px] ring-1 ring-slate-200">
                {activeOp === "venta" && evaluated.dividendoEstimadoClp && (
                  <span>
                    Dividendo est. ({prefs.financiero.piePct}% pie, {prefs.financiero.plazoAnios}a):{" "}
                    <strong className="font-mono text-slate-900">
                      {formatCLP(evaluated.dividendoEstimadoClp)}/mes
                    </strong>
                  </span>
                )}
                {evaluated.gastoComunEstimadoClp > 0 && (
                  <span>
                    GC est.:{" "}
                    <strong className="font-mono text-slate-900">
                      +{formatCLP(evaluated.gastoComunEstimadoClp)}/mes
                    </strong>
                  </span>
                )}
              </div>
            )}
          </section>

          {/* Inversión y Plusvalía contextual (solo en modo Compra, 2C.4) */}
          {activeOp === "venta" && (
            <section className="rounded-xl border border-emerald-200 bg-emerald-50/50 p-3">
              <div className="mb-1.5 flex items-center justify-between">
                <h3 className="text-[11px] font-bold uppercase tracking-wide text-emerald-900">
                  Inversión y Plusvalía
                </h3>
                <span className="text-[10px] font-medium text-emerald-700">Solo Compra</span>
              </div>
              <div className="grid grid-cols-2 gap-2 text-center">
                <div className="rounded-lg bg-white p-2 ring-1 ring-emerald-100">
                  <div className="font-mono text-sm font-bold text-emerald-800">
                    {(
                      activeTip === "depto"
                        ? p.cap_rate_bruto_depto_pct
                        : p.cap_rate_bruto_casa_pct
                    )?.toFixed(2).replace(".", ",") ?? "—"}
                    %
                  </div>
                  <div className="text-[9.5px] text-slate-500">Cap Rate bruto anual</div>
                </div>
                <div className="rounded-lg bg-white p-2 ring-1 ring-emerald-100">
                  <div className="font-mono text-sm font-bold text-slate-900">
                    {p.sii_plusvalia_suelo_pct !== undefined
                      ? `${p.sii_plusvalia_suelo_pct >= 0 ? "+" : ""}${p.sii_plusvalia_suelo_pct
                          .toFixed(1)
                          .replace(".", ",")}%`
                      : "—"}
                  </div>
                  <div className="text-[9.5px] text-slate-500">Suelo SII 2022→2026</div>
                </div>
              </div>
              {hexProps && hexProps.futuro_dist_m !== undefined && hexProps.futuro_dist_m <= 1200 && (
                <div className="mt-2 rounded-lg bg-white px-2 py-1 text-[10.5px] text-violet-900 ring-1 ring-violet-100">
                  Catalizador futuro: <strong>{hexProps.futuro_estacion_cercana}</strong> (
                  {hexProps.futuro_linea_cercana}) a {formatMeters(hexProps.futuro_dist_m)}
                </div>
              )}
            </section>
          )}

          {/* Sellos Ambientales pasivos (2C.2) */}
          {(p.aire_mp25_anual !== undefined || (hexProps && (hexProps.alerta_ruido || hexProps.alerta_falla_san_ramon))) && (
            <section className="flex flex-wrap gap-1.5">
              {p.aire_mp25_anual !== undefined && (
                <span
                  className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ring-1 ${
                    p.alerta_aire === "Buena"
                      ? "bg-emerald-50 text-emerald-800 ring-emerald-200"
                      : p.alerta_aire === "Moderada"
                      ? "bg-amber-50 text-amber-800 ring-amber-200"
                      : "bg-rose-50 text-rose-800 ring-rose-200"
                  }`}
                >
                  Aire MP2,5: {p.aire_mp25_anual.toFixed(1).replace(".", ",")} µg/m³ ({p.alerta_aire})
                </span>
              )}
              {hexProps?.alerta_ruido && (
                <span
                  className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ring-1 ${
                    hexProps.alerta_ruido === "Baja"
                      ? "bg-emerald-50 text-emerald-800 ring-emerald-200"
                      : hexProps.alerta_ruido === "Moderada"
                      ? "bg-amber-50 text-amber-800 ring-amber-200"
                      : "bg-rose-50 text-rose-800 ring-rose-200"
                  }`}
                >
                  Ruido: {hexProps.alerta_ruido}
                </span>
              )}
              {hexProps?.alerta_falla_san_ramon && (
                <span className="rounded-full bg-orange-50 px-2 py-0.5 text-[10px] font-semibold text-orange-900 ring-1 ring-orange-200">
                  Cercano a traza Falla San Ramón (&lt;600 m)
                </span>
              )}
            </section>
          )}

          {/* Desglose 6 dimensiones */}
          <section className="space-y-2">
            <h3 className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
              Desglose ponderado (0–100)
            </h3>
            <div className="space-y-2">
              {WEIGHT_KEYS.map((key) => {
                const val = dimScoreMap[key];
                const pctW = Math.round(norm[key] * 100);
                return (
                  <div key={key}>
                    <div className="mb-0.5 flex items-center justify-between text-xs">
                      <span className="text-slate-700">
                        {WEIGHT_LABELS[key]}{" "}
                        <span className="font-mono text-[10px] text-slate-400">({pctW}%)</span>
                      </span>
                      <span className="font-mono font-semibold text-slate-900">{val.toFixed(1)}</span>
                    </div>
                    <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100">
                      <div
                        className="h-full rounded-full transition-all"
                        style={{
                          width: `${Math.max(2, Math.min(100, val))}%`,
                          backgroundColor: scoreColorHex(val),
                        }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          {/* Seguridad - datos oficiales */}
          <section className="rounded-xl border border-slate-200 p-3">
            <div className="mb-2 flex items-center justify-between">
              <h3 className="flex items-center gap-1.5 text-xs font-bold text-slate-900">
                <ShieldAlert className="h-4 w-4 text-slate-600" />
                Seguridad — Respaldo oficial
              </h3>
              <span className="font-mono text-xs font-bold text-slate-800">
                {evaluated.metricMap.score_seguridad.toFixed(1)}/100
              </span>
            </div>
            <div className="grid grid-cols-2 gap-2 text-xs">
              <div className="rounded-lg bg-slate-50 p-2">
                <div className="text-[10px] text-slate-500">Hogares victimizados</div>
                <div className="font-mono text-sm font-bold text-slate-900">
                  {p.enusc_vhdv_pct.toFixed(2).replace(".", ",")}%
                </div>
                <div className="text-[10px] text-slate-400">
                  ENUSC {enuscPeriodo} · {p.score_enusc.toFixed(0)} pts
                </div>
              </div>
              <div className="rounded-lg bg-slate-50 p-2">
                <div className="text-[10px] text-slate-500">Homicidios / 100k</div>
                <div className="font-mono text-sm font-bold text-slate-900">
                  {p.homicidios_tasa_100k.toFixed(1).replace(".", ",")}
                </div>
                <div className="text-[10px] text-slate-400">CEAD {ceadPeriodo}</div>
              </div>
              <div className="rounded-lg bg-slate-50 p-2">
                <div className="text-[10px] text-slate-500">Portonazos / 100k</div>
                <div className="font-mono text-sm font-bold text-slate-900">
                  {p.portonazos_tasa_100k !== undefined
                    ? p.portonazos_tasa_100k.toFixed(1).replace(".", ",")
                    : "—"}
                </div>
                <div className="text-[10px] text-slate-400">Robo violento vehículo</div>
              </div>
              <div className="rounded-lg bg-slate-50 p-2">
                <div className="text-[10px] text-slate-500">Robo vivienda / 100k</div>
                <div className="font-mono text-sm font-bold text-slate-900">
                  {p.robo_vivienda_tasa_100k !== undefined
                    ? p.robo_vivienda_tasa_100k.toFixed(1).replace(".", ",")
                    : "—"}
                </div>
                <div className="text-[10px] text-slate-400">Lugar habitado CEAD</div>
              </div>
              <div className="rounded-lg bg-slate-50 p-2">
                <div className="text-[10px] text-slate-500">Lesiones graves / 100k</div>
                <div className="font-mono text-sm font-bold text-slate-900">
                  {p.lesiones_graves_tasa_100k.toFixed(1).replace(".", ",")}
                </div>
                <div className="text-[10px] text-slate-400">
                  Gravedad: {p.score_gravedad_cead.toFixed(0)} pts
                </div>
              </div>
              <div className="rounded-lg bg-slate-50 p-2">
                <div className="text-[10px] text-slate-500">Tasa DMCS / 100k (ref.)</div>
                <div className="font-mono text-sm font-bold text-slate-900">
                  {p.dmcs_tasa_100k.toLocaleString("es-CL", { maximumFractionDigits: 1 })}
                </div>
                <div className="text-[10px] text-slate-400">No pondera el índice</div>
              </div>
            </div>
            {isMicro && hexProps ? (
              <div className="mt-2.5 rounded-lg border border-slate-200 bg-slate-50/70 p-2.5">
                <div className="mb-1.5 flex flex-wrap items-center justify-between gap-1.5">
                  <span className="text-[10.5px] font-bold text-slate-800">
                    Entorno micro — Carabineros STOP
                  </span>
                  <span
                    className={`rounded-full px-2 py-0.5 text-[9.5px] font-semibold ${
                      hexProps.stop_nivel_relativo === "Más tranquilo"
                        ? "bg-emerald-100 text-emerald-800"
                        : hexProps.stop_nivel_relativo === "Foco crítico"
                        ? "bg-rose-100 text-rose-800"
                        : hexProps.stop_nivel_relativo === "Presión alta"
                        ? "bg-amber-100 text-amber-800"
                        : "bg-slate-200 text-slate-700"
                    }`}
                  >
                    {hexProps.stop_nivel_relativo} (
                    {hexProps.delta_seguridad_stop >= 0 ? "+" : ""}
                    {hexProps.delta_seguridad_stop.toFixed(1)} vs. {hexProps.score_seguridad_comuna.toFixed(0)})
                  </span>
                </div>
                <div className="grid grid-cols-4 gap-1 text-center text-[10px]">
                  <div className="rounded bg-white py-1 ring-1 ring-slate-200/80">
                    <div className="font-mono text-xs font-bold text-slate-900">
                      {hexProps.stop_robos_violencia_12m}
                    </div>
                    <div className="text-[9px] text-slate-500">R. Viol.</div>
                  </div>
                  <div className="rounded bg-white py-1 ring-1 ring-slate-200/80">
                    <div className="font-mono text-xs font-bold text-slate-900">
                      {hexProps.stop_lesiones_12m}
                    </div>
                    <div className="text-[9px] text-slate-500">Lesiones</div>
                  </div>
                  <div className="rounded bg-white py-1 ring-1 ring-slate-200/80">
                    <div className="font-mono text-xs font-bold text-slate-900">
                      {hexProps.stop_robos_fuerza_12m}
                    </div>
                    <div className="text-[9px] text-slate-500">R. Fuerza</div>
                  </div>
                  <div className="rounded bg-white py-1 ring-1 ring-slate-200/80">
                    <div className="font-mono text-xs font-bold text-slate-500">
                      {hexProps.stop_hurtos_12m}
                    </div>
                    <div className="text-[9px] text-slate-400">Hurtos ref.</div>
                  </div>
                </div>
                <div className="mt-2 rounded bg-white px-2 py-1 text-[10.5px] text-slate-700 ring-1 ring-slate-200/80">
                  <strong>{hexProps.cuadrante_nombre}</strong> · {hexProps.comisaria_nombre}
                </div>
                <p className="mt-1.5 text-[9.5px] leading-tight text-slate-500">
                  Casos estimados 12 m ({stopPeriodo}). Modula ±15 pts el ancla comunal ENUSC+CEAD sin que la baja denuncia altere el ranking entre comunas.
                </p>
              </div>
            ) : selected.kind === "comuna" ? (
              <div className="mt-2 rounded-lg bg-slate-50 px-2.5 py-1.5 text-[10.5px] text-slate-600">
                Rango micro STOP en la comuna:{" "}
                <strong className="font-mono text-slate-900">
                  {selected.props.seguridad_micro_min.toFixed(0)}–{selected.props.seguridad_micro_max.toFixed(0)}/100
                </strong>
                . Haz zoom para ver focos y cuadrantes.
              </div>
            ) : null}
            <p className="mt-2 text-[10px] leading-tight text-slate-500">
              Ancla comunal: ENUSC {enuscPeriodo} (65%) + delitos graves CEAD {ceadPeriodo} (35%).
              La tasa DMCS solo se muestra como referencia por la población flotante.
            </p>
          </section>

          {/* Transporte multimodal */}
          <section className="rounded-xl border border-slate-200 p-3">
            <div className="mb-2 flex items-center justify-between">
              <h3 className="flex items-center gap-1.5 text-xs font-bold text-slate-900">
                <TrainFront className="h-4 w-4 text-rose-600" />
                Transporte multimodal
              </h3>
              <span className="font-mono text-xs font-bold text-slate-800">
                {evaluated.metricMap.score_transporte.toFixed(1)}/100
              </span>
            </div>
            {evaluated.commuteResult && (
              <div className="mb-2 rounded-lg bg-teal-50 px-2.5 py-1.5 text-[11px] text-teal-900 ring-1 ring-teal-200">
                Viaje a tus destinos en hora punta:{" "}
                <strong className="font-mono">~{Math.round(evaluated.commuteResult.minPunta)} min</strong>
                {evaluated.commuteResult.tacoExtraPct !== null && (
                  <span className="text-teal-700"> (+{evaluated.commuteResult.tacoExtraPct}% taco vs. libre)</span>
                )}
              </div>
            )}
            {p.score_trans_metro_tren !== undefined && (
              <div className="mb-2 flex flex-wrap gap-1 text-[9.5px] font-semibold">
                <span className="rounded bg-rose-50 px-1.5 py-0.5 text-rose-800">
                  Metro/Tren {Math.round(p.score_trans_metro_tren)}
                </span>
                <span className="rounded bg-sky-50 px-1.5 py-0.5 text-sky-800">
                  Bus {Math.round(p.score_trans_bus ?? 0)}
                </span>
                <span className="rounded bg-amber-50 px-1.5 py-0.5 text-amber-800">
                  Auto {Math.round(p.score_trans_auto ?? 0)}
                </span>
                <span className="rounded bg-cyan-50 px-1.5 py-0.5 text-cyan-800">
                  Bici {Math.round(p.score_trans_bici ?? 0)}
                </span>
                <span className="rounded bg-violet-50 px-1.5 py-0.5 text-violet-800">
                  Futuro {Math.round(p.score_trans_futuro ?? 0)}
                </span>
              </div>
            )}
            {isMicro && hexProps ? (
              <dl className="space-y-1.5 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <dt className="text-slate-500">Metro más cercano</dt>
                  <dd className="flex items-center gap-1 text-right font-medium text-slate-900">
                    {hexProps.metro_cercano} · {formatMeters(hexProps.metro_dist_m)}
                    {hexProps.metro_cercano_comb && (
                      <span className="rounded bg-amber-100 px-1 text-[9px] font-semibold text-amber-800">
                        Comb.
                      </span>
                    )}
                  </dd>
                </div>
                {hexProps.tren_dist_m !== undefined && hexProps.tren_cercano && (
                  <div className="flex items-center justify-between gap-2">
                    <dt className="text-slate-500">EFE Tren Nos</dt>
                    <dd className="text-right font-medium text-slate-900">
                      {hexProps.tren_cercano} · {formatMeters(hexProps.tren_dist_m)}
                    </dd>
                  </div>
                )}
                <div className="flex items-center justify-between gap-2">
                  <dt className="text-slate-500">Combinación más cercana</dt>
                  <dd className="text-right font-medium text-slate-900">
                    {hexProps.metro_comb_cercano} · {formatMeters(hexProps.metro_comb_dist_m)}
                  </dd>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <dt className="text-slate-500">Buses Red (punta 07:30–08:30)</dt>
                  <dd className="font-mono font-medium text-slate-900">
                    {hexProps.buses_punta_1h_500m ?? 0}/h ({hexProps.rutas_punta_500m ?? 0} rec.)
                  </dd>
                </div>
                {hexProps.auto_min_centro_punta !== undefined && (
                  <div className="flex items-center justify-between gap-2">
                    <dt className="text-slate-500">Auto punta Centro / Sanh.</dt>
                    <dd className="font-mono font-medium text-slate-900">
                      {Math.round(hexProps.auto_min_centro_punta)} / {Math.round(hexProps.auto_min_sanhattan_punta ?? 0)} min
                    </dd>
                  </div>
                )}
                {hexProps.auto_taco_extra_pct !== undefined && (
                  <div className="flex items-center justify-between gap-2">
                    <dt className="text-slate-500">Taco extra / autopista</dt>
                    <dd className="text-right font-medium text-slate-900">
                      +{Math.round(hexProps.auto_taco_extra_pct)}% · {formatMeters(hexProps.autopista_dist_m ?? 0)}
                    </dd>
                  </div>
                )}
                {hexProps.ciclovia_dist_m !== undefined && (
                  <div className="flex items-center justify-between gap-2">
                    <dt className="text-slate-500">Ciclovías</dt>
                    <dd className="font-mono font-medium text-slate-900">
                      {formatMeters(hexProps.ciclovia_dist_m)} · {(hexProps.ciclovia_km_1km ?? 0).toFixed(1)} km (1 km)
                    </dd>
                  </div>
                )}
                {hexProps.futuro_estacion_cercana && hexProps.futuro_dist_m !== undefined && (
                  <div className="flex items-center justify-between gap-2">
                    <dt className="text-slate-500">Futuro Metro/EFE</dt>
                    <dd className="text-right font-medium text-violet-800">
                      {hexProps.futuro_estacion_cercana} ({hexProps.futuro_linea_cercana}) ·{" "}
                      {formatMeters(hexProps.futuro_dist_m)}
                    </dd>
                  </div>
                )}
              </dl>
            ) : selected.kind === "comuna" ? (
              <dl className="space-y-1.5 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <dt className="text-slate-500">Estaciones Metro en comuna</dt>
                  <dd className="font-mono font-medium text-slate-900">
                    {selected.props.estaciones_metro_total}
                  </dd>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <dt className="text-slate-500">Distancia mediana a Metro</dt>
                  <dd className="font-mono font-medium text-slate-900">
                    {formatMeters(selected.props.metro_dist_mediana_m)}
                  </dd>
                </div>
                {selected.props.auto_min_centro_punta !== undefined && (
                  <div className="flex items-center justify-between gap-2">
                    <dt className="text-slate-500">Auto punta prom. Centro / Sanh.</dt>
                    <dd className="font-mono font-medium text-slate-900">
                      {Math.round(selected.props.auto_min_centro_punta)} / {Math.round(selected.props.auto_min_sanhattan_punta ?? 0)} min
                    </dd>
                  </div>
                )}
                {selected.props.ciclovia_km_prom !== undefined && (
                  <div className="flex items-center justify-between gap-2">
                    <dt className="text-slate-500">Ciclovía prom. en 1 km</dt>
                    <dd className="font-mono font-medium text-slate-900">
                      {selected.props.ciclovia_km_prom.toFixed(1)} km
                    </dd>
                  </div>
                )}
              </dl>
            ) : null}
          </section>

          {/* Educación, Salud y Servicios */}
          <section className="grid grid-cols-1 gap-2">
            <div className="rounded-xl border border-slate-200 p-3">
              <div className="mb-1.5 flex items-center justify-between">
                <h3 className="flex items-center gap-1.5 text-xs font-bold text-slate-900">
                  <GraduationCap className="h-4 w-4 text-indigo-600" />
                  Educación (Calidad + Jardines)
                </h3>
                <span className="font-mono text-xs font-bold text-slate-800">
                  {p.score_educacion.toFixed(1)}/100
                </span>
              </div>
              <div className="mb-2 flex flex-wrap gap-1.5 text-[10px] font-medium text-slate-600">
                <span className="rounded bg-indigo-50 px-1.5 py-0.5 text-indigo-800">
                  Colegios (75%): <strong>{p.score_colegios.toFixed(0)}</strong>
                </span>
                <span className="rounded bg-emerald-50 px-1.5 py-0.5 text-emerald-800">
                  Calidad (60%): <strong>{p.score_calidad_colegios.toFixed(0)}</strong>
                </span>
                <span className="rounded bg-pink-50 px-1.5 py-0.5 text-pink-800">
                  Jardines/SC (25%): <strong>{p.score_parvularia.toFixed(0)}</strong>
                </span>
              </div>
              <div className="mb-2 grid grid-cols-2 gap-1.5 text-xs">
                <div className="rounded-lg bg-slate-50 p-2">
                  <div className="text-[10px] text-slate-500">Calidad escolar</div>
                  <div className="font-mono text-sm font-bold text-slate-900">
                    {p.score_calidad_colegios.toFixed(1)}
                    <span className="text-[10px] font-normal text-slate-400">/100</span>
                  </div>
                  <div className="text-[10px] text-slate-400">
                    Acceso: {p.score_acceso_colegios.toFixed(0)} pts (15%)
                  </div>
                </div>
                <div className="rounded-lg bg-slate-50 p-2">
                  <div className="text-[10px] text-slate-500">PAES {paesPeriodo} prom.</div>
                  <div className="font-mono text-sm font-bold text-slate-900">
                    {p.colegios_paes_prom !== null ? Math.round(p.colegios_paes_prom) : "—"}
                    {p.colegios_paes_prom !== null && (
                      <span className="text-[10px] font-normal text-slate-400"> pts</span>
                    )}
                  </div>
                  <div className="text-[10px] text-slate-400">
                    {p.colegios_sned_prom !== null
                      ? `SNED ${p.colegios_sned_prom.toFixed(1).replace(".", ",")}`
                      : `SNED ${snedPeriodo}`}
                  </div>
                </div>
                <div className="rounded-lg bg-slate-50 p-2">
                  <div className="text-[10px] text-slate-500">
                    Alto rend. {isMicro ? "(2 km)" : "(comuna)"}
                  </div>
                  <div className="font-mono text-sm font-bold text-emerald-700">
                    {isMicro && hexProps
                      ? hexProps.colegios_alto_2km
                      : selected.kind === "comuna"
                      ? selected.props.colegios_alto_total
                      : 0}
                  </div>
                  <div className="text-[10px] text-slate-400">Calidad ≥ 68/100</div>
                </div>
                <div className="rounded-lg bg-slate-50 p-2">
                  <div className="text-[10px] text-slate-500">
                    Excelencia SNED {isMicro ? "(2 km)" : ""}
                  </div>
                  <div className="font-mono text-sm font-bold text-indigo-700">
                    {isMicro && hexProps
                      ? hexProps.colegios_excelencia_2km
                      : selected.kind === "comuna"
                      ? selected.props.colegios_excelencia_total
                      : 0}
                  </div>
                  <div className="text-[10px] text-slate-400">SNED {snedPeriodo}</div>
                </div>
              </div>
              {isMicro && hexProps ? (
                <div className="space-y-1 text-xs text-slate-600">
                  <div className="rounded-lg bg-emerald-50/70 px-2 py-1.5 text-[11px] text-emerald-950 ring-1 ring-emerald-100">
                    Mejor colegio cercano:{" "}
                    <strong>{hexProps.mejor_colegio_cercano}</strong> (
                    {formatMeters(hexProps.mejor_colegio_dist_m)} ·{" "}
                    {hexProps.mejor_colegio_paes !== null
                      ? `PAES ${Math.round(hexProps.mejor_colegio_paes)}`
                      : `Cal. ${Math.round(hexProps.mejor_colegio_calidad)}/100`}
                    )
                  </div>
                  <div>
                    <strong>{hexProps.colegios_regulares_2km}</strong> colegios K-12 en 2 km ·{" "}
                    <strong>{hexProps.colegios_1km}</strong> estab. en 1 km (
                    {hexProps.colegios_pagados_1km} pag. / {hexProps.colegios_subv_1km} subv. /{" "}
                    {hexProps.colegios_mun_1km} mun.-SLEP)
                  </div>
                  <div>
                    <strong>{hexProps.jardines_1km}</strong> jardines en 1 km (
                    <strong>{hexProps.salas_cuna_1km}</strong> con sala cuna)
                  </div>
                  <div className="text-[11px] text-slate-500">
                    Jardín más cercano: <strong className="text-slate-700">{hexProps.jardin_cercano}</strong> (
                    {formatMeters(hexProps.jardin_dist_m)})
                  </div>
                </div>
              ) : selected.kind === "comuna" ? (
                <div className="space-y-0.5 text-xs text-slate-600">
                  <div>
                    <strong>{selected.props.colegios_regulares_total}</strong> colegios regulares K-12 (
                    {selected.props.colegios_evaluados_total} eval. de {selected.props.colegios_total} estab.)
                  </div>
                  <div>
                    <strong>{selected.props.jardines_total}</strong> jardines infantiles (
                    <strong>{selected.props.salas_cuna_total}</strong> con sala cuna)
                  </div>
                </div>
              ) : null}
              <p className="mt-2 text-[10px] leading-tight text-slate-500">
                Calidad escolar basada en PAES {paesPeriodo} + índice de efectividad SNED {snedPeriodo} (base SIMCE).
              </p>
            </div>

            <div className="rounded-xl border border-slate-200 p-3">
              <div className="mb-1.5 flex items-center justify-between">
                <h3 className="flex items-center gap-1.5 text-xs font-bold text-slate-900">
                  <HeartPulse className="h-4 w-4 text-sky-600" />
                  Salud (DEIS / MINSAL)
                </h3>
                <span className="font-mono text-xs font-bold text-slate-800">
                  {p.score_salud.toFixed(1)}/100
                </span>
              </div>
              {isMicro && hexProps ? (
                <div className="space-y-0.5 text-xs text-slate-600">
                  <div>
                    Más cercano: <strong className="text-slate-800">{hexProps.salud_cercano}</strong> (
                    {formatMeters(hexProps.salud_dist_m)})
                  </div>
                  <div>
                    <strong>{hexProps.salud_1500m}</strong> centros en 1,5 km ·{" "}
                    <strong>{hexProps.urgencia_2km}</strong> urgencias/hospitales en 2 km
                  </div>
                </div>
              ) : selected.kind === "comuna" ? (
                <div className="text-xs text-slate-600">
                  <strong>{selected.props.salud_total}</strong> establecimientos vigentes en la comuna
                </div>
              ) : null}
            </div>

            <div className="rounded-xl border border-slate-200 p-3">
              <div className="mb-1.5 flex items-center justify-between">
                <h3 className="flex items-center gap-1.5 text-xs font-bold text-slate-900">
                  <ShoppingBag className="h-4 w-4 text-emerald-600" />
                  Servicios, parques y vida de barrio
                </h3>
                <span className="font-mono text-xs font-bold text-slate-800">
                  {evaluated.metricMap.score_servicios.toFixed(1)}/100
                </span>
              </div>
              {isMicro && hexProps ? (
                <div className="space-y-2">
                  <div className="grid grid-cols-3 gap-1.5 text-center text-xs">
                    <div className="rounded-lg bg-slate-50 py-1.5">
                      <div className="font-mono font-bold text-slate-900">{hexProps.supermercados_1km}</div>
                      <div className="text-[10px] text-slate-500">Super (1 km)</div>
                    </div>
                    <div className="rounded-lg bg-slate-50 py-1.5">
                      <div className="font-mono font-bold text-slate-900">{hexProps.farmacias_1km}</div>
                      <div className="text-[10px] text-slate-500">Farma (1 km)</div>
                    </div>
                    <div className="rounded-lg bg-slate-50 py-1.5">
                      <div className="font-mono font-bold text-slate-900">{hexProps.parques_1km}</div>
                      <div className="text-[10px] text-slate-500">Parques (1 km)</div>
                    </div>
                  </div>
                  {hexProps.parque_dist_m !== undefined && (
                    <div className="rounded-lg bg-emerald-50/70 px-2 py-1 text-[10.5px] text-emerald-950 ring-1 ring-emerald-100">
                      Parque más cercano:{" "}
                      <strong>{hexProps.parque_cercano || "Área verde"}</strong> ·{" "}
                      {formatMeters(hexProps.parque_dist_m)} ·{" "}
                      <strong>{(hexProps.parques_ha_1km ?? 0).toFixed(1)} ha</strong> verdes en 1 km
                    </div>
                  )}
                  <div className="grid grid-cols-3 gap-1.5 text-center text-[10.5px]">
                    <div className="rounded bg-slate-50 py-1">
                      <div className="font-mono font-bold text-slate-900">{hexProps.ferias_800m ?? 0}</div>
                      <div className="text-[9.5px] text-slate-500">Ferias (800 m)</div>
                    </div>
                    <div className="rounded bg-slate-50 py-1">
                      <div className="font-mono font-bold text-slate-900">{hexProps.comercios_barrio_800m ?? 0}</div>
                      <div className="text-[9.5px] text-slate-500">Barrio (800 m)</div>
                    </div>
                    <div className="rounded bg-slate-50 py-1">
                      <div className="font-mono font-bold text-slate-900">{hexProps.deporte_cultura_800m ?? 0}</div>
                      <div className="text-[9.5px] text-slate-500">Deporte/Cult.</div>
                    </div>
                  </div>
                </div>
              ) : selected.kind === "comuna" ? (
                <div className="grid grid-cols-3 gap-1.5 text-center text-xs">
                  <div className="rounded-lg bg-slate-50 py-1.5">
                    <div className="font-mono font-bold text-slate-900">{selected.props.supermercados_total}</div>
                    <div className="text-[10px] text-slate-500">Supermercados</div>
                  </div>
                  <div className="rounded-lg bg-slate-50 py-1.5">
                    <div className="font-mono font-bold text-slate-900">{selected.props.farmacias_total}</div>
                    <div className="text-[10px] text-slate-500">Farmacias</div>
                  </div>
                  <div className="rounded-lg bg-slate-50 py-1.5">
                    <div className="font-mono font-bold text-slate-900">{selected.props.parques_total}</div>
                    <div className="text-[10px] text-slate-500">Parques</div>
                  </div>
                </div>
              ) : null}
            </div>
          </section>
        </div>
      </aside>
    </>
  );
}
