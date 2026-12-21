export type Operacion = "arriendo" | "venta";
export type Tipologia = "depto" | "casa";

export type WeightKey =
  | "precio"
  | "seguridad"
  | "transporte"
  | "educacion"
  | "salud"
  | "servicios";

export type HeatmapMetric =
  | "score_total"
  | "score_precio"
  | "score_seguridad"
  | "score_transporte"
  | "score_educacion"
  | "score_calidad_colegios"
  | "score_salud"
  | "score_servicios";

export type ScaleMode = "auto" | "comunas" | "micro";
export type EffectiveScale = "comunas" | "micro";

export interface ComunaProps {
  cod_comuna: number;
  comuna: string;
  provincia: string;
  area_km2: number;
  lon: number;
  lat: number;
  poblacion: number | null;
  cead_periodo: string;
  enusc_periodo: string;
  enusc_vhdv_pct: number;
  delitos_total: number;
  delitos_dmcs: number;
  delitos_tasa_100k: number;
  dmcs_tasa_100k: number;
  violencia_tasa_100k: number;
  homicidios_tasa_100k: number;
  lesiones_graves_tasa_100k: number;
  score_enusc: number;
  score_gravedad_cead: number;
  score_seguridad: number;
  seguridad_micro_min: number;
  seguridad_micro_max: number;
  stop_robos_violencia_12m: number;
  stop_lesiones_12m: number;
  stop_robos_fuerza_12m: number;
  stop_hurtos_12m: number;
  score_transporte: number;
  score_calidad_colegios: number;
  score_acceso_colegios: number;
  score_colegios: number;
  score_parvularia: number;
  score_educacion: number;
  score_salud: number;
  score_servicios: number;
  metro_dist_mediana_m: number;
  estaciones_metro_total: number;
  colegios_total: number;
  colegios_regulares_total: number;
  colegios_evaluados_total: number;
  colegios_alto_total: number;
  colegios_excelencia_total: number;
  colegios_paes_prom: number | null;
  colegios_sned_prom: number | null;
  jardines_total: number;
  salas_cuna_total: number;
  salud_total: number;
  supermercados_total: number;
  farmacias_total: number;
  parques_total: number;
  hex_count: number;
  venta_uf_m2_depto: number;
  venta_uf_m2_casa: number;
  arriendo_clp_m2_depto: number;
  arriendo_clp_m2_casa: number;
  sii_vut_mediana_uf_m2?: number;
  sii_ah_count?: number;
  es_precio_referencial: boolean;
}

export interface HexagonProps {
  hex_id: string;
  cod_comuna: number;
  comuna: string;
  lon: number;
  lat: number;
  metro_dist_m: number;
  metro_cercano: string;
  metro_cercano_comb: boolean;
  metro_1km: number;
  metro_comb_dist_m: number;
  metro_comb_cercano: string;
  metro_comb_1km: number;
  paraderos_500m: number;
  colegios_1km: number;
  colegios_pagados_1km: number;
  colegios_subv_1km: number;
  colegios_mun_1km: number;
  colegios_regulares_2km: number;
  colegios_alto_2km: number;
  colegios_excelencia_2km: number;
  colegios_paes_prom: number | null;
  colegios_sned_prom: number | null;
  mejor_colegio_cercano: string;
  mejor_colegio_dist_m: number;
  mejor_colegio_calidad: number;
  mejor_colegio_paes: number | null;
  jardin_dist_m: number;
  jardin_cercano: string;
  jardines_1km: number;
  salas_cuna_1km: number;
  salud_dist_m: number;
  salud_cercano: string;
  salud_1500m: number;
  urgencia_2km: number;
  supermercados_1km: number;
  farmacias_1km: number;
  parques_1km: number;
  score_transporte: number;
  score_calidad_colegios: number;
  score_acceso_colegios: number;
  score_colegios: number;
  score_parvularia: number;
  score_educacion: number;
  score_salud: number;
  score_servicios: number;
  score_seguridad: number;
  score_seguridad_comuna: number;
  delta_seguridad_stop: number;
  stop_nivel_relativo: "Más tranquilo" | "Promedio comunal" | "Presión alta" | "Foco crítico";
  stop_robos_violencia_12m: number;
  stop_lesiones_12m: number;
  stop_robos_fuerza_12m: number;
  stop_hurtos_12m: number;
  cuadrante_nombre: string;
  comisaria_nombre: string;
  score_enusc: number;
  score_gravedad_cead: number;
  enusc_vhdv_pct: number;
  homicidios_tasa_100k: number;
  lesiones_graves_tasa_100k: number;
  dmcs_tasa_100k: number;
  factor_micro_precio: number;
  factor_micro_precio_depto: number;
  factor_micro_precio_casa: number;
  sii_ah_codigo: string;
  sii_vut_clp_m2: number;
  sii_vut_uf_m2: number;
  sii_cat_constructiva: "Alta" | "Media" | "Baja";
  sii_densidad: "Alta" | "Media" | "Baja";
  sii_ah_origen: "directo" | "comercial_acotado" | "interpolado";
  venta_uf_m2_depto: number;
  venta_uf_m2_casa: number;
  arriendo_clp_m2_depto: number;
  arriendo_clp_m2_casa: number;
}

export interface GeoJSONFeature<P> {
  type: "Feature";
  geometry: {
    type: string;
    coordinates: unknown;
  };
  properties: P;
}

export interface GeoJSONCollection<P> {
  type: "FeatureCollection";
  features: GeoJSONFeature<P>[];
}

export interface MetroPoiProps {
  id: string;
  nombre: string;
  cod_comuna: number;
  wheelchair: boolean;
  es_combinacion: boolean;
  lineas_comb: string;
  num_lineas: number;
}

