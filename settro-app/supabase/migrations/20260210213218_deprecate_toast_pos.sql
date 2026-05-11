-- Deprecate Toast integration and lock supported POS providers to Square + Clover.
--
-- Goals:
-- 1) Migrate any legacy Toast restaurants to a safe link-only fallback (generic) and disable AI ordering.
-- 2) Ensure no in-flight Toast orders/conversations remain in Toast-only states.
-- 3) Remove Toast-specific ordering_url domain validation.
-- 4) Remove Toast-only order status (awaiting_verification).

-- 1) Migrate legacy restaurants and capture the affected IDs.
WITH migrated_restaurants AS (
  UPDATE restaurants
  SET ordering_site_type = 'generic',
      ai_ordering_enabled = FALSE,
      updated_at = NOW()
  WHERE ordering_site_type = 'toast'
  RETURNING id
)
-- 2) Fail any in-flight orders that belong to migrated restaurants.
UPDATE orders o
SET status = 'failed',
    error_message = COALESCE(o.error_message, 'Legacy POS integration removed'),
    payment_token = NULL,
    payment_token_expires_at = NULL,
    verification_code = NULL,
    verification_code_expires_at = NULL,
    updated_at = NOW()
FROM migrated_restaurants mr
WHERE mr.id = o.restaurant_id
  AND o.status IN ('awaiting_verification', 'processing', 'cart_ready', 'payment_pending', 'placing');

-- 3) Reset any Toast-only conversation states.
UPDATE conversations
SET state = 'IDLE',
    state_expires_at = NULL,
    updated_at = NOW()
WHERE state = 'WAITING_VERIFICATION_CODE';

-- 4) Restrict ordering_site_type allowed values.
ALTER TABLE restaurants
  DROP CONSTRAINT IF EXISTS restaurants_ordering_site_type_check;

ALTER TABLE restaurants
  ADD CONSTRAINT restaurants_ordering_site_type_check
    CHECK (ordering_site_type IN ('generic', 'square', 'clover'));

-- 5) Remove default ordering_site_type (was 'toast' historically).
ALTER TABLE restaurants
  ALTER COLUMN ordering_site_type DROP DEFAULT;

-- 6) Remove Toast-only ordering_url domain validation.
DROP TRIGGER IF EXISTS validate_ordering_url_insert ON restaurants;
DROP TRIGGER IF EXISTS validate_ordering_url_update ON restaurants;
DROP FUNCTION IF EXISTS validate_ordering_url();

-- Best-effort cleanup of the default setting row, if present.
DELETE FROM app_settings WHERE key = 'allowed_ordering_domains';

-- 7) Remove Toast-only order status: awaiting_verification.
ALTER TABLE orders DROP CONSTRAINT IF EXISTS orders_status_check;
ALTER TABLE orders ADD CONSTRAINT orders_status_check
  CHECK (status IN (
    'pending',
    'processing',
    'cart_ready',
    'payment_pending',
    'placing',
    'completed',
    'failed',
    'cancelled',
    'canceled'
  ));
