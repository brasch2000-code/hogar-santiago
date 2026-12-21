import {
  WEIGHT_KEYS,
  WEIGHT_LABELS,
  formatCLP,
  formatMeters,
  formatUF,
  getNormalizedWeights,
} from "./scoring";
import {
  buildProsAndCons,
  getCompareItemSubtitle,
  getCompareItemTitle,
  isPropertyEval,
} from "./properties";
import type {
  CompareItem,
  DatasetMetadata,
  EvaluatedZone,
  PropertyEvaluation,
  SearchPreferences,
  WeightKey,
} from "./types";

const SERIES_HEX = ["#059669", "#4f46e5", "#d97706"];
const SERIES_RGBA = [
  "rgba(5, 150, 105, 0.22)",
  "rgba(79, 70, 229, 0.20)",
  "rgba(217, 119, 6, 0.20)",
];

function drawRadarCanvasDataUrl(
  series: Array<{ label: string; scores: Record<WeightKey, number> }>
): string | null {
  if (typeof document === "undefined") return null;
  const w = 560;
  const h = 380;
  const dpr = 2;
  const canvas = document.createElement("canvas");
  canvas.width = w * dpr;
  canvas.height = h * dpr;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  ctx.scale(dpr, dpr);

  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, w, h);

  const cx = w / 2;
  const cy = 175;
  const radius = 108;

  const angleFor = (i: number) => -Math.PI / 2 + (i * 2 * Math.PI) / WEIGHT_KEYS.length;
  const ptFor = (i: number, v: number, clamp = true) => {
    const val = clamp ? Math.max(0, Math.min(100, v)) : v;
    const r = (val / 100) * radius;
    const a = angleFor(i);
    return { x: cx + r * Math.cos(a), y: cy + r * Math.sin(a) };
  };

  // Rings
  [25, 50, 75, 100].forEach((ring) => {
    ctx.beginPath();
    WEIGHT_KEYS.forEach((_, i) => {
      const p = ptFor(i, ring);
      if (i === 0) ctx.moveTo(p.x, p.y);
      else ctx.lineTo(p.x, p.y);
    });
    ctx.closePath();
    ctx.strokeStyle = "#e2e8f0";
    ctx.lineWidth = ring === 100 ? 1.4 : 0.9;
    ctx.stroke();
  });

  // Axes & labels
  ctx.font = "600 12px Helvetica, Arial, sans-serif";
  ctx.fillStyle = "#334155";
  ctx.textBaseline = "middle";
  WEIGHT_KEYS.forEach((k, i) => {
    const o = ptFor(i, 100);
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(o.x, o.y);
    ctx.strokeStyle = "#cbd5e1";
    ctx.lineWidth = 1;
    ctx.stroke();

    const lbl = ptFor(i, 118, false);
    ctx.textAlign = Math.abs(lbl.x - cx) < 16 ? "center" : lbl.x > cx ? "left" : "right";
    ctx.fillText(k === "servicios" ? "Servicios" : WEIGHT_LABELS[k], lbl.x, lbl.y);
  });

  // Polygons
  series.forEach((s, idx) => {
    ctx.beginPath();
    WEIGHT_KEYS.forEach((k, i) => {
      const p = ptFor(i, s.scores[k]);
      if (i === 0) ctx.moveTo(p.x, p.y);
      else ctx.lineTo(p.x, p.y);
    });
    ctx.closePath();
    ctx.fillStyle = SERIES_RGBA[idx % SERIES_RGBA.length];
    ctx.fill();
    ctx.strokeStyle = SERIES_HEX[idx % SERIES_HEX.length];
    ctx.lineWidth = 2.4;
    ctx.stroke();

    WEIGHT_KEYS.forEach((k, i) => {
      const p = ptFor(i, s.scores[k]);
      ctx.beginPath();
      ctx.arc(p.x, p.y, 4, 0, Math.PI * 2);
      ctx.fillStyle = SERIES_HEX[idx % SERIES_HEX.length];
      ctx.fill();
      ctx.strokeStyle = "#ffffff";
      ctx.lineWidth = 1.4;
      ctx.stroke();
    });
  });

  // Legend at bottom
  const legendY = 348;
  const itemW = w / Math.max(1, series.length);
  ctx.font = "600 11px Helvetica, Arial, sans-serif";
  series.forEach((s, idx) => {
    const lx = itemW * idx + itemW / 2;
    const shortName = s.label.length > 26 ? s.label.slice(0, 24) + "…" : s.label;
    const tw = ctx.measureText(shortName).width;
    const startX = lx - (tw + 16) / 2;
    ctx.fillStyle = SERIES_HEX[idx % SERIES_HEX.length];
    ctx.beginPath();
    ctx.arc(startX + 5, legendY, 5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#0f172a";
    ctx.textAlign = "left";
    ctx.fillText(shortName, startX + 14, legendY);
  });

  return canvas.toDataURL("image/png");
}

