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
GRANT ALL ON sms_campaign_recipients TO service_role;;
