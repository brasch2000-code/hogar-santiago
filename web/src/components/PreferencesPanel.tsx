"use client";

import { useState } from "react";
import {
  Bookmark,
  Briefcase,
  Car,
  ChevronDown,
  Cloud,
  Crosshair,
  HardDrive,
  RotateCcw,
  Search,
  TrainFront,
  X,
} from "lucide-react";
import {
  DEFAULT_COMMUTE,
  DEFAULT_FINANCIERO,
  DEFAULT_PREFERENCES,
  DEFAULT_SUB_PESOS,
  PROFILE_PRESETS,
  WEIGHT_KEYS,
  WEIGHT_LABELS,
  cloneSubPesos,
  formatCLP,
  formatUF,
  getNormalizedWeights,
  isSubPesosModified,
} from "@/lib/scoring";
import { geocodeSantiagoAddress } from "@/lib/properties";
import type { CommuteDestination } from "@/lib/commute";
import type {
  Operacion,
  SaludSistemaFiltro,
  SavedProfile,
  SearchPreferences,
  Tipologia,
  WeightKey,
} from "@/lib/types";

interface PreferencesPanelProps {
  prefs: SearchPreferences;
  onChange: (next: SearchPreferences) => void;
  ufClpRef: number;
  savedProfiles: SavedProfile[];
  isCloudSynced: boolean;
  onSaveProfile: (nombre: string) => void;
  onApplyProfile: (profile: SavedProfile) => void;
  onDeleteProfile: (id: string) => void;
  pickingCommute: boolean;
  onTogglePickCommute: () => void;
}

const JOB_POLES: Array<{ label: string; lon: number; lat: number }> = [
  { label: "Centro", lon: -70.6537, lat: -33.4429 },
  { label: "Providencia", lon: -70.6109, lat: -33.4211 },
  { label: "Sanhattan", lon: -70.6012, lat: -33.4139 },
  { label: "Ciudad Emp.", lon: -70.6164, lat: -33.3887 },
];

function MiniSlider({
  label,
  value,
  min,
  max,
  step = 1,
  display,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  display: string;
  onChange: (val: number) => void;
}) {
  return (
    <div>
      <div className="mb-0.5 flex items-center justify-between text-[10.5px]">
        <span className="text-slate-600">{label}</span>
        <span className="font-mono font-semibold text-slate-700">{display}</span>
      </div>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="h-1 w-full cursor-pointer appearance-none rounded-lg bg-slate-200 accent-emerald-600"
      />
    </div>
  );
}

