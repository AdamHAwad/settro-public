-- Migration 005: Add user_id to clients table and extend settings for AI-extracted data
-- This enables per-user configurations and AI-powered offering extraction

-- Add user_id column to link clients to Supabase auth users
ALTER TABLE clients
ADD COLUMN user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE;

-- Create index for faster user lookups
CREATE INDEX idx_clients_user_id ON clients(user_id);

-- Add NOT NULL constraint after backfilling (if needed)
-- For new installations, this can be uncommented:
-- ALTER TABLE clients ALTER COLUMN user_id SET NOT NULL;

-- Add comment explaining the user_id field
COMMENT ON COLUMN clients.user_id IS 'References auth.users - links client configuration to authenticated user';

-- Example of extended settings structure (stored in existing settings JSONB):
-- {
--   "offer_description": "30-day Instagram growth program...",
--   "target_audience": "Small business owners and coaches",
--   "price_range": "$497",
--   "testimonials": ["Amazing results!", "Grew by 10K followers"],
--   "key_benefits": ["Automated engagement", "Lead qualification"],
--   "brand_voice": "Friendly, authentic, conversational",
--   "qualification_questions": ["What's your current follower count?"],
--   "disqualification_criteria": ["Looking for free solutions"],
--   "custom_greeting": "Hey! Thanks for reaching out 😊",
--   "max_messages_per_day": 100,
--   "booking_link": "https://calendly.com/...",
--   "confidence_scores": {
--     "offer_name": 0.95,
--     "price_range": 0.78,
--     "target_audience": 0.85
--   }
-- }

-- Row Level Security policy: Users can only access their own client configurations
CREATE POLICY "Users can view own client config"
  ON clients
  FOR SELECT
  USING (auth.uid() = user_id);

CREATE POLICY "Users can insert own client config"
  ON clients
  FOR INSERT
  WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Users can update own client config"
  ON clients
  FOR UPDATE
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Users can delete own client config"
  ON clients
  FOR DELETE
  USING (auth.uid() = user_id);

-- Service role bypasses RLS for backend operations
-- No additional policy needed as service_role has implicit bypass
