import type {
  ComunaProps,
  EvaluatedZone,
  HeatmapMetric,
  HexagonProps,
  Operacion,
  SearchPreferences,
  Tipologia,
  WeightKey,
} from "./types";

export const WEIGHT_KEYS: WeightKey[] = [
  "precio",
  "seguridad",
  "transporte",
  "educacion",
  "salud",
  "servicios",
];

export const WEIGHT_LABELS: Record<WeightKey, string> = {
  precio: "Precio",
  seguridad: "Seguridad",
  transporte: "Transporte",
  educacion: "Educación",
  salud: "Salud",
  servicios: "Servicios y parques",
};

export const METRIC_LABELS: Record<HeatmapMetric, string> = {
  score_total: "Puntaje Total",
  score_precio: "Asequibilidad (Precio)",
  score_seguridad: "Seguridad (ENUSC + CEAD + STOP)",
  score_transporte: "Transporte (Metro + Comb.)",
  score_educacion: "Educación (Calidad + Jardines)",
  score_calidad_colegios: "Calidad Colegios (PAES + SNED)",
  score_salud: "Salud (DEIS)",
  score_servicios: "Servicios y parques",
};

export const DEFAULT_PREFERENCES: SearchPreferences = {
  operacion: "arriendo",
  tipologia: "depto",
  presupuestoMax: 750000,
  superficieM2: 65,
  soloEnPresupuesto: false,
  pesos: {
    precio: 25,
    seguridad: 25,
    transporte: 20,
    educacion: 10,
    salud: 10,
    servicios: 10,
  },
};

export interface ProfilePreset {
  id: string;
  label: string;
  description: string;
  pesos: Record<WeightKey, number>;
}

export const PROFILE_PRESETS: ProfilePreset[] = [
  {
    id: "equilibrado",
    label: "Equilibrado",
    description: "Balance entre precio, seguridad y conectividad",
    pesos: { precio: 25, seguridad: 25, transporte: 20, educacion: 10, salud: 10, servicios: 10 },
  },
  {
    id: "sin-auto",
    label: "Sin auto / Metro",
    description: "Prioriza Metro, combinaciones y servicios caminables",
    pesos: { precio: 15, seguridad: 20, transporte: 40, educacion: 0, salud: 5, servicios: 20 },
  },
  {
    id: "familia",
    label: "Familia con hijos",
    description: "Enfoque en seguridad, colegios, salud y parques",
    pesos: { precio: 15, seguridad: 30, transporte: 10, educacion: 25, salud: 10, servicios: 10 },
  },
  {
    id: "presupuesto",
    label: "Presupuesto ajustado",
    description: "Maximiza calce con tu presupuesto manteniendo entorno",
    pesos: { precio: 45, seguridad: 20, transporte: 15, educacion: 5, salud: 5, servicios: 10 },
  },
];

export function getNormalizedWeights(pesos: Record<WeightKey, number>): Record<WeightKey, number> {
  const sum = WEIGHT_KEYS.reduce((acc, k) => acc + Math.max(0, pesos[k]), 0);
  if (sum <= 0) {
    return {
      precio: 1 / 6,
      seguridad: 1 / 6,
      transporte: 1 / 6,
      educacion: 1 / 6,
      salud: 1 / 6,
      servicios: 1 / 6,
    };
  }
  return {
    precio: Math.max(0, pesos.precio) / sum,
    seguridad: Math.max(0, pesos.seguridad) / sum,
    transporte: Math.max(0, pesos.transporte) / sum,
    educacion: Math.max(0, pesos.educacion) / sum,
    salud: Math.max(0, pesos.salud) / sum,
    servicios: Math.max(0, pesos.servicios) / sum,
  };
}

export function getUnitPrice(
  zone: Pick<
    ComunaProps | HexagonProps,
    "arriendo_clp_m2_depto" | "arriendo_clp_m2_casa" | "venta_uf_m2_depto" | "venta_uf_m2_casa"
  >,
  operacion: Operacion,
  tipologia: Tipologia
): number {
  if (operacion === "arriendo") {
    return tipologia === "depto" ? zone.arriendo_clp_m2_depto : zone.arriendo_clp_m2_casa;
  }
  return tipologia === "depto" ? zone.venta_uf_m2_depto : zone.venta_uf_m2_casa;
}

