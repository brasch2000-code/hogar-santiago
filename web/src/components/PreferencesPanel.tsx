"use client";

import { useState } from "react";
import { Bookmark, Cloud, HardDrive, RotateCcw, X } from "lucide-react";
import {
  DEFAULT_PREFERENCES,
  PROFILE_PRESETS,
  WEIGHT_KEYS,
  WEIGHT_LABELS,
  formatCLP,
  formatUF,
  getNormalizedWeights,
} from "@/lib/scoring";
import type { Operacion, SavedProfile, SearchPreferences, Tipologia } from "@/lib/types";

interface PreferencesPanelProps {
  prefs: SearchPreferences;
  onChange: (next: SearchPreferences) => void;
  ufClpRef: number;
  savedProfiles: SavedProfile[];
  isCloudSynced: boolean;
  onSaveProfile: (nombre: string) => void;
  onApplyProfile: (profile: SavedProfile) => void;
  onDeleteProfile: (id: string) => void;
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
}: PreferencesPanelProps) {
  const norm = getNormalizedWeights(prefs.pesos);
  const [profileName, setProfileName] = useState("");

  const handleOperacion = (operacion: Operacion) => {
    if (operacion === prefs.operacion) return;
    const presupuestoMax =
      operacion === "arriendo"
        ? Math.min(3000000, Math.max(250000, Math.round((prefs.presupuestoMax * ufClpRef) / 250 / 50000) * 50000))
        : Math.min(18000, Math.max(1500, Math.round(((prefs.presupuestoMax * 250) / ufClpRef) / 250) * 250));
    onChange({
      ...prefs,
      operacion,
      presupuestoMax: operacion === "arriendo" ? 750000 : 4500,
    });
    void presupuestoMax;
  };

  const handleTipologia = (tipologia: Tipologia) => {
    if (tipologia === prefs.tipologia) return;
    onChange({ ...prefs, tipologia });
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
              Presupuesto máx. {isArriendo ? "(mensual)" : "(total)"}
            </span>
            <span className="font-semibold text-emerald-700">
              {isArriendo ? formatCLP(prefs.presupuestoMax) : formatUF(prefs.presupuestoMax)}
            </span>
          </div>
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
            Guarda tu presupuesto, m² y pesos actuales para volver a aplicarlos con un clic.
          </p>
        )}
      </div>

      {/* Sliders de ponderación */}
      <div className="space-y-2.5">
        <div className="flex items-center justify-between">
          <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
            Importancia por criterio
          </span>
          <button
            type="button"
            onClick={() => onChange({ ...prefs, pesos: { ...DEFAULT_PREFERENCES.pesos } })}
            className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-500 hover:text-slate-800"
          >
            <RotateCcw className="h-3 w-3" />
            Restablecer
          </button>
        </div>

        <div className="space-y-2">
          {WEIGHT_KEYS.map((key) => {
            const pct = Math.round(norm[key] * 100);
            return (
              <div key={key}>
                <div className="mb-0.5 flex items-center justify-between text-xs">
                  <span className="text-slate-700">{WEIGHT_LABELS[key]}</span>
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
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
