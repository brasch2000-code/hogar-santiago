import type { HexCommuteResult } from "./commute";
import {
  computeMortgageMonthlyClp,
  computePriceScore,
  computeSubDimensionScores,
  DEFAULT_FINANCIERO,
  formatCLP,
  formatMeters,
  formatUF,
  getNormalizedWeights,
  getUnitPrice,
} from "./scoring";
import type {
  CompareItem,
  EvaluatedZone,
  GeoJSONCollection,
  HexagonProps,
  PropertyEvaluation,
  ProsCons,
  SearchPreferences,
  UserProperty,
} from "./types";

export const STORAGE_KEY = "hogar_santiago_properties_v1";

export function generateUuid(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === "x" ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

const M_PER_DEG_LAT = 111320;
const M_PER_DEG_LON = 111320 * Math.cos((-33.4489 * Math.PI) / 180);

export function loadStoredProperties(): UserProperty[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as UserProperty[]) : [];
  } catch {
    return [];
  }
}

export function saveStoredProperties(list: UserProperty[]): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(list));
  } catch {
    // Ignore storage quota errors
  }
}

export function findNearestHexagon(
  lon: number,
  lat: number,
  hexagons: GeoJSONCollection<HexagonProps>,
  maxDistM = 2500
): { hex: HexagonProps; distM: number } | null {
  let best: HexagonProps | null = null;
  let bestDistSq = Infinity;

  for (const f of hexagons.features) {
    const p = f.properties;
    const dx = (p.lon - lon) * M_PER_DEG_LON;
    const dy = (p.lat - lat) * M_PER_DEG_LAT;
    const dSq = dx * dx + dy * dy;
    if (dSq < bestDistSq) {
      bestDistSq = dSq;
      best = p;
    }
  }

  if (!best) return null;
  const distM = Math.sqrt(bestDistSq);
  if (distM > maxDistM) return null;
  return { hex: best, distM };
}

export function evaluateUserProperty(
  prop: UserProperty,
  hex: HexagonProps,
  prefs: SearchPreferences,
  ufClpRef: number,
  commuteResult?: HexCommuteResult | null
): PropertyEvaluation {
  const fin = prefs.financiero ?? DEFAULT_FINANCIERO;
  const m2 = Math.max(1, prop.superficieM2);
  const precioM2 = prop.precioValor / m2;
  const sectorRefM2 = getUnitPrice(hex, prop.operacion, prop.tipologia);
  const diffVsSectorPct = ((precioM2 - sectorRefM2) / Math.max(1, sectorRefM2)) * 100;

  const operacionCoincide = prop.operacion === prefs.operacion;
  // Convert operation transparently when comparing across arriendo vs compra (~5% gross annual yield => /240)
  const precioComparableEnPrefs = operacionCoincide
    ? prop.precioValor
    : prop.operacion === "venta" && prefs.operacion === "arriendo"
    ? (prop.precioValor * ufClpRef) / 240
    : (prop.precioValor * 240) / Math.max(ufClpRef, 1);

  const gastoComunEstimadoClp =
    fin.incluirGastosComunes && prop.tipologia === "depto"
      ? Math.round(m2 * Math.max(0, fin.gastoComunClpM2))
      : 0;

  let dividendoEstimadoClp: number | null = null;
  let effectiveCost = precioComparableEnPrefs;
  let effectiveBudget = prefs.presupuestoMax;

  if (prefs.operacion === "venta") {
    dividendoEstimadoClp = computeMortgageMonthlyClp(precioComparableEnPrefs, fin, ufClpRef);
    if (fin.usarSimuladorHipotecario) {
      effectiveCost = dividendoEstimadoClp + gastoComunEstimadoClp;
      effectiveBudget = Math.max(1, fin.dividendoMaxClp);
    }
  } else if (gastoComunEstimadoClp > 0) {
    effectiveCost = precioComparableEnPrefs + gastoComunEstimadoClp;
  }

  const calzaPresupuesto = effectiveCost <= effectiveBudget;
  const diffPresupuestoPct = ((effectiveCost - effectiveBudget) / Math.max(effectiveBudget, 1)) * 100;
  const scorePrecio = Math.round(computePriceScore(effectiveCost, effectiveBudget) * 10) / 10;

  const subs = computeSubDimensionScores(hex, prefs, commuteResult);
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
  const cumpleMaxMinutos = !maxMin || !commuteResult ? true : commuteResult.minPunta <= maxMin;

  return {
    precioM2,
    precioTotalEstimado: prop.precioValor,
    gastoComunEstimadoClp,
    dividendoEstimadoClp,
    calzaPresupuesto,
    diffPresupuestoPct,
    scorePrecio,
    scoreTotal,
    commuteResult: commuteResult ?? null,
    cumpleMaxMinutos,
    sectorRefM2,
    diffVsSectorPct,
    operacionCoincide,
    precioComparableEnPrefs,
    metricMap: {
      score_total: scoreTotal,
      score_precio: scorePrecio,
      score_seguridad: subs.seguridad,
      score_transporte: subs.transporte,
      score_educacion: subs.educacion,
      score_calidad_colegios: hex.score_calidad_colegios,
      score_salud: subs.salud,
      score_servicios: subs.servicios,
    },
  };
}

