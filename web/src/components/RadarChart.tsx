"use client";

import { WEIGHT_KEYS, WEIGHT_LABELS } from "@/lib/scoring";
import type { WeightKey } from "@/lib/types";

export const RADAR_SERIES_COLORS = [
  { stroke: "#059669", fill: "rgba(5, 150, 105, 0.22)", badge: "bg-emerald-600" },
  { stroke: "#4f46e5", fill: "rgba(79, 70, 229, 0.20)", badge: "bg-indigo-600" },
  { stroke: "#d97706", fill: "rgba(217, 119, 6, 0.20)", badge: "bg-amber-600" },
];

export interface RadarSeries {
  label: string;
  scores: Record<WeightKey, number>;
}

interface RadarChartProps {
  series: RadarSeries[];
  size?: number;
}

export function RadarChart({ series, size = 300 }: RadarChartProps) {
  const cx = size / 2;
  const cy = size / 2;
  const radius = size * 0.27;
  const rings = [25, 50, 75, 100];

  const angleFor = (idx: number) => -Math.PI / 2 + (idx * 2 * Math.PI) / WEIGHT_KEYS.length;

  const pointFor = (idx: number, val: number, clamp = true) => {
    const v = clamp ? Math.max(0, Math.min(100, val)) : val;
    const r = (v / 100) * radius;
    const a = angleFor(idx);
    return { x: cx + r * Math.cos(a), y: cy + r * Math.sin(a) };
  };

  return (
    <div className="flex flex-col items-center">
      <svg
        width={size}
        height={size}
        viewBox={`0 0 ${size} ${size}`}
        className="max-w-full"
        role="img"
        aria-label="Gráfico radar comparativo de 6 dimensiones"
      >
        {/* Grid polygons */}
        {rings.map((ring) => {
          const pts = WEIGHT_KEYS.map((_, i) => {
            const p = pointFor(i, ring);
            return `${p.x.toFixed(1)},${p.y.toFixed(1)}`;
          }).join(" ");
          return (
            <polygon
              key={ring}
              points={pts}
              fill="none"
              stroke="#e2e8f0"
              strokeWidth={ring === 100 ? 1.2 : 0.8}
            />
          );
        })}

        {/* Axes */}
        {WEIGHT_KEYS.map((key, i) => {
          const outer = pointFor(i, 100);
          const lbl = pointFor(i, 118, false);
          const shortLabel = key === "servicios" ? "Servicios" : WEIGHT_LABELS[key];
          const anchor =
            Math.abs(lbl.x - cx) < 12 ? "middle" : lbl.x > cx ? "start" : "end";
          return (
            <g key={key}>
              <line
                x1={cx}
                y1={cy}
                x2={outer.x}
                y2={outer.y}
                stroke="#cbd5e1"
                strokeWidth={0.9}
              />
              <text
                x={lbl.x}
                y={lbl.y}
                textAnchor={anchor}
                dominantBaseline="middle"
                className="fill-slate-700 text-[10.5px] font-semibold"
              >
                {shortLabel}
              </text>
            </g>
          );
        })}

        {/* Data polygons */}
        {series.map((s, sIdx) => {
          const color = RADAR_SERIES_COLORS[sIdx % RADAR_SERIES_COLORS.length];
          const pts = WEIGHT_KEYS.map((k, i) => {
            const p = pointFor(i, s.scores[k]);
            return `${p.x.toFixed(1)},${p.y.toFixed(1)}`;
          }).join(" ");
          return (
            <g key={s.label + sIdx}>
              <polygon
                points={pts}
                fill={color.fill}
                stroke={color.stroke}
                strokeWidth={2}
                strokeLinejoin="round"
              />
              {WEIGHT_KEYS.map((k, i) => {
                const p = pointFor(i, s.scores[k]);
                return (
                  <circle
                    key={k}
                    cx={p.x}
                    cy={p.y}
                    r={3.2}
                    fill={color.stroke}
                    stroke="#ffffff"
                    strokeWidth={1.2}
                  />
                );
              })}
            </g>
          );
        })}
      </svg>

      {/* Legend */}
      <div className="mt-1 flex flex-wrap justify-center gap-x-3 gap-y-1">
        {series.map((s, idx) => {
          const color = RADAR_SERIES_COLORS[idx % RADAR_SERIES_COLORS.length];
          return (
            <div key={s.label + idx} className="flex items-center gap-1.5 text-[11px] text-slate-700">
              <span
                className="h-2.5 w-2.5 shrink-0 rounded-full"
                style={{ backgroundColor: color.stroke }}
              />
              <span className="max-w-[160px] truncate font-medium">{s.label}</span>
            </div>
          );
        })}
      </div>
    </div>
  );
}
