# HANDOFF — Hogar Santiago (Comparador Territorial Gran Santiago)

Documento de traspaso autocontenido para continuar el desarrollo en una nueva conversación sin perder contexto.

---

## 1. Estado Actual del Proyecto
**Todo el MVP local (Fases 0, 1, 2, 3 + Jardines Infantiles/Salas Cuna + Calidad Académica PAES 2026 & SNED 2026–2027 + Micro-seguridad Carabineros S.T.O.P. & Plan Cuadrante) está completo, validado, probado en navegador con 0 errores de consola y guardado en Git.**

### Historial de commits en `d:\Hogar`
* `2d8506f` — Fase 0 y Fase 1: estructura, pipeline de datos abiertos Gran Santiago y esquema PostGIS.
* `a3a6bdc` — Corrección `score_seguridad` (65% ENUSC 2024 SAE + 35% gravedad CEAD 2025) y ponderación de las 17 combinaciones de Metro en modo micro.
* `11625ca` — Fase 2: app web Next.js + MapLibre GL JS (Macro ↔ Micro por zoom, capas, sliders dinámicos, ranking en vivo y ficha detallada).
* `cc63399` — Fase 3: Mis Propiedades (Pieza B), comparador lado a lado (hasta 3) con gráfico radar SVG, pros/contras automáticos y generador de informe PDF (`jspdf` + `jspdf-autotable`).
* `92c5dd9` — Integración de **1.340 jardines infantiles y salas cuna** (`639` con sala cuna) en Educación (`65%` colegios + `35%` jardines/SC), capa rosa en el mapa, ficha, comparador, PDF y PostGIS.
* `396d4d1` — Integración de **calidad académica de colegios (PAES 2026 + SNED 2026–2027 base SIMCE)** sobre `1.561 / 1.610` colegios regulares K-12 (`97,0%`, `r = 0,815`), capa coloreada por calidad, mapa de calor `score_calidad_colegios`, ficha, comparador, PDF y PostGIS.
* `0cb991c` — Integración de **sectorización micro de seguridad (Carabineros S.T.O.P. 12m + Plan Cuadrante RM en ficha)**: modulación intra-comunal `±15 pts` en torno al ancla ENUSC+CEAD, asignación de Cuadrante/Comisaría en ficha/comparador/PDF (sin capa visual de cuadrantes en el mapa) y PostGIS.
* *(este commit)* — Regla de continuidad del proyecto en `GEMINI.md` (y regla global en `~/.gemini/GEMINI.md`) para dejar siempre todo verificado, documentado y commiteado al terminar cada cambio.

**Últimas verificaciones:**
* `python pipeline/src/03_validate.py` → `VALIDACIÓN EXITOSA` (todos los checks en `[OK]`, `hexagons_gran_santiago.geojson` = `4,66 MB`).
* `npm run build` en `d:\Hogar\web` → `exit code 0`, 0 errores TypeScript.
* QA visual en navegador (`http://localhost:3000`) → 0 errores de consola y 0 peticiones fallidas, `Capas` sin toggle de cuadrantes, calor `Seguridad (ENUSC + CEAD + STOP)` con variación intra-comunal en Micro, ficha con bloque `Entorno micro — Carabineros STOP` + Cuadrante/Comisaría, y modal comparador mostrando pros/contras y filas STOP.

---

## 2. Entorno y Cómo Levantar Todo
* **SO / Shell:** Windows PowerShell 5.1 (no usar `&&`; encadenar con `;` y verificar `$LASTEXITCODE`).
* **Runtimes instalados:** Node `v24.12.0`, `npm`, Python `3.14.2` (`numpy`, `pandas`, `scipy`, `requests`, `openpyxl`, `pyarrow` instalados), Git, Windows `tar.exe`.
* **Plugins instalados en Antigravity:**
  * **Supabase** (listo para Fase 4 — Postgres/PostGIS + Auth).
  * **Google Maps Platform** (opcional para fases premium: tiempos de traslado en hora punta o reseñas Places).

### Comandos principales
```powershell
# Re-ejecutar pipeline de datos (usa caché en pipeline/data/raw/)
python d:\Hogar\pipeline\src\01_fetch_raw.py
python d:\Hogar\pipeline\src\02_build_datasets.py
python d:\Hogar\pipeline\src\03_validate.py

# Levantar la app web (predev ejecuta automáticamente scripts/sync-data.mjs)
Set-Location 'd:\Hogar\web'
npm run dev -- -p 3000

# Build de producción (sin server dev corriendo en paralelo)
Set-Location 'd:\Hogar\web'
npm run build
```

---

