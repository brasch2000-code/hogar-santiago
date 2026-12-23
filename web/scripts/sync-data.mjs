import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const srcDir = path.resolve(__dirname, "../../pipeline/data/processed");
const destDir = path.resolve(__dirname, "../public/data");

if (!fs.existsSync(srcDir)) {
  const existingMeta = path.join(destDir, "metadata.json");
  if (fs.existsSync(existingMeta)) {
    console.warn(
      `[sync-data] Advertencia: no se encontró ${srcDir}, usando public/data/ existente.`
    );
  } else {
    console.error(`[sync-data] No se encontró el directorio fuente: ${srcDir}`);
    process.exit(1);
  }
} else {
  fs.mkdirSync(destDir, { recursive: true });

  const files = fs
    .readdirSync(srcDir)
    .filter((f) => f.endsWith(".geojson") || f === "metadata.json");

  if (files.length === 0) {
    console.error(`[sync-data] No hay archivos .geojson ni metadata.json en ${srcDir}`);
    process.exit(1);
  }

  let copied = 0;
  for (const file of files) {
    const from = path.join(srcDir, file);
    const to = path.join(destDir, file);
    fs.copyFileSync(from, to);
    copied += 1;
  }

  console.log(`[sync-data] Sincronizados ${copied} archivos -> public/data/`);
}

// Copia el worker ESM de MapLibre GL v6 para evitar errores de MIME/URL con Turbopack
const workerSrc = path.resolve(__dirname, "../node_modules/maplibre-gl/dist/maplibre-gl-worker.mjs");
const workerDest = path.resolve(__dirname, "../public/maplibre-gl-worker.mjs");
if (fs.existsSync(workerSrc)) {
  fs.copyFileSync(workerSrc, workerDest);
  console.log(`[sync-data] Worker copiado -> public/maplibre-gl-worker.mjs`);
} else {
  console.warn(`[sync-data] Advertencia: no se encontró ${workerSrc}`);
}