function formatPriceCell(item: CompareItem, ev: EvaluatedZone | PropertyEvaluation, prefs: SearchPreferences): string {
  const op = item.kind === "property" ? item.property.operacion : prefs.operacion;
  const tip = item.kind === "property" ? item.property.tipologia : prefs.tipologia;
  const m2 = item.kind === "property" ? item.property.superficieM2 : prefs.superficieM2;
  const total =
    op === "arriendo" ? `${formatCLP(ev.precioTotalEstimado)}/mes` : formatUF(ev.precioTotalEstimado, 0);
  const unit = op === "arriendo" ? `${formatCLP(ev.precioM2)}/m²` : `${formatUF(ev.precioM2, 1)}/m²`;
  const tag = item.kind === "property" ? "Real" : "Ref. (Pieza A)";
  if (item.kind !== "comuna") {
    const h = item.kind === "property" ? item.hex : item.props;
    const f = tip === "depto" ? h.factor_micro_precio_depto : h.factor_micro_precio_casa;
    return `${total}\n${unit} (${m2} m² · ${tag})\nSII 2026: ${h.sii_ah_codigo} · Suelo ${h.sii_vut_uf_m2.toFixed(1).replace(".", ",")} UF/m² · Cat. ${h.sii_cat_constructiva} · ×${f.toFixed(2).replace(".", ",")}`;
  }
  return `${total}\n${unit} (${m2} m² · ${tag})`;
}

