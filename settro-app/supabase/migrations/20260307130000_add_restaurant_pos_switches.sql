CREATE TABLE IF NOT EXISTS public.restaurant_pos_switches (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  restaurant_id UUID NOT NULL REFERENCES public.restaurants(id) ON DELETE CASCADE,
  initiated_by_user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  from_provider TEXT NOT NULL CHECK (from_provider IN ('square', 'clover')),
  to_provider TEXT NOT NULL CHECK (to_provider IN ('square', 'clover')),
  status TEXT NOT NULL CHECK (status IN ('awaiting_auth', 'syncing_target_menu', 'failed', 'completed', 'cancelled')),
  error TEXT,
  started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  authorization_completed_at TIMESTAMPTZ,
  menu_sync_completed_at TIMESTAMPTZ,
  completed_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_restaurant_pos_switches_restaurant_started_at
  ON public.restaurant_pos_switches (restaurant_id, started_at DESC);

CREATE UNIQUE INDEX IF NOT EXISTS idx_restaurant_pos_switches_non_terminal
  ON public.restaurant_pos_switches (restaurant_id)
  WHERE status IN ('awaiting_auth', 'syncing_target_menu');

ALTER TABLE public.restaurant_pos_switches ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Owners can view own restaurant pos switches" ON public.restaurant_pos_switches;
CREATE POLICY "Owners can view own restaurant pos switches"
  ON public.restaurant_pos_switches
  FOR SELECT
  USING (
    EXISTS (
      SELECT 1
      FROM public.user_restaurants ur
      WHERE ur.restaurant_id = restaurant_pos_switches.restaurant_id
        AND ur.user_id = auth.uid()
        AND ur.role = 'owner'
    )
  );

DROP POLICY IF EXISTS "Owners can insert own restaurant pos switches" ON public.restaurant_pos_switches;
CREATE POLICY "Owners can insert own restaurant pos switches"
  ON public.restaurant_pos_switches
  FOR INSERT
  WITH CHECK (
    EXISTS (
      SELECT 1
      FROM public.user_restaurants ur
      WHERE ur.restaurant_id = restaurant_pos_switches.restaurant_id
        AND ur.user_id = auth.uid()
        AND ur.role = 'owner'
    )
  );

DROP POLICY IF EXISTS "Owners can update own restaurant pos switches" ON public.restaurant_pos_switches;
CREATE POLICY "Owners can update own restaurant pos switches"
  ON public.restaurant_pos_switches
  FOR UPDATE
  USING (
    EXISTS (
      SELECT 1
      FROM public.user_restaurants ur
      WHERE ur.restaurant_id = restaurant_pos_switches.restaurant_id
        AND ur.user_id = auth.uid()
        AND ur.role = 'owner'
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1
      FROM public.user_restaurants ur
      WHERE ur.restaurant_id = restaurant_pos_switches.restaurant_id
        AND ur.user_id = auth.uid()
        AND ur.role = 'owner'
    )
  );

CREATE OR REPLACE FUNCTION public.jsonb_without_keys(input_jsonb JSONB, keys TEXT[])
RETURNS JSONB
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT COALESCE(
    (
      SELECT jsonb_object_agg(key, value)
      FROM jsonb_each(COALESCE(input_jsonb, '{}'::jsonb))
      WHERE NOT (key = ANY(COALESCE(keys, ARRAY[]::text[])))
    ),
    '{}'::jsonb
  );
$$;

NOTIFY pgrst, 'reload schema';

CREATE OR REPLACE FUNCTION public.get_restaurant_pos_switch_blockers(
  p_restaurant_id UUID,
  p_target_provider TEXT,
  p_exclude_switch_id UUID DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  reasons TEXT[] := ARRAY[]::TEXT[];
  current_provider TEXT;
  has_active_orders BOOLEAN := FALSE;
  has_active_conversations BOOLEAN := FALSE;
  has_menu_sync_in_progress BOOLEAN := FALSE;
  has_switch_in_progress BOOLEAN := FALSE;
BEGIN
  SELECT ordering_site_type
  INTO current_provider
  FROM public.restaurants
  WHERE id = p_restaurant_id;

  IF current_provider IS NULL THEN
    reasons := array_append(reasons, 'restaurant_not_found');
  END IF;

  IF p_target_provider IS NULL OR p_target_provider NOT IN ('square', 'clover') THEN
    reasons := array_append(reasons, 'invalid_target_provider');
  END IF;

  IF current_provider IS NOT NULL AND current_provider NOT IN ('square', 'clover') THEN
    reasons := array_append(reasons, 'unsupported_current_provider');
  END IF;

  IF current_provider IS NOT NULL AND p_target_provider IS NOT NULL AND current_provider = p_target_provider THEN
    reasons := array_append(reasons, 'same_provider');
  END IF;

  SELECT EXISTS (
    SELECT 1
    FROM public.orders o
    WHERE o.restaurant_id = p_restaurant_id
      AND o.status IN ('processing', 'cart_ready', 'payment_pending', 'placing')
  )
  INTO has_active_orders;

  IF has_active_orders THEN
    reasons := array_append(reasons, 'active_orders');
  END IF;

  SELECT EXISTS (
    SELECT 1
    FROM public.conversations c
    WHERE c.restaurant_id = p_restaurant_id
      AND c.state IN ('PROCESSING_ORDER', 'WAITING_CART_CONFIRM', 'WAITING_MODIFICATION', 'WAITING_PAYMENT', 'PLACING_ORDER')
  )
  INTO has_active_conversations;

  IF has_active_conversations THEN
    reasons := array_append(reasons, 'active_conversations');
  END IF;

  SELECT EXISTS (
    SELECT 1
    FROM public.restaurant_menu_cache mc
    WHERE mc.restaurant_id = p_restaurant_id
      AND mc.scrape_status = 'in_progress'
      AND mc.pos_type IN (
        COALESCE(current_provider, ''),
        COALESCE(p_target_provider, '')
      )
  )
  INTO has_menu_sync_in_progress;

  IF has_menu_sync_in_progress THEN
    reasons := array_append(reasons, 'menu_sync_in_progress');
  END IF;

  SELECT EXISTS (
    SELECT 1
    FROM public.restaurant_pos_switches s
    WHERE s.restaurant_id = p_restaurant_id
      AND s.status IN ('awaiting_auth', 'syncing_target_menu')
      AND (p_exclude_switch_id IS NULL OR s.id <> p_exclude_switch_id)
  )
  INTO has_switch_in_progress;

  IF has_switch_in_progress THEN
    reasons := array_append(reasons, 'switch_in_progress');
  END IF;

  RETURN jsonb_build_object(
    'blocked', COALESCE(array_length(reasons, 1), 0) > 0,
    'reasons', to_jsonb(COALESCE(reasons, ARRAY[]::TEXT[])),
    'current_provider', current_provider
  );
END;
$$;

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
    RETURN jsonb_build_object('ok', FALSE, 'status', 'failed', 'error', 'Target provider menu sync is not complete');
  END IF;

  IF COALESCE(v_target_cache.item_count, 0) <= 0
     AND COALESCE((v_target_cache.menu_data->>'total_items')::INTEGER, 0) <= 0 THEN
    UPDATE public.restaurant_pos_switches
    SET status = 'failed',
        error = 'Target provider menu sync completed without items',
        completed_at = NOW()
    WHERE id = v_switch.id;
    RETURN jsonb_build_object('ok', FALSE, 'status', 'failed', 'error', 'Target provider menu sync completed without items');
  END IF;

  IF v_restaurant.ordering_site_type IS DISTINCT FROM v_switch.from_provider THEN
    UPDATE public.restaurant_pos_switches
    SET status = 'failed',
        error = CONCAT('Active provider changed before cutover (expected ', v_switch.from_provider, ', found ', COALESCE(v_restaurant.ordering_site_type, 'null'), ')'),
        completed_at = NOW()
    WHERE id = v_switch.id;
    RETURN jsonb_build_object('ok', FALSE, 'status', 'failed', 'error', 'Active provider changed before cutover');
  END IF;

  v_cfg := COALESCE(v_restaurant.ordering_site_config, '{}'::jsonb);
  v_manual_hours := LOWER(COALESCE(v_cfg->>'open_hours_source', '')) = 'manual';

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

  IF p_open_hours IS NOT NULL AND NOT v_manual_hours THEN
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
        WHEN p_open_hours IS NOT NULL AND NOT v_manual_hours THEN p_open_hours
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
