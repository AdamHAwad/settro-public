-- Studio publication linkage to campaign offers.
-- Additive and safe for existing publication rows.

ALTER TABLE social_video_publications
  ADD COLUMN IF NOT EXISTS campaign_id UUID REFERENCES sms_campaigns(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS campaign_offer_id UUID REFERENCES campaign_offers(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS campaign_cta_keyword TEXT,
  ADD COLUMN IF NOT EXISTS campaign_cta_token TEXT;

CREATE INDEX IF NOT EXISTS idx_social_video_publications_campaign_id
  ON social_video_publications(campaign_id)
  WHERE campaign_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_social_video_publications_campaign_offer_id
  ON social_video_publications(campaign_offer_id)
  WHERE campaign_offer_id IS NOT NULL;
