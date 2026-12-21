# Arquitectura — Comparador Territorial Gran Santiago

## 1. Visión y Alcance Inicial
Herramienta personal de decisión territorial para el **Gran Santiago (37 comunas)** que permite explorar, filtrar y comparar zonas —y propiedades específicas ingresadas por el usuario— según lo que realmente prioriza cada persona.

* **Enfoque:** No compite como portal de avisos inmobiliarios; actúa como una **capa de inteligencia de barrio** personalizada.
* **Doble escala (Macro ↔ Micro):**
  * **Macro (Comunas):** Vista general de las 37 comunas del Gran Santiago con estadísticas oficiales comunales (seguridad CEAD, precios base referenciales y promedios agregados).
  * **Micro (Grilla hexagonal):** Celdas hexagonales regulares (~450 m de radio) que capturan la heterogeneidad real dentro de cada comuna (cercanía a Metro, paraderos, colegios, salud, supermercados, farmacias y parques).
  * En la app web (Fase 2), el cambio entre Macro y Micro se realiza **automáticamente con el zoom del mapa** más un botón manual (*Automático / Comunas / Micro-zonas*).
* **Escalabilidad:** Desarrollo inicial 100% local y costo \$0, pero con estructura de datos y esquema SQL preparados para migrar a **Supabase (Postgres + PostGIS)** y habilitar usuarios, persistencia en nube y eventual comercialización.

---

## 2. Cobertura Territorial — 37 Comunas del Gran Santiago
1. **Provincia de Santiago (32):** Cerrillos, Cerro Navia, Conchalí, El Bosque, Estación Central, Huechuraba, Independencia, La Cisterna, La Florida, La Granja, La Pintana, La Reina, Las Condes, Lo Barnechea, Lo Espejo, Lo Prado, Macul, Maipú, Ñuñoa, Pedro Aguirre Cerda, Peñalolén, Providencia, Pudahuel, Quilicura, Quinta Normal, Recoleta, Renca, San Joaquín, San Miguel, San Ramón, Santiago, Vitacura.
2. **Área Metropolitana expandida (5):** Puente Alto, San Bernardo, Padre Hurtado, Colina, Lampa.

---

## 3. Las 6 Dimensiones de Evaluación (Sub-puntajes 0–100)
Cada dimensión produce un sub-puntaje normalizado entre `0` y `100` (donde `100` es mejor). El puntaje total de cada zona se calcula dinámicamente en el cliente según los pesos (*sliders*) que defina el usuario:

| Dimensión | Qué mide | Fuente principal | Nivel |
| :--- | :--- | :--- | :--- |
| `precio` | Asequibilidad relativa frente al presupuesto máximo y m² deseados (arriendo CLP o compra UF, casa/depto) | Pieza A (`reference_prices_santiago.json` + ajuste micro) | Comuna + Micro |
| `seguridad` | Índice compuesto: **65% ENUSC 2024 SAE** (% hogares residentes victimizados por delitos violentos, corrige cifra negra y población flotante) + **35% gravedad CEAD 2025** (homicidios + lesiones graves por 100k hab.). Se exponen todos los valores crudos y tasa DMCS | INE (ENUSC 2024 SAE) + CEAD (2025) | Comuna |
| `transporte` | **45%** distancia al Metro más cercano + **25%** distancia a una de las **17 estaciones de combinación** + **10%** densidad de estaciones en 1 km (doble peso a combinación) + **20%** paraderos de bus Red en 500 m | OpenStreetMap (Overpass API) | Micro |
| `educacion` | **65% colegios** (cantidad y diversidad municipal/SLEP, subv., pagado en 1 km) + **35% jardines infantiles y salas cuna** (distancia al más cercano, jardines y salas cuna en 1 km) | MINEDUC 2026 + Geoportal IDE Chile (MINEDUC / JUNJI / Integra) + Resumen Parvularia 2025 | Micro |
| `salud` | Distancia al centro de salud más cercano, densidad en 1,5 km y cercanía a urgencias/hospitales/clínicas en 2 km | DEIS / MINSAL (`datos.gob.cl`) | Micro |
| `servicios` | Acceso en radio de 1 km a supermercados, farmacias y parques con nombre | OpenStreetMap (Overpass API) | Micro |

---

## 4. Estrategia de Precios (Sin *scraping* a portales)
Para evitar bloqueos técnicos, datos ruidosos y riesgos legales por términos de servicio de portales inmobiliarios, la v1 combina dos piezas:

