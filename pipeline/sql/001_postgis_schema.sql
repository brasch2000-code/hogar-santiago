-- Esquema Supabase / PostGIS — Comparador Territorial Gran Santiago
-- Preparado para Fase 4 (migración desde archivos GeoJSON locales a Postgres + PostGIS).
-- Script idempotente: puede ejecutarse múltiples veces sin perder estructura.

create extension if not exists postgis;

-- 1. Macro: 37 comunas del Gran Santiago
create table if not exists public.comunas (
  cod_comuna integer primary key,
  nombre text not null,
  provincia text not null,
  region text not null default 'Región Metropolitana de Santiago',
  area_km2 numeric(10, 3),
  geom geometry(MultiPolygon, 4326) not null,
  centroide geometry(Point, 4326),
  -- Métricas de seguridad (ENUSC INE SAE + CEAD)
  cead_periodo text,
  enusc_periodo text,
  enusc_vhdv_pct numeric(5, 2),
  delitos_total integer,
  delitos_tasa_100k numeric(10, 2),
  dmcs_tasa_100k numeric(10, 2),
  homicidios_tasa_100k numeric(8, 2),
  lesiones_graves_tasa_100k numeric(8, 2),
  score_enusc numeric(5, 2),
  score_gravedad_cead numeric(5, 2),
  score_seguridad numeric(5, 2),
  seguridad_micro_min numeric(5, 2),
  seguridad_micro_max numeric(5, 2),
  stop_robos_violencia_12m integer default 0,
  stop_lesiones_12m integer default 0,
  stop_robos_fuerza_12m integer default 0,
  stop_hurtos_12m integer default 0,
  -- Sub-puntajes agregados (0-100)
  score_transporte numeric(5, 2),
  score_calidad_colegios numeric(5, 2),
  score_acceso_colegios numeric(5, 2),
  score_colegios numeric(5, 2),
  score_parvularia numeric(5, 2),
  score_educacion numeric(5, 2),
  score_salud numeric(5, 2),
  score_servicios numeric(5, 2),
  -- Conteos y distancias agregadas
  metro_dist_mediana_m integer,
  estaciones_metro_total integer default 0,
  colegios_total integer default 0,
  colegios_regulares_total integer default 0,
  colegios_evaluados_total integer default 0,
  colegios_alto_total integer default 0,
  colegios_excelencia_total integer default 0,
  colegios_paes_prom numeric(6, 1),
  colegios_sned_prom numeric(5, 1),
  jardines_total integer default 0,
  salas_cuna_total integer default 0,
  salud_total integer default 0,
  supermercados_total integer default 0,
  farmacias_total integer default 0,
  parques_total integer default 0,
  hex_count integer default 0,
  sii_vut_mediana_uf_m2 numeric(6, 1),
  sii_ah_count integer default 0,
  updated_at timestamptz not null default now()
);

create index if not exists idx_comunas_geom on public.comunas using gist (geom);

-- 2. Micro: Grilla hexagonal (~450 m de radio) sobre el área urbana
create table if not exists public.hexagons (
  hex_id text primary key,
  cod_comuna integer not null references public.comunas(cod_comuna) on delete cascade,
  geom geometry(Polygon, 4326) not null,
  centroide geometry(Point, 4326) not null,
  -- Métricas espaciales reales
  metro_dist_m integer,
  metro_cercano text,
  metro_cercano_comb boolean default false,
  metro_1km integer default 0,
  metro_comb_dist_m integer,
  metro_comb_cercano text,
  metro_comb_1km integer default 0,
  paraderos_500m integer default 0,
  colegios_1km integer default 0,
  colegios_pagados_1km integer default 0,
  colegios_subv_1km integer default 0,
  colegios_mun_1km integer default 0,
  colegios_regulares_2km integer default 0,
  colegios_alto_2km integer default 0,
  colegios_excelencia_2km integer default 0,
  colegios_paes_prom numeric(6, 1),
  colegios_sned_prom numeric(5, 1),
  mejor_colegio_cercano text,
  mejor_colegio_dist_m integer,
  mejor_colegio_calidad numeric(5, 1),
  mejor_colegio_paes numeric(6, 1),
  jardin_dist_m integer,
  jardin_cercano text,
  jardines_1km integer default 0,
  salas_cuna_1km integer default 0,
  salud_dist_m integer,
  salud_cercano text,
  salud_1500m integer default 0,
  urgencia_2km integer default 0,
  supermercados_1km integer default 0,
  farmacias_1km integer default 0,
  parques_1km integer default 0,
  -- Métricas de seguridad heredadas de comuna
  enusc_vhdv_pct numeric(5, 2),
  homicidios_tasa_100k numeric(8, 2),
  lesiones_graves_tasa_100k numeric(8, 2),
  dmcs_tasa_100k numeric(10, 2),
  -- Sub-puntajes (0-100)
  score_transporte numeric(5, 2) not null,
  score_calidad_colegios numeric(5, 2) not null,
  score_acceso_colegios numeric(5, 2) not null,
  score_colegios numeric(5, 2) not null,
  score_parvularia numeric(5, 2) not null,
  score_educacion numeric(5, 2) not null,
  score_salud numeric(5, 2) not null,
  score_servicios numeric(5, 2) not null,
  score_seguridad numeric(5, 2) not null,
  score_seguridad_comuna numeric(5, 2),
  delta_seguridad_stop numeric(5, 1) default 0.0,
  stop_nivel_relativo text,
  stop_robos_violencia_12m integer default 0,
  stop_lesiones_12m integer default 0,
  stop_robos_fuerza_12m integer default 0,
  stop_hurtos_12m integer default 0,
  cuadrante_nombre text,
  comisaria_nombre text,
  score_enusc numeric(5, 2),
  score_gravedad_cead numeric(5, 2),
  -- Factores relativos de precio micro-zonal SII Reavalúo 2026 (media 1.00 dentro de cada comuna)
  factor_micro_precio numeric(5, 3) not null default 1.000,
  factor_micro_precio_depto numeric(5, 3) not null default 1.000,
  factor_micro_precio_casa numeric(5, 3) not null default 1.000,
  sii_ah_codigo text,
  sii_vut_clp_m2 integer,
  sii_vut_uf_m2 numeric(6, 1),
  sii_cat_constructiva text,
  sii_densidad text,
  sii_ah_origen text,
  updated_at timestamptz not null default now()
);

