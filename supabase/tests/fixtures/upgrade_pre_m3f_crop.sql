-- Fixture for the last migration, after the legacy farm table and RPCs exist.
DO $$
DECLARE legacy_world uuid;
BEGIN
  SELECT world_id INTO STRICT legacy_world FROM public.olw_upgrade_fixture;
  PERFORM public._farm_ensure_row(legacy_world);
  UPDATE public.world_farm_worlds
  SET farm_json = jsonb_set(farm_json, '{plots,0}', jsonb_build_object(
    'plotId', 0, 'soil', 'planted', 'crop', jsonb_build_object(
      'cropSku', 'tomato', 'plantedAtMs', public._farm_now_ms() - 86400000,
      'waterCount', 1, 'regrowRemaining', 0, 'isRegrowCycle', false)))
  WHERE world_id = legacy_world;
END;
$$;
