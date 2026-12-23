# Arquitectura — Comparador Territorial Gran Santiago (v2)

## 1. Visión y Alcance
Herramienta personal de decisión territorial para el **Gran Santiago (37 comunas)** que permite explorar, filtrar y comparar zonas —y propiedades específicas ingresadas por el usuario— según lo que realmente prioriza cada persona.

* **Enfoque:** No compite como portal de avisos inmobiliarios; actúa como una **capa de inteligencia de barrio** personalizada.
* **Doble escala (Macro ↔ Micro) sin zonas despobladas:**
  * **Macro (Comunas):** Vista general de las 37 comunas del Gran Santiago con estadísticas oficiales comunales (seguridad ENUSC/CEAD, precios base referenciales, promedios sobre hexágonos habitados y centroide urbano en el hexágono habitado más cercano a la mediana).
  * **Micro (Grilla hexagonal habitada):** **`1.696` celdas hexagonales** (`~450 m` de radio, desde `2.982` candidatos) retenidas únicamente donde existe tejido residencial/SII `H`/`X` o equipamiento urbano (se excluyen cerros/cordillera, zonas rurales sin tejido y pistas/aeroways del aeropuerto SCL). Todas las 37 comunas retienen al menos `13` hexágonos habitados.
  * En la app web, el cambio entre Macro y Micro se realiza **automáticamente con el zoom del mapa** más un botón manual (*Automático / Comunas / Micro-zonas*).
* **Escalabilidad:** Operación actual 100% gratuita (`$0`) y offline para cálculos de ruteo, respaldada por **Supabase (Postgres + PostGIS + RLS + Auth opcional)** y desplegada en Vercel.

---

## 2. Cobertura Territorial — 37 Comunas del Gran Santiago
1. **Provincia de Santiago (32):** Cerrillos, Cerro Navia, Conchalí, El Bosque, Estación Central, Huechuraba, Independencia, La Cisterna, La Florida, La Granja, La Pintana, La Reina, Las Condes, Lo Barnechea, Lo Espejo, Lo Prado, Macul, Maipú, Ñuñoa, Pedro Aguirre Cerda, Peñalolén, Providencia, Pudahuel, Quilicura, Quinta Normal, Recoleta, Renca, San Joaquín, San Miguel, San Ramón, Santiago, Vitacura.
2. **Área Metropolitana expandida (5):** Puente Alto, San Bernardo, Padre Hurtado, Colina, Lampa.

---

## 3. Las 6 Dimensiones de Evaluación + Submenús Ajustables (0–100)
Cada dimensión produce un sub-puntaje normalizado entre `0` y `100` (donde `100` es mejor). Además de los 6 sliders principales, cada dimensión ofrece un acordeón **`▾ Ajustar detalle`** que recalcula los sub-puntajes dinámicamente en el cliente (y se persiste en `saved_profiles.sub_config`):

| Dimensión | Composición por defecto y sub-ajustes | Fuente principal | Nivel |
| :--- | :--- | :--- | :--- |
| `precio` | Curva suave v2 (`<=70%`: `100→92`; `70–100%`: `92→72`; `100–130%`: `72→25`; `130–165%`: `25→0`). Submenú: **Gastos Comunes** (`CLP/m²` en depto) y **Simulador de Dividendo Hipotecario** en Compra (Pie %, Plazo, Tasa UF + %). | Pieza A (`reference_prices_santiago.json` + SII 2026) | Comuna + Micro |
| `seguridad` | **45%** percepción ENUSC 2024 SAE + **25%** violentos graves CEAD 2025 (homicidios + lesiones graves) + **30%** portonazos y robo en vivienda CEAD 2025. Micro: ancla comunal + modulación intra-comunal S.T.O.P. `±15 pts` (intensidad ajustable `0–100%`). | INE (ENUSC 2024 SAE) + CEAD 2025 + Carabineros S.T.O.P. + Plan Cuadrante RM | Comuna + Micro |
| `transporte` | **42%** Metro L1–L6 (`126` est., `17` comb.) + EFE Tren Nos (`10` est., bip!) + **23%** buses Red en hora punta (`07:30–08:30`, GTFS `frequencies.txt`) + **18%** auto/autopistas/tacos sobre grafo vial OSM a 4 polos laborales + **10%** red de ciclovías (`702,5 km`) + **7%** proyectos futuros (`69` est.: Metro L7/Ext.L6/L8/L9, Tren Melipilla y Tren Batuco). Integrable con widget **"Mi trabajo / estudio"**. | OSM + GTFS DTPM (`frequencies.txt`) + cartera futura | Micro |
| `educacion` | **60%** calidad académica colegios K-12 (PAES 2026 + SNED 2026–2027) + **15%** acceso/oferta K-12 (`2 km`) + **15%** jardines y Pre-K/K (`ENS=10` en colegios + OSM) + **10%** salas cuna (`769` con SC). | MINEDUC 2026 + PAES/SNED + IDE Chile Parvularia 2025 + OSM | Micro |
| `salud` | Selector **Todos / Público (FONASA) / Privado (Clínicas)** + **65%** atención primaria/centros (`1,5 km`) + **35%** urgencias/hospitales (`2 km`). Excluye clínicas dentales puras (`Centro Dental` / `SAPU Dental`), laboratorios, diálisis, Gendarmería, FF.AA. y virtuales (mantiene `Centro Médico y Dental` reales). | DEIS / MINSAL (`datos.gob.cl`) | Micro |
| `servicios` | **35%** parques por **polígono real** (`0 m` si solapa/borde + distancia al borde exterior + hectáreas verdes en `1 km`, fusión `<= 200 m`) + **30%** supermercados (`1 km`) + **20%** farmacias (`1 km`) + **15%** **Vida de Barrio** (ferias libres, comercio de barrio y deporte/cultura en `800 m`). | OpenStreetMap (Overpass API) | Micro |

