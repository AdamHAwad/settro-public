-- Referral Program Migration
-- Enables restaurants to refer other restaurants and earn free months.

-- Add referral columns to restaurants table
ALTER TABLE restaurants
  ADD COLUMN IF NOT EXISTS referral_code VARCHAR(12) UNIQUE,
  ADD COLUMN IF NOT EXISTS referred_by_restaurant_id UUID REFERENCES restaurants(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS referral_signup_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS free_months_earned INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS free_months_used INTEGER NOT NULL DEFAULT 0;

-- Create referrals table to track referral history
CREATE TABLE IF NOT EXISTS referrals (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

  -- The restaurant that made the referral
  referring_restaurant_id UUID NOT NULL REFERENCES restaurants(id) ON DELETE CASCADE,

  -- The restaurant that signed up using the referral code
  referred_restaurant_id UUID NOT NULL REFERENCES restaurants(id) ON DELETE CASCADE,

  -- The referral code used at signup
  referral_code VARCHAR(12) NOT NULL,

  -- Status tracking
  status VARCHAR(20) NOT NULL DEFAULT 'pending', -- pending, qualified, rewarded, expired

  -- When the referred restaurant becomes a paying customer (or completes trial),
  -- the referral is "qualified" and the referring restaurant earns a free month
  qualified_at TIMESTAMPTZ,

  -- When the free month credit was applied
  rewarded_at TIMESTAMPTZ,

  -- Metadata
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

  -- Ensure one referral per referred restaurant
  UNIQUE(referred_restaurant_id)
);

-- Create indexes for efficient querying
CREATE INDEX IF NOT EXISTS idx_referrals_referring_restaurant ON referrals(referring_restaurant_id);
CREATE INDEX IF NOT EXISTS idx_referrals_referred_restaurant ON referrals(referred_restaurant_id);
CREATE INDEX IF NOT EXISTS idx_referrals_status ON referrals(status);
CREATE INDEX IF NOT EXISTS idx_referrals_referral_code ON referrals(referral_code);
CREATE INDEX IF NOT EXISTS idx_restaurants_referral_code ON restaurants(referral_code) WHERE referral_code IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_restaurants_referred_by ON restaurants(referred_by_restaurant_id) WHERE referred_by_restaurant_id IS NOT NULL;

-- Function to generate a unique referral code
CREATE OR REPLACE FUNCTION generate_referral_code()
RETURNS VARCHAR(12) AS $$
DECLARE
  chars TEXT := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; -- Excluded I, O, 0, 1 to avoid confusion
  result VARCHAR(12) := '';
  i INTEGER;
BEGIN
  FOR i IN 1..8 LOOP
    result := result || substr(chars, floor(random() * length(chars) + 1)::integer, 1);
  END LOOP;
  RETURN result;
END;
$$ LANGUAGE plpgsql;

-- Function to auto-generate referral code for new restaurants
CREATE OR REPLACE FUNCTION ensure_referral_code()
RETURNS TRIGGER AS $$
DECLARE
  new_code VARCHAR(12);
  attempts INTEGER := 0;
BEGIN
  -- Only generate if no referral code exists
  IF NEW.referral_code IS NULL THEN
    LOOP
      new_code := generate_referral_code();
      -- Check if code already exists
      IF NOT EXISTS (SELECT 1 FROM restaurants WHERE referral_code = new_code) THEN
        NEW.referral_code := new_code;
        EXIT;
      END IF;
      attempts := attempts + 1;
      IF attempts > 100 THEN
        RAISE EXCEPTION 'Could not generate unique referral code after 100 attempts';
      END IF;
    END LOOP;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- Create trigger to auto-generate referral codes
DROP TRIGGER IF EXISTS ensure_referral_code_trigger ON restaurants;
CREATE TRIGGER ensure_referral_code_trigger
  BEFORE INSERT OR UPDATE ON restaurants
  FOR EACH ROW
  EXECUTE FUNCTION ensure_referral_code();

-- Generate referral codes for existing restaurants that don't have one
DO $$
DECLARE
  r RECORD;
  new_code VARCHAR(12);
  attempts INTEGER;
BEGIN
  FOR r IN SELECT id FROM restaurants WHERE referral_code IS NULL LOOP
    attempts := 0;
    LOOP
      new_code := generate_referral_code();
      IF NOT EXISTS (SELECT 1 FROM restaurants WHERE referral_code = new_code) THEN
        UPDATE restaurants SET referral_code = new_code WHERE id = r.id;
        EXIT;
      END IF;
      attempts := attempts + 1;
      IF attempts > 100 THEN
        RAISE EXCEPTION 'Could not generate unique referral code';
      END IF;
    END LOOP;
  END LOOP;
END $$;

-- Function to qualify a referral when referred restaurant becomes active
CREATE OR REPLACE FUNCTION qualify_referral()
RETURNS TRIGGER AS $$
BEGIN
  -- When a restaurant's subscription becomes active, qualify any pending referral
  IF NEW.subscription_status = 'active' AND
     (OLD.subscription_status IS NULL OR OLD.subscription_status != 'active') AND
     NEW.referred_by_restaurant_id IS NOT NULL THEN

    -- Update the referral record to qualified status
    UPDATE referrals
    SET
      status = 'qualified',
      qualified_at = NOW(),
      updated_at = NOW()
    WHERE referred_restaurant_id = NEW.id
      AND status = 'pending';

    -- Credit the referring restaurant with 1 free month
    UPDATE restaurants
    SET
      free_months_earned = free_months_earned + 1,
      updated_at = NOW()
    WHERE id = NEW.referred_by_restaurant_id;

    -- Mark the referral as rewarded
    UPDATE referrals
    SET
      status = 'rewarded',
      rewarded_at = NOW(),
      updated_at = NOW()
    WHERE referred_restaurant_id = NEW.id
      AND status = 'qualified';
  END IF;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- Create trigger for qualifying referrals
DROP TRIGGER IF EXISTS qualify_referral_trigger ON restaurants;
CREATE TRIGGER qualify_referral_trigger
  AFTER UPDATE ON restaurants
  FOR EACH ROW
  EXECUTE FUNCTION qualify_referral();

-- Enable RLS
ALTER TABLE referrals ENABLE ROW LEVEL SECURITY;

-- RLS policies for referrals - restaurants can see referrals where they are either the referrer or referred
DROP POLICY IF EXISTS referrals_select_policy ON referrals;
CREATE POLICY "referrals_select_policy" ON referrals
  FOR SELECT USING (
    EXISTS (
      SELECT 1 FROM user_restaurants ur
      WHERE (ur.restaurant_id = referrals.referring_restaurant_id
             OR ur.restaurant_id = referrals.referred_restaurant_id)
      AND ur.user_id = auth.uid()
    )
  );

-- Grant service role full access
GRANT ALL ON referrals TO service_role;

-- Add comments for documentation
COMMENT ON TABLE referrals IS 'Tracks referral relationships between restaurants. Referring restaurants earn 1 free month when referred restaurants become paying customers.';
COMMENT ON COLUMN restaurants.referral_code IS 'Unique 8-character code that restaurants share to refer other restaurants.';
COMMENT ON COLUMN restaurants.referred_by_restaurant_id IS 'The restaurant that referred this restaurant (if any).';
COMMENT ON COLUMN restaurants.free_months_earned IS 'Total number of free months earned through successful referrals.';
COMMENT ON COLUMN restaurants.free_months_used IS 'Number of free months that have been applied to subscription.';;
