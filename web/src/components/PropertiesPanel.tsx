"use client";

import { useEffect, useState } from "react";
import {
  Plus,
  MapPin,
  Search,
  Trash2,
  Pencil,
  Scale,
  Check,
  Sparkles,
  TrainFront,
  Loader2,
  Crosshair,
} from "lucide-react";
import {
  createSampleProperties,
  findNearestHexagon,
  formatPropertyPrice,
  formatPropertyUnitPrice,
  generateUuid,
  geocodeSantiagoAddress,
} from "@/lib/properties";
import { formatMeters, scoreBadgeClass } from "@/lib/scoring";
import type {
  GeoJSONCollection,
  HexagonProps,
  Operacion,
  PropertyEvaluation,
  SearchPreferences,
  SelectedZone,
  Tipologia,
  UserProperty,
} from "@/lib/types";

interface PropertiesPanelProps {
  properties: UserProperty[];
  propertyEvalMap: Map<string, PropertyEvaluation>;
  hexagons: GeoJSONCollection<HexagonProps>;
  prefs: SearchPreferences;
  selected: SelectedZone | null;
  compareKeys: Set<string>;
  compareFull: boolean;
  pickMode: boolean;
  pickedCoords: { lon: number; lat: number } | null;
  editingProperty: UserProperty | null;
  isCloudSynced?: boolean;
  onSetPickMode: (active: boolean) => void;
  onSetPickedCoords: (coords: { lon: number; lat: number } | null) => void;
  onAddProperty: (prop: UserProperty) => void;
  onUpdateProperty: (prop: UserProperty) => void;
  onStartEditProperty: (prop: UserProperty) => void;
  onCancelEditProperty: () => void;
  onLoadSamples: (samples: UserProperty[]) => void;
  onDeleteProperty: (id: string) => void;
  onSelectProperty: (prop: UserProperty) => void;
  onToggleCompareProperty: (prop: UserProperty) => void;
}

