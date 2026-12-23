import { computeCommuteScore, type HexCommuteResult } from "./commute";
import type {
  CommuteConfig,
  ComunaProps,
  EvaluatedZone,
  FinancieroConfig,
  HeatmapMetric,
  HexagonProps,
  Operacion,
  SearchPreferences,
  SubPesosConfig,
  Tipologia,
  WeightKey,
} from "./types";

export const DEFAULT_UF_CLP_REF = 39500;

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
  score_transporte: "Transporte Multimodal",
  score_educacion: "Educación (Calidad + Jardines)",
  score_calidad_colegios: "Calidad Colegios (PAES + SNED)",
  score_salud: "Salud (DEIS Público/Privado)",
  score_servicios: "Servicios, Parques y Barrio",
};

export const DEFAULT_SUB_PESOS: SubPesosConfig = {
  seguridad: {
    enusc: 45,
    violento: 25,
    vehicularResid: 30,
    intensidadMicroStopPct: 100,
  },
  transporte: {
    metroTren: 42,
    bus: 23,
    auto: 18,
    bici: 10,
    futuro: 7,
  },
  educacion: {
    calidad: 60,
    acceso: 15,
    jardines: 15,
    salasCuna: 10,
  },
  salud: {
    sistema: "todos",
    primaria: 65,
    urgencia: 35,
  },
  servicios: {
    parques: 35,
    supermercados: 30,
    farmacias: 20,
    barrio: 15,
  },
};

export const DEFAULT_FINANCIERO: FinancieroConfig = {
  incluirGastosComunes: false,
  gastoComunClpM2: 2200,
  usarSimuladorHipotecario: false,
  piePct: 20,
  plazoAnios: 25,
  tasaAnualPct: 4.6,
  dividendoMaxClp: 850000,
};

export const DEFAULT_COMMUTE: CommuteConfig = {
  destinos: [],
  integrarEnTransporte: true,
  pesoCommutePct: 35,
  maxMinutosViaje: null,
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
  subPesos: DEFAULT_SUB_PESOS,
  financiero: DEFAULT_FINANCIERO,
  commute: DEFAULT_COMMUTE,
};

export function cloneSubPesos(src: SubPesosConfig): SubPesosConfig {
  return {
    seguridad: { ...src.seguridad },
    transporte: { ...src.transporte },
    educacion: { ...src.educacion },
    salud: { ...src.salud },
    servicios: { ...src.servicios },
  };
}

export function isSubPesosModified(
  dim: WeightKey,
  prefs: SearchPreferences
): boolean {
  const sp = prefs.subPesos ?? DEFAULT_SUB_PESOS;
  const fin = prefs.financiero ?? DEFAULT_FINANCIERO;
  if (dim === "precio") {
    return (
      fin.incluirGastosComunes ||
      fin.gastoComunClpM2 !== DEFAULT_FINANCIERO.gastoComunClpM2 ||
      (prefs.operacion === "venta" && fin.usarSimuladorHipotecario)
    );
  }
  if (dim === "seguridad") {
    const d = DEFAULT_SUB_PESOS.seguridad;
    return (
      sp.seguridad.enusc !== d.enusc ||
      sp.seguridad.violento !== d.violento ||
      sp.seguridad.vehicularResid !== d.vehicularResid ||
      sp.seguridad.intensidadMicroStopPct !== d.intensidadMicroStopPct
    );
  }
  if (dim === "transporte") {
    const d = DEFAULT_SUB_PESOS.transporte;
    return (
      sp.transporte.metroTren !== d.metroTren ||
      sp.transporte.bus !== d.bus ||
      sp.transporte.auto !== d.auto ||
      sp.transporte.bici !== d.bici ||
      sp.transporte.futuro !== d.futuro
    );
  }
  if (dim === "educacion") {
    const d = DEFAULT_SUB_PESOS.educacion;
    return (
      sp.educacion.calidad !== d.calidad ||
      sp.educacion.acceso !== d.acceso ||
      sp.educacion.jardines !== d.jardines ||
      sp.educacion.salasCuna !== d.salasCuna
    );
  }
  if (dim === "salud") {
    const d = DEFAULT_SUB_PESOS.salud;
    return (
      sp.salud.sistema !== d.sistema ||
      sp.salud.primaria !== d.primaria ||
      sp.salud.urgencia !== d.urgencia
    );
  }
  const d = DEFAULT_SUB_PESOS.servicios;
  return (
    sp.servicios.parques !== d.parques ||
    sp.servicios.supermercados !== d.supermercados ||
    sp.servicios.farmacias !== d.farmacias ||
    sp.servicios.barrio !== d.barrio
  );
}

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
    description: "Prioriza Metro, Tren Nos, Red y servicios caminables",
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

