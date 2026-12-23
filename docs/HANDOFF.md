# HANDOFF — Hogar Santiago (Comparador Territorial Gran Santiago)

Documento de traspaso autocontenido para continuar el desarrollo en una nueva conversación sin perder contexto.

---

## 1. Estado Actual del Proyecto
**Fases 0, 1, 2, 3 y 4 (MVP local completo + Jardines/Salas Cuna + Calidad Académica PAES 2026 & SNED 2026–2027 + Micro-seguridad Carabineros S.T.O.P. & Plan Cuadrante + Calibración micro SII Reavalúo 2026 Depto vs. Casa + Supabase PostGIS/RLS cargado y verificado + Auth opcional & persistencia nube con fallback local) están 100% completas, validadas, compiladas en producción y guardadas en Git.**

### Historial de commits en `d:\Hogar`
* `2d8506f` — Fase 0 y Fase 1: estructura, pipeline de datos abiertos Gran Santiago y esquema PostGIS.
* `a3a6bdc` — Corrección `score_seguridad` (65% ENUSC 2024 SAE + 35% gravedad CEAD 2025) y ponderación de las 17 combinaciones de Metro en modo micro.
* `11625ca` — Fase 2: app web Next.js + MapLibre GL JS (Macro ↔ Micro por zoom, capas, sliders dinámicos, ranking en vivo y ficha detallada).
* `cc63399` — Fase 3: Mis Propiedades (Pieza B), comparador lado a lado (hasta 3) con gráfico radar SVG, pros/contras automáticos y generador de informe PDF (`jspdf` + `jspdf-autotable`).
* `92c5dd9` — Integración de **1.340 jardines infantiles y salas cuna** (`639` con sala cuna) en Educación (`65%` colegios + `35%` jardines/SC), capa rosa en el mapa, ficha, comparador, PDF y PostGIS.
* `396d4d1` — Integración de **calidad académica de colegios (PAES 2026 + SNED 2026–2027 base SIMCE)** sobre `1.561 / 1.610` colegios regulares K-12 (`97,0%`, `r = 0,815`), capa coloreada por calidad, mapa de calor `score_calidad_colegios`, ficha, comparador, PDF y PostGIS.
* `0cb991c` — Integración de **sectorización micro de seguridad (Carabineros S.T.O.P. 12m + Plan Cuadrante RM en ficha)**: modulación intra-comunal `±15 pts` en torno al ancla ENUSC+CEAD, asignación de Cuadrante/Comisaría en ficha/comparador/PDF (sin capa visual de cuadrantes en el mapa) y PostGIS.
* `8b25764` — Regla de continuidad del proyecto en `GEMINI.md` (y regla global en `~/.gemini/GEMINI.md`) para dejar siempre todo verificado, documentado y commiteado al terminar cada cambio.
* `a7a26f7` — **Calibración micro de precios con Áreas Homogéneas del SII (Reavalúo No Agrícola 2026)**: factores diferenciados **Depto** `[0,75; 1,32]` vs. **Casa** `[0,65; 1,48]` + auditoría de precios comunales 2025–2026.
* `75ccf9e` — **Fase 4:** Supabase `hogar-santiago` (`odayutltdbnmvbucwklo`, `sa-east-1`), esquema PostGIS/RLS/RPC (`init_postgis_schema`), `04_load_supabase.py`, Auth opcional y sincronización nube/local en `web/`.
* `77cf6b6` — Auto-carga de `pipeline/.env` en `04_load_supabase.py` e instalación de `psycopg 3.3.10`.
* `d4f7ef7` — **Fase 4 verificada:** carga completa de los **25 lotes SQL** en PostGIS (`37` comunas, `2.533` hexágonos, `2.570` `zone_prices`, `8.530` `pois`), RPC espacial y asesores de seguridad verificados.
* `c53ba28` — **Preparación para deploy en Vercel vía GitHub:** `web/vercel.json`, `.vercelignore`, `web/scripts/sync-data.mjs` resiliente, rama `main` y remoto `origin` (`https://github.com/brasch2000-code/hogar-santiago.git`).
* `5121b64` — **Deploy en producción en Vercel verificado:** publicado en **`https://hogar-santiago.vercel.app`** (`prj_FmZphsCJyW5qINShziFCq7fHaUWj`, equipo `brasch2000-codes-projects`, repo `brasch2000-code/hogar-santiago` rama `main`).
* *(este commit)* — **Edición de propiedades Pieza B, comparador enriquecido y PDF rediseñado:**
  * Edición in-place de propiedades desde tarjeta (`PropertiesPanel.tsx`) y ficha derecha (`ZoneDetailDrawer.tsx`), preservando `id`/`createdAt`, recalculando hexágono al mover coordenadas y sincronizando `selected`, `compareList`, `localStorage` y Supabase.
  * `ComparisonModal.tsx`: conserva intactas todas las secciones previas (Header, Ganador, Radar + Pros/Contras y tabla principal) y agrega 5 secciones detalladas espejo de la ficha derecha (desglose ponderado con aportes, precio + calibración SII 2026 + ficha Pieza B, seguridad ENUSC/CEAD/STOP/Cuadrante, educación PAES/SNED/colegios/jardines y transporte/salud/servicios).
  * `pdfReport.ts`: rediseño ejecutivo con sanitizador WinAnsi (`pdfSafe`), portada con perfil + tarjeta ganadora + radar + tabla ponderada, matriz comparativa agrupada (`A`–`D`) con `rowPageBreak: "avoid"` y `showHead: "everyPage"`, pros/contras en tabla, nota metodológica de altura dinámica, encabezado ligero (págs. 2+) y pie de página uniforme `Página X de Y`.

