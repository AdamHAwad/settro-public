-- SMS Campaigns Migration
-- Enables restaurants to send promotional SMS messages to opted-in customers.

-- Create sms_campaigns table
CREATE TABLE IF NOT EXISTS sms_campaigns (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  restaurant_id UUID NOT NULL REFERENCES restaurants(id) ON DELETE CASCADE,

  -- Campaign metadata
  name VARCHAR(255) NOT NULL,
  description TEXT,
  status VARCHAR(20) NOT NULL DEFAULT 'draft',

  -- Message content
  message_template TEXT NOT NULL,

  -- Targeting/Audience
  audience_segment VARCHAR(50) NOT NULL DEFAULT 'all_customers',
  target_criteria JSONB,

  -- Scheduling
  scheduled_at TIMESTAMPTZ,
  started_at TIMESTAMPTZ,
  completed_at TIMESTAMPTZ,

  -- Tracking stats
  total_recipients INTEGER NOT NULL DEFAULT 0,
  sent_count INTEGER NOT NULL DEFAULT 0,
  delivered_count INTEGER NOT NULL DEFAULT 0,
  failed_count INTEGER NOT NULL DEFAULT 0,

  -- Metadata
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_by UUID REFERENCES auth.users(id),

  CONSTRAINT valid_campaign_status CHECK (
    status IN ('draft', 'scheduled', 'sending', 'completed', 'paused', 'cancelled')
  ),
  CONSTRAINT valid_audience_segment CHECK (
    audience_segment IN ('all_customers', 'repeat_customers', 'inactive_customers', 'high_value', 'new_customers')
  )
);

-- Create sms_campaign_recipients table to track individual message delivery
CREATE TABLE IF NOT EXISTS sms_campaign_recipients (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  campaign_id UUID NOT NULL REFERENCES sms_campaigns(id) ON DELETE CASCADE,
  contact_id UUID NOT NULL REFERENCES contacts(id) ON DELETE CASCADE,

  -- Delivery status
  status VARCHAR(20) NOT NULL DEFAULT 'pending',

  -- Message tracking
  message_sid VARCHAR(100), -- Twilio message SID
  sent_at TIMESTAMPTZ,
  delivered_at TIMESTAMPTZ,
  failed_at TIMESTAMPTZ,
  error_message TEXT,

  -- Metadata
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

  CONSTRAINT valid_recipient_status CHECK (
    status IN ('pending', 'sent', 'delivered', 'failed')
  ),
  UNIQUE(campaign_id, contact_id)
);

-- Create indexes for efficient querying
CREATE INDEX idx_sms_campaigns_restaurant ON sms_campaigns(restaurant_id);
CREATE INDEX idx_sms_campaigns_status ON sms_campaigns(status);
CREATE INDEX idx_sms_campaigns_scheduled ON sms_campaigns(scheduled_at) WHERE status = 'scheduled';
CREATE INDEX idx_campaign_recipients_campaign ON sms_campaign_recipients(campaign_id);
CREATE INDEX idx_campaign_recipients_status ON sms_campaign_recipients(status);
CREATE INDEX idx_campaign_recipients_contact ON sms_campaign_recipients(contact_id);

-- Trigger to update updated_at on sms_campaigns
CREATE OR REPLACE FUNCTION update_sms_campaign_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS update_sms_campaign_updated_at_trigger ON sms_campaigns;
CREATE TRIGGER update_sms_campaign_updated_at_trigger
  BEFORE UPDATE ON sms_campaigns
  FOR EACH ROW
  EXECUTE FUNCTION update_sms_campaign_updated_at();

-- Function to update campaign stats based on recipients
CREATE OR REPLACE FUNCTION update_campaign_stats()
RETURNS TRIGGER AS $$
BEGIN
  -- Update the campaign stats
  UPDATE sms_campaigns
  SET
    sent_count = (
      SELECT COUNT(*) FROM sms_campaign_recipients
      WHERE campaign_id = COALESCE(NEW.campaign_id, OLD.campaign_id)
      AND status IN ('sent', 'delivered')
    ),
    delivered_count = (
      SELECT COUNT(*) FROM sms_campaign_recipients
      WHERE campaign_id = COALESCE(NEW.campaign_id, OLD.campaign_id)
      AND status = 'delivered'
    ),
    failed_count = (
      SELECT COUNT(*) FROM sms_campaign_recipients
      WHERE campaign_id = COALESCE(NEW.campaign_id, OLD.campaign_id)
      AND status = 'failed'
    )
  WHERE id = COALESCE(NEW.campaign_id, OLD.campaign_id);

  RETURN COALESCE(NEW, OLD);
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS update_campaign_stats_trigger ON sms_campaign_recipients;
CREATE TRIGGER update_campaign_stats_trigger
  AFTER INSERT OR UPDATE OF status ON sms_campaign_recipients
  FOR EACH ROW
  EXECUTE FUNCTION update_campaign_stats();

