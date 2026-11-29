-- M3f.0b version 1. Timing rows mirror DEEP_CROP_REGISTRY.
CREATE FUNCTION public._farm_growth_definition(p_sku text)
RETURNS TABLE (sku text, grow_ms integer, regrow_ms integer, regrows integer, seasons text[])
LANGUAGE sql IMMUTABLE SET search_path = pg_catalog, pg_temp
AS $$
  SELECT * FROM (VALUES
    ('wheat', 300000, NULL, 0, ARRAY['summer', 'fall']),
    ('carrot', 900000, NULL, 0, ARRAY['spring', 'fall']),
    ('tomato', 2700000, 1200000, 3, ARRAY['summer']),
    ('strawberry', 5400000, 2400000, 3, ARRAY['spring']),
    ('sunflower', 3600000, NULL, 0, ARRAY['summer', 'fall']),
    ('cabbage', 7200000, NULL, 0, ARRAY['spring', 'winter']),
    ('lettuce', 480000, NULL, 0, ARRAY['spring']),
    ('spinach', 600000, NULL, 0, ARRAY['spring', 'fall']),
    ('kale', 720000, 420000, 2, ARRAY['spring', 'fall', 'winter']),
    ('parsnip', 420000, NULL, 0, ARRAY['spring']),
    ('potato', 720000, NULL, 0, ARRAY['spring', 'fall']),
    ('cauliflower', 1200000, NULL, 0, ARRAY['spring']),
    ('snap_pea', 660000, 360000, 3, ARRAY['spring']),
    ('radish', 420000, NULL, 0, ARRAY['spring', 'summer']),
    ('scallion', 360000, 240000, 3, ARRAY['spring', 'winter']),
    ('rhubarb', 1440000, NULL, 0, ARRAY['spring']),
    ('corn', 1080000, 540000, 3, ARRAY['summer', 'fall']),
    ('blueberry', 1080000, 480000, 4, ARRAY['summer']),
    ('melon', 1500000, NULL, 0, ARRAY['summer']),
    ('hot_pepper', 600000, 360000, 4, ARRAY['summer']),
    ('bell_pepper', 780000, 420000, 3, ARRAY['summer']),
    ('cucumber', 660000, 360000, 3, ARRAY['summer']),
    ('zucchini', 780000, 420000, 3, ARRAY['summer']),
    ('broccoli', 960000, NULL, 0, ARRAY['summer', 'fall']),
    ('basil', 420000, 240000, 3, ARRAY['summer']),
    ('starfruit', 2700000, NULL, 0, ARRAY['summer']),
    ('pumpkin', 1800000, NULL, 0, ARRAY['fall']),
    ('cranberry', 960000, 480000, 4, ARRAY['fall']),
    ('eggplant', 600000, 360000, 3, ARRAY['fall']),
    ('yam', 1200000, NULL, 0, ARRAY['fall']),
    ('grape', 1080000, 540000, 3, ARRAY['fall']),
    ('bok_choy', 540000, NULL, 0, ARRAY['spring', 'fall']),
    ('beet', 720000, NULL, 0, ARRAY['fall']),
    ('artichoke', 960000, NULL, 0, ARRAY['fall']),
    ('oats', 600000, NULL, 0, ARRAY['fall']),
    ('snowpea', 660000, 360000, 3, ARRAY['winter', 'spring']),
    ('winter_squash', 1500000, NULL, 0, ARRAY['winter']),
    ('frostberry', 1080000, 540000, 3, ARRAY['winter']),
    ('green_bean', 720000, 360000, 3, ARRAY['spring', 'summer']),
    ('ancient_green', 3600000, 1800000, 4, ARRAY['spring', 'summer', 'fall', 'winter']),
    ('peach', 10800000, 7200000, 5, ARRAY['summer']),
    ('rose_pink', 5400000, NULL, 0, ARRAY['spring', 'summer']),
    ('tulip_red', 600000, NULL, 0, ARRAY['spring']),
    ('tulip_yellow', 600000, NULL, 0, ARRAY['spring']),
    ('tulip_pink', 600000, NULL, 0, ARRAY['spring']),
    ('tulip_purple', 600000, NULL, 0, ARRAY['spring', 'fall']),
    ('rose_red', 720000, NULL, 0, ARRAY['summer', 'fall']),
    ('rose_white', 720000, NULL, 0, ARRAY['spring', 'winter']),
    ('lavender', 660000, NULL, 0, ARRAY['summer', 'fall']),
    ('blue_jazz', 660000, NULL, 0, ARRAY['spring']),
    ('fairy_rose', 900000, NULL, 0, ARRAY['fall']),
    ('rose_sakura', 5400000, NULL, 0, ARRAY['spring']),
    ('tulip_orange', 900000, NULL, 0, ARRAY['spring', 'summer']),
    ('tulip_white', 900000, NULL, 0, ARRAY['spring', 'winter']),
    ('tulip_black', 1200000, NULL, 0, ARRAY['fall', 'winter']),
    ('tulip_rainbow', 1500000, NULL, 0, ARRAY['spring', 'summer', 'fall', 'winter']),
    ('rose_yellow', 900000, NULL, 0, ARRAY['spring', 'summer']),
    ('rose_orange', 1080000, NULL, 0, ARRAY['summer', 'fall']),
    ('rose_lavender', 1080000, NULL, 0, ARRAY['spring', 'fall']),
    ('rose_blue', 1500000, NULL, 0, ARRAY['winter', 'spring']),
    ('rose_gold', 1800000, NULL, 0, ARRAY['spring', 'summer', 'fall', 'winter'])
  ) AS crops(sku, grow_ms, regrow_ms, regrows, seasons) WHERE sku = p_sku;