**Últimas verificaciones:**
* Vercel producción (`dpl_AronXfybR3B3gNJAqFdw1ZhRGSie`, commit `c53ba28`) → `READY` en ~39 s:
  * `https://hogar-santiago.vercel.app/` → HTTP `200` (`8.811` B)
  * `https://hogar-santiago.vercel.app/data/metadata.json` → HTTP `200` (`37` comunas, `2.533` hexágonos, `Cache-Control: public, max-age=3600, stale-while-revalidate=86400`)
  * `https://hogar-santiago.vercel.app/maplibre-gl-worker.mjs` → HTTP `200` (`506.608` B, `Cache-Control: public, max-age=86400, immutable`)
* Carga PostGIS (`04_load_supabase.py --mode db`) → `Carga completa (25 archivos aplicados).`
* Conteos Supabase verificados: `comunas=37`, `hexagons=2533`, `zone_prices=2570` (`37` comuna + `2533` hexagon), `pois=8530` (`colegio=2705`, `parque=1787`, `parvularia=1340`, `farmacia=1224`, `cesfam_consultorio=555`, `supermercado=508`, `hospital_clinica=179`, `metro=127`, `urgencia_sapu_sar=105`).
* RPC `public.find_nearest_hexagon(-70.6095, -33.4216)` → `hx_13123_1824` (**Providencia**, Metro **Los Leones**, `dist_m=110.8`).
* `get_advisors(security)` → `lints: []` (6 tablas con `rls_enabled: true`).
* `python pipeline/src/03_validate.py` → `VALIDACIÓN EXITOSA`.
* `npm run build` en `d:\Hogar\web` → `exit code 0`, 0 errores TypeScript.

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

