# HANDOFF — Hogar Santiago (Comparador Territorial Gran Santiago)

Documento de traspaso autocontenido para continuar el desarrollo en una nueva conversación sin perder contexto.

---

## 1. Estado Actual del Proyecto
**Hogar Santiago v2 (Fases 0, 1, 2, 3, 4 + Auditoría/Bugs 1–4 + Máscara de hexágonos habitados + Parques poligonales + Transporte Multimodal GTFS/Tren Nos/Auto/Ciclovías/Futuro L7–L9 & Melitrén/Batuco + Submenús ajustables bajo los 6 sliders + Commute offline `<10 ms` + Sellos Ambientales + Inversión/Cap Rate + Supabase PostGIS recargado y limpio) está 100% completo, validado, compilado en producción y guardado en Git.**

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
* *(previo)* — Edición de propiedades Pieza B, comparador enriquecido y PDF ejecutivo rediseñado.
* `7301ad0` — **Hogar Santiago v2 — Auditoría, Transporte Multimodal, Submenús, Commute Offline y 2C:**
  * **Bugs 1–4 corregidos:** DEIS sin dentales puros (`SAPU Dental Valledor Tres`, `Centro Dental REDSalud La Dehesa`), laboratorios, diálisis, Gendarmería, FF.AA. ni virtuales (manteniendo `Centro Médico y Dental` reales) + split Público/Privado; SII fallback `2022→2026` con ratio empírico `×1.3403` (`n=145`); centroides comunales urbanos (`<= 0 m` del hexágono habitado más cercano); estación EFE `Alameda` movida desde Metro (`126` est., `17` comb.) a **EFE Tren Nos** (`10` est.).
  * **Máscara de hexágonos habitados:** `1.696` hexágonos retenidos (desde `2.982`), eliminando zonas despobladas/cerros/aeropuerto SCL; todas las 37 comunas mantienen `>= 13` hexágonos.
  * **Parques poligonales y Parvularia ampliada:** `1.100` entidades fusionadas (`>= 1.500 m²`, `0 m` por pertenencia/borde + hectáreas verdes en `1 km`); `3.336` jardines/Pre-K/K (`769` con Sala Cuna) integrando `ENS=10` de colegios MINEDUC + OSM.
  * **Transporte Multimodal + Grafo Offline:** GTFS DTPM (`frequencies.txt`, `07:30–08:30`, `12.090` paraderos activos), grafo vial OSM (`6.070` nodos / `12.995` aristas dirigidas), ciclovías (`2.210` tramos, `702,5 km`), `69` estaciones futuras (L7/Ext.L6/L8/L9/Melitrén/Batuco) y `commute_graph.json` (`550,5 KB`) con Dijkstra inverso `< 10 ms` en `web/src/lib/commute.ts`.
  * **UI v2:** submenús desplegables `▾ Ajustar detalle` bajo los 6 sliders (Gastos Comunes + Simulador Hipotecario, sub-pesos Seguridad/Transporte/Educación/Salud FONASA-Clínicas/Servicios+Vida de Barrio), widget opcional *"Mi trabajo / estudio"* (hasta 2 destinos, `TP`/`Auto`, pick en mapa), capas **Tren Nos + Futuro** y **Ciclovías**, **Sellos Ambientales** (SINCA MP2,5, ruido, Falla San Ramón), tarjeta contextual **Inversión y Plusvalía** en modo Compra y contrato **Live Traffic** deshabilitado en modo `$0` (`web/src/lib/liveTraffic.ts`).
  * **Supabase recargado y limpio:** migración `002_multimodal_and_subscores.sql` aplicada, `04_load_supabase.py` actualizado con `05_cleanup_stale.sql` (`23` lotes aplicados).
* *(este commit)* — **Fix hidratación (`__next_metadata_boundary__`) y pulidos pre-deploy v2:**
  * `web/src/app/layout.tsx`: `suppressHydrationWarning` en `<html>`/`<body>` + `<Script id="hydration-guard" strategy="beforeInteractive">` que reubica al final de `<body>` cualquier `<div style="display: contents">` inyectado por extensiones antes del `<div hidden>` de Next.js.
  * `web/src/components/SantiagoMap.tsx`: reemplaza emoji `📍` en `commute-destinations` por `[Destino]` (evita `404` de glifos PBF `128000-128255.pbf` en CARTO).
  * `web/src/components/ZoneDetailDrawer.tsx`: actualiza etiquetas de Educación (`Colegios 75%`, `Calidad 60%`, `Jardines/SC 25%`, `Acceso 15%`) para coincidir con la fórmula v2.