export function PreferencesPanel({
  prefs,
  onChange,
  ufClpRef,
  savedProfiles,
  isCloudSynced,
  onSaveProfile,
  onApplyProfile,
  onDeleteProfile,
  pickingCommute,
  onTogglePickCommute,
}: PreferencesPanelProps) {
  const norm = getNormalizedWeights(prefs.pesos);
  const sp = prefs.subPesos ?? DEFAULT_SUB_PESOS;
  const fin = prefs.financiero ?? DEFAULT_FINANCIERO;
  const com = prefs.commute ?? DEFAULT_COMMUTE;

  const [profileName, setProfileName] = useState("");
  const [openDetail, setOpenDetail] = useState<WeightKey | null>(null);
  const [commuteOpen, setCommuteOpen] = useState(com.destinos.length > 0);
  const [commuteQuery, setCommuteQuery] = useState("");
  const [searchingDest, setSearchingDest] = useState(false);
  const [destError, setDestError] = useState("");

  const handleOperacion = (operacion: Operacion) => {
    if (operacion === prefs.operacion) return;
    const presupuestoMax =
      operacion === "arriendo"
        ? Math.min(3000000, Math.max(250000, Math.round(((prefs.presupuestoMax * ufClpRef) / 240) / 25000) * 25000))
        : Math.min(18000, Math.max(1500, Math.round(((prefs.presupuestoMax * 240) / ufClpRef) / 250) * 250));
    onChange({
      ...prefs,
      operacion,
      presupuestoMax,
    });
  };

  const handleTipologia = (tipologia: Tipologia) => {
    if (tipologia === prefs.tipologia) return;
    onChange({ ...prefs, tipologia });
  };

  const updateSubPesos = (mut: (draft: ReturnType<typeof cloneSubPesos>) => void) => {
    const next = cloneSubPesos(sp);
    mut(next);
    onChange({ ...prefs, subPesos: next });
  };

  const resetDimensionDetail = (key: WeightKey) => {
    if (key === "precio") {
      onChange({ ...prefs, financiero: { ...DEFAULT_FINANCIERO } });
      return;
    }
    updateSubPesos((d) => {
      if (key === "seguridad") d.seguridad = { ...DEFAULT_SUB_PESOS.seguridad };
      if (key === "transporte") d.transporte = { ...DEFAULT_SUB_PESOS.transporte };
      if (key === "educacion") d.educacion = { ...DEFAULT_SUB_PESOS.educacion };
      if (key === "salud") d.salud = { ...DEFAULT_SUB_PESOS.salud };
      if (key === "servicios") d.servicios = { ...DEFAULT_SUB_PESOS.servicios };
    });
  };

  const addCommuteDest = (label: string, lon: number, lat: number) => {
    const existing = com.destinos.slice(0, 1);
    const nextDest: CommuteDestination = {
      id: `dest_${Date.now()}`,
      label: label.slice(0, 28),
      lon,
      lat,
      modo: "tp",
    };
    const nextList = com.destinos.length >= 2 ? [...existing, nextDest] : [...com.destinos, nextDest];
    onChange({
      ...prefs,
      commute: { ...com, destinos: nextList },
    });
    setDestError("");
  };

  const handleSearchDest = async () => {
    const q = commuteQuery.trim();
    if (!q) return;
    setSearchingDest(true);
    setDestError("");
    const res = await geocodeSantiagoAddress(q);
    setSearchingDest(false);
    if (!res) {
      setDestError("No encontramos esa dirección en Santiago.");
      return;
    }
    addCommuteDest(q, res.lon, res.lat);
    setCommuteQuery("");
  };

  const isArriendo = prefs.operacion === "arriendo";
  const budgetMin = isArriendo ? 250000 : 1500;
  const budgetMaxRange = isArriendo ? 3000000 : 18000;
  const budgetStep = isArriendo ? 25000 : 250;

  return (
    <div className="space-y-4">
      {/* Operación y tipología */}
      <div className="grid grid-cols-2 gap-2">
        <div className="flex rounded-lg bg-slate-100 p-0.5">
          {(["arriendo", "venta"] as Operacion[]).map((op) => (
            <button
              key={op}
              type="button"
              onClick={() => handleOperacion(op)}
              className={`flex-1 rounded-md px-2 py-1.5 text-xs font-medium transition ${
                prefs.operacion === op
                  ? "bg-white text-slate-900 shadow-sm"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              {op === "arriendo" ? "Arriendo" : "Compra"}
            </button>
          ))}
        </div>
        <div className="flex rounded-lg bg-slate-100 p-0.5">
          {(["depto", "casa"] as Tipologia[]).map((tip) => (
            <button
              key={tip}
              type="button"
              onClick={() => handleTipologia(tip)}
              className={`flex-1 rounded-md px-2 py-1.5 text-xs font-medium transition ${
                prefs.tipologia === tip
                  ? "bg-white text-slate-900 shadow-sm"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              {tip === "depto" ? "Depto" : "Casa"}
            </button>
          ))}
        </div>
      </div>

      {/* Presupuesto y superficie */}
      <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50/70 p-3">
        <div>
          <div className="mb-1 flex items-center justify-between text-xs">
            <span className="font-medium text-slate-700">
              {!isArriendo && fin.usarSimuladorHipotecario
                ? "Dividendo máx. mensual"
                : `Presupuesto máx. ${isArriendo ? "(mensual)" : "(total)"}`}
            </span>
            <span className="font-semibold text-emerald-700">
              {!isArriendo && fin.usarSimuladorHipotecario
                ? formatCLP(fin.dividendoMaxClp)
                : isArriendo
                ? formatCLP(prefs.presupuestoMax)
                : formatUF(prefs.presupuestoMax)}
            </span>
          </div>
          {!isArriendo && fin.usarSimuladorHipotecario ? (
            <input
              type="range"
              min={300000}
              max={3500000}
              step={50000}
              value={Math.min(3500000, Math.max(300000, fin.dividendoMaxClp))}
              onChange={(e) =>
                onChange({ ...prefs, financiero: { ...fin, dividendoMaxClp: Number(e.target.value) } })
              }
              className="h-1.5 w-full cursor-pointer appearance-none rounded-lg bg-slate-200 accent-emerald-600"
            />
          ) : (
            <>
              <input
                type="range"
                min={budgetMin}
                max={budgetMaxRange}
                step={budgetStep}
                value={Math.min(budgetMaxRange, Math.max(budgetMin, prefs.presupuestoMax))}
                onChange={(e) => onChange({ ...prefs, presupuestoMax: Number(e.target.value) })}
                className="h-1.5 w-full cursor-pointer appearance-none rounded-lg bg-slate-200 accent-emerald-600"
              />
              <div className="mt-1 flex items-center justify-between gap-2 text-[11px] text-slate-500">
                <span>{isArriendo ? formatCLP(budgetMin) : formatUF(budgetMin)}</span>
                <input
                  type="number"
                  min={budgetMin}
                  max={budgetMaxRange * 2}
                  step={budgetStep}
                  value={prefs.presupuestoMax}
                  onChange={(e) => {
                    const v = Number(e.target.value);
                    if (Number.isFinite(v) && v > 0) {
                      onChange({ ...prefs, presupuestoMax: v });
                    }
                  }}
                  aria-label="Presupuesto máximo"
                  className="w-28 rounded border border-slate-200 bg-white px-2 py-0.5 text-right text-xs text-slate-800 focus:border-emerald-500 focus:outline-none"
                />
              </div>
            </>
          )}
        </div>

        <div>
          <div className="mb-1 flex items-center justify-between text-xs">
            <span className="font-medium text-slate-700">Superficie deseada</span>
            <span className="font-semibold text-slate-900">{prefs.superficieM2} m²</span>
          </div>
          <input
            type="range"
            min={25}
            max={220}
            step={5}
            value={prefs.superficieM2}
            onChange={(e) => onChange({ ...prefs, superficieM2: Number(e.target.value) })}
            className="h-1.5 w-full cursor-pointer appearance-none rounded-lg bg-slate-200 accent-slate-700"
          />
          <div className="mt-0.5 flex justify-between text-[10px] text-slate-400">
            <span>25 m²</span>
            <span>120 m²</span>
            <span>220 m²</span>
          </div>
        </div>

        <label className="flex cursor-pointer items-center gap-2 pt-0.5 text-xs text-slate-700">
          <input
            type="checkbox"
            checked={prefs.soloEnPresupuesto}
            onChange={(e) => onChange({ ...prefs, soloEnPresupuesto: e.target.checked })}
            className="h-3.5 w-3.5 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
          />
          <span>Atenuar zonas fuera de presupuesto</span>
        </label>
      </div>

      {/* Widget opcional: Mi trabajo / estudio (2C.1) */}
      <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-2.5">
        <button
          type="button"
          onClick={() => setCommuteOpen((v) => !v)}
          className="flex w-full items-center justify-between text-left"
        >
          <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-slate-700">
            <Briefcase className="h-3.5 w-3.5 text-emerald-600" />
            Mi trabajo / estudio
            {com.destinos.length > 0 && (
              <span className="rounded-full bg-emerald-600 px-1.5 py-0.2 text-[9px] text-white">
                {com.destinos.length}/2
              </span>
            )}
          </span>
          <ChevronDown
            className={`h-3.5 w-3.5 text-slate-400 transition ${commuteOpen ? "rotate-180" : ""}`}
          />
        </button>

        {commuteOpen && (
          <div className="mt-2.5 space-y-2 border-t border-slate-200/70 pt-2">
            <p className="text-[10px] leading-snug text-slate-500">
              Calcula minutos reales en hora punta (07:30–09:00) offline con Metro/Bus Red o Auto.
            </p>
            <div className="flex gap-1">
              <div className="relative flex-1">
                <Search className="pointer-events-none absolute left-2 top-1.5 h-3 w-3 text-slate-400" />
                <input
                  type="text"
                  value={commuteQuery}
                  onChange={(e) => setCommuteQuery(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      void handleSearchDest();
                    }
                  }}
                  placeholder="Dirección o lugar..."
                  className="w-full rounded-lg border border-slate-200 bg-white py-1 pl-6 pr-2 text-[11px] text-slate-800 placeholder:text-slate-400 focus:border-emerald-500 focus:outline-none"
                />
              </div>
              <button
                type="button"
                disabled={searchingDest || !commuteQuery.trim()}
                onClick={() => void handleSearchDest()}
                className="shrink-0 rounded-lg bg-slate-800 px-2 py-1 text-[10px] font-semibold text-white hover:bg-slate-900 disabled:opacity-40"
              >
                {searchingDest ? "..." : "Ir"}
              </button>
              <button
                type="button"
                onClick={onTogglePickCommute}
                title="Elegir punto en el mapa"
                className={`shrink-0 rounded-lg border px-2 py-1 text-[10px] font-semibold transition ${
                  pickingCommute
                    ? "border-emerald-600 bg-emerald-600 text-white"
                    : "border-slate-200 bg-white text-slate-700 hover:border-emerald-400"
                }`}
              >
                <Crosshair className="h-3.5 w-3.5" />
              </button>
            </div>
            {pickingCommute && (
              <p className="text-[10px] font-medium text-emerald-700">
                Haz clic en cualquier punto del mapa para fijar tu destino.
              </p>
            )}
            {destError && <p className="text-[10px] text-rose-600">{destError}</p>}

            <div className="flex flex-wrap gap-1">
              {JOB_POLES.map((pole) => (
                <button
                  key={pole.label}
                  type="button"
                  onClick={() => addCommuteDest(pole.label, pole.lon, pole.lat)}
                  className="rounded-full border border-slate-200 bg-white px-2 py-0.5 text-[10px] font-medium text-slate-600 hover:border-emerald-400 hover:text-emerald-700"
                >
                  + {pole.label}
                </button>
              ))}
            </div>

            {com.destinos.length > 0 && (
              <div className="space-y-1.5 pt-1">
                {com.destinos.map((d) => (
                  <div
                    key={d.id}
                    className="flex items-center justify-between gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1 text-[10.5px]"
                  >
                    <span className="truncate font-medium text-slate-800">{d.label}</span>
                    <div className="flex shrink-0 items-center gap-1">
                      <button
                        type="button"
                        onClick={() =>
                          onChange({
                            ...prefs,
                            commute: {
                              ...com,
                              destinos: com.destinos.map((x) =>
                                x.id === d.id ? { ...x, modo: x.modo === "tp" ? "auto" : "tp" } : x
                              ),
                            },
                          })
                        }
                        className={`inline-flex items-center gap-0.5 rounded px-1.5 py-0.5 text-[9.5px] font-semibold ${
                          d.modo === "tp"
                            ? "bg-indigo-100 text-indigo-800"
                            : "bg-amber-100 text-amber-800"
                        }`}
                        title="Cambiar entre Transporte Público y Auto punta"
                      >
                        {d.modo === "tp" ? (
                          <>
                            <TrainFront className="h-2.5 w-2.5" /> TP
                          </>
                        ) : (
                          <>
                            <Car className="h-2.5 w-2.5" /> Auto
                          </>
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          onChange({
                            ...prefs,
                            commute: {
                              ...com,
                              destinos: com.destinos.filter((x) => x.id !== d.id),
                            },
                          })
                        }
                        className="rounded p-0.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                      >
                        <X className="h-3 w-3" />
                      </button>
                    </div>
                  </div>
                ))}

                <label className="flex cursor-pointer items-center gap-2 pt-0.5 text-[10.5px] text-slate-700">
                  <input
                    type="checkbox"
                    checked={com.integrarEnTransporte}
                    onChange={(e) =>
                      onChange({
                        ...prefs,
                        commute: { ...com, integrarEnTransporte: e.target.checked },
                      })
                    }
                    className="h-3 w-3 rounded border-slate-300 text-emerald-600"
                  />
                  <span>Integrar al puntaje de Transporte ({com.pesoCommutePct}%)</span>
                </label>

                <div className="flex items-center justify-between gap-2 text-[10.5px]">
                  <span className="text-slate-600">Tope máx. viaje:</span>
                  <div className="flex gap-1">
                    {([null, 30, 45, 60] as Array<number | null>).map((m) => (
                      <button
                        key={String(m)}
                        type="button"
                        onClick={() =>
                          onChange({ ...prefs, commute: { ...com, maxMinutosViaje: m } })
                        }
                        className={`rounded px-1.5 py-0.5 text-[10px] font-medium ${
                          com.maxMinutosViaje === m
                            ? "bg-emerald-600 text-white"
                            : "bg-slate-200/70 text-slate-600 hover:bg-slate-300"
                        }`}
                      >
                        {m === null ? "Sin tope" : `${m}m`}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Perfiles rápidos */}
      <div>
        <div className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
          Perfiles rápidos
        </div>
        <div className="flex flex-wrap gap-1.5">
          {PROFILE_PRESETS.map((preset) => {
            const active = WEIGHT_KEYS.every((k) => prefs.pesos[k] === preset.pesos[k]);
            return (
              <button
                key={preset.id}
                type="button"
                title={preset.description}
                onClick={() => onChange({ ...prefs, pesos: { ...preset.pesos } })}
                className={`rounded-full border px-2.5 py-1 text-[11px] font-medium transition ${
                  active
                    ? "border-emerald-600 bg-emerald-600 text-white"
                    : "border-slate-200 bg-white text-slate-700 hover:border-emerald-400 hover:text-emerald-700"
                }`}
              >
                {preset.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Mis perfiles guardados */}
      <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50/60 p-2.5">
        <div className="flex items-center justify-between">
          <span className="inline-flex items-center gap-1 text-[11px] font-semibold uppercase tracking-wide text-slate-600">
            <Bookmark className="h-3 w-3" />
            Mis perfiles guardados
          </span>
          <span
            className={`inline-flex items-center gap-1 rounded-full px-1.5 py-0.5 text-[9px] font-semibold ${
              isCloudSynced
                ? "bg-emerald-100 text-emerald-800"
                : "bg-slate-200/80 text-slate-600"
            }`}
          >
            {isCloudSynced ? <Cloud className="h-2.5 w-2.5" /> : <HardDrive className="h-2.5 w-2.5" />}
            {isCloudSynced ? "Nube" : "Local"}
          </span>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            const trimmed = profileName.trim();
            if (!trimmed) return;
            onSaveProfile(trimmed);
            setProfileName("");
          }}
          className="flex gap-1.5"
        >
          <input
            type="text"
            value={profileName}
            onChange={(e) => setProfileName(e.target.value)}
            placeholder="Nombre del perfil (ej. Familia 2D)"
            className="min-w-0 flex-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] text-slate-800 placeholder:text-slate-400 focus:border-emerald-500 focus:outline-none"
          />
          <button
            type="submit"
            disabled={!profileName.trim()}
            className="shrink-0 rounded-lg bg-slate-800 px-2.5 py-1 text-[11px] font-semibold text-white transition hover:bg-slate-900 disabled:opacity-40"
          >
            Guardar
          </button>
        </form>

        {savedProfiles.length > 0 ? (
          <div className="flex flex-wrap gap-1.5">
            {savedProfiles.map((prof) => (
              <span
                key={prof.id}
                className="inline-flex max-w-full items-center gap-1 rounded-full border border-slate-200 bg-white pl-2.5 pr-1 py-0.5 text-[11px] font-medium text-slate-700 shadow-2xs"
              >
                <button
                  type="button"
                  onClick={() => onApplyProfile(prof)}
                  title={`${prof.operacion === "arriendo" ? "Arriendo" : "Compra"} · ${
                    prof.tipologia === "depto" ? "Depto" : "Casa"
                  } · ${prof.superficieM2} m²`}
                  className="truncate hover:text-emerald-700"
                >
                  {prof.nombre}
                </button>
                <button
                  type="button"
                  onClick={() => onDeleteProfile(prof.id)}
                  aria-label={`Eliminar perfil ${prof.nombre}`}
                  className="rounded-full p-0.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                >
                  <X className="h-3 w-3" />
                </button>
              </span>
            ))}
          </div>
        ) : (
          <p className="text-[10px] text-slate-500">
            Guarda tu presupuesto, m², pesos y sub-ajustes para volver a aplicarlos con un clic.
          </p>
        )}
      </div>

      {/* Sliders de ponderación + submenús desplegables */}
      <div className="space-y-2.5">
        <div className="flex items-center justify-between">
          <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
            Importancia por criterio
          </span>
          <button
            type="button"
            onClick={() =>
              onChange({
                ...prefs,
                pesos: { ...DEFAULT_PREFERENCES.pesos },
                subPesos: cloneSubPesos(DEFAULT_SUB_PESOS),
                financiero: { ...DEFAULT_FINANCIERO },
              })
            }
            className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-500 hover:text-slate-800"
          >
            <RotateCcw className="h-3 w-3" />
            Restablecer
          </button>
        </div>

        <div className="space-y-2.5">
          {WEIGHT_KEYS.map((key) => {
            const pct = Math.round(norm[key] * 100);
            const isOpen = openDetail === key;
            const modified = isSubPesosModified(key, prefs);
            return (
              <div key={key} className="rounded-lg border border-transparent p-1 -mx-1 transition hover:border-slate-200/70">
                <div className="mb-0.5 flex items-center justify-between text-xs">
                  <span className="text-slate-700 font-medium">{WEIGHT_LABELS[key]}</span>
                  <span className="font-mono text-[11px] font-semibold text-slate-600">{pct}%</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={50}
                  step={1}
                  value={prefs.pesos[key]}
                  onChange={(e) =>
                    onChange({
                      ...prefs,
                      pesos: { ...prefs.pesos, [key]: Number(e.target.value) },
                    })
                  }
                  className="h-1.5 w-full cursor-pointer appearance-none rounded-lg bg-slate-200 accent-emerald-600"
                />
                <div className="mt-1 flex items-center justify-between">
                  <button
                    type="button"
                    onClick={() => setOpenDetail(isOpen ? null : key)}
                    className={`inline-flex items-center gap-1 text-[10px] font-medium transition ${
                      modified ? "text-emerald-700" : "text-slate-500 hover:text-slate-800"
                    }`}
                  >
                    <ChevronDown className={`h-3 w-3 transition ${isOpen ? "rotate-180" : ""}`} />
                    <span>{isOpen ? "Ocultar detalle" : "Ajustar detalle"}</span>
                    {modified && <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />}
                  </button>
                  {modified && (
                    <button
                      type="button"
                      onClick={() => resetDimensionDetail(key)}
                      className="text-[9.5px] text-slate-400 hover:text-slate-700"
                    >
                      Defecto
                    </button>
                  )}
                </div>

                {isOpen && (
                  <div className="mt-2 space-y-2 rounded-lg border border-slate-200 bg-slate-50/90 p-2.5">
                    {key === "precio" && (
                      <>
                        <label className="flex cursor-pointer items-center gap-2 text-[10.5px] text-slate-700">
                          <input
                            type="checkbox"
                            checked={fin.incluirGastosComunes}
                            onChange={(e) =>
                              onChange({
                                ...prefs,
                                financiero: { ...fin, incluirGastosComunes: e.target.checked },
                              })
                            }
                            className="h-3 w-3 rounded border-slate-300 text-emerald-600"
                          />
                          <span>Sumar Gastos Comunes (solo Depto)</span>
                        </label>
                        {fin.incluirGastosComunes && (
                          <MiniSlider
                            label="GC estimado"
                            value={fin.gastoComunClpM2}
                            min={1200}
                            max={4000}
                            step={100}
                            display={`${formatCLP(fin.gastoComunClpM2)}/m²`}
                            onChange={(v) =>
                              onChange({ ...prefs, financiero: { ...fin, gastoComunClpM2: v } })
                            }
                          />
                        )}
                        {!isArriendo && (
                          <div className="space-y-2 border-t border-slate-200/80 pt-2">
                            <label className="flex cursor-pointer items-center gap-2 text-[10.5px] text-slate-700">
                              <input
                                type="checkbox"
                                checked={fin.usarSimuladorHipotecario}
                                onChange={(e) =>
                                  onChange({
                                    ...prefs,
                                    financiero: { ...fin, usarSimuladorHipotecario: e.target.checked },
                                  })
                                }
                                className="h-3 w-3 rounded border-slate-300 text-emerald-600"
                              />
                              <span>Evaluar por Dividendo Hipotecario</span>
                            </label>
                            {fin.usarSimuladorHipotecario && (
                              <>
                                <MiniSlider
                                  label="Pie"
                                  value={fin.piePct}
                                  min={10}
                                  max={40}
                                  step={5}
                                  display={`${fin.piePct}%`}
                                  onChange={(v) =>
                                    onChange({ ...prefs, financiero: { ...fin, piePct: v } })
                                  }
                                />
                                <MiniSlider
                                  label="Plazo"
                                  value={fin.plazoAnios}
                                  min={15}
                                  max={30}
                                  step={5}
                                  display={`${fin.plazoAnios} años`}
                                  onChange={(v) =>
                                    onChange({ ...prefs, financiero: { ...fin, plazoAnios: v } })
                                  }
                                />
                                <MiniSlider
                                  label="Tasa anual"
                                  value={fin.tasaAnualPct}
                                  min={3.5}
                                  max={6.5}
                                  step={0.1}
                                  display={`UF + ${fin.tasaAnualPct.toFixed(1)}%`}
                                  onChange={(v) =>
                                    onChange({ ...prefs, financiero: { ...fin, tasaAnualPct: v } })
                                  }
                                />
                              </>
                            )}
                          </div>
                        )}
                      </>
                    )}

                    {key === "seguridad" && (
                      <>
                        <MiniSlider
                          label="Percepción (ENUSC)"
                          value={sp.seguridad.enusc}
                          min={0}
                          max={100}
                          display={`${sp.seguridad.enusc}`}
                          onChange={(v) => updateSubPesos((d) => { d.seguridad.enusc = v; })}
                        />
                        <MiniSlider
                          label="Violentos graves (CEAD)"
                          value={sp.seguridad.violento}
                          min={0}
                          max={100}
                          display={`${sp.seguridad.violento}`}
                          onChange={(v) => updateSubPesos((d) => { d.seguridad.violento = v; })}
                        />
                        <MiniSlider
                          label="Portonazos y robo vivienda"
                          value={sp.seguridad.vehicularResid}
                          min={0}
                          max={100}
                          display={`${sp.seguridad.vehicularResid}`}
                          onChange={(v) => updateSubPesos((d) => { d.seguridad.vehicularResid = v; })}
                        />
                        <MiniSlider
                          label="Modulación micro S.T.O.P."
                          value={sp.seguridad.intensidadMicroStopPct}
                          min={0}
                          max={100}
                          step={5}
                          display={`${sp.seguridad.intensidadMicroStopPct}%`}
                          onChange={(v) =>
                            updateSubPesos((d) => { d.seguridad.intensidadMicroStopPct = v; })
                          }
                        />
                      </>
                    )}

                    {key === "transporte" && (
                      <>
                        <MiniSlider
                          label="Metro + EFE Tren Nos"
                          value={sp.transporte.metroTren}
                          min={0}
                          max={100}
                          display={`${sp.transporte.metroTren}`}
                          onChange={(v) => updateSubPesos((d) => { d.transporte.metroTren = v; })}
                        />
                        <MiniSlider
                          label="Buses Red (frec. punta)"
                          value={sp.transporte.bus}
                          min={0}
                          max={100}
                          display={`${sp.transporte.bus}`}
                          onChange={(v) => updateSubPesos((d) => { d.transporte.bus = v; })}
                        />
                        <MiniSlider
                          label="Auto y autopistas (tacos)"
                          value={sp.transporte.auto}
                          min={0}
                          max={100}
                          display={`${sp.transporte.auto}`}
                          onChange={(v) => updateSubPesos((d) => { d.transporte.auto = v; })}
                        />
                        <MiniSlider
                          label="Ciclovías"
                          value={sp.transporte.bici}
                          min={0}
                          max={100}
                          display={`${sp.transporte.bici}`}
                          onChange={(v) => updateSubPesos((d) => { d.transporte.bici = v; })}
                        />
                        <MiniSlider
                          label="Futuros (L7/L8/L9/EFE)"
                          value={sp.transporte.futuro}
                          min={0}
                          max={100}
                          display={`${sp.transporte.futuro}`}
                          onChange={(v) => updateSubPesos((d) => { d.transporte.futuro = v; })}
                        />
                      </>
                    )}

                    {key === "educacion" && (
                      <>
                        <MiniSlider
                          label="Calidad PAES + SNED"
                          value={sp.educacion.calidad}
                          min={0}
                          max={100}
                          display={`${sp.educacion.calidad}`}
                          onChange={(v) => updateSubPesos((d) => { d.educacion.calidad = v; })}
                        />
                        <MiniSlider
                          label="Oferta colegios K-12"
                          value={sp.educacion.acceso}
                          min={0}
                          max={100}
                          display={`${sp.educacion.acceso}`}
                          onChange={(v) => updateSubPesos((d) => { d.educacion.acceso = v; })}
                        />
                        <MiniSlider
                          label="Jardines y Pre-K/K"
                          value={sp.educacion.jardines}
                          min={0}
                          max={100}
                          display={`${sp.educacion.jardines}`}
                          onChange={(v) => updateSubPesos((d) => { d.educacion.jardines = v; })}
                        />
                        <MiniSlider
                          label="Salas Cuna"
                          value={sp.educacion.salasCuna}
                          min={0}
                          max={100}
                          display={`${sp.educacion.salasCuna}`}
                          onChange={(v) => updateSubPesos((d) => { d.educacion.salasCuna = v; })}
                        />
                      </>
                    )}

                    {key === "salud" && (
                      <>
                        <div className="flex rounded-md bg-slate-200/70 p-0.5 text-[10px]">
                          {(
                            [
                              ["todos", "Todos"],
                              ["publico", "FONASA"],
                              ["privado", "Clínicas"],
                            ] as Array<[SaludSistemaFiltro, string]>
                          ).map(([val, lbl]) => (
                            <button
                              key={val}
                              type="button"
                              onClick={() => updateSubPesos((d) => { d.salud.sistema = val; })}
                              className={`flex-1 rounded py-1 font-semibold transition ${
                                sp.salud.sistema === val
                                  ? "bg-white text-slate-900 shadow-xs"
                                  : "text-slate-600 hover:text-slate-900"
                              }`}
                            >
                              {lbl}
                            </button>
                          ))}
                        </div>
                        <MiniSlider
                          label="Centros y consultorios"
                          value={sp.salud.primaria}
                          min={0}
                          max={100}
                          display={`${sp.salud.primaria}`}
                          onChange={(v) => updateSubPesos((d) => { d.salud.primaria = v; })}
                        />
                        <MiniSlider
                          label="Urgencias y hospitales"
                          value={sp.salud.urgencia}
                          min={0}
                          max={100}
                          display={`${sp.salud.urgencia}`}
                          onChange={(v) => updateSubPesos((d) => { d.salud.urgencia = v; })}
                        />
                      </>
                    )}

                    {key === "servicios" && (
                      <>
                        <MiniSlider
                          label="Parques (borde y ha verdes)"
                          value={sp.servicios.parques}
                          min={0}
                          max={100}
                          display={`${sp.servicios.parques}`}
                          onChange={(v) => updateSubPesos((d) => { d.servicios.parques = v; })}
                        />
                        <MiniSlider
                          label="Supermercados"
                          value={sp.servicios.supermercados}
                          min={0}
                          max={100}
                          display={`${sp.servicios.supermercados}`}
                          onChange={(v) => updateSubPesos((d) => { d.servicios.supermercados = v; })}
                        />
                        <MiniSlider
                          label="Farmacias"
                          value={sp.servicios.farmacias}
                          min={0}
                          max={100}
                          display={`${sp.servicios.farmacias}`}
                          onChange={(v) => updateSubPesos((d) => { d.servicios.farmacias = v; })}
                        />
                        <MiniSlider
                          label="Vida de barrio y ferias"
                          value={sp.servicios.barrio}
                          min={0}
                          max={100}
                          display={`${sp.servicios.barrio}`}
                          onChange={(v) => updateSubPesos((d) => { d.servicios.barrio = v; })}
                        />
                      </>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
