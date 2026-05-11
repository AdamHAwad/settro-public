-- Add menu_url column to restaurants table for storing external menu links
ALTER TABLE restaurants
ADD COLUMN IF NOT EXISTS menu_url TEXT;

-- Add comment for documentation
COMMENT ON COLUMN restaurants.menu_url IS 'External URL to restaurant menu (PDF, website, or image)';;