export interface SaludPoiProps {
  id: string;
  nombre: string;
  categoria: "hospital_clinica" | "urgencia_sapu_sar" | "cesfam_consultorio";
  subcategoria: string;
  urgencia: boolean;
  sistema: string;
  cod_comuna: number;
}

export interface EducacionPoiProps {
  id: string;
  nombre: string;
  categoria: "colegio";
  subcategoria: string;
  depe_code: number;
  matricula: number;
  pago_mensual: string;
  es_escolar_regular: boolean;
  has_basica: boolean;
  has_media: boolean;
  nivel_escolar: string;
  paes_prom: number | null;
  paes_lect: number | null;
  paes_mate: number | null;
  paes_n: number;
  sned_efectiv: number | null;
  sned_indice: number | null;
  sned_excelencia: string;
  calidad_score: number | null;
  nivel_calidad: "Alto" | "Medio-Alto" | "Medio" | "Bajo" | "Sin evaluación";
  fuente_calidad: string;
  cod_comuna: number;
}

export interface ParvulariaPoiProps {
  id: string;
  nombre: string;
  categoria: "parvularia";
  subcategoria: string;
  tiene_sala_cuna: boolean;
  tiene_jardin: boolean;
  matricula: number;
  cod_comuna: number;
}

export interface ServicioPoiProps {
  id: string;
  nombre: string;
  categoria: "supermercado" | "farmacia" | "parque";
  subcategoria: string;
  cod_comuna: number;
}

export interface DatasetMetadata {
  generated_at_utc: string;
  region: string;
  hex_radius_m: number;
  counts: {
    comunas: number;
    hexagons: number;
    metro: number;
    metro_combinaciones: number;
    salud: number;
    educacion: number;
    colegios_regulares: number;
    colegios_evaluados: number;
    colegios_alto_rendimiento: number;
    colegios_excelencia_sned: number;
    jardines_infantiles: number;
    salas_cuna: number;
    supermercados: number;
    farmacias: number;
    parques: number;
    paraderos_bus_indexados: number;
    cuadrantes_rm: number;
    sii_ah_unicas?: number;
    sii_hex_directos?: number;
    sii_hex_comerciales?: number;
    sii_hex_interpolados?: number;
  };
  cead_periodo: string;
  enusc_periodo: string;
  stop_periodo: string;
  paes_periodo: string;
  sned_periodo: string;
  sii_periodo?: string;
  calidad_escolar_calibracion?: {
    n_calibracion: number;
    r: number;
    rmse_paes: number;
    slope: number;
    intercept: number;
  };
  precios_referencia: {
    uf_clp_referencia: number;
    fecha_actualizacion: string;
    es_estimado_referencial: boolean;
    metodologia: string;
  };
}

export interface SearchPreferences {
  operacion: Operacion;
  tipologia: Tipologia;
  presupuestoMax: number;
  superficieM2: number;
  soloEnPresupuesto: boolean;
  pesos: Record<WeightKey, number>;
}

export interface LayerVisibility {
  metro: boolean;
  salud: boolean;
  educacion: boolean;
  parvularia: boolean;
  servicios: boolean;
  radios: boolean;
}

export interface UserProperty {
  id: string;
  titulo: string;
  direccion: string;
  operacion: Operacion;
  tipologia: Tipologia;
  precioValor: number;
  superficieM2: number;
  dormitorios?: number;
  banos?: number;
  urlReferencia?: string;
  notas?: string;
  lon: number;
  lat: number;
  hexId: string;
  codComuna: number;
  comuna: string;
  createdAt: string;
}

export interface SavedProfile {
  id: string;
  nombre: string;
  operacion: Operacion;
  tipologia: Tipologia;
  presupuestoMax: number;
  superficieM2: number;
  soloEnPresupuesto: boolean;
  pesos: Record<WeightKey, number>;
  zonasFavoritas: string[];
  createdAt: string;
}

export type SelectedZone =
  | { kind: "comuna"; id: number; props: ComunaProps }
  | { kind: "micro"; id: string; props: HexagonProps }
  | { kind: "property"; id: string; property: UserProperty; hex: HexagonProps };

export type CompareItem =
  | { kind: "comuna"; key: string; props: ComunaProps }
  | { kind: "micro"; key: string; props: HexagonProps }
  | { kind: "property"; key: string; property: UserProperty; hex: HexagonProps };

export interface EvaluatedZone {
  precioM2: number;
  precioTotalEstimado: number;
  calzaPresupuesto: boolean;
  diffPresupuestoPct: number;
  scorePrecio: number;
  scoreTotal: number;
  metricMap: Record<HeatmapMetric, number>;
}

export interface PropertyEvaluation extends EvaluatedZone {
  sectorRefM2: number;
  diffVsSectorPct: number;
  operacionCoincide: boolean;
  precioComparableEnPrefs: number;
}

export interface ProsCons {
  pros: string[];
  contras: string[];
}

export interface FocusTarget {
  lon: number;
  lat: number;
  zoom: number;
  nonce: number;
}

export interface LoadedDatasets {
  comunas: GeoJSONCollection<ComunaProps>;
  hexagons: GeoJSONCollection<HexagonProps>;
  metro: GeoJSONCollection<MetroPoiProps>;
  salud: GeoJSONCollection<SaludPoiProps>;
  educacion: GeoJSONCollection<EducacionPoiProps>;
  parvularia: GeoJSONCollection<ParvulariaPoiProps>;
  servicios: GeoJSONCollection<ServicioPoiProps>;
  metadata: DatasetMetadata;
}
