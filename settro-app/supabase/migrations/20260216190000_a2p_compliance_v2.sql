ALTER TABLE restaurants
  ADD COLUMN IF NOT EXISTS a2p_marketing_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS a2p_brand_type VARCHAR(32),
  ADD COLUMN IF NOT EXISTS a2p_compliance_snapshot JSONB,
  ADD COLUMN IF NOT EXISTS a2p_compliance_version VARCHAR(16) NOT NULL DEFAULT 'v2';

ALTER TABLE contact_submissions
  ADD COLUMN IF NOT EXISTS consent_version VARCHAR(32),
  ADD COLUMN IF NOT EXISTS consent_source VARCHAR(64),
  ADD COLUMN IF NOT EXISTS sms_consent_text TEXT,
  ADD COLUMN IF NOT EXISTS marketing_consent_text TEXT,
  ADD COLUMN IF NOT EXISTS privacy_policy_url TEXT,
  ADD COLUMN IF NOT EXISTS terms_url TEXT,
  ADD COLUMN IF NOT EXISTS consent_captured_at TIMESTAMPTZ DEFAULT NOW();

CREATE TABLE IF NOT EXISTS restaurant_a2p_campaigns (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  restaurant_id UUID NOT NULL REFERENCES restaurants(id) ON DELETE CASCADE,
  intent VARCHAR(32) NOT NULL,
  twilio_usa2p_sid VARCHAR(64),
  twilio_campaign_sid VARCHAR(64),
  twilio_campaign_status VARCHAR(64) NOT NULL DEFAULT 'not_started',
  payload_snapshot JSONB,
  last_error TEXT,
  submitted_at TIMESTAMPTZ,
  approved_at TIMESTAMPTZ,
  rejected_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT restaurant_a2p_campaigns_intent_chk CHECK (intent IN ('transactional', 'marketing')),
  CONSTRAINT restaurant_a2p_campaigns_restaurant_intent_unique UNIQUE (restaurant_id, intent)
);

CREATE INDEX IF NOT EXISTS idx_restaurant_a2p_campaigns_restaurant_id
  ON restaurant_a2p_campaigns (restaurant_id);

CREATE INDEX IF NOT EXISTS idx_restaurant_a2p_campaigns_status
  ON restaurant_a2p_campaigns (twilio_campaign_status);

CREATE INDEX IF NOT EXISTS idx_restaurant_a2p_campaigns_campaign_sid
  ON restaurant_a2p_campaigns (twilio_campaign_sid)
  WHERE twilio_campaign_sid IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_restaurant_a2p_campaigns_usa2p_sid
  ON restaurant_a2p_campaigns (twilio_usa2p_sid)
  WHERE twilio_usa2p_sid IS NOT NULL;

INSERT INTO restaurant_a2p_campaigns (
  restaurant_id,
  intent,
  twilio_usa2p_sid,
  twilio_campaign_sid,
  twilio_campaign_status,
  payload_snapshot,
  last_error,
  submitted_at,
  approved_at,
  rejected_at
)
SELECT
  r.id,
  'transactional',
  r.twilio_usa2p_sid,
  r.twilio_campaign_sid,
  CASE
    WHEN LOWER(COALESCE(r.a2p_status, '')) = 'approved' THEN 'VERIFIED'
    WHEN LOWER(COALESCE(r.a2p_status, '')) = 'rejected' THEN 'FAILED'
    WHEN r.twilio_usa2p_sid IS NOT NULL OR r.twilio_campaign_sid IS NOT NULL THEN 'SUBMITTED'
    ELSE 'NOT_STARTED'
  END,
  CASE
    WHEN r.a2p_submission_payload IS NULL THEN NULL
    ELSE jsonb_build_object('legacy_payload', r.a2p_submission_payload)
  END,
  r.agency_last_error,
  CASE
    WHEN r.twilio_usa2p_sid IS NOT NULL OR r.twilio_campaign_sid IS NOT NULL THEN NOW()
    ELSE NULL
  END,
  CASE
    WHEN LOWER(COALESCE(r.a2p_status, '')) = 'approved' THEN NOW()
    ELSE NULL
  END,
  CASE
    WHEN LOWER(COALESCE(r.a2p_status, '')) = 'rejected' THEN NOW()
    ELSE NULL
  END
FROM restaurants r
WHERE r.twilio_usa2p_sid IS NOT NULL
   OR r.twilio_campaign_sid IS NOT NULL
ON CONFLICT (restaurant_id, intent) DO UPDATE
SET
  twilio_usa2p_sid = COALESCE(EXCLUDED.twilio_usa2p_sid, restaurant_a2p_campaigns.twilio_usa2p_sid),
  twilio_campaign_sid = COALESCE(EXCLUDED.twilio_campaign_sid, restaurant_a2p_campaigns.twilio_campaign_sid),
  twilio_campaign_status = COALESCE(EXCLUDED.twilio_campaign_status, restaurant_a2p_campaigns.twilio_campaign_status),
  payload_snapshot = COALESCE(restaurant_a2p_campaigns.payload_snapshot, EXCLUDED.payload_snapshot),
  last_error = COALESCE(EXCLUDED.last_error, restaurant_a2p_campaigns.last_error),
  updated_at = NOW();

DO $$
BEGIN
  IF to_regclass('public.sms_campaigns') IS NOT NULL THEN
    UPDATE restaurants r
    SET a2p_marketing_enabled = TRUE,
        updated_at = NOW()
    WHERE LOWER(COALESCE(r.subscription_plan, '')) = 'scale'
      AND EXISTS (
        SELECT 1
        FROM sms_campaigns sc
        WHERE sc.restaurant_id = r.id
      );
  END IF;
END $$;

UPDATE restaurants
SET a2p_brand_type =
  CASE
    WHEN LOWER(COALESCE(business_type, '')) = 'sole_proprietorship' THEN 'SOLE_PROPRIETOR'
    ELSE 'STANDARD'
  END,
  updated_at = NOW()
WHERE a2p_brand_type IS NULL;
