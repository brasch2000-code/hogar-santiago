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
import type {
  EvaluatedZone,
  SearchPreferences,
  SelectedZone,
} from "@/lib/types";

interface ZoneDetailDrawerProps {
  selected: SelectedZone | null;
  evaluated: EvaluatedZone | null;
  prefs: SearchPreferences;
  ufClpRef: number;
  enuscPeriodo: string;
  ceadPeriodo: string;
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
  onClose,
  onZoomToComuna,
}: ZoneDetailDrawerProps) {
  if (!selected || !evaluated) return null;

  const norm = getNormalizedWeights(prefs.pesos);
  const p = selected.props;
  const isMicro = selected.kind === "micro";
  const isArriendo = prefs.operacion === "arriendo";
  const unitLabel = isArriendo ? `${formatCLP(evaluated.precioM2)}/m²` : `${formatUF(evaluated.precioM2, 1)}/m²`;
  const totalLabel = isArriendo
    ? `${formatCLP(evaluated.precioTotalEstimado)}/mes`
    : formatUF(evaluated.precioTotalEstimado, 0);
  const approxAlt = isArriendo
    ? `≈ ${formatUF(evaluated.precioTotalEstimado / ufClpRef, 1)}/mes`
    : `≈ ${formatCLP(evaluated.precioTotalEstimado * ufClpRef)}`;

  const diff = evaluated.diffPresupuestoPct;

  const dimScoreMap = {
    precio: evaluated.scorePrecio,
    seguridad: p.score_seguridad,
    transporte: p.score_transporte,
    educacion: p.score_educacion,
    salud: p.score_salud,
    servicios: p.score_servicios,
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
          <div className="mb-1 flex items-center gap-1.5">
            <span
              className={`rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${
                isMicro ? "bg-indigo-100 text-indigo-800" : "bg-slate-100 text-slate-700"
              }`}
            >
              {isMicro ? "Micro-zona · Hex ~450 m" : "Comuna"}
            </span>
            {isMicro && (
              <span className="font-mono text-[10px] text-slate-400">{selected.props.hex_id}</span>
            )}
          </div>
          <h2 className="truncate text-lg font-bold text-slate-900">{p.comuna}</h2>
          {isMicro && (
            <p className="truncate text-xs text-slate-500">
              Cerca de Metro {selected.props.metro_cercano} ({formatMeters(selected.props.metro_dist_m)})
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
        {!isMicro && (
          <button
            type="button"
            onClick={() => onZoomToComuna(p.lon, p.lat)}
            className="inline-flex w-full items-center justify-center gap-2 rounded-xl border border-indigo-200 bg-indigo-50 px-3 py-2 text-xs font-semibold text-indigo-800 transition hover:bg-indigo-100"
          >
            <ZoomIn className="h-4 w-4" />
            Ver micro-zonas hexagonales aquí
          </button>
        )}

        {/* Precio estimado */}
        <section className="rounded-xl border border-slate-200 bg-slate-50/70 p-3">
          <div className="mb-1 flex items-center justify-between">
            <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
              Precio estimado (Pieza A)
            </span>
            <span
              className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                diff <= 0 ? "bg-emerald-100 text-emerald-800" : "bg-rose-100 text-rose-700"
              }`}
            >
              {diff <= 0
                ? `${Math.abs(Math.round(diff))}% bajo presupuesto`
                : `${Math.round(diff)}% sobre presupuesto`}
            </span>
          </div>
          <div className="flex items-baseline justify-between gap-2">
            <span className="text-xl font-bold text-slate-900">{totalLabel}</span>
            <span className="text-xs font-medium text-slate-500">{approxAlt}</span>
          </div>
          <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] text-slate-600">
            <span>
              {prefs.tipologia === "depto" ? "Depto" : "Casa"} · {prefs.superficieM2} m²
            </span>
            <span>Unitario: {unitLabel}</span>
            {isMicro && (
              <span>
                Ajuste micro: <strong>×{selected.props.factor_micro_precio.toFixed(2)}</strong>
              </span>
            )}
          </div>
          <p className="mt-1.5 flex items-start gap-1 text-[10px] leading-tight text-slate-500">
            <Info className="mt-0.5 h-3 w-3 shrink-0 text-slate-400" />
            Valor referencial estimado (no proviene de avisos scrapeados). UF ref. {formatCLP(ufClpRef)}.
          </p>
        </section>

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
              {p.score_seguridad.toFixed(1)}/100
            </span>
          </div>
          <div className="grid grid-cols-2 gap-2 text-xs">
            <div className="rounded-lg bg-slate-50 p-2">
              <div className="text-[10px] text-slate-500">Hogares victimizados</div>
              <div className="font-mono text-sm font-bold text-slate-900">
                {p.enusc_vhdv_pct.toFixed(2).replace(".", ",")}%
              </div>
              <div className="text-[10px] text-slate-400">
                ENUSC {enuscPeriodo} · {p.score_enusc.toFixed(0)} pts (65%)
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
              <div className="text-[10px] text-slate-500">Lesiones graves / 100k</div>
              <div className="font-mono text-sm font-bold text-slate-900">
                {p.lesiones_graves_tasa_100k.toFixed(1).replace(".", ",")}
              </div>
              <div className="text-[10px] text-slate-400">
                Gravedad: {p.score_gravedad_cead.toFixed(0)} pts (35%)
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
          <p className="mt-2 text-[10px] leading-tight text-slate-500">
            La tasa DMCS agrupa delitos menores y se infla en comunas con alta población flotante
            (ej. Providencia, Santiago). El índice compuesto corrige eso usando ENUSC {enuscPeriodo} + delitos
            graves CEAD {ceadPeriodo}.
          </p>
        </section>

        {/* Transporte */}
        <section className="rounded-xl border border-slate-200 p-3">
          <div className="mb-2 flex items-center justify-between">
            <h3 className="flex items-center gap-1.5 text-xs font-bold text-slate-900">
              <TrainFront className="h-4 w-4 text-rose-600" />
              Transporte público
            </h3>
            <span className="font-mono text-xs font-bold text-slate-800">
              {p.score_transporte.toFixed(1)}/100
            </span>
          </div>
          {isMicro ? (
            <dl className="space-y-1.5 text-xs">
              <div className="flex items-center justify-between gap-2">
                <dt className="text-slate-500">Metro más cercano</dt>
                <dd className="flex items-center gap-1 text-right font-medium text-slate-900">
                  {selected.props.metro_cercano} · {formatMeters(selected.props.metro_dist_m)}
                  {selected.props.metro_cercano_comb && (
                    <span className="rounded bg-amber-100 px-1 text-[9px] font-semibold text-amber-800">
                      Comb.
                    </span>
                  )}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-2">
                <dt className="text-slate-500">Combinación más cercana</dt>
                <dd className="text-right font-medium text-slate-900">
                  {selected.props.metro_comb_cercano} · {formatMeters(selected.props.metro_comb_dist_m)}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-2">
                <dt className="text-slate-500">Estaciones en 1 km</dt>
                <dd className="font-mono font-medium text-slate-900">
                  {selected.props.metro_1km} ({selected.props.metro_comb_1km} comb.)
                </dd>
              </div>
              <div className="flex items-center justify-between gap-2">
                <dt className="text-slate-500">Paraderos Red en 500 m</dt>
                <dd className="font-mono font-medium text-slate-900">{selected.props.paraderos_500m}</dd>
              </div>
            </dl>
          ) : (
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
            </dl>
          )}
        </section>

        {/* Educación, Salud y Servicios */}
        <section className="grid grid-cols-1 gap-2">
          <div className="rounded-xl border border-slate-200 p-3">
            <div className="mb-1.5 flex items-center justify-between">
              <h3 className="flex items-center gap-1.5 text-xs font-bold text-slate-900">
                <GraduationCap className="h-4 w-4 text-indigo-600" />
                Educación (MINEDUC 2026)
              </h3>
              <span className="font-mono text-xs font-bold text-slate-800">
                {p.score_educacion.toFixed(1)}/100
              </span>
            </div>
            {isMicro ? (
              <div className="text-xs text-slate-600">
                <strong>{selected.props.colegios_1km}</strong> colegios en 1 km ·{" "}
                {selected.props.colegios_pagados_1km} pag. / {selected.props.colegios_subv_1km} subv. /{" "}
                {selected.props.colegios_mun_1km} mun.-SLEP
              </div>
            ) : (
              <div className="text-xs text-slate-600">
                <strong>{selected.props.colegios_total}</strong> colegios activos en la comuna
              </div>
            )}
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
            {isMicro ? (
              <div className="space-y-0.5 text-xs text-slate-600">
                <div>
                  Más cercano: <strong className="text-slate-800">{selected.props.salud_cercano}</strong> (
                  {formatMeters(selected.props.salud_dist_m)})
                </div>
                <div>
                  <strong>{selected.props.salud_1500m}</strong> centros en 1,5 km ·{" "}
                  <strong>{selected.props.urgencia_2km}</strong> urgencias/hospitales en 2 km
                </div>
              </div>
            ) : (
              <div className="text-xs text-slate-600">
                <strong>{selected.props.salud_total}</strong> establecimientos vigentes en la comuna
              </div>
            )}
          </div>

          <div className="rounded-xl border border-slate-200 p-3">
            <div className="mb-1.5 flex items-center justify-between">
              <h3 className="flex items-center gap-1.5 text-xs font-bold text-slate-900">
                <ShoppingBag className="h-4 w-4 text-emerald-600" />
                Servicios y áreas verdes (OSM)
              </h3>
              <span className="font-mono text-xs font-bold text-slate-800">
                {p.score_servicios.toFixed(1)}/100
              </span>
            </div>
            {isMicro ? (
              <div className="grid grid-cols-3 gap-1.5 text-center text-xs">
                <div className="rounded-lg bg-slate-50 py-1.5">
                  <div className="font-mono font-bold text-slate-900">{selected.props.supermercados_1km}</div>
                  <div className="text-[10px] text-slate-500">Super (1 km)</div>
                </div>
                <div className="rounded-lg bg-slate-50 py-1.5">
                  <div className="font-mono font-bold text-slate-900">{selected.props.farmacias_1km}</div>
                  <div className="text-[10px] text-slate-500">Farma (1 km)</div>
                </div>
                <div className="rounded-lg bg-slate-50 py-1.5">
                  <div className="font-mono font-bold text-slate-900">{selected.props.parques_1km}</div>
                  <div className="text-[10px] text-slate-500">Parques (1 km)</div>
                </div>
              </div>
            ) : (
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
            )}
          </div>
        </section>
      </div>
    </aside>
    </>
  );
}