## 3. Mapa de Archivos Clave
```text
d:\Hogar\
├── GEMINI.md                            # Regla de continuidad del proyecto (siempre listo para otro chat)
├── docs\
│   ├── ARQUITECTURA.md                  # Diseño, dimensiones, precios y roadmap
│   └── HANDOFF.md                       # Este documento
├── pipeline\
│   ├── data\
│   │   ├── reference_prices_santiago.json  # Pieza A editable (37 comunas, UF ref. $39.500, 2026-12)
│   │   ├── raw\                         # Descargas cacheadas (ignoradas por Git)
│   │   └── processed\                   # GeoJSON optimizados + metadata.json (rastreados en Git)
│   ├── sql\
│   │   └── 001_postgis_schema.sql       # Esquema Supabase/PostGIS idempotente listo para Fase 4
│   └── src\
│       ├── 01_fetch_raw.py              # Descarga BCN, DEIS, MINEDUC 2026, Parvularia, PAES 2026, SNED 2026-27, CEAD, INE, ENUSC, STOP, Plan Cuadrante, OSM
│       ├── 02_build_datasets.py         # Grilla hexagonal (450 m), cKDTree, puntajes y exportación GeoJSON
│       └── 03_validate.py               # Controles automáticos y tablas de control
└── web\
    ├── scripts\sync-data.mjs            # Copia processed/* -> public/data/ y worker MapLibre -> public/
    └── src\
        ├── app\{layout.tsx, globals.css, page.tsx}
        ├── lib\
        │   ├── types.ts                 # Tipos TS exactos (Comuna, Hexagon, POIs, UserProperty, CompareItem)
        │   ├── scoring.ts               # Pesos normalizados, presets, evaluateZone, formatters CLP/UF
        │   ├── properties.ts            # Pieza B (localStorage, nearest hex, geocodificación Nominatim, pros/contras)
        │   └── pdfReport.ts             # Exportación PDF A4 con jsPDF + autoTable + radar Canvas
        └── components\
            ├── HogarExplorer.tsx        # Contenedor principal, estado global y sync con mapa/modal
            ├── PreferencesPanel.tsx     # Arriendo/Compra, Depto/Casa, presupuesto, m², presets y 6 sliders
            ├── RankingList.tsx          # Tabs Comunas (37) / Top Micro (40), filtros y botón Comparar
            ├── PropertiesPanel.tsx      # CRUD Pieza B, buscador dirección, pick en mapa y 2 ejemplos
            ├── SantiagoMap.tsx          # MapLibre GL v6 (CARTO Positron + fallback OSM), Macro↔Micro, pines, radios
            ├── MapOverlays.tsx          # Controles Auto/Comunas/Micro, Calor, Capas y leyenda
            ├── ZoneDetailDrawer.tsx     # Ficha completa con todos los valores reales de respaldo
            ├── RadarChart.tsx           # Radar SVG de 6 ejes
            └── ComparisonModal.tsx      # Comparador lado a lado (hasta 3) + Imprimir + Descargar PDF
```

---

## 4. Resumen Exacto de Datos y Fórmulas Actuales

### Conteos validados (`pipeline/data/processed/metadata.json`)
* **37 comunas** del Gran Santiago (32 Provincia de Santiago + Puente Alto, San Bernardo, Padre Hurtado, Colina y Lampa).
* **2.533 hexágonos urbanos** (`450 m` de radio; `hexagons_gran_santiago.geojson` = `4,66 MB`).
* **127 estaciones de Metro** deduplicadas, con las **17 combinaciones** etiquetadas (`es_combinacion: true`, `lineas_comb`).
* **839 establecimientos de salud** vigentes (DEIS / MINSAL, `datos.gob.cl`).
* **2.705 colegios vigentes** (MINEDUC Directorio Oficial 2026): **`1.610` regulares K-12**, **`1.561` evaluados (`97,0%`)**, **`130` de rendimiento Alto (`>= 68`)** y **`443` Excelencia Académica SNED**.
  * **PAES 2026** (MINEDUC Datos Abiertos, pre-agregado por `RBD`, cohorte egreso 2025 con fallback a proceso 2026 si `n >= 5`).
  * **SNED 2026–2027** (MINEDUC Datos Abiertos): `EFECTIVR` (base **SIMCE**) + `SEL` (Excelencia `100%` / `60%`). Calibración lineal empírica: `PAES_eq = 308.1 + 5.30 * EFECTIVR` (`r = 0.815`, `RMSE = 34.1`, `n = 702`).
* **1.340 jardines infantiles y salas cuna** (**`639` con sala cuna**) — Geoportal IDE Chile WFS (MINEDUC / JUNJI / Integra) + Resumen Parvularia 2025.
  * *Nota:* En el sector oriente (Vitacura, Las Condes, Providencia) aparecen menos jardines porque muchos jardines particulares funcionan fuera de SIGE/JUNJI/Integra.
