/**
 * Abstracción de proveedor de tráfico y tiempos de traslado (Hogar Santiago).
 *
 * Estado actual (Modo Gratuito — $0):
 *   - El proveedor activo es `OfflineOsmGtfsTrafficProvider`, que resuelve
 *     tiempos puerta a puerta en hora punta (07:30–09:00) y en flujo libre
 *     100% en el cliente usando `public/data/commute_graph.json` (generado
 *     desde OpenStreetMap + GTFS oficial DTPM Red Movilidad).
 *
 * Concepto preparado para activación futura (Tráfico en Vivo):
 *   - `GoogleRoutesLiveTrafficProvider` documenta y tipa el contrato para
 *     conectar la API moderna Google Maps Platform Routes API
 *     (`POST https://routes.googleapis.com/distanceMatrix/v2:computeRouteMatrix`)
 *     con `routingPreference: "TRAFFIC_AWARE_OPTIMAL"`.
 *   - IMPORTANTE (CORS y seguridad): NUNCA llamar `googleapis.com` desde el
 *     navegador. Debe existir un Route Handler server-side (ej.
 *     `web/src/app/api/traffic-matrix/route.ts`) que lea `process.env.GOOGLE_MAPS_API_KEY`,
 *     aplique caché por `(hex_id, dest_hash, franja_horaria)` en Supabase o
 *     Runtime Cache y devuelva `{ origins -> durationPeakSec, durationFreeSec }`.
 *   - Nota sobre APIs obsoletas: NO usar `google.maps.DistanceMatrixService` ni
 *     `DirectionsService` (deshabilitadas desde marzo 2025).
 *   - Costos y términos: El uso de Google Maps Platform puede generar cargos en
 *     Google Cloud Billing (restringir API key por API y referrer/IP). Para
 *     prototipos existe la Maps Demo Key gratuita con límite diario.
 *     Su uso está sujeto a https://cloud.google.com/maps-platform/terms
 */

export type TrafficMode = "auto" | "tp";

export interface TrafficCoord {
  lon: number;
  lat: number;
}

export interface TrafficEstimate {
  /** Tiempo estimado en hora punta (segundos) */
  durationPeakSec: number;
  /** Tiempo estimado en flujo libre (segundos) */
  durationFreeSec: number;
  /** % extra atribuible a congestión/taco */
  congestionExtraPct: number;
  /** Proveedor que calculó el dato */
  source: "offline_osm_gtfs" | "google_routes_live";
}

export interface TrafficProvider {
  readonly id: "offline_osm_gtfs" | "google_routes_live";
  readonly requiresApiKey: boolean;
  isAvailable(): boolean;
  /**
   * Contrato para estimar tiempos desde múltiples orígenes (ej. propiedades
   * finalistas de Pieza B o macro-sectores) hacia un destino laboral.
   */
  estimateMatrix(params: {
    origins: TrafficCoord[];
    destination: TrafficCoord;
    mode: TrafficMode;
    departureIso?: string;
  }): Promise<TrafficEstimate[] | null>;
}

/**
 * Payload de referencia para el futuro Route Handler `/api/traffic-matrix`
 * contra Google Maps Platform Routes API v2 (`computeRouteMatrix`).
 */
export function buildGoogleRoutesMatrixPayload(params: {
  origins: TrafficCoord[];
  destination: TrafficCoord;
  mode: TrafficMode;
  departureIso?: string;
}): Record<string, unknown> {
  return {
    origins: params.origins.map((o) => ({
      waypoint: {
        location: { latLng: { latitude: o.lat, longitude: o.lon } },
      },
    })),
    destinations: [
      {
        waypoint: {
          location: {
            latLng: { latitude: params.destination.lat, longitude: params.destination.lon },
          },
        },
      },
    ],
    travelMode: params.mode === "auto" ? "DRIVE" : "TRANSIT",
    ...(params.mode === "auto"
      ? { routingPreference: "TRAFFIC_AWARE_OPTIMAL" }
      : {}),
    ...(params.departureIso ? { departureTime: params.departureIso } : {}),
    languageCode: "es-419",
    units: "METRIC",
  };
}

/**
 * Proveedor placeholder deshabilitado en modo gratuito ($0).
 * No realiza ninguna llamada de red ni requiere API keys.
 */
export class GoogleRoutesLiveTrafficProvider implements TrafficProvider {
  readonly id = "google_routes_live" as const;
  readonly requiresApiKey = true;

  isAvailable(): boolean {
    // Activar únicamente cuando exista el Route Handler `/api/traffic-matrix`
    // y el flag `NEXT_PUBLIC_LIVE_TRAFFIC_ENABLED=true`.
    return false;
  }

  async estimateMatrix(): Promise<TrafficEstimate[] | null> {
    return null;
  }
}

export const ACTIVE_TRAFFIC_MODE = "offline_osm_gtfs" as const;
