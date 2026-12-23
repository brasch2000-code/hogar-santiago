import type { SupabaseClient } from "@supabase/supabase-js";
import type {
  GeoJSONCollection,
  HexagonProps,
  Operacion,
  ProfileSubConfig,
  SavedProfile,
  Tipologia,
  UserProperty,
  WeightKey,
} from "./types";
import { findNearestHexagon, generateUuid } from "./properties";

export { generateUuid };

export const PROFILES_STORAGE_KEY = "hogar_santiago_profiles_v1";

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function isValidUuid(value: string): boolean {
  return UUID_REGEX.test(value);
}

export function loadStoredProfiles(): SavedProfile[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(PROFILES_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as SavedProfile[]) : [];
  } catch {
    return [];
  }
}

export function saveStoredProfiles(list: SavedProfile[]): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(PROFILES_STORAGE_KEY, JSON.stringify(list));
  } catch {
    // Ignore storage quota errors
  }
}

interface CloudPropertyRow {
  id: string;
  user_id: string;
  titulo: string;
  direccion: string | null;
  operacion: Operacion;
  tipologia: Tipologia;
  precio_moneda: "CLP" | "UF";
  precio_valor: number | string;
  superficie_m2: number | string;
  dormitorios: number | null;
  banos: number | null;
  url_referencia: string | null;
  notas: string | null;
  hex_id: string | null;
  cod_comuna: number | null;
  comuna: string | null;
  lon: number;
  lat: number;
  created_at: string;
}

interface CloudProfileRow {
  id: string;
  user_id: string;
  nombre: string;
  operacion: Operacion;
  tipologia: Tipologia;
  presupuesto_max: number | string | null;
  superficie_min_m2: number | string | null;
  solo_en_presupuesto: boolean | null;
  pesos: Record<WeightKey, number>;
  sub_config?: ProfileSubConfig | null;
  zonas_favoritas: string[] | null;
  created_at: string;
}

function rowToUserProperty(
  row: CloudPropertyRow,
  hexagons?: GeoJSONCollection<HexagonProps>
): UserProperty {
  let hexId = row.hex_id ?? "";
  let codComuna = row.cod_comuna ?? 0;
  let comuna = row.comuna ?? "";

  if ((!hexId || !comuna) && hexagons) {
    const match = findNearestHexagon(Number(row.lon), Number(row.lat), hexagons);
    if (match) {
      hexId = hexId || match.hex.hex_id;
      codComuna = codComuna || match.hex.cod_comuna;
      comuna = comuna || match.hex.comuna;
    }
  }

  return {
    id: row.id,
    titulo: row.titulo,
    direccion: row.direccion ?? "",
    operacion: row.operacion,
    tipologia: row.tipologia,
    precioValor: Number(row.precio_valor),
    superficieM2: Number(row.superficie_m2),
    dormitorios: row.dormitorios ?? undefined,
    banos: row.banos ?? undefined,
    urlReferencia: row.url_referencia ?? undefined,
    notas: row.notas ?? undefined,
    lon: Number(row.lon),
    lat: Number(row.lat),
    hexId,
    codComuna,
    comuna,
    createdAt: row.created_at,
  };
}

function userPropertyToRow(prop: UserProperty, userId: string, includeSpatialFks = true) {
  return {
    id: isValidUuid(prop.id) ? prop.id : generateUuid(),
    user_id: userId,
    titulo: prop.titulo,
    direccion: prop.direccion || null,
    operacion: prop.operacion,
    tipologia: prop.tipologia,
    precio_moneda: prop.operacion === "arriendo" ? "CLP" : "UF",
    precio_valor: prop.precioValor,
    superficie_m2: prop.superficieM2,
    dormitorios: prop.dormitorios ?? null,
    banos: prop.banos ?? null,
    url_referencia: prop.urlReferencia ?? null,
    notas: prop.notas ?? null,
    hex_id: includeSpatialFks && prop.hexId ? prop.hexId : null,
    cod_comuna: includeSpatialFks && prop.codComuna ? prop.codComuna : null,
    comuna: prop.comuna || null,
    lon: prop.lon,
    lat: prop.lat,
    created_at: prop.createdAt || new Date().toISOString(),
  };
}

function rowToSavedProfile(row: CloudProfileRow): SavedProfile {
  return {
    id: row.id,
    nombre: row.nombre,
    operacion: row.operacion,
    tipologia: row.tipologia,
    presupuestoMax: Number(row.presupuesto_max ?? (row.operacion === "arriendo" ? 750000 : 4500)),
    superficieM2: Number(row.superficie_min_m2 ?? 65),
    soloEnPresupuesto: Boolean(row.solo_en_presupuesto),
    pesos: row.pesos,
    subConfig: row.sub_config && Object.keys(row.sub_config).length > 0 ? row.sub_config : undefined,
    zonasFavoritas: Array.isArray(row.zonas_favoritas) ? row.zonas_favoritas : [],
    createdAt: row.created_at,
  };
}

function savedProfileToRow(profile: SavedProfile, userId: string) {
  return {
    id: isValidUuid(profile.id) ? profile.id : generateUuid(),
    user_id: userId,
    nombre: profile.nombre,
    operacion: profile.operacion,
    tipologia: profile.tipologia,
    presupuesto_max: profile.presupuestoMax,
    superficie_min_m2: profile.superficieM2,
    solo_en_presupuesto: profile.soloEnPresupuesto,
    pesos: profile.pesos,
    sub_config: profile.subConfig ?? {},
    zonas_favoritas: profile.zonasFavoritas,
    created_at: profile.createdAt || new Date().toISOString(),
  };
}