* **Servicios (OSM):** `508` supermercados, `1.224` farmacias, `1.787` parques con nombre + `12.147` paraderos Red indexados.
* **Seguridad:** **ENUSC 2024 SAE (INE)** (`37/37` comunas) + **CEAD 2025** (12 meses completos) + proyecciones población **INE 2025** + **Carabineros S.T.O.P.** (`2025-12-21` a `2026-12-19`, hexágonos oficiales `600 m`: `55.446` robos c/violencia, `24.509` lesiones, `54.156` robos c/fuerza, `45.638` hurtos ref.) + **Plan Cuadrante RM** (Geoportal IDE Chile WFS, **`325` cuadrantes** asignados a ficha).

### Fórmulas de sub-puntajes (0–100)
* **`score_precio`:** Evaluado en el cliente según presupuesto máx. y superficie (`<=70%`: 100 pts; `70–100%`: 100→72; `100–130%`: 72→25; `130–165%`: 25→0). Precios micro = precio comunal Pieza A × `factor_micro_precio` (`[0.85, 1.20]`, media `1.00` por comuna).
* **`score_seguridad`:** **Comuna:** `65%` `score_enusc` + `35%` `score_gravedad_cead` (`[12, 96]`). **Micro:** ancla comunal + modulación intra-comunal **`±15 pts`** según `z-score` de `log1p(2*RV + 1.5*Les + RF)` proyectado desde S.T.O.P. (muestreo 7 pts × ratio área, media `0` por comuna; hurtos solo ref.), acotado a `[5, 98]`. Cuadrante y Comisaría se muestran solo en la ficha/comparador/PDF (sin capa visual).
* **`score_transporte` (micro):** `45%` `exp(-metro_dist_m/1800)` + `25%` `exp(-metro_comb_dist_m/2400)` + `10%` `(metro_1km + metro_comb_1km)/3` + `20%` `paraderos_500m/12`.
* **`score_calidad_colegios` (micro):** Sobre colegios regulares K-12 evaluados en `2 km` (o los `3` más cercanos): `PAES_eq` (`70%` PAES + `30%` SNED calibrado si existen ambos) mapeado `[440, 860] -> [5, 100]`; `55%` top-3 calidad + `45%` promedio ponderado por `exp(-dist/1400)`, con decaimiento si el más cercano está `> 1,5 km`.
* **`score_educacion` (micro):** **`80%` `score_colegios`** (`80%` `score_calidad_colegios` + `20%` `score_acceso_colegios` en `2 km`) + **`20%` `score_parvularia`** (`40%` `exp(-jardin_dist_m/900)` + `35%` jardines en 1 km + `25%` salas cuna en 1 km).
* **`score_salud` (micro):** `45%` `exp(-salud_dist_m/1400)` + `25%` centros en 1,5 km + `30%` urgencias/hospitales en 2 km.
* **`score_servicios` (micro):** `40%` supermercados 1 km + `25%` farmacias 1 km + `35%` parques 1 km.

---

## 5. Trampas Técnicas Ya Resueltas (NO repetir)
1. **MapLibre GL v6 + Next.js 16 Turbopack:**
   * Usar `import * as maplibregl from "maplibre-gl";` (no hay default export).
   * Copiar `node_modules/maplibre-gl/dist/maplibre-gl-worker.mjs` → `web/public/maplibre-gl-worker.mjs` (lo hace `scripts/sync-data.mjs`) y llamar `maplibregl.setWorkerUrl("/maplibre-gl-worker.mjs")` antes de `new maplibregl.Map(...)`.
2. **CSVs chilenos:**
   * DEIS y MINEDUC EE usan `;`, decimales con `,` y `utf-8-sig`.
   * `mineduc_parvularia_2025.csv` usa `,` como separador.
   * **SNED 2026–2027 CSV (`20260409_SNED_2026_2027.csv`) usa encoding `latin1`**, `;` y coma decimal.
   * **JUNJI (`origen=2`) y Fundación Integra (`origen=3`) dejan `ESTADO_ESTAB_M` como `NaN` o `0`**, solo `origen=1` usa `1`.
   * **Establecimientos no regulares (adultos, especiales de lenguaje, jardines MINEDUC)** se excluyen de `score_calidad_colegios` filtrando `ENS_01..ENS_11` (`110` básica, `310..910` media) para no sesgar a la baja los barrios.
   * **Agencia de Calidad (`informacionestadistica.agenciaeducacion.cl`):** El endpoint `rest/archivo/obtener?uuid=...` devuelve `"No se ha logrado obtener el documento."` (caída de su Alfresco); por eso la calidad se construye con **PAES 2026 + SNED 2026–2027 (`EFECTIVR` base SIMCE)**.