export function computePriceScore(totalEstimated: number, budgetMax: number): number {
  const ratio = totalEstimated / Math.max(budgetMax, 1);
  if (ratio <= 0.7) return 100;
  if (ratio <= 1.0) return 100 - ((ratio - 0.7) / 0.3) * 28;
  if (ratio <= 1.3) return 72 - ((ratio - 1.0) / 0.3) * 47;
  if (ratio <= 1.65) return 25 - ((ratio - 1.3) / 0.35) * 25;
  return 0;
}

export function evaluateZone(
  props: ComunaProps | HexagonProps,
  prefs: SearchPreferences
): EvaluatedZone {
  const precioM2 = getUnitPrice(props, prefs.operacion, prefs.tipologia);
  const precioTotalEstimado = precioM2 * Math.max(1, prefs.superficieM2);
  const calzaPresupuesto = precioTotalEstimado <= prefs.presupuestoMax;
  const diffPresupuestoPct =
    ((precioTotalEstimado - prefs.presupuestoMax) / Math.max(prefs.presupuestoMax, 1)) * 100;
  const scorePrecio = Math.round(computePriceScore(precioTotalEstimado, prefs.presupuestoMax) * 10) / 10;

  const w = getNormalizedWeights(prefs.pesos);
  const scoreTotalRaw =
    w.precio * scorePrecio +
    w.seguridad * props.score_seguridad +
    w.transporte * props.score_transporte +
    w.educacion * props.score_educacion +
    w.salud * props.score_salud +
    w.servicios * props.score_servicios;

  const scoreTotal = Math.round(Math.max(0, Math.min(100, scoreTotalRaw)) * 10) / 10;

  return {
    precioM2,
    precioTotalEstimado,
    calzaPresupuesto,
    diffPresupuestoPct,
    scorePrecio,
    scoreTotal,
    metricMap: {
      score_total: scoreTotal,
      score_precio: scorePrecio,
      score_seguridad: props.score_seguridad,
      score_transporte: props.score_transporte,
      score_educacion: props.score_educacion,
      score_calidad_colegios: props.score_calidad_colegios,
      score_salud: props.score_salud,
      score_servicios: props.score_servicios,
    },
  };
}

export function formatCLP(value: number): string {
  return "$" + Math.round(value).toLocaleString("es-CL");
}

export function formatUF(value: number, decimals = 0): string {
  return (
    value.toLocaleString("es-CL", {
      minimumFractionDigits: decimals,
      maximumFractionDigits: decimals,
    }) + " UF"
  );
}

export function formatMeters(meters: number): string {
  if (meters >= 1000) {
    return (meters / 1000).toLocaleString("es-CL", {
      minimumFractionDigits: 1,
      maximumFractionDigits: 1,
    }) + " km";
  }
  return `${Math.round(meters)} m`;
}

export function scoreColorHex(score: number): string {
  if (score >= 82) return "#047857";
  if (score >= 68) return "#10b981";
  if (score >= 50) return "#eab308";
  if (score >= 34) return "#f97316";
  return "#dc2626";
}

export function scoreBadgeClass(score: number): string {
  if (score >= 80) return "bg-emerald-700 text-white";
  if (score >= 66) return "bg-emerald-500 text-white";
  if (score >= 50) return "bg-amber-400 text-slate-900";
  if (score >= 34) return "bg-orange-500 text-white";
  return "bg-red-600 text-white";
}

export function makeCirclePolygon(
  lon: number,
  lat: number,
  radiusMeters: number,
  steps = 64
): [number, number][] {
  const latRad = (lat * Math.PI) / 180;
  const mPerDegLat = 111320;
  const mPerDegLon = 111320 * Math.cos(latRad);
  const ring: [number, number][] = [];
  for (let i = 0; i <= steps; i++) {
    const angle = (i / steps) * 2 * Math.PI;
    const dx = Math.cos(angle) * radiusMeters;
    const dy = Math.sin(angle) * radiusMeters;
    ring.push([lon + dx / mPerDegLon, lat + dy / mPerDegLat]);
  }
  return ring;
}