export function isPropertyEval(
  ev: EvaluatedZone | PropertyEvaluation
): ev is PropertyEvaluation {
  return "diffVsSectorPct" in ev;
}

export function getCompareItemTitle(item: CompareItem): string {
  if (item.kind === "property") return item.property.titulo;
  if (item.kind === "comuna") return item.props.comuna;
  return `${item.props.comuna} · Metro ${item.props.metro_cercano}`;
}

export function getCompareItemSubtitle(item: CompareItem): string {
  if (item.kind === "property") {
    const op = item.property.operacion === "arriendo" ? "Arriendo" : "Compra";
    const tip = item.property.tipologia === "depto" ? "Depto" : "Casa";
    return `Mi Propiedad · ${item.property.comuna} (${op} ${tip}, ${item.property.superficieM2} m²)`;
  }
  if (item.kind === "comuna") return `Comuna · ${item.props.hex_count} micro-zonas`;
  return `Micro-zona · ${formatMeters(item.props.metro_dist_m)} de Metro${
    item.props.metro_cercano_comb ? " (Comb.)" : ""
  }`;
}

export function buildProsAndCons(
  item: CompareItem,
  evaluated: EvaluatedZone | PropertyEvaluation,
  prefs: SearchPreferences
): ProsCons {
  const pros: string[] = [];
  const contras: string[] = [];

  const env = item.kind === "property" ? item.hex : item.props;
  const isMicroOrProp = item.kind === "micro" || item.kind === "property";
  const hex = item.kind === "property" ? item.hex : item.kind === "micro" ? item.props : null;

  // Real property vs sector reference
  if (item.kind === "property" && isPropertyEval(evaluated)) {
    const d = Math.round(evaluated.diffVsSectorPct);
    if (d <= -5) {
      pros.push(`Precio/m² ${Math.abs(d)}% bajo la referencia de su sector.`);
    } else if (d >= 8) {
      contras.push(`Precio/m² ${d}% sobre la referencia de su sector.`);
    } else {
      pros.push("Precio/m² alineado con la referencia de su micro-zona.");
    }
    if (!evaluated.operacionCoincide) {
      contras.push("Operación distinta a tu búsqueda actual (comparada por equivalente).");
    }
  }

  // Budget fit
  const diffB = Math.round(evaluated.diffPresupuestoPct);
  if (diffB <= -10) {
    pros.push(`Calce holgado: ${Math.abs(diffB)}% bajo tu presupuesto máximo.`);
  } else if (diffB <= 0) {
    pros.push("Dentro de tu presupuesto máximo definido.");
  } else if (diffB >= 15) {
    contras.push(`Supera tu presupuesto máximo en +${diffB}%.`);
  } else {
    contras.push(`Ligeramente sobre tu presupuesto (+${diffB}%).`);
  }

  // Security (ENUSC + CEAD + micro STOP)
  if (env.score_seguridad >= 72) {
    pros.push(
      `Seguridad destacada (${env.score_seguridad.toFixed(0)}/100 · ${env.enusc_vhdv_pct
        .toFixed(1)
        .replace(".", ",")}% victimización ENUSC).`
    );
  } else if (env.score_seguridad < 40) {
    contras.push(
      `Seguridad bajo el promedio (${env.score_seguridad.toFixed(0)}/100 · ${env.enusc_vhdv_pct
        .toFixed(1)
        .replace(".", ",")}% victimización ENUSC).`
    );
  }
  if (hex) {
    if (hex.delta_seguridad_stop <= -8) {
      contras.push(
        `Foco delictual micro según Carabineros STOP (${hex.delta_seguridad_stop.toFixed(0)} pts vs. comuna · ${hex.stop_robos_violencia_12m} robos c/violencia en 12 m).`
      );
    } else if (hex.delta_seguridad_stop >= 8) {
      pros.push(
        `Sector más tranquilo que el promedio comunal (+${hex.delta_seguridad_stop.toFixed(0)} pts STOP Carabineros).`
      );
    }
  }

  // Transport & Metro combinations
  if (hex) {
    if (hex.metro_comb_dist_m <= 700) {
      pros.push(
        `A ${formatMeters(hex.metro_comb_dist_m)} de combinación Metro ${hex.metro_comb_cercano}.`
      );
    } else if (hex.metro_dist_m <= 600) {
      pros.push(`Metro ${hex.metro_cercano} caminable a ${formatMeters(hex.metro_dist_m)}.`);
    } else if (hex.metro_dist_m >= 2000) {
      contras.push(`Metro más cercano lejano (${formatMeters(hex.metro_dist_m)}).`);
    }
  } else if (env.score_transporte >= 70) {
    pros.push(`Alta conectividad comunal en transporte (${env.score_transporte.toFixed(0)}/100).`);
  } else if (env.score_transporte < 35) {
    contras.push(`Menor cobertura de Metro a escala comunal (${env.score_transporte.toFixed(0)}/100).`);
  }

  // Services / Education / Health
  if (env.score_servicios >= 75) {
    pros.push(`Excelente entorno caminable de supermercados, farmacias y parques (${env.score_servicios.toFixed(0)}/100).`);
  } else if (env.score_servicios < 38) {
    contras.push(`Poca densidad de servicios y parques cercanos (${env.score_servicios.toFixed(0)}/100).`);
  }

  if (prefs.pesos.educacion >= 15) {
    if (env.score_calidad_colegios >= 68) {
      const paesTxt =
        env.colegios_paes_prom !== null ? ` · PAES prom. ${Math.round(env.colegios_paes_prom)}` : "";
      const altoTxt =
        isMicroOrProp && hex
          ? ` · ${hex.colegios_alto_2km} altos en 2 km`
          : item.kind === "comuna"
          ? ` · ${item.props.colegios_alto_total} altos en comuna`
          : "";
      pros.push(
        `Calidad escolar destacada (${env.score_calidad_colegios.toFixed(0)}/100${paesTxt}${altoTxt}).`
      );
    } else if (env.score_educacion >= 70) {
      pros.push(
        isMicroOrProp && hex
          ? `${hex.colegios_1km} colegios y ${hex.jardines_1km} jardines/SC (${hex.salas_cuna_1km} con sala cuna) en 1 km.`
          : `Amplia oferta escolar y parvularia comunal (${env.score_educacion.toFixed(0)}/100).`
      );
    } else if (env.score_calidad_colegios < 45) {
      const paesTxt =
        env.colegios_paes_prom !== null ? ` · PAES prom. ${Math.round(env.colegios_paes_prom)}` : "";
      contras.push(
        `Calidad escolar bajo el promedio (${env.score_calidad_colegios.toFixed(0)}/100${paesTxt}).`
      );
    } else if (env.score_educacion < 40) {
      contras.push(`Baja oferta escolar y de jardines infantiles cercanos (${env.score_educacion.toFixed(0)}/100).`);
    }
  }

  if (prefs.pesos.salud >= 15) {
    if (env.score_salud >= 70) {
      pros.push(`Buena cobertura de salud y urgencias (${env.score_salud.toFixed(0)}/100).`);
    } else if (env.score_salud < 40) {
      contras.push(`Menor cercanía a centros de salud (${env.score_salud.toFixed(0)}/100).`);
    }
  }

  if (pros.length === 0) pros.push("Balance general intermedio en tus criterios.");
  if (contras.length === 0) contras.push("Sin desventajas críticas según tus pesos actuales.");

  return { pros: pros.slice(0, 4), contras: contras.slice(0, 3) };
}

