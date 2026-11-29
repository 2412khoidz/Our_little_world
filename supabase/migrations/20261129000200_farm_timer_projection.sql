-- Presentation only. Predict readiness using the existing authoritative growth rates.
CREATE FUNCTION public._farm_growth_ready_at(p_world uuid, p_farm jsonb, p_plot jsonb, p_anchor jsonb, p_now bigint)
RETURNS bigint LANGUAGE plpgsql IMMUTABLE SET search_path = pg_catalog, pg_temp
AS $$
DECLARE
  crop jsonb := p_plot->'crop';
  idx integer := (p_plot->>'plotId')::integer;
  at_ms bigint := (p_anchor->>'atMs')::bigint;
  remaining double precision := 1 - (p_anchor->>'progress')::double precision;
  epoch bigint := coalesce((p_farm->>'weatherEpochMs')::bigint, 0);
  covered boolean;
  span_ms bigint;
  duration_ms integer;
  needed_ms bigint;
BEGIN
  IF remaining <= 0 THEN RETURN least(at_ms, p_now); END IF;
  covered := public._farm_sprinkler_covers(p_farm, idx);
  LOOP
    span_ms := epoch + (greatest(0, at_ms - epoch) / 900000 + 1) * 900000 - at_ms;
    duration_ms := public._farm_growth_duration(p_world, idx, crop, at_ms, epoch, covered);
    needed_ms := greatest(1, ceil(remaining * duration_ms - 1e-7)::bigint);
    IF needed_ms <= span_ms THEN RETURN at_ms + needed_ms; END IF;
    at_ms := at_ms + span_ms;
    remaining := remaining - span_ms::double precision / duration_ms;
  END LOOP;
END;
$$;

REVOKE EXECUTE ON FUNCTION public._farm_growth_ready_at(uuid, jsonb, jsonb, jsonb, bigint)
  FROM PUBLIC, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public._farm_snapshot_json(p_world_id uuid, p_row public.world_farm_worlds)
RETURNS jsonb LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp
AS $$
DECLARE v_now bigint := public._farm_now_ms(); v_plots jsonb;
BEGIN
  SELECT jsonb_agg(jsonb_build_object(
    'plotId', plot->'plotId', 'soil', plot->'soil', 'cropSku', plot->'crop'->'cropSku',
    'plantedAtMs', plot->'crop'->'plantedAtMs', 'waterCount', coalesce(plot->'crop'->'waterCount','0'::jsonb),
    'growthPermille', floor(progress * 1000)::integer, 'ready', progress >= 1,
    'harvestReadyAtMs', CASE WHEN jsonb_typeof(plot->'crop') = 'object'
      THEN public._farm_growth_ready_at(p_world_id, p_row.farm_json, plot, growth.anchor, v_now) END,
    'growthStage', CASE WHEN progress >= 1 THEN 3 WHEN plot->>'soil' = 'planted'
      THEN least(2, floor(progress * 4)::integer) WHEN plot->>'soil' = 'tilled' THEN 0 END,
    'fertilizer', plot->'fertilizer', 'sprinkler', plot->'sprinkler',
    'greenhouse', (plot->>'plotId')::integer BETWEEN 120 AND 143
  ) ORDER BY ordinality) INTO v_plots
  FROM jsonb_array_elements(p_row.farm_json->'plots') WITH ORDINALITY AS entries(plot, ordinality)
  CROSS JOIN LATERAL (
    SELECT CASE WHEN jsonb_typeof(plot->'crop') = 'object'
      THEN public._farm_growth_checkpoint(p_world_id, p_row.farm_json, plot, v_now)
      END AS anchor
  ) AS growth
  CROSS JOIN LATERAL (SELECT coalesce((growth.anchor->>'progress')::double precision, 0) AS progress) AS value;
  RETURN jsonb_build_object('worldId', p_world_id, 'version', p_row.version, 'serverNowMs', v_now,
    'farm', p_row.farm_json, 'plots', v_plots, 'walletCoins', p_row.coins,
    'contractVersion', p_row.contract_version, 'plotBinding', p_row.plot_binding);
END;
$$;