### Integraciones Ligeras v2 (sin agregar ejes extra al Radar)
* **Tiempo puerta a puerta ("Mi trabajo / estudio", hasta 2 destinos):** Dijkstra inverso con min-heap binario (`< 10 ms`) en el cliente sobre `commute_graph.json` (`550,5 KB`: grafo vial OSM con `6.070` nodos / `12.995` aristas dirigidas + grafo TP GTFS con `2.603` super-nodos / `8.611` aristas dirigidas). Permite elegir `TP` o `Auto punta`, integrar al puntaje de Transporte y aplicar tope máximo de minutos.
* **Sellos Ambientales (pasivos en ficha, comparador y PDF):** Calidad del aire **`MP2,5`** anual (`SINCA MMA`, interpolación IDW 3 estaciones), exposición a **ruido** (autopistas/troncales/primarias y cono aéreo aeropuerto SCL) y cercanía `< 600 m` a traza referencial **Falla San Ramón**.
* **Inversión y Plusvalía (contextual, solo modo `Compra`):** *Cap Rate* bruto estimado (`%`), variación avalúo de suelo SII `2022→2026` (`sii_plusvalia_suelo_pct`), dividendo mensual estimado y catalizador de estación futura Metro/EFE (`<= 1,2 km`).

---

## 4. Estrategia de Precios (Sin *scraping* a portales)
Para evitar bloqueos técnicos, datos ruidosos y riesgos legales por términos de servicio de portales inmobiliarios, se combinan dos piezas:

### Pieza A — Valores Referenciales por Zona (Estimados)
* Tabla base editable (`pipeline/data/reference_prices_santiago.json`) con valores referenciales de mercado 2025–2026 por comuna: `venta_uf_m2_depto`, `venta_uf_m2_casa`, `arriendo_clp_m2_depto`, `arriendo_clp_m2_casa` y `uf_clp_referencia`.
* **Ajuste micro-zonal SII Reavalúo 2026 (diferenciado):** Dentro de cada comuna se aplican multiplicadores distintos para **Depto** (`0.75` a `1.32`) y **Casa** (`0.65` a `1.48`), normalizados a media `1.00`, derivados del valor unitario de suelo (`VUT`), Categoría Constructiva (`Y`) y Densificación (`Z`) de las Áreas Homogéneas del SII (Reavalúo No Agrícola 2026), con filtro residencial `H`/`X`, acotamiento comercial `C`, fallback `2022` multiplicado por el ratio empírico `2026/2022 = 1.3403` (`+34,0%`, `n = 145` pares idénticos) e interpolación IDW en polígonos no residenciales.
* Toda cifra derivada de la Pieza A se etiqueta explícitamente en la interfaz y en los documentos PDF como **valor referencial estimado**.

