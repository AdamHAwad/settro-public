-- Simulator Sessions Table
-- Tracks simulated Instagram DM conversations for MVP demo

CREATE TABLE IF NOT EXISTS simulator_sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  contact_id UUID REFERENCES contacts(id) ON DELETE CASCADE,
  client_config JSONB NOT NULL DEFAULT '{
    "offer_name": "Free Strategy Call",
    "calendly_link": "https://calendly.com/demo",
    "instagram_username": "demo_business",
    "brand_voice": "friendly and professional"
  }'::jsonb,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  last_activity_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  completed BOOLEAN DEFAULT false,
  conversion_event VARCHAR(50), -- 'booked' | 'disqualified' | null
  metadata JSONB DEFAULT '{}'::jsonb
);

-- Add is_simulated flag to contacts table
ALTER TABLE contacts ADD COLUMN IF NOT EXISTS is_simulated BOOLEAN DEFAULT false;

-- Index for faster session lookups
CREATE INDEX IF NOT EXISTS idx_simulator_sessions_contact ON simulator_sessions(contact_id);
CREATE INDEX IF NOT EXISTS idx_simulator_sessions_created ON simulator_sessions(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_contacts_simulated ON contacts(is_simulated) WHERE is_simulated = true;

-- Trigger to update last_activity_at
CREATE OR REPLACE FUNCTION update_simulator_session_activity()
RETURNS TRIGGER AS $$
BEGIN
  NEW.last_activity_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trigger_update_simulator_session_activity
  BEFORE UPDATE ON simulator_sessions
  FOR EACH ROW
  EXECUTE FUNCTION update_simulator_session_activity();

-- Comment for documentation
COMMENT ON TABLE simulator_sessions IS 'Tracks simulated Instagram DM conversations for MVP demo without requiring Meta app approval';
COMMENT ON COLUMN simulator_sessions.client_config IS 'Simulated business configuration (offer name, Calendly link, brand voice, etc.)';
COMMENT ON COLUMN simulator_sessions.conversion_event IS 'Tracks if the simulated conversation resulted in a booking or disqualification';