export async function generateComparisonPdf(params: {
  items: Array<{ item: CompareItem; evaluated: EvaluatedZone | PropertyEvaluation }>;
  prefs: SearchPreferences;
  metadata: DatasetMetadata;
}): Promise<{ filename: string; pageCount: number }> {
  const { items, prefs, metadata } = params;
  const [{ jsPDF }, autoTableMod] = await Promise.all([
    import("jspdf"),
    import("jspdf-autotable"),
  ]);
  const autoTable = autoTableMod.default;

  const doc = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
  const pageW = doc.internal.pageSize.getWidth();
  const today = new Date();
  const dateIso = today.toISOString().slice(0, 10);
  const dateNice = today.toLocaleDateString("es-CL", {
    year: "numeric",
    month: "long",
    day: "numeric",
  });

  // Header banner
  doc.setFillColor(5, 150, 105);
  doc.rect(0, 0, pageW, 24, "F");
  doc.setTextColor(255, 255, 255);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(15);
  doc.text("Hogar Santiago — Informe Comparativo Territorial", 14, 11);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(9.5);
  doc.text(`Gran Santiago · Generado el ${dateNice}`, 14, 18);

  // Preferences summary
  const norm = getNormalizedWeights(prefs.pesos);
  const budgetStr =
    prefs.operacion === "arriendo"
      ? `${formatCLP(prefs.presupuestoMax)}/mes`
      : formatUF(prefs.presupuestoMax, 0);
  const sorted = [...items].sort((a, b) => b.evaluated.scoreTotal - a.evaluated.scoreTotal);
  const winner = sorted[0];

  doc.setTextColor(15, 23, 42);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(11);
  doc.text("1. Perfil de búsqueda y recomendación", 14, 33);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(9);
  doc.setTextColor(51, 65, 85);
  doc.text(
    `Operación: ${prefs.operacion === "arriendo" ? "Arriendo" : "Compra"} · Tipología: ${
      prefs.tipologia === "depto" ? "Departamento" : "Casa"
    } · Presupuesto máx.: ${budgetStr} · Superficie: ${prefs.superficieM2} m²`,
    14,
    39
  );
  const weightsLine = WEIGHT_KEYS.map(
    (k) => `${WEIGHT_LABELS[k]} ${Math.round(norm[k] * 100)}%`
  ).join(" | ");
  doc.setFontSize(8.2);
  doc.text(`Pesos aplicados: ${weightsLine}`, 14, 44);

  // Winner box
  doc.setFillColor(236, 253, 245);
  doc.setDrawColor(16, 185, 129);
  doc.roundedRect(14, 48, pageW - 28, 12, 2, 2, "FD");
  doc.setTextColor(6, 95, 70);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(9.5);
  doc.text(
    `Opción #1 según tus preferencias: ${getCompareItemTitle(winner.item)}  (${winner.evaluated.scoreTotal.toFixed(1)} / 100)`,
    18,
    55.5
  );

  // Radar Chart
  doc.setTextColor(15, 23, 42);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(11);
  doc.text("2. Comparación visual (6 dimensiones)", 14, 68);

  const radarDataUrl = drawRadarCanvasDataUrl(
    items.map(({ item, evaluated }) => {
      const env = item.kind === "property" ? item.hex : item.props;
      return {
        label: getCompareItemTitle(item),
        scores: {
          precio: evaluated.scorePrecio,
          seguridad: env.score_seguridad,
          transporte: env.score_transporte,
          educacion: env.score_educacion,
          salud: env.score_salud,
          servicios: env.score_servicios,
        },
      };
    })
  );
  if (radarDataUrl) {
    doc.addImage(radarDataUrl, "PNG", (pageW - 118) / 2, 70, 118, 80);
  }

  // Comparison Table
  doc.setTextColor(15, 23, 42);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(11);
  doc.text("3. Tabla comparativa detallada", 14, 158);

  const head = [["Indicador", ...items.map(({ item }) => getCompareItemTitle(item))]];
  const body = [
    ["Tipo / Escala", ...items.map(({ item }) => getCompareItemSubtitle(item))],
    ["Puntaje Total (0–100)", ...items.map(({ evaluated }) => `${evaluated.scoreTotal.toFixed(1)} / 100`)],
    ["Precio", ...items.map(({ item, evaluated }) => formatPriceCell(item, evaluated, prefs))],
    [
      "vs. Presupuesto",
      ...items.map(({ evaluated }) => {
        const d = Math.round(evaluated.diffPresupuestoPct);
        return d <= 0 ? `${Math.abs(d)}% bajo` : `+${d}% sobre`;
      }),
    ],
    [
      "vs. Referencia del sector",
      ...items.map(({ item, evaluated }) => {
        if (item.kind !== "property" || !isPropertyEval(evaluated)) return "— (es ref. sector)";
        const d = Math.round(evaluated.diffVsSectorPct);
        return d <= 0 ? `${d}% vs sector` : `+${d}% vs sector`;
      }),
    ],
    [
      "Seguridad (ENUSC + CEAD + STOP)",
      ...items.map(({ item }) => {
        const e = item.kind === "property" ? item.hex : item.props;
        if (item.kind === "comuna") {
          return `${e.score_seguridad.toFixed(1)}/100 (Micro STOP: ${item.props.seguridad_micro_min.toFixed(0)}–${item.props.seguridad_micro_max.toFixed(0)})\nENUSC: ${e.enusc_vhdv_pct.toFixed(2)}% | Homic: ${e.homicidios_tasa_100k.toFixed(1)} | Les.G: ${e.lesiones_graves_tasa_100k.toFixed(1)}`;
        }
        const h = item.kind === "property" ? item.hex : item.props;
        const dSign = h.delta_seguridad_stop >= 0 ? "+" : "";
        return `${e.score_seguridad.toFixed(1)}/100 (${dSign}${h.delta_seguridad_stop.toFixed(1)} vs. comuna)\nSTOP 12m: RV ${h.stop_robos_violencia_12m} · Les ${h.stop_lesiones_12m} · RF ${h.stop_robos_fuerza_12m}\n${h.cuadrante_nombre} · ${h.comisaria_nombre}\nENUSC: ${e.enusc_vhdv_pct.toFixed(2)}% | Homic: ${e.homicidios_tasa_100k.toFixed(1)}`;
      }),
    ],
    [
      "Transporte (Metro + Comb.)",
      ...items.map(({ item }) => {
        if (item.kind === "comuna") {
          const c = item.props;
          return `${c.score_transporte.toFixed(1)}/100\n${c.estaciones_metro_total} est. · mediana ${formatMeters(c.metro_dist_mediana_m)}`;
        }
        const h = item.kind === "property" ? item.hex : item.props;
        return `${h.score_transporte.toFixed(1)}/100\nMetro: ${h.metro_cercano} (${formatMeters(h.metro_dist_m)})\nComb.: ${h.metro_comb_cercano} (${formatMeters(h.metro_comb_dist_m)})\nParaderos 500 m: ${h.paraderos_500m}`;
      }),
    ],
    [
      "Educación (Calidad + Jardines)",
      ...items.map(({ item }) => {
        if (item.kind === "comuna") {
          const c = item.props;
          const paes = c.colegios_paes_prom !== null ? `PAES ${Math.round(c.colegios_paes_prom)} | ` : "";
          return `${c.score_educacion.toFixed(1)}/100 (Cal ${c.score_calidad_colegios.toFixed(0)} · Col ${c.score_colegios.toFixed(0)} · Jard ${c.score_parvularia.toFixed(0)})\n${paes}${c.colegios_alto_total} altos · ${c.colegios_excelencia_total} exc. SNED\n${c.jardines_total} jardines (${c.salas_cuna_total} SC)`;
        }
        const h = item.kind === "property" ? item.hex : item.props;
        const paes = h.colegios_paes_prom !== null ? `PAES ${Math.round(h.colegios_paes_prom)} | ` : "";
        return `${h.score_educacion.toFixed(1)}/100 (Cal ${h.score_calidad_colegios.toFixed(0)} · Col ${h.score_colegios.toFixed(0)} · Jard ${h.score_parvularia.toFixed(0)})\n${paes}${h.colegios_alto_2km} altos · ${h.colegios_excelencia_2km} exc. (2 km)\nMejor: ${h.mejor_colegio_cercano} (${formatMeters(h.mejor_colegio_dist_m)})\n${h.jardines_1km} jardines (${h.salas_cuna_1km} SC)`;
      }),
    ],
    [
      "Salud (DEIS / MINSAL)",
      ...items.map(({ item }) => {
        if (item.kind === "comuna") {
          return `${item.props.score_salud.toFixed(1)}/100\n${item.props.salud_total} centros vigentes`;
        }
        const h = item.kind === "property" ? item.hex : item.props;
        return `${h.score_salud.toFixed(1)}/100\n${h.salud_cercano} (${formatMeters(h.salud_dist_m)})\nUrgencias 2 km: ${h.urgencia_2km}`;
      }),
    ],
    [
      "Servicios y parques (OSM)",
      ...items.map(({ item }) => {
        if (item.kind === "comuna") {
          const c = item.props;
          return `${c.score_servicios.toFixed(1)}/100\nSuper: ${c.supermercados_total} · Farma: ${c.farmacias_total} · Parq: ${c.parques_total}`;
        }
        const h = item.kind === "property" ? item.hex : item.props;
        return `${h.score_servicios.toFixed(1)}/100 (1 km)\nSuper: ${h.supermercados_1km} · Farma: ${h.farmacias_1km} · Parq: ${h.parques_1km}`;
      }),
    ],
  ];

  autoTable(doc, {
    startY: 162,
    head,
    body,
    theme: "grid",
    styles: {
      fontSize: 7.4,
      cellPadding: 2.2,
      textColor: [15, 23, 42],
      valign: "top",
    },
    headStyles: {
      fillColor: [15, 23, 42],
      textColor: [255, 255, 255],
      fontStyle: "bold",
    },
    columnStyles: {
      0: { fontStyle: "bold", fillColor: [248, 250, 252], cellWidth: 36 },
    },
    margin: { left: 14, right: 14 },
  });

  // Pros & Contras on page 2 (or below if room)
  doc.addPage();
  doc.setFillColor(15, 23, 42);
  doc.rect(0, 0, pageW, 16, "F");
  doc.setTextColor(255, 255, 255);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(11);
  doc.text("4. Pros, contras automáticos y transparencia de fuentes", 14, 10.5);

  let cursorY = 26;
  items.forEach(({ item, evaluated }, idx) => {
    const pc = buildProsAndCons(item, evaluated, prefs);
    doc.setTextColor(15, 23, 42);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(10.5);
    doc.text(`${idx + 1}. ${getCompareItemTitle(item)} — ${evaluated.scoreTotal.toFixed(1)}/100`, 14, cursorY);
    cursorY += 5;

    doc.setFontSize(8.8);
    doc.setTextColor(6, 95, 70);
    doc.setFont("helvetica", "bold");
    doc.text("Pros:", 16, cursorY);
    doc.setFont("helvetica", "normal");
    cursorY += 4.5;
    pc.pros.forEach((p) => {
      const lines = doc.splitTextToSize(`+ ${p}`, pageW - 36);
      doc.text(lines, 18, cursorY);
      cursorY += lines.length * 4.2;
    });

    cursorY += 1.5;
    doc.setTextColor(159, 18, 57);
    doc.setFont("helvetica", "bold");
    doc.text("Contras / Precauciones:", 16, cursorY);
    doc.setFont("helvetica", "normal");
    cursorY += 4.5;
    pc.contras.forEach((c) => {
      const lines = doc.splitTextToSize(`- ${c}`, pageW - 36);
      doc.text(lines, 18, cursorY);
      cursorY += lines.length * 4.2;
    });

    cursorY += 6;
    doc.setDrawColor(226, 232, 240);
    doc.line(14, cursorY - 2, pageW - 14, cursorY - 2);
    cursorY += 3;
  });

  // Methodology & sources note
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(203, 213, 225);
  const noteY = Math.max(cursorY + 4, 210);
  doc.roundedRect(14, noteY, pageW - 28, 48, 2, 2, "FD");
  doc.setTextColor(15, 23, 42);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(9.5);
  doc.text("Nota metodológica y fuentes de datos", 18, noteY + 7);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(7.8);
  doc.setTextColor(71, 85, 105);
  const notes = [
    `• Seguridad: ancla comunal 65% ENUSC ${metadata.enusc_periodo} SAE (INE) + 35% gravedad CEAD ${metadata.cead_periodo}. A escala micro, modulación intra-comunal ±15 pts según Carabineros S.T.O.P. (${metadata.stop_periodo}: robos c/violencia, lesiones y robos c/fuerza; hurtos solo referencia) y asignación de Cuadrante/Comisaría (IDE Chile).`,
    "• Transporte: OpenStreetMap — 45% distancia al Metro más cercano, 25% distancia a las 17 estaciones de combinación, 10% densidad en 1 km (doble peso a combinación) y 20% paraderos Red en 500 m.",
    `• Educación: 80% colegios (80% calidad académica PAES ${metadata.paes_periodo} + SNED/SIMCE ${metadata.sned_periodo} sobre ${metadata.counts.colegios_evaluados} colegios K-12 evaluados, 20% acceso/diversidad en 2 km) + 20% jardines infantiles y salas cuna (${metadata.counts.jardines_infantiles} jardines, ${metadata.counts.salas_cuna} con sala cuna).`,
    "• Salud: DEIS / MINSAL (839 recintos vigentes). Servicios y parques: OpenStreetMap (supermercados, farmacias y parques).",
    `• Precios: Ancla comunal referencial 2025-2026 (Pieza A, UF ref. $${metadata.precios_referencia.uf_clp_referencia.toLocaleString("es-CL")}) calibrada a escala micro de forma diferenciada para Depto y Casa con Áreas Homogéneas del SII (${metadata.sii_periodo ?? "Reavalúo No Agrícola 2026"}: valor suelo VUT, categoría constructiva y densificación; IDW en zonas no residenciales). Las opciones 'Mi Propiedad (Pieza B)' reflejan precios reales ingresados manualmente.`,
  ];
  let ny = noteY + 13;
  notes.forEach((line) => {
    const split = doc.splitTextToSize(line, pageW - 38);
    doc.text(split, 18, ny);
    ny += split.length * 3.8 + 1.4;
  });

  const filename = `informe-hogar-santiago-${dateIso}.pdf`;
  doc.save(filename);
  return { filename, pageCount: doc.getNumberOfPages() };
}
