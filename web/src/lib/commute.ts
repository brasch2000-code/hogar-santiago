/**
 * Motor de cálculo de tiempos de traslado puerta a puerta en hora punta
 * (07:30–09:00) 100% gratuito y offline sobre `commute_graph.json`.
 *
 * Usa Dijkstra inverso con min-heap binario desde cada destino laboral/estudio
 * (1 o 2 destinos) hacia todos los hexágonos habitados en < 10 ms.
 */

export interface CommuteGraph {
  meta: {
    generated_at: string;
    auto_nodes: number;
    tp_nodes: number;
    walk_speed_mps: number;
  };
  auto: {
    nodes: [number, number][]; // [lon, lat]
    // Aristas entrantes/dirigidas para Dijkstra inverso: rev[v] = [[u, secPeak, secFree], ...]
    rev: [number, number, number][][];
    hexNode: Record<string, [number, number]>; // hex_id -> [nodeIdx, accessSec]
  };
  tp: {
    nodes: [number, number][]; // [lon, lat]
    // rev[v] = [[u, secPeak], ...]
    rev: [number, number][][];
    hexStops: Record<string, [number, number][]>; // hex_id -> [[stopNodeIdx, walkSec], ...]
  };
}

export interface CommuteDestination {
  id: string;
  label: string;
  lon: number;
  lat: number;
  modo: "tp" | "auto";
}

export interface HexCommuteResult {
  minPunta: number;
  minLibre: number | null; // disponible en modo auto
  tacoExtraPct: number | null;
}

const M_PER_DEG_LAT = 111320;
const M_PER_DEG_LON = 111320 * Math.cos((-33.4489 * Math.PI) / 180);

class MinHeap {
  private keys: number[] = [];
  private vals: number[] = [];

  get size(): number {
    return this.keys.length;
  }

  push(key: number, val: number): void {
    const ks = this.keys;
    const vs = this.vals;
    let i = ks.length;
    ks.push(key);
    vs.push(val);
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (ks[p] <= key) break;
      ks[i] = ks[p];
      vs[i] = vs[p];
      i = p;
    }
    ks[i] = key;
    vs[i] = val;
  }

  pop(): [number, number] {
    const ks = this.keys;
    const vs = this.vals;
    const topK = ks[0];
    const topV = vs[0];
    const lastK = ks.pop()!;
    const lastV = vs.pop()!;
    if (ks.length > 0) {
      let i = 0;
      const n = ks.length;
      while (true) {
        const l = (i << 1) + 1;
        const r = l + 1;
        let m = i;
        if (l < n && ks[l] < lastK) m = l;
        if (r < n && ks[r] < (m === i ? lastK : ks[m])) m = r;
        if (m === i) break;
        ks[i] = ks[m];
        vs[i] = vs[m];
        i = m;
      }
      ks[i] = lastK;
      vs[i] = lastV;
    }
    return [topK, topV];
  }
}

function findNearestNodes(
  lon: number,
  lat: number,
  nodes: [number, number][],
  maxCount: number,
  maxDistM: number
): Array<{ idx: number; distM: number }> {
  const cands: Array<{ idx: number; distM: number }> = [];
  for (let i = 0; i < nodes.length; i++) {
    const dx = (nodes[i][0] - lon) * M_PER_DEG_LON;
    const dy = (nodes[i][1] - lat) * M_PER_DEG_LAT;
    const d = Math.hypot(dx, dy);
    if (d <= maxDistM) {
      cands.push({ idx: i, distM: d });
    }
  }
  cands.sort((a, b) => a.distM - b.distM);
  if (cands.length > 0) return cands.slice(0, maxCount);

  // Fallback: always pick closest node
  let bestIdx = 0;
  let bestD = Infinity;
  for (let i = 0; i < nodes.length; i++) {
    const dx = (nodes[i][0] - lon) * M_PER_DEG_LON;
    const dy = (nodes[i][1] - lat) * M_PER_DEG_LAT;
    const d = Math.hypot(dx, dy);
    if (d < bestD) {
      bestD = d;
      bestIdx = i;
    }
  }
  return [{ idx: bestIdx, distM: bestD }];
}

function dijkstraAuto(
  graph: CommuteGraph,
  destLon: number,
  destLat: number,
  usePeak: boolean
): Float32Array {
  const n = graph.auto.nodes.length;
  const dist = new Float32Array(n);
  dist.fill(Infinity);
  const heap = new MinHeap();
  const seeds = findNearestNodes(destLon, destLat, graph.auto.nodes, 3, 1800);
  for (const s of seeds) {
    const accSec = s.distM / 6.5; // acceso urbano local ~23 km/h
    if (accSec < dist[s.idx]) {
      dist[s.idx] = accSec;
      heap.push(accSec, s.idx);
    }
  }
  const rev = graph.auto.rev;
  while (heap.size > 0) {
    const [d, v] = heap.pop();
    if (d > dist[v]) continue;
    const edges = rev[v];
    if (!edges) continue;
    for (let i = 0; i < edges.length; i++) {
      const e = edges[i];
      const u = e[0];
      const w = usePeak ? e[1] : e[2];
      const nd = d + w;
      if (nd < dist[u]) {
        dist[u] = nd;
        heap.push(nd, u);
      }
    }
  }
  return dist;
}

