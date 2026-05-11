-- Campaigns Multichannel Revamp
-- Additive migration to support all-plan campaign access, scale-only SMS,
-- channel deliveries, offer campaigns, and redemption tracking.

ALTER TABLE sms_campaigns
  ADD COLUMN IF NOT EXISTS channel_targets TEXT[] NOT NULL DEFAULT ARRAY['sms'],
  ADD COLUMN IF NOT EXISTS campaign_kind TEXT NOT NULL DEFAULT 'broadcast',
  ADD COLUMN IF NOT EXISTS is_promotional BOOLEAN NOT NULL DEFAULT TRUE,
  ADD COLUMN IF NOT EXISTS studio_project_id UUID,
  ADD COLUMN IF NOT EXISTS offer_id UUID,
  ADD COLUMN IF NOT EXISTS send_idempotency_key TEXT;

UPDATE sms_campaigns
SET channel_targets = ARRAY['sms']
WHERE channel_targets IS NULL OR CARDINALITY(channel_targets) = 0;

ALTER TABLE sms_campaigns
  DROP CONSTRAINT IF EXISTS valid_campaign_status;

ALTER TABLE sms_campaigns
  ADD CONSTRAINT valid_campaign_status CHECK (
    status IN (
      'draft',
      'scheduled',
      'sending',
      'completed',
      'completed_partial',
      'failed',
      'paused',
      'cancelled'
    )
  );

ALTER TABLE sms_campaigns
  DROP CONSTRAINT IF EXISTS sms_campaigns_campaign_kind_check;

ALTER TABLE sms_campaigns
  ADD CONSTRAINT sms_campaigns_campaign_kind_check CHECK (
    campaign_kind IN ('broadcast', 'offer')
  );

ALTER TABLE sms_campaigns
  DROP CONSTRAINT IF EXISTS sms_campaigns_channel_targets_check;

ALTER TABLE sms_campaigns
  ADD CONSTRAINT sms_campaigns_channel_targets_check CHECK (
    CARDINALITY(channel_targets) > 0
    AND channel_targets <@ ARRAY['sms', 'facebook', 'instagram']::TEXT[]
  );

CREATE TABLE IF NOT EXISTS campaign_offers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  campaign_id UUID NOT NULL REFERENCES sms_campaigns(id) ON DELETE CASCADE,
  restaurant_id UUID NOT NULL REFERENCES restaurants(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  reward_type TEXT NOT NULL,
  reward_value TEXT NOT NULL,
  cta_keyword TEXT NOT NULL,
  cta_token_prefix TEXT NOT NULL,
  max_redemptions_per_contact INTEGER NOT NULL DEFAULT 1,
  expires_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT campaign_offers_reward_type_check CHECK (
    reward_type IN ('free_item', 'percent_off', 'amount_off', 'free_drink')
  ),
  CONSTRAINT campaign_offers_max_redemptions_check CHECK (max_redemptions_per_contact > 0)
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_campaign_offers_campaign
  ON campaign_offers(campaign_id);

CREATE INDEX IF NOT EXISTS idx_campaign_offers_restaurant
  ON campaign_offers(restaurant_id);

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'sms_campaigns_offer_id_fkey'
      AND conrelid = 'sms_campaigns'::regclass
  ) THEN
    ALTER TABLE sms_campaigns
      ADD CONSTRAINT sms_campaigns_offer_id_fkey
      FOREIGN KEY (offer_id)
      REFERENCES campaign_offers(id)
      ON DELETE SET NULL;
  END IF;
END;
$$;

CREATE TABLE IF NOT EXISTS campaign_deliveries (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  campaign_id UUID NOT NULL REFERENCES sms_campaigns(id) ON DELETE CASCADE,
  restaurant_id UUID NOT NULL REFERENCES restaurants(id) ON DELETE CASCADE,
  contact_id UUID NOT NULL REFERENCES contacts(id) ON DELETE CASCADE,
  channel TEXT NOT NULL,
  destination TEXT,
  provider_message_id TEXT,
  status TEXT NOT NULL DEFAULT 'pending',
  attempt_count INTEGER NOT NULL DEFAULT 0,
  error_code TEXT,
  error_message TEXT,
  sent_at TIMESTAMPTZ,
  delivered_at TIMESTAMPTZ,
  failed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT campaign_deliveries_channel_check CHECK (
    channel IN ('sms', 'facebook', 'instagram')
  ),
  CONSTRAINT campaign_deliveries_status_check CHECK (
    status IN ('pending', 'sent', 'delivered', 'failed', 'blocked', 'skipped')
  ),
  CONSTRAINT campaign_deliveries_attempt_count_check CHECK (attempt_count >= 0),
  UNIQUE (campaign_id, contact_id, channel)
);

