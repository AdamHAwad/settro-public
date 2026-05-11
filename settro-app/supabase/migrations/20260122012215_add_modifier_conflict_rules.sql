-- Add conflict rules column to restaurant_menu_cache
ALTER TABLE restaurant_menu_cache
ADD COLUMN IF NOT EXISTS modifier_conflict_rules JSONB DEFAULT '[]';

-- Add comment for documentation
COMMENT ON COLUMN restaurant_menu_cache.modifier_conflict_rules IS 'Array of modifier conflict groups. Modifiers within the same group conflict with each other.';

-- Create an index for querying conflict rules
CREATE INDEX IF NOT EXISTS idx_menu_cache_conflict_rules ON restaurant_menu_cache USING GIN (modifier_conflict_rules);;
