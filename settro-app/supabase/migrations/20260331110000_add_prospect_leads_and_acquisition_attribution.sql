CREATE TABLE IF NOT EXISTS prospect_leads (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  name TEXT NOT NULL,
  email TEXT NOT NULL,
  phone TEXT,
  restaurant_name TEXT NOT NULL,
  message TEXT,
  interest_kind TEXT NOT NULL DEFAULT 'demo_request',
  source_primary TEXT NOT NULL,
  source_detail TEXT,
  acquisition_attribution JSONB NOT NULL DEFAULT '{}'::jsonb,
  verified_mcp_signature BOOLEAN NOT NULL DEFAULT FALSE,
  status TEXT NOT NULL DEFAULT 'new'
);

CREATE INDEX IF NOT EXISTS idx_prospect_leads_created_at
  ON prospect_leads (created_at DESC);

CREATE INDEX IF NOT EXISTS idx_prospect_leads_email
  ON prospect_leads (email);

DROP TRIGGER IF EXISTS update_prospect_leads_updated_at_trigger ON prospect_leads;
CREATE TRIGGER update_prospect_leads_updated_at_trigger
  BEFORE UPDATE ON prospect_leads
  FOR EACH ROW
  EXECUTE FUNCTION update_updated_at_column();

ALTER TABLE restaurants
ADD COLUMN IF NOT EXISTS acquisition_attribution JSONB,
ADD COLUMN IF NOT EXISTS originating_prospect_lead_id UUID REFERENCES prospect_leads(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_restaurants_originating_prospect_lead_id
  ON restaurants (originating_prospect_lead_id);