# Exportar lotes SQL y cargar datos territoriales en Supabase / PostGIS
python d:\Hogar\pipeline\src\04_load_supabase.py --mode export-sql
# Requiere SUPABASE_DB_URL en entorno o en pipeline/.env (psycopg[binary] ya instalado)
python d:\Hogar\pipeline\src\04_load_supabase.py --mode db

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
│   │   └── 001_postgis_schema.sql       # Esquema Supabase/PostGIS + RLS + RPC espacial (aplicado en odayutltdbnmvbucwklo)
│   ├── .env.example                     # Plantilla SUPABASE_DB_URL / SUPABASE_URL / SUPABASE_SECRET_KEY
│   └── src\
│       ├── 01_fetch_raw.py              # Descarga BCN, DEIS, MINEDUC 2026, Parvularia, PAES 2026, SNED 2026-27, CEAD, INE, ENUSC, STOP, Plan Cuadrante, OSM
│       ├── 02_build_datasets.py         # Grilla hexagonal (450 m), cKDTree, puntajes y exportación GeoJSON
│       ├── 03_validate.py               # Controles automáticos y tablas de control
│       └── 04_load_supabase.py          # Exporta/carga datos en Supabase (--mode export-sql | db | rest)
└── web\
    ├── .env.example                     # Plantilla NEXT_PUBLIC_SUPABASE_URL / PUBLISHABLE_KEY
    ├── scripts\sync-data.mjs            # Copia processed/* -> public/data/ y worker MapLibre -> public/
    └── src\
        ├── app\{layout.tsx, globals.css, page.tsx}
        ├── lib\
        │   ├── types.ts                 # Tipos TS exactos (Comuna, Hexagon, POIs, UserProperty, SavedProfile, CompareItem)
        │   ├── scoring.ts               # Pesos normalizados, presets, evaluateZone, formatters CLP/UF
        │   ├── properties.ts            # Pieza B (localStorage, UUID, nearest hex, geocodificación Nominatim, pros/contras)
        │   ├── supabase.ts              # Singleton browser client con publishable key (null si faltan env vars)
        │   ├── cloudStorage.ts          # CRUD nube user_properties/saved_profiles + syncLocalToCloud + fallback local
        │   └── pdfReport.ts             # Exportación PDF A4 con jsPDF + autoTable + radar Canvas
        └── components\
            ├── HogarExplorer.tsx        # Contenedor principal, estado global, Auth Supabase y sync nube/local
            ├── AuthModal.tsx            # Modal login / registro opcional (email + contraseña)
            ├── PreferencesPanel.tsx     # Arriendo/Compra, Depto/Casa, presupuesto, m², presets, perfiles guardados y 6 sliders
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
* **2.533 hexágonos urbanos** (`450 m` de radio; `hexagons_gran_santiago.geojson` = `5,18 MB`).
* **Precios de suelo SII (Reavalúo No Agrícola 2026):** `2.533 / 2.533` hexágonos cacheados (`pipeline/data/raw/sii_ah_2026.json`, `2.454` hits 2026 + `64` fallback 2022), **`442` Áreas Homogéneas únicas** (`1.672` directos `H`/`X`, `18` comercial acotado `C`, `843` interpolados IDW en polígonos no residenciales `S`/`I`/`W`/`E`/`T`/`V`). Cobertura directa/comercial en trama urbana consolidada: **`82,9%`** (`1.457 / 1.757`; mínimo `13` hexágonos por comuna en las 37).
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
* **`score_precio`:** Evaluado en el cliente según presupuesto máx. y superficie (`<=70%`: 100 pts; `70–100%`: 100→72; `100–130%`: 72→25; `130–165%`: 25→0). Precios micro = precio comunal Pieza A (auditado 2025–2026) × factor diferenciado SII Reavalúo 2026 (media `1.00` por comuna):
  * **`factor_micro_precio_depto`:** `exp(0.28 * ln(VUT/gmean) + 0.08 * Y_tilde + 0.025 * z_acc_dep)`, acotado `[0.75, 1.32]`.
  * **`factor_micro_precio_casa`:** `exp(0.42 * ln(VUT/gmean) + 0.22 * Y_tilde - 0.12 * Z_tilde + 0.025 * z_acc_cas)`, acotado `[0.65, 1.48]`.
  * *Nota:* `Y` = Categoría Constructiva SII (`A=+1, M=0, B=-1`), `Z` = Densificación (`A=+1, M=0, B=-1`); `C` acotado a `1.15 * P90(H/X)`; no residenciales interpolados por IDW (`1/d²`, 3 vecinos `H`/`X`/`C` de la misma comuna).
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
10. **SII MapasUI (`www4.sii.cl/mapasui`):**
    * `listComunas` exige `"data": null` (no `{}`), y el SII usa códigos comunales propios (ej. Providencia=`15103`, Las Condes=`15108`) y divide **Santiago** en 3 sub-comunas (`13101`, `13134`, `13135`).
    * `getFeatureInfoCapasAH` entrega el **Reavalúo No Agrícola 2026** (`eac=17, eacano=2026, style="AH_MUESTRA_EAC_17_2026"`) sin autenticación ni captcha; `getDatosAh` en 2026 aún devuelve error interno, pero `getFeatureInfoCapasAH` sí funciona (con fallback a 2022 `AH_MUESTRA_EAC_14_2022`).
11. **Supabase / PostGIS + Auth (Fase 4):**
    * `postgis` debe instalarse en el esquema `extensions` (`create extension if not exists postgis with schema extensions;`) y todas las columnas/funciones deben calificarse con `extensions.*` y `set search_path = ''`.
    * `supabase_mcp` `execute_sql` no acepta archivos locales y no conviene emitir `4,7 MB` de SQL por argumentos de LLM (`run_workflow` tampoco expone `call_tool` en este entorno). Usar `python d:\Hogar\pipeline\src\04_load_supabase.py --mode db` con `SUPABASE_DB_URL` (tras `pip install psycopg[binary]`).
    * `user_properties.upsert` incluye fallback automático: si `hexagons`/`comunas` todavía están vacías (FK `23503`), reintenta guardando `hex_id: null, cod_comuna: null` para que el usuario pueda respaldar propiedades de inmediato.
    * Usar la clave moderna `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` (`sb_publishable_...`), nunca `service_role` ni `sb_secret_...` en `web/`.