export function PropertiesPanel({
  properties,
  propertyEvalMap,
  hexagons,
  prefs,
  selected,
  compareKeys,
  compareFull,
  pickMode,
  pickedCoords,
  editingProperty,
  isCloudSynced = false,
  onSetPickMode,
  onSetPickedCoords,
  onAddProperty,
  onUpdateProperty,
  onStartEditProperty,
  onCancelEditProperty,
  onLoadSamples,
  onDeleteProperty,
  onSelectProperty,
  onToggleCompareProperty,
}: PropertiesPanelProps) {
  const [formOpen, setFormOpen] = useState(false);
  const [titulo, setTitulo] = useState("");
  const [direccion, setDireccion] = useState("");
  const [operacion, setOperacion] = useState<Operacion>(prefs.operacion);
  const [tipologia, setTipologia] = useState<Tipologia>(prefs.tipologia);
  const [precioValor, setPrecioValor] = useState(prefs.operacion === "arriendo" ? "700000" : "4500");
  const [superficieM2, setSuperficieM2] = useState(String(prefs.superficieM2));
  const [dormitorios, setDormitorios] = useState("2");
  const [banos, setBanos] = useState("2");
  const [urlReferencia, setUrlReferencia] = useState("");
  const [notas, setNotas] = useState("");
  const [geocoding, setGeocoding] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  useEffect(() => {
    if (!editingProperty) return;
    setTitulo(editingProperty.titulo);
    setDireccion(editingProperty.direccion);
    setOperacion(editingProperty.operacion);
    setTipologia(editingProperty.tipologia);
    setPrecioValor(String(editingProperty.precioValor));
    setSuperficieM2(String(editingProperty.superficieM2));
    setDormitorios(editingProperty.dormitorios !== undefined ? String(editingProperty.dormitorios) : "");
    setBanos(editingProperty.banos !== undefined ? String(editingProperty.banos) : "");
    setUrlReferencia(editingProperty.urlReferencia ?? "");
    setNotas(editingProperty.notas ?? "");
    setFeedback(null);
    setFormOpen(true);
  }, [editingProperty]);

  const matchedPreview = pickedCoords
    ? findNearestHexagon(pickedCoords.lon, pickedCoords.lat, hexagons)
    : null;

  const isEditing = editingProperty !== null;
  const isFormVisible = formOpen || isEditing || pickMode || pickedCoords !== null;

  const resetForm = () => {
    setTitulo("");
    setDireccion("");
    setUrlReferencia("");
    setNotas("");
    setFeedback(null);
    onSetPickedCoords(null);
    onSetPickMode(false);
    setFormOpen(false);
    onCancelEditProperty();
  };

  const handleGeocode = async () => {
    if (!direccion.trim()) {
      setFeedback("Escribe una dirección o esquina en Santiago primero.");
      return;
    }
    setGeocoding(true);
    setFeedback(null);
    const res = await geocodeSantiagoAddress(direccion);
    setGeocoding(false);
    if (!res) {
      setFeedback("No se encontró la dirección. Prueba 'Elegir punto en el mapa'.");
      return;
    }
    onSetPickedCoords({ lon: res.lon, lat: res.lat });
    onSetPickMode(false);
    setFeedback(`Ubicación encontrada: ${res.displayName.split(",").slice(0, 3).join(", ")}`);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const priceNum = Number(precioValor);
    const m2Num = Number(superficieM2);
    if (!titulo.trim()) {
      setFeedback("Ingresa un título para identificar la propiedad.");
      return;
    }
    if (!Number.isFinite(priceNum) || priceNum <= 0 || !Number.isFinite(m2Num) || m2Num <= 0) {
      setFeedback("Ingresa un precio y superficie (m²) válidos.");
      return;
    }
    if (!pickedCoords) {
      setFeedback("Define la ubicación buscando la dirección o eligiendo un punto en el mapa.");
      return;
    }
    const match = findNearestHexagon(pickedCoords.lon, pickedCoords.lat, hexagons);
    if (!match) {
      setFeedback("Ese punto está fuera de la zona urbana evaluada del Gran Santiago.");
      return;
    }

    const prop: UserProperty = {
      id: editingProperty ? editingProperty.id : generateUuid(),
      titulo: titulo.trim(),
      direccion: direccion.trim() || `${match.hex.comuna} (punto en mapa)`,
      operacion,
      tipologia,
      precioValor: priceNum,
      superficieM2: m2Num,
      dormitorios: dormitorios !== "" ? Number(dormitorios) : undefined,
      banos: banos !== "" ? Number(banos) : undefined,
      urlReferencia: urlReferencia.trim() || undefined,
      notas: notas.trim() || undefined,
      lon: pickedCoords.lon,
      lat: pickedCoords.lat,
      hexId: match.hex.hex_id,
      codComuna: match.hex.cod_comuna,
      comuna: match.hex.comuna,
      createdAt: editingProperty ? editingProperty.createdAt : new Date().toISOString(),
    };
    if (editingProperty) {
      onUpdateProperty(prop);
    } else {
      onAddProperty(prop);
    }
    resetForm();
  };

  const handleLoadSamples = () => {
    const samples = createSampleProperties(hexagons);
    if (samples.length > 0) onLoadSamples(samples);
  };

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <div>
          <h2 className="text-xs font-bold text-slate-900">Mis Propiedades (Pieza B)</h2>
          <p className="text-[10px] text-slate-500">
            {isCloudSynced
              ? "Sincronizadas en tu cuenta Supabase"
              : "Guardadas en este navegador · inicia sesión para respaldo en la nube"}
          </p>
        </div>
        {!isFormVisible && (
          <button
            type="button"
            onClick={() => {
              setOperacion(prefs.operacion);
              setTipologia(prefs.tipologia);
              setPrecioValor(prefs.operacion === "arriendo" ? "700000" : "4500");
              setSuperficieM2(String(prefs.superficieM2));
              setFormOpen(true);
            }}
            className="inline-flex items-center gap-1 rounded-lg bg-violet-600 px-2.5 py-1.5 text-[11px] font-semibold text-white transition hover:bg-violet-700"
          >
            <Plus className="h-3.5 w-3.5" />
            Nueva
          </button>
        )}
      </div>

      {isFormVisible && (
        <form
          onSubmit={handleSubmit}
          className={`space-y-2.5 rounded-xl border p-3 ${
            isEditing
              ? "border-amber-300 bg-amber-50/40"
              : "border-violet-200 bg-violet-50/40"
          }`}
        >
          <div className="flex items-center justify-between">
            <span className={`text-[11px] font-semibold ${isEditing ? "text-amber-900" : "text-violet-900"}`}>
              {isEditing ? "Editar propiedad" : "Agregar propiedad real"}
            </span>
            <button
              type="button"
              onClick={resetForm}
              className="text-[11px] font-medium text-slate-500 hover:text-slate-800"
            >
              Cancelar
            </button>
          </div>

          <input
            type="text"
            value={titulo}
            onChange={(e) => setTitulo(e.target.value)}
            placeholder="Ej: Depto 2D Av. Irarrázaval"
            className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-800 placeholder:text-slate-400 focus:border-violet-500 focus:outline-none"
          />

          <div className="grid grid-cols-2 gap-1.5">
            <select
              value={operacion}
              onChange={(e) => {
                const op = e.target.value as Operacion;
                setOperacion(op);
                setPrecioValor(op === "arriendo" ? "700000" : "4500");
              }}
              className="rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs text-slate-700"
            >
              <option value="arriendo">Arriendo (CLP)</option>
              <option value="venta">Compra (UF)</option>
            </select>
            <select
              value={tipologia}
              onChange={(e) => setTipologia(e.target.value as Tipologia)}
              className="rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs text-slate-700"
            >
              <option value="depto">Depto</option>
              <option value="casa">Casa</option>
            </select>
          </div>

          <div className="grid grid-cols-2 gap-1.5">
            <div>
              <label className="mb-0.5 block text-[10px] text-slate-500">
                Precio ({operacion === "arriendo" ? "CLP/mes" : "UF"})
              </label>
              <input
                type="number"
                min={1}
                step={operacion === "arriendo" ? 10000 : 10}
                value={precioValor}
                onChange={(e) => setPrecioValor(e.target.value)}
                className="w-full rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs text-slate-800"
              />
            </div>
            <div>
              <label className="mb-0.5 block text-[10px] text-slate-500">Superficie (m²)</label>
              <input
                type="number"
                min={10}
                step={1}
                value={superficieM2}
                onChange={(e) => setSuperficieM2(e.target.value)}
                className="w-full rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs text-slate-800"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-1.5">
            <div>
              <label className="mb-0.5 block text-[10px] text-slate-500">Dorm. (opc.)</label>
              <input
                type="number"
                min={0}
                value={dormitorios}
                onChange={(e) => setDormitorios(e.target.value)}
                className="w-full rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs text-slate-800"
              />
            </div>
            <div>
              <label className="mb-0.5 block text-[10px] text-slate-500">Baños (opc.)</label>
              <input
                type="number"
                min={0}
                value={banos}
                onChange={(e) => setBanos(e.target.value)}
                className="w-full rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs text-slate-800"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="flex gap-1.5">
              <input
                type="text"
                value={direccion}
                onChange={(e) => setDireccion(e.target.value)}
                placeholder="Dirección o esquina en Santiago"
                className="min-w-0 flex-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-800 placeholder:text-slate-400"
              />
              <button
                type="button"
                onClick={handleGeocode}
                disabled={geocoding}
                title="Buscar dirección"
                className="inline-flex shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-white px-2.5 text-slate-700 hover:bg-slate-50 disabled:opacity-50"
              >
                {geocoding ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Search className="h-3.5 w-3.5" />}
              </button>
            </div>

            <button
              type="button"
              onClick={() => onSetPickMode(!pickMode)}
              className={`inline-flex w-full items-center justify-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition ${
                pickMode
                  ? "border-violet-600 bg-violet-600 text-white"
                  : "border-violet-300 bg-white text-violet-700 hover:bg-violet-50"
              }`}
            >
              <Crosshair className="h-3.5 w-3.5" />
              {pickMode ? "Haz clic en el mapa..." : "Elegir punto en el mapa"}
            </button>

            {pickedCoords && (
              <div className="rounded-lg bg-white px-2.5 py-1.5 text-[11px] text-slate-700 ring-1 ring-slate-200">
                <div className="flex items-center gap-1 font-medium text-violet-800">
                  <MapPin className="h-3 w-3 shrink-0" />
                  {pickedCoords.lat.toFixed(4)}, {pickedCoords.lon.toFixed(4)}
                </div>
                {matchedPreview ? (
                  <div className="text-[10px] text-slate-500">
                    Detectado: <strong>{matchedPreview.hex.comuna}</strong> · Metro{" "}
                    {matchedPreview.hex.metro_cercano} ({formatMeters(matchedPreview.hex.metro_dist_m)})
                  </div>
                ) : (
                  <div className="text-[10px] text-rose-600">Fuera de cobertura urbana Gran Santiago</div>
                )}
              </div>
            )}
          </div>

          <input
            type="url"
            value={urlReferencia}
            onChange={(e) => setUrlReferencia(e.target.value)}
            placeholder="Link de referencia (opcional)"
            className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs text-slate-800 placeholder:text-slate-400"
          />

          <textarea
            rows={2}
            value={notas}
            onChange={(e) => setNotas(e.target.value)}
            placeholder="Notas (ej. gastos comunes, orientación, piso)..."
            className="w-full resize-none rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs text-slate-800 placeholder:text-slate-400"
          />

          {feedback && (
            <p className="rounded-lg bg-amber-50 px-2 py-1 text-[11px] text-amber-900 ring-1 ring-amber-200">
              {feedback}
            </p>
          )}

          <button
            type="submit"
            className={`w-full rounded-lg py-1.5 text-xs font-semibold text-white transition ${
              isEditing
                ? "bg-amber-600 hover:bg-amber-700"
                : "bg-violet-600 hover:bg-violet-700"
            }`}
          >
            {isEditing ? "Guardar cambios" : "Guardar propiedad y evaluar"}
          </button>
        </form>
      )}

      {properties.length === 0 ? (
        <div className="space-y-2.5 rounded-xl border border-dashed border-slate-300 bg-slate-50/70 p-4 text-center">
          <p className="text-xs font-medium text-slate-700">Aún no has cargado propiedades</p>
          <p className="text-[11px] text-slate-500">
            Ingresa propiedades reales que estés cotizando para compararlas contra su barrio y tu
            presupuesto.
          </p>
          <button
            type="button"
            onClick={handleLoadSamples}
            className="inline-flex items-center gap-1.5 rounded-lg border border-violet-300 bg-white px-3 py-1.5 text-xs font-semibold text-violet-700 transition hover:bg-violet-50"
          >
            <Sparkles className="h-3.5 w-3.5" />
            Cargar 2 ejemplos de prueba
          </button>
        </div>
      ) : (
        <div className="space-y-2">
          {properties.map((prop) => {
            const ev = propertyEvalMap.get(prop.id);
            const hex =
              hexagons.features.find((f) => f.properties.hex_id === prop.hexId)?.properties ??
              findNearestHexagon(prop.lon, prop.lat, hexagons)?.hex;
            const isSelected = selected?.kind === "property" && selected.id === prop.id;
            const cKey = `property:${prop.id}`;
            const inCompare = compareKeys.has(cKey);
            const diffSec = ev ? Math.round(ev.diffVsSectorPct) : 0;

            return (
              <div
                key={prop.id}
                onClick={() => onSelectProperty(prop)}
                className={`cursor-pointer rounded-xl border p-2.5 transition ${
                  isSelected
                    ? "border-violet-600 bg-violet-50/60 ring-1 ring-violet-600/30"
                    : "border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50"
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="truncate text-xs font-semibold text-slate-900">{prop.titulo}</div>
                    <div className="mt-0.5 flex items-center gap-1 truncate text-[11px] text-slate-600">
                      <span className="font-medium">{prop.comuna}</span>
                      {hex && (
                        <>
                          <span>·</span>
                          <TrainFront className="h-3 w-3 shrink-0 text-slate-400" />
                          <span className="truncate">
                            {hex.metro_cercano} ({formatMeters(hex.metro_dist_m)})
                          </span>
                          {hex.metro_cercano_comb && (
                            <span className="shrink-0 rounded bg-amber-100 px-1 text-[9px] font-semibold text-amber-800">
                              Comb.
                            </span>
                          )}
                        </>
                      )}
                    </div>
                  </div>
                  {ev && (
                    <span
                      className={`shrink-0 rounded-lg px-2 py-1 font-mono text-xs font-bold ${scoreBadgeClass(
                        ev.scoreTotal
                      )}`}
                    >
                      {ev.scoreTotal.toFixed(1)}
                    </span>
                  )}
                </div>

                <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[11px]">
                  <span className="font-semibold text-slate-900">{formatPropertyPrice(prop)}</span>
                  <span className="text-slate-500">
                    ({prop.superficieM2} m² · {formatPropertyUnitPrice(prop)})
                  </span>
                </div>

                {ev && (
                  <div className="mt-1.5 flex flex-wrap gap-1.5 text-[10px] font-medium">
                    <span
                      className={`rounded px-1.5 py-0.5 ${
                        diffSec <= 0
                          ? "bg-emerald-100 text-emerald-800"
                          : "bg-amber-100 text-amber-900"
                      }`}
                    >
                      {diffSec <= 0 ? `${diffSec}%` : `+${diffSec}%`} vs sector
                    </span>
                    <span
                      className={`rounded px-1.5 py-0.5 ${
                        ev.calzaPresupuesto
                          ? "bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200"
                          : "bg-rose-50 text-rose-700 ring-1 ring-rose-200"
                      }`}
                    >
                      {ev.calzaPresupuesto ? "En presupuesto" : "Sobre presupuesto"}
                    </span>
                  </div>
                )}

                <div className="mt-2 flex items-center justify-between gap-2 border-t border-slate-100 pt-2">
                  <button
                    type="button"
                    disabled={!inCompare && compareFull}
                    onClick={(e) => {
                      e.stopPropagation();
                      onToggleCompareProperty(prop);
                    }}
                    className={`inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium transition ${
                      inCompare
                        ? "bg-violet-600 text-white"
                        : "bg-slate-100 text-slate-700 hover:bg-slate-200 disabled:opacity-40"
                    }`}
                  >
                    {inCompare ? <Check className="h-3 w-3" /> : <Scale className="h-3 w-3" />}
                    {inCompare ? "En comparador" : "Comparar"}
                  </button>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onStartEditProperty(prop);
                      }}
                      title="Editar propiedad"
                      aria-label="Editar propiedad"
                      className="inline-flex items-center gap-1 rounded-md px-1.5 py-1 text-[11px] font-medium text-slate-500 transition hover:bg-amber-50 hover:text-amber-800"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                      Editar
                    </button>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onDeleteProperty(prop.id);
                      }}
                      aria-label="Eliminar propiedad"
                      className="rounded-md p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