3. **Overpass API:** Exige header `User-Agent` personalizado (sin él responde `406`) y rotación entre espejos por `502`/`504`.
4. **Caché CSS de Turbopack:** Si se agregan clases nuevas de Tailwind v4 y no se reflejan tras reiniciar `dev`, borrar `d:\Hogar\web\.next` y levantar `npm run dev`.
5. **IDs de hexágonos y `localStorage`:** Al regenerar la grilla hexagonal el conteo puede variar ligeramente (desplazando `hex_id`). `HogarExplorer.tsx` y `PropertiesPanel.tsx` ya usan fallback `findNearestHexagon(lon, lat)` vía `resolveHexForProperty` para no perder propiedades guardadas.
6. **RadarChart SVG / Canvas PDF:** `pointFor` / `ptFor` reciben `clamp = false` al posicionar etiquetas (`118%`), evitando que las etiquetas se peguen a los vértices cercanos a `100`.
7. **Git local:** No hay `user.name`/`user.email` global; usar `git -c user.name="Hogar Dev" -c user.email="dev@local" commit ...` o configurar solo local si el usuario lo pide.
8. **Carabineros S.T.O.P. (`stop.carabineros.cl/serviceCall4`):** es una app Laravel que exige iniciar sesión `requests.Session()`, hacer `GET /` para capturar cookie `XSRF-TOKEN` y enviarla decodificada (`urllib.parse.unquote`) en el header `X-XSRF-TOKEN` junto con `X-Requested-With: XMLHttpRequest` y `Referer`. `features[0]` es el resumen del bbox (no un hexágono).
9. **No correr `npm run build` con `next dev` activo** sobre la misma carpeta `.next`; si pasa, detener `dev`, borrar `d:\Hogar\web\.next` y volver a levantar `dev`.

---

## 6. Próximas Tareas Priorizadas (para el nuevo chat)

### A. Mejoras de calidad de datos (pedidas por el usuario)
1. **Calidad de colegios (COMPLETADO — PAES 2026 + SNED 2026–2027):**
   * Ya integrado sobre `1.561 / 1.610` colegios regulares K-12. Cuando la Agencia de Calidad restaure su servidor Alfresco, se podrá sumar opcionalmente el puntaje **SIMCE** directo por grado y la **Categoría de Desempeño** oficial.
   * Opcional: complementar jardines infantiles particulares fuera de SIGE/JUNJI/Integra (especialmente sector oriente) con `amenity=kindergarten` / `childcare` de OpenStreetMap (deduplicados contra los 1.340 oficiales).
2. **Sectorización micro de seguridad (COMPLETADO — Carabineros S.T.O.P. 12m + Plan Cuadrante en ficha):**
   * Ya integrado con modulación intra-comunal `±15 pts` en torno al ancla ENUSC 2024 + CEAD 2025 y asignación de Cuadrante/Comisaría en la ficha, comparador y PDF (sin capa visual de cuadrantes en el mapa).
3. **Mejores datos de precios:**
   * Calibrar el `factor_micro_precio` actual usando capas públicas de **Áreas Homogéneas del SII** (avalúo fiscal relativo por micro-sector).
   * Evaluar fuentes futuras para comercialización (CBR licenciado, alianzas con corredoras, crowdsourcing).

### B. Fase 4 — Conectar Supabase + PostGIS y dejar listo para nube
1. El usuario conecta/crea su proyecto gratuito en **Supabase** (plugin ya instalado).
2. Aplicar `pipeline/sql/001_postgis_schema.sql` (crear extensión `postgis`, tablas e índices `GIST`).
3. Crear `pipeline/src/04_load_supabase.py` para cargar `comunas`, `hexagons`, `zone_prices`, y `pois` (incluyendo `parvularia`).
4. En `web/`, agregar cliente Supabase (`@supabase/supabase-js`) con fallback local: persistir `user_properties` y `saved_profiles` en la nube (y opcionalmente activar Supabase Auth y deploy gratuito en Vercel).

### C. Pulidos menores opcionales detectados en QA
* En viewport apilado (`< 1024px`), la barra inferior `Comparar (N)` puede rozar el borde izquierdo de la leyenda (`bottom-8 right-12`): si el usuario lo nota, ajustar `bottom-20` o compactar la leyenda en pantallas `< 1024px`.
* Optimizar `pdfReport.ts` para que el informe quede siempre en 2 páginas exactas (actualmente genera 3 páginas si `autoTable` salta por unos milímetros).