CREATE INDEX IF NOT EXISTS idx_campaign_deliveries_campaign
  ON campaign_deliveries(campaign_id);

CREATE INDEX IF NOT EXISTS idx_campaign_deliveries_status
  ON campaign_deliveries(status);

CREATE INDEX IF NOT EXISTS idx_campaign_deliveries_channel
  ON campaign_deliveries(channel);

CREATE TABLE IF NOT EXISTS campaign_redemptions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  offer_id UUID NOT NULL REFERENCES campaign_offers(id) ON DELETE CASCADE,
  campaign_id UUID NOT NULL REFERENCES sms_campaigns(id) ON DELETE CASCADE,
  restaurant_id UUID NOT NULL REFERENCES restaurants(id) ON DELETE CASCADE,
  contact_id UUID NOT NULL REFERENCES contacts(id) ON DELETE CASCADE,
  channel TEXT NOT NULL,
  source_event_id UUID REFERENCES events(id) ON DELETE SET NULL,
  status TEXT NOT NULL DEFAULT 'pending',
  redeemed_order_id UUID REFERENCES orders(id) ON DELETE SET NULL,
  pos_provider TEXT,
  pos_reference TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT campaign_redemptions_channel_check CHECK (
    channel IN ('sms', 'facebook', 'instagram')
  ),
  CONSTRAINT campaign_redemptions_status_check CHECK (
    status IN ('pending', 'applied', 'redeemed', 'voided', 'expired')
  ),
  UNIQUE (offer_id, contact_id)
);

CREATE INDEX IF NOT EXISTS idx_campaign_redemptions_campaign
  ON campaign_redemptions(campaign_id);

CREATE INDEX IF NOT EXISTS idx_campaign_redemptions_offer
  ON campaign_redemptions(offer_id);

CREATE INDEX IF NOT EXISTS idx_campaign_redemptions_status
  ON campaign_redemptions(status);

