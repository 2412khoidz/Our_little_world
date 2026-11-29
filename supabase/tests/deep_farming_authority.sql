BEGIN;
SET LOCAL plpgsql.check_asserts = on;
SELECT set_config('olw.test.owner', gen_random_uuid()::text, true),
       set_config('olw.test.partner', gen_random_uuid()::text, true);
INSERT INTO auth.users (id) VALUES
  (current_setting('olw.test.owner')::uuid),
  (current_setting('olw.test.partner')::uuid);

DO $$
DECLARE
  w uuid;
  invite text;
  deep jsonb;
  res jsonb;
  farm_snap jsonb;
  ord_id text;
  job_id text;
  v_crop jsonb;
  v_now bigint;
  v_version integer;
  v_previous integer;
  v_next integer;
BEGIN
  PERFORM set_config('request.jwt.claim.sub', current_setting('olw.test.owner'), true);
  w := public.create_couple_world('Deep Farm SQL', 'Owner', '{}');
  SELECT invite_code INTO invite FROM public.create_world_invite(w, 24);

  PERFORM set_config('request.jwt.claim.sub', current_setting('olw.test.partner'), true);
  PERFORM public.redeem_world_invite(invite, 'Partner', '{}');

  PERFORM set_config('request.jwt.claim.sub', current_setting('olw.test.owner'), true);
  farm_snap := public.farm_get_snapshot(w);
  deep := public.farm_get_deep_snapshot(w);
  ASSERT (deep->>'walletCoins')::integer = 50;

  UPDATE public.world_farm_worlds SET coins = 1200 WHERE world_id = w;
  PERFORM public._inventory_adjust_quality(w, 'shared', 'seed_tulip_red', 2, 'normal');
  PERFORM public._inventory_adjust_quality(w, 'shared', 'sapling_peach', 1, 'normal');
  PERFORM public._inventory_adjust_quality(w, 'shared', 'fert_quality', 1, 'normal');
  PERFORM public._inventory_adjust_quality(w, 'shared', 'sprinkler_basic', 1, 'normal');
  PERFORM public._inventory_adjust_quality(w, 'shared', 'wheat', 1, 'silver');
  PERFORM public._inventory_adjust_quality(w, 'shared', 'wheat', 1, 'gold');

  -- Extended farm_apply (fertilizer & sprinkler)
  res := public.farm_apply(w, 0, 'till', NULL, (farm_snap->>'version')::integer, 'sql-till-0');
  res := public.farm_apply(w, 0, 'fertilize', NULL, (res->'snapshot'->>'version')::integer, 'sql-fert-0', 'fert_quality', NULL, NULL, true);
  ASSERT res->'snapshot'->'farm'->'plots'->0->>'fertilizer' = 'fert_quality';
  res := public.farm_apply(w, 1, 'place_sprinkler', NULL, (res->'snapshot'->>'version')::integer, 'sql-spr-1', NULL, 'sprinkler_basic', NULL, true);
  ASSERT res->'snapshot'->'farm'->'plots'->1->>'sprinkler' = 'sprinkler_basic';

  -- Hold the first half of a crop in its previous season. A later build must
  -- use the same accumulated value, and harvesting must use that projection.
  v_now := 28 * 900000;
  v_crop := jsonb_build_object('cropSku', 'carrot', 'plantedAtMs', v_now - 10000, 'waterCount', 0);
  v_previous := public._farm_growth_duration('00000000-0000-4000-8000-000000000001', 0, v_crop, v_now - 1, 0, false);
  v_next := public._farm_growth_duration('00000000-0000-4000-8000-000000000001', 0, v_crop, v_now, 0, false);
  ASSERT v_next > v_previous;
  v_crop := v_crop || jsonb_build_object('growth', jsonb_build_object('version', 1, 'atMs', v_now, 'progress', 1));
  ASSERT (public._farm_growth_checkpoint('00000000-0000-4000-8000-000000000001', '{"plots":[]}', jsonb_build_object('plotId',0,'crop',v_crop),
    v_now + 1)->>'progress')::numeric = 1;
  ASSERT (public._farm_growth_checkpoint('00000000-0000-4000-8000-000000000001', '{"plots":[]}', jsonb_build_object('plotId',0,'crop',v_crop),
    v_now - 1)->>'progress')::numeric = 1;
  ASSERT public._farm_growth_ready_at(w, '{"plots":[]}', jsonb_build_object('plotId',0,'crop',v_crop),
    v_crop->'growth', v_now + 1) = v_now;
  ASSERT public._farm_growth_ready_at(w, '{"plots":[]}', '{"plotId":120,"crop":{"cropSku":"wheat","waterCount":0}}',
    '{"version":1,"atMs":800000,"progress":0.5}', 800000) = 950000;
  v_crop := jsonb_set(v_crop, '{growth,progress}', '0.5'::jsonb);
  ASSERT abs((public._farm_growth_checkpoint('00000000-0000-4000-8000-000000000001', '{"plots":[]}', jsonb_build_object('plotId',0,'crop',v_crop),
    v_now + v_next / 4)->>'progress')::numeric - 0.75) < 0.00001;

  PERFORM public._inventory_adjust_quality(w, 'shared', 'seed_tomato', 1, 'normal');
  res := public.farm_apply(w, 0, 'plant', 'seed_tomato', NULL, 'sql-tomato');
  ASSERT res->'snapshot'->'farm'->'plots'->0->'crop'->>'regrowRemaining' = '3';
  ASSERT (res->'snapshot'->'plots'->0->>'harvestReadyAtMs')::bigint > (res->'snapshot'->>'serverNowMs')::bigint;
  UPDATE public.world_farm_worlds
    SET farm_json = jsonb_set(farm_json, '{plots,0,crop,growth,progress}', '1'::jsonb)
    WHERE world_id = w;
  v_version := (res->'snapshot'->>'version')::integer;
  res := public.farm_apply(w, 0, 'harvest', NULL, v_version, 'sql-harvest-tomato');
  ASSERT res->'snapshot'->'farm'->'plots'->0->'crop'->>'regrowRemaining' = '2';
  ASSERT res->'snapshot'->'plots'->0->>'ready' = 'false';
  ASSERT res = public.farm_apply(w, 0, 'harvest', NULL, v_version, 'sql-harvest-tomato');
  BEGIN
    PERFORM public.farm_apply(w, 0, 'harvest', NULL, v_version, 'sql-harvest-tomato', NULL, NULL, 'tool_sickle_wide');
    RAISE EXCEPTION 'changed payload accepted';
  EXCEPTION WHEN SQLSTATE 'P0001' THEN
    ASSERT SQLERRM = 'IDEMPOTENCY_CONFLICT', SQLERRM;
  END;
  PERFORM set_config('request.jwt.claim.sub', current_setting('olw.test.partner'), true);
  BEGIN
    PERFORM public.farm_apply(w, 0, 'harvest', NULL, v_version, 'sql-harvest-tomato');
    RAISE EXCEPTION 'changed actor accepted';
  EXCEPTION WHEN SQLSTATE 'P0001' THEN
    ASSERT SQLERRM = 'IDEMPOTENCY_CONFLICT', SQLERRM;
  END;
  ASSERT public._farm_shared_any_qty(w, 'tomato') = (res->'harvested'->0->>'qty')::integer;
  PERFORM set_config('request.jwt.claim.sub', current_setting('olw.test.owner'), true);

  -- Owner plants flower bed
  res := public.farm_apply_deep_action(
    w,
    jsonb_build_object('kind', 'plant_flower', 'slotIndex', 0, 'flowerSku', 'tulip_red'),
    'deep-flower-1'
  );
  ASSERT res->'snapshot'->'flowerGarden'->'beds'->0->>'flowerSku' = 'tulip_red';

  -- Queue workshop flour (consumes 2 wheat) -> cancel refunds 2 wheat 100%
  res := public.farm_apply_deep_action(
    w,
    jsonb_build_object('kind', 'queue_workshop', 'workshopId', 'mill', 'recipeId', 'flour'),
    'deep-mill-q-1'
  );
  job_id := res->'snapshot'->'workshops'->'stations'->'mill'->'queue'->0->>'jobId';
  ASSERT job_id IS NOT NULL;
  ASSERT public._farm_shared_any_qty(w, 'wheat') = 0;

  res := public.farm_apply_deep_action(
    w,
    jsonb_build_object('kind', 'cancel_workshop', 'workshopId', 'mill', 'jobId', job_id),
    'deep-mill-c-1'
  );
  ASSERT public._farm_shared_any_qty(w, 'wheat') = 2;
  ASSERT public._farm_shared_qty(w, 'wheat', 'silver') = 1;
  ASSERT public._farm_shared_qty(w, 'wheat', 'gold') = 1;

  -- Partner adopts bee concurrently & replays idempotency key safely
  PERFORM set_config('request.jwt.claim.sub', current_setting('olw.test.partner'), true);
  res := public.farm_apply_deep_action(
    w,
    jsonb_build_object('kind', 'adopt_livestock', 'speciesId', 'bee', 'nickname', 'Ong Mật'),
    'deep-bee-1'
  );
  ASSERT jsonb_array_length(res->'snapshot'->'livestock'->'animals') = 1;
  res := public.farm_apply_deep_action(
    w,
    jsonb_build_object('kind', 'adopt_livestock', 'speciesId', 'bee', 'nickname', 'Ong Mật'),
    'deep-bee-1'
  );
  ASSERT (res->>'idempotentReplay')::boolean = true;
  ASSERT (res->'snapshot'->>'walletCoins')::integer = 820;

  ord_id := res->'snapshot'->'orderBoard'->'orders'->0->>'orderId';
  ASSERT ord_id IS NOT NULL;
END;
$$;
ROLLBACK;
