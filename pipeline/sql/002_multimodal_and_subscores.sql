-- Migración 002: Hogar Santiago v2
-- Agrega sub-puntajes desagregados, transporte multimodal (GTFS Red, Tren Nos,
-- Auto/Autopistas/Tacos, Ciclovías, Futuro Metro L7-L9/Melitrén/Batuco),
-- parques por distancia al borde y superficie, seguridad vehicular/residencial,
-- plusvalía SII 2022->2026 / Cap Rate y sellos ambientales (ruido, aire, falla).
-- Idempotente: segura de ejecutar múltiples veces.

-- 1. Ampliar categorías válidas en public.pois
alter table public.pois drop constraint if exists pois_categoria_check;
alter table public.pois add constraint pois_categoria_check check (
  categoria in (
    'metro',
    'tren_efe',
    'transporte_futuro',
    'hospital_clinica',
    'urgencia_sapu_sar',
    'cesfam_consultorio',
    'colegio',
    'parvularia',
    'supermercado',
    'farmacia',
    'parque'
  )
);

-- 2. Nuevas columnas en public.comunas
alter table public.comunas
  add column if not exists portonazos_tasa_100k numeric(8, 2),
  add column if not exists robo_vivienda_tasa_100k numeric(8, 2),
  add column if not exists score_seg_vehicular_resid numeric(5, 2),
  add column if not exists score_trans_metro_tren numeric(5, 2),
  add column if not exists score_trans_bus numeric(5, 2),
  add column if not exists score_trans_auto numeric(5, 2),
  add column if not exists score_trans_bici numeric(5, 2),
  add column if not exists score_trans_futuro numeric(5, 2),
  add column if not exists score_edu_jardines numeric(5, 2),
  add column if not exists score_edu_salas_cuna numeric(5, 2),
  add column if not exists score_sal_primaria numeric(5, 2),
  add column if not exists score_sal_urgencia numeric(5, 2),
  add column if not exists score_sal_primaria_pub numeric(5, 2),
  add column if not exists score_sal_urg_pub numeric(5, 2),
  add column if not exists score_sal_primaria_priv numeric(5, 2),
  add column if not exists score_sal_urg_priv numeric(5, 2),
  add column if not exists score_serv_parques numeric(5, 2),
  add column if not exists score_serv_super numeric(5, 2),
  add column if not exists score_serv_farma numeric(5, 2),
  add column if not exists score_serv_barrio numeric(5, 2),
  add column if not exists auto_min_centro_punta numeric(5, 1),
  add column if not exists auto_min_sanhattan_punta numeric(5, 1),
  add column if not exists auto_taco_extra_pct numeric(5, 1),
  add column if not exists ciclovia_km_prom numeric(6, 2),
  add column if not exists sii_plusvalia_suelo_pct numeric(6, 1),
  add column if not exists cap_rate_bruto_depto_pct numeric(5, 2),
  add column if not exists cap_rate_bruto_casa_pct numeric(5, 2),
  add column if not exists aire_mp25_anual numeric(5, 1),
  add column if not exists alerta_aire text;

-- 3. Nuevas columnas en public.hexagons
alter table public.hexagons
  add column if not exists portonazos_tasa_100k numeric(8, 2),
  add column if not exists robo_vivienda_tasa_100k numeric(8, 2),
  add column if not exists score_seg_vehicular_resid numeric(5, 2),
  add column if not exists tren_dist_m integer,
  add column if not exists tren_cercano text,
  add column if not exists buses_punta_1h_500m integer default 0,
  add column if not exists rutas_punta_500m integer default 0,
  add column if not exists autopista_dist_m integer,
  add column if not exists autopista_cercana text,
  add column if not exists auto_min_centro_punta numeric(5, 1),
  add column if not exists auto_min_sanhattan_punta numeric(5, 1),
  add column if not exists auto_taco_extra_pct numeric(5, 1),
  add column if not exists ciclovia_dist_m integer,
  add column if not exists ciclovia_km_1km numeric(5, 2) default 0,
  add column if not exists futuro_estacion_cercana text,
  add column if not exists futuro_linea_cercana text,
  add column if not exists futuro_dist_m integer,
  add column if not exists parque_dist_m integer,
  add column if not exists parque_cercano text,
  add column if not exists parques_ha_1km numeric(6, 2) default 0,
  add column if not exists ferias_800m integer default 0,
  add column if not exists comercios_barrio_800m integer default 0,
  add column if not exists deporte_cultura_800m integer default 0,
  add column if not exists score_trans_metro_tren numeric(5, 2),
  add column if not exists score_trans_bus numeric(5, 2),
  add column if not exists score_trans_auto numeric(5, 2),
  add column if not exists score_trans_bici numeric(5, 2),
  add column if not exists score_trans_futuro numeric(5, 2),
  add column if not exists score_edu_jardines numeric(5, 2),
  add column if not exists score_edu_salas_cuna numeric(5, 2),
  add column if not exists score_sal_primaria numeric(5, 2),
  add column if not exists score_sal_urgencia numeric(5, 2),
  add column if not exists score_sal_primaria_pub numeric(5, 2),
  add column if not exists score_sal_urg_pub numeric(5, 2),
  add column if not exists score_sal_primaria_priv numeric(5, 2),
  add column if not exists score_sal_urg_priv numeric(5, 2),
  add column if not exists score_serv_parques numeric(5, 2),
  add column if not exists score_serv_super numeric(5, 2),
  add column if not exists score_serv_farma numeric(5, 2),
  add column if not exists score_serv_barrio numeric(5, 2),
  add column if not exists sii_plusvalia_suelo_pct numeric(6, 1),
  add column if not exists cap_rate_bruto_depto_pct numeric(5, 2),
  add column if not exists cap_rate_bruto_casa_pct numeric(5, 2),
  add column if not exists aire_mp25_anual numeric(5, 1),
  add column if not exists alerta_aire text,
  add column if not exists alerta_ruido text,
  add column if not exists alerta_falla_san_ramon boolean default false;

-- 4. Configuración avanzada de sub-pesos/financiero/destinos en saved_profiles
alter table public.saved_profiles
  add column if not exists sub_config jsonb not null default '{}'::jsonb;
