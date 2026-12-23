-- Esquema Supabase / PostGIS — Comparador Territorial Gran Santiago
-- Fase 4: migración desde archivos GeoJSON locales a Postgres + PostGIS con RLS y RPC espacial.
-- Script idempotente: puede ejecutarse múltiples veces sin perder estructura.

create schema if not exists extensions;
create extension if not exists postgis with schema extensions;

-- 1. Macro: 37 comunas del Gran Santiago
create table if not exists public.comunas (
  cod_comuna integer primary key,
  nombre text not null,
  provincia text not null,
  region text not null default 'Región Metropolitana de Santiago',
  area_km2 numeric(10, 3),
  poblacion integer,
  geom extensions.geometry(MultiPolygon, 4326) not null,
  centroide extensions.geometry(Point, 4326),
  -- Métricas de seguridad (ENUSC INE SAE + CEAD)
  cead_periodo text,
  enusc_periodo text,
  enusc_vhdv_pct numeric(5, 2),
  delitos_total integer,
  delitos_dmcs integer,
  delitos_tasa_100k numeric(10, 2),
  dmcs_tasa_100k numeric(10, 2),
  violencia_tasa_100k numeric(10, 2),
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
  -- v2: seguridad vehicular/residencial, multimodal, sub-scores, inversión y ambiente
  portonazos_tasa_100k numeric(8, 2),
  robo_vivienda_tasa_100k numeric(8, 2),
  score_seg_vehicular_resid numeric(5, 2),
  score_trans_metro_tren numeric(5, 2),
  score_trans_bus numeric(5, 2),
  score_trans_auto numeric(5, 2),
  score_trans_bici numeric(5, 2),
  score_trans_futuro numeric(5, 2),
  score_edu_jardines numeric(5, 2),
  score_edu_salas_cuna numeric(5, 2),
  score_sal_primaria numeric(5, 2),
  score_sal_urgencia numeric(5, 2),
  score_sal_primaria_pub numeric(5, 2),
  score_sal_urg_pub numeric(5, 2),
  score_sal_primaria_priv numeric(5, 2),
  score_sal_urg_priv numeric(5, 2),
  score_serv_parques numeric(5, 2),
  score_serv_super numeric(5, 2),
  score_serv_farma numeric(5, 2),
  score_serv_barrio numeric(5, 2),
  auto_min_centro_punta numeric(5, 1),
  auto_min_sanhattan_punta numeric(5, 1),
  auto_taco_extra_pct numeric(5, 1),
  ciclovia_km_prom numeric(6, 2),
  sii_plusvalia_suelo_pct numeric(6, 1),
  cap_rate_bruto_depto_pct numeric(5, 2),
  cap_rate_bruto_casa_pct numeric(5, 2),
  aire_mp25_anual numeric(5, 1),
  alerta_aire text,
  updated_at timestamptz not null default now()
);

create index if not exists idx_comunas_geom on public.comunas using gist (geom);