$$;

CREATE FUNCTION public._farm_sprinkler_covers(p_farm jsonb, p_index integer)
RETURNS boolean LANGUAGE sql IMMUTABLE SET search_path = pg_catalog, pg_temp
AS $$
  SELECT EXISTS (
    SELECT 1 FROM jsonb_array_elements(p_farm->'plots') AS entries(plot)
    CROSS JOIN LATERAL (SELECT (plot->>'plotId')::integer AS idx) AS source
    CROSS JOIN LATERAL (SELECT CASE WHEN p_index < 120 THEN 0 ELSE 120 END AS origin,
      CASE WHEN p_index < 120 THEN 12 ELSE 8 END AS width) AS region
    CROSS JOIN LATERAL (SELECT abs((idx-origin)%width - (p_index-origin)%width) AS dx,
      abs((idx-origin)/width - (p_index-origin)/width) AS dy) AS delta
    WHERE (idx < 120) = (p_index < 120)
      AND CASE plot->>'sprinkler'
        WHEN 'sprinkler_basic' THEN dx + dy = 1
        WHEN 'sprinkler_quality' THEN greatest(dx,dy) <= 1
        WHEN 'sprinkler_iridium' THEN greatest(dx,dy) <= 2
        ELSE false END
  );
$$;

-- Match weatherForWorldDay over the ASCII world UUID.
CREATE FUNCTION public._farm_growth_duration(p_world uuid, p_index integer, p_crop jsonb,
  p_at bigint, p_epoch bigint, p_covered boolean)
RETURNS integer LANGUAGE plpgsql IMMUTABLE SET search_path = pg_catalog, pg_temp
AS $$
DECLARE
  def record;
  game_day bigint := greatest(0, p_at - p_epoch) / 900000 + 1;
  season_idx integer := ((game_day - 1) / 28 % 4)::integer;
  hash bigint := 2166136261 # (game_day & 4294967295);
  roll integer;
  season_bp integer := 10000;
  weather_bp integer := 10000;
  fertilizer_bp integer := 10000;
  wet boolean := p_covered OR coalesce((p_crop->>'waterCount')::integer, 0) > 0;
  base_ms integer;
  speed_bp integer;