export function formatPropertyPrice(prop: Pick<UserProperty, "operacion" | "precioValor">): string {
  return prop.operacion === "arriendo"
    ? `${formatCLP(prop.precioValor)}/mes`
    : formatUF(prop.precioValor, 0);
}

export function formatPropertyUnitPrice(
  prop: Pick<UserProperty, "operacion" | "precioValor" | "superficieM2">
): string {
  const unit = prop.precioValor / Math.max(1, prop.superficieM2);
  return prop.operacion === "arriendo" ? `${formatCLP(unit)}/m²` : `${formatUF(unit, 1)}/m²`;
}

export async function geocodeSantiagoAddress(
  query: string
): Promise<{ lon: number; lat: number; displayName: string } | null> {
  const clean = query.trim();
  if (!clean) return null;
  const fullQuery = clean.toLowerCase().includes("santiago") ? clean : `${clean}, Santiago, Chile`;
  const url =
    `https://nominatim.openstreetmap.org/search?format=json&limit=1&countrycodes=cl&bounded=1` +
    `&viewbox=-70.87,-33.24,-70.47,-33.66&q=${encodeURIComponent(fullQuery)}`;

  try {
    const res = await fetch(url, {
      headers: { Accept: "application/json" },
    });
    if (!res.ok) return null;
    const data = (await res.json()) as Array<{ lon: string; lat: string; display_name: string }>;
    if (!Array.isArray(data) || data.length === 0) return null;
    return {
      lon: Number(data[0].lon),
      lat: Number(data[0].lat),
      displayName: data[0].display_name,
    };
  } catch {
    return null;
  }
}

