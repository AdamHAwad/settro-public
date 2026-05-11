ALTER TABLE restaurants
ADD COLUMN IF NOT EXISTS clover_merchant_id TEXT,
ADD COLUMN IF NOT EXISTS install_source TEXT;

ALTER TABLE conversations
ADD COLUMN IF NOT EXISTS is_demo BOOLEAN NOT NULL DEFAULT FALSE;

UPDATE restaurants
SET clover_merchant_id = NULLIF(BTRIM(ordering_site_config->>'clover_merchant_id'), '')
WHERE clover_merchant_id IS NULL
  AND NULLIF(BTRIM(ordering_site_config->>'clover_merchant_id'), '') IS NOT NULL;

DO $$
DECLARE
  duplicate_ids TEXT;
BEGIN
  SELECT string_agg(clover_merchant_id, ', ' ORDER BY clover_merchant_id)
  INTO duplicate_ids
  FROM (
    SELECT clover_merchant_id
    FROM restaurants
    WHERE clover_merchant_id IS NOT NULL
    GROUP BY clover_merchant_id
    HAVING COUNT(*) > 1
    ORDER BY clover_merchant_id
    LIMIT 10
  ) duplicates;

  IF duplicate_ids IS NOT NULL THEN
    RAISE EXCEPTION
      'Clover merchant backfill blocked by duplicate restaurants.clover_merchant_id values: %',
      duplicate_ids;
  END IF;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS idx_restaurants_clover_merchant_id_unique
  ON restaurants (clover_merchant_id)
  WHERE clover_merchant_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_conversations_restaurant_demo_updated_at
  ON conversations (restaurant_id, is_demo, updated_at DESC);