BEGIN
  SELECT * INTO def FROM public._farm_growth_definition(p_crop->>'cropSku');
  base_ms := coalesce(CASE WHEN (p_crop->>'isRegrowCycle')::boolean THEN def.regrow_ms END, def.grow_ms, 300000);
  IF p_index NOT BETWEEN 120 AND 143 THEN
    IF NOT ((ARRAY['spring','summer','fall','winter'])[season_idx + 1] = ANY(def.seasons)) THEN
      season_bp := 5000;
    END IF;
    IF game_day > 1 THEN
      FOR i IN 1..length(p_world::text) LOOP
        hash := ((hash # ascii(substr(p_world::text, i, 1))) * 16777619) & 4294967295;
      END LOOP;
      roll := (hash % 1000)::integer;
      IF (season_idx = 0 AND (roll >= 380 AND roll < 620 OR roll >= 900 AND roll < 950))
        OR (season_idx = 1 AND roll >= 620 AND roll < 900)
        OR (season_idx = 2 AND roll >= 780 AND roll < 940) THEN
        wet := true;
        weather_bp := 12500;
      ELSIF roll >= (ARRAY[950,960,940,960])[season_idx + 1] THEN
        weather_bp := 11000;
      END IF;
    END IF;
  END IF;
  IF p_crop->>'fertilizer' = 'fert_speed' THEN fertilizer_bp := 13000;
  ELSIF p_crop->>'fertilizer' = 'fert_deluxe' THEN fertilizer_bp := 12500; wet := true;
  END IF;
  speed_bp := greatest(2500, ((season_bp::bigint * weather_bp * fertilizer_bp) / 100000000)::integer);
  RETURN greatest(1, round((base_ms - CASE WHEN wet THEN base_ms / 4 ELSE 0 END) * 10000.0 / speed_bp)::integer);
END;
$$;

CREATE FUNCTION public._farm_growth_checkpoint(p_world uuid, p_farm jsonb, p_plot jsonb, p_now bigint)
RETURNS jsonb LANGUAGE plpgsql IMMUTABLE SET search_path = pg_catalog, pg_temp
AS $$
DECLARE
  crop jsonb := p_plot->'crop';
  idx integer := (p_plot->>'plotId')::integer;
  anchor jsonb := CASE WHEN crop->'growth'->>'version' = '1' THEN crop->'growth' END;
  at_ms bigint := coalesce((anchor->>'atMs')::bigint, (crop->>'plantedAtMs')::bigint);
  end_ms bigint := greatest(at_ms, p_now);
  next_ms bigint;
  epoch bigint := coalesce((p_farm->>'weatherEpochMs')::bigint, 0);
  progress double precision := coalesce((anchor->>'progress')::double precision, 0);
  covered boolean;
BEGIN
  IF at_ms < end_ms AND progress < 1 THEN covered := public._farm_sprinkler_covers(p_farm, idx); END IF;
  WHILE at_ms < end_ms AND progress < 1 LOOP
    next_ms := least(end_ms, epoch + (greatest(0, at_ms - epoch) / 900000 + 1) * 900000);
    progress := least(1, progress + (next_ms - at_ms)::double precision /
      public._farm_growth_duration(p_world, idx, crop, at_ms, epoch, covered));
    at_ms := next_ms;
  END LOOP;
  RETURN jsonb_build_object('version', 1, 'atMs', end_ms, 'progress',
    CASE WHEN progress >= 1 - 1e-12 THEN 1 ELSE progress END);
END;
$$;

CREATE FUNCTION public._farm_checkpoint_before_modifier(p_world uuid, p_farm jsonb, p_now bigint)
RETURNS jsonb LANGUAGE sql IMMUTABLE SET search_path = pg_catalog, pg_temp
AS $$
  SELECT jsonb_set(p_farm, '{plots}', jsonb_agg(
    CASE WHEN value->>'soil' = 'planted' AND jsonb_typeof(value->'crop') = 'object'
      THEN jsonb_set(value, '{crop,growth}', public._farm_growth_checkpoint(p_world, p_farm, value, p_now))
      ELSE value END ORDER BY ordinality))
  FROM jsonb_array_elements(p_farm->'plots') WITH ORDINALITY;
$$;

REVOKE EXECUTE ON FUNCTION public._farm_growth_definition(text), public._farm_sprinkler_covers(jsonb, integer),
  public._farm_growth_duration(uuid, integer, jsonb, bigint, bigint, boolean),
  public._farm_growth_checkpoint(uuid, jsonb, jsonb, bigint), public._farm_checkpoint_before_modifier(uuid, jsonb, bigint)
  FROM PUBLIC, anon, authenticated, service_role;

-- Preserve the progress published by the previous SQL projection at cutover.
WITH migration_clock AS (SELECT public._farm_now_ms() AS now_ms)
UPDATE public.world_farm_worlds AS world
SET farm_json = jsonb_set(world.farm_json, '{plots}', (
  SELECT jsonb_agg(CASE WHEN jsonb_typeof(plot->'crop') = 'object' AND NOT (plot->'crop' ? 'growth')
    THEN jsonb_set(plot, '{crop}', plot->'crop' || jsonb_build_object(
      'growth', jsonb_build_object('version', 1, 'atMs', greatest(clock.now_ms, (plot->'crop'->>'plantedAtMs')::bigint),
        'progress', least(1, greatest(0, clock.now_ms - (plot->'crop'->>'plantedAtMs')::bigint)::numeric /
          greatest(1, old_ms - least(1, coalesce((plot->'crop'->>'waterCount')::int, 0)) * (old_ms / 4)))),
      'regrowRemaining', greatest(coalesce((plot->'crop'->>'regrowRemaining')::int, 0),
        CASE WHEN NOT coalesce((plot->'crop'->>'isRegrowCycle')::boolean,false) THEN coalesce(def.regrows,0) ELSE 0 END)
    )) ELSE plot END ORDER BY ordinality)
  FROM jsonb_array_elements(world.farm_json->'plots') WITH ORDINALITY AS entries(plot, ordinality)
  CROSS JOIN LATERAL (SELECT public._farm_crop_grow_ms(plot->'crop'->>'cropSku') AS old_ms) AS timing
  LEFT JOIN LATERAL public._farm_growth_definition(plot->'crop'->>'cropSku') AS def ON true
)), version = version + 1
FROM migration_clock AS clock
WHERE EXISTS (SELECT 1 FROM jsonb_array_elements(world.farm_json->'plots') AS entries(plot)
  WHERE jsonb_typeof(plot->'crop') = 'object' AND NOT (plot->'crop' ? 'growth'));

CREATE OR REPLACE FUNCTION public._farm_snapshot_json(p_world_id uuid, p_row public.world_farm_worlds)
RETURNS jsonb LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp
AS $$
DECLARE v_now bigint := public._farm_now_ms(); v_plots jsonb;
BEGIN
  SELECT jsonb_agg(jsonb_build_object(
    'plotId', plot->'plotId', 'soil', plot->'soil', 'cropSku', plot->'crop'->'cropSku',
    'plantedAtMs', plot->'crop'->'plantedAtMs', 'waterCount', coalesce(plot->'crop'->'waterCount','0'::jsonb),
    'growthPermille', floor(progress * 1000)::integer, 'ready', progress >= 1,
    'growthStage', CASE WHEN progress >= 1 THEN 3 WHEN plot->>'soil' = 'planted'
      THEN least(2, floor(progress * 4)::integer) WHEN plot->>'soil' = 'tilled' THEN 0 END,
    'fertilizer', plot->'fertilizer', 'sprinkler', plot->'sprinkler',
    'greenhouse', (plot->>'plotId')::integer BETWEEN 120 AND 143
  ) ORDER BY ordinality) INTO v_plots
  FROM jsonb_array_elements(p_row.farm_json->'plots') WITH ORDINALITY AS entries(plot, ordinality)
  CROSS JOIN LATERAL (
    SELECT CASE WHEN jsonb_typeof(plot->'crop') = 'object'
      THEN (public._farm_growth_checkpoint(p_world_id, p_row.farm_json, plot, v_now)->>'progress')::double precision
      ELSE 0 END AS progress
  ) AS growth;
  RETURN jsonb_build_object('worldId', p_world_id, 'version', p_row.version, 'serverNowMs', v_now,
    'farm', p_row.farm_json, 'plots', v_plots, 'walletCoins', p_row.coins,
    'contractVersion', p_row.contract_version, 'plotBinding', p_row.plot_binding);
END;
$$;

CREATE OR REPLACE FUNCTION public.farm_apply(
  p_world_id uuid,
  p_plot_index integer,
  p_action text,
  p_seed_sku text,
  p_farm_version integer,
  p_idempotency_key text,
  p_fertilizer_sku text DEFAULT NULL,
  p_sprinkler_sku text DEFAULT NULL,
  p_tool_sku text DEFAULT NULL,
  p_use_environment boolean DEFAULT false
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_row public.world_farm_worlds%ROWTYPE;
  v_now bigint := public._farm_now_ms();
  v_plots jsonb;
  v_plot jsonb;
  v_crop jsonb;
  v_new_plots jsonb := '[]'::jsonb;
  v_i integer;
  v_harvested jsonb := '[]'::jsonb;
  v_quality text;
  v_qty integer;
  v_sku text;
  v_receipt public.v015_rpc_idempotency%ROWTYPE;
  v_req text;
  v_resp jsonb;
  v_remaining integer;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'UNAUTHENTICATED'; END IF;
  IF NOT public.is_world_member(p_world_id) THEN RAISE EXCEPTION 'FORBIDDEN'; END IF;
  IF p_plot_index IS NULL OR p_plot_index < 0 OR p_plot_index >= public._farm_plot_count() THEN
    RAISE EXCEPTION 'VALIDATION_ERROR';
  END IF;
  IF NOT public._farm_plot_on_contract_soil(p_plot_index) THEN RAISE EXCEPTION 'INVALID_PLOT'; END IF;

  PERFORM 1 FROM public.worlds WHERE id = p_world_id FOR UPDATE;
  v_row := public._farm_ensure_row(p_world_id);
  v_row.farm_json := public._farm_expand_plots_if_needed(v_row.farm_json);

  p_idempotency_key := btrim(coalesce(p_idempotency_key, ''));
  IF length(p_idempotency_key) NOT BETWEEN 1 AND 128 THEN RAISE EXCEPTION 'VALIDATION_ERROR'; END IF;
  v_req := md5(jsonb_build_array(p_plot_index, p_action, p_seed_sku, p_fertilizer_sku,
    p_sprinkler_sku, p_tool_sku, p_use_environment)::text);
  SELECT * INTO v_receipt FROM public.v015_rpc_idempotency
  WHERE world_id = p_world_id AND idempotency_key = p_idempotency_key;
  IF FOUND THEN
    IF v_receipt.actor_id IS DISTINCT FROM v_uid OR v_receipt.action IS DISTINCT FROM 'farm_apply'
      OR v_receipt.request_hash IS DISTINCT FROM v_req THEN RAISE EXCEPTION 'IDEMPOTENCY_CONFLICT'; END IF;
    RETURN v_receipt.response_jsonb;
  END IF;

  IF p_farm_version IS NOT NULL AND p_farm_version <> v_row.version THEN RAISE EXCEPTION 'VERSION_CONFLICT'; END IF;

  v_now := greatest(public._farm_now_ms(), (SELECT max((plot->'crop'->'growth'->>'atMs')::bigint)
    FROM jsonb_array_elements(v_row.farm_json->'plots') AS entry(plot)));
  IF p_action IN ('water', 'fertilize', 'place_sprinkler', 'remove_sprinkler') THEN
    v_row.farm_json := public._farm_checkpoint_before_modifier(p_world_id, v_row.farm_json, v_now);
  END IF;
  v_plots := v_row.farm_json->'plots';
  FOR v_i IN 0..(public._farm_plot_count() - 1) LOOP
    v_plot := jsonb_array_element(v_plots, v_i);
    IF v_i = p_plot_index THEN
      IF p_action = 'till' THEN
        IF public._farm_shared_any_qty(p_world_id, 'tool_hoe') < 1
           AND (p_tool_sku IS NULL OR public._farm_shared_any_qty(p_world_id, p_tool_sku) < 1) THEN
          RAISE EXCEPTION 'TOOL_REQUIRED';
        END IF;
        IF v_plot->>'soil' <> 'empty' THEN
          IF v_plot->>'soil' = 'tilled' THEN RAISE EXCEPTION 'ALREADY_TILLED'; END IF;
          RAISE EXCEPTION 'PLOT_OCCUPIED';
        END IF;
        v_plot := jsonb_build_object('plotId', v_i, 'soil', 'tilled')
          || CASE WHEN v_plot ? 'fertilizer' THEN jsonb_build_object('fertilizer', v_plot->'fertilizer') ELSE '{}'::jsonb END
          || CASE WHEN v_plot ? 'sprinkler' THEN jsonb_build_object('sprinkler', v_plot->'sprinkler') ELSE '{}'::jsonb END;
      ELSIF p_action = 'plant' THEN
        IF p_seed_sku IS NULL OR length(trim(p_seed_sku)) = 0 THEN RAISE EXCEPTION 'VALIDATION_ERROR'; END IF;
        v_sku := CASE WHEN p_seed_sku LIKE 'seed_%' THEN substring(p_seed_sku FROM 6) ELSE NULL END;
        IF v_sku IS NULL OR NOT EXISTS (SELECT 1 FROM public._farm_growth_definition(v_sku)) THEN
          RAISE EXCEPTION 'UNKNOWN_SEED';
        END IF;
        IF v_plot->>'sprinkler' IS NOT NULL THEN RAISE EXCEPTION 'ALREADY_HAS_SPRINKLER'; END IF;
        IF v_plot->>'soil' <> 'tilled' THEN RAISE EXCEPTION 'SOIL_NOT_TILLED'; END IF;
        IF public._farm_shared_qty(p_world_id, p_seed_sku) < 1 THEN RAISE EXCEPTION 'INSUFFICIENT_ITEMS'; END IF;
        PERFORM public._inventory_adjust_quality(p_world_id, 'shared', p_seed_sku, -1, 'normal');
        v_plot := jsonb_build_object(
          'plotId', v_i, 'soil', 'planted',
          'crop', jsonb_build_object(
            'cropSku', v_sku,
            'plantedAtMs', v_now,
            'waterCount', 0,
            'growth', jsonb_build_object('version', 1, 'atMs', v_now, 'progress', 0),
            'regrowRemaining', coalesce((SELECT regrows FROM public._farm_growth_definition(v_sku)), 0),
            'isRegrowCycle', false,
            'fertilizer', v_plot->'fertilizer'
          )
        )
        || CASE WHEN v_plot ? 'fertilizer' THEN jsonb_build_object('fertilizer', v_plot->'fertilizer') ELSE '{}'::jsonb END
        || CASE WHEN v_plot ? 'sprinkler' THEN jsonb_build_object('sprinkler', v_plot->'sprinkler') ELSE '{}'::jsonb END;
      ELSIF p_action = 'water' THEN
        IF public._farm_shared_any_qty(p_world_id, 'tool_watering_can') < 1
           AND public._farm_shared_any_qty(p_world_id, 'water_pitcher') < 1
           AND (p_tool_sku IS NULL OR public._farm_shared_any_qty(p_world_id, p_tool_sku) < 1) THEN
          RAISE EXCEPTION 'TOOL_REQUIRED';
        END IF;
        IF v_plot->>'soil' <> 'planted' THEN RAISE EXCEPTION 'NO_CROP'; END IF;
        v_crop := v_plot->'crop';
        IF (v_crop->'growth'->>'progress')::double precision >= 1 THEN RAISE EXCEPTION 'ALREADY_READY'; END IF;
        IF COALESCE((v_crop->>'waterCount')::integer, 0) >= 1 THEN RAISE EXCEPTION 'ALREADY_WATERED'; END IF;
        v_crop := jsonb_set(v_crop, '{waterCount}', to_jsonb(1));
        v_plot := jsonb_set(v_plot, '{crop}', v_crop);
      ELSIF p_action = 'fertilize' THEN
        IF p_fertilizer_sku IS NULL OR p_fertilizer_sku NOT IN ('fert_compost', 'fert_speed', 'fert_quality', 'fert_deluxe') THEN
          RAISE EXCEPTION 'UNKNOWN_FERTILIZER';
        END IF;
        IF v_plot->>'soil' = 'empty' THEN RAISE EXCEPTION 'SOIL_NOT_TILLED'; END IF;
        IF v_plot->>'fertilizer' IS NOT NULL THEN RAISE EXCEPTION 'ALREADY_FERTILIZED'; END IF;
        PERFORM public._farm_debit_any_quality(p_world_id, p_fertilizer_sku, 1);
        v_plot := jsonb_set(v_plot, '{fertilizer}', to_jsonb(p_fertilizer_sku), true);
        IF v_plot->>'soil' = 'planted' AND v_plot ? 'crop' THEN
          v_crop := jsonb_set(v_plot->'crop', '{fertilizer}', to_jsonb(p_fertilizer_sku), true);
          v_plot := jsonb_set(v_plot, '{crop}', v_crop, true);
        END IF;
      ELSIF p_action = 'place_sprinkler' THEN
        IF p_sprinkler_sku IS NULL OR p_sprinkler_sku NOT IN ('sprinkler_basic', 'sprinkler_quality', 'sprinkler_iridium') THEN
          RAISE EXCEPTION 'UNKNOWN_SPRINKLER';
        END IF;
        IF v_plot->>'soil' = 'planted' THEN RAISE EXCEPTION 'PLOT_OCCUPIED'; END IF;
        IF v_plot ? 'sprinkler' AND v_plot->>'sprinkler' IS NOT NULL THEN
          RAISE EXCEPTION 'SPRINKLER_EXISTS';
        END IF;
        PERFORM public._farm_debit_any_quality(p_world_id, p_sprinkler_sku, 1);
        v_plot := jsonb_set(v_plot, '{sprinkler}', to_jsonb(p_sprinkler_sku), true);
        IF v_plot->>'soil' = 'empty' THEN v_plot := jsonb_set(v_plot, '{soil}', '"tilled"'); END IF;
      ELSIF p_action = 'remove_sprinkler' THEN
        IF NOT (v_plot ? 'sprinkler') OR v_plot->>'sprinkler' IS NULL THEN
          RAISE EXCEPTION 'NO_SPRINKLER';
        END IF;
        PERFORM public._inventory_adjust_quality(p_world_id, 'shared', v_plot->>'sprinkler', 1, 'normal');
        v_plot := v_plot - 'sprinkler';
      ELSIF p_action = 'harvest' THEN
        IF v_plot->>'soil' <> 'planted' THEN RAISE EXCEPTION 'NO_CROP'; END IF;
        v_crop := v_plot->'crop';
        IF (public._farm_growth_checkpoint(p_world_id, v_row.farm_json, v_plot, v_now)->>'progress')::double precision < 1 THEN RAISE EXCEPTION 'NOT_READY'; END IF;
        v_sku := v_crop->>'cropSku';
        v_quality := public._farm_roll_quality(v_row.farm_seed, v_i, v_now, COALESCE((v_crop->>'waterCount')::integer, 0));
        v_qty := public._farm_harvest_qty(v_sku);
        PERFORM public._inventory_adjust_quality(p_world_id, 'shared', v_sku, v_qty, v_quality);
        v_harvested := jsonb_build_array(jsonb_build_object('sku', v_sku, 'qty', v_qty, 'quality', v_quality));
        v_remaining := coalesce((v_crop->>'regrowRemaining')::integer, 0);
        IF v_remaining > 0 AND (SELECT regrow_ms FROM public._farm_growth_definition(v_sku)) > 0 THEN
          v_crop := (v_crop - 'lastWateredAtMs') || jsonb_build_object('plantedAtMs', v_now, 'waterCount', 0,
            'isRegrowCycle', true, 'regrowRemaining', v_remaining - 1,
            'growth', jsonb_build_object('version', 1, 'atMs', v_now, 'progress', 0));
          v_plot := jsonb_set(v_plot, '{crop}', v_crop);
        ELSE
          v_plot := jsonb_build_object('plotId', v_i, 'soil', 'empty');
        END IF;
      ELSE
        RAISE EXCEPTION 'VALIDATION_ERROR';
      END IF;
    END IF;
    v_new_plots := v_new_plots || jsonb_build_array(v_plot);
  END LOOP;

  v_row.farm_json := jsonb_set(v_row.farm_json, '{plots}', v_new_plots);
  v_row.version := v_row.version + 1;
  UPDATE public.world_farm_worlds SET farm_json = v_row.farm_json, version = v_row.version, updated_at = now()
  WHERE world_id = p_world_id;
  SELECT * INTO v_row FROM public.world_farm_worlds WHERE world_id = p_world_id;

  v_resp := jsonb_build_object(
    'snapshot', public._farm_snapshot_json(p_world_id, v_row),
    'harvested', CASE WHEN jsonb_array_length(v_harvested) > 0 THEN v_harvested ELSE NULL END
  );

  INSERT INTO public.v015_rpc_idempotency (world_id, actor_id, action, idempotency_key, request_hash, response_jsonb)
  VALUES (p_world_id, v_uid, 'farm_apply', p_idempotency_key, v_req, v_resp);

  RETURN v_resp;
END;
$$;
