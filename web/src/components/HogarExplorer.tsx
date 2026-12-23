"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { User } from "@supabase/supabase-js";
import {
  Building2,
  SlidersHorizontal,
  ListOrdered,
  Home,
  Loader2,
  AlertCircle,
  Scale,
  X,
  Crosshair,
  Cloud,
  LogOut,
  LogIn,
  HardDrive,
} from "lucide-react";
import {
  DEFAULT_COMMUTE,
  DEFAULT_FINANCIERO,
  DEFAULT_PREFERENCES,
  DEFAULT_SUB_PESOS,
  cloneSubPesos,
  evaluateZone,
} from "@/lib/scoring";
import { computeCommuteMap, type CommuteGraph, type HexCommuteResult } from "@/lib/commute";
import {
  evaluateUserProperty,
  findNearestHexagon,
  generateUuid,
  getCompareItemTitle,
  loadStoredProperties,
  saveStoredProperties,
} from "@/lib/properties";
import { getSupabaseClient, isSupabaseConfigured } from "@/lib/supabase";
import {
  deleteCloudProfile,
  deleteCloudProperty,
  loadStoredProfiles,
  saveStoredProfiles,
  syncLocalToCloud,
  upsertCloudProfile,
  upsertCloudProperty,
} from "@/lib/cloudStorage";
import type {
  CompareItem,
  ComunaProps,
  EffectiveScale,
  EvaluatedZone,
  FocusTarget,
  HeatmapMetric,
  HexagonProps,
  LayerVisibility,
  LoadedDatasets,
  PropertyEvaluation,
  SavedProfile,
  ScaleMode,
  SearchPreferences,
  SelectedZone,
  UserProperty,
} from "@/lib/types";
import { PreferencesPanel } from "./PreferencesPanel";
import { RankingList } from "./RankingList";
import { PropertiesPanel } from "./PropertiesPanel";
import { SantiagoMap } from "./SantiagoMap";
import { MapOverlays } from "./MapOverlays";
import { ZoneDetailDrawer } from "./ZoneDetailDrawer";
import { ComparisonModal } from "./ComparisonModal";
import { AuthModal } from "./AuthModal";

