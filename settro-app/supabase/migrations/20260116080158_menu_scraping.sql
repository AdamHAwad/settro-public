-- Menu Scraping Enhancement
-- Adds columns to track menu scraping status and results

-- Add scraping status columns to restaurant_menu_cache
ALTER TABLE restaurant_menu_cache
ADD COLUMN IF NOT EXISTS scrape_status TEXT DEFAULT 'pending'
    CHECK (scrape_status IN ('pending', 'in_progress', 'completed', 'failed')),
ADD COLUMN IF NOT EXISTS scrape_started_at TIMESTAMPTZ,
ADD COLUMN IF NOT EXISTS scrape_error TEXT,
ADD COLUMN IF NOT EXISTS item_count INTEGER DEFAULT 0,
ADD COLUMN IF NOT EXISTS category_count INTEGER DEFAULT 0;

-- Add comments for documentation
COMMENT ON COLUMN restaurant_menu_cache.scrape_status IS 'Current status of menu scraping job';
COMMENT ON COLUMN restaurant_menu_cache.scrape_started_at IS 'When the scrape job was started';
COMMENT ON COLUMN restaurant_menu_cache.scrape_error IS 'Error message if scraping failed';
COMMENT ON COLUMN restaurant_menu_cache.item_count IS 'Number of menu items scraped';
COMMENT ON COLUMN restaurant_menu_cache.category_count IS 'Number of menu categories scraped';

-- Index for status queries
CREATE INDEX IF NOT EXISTS idx_menu_cache_status ON restaurant_menu_cache(scrape_status);;