### Pieza A — Valores Referenciales por Zona (Estimados)
* Tabla base editable (`pipeline/data/reference_prices_santiago.json`) con valores referenciales de mercado 2025–2026 por comuna: `venta_uf_m2_depto`, `venta_uf_m2_casa`, `arriendo_clp_m2_depto`, `arriendo_clp_m2_casa` y `uf_clp_referencia`.
* **Ajuste micro-zonal SII Reavalúo 2026 (diferenciado):** Dentro de cada comuna se aplican multiplicadores distintos para **Depto** (`0.75` a `1.32`) y **Casa** (`0.65` a `1.48`), normalizados a media `1.00`, derivados del valor unitario de suelo (`VUT`), Categoría Constructiva (`Y`) y Densificación (`Z`) de las Áreas Homogéneas del SII (Reavalúo No Agrícola 2026), con filtro residencial `H`/`X`, acotamiento comercial `C` e interpolación IDW en polígonos no residenciales.
* Toda cifra derivada de la Pieza A se etiqueta explícitamente en la interfaz y en los documentos PDF como **valor referencial estimado**.

### Pieza B — "Evaluar Mis Propiedades" (Fase 3)
* El usuario ingresa manualmente propiedades reales que está cotizando (ubicación/dirección, precio, m², tipología, link).
* El sistema cruza la propiedad contra la grilla hexagonal para evaluar su entorno real y compara su precio/m² contra el valor referencial del sector.

---

## 5. Estructura del Repositorio
```text
d:\Hogar\
├── docs\
│   └── ARQUITECTURA.md
├── pipeline\
│   ├── data\
│   │   ├── raw\                      # Descargas crudas cacheadas (ignoradas por Git)
│   │   ├── processed\                # GeoJSON optimizados + metadata.json para la web
│   │   └── reference_prices_santiago.json
│   ├── sql\
│   │   └── 001_postgis_schema.sql    # Esquema Supabase/PostGIS listo para Fase 4
│   └── src\
│       ├── 01_fetch_raw.py           # Descarga y caché de fuentes abiertas
│       ├── 02_build_datasets.py      # Limpieza, grilla H3/hex, cKDTree, scores y GeoJSON
│       └── 03_validate.py            # Validación automatizada y tabla resumen
└── web\                              # App Next.js + MapLibre GL JS (Fase 2)
```

---

## 6. Backlog y Decisiones Pendientes

### Prioridades de mejora de datos (detectadas tras validar la Fase 2)
1. **Calidad de colegios (no solo cercanía/cantidad):** Cruzar resultados **SIMCE**, **PAES** y **Categoría de Desempeño** (Agencia de Calidad de la Educación) sobre cada código `RBD` de MINEDUC para diferenciar desempeño académico y no solo densidad escolar.
2. **Sectorización micro de seguridad:** Complementar el índice comunal `ENUSC 2024 + CEAD 2025` con granularidad intra-comunal (cuadrantes **STOP de Carabineros**, reportes municipales o zonas censales/policiales) para distinguir diferencias reales dentro de una misma comuna.
3. **Mejores datos de precios:** Calibrar la Pieza A con capas de **Áreas Homogéneas del SII** y evaluar fuentes reales de cierre (ver estrategias abajo).

### Pendiente — Estrategias futuras para datos reales de precios
1. **Áreas Homogéneas del SII:** Incorporar capas de avalúo fiscal por micro-sector para calibrar con precisión real la distribución interna de precios dentro de cada comuna (reemplazando el proxy de accesibilidad actual).
2. **Proveedores licenciados de transacciones reales (CBR):** Integrar cierres escriturados del Conservador de Bienes Raíces (ej. vía APIs/convenios comerciales en Chile) para pasar de precios de referencia a precios reales transados.
3. **Alianzas con corredoras e inmobiliarias:** Ofrecer la herramienta y el generador de informes a corredoras a cambio de alimentar inventarios verificados.
4. **Aporte colaborativo (*crowdsourcing*):** Permitir que usuarios registren valores reales de arriendo/compra verificados de forma anónima, calibrando la base con moderación estadística.

### Ruta de comercialización (si el uso personal valida valor)
* **B2C Freemium:** Mapa y exploración gratuitos; pago único bajo por informes PDF comparativos avanzados o perfiles ilimitados.
* **B2B (mayor recurrencia):** Suscripción mensual para corredores de propiedades, asesores de inversión y empresas de *relocation* con informes marca blanca (logo propio) y API/datos reales de precios.
* **Enriquecimiento opcional (Google Maps Platform):** Tiempos de traslado reales en auto/transporte público en hora punta y calificaciones de comercios/servicios en planes avanzados.