---

## 6. Próximas Tareas Priorizadas (para el nuevo chat)

### A. Mejoras de calidad de datos (pedidas por el usuario)
1. **Calidad de colegios (COMPLETADO — PAES 2026 + SNED 2026–2027):**
   * Ya integrado sobre `1.561 / 1.610` colegios regulares K-12. Cuando la Agencia de Calidad restaure su servidor Alfresco, se podrá sumar opcionalmente el puntaje **SIMCE** directo por grado y la **Categoría de Desempeño** oficial.
   * Opcional: complementar jardines infantiles particulares fuera de SIGE/JUNJI/Integra (especialmente sector oriente) con `amenity=kindergarten` / `childcare` de OpenStreetMap (deduplicados contra los 1.340 oficiales).
2. **Sectorización micro de seguridad (COMPLETADO — Carabineros S.T.O.P. 12m + Plan Cuadrante en ficha):**
   * Ya integrado con modulación intra-comunal `±15 pts` en torno al ancla ENUSC 2024 + CEAD 2025 y asignación de Cuadrante/Comisaría en la ficha, comparador y PDF (sin capa visual de cuadrantes en el mapa).
3. **Mejores datos de precios (COMPLETADO — SII Reavalúo No Agrícola 2026 + auditoría base 2025–2026):**
   * Ya integrado con factores diferenciados **Depto** `[0,75; 1,32]` y **Casa** `[0,65; 1,48]` sobre las 37 comunas y respaldo SII en ficha, comparador, PDF y PostGIS.
   * Futuro (comercialización): evaluar fuentes licenciadas de transacciones efectivas (CBR), alianzas con corredoras o crowdsourcing verificado.

### B. Fase 4 — Supabase + PostGIS + Auth opcional (COMPLETADO Y VERIFICADO)
1. **Proyecto creado:** `hogar-santiago` (`odayutltdbnmvbucwklo`, región `sa-east-1`, plan Free).
2. **Esquema + RLS + RPC aplicados:** `pipeline/sql/001_postgis_schema.sql` aplicado como migración `init_postgis_schema` (`6` tablas con RLS habilitado y `get_advisors(security)` limpio).
3. **Datos PostGIS cargados y verificados:** `25` lotes SQL aplicados vía `04_load_supabase.py --mode db` → `37` comunas, `2.533` hexágonos, `2.570` `zone_prices`, `8.530` `pois` y RPC `public.find_nearest_hexagon(-70.6095, -33.4216)` operativo (`hx_13123_1824`, Providencia / Metro Los Leones).
4. **Web integrada con fallback local:** `AuthModal`, `PreferencesPanel` (Mis perfiles guardados), `HogarExplorer` (sync automático al iniciar sesión) y `cloudStorage.ts` listos.
5. **Deploy en Vercel (COMPLETADO Y EN VIVO):**
   * **URL de producción:** `https://hogar-santiago.vercel.app`
   * **Proyecto Vercel:** `hogar-santiago` (`prj_FmZphsCJyW5qINShziFCq7fHaUWj`, equipo `brasch2000-codes-projects`, Node `24.x`, `rootDirectory: "web"`, `sourceFilesOutsideRootDirectory: true`).
   * **Repositorio GitHub:** `https://github.com/brasch2000-code/hogar-santiago` (rama `main`, autodeploy activo en cada push).
   * **Variables configuradas** (`production`, `preview`, `development`): `NEXT_PUBLIC_SUPABASE_URL` y `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`.
   * *Nota:* cada `git push origin main` despliega automáticamente una nueva versión en Vercel.

### C. Pulidos menores opcionales detectados en QA
* En viewport apilado (`< 1024px`), la barra inferior `Comparar (N)` puede rozar el borde izquierdo de la leyenda (`bottom-8 right-12`): si el usuario lo nota, ajustar `bottom-20` o compactar la leyenda en pantallas `< 1024px`.
* Optimizar `pdfReport.ts` para que el informe quede siempre en 2 páginas exactas (actualmente genera 3 páginas si `autoTable` salta por unos milímetros).
