import type { RowInput } from "jspdf-autotable";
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

function pdfSafe(text: string): string {
  return text
    .replaceAll("≈", "~")
    .replaceAll("≥", ">=")
    .replaceAll("≤", "<=")
    .replaceAll("↔", " a ")
    .replaceAll("Δ", "Delta ")
    .replaceAll("–", "-")
    .replaceAll("—", "-")
    .replaceAll("…", "...");
}

function drawRadarCanvasDataUrl(
  series: Array<{ label: string; scores: Record<WeightKey, number> }>
): string | null {
  if (typeof document === "undefined") return null;
  const w = 600;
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
  const cy = 172;
  const radius = 112;

  const angleFor = (i: number) => -Math.PI / 2 + (i * 2 * Math.PI) / WEIGHT_KEYS.length;
  const ptFor = (i: number, v: number, clamp = true) => {
    const val = clamp ? Math.max(0, Math.min(100, v)) : v;
    const r = (val / 100) * radius;
    const a = angleFor(i);
    return { x: cx + r * Math.cos(a), y: cy + r * Math.sin(a) };
  };

  [25, 50, 75, 100].forEach((ring) => {
    ctx.beginPath();
    WEIGHT_KEYS.forEach((_, i) => {
      const p = ptFor(i, ring);
      if (i === 0) ctx.moveTo(p.x, p.y);
      else ctx.lineTo(p.x, p.y);
    });
    ctx.closePath();
    ctx.strokeStyle = "#e2e8f0";
    ctx.lineWidth = ring === 100 ? 1.5 : 0.9;
    ctx.stroke();

    const lblPt = ptFor(0, ring);
    ctx.font = "500 9px Helvetica, Arial, sans-serif";
    ctx.fillStyle = "#94a3b8";
    ctx.textAlign = "center";
    ctx.textBaseline = "bottom";
    ctx.fillText(String(ring), lblPt.x + 12, lblPt.y - 1);
  });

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
    ctx.lineWidth = 2.5;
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

  const legendY = 348;
  const itemW = w / Math.max(1, series.length);
  ctx.font = "600 11px Helvetica, Arial, sans-serif";
  series.forEach((s, idx) => {
    const lx = itemW * idx + itemW / 2;
    const shortName = s.label.length > 28 ? s.label.slice(0, 26) + "..." : s.label;
    const tw = ctx.measureText(shortName).width;
    const startX = lx - (tw + 16) / 2;
    ctx.fillStyle = SERIES_HEX[idx % SERIES_HEX.length];
    ctx.beginPath();
    ctx.arc(startX + 5, legendY, 5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#0f172a";
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.fillText(shortName, startX + 14, legendY);
  });

  return canvas.toDataURL("image/png");
}

function getLastAutoTableY(doc: unknown, fallback: number): number {
  const maybe = doc as { lastAutoTable?: { finalY?: number } };
  return typeof maybe.lastAutoTable?.finalY === "number" ? maybe.lastAutoTable.finalY : fallback;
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
  const pageH = doc.internal.pageSize.getHeight();
  const marginX = 13;
  const contentW = pageW - marginX * 2;
  const ufClpRef = metadata.precios_referencia.uf_clp_referencia;
  const siiPeriodo = metadata.sii_periodo ?? "Reavalúo No Agrícola 2026";

  const today = new Date();
  const dateIso = today.toISOString().slice(0, 10);
  const dateNice = today.toLocaleDateString("es-CL", {
    year: "numeric",
    month: "long",
    day: "numeric",
  });

  const norm = getNormalizedWeights(prefs.pesos);
  const budgetStr =
    prefs.operacion === "arriendo"
      ? `${formatCLP(prefs.presupuestoMax)}/mes`
      : formatUF(prefs.presupuestoMax, 0);
  const sorted = [...items].sort((a, b) => b.evaluated.scoreTotal - a.evaluated.scoreTotal);
  const winner = sorted[0];

  // =========================================================================
  // PÁGINA 1 — Portada Ejecutiva, Radar y Desglose Ponderado (6 dimensiones)
  // =========================================================================
  doc.setFillColor(15, 23, 42);
  doc.rect(0, 0, pageW, 29, "F");
  doc.setFillColor(5, 150, 105);
  doc.rect(0, 29, pageW, 2.2, "F");

  doc.setTextColor(255, 255, 255);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(16);
  doc.text(pdfSafe("Hogar Santiago - Informe Comparativo Territorial"), marginX, 12.5);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(9);
  doc.setTextColor(203, 213, 225);
  doc.text(
    pdfSafe(`Gran Santiago · ${items.length} ${items.length === 1 ? "opción" : "opciones"} comparadas · Generado el ${dateNice}`),
    marginX,
    19.5
  );
  doc.setFontSize(7.6);
  doc.setTextColor(148, 163, 184);
  doc.text(
    pdfSafe(
      `Fuentes: ENUSC ${metadata.enusc_periodo} · CEAD ${metadata.cead_periodo} · STOP (${metadata.stop_periodo}) · PAES ${metadata.paes_periodo} · SNED ${metadata.sned_periodo} · SII ${siiPeriodo}`
    ),
    marginX,
    25
  );

  // Sección 1: Perfil de búsqueda + opción recomendada
  doc.setTextColor(15, 23, 42);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(11);
  doc.text("1. Perfil de búsqueda y recomendación", marginX, 39);

  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(226, 232, 240);
  doc.roundedRect(marginX, 42, contentW, 18, 2, 2, "FD");
  doc.setFont("helvetica", "bold");
  doc.setFontSize(8.5);
  doc.setTextColor(30, 41, 59);
  doc.text(
    pdfSafe(
      `Operación: ${prefs.operacion === "arriendo" ? "Arriendo" : "Compra"}   |   Tipología: ${
        prefs.tipologia === "depto" ? "Departamento" : "Casa"
      }   |   Presupuesto máx.: ${budgetStr}   |   Superficie deseada: ${prefs.superficieM2} m²`
    ),
    marginX + 4,
    48.5
  );
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8);
  doc.setTextColor(71, 85, 105);
  const weightsLine = WEIGHT_KEYS.map(
    (k) => `${WEIGHT_LABELS[k]} ${Math.round(norm[k] * 100)}%`
  ).join("  ·  ");
  doc.text(pdfSafe(`Pesos aplicados: ${weightsLine}`), marginX + 4, 55);

  // Winner card
  doc.setFillColor(236, 253, 245);
  doc.setDrawColor(16, 185, 129);
  doc.roundedRect(marginX, 63, contentW, 16, 2, 2, "FD");
  doc.setTextColor(6, 95, 70);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(8);
  doc.text("OPCIÓN #1 SEGÚN TUS PREFERENCIAS", marginX + 4, 68.5);
  doc.setFontSize(10.5);
  doc.setTextColor(6, 78, 59);
  doc.text(pdfSafe(getCompareItemTitle(winner.item)), marginX + 4, 74.8);
  doc.setFontSize(7.6);
  doc.setFont("helvetica", "normal");
  doc.setTextColor(4, 120, 87);
  const winSub = pdfSafe(getCompareItemSubtitle(winner.item));
  const titleW = doc.getTextWidth(winSub);
  if (titleW < 105) {
    doc.text(winSub, pageW - marginX - 34 - titleW, 74.5);
  }
  doc.setFillColor(5, 150, 105);
  doc.roundedRect(pageW - marginX - 30, 66.2, 26, 9.6, 1.8, 1.8, "F");
  doc.setTextColor(255, 255, 255);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(10);
  doc.text(`${winner.evaluated.scoreTotal.toFixed(1)}/100`, pageW - marginX - 17, 72.4, {
    align: "center",
  });

  // Sección 2: Radar Chart
  doc.setTextColor(15, 23, 42);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(11);
  doc.text("2. Perfil visual comparado (6 dimensiones)", marginX, 88);

  const radarDataUrl = drawRadarCanvasDataUrl(
    items.map(({ item, evaluated }) => {
      return {
        label: pdfSafe(getCompareItemTitle(item)),
        scores: {
          precio: evaluated.scorePrecio,
          seguridad: evaluated.metricMap.score_seguridad,
          transporte: evaluated.metricMap.score_transporte,
          educacion: evaluated.metricMap.score_educacion,
          salud: evaluated.metricMap.score_salud,
          servicios: evaluated.metricMap.score_servicios,
        },
      };
    })
  );
  if (radarDataUrl) {
    doc.addImage(radarDataUrl, "PNG", (pageW - 140) / 2, 91, 140, 88.6);
  }

  // Sección 2b: Tabla de desglose ponderado en Página 1
  doc.setTextColor(15, 23, 42);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(10.5);
  doc.text("Desglose ponderado (0-100) y aporte al total", marginX, 189);

  const weightBestFlags: boolean[][] = [];
  const weightRows: RowInput[] = WEIGHT_KEYS.map((key) => {
    const pctW = Math.round(norm[key] * 100);
    const vals = items.map(({ evaluated }) => {
      const scoreMap = {
        precio: evaluated.scorePrecio,
        seguridad: evaluated.metricMap.score_seguridad,
        transporte: evaluated.metricMap.score_transporte,
        educacion: evaluated.metricMap.score_educacion,
        salud: evaluated.metricMap.score_salud,
        servicios: evaluated.metricMap.score_servicios,
      };
      return scoreMap[key];
    });
    const maxV = Math.max(...vals);
    weightBestFlags.push(vals.map((v) => items.length > 1 && v === maxV));
    return [
      pdfSafe(`${WEIGHT_LABELS[key]} (${pctW}%)`),
      ...vals.map((v) => `${v.toFixed(1)}/100  (+${(v * norm[key]).toFixed(1)} pts)`),
    ];
  });
  const totalVals = items.map(({ evaluated }) => evaluated.scoreTotal);
  const maxTotal = Math.max(...totalVals);
  weightBestFlags.push(totalVals.map((v) => items.length > 1 && v === maxTotal));
  weightRows.push([
    "PUNTAJE TOTAL",
    ...totalVals.map((v) => `${v.toFixed(1)} / 100`),
  ]);

  autoTable(doc, {
    startY: 192.5,
    head: [["Dimensión (Peso)", ...items.map(({ item }) => pdfSafe(getCompareItemTitle(item)))]],
    body: weightRows,
    theme: "grid",
    styles: {
      fontSize: 8,
      cellPadding: 2.5,
      textColor: [15, 23, 42],
      valign: "middle",
    },
    headStyles: {
      fillColor: [15, 23, 42],
      textColor: [255, 255, 255],
      fontStyle: "bold",
    },
    columnStyles: {
      0: { fontStyle: "bold", fillColor: [248, 250, 252], cellWidth: 44 },
    },
    didParseCell(data) {
      if (data.section === "body") {
        const isTotalRow = data.row.index === weightRows.length - 1;
        if (isTotalRow) {
          data.cell.styles.fontStyle = "bold";
          data.cell.styles.fillColor = [241, 245, 249];
        }
        if (data.column.index > 0) {
          const isBest = weightBestFlags[data.row.index]?.[data.column.index - 1];
          if (isBest) {
            data.cell.styles.fillColor = [236, 253, 245];
            data.cell.styles.textColor = [6, 95, 70];
            data.cell.styles.fontStyle = "bold";
          }
        }
      }
    },
    margin: { left: marginX, right: marginX, bottom: 16 },
  });

  // =========================================================================
  // PÁGINA 2+ — Matriz comparativa completa (espejo de la ficha derecha)
  // =========================================================================
  doc.addPage();
  doc.setTextColor(15, 23, 42);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(11.5);
  doc.text("3. Matriz comparativa detallada", marginX, 17);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8);
  doc.setTextColor(100, 116, 139);
  doc.text(
    "Incluye todos los indicadores y respaldos de la ficha derecha por cada caso.",
    marginX,
    21.8
  );

  const colSpanAll = items.length + 1;
  const groupRow = (label: string): RowInput => [
    {
      content: pdfSafe(label),
      colSpan: colSpanAll,
      styles: {
        fillColor: [226, 232, 240],
        textColor: [15, 23, 42],
        fontStyle: "bold",
        fontSize: 7.5,
        cellPadding: { top: 2, right: 2.5, bottom: 2, left: 2.5 },
      },
    },
  ];

  const hasAnyProperty = items.some(({ item }) => item.kind === "property");
  const matrixRows: RowInput[] = [
    groupRow("A. RESUMEN, PRECIO Y CALIBRACIÓN SII 2026"),
    ["Tipo / Escala", ...items.map(({ item }) => pdfSafe(getCompareItemSubtitle(item)))],
    [
      "Puntaje Total",
      ...items.map(({ evaluated }) => `${evaluated.scoreTotal.toFixed(1)} / 100`),
    ],
    [
      "Precio total y equivalente",
      ...items.map(({ item, evaluated }) => {
        const op = item.kind === "property" ? item.property.operacion : prefs.operacion;
        const tip = item.kind === "property" ? item.property.tipologia : prefs.tipologia;
        const m2 = item.kind === "property" ? item.property.superficieM2 : prefs.superficieM2;
        const isArr = op === "arriendo";
        const tot = isArr
          ? `${formatCLP(evaluated.precioTotalEstimado)}/mes`
          : formatUF(evaluated.precioTotalEstimado, 0);
        const alt = isArr
          ? `~ ${formatUF(evaluated.precioTotalEstimado / ufClpRef, 1)}/mes`
          : `~ ${formatCLP(evaluated.precioTotalEstimado * ufClpRef)}`;
        const tag = item.kind === "property" ? "Real (Pieza B)" : "Ref. (Pieza A)";
        return pdfSafe(`${tot} (${alt})\n${tip === "depto" ? "Depto" : "Casa"} · ${m2} m² · ${tag}`);
      }),
    ],
    [
      "Unitario, presupuesto y sector",
      ...items.map(({ item, evaluated }) => {
        const op = item.kind === "property" ? item.property.operacion : prefs.operacion;
        const unit =
          op === "arriendo"
            ? `${formatCLP(evaluated.precioM2)}/m²`
            : `${formatUF(evaluated.precioM2, 1)}/m²`;
        const db = Math.round(evaluated.diffPresupuestoPct);
        const budLine = db <= 0 ? `${Math.abs(db)}% bajo presup.` : `+${db}% sobre presup.`;
        if (item.kind === "property" && isPropertyEval(evaluated)) {
          const ds = Math.round(evaluated.diffVsSectorPct);
          const refU =
            op === "arriendo"
              ? `${formatCLP(evaluated.sectorRefM2)}/m²`
              : `${formatUF(evaluated.sectorRefM2, 1)}/m²`;
          return pdfSafe(
            `Unit.: ${unit}\nPresup.: ${budLine}\nSector: ${ds <= 0 ? `${ds}%` : `+${ds}%`} vs ${refU}`
          );
        }
        return pdfSafe(`Unit.: ${unit}\nPresup.: ${budLine}\nSector: referencia de zona`);
      }),
    ],
    [
      pdfSafe(`Calibración SII (${siiPeriodo})`),
      ...items.map(({ item }) => {
        if (item.kind === "comuna") {
          const c = item.props;
          const vut =
            c.sii_vut_mediana_uf_m2 !== undefined
              ? `${c.sii_vut_mediana_uf_m2.toFixed(1).replace(".", ",")} UF/m²`
              : "-";
          return pdfSafe(`Suelo mediano: ${vut}\n${c.sii_ah_count ?? 0} áreas homogéneas`);
        }
        const h = item.kind === "property" ? item.hex : item.props;
        const orig =
          h.sii_ah_origen === "directo"
            ? "directo"
            : h.sii_ah_origen === "comercial_acotado"
            ? "comercial acotado"
            : "entorno cercano";
        return pdfSafe(
          `AH ${h.sii_ah_codigo} (${orig})\nVUT suelo: ${h.sii_vut_uf_m2.toFixed(1).replace(".", ",")} UF/m² (${formatCLP(h.sii_vut_clp_m2)}/m²)\nCat.: ${h.sii_cat_constructiva} · Dens.: ${h.sii_densidad}\nFactor Depto x${h.factor_micro_precio_depto.toFixed(2).replace(".", ",")} · Casa x${h.factor_micro_precio_casa.toFixed(2).replace(".", ",")}`
        );
      }),
    ],
  ];

  if (hasAnyProperty) {
    matrixRows.push([
      "Ficha de propiedad (Pieza B)",
      ...items.map(({ item }) => {
        if (item.kind !== "property") return "- (zona de referencia)";
        const up = item.property;
        const lines = [
          `${up.dormitorios ?? "-"} dorm. · ${up.banos ?? "-"} baños · ${up.direccion}`,
        ];
        if (up.notas) lines.push(`Notas: ${up.notas}`);
        if (up.urlReferencia) lines.push(`Link: ${up.urlReferencia}`);
        return pdfSafe(lines.join("\n"));
      }),
    ]);
  }

  matrixRows.push(
    groupRow("B. SEGURIDAD (ENUSC + CEAD + CARABINEROS STOP + PLAN CUADRANTE)"),
    [
      "Puntaje y ancla comunal",
      ...items.map(({ item }) => {
        const e = item.kind === "property" ? item.hex : item.props;
        if (item.kind === "comuna") {
          return pdfSafe(
            `${e.score_seguridad.toFixed(1)}/100\nRango micro STOP: ${item.props.seguridad_micro_min.toFixed(0)}-${item.props.seguridad_micro_max.toFixed(0)}/100`
          );
        }
        const h = item.kind === "property" ? item.hex : item.props;
        const sign = h.delta_seguridad_stop >= 0 ? "+" : "";
        return pdfSafe(
          `${e.score_seguridad.toFixed(1)}/100\n${h.stop_nivel_relativo} (${sign}${h.delta_seguridad_stop.toFixed(1)} vs ${h.score_seguridad_comuna.toFixed(0)} comunal)`
        );
      }),
    ],
    [
      pdfSafe(`ENUSC ${metadata.enusc_periodo} y CEAD ${metadata.cead_periodo}`),
      ...items.map(({ item }) => {
        const e = item.kind === "property" ? item.hex : item.props;
        const portTxt = e.portonazos_tasa_100k !== undefined ? e.portonazos_tasa_100k.toFixed(1) : "-";
        const vivTxt = e.robo_vivienda_tasa_100k !== undefined ? e.robo_vivienda_tasa_100k.toFixed(1) : "-";
        return pdfSafe(
          `Hog. victimizados: ${e.enusc_vhdv_pct.toFixed(2).replace(".", ",")}% (${e.score_enusc.toFixed(0)} pts)\nHomic.: ${e.homicidios_tasa_100k.toFixed(1)} · Les.G.: ${e.lesiones_graves_tasa_100k.toFixed(1)} /100k\nPortonazos: ${portTxt} · Robo viv.: ${vivTxt} /100k`
        );
      }),
    ],
    [
      "STOP 12m y Plan Cuadrante",
      ...items.map(({ item }) => {
        if (item.kind === "comuna") {
          const c = item.props;
          return pdfSafe(
            `Totales comunales STOP:\nRV ${c.stop_robos_violencia_12m.toLocaleString("es-CL")} · Les ${c.stop_lesiones_12m.toLocaleString("es-CL")}\nRF ${c.stop_robos_fuerza_12m.toLocaleString("es-CL")} · Hurtos ${c.stop_hurtos_12m.toLocaleString("es-CL")}`
          );
        }
        const h = item.kind === "property" ? item.hex : item.props;
        return pdfSafe(
          `RV ${h.stop_robos_violencia_12m} · Les ${h.stop_lesiones_12m} · RF ${h.stop_robos_fuerza_12m}\nHurtos ref.: ${h.stop_hurtos_12m}\n${h.cuadrante_nombre} · ${h.comisaria_nombre}`
        );
      }),
    ],

    groupRow("C. EDUCACIÓN (PAES + SNED + COLEGIOS K-12 + JARDINES / SALAS CUNA)"),
    [
      "Puntaje y sub-puntajes",
      ...items.map(({ item }) => {
        const e = item.kind === "property" ? item.hex : item.props;
        return pdfSafe(
          `${e.score_educacion.toFixed(1)}/100\nColegios (80%): ${e.score_colegios.toFixed(0)} · Calidad: ${e.score_calidad_colegios.toFixed(0)}\nAcceso (20%): ${e.score_acceso_colegios.toFixed(0)} · Jard./SC (20%): ${e.score_parvularia.toFixed(0)}`
        );
      }),
    ],
    [
      pdfSafe(`PAES ${metadata.paes_periodo} / SNED ${metadata.sned_periodo}`),
      ...items.map(({ item }) => {
        const e = item.kind === "property" ? item.hex : item.props;
        const paes = e.colegios_paes_prom !== null ? `${Math.round(e.colegios_paes_prom)} pts` : "-";
        const sned =
          e.colegios_sned_prom !== null
            ? e.colegios_sned_prom.toFixed(1).replace(".", ",")
            : "-";
        if (item.kind === "comuna") {
          return pdfSafe(
            `PAES prom.: ${paes} · SNED prom.: ${sned}\nAltos (>=68): ${item.props.colegios_alto_total} · Exc. SNED: ${item.props.colegios_excelencia_total}`
          );
        }
        const h = item.kind === "property" ? item.hex : item.props;
        return pdfSafe(
          `PAES prom.: ${paes} · SNED prom.: ${sned}\nAltos (2 km): ${h.colegios_alto_2km} · Exc. SNED: ${h.colegios_excelencia_2km}`
        );
      }),
    ],
    [
      "Colegios cercanos",
      ...items.map(({ item }) => {
        if (item.kind === "comuna") {
          const c = item.props;
          return pdfSafe(
            `${c.colegios_regulares_total} regulares K-12\n${c.colegios_evaluados_total} evaluados de ${c.colegios_total} estab.`
          );
        }
        const h = item.kind === "property" ? item.hex : item.props;
        const mInfo =
          h.mejor_colegio_paes !== null
            ? `PAES ${Math.round(h.mejor_colegio_paes)}`
            : `Cal. ${Math.round(h.mejor_colegio_calidad)}/100`;
        return pdfSafe(
          `Mejor: ${h.mejor_colegio_cercano}\n(${formatMeters(h.mejor_colegio_dist_m)} · ${mInfo})\n${h.colegios_regulares_2km} K-12 en 2 km · ${h.colegios_1km} en 1 km\n(${h.colegios_pagados_1km} pag. / ${h.colegios_subv_1km} subv. / ${h.colegios_mun_1km} mun.)`
        );
      }),
    ],
    [
      "Jardines y Salas Cuna",
      ...items.map(({ item }) => {
        if (item.kind === "comuna") {
          return pdfSafe(
            `${item.props.jardines_total} jardines infantiles\n(${item.props.salas_cuna_total} con sala cuna)`
          );
        }
        const h = item.kind === "property" ? item.hex : item.props;
        return pdfSafe(
          `${h.jardines_1km} en 1 km (${h.salas_cuna_1km} con sala cuna)\nMás cercano: ${h.jardin_cercano}\n(${formatMeters(h.jardin_dist_m)})`
        );
      }),
    ],

    groupRow("D. TRANSPORTE MULTIMODAL, SALUD, SERVICIOS Y AMBIENTE"),
    [
      "Transporte Multimodal",
      ...items.map(({ item, evaluated }) => {
        const commuteTxt = evaluated.commuteResult
          ? `\nViaje punta: ~${Math.round(evaluated.commuteResult.minPunta)} min`
          : "";
        if (item.kind === "comuna") {
          const c = item.props;
          return pdfSafe(
            `${evaluated.metricMap.score_transporte.toFixed(1)}/100${commuteTxt}\n${c.estaciones_metro_total} est. Metro · mediana ${formatMeters(c.metro_dist_mediana_m)}\nAuto punta Centro/Sanh.: ${Math.round(c.auto_min_centro_punta ?? 0)}/${Math.round(c.auto_min_sanhattan_punta ?? 0)} min · Ciclovia ${(c.ciclovia_km_prom ?? 0).toFixed(1)} km`
          );
        }
        const h = item.kind === "property" ? item.hex : item.props;
        return pdfSafe(
          `${evaluated.metricMap.score_transporte.toFixed(1)}/100${commuteTxt}\nMetro: ${h.metro_cercano} (${formatMeters(h.metro_dist_m)})${h.metro_cercano_comb ? " [Comb.]" : ""}\nTren Nos: ${h.tren_cercano ?? "-"} (${formatMeters(h.tren_dist_m ?? 0)}) · Buses Red punta: ${h.buses_punta_1h_500m ?? 0}/h\nAuto punta Centro/Sanh.: ${Math.round(h.auto_min_centro_punta ?? 0)}/${Math.round(h.auto_min_sanhattan_punta ?? 0)} min (+${Math.round(h.auto_taco_extra_pct ?? 0)}% taco)\nCiclovias: ${(h.ciclovia_km_1km ?? 0).toFixed(1)} km (1 km) · Futuro: ${h.futuro_estacion_cercana ?? "-"} (${h.futuro_linea_cercana ?? ""}, ${formatMeters(h.futuro_dist_m ?? 0)})`
        );
      }),
    ],
    [
      "Salud (DEIS / MINSAL)",
      ...items.map(({ item, evaluated }) => {
        if (item.kind === "comuna") {
          return pdfSafe(
            `${evaluated.metricMap.score_salud.toFixed(1)}/100\n${item.props.salud_total} establecimientos vigentes`
          );
        }
        const h = item.kind === "property" ? item.hex : item.props;
        return pdfSafe(
          `${evaluated.metricMap.score_salud.toFixed(1)}/100\nMás cercano: ${h.salud_cercano} (${formatMeters(h.salud_dist_m)})\n${h.salud_1500m} centros en 1,5 km · ${h.urgencia_2km} urg./hosp. en 2 km`
        );
      }),
    ],
    [
      "Servicios, parques y ambiente",
      ...items.map(({ item, evaluated }) => {
        if (item.kind === "comuna") {
          const c = item.props;
          return pdfSafe(
            `${evaluated.metricMap.score_servicios.toFixed(1)}/100\nSuper: ${c.supermercados_total} · Farma: ${c.farmacias_total} · Parques: ${c.parques_total}\nAire MP2,5: ${(c.aire_mp25_anual ?? 0).toFixed(1)} ug/m3 (${c.alerta_aire ?? "-"})`
          );
        }
        const h = item.kind === "property" ? item.hex : item.props;
        return pdfSafe(
          `${evaluated.metricMap.score_servicios.toFixed(1)}/100 (radio 1 km)\nSuper: ${h.supermercados_1km} · Farma: ${h.farmacias_1km} · Parques: ${h.parques_1km} (${(h.parques_ha_1km ?? 0).toFixed(1)} ha, dist. ${formatMeters(h.parque_dist_m ?? 0)})\nBarrio (800 m): ${h.ferias_800m ?? 0} ferias · ${h.comercios_barrio_800m ?? 0} comercios · ${h.deporte_cultura_800m ?? 0} deporte\nRuido: ${h.alerta_ruido ?? "-"} · Aire: ${h.alerta_aire ?? "-"}${h.alerta_falla_san_ramon ? " · Falla San Ramon (<600 m)" : ""}`
        );
      }),
    ]
  );

  autoTable(doc, {
    startY: 25,
    head: [["Indicador", ...items.map(({ item }) => pdfSafe(getCompareItemTitle(item)))]],
    body: matrixRows,
    theme: "grid",
    rowPageBreak: "avoid",
    showHead: "everyPage",
    styles: {
      fontSize: 7.2,
      cellPadding: 2.1,
      textColor: [15, 23, 42],
      valign: "top",
      overflow: "linebreak",
    },
    headStyles: {
      fillColor: [15, 23, 42],
      textColor: [255, 255, 255],
      fontStyle: "bold",
      fontSize: 7.4,
    },
    columnStyles: {
      0: { fontStyle: "bold", fillColor: [248, 250, 252], cellWidth: 35 },
    },
    didParseCell(data) {
      if (data.section === "body" && data.column.index > 0) {
        const raw = Array.isArray(data.row.raw) ? data.row.raw : null;
        if (raw && raw[0] === "Puntaje Total") {
          const val = items[data.column.index - 1]?.evaluated.scoreTotal ?? 0;
          if (items.length > 1 && val === maxTotal) {
            data.cell.styles.fillColor = [236, 253, 245];
            data.cell.styles.textColor = [6, 95, 70];
            data.cell.styles.fontStyle = "bold";
          }
        }
      }
    },
    margin: { top: 18, bottom: 16, left: marginX, right: marginX },
  });

  // =========================================================================
  // SECCIÓN 4 — Pros y Contras automáticos + Nota metodológica (flujo dinámico)
  // =========================================================================
  let cursorY = getLastAutoTableY(doc, 180) + 8;

  const ensureSpace = (neededMm: number) => {
    if (cursorY + neededMm > pageH - 18) {
      doc.addPage();
      cursorY = 18;
    }
  };

  ensureSpace(34);
  doc.setTextColor(15, 23, 42);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(11.5);
  doc.text("4. Pros, contras automáticos y transparencia de fuentes", marginX, cursorY);
  cursorY += 4.5;

  const pcRows: RowInput[] = items.map(({ item, evaluated }, idx) => {
    const pc = buildProsAndCons(item, evaluated, prefs);
    const prosText = pc.pros.map((p) => `+ ${pdfSafe(p)}`).join("\n");
    const consText = pc.contras.map((c) => `- ${pdfSafe(c)}`).join("\n");
    return [
      pdfSafe(`${idx + 1}. ${getCompareItemTitle(item)}\n${evaluated.scoreTotal.toFixed(1)}/100`),
      prosText,
      consText,
    ];
  });

  autoTable(doc, {
    startY: cursorY,
    head: [["Opción", "Pros destacados", "Contras / Precauciones"]],
    body: pcRows,
    theme: "grid",
    rowPageBreak: "avoid",
    styles: {
      fontSize: 7.4,
      cellPadding: 2.6,
      textColor: [15, 23, 42],
      valign: "top",
      overflow: "linebreak",
    },
    headStyles: {
      fillColor: [15, 23, 42],
      textColor: [255, 255, 255],
      fontStyle: "bold",
    },
    columnStyles: {
      0: { fontStyle: "bold", fillColor: [248, 250, 252], cellWidth: 42 },
      1: { textColor: [6, 95, 70] },
      2: { textColor: [159, 18, 57] },
    },
    margin: { top: 18, bottom: 16, left: marginX, right: marginX },
  });

  cursorY = getLastAutoTableY(doc, cursorY + 30) + 6;

  // Nota metodológica con altura exacta dinámica
  const notes = [
    pdfSafe(
      `• Seguridad: ancla comunal 65% ENUSC ${metadata.enusc_periodo} SAE (INE) + 35% gravedad CEAD ${metadata.cead_periodo}. A escala micro, modulación intra-comunal +/-15 pts según Carabineros S.T.O.P. (${metadata.stop_periodo}: robos c/violencia, lesiones y robos c/fuerza; hurtos solo ref.) y asignación de Cuadrante/Comisaría (IDE Chile).`
    ),
    pdfSafe(
      "• Transporte v2 Multimodal: 42% Metro L1-L6 + EFE Tren Nos, 23% frecuencia real de buses Red en hora punta (GTFS DTPM 07:30-08:30), 18% tiempos en auto/autopistas/taco sobre grafo vial OSM, 10% red de ciclovias y 7% proyectos futuros (Metro L7/Ext.L6/L8/L9, Tren Melipilla y Tren Batuco), ajustable por sub-criterios."
    ),
    pdfSafe(
      `• Educación: 80% colegios (80% calidad académica PAES ${metadata.paes_periodo} + SNED/SIMCE ${metadata.sned_periodo} sobre ${metadata.counts.colegios_evaluados} colegios K-12 evaluados, 20% acceso en 2 km) + 20% jardines infantiles y salas cuna (${metadata.counts.jardines_infantiles} jardines, ${metadata.counts.salas_cuna} con sala cuna).`
    ),
    pdfSafe(
      `• Salud: DEIS / MINSAL (${metadata.counts.salud} recintos vigentes). Servicios y parques: OpenStreetMap (supermercados, farmacias y parques).`
    ),
    pdfSafe(
      `• Precios: ancla comunal referencial 2025-2026 (Pieza A, UF ref. $${ufClpRef.toLocaleString("es-CL")}) calibrada a escala micro de forma diferenciada para Depto [0,75; 1,32] y Casa [0,65; 1,48] con Áreas Homogéneas del SII (${siiPeriodo}: VUT suelo, categoría constructiva y densificación; IDW en zonas no residenciales). Las opciones "Mi Propiedad (Pieza B)" reflejan valores reales ingresados manualmente.`
    ),
  ];

  doc.setFont("helvetica", "normal");
  doc.setFontSize(7.4);
  const wrappedNotes = notes.map((line) => doc.splitTextToSize(line, contentW - 8) as string[]);
  const totalLines = wrappedNotes.reduce((acc, arr) => acc + arr.length, 0);
  const boxH = 12 + totalLines * 3.55 + (notes.length - 1) * 1.2;

  ensureSpace(boxH + 4);
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(203, 213, 225);
  doc.roundedRect(marginX, cursorY, contentW, boxH, 2, 2, "FD");
  doc.setTextColor(15, 23, 42);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(8.8);
  doc.text("Nota metodológica y fuentes de datos", marginX + 4, cursorY + 6.5);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(7.4);
  doc.setTextColor(71, 85, 105);
  let ny = cursorY + 11.5;
  wrappedNotes.forEach((lines) => {
    doc.text(lines, marginX + 4, ny);
    ny += lines.length * 3.55 + 1.2;
  });

  // =========================================================================
  // Headers (páginas 2+) y Footers uniformes en todas las páginas
  // =========================================================================
  const totalPages = doc.getNumberOfPages();
  for (let pNum = 1; pNum <= totalPages; pNum += 1) {
    doc.setPage(pNum);

    if (pNum > 1) {
      doc.setFont("helvetica", "bold");
      doc.setFontSize(7.5);
      doc.setTextColor(100, 116, 139);
      doc.text(pdfSafe("Hogar Santiago - Informe Comparativo Territorial"), marginX, 9.5);
      doc.setFont("helvetica", "normal");
      doc.text(pdfSafe(dateNice), pageW - marginX, 9.5, { align: "right" });
      doc.setDrawColor(226, 232, 240);
      doc.setLineWidth(0.3);
      doc.line(marginX, 11.5, pageW - marginX, 11.5);
    }

    doc.setDrawColor(226, 232, 240);
    doc.setLineWidth(0.3);
    doc.line(marginX, pageH - 11.5, pageW - marginX, pageH - 11.5);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(7);
    doc.setTextColor(100, 116, 139);
    doc.text(
      pdfSafe(`Hogar Santiago · Precios Pieza A son referenciales estimados (UF ref. $${ufClpRef.toLocaleString("es-CL")})`),
      marginX,
      pageH - 7.5
    );
    doc.text(`Página ${pNum} de ${totalPages}`, pageW - marginX, pageH - 7.5, {
      align: "right",
    });
  }

  const filename = `informe-hogar-santiago-${dateIso}.pdf`;
  doc.save(filename);
  return { filename, pageCount: totalPages };
}
