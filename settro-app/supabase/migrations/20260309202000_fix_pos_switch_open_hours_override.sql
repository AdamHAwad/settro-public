DROP FUNCTION IF EXISTS public.finalize_restaurant_pos_switch(UUID, TEXT[], JSONB);

CREATE OR REPLACE FUNCTION public.finalize_restaurant_pos_switch(
  p_switch_id UUID,
  p_fulfillment_modes TEXT[] DEFAULT NULL,
  p_open_hours JSONB DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_switch public.restaurant_pos_switches%ROWTYPE;
  v_restaurant RECORD;
  v_blockers JSONB;
  v_cfg JSONB;
  v_new_cfg JSONB;
  v_manual_hours BOOLEAN := FALSE;
  v_apply_provider_hours BOOLEAN := FALSE;
  v_target_cache RECORD;
BEGIN
  SELECT *
  INTO v_switch
  FROM public.restaurant_pos_switches
  WHERE id = p_switch_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', FALSE, 'status', 'not_found', 'error', 'Switch not found');
  END IF;

  IF v_switch.status NOT IN ('awaiting_auth', 'syncing_target_menu') THEN
    RETURN jsonb_build_object('ok', FALSE, 'status', v_switch.status, 'error', 'Switch is not pending');
  END IF;

  SELECT id, ordering_site_type, ordering_site_config
  INTO v_restaurant
  FROM public.restaurants
  WHERE id = v_switch.restaurant_id
  FOR UPDATE;

  IF NOT FOUND THEN
    UPDATE public.restaurant_pos_switches
    SET status = 'failed',
        error = 'Restaurant not found during cutover',
        completed_at = NOW()
    WHERE id = v_switch.id;
    RETURN jsonb_build_object('ok', FALSE, 'status', 'failed', 'error', 'Restaurant not found during cutover');
  END IF;

  v_blockers := public.get_restaurant_pos_switch_blockers(v_switch.restaurant_id, v_switch.to_provider, v_switch.id);
  IF COALESCE((v_blockers->>'blocked')::BOOLEAN, FALSE) THEN
    UPDATE public.restaurant_pos_switches
    SET status = 'failed',
        error = CONCAT('Cutover blocked: ', array_to_string(ARRAY(SELECT jsonb_array_elements_text(v_blockers->'reasons')), ', ')),
        completed_at = NOW()
    WHERE id = v_switch.id;

    RETURN jsonb_build_object(
      'ok', FALSE,
      'status', 'failed',
      'error', 'Cutover blocked',
      'reasons', COALESCE(v_blockers->'reasons', '[]'::jsonb)
    );
  END IF;

  SELECT scrape_status, item_count, menu_data
  INTO v_target_cache
  FROM public.restaurant_menu_cache
  WHERE restaurant_id = v_switch.restaurant_id
    AND pos_type = v_switch.to_provider
  LIMIT 1;

  IF v_target_cache.scrape_status IS DISTINCT FROM 'completed' THEN
    UPDATE public.restaurant_pos_switches
    SET status = 'failed',
        error = 'Target provider menu sync is not complete',
        completed_at = NOW()
    WHERE id = v_switch.id;

    RETURN jsonb_build_object(
      'ok', FALSE,
      'status', 'failed',
      'error', 'Target provider menu sync is not complete'
    );
  END IF;

  v_cfg := COALESCE(v_restaurant.ordering_site_config, '{}'::JSONB);
  v_new_cfg := v_cfg;
  v_manual_hours := LOWER(COALESCE(v_cfg->>'open_hours_source', '')) = 'manual';
  v_apply_provider_hours :=
    p_open_hours IS NOT NULL
    AND (
      NOT v_manual_hours
      OR v_switch.from_provider IS DISTINCT FROM v_switch.to_provider
    );

  IF v_switch.from_provider = 'square' THEN
    v_new_cfg := public.jsonb_without_keys(
      v_cfg,
      ARRAY[
        'square_location_id',
        'square_merchant_id',
        'square_access_token',
        'square_refresh_token',
        'square_token_expires_at'
      ]
    );
  ELSE
    v_new_cfg := public.jsonb_without_keys(
      v_cfg,
      ARRAY[
        'clover_market',
        'clover_environment',
        'clover_merchant_id',
        'clover_access_token',
        'clover_refresh_token',
        'clover_token_expires_at',
        'clover_refresh_token_expires_at',
        'clover_api_access_key',
        'clover_ecom_read_payments_ok',
        'clover_ecom_read_payments_status',
        'clover_ecom_read_payments_checked_at',
        'clover_order_type_id_pickup',
        'clover_order_type_id_delivery'
      ]
    );
  END IF;

  IF v_apply_provider_hours THEN
    v_new_cfg := public.jsonb_without_keys(v_new_cfg, ARRAY['open_hours_manual_updated_at']);
    v_new_cfg := jsonb_set(v_new_cfg, '{open_hours_source}', to_jsonb(v_switch.to_provider), TRUE);
    v_new_cfg := jsonb_set(v_new_cfg, '{open_hours_synced_at}', to_jsonb(NOW()), TRUE);
  END IF;

  UPDATE public.restaurants
  SET ordering_site_type = v_switch.to_provider,
      ordering_url = NULL,
      ai_ordering_enabled = TRUE,
      fulfillment_modes = CASE
        WHEN p_fulfillment_modes IS NOT NULL THEN p_fulfillment_modes
        ELSE fulfillment_modes
      END,
      open_hours = CASE
        WHEN v_apply_provider_hours THEN p_open_hours
        ELSE open_hours
      END,
      ordering_site_config = v_new_cfg,
      updated_at = NOW()
  WHERE id = v_switch.restaurant_id;

  UPDATE public.restaurant_pos_switches
  SET status = 'completed',
      error = NULL,
      menu_sync_completed_at = COALESCE(menu_sync_completed_at, NOW()),
      completed_at = NOW()
  WHERE id = v_switch.id;

  RETURN jsonb_build_object(
    'ok', TRUE,
    'status', 'completed',
    'restaurant_id', v_switch.restaurant_id,
    'from_provider', v_switch.from_provider,
    'to_provider', v_switch.to_provider
  );
END;
$$;

NOTIFY pgrst, 'reload schema';