function dijkstraTp(
  graph: CommuteGraph,
  destLon: number,
  destLat: number
): Float32Array {
  const n = graph.tp.nodes.length;
  const dist = new Float32Array(n);
  dist.fill(Infinity);
  const heap = new MinHeap();
  const walkSpeed = graph.meta.walk_speed_mps || 1.25;
  const seeds = findNearestNodes(destLon, destLat, graph.tp.nodes, 6, 1200);
  for (const s of seeds) {
    const walkSec = s.distM / walkSpeed;
    if (walkSec < dist[s.idx]) {
      dist[s.idx] = walkSec;
      heap.push(walkSec, s.idx);
    }
  }
  const rev = graph.tp.rev;
  while (heap.size > 0) {
    const [d, v] = heap.pop();
    if (d > dist[v]) continue;
    const edges = rev[v];
    if (!edges) continue;
    for (let i = 0; i < edges.length; i++) {
      const e = edges[i];
      const u = e[0];
      const nd = d + e[1];
      if (nd < dist[u]) {
        dist[u] = nd;
        heap.push(nd, u);
      }
    }
  }
  return dist;
}

/**
 * Calcula para cada hexágono el tiempo promedio hacia 1 o 2 destinos activos.
 * Retorna Map<hex_id, HexCommuteResult>.
 */
export function computeCommuteMap(
  graph: CommuteGraph | null,
  destinations: CommuteDestination[]
): Map<string, HexCommuteResult> {
  const out = new Map<string, HexCommuteResult>();
  if (!graph || destinations.length === 0) return out;

  const active = destinations.slice(0, 2);
  const solved = active.map((dest) => {
    if (dest.modo === "auto") {
      return {
        dest,
        peak: dijkstraAuto(graph, dest.lon, dest.lat, true),
        free: dijkstraAuto(graph, dest.lon, dest.lat, false),
      };
    }
    return {
      dest,
      peak: dijkstraTp(graph, dest.lon, dest.lat),
      free: null as Float32Array | null,
    };
  });

  const allHexIds = new Set<string>([
    ...Object.keys(graph.auto.hexNode),
    ...Object.keys(graph.tp.hexStops),
  ]);

  for (const hexId of allHexIds) {
    let sumPeak = 0;
    let sumFree = 0;
    let hasFree = true;
    let validCnt = 0;

    for (const s of solved) {
      if (s.dest.modo === "auto") {
        const entry = graph.auto.hexNode[hexId];
        if (!entry) continue;
        const [nIdx, accSec] = entry;
        const pSec = s.peak[nIdx];
        const fSec = s.free ? s.free[nIdx] : pSec;
        if (!Number.isFinite(pSec)) continue;
        // +2 min por salida de estacionamiento/acceso local
        sumPeak += (pSec + accSec + 120) / 60;
        sumFree += (fSec + accSec + 90) / 60;
        validCnt += 1;
      } else {
        const stops = graph.tp.hexStops[hexId];
        if (!stops || stops.length === 0) continue;
        let bestSec = Infinity;
        for (let i = 0; i < stops.length; i++) {
          const [sIdx, walkSec] = stops[i];
          const cand = s.peak[sIdx] + walkSec;
          if (cand < bestSec) bestSec = cand;
        }
        if (!Number.isFinite(bestSec)) continue;
        // +3.5 min espera inicial promedio en punta
        sumPeak += (bestSec + 210) / 60;
        hasFree = false;
        validCnt += 1;
      }
    }

    if (validCnt === 0) continue;
    const minPunta = Math.round((sumPeak / validCnt) * 10) / 10;
    if (hasFree) {
      const minLibre = Math.round((sumFree / validCnt) * 10) / 10;
      const tacoExtraPct =
        minLibre > 0 ? Math.max(0, Math.round(((minPunta - minLibre) / minLibre) * 100)) : 0;
      out.set(hexId, { minPunta, minLibre, tacoExtraPct });
    } else {
      out.set(hexId, { minPunta, minLibre: null, tacoExtraPct: null });
    }
  }

  return out;
}

export function computeCommuteScore(minPunta: number): number {
  // <= 15 min -> 100 pts; 35 min -> 53 pts; 60 min -> 24 pts; >= 90 min -> 9 pts
  const eff = Math.max(0, minPunta - 15);
  return Math.round(Math.max(0, Math.min(100, 100 * Math.exp(-eff / 34))) * 10) / 10;
}