export function createSampleProperties(
  hexagons: GeoJSONCollection<HexagonProps>
): UserProperty[] {
  const seeds = [
    {
      titulo: "Depto 2D cercano a Metro Irarrázaval (Ejemplo)",
      direccion: "Av. Irarrázaval / Bustamante, Ñuñoa",
      operacion: "arriendo" as const,
      tipologia: "depto" as const,
      precioValor: 690000,
      superficieM2: 62,
      dormitorios: 2,
      banos: 2,
      notas: "Propiedad de ejemplo cargada para probar comparación y PDF.",
      lon: -70.6289,
      lat: -33.4526,
    },
    {
      titulo: "Depto 2D sector Los Leones (Ejemplo)",
      direccion: "Av. Nueva Providencia / Los Leones, Providencia",
      operacion: "arriendo" as const,
      tipologia: "depto" as const,
      precioValor: 890000,
      superficieM2: 68,
      dormitorios: 2,
      banos: 2,
      notas: "Propiedad de ejemplo cerca de combinación L1/L6.",
      lon: -70.6095,
      lat: -33.4216,
    },
  ];

  const out: UserProperty[] = [];
  const now = new Date().toISOString();
  seeds.forEach((s) => {
    const match = findNearestHexagon(s.lon, s.lat, hexagons);
    if (!match) return;
    out.push({
      id: generateUuid(),
      titulo: s.titulo,
      direccion: s.direccion,
      operacion: s.operacion,
      tipologia: s.tipologia,
      precioValor: s.precioValor,
      superficieM2: s.superficieM2,
      dormitorios: s.dormitorios,
      banos: s.banos,
      notas: s.notas,
      lon: s.lon,
      lat: s.lat,
      hexId: match.hex.hex_id,
      codComuna: match.hex.cod_comuna,
      comuna: match.hex.comuna,
      createdAt: now,
    });
  });
  return out;
}
