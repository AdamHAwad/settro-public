-- Campaign redemption runtime fields + constraints
-- Additive migration to harden POS-backed offer redemption semantics.

ALTER TABLE campaign_offers
  ADD COLUMN IF NOT EXISTS reward_value_cents INTEGER;

UPDATE campaign_offers
SET reward_value_cents = CASE
  WHEN reward_type = 'percent_off' THEN NULL
  ELSE GREATEST(
    1,
    ROUND((NULLIF(regexp_replace(reward_value, '[^0-9.]', '', 'g'), '')::numeric) * 100)
  )::INTEGER
END
WHERE reward_type IN ('amount_off', 'free_item', 'free_drink')
  AND reward_value_cents IS NULL
  AND NULLIF(regexp_replace(reward_value, '[^0-9.]', '', 'g'), '') IS NOT NULL;

ALTER TABLE campaign_redemptions
  ADD COLUMN IF NOT EXISTS claimed_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS redeemed_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS voided_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS void_reason TEXT;

CREATE INDEX IF NOT EXISTS idx_campaign_redemptions_restaurant_status
  ON campaign_redemptions(restaurant_id, status);

CREATE INDEX IF NOT EXISTS idx_campaign_redemptions_contact_status
  ON campaign_redemptions(contact_id, status);

CREATE INDEX IF NOT EXISTS idx_campaign_redemptions_redeemed_order
  ON campaign_redemptions(redeemed_order_id)
  WHERE redeemed_order_id IS NOT NULL;

ALTER TABLE campaign_offers
  DROP CONSTRAINT IF EXISTS campaign_offers_reward_value_shape_check;

ALTER TABLE campaign_offers
  ADD CONSTRAINT campaign_offers_reward_value_shape_check CHECK (
    (
      reward_type = 'percent_off'
      AND NULLIF(regexp_replace(reward_value, '[^0-9.]', '', 'g'), '') IS NOT NULL
      AND (NULLIF(regexp_replace(reward_value, '[^0-9.]', '', 'g'), '')::numeric) > 0
      AND (NULLIF(regexp_replace(reward_value, '[^0-9.]', '', 'g'), '')::numeric) <= 100
    )
    OR
    (
      reward_type IN ('amount_off', 'free_item', 'free_drink')
      AND COALESCE(reward_value_cents, 0) > 0
    )
  );
