-- Fix simulator_sessions.id column type
-- Change from UUID to VARCHAR to support custom "sim_" prefixed session IDs

-- Drop the existing table and recreate with correct type
-- (Safe to drop since this is for simulator only, no production data)
DROP TABLE IF EXISTS simulator_sessions CASCADE;

CREATE TABLE simulator_sessions (
  id VARCHAR(255) PRIMARY KEY,  -- Changed from UUID to VARCHAR for custom session IDs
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

-- Recreate indexes
CREATE INDEX idx_simulator_sessions_contact ON simulator_sessions(contact_id);
CREATE INDEX idx_simulator_sessions_created ON simulator_sessions(created_at DESC);

-- Recreate trigger function
CREATE OR REPLACE FUNCTION update_simulator_session_activity()
RETURNS TRIGGER AS $$
BEGIN
  NEW.last_activity_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- Recreate trigger
CREATE TRIGGER trigger_update_simulator_session_activity
  BEFORE UPDATE ON simulator_sessions
  FOR EACH ROW
  EXECUTE FUNCTION update_simulator_session_activity();

-- Add documentation comments
COMMENT ON TABLE simulator_sessions IS 'Tracks simulated Instagram DM conversations for MVP demo without requiring Meta app approval';
COMMENT ON COLUMN simulator_sessions.id IS 'Custom session ID with format: sim_{timestamp}_{random}';
COMMENT ON COLUMN simulator_sessions.client_config IS 'Simulated business configuration (offer name, Calendly link, brand voice, etc.)';
COMMENT ON COLUMN simulator_sessions.conversion_event IS 'Tracks if the simulated conversation resulted in a booking or disqualification';