create index if not exists idx_hexagons_geom on public.hexagons using gist (geom);
create index if not exists idx_hexagons_centroide on public.hexagons using gist (centroide);
create index if not exists idx_hexagons_cod_comuna on public.hexagons (cod_comuna);

-- 3. Precios desacoplados (permite enchufar fuentes reales futuras sin tocar geometrías)
create table if not exists public.zone_prices (
  id bigserial primary key,
  scope text not null check (scope in ('comuna', 'hexagon')),
  cod_comuna integer not null references public.comunas(cod_comuna) on delete cascade,
  hex_id text references public.hexagons(hex_id) on delete cascade,
  fuente text not null,                      -- ej. 'referencia_pieza_a', 'sii_areas_homogeneas', 'cbr_licenciado'
  es_estimado_referencial boolean not null default true,
  periodo text not null,                     -- ej. '2026-12'
  uf_clp_referencia numeric(10, 2),
  venta_uf_m2_depto numeric(8, 2),
  venta_uf_m2_casa numeric(8, 2),
  arriendo_clp_m2_depto numeric(10, 2),
  arriendo_clp_m2_casa numeric(10, 2),
  created_at timestamptz not null default now(),
  constraint chk_scope_hex check (
    (scope = 'comuna' and hex_id is null) or (scope = 'hexagon' and hex_id is not null)
  )
);

create index if not exists idx_zone_prices_lookup on public.zone_prices (scope, cod_comuna, periodo);
create index if not exists idx_zone_prices_hex on public.zone_prices (hex_id) where hex_id is not null;

-- 4. Puntos de interés (Metro, Salud, Educación, Supermercados, Farmacias, Parques)
create table if not exists public.pois (
  poi_id text primary key,
  cod_comuna integer references public.comunas(cod_comuna) on delete set null,
  categoria text not null check (categoria in (
    'metro', 'hospital_clinica', 'urgencia_sapu_sar', 'cesfam_consultorio',
    'colegio', 'parvularia', 'supermercado', 'farmacia', 'parque'
  )),
  subcategoria text,                         -- ej. dependencia escolar o líneas de metro
  nombre text not null,
  fuente text not null,
  metadata jsonb not null default '{}'::jsonb,
  geom geometry(Point, 4326) not null,
  updated_at timestamptz not null default now()
);

create index if not exists idx_pois_geom on public.pois using gist (geom);
create index if not exists idx_pois_categoria on public.pois (categoria);
create index if not exists idx_pois_cod_comuna on public.pois (cod_comuna);

-- 5. Pieza B: Propiedades evaluadas manualmente por el usuario (Fase 3)
create table if not exists public.user_properties (
  id uuid primary key default gen_random_uuid(),
  user_id uuid,                              -- auth.users.id cuando se active Supabase Auth
  titulo text not null,
  direccion text,
  operacion text not null check (operacion in ('arriendo', 'venta')),
  tipologia text not null check (tipologia in ('depto', 'casa')),
  precio_moneda text not null check (precio_moneda in ('CLP', 'UF')),
  precio_valor numeric(14, 2) not null,
  superficie_m2 numeric(8, 2) not null check (superficie_m2 > 0),
  dormitorios integer,
  banos integer,
  url_referencia text,
  notas text,
  hex_id text references public.hexagons(hex_id) on delete set null,
  cod_comuna integer references public.comunas(cod_comuna) on delete set null,
  geom geometry(Point, 4326) not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_user_properties_geom on public.user_properties using gist (geom);
create index if not exists idx_user_properties_user on public.user_properties (user_id);

-- 6. Perfiles y ponderaciones guardadas por usuario
create table if not exists public.saved_profiles (
  id uuid primary key default gen_random_uuid(),
  user_id uuid,
  nombre text not null,
  operacion text not null check (operacion in ('arriendo', 'venta')),
  tipologia text not null check (tipologia in ('depto', 'casa')),
  presupuesto_max numeric(14, 2),
  superficie_min_m2 numeric(8, 2),
  pesos jsonb not null,                      -- {precio, seguridad, transporte, educacion, salud, servicios}
  zonas_favoritas jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_saved_profiles_user on public.saved_profiles (user_id);
