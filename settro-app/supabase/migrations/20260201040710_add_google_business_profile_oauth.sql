-- Add Google Business Profile OAuth columns (separate from Google Business Messages)
ALTER TABLE restaurants
ADD COLUMN IF NOT EXISTS google_business_profile_account_id VARCHAR(255),
ADD COLUMN IF NOT EXISTS google_business_profile_location_id VARCHAR(255),
ADD COLUMN IF NOT EXISTS google_business_profile_name VARCHAR(255),
ADD COLUMN IF NOT EXISTS google_business_profile_access_token TEXT,
ADD COLUMN IF NOT EXISTS google_business_profile_refresh_token TEXT;

COMMENT ON COLUMN restaurants.google_business_profile_account_id IS 'Google Business Profile account ID from OAuth';
COMMENT ON COLUMN restaurants.google_business_profile_location_id IS 'Google Business Profile location/business ID';
COMMENT ON COLUMN restaurants.google_business_profile_name IS 'Business name from Google Business Profile';
COMMENT ON COLUMN restaurants.google_business_profile_access_token IS 'OAuth access token for Google Business Profile API';
COMMENT ON COLUMN restaurants.google_business_profile_refresh_token IS 'OAuth refresh token for long-term access';;
