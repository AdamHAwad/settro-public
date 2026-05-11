-- Modifier Conflict Rules
-- Adds column to store conflict rules for modifiers (e.g., "no cheese" conflicts with "extra cheese")

-- Add conflict rules column to restaurant_menu_cache
-- Format: array of conflict pairs, e.g.:
-- [
--   {"group": "cheese", "modifiers": ["no cheese", "extra cheese", "light cheese"]},
--   {"group": "onions", "modifiers": ["no onions", "extra onions", "grilled onions"]}
-- ]
-- Within each group, selecting multiple modifiers is a conflict

ALTER TABLE restaurant_menu_cache
ADD COLUMN IF NOT EXISTS modifier_conflict_rules JSONB DEFAULT '[]';

-- Add comment for documentation
COMMENT ON COLUMN restaurant_menu_cache.modifier_conflict_rules IS 'Array of modifier conflict groups. Modifiers within the same group conflict with each other.';

-- Create an index for querying conflict rules
CREATE INDEX IF NOT EXISTS idx_menu_cache_conflict_rules ON restaurant_menu_cache USING GIN (modifier_conflict_rules);