export async function fetchCloudProperties(
  client: SupabaseClient,
  userId: string,
  hexagons?: GeoJSONCollection<HexagonProps>
): Promise<UserProperty[]> {
  const { data, error } = await client
    .from("user_properties")
    .select("*")
    .eq("user_id", userId)
    .order("created_at", { ascending: false });

  if (error) throw error;
  return ((data ?? []) as CloudPropertyRow[]).map((r) => rowToUserProperty(r, hexagons));
}

export async function upsertCloudProperty(
  client: SupabaseClient,
  userId: string,
  prop: UserProperty
): Promise<UserProperty> {
  const payload = userPropertyToRow(prop, userId, true);
  let { error } = await client
    .from("user_properties")
    .upsert(payload, { onConflict: "id" });

  // Si la tabla hexagons/comunas aún no está poblada (FK 23503), reintentar sin FKs espaciales
  if (error && error.code === "23503") {
    const fallbackPayload = userPropertyToRow({ ...prop, id: payload.id }, userId, false);
    const retry = await client
      .from("user_properties")
      .upsert(fallbackPayload, { onConflict: "id" });
    error = retry.error;
  }

  if (error) throw error;
  return { ...prop, id: payload.id };
}

export async function deleteCloudProperty(
  client: SupabaseClient,
  userId: string,
  id: string
): Promise<void> {
  if (!isValidUuid(id)) return;
  const { error } = await client
    .from("user_properties")
    .delete()
    .eq("id", id)
    .eq("user_id", userId);
  if (error) throw error;
}

export async function fetchCloudProfiles(
  client: SupabaseClient,
  userId: string
): Promise<SavedProfile[]> {
  const { data, error } = await client
    .from("saved_profiles")
    .select("*")
    .eq("user_id", userId)
    .order("created_at", { ascending: false });

  if (error) throw error;
  return ((data ?? []) as CloudProfileRow[]).map(rowToSavedProfile);
}

export async function upsertCloudProfile(
  client: SupabaseClient,
  userId: string,
  profile: SavedProfile
): Promise<SavedProfile> {
  const payload = savedProfileToRow(profile, userId);
  const { error } = await client
    .from("saved_profiles")
    .upsert(payload, { onConflict: "id" });

  if (error) throw error;
  return { ...profile, id: payload.id };
}

export async function deleteCloudProfile(
  client: SupabaseClient,
  userId: string,
  id: string
): Promise<void> {
  if (!isValidUuid(id)) return;
  const { error } = await client
    .from("saved_profiles")
    .delete()
    .eq("id", id)
    .eq("user_id", userId);
  if (error) throw error;
}

function propertyFingerprint(p: Pick<UserProperty, "titulo" | "lat" | "lon" | "precioValor">): string {
  return `${p.titulo.trim().toLowerCase()}|${p.lat.toFixed(4)}|${p.lon.toFixed(4)}|${Math.round(p.precioValor)}`;
}

function profileFingerprint(p: Pick<SavedProfile, "nombre" | "operacion" | "tipologia">): string {
  return `${p.nombre.trim().toLowerCase()}|${p.operacion}|${p.tipologia}`;
}

export async function syncLocalToCloud(
  client: SupabaseClient,
  userId: string,
  localProps: UserProperty[],
  localProfiles: SavedProfile[],
  hexagons?: GeoJSONCollection<HexagonProps>
): Promise<{
  properties: UserProperty[];
  profiles: SavedProfile[];
  uploadedProps: number;
  uploadedProfiles: number;
}> {
  const [cloudProps, cloudProfiles] = await Promise.all([
    fetchCloudProperties(client, userId, hexagons),
    fetchCloudProfiles(client, userId),
  ]);

  const existingPropIds = new Set(cloudProps.map((p) => p.id));
  const existingPropFps = new Set(cloudProps.map(propertyFingerprint));
  let uploadedProps = 0;

  for (const raw of localProps) {
    if (existingPropIds.has(raw.id) || existingPropFps.has(propertyFingerprint(raw))) continue;
    const match = hexagons ? findNearestHexagon(raw.lon, raw.lat, hexagons)?.hex : null;
    const normalized: UserProperty = {
      ...raw,
      id: isValidUuid(raw.id) ? raw.id : generateUuid(),
      hexId: match?.hex_id ?? raw.hexId,
      codComuna: match?.cod_comuna ?? raw.codComuna,
      comuna: match?.comuna ?? raw.comuna,
    };
    const saved = await upsertCloudProperty(client, userId, normalized);
    cloudProps.unshift(saved);
    existingPropIds.add(saved.id);
    existingPropFps.add(propertyFingerprint(saved));
    uploadedProps += 1;
  }

  const existingProfIds = new Set(cloudProfiles.map((p) => p.id));
  const existingProfFps = new Set(cloudProfiles.map(profileFingerprint));
  let uploadedProfiles = 0;

  for (const raw of localProfiles) {
    if (existingProfIds.has(raw.id) || existingProfFps.has(profileFingerprint(raw))) continue;
    const normalized: SavedProfile = {
      ...raw,
      id: isValidUuid(raw.id) ? raw.id : generateUuid(),
    };
    const saved = await upsertCloudProfile(client, userId, normalized);
    cloudProfiles.unshift(saved);
    existingProfIds.add(saved.id);
    existingProfFps.add(profileFingerprint(saved));
    uploadedProfiles += 1;
  }

  cloudProps.sort((a, b) => (b.createdAt || "").localeCompare(a.createdAt || ""));
  cloudProfiles.sort((a, b) => (b.createdAt || "").localeCompare(a.createdAt || ""));

  return {
    properties: cloudProps,
    profiles: cloudProfiles,
    uploadedProps,
    uploadedProfiles,
  };
}
