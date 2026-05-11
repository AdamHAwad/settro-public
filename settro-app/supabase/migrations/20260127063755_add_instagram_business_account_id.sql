ALTER TABLE restaurants ADD COLUMN IF NOT EXISTS instagram_business_account_id TEXT;

-- Preserve the current instagram_account_id as the business account ID
-- for restaurants that had a Facebook Page-linked Instagram connection
COMMENT ON COLUMN restaurants.instagram_business_account_id IS 
  'Instagram Business Account ID from Facebook Page connection (IGBA ID). Used for webhook matching alongside instagram_account_id.';;