async function fetchJson<T>(url: string): Promise<T> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Error ${res.status} al cargar ${url}`);
  return res.json() as Promise<T>;
}

export function HogarExplorer() {
  const [datasets, setDatasets] = useState<LoadedDatasets | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [prefs, setPrefs] = useState<SearchPreferences>(DEFAULT_PREFERENCES);
  const [sidebarTab, setSidebarTab] = useState<"filtros" | "ranking" | "props">("ranking");
  const [scaleMode, setScaleMode] = useState<ScaleMode>("auto");
  const [effectiveScale, setEffectiveScale] = useState<EffectiveScale>("comunas");
  const [currentZoom, setCurrentZoom] = useState(10.8);
  const [heatmapMetric, setHeatmapMetric] = useState<HeatmapMetric>("score_total");
  const [layers, setLayers] = useState<LayerVisibility>({
    metro: true,
    transporteFuturo: false,
    ciclovias: false,
    salud: false,
    educacion: false,
    parvularia: false,
    servicios: false,
    radios: true,
  });

  const [commuteGraph, setCommuteGraph] = useState<CommuteGraph | null>(null);
  const [pickingCommute, setPickingCommute] = useState(false);

  const [selected, setSelected] = useState<SelectedZone | null>(null);
  const [focusTarget, setFocusTarget] = useState<FocusTarget | null>(null);

  // Fase 3: Mis Propiedades (Pieza B) + Comparador (máx. 3)
  const [userProperties, setUserProperties] = useState<UserProperty[]>([]);
  const [savedProfiles, setSavedProfiles] = useState<SavedProfile[]>([]);
  const [pickMode, setPickMode] = useState(false);
  const [pickedCoords, setPickedCoords] = useState<{ lon: number; lat: number } | null>(null);
  const [editingPropertyId, setEditingPropertyId] = useState<string | null>(null);
  const [compareList, setCompareList] = useState<CompareItem[]>([]);
  const [compareOpen, setCompareOpen] = useState(false);

  // Fase 4: Supabase Auth opcional + persistencia nube
  const supabaseEnabled = isSupabaseConfigured();
  const [authUser, setAuthUser] = useState<User | null>(null);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [cloudSyncing, setCloudSyncing] = useState(false);
  const [cloudNotice, setCloudNotice] = useState<string | null>(null);

  const userPropertiesRef = useRef<UserProperty[]>([]);
  const savedProfilesRef = useRef<SavedProfile[]>([]);
  const datasetsRef = useRef<LoadedDatasets | null>(null);
  const lastSyncedUserIdRef = useRef<string | null>(null);

  useEffect(() => {
    userPropertiesRef.current = userProperties;
  }, [userProperties]);

  useEffect(() => {
    savedProfilesRef.current = savedProfiles;
  }, [savedProfiles]);

  useEffect(() => {
    datasetsRef.current = datasets;
  }, [datasets]);

  useEffect(() => {
    const initialProps = loadStoredProperties();
    const initialProfiles = loadStoredProfiles();
    userPropertiesRef.current = initialProps;
    savedProfilesRef.current = initialProfiles;
    setUserProperties(initialProps);
    setSavedProfiles(initialProfiles);
  }, []);

  useEffect(() => {
    if (!cloudNotice) return;
    const t = window.setTimeout(() => setCloudNotice(null), 4500);
    return () => window.clearTimeout(t);
  }, [cloudNotice]);

  const runCloudSync = useCallback(async (user: User) => {
    const client = getSupabaseClient();
    if (!client) return;
    if (lastSyncedUserIdRef.current === user.id) return;
    lastSyncedUserIdRef.current = user.id;
    setCloudSyncing(true);
    try {
      const result = await syncLocalToCloud(
        client,
        user.id,
        userPropertiesRef.current,
        savedProfilesRef.current,
        datasetsRef.current?.hexagons
      );
      setUserProperties(result.properties);
      saveStoredProperties(result.properties);
      setSavedProfiles(result.profiles);
      saveStoredProfiles(result.profiles);

      const parts: string[] = [];
      if (result.uploadedProps > 0) parts.push(`${result.uploadedProps} prop.`);
      if (result.uploadedProfiles > 0) parts.push(`${result.uploadedProfiles} perf.`);
      setCloudNotice(
        parts.length > 0
          ? `Sincronizado con la nube (+${parts.join(", ")})`
          : "Datos sincronizados desde la nube"
      );
    } catch (err) {
      lastSyncedUserIdRef.current = null;
      setCloudNotice(
        err instanceof Error
          ? `No se pudo sincronizar con Supabase: ${err.message}`
          : "No se pudo sincronizar con Supabase."
      );
    } finally {
      setCloudSyncing(false);
    }
  }, []);

  useEffect(() => {
    const client = getSupabaseClient();
    if (!client) return;

    let active = true;
    client.auth.getUser().then(({ data }) => {
      if (!active) return;
      const user = data.user ?? null;
      setAuthUser(user);
      if (user) {
        void runCloudSync(user);
      }
    });

    const { data: sub } = client.auth.onAuthStateChange((event, session) => {
      if (!active) return;
      const user = session?.user ?? null;
      setAuthUser(user);
      if (event === "SIGNED_IN" && user) {
        void runCloudSync(user);
      } else if (event === "SIGNED_OUT") {
        lastSyncedUserIdRef.current = null;
        setCloudNotice("Sesión cerrada (modo local)");
      }
    });

    return () => {
      active = false;
      sub.subscription.unsubscribe();
    };
  }, [runCloudSync]);

  const handleSignOut = useCallback(async () => {
    const client = getSupabaseClient();
    if (!client) return;
    await client.auth.signOut();
  }, []);

  useEffect(() => {
    let active = true;
    Promise.all([
      fetchJson<LoadedDatasets["comunas"]>("/data/comunas_gran_santiago.geojson"),
      fetchJson<LoadedDatasets["hexagons"]>("/data/hexagons_gran_santiago.geojson"),
      fetchJson<LoadedDatasets["metro"]>("/data/pois_metro.geojson"),
      fetchJson<LoadedDatasets["transporteExtra"]>("/data/pois_transporte_extra.geojson"),
      fetchJson<LoadedDatasets["ciclovias"]>("/data/pois_ciclovias.geojson"),
      fetchJson<LoadedDatasets["salud"]>("/data/pois_salud.geojson"),
      fetchJson<LoadedDatasets["educacion"]>("/data/pois_educacion.geojson"),
      fetchJson<LoadedDatasets["parvularia"]>("/data/pois_parvularia.geojson"),
      fetchJson<LoadedDatasets["servicios"]>("/data/pois_servicios.geojson"),
      fetchJson<LoadedDatasets["metadata"]>("/data/metadata.json"),
    ])
      .then(
        ([
          comunas,
          hexagons,
          metro,
          transporteExtra,
          ciclovias,
          salud,
          educacion,
          parvularia,
          servicios,
          metadata,
        ]) => {
          if (!active) return;
          setDatasets({
            comunas,
            hexagons,
            metro,
            transporteExtra,
            ciclovias,
            salud,
            educacion,
            parvularia,
            servicios,
            metadata,
          });
        }
      )
      .catch((err) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : "No se pudieron cargar los datos.");
      });
    // Carga paralela no bloqueante del grafo de traslados offline (~550 KB)
    fetchJson<CommuteGraph>("/data/commute_graph.json")
      .then((g) => {
        if (active) setCommuteGraph(g);
      })
      .catch(() => {
        // Opcional: si no está disponible, la app sigue operando sin widget de viaje
      });
    return () => {
      active = false;
    };
  }, []);

  const ufClpRef = datasets?.metadata.precios_referencia.uf_clp_referencia ?? 39500;

  const hexByIdMap = useMemo(() => {
    const m = new Map<string, HexagonProps>();
    if (!datasets) return m;
    for (const f of datasets.hexagons.features) {
      m.set(f.properties.hex_id, f.properties);
    }
    return m;
  }, [datasets]);

  const resolveHexForProperty = useCallback(
    (prop: UserProperty): HexagonProps | null => {
      const exact = hexByIdMap.get(prop.hexId);
      if (exact) return exact;
      if (!datasets) return null;
      return findNearestHexagon(prop.lon, prop.lat, datasets.hexagons)?.hex ?? null;
    },
    [hexByIdMap, datasets]
  );

  const commuteMap = useMemo(() => {
    if (!commuteGraph || !prefs.commute || prefs.commute.destinos.length === 0) return null;
    return computeCommuteMap(commuteGraph, prefs.commute.destinos);
  }, [commuteGraph, prefs.commute]);

  const comunaRepHexMap = useMemo(() => {
    const out = new Map<number, string>();
    if (!datasets) return out;
    const byCom = new Map<number, HexagonProps[]>();
    for (const f of datasets.hexagons.features) {
      const p = f.properties;
      const arr = byCom.get(p.cod_comuna) ?? [];
      arr.push(p);
      byCom.set(p.cod_comuna, arr);
    }
    for (const cf of datasets.comunas.features) {
      const cp = cf.properties;
      const arr = byCom.get(cp.cod_comuna) ?? [];
      let bestId = "";
      let bestD = Infinity;
      for (const h of arr) {
        const d = Math.hypot(h.lon - cp.lon, h.lat - cp.lat);
        if (d < bestD) {
          bestD = d;
          bestId = h.hex_id;
        }
      }
      if (bestId) out.set(cp.cod_comuna, bestId);
    }
    return out;
  }, [datasets]);

  const comunaEvalMap = useMemo(() => {
    const m = new Map<number, EvaluatedZone>();
    if (!datasets) return m;
    for (const f of datasets.comunas.features) {
      const repHex = comunaRepHexMap.get(f.properties.cod_comuna);
      const cRes: HexCommuteResult | null = repHex && commuteMap ? commuteMap.get(repHex) ?? null : null;
      m.set(f.properties.cod_comuna, evaluateZone(f.properties, prefs, cRes, ufClpRef));
    }
    return m;
  }, [datasets, prefs, commuteMap, comunaRepHexMap, ufClpRef]);

  const hexEvalMap = useMemo(() => {
    const m = new Map<string, EvaluatedZone>();
    if (!datasets) return m;
    for (const f of datasets.hexagons.features) {
      const cRes = commuteMap ? commuteMap.get(f.properties.hex_id) ?? null : null;
      m.set(f.properties.hex_id, evaluateZone(f.properties, prefs, cRes, ufClpRef));
    }
    return m;
  }, [datasets, prefs, commuteMap, ufClpRef]);

  const propertyEvalMap = useMemo(() => {
    const m = new Map<string, PropertyEvaluation>();
    for (const prop of userProperties) {
      const hex = resolveHexForProperty(prop);
      if (hex) {
        const cRes = commuteMap ? commuteMap.get(hex.hex_id) ?? null : null;
        m.set(prop.id, evaluateUserProperty(prop, hex, prefs, ufClpRef, cRes));
      }
    }
    return m;
  }, [userProperties, resolveHexForProperty, prefs, ufClpRef, commuteMap]);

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
    if (selected.kind === "comuna") return comunaEvalMap.get(selected.id) ?? null;
    if (selected.kind === "micro") return hexEvalMap.get(selected.id) ?? null;
    return propertyEvalMap.get(selected.id) ?? null;
  }, [selected, comunaEvalMap, hexEvalMap, propertyEvalMap]);

  const compareKeys = useMemo(() => new Set(compareList.map((i) => i.key)), [compareList]);
  const compareFull = compareList.length >= 3;

  const selectedCompareKey =
    !selected
      ? ""
      : selected.kind === "comuna"
      ? `comuna:${selected.id}`
      : selected.kind === "micro"
      ? `micro:${selected.id}`
      : `property:${selected.id}`;

  const compareEvaluatedItems = useMemo(() => {
    const out: Array<{ item: CompareItem; evaluated: EvaluatedZone | PropertyEvaluation }> = [];
    for (const item of compareList) {
      if (item.kind === "comuna") {
        const ev = comunaEvalMap.get(item.props.cod_comuna);
        if (ev) out.push({ item, evaluated: ev });
      } else if (item.kind === "micro") {
        const ev = hexEvalMap.get(item.props.hex_id);
        if (ev) out.push({ item, evaluated: ev });
      } else {
        const ev = propertyEvalMap.get(item.property.id);
        if (ev) out.push({ item, evaluated: ev });
      }
    }
    return out;
  }, [compareList, comunaEvalMap, hexEvalMap, propertyEvalMap]);

  const toggleCompareItem = useCallback((candidate: CompareItem) => {
    setCompareList((prev) => {
      if (prev.some((i) => i.key === candidate.key)) {
        return prev.filter((i) => i.key !== candidate.key);
      }
      if (prev.length >= 3) return prev;
      return [...prev, candidate];
    });
  }, []);

  const handleToggleCompareComuna = useCallback(
    (props: ComunaProps) => toggleCompareItem({ kind: "comuna", key: `comuna:${props.cod_comuna}`, props }),
    [toggleCompareItem]
  );

  const handleToggleCompareHex = useCallback(
    (props: HexagonProps) => toggleCompareItem({ kind: "micro", key: `micro:${props.hex_id}`, props }),
    [toggleCompareItem]
  );

  const handleToggleCompareProperty = useCallback(
    (prop: UserProperty) => {
      const hex = resolveHexForProperty(prop);
      if (!hex) return;
      toggleCompareItem({ kind: "property", key: `property:${prop.id}`, property: prop, hex });
    },
    [resolveHexForProperty, toggleCompareItem]
  );

  const handleToggleCompareSelected = useCallback(() => {
    if (!selected) return;
    if (selected.kind === "comuna") handleToggleCompareComuna(selected.props);
    else if (selected.kind === "micro") handleToggleCompareHex(selected.props);
    else handleToggleCompareProperty(selected.property);
  }, [selected, handleToggleCompareComuna, handleToggleCompareHex, handleToggleCompareProperty]);

  const persistProperties = useCallback((next: UserProperty[]) => {
    setUserProperties(next);
    saveStoredProperties(next);
  }, []);

  const persistProfiles = useCallback((next: SavedProfile[]) => {
    setSavedProfiles(next);
    saveStoredProfiles(next);
  }, []);

  const handleSaveProfile = useCallback(
    (nombre: string) => {
      const profile: SavedProfile = {
        id: generateUuid(),
        nombre: nombre.trim(),
        operacion: prefs.operacion,
        tipologia: prefs.tipologia,
        presupuestoMax: prefs.presupuestoMax,
        superficieM2: prefs.superficieM2,
        soloEnPresupuesto: prefs.soloEnPresupuesto,
        pesos: { ...prefs.pesos },
        subConfig: {
          subPesos: cloneSubPesos(prefs.subPesos),
          financiero: { ...prefs.financiero },
          commute: { ...prefs.commute, destinos: [...prefs.commute.destinos] },
        },
        zonasFavoritas: [],
        createdAt: new Date().toISOString(),
      };
      const next = [profile, ...savedProfiles];
      persistProfiles(next);
      const client = getSupabaseClient();
      if (client && authUser) {
        void upsertCloudProfile(client, authUser.id, profile)
          .then(() => setCloudNotice(`Perfil "${profile.nombre}" guardado en la nube`))
          .catch(() => setCloudNotice("Guardado local (error al subir perfil a Supabase)"));
      }
    },
    [prefs, savedProfiles, persistProfiles, authUser]
  );

  const handleApplyProfile = useCallback((profile: SavedProfile) => {
    setPrefs({
      operacion: profile.operacion,
      tipologia: profile.tipologia,
      presupuestoMax: profile.presupuestoMax,
      superficieM2: profile.superficieM2,
      soloEnPresupuesto: profile.soloEnPresupuesto,
      pesos: { ...profile.pesos },
      subPesos: profile.subConfig?.subPesos
        ? cloneSubPesos(profile.subConfig.subPesos)
        : cloneSubPesos(DEFAULT_SUB_PESOS),
      financiero: profile.subConfig?.financiero
        ? { ...DEFAULT_FINANCIERO, ...profile.subConfig.financiero }
        : { ...DEFAULT_FINANCIERO },
      commute: profile.subConfig?.commute
        ? { ...DEFAULT_COMMUTE, ...profile.subConfig.commute }
        : { ...DEFAULT_COMMUTE },
    });
  }, []);

  const handleDeleteProfile = useCallback(
    (id: string) => {
      const next = savedProfiles.filter((p) => p.id !== id);
      persistProfiles(next);
      const client = getSupabaseClient();
      if (client && authUser) {
        void deleteCloudProfile(client, authUser.id, id).catch(() => {
          setCloudNotice("Eliminado localmente (error al borrar en Supabase)");
        });
      }
    },
    [savedProfiles, persistProfiles, authUser]
  );

  const handleAddProperty = useCallback(
    (prop: UserProperty) => {
      const next = [prop, ...userProperties];
      persistProperties(next);
      const client = getSupabaseClient();
      if (client && authUser) {
        void upsertCloudProperty(client, authUser.id, prop).catch(() => {
          setCloudNotice("Propiedad guardada local (error al subir a Supabase)");
        });
      }
      const hex = resolveHexForProperty(prop);
      if (hex) {
        setSelected({ kind: "property", id: prop.id, property: prop, hex });
        setFocusTarget({ lon: prop.lon, lat: prop.lat, zoom: 14.0, nonce: Date.now() });
      }
    },
    [userProperties, persistProperties, resolveHexForProperty, authUser]
  );

  const handleLoadSamples = useCallback(
    (samples: UserProperty[]) => {
      const next = [...samples, ...userProperties];
      persistProperties(next);
      const client = getSupabaseClient();
      if (client && authUser) {
        for (const s of samples) {
          void upsertCloudProperty(client, authUser.id, s).catch(() => {
            setCloudNotice("Ejemplos guardados local (error al subir a Supabase)");
          });
        }
      }
      const first = samples[0];
      if (first) {
        setFocusTarget({ lon: first.lon, lat: first.lat, zoom: 12.6, nonce: Date.now() });
      }
    },
    [userProperties, persistProperties, authUser]
  );

  const handleDeleteProperty = useCallback(
    (id: string) => {
      const next = userProperties.filter((p) => p.id !== id);
      persistProperties(next);
      const client = getSupabaseClient();
      if (client && authUser) {
        void deleteCloudProperty(client, authUser.id, id).catch(() => {
          setCloudNotice("Propiedad eliminada local (error al borrar en Supabase)");
        });
      }
      setCompareList((prev) => prev.filter((c) => c.key !== `property:${id}`));
      setSelected((prev) => (prev?.kind === "property" && prev.id === id ? null : prev));
      setEditingPropertyId((prev) => {
        if (prev === id) {
          setPickedCoords(null);
          setPickMode(false);
          return null;
        }
        return prev;
      });
    },
    [userProperties, persistProperties, authUser]
  );

  const editingProperty = useMemo(
    () => (editingPropertyId ? userProperties.find((p) => p.id === editingPropertyId) ?? null : null),
    [editingPropertyId, userProperties]
  );

  const handleStartEditProperty = useCallback((prop: UserProperty) => {
    setEditingPropertyId(prop.id);
    setPickedCoords({ lon: prop.lon, lat: prop.lat });
    setPickMode(false);
    setSidebarTab("props");
    setFocusTarget({ lon: prop.lon, lat: prop.lat, zoom: 14.0, nonce: Date.now() });
  }, []);

  const handleCancelEditProperty = useCallback(() => {
    setEditingPropertyId(null);
    setPickedCoords(null);
    setPickMode(false);
  }, []);

  const handleUpdateProperty = useCallback(
    (updated: UserProperty) => {
      const next = userProperties.map((p) => (p.id === updated.id ? updated : p));
      persistProperties(next);
      const client = getSupabaseClient();
      if (client && authUser) {
        void upsertCloudProperty(client, authUser.id, updated).catch(() => {
          setCloudNotice("Propiedad actualizada local (error al subir a Supabase)");
        });
      }
      const hex = resolveHexForProperty(updated);
      if (hex) {
        setSelected((prev) =>
          prev?.kind === "property" && prev.id === updated.id
            ? { kind: "property", id: updated.id, property: updated, hex }
            : prev
        );
        setCompareList((prev) =>
          prev.map((c) =>
            c.key === `property:${updated.id}`
              ? { kind: "property", key: c.key, property: updated, hex }
              : c
          )
        );
        setFocusTarget({ lon: updated.lon, lat: updated.lat, zoom: 14.0, nonce: Date.now() });
      }
      setEditingPropertyId(null);
      setCloudNotice("Propiedad actualizada");
    },
    [userProperties, persistProperties, authUser, resolveHexForProperty]
  );

  const handleSelectProperty = useCallback(
    (prop: UserProperty) => {
      const hex = resolveHexForProperty(prop);
      if (!hex) return;
      setSelected({ kind: "property", id: prop.id, property: prop, hex });
      setFocusTarget({ lon: prop.lon, lat: prop.lat, zoom: 14.0, nonce: Date.now() });
    },
    [resolveHexForProperty]
  );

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

  const handleMapPick = useCallback(
    (lon: number, lat: number) => {
      if (pickingCommute) {
        const cur = prefs.commute ?? DEFAULT_COMMUTE;
        const nextDest = {
          id: `dest_${Date.now()}`,
          label: `Destino ${cur.destinos.length >= 1 ? 2 : 1}`,
          lon,
          lat,
          modo: "tp" as const,
        };
        const nextList = cur.destinos.length >= 2 ? [cur.destinos[0], nextDest] : [...cur.destinos, nextDest];
        setPrefs({ ...prefs, commute: { ...cur, destinos: nextList } });
        setPickingCommute(false);
        return;
      }
      setPickedCoords({ lon, lat });
      setPickMode(false);
      setSidebarTab("props");
    },
    [pickingCommute, prefs]
  );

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
          Cargando Gran Santiago (37 comunas habitadas y transporte multimodal)...
        </div>
      </div>
    );
  }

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
          <span className="hidden rounded-full bg-slate-100 px-2 py-0.5 font-mono text-[10px] text-slate-600 sm:inline">
            ENUSC {datasets.metadata.enusc_periodo} + CEAD {datasets.metadata.cead_periodo}
          </span>
          {supabaseEnabled ? (
            authUser ? (
              <div className="flex items-center gap-1.5 rounded-full bg-emerald-50 py-0.5 pl-2.5 pr-1 text-[11px] font-medium text-emerald-800 ring-1 ring-emerald-200">
                {cloudSyncing ? (
                  <Loader2 className="h-3 w-3 animate-spin" />
                ) : (
                  <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                )}
                <Cloud className="h-3 w-3" />
                <span className="hidden max-w-[130px] truncate sm:inline">{authUser.email}</span>
                <span className="sm:hidden">Nube</span>
                <button
                  type="button"
                  onClick={() => void handleSignOut()}
                  title="Cerrar sesión"
                  aria-label="Cerrar sesión"
                  className="ml-0.5 inline-flex items-center gap-1 rounded-full bg-white px-2 py-0.5 text-[10px] font-semibold text-slate-700 ring-1 ring-emerald-200 transition hover:bg-slate-50"
                >
                  <LogOut className="h-2.5 w-2.5" />
                  Salir
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setAuthModalOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-full bg-slate-900 px-2.5 py-1 text-[11px] font-semibold text-white transition hover:bg-slate-800"
              >
                <LogIn className="h-3 w-3" />
                Iniciar sesión
              </button>
            )
          ) : (
            <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-medium text-slate-600 ring-1 ring-slate-200">
              <HardDrive className="h-3 w-3" />
              Modo local
            </span>
          )}
        </div>
      </header>

      {/* Main layout */}
      <div className="relative flex min-h-0 flex-1 flex-col lg:flex-row">
        {/* Left sidebar */}
        <aside className="flex max-h-[44vh] w-full shrink-0 flex-col border-b border-slate-200 bg-white lg:max-h-none lg:w-[348px] lg:border-b-0 lg:border-r">
          <div className="flex shrink-0 border-b border-slate-200 p-2">
            <div className="flex w-full rounded-lg bg-slate-100 p-0.5">
              <button
                type="button"
                onClick={() => setSidebarTab("filtros")}
                className={`inline-flex flex-1 items-center justify-center gap-1 rounded-md px-1.5 py-1.5 text-[11px] font-medium transition ${
                  sidebarTab === "filtros"
                    ? "bg-white text-slate-900 shadow-sm"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                <SlidersHorizontal className="h-3.5 w-3.5" />
                Filtros
              </button>
              <button
                type="button"
                onClick={() => setSidebarTab("ranking")}
                className={`inline-flex flex-1 items-center justify-center gap-1 rounded-md px-1.5 py-1.5 text-[11px] font-medium transition ${
                  sidebarTab === "ranking"
                    ? "bg-white text-slate-900 shadow-sm"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                <ListOrdered className="h-3.5 w-3.5" />
                Ranking
              </button>
              <button
                type="button"
                onClick={() => setSidebarTab("props")}
                className={`inline-flex flex-1 items-center justify-center gap-1 rounded-md px-1.5 py-1.5 text-[11px] font-medium transition ${
                  sidebarTab === "props"
                    ? "bg-white text-violet-800 shadow-sm"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                <Home className="h-3.5 w-3.5" />
                Mis Props{userProperties.length > 0 ? ` (${userProperties.length})` : ""}
              </button>
            </div>
          </div>

          <div className="panel-scroll min-h-0 flex-1 overflow-y-auto p-3.5">
            {sidebarTab === "filtros" ? (
              <PreferencesPanel
                prefs={prefs}
                onChange={setPrefs}
                ufClpRef={ufClpRef}
                savedProfiles={savedProfiles}
                isCloudSynced={Boolean(authUser)}
                onSaveProfile={handleSaveProfile}
                onApplyProfile={handleApplyProfile}
                onDeleteProfile={handleDeleteProfile}
                pickingCommute={pickingCommute}
                onTogglePickCommute={() => {
                  setPickMode(false);
                  setPickingCommute((v) => !v);
                }}
              />
            ) : sidebarTab === "ranking" ? (
              <RankingList
                comunaItems={comunaItems}
                hexItems={hexItems}
                prefs={prefs}
                selected={selected}
                activeScale={effectiveScale}
                compareKeys={compareKeys}
                compareFull={compareFull}
                onSelectComuna={handleSelectComuna}
                onSelectHex={handleSelectHex}
                onToggleCompareComuna={handleToggleCompareComuna}
                onToggleCompareHex={handleToggleCompareHex}
              />
            ) : (
              <PropertiesPanel
                properties={userProperties}
                propertyEvalMap={propertyEvalMap}
                hexagons={datasets.hexagons}
                prefs={prefs}
                selected={selected}
                compareKeys={compareKeys}
                compareFull={compareFull}
                pickMode={pickMode}
                pickedCoords={pickedCoords}
                editingProperty={editingProperty}
                isCloudSynced={Boolean(authUser)}
                onSetPickMode={setPickMode}
                onSetPickedCoords={setPickedCoords}
                onAddProperty={handleAddProperty}
                onUpdateProperty={handleUpdateProperty}
                onStartEditProperty={handleStartEditProperty}
                onCancelEditProperty={handleCancelEditProperty}
                onLoadSamples={handleLoadSamples}
                onDeleteProperty={handleDeleteProperty}
                onSelectProperty={handleSelectProperty}
                onToggleCompareProperty={handleToggleCompareProperty}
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
            userProperties={userProperties}
            commuteDestinations={prefs.commute?.destinos ?? []}
            pickMode={pickMode || pickingCommute}
            pickedCoords={pickedCoords}
            onMapPick={handleMapPick}
            onSelectProperty={handleSelectProperty}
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

          {/* Pick mode banner */}
          {(pickMode || pickingCommute) && (
            <div className={`pointer-events-auto absolute left-1/2 top-16 z-20 flex -translate-x-1/2 items-center gap-2 rounded-full px-4 py-1.5 text-xs font-semibold text-white shadow-lg ${pickingCommute ? "bg-teal-700" : "bg-violet-700"}`}>
              <Crosshair className="h-3.5 w-3.5 animate-pulse" />
              <span>
                {pickingCommute
                  ? "Haz clic en el mapa para fijar tu destino laboral / estudio"
                  : "Haz clic en el mapa para ubicar tu propiedad"}
              </span>
              <button
                type="button"
                onClick={() => {
                  setPickMode(false);
                  setPickingCommute(false);
                }}
                className="ml-1 rounded-full bg-white/20 p-0.5 hover:bg-white/30"
              >
                <X className="h-3 w-3" />
              </button>
            </div>
          )}

          {/* Sticky bottom compare bar */}
          {compareList.length > 0 && (
            <div className="pointer-events-auto absolute bottom-3 left-1/2 z-20 flex max-w-[92%] -translate-x-1/2 flex-wrap items-center gap-2 rounded-2xl border border-slate-200 bg-white/95 px-3 py-2 shadow-xl backdrop-blur">
              <div className="flex flex-wrap items-center gap-1.5">
                {compareList.map((item) => (
                  <span
                    key={item.key}
                    className="inline-flex max-w-[140px] items-center gap-1 rounded-full bg-slate-100 py-0.5 pl-2 pr-1 text-[11px] font-medium text-slate-800"
                  >
                    <span className="truncate">{getCompareItemTitle(item)}</span>
                    <button
                      type="button"
                      onClick={() => setCompareList((prev) => prev.filter((c) => c.key !== item.key))}
                      className="rounded-full p-0.5 text-slate-400 hover:bg-slate-200 hover:text-slate-700"
                      aria-label="Quitar"
                    >
                      <X className="h-2.5 w-2.5" />
                    </button>
                  </span>
                ))}
              </div>
              <div className="flex items-center gap-1.5 border-l border-slate-200 pl-2">
                <button
                  type="button"
                  onClick={() => setCompareOpen(true)}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-emerald-700"
                >
                  <Scale className="h-3.5 w-3.5" />
                  Comparar ({compareList.length})
                </button>
                <button
                  type="button"
                  onClick={() => setCompareList([])}
                  className="rounded-lg px-2 py-1.5 text-[11px] font-medium text-slate-500 hover:bg-slate-100 hover:text-slate-800"
                >
                  Limpiar
                </button>
              </div>
            </div>
          )}
        </main>

        {/* Right detail drawer */}
        <ZoneDetailDrawer
          selected={selected}
          evaluated={selectedEval}
          prefs={prefs}
          ufClpRef={ufClpRef}
          enuscPeriodo={datasets.metadata.enusc_periodo}
          ceadPeriodo={datasets.metadata.cead_periodo}
          stopPeriodo={datasets.metadata.stop_periodo}
          paesPeriodo={datasets.metadata.paes_periodo}
          snedPeriodo={datasets.metadata.sned_periodo}
          siiPeriodo={datasets.metadata.sii_periodo ?? "Reavalúo No Agrícola 2026"}
          inCompare={compareKeys.has(selectedCompareKey)}
          compareFull={compareFull}
          onToggleCompare={handleToggleCompareSelected}
          onEditProperty={handleStartEditProperty}
          onClose={() => setSelected(null)}
          onZoomToComuna={handleZoomToComuna}
        />
      </div>

      {/* Comparator modal with Radar + Table + PDF */}
      <ComparisonModal
        open={compareOpen}
        items={compareEvaluatedItems}
        prefs={prefs}
        metadata={datasets.metadata}
        onClose={() => setCompareOpen(false)}
        onRemove={(key) => {
          const next = compareList.filter((c) => c.key !== key);
          setCompareList(next);
          if (next.length === 0) setCompareOpen(false);
        }}
      />

      {/* Optional Supabase Auth modal */}
      <AuthModal
        open={authModalOpen}
        onClose={() => setAuthModalOpen(false)}
      />

      {/* Toast for cloud sync feedback */}
      {cloudNotice && (
        <div className="pointer-events-none fixed bottom-4 right-4 z-50 rounded-xl bg-slate-900/92 px-3.5 py-2 text-xs font-medium text-white shadow-lg backdrop-blur">
          {cloudNotice}
        </div>
      )}
    </div>
  );
}