function normWeightedAvg(pairs: Array<[number, number]>, fallback: number): number {
  let wSum = 0;
  let valSum = 0;
  for (const [val, wRaw] of pairs) {
    const w = Math.max(0, wRaw);
    if (w > 0 && Number.isFinite(val)) {
      wSum += w;
      valSum += w * val;
    }
  }
  if (wSum <= 0) return fallback;
  return Math.round(Math.max(0, Math.min(100, valSum / wSum)) * 10) / 10;
}

export function computeMortgageMonthlyClp(
  precioTotalUf: number,
  fin: FinancieroConfig,
  ufClpRef = DEFAULT_UF_CLP_REF
): number {
  const principalUf = Math.max(0, precioTotalUf) * (1 - Math.max(0, Math.min(90, fin.piePct)) / 100);
  const n = Math.max(1, Math.round(fin.plazoAnios * 12));
  const r = Math.max(0.0001, fin.tasaAnualPct / 100) / 12;
  const pow = Math.pow(1 + r, n);
  const cuotaUf = principalUf * ((r * pow) / (pow - 1));
  return Math.round(cuotaUf * ufClpRef);
}

export function computeSubDimensionScores(
  props: ComunaProps | HexagonProps,
  prefs: SearchPreferences,
  commuteResult?: HexCommuteResult | null
): {
  seguridad: number;
  transporte: number;
  educacion: number;
  salud: number;
  servicios: number;
} {
  const sp = prefs.subPesos ?? DEFAULT_SUB_PESOS;
  const isHex = "hex_id" in props;

  // Seguridad: ENUSC + CEAD violento + CEAD portonazos/robo vivienda + delta STOP micro
  const baseSeg = normWeightedAvg(
    [
      [props.score_enusc, sp.seguridad.enusc],
      [props.score_gravedad_cead, sp.seguridad.violento],
      [props.score_seg_vehicular_resid ?? props.score_gravedad_cead, sp.seguridad.vehicularResid],
    ],
    isHex ? props.score_seguridad_comuna : props.score_seguridad
  );
  let seguridad = baseSeg;
  if (isHex) {
    const delta = props.delta_seguridad_stop * (Math.max(0, Math.min(100, sp.seguridad.intensidadMicroStopPct)) / 100);
    seguridad = Math.round(Math.max(5, Math.min(98, baseSeg + delta)) * 10) / 10;
  } else {
    seguridad = Math.round(Math.max(12, Math.min(96, baseSeg)) * 10) / 10;
  }

  // Transporte multimodal (+ integración opcional de viaje puerta a puerta)
  let transporte =
    props.score_trans_metro_tren !== undefined
      ? normWeightedAvg(
          [
            [props.score_trans_metro_tren, sp.transporte.metroTren],
            [props.score_trans_bus ?? props.score_transporte, sp.transporte.bus],
            [props.score_trans_auto ?? props.score_transporte, sp.transporte.auto],
            [props.score_trans_bici ?? 0, sp.transporte.bici],
            [props.score_trans_futuro ?? 0, sp.transporte.futuro],
          ],
          props.score_transporte
        )
      : props.score_transporte;

  if (commuteResult && prefs.commute?.integrarEnTransporte && prefs.commute.destinos.length > 0) {
    const wCommute = Math.max(0, Math.min(0.8, (prefs.commute.pesoCommutePct ?? 35) / 100));
    const sCommute = computeCommuteScore(commuteResult.minPunta);
    transporte = Math.round(Math.max(0, Math.min(100, (1 - wCommute) * transporte + wCommute * sCommute)) * 10) / 10;
  }

  // Educación (calidad PAES/SNED + oferta K-12 + jardines/Pre-K + salas cuna)
  const educacion =
    props.score_edu_jardines !== undefined
      ? normWeightedAvg(
          [
            [props.score_calidad_colegios, sp.educacion.calidad],
            [props.score_acceso_colegios, sp.educacion.acceso],
            [props.score_edu_jardines, sp.educacion.jardines],
            [props.score_edu_salas_cuna ?? props.score_parvularia, sp.educacion.salasCuna],
          ],
          props.score_educacion
        )
      : props.score_educacion;

  // Salud (filtro Público/FONASA vs Privado/Clínicas + primaria vs urgencia)
  const primScore =
    sp.salud.sistema === "publico"
      ? props.score_sal_primaria_pub ?? props.score_salud
      : sp.salud.sistema === "privado"
      ? props.score_sal_primaria_priv ?? props.score_salud
      : props.score_sal_primaria ?? props.score_salud;
  const urgScore =
    sp.salud.sistema === "publico"
      ? props.score_sal_urg_pub ?? props.score_salud
      : sp.salud.sistema === "privado"
      ? props.score_sal_urg_priv ?? props.score_salud
      : props.score_sal_urgencia ?? props.score_salud;
  const salud = normWeightedAvg(
    [
      [primScore, sp.salud.primaria],
      [urgScore, sp.salud.urgencia],
    ],
    props.score_salud
  );

  // Servicios y Parques (+ Vida de Barrio)
  const servicios =
    props.score_serv_parques !== undefined
      ? normWeightedAvg(
          [
            [props.score_serv_parques, sp.servicios.parques],
            [props.score_serv_super ?? props.score_servicios, sp.servicios.supermercados],
            [props.score_serv_farma ?? props.score_servicios, sp.servicios.farmacias],
            [props.score_serv_barrio ?? props.score_servicios, sp.servicios.barrio],
          ],
          props.score_servicios
        )
      : props.score_servicios;

  return { seguridad, transporte, educacion, salud, servicios };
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

/**
 * Curva suave v2: premia ahorro real bajo 70% del presupuesto (100 -> 92)
 * en vez de empatar todo en 100.
 */
export function computePriceScore(totalEstimated: number, budgetMax: number): number {
  const ratio = totalEstimated / Math.max(budgetMax, 1);
  if (ratio <= 0) return 100;
  if (ratio <= 0.7) return 100 - (ratio / 0.7) * 8;
  if (ratio <= 1.0) return 92 - ((ratio - 0.7) / 0.3) * 20;
  if (ratio <= 1.3) return 72 - ((ratio - 1.0) / 0.3) * 47;
  if (ratio <= 1.65) return 25 - ((ratio - 1.3) / 0.35) * 25;
  return 0;
}

export function evaluateZone(
  props: ComunaProps | HexagonProps,
  prefs: SearchPreferences,
  commuteResult?: HexCommuteResult | null,
  ufClpRef = DEFAULT_UF_CLP_REF
): EvaluatedZone {
  const fin = prefs.financiero ?? DEFAULT_FINANCIERO;
  const m2 = Math.max(1, prefs.superficieM2);
  const precioM2 = getUnitPrice(props, prefs.operacion, prefs.tipologia);
  const precioTotalEstimado = precioM2 * m2;

  const gastoComunEstimadoClp =
    fin.incluirGastosComunes && prefs.tipologia === "depto"
      ? Math.round(m2 * Math.max(0, fin.gastoComunClpM2))
      : 0;

  let dividendoEstimadoClp: number | null = null;
  let effectiveCost = precioTotalEstimado;
  let effectiveBudget = prefs.presupuestoMax;

  if (prefs.operacion === "venta") {
    dividendoEstimadoClp = computeMortgageMonthlyClp(precioTotalEstimado, fin, ufClpRef);
    if (fin.usarSimuladorHipotecario) {
      effectiveCost = dividendoEstimadoClp + gastoComunEstimadoClp;
      effectiveBudget = Math.max(1, fin.dividendoMaxClp);
    } else if (gastoComunEstimadoClp > 0) {
      // Para comparar UF total cuando se activan GC, mantén evaluación de precio directa
      effectiveCost = precioTotalEstimado;
    }
  } else if (gastoComunEstimadoClp > 0) {
    effectiveCost = precioTotalEstimado + gastoComunEstimadoClp;
  }

  const calzaPresupuesto = effectiveCost <= effectiveBudget;
  const diffPresupuestoPct = ((effectiveCost - effectiveBudget) / Math.max(effectiveBudget, 1)) * 100;
  const scorePrecio = Math.round(computePriceScore(effectiveCost, effectiveBudget) * 10) / 10;

  const subs = computeSubDimensionScores(props, prefs, commuteResult);
  const w = getNormalizedWeights(prefs.pesos);
  const scoreTotalRaw =
    w.precio * scorePrecio +
    w.seguridad * subs.seguridad +
    w.transporte * subs.transporte +
    w.educacion * subs.educacion +
    w.salud * subs.salud +
    w.servicios * subs.servicios;

  const scoreTotal = Math.round(Math.max(0, Math.min(100, scoreTotalRaw)) * 10) / 10;

  const maxMin = prefs.commute?.maxMinutosViaje ?? null;
  const cumpleMaxMinutos =
    !maxMin || !commuteResult ? true : commuteResult.minPunta <= maxMin;

  return {
    precioM2,
    precioTotalEstimado,
    gastoComunEstimadoClp,
    dividendoEstimadoClp,
    calzaPresupuesto,
    diffPresupuestoPct,
    scorePrecio,
    scoreTotal,
    commuteResult: commuteResult ?? null,
    cumpleMaxMinutos,
    metricMap: {
      score_total: scoreTotal,
      score_precio: scorePrecio,
      score_seguridad: subs.seguridad,
      score_transporte: subs.transporte,
      score_educacion: subs.educacion,
      score_calidad_colegios: props.score_calidad_colegios,
      score_salud: subs.salud,
      score_servicios: subs.servicios,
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
  if (meters === 0) return "0 m (borde/interior)";
  if (meters >= 1000) {
    return (
      (meters / 1000).toLocaleString("es-CL", {
        minimumFractionDigits: 1,
        maximumFractionDigits: 1,
      }) + " km"
    );
  }
  return `${Math.round(meters)} m`;
}

// Umbrales unificados (80 / 66 / 50 / 34) entre mapa y badges UI
export function scoreColorHex(score: number): string {
  if (score >= 80) return "#047857";
  if (score >= 66) return "#10b981";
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