**Últimas verificaciones (v2):**
* `python d:\Hogar\pipeline\src\02_build_datasets.py` → `exit code 0` (`1.696` hexágonos habitados, `hexagons_gran_santiago.geojson = 5,55 MB`, `commute_graph.json = 550,5 KB`).
* `python d:\Hogar\pipeline\src\03_validate.py` → `VALIDACIÓN EXITOSA: todos los controles pasaron.`
* Carga PostGIS (`04_load_supabase.py --mode db`) → `Carga completa (23 archivos aplicados).`
* Conteos Supabase verificados (`odayutltdbnmvbucwklo`): `comunas=37`, `hexagons=1696`, `zone_prices=1733` (`37` + `1696`), `pois_metro=126`, `pois_tren_efe=10`, `pois_transporte_futuro=69`, `pois_cesfam_consultorio=469`, `pois_hospital_clinica=108`, `pois_urgencia_sapu_sar=103`, `pois_colegio=2705`, `pois_parvularia=3336`, `pois_supermercado=508`, `pois_farmacia=1224`, `pois_parque=1100`.
* `get_advisors(security)` → `lints: []`.
* `Set-Location 'd:\Hogar\web' ; npm run build` → `exit code 0`, `sync-data` copió `11` archivos -> `public/data/`, `Compiled successfully in 3.8s`, `Finished TypeScript in 6.5s`.
* *Deploy:* se ejecuta `git push origin main` para publicar v2 + fix de hidratación en `https://hogar-santiago.vercel.app`.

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

### Conteos validados v2 (`pipeline/data/processed/metadata.json`)
* **37 comunas** del Gran Santiago (centroides urbanos `<= 0 m` del hexágono habitado más cercano).
* **1.696 hexágonos HABITADOS** (`450 m` de radio, desde `2.982` candidatos; `mínimo = 13` por comuna; `hexagons_gran_santiago.geojson = 5,55 MB`).
* **Precios de suelo SII (Reavalúo No Agrícola 2026):** `434` Áreas Homogéneas únicas (`1.599` directos `H`/`X`, `12` comercial acotado `C`, `85` interpolados IDW; cobertura `H/X/C` en trama urbana consolidada: **`94,9%`**). Fallback `2022` ajustado por ratio empírico `2026/2022 = ×1.3403` (`+34,0%`, `n = 145`).
* **Transporte multimodal:**
  * **126 estaciones de Metro L1–L6** (`17` combinaciones; `Alameda` movida a EFE).
  * **10 estaciones EFE Tren Nos** (`categoria: "tren_efe"`, integradas con `bip!`).
  * **69 estaciones futuras** (`L7`, `L7 Ext.`, `Ext. L6`, `L8`, `L9`, `EFE Melipilla`, `EFE Batuco`).
  * **12.090 paraderos Red activos en punta** (`GTFS DTPM`, `07:30–08:30`, mediana `14,3 salidas/h`).
  * **2.210 tramos de ciclovías** (`702,5 km` totales en OSM).
  * **`commute_graph.json` (`550,5 KB`):** grafo vial OSM (`6.070` nodos, `12.995` aristas) + grafo TP GTFS (`2.603` super-nodos, `8.611` aristas).
* **680 establecimientos de salud** vigentes (DEIS / MINSAL filtrados sin dentales puros, lab., diálisis, Gendarmería, FF.AA. ni virtuales; separados en Público/FONASA y Privado/Clínicas).
* **2.705 colegios vigentes** (`1.610` regulares K-12, `1.561` evaluados PAES 2026 + SNED 2026–2027, `130` altos `>= 68`, `443` excelencia SNED).
* **3.336 jardines, Pre-K/K y salas cuna** (**`769` con sala cuna**), sumando `1.358` Pre-K/K en colegios MINEDUC (`ENS=10`) y `1.235` jardines/childcare OSM deduplicados a `60 m`.
* **Servicios y Vida de Barrio (OSM):** `508` supermercados, `1.224` farmacias, **`1.100` parques poligonales fusionados** (`>= 1.500 m²`, `0 m` si solapa/borde), `98` ferias libres, `7.282` comercios de barrio y `1.066` deporte/cultura.
* **Ambiente:** `10` estaciones **SINCA MMA** (`MP2,5` anual IDW), exposición a ruido vial/cono SCL y traza referencial **Falla San Ramón** (`< 600 m`).
* **Seguridad:** **ENUSC 2024 SAE** + **CEAD 2025** (incl. portonazos y robo en vivienda) + **Carabineros S.T.O.P.** (`2025-12-21` a `2026-12-19`, z-score intra-comunal sobre hexágonos habitados) + **Plan Cuadrante RM** (`325` cuadrantes).

