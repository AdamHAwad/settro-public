-- Onboarding Revamp: 7 Steps → 4 Steps
-- New flow: Operations → Verification → Menu Preview → Review & Complete

-- Update step comments for documentation
COMMENT ON COLUMN restaurants.onboarding_step IS
  'Onboarding step (1-4): 1=Operations, 2=Business Verification, 3=Menu Preview, 4=Review & Complete';

-- Add column to track when menu scrape was triggered during onboarding (for analytics)
ALTER TABLE restaurants ADD COLUMN IF NOT EXISTS menu_scrape_triggered_at TIMESTAMPTZ;

-- Migrate existing in-progress users from old 7-step format to new 4-step format
-- Old: 1=Business, 2=Rep, 3=Address, 4=Operations, 5=WebsiteScrape, 6=Review, 7=Complete
-- New: 1=Operations, 2=Verification, 3=Menu, 4=Complete

UPDATE restaurants SET onboarding_step =
  CASE
    -- Business/Rep/Address (old 1-3) → Verification (new 2)
    WHEN onboarding_step IN (1, 2, 3) THEN 2
    -- Operations (old 4) → Operations (new 1, now first)
    WHEN onboarding_step = 4 THEN 1
    -- WebsiteScrape/Review/Complete (old 5-7) → Review (new 4)
    WHEN onboarding_step >= 5 THEN 4
    ELSE onboarding_step
  END
WHERE onboarding_completed = FALSE
  AND onboarding_step IS NOT NULL
  AND onboarding_step > 4;

-- Add index for menu scrape analytics if not exists
CREATE INDEX IF NOT EXISTS idx_restaurants_menu_scrape_triggered
  ON restaurants(menu_scrape_triggered_at)
  WHERE menu_scrape_triggered_at IS NOT NULL;;