ALTER TABLE events
  ADD COLUMN IF NOT EXISTS campaign_id UUID REFERENCES sms_campaigns(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS campaign_channel TEXT,
  ADD COLUMN IF NOT EXISTS campaign_offer_id UUID REFERENCES campaign_offers(id) ON DELETE SET NULL;

ALTER TABLE orders
  ADD COLUMN IF NOT EXISTS campaign_id UUID REFERENCES sms_campaigns(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS campaign_channel TEXT,
  ADD COLUMN IF NOT EXISTS campaign_offer_id UUID REFERENCES campaign_offers(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_events_campaign_id ON events(campaign_id);
CREATE INDEX IF NOT EXISTS idx_orders_campaign_id ON orders(campaign_id);

CREATE OR REPLACE FUNCTION update_campaign_stats_from_deliveries()
RETURNS TRIGGER AS $$
BEGIN
  UPDATE sms_campaigns
  SET
    total_recipients = (
      SELECT COUNT(*)
      FROM campaign_deliveries
      WHERE campaign_id = COALESCE(NEW.campaign_id, OLD.campaign_id)
    ),
    sent_count = (
      SELECT COUNT(*)
      FROM campaign_deliveries
      WHERE campaign_id = COALESCE(NEW.campaign_id, OLD.campaign_id)
        AND status IN ('sent', 'delivered')
    ),
    delivered_count = (
      SELECT COUNT(*)
      FROM campaign_deliveries
      WHERE campaign_id = COALESCE(NEW.campaign_id, OLD.campaign_id)
        AND status = 'delivered'
    ),
    failed_count = (
      SELECT COUNT(*)
      FROM campaign_deliveries
      WHERE campaign_id = COALESCE(NEW.campaign_id, OLD.campaign_id)
        AND status IN ('failed', 'blocked')
    ),
    updated_at = NOW()
  WHERE id = COALESCE(NEW.campaign_id, OLD.campaign_id);

  RETURN COALESCE(NEW, OLD);
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS update_campaign_stats_from_deliveries_trigger ON campaign_deliveries;
CREATE TRIGGER update_campaign_stats_from_deliveries_trigger
  AFTER INSERT OR UPDATE OF status OR DELETE ON campaign_deliveries
  FOR EACH ROW
  EXECUTE FUNCTION update_campaign_stats_from_deliveries();

CREATE OR REPLACE FUNCTION update_campaign_entity_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS campaign_deliveries_updated_at_trigger ON campaign_deliveries;
CREATE TRIGGER campaign_deliveries_updated_at_trigger
  BEFORE UPDATE ON campaign_deliveries
  FOR EACH ROW
  EXECUTE FUNCTION update_campaign_entity_updated_at();

DROP TRIGGER IF EXISTS campaign_offers_updated_at_trigger ON campaign_offers;
CREATE TRIGGER campaign_offers_updated_at_trigger
  BEFORE UPDATE ON campaign_offers
  FOR EACH ROW
  EXECUTE FUNCTION update_campaign_entity_updated_at();

DROP TRIGGER IF EXISTS campaign_redemptions_updated_at_trigger ON campaign_redemptions;
CREATE TRIGGER campaign_redemptions_updated_at_trigger
  BEFORE UPDATE ON campaign_redemptions
  FOR EACH ROW
  EXECUTE FUNCTION update_campaign_entity_updated_at();

ALTER TABLE campaign_deliveries ENABLE ROW LEVEL SECURITY;
ALTER TABLE campaign_offers ENABLE ROW LEVEL SECURITY;
ALTER TABLE campaign_redemptions ENABLE ROW LEVEL SECURITY;

CREATE POLICY "campaign_deliveries_select_policy" ON campaign_deliveries
  FOR SELECT USING (
    EXISTS (
      SELECT 1
      FROM user_restaurants ur
      WHERE ur.restaurant_id = campaign_deliveries.restaurant_id
        AND ur.user_id = auth.uid()
    )
  );

CREATE POLICY "campaign_deliveries_insert_policy" ON campaign_deliveries
  FOR INSERT WITH CHECK (
    EXISTS (
      SELECT 1
      FROM user_restaurants ur
      WHERE ur.restaurant_id = campaign_deliveries.restaurant_id
        AND ur.user_id = auth.uid()
    )
  );

CREATE POLICY "campaign_deliveries_update_policy" ON campaign_deliveries
  FOR UPDATE USING (
    EXISTS (
      SELECT 1
      FROM user_restaurants ur
      WHERE ur.restaurant_id = campaign_deliveries.restaurant_id
        AND ur.user_id = auth.uid()
    )
  );

CREATE POLICY "campaign_offers_select_policy" ON campaign_offers
  FOR SELECT USING (
    EXISTS (
      SELECT 1
      FROM user_restaurants ur
      WHERE ur.restaurant_id = campaign_offers.restaurant_id
        AND ur.user_id = auth.uid()
    )
  );

CREATE POLICY "campaign_offers_insert_policy" ON campaign_offers
  FOR INSERT WITH CHECK (
    EXISTS (
      SELECT 1
      FROM user_restaurants ur
      WHERE ur.restaurant_id = campaign_offers.restaurant_id
        AND ur.user_id = auth.uid()
    )
  );

CREATE POLICY "campaign_offers_update_policy" ON campaign_offers
  FOR UPDATE USING (
    EXISTS (
      SELECT 1
      FROM user_restaurants ur
      WHERE ur.restaurant_id = campaign_offers.restaurant_id
        AND ur.user_id = auth.uid()
    )
  );

CREATE POLICY "campaign_offers_delete_policy" ON campaign_offers
  FOR DELETE USING (
    EXISTS (
      SELECT 1
      FROM user_restaurants ur
      WHERE ur.restaurant_id = campaign_offers.restaurant_id
        AND ur.user_id = auth.uid()
    )
  );

CREATE POLICY "campaign_redemptions_select_policy" ON campaign_redemptions
  FOR SELECT USING (
    EXISTS (
      SELECT 1
      FROM user_restaurants ur
      WHERE ur.restaurant_id = campaign_redemptions.restaurant_id
        AND ur.user_id = auth.uid()
    )
  );

CREATE POLICY "campaign_redemptions_insert_policy" ON campaign_redemptions
  FOR INSERT WITH CHECK (
    EXISTS (
      SELECT 1
      FROM user_restaurants ur
      WHERE ur.restaurant_id = campaign_redemptions.restaurant_id
        AND ur.user_id = auth.uid()
    )
  );

CREATE POLICY "campaign_redemptions_update_policy" ON campaign_redemptions
  FOR UPDATE USING (
    EXISTS (
      SELECT 1
      FROM user_restaurants ur
      WHERE ur.restaurant_id = campaign_redemptions.restaurant_id
        AND ur.user_id = auth.uid()
    )
  );

GRANT ALL ON campaign_deliveries TO service_role;
GRANT ALL ON campaign_offers TO service_role;
GRANT ALL ON campaign_redemptions TO service_role;