### Fórmulas de sub-puntajes v2 (0–100, editables vía submenús `▾`)
* **`score_precio`:** Curva suave (`<=70%`: `100→92`; `70–100%`: `92→72`; `100–130%`: `72→25`; `130–165%`: `25→0`). Soporta **Gastos Comunes** opcionales (depto) y **Simulador de Dividendo Hipotecario** en Compra.
* **`score_seguridad`:** Comuna: `45%` `score_enusc` + `25%` `score_gravedad_cead` + `30%` `score_seg_vehicular_resid` (portonazos + robo vivienda). Micro: ancla comunal + modulación STOP `±15 pts` (intensidad ajustable `0–100%`), rango `[5, 98]`.
* **`score_transporte` (micro):** `42%` Metro+Tren Nos + `23%` Buses Red punta (GTFS) + `18%` Auto/autopistas/tacos (OSM 4 polos) + `10%` Ciclovías + `7%` Futuro Metro/EFE. Opcionalmente mezclado con `computeCommuteScore(minPunta)` cuando el usuario fija destinos en *"Mi trabajo / estudio"*.
* **`score_educacion` (micro):** `60%` `score_calidad_colegios` + `15%` `score_acceso_colegios` + `15%` `score_edu_jardines` + `10%` `score_edu_salas_cuna`.
* **`score_salud` (micro):** `65%` `score_sal_primaria` + `35%` `score_sal_urgencia` (con variantes `Todos / Público (FONASA) / Privado (Clínicas)`).
* **`score_servicios` (micro):** `35%` `score_serv_parques` (borde real + `ha` verdes `1 km`) + `30%` `score_serv_super` + `20%` `score_serv_farma` + `15%` `score_serv_barrio` (`800 m`).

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
12. **DTPM GTFS (`GTFS_20261114_v2.zip`):** usa offsets `00:00:00` en `stop_times.txt` + `frequencies.txt` (`service_id='L'`, `headway_secs`) y `route_type=0` (`route_id='MTN'`) para **EFE Tren Nos**. Calcular `salidas_punta_1h` desde el solape de `[27000, 30600]` en `frequencies.txt` (no leyendo horas absolutas de `stop_times.txt`) y deduplicar plataformas `Andén 1/2` a `10` estaciones.
13. **Filtro DEIS Dental:** No excluir `"dental"` a ciegas en el nombre porque `19` centros reales de atención médica son `"Centro Médico y Dental"` (MegaSalud, RedSalud, Arauco Salud). Excluir solo `"dental"` en `tipo_norm`, `"sapu dental"` o `"dental"` sin `"medico"` en el nombre.
14. **Limpieza idempotente en Supabase tras reducir hexágonos/POIs:** `04_load_supabase.py` genera `05_cleanup_stale.sql` (`DELETE ... WHERE NOT (id = ANY(...))`) para eliminar hexágonos despoblados y POIs excluidos de cargas anteriores. `user_properties.hex_id` tiene `ON DELETE SET NULL` y el frontend hace fallback con `findNearestHexagon`.
15. **PowerShell 5.1 + Python inline:** Para scripts Python multilínea en PowerShell, usar here-strings con comilla simple (`@' ... '@ | python -`) en lugar de `-c "..."`.
16. **Next.js 16.5.3 `__next_metadata_boundary__` vs extensiones de navegador + glifos PBF CARTO:**
    * Extensiones o webviews que insertan `<div style="display: contents">` al inicio de `document.body` antes de `hydrateRoot` rompen el matching de `<div hidden>` (`__next_metadata_boundary__`). Se resuelve con `<Script id="hydration-guard" strategy="beforeInteractive">` en `web/src/app/layout.tsx` (mueve esos nodos al final de `body`, donde React `HostSingleton` los ignora) + `suppressHydrationWarning` en `<html>`/`<body>`.
    * Los tiles de glifos PBF de CARTO Positron devuelven `404` para rangos emoji (`U+1F4CD` / `128000-128255.pbf`); usar etiquetas de texto plano (ej. `[Destino]`).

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

### C. Próximos pasos sugeridos
* **Publicar v2 en Vercel:** revisar localmente (`npm run dev -- -p 3000`) y, cuando el usuario lo apruebe, hacer `git push origin main` para desplegar v2 en `https://hogar-santiago.vercel.app`.
* **Tráfico en vivo (opcional futuro):** cuando se requiera, implementar el Route Handler server-side `web/src/app/api/traffic-matrix/route.ts` siguiendo el contrato de `web/src/lib/liveTraffic.ts` (Google Maps Platform Routes API v2 `TRAFFIC_AWARE_OPTIMAL`, caché por celda y `NEXT_PUBLIC_LIVE_TRAFFIC_ENABLED=true`).
* **Pulidos menores opcionales:** revisar en viewport apilado (`< 1024px`) que la barra inferior `Comparar (N)` no roce la leyenda (`bottom-8 right-12`) y compactar `pdfReport.ts` si se busca fijar exactamente 2 páginas.