### Pieza B — "Evaluar Mis Propiedades"
* El usuario ingresa/edita manualmente propiedades reales que está cotizando (ubicación/dirección, precio, m², tipología, link).
* El sistema cruza la propiedad contra la grilla hexagonal para evaluar su entorno real y compara su precio/m² contra el valor referencial del sector.

---

## 5. Integración Futura de Tráfico en Vivo (Google Routes API v2)
Actualmente el sistema opera en **modo gratuito (`$0`)** usando `OfflineOsmGtfsTrafficProvider` sobre `commute_graph.json`. Para habilitar tráfico en tiempo real cuando sea necesario, el contrato y payload de referencia ya están registrados en [`web/src/lib/liveTraffic.ts`](../web/src/lib/liveTraffic.ts):

* **API recomendada:** Google Maps Platform **Routes API v2** (`POST https://routes.googleapis.com/distanceMatrix/v2:computeRouteMatrix`) con `routingPreference: "TRAFFIC_AWARE_OPTIMAL"` para `DRIVE` y `travelMode: "TRANSIT"` para transporte público. *(No usar `DistanceMatrixService` ni `DirectionsService` legadas, deshabilitadas desde marzo 2025.)*
* **Arquitectura segura (proxy server-side):** **Nunca** invocar `googleapis.com` desde el navegador. Implementar un Route Handler server-side (ej. `web/src/app/api/traffic-matrix/route.ts`) que lea `process.env.GOOGLE_MAPS_API_KEY`, restrinja orígenes/destinos y devuelva `{ durationPeakSec, durationFreeSec, congestionExtraPct, source: "google_routes_live" }`.
* **Control de costos y caché:** Limitar las consultas en vivo a finalistas de Pieza B o destinos seleccionados, aplicando caché por `(hex_id, dest_hash, franja_horaria)` en Supabase o Runtime Cache.
* **Cumplimiento y activación:** Restringir la API key por API e IP/referrer en Google Cloud Billing y sujetarse a `https://cloud.google.com/maps-platform/terms`. La clase placeholder `GoogleRoutesLiveTrafficProvider` permanece deshabilitada (`isAvailable() => false`) hasta implementar el Route Handler y activar `NEXT_PUBLIC_LIVE_TRAFFIC_ENABLED=true`.

---

## 6. Estructura del Repositorio
```text
d:\Hogar\
├── docs\
│   ├── ARQUITECTURA.md               # Este documento
│   └── HANDOFF.md                    # Continuidad entre chats
├── pipeline\
│   ├── data\
│   │   ├── future_transit_santiago.json  # Estaciones futuras Metro L7-L9 / EFE Melitrén y Batuco
│   │   ├── reference_prices_santiago.json
│   │   ├── raw\                      # Descargas crudas cacheadas (ignoradas por Git)
│   │   └── processed\                # GeoJSON optimizados, commute_graph.json y metadata.json
│   ├── sql\
│   │   ├── 001_postgis_schema.sql    # Esquema base PostGIS + RLS + RPC espacial (sincronizado v2)
│   │   └── 002_multimodal_and_subscores.sql  # Migración incremental v2 aplicada en Supabase
│   └── src\
│       ├── 01_fetch_raw.py           # Descarga y caché (incluye GTFS DTPM, SINCA, polígonos OSM)
│       ├── v2_layers.py              # Máscara poblada, parques poligonales, grafos vial/TP, ambiente
│       ├── 02_build_datasets.py      # Ensamblaje v2, sub-puntajes, GeoJSON y commute_graph.json
│       ├── 03_validate.py            # Validación automatizada v1 + v2 (80+ controles)
│       └── 04_load_supabase.py       # Exporta/carga Supabase + 05_cleanup_stale.sql
└── web\                              # App Next.js 16 + MapLibre GL v6
```

---

## 7. Backlog Futuro (Opcional)
1. **Datos reales de transacciones (CBR / alianzas corredoras / crowdsourcing verificado):** Reemplazar gradualmente el ancla referencial Pieza A por cierres escriturados.
2. **SIMCE directo por grado / Categoría de Desempeño:** Integrar cuando el servidor Alfresco de la Agencia de Calidad vuelva a estar operativo.
3. **Tráfico en vivo opcional (Google Routes API v2):** Activar `/api/traffic-matrix` solo para comparar finalistas de Pieza B en hora punta real.
4. **Ruta comercial:** B2C freemium (informes PDF avanzados, perfiles ilimitados) o B2B (corredoras/relocation marca blanca).
