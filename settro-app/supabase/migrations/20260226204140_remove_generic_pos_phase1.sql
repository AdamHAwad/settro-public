-- Phase 1 cutover: remove generic POS routing and enforce integrated providers only.

-- 1) Ensure integrated providers are always conversationally enabled.
UPDATE restaurants
SET ai_ordering_enabled = TRUE,
    updated_at = NOW()
WHERE ordering_site_type IN ('square', 'clover')
  AND ai_ordering_enabled = FALSE;

-- 2) Recover any legacy link-state conversations to a safe terminal state.
UPDATE conversations
SET state = 'IDLE',
    state_expires_at = NULL,
    updated_at = NOW()
WHERE state IN ('WAITING_LINK_CLICK', 'WAITING_NAME');

-- 3) Abort if any restaurants are still not mapped to Square/Clover.
DO $$
DECLARE
  nonconforming_count INTEGER;
BEGIN
  SELECT COUNT(*)
  INTO nonconforming_count
  FROM restaurants
  WHERE ordering_site_type IS NULL
     OR ordering_site_type NOT IN ('square', 'clover');

  IF nonconforming_count > 0 THEN
    RAISE EXCEPTION
      'Cutover blocked: % restaurants have unsupported ordering_site_type (must be square/clover).',
      nonconforming_count;
  END IF;
END
$$;

-- 4) Enforce strict provider constraint.
ALTER TABLE restaurants
  DROP CONSTRAINT IF EXISTS restaurants_ordering_site_type_check;

ALTER TABLE restaurants
  ALTER COLUMN ordering_site_type SET NOT NULL;

ALTER TABLE restaurants
  ADD CONSTRAINT restaurants_ordering_site_type_check
    CHECK (ordering_site_type IN ('square', 'clover'));