-- Enable RLS
ALTER TABLE sms_campaigns ENABLE ROW LEVEL SECURITY;
ALTER TABLE sms_campaign_recipients ENABLE ROW LEVEL SECURITY;

-- RLS policies for sms_campaigns
CREATE POLICY "sms_campaigns_select_policy" ON sms_campaigns
  FOR SELECT USING (
    EXISTS (
      SELECT 1 FROM user_restaurants ur
      WHERE ur.restaurant_id = sms_campaigns.restaurant_id
      AND ur.user_id = auth.uid()
    )
  );

CREATE POLICY "sms_campaigns_insert_policy" ON sms_campaigns
  FOR INSERT WITH CHECK (
    EXISTS (
      SELECT 1 FROM user_restaurants ur
      WHERE ur.restaurant_id = sms_campaigns.restaurant_id
      AND ur.user_id = auth.uid()
    )
  );

CREATE POLICY "sms_campaigns_update_policy" ON sms_campaigns
  FOR UPDATE USING (
    EXISTS (
      SELECT 1 FROM user_restaurants ur
      WHERE ur.restaurant_id = sms_campaigns.restaurant_id
      AND ur.user_id = auth.uid()
    )
  );

CREATE POLICY "sms_campaigns_delete_policy" ON sms_campaigns
  FOR DELETE USING (
    EXISTS (
      SELECT 1 FROM user_restaurants ur
      WHERE ur.restaurant_id = sms_campaigns.restaurant_id
      AND ur.user_id = auth.uid()
    )
  );

-- RLS policies for sms_campaign_recipients
CREATE POLICY "sms_campaign_recipients_select_policy" ON sms_campaign_recipients
  FOR SELECT USING (
    EXISTS (
      SELECT 1 FROM sms_campaigns sc
      JOIN user_restaurants ur ON ur.restaurant_id = sc.restaurant_id
      WHERE sc.id = sms_campaign_recipients.campaign_id
      AND ur.user_id = auth.uid()
    )
  );

CREATE POLICY "sms_campaign_recipients_insert_policy" ON sms_campaign_recipients
  FOR INSERT WITH CHECK (
    EXISTS (
      SELECT 1 FROM sms_campaigns sc
      JOIN user_restaurants ur ON ur.restaurant_id = sc.restaurant_id
      WHERE sc.id = sms_campaign_recipients.campaign_id
      AND ur.user_id = auth.uid()
    )
  );

CREATE POLICY "sms_campaign_recipients_update_policy" ON sms_campaign_recipients
  FOR UPDATE USING (
    EXISTS (
      SELECT 1 FROM sms_campaigns sc
      JOIN user_restaurants ur ON ur.restaurant_id = sc.restaurant_id
      WHERE sc.id = sms_campaign_recipients.campaign_id
      AND ur.user_id = auth.uid()
    )
  );

-- Grant service role full access
GRANT ALL ON sms_campaigns TO service_role;
GRANT ALL ON sms_campaign_recipients TO service_role;

-- Add comments for documentation
COMMENT ON TABLE sms_campaigns IS 'Stores promotional SMS campaign details for restaurants to send bulk messages to customers.';
COMMENT ON TABLE sms_campaign_recipients IS 'Tracks individual message delivery status for each campaign recipient.';
COMMENT ON COLUMN sms_campaigns.audience_segment IS 'Target audience: all_customers, repeat_customers (3+ orders), inactive_customers (no orders 60+ days), high_value ($200+ spent), new_customers (first order within 30 days)';
COMMENT ON COLUMN sms_campaigns.target_criteria IS 'Additional JSON filtering criteria for custom targeting';