-- 2. Micro: Grilla hexagonal (~450 m de radio) sobre el área urbana
create table if not exists public.hexagons (
  hex_id text primary key,
  cod_comuna integer not null references public.comunas(cod_comuna) on delete cascade,
  geom extensions.geometry(Polygon, 4326) not null,
  centroide extensions.geometry(Point, 4326) not null,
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
  -- v2: seguridad vehicular/residencial, multimodal, parques poligonales, sub-scores, inversión y ambiente
  portonazos_tasa_100k numeric(8, 2),
  robo_vivienda_tasa_100k numeric(8, 2),
  score_seg_vehicular_resid numeric(5, 2),
  tren_dist_m integer,
  tren_cercano text,
  buses_punta_1h_500m integer default 0,
  rutas_punta_500m integer default 0,
  autopista_dist_m integer,
  autopista_cercana text,
  auto_min_centro_punta numeric(5, 1),
  auto_min_sanhattan_punta numeric(5, 1),
  auto_taco_extra_pct numeric(5, 1),
  ciclovia_dist_m integer,
  ciclovia_km_1km numeric(5, 2) default 0,
  futuro_estacion_cercana text,
  futuro_linea_cercana text,
  futuro_dist_m integer,
  parque_dist_m integer,
  parque_cercano text,
  parques_ha_1km numeric(6, 2) default 0,
  ferias_800m integer default 0,
  comercios_barrio_800m integer default 0,
  deporte_cultura_800m integer default 0,
  score_trans_metro_tren numeric(5, 2),
  score_trans_bus numeric(5, 2),
  score_trans_auto numeric(5, 2),
  score_trans_bici numeric(5, 2),
  score_trans_futuro numeric(5, 2),
  score_edu_jardines numeric(5, 2),
  score_edu_salas_cuna numeric(5, 2),
  score_sal_primaria numeric(5, 2),
  score_sal_urgencia numeric(5, 2),
  score_sal_primaria_pub numeric(5, 2),
  score_sal_urg_pub numeric(5, 2),
  score_sal_primaria_priv numeric(5, 2),
  score_sal_urg_priv numeric(5, 2),
  score_serv_parques numeric(5, 2),
  score_serv_super numeric(5, 2),
  score_serv_farma numeric(5, 2),
  score_serv_barrio numeric(5, 2),
  sii_plusvalia_suelo_pct numeric(6, 1),
  cap_rate_bruto_depto_pct numeric(5, 2),
  cap_rate_bruto_casa_pct numeric(5, 2),
  aire_mp25_anual numeric(5, 1),
  alerta_aire text,
  alerta_ruido text,
  alerta_falla_san_ramon boolean default false,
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
  fuente text not null,                      -- ej. 'referencia_pieza_a_sii_2026', 'cbr_licenciado'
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
create unique index if not exists uq_zone_prices_comuna
  on public.zone_prices (cod_comuna, fuente, periodo)
  where scope = 'comuna';
create unique index if not exists uq_zone_prices_hexagon
  on public.zone_prices (hex_id, fuente, periodo)
  where scope = 'hexagon';

-- 4. Puntos de interés (Metro, Salud, Educación, Parvularia, Supermercados, Farmacias, Parques)
create table if not exists public.pois (
  poi_id text primary key,
  cod_comuna integer references public.comunas(cod_comuna) on delete set null,
  categoria text not null check (categoria in (
    'metro', 'tren_efe', 'transporte_futuro',
    'hospital_clinica', 'urgencia_sapu_sar', 'cesfam_consultorio',
    'colegio', 'parvularia', 'supermercado', 'farmacia', 'parque'
  )),
  subcategoria text,
  nombre text not null,
  fuente text not null,
  metadata jsonb not null default '{}'::jsonb,
  geom extensions.geometry(Point, 4326) not null,
  updated_at timestamptz not null default now()
);

create index if not exists idx_pois_geom on public.pois using gist (geom);
create index if not exists idx_pois_categoria on public.pois (categoria);
create index if not exists idx_pois_cod_comuna on public.pois (cod_comuna);

-- 5. Pieza B: Propiedades evaluadas manualmente por el usuario
create table if not exists public.user_properties (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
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
  comuna text,
  lon double precision not null,
  lat double precision not null,
  geom extensions.geometry(Point, 4326) not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_user_properties_geom on public.user_properties using gist (geom);
create index if not exists idx_user_properties_user on public.user_properties (user_id);
create index if not exists idx_user_properties_hex_id on public.user_properties (hex_id);
create index if not exists idx_user_properties_cod_comuna on public.user_properties (cod_comuna);

create or replace function public.sync_user_property_geom()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  new.geom := extensions.st_setsrid(extensions.st_makepoint(new.lon, new.lat), 4326);
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists trg_user_properties_sync_geom on public.user_properties;
create trigger trg_user_properties_sync_geom
  before insert or update on public.user_properties
  for each row execute function public.sync_user_property_geom();

-- 6. Perfiles y ponderaciones guardadas por usuario
create table if not exists public.saved_profiles (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  nombre text not null,
  operacion text not null check (operacion in ('arriendo', 'venta')),
  tipologia text not null check (tipologia in ('depto', 'casa')),
  presupuesto_max numeric(14, 2),
  superficie_min_m2 numeric(8, 2),
  solo_en_presupuesto boolean not null default false,
  pesos jsonb not null,
  sub_config jsonb not null default '{}'::jsonb,
  zonas_favoritas jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_saved_profiles_user on public.saved_profiles (user_id);

create or replace function public.touch_updated_at()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists trg_saved_profiles_touch on public.saved_profiles;
create trigger trg_saved_profiles_touch
  before update on public.saved_profiles
  for each row execute function public.touch_updated_at();

-- 7. Seguridad: RLS y Grants explícitos en todas las tablas de public
alter table public.comunas enable row level security;
alter table public.hexagons enable row level security;
alter table public.zone_prices enable row level security;
alter table public.pois enable row level security;
alter table public.user_properties enable row level security;
alter table public.saved_profiles enable row level security;

-- Tablas territoriales: lectura pública (solo SELECT)
grant select on public.comunas, public.hexagons, public.zone_prices, public.pois to anon, authenticated;

drop policy if exists "public_read_comunas" on public.comunas;
create policy "public_read_comunas" on public.comunas
  for select to anon, authenticated using (true);

drop policy if exists "public_read_hexagons" on public.hexagons;
create policy "public_read_hexagons" on public.hexagons
  for select to anon, authenticated using (true);

drop policy if exists "public_read_zone_prices" on public.zone_prices;
create policy "public_read_zone_prices" on public.zone_prices
  for select to anon, authenticated using (true);

drop policy if exists "public_read_pois" on public.pois;
create policy "public_read_pois" on public.pois
  for select to anon, authenticated using (true);

-- Tablas privadas por usuario (CRUD solo sobre filas propias)
revoke all on public.user_properties, public.saved_profiles from anon;
grant select, insert, update, delete on public.user_properties, public.saved_profiles to authenticated;

drop policy if exists "users_select_own_properties" on public.user_properties;
create policy "users_select_own_properties" on public.user_properties
  for select to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "users_insert_own_properties" on public.user_properties;
create policy "users_insert_own_properties" on public.user_properties
  for insert to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists "users_update_own_properties" on public.user_properties;
create policy "users_update_own_properties" on public.user_properties
  for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "users_delete_own_properties" on public.user_properties;
create policy "users_delete_own_properties" on public.user_properties
  for delete to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "users_select_own_profiles" on public.saved_profiles;
create policy "users_select_own_profiles" on public.saved_profiles
  for select to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "users_insert_own_profiles" on public.saved_profiles;
create policy "users_insert_own_profiles" on public.saved_profiles
  for insert to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists "users_update_own_profiles" on public.saved_profiles;
create policy "users_update_own_profiles" on public.saved_profiles
  for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "users_delete_own_profiles" on public.saved_profiles;
create policy "users_delete_own_profiles" on public.saved_profiles
  for delete to authenticated
  using ((select auth.uid()) = user_id);

-- 8. Función RPC espacial: encontrar el hexágono más cercano a una coordenada
create or replace function public.find_nearest_hexagon(
  p_lon double precision,
  p_lat double precision,
  p_max_dist_m integer default 2500
)
returns table (
  hex_id text,
  cod_comuna integer,
  comuna text,
  metro_cercano text,
  metro_dist_m integer,
  dist_m numeric
)
language sql
stable
security invoker
set search_path = ''
as $$
  select
    h.hex_id,
    h.cod_comuna,
    c.nombre as comuna,
    h.metro_cercano,
    h.metro_dist_m,
    round(
      extensions.st_distance(
        h.centroide::extensions.geography,
        extensions.st_setsrid(extensions.st_makepoint(p_lon, p_lat), 4326)::extensions.geography
      )::numeric,
      1
    ) as dist_m
  from public.hexagons h
  join public.comunas c on c.cod_comuna = h.cod_comuna
  where extensions.st_dwithin(
    h.centroide::extensions.geography,
    extensions.st_setsrid(extensions.st_makepoint(p_lon, p_lat), 4326)::extensions.geography,
    p_max_dist_m
  )
  order by h.centroide operator(extensions.<->) extensions.st_setsrid(extensions.st_makepoint(p_lon, p_lat), 4326)
  limit 1;
$$;

grant execute on function public.find_nearest_hexagon(double precision, double precision, integer) to anon, authenticated;
